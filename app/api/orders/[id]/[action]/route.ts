import { api, body, json, requireUser } from '@/lib/server/http';
import { deliveryAction } from '@/lib/server/services/delivery';
import { orderView } from '@/lib/server/views';

export const dynamic = 'force-dynamic';

/** { action: 'set_mode' | 'set_point' | 'quote' | 'book' | 'cancel_booking' | 'refresh', ... }: see services/delivery.ts */
export const POST = api<{ id: string }>(async (req, ctx) => {
  const u = await requireUser(req);
  const { order, role } = await deliveryAction(u, (await ctx.params).id, await body(req));
  return json(await orderView(order, role));
});
