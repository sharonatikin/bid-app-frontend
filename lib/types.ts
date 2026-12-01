// Shapes that cross the API boundary. The server builds these views; the UI only ever sees views.
// IMPORTANT: AdPublic has NO minimum price. Only AdOwner (returned to the ad's own seller) has it.
export type { Locality } from './localities';

/** The signed-in person. The phone number is masked: the UI never needs the full number. */
export type Me = {
  id: string;
  phoneMasked: string;
  name: string | null;
  localityId: string | null;
  /** true until they have given a name and an area */
  needsProfile: boolean;
  isAdmin: boolean;
};

export type AdStatus = 'active' | 'reserved' | 'sold';

export type AdPublic = {
  id: string;
  title: string;
  description: string;
  /** Full-size photos, served by this app from MongoDB */
  images: string[];
  /** Small version of the first photo, for lists */
  thumbnail: string;
  /** The seller's UPPER range. This is the only price buyers ever see. */
  askingPrice: number;
  locality: string;
  /** Approximate distance from the viewer's chosen location (km), null if no location given. */
  distanceKm: number | null;
  sellerName: string;
  sellerSales: number;
  status: AdStatus;
  createdAt: string;
  isOwner: boolean;
};

export type AdOwner = AdPublic & { minPrice: number; maxPrice: number };

/**
 * Status of a buyer's bid as the BUYER sees it.
 * 'placed' is deliberately identical whether or not the bid is high enough for the seller to see it,
 * otherwise buyers could probe the seller's minimum by bidding repeatedly.
 */
export type BuyerBidStatus = 'placed' | 'won' | 'closed' | 'expired';

export type BuyerBid = {
  id: string;
  adId: string;
  adTitle: string;
  adImage: string;
  askingPrice: number;
  amount: number;
  status: BuyerBidStatus;
  expiresAt: string;
  createdAt: string;
  orderId: string | null;
  orderStatus: OrderStatus | null;
  revisionsLeft: number;
};

export type OrderStatus =
  | 'awaiting_payment'
  | 'in_escrow'
  | 'handed_over'
  | 'completed'
  | 'disputed'
  | 'cancelled';

/** A bid as the SELLER sees it: anonymous, and only returned when it meets the seller's minimum. */
export type SellerBid = {
  id: string;
  alias: string;
  amount: number;
  createdAt: string;
  expiresAt: string;
  won: boolean;
  orderId: string | null;
  orderStatus: OrderStatus | null;
};

export type SellerAd = { ad: AdOwner; bids: SellerBid[] };

/** Service-area restriction state for the signed-in person. The centre point is never sent to buyers. */
export type LocationStatus = {
  enabled: boolean;
  areaName: string;
  radiusKm: number;
  verified: boolean;
  expiresAt: string | null;
  validMinutes: number;
};

export type TimelineEvent = { at: string; label: string };

/** Where the buyer gets the item: meet the seller, or a Porter rider collects it from the seller and brings it to the buyer. */
export type Fulfilment = 'pickup' | 'porter';
export type DeliveryStatus = 'choosing' | 'ready' | 'booking' | 'booked' | 'accepted' | 'live' | 'delivered';
export type DeliveryPoint = { lat: number; lng: number; address: string; landmark: string; pincode: string };

/** Each person only ever gets THEIR OWN point back (buyer: drop, seller: pickup). The other side's exact spot is never sent. */
export type DeliveryView = {
  mode: Fulfilment;
  status: DeliveryStatus;
  mine: DeliveryPoint | null;
  otherSet: boolean;
  fare: number | null;
  trackingUrl: string | null;
  /** can this person still change the delivery choice / their point */
  canEdit: boolean;
  /** buyer only: paid into escrow, both points set, not booked yet */
  canBook: boolean;
  canCancelBooking: boolean;
  areaName: string | null;
  radiusKm: number | null;
  error: string | null;
};

export type OrderView = {
  id: string;
  adId: string;
  adTitle: string;
  adImage: string;
  amount: number;
  status: OrderStatus;
  role: 'buyer' | 'seller';
  /** Buyer sees the seller's first name; seller sees only an anonymous alias. Never any contact details. */
  counterpart: string;
  pickupArea: string;
  payDeadline: string;
  timeline: TimelineEvent[];
  delivery: DeliveryView;
};

export type ChatMessage = { id: string; from: 'buyer' | 'seller'; text: string; at: string };
