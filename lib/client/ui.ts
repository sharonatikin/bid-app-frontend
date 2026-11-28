/**
 * Tailwind class strings for patterns that repeat across pages.
 * They are plain strings (no runtime cost); Tailwind finds the classes by scanning this file.
 * Colours come from the CSS variables in app/globals.css (bg-surface, text-muted, border-border, bg-accent ...).
 */

export const wrap = 'mx-auto max-w-[1120px] px-4';

/* ---------- buttons ---------- */
const btnBase =
  'inline-flex items-center justify-center gap-2 rounded-[10px] border no-underline cursor-pointer w-auto disabled:opacity-50 disabled:cursor-not-allowed';
const btnKinds = {
  primary: 'border-accent bg-accent text-accent-ink font-bold hover:not-disabled:bg-accent-hover',
  ghost: 'border-border bg-transparent text-text font-semibold hover:not-disabled:border-accent',
  danger: 'border-bad bg-bad text-white font-bold',
};
export const btnClass = (kind: keyof typeof btnKinds = 'primary', small = false) =>
  `${btnBase} ${small ? 'px-3 py-1.5 text-[.85rem]' : 'px-4 py-[11px]'} ${btnKinds[kind]}`;

/* ---------- surfaces ---------- */
const panelBox = 'p-[18px] rounded-card border shadow-card';
export const panel = (won = false, margin = 'mb-3.5') =>
  `${panelBox} ${margin} ${won ? 'border-accent bg-accent-soft' : 'border-border bg-surface'}`;

/* ---------- text ---------- */
export const pageTitle = 'text-[1.6rem] font-bold tracking-[-.02em] mt-6 mb-2';
export const pageTitleTight = 'text-[1.25rem] font-bold tracking-[-.02em] mt-0 mb-1';
export const hSm = 'text-[1rem] font-bold mt-0 mb-2';
export const lead = 'text-muted mt-0 mb-[18px] max-w-[60ch]';
export const muted = 'text-muted';
export const mutedSm = 'text-muted text-[.85rem]';
export const subLine = 'text-muted text-[.88rem] mt-0.5 mb-1';
export const lab = 'font-semibold text-[.9rem]';
export const grow = 'flex-1 min-w-0';
export const ticks =
  "list-none p-0 mt-0 mb-2 grid gap-1.5 [&>li]:before:content-['✓'] [&>li]:before:text-accent [&>li]:before:font-extrabold [&>li]:before:mr-2";

/* ---------- form controls ---------- */
export const input = 'px-3 py-2.5 border border-border rounded-[10px] bg-surface';
export const textbox = 'w-full px-3 py-[11px] border border-border rounded-[10px] bg-surface';
export const money = 'flex items-center gap-2 border border-border rounded-[10px] pl-3 bg-surface';
export const moneyInput = 'flex-1 w-full min-w-0 border-0 rounded-[10px] bg-transparent px-3 py-2.5 text-[1.2rem] font-bold';
export const check = 'flex gap-2.5 items-start text-[.88rem] text-muted cursor-pointer';
export const btns = 'flex gap-2 flex-wrap items-center mt-3';

/* ---------- loading skeleton ---------- */
const skeletonBase =
  'rounded-card bg-[linear-gradient(90deg,var(--border),var(--surface),var(--border))] bg-[length:200%_100%] animate-shimmer motion-reduce:animate-none';
export const skeleton = `h-[280px] ${skeletonBase}`;
export const skeletonTall = `h-[420px] mt-5 ${skeletonBase}`;
