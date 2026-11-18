import mongoose, { Schema, model, models, type Model, type Types } from 'mongoose';

// Expiry is handled by our own sweep (lib/server/services/sweep.ts), not MongoDB TTL indexes,
// so behaviour is the same on every MongoDB-compatible host and expiry is exact rather than "within a minute".

export interface IUser {
  _id: Types.ObjectId;
  phone: string; // canonical digits with country code, unique: the WhatsApp number IS the account
  name: string | null;
  localityId: string | null;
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
  createdAt: Date;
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

const ObjectId = Schema.Types.ObjectId;
const make = <T>(name: string, schema: Schema<T>) => (models[name] as Model<T>) ?? model<T>(name, schema);

const userSchema = new Schema<IUser>({
  phone: { type: String, required: true, unique: true },
  name: { type: String, default: null },
  localityId: { type: String, default: null },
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
  createdAt: { type: Date, default: Date.now },
});
orderSchema.index({ status: 1, payDeadline: 1 });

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

export const User = make('User', userSchema);
export const Session = make('Session', sessionSchema);
export const Otp = make('Otp', otpSchema);
export const Conversation = make('Conversation', conversationSchema);
export const Ad = make('Ad', adSchema);
export const Bid = make('Bid', bidSchema);
export const Order = make('Order', orderSchema);
export const Counter = make('Counter', counterSchema);
export const Processed = make('ProcessedMessage', processedSchema);
export const Notification = make('Notification', notificationSchema);

export const allModels = () => [User, Session, Otp, Conversation, Ad, Bid, Order, Counter, Processed, Notification];
export { mongoose };
