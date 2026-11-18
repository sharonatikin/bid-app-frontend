import type { OrderStatus, TimelineEvent } from '@/lib/types';

const STEPS = ['Bid accepted', 'Paid into escrow', 'Item handed over', 'Released to seller'];

/** Index of the last completed step, or -1 if none. */
function doneIndex(status: OrderStatus, timeline: TimelineEvent[]): number {
  switch (status) {
    case 'awaiting_payment': return 0;
    case 'in_escrow': return 1;
    case 'handed_over': return 2;
    case 'completed': return 3;
    case 'disputed': return timeline.some((e) => /handed over/i.test(e.label)) ? 2 : 1;
    default: return 0;
  }
}

export function Stepper({ status, timeline }: { status: OrderStatus; timeline: TimelineEvent[] }) {
  const done = doneIndex(status, timeline);
  const stopped = status === 'cancelled' || status === 'disputed';
  return (
    <ol className="steps" aria-label="Order progress">
      {STEPS.map((s, i) => {
        const state = i <= done ? 'done' : i === done + 1 && !stopped ? 'current' : 'todo';
        return (
          <li key={s} className={state} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="dot" aria-hidden>{state === 'done' ? '✓' : i + 1}</span>
            <span className="slabel">{s}</span>
          </li>
        );
      })}
    </ol>
  );
}
