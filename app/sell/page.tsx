'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import type { SellerAd, SellerBid } from '@/lib/types';
import { api } from '@/lib/client/api';
import { useApi, useRequireUser } from '@/lib/client/useApi';
import { inr, timeAgo, timeLeft } from '@/lib/client/format';
import { AdStatusPill, Empty, ErrorNote, OrderPill } from '@/components/Ui';
import { btnClass, lead, mutedSm, pageTitle, panel, skeletonTall, subLine } from '@/lib/client/ui';

function BidRow({ bid, adOpen, top, onAccepted }: { bid: SellerBid; adOpen: boolean; top: boolean; onAccepted: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const accept = async () => {
    setBusy(true); setError('');
    try { await api(`/bids/${bid.id}/accept`, { method: 'POST' }); onAccepted(); }
    catch (e) { setError((e as Error).message); setConfirm(false); }
    finally { setBusy(false); }
  };

  return (
    <li className={`flex gap-3 items-center px-3 py-2.5 border rounded-[10px] flex-wrap ${bid.won ? 'border-accent bg-accent-soft' : 'border-border'}`}>
      <div className="flex-1 min-w-0">
        <div className="font-bold">{bid.alias} {top && !bid.won && <span className="text-[.7rem] font-bold text-accent bg-accent-soft px-[7px] py-px rounded-full ml-1.5">Highest</span>}</div>
        <div className={subLine}>{timeAgo(bid.createdAt)} · {bid.won ? 'accepted' : timeLeft(bid.expiresAt)}</div>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
      <div className="text-[1.3rem] font-extrabold tracking-[-.01em]">{inr(bid.amount)}</div>
      <div className="flex gap-2 items-center flex-wrap">
        {bid.won && bid.orderId ? (
          <>{bid.orderStatus && <OrderPill status={bid.orderStatus} />} <Link className={btnClass('ghost')} href={`/orders/${bid.orderId}`}>Open order</Link></>
        ) : adOpen ? (
          confirm ? (
            <>
              <button className={btnClass()} onClick={accept} disabled={busy}>{busy ? 'Accepting…' : `Confirm ${inr(bid.amount)}`}</button>
              <button className={btnClass('ghost')} onClick={() => setConfirm(false)} disabled={busy}>Back</button>
            </>
          ) : <button className={btnClass()} onClick={() => setConfirm(true)}>Accept</button>
        ) : null}
      </div>
    </li>
  );
}

const WA = process.env.NEXT_PUBLIC_WA_NUMBER;

export default function Selling() {
  const { ready } = useRequireUser();
  const { data, error, loading, reload } = useApi<SellerAd[]>(ready ? '/seller/ads' : null, 6000);
  return (
    <>
      <h1 className={pageTitle}>Selling</h1>
      <p className={lead}>Buyers only see your upper price. You only see bids that meet your minimum, and never who placed them.</p>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data && <div className={skeletonTall} />}
      {data && data.length === 0 && (
        <Empty title="You have no ads yet">
          Post an ad by sending <b>sell</b> to our WhatsApp number{WA && <> (<a className="underline" href={`https://wa.me/${WA}?text=sell`} target="_blank" rel="noopener noreferrer">open WhatsApp</a>)</>}. Your ads and their bids will show up here.
        </Empty>
      )}
      {data?.map(({ ad, bids }) => {
        const open = ad.status === 'active';
        const topId = bids.find((b) => !b.won)?.id;
        return (
          <section className={panel()} key={ad.id}>
            <header className="flex gap-3.5 items-center">
              <Image className="size-[84px] rounded-[10px] object-cover" src={ad.thumbnail} alt="" width={84} height={84} sizes="84px" />
              <div className="flex-1 min-w-0">
                <Link className="font-bold no-underline wrap-anywhere hover:underline" href={`/ads/${ad.id}`}>{ad.title}</Link> <AdStatusPill status={ad.status} />
                <div className={subLine}>📍 {ad.locality}</div>
                <div className="text-[.9rem]">Your range <b>{inr(ad.minPrice)} – {inr(ad.maxPrice)}</b> · buyers see <b>{inr(ad.maxPrice)}</b></div>
              </div>
            </header>
            {bids.length === 0 ? (
              <p className={`${mutedSm} mt-3.5 mb-0`}>No bids of {inr(ad.minPrice)} or more yet. Lower bids are never shown to you.</p>
            ) : (
              <ul className="list-none mt-3.5 mx-0 mb-0 p-0 grid gap-2">
                {bids.map((b) => <BidRow key={b.id} bid={b} adOpen={open} top={b.id === topId} onAccepted={reload} />)}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}
