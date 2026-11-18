import { api, body, clientIp, json } from '@/lib/server/http';
import { requestCode } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

/** Sends a 6-digit code to the person's WhatsApp. The answer is the same for every valid number. */
export const POST = api(async (req) => {
  const { phone } = await body<{ phone?: unknown }>(req);
  console.log(phone)
  const r = await requestCode(String(phone ?? ''), clientIp(req));
  return json({ ok: true, ...(r.devCode ? { devCode: r.devCode } : {}) }); // devCode only with DEV_SHOW_OTP=true
});
