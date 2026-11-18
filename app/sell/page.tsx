'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { SellerAd, SellerBid } from '@/lib/types';
import { api } from '@/lib/client/api';
import { useApi, useRequireUser } from '@/lib/client/useApi';
import { inr, timeAgo, timeLeft } from '@/lib/client/format';
import { AdStatusPill, Empty, ErrorNote, OrderPill } from '@/components/Ui';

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
    <li className={`bidrow ${bid.won ? 'won' : ''}`}>
      <div className="grow">
        <div className="who">{bid.alias} {top && !bid.won && <span className="best">Highest</span>}</div>
        <div className="s">{timeAgo(bid.createdAt)} · {bid.won ? 'accepted' : timeLeft(bid.expiresAt)}</div>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
      <div className="amt">{inr(bid.amount)}</div>
      <div className="act">
        {bid.won && bid.orderId ? (
          <>{bid.orderStatus && <OrderPill status={bid.orderStatus} />} <Link className="btn ghost" href={`/orders/${bid.orderId}`}>Open order</Link></>
        ) : adOpen ? (
          confirm ? (
            <>
              <button className="btn" onClick={accept} disabled={busy}>{busy ? 'Accepting…' : `Confirm ${inr(bid.amount)}`}</button>
              <button className="btn ghost" onClick={() => setConfirm(false)} disabled={busy}>Back</button>
            </>
          ) : <button className="btn" onClick={() => setConfirm(true)}>Accept</button>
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
      <h1 className="page-title">Selling</h1>
      <p className="muted lead">Buyers only see your upper price. You only see bids that meet your minimum, and never who placed them.</p>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data && <div className="skeleton tall" />}
      {data && data.length === 0 && (
        <Empty title="You have no ads yet">
          Post an ad by sending <b>sell</b> to our WhatsApp number{WA && <> (<a href={`https://wa.me/${WA}?text=sell`} target="_blank" rel="noopener noreferrer">open WhatsApp</a>)</>}. Your ads and their bids will show up here.
        </Empty>
      )}
      {data?.map(({ ad, bids }) => {
        const open = ad.status === 'active';
        const topId = bids.find((b) => !b.won)?.id;
        return (
          <section className="panel sellad" key={ad.id}>
            <header className="sellhead">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ad.thumbnail} alt="" />
              <div className="grow">
                <Link className="t" href={`/ads/${ad.id}`}>{ad.title}</Link> <AdStatusPill status={ad.status} />
                <div className="s">📍 {ad.locality}</div>
                <div className="range-line">Your range <b>{inr(ad.minPrice)} – {inr(ad.maxPrice)}</b> · buyers see <b>{inr(ad.maxPrice)}</b></div>
              </div>
            </header>
            {bids.length === 0 ? (
              <p className="muted small nobids">No bids of {inr(ad.minPrice)} or more yet. Lower bids are never shown to you.</p>
            ) : (
              <ul className="bidlist">
                {bids.map((b) => <BidRow key={b.id} bid={b} adOpen={open} top={b.id === topId} onAccepted={reload} />)}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}
