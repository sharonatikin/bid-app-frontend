import { api, body, json, requireAdmin } from '@/lib/server/http';
import { HttpError } from '@/lib/server/errors';
import { User } from '@/lib/server/models';
import { normalizePhone } from '@/lib/server/phone';

export const dynamic = 'force-dynamic';

/**
 * Admin links a seller to their Razorpay Route linked account (create + KYC it in the Razorpay Dashboard first).
 * Escrowed money is paid out to this account. { phone, accountId: 'acc_...' }
 */
export const PUT = api(async (req) => {
  await requireAdmin(req);
  const b = await body<{ phone?: unknown; accountId?: unknown }>(req);
  const phone = normalizePhone(String(b.phone ?? ''));
  const accountId = String(b.accountId ?? '').trim();
  if (!phone) throw new HttpError(422, 'Enter a valid phone number');
  if (!/^acc_[A-Za-z0-9]{6,32}$/.test(accountId)) throw new HttpError(422, "accountId looks like 'acc_XXXXXXXXXXXXXX'");
  const u = await User.findOneAndUpdate({ phone }, { $set: { razorpayAccountId: accountId } });
  if (!u) throw new HttpError(404, 'No such user');
  return json({ ok: true });
});
