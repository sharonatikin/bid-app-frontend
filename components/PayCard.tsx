'use client';
import { useEffect, useRef, useState } from 'react';
import type { CheckoutInfo, OrderView } from '@/lib/types';
import { api } from '@/lib/client/api';
import { inr, timeLeft } from '@/lib/client/format';
import { btnClass, btns, hSm, mutedSm } from '@/lib/client/ui';
import { ErrorNote } from './Ui';

type RzpSuccess = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RzpInstance = { open: () => void; on: (ev: string, cb: (r: { error?: { description?: string } }) => void) => void };
declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => RzpInstance;
  }
}

/** Loads Razorpay's checkout.js once, only when the buyer is about to pay. */
function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load the payment window. Check your connection and try again.'));
    document.body.appendChild(s);
  });
}

const OPTION = 'text-left grid gap-1 p-3.5 rounded-xl border cursor-pointer disabled:cursor-not-allowed disabled:opacity-60';
const on = 'border-accent bg-accent-soft';
const off = 'border-border bg-surface hover:border-accent';

/**
 * Buyer, before paying: choose self pickup or Porter home delivery, see exactly what will be charged
 * (item + delivery fare), then pay into escrow with Razorpay.
 */
export function PayCard({ order, onChange, onCancel, cancelling }: { order: OrderView; onChange: () => void; onCancel: () => void; cancelling: boolean }) {
  const d = order.delivery;
  const p = order.payment;
  const porter = d.mode === 'porter';
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const asked = useRef(false);

  // As soon as both spots are set, fetch the Porter fare so the total is shown before the buyer pays.
  useEffect(() => {
    if (porter && d.status === 'ready' && d.fare === null && !asked.current) {
      asked.current = true;
      api(`/orders/${order.id}/delivery`, { method: 'POST', body: { action: 'quote' } }).then(onChange).catch((e: Error) => setErr(e.message));
    }
    if (!porter || d.fare !== null) asked.current = false;
  }, [porter, d.status, d.fare, order.id, onChange]);

  const choose = async (mode: 'pickup' | 'porter') => {
    if (mode === d.mode || busy) return;
    setBusy('mode'); setErr('');
    try { await api(`/orders/${order.id}/delivery`, { method: 'POST', body: { action: 'set_mode', mode } }); onChange(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(''); }
  };

  const pay = async () => {
    setBusy('pay'); setErr('');
    try {
      if (p.demo) { // no Razorpay keys on the server (local testing)
        await api(`/orders/${order.id}/pay`, { method: 'POST' });
        onChange(); setBusy(''); return;
      }
      const c = await api<CheckoutInfo>(`/orders/${order.id}/payment`, { method: 'POST' });
      await loadCheckout();
      const rz = new window.Razorpay!({
        key: c.keyId,
        order_id: c.rzpOrderId,
        amount: c.amountPaise,
        currency: c.currency,
        name: 'Preowned',
        description: c.title,
        prefill: c.prefill,
        notes: { order: order.id },
        handler: async (r: RzpSuccess) => {
          try { await api(`/orders/${order.id}/payment/confirm`, { method: 'POST', body: r }); }
          catch (e) { setErr(`${(e as Error).message} If money was deducted, this page will update within a minute.`); }
          finally { setBusy(''); onChange(); }
        },
        modal: { ondismiss: () => setBusy('') },
      });
      rz.on('payment.failed', (r) => setErr(r.error?.description ?? 'The payment failed. You were not charged. Please try again.'));
      rz.open();
    } catch (e) { setErr((e as Error).message); setBusy(''); }
  };

  const fee = d.fare ?? p.deliveryFee;
  return (
    <>
      <h2 className={hSm}>{p.total !== null ? `Pay ${inr(p.total)} into escrow` : 'Pay into escrow'}</h2>
      <p>The seller accepted your bid. Pay within <b>{timeLeft(order.payDeadline)}</b> to secure the item. The seller does not get the money until you accept the item.</p>

      <div className="grid gap-2.5 mt-3 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] max-[520px]:grid-cols-[minmax(0,1fr)]" role="radiogroup" aria-label="How do you want to get the item?">
        <button type="button" role="radio" aria-checked={!porter} className={`${OPTION} ${!porter ? on : off}`} disabled={!d.canEdit || !!busy} onClick={() => choose('pickup')}>
          <b>🤝 Self pickup</b>
          <span className={mutedSm}>Meet the seller in a public place around {order.pickupArea}.</span>
          <b>Free</b>
        </button>
        <button type="button" role="radio" aria-checked={porter} className={`${OPTION} ${porter ? on : off}`} disabled={!d.canEdit || !!busy} onClick={() => choose('porter')}>
          <b>🛵 Home delivery (Porter)</b>
          <span className={mutedSm}>A Porter rider collects it from the seller and brings it to your door.</span>
          <b>{porter && fee !== null ? `+ ${inr(fee)}` : 'Fare shown once both spots are set'}</b>
        </button>
      </div>

      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 mt-4 mb-0">
        <dt>Item</dt><dd className="m-0 text-right">{inr(p.itemAmount)}</dd>
        {porter && <><dt>Porter delivery</dt><dd className="m-0 text-right">{fee !== null ? inr(fee) : '…'}</dd></>}
        <dt className="font-bold">Total</dt><dd className="m-0 text-right font-bold">{p.total !== null ? inr(p.total) : '…'}</dd>
      </dl>
      {p.blocked ? <p className={mutedSm}>{p.blocked}</p> : porter && <p className={mutedSm}>Both spots are set. The fare is part of the total above.</p>}

      <div className={btns}>
        <button className={btnClass()} onClick={pay} disabled={!!busy || !p.canPay || p.total === null}>
          {busy === 'pay' ? 'Opening payment…' : `Pay ${p.total !== null ? inr(p.total) : ''}${p.demo ? ' (demo)' : ''}`}
        </button>
        <button className={btnClass('ghost')} onClick={onCancel} disabled={!!busy || cancelling}>Cancel</button>
      </div>
      <p className={mutedSm}>
        {p.demo ? 'Demo: no real payment happens.' : 'Secure payment by Razorpay (UPI, cards, netbanking). '}
        {porter && ' You can’t switch between pickup and delivery after paying.'}
      </p>
      {err && <ErrorNote>{err}</ErrorNote>}
    </>
  );
}
