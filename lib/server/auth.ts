import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from './env';
import { HttpError } from './errors';
import { Otp, Session, User, type IUser } from './models';
import { normalizePhone } from './phone';
import { rateLimit } from './rate';
import { sendLoginCode } from './notify';

// Login = proof that you control a WhatsApp number. We send a 6-digit code to that number and exchange it
// for a random session token kept in an httpOnly cookie. Only a hash of the token is stored on our side.

const OTP_TTL = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const SESSION_TTL = 30 * 24 * 3_600_000;
export const COOKIE = 'sid';

const sign = (v: string) => createHmac('sha256', env.authSecret).update(v).digest('hex');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Always answers the same way, so nobody can discover which numbers have accounts. */
export async function requestCode(rawPhone: string, ip: string) {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new HttpError(422, 'Enter a valid mobile number.');
  if (!rateLimit(`otp:phone:${phone}`, 3, 10 * 60_000) || !rateLimit(`otp:ip:${ip}`, 12, 10 * 60_000)) {
    throw new HttpError(429, 'Too many code requests. Please wait a few minutes.');
  }
  const code = String(randomInt(100_000, 1_000_000));
  await Otp.updateMany({ phone, usedAt: null }, { $set: { usedAt: new Date() } }); // only the newest code works
  await Otp.create({ phone, codeHash: sign(`${phone}:${code}`), expiresAt: new Date(Date.now() + OTP_TTL) });
  await sendLoginCode(phone, code);
  return { phone, devCode: env.devShowOtp ? code : undefined };
}

export async function verifyCode(rawPhone: string, rawCode: string, agree: boolean): Promise<IUser> {
  const phone = normalizePhone(rawPhone);
  const code = String(rawCode ?? '').replace(/\D/g, '');
  if (!phone || code.length !== 6) throw new HttpError(422, 'Enter the 6-digit code.');

  const otp = await Otp.findOne({ phone, usedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).lean();
  if (!otp) throw new HttpError(401, 'That code has expired. Request a new one.');

  // count the attempt atomically so parallel guesses cannot exceed the limit
  const counted = await Otp.findOneAndUpdate(
    { _id: otp._id, usedAt: null, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!counted) throw new HttpError(429, 'Too many wrong codes. Request a new one.');
  if (!same(sign(`${phone}:${code}`), otp.codeHash)) throw new HttpError(401, 'That code is not right.');

  let user = await User.findOne({ phone }).lean();
  if (!user && !agree) throw new HttpError(422, 'Please accept the rules to create your account.');

  // single use: only one request can flip usedAt
  const used = await Otp.findOneAndUpdate({ _id: otp._id, usedAt: null }, { $set: { usedAt: new Date() } });
  if (!used) throw new HttpError(401, 'That code has already been used.');

  user = await User.findOneAndUpdate(
    { phone },
    { $setOnInsert: { phone, name: null, localityId: null, lastInboundAt: null, createdAt: new Date() } },
    { upsert: true, returnDocument: 'after' },
  ).lean();
  if (!user) throw new HttpError(500, 'Could not create your account.');
  if (agree && !user.consentAt) {
    user = await User.findOneAndUpdate({ _id: user._id }, { $set: { consentAt: new Date() } }, { returnDocument: 'after' }).lean();
  }
  return user!;
}

export async function createSession(userId: IUser['_id']) {
  const token = randomBytes(32).toString('base64url');
  await Session.create({ tokenHash: sign(`session:${token}`), userId, expiresAt: new Date(Date.now() + SESSION_TTL) });
  return token;
}

export const sessionCookie = (token: string) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL / 1000}${env.publicBaseUrl.startsWith('https') ? '; Secure' : ''}`;
export const clearedCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

function tokenFrom(req: Request): string | null {
  const header = req.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=') || null;
  }
  return null;
}

/** The signed-in user for this request, decided only by the server-side session. Nothing the browser claims is trusted. */
export async function currentUser(req: Request): Promise<IUser | null> {
  const token = tokenFrom(req);
  if (!token) return null;
  const s = await Session.findOne({ tokenHash: sign(`session:${token}`), expiresAt: { $gt: new Date() } }).lean();
  return s ? User.findById(s.userId).lean() : null;
}

export async function endSession(req: Request) {
  const token = tokenFrom(req);
  if (token) await Session.deleteOne({ tokenHash: sign(`session:${token}`) });
}
