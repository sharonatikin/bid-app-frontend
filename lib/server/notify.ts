import type { Types } from 'mongoose';
import { env, SERVICE_WINDOW } from './env';
import { User, type IUser } from './models';
import { record, sendText, sendUpdateTemplate, sendOtpTemplate } from './whatsapp';

type Contact = Pick<IUser, 'phone' | 'lastInboundAt'>;
const inWindow = (u: Contact) => !!u.lastInboundAt && Date.now() - +u.lastInboundAt < SERVICE_WINDOW;

/**
 * Tell a person something. WhatsApp only allows free-form messages within 24 hours of the person's last message
 * to us; outside that we must use a pre-approved template. If none is configured the message is recorded as skipped
 * (it is still visible on the website).
 */
export async function notify(user: Contact, kind: string, text: string) {
  if (inWindow(user)) return sendText(user.phone, text, kind);
  const oneLine = text.replace(/\s*\n+\s*/g, ' | '); // template variables cannot contain line breaks
  if (env.wa.tplUpdate) return sendUpdateTemplate(user.phone, oneLine, kind);
  await record(user.phone, kind, 'skipped', text, false, 'outside the 24h window and no WA_TPL_UPDATE template configured');
  return false;
}

export async function notifyUserId(userId: Types.ObjectId | string, kind: string, text: string) {
  const u = await User.findById(userId).select('phone lastInboundAt').lean();
  if (u) await notify(u, kind, text);
}

/** Login code. Inside the 24 h window: plain text. Otherwise: the approved authentication template. */
export async function sendLoginCode(phone: string, code: string) {
  const u = await User.findOne({ phone }).select('phone lastInboundAt').lean();
  console.log(code)
  if (u && inWindow(u)) {
    console.log(code)
    return sendText(phone, `Your Preowned login code is ${code}. It expires in 10 minutes. Never share it with anyone.`, 'otp');
  }
  console.log(env.wa.tplOtp)
  if (env.wa.tplOtp) return sendOtpTemplate(phone, code);
  await record(phone, 'otp', 'skipped', `Your Preowned login code is ${code}`, false, 'no WA_TPL_OTP template configured');
  return false;
}
