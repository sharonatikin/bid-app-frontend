// The ONLY place that turns stored records into what a given viewer may see.
import type { Types } from 'mongoose';
import type {
  AdOwner, AdPublic, AdStatus, BuyerBid, BuyerBidStatus, Me, OrderView, SellerAd,
} from '@/lib/types';
import { distanceKm, localityById } from '@/lib/localities';
import { env, MAX_REVISIONS } from './env';
import { imageUrl } from './images';
import { deliveryView } from './services/delivery';
import { paymentView } from './services/payments';
import { Ad, Bid, Order, User, type IAd, type IBid, type IOrder, type IUser } from './models';
import { maskPhone } from './phone';
import { alias, bidExpiresAt, isEligible, isExpired } from './rules';
import { eligibleBidsFor } from './services/bids';

type From = { lat: number; lng: number } | null;
const idStr = (x: unknown) => String(x);

export const meView = (u: IUser): Me => ({
  id: idStr(u._id),
  phoneMasked: maskPhone(u.phone),
  name: u.name,
  localityId: u.localityId,
  needsProfile: !u.name || !u.localityId,
  isAdmin: env.adminPhones.has(u.phone),
});

// ---------- ads ----------
async function sellerInfo(ids: Types.ObjectId[]) {
  const unique = [...new Set(ids.map(idStr))];
  const [users, sales] = await Promise.all([
    User.find({ _id: { $in: unique } }).select('name').lean(),
    Order.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { status: 'completed', sellerId: { $in: ids } } },
      { $group: { _id: '$sellerId', n: { $sum: 1 } } },
    ]),
  ]);
  return {
    name: new Map(users.map((u) => [idStr(u._id), u.name ?? 'Seller'])),
    sales: new Map(sales.map((s) => [idStr(s._id), s.n])),
  };
}

function toAdPublic(ad: IAd, info: Awaited<ReturnType<typeof sellerInfo>>, viewerId: string | null, from: From): AdPublic {
  const loc = localityById(ad.localityId);
  return {
    id: String(ad.adId),
    title: ad.title,
    description: ad.description,
    images: ad.images.map((k) => imageUrl(k, 'full')),
    thumbnail: ad.images[0] ? imageUrl(ad.images[0], 'thumb') : '',
    askingPrice: ad.maxPrice, // upper range only; minPrice is never included here
    locality: loc?.name ?? 'Nearby',
    distanceKm: from && loc ? Math.round(distanceKm(from.lat, from.lng, loc.lat, loc.lng) * 10) / 10 : null,
    sellerName: info.name.get(idStr(ad.sellerId)) ?? 'Seller',
    sellerSales: info.sales.get(idStr(ad.sellerId)) ?? 0,
    status: (ad.status === 'sold' ? 'sold' : ad.status === 'reserved' ? 'reserved' : 'active') as AdStatus,
    createdAt: ad.createdAt.toISOString(),
    isOwner: viewerId === idStr(ad.sellerId),
  };
}

export async function adPublicList(ads: IAd[], viewerId: string | null, from: From, sort: string): Promise<AdPublic[]> {
  const info = await sellerInfo(ads.map((a) => a.sellerId));
  const items = ads.map((a) => toAdPublic(a, info, viewerId, from));
  items.sort((a, b) => {
    if (sort === 'price_asc') return a.askingPrice - b.askingPrice;
    if (sort === 'price_desc') return b.askingPrice - a.askingPrice;
    if (sort === 'newest') return +new Date(b.createdAt) - +new Date(a.createdAt);
    return (a.distanceKm ?? 0) - (b.distanceKm ?? 0) || +new Date(b.createdAt) - +new Date(a.createdAt);
  });
  return items;
}

export async function adView(ad: IAd, viewer: IUser | null, from: From): Promise<AdPublic | AdOwner> {
  const info = await sellerInfo([ad.sellerId]);
  const isOwner = !!viewer && idStr(viewer._id) === idStr(ad.sellerId);
  const base = toAdPublic(ad, info, viewer ? idStr(viewer._id) : null, from);
  // The owner additionally gets the private range; everyone else gets the asking price only.
  return isOwner ? { ...base, minPrice: ad.minPrice, maxPrice: ad.maxPrice } : base;
}

// ---------- bids ----------
function buyerStatus(b: IBid, ad: IAd): BuyerBidStatus {
  if (b.state === 'won') return 'won';
  if (b.state === 'closed') return 'closed';
  if (ad.status !== 'active') return 'closed'; // someone else's bid was accepted
  if (isExpired(b)) return 'expired';
  return 'placed'; // the same for bids above and below the seller's minimum, on purpose
}

export async function buyerBidViews(bids: IBid[]): Promise<BuyerBid[]> {
  const [ads, orders] = await Promise.all([
    Ad.find({ _id: { $in: bids.map((b) => b.adId) } }).lean(),
    Order.find({ bidId: { $in: bids.map((b) => b._id) } }).lean(),
  ]);
  const adById = new Map(ads.map((a) => [idStr(a._id), a]));
  const orderByBid = new Map(orders.map((o) => [idStr(o.bidId), o]));
  return bids.flatMap((b) => {
    const ad = adById.get(idStr(b.adId));
    if (!ad) return [];
    const order = orderByBid.get(idStr(b._id)) ?? null;
    return [{
      id: idStr(b._id),
      adId: String(ad.adId),
      adTitle: ad.title,
      adImage: ad.images[0] ? imageUrl(ad.images[0], 'thumb') : '',
      askingPrice: ad.maxPrice,
      amount: b.amount,
      status: buyerStatus(b, ad),
      expiresAt: bidExpiresAt(b).toISOString(),
      createdAt: b.createdAt.toISOString(),
      orderId: order ? idStr(order._id) : null,
      orderStatus: order?.status ?? null,
      revisionsLeft: Math.max(0, MAX_REVISIONS - b.revisions),
    }];
  });
}

/** Seller dashboard: only bids that meet the seller's minimum, anonymised, highest first. */
export async function sellerAdViews(ads: IAd[]): Promise<SellerAd[]> {
  const info = await sellerInfo(ads.map((a) => a.sellerId));
  return Promise.all(
    ads.map(async (ad) => {
      const bids = await eligibleBidsFor(ad);
      const orders = await Order.find({ bidId: { $in: bids.map((b) => b._id) } }).lean();
      const orderByBid = new Map(orders.map((o) => [idStr(o.bidId), o]));
      return {
        ad: { ...toAdPublic(ad, info, idStr(ad.sellerId), null), minPrice: ad.minPrice, maxPrice: ad.maxPrice },
        bids: bids.map((b) => {
          const o = orderByBid.get(idStr(b._id));
          return {
            id: idStr(b._id),
            alias: `Bidder ${alias(ad.adId, b.buyerId)}`,
            amount: b.amount,
            createdAt: b.createdAt.toISOString(),
            expiresAt: bidExpiresAt(b).toISOString(),
            won: b.state === 'won',
            orderId: o ? idStr(o._id) : null,
            orderStatus: o?.status ?? null,
          };
        }),
      };
    }),
  );
}

// ---------- orders ----------
export async function orderView(o: IOrder, role: 'buyer' | 'seller'): Promise<OrderView> {
  const [ad, seller] = await Promise.all([Ad.findById(o.adId).lean(), User.findById(o.sellerId).select('name').lean()]);
  return {
    id: idStr(o._id),
    adId: String(ad?.adId ?? ''),
    adTitle: ad?.title ?? 'Item',
    adImage: ad?.images[0] ? imageUrl(ad.images[0], 'thumb') : '',
    amount: o.amount,
    status: o.status,
    role,
    counterpart: role === 'buyer' ? seller?.name ?? 'Seller' : `Bidder ${alias(ad?.adId ?? '', o.buyerId)}`,
    pickupArea: localityById(ad?.localityId)?.name ?? 'Nearby',
    payDeadline: o.payDeadline.toISOString(),
    timeline: o.events.map((e) => ({ at: e.at.toISOString(), label: e.label })),
    delivery: await deliveryView(o, role),
    payment: await paymentView(o, role),
  };
}

export { isEligible };
