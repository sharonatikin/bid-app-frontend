'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { AdOwner, AdPublic, BuyerBid } from '@/lib/types';
import { api } from '@/lib/client/api';
import { inr, timeLeft } from '@/lib/client/format';
import { BidPill, ErrorNote } from './Ui';

type Props = { ad: AdPublic | AdOwner; myBid: BuyerBid | null; signedIn: boolean; onChanged: () => void };

export function BidPanel({ ad, myBid, signedIn, onChanged }: Props) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  // Pre-fill with the buyer's current bid when it loads or when switching user
  useEffect(() => {
    setValue(myBid ? String(myBid.amount) : '');
    setDone('');
    setError('');
  }, [myBid?.id, myBid?.amount]);

  const panelClasses =
    'mb-3.5 rounded-[14px] border border-[#e2dfd6] bg-white p-[18px] shadow-[0_1px_2px_rgba(20,30,25,0.06),0_8px_20px_rgba(20,30,25,0.05)] dark:border-[#2b312d] dark:bg-[#1a1e1b] dark:shadow-none';

  const wonPanelClasses =
    'mb-3.5 rounded-[14px] border border-[#0f7a45] bg-[#e1f2e9] p-[18px] shadow-[0_1px_2px_rgba(20,30,25,0.06),0_8px_20px_rgba(20,30,25,0.05)] dark:border-[#3ccf84] dark:bg-[#17382a] dark:shadow-none';

  const focusRing =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f7a45] dark:focus-visible:outline-[#3ccf84]';

  const btnClasses = `inline-flex w-auto cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#0f7a45] bg-[#0f7a45] px-4 py-[11px] font-[inherit] font-bold text-white no-underline hover:not-disabled:bg-[#0b6137] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#3ccf84] dark:bg-[#3ccf84] dark:text-[#06130c] dark:hover:not-disabled:bg-[#63e0a1] ${focusRing}`;

  const btnGhostClasses = `inline-flex w-auto cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#e2dfd6] bg-transparent px-4 py-[11px] font-[inherit] font-semibold text-[#1c211e] no-underline hover:not-disabled:border-[#0f7a45] hover:not-disabled:bg-transparent disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#2b312d] dark:text-[#eceeeb] dark:hover:not-disabled:border-[#3ccf84] ${focusRing}`;

  if (ad.isOwner) {
    const o = ad as AdOwner;
    return (
      <section className={panelClasses}>
        <h2 className="m-0 mb-2 text-base font-bold">This is your ad</h2>
        <dl className="m-0 mb-2.5 grid grid-cols-2 gap-2.5">
          <div>
            <dt className="text-[0.8rem] text-[#667069] dark:text-[#9ba59d]">Your range</dt>
            <dd className="m-0 text-[1.1rem] font-extrabold">
              {inr(o.minPrice)} – {inr(o.maxPrice)}
            </dd>
          </div>
          <div>
            <dt className="text-[0.8rem] text-[#667069] dark:text-[#9ba59d]">Buyers see</dt>
            <dd className="m-0 text-[1.1rem] font-extrabold">{inr(o.maxPrice)}</dd>
          </div>
        </dl>
        <p className="text-[#667069] dark:text-[#9ba59d]">
          Only bids of {inr(o.minPrice)} or more reach you, and bidders stay anonymous.
        </p>
        <Link className={btnClasses} href="/sell">
          See bids on your ads
        </Link>
      </section>
    );
  }

  if (ad.status === 'sold') {
    return (
      <section className={panelClasses}>
        <h2 className="m-0 mb-2 text-base font-bold">Sold</h2>
        <p className="text-[#667069] dark:text-[#9ba59d]">This item has found a buyer.</p>
      </section>
    );
  }

  if (myBid?.status === 'won' && myBid.orderId) {
    return (
      <section className={wonPanelClasses}>
        <h2 className="m-0 mb-2 text-base font-bold">Your bid was accepted 🎉</h2>
        <p>
          The seller accepted <strong>{inr(myBid.amount)}</strong>.{' '}
          <BidPill status={myBid.status} orderStatus={myBid.orderStatus} />
        </p>
        <Link className={btnClasses} href={`/orders/${myBid.orderId}`}>
          {myBid.orderStatus === 'awaiting_payment' ? `Pay ${inr(myBid.amount)} into escrow` : 'Open order'}
        </Link>
      </section>
    );
  }

  if (ad.status === 'reserved') {
    return (
      <section className={panelClasses}>
        <h2 className="m-0 mb-2 text-base font-bold">Reserved</h2>
        <p className="text-[#667069] dark:text-[#9ba59d]">
          The seller has accepted a bid. If that buyer doesn&apos;t pay in time, the item opens up again.
        </p>
      </section>
    );
  }

  const submit = async (amount: number) => {
    setBusy(true);
    setError('');
    setDone('');
    try {
      await api(`/ads/${ad.id}/bids`, { method: 'POST', body: { amount } });
      setDone(myBid ? 'Bid updated.' : 'Bid placed.');
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= ad.askingPrice;
  const unchanged = !!myBid && myBid.status === 'placed' && myBid.amount === n;

  return (
    <section className={panelClasses}>
      <div className="flex items-baseline gap-1.5">
        <span className="text-[2rem] font-extrabold tracking-[-0.01em]">{inr(ad.askingPrice)}</span>
        <span className="text-[0.8rem] text-[#667069] dark:text-[#9ba59d]">asking price</span>
      </div>

      {myBid && myBid.status !== 'closed' && (
        <div
          className="my-3 grid gap-0.5 rounded-[10px] bg-[#e4eefa] px-3 py-2.5 dark:bg-[#172a41]"
          aria-live="polite"
        >
          <div>
            Your bid: <strong>{inr(myBid.amount)}</strong>{' '}
            <BidPill status={myBid.status} orderStatus={myBid.orderStatus} />
          </div>
          {myBid.status === 'placed' && (
            <div className="text-[#667069] dark:text-[#9ba59d]">
              Valid for {timeLeft(myBid.expiresAt)} · {myBid.revisionsLeft} change
              {myBid.revisionsLeft === 1 ? '' : 's'} left
            </div>
          )}
        </div>
      )}

      {!signedIn ? (
        <p className="text-[#667069] dark:text-[#9ba59d]">
          <Link href={`/login?next=/ads/${ad.id}`} className={`text-inherit underline ${focusRing}`}>
            Sign in with WhatsApp
          </Link>{' '}
          to place a bid.
        </p>
      ) : (
        <form
          className="grid grid-cols-[minmax(0,1fr)] gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) submit(n);
          }}
        >
          <label htmlFor="bid" className="text-[0.9rem] font-semibold">
            {myBid ? 'Change your bid' : 'Your bid'}
          </label>
          <div className="flex items-center gap-2 rounded-[10px] border border-[#e2dfd6] bg-white pl-3 dark:border-[#2b312d] dark:bg-[#1a1e1b]">
            <span aria-hidden>₹</span>
            <input
              id="bid"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              placeholder={`Up to ${ad.askingPrice}`}
              value={value}
              onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 9))}
              aria-describedby="bidhelp"
              className={`w-full min-w-0 flex-1 rounded-[10px] border-0 bg-transparent px-3 py-2.5 font-[inherit] text-[1.2rem] font-bold text-inherit ${focusRing}`}
            />
          </div>
          <button className={btnClasses} type="submit" disabled={busy || !valid || unchanged}>
            {busy ? 'Saving…' : myBid ? 'Update bid' : 'Place bid'}
          </button>
          <button
            className={btnGhostClasses}
            type="button"
            disabled={busy || (!!myBid && myBid.amount === ad.askingPrice)}
            onClick={() => submit(ad.askingPrice)}
          >
            Bid the asking price ({inr(ad.askingPrice)})
          </button>
          {value !== '' && n > ad.askingPrice && (
            <ErrorNote>The asking price is {inr(ad.askingPrice)}. No need to bid higher.</ErrorNote>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
          {done && (
            <p className="mt-2.5 mb-0 font-semibold text-[#0f7a45] dark:text-[#3ccf84]" role="status">
              {done}
            </p>
          )}
          <p id="bidhelp" className="text-[0.85rem] text-[#667069] dark:text-[#9ba59d]">
            Bid any amount up to the asking price. A bid only reaches the seller once it meets their minimum, and we don&apos;t
            share what that is. You pay nothing until a seller accepts, and then only into escrow.
          </p>
        </form>
      )}
    </section>
  );
}