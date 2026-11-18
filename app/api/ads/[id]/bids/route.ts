import { adNumber, api, body, json, requireUser, viewer } from '@/lib/server/http';
import { currentBidOnAd, placeBid } from '@/lib/server/services/bids';
import { buyerBidViews } from '@/lib/server/views';

export const dynamic = 'force-dynamic';

/** The signed-in buyer's current bid on this ad (or null). */
export const GET = api<{ id: string }>(async (req, ctx) => {
  const u = await viewer(req);
  if (!u) return json(null);
  const bid = await currentBidOnAd(u._id, adNumber((await ctx.params).id));
  return json(bid ? (await buyerBidViews([bid]))[0] : null);
});

/**
 * Place or revise a bid. Every bid is accepted and the response is identical whether or not it meets the
 * seller's minimum: telling the buyer would let them discover the minimum by probing.
 */
export const POST = api<{ id: string }>(async (req, ctx) => {
  const u = await requireUser(req);
  const { amount } = await body<{ amount?: unknown }>(req);
  const bid = await placeBid(u, adNumber((await ctx.params).id), amount);
  return json((await buyerBidViews([bid]))[0], bid.revisions === 0 ? 201 : 200);
});
