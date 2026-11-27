'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import type { OrderView } from '@/lib/types';
import { api } from '@/lib/client/api';
import { useApi, useRequireUser } from '@/lib/client/useApi';
import { inr, timeAgo, timeLeft } from '@/lib/client/format';
import { Chat } from '@/components/Chat';
import { Stepper } from '@/components/Stepper';
import { Empty, ErrorNote, OrderPill } from '@/components/Ui';

type Action = 'pay' | 'handover' | 'accept' | 'dispute' | 'cancel';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f7a45] dark:focus-visible:outline-[#3ccf84]';

const baseBtnClasses = `inline-flex w-auto cursor-pointer items-center justify-center gap-2 rounded-[10px] border px-4 py-[11px] font-[inherit] no-underline disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;

const primaryBtnClasses = `${baseBtnClasses} border-[#0f7a45] bg-[#0f7a45] font-bold text-white hover:not-disabled:bg-[#0b6137] dark:border-[#3ccf84] dark:bg-[#3ccf84] dark:text-[#06130c] dark:hover:not-disabled:bg-[#63e0a1]`;

const ghostBtnClasses = `${baseBtnClasses} border-[#e2dfd6] bg-transparent font-semibold text-[#1c211e] hover:not-disabled:border-[#0f7a45] hover:not-disabled:bg-transparent dark:border-[#2b312d] dark:text-[#eceeeb] dark:hover:not-disabled:border-[#3ccf84]`;

const dangerBtnClasses = `${baseBtnClasses} border-[#b3261e] bg-[#b3261e] font-bold text-white hover:not-disabled:bg-[#b3261e] dark:border-[#ff8a80] dark:bg-[#ff8a80] dark:hover:not-disabled:bg-[#ff8a80]`;

const panelClasses =
  'mb-3.5 rounded-[14px] border border-[#e2dfd6] bg-white p-[18px] shadow-[0_1px_2px_rgba(20,30,25,0.06),0_8px_20px_rgba(20,30,25,0.05)] dark:border-[#2b312d] dark:bg-[#1a1e1b] dark:shadow-none';

const headingSmClasses = 'm-0 mb-2 text-base font-bold';
const mutedSmallClasses = 'text-[0.85rem] text-[#667069] dark:text-[#9ba59d]';

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const { ready } = useRequireUser();
  const { data: o, error, loading, reload } = useApi<OrderView>(ready ? `/orders/${id}` : null, 4000);
  const [busy, setBusy] = useState<Action | null>(null);
  const [err, setErr] = useState('');
  const [confirmDispute, setConfirmDispute] = useState(false);

  if (loading && !o) {
    return (
      <div className="mt-5 h-[420px] animate-pulse rounded-[14px] bg-gradient-to-r from-[#e2dfd6] via-white to-[#e2dfd6] bg-[length:200%_100%] motion-reduce:animate-none dark:from-[#2b312d] dark:via-[#1a1e1b] dark:to-[#2b312d]" />
    );
  }
  if (error || !o) {
    return (
      <Empty title="Order not found">
        It may belong to another account.{' '}
        <Link href="/my-bids" className={`text-inherit underline ${focusRing}`}>
          My bids
        </Link>
      </Empty>
    );
  }

  const run = async (a: Action) => {
    setBusy(a);
    setErr('');
    try {
      await api(`/orders/${o.id}/${a}`, { method: 'POST' });
      setConfirmDispute(false);
      reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const buyer = o.role === 'buyer';
  const money = inr(o.amount);
  const chatOpen = o.status === 'in_escrow' || o.status === 'handed_over';

  const card = (() => {
    switch (o.status) {
      case 'awaiting_payment':
        return buyer ? (
          <>
            <h2 className={headingSmClasses}>Pay {money} into escrow</h2>
            <p>
              The seller accepted your bid. Pay within <b>{timeLeft(o.payDeadline)}</b> to secure the item. The seller does not get the money yet.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className={primaryBtnClasses} onClick={() => run('pay')} disabled={!!busy}>
                {busy === 'pay' ? 'Processing…' : `Pay ${money} (demo)`}
              </button>
              <button className={ghostBtnClasses} onClick={() => run('cancel')} disabled={!!busy}>
                Cancel
              </button>
            </div>
            <p className={mutedSmallClasses}>
              Demo: no real payment happens. A live version uses a payment provider that can hold funds until you accept the item.
            </p>
          </>
        ) : (
          <>
            <h2 className={headingSmClasses}>Waiting for the buyer to pay</h2>
            <p>
              They have <b>{timeLeft(o.payDeadline)}</b>. <b>Don&apos;t hand over the item</b> until this page says the payment is in escrow.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className={ghostBtnClasses} onClick={() => run('cancel')} disabled={!!busy}>
                Cancel order
              </button>
            </div>
          </>
        );
      case 'in_escrow':
        return buyer ? (
          <>
            <h2 className={headingSmClasses}>Your {money} is held safely</h2>
            <p>
              Meet {o.counterpart} in a public place around {o.pickupArea} and check the item. Nothing is released until you accept it.
            </p>
            <DisputeBlock
              confirm={confirmDispute}
              setConfirm={setConfirmDispute}
              onDispute={() => run('dispute')}
              busy={busy === 'dispute'}
            />
          </>
        ) : (
          <>
            <h2 className={headingSmClasses}>{money} is secured in escrow</h2>
            <p>
              It&apos;s safe to hand the item over. After the handover, mark it below. You&apos;ll be paid when the buyer accepts it.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className={primaryBtnClasses} onClick={() => run('handover')} disabled={!!busy}>
                {busy === 'handover' ? 'Saving…' : 'Mark as handed over'}
              </button>
            </div>
          </>
        );
      case 'handed_over':
        return buyer ? (
          <>
            <h2 className={headingSmClasses}>Happy with the item?</h2>
            <p>
              {o.counterpart} says it has been handed over. Check it matches the ad, then release the payment.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className={primaryBtnClasses} onClick={() => run('accept')} disabled={!!busy}>
                {busy === 'accept' ? 'Releasing…' : `Accept item & release ${money}`}
              </button>
            </div>
            <DisputeBlock
              confirm={confirmDispute}
              setConfirm={setConfirmDispute}
              onDispute={() => run('dispute')}
              busy={busy === 'dispute'}
            />
          </>
        ) : (
          <>
            <h2 className={headingSmClasses}>Waiting for the buyer to accept</h2>
            <p>You&apos;ll receive {money} as soon as they confirm the item.</p>
          </>
        );
      case 'completed':
        return (
          <>
            <h2 className={headingSmClasses}>All done 🎉</h2>
            <p>
              {buyer
                ? `The item is yours and ${money} has been released to the seller.`
                : `${money} has been released to you.`}
            </p>
          </>
        );
      case 'disputed':
        return (
          <>
            <h2 className={headingSmClasses}>Under review</h2>
            <p>
              The payment stays held while our support team looks into it. Neither side can release it in the meantime.
            </p>
          </>
        );
      case 'cancelled':
        return (
          <>
            <h2 className={headingSmClasses}>This order was cancelled</h2>
            <p>{buyer ? 'No money was taken.' : 'The item is available again if you haven’t removed it.'}</p>
          </>
        );
    }
  })();

  const tickItemClasses =
    "before:mr-2 before:font-extrabold before:text-[#0f7a45] before:content-['✓'] dark:before:text-[#3ccf84]";

  return (
    <>
      <p className="mt-[18px] mb-2">
        <Link
          href={buyer ? '/my-bids' : '/sell'}
          className={`text-[#667069] no-underline dark:text-[#9ba59d] ${focusRing}`}
        >
          ← {buyer ? 'My bids' : 'Selling'}
        </Link>
      </p>

      <div className="mt-1 mb-[18px] flex items-center gap-3.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={o.adImage}
          alt=""
          className="h-[72px] w-[72px] max-w-full rounded-[10px] object-cover"
        />
        <div className="min-w-0 flex-1">
          <h1 className="m-0 mb-1 text-[1.25rem] font-bold tracking-[-0.02em]">{o.adTitle}</h1>
          <div className="mt-0.5 mb-1 text-[0.88rem] text-[#667069] dark:text-[#9ba59d]">
            {buyer ? 'Seller' : 'Buyer'}: <b>{o.counterpart}</b> · 📍 {o.pickupArea}
          </div>
        </div>
        <div className="grid justify-items-end gap-1 text-right">
          <div className="text-[1.3rem] font-extrabold tracking-[-0.01em]">{money}</div>
          <OrderPill status={o.status} />
        </div>
      </div>

      {o.status !== 'cancelled' && <Stepper status={o.status} timeline={o.timeline} />}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-[18px] pb-8 min-[821px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div>
          <section className={panelClasses}>
            {card}
            {err && <ErrorNote>{err}</ErrorNote>}
          </section>
          <section className={panelClasses}>
            <h2 className={headingSmClasses}>Timeline</h2>
            <ul className="m-0 grid list-none gap-2 p-0">
              {[...o.timeline].reverse().map((e, i) => (
                <li key={i} className="flex justify-between gap-3 text-[0.92rem]">
                  <span>{e.label}</span>
                  <time className="text-[0.8rem] whitespace-nowrap text-[#667069] dark:text-[#9ba59d]">
                    {timeAgo(e.at)}
                  </time>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div>
          {(chatOpen || o.status === 'completed' || o.status === 'disputed') && (
            <Chat orderId={o.id} role={o.role} open={chatOpen} />
          )}
          <section className={panelClasses}>
            <h2 className={headingSmClasses}>Stay safe</h2>
            <ul className="m-0 mb-2 grid list-none gap-1.5 p-0">
              <li className={tickItemClasses}>Meet in a busy public place</li>
              <li className={tickItemClasses}>
                {buyer
                  ? 'Inspect the item before you accept'
                  : 'Hand over only after the page shows the payment is in escrow'}
              </li>
              <li className={tickItemClasses}>Never pay or take payment outside the app</li>
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

function DisputeBlock({
  confirm,
  setConfirm,
  onDispute,
  busy,
}: {
  confirm: boolean;
  setConfirm: (v: boolean) => void;
  onDispute: () => void;
  busy: boolean;
}) {
  return confirm ? (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[10px] bg-[#fdf0d5] px-3 py-2.5 dark:bg-[#3a2e0e]">
      <span>Report a problem? The payment stays held and support steps in.</span>
      <button className={dangerBtnClasses} onClick={onDispute} disabled={busy}>
        {busy ? 'Sending…' : 'Yes, report it'}
      </button>
      <button className={ghostBtnClasses} onClick={() => setConfirm(false)} disabled={busy}>
        Back
      </button>
    </div>
  ) : (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button className={ghostBtnClasses} onClick={() => setConfirm(true)}>
        Report a problem
      </button>
    </div>
  );
}