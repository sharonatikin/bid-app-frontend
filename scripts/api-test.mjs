// End-to-end API tests. Needs: MongoDB, and the app started with
//   ALLOW_DEV_ENDPOINTS=true DEV_SHOW_OTP=true WA_APP_SECRET=testsecret AUTH_SECRET=<16+ chars>
import { createHmac } from 'node:crypto';
const BASE = process.env.BASE || 'http://localhost:3000';
const SECRET = process.env.WA_APP_SECRET || 'testsecret';
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { c ? pass++ : (fail++, console.log('  FAIL:', name, extra)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A "browser": its own cookie jar
class Browser {
  cookie = '';
  async req(method, path, body, headers = {}) {
    const res = await fetch(BASE + '/api' + path, {
      method, redirect: 'manual',
      headers: { 'content-type': 'application/json', ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const sc = res.headers.get('set-cookie');
    if (sc) { const c = sc.split(';')[0]; this.cookie = c.endsWith('=') ? '' : c; }
    const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch {}
    return { status: res.status, data, res };
  }
  get = (p) => this.req('GET', p);
  post = (p, b = {}) => this.req('POST', p, b);
  async login(phone) {
    const r = await this.post('/auth/request-code', { phone });
    const v = await this.post('/auth/verify', { phone, code: r.data.devCode, agree: true });
    return v;
  }
}
const phones = { asha: '9800000001', kiran: '9800000002', dev: '9800000003', ravi: '9800000004', meena: '9800000005' };
const as = async (n) => { const b = new Browser(); const v = await b.login(phones[n]); ok(v.status === 200, `login ${n}`, JSON.stringify(v.data)); return b; };
const outbox = async (phone) => (await new Browser().get('/dev/outbox' + (phone ? `?phone=${phone}` : ''))).data;

async function wa(from, msg) {
  const m = { id: 'wamid.' + Math.random().toString(36).slice(2), from, ...msg };
  const raw = JSON.stringify({ entry: [{ changes: [{ value: { messages: [m] } }] }] });
  const sig = 'sha256=' + createHmac('sha256', SECRET).update(raw).digest('hex');
  const res = await fetch(BASE + '/api/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': sig }, body: raw });
  await sleep(450);
  return res.status;
}
const say = (from, body) => wa(from, { type: 'text', text: { body } });
const lastText = async (phone) => { const o = await outbox(phone); return o.at(-1)?.text ?? ''; };

console.log('reset'); await new Browser().post('/dev/reset');

console.log('auth');
{
  const anon = new Browser();
  ok((await anon.get('/me/bids')).status === 401, '401 without cookie');
  ok((await anon.req('GET', '/me/bids', undefined, { 'x-user-id': '1' })).status === 401, 'x-user-id spoof rejected');
  ok((await anon.get('/me')).data.me === null, '/me null when signed out');
  const r = await anon.post('/auth/request-code', { phone: phones.asha });
  const bad = await anon.post('/auth/verify', { phone: phones.asha, code: '000000' === r.data.devCode ? '111111' : '000000', agree: true });
  ok(bad.status === 400 || bad.status === 401, 'wrong code rejected', bad.status);
  const good = await anon.post('/auth/verify', { phone: phones.asha, code: r.data.devCode, agree: true });
  ok(good.status === 200 && good.data.me.name === 'Asha', 'right code signs in');
  const other = new Browser(); await other.login(phones.asha);
  ok((await anon.get('/me/bids')).status === 200 && (await other.get('/me/bids')).status === 200, 'two browsers both signed in (another browser keeps the bid)');
  await other.post('/auth/logout');
  ok((await other.get('/me/bids')).status === 401 && (await anon.get('/me/bids')).status === 200, 'logout kills only that session');
  // attempt lock
  const t = new Browser(); const rc = await t.post('/auth/request-code', { phone: phones.kiran });
  for (let i = 0; i < 6; i++) await t.post('/auth/verify', { phone: phones.kiran, code: rc.data.devCode === '123456' ? '654321' : '123456', agree: true });
  ok((await t.post('/auth/verify', { phone: phones.kiran, code: rc.data.devCode, agree: true })).status !== 200, 'code locked after too many wrong tries');
}
await new Browser().post('/dev/reset');

console.log('ads and privacy');
const asha = await as('asha'), kiran = await as('kiran'), dev = await as('dev'), ravi = await as('ravi'), meena = await as('meena');
{
  const list = (await asha.get('/ads?lat=12.93&lng=77.62')).data;
  ok(list.total === 8, '8 ads');
  ok(!JSON.stringify(list).includes('minPrice') && !JSON.stringify(list).includes('"maxPrice"'), 'no min/max in public list');
  const cooker = list.items.find((a) => a.id === '7');
  ok(cooker.askingPrice === 600, 'asking price is the max');
  ok(!JSON.stringify((await asha.get('/ads/7')).data).includes('"minPrice"'), 'buyer detail has no minPrice');
  ok((await meena.get('/ads/7')).data.minPrice === 500, 'owner sees range');

  const below = await asha.post('/ads/7/bids', { amount: 450 });
  const inr_ = await kiran.post('/ads/7/bids', { amount: 520 });
  const shape = (r) => JSON.stringify(Object.keys(r.data).sort()) + r.status;
  ok([200, 201].includes(below.status) && [200, 201].includes(inr_.status), 'both bids accepted');
  ok(shape(below).replace(/20[01]$/, '') === shape(inr_).replace(/20[01]$/, ''), 'buyer response identical for eligible / ineligible');
  ok((await asha.post('/ads/7/bids', { amount: 601 })).status === 422, 'bid above asking rejected');
  const sb = (await meena.get('/seller/ads')).data.find((x) => x.ad.id === '7').bids;
  ok(sb.length >= 1 && sb.every((b) => b.amount >= 500), 'seller sees only bids >= min');
  ok(sb.every((b) => /^Bidder [A-Z0-9]{4}$/.test(b.alias)) && !JSON.stringify(sb).includes('Kiran'), 'bidders anonymous');
  ok((await ravi.post('/bids/' + sb[0].id + '/accept')).status >= 400, 'another seller cannot accept');
  const lowBidId = (await asha.get('/me/bids')).data.find((b) => b.adId === '7').id;
  ok((await meena.post('/bids/' + lowBidId + '/accept')).status === 404, 'accepting an ineligible bid -> 404');
  for (let i = 0; i < 8; i++) await dev.post('/ads/7/bids', { amount: 400 + i });
  ok((await dev.post('/ads/7/bids', { amount: 410 })).status === 429 || (await dev.post('/ads/7/bids', { amount: 411 })).status >= 400, 'revision cap');
  ok((await new Browser().post('/ads/7/bids', { amount: 500 })).status === 401, 'bidding needs sign-in');
  ok((await meena.post('/ads/7/bids', { amount: 500 })).status >= 400, 'cannot bid on own ad');
}

console.log('chat filter');
console.log('escrow');
{
  const sb = (await meena.get('/seller/ads')).data.find((x) => x.ad.id === '7').bids;
  const kb = sb.find((b) => b.amount === 520);
  const acc = await meena.post('/bids/' + kb.id + '/accept'); ok(acc.status === 200 || acc.status === 201, 'seller accepts', JSON.stringify(acc.data));
  const oid = acc.data.id ?? acc.data.order?.id ?? acc.data.orderId;
  ok((await asha.get('/ads/7')).data.status === 'reserved', 'ad reserved');
  ok((await dev.post('/ads/7/bids', { amount: 550 })).status >= 400, 'no new bids while reserved');
  ok((await meena.post(`/orders/${oid}/pay`)).status >= 400, 'seller cannot pay');
  ok((await asha.get(`/orders/${oid}`)).status === 403 || (await asha.get(`/orders/${oid}`)).status === 404, 'stranger cannot read order');
  ok((await kiran.post(`/orders/${oid}/handover`)).status >= 400, 'buyer cannot hand over');
  ok((await meena.post(`/orders/${oid}/handover`)).status >= 400, 'handover before payment blocked');
  ok((await kiran.post(`/orders/${oid}/pay`)).status === 200, 'buyer pays into escrow');
  ok((await kiran.post(`/orders/${oid}/pay`)).status >= 400, 'double pay blocked');
  ok((await kiran.post(`/orders/${oid}/accept`)).status >= 400, 'accept before handover blocked');
  ok((await kiran.post(`/orders/${oid}/messages`, { text: 'call me on 9876543210' })).status >= 400, 'chat blocks phone numbers');
  ok((await kiran.post(`/orders/${oid}/messages`, { text: 'Is 6pm ok?' })).status < 300, 'chat ok');
  ok((await meena.post(`/orders/${oid}/handover`)).status === 200, 'seller hands over');
  const o = await kiran.post(`/orders/${oid}/accept`); ok(o.status === 200, 'buyer accepts');
  ok((await kiran.get(`/orders/${oid}`)).data.status === 'completed', 'completed');
  ok((await asha.get('/ads/7')).data.status === 'sold', 'ad sold');
  const ob = await outbox(`91${phones.meena}`);
  ok(ob.some((n) => /accepted|released/i.test(n.text)), 'seller was notified of release');
  // cancel path on another ad
  const b = await dev.post('/ads/1/bids', { amount: 4200 }); ok(b.status === 200, 'bid ad1');
  const bid = (await ravi.get('/seller/ads')).data.find((x) => x.ad.id === '1').bids.find((x) => x.amount >= 4200);
  const a2 = await ravi.post('/bids/' + bid.id + '/accept'); const oid2 = a2.data.id ?? a2.data.order?.id ?? a2.data.orderId;
  ok((await ravi.post(`/orders/${oid2}/cancel`)).status === 200, 'cancel before payment');
  ok((await asha.get('/ads/1')).data.status === 'active', 'ad reopens after cancel');
}

console.log('pickup or home delivery (Porter), demo payments');
{
  const bid = (await meena.get('/seller/ads')).data.find((x) => x.ad.id === '3').bids.find((b) => b.amount === 17000);
  const acc = await meena.post('/bids/' + bid.id + '/accept'); const oid = acc.data.id;
  const pt = (lat, lng, a) => ({ action: 'set_point', lat, lng, address: a, landmark: '', pincode: '560034' });
  const v0 = (await kiran.get(`/orders/${oid}`)).data;
  ok(v0.delivery.mode === 'pickup' && v0.payment.total === 17000 && v0.payment.deliveryFee === 0, 'default is self pickup, no fee', JSON.stringify(v0.payment));
  ok((await meena.post(`/orders/${oid}/delivery`, { action: 'set_mode', mode: 'porter' })).status === 403, 'seller cannot choose delivery');
  ok((await asha.post(`/orders/${oid}/delivery`, { action: 'set_mode', mode: 'porter' })).status === 404, 'stranger cannot choose delivery');
  ok((await kiran.post(`/orders/${oid}/delivery`, { action: 'set_mode', mode: 'porter' })).data.delivery.mode === 'porter', 'buyer asks for home delivery');
  ok((await kiran.post(`/orders/${oid}/pay`)).status >= 400, 'cannot pay before both spots are set');
  ok((await kiran.post(`/orders/${oid}/delivery`, pt(12.9352, 77.6245, 'Flat 4B Green Apts 5th Cross'))).status === 200, 'buyer sets drop');
  ok((await meena.post(`/orders/${oid}/delivery`, pt(12.9279, 77.6271, '12 Main Road Koramangala'))).data.delivery.status === 'ready', 'seller sets pickup');
  const fare = (await kiran.post(`/orders/${oid}/delivery`, { action: 'quote' })).data.delivery.fare;
  const pv = (await kiran.get(`/orders/${oid}`)).data.payment;
  ok(fare > 0 && pv.total === 17000 + fare && pv.canPay, 'total = item + Porter fare', JSON.stringify(pv));
  ok((await meena.get(`/orders/${oid}`)).data.payment.total === 17000, 'seller sees the item price only');
  ok((await kiran.post(`/orders/${oid}/delivery`, { action: 'set_mode', mode: 'pickup' })).data.payment.total === 17000, 'switching back to pickup drops the fare');
  await kiran.post(`/orders/${oid}/delivery`, { action: 'set_mode', mode: 'porter' });
  await kiran.post(`/orders/${oid}/delivery`, pt(12.9352, 77.6245, 'Flat 4B Green Apts 5th Cross'));
  await meena.post(`/orders/${oid}/delivery`, pt(12.9279, 77.6271, '12 Main Road Koramangala'));
  ok((await kiran.post(`/orders/${oid}/pay`)).status === 200, 'buyer pays item + fare into escrow');
  ok((await kiran.get(`/orders/${oid}`)).data.timeline.some((e) => /Porter delivery/.test(e.label)), 'timeline shows the delivery fee');
  ok((await kiran.post(`/orders/${oid}/delivery`, { action: 'set_mode', mode: 'pickup' })).status === 409, 'choice is locked after paying');
  ok((await meena.post(`/orders/${oid}/handover`)).status >= 400, 'seller cannot hand over until a rider is booked');
  ok((await kiran.post(`/orders/${oid}/delivery`, { action: 'book' })).data.delivery.status === 'booked', 'buyer books the rider');
  ok((await meena.post(`/orders/${oid}/handover`)).status === 200, 'seller hands over to the rider');
  ok((await kiran.post(`/orders/${oid}/accept`)).status === 200, 'buyer accepts, payment released');
}

console.log('webhook / whatsapp');
{
  const bad = await fetch(BASE + '/api/webhook', { method: 'POST', headers: { 'x-hub-signature-256': 'sha256=00' }, body: '{}' });
  ok(bad.status === 401 || bad.status === 403, 'bad signature rejected', bad.status);
  const NEW = '919811122233';
  await say(NEW, 'hi');
  ok(/name/i.test(await lastText(NEW)), 'unknown number gets onboarding (asks name)', await lastText(NEW));
  await say(NEW, 'Nisha');
  await say(NEW, 'Koramangala');
  const afterArea = await lastText(NEW);
  await say(NEW, 'yes'); await say(NEW, 'agree');
  const login = new Browser();
  const r = await login.post('/auth/request-code', { phone: NEW.slice(2) });
  const v = await login.post('/auth/verify', { phone: NEW.slice(2), code: r.data.devCode, agree: true });
  ok(v.status === 200 && v.data.me.name === 'Nisha', 'WhatsApp-created account can sign in on the web', JSON.stringify(v.data) + afterArea);
  const code = (await outbox(NEW)).filter((n) => n.kind === 'otp').at(-1);
  ok(code && code.text.includes(r.data.devCode), 'login code sent to the WhatsApp number');

  await say(NEW, 'sell');
  await wa(NEW, { type: 'image', image: { id: 'm1', caption: '' } });
  await wa(NEW, { type: 'image', image: { id: 'm2', caption: '' } });
  await say(NEW, 'done');
  await say(NEW, 'Steel almirah');
  await say(NEW, '500-600');
  await say(NEW, 'Two door almirah, good condition');
  await say(NEW, 'yes');
  const mine = (await login.get('/seller/ads')).data;
  ok(mine.length === 1 && mine[0].ad.minPrice === 500 && mine[0].ad.maxPrice === 600 && mine[0].ad.images.length === 2, 'ad created from WhatsApp with range + 2 photos', JSON.stringify(mine).slice(0, 300) + ' | ' + await lastText(NEW));
  const ad = mine[0]?.ad;
  if (ad) {
    const full = await fetch(BASE + ad.images[0]); const buf = Buffer.from(await full.arrayBuffer());
    ok(full.headers.get('content-type') === 'image/webp', 'image served as webp');
    ok(!buf.includes(Buffer.from('SECRET-EXIF-MARKER')), 'EXIF stripped');
    const th = Buffer.from(await (await fetch(BASE + ad.thumbnail)).arrayBuffer());
    ok(th.length < buf.length, 'thumbnail smaller');
    ok((await fetch(BASE + '/api/images/' + '0'.repeat(32))).status === 404, 'unknown image 404');
    ok((await fetch(BASE + '/api/images/../../etc/passwd')).status >= 400, 'bad image key rejected');
    const before = (await outbox(NEW)).length;
    await asha.post(`/ads/${ad.id}/bids`, { amount: 300 }); await sleep(400);
    ok((await outbox(NEW)).length === before, 'below-min bid: no seller notification');
    await kiran.post(`/ads/${ad.id}/bids`, { amount: 550 }); await sleep(600);
    const ob = await outbox(NEW);
    ok(ob.length > before && ob.at(-1).channel === 'text', 'in-range bid notifies seller (free-form text, in 24h window)', JSON.stringify(ob.at(-1)));
    await say(NEW, 'bids ' + ad.id);
    const t = await lastText(NEW); ok(/^([A-Z0-9]{4}) · /m.test(t) && t.includes('550') && !t.includes('300'), 'bids command lists only eligible bids', t);
    const code = t.match(/^([A-Z0-9]{4}) · /m)[1];
    await say(NEW, `accept ${ad.id} ${code}`);
    ok((await kiran.get('/me/bids')).data.some((b) => b.adId === ad.id && b.status === 'won'), 'accept over WhatsApp works');
  }
}

console.log('admin');
{
  const b = new Browser();
  ok((await b.req('PATCH', '/admin/ads/2', { status: 'hidden' })).status >= 400, 'admin needs token');
}


console.log('service area (location restriction)');
{
  await new Browser().post('/dev/reset');
  const A = await as('asha'), K = await as('kiran'), D = await as('dev'), M = await as('meena'); // Meena = admin (ADMIN_PHONES)
  const CENTRE = { lat: 12.9352, lng: 77.6245 };
  const IN = { lat: 12.94, lng: 77.63 }, OUT = { lat: 12.9952, lng: 77.6245 }; // ~0.7 km and ~6.7 km away
  const hav = (a, b) => { const r = (d) => (d * Math.PI) / 180, dl = r(b.lat - a.lat), dn = r(b.lng - a.lng);
    const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dn / 2) ** 2; return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h))); };
  const fence = (o = {}) => ({ name: 'Koramangala', ...CENTRE, radiusKm: 5, enabled: true, ttlMinutes: 60, maxAccuracyM: 1000, ...o });
  const put = (b, o) => b.req('PUT', '/admin/location', fence(o));
  const verify = (b, p, extra = {}) => b.post('/location/verify', { ...p, ...extra });
  const bid = (b, amt = 500) => b.post('/ads/7/bids', { amount: amt });

  // --- admin
  ok((await new Browser().get('/admin/location')).status === 401, 'admin API needs sign-in');
  ok((await A.get('/admin/location')).status === 403, 'non-admin cannot read admin config');
  ok((await A.req('PUT', '/admin/location', fence())).status === 403, 'non-admin cannot change it');
  ok((await M.get('/admin/location')).data.fence.enabled === false, 'restriction is off by default');
  ok((await bid(A)).status < 300, 'bidding works while the restriction is off');
  ok((await put(M, { radiusKm: -1 })).status === 422, 'rejects negative radius');
  ok((await put(M, { lat: 91 })).status === 422, 'rejects latitude 91');
  ok((await put(M, { enabled: 'yes' })).status === 422, 'rejects non-boolean enabled');
  ok((await put(M, { name: '' })).status === 422, 'rejects empty name');
  const saved = await put(M); ok(saved.status === 200 && saved.data.fence.enabled && saved.data.fence.version >= 1, 'admin enables the restriction', JSON.stringify(saved.data));
  ok(saved.data.audit.length >= 1 && /^\+91/.test(saved.data.audit[0].admin), 'change is audit-logged (masked admin number)');
  const st = (await A.get('/location/status')).data;
  ok(st.enabled && !st.verified && st.areaName === 'Koramangala' && !('lat' in st), 'buyers see status but not the centre point');

  // --- web: direct API without a check
  const direct = await bid(A, 520); ok(direct.status === 403 && direct.data.code === 'LOCATION_REQUIRED', 'direct bid API call without location is refused', JSON.stringify(direct.data));
  ok((await new Browser().post('/location/verify', IN)).status === 401, 'verify needs sign-in');
  // --- invalid input
  const inv = async (p, name) => { const r = await verify(A, p); ok(r.status === 422 && r.data.code === 'LOCATION_INVALID', name, JSON.stringify(r.data)); };
  await inv({}, 'missing location -> 422'); await inv({ lat: 'abc', lng: 'x' }, 'non-numeric -> 422'); await inv({ lat: '12.94', lng: '77.63' }, 'numeric strings are refused');
  await inv({ lat: 999, lng: 77 }, 'latitude out of range'); await inv({ lat: 0, lng: 0 }, '(0,0) placeholder refused'); await inv({ lat: null, lng: null }, 'null refused');
  const acc = await verify(A, IN, { accuracy: 5000 }); ok(acc.status === 422 && acc.data.code === 'LOCATION_INACCURATE', 'too-imprecise fix refused');
  ok((await bid(A)).status === 403, 'still cannot bid after bad attempts');
  // --- outside, then inside
  const out = await verify(A, OUT); ok(out.status === 200 && out.data.inside === false && !('distanceKm' in out.data), 'outside the radius: reported outside, distance not revealed');
  const outBid = await bid(A); ok(outBid.status === 403 && outBid.data.code === 'LOCATION_OUTSIDE', 'outside user cannot bid');
  const inn = await verify(A, IN, { accuracy: 30 }); ok(inn.status === 200 && inn.data.inside === true && inn.data.verified === true, 'inside the radius: verified');
  ok((await bid(A, 520)).status < 300, 'verified inside user can bid');
  const far = await verify(A, { lat: 28.6139, lng: 77.209 }); ok(far.status === 403 && far.data.code === 'LOCATION_SUSPICIOUS', 'impossible jump (Bengaluru -> Delhi in seconds) refused');
  // --- expiry
  ok((await new Browser().post('/dev/expire-location')).data.expired >= 1, 'test helper expired the checks');
  const exp = await bid(A, 530); ok(exp.status === 403 && exp.data.code === 'LOCATION_EXPIRED', 'expired verification is refused');
  // --- exact boundary
  const d = hav(CENTRE, IN);
  await put(M, { radiusKm: d }); const edge = await verify(K, IN); ok(edge.data.inside === true, 'exactly on the boundary counts as inside', JSON.stringify(edge.data));
  await put(M, { radiusKm: d - 1e-6 }); const edge2 = await verify(K, IN); ok(edge2.data.inside === false, 'a hair outside the boundary is outside');
  // --- changing settings invalidates old checks everywhere
  await put(M, { radiusKm: 5 }); await verify(A, IN);
  ok((await bid(A, 540)).status < 300, 'A verified under current settings');
  await put(M, { radiusKm: 4 });
  const stale = await bid(A, 541); ok(stale.status === 403 && stale.data.code === 'LOCATION_REQUIRED', 'admin change makes earlier checks invalid (website)');
  // --- disable
  await put(M, { radiusKm: 4, enabled: false });
  ok((await bid(D, 500)).status < 300, 'disabled restriction: bidding open to all again');
  ok((await M.get('/admin/location')).data.audit.length >= 6, 'every change is in the audit log');

  // --- WhatsApp (same central setting)
  await put(M, { radiusKm: 5 });
  const DEV = '919800000003', ASHA = '919800000001';
  const loc = (from, p, extra = {}, ageSec = 0) => wa(from, { type: 'location', location: { latitude: p.lat, longitude: p.lng, ...extra }, timestamp: String(Math.floor(Date.now() / 1000) - ageSec) });
  await say(DEV, 'bid 7 500');
  let t = await lastText(DEV); ok(/current location/i.test(t), 'WhatsApp bid without a shared location asks for it', t);
  await say(DEV, 'I am in Koramangala, lat 12.9352 lng 77.6245');
  await say(DEV, 'bid 7 500'); ok(/current location/i.test(await lastText(DEV)), 'typed place/coordinates do not count');
  await loc(DEV, IN, { name: 'Koramangala Social' }); ok(/current location/i.test(await lastText(DEV)), 'a named place from the map picker is refused');
  await loc(DEV, IN, {}, 11 * 60); ok(/too old/i.test(await lastText(DEV)), 'stale location message refused');
  await loc(DEV, OUT); t = await lastText(DEV); ok(/outside/i.test(t), 'WhatsApp location outside the radius is rejected', t);
  await say(DEV, 'bid 7 500'); ok(!/Bid placed/.test(await lastText(DEV)), 'WhatsApp bid refused while outside');
  await loc(DEV, { lat: 0, lng: 0 }); ok(/not valid/i.test(await lastText(DEV)), 'invalid WhatsApp coordinates refused');
  await loc(DEV, IN); t = await lastText(DEV); ok(/confirmed/i.test(t), 'WhatsApp location inside is confirmed', t);
  await loc(DEV, OUT, {}, 90); ok(/newer location/i.test(await lastText(DEV)), 'out-of-order (older) location is ignored');
  await say(DEV, 'bid 7 500'); t = await lastText(DEV); ok(/Bid placed/.test(t), 'WhatsApp bid works after a valid location', t);
  ok(!/minimum|eligible/i.test(t), 'WhatsApp bid reply does not reveal eligibility');
  // buyer who verified on WhatsApp is also known to the website (one account, one setting)
  const Dweb = await as('dev'); ok((await Dweb.get('/location/status')).data.verified === true, 'a WhatsApp check also counts on the website for the same person');
  // admin change is seen by the bot at once
  await put(M, { radiusKm: 3 });
  await say(DEV, 'bid 7 510'); ok(/current location/i.test(await lastText(DEV)), 'WhatsApp bot uses the updated settings (re-verify required)');
  await new Browser().post('/dev/expire-location');
  await put(M, { radiusKm: 3, enabled: false });
  await say(ASHA, 'bid 7 450'); ok(/Bid placed/.test(await lastText(ASHA)), 'WhatsApp bidding open when restriction is disabled');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
