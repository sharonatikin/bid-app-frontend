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
npm run test:api     # 63 end-to-end checks
```

## WhatsApp / Meta setup
1. Meta developer app → WhatsApp product → get the phone number ID and a permanent access token.
2. Webhook callback URL: `https://<your-domain>/api/webhook`, verify token = `WA_VERIFY_TOKEN`; subscribe to `messages`.
   Set `WA_APP_SECRET` (signatures are checked).
3. Create two message templates: an **authentication** template for login codes (`WA_TPL_OTP`, with copy-code button) and a
   **utility** template "Preowned update: {{1}}" (`WA_TPL_UPDATE`). Templates are needed to message people more than 24 h
   after their last message; inside 24 h normal text is used.
4. Set `NEXT_PUBLIC_WA_NUMBER` (digits only) so the website can link to your bot.

## Not done / decisions for you
- **Payments are simulated.** Real escrow needs a licensed payment provider and legal advice (RBI rules in India).
- Auto-release after N days if the buyer never responds; dispute handling workflow; handover code (OTP at meet-up).
- Admin has an API only (`PATCH /api/admin/ads/:id` with `x-admin-token`), no UI.
- Rate limiting and the per-person message queue are in-process: for several servers use Redis/Mongo-based versions.
- Locality list is a small Bengaluru example (`lib/localities.ts`).
- Ads are created through WhatsApp only (no web posting form).
