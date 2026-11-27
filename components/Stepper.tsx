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
    <ol
      className="m-0 mb-[18px] grid list-none grid-cols-4 gap-2 p-0"
      aria-label="Order progress"
    >
      {STEPS.map((s, i) => {
        const state = i <= done ? 'done' : i === done + 1 && !stopped ? 'current' : 'todo';

        const stepTextColor =
          state === 'done'
            ? 'text-[#1c211e] dark:text-[#eceeeb]'
            : state === 'current'
              ? 'font-bold text-[#1c211e] dark:text-[#eceeeb]'
              : 'text-[#667069] dark:text-[#9ba59d]';

        const connectorBg =
          state === 'done'
            ? 'not-last:after:bg-[#0f7a45] dark:not-last:after:bg-[#3ccf84]'
            : 'not-last:after:bg-[#e2dfd6] dark:not-last:after:bg-[#2b312d]';

        const dotStyles =
          state === 'done'
            ? 'bg-[#0f7a45] text-white dark:bg-[#3ccf84] dark:text-[#06130c]'
            : state === 'current'
              ? 'bg-[#e4eefa] text-[#1d5fa8] shadow-[0_0_0_2px_#1d5fa8] dark:bg-[#172a41] dark:text-[#7db4f0] dark:shadow-[0_0_0_2px_#7db4f0]'
              : 'bg-[#e2dfd6] text-[#667069] dark:bg-[#2b312d] dark:text-[#9ba59d]';

        return (
          <li
            key={s}
            aria-current={state === 'current' ? 'step' : undefined}
            className={`relative grid justify-items-center gap-1.5 text-center text-[0.82rem] not-last:after:absolute not-last:after:top-[14px] not-last:after:right-[calc(-50%+18px)] not-last:after:left-[calc(50%+18px)] not-last:after:h-[2px] not-last:after:content-[''] ${stepTextColor} ${connectorBg}`}
          >
            <span
              className={`relative z-[1] grid h-7 w-7 place-items-center rounded-full text-[0.8rem] font-extrabold ${dotStyles}`}
              aria-hidden
            >
              {state === 'done' ? '✓' : i + 1}
            </span>
            <span>{s}</span>
          </li>
        );
      })}
    </ol>
  );
}