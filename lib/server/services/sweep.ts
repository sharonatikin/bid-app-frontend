import { Conversation, LocationCheck, Order, Otp, Processed, Session } from '../models';
import { connect } from '../db';
import { cancelOrder } from './orders';
import { retryPayments } from './payments';

/** Housekeeping: lapse unpaid orders (re-opening the ad), finish pending payouts/refunds, and delete old codes, sessions, drafts and webhook ids. */
export async function sweep() {
  await connect();
  const now = Date.now();
  const due = await Order.find({ status: 'awaiting_payment', payDeadline: { $lt: new Date(now) } }).select('_id').lean();
  for (const o of due) {
    await cancelOrder(o._id, 'Payment window expired', null).catch(() => undefined); // already handled elsewhere = fine
  }
  await retryPayments().catch((e) => console.error('payment retry failed', e)); // pending releases/refunds, unconfirmed payments
  await Promise.all([
    Otp.deleteMany({ expiresAt: { $lt: new Date(now - 3_600_000) } }),
    Session.deleteMany({ expiresAt: { $lt: new Date(now) } }),
    Conversation.deleteMany({ updatedAt: { $lt: new Date(now - 24 * 3_600_000) } }),
    LocationCheck.deleteMany({ verifiedAt: { $lt: new Date(now - 30 * 24 * 3_600_000) } }), // location data is not kept long
    Processed.deleteMany({ createdAt: { $lt: new Date(now - 7 * 24 * 3_600_000) } }),
  ]);
}

// Also run on demand (cheap, throttled) so a missed timer never leaves an expired order hanging.
const g = globalThis as unknown as { __lastSweep?: number; __sweeping?: boolean };
export function maybeSweep() {
  if (g.__sweeping || Date.now() - (g.__lastSweep ?? 0) < 30_000) return;
  g.__lastSweep = Date.now();
  g.__sweeping = true;
  sweep().catch((e) => console.error('sweep failed', e)).finally(() => { g.__sweeping = false; });
}

export function startSweeper() {
  setInterval(() => maybeSweep(), 60_000).unref();
}
