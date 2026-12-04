import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { rzpDemo, rzpEnv } from './env';
import { HttpError } from './errors';

/*
 * Thin client for the Razorpay REST API (no SDK, so nothing to install). Auth = HTTP Basic (key id : key secret).
 * Escrow uses Razorpay Route "hold" transfers:
 *   1. createOrder   with a transfer to the seller's linked account, on_hold = true
 *   2. Checkout      buyer pays; Razorpay captures
 *   3. releaseTransfer(on_hold = false)  when the buyer accepts the item   (or)   refundPayment(reverse_all) to give it back
 * With no keys (demo mode) every call below is simulated so the whole flow can be tried without money.
 * Field names follow the public Razorpay docs; if your account differs, this file is the only place to adjust.
 */

export const toPaise = (rupees: number) => Math.round(rupees * 100);

async function call<T>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(rzpEnv.baseUrl + path, {
      method,
      headers: {
        'content-type': 'application/json',
        authorization: 'Basic ' + Buffer.from(`${rzpEnv.keyId}:${rzpEnv.keySecret}`).toString('base64'),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    console.error('Razorpay request failed', path, e);
    throw new HttpError(502, 'The payment provider is not reachable right now. Please try again in a minute.');
  }
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    const err = (data?.error ?? {}) as { description?: string };
    console.error('Razorpay error', res.status, method, path, JSON.stringify(data));
    throw new HttpError(res.status >= 400 && res.status < 500 ? 422 : 502, err.description || 'The payment provider could not handle this request.');
  }
  return data as T;
}

export type RzpOrder = { id: string };

/** Creates the Razorpay order the checkout pays against. `sellerAccount` + `sellerPaise` = escrowed (held) transfer. */
export async function createOrder(a: {
  totalPaise: number; receipt: string; notes: Record<string, string>; sellerAccount: string | null; sellerPaise: number;
}): Promise<RzpOrder> {
  if (rzpDemo()) return { id: `order_demo_${randomBytes(7).toString('hex')}` };
  return call<RzpOrder>('POST', '/v1/orders', {
    amount: a.totalPaise,
    currency: 'INR',
    receipt: a.receipt,
    notes: a.notes,
    transfers: a.sellerAccount
      ? [{ account: a.sellerAccount, amount: a.sellerPaise, currency: 'INR', notes: a.notes, on_hold: true }]
      : undefined,
  });
}

export type RzpPayment = { id: string; order_id: string; amount: number; currency: string; status: string };

export async function fetchPayment(paymentId: string): Promise<RzpPayment> {
  return call<RzpPayment>('GET', `/v1/payments/${encodeURIComponent(paymentId)}`);
}

/** Payments made against one Razorpay order (used to recover when the browser closed before we heard back). */
export async function orderPayments(rzpOrderId: string): Promise<RzpPayment[]> {
  if (rzpDemo()) return [];
  const r = await call<{ items?: RzpPayment[] }>('GET', `/v1/orders/${encodeURIComponent(rzpOrderId)}/payments`);
  return r.items ?? [];
}

/** If the account is set to manual capture the payment arrives as "authorized": capture it for the exact amount. */
export async function capturePayment(paymentId: string, paise: number): Promise<void> {
  await call('POST', `/v1/payments/${encodeURIComponent(paymentId)}/capture`, { amount: paise, currency: 'INR' });
}

/** The held transfer Razorpay created for a payment (its id is what we release). */
export async function findTransferId(paymentId: string): Promise<string | null> {
  const r = await call<{ items?: { id: string }[] }>('GET', `/v1/payments/${encodeURIComponent(paymentId)}/transfers`);
  return r.items?.[0]?.id ?? null;
}

/** Release the hold: the seller's linked account can now be settled. Safe to repeat. */
export async function releaseTransfer(transferId: string): Promise<void> {
  await call('PATCH', `/v1/transfers/${encodeURIComponent(transferId)}`, { on_hold: false });
}

/** Full refund to the buyer. `reverse_all` also pulls the held transfer back from the seller's linked account. */
export async function refundPayment(paymentId: string, paise: number, paymentDocId: string): Promise<string> {
  // Razorpay has no idempotency key for refunds, so look for one we already made for this payment first.
  const existing = await call<{ items?: { id: string; notes?: Record<string, string> }[] }>(
    'GET', `/v1/payments/${encodeURIComponent(paymentId)}/refunds`,
  );
  const mine = existing.items?.find((r) => r.notes?.paymentDoc === paymentDocId);
  if (mine) return mine.id;
  const r = await call<{ id: string }>('POST', `/v1/payments/${encodeURIComponent(paymentId)}/refund`, {
    amount: paise, speed: 'normal', reverse_all: 1, notes: { paymentDoc: paymentDocId },
  });
  return r.id;
}

// ---------- signatures ----------
const safeEq = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const hmac = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex');

/** Checkout handler result: HMAC-SHA256(order_id|payment_id, key secret). */
export function validCheckoutSignature(rzpOrderId: string, rzpPaymentId: string, signature: string): boolean {
  if (!rzpEnv.keySecret || !signature) return false;
  return safeEq(hmac(rzpEnv.keySecret, `${rzpOrderId}|${rzpPaymentId}`), signature);
}

/** Webhook: HMAC-SHA256(raw body, webhook secret) in the X-Razorpay-Signature header. */
export function validWebhookSignature(raw: string, signature: string | null): boolean {
  if (!rzpEnv.webhookSecret || !signature) return false;
  return safeEq(hmac(rzpEnv.webhookSecret, raw), signature);
}
