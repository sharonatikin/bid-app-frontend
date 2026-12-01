import { porterDryRun, porterEnv } from './env';
import { HttpError } from './errors';
import { haversineKm } from './services/geo';

/*
 * Thin client for Porter's delivery API (https://porter.in/api-integrations).
 *   POST /v1/get_quote          fare + serviceability between two points
 *   POST /v1/orders/create      book a rider (one pickup, one drop; Porter allows 2-wheelers on this API)
 *   GET  /v1/orders/{id}        track (Porter limits this to ~1 call per minute per order)
 *   POST /v1/orders/{id}/cancel cancel
 * Auth is the `x-api-key` header. Field names follow Porter's published SDK/docs; if your account's docs differ,
 * this file is the only place to adjust. With no PORTER_API_KEY everything below runs as a dry-run (fake data).
 */

export type PorterContact = { name: string; phone: string }; // phone = digits with country code, e.g. 919876543210
export type PorterPoint = {
  lat: number; lng: number; address: string; landmark: string; pincode: string; contact: PorterContact;
};
export type PorterStatus = 'accepted' | 'live' | 'delivered' | 'cancelled' | 'reopened' | 'unknown';

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(porterEnv.baseUrl + path, {
      method,
      headers: { 'content-type': 'application/json', 'x-api-key': porterEnv.apiKey },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    console.error('Porter request failed', path, e);
    throw new HttpError(502, 'Porter is not reachable right now. Please try again in a minute.');
  }
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    console.error('Porter error', res.status, path, data);
    const msg = typeof data?.message === 'string' ? data.message : typeof data?.error === 'string' ? data.error : '';
    throw new HttpError(res.status === 422 || res.status === 400 ? 422 : 502, msg || 'Porter could not handle this request.');
  }
  return data as T;
}

const intl = (phone: string) => ({ country_code: `+${phone.slice(0, phone.length - 10)}`, number: phone.slice(-10) });

/** Fare in whole rupees for a two-wheeler between the two points. Throws 422 if Porter cannot serve the route. */
export async function getQuote(from: { lat: number; lng: number }, to: { lat: number; lng: number }, customer: PorterContact): Promise<number> {
  if (porterDryRun()) return Math.round(30 + 9 * haversineKm(from, to));
  type Q = { vehicles?: { fare?: { minor_amount?: number } }[] };
  const r = await call<Q>('POST', '/v1/get_quote', {
    pickup_details: { lat: from.lat, lng: from.lng },
    drop_details: { lat: to.lat, lng: to.lng },
    customer: { name: customer.name, mobile: intl(customer.phone) },
  });
  const minor = r.vehicles?.map((v) => v.fare?.minor_amount).filter((n): n is number => typeof n === 'number')[0];
  if (minor === undefined) throw new HttpError(422, 'Porter does not deliver between these two places.');
  return Math.round(minor / 100); // Porter quotes in paise
}

const addr = (p: PorterPoint) => ({
  address: {
    apartment_address: p.address.slice(0, 60),
    street_address1: p.address.slice(60, 120) || p.address.slice(0, 60),
    street_address2: '',
    landmark: p.landmark,
    city: porterEnv.city,
    state: porterEnv.state,
    pincode: p.pincode,
    country: 'India',
    lat: p.lat,
    lng: p.lng,
    contact_details: { name: p.contact.name, phone_number: `+${p.contact.phone}` },
  },
});

export type PorterBooking = { orderId: string; trackingUrl: string | null; fare: number | null };

/** `requestId` is our idempotency key: retrying the same order never books two riders. */
export async function createOrder(requestId: string, pickup: PorterPoint, drop: PorterPoint, note: string): Promise<PorterBooking> {
  if (porterDryRun()) return { orderId: `DRY-${requestId.slice(-8)}`, trackingUrl: null, fare: null };
  type C = { order_id?: string; tracking_url?: string; estimated_fare_details?: { minor_amount?: number } };
  const r = await call<C>('POST', '/v1/orders/create', {
    request_id: requestId,
    delivery_instructions: { instructions_list: [{ type: 'text', description: note }] },
    pickup_details: addr(pickup),
    drop_details: addr(drop),
    additional_comments: note,
  });
  if (!r.order_id) throw new HttpError(502, 'Porter did not confirm the booking. Please try again.');
  const minor = r.estimated_fare_details?.minor_amount;
  return { orderId: r.order_id, trackingUrl: r.tracking_url ?? null, fare: typeof minor === 'number' ? Math.round(minor / 100) : null };
}

export async function cancelOrder(porterOrderId: string): Promise<void> {
  if (porterDryRun()) return;
  await call('POST', `/v1/orders/${encodeURIComponent(porterOrderId)}/cancel`, {});
}

/** Porter's wording -> ours. Used by both the webhook and the manual refresh. */
export function mapStatus(raw: unknown): PorterStatus {
  const s = String(raw ?? '').toLowerCase();
  if (s.includes('accept') || s.includes('assign')) return 'accepted';
  if (s.includes('live') || s.includes('start') || s.includes('pick') || s.includes('transit')) return 'live';
  if (s.includes('end') || s.includes('deliver') || s.includes('complete')) return 'delivered';
  if (s.includes('cancel')) return 'cancelled';
  if (s.includes('reopen')) return 'reopened';
  return 'unknown';
}

export async function trackOrder(porterOrderId: string): Promise<PorterStatus> {
  if (porterDryRun()) return 'accepted';
  const r = await call<{ status?: string }>('GET', `/v1/orders/${encodeURIComponent(porterOrderId)}`);
  return mapStatus(r.status);
}
