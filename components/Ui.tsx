import type { BuyerBidStatus, OrderStatus, AdStatus } from '@/lib/types';

export function Pill({ tone = 'neutral', children }: { tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'info'; children: React.ReactNode }) {
  return <span className={`pill ${tone}`}>{children}</span>;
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
    <div className="empty">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}

export const ErrorNote = ({ children }: { children: React.ReactNode }) => <p className="err" role="alert">{children}</p>;
