import { randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import { demoPaymentsAllowed, env, rzpDemo, rzpEnv } from '../env';
import { HttpError } from '../errors';
import { Ad, Order, Payment, User, type IOrder, type IPayment, type IUser } from '../models';
import { notifyUserId } from '../notify';
import * as porter from '../porter';
import { rateLimit } from '../rate';
import * as rzp from '../razorpay';
import { inr } from '../rules';
import type { PaymentView } from '../../types';
import { orderFor, type Role } from './orders';

/*
 * Escrow with Razorpay Route.
 *   buyer pays (item price + Porter fee, if home delivery) --> Razorpay captures
 *   item price is a transfer to the seller's linked account, ON HOLD   (the Porter fee stays with us)
 *   buyer accepts the item --> hold released --> Razorpay settles the seller
 *   dispute resolved for the buyer / order no longer valid --> full refund (the held transfer is reversed)
 * Every step is one atomic update that checks the current state, so a double click, a retried webhook or the browser
 * callback racing the webhook can never take money twice, release twice or skip a step. Release and refund are stored
 * as intents (releaseRequestedAt / refundRequestedAt) and retried by the sweep until Razorpay confirms.
 */

const fire = (p: Promise<unknown>) => void p.catch((e) => console.error('notification failed', e));
const link = (o: Pick<IOrder, '_id'>) => `${env.publicBaseUrl}/orders/${o._id}`;
const event = (label: string) => ({ at: new Date(), label });
const LEASE_MS = 60_000; // one worker at a time per payment; a crashed worker's claim lapses after this
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

export type Checkout = {
  demo: boolean;
  keyId: string;
  rzpOrderId: string;
  amountPaise: number;
  currency: 'INR';
  itemAmount: number;
  deliveryFee: number;
  total: number;
  title: string;
  prefill: { name: string; contact: string };
};

/** The buyer changed how they want the item, so any checkout already opened for the old price must not be honoured. */
export async function voidOpenPayments(orderId: IOrder['_id']) {
  await Payment.updateMany({ orderId, state: 'created' }, { $set: { state: 'void' } });
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Start a payment (buyer)
// ---------------------------------------------------------------------------------------------------------------
export async function startPayment(user: IUser, idStr: string): Promise<Checkout> {
  if (rzpDemo() && !demoPaymentsAllowed()) throw new HttpError(503, 'Payments are not switched on yet. Please try again later.');
  const { order: cur, role } = await orderFor(user, idStr);
  if (role !== 'buyer') throw new HttpError(409, 'Only the buyer can pay');
  if (cur.status !== 'awaiting_payment' || +cur.payDeadline <= Date.now()) throw new HttpError(409, 'This order can no longer be paid');
  if (!rateLimit(`paystart:${user._id}`, 20, 10 * 60_000)) throw new HttpError(429, 'Too many tries. Please wait a few minutes.');

  // Home delivery: both spots must be set and the fare known BEFORE paying, so the buyer pays one clear total.
  const porterMode = cur.fulfilment === 'porter';
  let deliveryFee = 0;
  if (porterMode) {
    const d = cur.delivery;
    if (!d?.drop) throw new HttpError(422, 'Set your drop location first.');
    if (!d.pickup) throw new HttpError(409, 'Waiting for the seller to set the pickup location.');
    if (d.status !== 'ready') throw new HttpError(409, 'Delivery is not ready to be paid for yet.');
    let fare = d.fare;
    if (fare === null) {
      fare = await porter.getQuote(d.pickup, d.drop, { name: user.name ?? 'Customer', phone: user.phone });
      const ok = await Order.updateOne({ _id: cur._id, status: 'awaiting_payment', 'delivery.status': 'ready', 'delivery.fare': null }, { $set: { 'delivery.fare': fare, 'delivery.error': null } });
      if (!ok.matchedCount) throw new HttpError(409, 'The delivery changed. Please try again.');
    }
    deliveryFee = fare;
  }

  const provider = rzpDemo() ? 'demo' : 'razorpay';
  const seller = await User.findById(cur.sellerId).select('razorpayAccountId').lean();
  if (provider === 'razorpay' && !seller?.razorpayAccountId) {
    if (rateLimit(`payout-setup:${cur.sellerId}`, 1, 6 * 3_600_000)) {
      fire(notifyUserId(cur.sellerId, 'payment', 'A buyer is ready to pay for your item, but your payout account is not set up yet. Please contact support to finish payout setup.'));
    }
    throw new HttpError(409, 'The seller is still setting up payouts. We have let them know; please try again soon.', 'SELLER_PAYOUT_SETUP');
  }

  const total = cur.amount + deliveryFee;
  const fulfilment = porterMode ? 'porter' : 'pickup';
  let pay = await Payment.findOne({ orderId: cur._id, state: 'created', total, fulfilment, provider }).lean();
  if (!pay) {
    const ad = await Ad.findById(cur.adId).select('adId title').lean();
    const notes = { orderId: String(cur._id), adId: String(ad?.adId ?? ''), fulfilment };
    const ro = await rzp.createOrder({
      totalPaise: rzp.toPaise(total),
      receipt: `ord_${cur._id}`,
      notes,
      sellerAccount: provider === 'razorpay' ? seller!.razorpayAccountId : null,
      sellerPaise: rzp.toPaise(cur.amount),
    });
    pay = (await Payment.create({
      orderId: cur._id, buyerId: cur.buyerId, sellerId: cur.sellerId, provider, rzpOrderId: ro.id,
      itemAmount: cur.amount, deliveryFee, total, fulfilment, state: 'created',
    })).toObject();
  }
  await Payment.updateMany({ orderId: cur._id, state: 'created', _id: { $ne: pay._id } }, { $set: { state: 'void' } });

  const ad = await Ad.findById(cur.adId).select('title').lean();
  return {
    demo: provider === 'demo',
    keyId: rzpEnv.keyId,
    rzpOrderId: pay.rzpOrderId,
    amountPaise: rzp.toPaise(total),
    currency: 'INR',
    itemAmount: cur.amount,
    deliveryFee,
    total,
    title: ad?.title ?? 'Item',
    prefill: { name: user.name ?? '', contact: `+${user.phone}` }, // their own number, to save typing in Checkout
  };
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Payment made: confirm (browser callback) or hear about it (webhook / sweep). All three end up in settle().
// ---------------------------------------------------------------------------------------------------------------
export async function confirmPayment(user: IUser, idStr: string, input: Record<string, unknown>): Promise<void> {
  const { role, order } = await orderFor(user, idStr);
  if (role !== 'buyer') throw new HttpError(409, 'Only the buyer can pay');
  const rzpOrderId = typeof input.razorpay_order_id === 'string' ? input.razorpay_order_id : '';
  const rzpPaymentId = typeof input.razorpay_payment_id === 'string' ? input.razorpay_payment_id : '';
  const signature = typeof input.razorpay_signature === 'string' ? input.razorpay_signature : '';
  const pay = rzpOrderId ? await Payment.findOne({ orderId: order._id, buyerId: user._id, rzpOrderId }).lean() : null;
  if (!pay || !rzpPaymentId || pay.provider !== 'razorpay') throw new HttpError(422, 'We could not match this payment to your order.');
  if (!rzp.validCheckoutSignature(rzpOrderId, rzpPaymentId, signature)) throw new HttpError(422, 'The payment could not be verified.');
  await settle(rzpOrderId, rzpPaymentId);
}

/** Local testing only (no Razorpay keys): the old "Pay (demo)" button. Goes through the very same settle() as a real payment. */
export async function payDemo(user: IUser, idStr: string): Promise<void> {
  if (!rzpDemo()) throw new HttpError(409, 'Use the Pay button on the order page.');
  const c = await startPayment(user, idStr);
  await settle(c.rzpOrderId, `pay_demo_${randomBytes(6).toString('hex')}`);
}

/**
 * Money for `rzpOrderId` has been paid. Idempotent: safe to call from the browser, the webhook and the sweep at once.
 * Never trusts the caller: for real payments it asks Razorpay for the payment and checks order id, amount and status.
 */
export async function settle(rzpOrderId: string, rzpPaymentId: string): Promise<void> {
  const known = await Payment.findOne({ rzpOrderId }).lean();
  if (!known) return; // not one of ours

  if (known.provider === 'razorpay') {
    const rp = await rzp.fetchPayment(rzpPaymentId);
    if (rp.order_id !== rzpOrderId || rp.currency !== 'INR' || rp.amount !== rzp.toPaise(known.total)) {
      console.error('Razorpay payment mismatch', { rzpOrderId, rzpPaymentId, got: rp });
      throw new HttpError(422, 'The payment details do not match this order.');
    }
    if (rp.status === 'authorized') await rzp.capturePayment(rzpPaymentId, rp.amount);
    else if (rp.status !== 'captured') throw new HttpError(409, 'The payment has not been completed.');
  }

  const now = new Date();
  const p = await Payment.findOneAndUpdate(
    { rzpOrderId, state: 'created' },
    { $set: { state: 'captured', rzpPaymentId, capturedAt: now, error: null } },
    { returnDocument: 'after' },
  ).lean();
  if (!p) {
    // Either we already handled it (repeat call: nothing to do), or this checkout was voided while the buyer was
    // paying (they changed pickup/delivery). The money is in but matches no order: give it back.
    const v = await Payment.findOneAndUpdate(
      { rzpOrderId, state: 'void', rzpPaymentId: null },
      { $set: { rzpPaymentId, capturedAt: now, refundRequestedAt: now } },
      { returnDocument: 'after' },
    ).lean();
    if (v) await attemptRefund(v._id);
    return;
  }

  const porterMode = p.fulfilment === 'porter';
  const label = porterMode
    ? `Buyer paid ${inr(p.total)} (${inr(p.itemAmount)} item + ${inr(p.deliveryFee)} Porter delivery). The item money is held in escrow`
    : `Buyer paid ${inr(p.total)}. The money is held in escrow`;
  // The price and the delivery choice must still be exactly what was paid for, or the order is not moved.
  const order = await Order.findOneAndUpdate(
    {
      _id: p.orderId, status: 'awaiting_payment', amount: p.itemAmount,
      ...(porterMode ? { fulfilment: 'porter', 'delivery.fare': p.deliveryFee } : { fulfilment: { $ne: 'porter' } }),
    },
    { $set: { status: 'in_escrow' }, $push: { events: event(label) } },
    { returnDocument: 'after' },
  ).lean();
  if (!order) {
    await Payment.updateOne({ _id: p._id }, { $set: { refundRequestedAt: now } });
    await attemptRefund(p._id);
    return;
  }

  if (p.provider === 'razorpay') {
    // remember which held transfer belongs to this payment (looked up again at release time if this fails)
    try {
      const transferId = await rzp.findTransferId(rzpPaymentId);
      if (transferId) await Payment.updateOne({ _id: p._id }, { $set: { transferId } });
    } catch (e) { console.error('transfer lookup failed (will retry at release)', e); }
  }
  const title = (await Ad.findById(order.adId).select('title').lean())?.title ?? 'your item';
  const how = porterMode ? 'The buyer booked Porter delivery: wait for the rider and hand the item over only to them.' : "It's safe to hand the item over.";
  fire(notifyUserId(order.sellerId, 'order', `Payment of ${inr(p.itemAmount)} for "${title}" is secured in escrow. ${how}\n${link(order)}`));
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Release to the seller / refund to the buyer
// ---------------------------------------------------------------------------------------------------------------
/** Order completed: record the intent to pay the seller, then try now. The sweep retries until it works. */
export async function requestRelease(orderId: IOrder['_id']) {
  const p = await Payment.findOneAndUpdate(
    { orderId, state: 'captured', releaseRequestedAt: null, refundRequestedAt: null },
    { $set: { releaseRequestedAt: new Date() } },
    { returnDocument: 'after' },
  ).lean();
  if (p) await attemptRelease(p._id);
}

export async function attemptRelease(id: IPayment['_id']) {
  const p = await Payment.findOneAndUpdate(
    {
      _id: id, state: 'captured', releaseRequestedAt: { $ne: null }, refundRequestedAt: null,
      $or: [{ releaseAttemptAt: null }, { releaseAttemptAt: { $lt: new Date(Date.now() - LEASE_MS) } }],
    },
    { $set: { releaseAttemptAt: new Date() } },
    { returnDocument: 'after' },
  ).lean();
  if (!p) return;
  try {
    let transferId = p.transferId;
    if (p.provider === 'razorpay') {
      transferId ??= await rzp.findTransferId(p.rzpPaymentId!);
      if (!transferId) throw new Error('No held transfer found for this payment');
      await rzp.releaseTransfer(transferId);
    }
    await Payment.updateOne({ _id: p._id }, { $set: { state: 'released', releasedAt: new Date(), transferId, error: null } });
    await Order.updateOne({ _id: p.orderId }, { $push: { events: event(`${inr(p.itemAmount)} released from escrow to the seller's account`) } });
  } catch (e) {
    console.error('payment release failed (will retry)', String(p._id), e);
    await Payment.updateOne({ _id: p._id }, { $set: { error: `release: ${message(e)}` } });
  }
}

export async function attemptRefund(id: IPayment['_id']) {
  const p = await Payment.findOneAndUpdate(
    {
      _id: id, state: { $in: ['captured', 'void'] }, refundRequestedAt: { $ne: null }, rzpPaymentId: { $ne: null },
      $or: [{ refundAttemptAt: null }, { refundAttemptAt: { $lt: new Date(Date.now() - LEASE_MS) } }],
    },
    { $set: { refundAttemptAt: new Date() } },
    { returnDocument: 'after' },
  ).lean();
  if (!p) return;
  try {
    const refundId = p.provider === 'razorpay' ? await rzp.refundPayment(p.rzpPaymentId!, rzp.toPaise(p.total), String(p._id)) : `refund_demo_${randomBytes(5).toString('hex')}`;
    await Payment.updateOne({ _id: p._id }, { $set: { state: 'refunded', refundedAt: new Date(), refundId, error: null } });
    await Order.updateOne({ _id: p.orderId }, { $push: { events: event(`${inr(p.total)} refunded to the buyer`) } });
    const ord = await Order.findById(p.orderId).select('adId').lean();
    const title = (ord && (await Ad.findById(ord.adId).select('title').lean())?.title) || 'your item';
    fire(notifyUserId(p.buyerId, 'payment', `Your payment of ${inr(p.total)} for "${title}" is being refunded. It reaches your account in 5-7 working days.`));
  } catch (e) {
    console.error('payment refund failed (will retry)', String(p._id), e);
    await Payment.updateOne({ _id: p._id }, { $set: { error: `refund: ${message(e)}` } });
  }
}

/** Admin: settle a disputed order. 'release' pays the seller, 'refund' gives the buyer their money back and re-opens the ad. */
export async function resolveDispute(orderIdStr: string, outcome: unknown): Promise<IOrder> {
  if (outcome !== 'release' && outcome !== 'refund') throw new HttpError(422, "outcome must be 'release' or 'refund'");
  if (!Types.ObjectId.isValid(orderIdStr)) throw new HttpError(404, 'Order not found');
  const toSeller = outcome === 'release';
  const o = await Order.findOneAndUpdate(
    { _id: orderIdStr, status: 'disputed' },
    { $set: { status: toSeller ? 'completed' : 'cancelled' }, $push: { events: event(toSeller ? 'Support reviewed the problem: payment released to the seller' : 'Support reviewed the problem: payment refunded to the buyer') } },
    { returnDocument: 'after' },
  ).lean();
  if (!o) throw new HttpError(409, 'That order is not under review');
  const title = (await Ad.findById(o.adId).select('title').lean())?.title ?? 'your item';
  if (toSeller) {
    await Ad.updateOne({ _id: o.adId }, { $set: { status: 'sold' } });
    await requestRelease(o._id);
    fire(notifyUserId(o.sellerId, 'order', `Support reviewed "${title}" and released ${inr(o.amount)} to you.`));
    fire(notifyUserId(o.buyerId, 'order', `Support reviewed "${title}" and released the payment to the seller. ${link(o)}`));
  } else {
    const p = await Payment.findOneAndUpdate(
      { orderId: o._id, state: 'captured', releaseRequestedAt: null, refundRequestedAt: null },
      { $set: { refundRequestedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    if (p) await attemptRefund(p._id);
    await Ad.updateOne({ _id: o.adId, status: 'reserved' }, { $set: { status: 'active' } });
    fire(notifyUserId(o.sellerId, 'order', `Support reviewed "${title}" and refunded the buyer. Your ad is open for bids again.`));
  }
  return (await Order.findById(o._id).lean())!;
}

// ---------------------------------------------------------------------------------------------------------------
// 4. Housekeeping (called from the sweep)
// ---------------------------------------------------------------------------------------------------------------
export async function retryPayments() {
  const now = Date.now();
  // intents that did not finish
  for (const p of await Payment.find({ state: 'captured', releaseRequestedAt: { $ne: null }, refundRequestedAt: null }).select('_id').limit(20).lean()) await attemptRelease(p._id);
  for (const p of await Payment.find({ state: { $in: ['captured', 'void'] }, refundRequestedAt: { $ne: null }, rzpPaymentId: { $ne: null } }).select('_id').limit(20).lean()) await attemptRefund(p._id);
  // completed orders whose release was never recorded (e.g. the server stopped right after "accept")
  for (const p of await Payment.find({ state: 'captured', releaseRequestedAt: null, refundRequestedAt: null }).select('orderId').limit(50).lean()) {
    if (await Order.exists({ _id: p.orderId, status: 'completed' })) await requestRelease(p.orderId);
  }
  // buyer paid but closed the tab and the webhook never arrived: ask Razorpay
  const stale = await Payment.find({
    provider: 'razorpay', state: { $in: ['created', 'void'] }, rzpPaymentId: null,
    createdAt: { $lt: new Date(now - 2 * 60_000), $gt: new Date(now - 24 * 3_600_000) },
    $or: [{ checkedAt: null }, { checkedAt: { $lt: new Date(now - 5 * 60_000) } }],
  }).limit(10).lean();
  for (const p of stale) {
    await Payment.updateOne({ _id: p._id }, { $set: { checkedAt: new Date() } });
    try {
      const paid = (await rzp.orderPayments(p.rzpOrderId)).find((x) => x.status === 'captured' || x.status === 'authorized');
      if (paid) await settle(p.rzpOrderId, paid.id);
    } catch (e) { console.error('payment reconcile failed', p.rzpOrderId, e); }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// What the UI is allowed to know
// ---------------------------------------------------------------------------------------------------------------
export async function paymentView(o: IOrder, role: Role): Promise<PaymentView> {
  const paid = await Payment.findOne({ orderId: o._id, state: { $in: ['captured', 'released', 'refunded'] } }).sort({ createdAt: -1 }).select('state deliveryFee').lean();
  const porterMode = (o.fulfilment ?? 'pickup') === 'porter';
  const fee = role === 'buyer' ? (paid ? paid.deliveryFee : porterMode ? o.delivery?.fare ?? null : 0) : null;
  const unpaid = o.status === 'awaiting_payment' && !paid;

  let blocked: string | null = null;
  if (unpaid && role === 'buyer') {
    if (porterMode && !o.delivery?.drop) blocked = 'Set your drop location below to continue.';
    else if (porterMode && !o.delivery?.pickup) blocked = 'Waiting for the seller to set the pickup location.';
    else if (rzpDemo() && !demoPaymentsAllowed()) blocked = 'Payments are not switched on yet.';
    else if (!rzpDemo() && !(await User.findById(o.sellerId).select('razorpayAccountId').lean())?.razorpayAccountId) blocked = 'The seller is still setting up payouts.';
  }
  return {
    state: !paid ? 'unpaid' : paid.state === 'captured' ? 'held' : paid.state === 'released' ? 'released' : 'refunded',
    itemAmount: o.amount,
    deliveryFee: fee,
    total: role === 'buyer' ? (fee === null ? null : o.amount + fee) : o.amount,
    demo: rzpDemo(),
    blocked,
    canPay: unpaid && role === 'buyer' && !blocked,
  };
}
