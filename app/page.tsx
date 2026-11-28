'use client';
import { useState } from 'react';
import type { AdPublic } from '@/lib/types';
import { useApi, useDebounced } from '@/lib/client/useApi';
import { useSession } from '@/components/Providers';
import { AdCard } from '@/components/AdCard';
import { Empty, ErrorNote } from '@/components/Ui';
import { input, skeleton } from '@/lib/client/ui';

const RADII = [1, 3, 5, 10, 25];
const howItem = 'flex gap-2.5 items-start bg-surface border border-border rounded-xl px-3 py-2.5 text-[.9rem]';
const howNum = 'flex-none size-6 rounded-full bg-accent-soft text-accent grid place-items-center text-[.8rem]';
const round = (n: number) => String(Math.round(n * 100) / 100); // ~1 km precision: we never need the exact spot

export default function Browse() {
  const { place, radius, setRadius } = useSession();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('nearest');
  const dq = useDebounced(q, 250);

  const qs = new URLSearchParams({ lat: round(place.lat), lng: round(place.lng), radius: String(radius), sort });
  if (dq.trim()) qs.set('q', dq.trim());
  const { data, error, loading } = useApi<{ total: number; items: AdPublic[] }>(`/ads?${qs}`);

  return (
    <>
      <section className="pt-[30px] pb-3.5">
        <h1 className="mt-0 mb-3.5 font-bold text-[length:clamp(1.6rem,4vw,2.3rem)] tracking-[-.03em]">Buy and sell with people nearby.</h1>
        <ol className="list-none grid grid-cols-3 gap-2.5 p-0 m-0 max-[720px]:grid-cols-1">
          <li className={howItem}><b className={howNum}>1</b><span>Bid the price you want to pay</span></li>
          <li className={howItem}><b className={howNum}>2</b><span>If the seller accepts, your money goes into escrow</span></li>
          <li className={howItem}><b className={howNum}>3</b><span>Meet, check the item, then release the payment</span></li>
        </ol>
      </section>

      <form className="flex gap-2 flex-wrap pt-2.5 pb-1" role="search" onSubmit={(e) => e.preventDefault()}>
        <input className={`${input} flex-1 min-w-[200px]`} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search nearby…" aria-label="Search ads" />
        <select className={input} value={radius} onChange={(e) => setRadius(Number(e.target.value))} aria-label="Distance">
          {RADII.map((r) => <option key={r} value={r}>Within {r} km</option>)}
        </select>
        <select className={input} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
          <option value="nearest">Nearest first</option>
          <option value="newest">Newest first</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
        </select>
      </form>

      <p className="text-muted text-[.9rem] mt-1.5 mb-3" aria-live="polite">
        {data ? `${data.total} item${data.total === 1 ? '' : 's'} within ${radius} km of ${place.label}` : ' '}
      </p>

      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(250px,1fr))] pb-6">
        {loading && !data && Array.from({ length: 6 }, (_, i) => <div key={i} className={skeleton} />)}
        {data?.items.map((ad) => <AdCard key={ad.id} ad={ad} />)}
      </div>
      {data && data.items.length === 0 && (
        <Empty title="Nothing here yet">
          Try a bigger distance{q ? ' or a different search' : ''}. New items from sellers around you appear as they are posted.
        </Empty>
      )}
    </>
  );
}
