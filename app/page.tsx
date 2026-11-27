'use client';
import { useState } from 'react';
import type { AdPublic } from '@/lib/types';
import { useApi, useDebounced } from '@/lib/client/useApi';
import { useSession } from '@/components/Providers';
import { AdCard } from '@/components/AdCard';
import { Empty, ErrorNote } from '@/components/Ui';

const RADII = [1, 3, 5, 10, 25];
const round = (n: number) => String(Math.round(n * 100) / 100); // ~1 km precision: we never need the exact spot

export default function Browse() {
  const { place, radius, setRadius } = useSession();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('nearest');
  const dq = useDebounced(q, 250);

  const qs = new URLSearchParams({ lat: round(place.lat), lng: round(place.lng), radius: String(radius), sort });
  if (dq.trim()) qs.set('q', dq.trim());
  const { data, error, loading } = useApi<{ total: number; items: AdPublic[] }>(`/ads?${qs}`);

  const fieldClasses =
    'rounded-[10px] border border-[#e2dfd6] bg-white px-3 py-2.5 text-inherit font-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f7a45] dark:border-[#2b312d] dark:bg-[#1a1e1b] dark:focus-visible:outline-[#3ccf84]';

  const stepItemClasses =
    'flex items-start gap-2.5 rounded-[12px] border border-[#e2dfd6] bg-white px-3 py-2.5 text-[0.9rem] dark:border-[#2b312d] dark:bg-[#1a1e1b]';

  const stepBadgeClasses =
    'grid h-6 w-6 flex-none place-items-center rounded-full bg-[#e1f2e9] text-[0.8rem] font-bold text-[#0f7a45] dark:bg-[#17382a] dark:text-[#3ccf84]';

  return (
    <>
      <section className="pt-[30px] pb-3.5">
        <h1 className="m-0 mb-3.5 text-[clamp(1.6rem,4vw,2.3rem)] font-bold tracking-[-0.03em]">
          Buy and sell with people nearby.
        </h1>
        <ol className="m-0 grid list-none grid-cols-1 gap-2.5 p-0 min-[721px]:grid-cols-3">
          <li className={stepItemClasses}>
            <b className={stepBadgeClasses}>1</b>
            <span>Bid the price you want to pay</span>
          </li>
          <li className={stepItemClasses}>
            <b className={stepBadgeClasses}>2</b>
            <span>If the seller accepts, your money goes into escrow</span>
          </li>
          <li className={stepItemClasses}>
            <b className={stepBadgeClasses}>3</b>
            <span>Meet, check the item, then release the payment</span>
          </li>
        </ol>
      </section>

      <form
        className="flex flex-wrap gap-2 pt-2.5 pb-1"
        role="search"
        onSubmit={(e) => e.preventDefault()}
      >
        <input
          className={`min-w-[200px] flex-1 ${fieldClasses}`}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search nearby…"
          aria-label="Search ads"
        />
        <select
          className={fieldClasses}
          value={radius}
          onChange={(e) => setRadius(Number(e.target.value))}
          aria-label="Distance"
        >
          {RADII.map((r) => (
            <option key={r} value={r}>
              Within {r} km
            </option>
          ))}
        </select>
        <select
          className={fieldClasses}
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          aria-label="Sort"
        >
          <option value="nearest">Nearest first</option>
          <option value="newest">Newest first</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
        </select>
      </form>

      <p
        className="mt-1.5 mb-3 text-[0.9rem] text-[#667069] dark:text-[#9ba59d]"
        aria-live="polite"
      >
        {data
          ? `${data.total} item${data.total === 1 ? '' : 's'} within ${radius} km of ${place.label}`
          : '\u00A0'}
      </p>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4 pb-6">
        {loading &&
          !data &&
          Array.from({ length: 6 }, (_, i) => (
            <div
              key={i}
              className="h-[280px] animate-pulse rounded-[14px] bg-gradient-to-r from-[#e2dfd6] via-white to-[#e2dfd6] bg-[length:200%_100%] motion-reduce:animate-none dark:from-[#2b312d] dark:via-[#1a1e1b] dark:to-[#2b312d]"
            />
          ))}
        {data?.items.map((ad) => (
          <AdCard key={ad.id} ad={ad} />
        ))}
      </div>

      {data && data.items.length === 0 && (
        <Empty title="Nothing here yet">
          Try a bigger distance{q ? ' or a different search' : ''}. New items from sellers around you appear as they are posted.
        </Empty>
      )}
    </>
  );
}