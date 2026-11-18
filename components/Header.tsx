'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useSession } from './Providers';

const NAV = [
  { href: '/', label: 'Browse' },
  { href: '/my-bids', label: 'My bids' },
  { href: '/sell', label: 'Selling' },
];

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
    <header className="top">
      <div className="wrap bar">
        <Link className="brand" href="/">Pre<span>owned</span></Link>
        <nav className="nav" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href}
              aria-current={n.href === '/' ? (path === '/' ? 'page' : undefined) : path.startsWith(n.href) ? 'page' : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="tools">
          <label className="sel" title="Your area: ads are shown by distance from here">
            <span aria-hidden>📍</span>
            <span className="sr">Your area</span>
            <select value={placeValue} onChange={(e) => onPlace(e.target.value)}>
              {place.label === 'Near me' && <option value="__geo-current">Near me</option>}
              {localities.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              <option value="__geo">Use my location…</option>
            </select>
          </label>
          {!loading && (user ? (
            <div className="who-bar">
              <span className="hello" title={user.phoneMasked}>{user.name ?? 'Welcome'}</span>
              <button className="btn ghost small" onClick={async () => { await logout(); router.push('/'); }}>Sign out</button>
            </div>
          ) : (
            <Link className="btn small" href={`/login?next=${encodeURIComponent(path)}`}>Sign in</Link>
          ))}
        </div>
      </div>
      {geoMsg && <div className="wrap geo-msg" role="status">{geoMsg}</div>}
    </header>
  );
}
