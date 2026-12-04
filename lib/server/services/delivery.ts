import { HttpError } from '../errors';
import { env } from '../env';
import { Ad, Order, User, type DeliveryState, type IDelivery, type IDeliveryPoint, type IOrder, type IUser } from '../models';
import { notifyUserId } from '../notify';
import * as porter from '../porter';
import { rateLimit } from '../rate';
import { inr } from '../rules';
import type { DeliveryView } from '../../types';
import { getFence, haversineKm, validCoords } from './geo';
import { orderFor, type Role } from './orders';
import { voidOpenPayments } from './payments';

/*
 * Porter delivery for an order. The buyer chooses "Porter" and sets the DROP point; the seller sets the PICKUP point.
 * Both points must be inside the admin's service area (the same fence that limits bidding), so riders only ever work
 * inside the area the app serves. Exact points are private: each person only gets their own back.
 *
 *   choosing --(both points set)--> ready --(buyer pays item + fare into escrow)-- book(buyer) --> booking --> booked
 *   booked --> accepted (rider assigned) --> live (picked up) --> delivered        cancel: booked|accepted --> ready
 */

const fire = (p: Promise<unknown>) => void p.catch((e) => console.error('notification failed', e));
const link = (o: Pick<IOrder, '_id'>) => `${env.publicBaseUrl}/orders/${o._id}`;
// The buyer pays item + delivery fee in one go, so pickup/delivery, both spots and the fare are locked once paid.
const OPEN_ORDER: IOrder['status'][] = ['awaiting_payment'];
const OPEN_DELIVERY: DeliveryState[] = ['choosing', 'ready'];
const event = (label: string) => ({ at: new Date(), label });

const emptyDelivery = (): IDelivery => ({
  pickup: null, drop: null, status: 'choosing', fare: null, porterOrderId: null, trackingUrl: null, requestId: null, error: null,
});

/** Same rule as bidding: with the service area switched on, a point outside the admin's radius is refused. */
export async function assertInsideArea(c: { lat: number; lng: number }, what: string) {
  const f = await getFence();
  if (!f.enabled) return;
  if (haversineKm(c, f) > f.radiusKm) {
    throw new HttpError(422, `${what} must be inside our service area (${f.radiusKm} km around ${f.name}). Pick a spot closer in.`, 'DELIVERY_OUTSIDE');
  }
}

async function parsePoint(input: Record<string, unknown>, what: string): Promise<IDeliveryPoint> {
  const c = validCoords(input.lat, input.lng);
  if (!c) throw new HttpError(422, 'Pick a spot on the map first.');
  const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const address = clean(input.address, 120);
  const landmark = clean(input.landmark, 60);
  const pincode = clean(input.pincode, 6);
  if (address.length < 5) throw new HttpError(422, 'Add the house / building and street (at least 5 characters).');
  if (!/^\d{6}$/.test(pincode)) throw new HttpError(422, 'Enter the 6-digit pincode.');
  await assertInsideArea(c, what);
  return { lat: Math.round(c.lat * 1e5) / 1e5, lng: Math.round(c.lng * 1e5) / 1e5, address, landmark, pincode };
}

export async function deliveryView(o: IOrder, role: Role): Promise<DeliveryView> {
  const d = o.delivery ?? null;
  const mode = o.fulfilment ?? 'pickup';
  const status = d?.status ?? 'choosing';
  const f = await getFence();
  const mineRaw = d ? (role === 'buyer' ? d.drop : d.pickup) : null;
  const otherRaw = d ? (role === 'buyer' ? d.pickup : d.drop) : null;
  const open = OPEN_ORDER.includes(o.status) && OPEN_DELIVERY.includes(status);
  return {
    mode, status,
    mine: mineRaw ? { lat: mineRaw.lat, lng: mineRaw.lng, address: mineRaw.address, landmark: mineRaw.landmark, pincode: mineRaw.pincode } : null,
    otherSet: !!otherRaw,
    fare: d?.fare ?? null,
    trackingUrl: d?.trackingUrl ?? null,
    canEdit: open && (mode === 'porter' || role === 'buyer'),
    canBook: role === 'buyer' && mode === 'porter' && o.status === 'in_escrow' && status === 'ready',
    canCancelBooking: mode === 'porter' && (status === 'booked' || status === 'accepted'),
    areaName: f.enabled ? f.name : null,
    radiusKm: f.enabled ? f.radiusKm : null,
    error: d?.error ?? null,
  };
}

type Input = Record<string, unknown>;

export async function deliveryAction(user: IUser, idStr: string, input: Input): Promise<{ order: IOrder; role: Role }> {
  const { order: cur, role } = await orderFor(user, idStr);
  const done = async () => ({ order: (await Order.findById(cur._id).lean())!, role });
  const bad = () => new HttpError(409, 'Delivery cannot be changed right now');

  switch (input.action) {
    // ---- buyer: meet the seller, or use Porter --------------------------------------------------------------
    case 'set_mode': {
      if (role !== 'buyer') throw new HttpError(403, 'Only the buyer can choose how the item is delivered');
      const porterMode = input.mode === 'porter';
      if (!porterMode && input.mode !== 'pickup') throw new HttpError(422, 'Unknown delivery option');
      const filter = { _id: cur._id, status: { $in: OPEN_ORDER }, $or: [{ delivery: null }, { 'delivery.status': { $in: OPEN_DELIVERY } }] };
      const set: Record<string, unknown> = porterMode
        ? { fulfilment: 'porter', ...(cur.delivery ? {} : { delivery: emptyDelivery() }) }
        : { fulfilment: 'pickup', delivery: null };
      const ev = porterMode ? 'Buyer chose Porter delivery' : 'Buyer will collect the item in person';
      const ok = await Order.updateOne(filter, { $set: set, $push: { events: event(ev) } });
      if (!ok.matchedCount) throw bad();
      await voidOpenPayments(cur._id); // a checkout opened for the old choice must not be honoured
      if (porterMode && (cur.fulfilment ?? 'pickup') !== 'porter') {
        const title = (await Ad.findById(cur.adId).select('title').lean())?.title ?? 'your item';
        fire(notifyUserId(cur.sellerId, 'delivery', `The buyer wants "${title}" delivered by Porter. Please set your pickup location: ${link(cur)}`));
      }
      return done();
    }

    // ---- buyer sets the DROP, seller sets the PICKUP ---------------------------------------------------------
    case 'set_point': {
      if ((cur.fulfilment ?? 'pickup') !== 'porter') throw new HttpError(409, 'Porter delivery has not been chosen for this order');
      if (!rateLimit(`delivery:${user._id}`, 30, 10 * 60_000)) throw new HttpError(429, 'Too many tries. Please wait a few minutes.');
      const field = role === 'buyer' ? 'drop' : 'pickup';
      const point = await parsePoint(input, role === 'buyer' ? 'The drop location' : 'The pickup location');
      const ok = await Order.updateOne(
        { _id: cur._id, status: { $in: OPEN_ORDER }, 'delivery.status': { $in: OPEN_DELIVERY } },
        { $set: { [`delivery.${field}`]: point, 'delivery.fare': null, 'delivery.error': null }, $push: { events: event(role === 'buyer' ? 'Buyer set the drop location' : 'Seller set the pickup location') } },
      );
      if (!ok.matchedCount) throw bad();
      await voidOpenPayments(cur._id); // the fare changes with the route
      const fresh = await Order.findById(cur._id).lean();
      const both = !!fresh?.delivery?.pickup && !!fresh?.delivery?.drop;
      await Order.updateOne({ _id: cur._id, 'delivery.status': { $in: OPEN_DELIVERY } }, { $set: { 'delivery.status': both ? 'ready' : 'choosing' } });
      return done();
    }

    // ---- buyer: get Porter's fare for the chosen route ---------------------------------------------------------
    case 'quote': {
      if (role !== 'buyer') throw new HttpError(403, 'Only the buyer can request a fare');
      const d = cur.delivery;
      if (cur.status !== 'awaiting_payment') throw bad();
      if (!d?.pickup || !d.drop || d.status !== 'ready') throw new HttpError(409, 'Both the pickup and drop locations are needed first');
      if (!rateLimit(`porterquote:${cur._id}`, 6, 10 * 60_000)) throw new HttpError(429, 'Too many fare checks. Please wait a few minutes.');
      const fare = await porter.getQuote(d.pickup, d.drop, await contact(user));
      await Order.updateOne({ _id: cur._id, status: 'awaiting_payment', 'delivery.status': 'ready' }, { $set: { 'delivery.fare': fare, 'delivery.error': null } });
      return done();
    }

    // ---- buyer: book the rider (only after paying into escrow) -------------------------------------------------
    case 'book': {
      if (role !== 'buyer') throw new HttpError(403, 'Only the buyer can book the rider');
      const requestId = cur.delivery?.requestId ?? `preowned-${cur._id}-${Date.now().toString(36)}`;
      // one atomic claim: a double click or two tabs can never book two riders
      const claimed = await Order.findOneAndUpdate(
        { _id: cur._id, status: 'in_escrow', fulfilment: 'porter', 'delivery.status': 'ready' },
        { $set: { 'delivery.status': 'booking', 'delivery.error': null, 'delivery.requestId': requestId } },
        { returnDocument: 'after' },
      ).lean();
      if (!claimed?.delivery?.pickup || !claimed.delivery.drop) {
        throw new HttpError(409, cur.status === 'in_escrow' ? 'Set both locations first' : 'Pay into escrow first, then book the rider');
      }
      const [buyer, seller, ad] = await Promise.all([
        User.findById(cur.buyerId).select('phone name').lean(),
        User.findById(cur.sellerId).select('phone name').lean(),
        Ad.findById(cur.adId).select('title').lean(),
      ]);
      try {
        if (!buyer || !seller) throw new HttpError(409, 'Could not find the buyer or the seller');
        const b = await porter.createOrder(
          requestId,
          { ...claimed.delivery.pickup, contact: { name: seller.name ?? 'Seller', phone: seller.phone } },
          { ...claimed.delivery.drop, contact: { name: buyer.name ?? 'Buyer', phone: buyer.phone } },
          `Preowned order for "${ad?.title ?? 'item'}". Collect from the seller and deliver to the buyer.`,
        );
        const fare = b.fare ?? claimed.delivery.fare;
        await Order.updateOne(
          { _id: cur._id, 'delivery.status': 'booking' },
          { $set: { 'delivery.status': 'booked', 'delivery.porterOrderId': b.orderId, 'delivery.trackingUrl': b.trackingUrl, 'delivery.fare': fare },
            $push: { events: event(`Porter rider booked${fare ? ` (about ${inr(fare)})` : ''}`) } },
        );
        fire(notifyUserId(cur.sellerId, 'delivery', `A Porter rider is booked to collect "${ad?.title ?? 'your item'}". Hand it over only to the rider, and mark it handed over here afterwards: ${link(cur)}`));
      } catch (e) {
        await Order.updateOne({ _id: cur._id, 'delivery.status': 'booking' }, { $set: { 'delivery.status': 'ready', 'delivery.error': e instanceof HttpError ? e.message : 'Booking failed. Please try again.' } });
        throw e;
      }
      return done();
    }

    // ---- either side: cancel the rider before pickup -------------------------------------------------------------
    case 'cancel_booking': {
      const d = cur.delivery;
      if (!d || !['booked', 'accepted'].includes(d.status) || !d.porterOrderId) throw new HttpError(409, 'The rider can no longer be cancelled');
      await porter.cancelOrder(d.porterOrderId);
      const ok = await Order.updateOne(
        { _id: cur._id, 'delivery.status': { $in: ['booked', 'accepted'] } },
        { $set: { 'delivery.status': 'ready', 'delivery.porterOrderId': null, 'delivery.trackingUrl': null, 'delivery.requestId': null },
          $push: { events: event(`${role === 'buyer' ? 'Buyer' : 'Seller'} cancelled the Porter booking`) } },
      );
      if (!ok.matchedCount) throw bad();
      fire(notifyUserId(role === 'buyer' ? cur.sellerId : cur.buyerId, 'delivery', `The Porter booking was cancelled. ${link(cur)}`));
      return done();
    }

    // ---- either side: ask Porter for the latest status (webhooks normally do this) ----------------------------
    case 'refresh': {
      const d = cur.delivery;
      if (d?.porterOrderId && ['booked', 'accepted', 'live'].includes(d.status) && rateLimit(`porterrefresh:${cur._id}`, 1, 60_000)) {
        await applyPorterStatus(d.porterOrderId, await porter.trackOrder(d.porterOrderId));
      }
      return done();
    }
  }
  throw new HttpError(404, 'Unknown delivery action');
}

async function contact(u: IUser): Promise<porter.PorterContact> {
  return { name: u.name ?? 'Customer', phone: u.phone };
}

/** Move an order's delivery forward from a Porter status. Each move checks where it is coming from, so a late or repeated message changes nothing. */
const FROM: Record<string, DeliveryState[]> = {
  accepted: ['booked'],
  live: ['booked', 'accepted'],
  delivered: ['booked', 'accepted', 'live'],
  cancelled: ['booked', 'accepted', 'live'],
  reopened: ['accepted', 'live'],
};

export async function applyPorterStatus(porterOrderId: string, status: porter.PorterStatus): Promise<boolean> {
  const from = FROM[status];
  if (!from) return false;
  const next: Record<string, { to: DeliveryState; label: string }> = {
    accepted: { to: 'accepted', label: 'A Porter rider accepted the delivery and is heading to the pickup' },
    live: { to: 'live', label: 'The rider picked up the item and is on the way' },
    delivered: { to: 'delivered', label: 'Porter delivered the item' },
    cancelled: { to: 'ready', label: 'Porter cancelled the delivery. The buyer can book it again' },
    reopened: { to: 'booked', label: 'The rider changed. Porter is assigning a new one' },
  };
  const n = next[status];
  const set: Record<string, unknown> = { 'delivery.status': n.to };
  if (status === 'cancelled') Object.assign(set, { 'delivery.porterOrderId': null, 'delivery.trackingUrl': null, 'delivery.requestId': null });
  const o = await Order.findOneAndUpdate(
    { 'delivery.porterOrderId': porterOrderId, 'delivery.status': { $in: from } },
    { $set: set, $push: { events: event(n.label) } },
    { returnDocument: 'after' },
  ).lean();
  if (!o) return false;
  const title = (await Ad.findById(o.adId).select('title').lean())?.title ?? 'your item';
  if (status === 'delivered') fire(notifyUserId(o.buyerId, 'delivery', `"${title}" has been delivered. Check it, then accept to release the payment: ${link(o)}`));
  if (status === 'cancelled') {
    fire(notifyUserId(o.buyerId, 'delivery', `Porter cancelled the delivery of "${title}". You can book it again: ${link(o)}`));
    fire(notifyUserId(o.sellerId, 'delivery', `Porter cancelled the pickup of "${title}". Wait for the buyer to book again: ${link(o)}`));
  }
  return true;
}
