import { BID_TTL } from './env';
import type { IAd, IBid } from './models';

export const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export const bidExpiresAt = (b: Pick<IBid, 'updatedAt'>) => new Date(+b.updatedAt + BID_TTL);
export const isExpired = (b: Pick<IBid, 'updatedAt'>) => Date.now() > +bidExpiresAt(b);

/** Does the bid meet the seller's minimum (and is it still valid)? Only these are ever shown to the seller. */
export const isEligible = (ad: Pick<IAd, 'minPrice'>, b: Pick<IBid, 'amount' | 'updatedAt'>) =>
  b.amount >= ad.minPrice && !isExpired(b);

/** Short, per-ad anonymous name so a seller cannot correlate one buyer across ads. */
export function alias(adId: number | string, buyerId: unknown): string {
  let h = 0;
  for (const c of `${adId}:${String(buyerId)}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h.toString(36).toUpperCase().slice(0, 4).padEnd(4, 'X');
}
