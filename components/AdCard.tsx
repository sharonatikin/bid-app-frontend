import Link from 'next/link';
import type { AdPublic } from '@/lib/types';
import { inr, km } from '@/lib/client/format';
import { AdStatusPill } from './Ui';
import Image from 'next/image';

export function AdCard({ ad }: { ad: AdPublic }) {
  return (
    <Link href={`/ads/${ad.id}`} className="card" aria-label={`${ad.title}, asking ${inr(ad.askingPrice)}`}>
      <div className="ph">
        {/* eslint-disable-next-line @next/next/no-img-element */}
<Image
  src="https://8540-152-58-216-119.ngrok-free.app/uploads/b4b97188-d942-4a68-b59f-e0fad51b9a15.jpg"
  alt={ad.title}
  width={400}
  height={300}
/>
        {ad.images.length > 1 && <span className="badge">{ad.images.length} photos</span>}
        {ad.status !== 'active' && <span className="badge left"><AdStatusPill status={ad.status} /></span>}
      </div>
      <div className="meta">
        <div className="ask"><span className="price">{inr(ad.askingPrice)}</span><span className="lbl">asking</span></div>
        <div className="title">{ad.title}</div>
        <div className="sub">📍 {ad.locality}{ad.distanceKm !== null && <> · {km(ad.distanceKm)}</>}</div>
        <div className="sub">{ad.sellerName} · {ad.sellerSales === 0 ? 'New seller' : `${ad.sellerSales} sale${ad.sellerSales === 1 ? '' : 's'}`}</div>
      </div>
    </Link>
  );
}
