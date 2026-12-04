import { api, json, requireUser } from '@/lib/server/http';
import { startPayment } from '@/lib/server/services/payments';

export const dynamic = 'force-dynamic';

/** Buyer starts paying: returns what Razorpay Checkout needs (order id, exact amount = item + delivery fee). */
export const POST = api<{ id: string }>(async (req, ctx) => {
  const u = await requireUser(req);
  return json(await startPayment(u, (await ctx.params).id));
});
