import { env, MAX_IMAGES } from '../env';
import { HttpError } from '../errors';
import { Ad, Counter, Order, type IAd, type IUser } from '../models';
import { LOCALITIES, distanceKm } from '@/lib/localities';

const nextAdId = async () =>
  (await Counter.findOneAndUpdate({ _id: 'ad' }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' }).lean())!.seq;

export type NewAd = { title: string; description: string; imageKeys: string[]; minPrice: number; maxPrice: number };

export async function createAd(seller: IUser, input: NewAd): Promise<IAd> {
  const title = input.title.trim();
  const description = input.description.trim();
  if (title.length < 3 || title.length > 80) throw new HttpError(422, 'The title should be 3 to 80 characters.');
  if (description.length < 5 || description.length > 1000) throw new HttpError(422, 'The description should be 5 to 1000 characters.');
  if (!Number.isInteger(input.minPrice) || !Number.isInteger(input.maxPrice) || input.minPrice < 1)
    throw new HttpError(422, 'Prices must be whole rupees of at least ₹1.');
  if (input.maxPrice < input.minPrice) throw new HttpError(422, 'The upper price must not be lower than the minimum.');
  if (input.maxPrice > 10_000_000) throw new HttpError(422, 'That price is too high.');
  if (input.imageKeys.length < 1) throw new HttpError(422, 'Add at least one photo.');
  if (input.imageKeys.length > MAX_IMAGES) throw new HttpError(422, `You can add up to ${MAX_IMAGES} photos.`);
  if (!seller.localityId) throw new HttpError(422, 'Choose your area first.');
  if (!seller.consentAt) throw new HttpError(422, 'Please accept the rules first.');

  const ad = await Ad.create({
    adId: await nextAdId(),
    sellerId: seller._id,
    title,
    description,
    images: input.imageKeys,
    minPrice: input.minPrice,
    maxPrice: input.maxPrice,
    localityId: seller.localityId,
    status: env.autoPublish ? 'active' : 'pending',
  });
  return ad.toObject();
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Public listing: ads in the viewer's radius (by locality), optionally filtered by text. Sorting happens in the views. */
export async function listPublic(opts: { q?: string; from?: { lat: number; lng: number } | null; radius?: number }) {
  const filter: Record<string, unknown> = { status: { $in: ['active', 'reserved'] } };
  if (opts.from && opts.radius && opts.radius > 0) {
    const ids = LOCALITIES.filter((l) => distanceKm(opts.from!.lat, opts.from!.lng, l.lat, l.lng) <= opts.radius!).map((l) => l.id);
    filter.localityId = { $in: ids };
  }
  if (opts.q) {
    const rx = new RegExp(escapeRegex(opts.q.slice(0, 60)), 'i'); // escaped: user input is never a pattern
    filter.$or = [{ title: rx }, { description: rx }];
  }
  return Ad.find(filter).sort({ createdAt: -1 }).limit(500).lean();
}

export const getAdByNumber = (adId: number) => Ad.findOne({ adId }).lean();
export const sellerAds = (userId: IUser['_id']) =>
  Ad.find({ sellerId: userId, status: { $nin: ['removed'] } }).sort({ createdAt: -1 }).lean();

/** Seller takes the ad down. Not allowed while a buyer has an order in progress. */
export async function removeAd(seller: IUser, adId: number) {
  const ad = await Ad.findOne({ adId, sellerId: seller._id }).lean();
  if (!ad || ad.status === 'removed') throw new HttpError(404, "I couldn't find that ad among yours.");
  if (ad.status === 'reserved' || ad.status === 'sold') {
    throw new HttpError(409, 'This ad has an order in progress, so it can\'t be removed now. Cancel the order first if the buyer has not paid.');
  }
  await Ad.updateOne({ _id: ad._id, status: { $in: ['active', 'pending', 'hidden'] } }, { $set: { status: 'removed' } });
  return ad;
}

/** Seller sold it outside the app. Only for ads with no active order. */
export async function markSoldOffline(seller: IUser, adId: number) {
  const ad = await Ad.findOne({ adId, sellerId: seller._id }).lean();
  if (!ad || ad.status === 'removed') throw new HttpError(404, "I couldn't find that ad among yours.");
  if (ad.status !== 'active') throw new HttpError(409, 'That ad is not open for bids right now.');
  const open = await Order.countDocuments({ adId: ad._id, status: { $in: ['awaiting_payment', 'in_escrow', 'handed_over', 'disputed'] } });
  if (open) throw new HttpError(409, 'This ad has an order in progress.');
  await Ad.updateOne({ _id: ad._id, status: 'active' }, { $set: { status: 'sold' } });
  return ad;
}

export async function setAdStatusAdmin(adId: number, status: IAd['status']) {
  return (await Ad.updateOne({ adId }, { $set: { status } })).matchedCount === 1;
}
