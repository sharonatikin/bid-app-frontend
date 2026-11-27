'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { SellerAd, SellerBid } from '@/lib/types';
import { api } from '@/lib/client/api';
import { useApi, useRequireUser } from '@/lib/client/useApi';
import { inr, timeAgo, timeLeft } from '@/lib/client/format';
import { AdStatusPill, Empty, ErrorNote, OrderPill } from '@/components/Ui';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f7a45] dark:focus-visible:outline-[#3ccf84]';

const baseBtnClasses = `inline-flex w-auto cursor-pointer items-center justify-center gap-2 rounded-[10px] border px-4 py-[11px] font-[inherit] no-underline disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;

const primaryBtnClasses = `${baseBtnClasses} border-[#0f7a45] bg-[#0f7a45] font-bold text-white hover:not-disabled:bg-[#0b6137] dark:border-[#3ccf84] dark:bg-[#3ccf84] dark:text-[#06130c] dark:hover:not-disabled:bg-[#63e0a1]`;

const ghostBtnClasses = `${baseBtnClasses} border-[#e2dfd6] bg-transparent font-semibold text-[#1c211e] hover:not-disabled:border-[#0f7a45] hover:not-disabled:bg-transparent dark:border-[#2b312d] dark:text-[#eceeeb] dark:hover:not-disabled:border-[#3ccf84]`;

function BidRow({
  bid,
  adOpen,
  top,
  onAccepted,
}: {
  bid: SellerBid;
  adOpen: boolean;
  top: boolean;
  onAccepted: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const accept = async () => {
    setBusy(true);
    setError('');
    try {
      await api(`/bids/${bid.id}/accept`, { method: 'POST' });
      onAccepted();
    } catch (e) {
      setError((e as Error).message);
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li
      className={`flex flex-wrap items-center gap-3 rounded-[10px] border px-3 py-2.5 ${
        bid.won
          ? 'border-[#0f7a45] bg-[#e1f2e9] dark:border-[#3ccf84] dark:bg-[#17382a]'
          : 'border-[#e2dfd6] dark:border-[#2b312d]'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="font-bold">
          {bid.alias}{' '}
          {top && !bid.won && (
            <span className="ml-1.5 rounded-full bg-[#e1f2e9] px-[7px] py-[1px] text-[0.7rem] font-bold text-[#0f7a45] dark:bg-[#17382a] dark:text-[#3ccf84]">
              Highest
            </span>
          )}
        </div>
        <div className="mt-0.5 mb-1 text-[0.88rem] text-[#667069] dark:text-[#9ba59d]">
          {timeAgo(bid.createdAt)} · {bid.won ? 'accepted' : timeLeft(bid.expiresAt)}
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
      <div className="text-[1.3rem] font-extrabold tracking-[-0.01em]">{inr(bid.amount)}</div>
      <div className="flex flex-wrap items-center gap-2">
        {bid.won && bid.orderId ? (
          <>
            {bid.orderStatus && <OrderPill status={bid.orderStatus} />}{' '}
            <Link className={ghostBtnClasses} href={`/orders/${bid.orderId}`}>
              Open order
            </Link>
          </>
        ) : adOpen ? (
          confirm ? (
            <>
              <button className={primaryBtnClasses} onClick={accept} disabled={busy}>
                {busy ? 'Accepting…' : `Confirm ${inr(bid.amount)}`}
              </button>
              <button className={ghostBtnClasses} onClick={() => setConfirm(false)} disabled={busy}>
                Back
              </button>
            </>
          ) : (
            <button className={primaryBtnClasses} onClick={() => setConfirm(true)}>
              Accept
            </button>
          )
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
      <h1 className="mt-6 mb-2 text-[1.6rem] font-bold tracking-[-0.02em]">Selling</h1>
      <p className="mt-0 mb-[18px] max-w-[60ch] text-[#667069] dark:text-[#9ba59d]">
        Buyers only see your upper price. You only see bids that meet your minimum, and never who placed them.
      </p>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data && (
        <div className="mt-5 h-[420px] animate-pulse rounded-[14px] bg-gradient-to-r from-[#e2dfd6] via-white to-[#e2dfd6] bg-[length:200%_100%] motion-reduce:animate-none dark:from-[#2b312d] dark:via-[#1a1e1b] dark:to-[#2b312d]" />
      )}
      {data && data.length === 0 && (
        <Empty title="You have no ads yet">
          Post an ad by sending <b>sell</b> to our WhatsApp number
          {WA && (
            <>
              {' '}
              (
              <a
                href={`https://wa.me/${WA}?text=sell`}
                target="_blank"
                rel="noopener noreferrer"
                className={`text-inherit underline ${focusRing}`}
              >
                open WhatsApp
              </a>
              )
            </>
          )}
          . Your ads and their bids will show up here.
        </Empty>
      )}
      {data?.map(({ ad, bids }) => {
        const open = ad.status === 'active';
        const topId = bids.find((b) => !b.won)?.id;
        return (
          <section
            className="mb-3.5 rounded-[14px] border border-[#e2dfd6] bg-white p-[18px] shadow-[0_1px_2px_rgba(20,30,25,0.06),0_8px_20px_rgba(20,30,25,0.05)] dark:border-[#2b312d] dark:bg-[#1a1e1b] dark:shadow-none"
            key={ad.id}
          >
            <header className="flex items-center gap-3.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={ad.thumbnail}
                alt=""
                className="h-[84px] w-[84px] max-w-full rounded-[10px] object-cover"
              />
              <div className="min-w-0 flex-1">
                <Link
                  className={`font-bold text-inherit no-underline [overflow-wrap:anywhere] hover:underline ${focusRing}`}
                  href={`/ads/${ad.id}`}
                >
                  {ad.title}
                </Link>{' '}
                <AdStatusPill status={ad.status} />
                <div className="mt-0.5 mb-1 text-[0.88rem] text-[#667069] dark:text-[#9ba59d]">
                  📍 {ad.locality}
                </div>
                <div className="text-[0.9rem]">
                  Your range <b>{inr(ad.minPrice)} – {inr(ad.maxPrice)}</b> · buyers see{' '}
                  <b>{inr(ad.maxPrice)}</b>
                </div>
              </div>
            </header>
            {bids.length === 0 ? (
              <p className="mt-3.5 mb-0 text-[0.85rem] text-[#667069] dark:text-[#9ba59d]">
                No bids of {inr(ad.minPrice)} or more yet. Lower bids are never shown to you.
              </p>
            ) : (
              <ul className="mt-3.5 mb-0 grid list-none gap-2 p-0">
                {bids.map((b) => (
                  <BidRow key={b.id} bid={b} adOpen={open} top={b.id === topId} onAccepted={reload} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}