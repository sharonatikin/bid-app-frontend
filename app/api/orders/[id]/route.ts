import { api, json, requireUser } from '@/lib/server/http';
import { orderFor } from '@/lib/server/services/orders';
import { orderView } from '@/lib/server/views';

export const dynamic = 'force-dynamic';

export const GET = api<{ id: string }>(async (req, ctx) => {
  const u = await requireUser(req);
  const { order, role } = await orderFor(u, (await ctx.params).id);
  return json(await orderView(order, role));
});
