'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import type { AdPublic, BuyerBid } from '@/lib/types';
import { useApi } from '@/lib/client/useApi';
import { inr, km, timeAgo } from '@/lib/client/format';
import { useSession } from '@/components/Providers';
import { BidPanel } from '@/components/BidPanel';
import { AdStatusPill, Empty } from '@/components/Ui';
import { hSm, mutedSm, panel, skeletonTall, ticks } from '@/lib/client/ui';

export default function AdPage() {
  const { id } = useParams<{ id: string }>();
  const { place, user } = useSession();
  const [img, setImg] = useState(0);
  const lat = Math.round(place.lat * 100) / 100, lng = Math.round(place.lng * 100) / 100;
  const { data: ad, error, loading } = useApi<AdPublic>(`/ads/${id}?lat=${lat}&lng=${lng}`, 10000);
  const { data: myBid, reload } = useApi<BuyerBid | null>(`/ads/${id}/bids`, 10000);

  if (loading && !ad) return <div className={skeletonTall} />;
  if (error || !ad) return <Empty title="Ad not found"><Link href="/">Back to browse</Link></Empty>;

  return (
    <>
      <p className="mt-[18px] mb-2"><Link className="text-muted no-underline" href="/">← All items</Link></p>
      <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-6 items-start pb-8 max-[860px]:grid-cols-[minmax(0,1fr)]">
        <div>
          <div className="rounded-card overflow-hidden bg-black">
            <Image className="w-full aspect-[4/3] object-contain block bg-border" src={ad.images[Math.min(img, ad.images.length - 1)]} alt={ad.title}
              width={1280} height={960} sizes="(max-width: 860px) 100vw, 650px" priority />
            {ad.images.length > 1 && (
              <div className="flex gap-1.5 p-2 bg-[#111] overflow-x-auto">
                {ad.images.map((src, i) => (
                  <button key={i} type="button" className="p-0 border-2 border-transparent rounded-md bg-transparent cursor-pointer flex-none aria-[current=true]:border-accent" aria-label={`Photo ${i + 1}`} aria-current={i === img} onClick={() => setImg(i)}>
                    <Image className="size-[60px] object-cover rounded-sm block" src={src} alt="" width={60} height={60} sizes="60px" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <h1 className="text-[1.5rem] font-bold tracking-[-.02em] mt-[18px] mb-1 flex gap-2.5 items-center flex-wrap">{ad.title} <AdStatusPill status={ad.status} /></h1>
          <p className="text-muted text-[.85rem]">📍 {ad.locality}{ad.distanceKm !== null && <> · {km(ad.distanceKm)} from {place.label}</>} · posted {timeAgo(ad.createdAt)}</p>
          <p className="whitespace-pre-wrap my-3.5 wrap-anywhere">{ad.description}</p>
          <div className="flex gap-3 items-center p-3 border border-border rounded-xl bg-surface">
            <span className="size-[38px] rounded-full bg-accent-soft text-accent grid place-items-center font-extrabold" aria-hidden>{ad.sellerName[0]}</span>
            <div><strong>{ad.sellerName}</strong><div className={mutedSm}>{ad.sellerSales === 0 ? 'New seller' : `${ad.sellerSales} completed sale${ad.sellerSales === 1 ? '' : 's'}`} · meets in {ad.locality}</div></div>
          </div>
        </div>

        <aside className="sticky top-[76px] max-[860px]:static">
          <BidPanel ad={ad} myBid={myBid ?? null} signedIn={!!user} onChanged={reload} />
          <section className={panel()}>
            <h2 className={hSm}>Protected by escrow</h2>
            <ul className={ticks}>
              <li>Your money is held, not sent to the seller</li>
              <li>You inspect the item in person first</li>
              <li>Payment is released only when you accept it</li>
            </ul>
            <p className={mutedSm}>The seller&apos;s phone number is never shared. Never pay outside the app. Asking price: {inr(ad.askingPrice)}.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
