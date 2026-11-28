'use client';
import Image from 'next/image';
import Link from 'next/link';
import type { BuyerBid } from '@/lib/types';
import { useApi, useRequireUser } from '@/lib/client/useApi';
import { inr, timeLeft } from '@/lib/client/format';
import { BidPill, Empty, ErrorNote } from '@/components/Ui';
import { btnClass, hSm, pageTitle, skeletonTall, subLine } from '@/lib/client/ui';

const rows = 'list-none p-0 my-3 grid gap-2.5';

function Row({ b }: { b: BuyerBid }) {
  const action =
    b.status === 'won' && b.orderId
      ? { href: `/orders/${b.orderId}`, label: b.orderStatus === 'awaiting_payment' ? `Pay ${inr(b.amount)}` : 'Open order', primary: b.orderStatus === 'awaiting_payment' }
      : { href: `/ads/${b.adId}`, label: b.status === 'placed' ? 'Change bid' : 'View item', primary: false };
  return (
    <li className="flex gap-3.5 items-center p-2.5 bg-surface border border-border rounded-xl max-[560px]:flex-wrap">
      <Image className="size-[76px] object-cover rounded-lg flex-none" src={b.adImage} alt="" width={76} height={76} sizes="76px" />
      <div className="flex-1 min-w-0">
        <Link className="font-bold no-underline wrap-anywhere hover:underline" href={`/ads/${b.adId}`}>{b.adTitle}</Link>
        <div className={subLine}>Your bid <strong>{inr(b.amount)}</strong> · asking {inr(b.askingPrice)}{b.status === 'placed' && <> · {timeLeft(b.expiresAt)}</>}</div>
        <BidPill status={b.status} orderStatus={b.orderStatus} />
      </div>
      <Link className={`${btnClass(action.primary ? 'primary' : 'ghost')} max-[560px]:w-full`} href={action.href}>{action.label}</Link>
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
      <h1 className={pageTitle}>My bids</h1>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data && <div className={skeletonTall} />}
      {data && data.length === 0 && <Empty title="You haven't bid on anything yet"><Link className="underline" href="/">Browse items near you</Link></Empty>}
      {live.length > 0 && <ul className={rows}>{live.map((b) => <Row key={b.id} b={b} />)}</ul>}
      {past.length > 0 && <><h2 className={`${hSm} mt-6`}>Earlier</h2><ul className={rows}>{past.map((b) => <Row key={b.id} b={b} />)}</ul></>}
    </>
  );
}
