import { env, MAX_IMAGES } from '../env';
import { HttpError } from '../errors';
import { Ad, Conversation, User, type IUser } from '../models';
import { alias, inr } from '../rules';
import { createAd, markSoldOffline, removeAd, sellerAds } from '../services/ads';
import { acceptBid, eligibleBidsFor, placeBid, sellerBidByAlias } from '../services/bids';
import { storeImage } from '../images';
import { downloadMedia, sendButtons, sendText } from '../whatsapp';
import { areaMenu, parseArea, parsePrice, parseRange } from './parse';
import { getFence, recordLocation } from '../services/geo';
import { localityById } from '@/lib/localities';

export type Msg = {
  type: 'text' | 'image' | 'button' | 'location' | 'other'; text?: string; mediaId?: string; buttonId?: string;
  lat?: number; lng?: number; label?: string; at?: number; // location messages
};
type Draft = { images?: string[]; title?: string; min?: number; max?: number; description?: string };

const DAY = 24 * 3_600_000;
const getConv = async (u: IUser) => {
  const c = await Conversation.findOne({ userId: u._id }).lean();
  return c && Date.now() - +c.updatedAt < DAY ? c : null; // abandoned drafts expire after a day
};
const setConv = (u: IUser, state: string, draft: Draft = {}) =>
  Conversation.updateOne({ userId: u._id }, { $set: { state, draft, updatedAt: new Date() } }, { upsert: true });
const clearConv = (u: IUser) => Conversation.deleteOne({ userId: u._id });

const MENU = [{ id: 'start_sell', title: 'Sell something' }, { id: 'my_ads', title: 'My ads' }];
const HELP =
  'What would you like to do?\n\n' +
  '*sell*: post an ad\n*my ads*: see your ads\n*bids 12*: see bids on ad #12\n*accept 12 K4HC*: accept a bid\n' +
  '*bid 12 500*: bid ₹500 on ad #12 (share your location first if asked)\n*sold 12* / *remove 12*: close an ad\n*area*: change your neighbourhood\n*cancel*: stop what you are doing';

/** Entry point for every incoming WhatsApp message. The sender's number is their account. */
export async function handleInbound(phone: string, msg: Msg) {
  // The first message from an unknown number creates the account. lastInboundAt opens WhatsApp's 24 h free-reply window.
  const user = (await User.findOneAndUpdate(
    { phone },
    { $set: { lastInboundAt: new Date() }, $setOnInsert: { phone, name: null, localityId: null, consentAt: null, createdAt: new Date() } },
    { upsert: true, returnDocument: 'after' },
  ).lean())!;
  try {
    await route(user, msg);
  } catch (e) {
    if (e instanceof HttpError) await sendText(phone, e.message);
    else {
      console.error('bot error', e);
      await sendText(phone, 'Sorry, something went wrong on our side. Please try again.');
    }
  }
}

async function route(user: IUser, msg: Msg) {
  const raw = (msg.buttonId || msg.text || '').trim();
  const lower = raw.toLowerCase();
  const conv = await getConv(user);
  const state = conv?.state ?? 'IDLE';

  // 1) new or incomplete accounts are walked through name, area and the rules first
  if (!user.name || !user.localityId || !user.consentAt || state === 'ONBOARD_AREA') {
    return onboard(user, state, msg, raw);
  }
  // 2) anything can be cancelled
  if (['cancel', 'stop', 'cancel_draft'].includes(lower)) {
    await clearConv(user);
    return sendText(user.phone, 'Okay, cancelled. Type *sell* whenever you want to post an ad.');
  }
  // location shares are handled in any state (they never disturb a half-written ad)
  if (msg.type === 'location') return locationShared(user, msg);
  // 3) in the middle of posting an ad
  if (['PHOTOS', 'TITLE', 'RANGE', 'DESC', 'CONFIRM'].includes(state)) {
    return sellStep(user, state, (conv?.draft ?? {}) as Draft, msg, raw, lower);
  }
  // 4) commands
  return command(user, msg, raw, lower);
}

// ---------------------------------------------------------------------------
// Onboarding
// ---------------------------------------------------------------------------
async function onboard(user: IUser, state: string, msg: Msg, raw: string) {
  const phone = user.phone;
  let u = user;
  const wasComplete = !!(u.name && u.localityId && u.consentAt);
  const lower = raw.toLowerCase();

  // consume the answer to the question we asked last
  if (state === 'ONBOARD_NAME' && !u.name) {
    const name = raw.replace(/\s+/g, ' ').trim();
    if (msg.type !== 'text' || name.length < 2 || name.length > 40 || /https?:|@|\d{3,}/i.test(name)) {
      return sendText(phone, 'Please send just your first name (2 to 40 characters).');
    }
    u = (await User.findOneAndUpdate({ _id: u._id }, { $set: { name } }, { returnDocument: 'after' }).lean())!;
  } else if (state === 'ONBOARD_AREA') {
    const loc = msg.type === 'text' ? parseArea(raw) : null;
    if (!loc) return sendText(phone, `I didn't recognise that area. Reply with a number:\n${areaMenu()}`);
    u = (await User.findOneAndUpdate({ _id: u._id }, { $set: { localityId: loc.id } }, { returnDocument: 'after' }).lean())!;
    if (wasComplete) {
      await clearConv(u);
      return sendText(phone, `Done. Your area is now *${loc.name}*. New ads will use it.`);
    }
  } else if (state === 'ONBOARD_CONSENT' && !u.consentAt) {
    if (['consent_yes', 'agree', 'yes', 'y', 'ok'].includes(lower)) {
      u = (await User.findOneAndUpdate({ _id: u._id }, { $set: { consentAt: new Date() } }, { returnDocument: 'after' }).lean())!;
    } else if (['consent_no', 'no', 'no thanks'].includes(lower)) {
      return sendText(phone, "No problem. You can't use Preowned without agreeing to the rules. Message me again whenever you're ready.");
    } else {
      return sendButtons(phone, 'Please tap *Agree* to continue.', [{ id: 'consent_yes', title: 'Agree' }, { id: 'consent_no', title: 'No thanks' }]);
    }
  }

  // ask for the next missing thing
  if (!u.name) {
    await setConv(u, 'ONBOARD_NAME');
    return sendText(phone, "Hi! 👋 Welcome to *Preowned*: buy and sell second-hand things with people nearby.\n\nWhat's your first name?");
  }
  if (!u.localityId) {
    await setConv(u, 'ONBOARD_AREA');
    return sendText(phone, `Nice to meet you, ${u.name}! Which neighbourhood are you in? Reply with a number:\n${areaMenu()}`);
  }
  if (!u.consentAt) {
    await setConv(u, 'ONBOARD_CONSENT');
    return sendButtons(
      phone,
      'Before we start, please agree to the rules:\n\n' +
        '• All payments go through escrow. Never pay or get paid outside Preowned.\n' +
        '• Your phone number is never shown to other users.\n' +
        '• Meet in public places and check items before accepting them.',
      [{ id: 'consent_yes', title: 'Agree' }, { id: 'consent_no', title: 'No thanks' }],
    );
  }
  await clearConv(u);
  return sendButtons(phone, `You're all set, ${u.name}! 🎉 What would you like to do?`, MENU);
}

// ---------------------------------------------------------------------------
// Posting an ad: photos -> title -> price range -> description -> confirm
// ---------------------------------------------------------------------------
async function addPhoto(user: IUser, draft: Draft, mediaId: string | undefined) {
  const images = draft.images ?? [];
  if (images.length >= MAX_IMAGES) {
    return sendText(user.phone, `That's the maximum of ${MAX_IMAGES} photos. Type *done* to continue.`);
  }
  if (!mediaId) return sendText(user.phone, "Sorry, I couldn't read that photo. Please send it again.");
  try {
    const key = await storeImage(await downloadMedia(mediaId), String(user._id));
    images.push(key);
  } catch (e) {
    if (e instanceof HttpError) return sendText(user.phone, e.message);
    console.error('photo failed', e);
    return sendText(user.phone, "Sorry, I couldn't use that photo. Please send a JPG or PNG.");
  }
  await setConv(user, 'PHOTOS', { ...draft, images });
  return sendButtons(user.phone, `Got photo ${images.length}/${MAX_IMAGES}. Send more, or tap Done.`, [
    { id: 'done', title: 'Done' }, { id: 'cancel_draft', title: 'Cancel' },
  ]);
}

async function sellStep(user: IUser, state: string, draft: Draft, msg: Msg, raw: string, lower: string) {
  const phone = user.phone;
  switch (state) {
    case 'PHOTOS': {
      if (msg.type === 'image') return addPhoto(user, draft, msg.mediaId);
      if (lower === 'done') {
        if (!draft.images?.length) return sendText(phone, 'Please send at least one photo first. 📸');
        await setConv(user, 'TITLE', draft);
        return sendText(phone, 'What are you selling? Send a short name, e.g. "iPhone 12, 128 GB, blue".');
      }
      return sendText(phone, 'Please send photos of the item, then type *done*.');
    }
    case 'TITLE': {
      if (msg.type !== 'text' || raw.length < 3) return sendText(phone, 'Please send a short name for the item (at least 3 characters).');
      draft.title = raw.slice(0, 80);
      await setConv(user, 'RANGE', draft);
      return sendText(
        phone,
        'What price range would you accept? Send it like *500-600*.\n\n' +
          '• Buyers only see the *higher* number as your asking price.\n' +
          '• You only see bids at or above the *lower* number.\n' +
          '(Send a single number for a fixed price.)',
      );
    }
    case 'RANGE': {
      const r = msg.type === 'text' ? parseRange(raw) : null;
      if (!r) return sendText(phone, "I couldn't read that. Please send a range like *500-600* or *5k-6k*.");
      draft.min = r.min;
      draft.max = r.max;
      await setConv(user, 'DESC', draft);
      return sendText(
        phone,
        `Buyers will see *${inr(r.max)}*. Bids below ${inr(r.min)} will never be shown to you.\n\n` +
          'Now add a short description: condition, age, any defects, what is included.',
      );
    }
    case 'DESC': {
      if (msg.type !== 'text' || raw.length < 5) return sendText(phone, 'Please write a short description (at least 5 characters).');
      draft.description = raw.slice(0, 1000);
      await setConv(user, 'CONFIRM', draft);
      return sendButtons(
        phone,
        `Please check your ad:\n\n*${draft.title}*\nBuyers see: ${inr(draft.max!)}\nYour minimum: ${inr(draft.min!)} (private)\n` +
          `Pick-up area: ${localityById(user.localityId)?.name}\n${draft.description}\n\n📸 ${draft.images!.length} photo(s)\n\n` +
          'Your phone number stays private. Publish it?',
        [{ id: 'confirm_yes', title: 'Publish' }, { id: 'cancel_draft', title: 'Cancel' }],
      );
    }
    case 'CONFIRM': {
      if (!['confirm_yes', 'yes', 'y', 'publish'].includes(lower)) {
        return sendButtons(phone, 'Tap *Publish* to post your ad, or Cancel to discard it.', [
          { id: 'confirm_yes', title: 'Publish' }, { id: 'cancel_draft', title: 'Cancel' },
        ]);
      }
      const ad = await createAd(user, {
        title: draft.title!, description: draft.description!, imageKeys: draft.images!, minPrice: draft.min!, maxPrice: draft.max!,
      });
      await clearConv(user);
      return sendText(
        phone,
        ad.status === 'active'
          ? `✅ Your ad #${ad.adId} is live: ${env.publicBaseUrl}/ads/${ad.adId}\n\nI'll message you here when a bid of ${inr(ad.minPrice)} or more arrives. Send *bids ${ad.adId}* any time to see them.`
          : `✅ Your ad #${ad.adId} was received and will go live after a quick review.`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------
const ago = (d: Date) => {
  const m = Math.round((Date.now() - +d) / 60_000);
  return m < 2 ? 'just now' : m < 90 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

async function command(user: IUser, msg: Msg, raw: string, lower: string) {
  const phone = user.phone;

  // a photo out of the blue starts a new ad with that photo
  if (msg.type === 'image') {
    await setConv(user, 'PHOTOS', { images: [] });
    await sendText(phone, "Let's make an ad from that photo! 📸 Send up to 5 photos in total.");
    return addPhoto(user, { images: [] }, msg.mediaId);
  }
  if (lower === 'sell' || lower === 'start_sell' || lower === 'new' || /\bsell\b/.test(lower)) {
    await setConv(user, 'PHOTOS', { images: [] });
    return sendText(phone, `Great! 📸 Send up to ${MAX_IMAGES} photos of the item. When you've sent them all, type *done*.`);
  }
  if (lower === 'area') {
    await setConv(user, 'ONBOARD_AREA');
    return sendText(phone, `Which neighbourhood are you in? Reply with a number:\n${areaMenu()}`);
  }
  if (lower === 'my ads' || lower === 'myads' || lower === 'my_ads' || lower === 'ads') {
    const ads = await sellerAds(user._id);
    if (!ads.length) return sendText(phone, "You don't have any ads yet. Type *sell* to create one.");
    const lines = await Promise.all(ads.map(async (a) => {
      const n = (await eligibleBidsFor(a)).filter((b) => b.state === 'open').length;
      return `#${a.adId} ${a.title}\n   ${inr(a.minPrice)}–${inr(a.maxPrice)} · ${a.status} · ${n} bid${n === 1 ? '' : 's'}`;
    }));
    return sendText(phone, `Your ads:\n${lines.join('\n')}\n\nSend *bids <number>* to see bids, or *sold <number>* / *remove <number>*.`);
  }

  const bidsM = lower.match(/^bids?\s+#?(\d+)$/);
  if (bidsM) {
    const ad = await Ad.findOne({ adId: Number(bidsM[1]), sellerId: user._id }).lean();
    if (!ad) return sendText(phone, "I couldn't find that ad among yours.");
    const bids = (await eligibleBidsFor(ad)).filter((b) => b.state === 'open');
    if (!bids.length) {
      return sendText(phone, `No bids of ${inr(ad.minPrice)} or more on #${ad.adId} yet. Lower bids are never shown to you. I'll message you when one arrives.`);
    }
    const lines = bids.map((b) => `${alias(ad.adId, b.buyerId)} · ${inr(b.amount)} · ${ago(b.createdAt)}`);
    return sendText(
      phone,
      `Bids on #${ad.adId} ${ad.title}:\n${lines.join('\n')}\n\nTo accept one, reply *accept ${ad.adId} ${alias(ad.adId, bids[0].buyerId)}* (use the code at the start of the line).`,
    );
  }
  const acceptM = lower.match(/^accept\s+#?(\d+)\s+([a-z0-9]{4})$/);
  if (acceptM) {
    const { bid } = await sellerBidByAlias(user, Number(acceptM[1]), acceptM[2]);
    await acceptBid(user, String(bid._id));
    return sendText(phone, `✅ Accepted ${inr(bid.amount)}. The buyer has 24 hours to pay into escrow. I'll tell you as soon as they do. Don't hand the item over before that.`);
  }
  const bidM = lower.match(/^bid\s+#?(\d+)\s+(?:rs\.?\s*|₹\s*)?([\d,.]+k?)$/);
  if (bidM) {
    const amount = parsePrice(bidM[2]);
    if (!amount) return sendText(phone, 'Please send the bid like *bid 12 500* (ad number, then your price in rupees).');
    // the service-area check is inside placeBid: no location, expired, or outside the area => an HttpError reply
    const bid = await placeBid(user, Number(bidM[1]), amount, 'whatsapp');
    const ad = await Ad.findById(bid.adId).select('title adId').lean();
    return sendText(phone, `Bid placed: ${inr(bid.amount)} on #${ad?.adId} ${ad?.title ?? ''}. It stays valid for 48 hours. Send the same command again to change it. You pay nothing unless the seller accepts, and then only into escrow.`);
  }
  const manage = lower.match(/^(sold|remove|delete)\s+#?(\d+)$/);
  if (manage) {
    const id = Number(manage[2]);
    if (manage[1] === 'sold') {
      await markSoldOffline(user, id);
      return sendText(phone, `Marked ad #${id} as sold. 🎉`);
    }
    await removeAd(user, id);
    return sendText(phone, `Ad #${id} has been removed.`);
  }
  if (lower === 'help' || lower === 'menu' || lower === '?') return sendText(phone, HELP);
  return sendButtons(phone, `Hi ${user.name}! What would you like to do?\n\nSend *help* to see all commands.`, MENU);
}

/** A WhatsApp location message: check it against the service area (never trust typed place names or coordinates). */
async function locationShared(user: IUser, msg: Msg) {
  const phone = user.phone;
  const f = await getFence();
  if (!f.enabled) return sendText(phone, 'Thanks! No location check is needed right now.');
  // Searching for a place in WhatsApp's picker gives a named pin: that says where they LOOKED, not where they ARE.
  if (msg.label && env.geoRejectNamedPlaces) {
    return sendText(phone, 'That looks like a place picked on the map. Please tap the 📎 attach icon → *Location* → *Send your current location*.');
  }
  const r = await recordLocation(user, 'whatsapp', { lat: msg.lat, lng: msg.lng, sourceAt: msg.at ? new Date(msg.at) : undefined });
  if (r.ignored) return sendText(phone, 'I already have a newer location from you, so I ignored that older one.');
  if (r.inside) {
    return sendText(phone, `✅ Location confirmed: you are within ${f.name}. You can bid for the next ${f.ttlMinutes} minutes, for example *bid 12 500*.`);
  }
  return sendText(phone, `Sorry, bidding is limited to people within ${f.radiusKm} km of ${f.name}, and you appear to be outside it. If you are on the move, share your current location again when you are in the area.`);
}
