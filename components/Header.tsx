'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useSession } from './Providers';
import { btnClass, wrap } from '@/lib/client/ui';

const NAV = [
  { href: '/', label: 'Browse' },
  { href: '/my-bids', label: 'My bids' },
  { href: '/sell', label: 'Selling' },
];
const ADMIN_NAV = { href: '/admin/location', label: 'Admin' };

export function Header() {
  const path = usePathname();
  const router = useRouter();
  const { user, loading, logout, place, setPlace, localities } = useSession();
  const [geoMsg, setGeoMsg] = useState('');

  const onPlace = (value: string) => {
    setGeoMsg('');
    if (value === '__geo') {
      if (!navigator.geolocation) return setGeoMsg('Location is not available in this browser.');
      navigator.geolocation.getCurrentPosition(
        (p) => setPlace({ label: 'Near me', lat: p.coords.latitude, lng: p.coords.longitude }),
        () => setGeoMsg('Could not get your location. Pick an area instead.'),
        { timeout: 8000 },
      );
      return;
    }
    const l = localities.find((x) => x.id === value);
    if (l) setPlace({ label: l.name, lat: l.lat, lng: l.lng });
  };
  const placeValue = localities.find((l) => l.name === place.label)?.id ?? (place.label === 'Near me' ? '__geo-current' : '');

  return (
    <header className="bg-surface border-b border-border sticky top-0 z-10 max-[640px]:static">
      <div className={`${wrap} flex items-center gap-4 min-h-[58px] flex-wrap py-1.5`}>
        <Link className="font-extrabold tracking-[-.02em] text-[1.2rem] no-underline" href="/">Pre<span className="text-accent">owned</span></Link>
        <nav className="flex gap-1" aria-label="Main">
          {(user?.isAdmin ? [...NAV, ADMIN_NAV] : NAV).map((n) => (
            <Link key={n.href} href={n.href}
              className="no-underline px-3 py-1.5 rounded-full text-muted font-semibold text-[.92rem] hover:text-text aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent"
              aria-current={n.href === '/' ? (path === '/' ? 'page' : undefined) : path.startsWith(n.href) ? 'page' : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex gap-2 flex-wrap max-[640px]:ml-0 max-[640px]:w-full">
          <label className="inline-flex items-center gap-1.5 border border-border rounded-full px-2.5 py-0.5 bg-bg max-[640px]:flex-1" title="Your area: ads are shown by distance from here">
            <span aria-hidden>📍</span>
            <span className="sr-only">Your area</span>
            <select className="border-0 bg-transparent px-0.5 py-1.5 cursor-pointer max-w-[150px] max-[640px]:max-w-none max-[640px]:w-full [&_option]:text-[#111] [&_optgroup]:text-[#111]" value={placeValue} onChange={(e) => onPlace(e.target.value)}>
              {place.label === 'Near me' && <option value="__geo-current">Near me</option>}
              {localities.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              <option value="__geo">Use my location…</option>
            </select>
          </label>
          {!loading && (user ? (
            <div className="flex items-center gap-2">
              <span className="font-bold" title={user.phoneMasked}>{user.name ?? 'Welcome'}</span>
              <button className={btnClass('ghost', true)} onClick={async () => { await logout(); router.push('/'); }}>Sign out</button>
            </div>
          ) : (
            <Link className={btnClass('primary', true)} href={`/login?next=${encodeURIComponent(path)}`}>Sign in</Link>
          ))}
        </div>
      </div>
      {geoMsg && <div className={`${wrap} text-bad text-[.85rem] pb-1.5`} role="status">{geoMsg}</div>}
    </header>
  );
}
