// A tiny fake of the Razorpay endpoints this app uses, for testing the REAL payment path without any money or account.
//   node scripts/mock-razorpay.mjs            (listens on :4010; start the app with RAZORPAY_BASE_URL=http://127.0.0.1:4010)
// Test controls (not part of Razorpay):
//   POST /_test/pay   {order_id, status?: 'captured'|'authorized'|'failed', amount?}  -> a payment as if the buyer paid
//   POST /_test/fail  {match, times}   make the next N requests whose "METHOD path" contains `match` fail with a 500
//   GET  /_log                          every request the app made
import { createServer } from 'node:http';

const KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_mock';
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || 'mocksecret';
const orders = new Map(), payments = new Map(), transfers = new Map(), refunds = [];
let log = []; const fails = [];
let n = 0; const id = (p) => `${p}_${(++n).toString().padStart(6, '0')}`;
const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const err = (res, code, description) => send(res, code, { error: { code: 'BAD_REQUEST_ERROR', description } });

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const raw = await new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });
  const body = raw ? JSON.parse(raw) : {};
  const key = `${req.method} ${url.pathname}`;
  const test = url.pathname.startsWith('/_');
  if (!test) {
    log.push({ method: req.method, path: url.pathname, body });
    const want = 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64');
    if (req.headers.authorization !== want) return err(res, 401, 'Authentication failed');
    const f = fails.find((x) => key.includes(x.match) && x.times > 0);
    if (f) { f.times--; return send(res, 500, { error: { description: 'mock outage' } }); }
  }
  let m;
  if (key === 'POST /_test/fail') { fails.push({ match: body.match, times: body.times ?? 1 }); return send(res, 200, {}); }
  if (key === 'GET /_log') { return send(res, 200, log); }
  if (key === 'POST /_test/reset') { log = []; fails.length = 0; return send(res, 200, {}); }
  if (key === 'POST /_test/pay') {
    const o = orders.get(body.order_id); if (!o) return err(res, 404, 'no such order');
    const p = { id: id('pay'), order_id: o.id, amount: body.amount ?? o.amount, currency: 'INR', status: body.status ?? 'captured' };
    payments.set(p.id, p);
    if (p.status !== 'failed' && o.transfers?.length) for (const t of o.transfers) transfers.set(id('trf'), { id: `trf_${p.id}`, payment: p.id, ...t, on_hold: t.on_hold });
    return send(res, 200, p);
  }
  if (key === 'POST /v1/orders') {
    if (!Number.isInteger(body.amount) || body.amount < 100) return err(res, 400, 'amount must be at least 100 paise');
    const o = { id: id('order'), amount: body.amount, currency: body.currency, receipt: body.receipt, transfers: body.transfers };
    orders.set(o.id, o); return send(res, 200, o);
  }
  if ((m = url.pathname.match(/^\/v1\/payments\/([^/]+)$/)) && req.method === 'GET') {
    const p = payments.get(m[1]); return p ? send(res, 200, p) : err(res, 404, 'no such payment');
  }
  if ((m = url.pathname.match(/^\/v1\/orders\/([^/]+)\/payments$/))) {
    return send(res, 200, { items: [...payments.values()].filter((p) => p.order_id === m[1]) });
  }
  if ((m = url.pathname.match(/^\/v1\/payments\/([^/]+)\/capture$/))) {
    const p = payments.get(m[1]); if (!p) return err(res, 404, 'no such payment');
    if (body.amount !== p.amount) return err(res, 400, 'capture amount mismatch');
    p.status = 'captured'; return send(res, 200, p);
  }
  if ((m = url.pathname.match(/^\/v1\/payments\/([^/]+)\/transfers$/))) {
    return send(res, 200, { items: [...transfers.values()].filter((t) => t.payment === m[1]).map((t) => ({ id: t.id, on_hold: t.on_hold, amount: t.amount, recipient: t.account })) });
  }
  if ((m = url.pathname.match(/^\/v1\/transfers\/([^/]+)$/)) && req.method === 'PATCH') {
    const t = [...transfers.values()].find((x) => x.id === m[1]); if (!t) return err(res, 404, 'no such transfer');
    t.on_hold = !!body.on_hold; return send(res, 200, { id: t.id, on_hold: t.on_hold });
  }
  if ((m = url.pathname.match(/^\/v1\/payments\/([^/]+)\/refunds$/)) && req.method === 'GET') {
    return send(res, 200, { items: refunds.filter((r) => r.payment_id === m[1]) });
  }
  if ((m = url.pathname.match(/^\/v1\/payments\/([^/]+)\/refund$/))) {
    const p = payments.get(m[1]); if (!p) return err(res, 404, 'no such payment');
    const r = { id: id('rfnd'), payment_id: p.id, amount: body.amount, notes: body.notes, reverse_all: body.reverse_all };
    refunds.push(r); p.status = 'refunded'; return send(res, 200, r);
  }
  return err(res, 404, `mock has no ${key}`);
}).listen(Number(process.env.PORT || 4010), '127.0.0.1', () => console.log('mock razorpay on :' + (process.env.PORT || 4010)));
