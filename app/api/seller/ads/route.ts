import { api, json, requireUser } from '@/lib/server/http';
import { sellerAds } from '@/lib/server/services/ads';
import { sellerAdViews } from '@/lib/server/views';

export const dynamic = 'force-dynamic';

/** The signed-in seller's own ads, each with the (anonymous) bids that meet its minimum. */
export const GET = api(async (req) => {
  const u = await requireUser(req);
  return json(await sellerAdViews(await sellerAds(u._id)));
});
