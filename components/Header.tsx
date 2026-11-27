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

  const focusRing =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f7a45] dark:focus-visible:outline-[#3ccf84]';

  return (
    <header className="static top-0 z-10 border-b border-[#e2dfd6] bg-white min-[641px]:sticky dark:border-[#2b312d] dark:bg-[#1a1e1b]">
      <div className="mx-auto flex min-h-[58px] max-w-[1120px] flex-wrap items-center gap-4 px-4 py-1.5">
        <Link
          className={`text-[1.2rem] font-extrabold tracking-[-0.02em] text-inherit no-underline ${focusRing}`}
          href="/"
        >
          Pre<span className="text-[#0f7a45] dark:text-[#3ccf84]">owned</span>
        </Link>

        <nav className="flex gap-1" aria-label="Main">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={
                n.href === '/'
                  ? path === '/'
                    ? 'page'
                    : undefined
                  : path.startsWith(n.href)
                    ? 'page'
                    : undefined
              }
              className={`rounded-full px-3 py-1.5 text-[0.92rem] font-semibold text-[#667069] no-underline hover:text-[#1c211e] aria-[current=page]:bg-[#e1f2e9] aria-[current=page]:text-[#0f7a45] dark:text-[#9ba59d] dark:hover:text-[#eceeeb] dark:aria-[current=page]:bg-[#17382a] dark:aria-[current=page]:text-[#3ccf84] ${focusRing}`}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="ml-0 flex w-full flex-wrap gap-2 min-[641px]:ml-auto min-[641px]:w-auto">
          <label
            className="inline-flex flex-1 items-center gap-1.5 rounded-full border border-[#e2dfd6] bg-[#f6f4ef] px-2.5 py-0.5 min-[641px]:flex-initial dark:border-[#2b312d] dark:bg-[#111411]"
            title="Your area: ads are shown by distance from here"
          >
            <span aria-hidden>📍</span>
            <span className="sr-only">Your area</span>
            <select
              value={placeValue}
              onChange={(e) => onPlace(e.target.value)}
              className={`w-full max-w-none cursor-pointer border-0 bg-transparent px-0.5 py-1.5 font-[inherit] text-inherit min-[641px]:w-auto min-[641px]:max-w-[150px] [&_optgroup]:text-[#111] [&_option]:text-[#111] ${focusRing}`}
            >
              {place.label === 'Near me' && <option value="__geo-current">Near me</option>}
              {localities.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
              <option value="__geo">Use my location…</option>
            </select>
          </label>

          {!loading &&
            (user ? (
              <div className="flex items-center gap-2">
                <span className="font-bold" title={user.phoneMasked}>
                  {user.name ?? 'Welcome'}
                </span>
                <button
                  className={`inline-flex w-auto cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#e2dfd6] bg-transparent px-3 py-1.5 font-[inherit] text-[0.85rem] font-semibold text-[#1c211e] no-underline hover:not-disabled:border-[#0f7a45] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#2b312d] dark:text-[#eceeeb] dark:hover:not-disabled:border-[#3ccf84] ${focusRing}`}
                  onClick={async () => {
                    await logout();
                    router.push('/');
                  }}
                >
                  Sign out
                </button>
              </div>
            ) : (
              <Link
                className={`inline-flex w-auto cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#0f7a45] bg-[#0f7a45] px-3 py-1.5 text-[0.85rem] font-bold text-white no-underline hover:bg-[#0b6137] dark:border-[#3ccf84] dark:bg-[#3ccf84] dark:text-[#06130c] dark:hover:bg-[#63e0a1] ${focusRing}`}
                href={`/login?next=${encodeURIComponent(path)}`}
              >
                Sign in
              </Link>
            ))}
        </div>
      </div>

      {geoMsg && (
        <div
          className="mx-auto max-w-[1120px] px-4 pb-1.5 text-[0.85rem] text-[#b3261e] dark:text-[#ff8a80]"
          role="status"
        >
          {geoMsg}
        </div>
      )}
    </header>
  );
}