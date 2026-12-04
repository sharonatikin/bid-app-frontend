import { api, body, json, requireUser } from '@/lib/server/http';
import { orderFor } from '@/lib/server/services/orders';
import { confirmPayment } from '@/lib/server/services/payments';
import { orderView } from '@/lib/server/views';

export const dynamic = 'force-dynamic';

/** Checkout's success callback ({razorpay_order_id, razorpay_payment_id, razorpay_signature}). The signature is verified
 *  and Razorpay is asked about the payment; nothing the browser says is trusted on its own. */
export const POST = api<{ id: string }>(async (req, ctx) => {
  const u = await requireUser(req);
  const id = (await ctx.params).id;
  await confirmPayment(u, id, await body(req));
  const { order, role } = await orderFor(u, id);
  return json(await orderView(order, role));
});
