// End-to-end test of the REAL Razorpay escrow path (against scripts/mock-razorpay.mjs: no money, no account).
// Start the mock:   node scripts/mock-razorpay.mjs
// Start the app:    ALLOW_DEV_ENDPOINTS=true DEV_SHOW_OTP=true WA_APP_SECRET=testsecret AUTH_SECRET=<16+ chars> ADMIN_PHONES=919800000005 \
//                   RAZORPAY_KEY_ID=rzp_test_mock RAZORPAY_KEY_SECRET=mocksecret RAZORPAY_WEBHOOK_SECRET=whsecret \
//                   RAZORPAY_BASE_URL=http://127.0.0.1:4010 npm start
// Run:              node scripts/payment-test.mjs        (takes ~70 s: one check waits for the retry sweep)
import { createHmac } from 'node:crypto';
const BASE = process.env.BASE || 'http://localhost:3000';
const MOCK = process.env.MOCK || 'http://127.0.0.1:4010';
const KEY_SECRET = 'mocksecret', WH_SECRET = 'whsecret';
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { c ? pass++ : (fail++, console.log('  FAIL:', name, extra)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hmac = (secret, s) => createHmac('sha256', secret).update(s).digest('hex');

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
    return { status: res.status, data };
  }
  get = (p) => this.req('GET', p);
  post = (p, b = {}) => this.req('POST', p, b);
  put = (p, b = {}) => this.req('PUT', p, b);
  async login(phone) {
    const r = await this.post('/auth/request-code', { phone });
    return this.post('/auth/verify', { phone, code: r.data.devCode, agree: true });
  }
}
const phones = { asha: '9800000001', kiran: '9800000002', dev: '9800000003', ravi: '9800000004', meena: '9800000005' };
const as = async (n) => { const b = new Browser(); const v = await b.login(phones[n]); ok(v.status === 200, `login ${n}`); return b; };

const mock = async (path, body) => (await fetch(MOCK + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json();
const mlog = () => mock('/_log');
const calls = async (m) => (await mlog()).filter((c) => `${c.method} ${c.path}`.includes(m));

/** webhook as Razorpay would send it */
async function webhook(event, payment, secret = WH_SECRET) {
  const raw = JSON.stringify({ event, payload: { payment: { entity: payment } } });
  const res = await fetch(BASE + '/api/razorpay/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'x-razorpay-signature': hmac(secret, raw) }, body: raw });
  return res.status;
}
/** Buyer opens checkout, "pays" at Razorpay (mock), returns {checkout, payment} */
async function paidAtRazorpay(buyer, oid, over = {}) {
  const c = await buyer.post(`/orders/${oid}/payment`); ok(c.status === 200, 'start payment', JSON.stringify(c.data));
  const p = await mock('/_test/pay', { order_id: c.data.rzpOrderId, ...over });
  return { checkout: c.data, payment: p };
}
const confirmBody = (c, p) => ({ razorpay_order_id: c.rzpOrderId, razorpay_payment_id: p.id, razorpay_signature: hmac(KEY_SECRET, `${c.rzpOrderId}|${p.id}`) });

async function orderFor(seller, buyer, adNo, amount) {
  const ads = (await seller.get('/seller/ads')).data;
  const bid = ads.find((x) => x.ad.id === String(adNo)).bids.find((b) => b.amount === amount);
  const acc = await seller.post(`/bids/${bid.id}/accept`);
  ok(acc.status === 201 || acc.status === 200, `accept bid on ad ${adNo}`, JSON.stringify(acc.data));
  return acc.data.id;
}

await mock('/_test/reset', {});
console.log('reset'); await new Browser().post('/dev/reset');
const [asha, kiran, dev, ravi, meena] = await Promise.all(['asha', 'kiran', 'dev', 'ravi', 'meena'].map(as));
{ const r = await asha.post('/ads/4/bids', { amount: 6000 }); ok(r.status < 300, 'asha bids on ad 4', r.status); }

// ---------------------------------------------------------------------------------------------------------------
console.log('A. self pickup, full escrow lifecycle');
const A = await orderFor(meena, kiran, 7, 520);
{
  const v = (await kiran.get(`/orders/${A}`)).data;
  ok(v.payment.state === 'unpaid' && v.payment.total === 520 && v.payment.deliveryFee === 0, 'buyer sees item-only total', JSON.stringify(v.payment));
  ok(v.payment.blocked && !v.payment.canPay, 'cannot pay until the seller has a payout account', JSON.stringify(v.payment));
  const r = await kiran.post(`/orders/${A}/payment`);
  ok(r.status === 409 && r.data.code === 'SELLER_PAYOUT_SETUP', 'payment refused without seller payout account', JSON.stringify(r.data));
  ok((await kiran.post(`/admin/users/payout-account`, {})).status >= 400, 'non-admin cannot reach admin API');
  ok((await kiran.put(`/admin/users/payout-account`, { phone: phones.meena, accountId: 'acc_EVIL00000' })).status === 403, 'non-admin cannot link accounts');
  ok((await meena.put(`/admin/users/payout-account`, { phone: phones.meena, accountId: 'bogus' })).status === 422, 'bad account id rejected');
  for (const who of ['meena', 'ravi']) ok((await meena.put(`/admin/users/payout-account`, { phone: phones[who], accountId: `acc_TEST${who.toUpperCase()}01` })).status === 200, `link account ${who}`);

  const v2 = (await kiran.get(`/orders/${A}`)).data;
  ok(v2.payment.canPay, 'can pay once account linked', JSON.stringify(v2.payment));
  ok((await kiran.post(`/orders/${A}/pay`)).status === 409, 'demo pay endpoint refused when real keys are set');
  ok((await meena.post(`/orders/${A}/payment`)).status === 409, 'seller cannot start payment');
  ok((await asha.post(`/orders/${A}/payment`)).status === 404, 'stranger cannot start payment');

  const c1 = await kiran.post(`/orders/${A}/payment`);
  const c2 = await kiran.post(`/orders/${A}/payment`);
  ok(c1.data.rzpOrderId === c2.data.rzpOrderId, 'opening checkout twice reuses the same Razorpay order');
  ok(c1.data.amountPaise === 52000 && c1.data.total === 520, 'amount is server-computed', JSON.stringify(c1.data));
  const created = (await calls('POST /v1/orders'))[0].body;
  ok(created.amount === 52000 && created.transfers?.[0]?.on_hold === true && created.transfers[0].account === 'acc_TESTMEENA01' && created.transfers[0].amount === 52000, 'Razorpay order holds the transfer for the seller', JSON.stringify(created));

  const pay = await mock('/_test/pay', { order_id: c1.data.rzpOrderId });
  const bad = await kiran.post(`/orders/${A}/payment/confirm`, { ...confirmBody(c1.data, pay), razorpay_signature: 'deadbeef' });
  ok(bad.status === 422, 'bad signature rejected', bad.status);
  ok((await kiran.get(`/orders/${A}`)).data.status === 'awaiting_payment', 'still unpaid after bad signature');
  ok((await asha.post(`/orders/${A}/payment/confirm`, confirmBody(c1.data, pay))).status === 404, 'stranger cannot confirm');
  const good = await kiran.post(`/orders/${A}/payment/confirm`, confirmBody(c1.data, pay));
  ok(good.status === 200 && good.data.status === 'in_escrow' && good.data.payment.state === 'held', 'signed confirm moves order to escrow', JSON.stringify(good.data.payment));
  ok((await kiran.post(`/orders/${A}/payment/confirm`, confirmBody(c1.data, pay))).status === 200, 'repeat confirm is harmless');
  ok((await webhook('payment.captured', { id: pay.id, order_id: pay.order_id })) === 200, 'duplicate webhook accepted');
  ok((await kiran.get(`/orders/${A}`)).data.timeline.filter((e) => /paid/i.test(e.label)).length === 1, 'paid exactly once on the timeline');
  ok((await calls('/refund')).length === 0, 'no refund issued');

  ok((await meena.post(`/orders/${A}/handover`)).status === 200, 'seller hands over');
  ok((await calls('PATCH /v1/transfers')).length === 0, 'nothing released before the buyer accepts');
  ok((await kiran.post(`/orders/${A}/accept`)).status === 200, 'buyer accepts');
  const rel = await calls('PATCH /v1/transfers');
  ok(rel.length === 1 && rel[0].body.on_hold === false, 'hold released exactly once on accept', JSON.stringify(rel));
  const done = (await kiran.get(`/orders/${A}`)).data;
  ok(done.status === 'completed' && done.payment.state === 'released', 'order completed, payment released', JSON.stringify(done.payment));
  ok((await meena.get(`/orders/${A}`)).data.payment.deliveryFee === null, 'seller never sees the delivery fee');
}

// ---------------------------------------------------------------------------------------------------------------
console.log('B. home delivery (Porter): fare added to the total, only the item is escrowed');
const B = await orderFor(meena, kiran, 3, 17000);
{
  ok((await kiran.post(`/orders/${B}/delivery`, { action: 'set_mode', mode: 'nope' })).status === 422, 'unknown option rejected');
  ok((await meena.post(`/orders/${B}/delivery`, { action: 'set_mode', mode: 'porter' })).status === 403, 'seller cannot choose delivery');
  ok((await kiran.post(`/orders/${B}/delivery`, { action: 'set_mode', mode: 'porter' })).data.delivery.mode === 'porter', 'buyer chooses home delivery');
  const early = await kiran.post(`/orders/${B}/payment`);
  ok(early.status === 422 || early.status === 409, 'cannot pay before locations are set', early.status);
  const bv = (await kiran.get(`/orders/${B}`)).data.payment;
  ok(!bv.canPay && /drop/i.test(bv.blocked), 'UI told to set the drop location', JSON.stringify(bv));

  const point = (lat, lng, a) => ({ action: 'set_point', lat, lng, address: a, landmark: '', pincode: '560034' });
  ok((await kiran.post(`/orders/${B}/delivery`, point(12.9352, 77.6245, 'Flat 4B Green Apts 5th Cross'))).status === 200, 'buyer sets drop');
  ok(/pickup/i.test((await kiran.get(`/orders/${B}`)).data.payment.blocked), 'then waits for the seller pickup');
  const sv = await meena.post(`/orders/${B}/delivery`, point(12.9279, 77.6271, '12 Main Road Koramangala'));
  ok(sv.status === 200 && sv.data.delivery.status === 'ready', 'seller sets pickup, delivery ready', JSON.stringify(sv.data.delivery));
  const q = await kiran.post(`/orders/${B}/delivery`, { action: 'quote' });
  const fare = q.data.delivery.fare; ok(Number.isInteger(fare) && fare > 0, 'fare quoted', JSON.stringify(q.data.delivery));
  const pv = (await kiran.get(`/orders/${B}`)).data.payment;
  ok(pv.total === 17000 + fare && pv.deliveryFee === fare && pv.canPay, 'total = item + fare', JSON.stringify(pv));

  // buyer opens checkout for delivery, then switches to pickup: the first checkout must become worthless
  const first = await paidAtRazorpay(kiran, B, { status: 'authorized' }); // paid at Razorpay but not yet confirmed
  ok(first.checkout.amountPaise === (17000 + fare) * 100, 'checkout amount includes the fare', JSON.stringify(first.checkout));
  const sw = await kiran.post(`/orders/${B}/delivery`, { action: 'set_mode', mode: 'pickup' });
  ok(sw.status === 200 && sw.data.delivery.mode === 'pickup', 'buyer switches to self pickup');
  ok(sw.data.payment.deliveryFee === 0 && sw.data.payment.total === 17000, 'total drops the fare');
  ok((await webhook('payment.authorized', { id: first.payment.id, order_id: first.payment.order_id })) === 200, 'late webhook for the voided checkout handled');
  const after = (await kiran.get(`/orders/${B}`)).data;
  ok(after.status === 'awaiting_payment', 'voided checkout did not move the order');
  const rf = await calls(`POST /v1/payments/${first.payment.id}/refund`);
  ok(rf.length === 1 && rf[0].body.amount === (17000 + fare) * 100, 'money from the voided checkout was refunded in full', JSON.stringify(rf));
  ok((await calls(`/v1/payments/${first.payment.id}/capture`)).length === 1, 'authorized payment was captured before refund');

  // back to delivery, pay for real
  ok((await kiran.post(`/orders/${B}/delivery`, { action: 'set_mode', mode: 'porter' })).status === 200, 'choose delivery again');
  // switching to pickup wiped the points (as before): set them again
  await kiran.post(`/orders/${B}/delivery`, point(12.9352, 77.6245, 'Flat 4B Green Apts 5th Cross'));
  await meena.post(`/orders/${B}/delivery`, point(12.9279, 77.6271, '12 Main Road Koramangala'));
  const second = await paidAtRazorpay(kiran, B);
  const hold = (await calls('POST /v1/orders')).at(-1).body;
  ok(hold.transfers[0].amount === 1700000 && hold.amount > 1700000, 'only the item price is the escrowed transfer; fare stays with us', JSON.stringify(hold));
  const r = await kiran.post(`/orders/${B}/payment/confirm`, confirmBody(second.checkout, second.payment));
  ok(r.status === 200 && r.data.status === 'in_escrow', 'delivery order paid into escrow', JSON.stringify(r.data));
  ok((await kiran.post(`/orders/${B}/delivery`, { action: 'set_mode', mode: 'pickup' })).status === 409, 'cannot switch to pickup after paying');
  ok((await meena.post(`/orders/${B}/delivery`, point(12.93, 77.62, 'Somewhere else 9th block'))).status === 409, 'locations locked after paying');
  ok((await meena.post(`/orders/${B}/handover`)).status === 409, 'seller cannot hand over before the rider is booked');
  const bk = await kiran.post(`/orders/${B}/delivery`, { action: 'book' });
  ok(bk.status === 200 && bk.data.delivery.status === 'booked', 'buyer books the rider after paying', JSON.stringify(bk.data.delivery));
  ok((await meena.post(`/orders/${B}/handover`)).status === 200, 'seller hands to rider');
  ok((await kiran.post(`/orders/${B}/accept`)).status === 200, 'buyer accepts');
  ok((await kiran.get(`/orders/${B}`)).data.payment.state === 'released', 'released');
}

// ---------------------------------------------------------------------------------------------------------------
console.log('C. webhook alone settles (buyer closed the tab)');
const C = await orderFor(ravi, asha, 2, 8200);
{
  const { payment } = await paidAtRazorpay(asha, C);
  ok((await webhook('payment.captured', { id: payment.id, order_id: payment.order_id }, 'wrongsecret')) === 401, 'webhook with wrong secret refused');
  ok((await new Browser().req('POST', '/../api/razorpay/webhook', {})).status >= 400, 'unsigned webhook refused');
  ok((await asha.get(`/orders/${C}`)).data.status === 'awaiting_payment', 'forged webhook changed nothing');
  ok((await webhook('payment.captured', { id: payment.id, order_id: payment.order_id })) === 200, 'valid webhook accepted');
  ok((await asha.get(`/orders/${C}`)).data.status === 'in_escrow', 'order moved to escrow by the webhook alone');
}

console.log('D. dishonest / wrong payments');
const D = await orderFor(ravi, dev, 1, 4200);
{
  const { checkout, payment } = await paidAtRazorpay(dev, D, { amount: 100 }); // paid far too little
  const r = await dev.post(`/orders/${D}/payment/confirm`, confirmBody(checkout, payment));
  ok(r.status === 422, 'amount mismatch refused', r.status);
  ok((await dev.get(`/orders/${D}`)).data.status === 'awaiting_payment', 'order not moved on a wrong amount');
  const failed = await mock('/_test/pay', { order_id: checkout.rzpOrderId, status: 'failed' });
  ok((await dev.post(`/orders/${D}/payment/confirm`, confirmBody(checkout, failed))).status >= 400, 'failed payment refused');
  // a good payment now
  const ok2 = await mock('/_test/pay', { order_id: checkout.rzpOrderId });
  ok((await dev.post(`/orders/${D}/payment/confirm`, confirmBody(checkout, ok2))).status === 200, 'then the right payment works');

  console.log('E. dispute -> admin refund');
  ok((await ravi.post(`/orders/${D}/handover`)).status === 200, 'handover');
  ok((await dev.post(`/orders/${D}/dispute`)).status === 200, 'buyer disputes');
  ok((await dev.post(`/orders/${D}/accept`)).status >= 400, 'cannot accept while disputed');
  ok((await dev.post(`/admin/orders/${D}/resolve`, { outcome: 'refund' })).status === 403, 'buyer cannot resolve');
  ok((await meena.post(`/admin/orders/${D}/resolve`, { outcome: 'maybe' })).status === 422, 'bad outcome rejected');
  const rr = await meena.post(`/admin/orders/${D}/resolve`, { outcome: 'refund' });
  ok(rr.status === 200 && rr.data.status === 'cancelled', 'admin refunds', JSON.stringify(rr.data));
  const rf = await calls(`POST /v1/payments/${ok2.id}/refund`);
  ok(rf.length === 1 && rf[0].body.amount === 420000 && rf[0].body.reverse_all === 1, 'full refund with the held transfer reversed', JSON.stringify(rf));
  ok((await dev.get(`/orders/${D}`)).data.payment.state === 'refunded', 'payment shows refunded');
  ok((await meena.post(`/admin/orders/${D}/resolve`, { outcome: 'refund' })).status === 409, 'cannot resolve twice');
  ok((await new Browser().get('/ads/1')).data.status === 'active', 'ad reopened');
  ok((await calls(`POST /v1/payments/${ok2.id}/refund`)).length === 1, 'still exactly one refund');
}

console.log('F. Razorpay outage on release: order completes, money is retried by the sweep');
const F = await orderFor(meena, asha, 4, 6000);
{
  const { checkout, payment } = await paidAtRazorpay(asha, F);
  ok((await asha.post(`/orders/${F}/payment/confirm`, confirmBody(checkout, payment))).status === 200, 'paid');
  ok((await meena.post(`/orders/${F}/handover`)).status === 200, 'handover');
  await mock('/_test/fail', { match: 'PATCH /v1/transfers', times: 2 });
  ok((await asha.post(`/orders/${F}/accept`)).status === 200, 'accept still succeeds during the outage');
  ok((await asha.get(`/orders/${F}`)).data.payment.state === 'held', 'payment still held (release pending)');
  console.log('  waiting for the sweep to retry (~70 s)...');
  let state = 'held';
  for (let i = 0; i < 16 && state !== 'released'; i++) { await sleep(10_000); state = (await asha.get(`/orders/${F}`)).data.payment.state; }
  ok(state === 'released', 'release retried and completed', state);
  ok((await calls('PATCH /v1/transfers')).filter((c) => c.path.includes(`trf_`)).length >= 3, 'release was retried');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
