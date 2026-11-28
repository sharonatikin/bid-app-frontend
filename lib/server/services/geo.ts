import { HttpError } from '../errors';
import { GeoAudit, GeoFence, LocationCheck, type IGeoFence, type IUser } from '../models';
import { maskPhone } from '../phone';
import { rateLimit } from '../rate';

/*
 * Geographic eligibility for bidding: ONE fence (centre + radius) in ONE MongoDB document, read by the website
 * and the WhatsApp bot alike. A person must have a recent location check that was inside the fence.
 *
 * Be honest about what this proves: a browser GPS fix or a WhatsApp location message is what the device REPORTS.
 * Both can be faked (mock-location apps, developer tools, VPN-style GPS spoofers, a pin dropped on the map).
 * This is "basic geographic eligibility", not proof of physical presence. The extra checks below (accuracy limit,
 * rate limit, impossible-travel check, short expiry, no named places on WhatsApp) raise the cost of faking it; they
 * do not make it spoof-proof. Strong presence checks need something else (e.g. a handover code at the meeting).
 */

export type Channel = 'web' | 'whatsapp';
export type Fence = Pick<IGeoFence, 'name' | 'lat' | 'lng' | 'radiusKm' | 'enabled' | 'ttlMinutes' | 'maxAccuracyM' | 'version' | 'updatedAt'> & {
  updatedBy: string | null;
};

const EARTH_KM = 6371.0088;
const MAX_AGE_MS = 10 * 60_000; // a WhatsApp location message older than this is stale
const MAX_SPEED_KMH = 500; // faster than this between two checks = not a real person moving
const CACHE_MS = 10_000; // other server instances see a change within this long; this one sees it at once

export const haversineKm = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** Real numbers only (never strings), in range, and not the (0,0) "no fix" placeholder. */
export function validCoords(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  return { lat, lng };
}

// ---------------------------------------------------------------------------
// Central configuration (cached; every update invalidates the cache)
// ---------------------------------------------------------------------------
const g = globalThis as unknown as { __fence?: { at: number; v: Fence } };

const toFence = (d: Partial<IGeoFence> | null): Fence => ({
  name: d?.name ?? '',
  lat: d?.lat ?? 0,
  lng: d?.lng ?? 0,
  radiusKm: d?.radiusKm ?? 5,
  enabled: d?.enabled ?? false, // nothing configured = no restriction
  ttlMinutes: d?.ttlMinutes ?? 60,
  maxAccuracyM: d?.maxAccuracyM ?? 1000,
  version: d?.version ?? 0,
  updatedAt: d?.updatedAt ?? new Date(0),
  updatedBy: d?.updatedBy ? String(d.updatedBy) : null,
});

export async function getFence(): Promise<Fence> {
  if (g.__fence && Date.now() - g.__fence.at < CACHE_MS) return g.__fence.v;
  const v = toFence(await GeoFence.findById('main').lean());
  g.__fence = { at: Date.now(), v };
  return v;
}
export const invalidateFence = () => { g.__fence = undefined; };

type FenceInput = { name?: unknown; lat?: unknown; lng?: unknown; radiusKm?: unknown; enabled?: unknown; ttlMinutes?: unknown; maxAccuracyM?: unknown };
const inRange = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

export async function updateFence(admin: IUser, input: FenceInput, ip: string): Promise<Fence> {
  if (typeof input.enabled !== 'boolean') throw new HttpError(422, 'enabled must be true or false');
  const name = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim() : '';
  if (name.length < 2 || name.length > 80) throw new HttpError(422, 'Give the area a name (2 to 80 characters).');
  const c = validCoords(input.lat, input.lng);
  if (!c) throw new HttpError(422, 'Latitude must be -90..90 and longitude -180..180.');
  if (!inRange(input.radiusKm, 0.1, 500)) throw new HttpError(422, 'Radius must be between 0.1 and 500 km.');
  if (!inRange(input.ttlMinutes, 1, 1440)) throw new HttpError(422, 'Verification validity must be 1 to 1440 minutes.');
  if (!inRange(input.maxAccuracyM, 10, 5000)) throw new HttpError(422, 'Maximum GPS error must be 10 to 5000 metres.');

  const before = await GeoFence.findById('main').lean();
  const set = {
    name, lat: c.lat, lng: c.lng, radiusKm: input.radiusKm, enabled: input.enabled,
    ttlMinutes: input.ttlMinutes, maxAccuracyM: input.maxAccuracyM, updatedAt: new Date(), updatedBy: admin._id,
  };
  const after = await GeoFence.findOneAndUpdate(
    { _id: 'main' },
    { $set: set, $inc: { version: 1 } }, // any change invalidates earlier location checks
    { upsert: true, returnDocument: 'after' },
  ).lean();
  await GeoAudit.create({
    adminId: admin._id, adminPhoneMasked: maskPhone(admin.phone), ip,
    before: before ? { name: before.name, lat: before.lat, lng: before.lng, radiusKm: before.radiusKm, enabled: before.enabled, ttlMinutes: before.ttlMinutes, maxAccuracyM: before.maxAccuracyM } : null,
    after: set,
  });
  invalidateFence();
  return toFence(after);
}

export async function recentAudit(limit = 20) {
  const rows = await GeoAudit.find({}).sort({ at: -1 }).limit(limit).lean();
  return rows.map((r) => ({ at: r.at.toISOString(), admin: r.adminPhoneMasked, before: r.before, after: r.after }));
}

// ---------------------------------------------------------------------------
// Location checks
// ---------------------------------------------------------------------------
export type LocationStatus = {
  enabled: boolean;
  areaName: string;
  radiusKm: number;
  verified: boolean; // true when no restriction applies, or you have a valid check inside the area
  expiresAt: string | null;
  validMinutes: number;
};

const latestCheck = (userId: IUser['_id']) => LocationCheck.findOne({ userId }).sort({ sourceAt: -1, verifiedAt: -1 }).lean();

export async function locationStatus(user: IUser | null): Promise<LocationStatus> {
  const f = await getFence();
  const base = { enabled: f.enabled, areaName: f.name, radiusKm: f.radiusKm, validMinutes: f.ttlMinutes };
  if (!f.enabled) return { ...base, verified: true, expiresAt: null };
  const c = user ? await latestCheck(user._id) : null;
  const ok = !!c && c.inside && c.fenceVersion === f.version && +c.expiresAt > Date.now();
  return { ...base, verified: ok, expiresAt: ok ? c!.expiresAt.toISOString() : null };
}

type Reading = { lat: unknown; lng: unknown; accuracyM?: unknown; sourceAt?: Date };

/** Check a reported position against the fence and remember the result. Throws HttpError for unusable input. */
export async function recordLocation(user: IUser, channel: Channel, r: Reading): Promise<LocationStatus & { inside: boolean; ignored?: boolean }> {
  const f = await getFence();
  if (!f.enabled) return { ...(await locationStatus(user)), inside: true };

  // limits how fast someone can probe where the edge is
  if (!rateLimit(`geo:${user._id}`, 20, 10 * 60_000)) throw new HttpError(429, 'Too many location checks. Please wait a few minutes.', 'LOCATION_RATE');

  const c = validCoords(r.lat, r.lng);
  if (!c) throw new HttpError(422, 'That location is not valid. Please try again.', 'LOCATION_INVALID');

  let accuracyM: number | null = null;
  if (r.accuracyM !== undefined && r.accuracyM !== null) {
    if (typeof r.accuracyM !== 'number' || !Number.isFinite(r.accuracyM) || r.accuracyM < 0) throw new HttpError(422, 'That location is not valid. Please try again.', 'LOCATION_INVALID');
    if (r.accuracyM > f.maxAccuracyM) {
      throw new HttpError(422, `Your location is too imprecise (about ${Math.round(r.accuracyM)} m off). Turn on precise location / GPS and try again.`, 'LOCATION_INACCURATE');
    }
    accuracyM = r.accuracyM;
  }

  const now = new Date();
  const sourceAt = r.sourceAt ?? now;
  if (Number.isNaN(+sourceAt) || +sourceAt > +now + 5 * 60_000) throw new HttpError(422, 'That location message has an invalid time.', 'LOCATION_INVALID');
  if (+now - +sourceAt > MAX_AGE_MS) throw new HttpError(422, 'That location is too old. Please send it again now.', 'LOCATION_STALE');

  const prev = await latestCheck(user._id);
  if (prev) {
    // messages can arrive out of order: an older reading never overrides a newer one
    if (+sourceAt < +prev.sourceAt) return { ...(await locationStatus(user)), inside: prev.inside, ignored: true };
    // two readings that imply impossible speed: one of them is not a real position
    const hours = Math.max(+sourceAt - +prev.sourceAt, 2 * 60_000) / 3_600_000;
    if (haversineKm(prev, c) / hours > MAX_SPEED_KMH) {
      throw new HttpError(403, 'Your location changed too fast to be real. Please try again in a little while.', 'LOCATION_SUSPICIOUS');
    }
  }

  const distanceKm = haversineKm(c, f);
  const inside = distanceKm <= f.radiusKm; // exactly on the boundary counts as inside
  await LocationCheck.create({
    userId: user._id, channel,
    lat: Math.round(c.lat * 1000) / 1000, lng: Math.round(c.lng * 1000) / 1000, // ~100 m: enough to audit, less sensitive to keep
    accuracyM, distanceKm: Math.round(distanceKm * 100) / 100, inside, fenceVersion: f.version,
    sourceAt, verifiedAt: now, expiresAt: new Date(+now + f.ttlMinutes * 60_000),
  });
  return { ...(await locationStatus(user)), inside };
}

/** Call before any restricted buyer action. No-op while the restriction is off. */
export async function assertLocationOk(user: IUser, channel: Channel): Promise<void> {
  const f = await getFence();
  if (!f.enabled) return;
  const c = await latestCheck(user._id);
  const how = channel === 'whatsapp'
    ? 'Tap the 📎 attach icon → *Location* → *Send your current location*, then send your bid again.'
    : 'Allow location access on this page and press "Verify my location".';
  if (!c || c.fenceVersion !== f.version) {
    throw new HttpError(403, `To bid, we need to confirm you are within ${f.name} (${f.radiusKm} km). ${how}`, 'LOCATION_REQUIRED');
  }
  if (+c.expiresAt <= Date.now()) {
    throw new HttpError(403, `Your location check has expired. ${how}`, 'LOCATION_EXPIRED');
  }
  if (!c.inside) {
    throw new HttpError(403, `Bidding is limited to people within ${f.radiusKm} km of ${f.name}, and your last location was outside it. If you have moved, check your location again.`, 'LOCATION_OUTSIDE');
  }
}
