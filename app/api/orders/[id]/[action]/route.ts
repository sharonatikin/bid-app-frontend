import { api, json, requireUser } from '@/lib/server/http';
import { advance } from '@/lib/server/services/orders';
import { orderView } from '@/lib/server/views';

export const dynamic = 'force-dynamic';

/** pay (demo mode only) | handover | accept | dispute | cancel: see services/orders.ts. Delivery has its own route. */
export const POST = api<{ id: string; action: string }>(async (req, ctx) => {
  const u = await requireUser(req);
  const { id, action } = await ctx.params;
  const { order, role } = await advance(u, id, action);
  return json(await orderView(order, role));
});
