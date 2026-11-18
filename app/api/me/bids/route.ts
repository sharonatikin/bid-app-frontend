import { api, json, requireUser } from '@/lib/server/http';
import { bidsOfBuyer } from '@/lib/server/services/bids';
import { buyerBidViews } from '@/lib/server/views';

export const dynamic = 'force-dynamic';

export const GET = api(async (req) => {
  const u = await requireUser(req);
  return json(await buyerBidViews(await bidsOfBuyer(u._id)));
});
