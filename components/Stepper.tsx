import type { OrderStatus, TimelineEvent } from '@/lib/types';

const STEPS = ['Bid accepted', 'Paid into escrow', 'Item handed over', 'Released to seller'];

const STEP_STYLE = {
  // full class names (no string-building) so Tailwind can see them
  done: { li: 'text-text not-last:after:bg-accent', dot: 'bg-accent text-accent-ink' },
  current: { li: 'text-text font-bold not-last:after:bg-border', dot: 'bg-info-soft text-info shadow-[0_0_0_2px_var(--info)]' },
  todo: { li: 'text-muted not-last:after:bg-border', dot: 'bg-border text-muted' },
};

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
    <ol className="list-none grid grid-cols-4 gap-2 p-0 mt-0 mb-[18px]" aria-label="Order progress">
      {STEPS.map((s, i) => {
        const state = i <= done ? 'done' : i === done + 1 && !stopped ? 'current' : 'todo';
        return (
          <li key={s} aria-current={state === 'current' ? 'step' : undefined}
            className={`grid gap-1.5 justify-items-center text-center text-[.82rem] relative not-last:after:content-[''] not-last:after:absolute not-last:after:top-3.5 not-last:after:left-[calc(50%+18px)] not-last:after:right-[calc(-50%+18px)] not-last:after:h-0.5 ${STEP_STYLE[state].li}`}>
            <span className={`size-7 rounded-full grid place-items-center font-extrabold text-[.8rem] relative z-[1] ${STEP_STYLE[state].dot}`} aria-hidden>{state === 'done' ? '✓' : i + 1}</span>
            <span>{s}</span>
          </li>
        );
      })}
    </ol>
  );
}
