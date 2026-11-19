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
  console.log(data)
  return (
    <>
      <section className="hero">
        <h1>Buy and sell with people nearby.</h1>
        <ol className="how">
          <li><b>1</b><span>Bid the price you want to pay</span></li>
          <li><b>2</b><span>If the seller accepts, your money goes into escrow</span></li>
          <li><b>3</b><span>Meet, check the item, then release the payment</span></li>
        </ol>
      </section>

      <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <input className="grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search nearby…" aria-label="Search ads" />
        <select value={radius} onChange={(e) => setRadius(Number(e.target.value))} aria-label="Distance">
          {RADII.map((r) => <option key={r} value={r}>Within {r} km</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
          <option value="nearest">Nearest first</option>
          <option value="newest">Newest first</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
        </select>
      </form>

      <p className="count" aria-live="polite">
        {data ? `${data.total} item${data.total === 1 ? '' : 's'} within ${radius} km of ${place.label}` : ' '}
      </p>

      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="grid">
        {loading && !data && Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton" />)}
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
