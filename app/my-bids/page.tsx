'use client';
import Link from 'next/link';
import type { BuyerBid } from '@/lib/types';
import { useApi, useRequireUser } from '@/lib/client/useApi';
import { inr, timeLeft } from '@/lib/client/format';
import { BidPill, Empty, ErrorNote } from '@/components/Ui';

function Row({ b }: { b: BuyerBid }) {
  const action =
    b.status === 'won' && b.orderId
      ? { href: `/orders/${b.orderId}`, label: b.orderStatus === 'awaiting_payment' ? `Pay ${inr(b.amount)}` : 'Open order', primary: b.orderStatus === 'awaiting_payment' }
      : { href: `/ads/${b.adId}`, label: b.status === 'placed' ? 'Change bid' : 'View item', primary: false };
  return (
    <li className="row">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={b.adImage} alt="" />
      <div className="grow">
        <Link className="t" href={`/ads/${b.adId}`}>{b.adTitle}</Link>
        <div className="s">Your bid <strong>{inr(b.amount)}</strong> · asking {inr(b.askingPrice)}{b.status === 'placed' && <> · {timeLeft(b.expiresAt)}</>}</div>
        <BidPill status={b.status} orderStatus={b.orderStatus} />
      </div>
      <Link className={`btn ${action.primary ? '' : 'ghost'}`} href={action.href}>{action.label}</Link>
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
      <h1 className="page-title">My bids</h1>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data && <div className="skeleton tall" />}
      {data && data.length === 0 && <Empty title="You haven't bid on anything yet"><Link href="/">Browse items near you</Link></Empty>}
      {live.length > 0 && <ul className="rows">{live.map((b) => <Row key={b.id} b={b} />)}</ul>}
      {past.length > 0 && <><h2 className="h-sm gap">Earlier</h2><ul className="rows">{past.map((b) => <Row key={b.id} b={b} />)}</ul></>}
    </>
  );
}
