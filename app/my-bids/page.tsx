'use client';
import Link from 'next/link';
import type { BuyerBid } from '@/lib/types';
import { useApi, useRequireUser } from '@/lib/client/useApi';
import { inr, timeLeft } from '@/lib/client/format';
import { BidPill, Empty, ErrorNote } from '@/components/Ui';

function Row({ b }: { b: BuyerBid }) {
  const action =
    b.status === 'won' && b.orderId
      ? {
          href: `/orders/${b.orderId}`,
          label: b.orderStatus === 'awaiting_payment' ? `Pay ${inr(b.amount)}` : 'Open order',
          primary: b.orderStatus === 'awaiting_payment',
        }
      : {
          href: `/ads/${b.adId}`,
          label: b.status === 'placed' ? 'Change bid' : 'View item',
          primary: false,
        };

  const focusRing =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f7a45] dark:focus-visible:outline-[#3ccf84]';

  const baseBtnClasses = `inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border px-4 py-[11px] font-[inherit] no-underline disabled:cursor-not-allowed disabled:opacity-50 min-[561px]:w-auto ${focusRing}`;

  const primaryBtnClasses =
    'border-[#0f7a45] bg-[#0f7a45] font-bold text-white hover:not-disabled:bg-[#0b6137] dark:border-[#3ccf84] dark:bg-[#3ccf84] dark:text-[#06130c] dark:hover:not-disabled:bg-[#63e0a1]';

  const ghostBtnClasses =
    'border-[#e2dfd6] bg-transparent font-semibold text-[#1c211e] hover:not-disabled:border-[#0f7a45] hover:not-disabled:bg-transparent dark:border-[#2b312d] dark:text-[#eceeeb] dark:hover:not-disabled:border-[#3ccf84]';

  return (
    <li className="flex flex-wrap items-center gap-3.5 rounded-[12px] border border-[#e2dfd6] bg-white p-2.5 min-[561px]:flex-nowrap dark:border-[#2b312d] dark:bg-[#1a1e1b]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={b.adImage}
        alt=""
        className="h-[76px] w-[76px] max-w-full flex-none rounded-[8px] object-cover"
      />
      <div className="min-w-0 flex-1">
        <Link
          className={`font-bold text-inherit no-underline [overflow-wrap:anywhere] hover:underline ${focusRing}`}
          href={`/ads/${b.adId}`}
        >
          {b.adTitle}
        </Link>
        <div className="mt-0.5 mb-1 text-[0.88rem] text-[#667069] dark:text-[#9ba59d]">
          Your bid <strong>{inr(b.amount)}</strong> · asking {inr(b.askingPrice)}
          {b.status === 'placed' && <> · {timeLeft(b.expiresAt)}</>}
        </div>
        <BidPill status={b.status} orderStatus={b.orderStatus} />
      </div>
      <Link
        className={`${baseBtnClasses} ${action.primary ? primaryBtnClasses : ghostBtnClasses}`}
        href={action.href}
      >
        {action.label}
      </Link>
    </li>
  );
}

export default function MyBids() {
  const { ready } = useRequireUser();
  const { data, error, loading } = useApi<BuyerBid[]>(ready ? '/me/bids' : null, 8000);
  const live = (data ?? []).filter((b) => b.status === 'placed' || b.status === 'won');
  const past = (data ?? []).filter((b) => !(b.status === 'placed' || b.status === 'won'));

  return (
    <>
      <h1 className="mt-6 mb-2 text-[1.6rem] font-bold tracking-[-0.02em]">My bids</h1>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data && (
        <div className="mt-5 h-[420px] animate-pulse rounded-[14px] bg-gradient-to-r from-[#e2dfd6] via-white to-[#e2dfd6] bg-[length:200%_100%] motion-reduce:animate-none dark:from-[#2b312d] dark:via-[#1a1e1b] dark:to-[#2b312d]" />
      )}
      {data && data.length === 0 && (
        <Empty title="You haven't bid on anything yet">
          <Link
            href="/"
            className="text-inherit underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f7a45] dark:focus-visible:outline-[#3ccf84]"
          >
            Browse items near you
          </Link>
        </Empty>
      )}
      {live.length > 0 && (
        <ul className="my-3 grid list-none gap-2.5 p-0">
          {live.map((b) => (
            <Row key={b.id} b={b} />
          ))}
        </ul>
      )}
      {past.length > 0 && (
        <>
          <h2 className="mt-6 mb-2 text-base font-bold">Earlier</h2>
          <ul className="my-3 grid list-none gap-2.5 p-0">
            {past.map((b) => (
              <Row key={b.id} b={b} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}