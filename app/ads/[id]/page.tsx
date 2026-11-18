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

  if (loading && !ad) return <div className="skeleton tall" />;
  if (error || !ad) return <Empty title="Ad not found"><Link href="/">Back to browse</Link></Empty>;

  return (
    <>
      <p className="crumb"><Link href="/">← All items</Link></p>
      <div className="detail">
        <div>
          <div className="gallery">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="main" src={ad.images[Math.min(img, ad.images.length - 1)]} alt={ad.title} />
            {ad.images.length > 1 && (
              <div className="thumbs">
                {ad.images.map((src, i) => (
                  <button key={i} type="button" aria-label={`Photo ${i + 1}`} aria-current={i === img} onClick={() => setImg(i)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <h1 className="ad-title">{ad.title} <AdStatusPill status={ad.status} /></h1>
          <p className="sub">📍 {ad.locality}{ad.distanceKm !== null && <> · {km(ad.distanceKm)} from {place.label}</>} · posted {timeAgo(ad.createdAt)}</p>
          <p className="desc">{ad.description}</p>
          <div className="seller">
            <span className="avatar" aria-hidden>{ad.sellerName[0]}</span>
            <div><strong>{ad.sellerName}</strong><div className="muted small">{ad.sellerSales === 0 ? 'New seller' : `${ad.sellerSales} completed sale${ad.sellerSales === 1 ? '' : 's'}`} · meets in {ad.locality}</div></div>
          </div>
        </div>

        <aside>
          <BidPanel ad={ad} myBid={myBid ?? null} signedIn={!!user} onChanged={reload} />
          <section className="panel safe">
            <h2 className="h-sm">Protected by escrow</h2>
            <ul className="ticks">
              <li>Your money is held, not sent to the seller</li>
              <li>You inspect the item in person first</li>
              <li>Payment is released only when you accept it</li>
            </ul>
            <p className="muted small">The seller&apos;s phone number is never shared. Never pay outside the app. Asking price: {inr(ad.askingPrice)}.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
