'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import type { OrderView } from '@/lib/types';
import { api } from '@/lib/client/api';
import { useApi, useRequireUser } from '@/lib/client/useApi';
import { inr, timeAgo, timeLeft } from '@/lib/client/format';
import { Chat } from '@/components/Chat';
import { DeliveryPanel } from '@/components/DeliveryPanel';
import { Stepper } from '@/components/Stepper';
import { Empty, ErrorNote, OrderPill } from '@/components/Ui';
import { btnClass, btns, hSm, mutedSm, pageTitleTight, panel, skeletonTall, subLine, ticks } from '@/lib/client/ui';

type Action = 'pay' | 'handover' | 'accept' | 'dispute' | 'cancel';

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const { ready } = useRequireUser();
  const { data: o, error, loading, reload } = useApi<OrderView>(ready ? `/orders/${id}` : null, 4000);
  const [busy, setBusy] = useState<Action | null>(null);
  const [err, setErr] = useState('');
  const [confirmDispute, setConfirmDispute] = useState(false);

  if (loading && !o) return <div className={skeletonTall} />;
  if (error || !o) return <Empty title="Order not found">It may belong to another account. <Link className="underline" href="/my-bids">My bids</Link></Empty>;

  const run = async (a: Action) => {
    setBusy(a); setErr('');
    try { await api(`/orders/${o.id}/${a}`, { method: 'POST' }); setConfirmDispute(false); reload(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(null); }
  };
  const buyer = o.role === 'buyer';
  const money = inr(o.amount);
  const chatOpen = o.status === 'in_escrow' || o.status === 'handed_over';

  const card = (() => {
    switch (o.status) {
      case 'awaiting_payment':
        return buyer ? (
          <>
            <h2 className={hSm}>Pay {money} into escrow</h2>
            <p>The seller accepted your bid. Pay within <b>{timeLeft(o.payDeadline)}</b> to secure the item. The seller does not get the money yet.</p>
            <div className={btns}>
              <button className={btnClass()} onClick={() => run('pay')} disabled={!!busy}>{busy === 'pay' ? 'Processing…' : `Pay ${money} (demo)`}</button>
              <button className={btnClass('ghost')} onClick={() => run('cancel')} disabled={!!busy}>Cancel</button>
            </div>
            <p className={mutedSm}>Demo: no real payment happens. A live version uses a payment provider that can hold funds until you accept the item.</p>
          </>
        ) : (
          <>
            <h2 className={hSm}>Waiting for the buyer to pay</h2>
            <p>They have <b>{timeLeft(o.payDeadline)}</b>. <b>Don&apos;t hand over the item</b> until this page says the payment is in escrow.</p>
            <div className={btns}><button className={btnClass('ghost')} onClick={() => run('cancel')} disabled={!!busy}>Cancel order</button></div>
          </>
        );
      case 'in_escrow':
        return buyer ? (
          <>
            <h2 className={hSm}>Your {money} is held safely</h2>
            <p>{o.delivery.mode === 'porter' ? 'Your Porter delivery is set up below. Check the item when it arrives. Nothing is released until you accept it.' : <>Meet {o.counterpart} in a public place around {o.pickupArea} and check the item. Nothing is released until you accept it.</>}</p>
            <DisputeBlock confirm={confirmDispute} setConfirm={setConfirmDispute} onDispute={() => run('dispute')} busy={busy === 'dispute'} />
          </>
        ) : (
          <>
            <h2 className={hSm}>{money} is secured in escrow</h2>
            <p>{o.delivery.mode === 'porter' ? 'The buyer is using Porter. Once the rider is booked, hand the item over only to the rider, then mark it below. ' : 'It\u2019s safe to hand the item over. After the handover, mark it below. '}You&apos;ll be paid when the buyer accepts it.</p>
            <div className={btns}><button className={btnClass()} onClick={() => run('handover')} disabled={!!busy}>{busy === 'handover' ? 'Saving…' : 'Mark as handed over'}</button></div>
          </>
        );
      case 'handed_over':
        return buyer ? (
          <>
            <h2 className={hSm}>Happy with the item?</h2>
            <p>{o.counterpart} says it has been handed over. Check it matches the ad, then release the payment.</p>
            <div className={btns}><button className={btnClass()} onClick={() => run('accept')} disabled={!!busy}>{busy === 'accept' ? 'Releasing…' : `Accept item & release ${money}`}</button></div>
            <DisputeBlock confirm={confirmDispute} setConfirm={setConfirmDispute} onDispute={() => run('dispute')} busy={busy === 'dispute'} />
          </>
        ) : (
          <><h2 className={hSm}>Waiting for the buyer to accept</h2><p>You&apos;ll receive {money} as soon as they confirm the item.</p></>
        );
      case 'completed':
        return <><h2 className={hSm}>All done 🎉</h2><p>{buyer ? `The item is yours and ${money} has been released to the seller.` : `${money} has been released to you.`}</p></>;
      case 'disputed':
        return <><h2 className={hSm}>Under review</h2><p>The payment stays held while our support team looks into it. Neither side can release it in the meantime.</p></>;
      case 'cancelled':
        return <><h2 className={hSm}>This order was cancelled</h2><p>{buyer ? 'No money was taken.' : 'The item is available again if you haven’t removed it.'}</p></>;
    }
  })();

  return (
    <>
      <p className="mt-[18px] mb-2"><Link className="text-muted no-underline" href={buyer ? '/my-bids' : '/sell'}>← {buyer ? 'My bids' : 'Selling'}</Link></p>
      <div className="flex gap-3.5 items-center mt-1 mb-[18px]">
        <Image className="size-[72px] object-cover rounded-[10px]" src={o.adImage} alt="" width={72} height={72} sizes="72px" />
        <div className="flex-1 min-w-0">
          <h1 className={pageTitleTight}>{o.adTitle}</h1>
          <div className={subLine}>{buyer ? 'Seller' : 'Buyer'}: <b>{o.counterpart}</b> · 📍 {o.pickupArea}</div>
        </div>
        <div className="text-right grid gap-1 justify-items-end"><div className="text-[1.3rem] font-extrabold tracking-[-.01em]">{money}</div><OrderPill status={o.status} /></div>
      </div>

      {o.status !== 'cancelled' && <Stepper status={o.status} timeline={o.timeline} />}

      <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-[18px] items-start pb-8 max-[820px]:grid-cols-[minmax(0,1fr)]">
        <div>
          <section className={panel()}>{card}{err && <ErrorNote>{err}</ErrorNote>}</section>
          <section className={panel()}>
            <h2 className={hSm}>Timeline</h2>
            <ul className="list-none m-0 p-0 grid gap-2">{[...o.timeline].reverse().map((e, i) => <li key={i} className="flex justify-between gap-3 text-[.92rem]"><span>{e.label}</span><time className="text-muted whitespace-nowrap text-[.8rem]">{timeAgo(e.at)}</time></li>)}</ul>
          </section>
        </div>
        <div>
          <DeliveryPanel order={o} onChange={reload} />
          {(chatOpen || o.status === 'completed' || o.status === 'disputed') && <Chat orderId={o.id} role={o.role} open={chatOpen} />}
          <section className={panel()}>
            <h2 className={hSm}>Stay safe</h2>
            <ul className={ticks}>
              <li>Meet in a busy public place</li>
              <li>{buyer ? 'Inspect the item before you accept' : 'Hand over only after the page shows the payment is in escrow'}</li>
              <li>Never pay or take payment outside the app</li>
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

function DisputeBlock({ confirm, setConfirm, onDispute, busy }: { confirm: boolean; setConfirm: (v: boolean) => void; onDispute: () => void; busy: boolean }) {
  return confirm ? (
    <div className={`${btns} bg-warn-soft px-3 py-2.5 rounded-[10px]`}>
      <span>Report a problem? The payment stays held and support steps in.</span>
      <button className={btnClass('danger')} onClick={onDispute} disabled={busy}>{busy ? 'Sending…' : 'Yes, report it'}</button>
      <button className={btnClass('ghost')} onClick={() => setConfirm(false)} disabled={busy}>Back</button>
    </div>
  ) : (
    <div className={btns}><button className={btnClass('ghost')} onClick={() => setConfirm(true)}>Report a problem</button></div>
  );
}
