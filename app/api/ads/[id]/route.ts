import { adNumber, api, coords, json, viewer } from '@/lib/server/http';
import { HttpError } from '@/lib/server/errors';
import { getAdByNumber } from '@/lib/server/services/ads';
import { adView } from '@/lib/server/views';

export const dynamic = 'force-dynamic';

export const GET = api<{ id: string }>(async (req, ctx) => {
  const u = await viewer(req);
  const ad = await getAdByNumber(adNumber((await ctx.params).id));
  const isOwner = !!u && String(u._id) === String(ad?.sellerId);
  // drafts, removed and hidden ads are visible to their owner only
  if (!ad || (!['active', 'reserved', 'sold'].includes(ad.status) && !isOwner)) throw new HttpError(404, 'Ad not found');
  return json(await adView(ad, u, coords(new URL(req.url))));
});
