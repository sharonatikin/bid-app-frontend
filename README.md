# Preowned: hyperlocal second-hand marketplace driven by WhatsApp

One Next.js 16 app contains everything: the WhatsApp bot (Cloud API webhook), the website, the API,
MongoDB storage (Mongoose) and photo storage (MongoDB GridFS, served to the front end at `/api/images/<key>`).

## How it works
- **Your WhatsApp number is your account.** The first message from an unknown number creates the account
  (name, neighbourhood, rules consent). Sellers are then always reachable for updates.
- **Selling** happens on WhatsApp: send `sell`, photos, title, a price range (`500-600`), description. Photos are re-encoded
  to webp (EXIF/GPS stripped), stored in MongoDB and shown on the website.
- **Buyers** see only the top of the range ("asking"). They can bid any amount up to it. Bids below the seller's minimum
  are stored but never shown to the seller, and the buyer's response is identical either way (no probing).
- The seller sees eligible bids anonymously (`Bidder AB12`), accepts one (on the web or `accept <ad> <code>` on WhatsApp).
- Buyer pays into **escrow**, seller hands over, buyer accepts and the funds are released.
  `awaiting_payment → in_escrow → handed_over → completed` (or `disputed`, `cancelled` before payment).
- **Website login** = phone number + 6-digit code sent to that WhatsApp number. Session is an httpOnly cookie, so a bid
  survives refresh and works from any browser you sign in on.
- Sellers get WhatsApp updates: bid received, order paid, handover, release, expiry.

## Run it
```bash
cp .env.example .env.local     # edit values
npm install
npm run dev                    # needs MongoDB at MONGODB_URI
```
Without `WA_ACCESS_TOKEN` the app runs in **dry-run mode**: nothing is sent, every outbound WhatsApp message is saved
in the `notifications` collection. With `ALLOW_DEV_ENDPOINTS=true`, `POST /api/dev/reset` seeds demo data and
`GET /api/dev/outbox?phone=…` shows messages; `DEV_SHOW_OTP=true` returns the login code in the API response.
The app refuses to start if either dev flag is on together with a real WhatsApp token.

Tests (app running with `ALLOW_DEV_ENDPOINTS=true DEV_SHOW_OTP=true WA_APP_SECRET=testsecret AUTH_SECRET=<16+ chars>`):
```bash
npm run test:api     # 117 end-to-end checks (add ADMIN_PHONES=919800000005 when starting the app)
```

## WhatsApp / Meta setup
1. Meta developer app → WhatsApp product → get the phone number ID and a permanent access token.
2. Webhook callback URL: `https://<your-domain>/api/webhook`, verify token = `WA_VERIFY_TOKEN`; subscribe to `messages`.
   Set `WA_APP_SECRET` (signatures are checked).
3. Create two message templates: an **authentication** template for login codes (`WA_TPL_OTP`, with copy-code button) and a
   **utility** template "Preowned update: {{1}}" (`WA_TPL_UPDATE`). Templates are needed to message people more than 24 h
   after their last message; inside 24 h normal text is used.
4. Set `NEXT_PUBLIC_WA_NUMBER` (digits only) so the website can link to your bot.

## Location restriction (service area)
Bidding can be limited to a circle (centre + radius) set by an admin. One MongoDB document (`GeoFence`) is the only setting;
the website and the WhatsApp bot both read it, and the check lives inside `placeBid`, so every route into bidding is covered.

```
Admin (/admin/location) --PUT /api/admin/location--> GeoFence (+ GeoAudit) <--read (10 s cache, invalidated on save)--+
Website  --POST /api/location/verify {lat,lng,accuracy}--> recordLocation --> LocationCheck --+--> assertLocationOk
WhatsApp --location message (webhook)------------------> recordLocation --> LocationCheck --+    (inside placeBid)
```
- **Admin:** sign in normally with a number listed in `ADMIN_PHONES`; the **Admin** link appears. Map (Leaflet/OpenStreetMap),
  place search, lat/lng, radius, on/off, validity minutes, max GPS error. Every save is audit-logged and bumps a `version`,
  which makes everyone's earlier location checks invalid (so a radius change applies to people already active).
- **Website:** the bid panel shows "Verify my location"; the browser position goes to the server, which does the Haversine
  check (boundary counts as inside). Denied/timeout/unavailable/imprecise/outside each get a clear message.
- **WhatsApp:** share *Send your current location*; then `bid 12 500` places a bid. Typed places/coordinates never count,
  named map-picker pins are refused (`GEO_WA_REJECT_NAMED`), stale (>10 min) messages are refused, older messages never
  override newer ones. Check on a real phone that "current location" messages are not rejected by the named-place rule.
- **Reuse:** one valid check (default 60 min, admin-configurable) covers both channels for that person.
- **Stored data:** coordinates rounded to ~100 m, deleted after 30 days.
- **Not spoof-proof.** Browser GPS and WhatsApp locations are reported by the device and can be faked. Extra friction:
  accuracy limit, rate limit (20 checks / 10 min), impossible-travel check (>500 km/h between checks), short expiry.
  Strong proof of presence needs something else, e.g. a handover code exchanged at the meeting.
- Only **bidding** is gated. Browsing is open; to also gate paying into escrow or signup, call `assertLocationOk` there.
- Multi-server: config cache is per process (changes seen within 10 s); the rate limiter is in-process.
- Migration: none needed. New collections (`geofences`, `geoaudits`, `locationchecks`) are created on first use; with no
  GeoFence document the restriction is off.

## Not done / decisions for you
- **Payments are simulated.** Real escrow needs a licensed payment provider and legal advice (RBI rules in India).
- Auto-release after N days if the buyer never responds; dispute handling workflow; handover code (OTP at meet-up).
- Admin has an API only (`PATCH /api/admin/ads/:id` with `x-admin-token`), no UI.
- Rate limiting and the per-person message queue are in-process: for several servers use Redis/Mongo-based versions.
- Locality list is a small Bengaluru example (`lib/localities.ts`).
- Ads are created through WhatsApp only (no web posting form).
