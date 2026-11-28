import type { BuyerBidStatus, OrderStatus, AdStatus } from '@/lib/types';

const pillBase = 'inline-block text-[.72rem] font-bold px-[9px] py-0.5 rounded-full whitespace-nowrap';
const pillTone = {
  neutral: 'bg-border text-muted',
  good: 'bg-accent-soft text-accent',
  info: 'bg-info-soft text-info',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
};

export function Pill({ tone = 'neutral', children }: { tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'info'; children: React.ReactNode }) {
  return <span className={`${pillBase} ${pillTone[tone]}`}>{children}</span>;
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
    <div className="text-center text-muted px-4 py-12">
      <strong className="block text-text text-[1.05rem] mb-1">{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}

export const ErrorNote = ({ children }: { children: React.ReactNode }) => <p className="text-bad bg-bad-soft px-3 py-2 rounded-lg mt-2.5 mb-0 text-[.9rem]" role="alert">{children}</p>;
