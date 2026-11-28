'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { AdOwner, AdPublic, BuyerBid } from '@/lib/types';
import { api, ApiError } from '@/lib/client/api';
import { inr, timeLeft } from '@/lib/client/format';
import { BidPill, ErrorNote } from './Ui';
import { LocationGate, useLocationStatus } from './LocationGate';
import { btnClass, hSm, lab, money, moneyInput, muted, mutedSm, panel } from '@/lib/client/ui';

type Props = { ad: AdPublic | AdOwner; myBid: BuyerBid | null; signedIn: boolean; onChanged: () => void };

export function BidPanel({ ad, myBid, signedIn, onChanged }: Props) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const { status: geo, refresh: refreshGeo } = useLocationStatus(signedIn);

  // Pre-fill with the buyer's current bid when it loads or when switching user
  useEffect(() => { setValue(myBid ? String(myBid.amount) : ''); setDone(''); setError(''); }, [myBid?.id, myBid?.amount]);

  if (ad.isOwner) {
    const o = ad as AdOwner;
    return (
      <section className={panel()}>
        <h2 className={hSm}>This is your ad</h2>
        <dl className="grid grid-cols-2 gap-2.5 mb-2.5">
          <div><dt className="text-muted text-[.8rem]">Your range</dt><dd className="m-0 font-extrabold text-[1.1rem]">{inr(o.minPrice)} – {inr(o.maxPrice)}</dd></div>
          <div><dt className="text-muted text-[.8rem]">Buyers see</dt><dd className="m-0 font-extrabold text-[1.1rem]">{inr(o.maxPrice)}</dd></div>
        </dl>
        <p className={muted}>Only bids of {inr(o.minPrice)} or more reach you, and bidders stay anonymous.</p>
        <Link className={btnClass()} href="/sell">See bids on your ads</Link>
      </section>
    );
  }
  if (ad.status === 'sold') return <section className={panel()}><h2 className={hSm}>Sold</h2><p className={muted}>This item has found a buyer.</p></section>;

  if (myBid?.status === 'won' && myBid.orderId) {
    return (
      <section className={panel(true)}>
        <h2 className={hSm}>Your bid was accepted 🎉</h2>
        <p>The seller accepted <strong>{inr(myBid.amount)}</strong>. <BidPill status={myBid.status} orderStatus={myBid.orderStatus} /></p>
        <Link className={btnClass()} href={`/orders/${myBid.orderId}`}>
          {myBid.orderStatus === 'awaiting_payment' ? `Pay ${inr(myBid.amount)} into escrow` : 'Open order'}
        </Link>
      </section>
    );
  }
  if (ad.status === 'reserved') {
    return (
      <section className={panel()}>
        <h2 className={hSm}>Reserved</h2>
        <p className={muted}>The seller has accepted a bid. If that buyer doesn&apos;t pay in time, the item opens up again.</p>
      </section>
    );
  }

  const submit = async (amount: number) => {
    setBusy(true); setError(''); setDone('');
    try {
      await api(`/ads/${ad.id}/bids`, { method: 'POST', body: { amount } });
      setDone(myBid ? 'Bid updated.' : 'Bid placed.');
      onChanged();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.code?.startsWith('LOCATION_')) refreshGeo(); // server says the location check lapsed or changed
    } finally {
      setBusy(false);
    }
  };

  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= ad.askingPrice;
  const unchanged = !!myBid && myBid.status === 'placed' && myBid.amount === n;

  return (
    <section className={panel()}>
      <div className="flex items-baseline gap-1.5"><span className="text-[2rem] font-extrabold tracking-[-.01em]">{inr(ad.askingPrice)}</span><span className="text-muted text-[.8rem]">asking price</span></div>

      {myBid && myBid.status !== 'closed' && (
        <div className="bg-info-soft rounded-[10px] px-3 py-2.5 my-3 grid gap-0.5" aria-live="polite">
          <div>Your bid: <strong>{inr(myBid.amount)}</strong> <BidPill status={myBid.status} orderStatus={myBid.orderStatus} /></div>
          {myBid.status === 'placed' && <div className={muted}>Valid for {timeLeft(myBid.expiresAt)} · {myBid.revisionsLeft} change{myBid.revisionsLeft === 1 ? '' : 's'} left</div>}
        </div>
      )}

      {!signedIn ? (
        <p className={muted}><Link className="underline" href={`/login?next=/ads/${ad.id}`}>Sign in with WhatsApp</Link> to place a bid.</p>
      ) : geo?.enabled && !geo.verified ? (
        <LocationGate status={geo} onDone={refreshGeo} />
      ) : (
        <form className="grid grid-cols-[minmax(0,1fr)] gap-2.5" onSubmit={(e) => { e.preventDefault(); if (valid) submit(n); }}>
          <label htmlFor="bid" className={lab}>{myBid ? 'Change your bid' : 'Your bid'}</label>
          <div className={money}>
            <span aria-hidden>₹</span>
            <input id="bid" className={moneyInput} inputMode="numeric" pattern="[0-9]*" autoComplete="off" placeholder={`Up to ${ad.askingPrice}`}
              value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 9))} aria-describedby="bidhelp" />
          </div>
          <button className={btnClass()} type="submit" disabled={busy || !valid || unchanged}>
            {busy ? 'Saving…' : myBid ? 'Update bid' : 'Place bid'}
          </button>
          <button className={btnClass('ghost')} type="button" disabled={busy || (!!myBid && myBid.amount === ad.askingPrice)} onClick={() => submit(ad.askingPrice)}>
            Bid the asking price ({inr(ad.askingPrice)})
          </button>
          {value !== '' && n > ad.askingPrice && <ErrorNote>The asking price is {inr(ad.askingPrice)}. No need to bid higher.</ErrorNote>}
          {error && <ErrorNote>{error}</ErrorNote>}
          {done && <p className="text-accent mt-2.5 mb-0 font-semibold" role="status">{done}</p>}
          <p id="bidhelp" className={mutedSm}>
            Bid any amount up to the asking price. A bid only reaches the seller once it meets their minimum, and we don&apos;t
            share what that is. You pay nothing until a seller accepts, and then only into escrow.
          </p>
        </form>
      )}
    </section>
  );
}
