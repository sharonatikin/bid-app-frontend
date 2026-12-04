import mongoose, { Schema, model, models, type Model, type Types } from 'mongoose';

// Expiry is handled by our own sweep (lib/server/services/sweep.ts), not MongoDB TTL indexes,
// so behaviour is the same on every MongoDB-compatible host and expiry is exact rather than "within a minute".

export interface IUser {
  _id: Types.ObjectId;
  phone: string; // canonical digits with country code, unique: the WhatsApp number IS the account
  name: string | null;
  localityId: string | null;
  razorpayAccountId: string | null; // seller's Razorpay Route linked account (acc_...): where escrowed money is paid out
  consentAt: Date | null; // agreed to the rules (escrow, no off-platform dealing)
  lastInboundAt: Date | null; // last time they messaged our WhatsApp number (opens the 24 h free-form window)
  createdAt: Date;
}
export interface ISession { _id: Types.ObjectId; tokenHash: string; userId: Types.ObjectId; expiresAt: Date; createdAt: Date }
export interface IOtp { _id: Types.ObjectId; phone: string; codeHash: string; attempts: number; expiresAt: Date; usedAt: Date | null; createdAt: Date }
export interface IConversation { _id: Types.ObjectId; userId: Types.ObjectId; state: string; draft: Record<string, unknown>; updatedAt: Date }

export type AdState = 'pending' | 'active' | 'reserved' | 'sold' | 'removed' | 'hidden';
export interface IAd {
  _id: Types.ObjectId;
  adId: number; // short sequential number that people can type: "sold 12"
  sellerId: Types.ObjectId;
  title: string;
  description: string;
  images: string[]; // image keys (see images.ts)
  minPrice: number; // PRIVATE: never leaves the server except to the owner
  maxPrice: number; // shown to buyers as the asking price
  localityId: string;
  status: AdState;
  createdAt: Date;
}
export interface IBid {
  _id: Types.ObjectId;
  adId: Types.ObjectId;
  buyerId: Types.ObjectId;
  amount: number;
  revisions: number;
  state: 'open' | 'won' | 'closed';
  createdAt: Date;
  updatedAt: Date;
}
export type OrderState = 'awaiting_payment' | 'in_escrow' | 'handed_over' | 'completed' | 'disputed' | 'cancelled';
export type FulfilmentMode = 'pickup' | 'porter';
export type DeliveryState = 'choosing' | 'ready' | 'booking' | 'booked' | 'accepted' | 'live' | 'delivered';
export interface IDeliveryPoint { lat: number; lng: number; address: string; landmark: string; pincode: string }
export interface IDelivery {
  pickup: IDeliveryPoint | null; // set by the SELLER, must be inside the service area
  drop: IDeliveryPoint | null; // set by the BUYER, must be inside the service area
  status: DeliveryState;
  fare: number | null; // INR: Porter's quote, later the booked fare
  porterOrderId: string | null;
  trackingUrl: string | null;
  requestId: string | null; // our idempotency key sent to Porter
  error: string | null; // last Porter error, shown to the buyer
}
export interface IOrder {
  _id: Types.ObjectId;
  adId: Types.ObjectId;
  bidId: Types.ObjectId;
  buyerId: Types.ObjectId;
  sellerId: Types.ObjectId;
  amount: number;
  status: OrderState;
  payDeadline: Date;
  events: { at: Date; label: string }[];
  messages: { _id: Types.ObjectId; from: 'buyer' | 'seller'; text: string; at: Date }[];
  chatNotifiedAt: { buyer: Date | null; seller: Date | null };
  fulfilment?: FulfilmentMode; // missing on older orders = 'pickup'
  delivery?: IDelivery | null;
  createdAt: Date;
}
/**
 * One payment attempt for an order. `total` = item price + Porter delivery fee (whole rupees); only the item price is
 * escrowed for the seller, the delivery fee stays with the platform to pay Porter.
 *   created --captured--> captured --release--> released          (buyer accepted / admin resolved)
 *   created|captured --(order no longer valid)--> void|captured + refundRequestedAt --> refunded
 * `releaseRequestedAt` / `refundRequestedAt` are durable intents: the sweep retries them until Razorpay confirms.
 */
export type PaymentState = 'created' | 'captured' | 'released' | 'refunded' | 'void';
export interface IPayment {
  _id: Types.ObjectId;
  orderId: Types.ObjectId;
  buyerId: Types.ObjectId;
  sellerId: Types.ObjectId;
  provider: 'razorpay' | 'demo';
  rzpOrderId: string;
  rzpPaymentId: string | null;
  transferId: string | null;
  itemAmount: number;
  deliveryFee: number;
  total: number;
  fulfilment: FulfilmentMode;
  state: PaymentState;
  releaseRequestedAt: Date | null;
  releaseAttemptAt: Date | null;
  releasedAt: Date | null;
  refundRequestedAt: Date | null;
  refundAttemptAt: Date | null;
  refundedAt: Date | null;
  refundId: string | null;
  error: string | null;
  checkedAt: Date | null; // last time the sweep asked Razorpay whether an unconfirmed payment went through
  createdAt: Date;
  capturedAt: Date | null;
}
export interface INotification {
  _id: Types.ObjectId;
  phone: string;
  kind: string;
  channel: 'text' | 'template' | 'skipped';
  text: string;
  dryRun: boolean;
  ok: boolean;
  error?: string;
  createdAt: Date;
}

/** The single, central service-area setting. Both the website and the WhatsApp bot read this one document. */
export interface IGeoFence {
  _id: string; // always 'main'
  name: string;
  lat: number;
  lng: number;
  radiusKm: number;
  enabled: boolean;
  ttlMinutes: number; // how long a location check stays valid
  maxAccuracyM: number; // browser fixes less precise than this are refused
  version: number; // bumped on every change: older location checks stop counting
  updatedAt: Date;
  updatedBy: Types.ObjectId | null;
}
export interface IGeoAudit {
  _id: Types.ObjectId;
  at: Date;
  adminId: Types.ObjectId;
  adminPhoneMasked: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
  ip: string;
}
/** One location check by one person. The newest one wins. Coordinates are stored rounded (~100 m). */
export interface ILocationCheck {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  channel: 'web' | 'whatsapp';
  lat: number;
  lng: number;
  accuracyM: number | null;
  distanceKm: number;
  inside: boolean;
  fenceVersion: number;
  sourceAt: Date; // when the device/WhatsApp says it was taken (orders out-of-order messages)
  verifiedAt: Date;
  expiresAt: Date;
}

const ObjectId = Schema.Types.ObjectId;
const make = <T>(name: string, schema: Schema<T>) => (models[name] as Model<T>) ?? model<T>(name, schema);

const userSchema = new Schema<IUser>({
  phone: { type: String, required: true, unique: true },
  name: { type: String, default: null },
  localityId: { type: String, default: null },
  razorpayAccountId: { type: String, default: null },
  consentAt: { type: Date, default: null },
  lastInboundAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

const sessionSchema = new Schema<ISession>({
  tokenHash: { type: String, required: true, unique: true },
  userId: { type: ObjectId, required: true, index: true },
  expiresAt: { type: Date, required: true, index: true },
  createdAt: { type: Date, default: Date.now },
});

const otpSchema = new Schema<IOtp>({
  phone: { type: String, required: true, index: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

const conversationSchema = new Schema<IConversation>({
  userId: { type: ObjectId, required: true, unique: true },
  state: { type: String, required: true },
  draft: { type: Schema.Types.Mixed, default: {} },
  updatedAt: { type: Date, default: Date.now },
});

const adSchema = new Schema<IAd>({
  adId: { type: Number, required: true, unique: true },
  sellerId: { type: ObjectId, required: true, index: true },
  title: { type: String, required: true, maxlength: 80 },
  description: { type: String, required: true, maxlength: 1000 },
  images: { type: [String], default: [] },
  minPrice: { type: Number, required: true, min: 1 },
  maxPrice: { type: Number, required: true, min: 1 },
  localityId: { type: String, required: true },
  status: { type: String, enum: ['pending', 'active', 'reserved', 'sold', 'removed', 'hidden'], required: true },
  createdAt: { type: Date, default: Date.now },
});
adSchema.index({ status: 1, localityId: 1, createdAt: -1 });

const bidSchema = new Schema<IBid>({
  adId: { type: ObjectId, required: true },
  buyerId: { type: ObjectId, required: true, index: true },
  amount: { type: Number, required: true, min: 1 },
  revisions: { type: Number, default: 0 },
  state: { type: String, enum: ['open', 'won', 'closed'], default: 'open' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});
bidSchema.index({ adId: 1, buyerId: 1, state: 1 });

const pointSchema = new Schema<IDeliveryPoint>({ lat: Number, lng: Number, address: String, landmark: String, pincode: String }, { _id: false });
const deliverySchema = new Schema<IDelivery>({
  pickup: { type: pointSchema, default: null },
  drop: { type: pointSchema, default: null },
  status: { type: String, default: 'choosing' },
  fare: { type: Number, default: null },
  porterOrderId: { type: String, default: null },
  trackingUrl: { type: String, default: null },
  requestId: { type: String, default: null },
  error: { type: String, default: null },
}, { _id: false });

const orderSchema = new Schema<IOrder>({
  adId: { type: ObjectId, required: true },
  bidId: { type: ObjectId, required: true, index: true },
  buyerId: { type: ObjectId, required: true, index: true },
  sellerId: { type: ObjectId, required: true, index: true },
  amount: { type: Number, required: true },
  status: { type: String, required: true },
  payDeadline: { type: Date, required: true },
  events: [{ _id: false, at: Date, label: String }],
  messages: [{ from: String, text: String, at: Date }],
  chatNotifiedAt: {
    buyer: { type: Date, default: null },
    seller: { type: Date, default: null },
  },
  fulfilment: { type: String, enum: ['pickup', 'porter'], default: 'pickup' },
  delivery: { type: deliverySchema, default: null },
  createdAt: { type: Date, default: Date.now },
});
orderSchema.index({ status: 1, payDeadline: 1 });
orderSchema.index({ 'delivery.porterOrderId': 1 }, { sparse: true });

const paymentSchema = new Schema<IPayment>({
  orderId: { type: ObjectId, required: true, index: true },
  buyerId: { type: ObjectId, required: true },
  sellerId: { type: ObjectId, required: true },
  provider: { type: String, enum: ['razorpay', 'demo'], required: true },
  rzpOrderId: { type: String, required: true, unique: true },
  rzpPaymentId: { type: String, default: null },
  transferId: { type: String, default: null },
  itemAmount: { type: Number, required: true },
  deliveryFee: { type: Number, default: 0 },
  total: { type: Number, required: true },
  fulfilment: { type: String, enum: ['pickup', 'porter'], required: true },
  state: { type: String, enum: ['created', 'captured', 'released', 'refunded', 'void'], default: 'created' },
  releaseRequestedAt: { type: Date, default: null },
  releaseAttemptAt: { type: Date, default: null },
  releasedAt: { type: Date, default: null },
  refundRequestedAt: { type: Date, default: null },
  refundAttemptAt: { type: Date, default: null },
  refundedAt: { type: Date, default: null },
  refundId: { type: String, default: null },
  error: { type: String, default: null },
  checkedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  capturedAt: { type: Date, default: null },
});
paymentSchema.index({ state: 1, createdAt: 1 });

const counterSchema = new Schema<{ _id: string; seq: number }>({ _id: String, seq: { type: Number, default: 0 } });
const processedSchema = new Schema<{ _id: string; createdAt: Date }>({ _id: String, createdAt: { type: Date, default: Date.now } });

// Every message we send or record. In dry-run mode (no WhatsApp token) this is the "outbox" you can read.
const notificationSchema = new Schema<INotification>({
  phone: { type: String, required: true, index: true },
  kind: String,
  channel: String,
  text: String,
  dryRun: Boolean,
  ok: Boolean,
  error: String,
  createdAt: { type: Date, default: Date.now },
});

const geoFenceSchema = new Schema<IGeoFence>({
  _id: { type: String },
  name: { type: String, default: '' },
  lat: { type: Number, default: 0 },
  lng: { type: Number, default: 0 },
  radiusKm: { type: Number, default: 5 },
  enabled: { type: Boolean, default: false },
  ttlMinutes: { type: Number, default: 60 },
  maxAccuracyM: { type: Number, default: 1000 },
  version: { type: Number, default: 0 },
  updatedAt: { type: Date, default: Date.now },
  updatedBy: { type: ObjectId, default: null },
});
const geoAuditSchema = new Schema<IGeoAudit>({
  at: { type: Date, default: Date.now, index: true },
  adminId: { type: ObjectId, required: true },
  adminPhoneMasked: String,
  before: Schema.Types.Mixed,
  after: Schema.Types.Mixed,
  ip: String,
});
const locationCheckSchema = new Schema<ILocationCheck>({
  userId: { type: ObjectId, required: true },
  channel: String,
  lat: Number,
  lng: Number,
  accuracyM: { type: Number, default: null },
  distanceKm: Number,
  inside: Boolean,
  fenceVersion: Number,
  sourceAt: Date,
  verifiedAt: { type: Date, default: Date.now },
  expiresAt: Date,
});
locationCheckSchema.index({ userId: 1, verifiedAt: -1 });

export const User = make('User', userSchema);
export const Session = make('Session', sessionSchema);
export const Otp = make('Otp', otpSchema);
export const Conversation = make('Conversation', conversationSchema);
export const Ad = make('Ad', adSchema);
export const Bid = make('Bid', bidSchema);
export const Order = make('Order', orderSchema);
export const Payment = make('Payment', paymentSchema);
export const Counter = make('Counter', counterSchema);
export const Processed = make('ProcessedMessage', processedSchema);
export const Notification = make('Notification', notificationSchema);

export const GeoFence = make('GeoFence', geoFenceSchema);
export const GeoAudit = make('GeoAudit', geoAuditSchema);
export const LocationCheck = make('LocationCheck', locationCheckSchema);

export const allModels = () => [GeoFence, GeoAudit, LocationCheck, User, Session, Otp, Conversation, Ad, Bid, Order, Payment, Counter, Processed, Notification];
export { mongoose };
