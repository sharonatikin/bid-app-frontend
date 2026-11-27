import Link from 'next/link';
import type { AdPublic } from '@/lib/types';
import { inr, km } from '@/lib/client/format';
import { AdStatusPill } from './Ui';

export function AdCard({ ad }: { ad: AdPublic }) {
  return (
    <Link
      href={`/ads/${ad.id}`}
      className="flex flex-col overflow-hidden rounded-[14px] border border-[#e2dfd6] bg-white text-inherit no-underline shadow-[0_1px_2px_rgba(20,30,25,0.06),0_8px_20px_rgba(20,30,25,0.05)] transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f7a45] motion-reduce:transition-none dark:border-[#2b312d] dark:bg-[#1a1e1b] dark:shadow-none dark:focus-visible:outline-[#3ccf84]"
      aria-label={`${ad.title}, asking ${inr(ad.askingPrice)}`}
    >
      <div className="relative aspect-[4/3] bg-[#e2dfd6] dark:bg-[#2b312d]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={ad.thumbnail}
          alt=""
          loading="lazy"
          className="block h-full w-full max-w-full object-cover"
        />
        {ad.images.length > 1 && (
          <span className="absolute top-2 right-2 rounded-full bg-black/[0.62] px-2 py-0.5 text-[0.72rem] text-white">
            {ad.images.length} photos
          </span>
        )}
        {ad.status !== 'active' && (
          <span className="absolute top-2 left-2 rounded-full bg-transparent p-0 text-[0.72rem] text-white">
            <AdStatusPill status={ad.status} />
          </span>
        )}
      </div>

      <div className="grid gap-[3px] px-3.5 pt-3 pb-3.5">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[1.25rem] font-extrabold tracking-[-0.01em]">
            {inr(ad.askingPrice)}
          </span>
          <span className="text-[0.8rem] text-[#667069] dark:text-[#9ba59d]">
            asking
          </span>
        </div>
        <div className="font-semibold">{ad.title}</div>
        <div className="text-[0.85rem] text-[#667069] dark:text-[#9ba59d]">
          📍 {ad.locality}
          {ad.distanceKm !== null && <> · {km(ad.distanceKm)}</>}
        </div>
        <div className="text-[0.85rem] text-[#667069] dark:text-[#9ba59d]">
          {ad.sellerName} ·{' '}
          {ad.sellerSales === 0
            ? 'New seller'
            : `${ad.sellerSales} sale${ad.sellerSales === 1 ? '' : 's'}`}
        </div>
      </div>
    </Link>
  );
}