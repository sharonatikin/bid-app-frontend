'use client';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import type { OrderView } from '@/lib/types';
import { api } from '@/lib/client/api';
import { inr } from '@/lib/client/format';
import { LOCALITIES } from '@/lib/localities';
import { btnClass, btns, hSm, lab, muted, mutedSm, panel, textbox } from '@/lib/client/ui';
import { useSession } from './Providers';
import { ErrorNote } from './Ui';

const LocationPicker = dynamic(() => import('./LocationPicker'), { ssr: false, loading: () => <div className="h-[260px] rounded-xl border border-border" /> });

const LABEL: Record<string, string> = {
  choosing: 'Waiting for both locations',
  ready: 'Ready to book',
  booking: 'Booking the rider…',
  booked: 'Rider booked. Waiting for a partner to accept',
  accepted: 'A rider is on the way to the pickup',
  live: 'Item picked up. On the way to the buyer',
  delivered: 'Delivered',
};

/** Delivery choice + location picking + Porter booking for one order. Shown on the order page. */
export function DeliveryPanel({ order, onChange }: { order: OrderView; onChange: () => void }) {
  const d = order.delivery;
  const buyer = order.role === 'buyer';
  const { user } = useSession();
  const center = LOCALITIES.find((l) => l.id === user?.localityId) ?? LOCALITIES[0];
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(null);
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pincode, setPincode] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const run = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action); setErr('');
    try { await api(`/orders/${order.id}/delivery`, { method: 'POST', body: { action, ...extra } }); setEditing(false); onChange(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(''); }
  };

  const here = () => {
    if (!navigator.geolocation) { setErr('This browser cannot share your location. Tap the map instead.'); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => setPt({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setErr('Could not read your location. Tap the map instead.'),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  if (d.mode === 'pickup') {
    if (!d.canEdit) return null; // only the buyer can opt in, and only while the order is still open
    return (
      <section className={panel()}>
        <h2 className={hSm}>How do you want to get it?</h2>
        <p className={muted}>Meet the seller, or have a Porter rider collect it from the seller and bring it to you.</p>
        <div className={btns}>
          <button className={btnClass()} onClick={() => run('set_mode', { mode: 'porter' })} disabled={!!busy}>{busy === 'set_mode' ? 'Saving…' : '🛵 Deliver with Porter'}</button>
        </div>
        {err && <ErrorNote>{err}</ErrorNote>}
      </section>
    );
  }

  const area = d.areaName ? `${d.radiusKm} km around ${d.areaName}` : null;
  const showForm = d.canEdit && (!d.mine || editing);
  const mineLabel = buyer ? 'drop' : 'pickup';

  return (
    <section className={panel()}>
      <h2 className={hSm}>🛵 Porter delivery</h2>
      <p className={`${mutedSm} mt-0`}>{LABEL[d.status]}</p>

      {d.canEdit && (
        <p className={mutedSm}>
          {d.otherSet ? `The ${buyer ? 'seller' : 'buyer'} has set their location.` : `Waiting for the ${buyer ? 'seller' : 'buyer'} to set their location.`}
          {area && <> Both spots must be inside our service area ({area}).</>}
        </p>
      )}

      {showForm ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
          <div className={lab}>{buyer ? 'Where should the rider drop the item?' : 'Where should the rider pick the item up?'}</div>
          <LocationPicker value={pt ?? (d.mine ? { lat: d.mine.lat, lng: d.mine.lng } : null)} center={center} onPick={(lat, lng) => setPt({ lat, lng })} />
          <div className={btns + ' mt-0!'}>
            <button type="button" className={btnClass('ghost', true)} onClick={here}>📍 Use my current location</button>
            <span className={mutedSm}>{pt ? 'Pin placed' : 'Tap the map to place the pin'}</span>
          </div>
          <label className={lab} htmlFor="dl-addr">House / building and street</label>
          <input id="dl-addr" className={textbox} maxLength={120} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="e.g. Flat 4B, Green Apartments, 5th Cross" />
          <label className={lab} htmlFor="dl-land">Landmark (optional)</label>
          <input id="dl-land" className={textbox} maxLength={60} value={landmark} onChange={(e) => setLandmark(e.target.value)} />
          <label className={lab} htmlFor="dl-pin">Pincode</label>
          <input id="dl-pin" className={textbox} inputMode="numeric" maxLength={6} value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))} />
          <div className={btns + ' mt-0!'}>
            <button className={btnClass()} disabled={!!busy || !(pt ?? d.mine) || address.trim().length < 5 || pincode.length !== 6}
              onClick={() => { const p = pt ?? d.mine!; run('set_point', { lat: p.lat, lng: p.lng, address, landmark, pincode }); }}>
              {busy === 'set_point' ? 'Saving…' : `Save ${mineLabel} location`}
            </button>
            {d.mine && <button className={btnClass('ghost')} onClick={() => setEditing(false)} disabled={!!busy}>Cancel</button>}
          </div>
        </div>
      ) : d.mine ? (
        <div className="grid gap-1">
          <div className={lab}>Your {mineLabel} location</div>
          <div>{d.mine.address}{d.mine.landmark && <>, near {d.mine.landmark}</>} · {d.mine.pincode}</div>
          {d.canEdit && (
            <div className={btns + ' mt-1!'}>
              <button className={btnClass('ghost', true)} onClick={() => { setAddress(d.mine!.address); setLandmark(d.mine!.landmark); setPincode(d.mine!.pincode); setPt({ lat: d.mine!.lat, lng: d.mine!.lng }); setEditing(true); }}>Change</button>
            </div>
          )}
        </div>
      ) : null}

      {d.status === 'ready' && buyer && (
        <div className="grid gap-2 mt-3">
          {d.fare !== null ? <div><b>About {inr(d.fare)}</b> <span className={mutedSm}>Porter&apos;s estimated fare</span></div> : (
            <div><button className={btnClass('ghost', true)} onClick={() => run('quote')} disabled={!!busy}>{busy === 'quote' ? 'Checking…' : 'Check the fare'}</button></div>
          )}
          {order.status === 'in_escrow'
            ? <div><button className={btnClass()} onClick={() => run('book')} disabled={!!busy || !d.canBook}>{busy === 'book' ? 'Booking…' : 'Book Porter rider'}</button></div>
            : <p className={mutedSm}>Pay into escrow first, then you can book the rider.</p>}
        </div>
      )}
      {d.status === 'ready' && !buyer && <p className={mutedSm}>Both locations are set. The buyer books the rider after paying into escrow.</p>}

      {['booked', 'accepted', 'live'].includes(d.status) && (
        <div className={btns}>
          {d.trackingUrl && <a className={btnClass('ghost', true)} href={d.trackingUrl} target="_blank" rel="noopener noreferrer">Track the rider</a>}
          <button className={btnClass('ghost', true)} onClick={() => run('refresh')} disabled={!!busy}>Refresh status</button>
          {d.canCancelBooking && <button className={btnClass('ghost', true)} onClick={() => run('cancel_booking')} disabled={!!busy}>Cancel rider</button>}
        </div>
      )}

      {d.canEdit && buyer && (
        <div className={btns}>
          <button className={btnClass('ghost', true)} onClick={() => run('set_mode', { mode: 'pickup' })} disabled={!!busy}>Meet the seller instead</button>
        </div>
      )}
      {(d.error || err) && <ErrorNote>{err || d.error}</ErrorNote>}
    </section>
  );
}
