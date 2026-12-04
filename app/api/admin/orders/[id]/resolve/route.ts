import { api, body, json, requireAdmin } from '@/lib/server/http';
import { resolveDispute } from '@/lib/server/services/payments';

export const dynamic = 'force-dynamic';

/** Admin settles a disputed order: { outcome: 'release' } pays the seller, { outcome: 'refund' } refunds the buyer. */
export const POST = api<{ id: string }>(async (req, ctx) => {
  await requireAdmin(req);
  const { outcome } = await body<{ outcome?: unknown }>(req);
  const o = await resolveDispute((await ctx.params).id, outcome);
  return json({ id: String(o._id), status: o.status });
});
