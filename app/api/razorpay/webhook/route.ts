import { api, fail, json } from '@/lib/server/http';
import { rzpEnv } from '@/lib/server/env';
import { validWebhookSignature } from '@/lib/server/razorpay';
import { settle } from '@/lib/server/services/payments';

export const dynamic = 'force-dynamic';

/**
 * Razorpay Dashboard > Settings > Webhooks:  https://YOUR-DOMAIN/api/razorpay/webhook
 * Secret = RAZORPAY_WEBHOOK_SECRET. Events to tick: payment.authorized, payment.captured, order.paid.
 * This is the safety net for buyers who pay and then close the tab before our page hears back.
 */
export const POST = api(async (req) => {
  if (!rzpEnv.webhookSecret) return fail(503, 'Webhook not configured');
  const raw = await req.text(); // the signature covers the exact bytes
  if (!validWebhookSignature(raw, req.headers.get('x-razorpay-signature'))) return fail(401, 'Bad signature');
  let b: { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string } }; order?: { entity?: { id?: string } } } };
  try { b = JSON.parse(raw); } catch { return fail(400, 'Bad JSON'); }
  const pay = b.payload?.payment?.entity;
  if (['payment.authorized', 'payment.captured', 'order.paid'].includes(b.event ?? '') && pay?.id && pay.order_id) {
    await settle(pay.order_id, pay.id); // throws on a transient failure -> 500 -> Razorpay retries
  }
  return json({ ok: true });
});
