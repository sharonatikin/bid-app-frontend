import { env, MAX_REVISIONS, PAY_TTL } from '../env';
import { HttpError } from '../errors';
import { Ad, Bid, Order, type IAd, type IBid, type IOrder, type IUser } from '../models';
import { notifyUserId } from '../notify';
import { assertLocationOk, type Channel } from './geo';
import { alias, inr, isEligible } from '../rules';
import { Types } from 'mongoose';

// One in-flight change per (buyer, ad), so a double-click cannot create two open bids.
const chains = new Map<string, Promise<unknown>>();
function serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const run = (chains.get(key) ?? Promise.resolve()).then(fn, fn);
  chains.set(key, run.catch(() => undefined));
  return run;
}

const oid = (s: string) => (Types.ObjectId.isValid(s) ? new Types.ObjectId(s) : null);
const link = (path: string) => `${env.publicBaseUrl}${path}`;

/**
 * Place or revise a bid. Every bid is accepted and the result looks the same whether or not it meets the seller's
 * minimum. That includes timing: the seller notification is fired AFTER we return, so a buyer cannot tell from
 * response time whether the seller was alerted.
 */
export function placeBid(buyer: IUser, adNumber: number, rawAmount: unknown, channel: Channel = 'web'): Promise<IBid> {
  return serial(`${buyer._id}:${adNumber}`, async () => {
    await assertLocationOk(buyer, channel); // service-area rule, enforced here for every route into bidding
    const ad = await Ad.findOne({ adId: adNumber }).lean();
    if (!ad || !['active', 'reserved', 'sold'].includes(ad.status)) throw new HttpError(404, 'Ad not found');
    if (String(ad.sellerId) === String(buyer._id)) throw new HttpError(403, 'You cannot bid on your own ad');
    if (ad.status !== 'active') throw new HttpError(409, 'This item is no longer open for bids');
    if (!buyer.consentAt) throw new HttpError(403, 'Please accept the rules before bidding');

    const amount = Number(rawAmount);
    if (!Number.isInteger(amount) || amount < 1) throw new HttpError(422, 'Enter a whole-rupee amount');
    if (amount > ad.maxPrice) throw new HttpError(422, `The asking price is ${inr(ad.maxPrice)}. No need to bid higher.`);

    const existing = await Bid.findOne({ adId: ad._id, buyerId: buyer._id, state: 'open' }).lean();
    let bid: IBid;
    let alertSeller: boolean;
    if (existing) {
      const updated = await Bid.findOneAndUpdate(
        { _id: existing._id, state: 'open', revisions: { $lt: MAX_REVISIONS } },
        { $set: { amount, updatedAt: new Date() }, $inc: { revisions: 1 } },
        { returnDocument: 'after' },
      ).lean();
      if (!updated) throw new HttpError(429, 'You have changed this bid too many times.');
      bid = updated;
      alertSeller = amount >= ad.minPrice && (!isEligible(ad, existing) || amount > existing.amount);
    } else {
      bid = (await Bid.create({ adId: ad._id, buyerId: buyer._id, amount })).toObject();
      alertSeller = amount >= ad.minPrice;
    }

    if (alertSeller) {
      void notifyUserId(
        ad.sellerId, 'bid',
        `New bid: ${inr(amount)} on "${ad.title}" (#${ad.adId}).\nReply *bids ${ad.adId}* to see bids, or open ${link('/sell')}`,
      ).catch((e) => console.error('bid notification failed', e));
    }
    return bid;
  });
}

export const bidsOfBuyer = (buyerId: IUser['_id']) => Bid.find({ buyerId }).sort({ updatedAt: -1 }).limit(100).lean();

export async function currentBidOnAd(buyerId: IUser['_id'], adNumber: number) {
  const ad = await Ad.findOne({ adId: adNumber }).select('_id').lean();
  if (!ad) return null;
  const bids = await Bid.find({ adId: ad._id, buyerId, state: { $in: ['open', 'won'] } }).lean();
  return bids.find((b) => b.state === 'won') ?? bids[0] ?? null;
}

/** The bids a seller is allowed to see for one of their ads: at or above their minimum, highest first. */
export async function eligibleBidsFor(ad: IAd) {
  const bids = await Bid.find({ adId: ad._id, state: { $in: ['open', 'won'] } }).lean();
  return bids.filter((b) => b.state === 'won' || isEligible(ad, b)).sort((a, b) => b.amount - a.amount);
}

export async function sellerBidByAlias(seller: IUser, adNumber: number, code: string) {
  const ad = await Ad.findOne({ adId: adNumber, sellerId: seller._id }).lean();
  if (!ad) throw new HttpError(404, "I couldn't find that ad among yours.");
  const bids = (await eligibleBidsFor(ad)).filter((b) => b.state === 'open');
  const bid = bids.find((b) => alias(ad.adId, b.buyerId) === code.toUpperCase());
  if (!bid) throw new HttpError(404, "I couldn't find that bid. Send *bids " + ad.adId + '* to see the current list.');
  return { ad, bid };
}

/** Seller accepts a bid. The buyer then has PAY_TTL to put the money into escrow. */
export async function acceptBid(seller: IUser, bidIdStr: string): Promise<IOrder> {
  const id = oid(bidIdStr);
  const bid = id ? await Bid.findById(id).lean() : null;
  const ad = bid ? await Ad.findById(bid.adId).lean() : null;
  // A bid below the minimum is indistinguishable from a bid that does not exist.
  if (!bid || !ad || String(ad.sellerId) !== String(seller._id) || bid.state !== 'open' || !isEligible(ad, bid)) {
    throw new HttpError(404, 'Bid not found');
  }
  // The atomic switch from active to reserved is the lock: only one accept can win.
  const locked = await Ad.findOneAndUpdate({ _id: ad._id, status: 'active' }, { $set: { status: 'reserved' } });
  if (!locked) throw new HttpError(409, 'This ad already has an accepted bid');

  let order: IOrder;
  try {
    order = (await Order.create({
      adId: ad._id, bidId: bid._id, buyerId: bid.buyerId, sellerId: ad.sellerId, amount: bid.amount,
      status: 'awaiting_payment', payDeadline: new Date(Date.now() + PAY_TTL),
      events: [{ at: new Date(), label: `Seller accepted the bid of ${inr(bid.amount)}` }],
    })).toObject();
    await Bid.updateOne({ _id: bid._id, state: 'open' }, { $set: { state: 'won' } });
  } catch (e) {
    await Ad.updateOne({ _id: ad._id }, { $set: { status: 'active' } }); // undo the lock
    throw e;
  }
  void notifyUserId(
    bid.buyerId, 'order',
    `Good news! Your bid of ${inr(bid.amount)} on "${ad.title}" was accepted.\nPay into escrow within 24 hours to secure it: ${link('/orders/' + order._id)}`,
  ).catch((e) => console.error('accept notification failed', e));
  return order;
}
