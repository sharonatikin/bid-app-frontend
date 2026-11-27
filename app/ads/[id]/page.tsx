'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import type { AdPublic, BuyerBid } from '@/lib/types';
import { useApi } from '@/lib/client/useApi';
import { inr, km, timeAgo } from '@/lib/client/format';
import { useSession } from '@/components/Providers';
import { BidPanel } from '@/components/BidPanel';
import { AdStatusPill, Empty } from '@/components/Ui';

export default function AdPage() {
  const { id } = useParams<{ id: string }>();
  const { place, user } = useSession();
  const [img, setImg] = useState(0);
  const lat = Math.round(place.lat * 100) / 100, lng = Math.round(place.lng * 100) / 100;
  const { data: ad, error, loading } = useApi<AdPublic>(`/ads/${id}?lat=${lat}&lng=${lng}`, 10000);
  const { data: myBid, reload } = useApi<BuyerBid | null>(`/ads/${id}/bids`, 10000);

  const focusRing =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f7a45] dark:focus-visible:outline-[#3ccf84]';

  const tickItemClasses =
    "before:mr-2 before:font-extrabold before:text-[#0f7a45] before:content-['✓'] dark:before:text-[#3ccf84]";

  if (loading && !ad) {
    return (
      <div className="mt-5 h-[420px] animate-pulse rounded-[14px] bg-gradient-to-r from-[#e2dfd6] via-white to-[#e2dfd6] bg-[length:200%_100%] motion-reduce:animate-none dark:from-[#2b312d] dark:via-[#1a1e1b] dark:to-[#2b312d]" />
    );
  }
  if (error || !ad) {
    return (
      <Empty title="Ad not found">
        <Link href="/" className={`text-inherit underline ${focusRing}`}>
          Back to browse
        </Link>
      </Empty>
    );
  }

  return (
    <>
      <p className="mt-[18px] mb-2">
        <Link
          href="/"
          className={`text-[#667069] no-underline dark:text-[#9ba59d] ${focusRing}`}
        >
          ← All items
        </Link>
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 pb-8 min-[861px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div>
          <div className="overflow-hidden rounded-[14px] bg-black">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="block aspect-[4/3] w-full max-w-full bg-[#e2dfd6] object-contain dark:bg-[#2b312d]"
              src={ad.images[Math.min(img, ad.images.length - 1)]}
              alt={ad.title}
            />
            {ad.images.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto bg-[#111] p-2">
                {ad.images.map((src, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Photo ${i + 1}`}
                    aria-current={i === img}
                    onClick={() => setImg(i)}
                    className={`flex-none cursor-pointer rounded-[6px] border-2 border-transparent bg-transparent p-0 font-[inherit] text-inherit aria-[current=true]:border-[#0f7a45] dark:aria-[current=true]:border-[#3ccf84] ${focusRing}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      alt=""
                      className="block h-[60px] w-[60px] max-w-full rounded-[4px] object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <h1 className="mt-[18px] mb-1 flex flex-wrap items-center gap-2.5 text-[1.5rem] font-bold tracking-[-0.02em]">
            {ad.title} <AdStatusPill status={ad.status} />
          </h1>

          <p className="text-[0.85rem] text-[#667069] dark:text-[#9ba59d]">
            📍 {ad.locality}
            {ad.distanceKm !== null && <> · {km(ad.distanceKm)} from {place.label}</>} · posted{' '}
            {timeAgo(ad.createdAt)}
          </p>

          <p className="my-3.5 [overflow-wrap:anywhere] whitespace-pre-wrap">{ad.description}</p>

          <div className="flex items-center gap-3 rounded-[12px] border border-[#e2dfd6] bg-white p-3 dark:border-[#2b312d] dark:bg-[#1a1e1b]">
            <span
              className="grid h-[38px] w-[38px] place-items-center rounded-full bg-[#e1f2e9] font-extrabold text-[#0f7a45] dark:bg-[#17382a] dark:text-[#3ccf84]"
              aria-hidden
            >
              {ad.sellerName[0]}
            </span>
            <div>
              <strong>{ad.sellerName}</strong>
              <div className="text-[0.85rem] text-[#667069] dark:text-[#9ba59d]">
                {ad.sellerSales === 0
                  ? 'New seller'
                  : `${ad.sellerSales} completed sale${ad.sellerSales === 1 ? '' : 's'}`}{' '}
                · meets in {ad.locality}
              </div>
            </div>
          </div>
        </div>

        <aside className="static top-[76px] min-[861px]:sticky">
          <BidPanel ad={ad} myBid={myBid ?? null} signedIn={!!user} onChanged={reload} />
          <section className="mb-3.5 rounded-[14px] border border-[#e2dfd6] bg-white p-[18px] shadow-[0_1px_2px_rgba(20,30,25,0.06),0_8px_20px_rgba(20,30,25,0.05)] dark:border-[#2b312d] dark:bg-[#1a1e1b] dark:shadow-none">
            <h2 className="m-0 mb-2 text-base font-bold">Protected by escrow</h2>
            <ul className="m-0 mb-2 grid list-none gap-1.5 p-0">
              <li className={tickItemClasses}>Your money is held, not sent to the seller</li>
              <li className={tickItemClasses}>You inspect the item in person first</li>
              <li className={tickItemClasses}>Payment is released only when you accept it</li>
            </ul>
            <p className="text-[0.85rem] text-[#667069] dark:text-[#9ba59d]">
              The seller&apos;s phone number is never shared. Never pay outside the app. Asking price:{' '}
              {inr(ad.askingPrice)}.
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}