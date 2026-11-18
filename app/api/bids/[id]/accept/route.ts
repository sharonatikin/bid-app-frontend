import { api, json, requireUser } from '@/lib/server/http';
import { acceptBid } from '@/lib/server/services/bids';
import { orderView } from '@/lib/server/views';

export const dynamic = 'force-dynamic';

export const POST = api<{ id: string }>(async (req, ctx) => {
  const u = await requireUser(req);
  const order = await acceptBid(u, (await ctx.params).id);
  return json(await orderView(order, 'seller'), 201);
});
