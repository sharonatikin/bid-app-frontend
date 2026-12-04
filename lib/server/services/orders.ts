import { Types } from 'mongoose';
import { env } from '../env';
import { HttpError } from '../errors';
import { Ad, Bid, Order, type IAd, type IOrder, type IUser, type OrderState } from '../models';
import { notifyUserId } from '../notify';
import { inr } from '../rules';
import { payDemo, requestRelease } from './payments';

const link = (o: Pick<IOrder, '_id'>) => `${env.publicBaseUrl}/orders/${o._id}`;
const fire = (p: Promise<unknown>) => void p.catch((e) => console.error('notification failed', e));

export type Role = 'buyer' | 'seller';
export const roleIn = (o: Pick<IOrder, 'buyerId' | 'sellerId'>, userId: IUser['_id']): Role | null =>
  String(o.buyerId) === String(userId) ? 'buyer' : String(o.sellerId) === String(userId) ? 'seller' : null;

/** Order visible only to its two participants. Everyone else gets the same 404 as for a missing order. */
export async function orderFor(user: IUser, idStr: string) {
  const o = Types.ObjectId.isValid(idStr) ? await Order.findById(idStr).lean() : null;
  const role = o ? roleIn(o, user._id) : null;
  if (!o || !role) throw new HttpError(404, 'Order not found');
  return { order: o, role };
}

/**
 * Escrow state machine. Each step is ONE atomic update that checks the current state, the actor and (for paying) the
 * deadline, so double-clicks and races cannot skip or repeat a step.
 *   awaiting_payment --pay(buyer, Razorpay: see payments.ts)--> in_escrow --handover(seller)--> handed_over --accept(buyer)--> completed
 *   in_escrow|handed_over --dispute(buyer)--> disputed        awaiting_payment --cancel(either)--> cancelled
 * Money is only released to the seller on the buyer's `accept` (see payments.ts: a Razorpay Route hold transfer).
 * Real payments never go through this function: the buyer pays in Razorpay Checkout (routes under /orders/:id/payment).
 * `pay` here only exists for demo mode (no Razorpay keys), and is refused when real keys are configured.
 */
const STEPS = {
  handover: { by: 'seller', from: ['in_escrow'], to: 'handed_over' },
  accept: { by: 'buyer', from: ['handed_over'], to: 'completed' },
  dispute: { by: 'buyer', from: ['in_escrow', 'handed_over'], to: 'disputed' },
} as const;

export async function advance(user: IUser, idStr: string, action: string): Promise<{ order: IOrder; role: Role }> {
  const { order: cur, role } = await orderFor(user, idStr);
  const adTitle = async () => (await Ad.findById(cur.adId).select('title').lean())?.title ?? 'your item';

  if (action === 'cancel') {
    const o = await cancelOrder(cur._id, role === 'buyer' ? 'Buyer cancelled before paying' : 'Seller cancelled before payment', role);
    return { order: o, role };
  }
  if (action === 'pay') {
    await payDemo(user, idStr);
    return { order: (await Order.findById(cur._id).lean())!, role };
  }
  const step = STEPS[action as keyof typeof STEPS];
  if (!step) throw new HttpError(404, 'Unknown action');
  if (role !== step.by) throw new HttpError(409, 'That action is not available right now');
  if (action === 'handover' && cur.fulfilment === 'porter' && !['booked', 'accepted', 'live', 'delivered'].includes(cur.delivery?.status ?? '')) {
    throw new HttpError(409, 'Porter delivery is chosen for this order. The buyer needs to book the rider first.');
  }

  const labels: Record<string, string> = {
    handover: 'Seller marked the item as handed over',
    accept: `Buyer accepted the item. ${inr(cur.amount)} released to the seller`,
    dispute: 'Buyer reported a problem. The money stays held while support reviews',
  };
  const filter: Record<string, unknown> = { _id: cur._id, status: { $in: step.from } };

  const o = await Order.findOneAndUpdate(
    filter,
    { $set: { status: step.to as OrderState }, $push: { events: { at: new Date(), label: labels[action] } } },
    { returnDocument: 'after' },
  ).lean();
  if (!o) throw new HttpError(409, 'That action is not available right now');

  const title = await adTitle();
  if (action === 'accept') {
    await Ad.updateOne({ _id: o.adId }, { $set: { status: 'sold' } });
    await requestRelease(o._id); // pays the seller out of escrow; if Razorpay fails the sweep keeps retrying
  }
  const msg: Record<string, [IOrder['sellerId'], string] | undefined> = {
    handover: [o.buyerId, `The seller says "${title}" has been handed over. Check it, then accept to release the payment.\n${link(o)}`],
    accept: [o.sellerId, `${inr(o.amount)} for "${title}" has been released to you. 🎉`],
    dispute: [o.sellerId, `The buyer reported a problem with "${title}". The payment stays held while support reviews.\n${link(o)}`],
  };
  const m = msg[action];
  if (m) fire(notifyUserId(m[0], 'order', m[1]));
  return { order: o, role };
}

/** Cancel an unpaid order and re-open the ad. Used by both parties and by the expiry sweep (actor = null). */
export async function cancelOrder(orderId: IOrder['_id'], why: string, actor: Role | null): Promise<IOrder> {
  const o = await Order.findOneAndUpdate(
    { _id: orderId, status: 'awaiting_payment' },
    { $set: { status: 'cancelled' }, $push: { events: { at: new Date(), label: why } } },
    { returnDocument: 'after' },
  ).lean();
  if (!o) throw new HttpError(409, 'That action is not available right now');
  await Bid.updateOne({ _id: o.bidId }, { $set: { state: 'closed' } });
  const ad = await Ad.findOneAndUpdate({ _id: o.adId, status: 'reserved' }, { $set: { status: 'active' } }, { returnDocument: 'after' }).lean<IAd>();
  const title = ad?.title ?? 'your item';
  if (actor !== 'buyer') fire(notifyUserId(o.buyerId, 'order', `The order for "${title}" was cancelled: ${why.toLowerCase()}. No money was taken.`));
  if (actor !== 'seller') fire(notifyUserId(o.sellerId, 'order', `The order for "${title}" was cancelled: ${why.toLowerCase()}. Your ad is open for bids again.`));
  return o;
}

export async function listMessages(user: IUser, idStr: string) {
  const { order } = await orderFor(user, idStr);
  return order.messages;
}

/**
 * Buyer and seller never get each other's contact details, so they coordinate the pick-up here.
 * Phone numbers, links and emails are blocked: moving the deal off-platform is how scams start.
 */
function unsafe(text: string): string | null {
  if (/(?:\d[\s\-.]?){7,}/.test(text)) return "For your safety, phone numbers can't be shared here.";
  if (/(https?:\/\/|www\.|wa\.me)\S*/i.test(text)) return "For your safety, links can't be shared here.";
  if (/\S+@\S+\.\S+/.test(text)) return "For your safety, email addresses can't be shared here.";
  return null;
}

export async function postMessage(user: IUser, idStr: string, raw: unknown) {
  const { order, role } = await orderFor(user, idStr);
  if (order.status !== 'in_escrow' && order.status !== 'handed_over') {
    throw new HttpError(409, 'Chat opens once the buyer has paid into escrow');
  }
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) throw new HttpError(422, 'Write a message first');
  if (text.length > 500) throw new HttpError(422, 'Keep it under 500 characters');
  const why = unsafe(text);
  if (why) throw new HttpError(422, why);

  const msg = { _id: new Types.ObjectId(), from: role, text, at: new Date() };
  const ok = await Order.updateOne({ _id: order._id, status: { $in: ['in_escrow', 'handed_over'] } }, { $push: { messages: msg } });
  if (!ok.matchedCount) throw new HttpError(409, 'The chat is closed');

  // Tell the other person, at most once every 10 minutes per order, so a busy chat doesn't spam them.
  const other: Role = role === 'buyer' ? 'seller' : 'buyer';
  const field = `chatNotifiedAt.${other}`;
  const claimed = await Order.updateOne(
    { _id: order._id, $or: [{ [field]: null }, { [field]: { $lt: new Date(Date.now() - 10 * 60_000) } }] },
    { $set: { [field]: new Date() } },
  );
  if (claimed.modifiedCount) {
    const title = (await Ad.findById(order.adId).select('title').lean())?.title ?? 'your item';
    fire(notifyUserId(other === 'buyer' ? order.buyerId : order.sellerId, 'chat', `New message about "${title}": ${link(order)}`));
  }
  return msg;
}
