import Image from 'next/image';
import Link from 'next/link';
import type { AdPublic } from '@/lib/types';
import { inr, km } from '@/lib/client/format';
import { AdStatusPill } from './Ui';

export function AdCard({ ad }: { ad: AdPublic }) {
  return (
    <Link href={`/ads/${ad.id}`} className="bg-surface border border-border rounded-card overflow-hidden no-underline flex flex-col shadow-card transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:transition-none" aria-label={`${ad.title}, asking ${inr(ad.askingPrice)}`}>
      <div className="relative aspect-[4/3] bg-border">
        <Image src={ad.thumbnail} alt="" fill sizes="(max-width: 640px) 100vw, 300px" className="object-cover" />
        {ad.images.length > 1 && <span className="absolute top-2 right-2 bg-black/[.62] text-white text-[.72rem] px-2 py-0.5 rounded-full">{ad.images.length} photos</span>}
        {ad.status !== 'active' && <span className="absolute top-2 left-2 text-white text-[.72rem]"><AdStatusPill status={ad.status} /></span>}
      </div>
      <div className="grid gap-[3px] pt-3 px-3.5 pb-3.5">
        <div className="flex items-baseline gap-1.5"><span className="text-[1.25rem] font-extrabold tracking-[-.01em]">{inr(ad.askingPrice)}</span><span className="text-muted text-[.8rem]">asking</span></div>
        <div className="font-semibold">{ad.title}</div>
        <div className="text-muted text-[.85rem]">📍 {ad.locality}{ad.distanceKm !== null && <> · {km(ad.distanceKm)}</>}</div>
        <div className="text-muted text-[.85rem]">{ad.sellerName} · {ad.sellerSales === 0 ? 'New seller' : `${ad.sellerSales} sale${ad.sellerSales === 1 ? '' : 's'}`}</div>
      </div>
    </Link>
  );
}
