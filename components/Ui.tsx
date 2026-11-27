import type { BuyerBidStatus, OrderStatus, AdStatus } from '@/lib/types';

type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info';

const pillTones: Record<Tone, string> = {
  neutral: 'bg-[#e2dfd6] text-[#667069] dark:bg-[#2b312d] dark:text-[#9ba59d]',
  good: 'bg-[#e1f2e9] text-[#0f7a45] dark:bg-[#17382a] dark:text-[#3ccf84]',
  info: 'bg-[#e4eefa] text-[#1d5fa8] dark:bg-[#172a41] dark:text-[#7db4f0]',
  warn: 'bg-[#fdf0d5] text-[#8a5a00] dark:bg-[#3a2e0e] dark:text-[#e3b341]',
  bad: 'bg-[#fbe5e3] text-[#b3261e] dark:bg-[#3d1b19] dark:text-[#ff8a80]',
};

export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span
      className={`inline-block rounded-full px-[9px] py-0.5 text-[0.72rem] font-bold whitespace-nowrap ${pillTones[tone]}`}
    >
      {children}
    </span>
  );
}

export const orderLabel: Record<OrderStatus, string> = {
  awaiting_payment: 'Awaiting payment',
  in_escrow: 'Paid · in escrow',
  handed_over: 'Handed over',
  completed: 'Completed',
  disputed: 'Under review',
  cancelled: 'Cancelled',
};
const orderTone = (s: OrderStatus) =>
  s === 'completed' ? 'good' : s === 'cancelled' ? 'bad' : s === 'disputed' ? 'warn' : 'info';

export const OrderPill = ({ status }: { status: OrderStatus }) => <Pill tone={orderTone(status)}>{orderLabel[status]}</Pill>;

export function BidPill({ status, orderStatus }: { status: BuyerBidStatus; orderStatus: OrderStatus | null }) {
  if (status === 'won' && orderStatus) return <OrderPill status={orderStatus} />;
  if (status === 'placed') return <Pill tone="info">Waiting for seller</Pill>;
  if (status === 'expired') return <Pill>Expired</Pill>;
  return <Pill>Closed</Pill>;
}

export const AdStatusPill = ({ status }: { status: AdStatus }) =>
  status === 'reserved' ? <Pill tone="warn">Reserved</Pill> : status === 'sold' ? <Pill>Sold</Pill> : null;

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="px-4 py-12 text-center text-[#667069] dark:text-[#9ba59d]">
      <strong className="mb-1 block text-[1.05rem] text-[#1c211e] dark:text-[#eceeeb]">{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}

export const ErrorNote = ({ children }: { children: React.ReactNode }) => (
  <p
    className="mt-2.5 mb-0 rounded-[8px] bg-[#fbe5e3] px-3 py-2 text-[0.9rem] text-[#b3261e] dark:bg-[#3d1b19] dark:text-[#ff8a80]"
    role="alert"
  >
    {children}
  </p>
);