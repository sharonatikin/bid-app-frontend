'use client';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client/api';
import { useRequireUser } from '@/lib/client/useApi';
import { ErrorNote } from '@/components/Ui';
import { btnClass, btns, check, hSm, lab, muted, mutedSm, pageTitle, pageTitleTight, panel, skeletonTall } from '@/lib/client/ui';

const adminInput = 'w-full px-2.5 py-[9px] border border-border rounded-lg bg-surface';
const cell = 'text-left px-2 py-1.5 border-b border-border';

const GeoMap = dynamic(() => import('@/components/GeoMap'), { ssr: false, loading: () => <div className={skeletonTall} /> });

type Fence = { name: string; lat: number; lng: number; radiusKm: number; enabled: boolean; ttlMinutes: number; maxAccuracyM: number; version: number; updatedAt: string; updatedBy: string | null };
type Audit = { at: string; admin: string; before: Record<string, unknown> | null; after: Record<string, unknown> }[];
type Hit = { display_name: string; lat: string; lon: string };

const DEFAULT_CENTRE = { lat: 12.9716, lng: 77.5946 }; // Bengaluru, only used until a centre is set

export default function AdminLocation() {
  const { ready } = useRequireUser();
  const [fence, setFence] = useState<Fence | null>(null);
  const [audit, setAudit] = useState<Audit>([]);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);

  useEffect(() => {
    if (!ready) return;
    api<{ fence: Fence; audit: Audit }>('/admin/location')
      .then((d) => {
        const f = d.fence.version === 0 ? { ...d.fence, ...DEFAULT_CENTRE } : d.fence;
        setFence(f); setAudit(d.audit);
      })
      .catch((e: Error & { status?: number }) => (e.status === 403 ? setDenied(true) : setError(e.message)));
  }, [ready]);

  if (denied) return <section className={panel()}><h1 className={pageTitleTight}>Admins only</h1><p className={muted}>Your number is not on the admin list.</p></section>;
  if (!fence) return error ? <ErrorNote>{error}</ErrorNote> : <div className={skeletonTall} />;

  const set = <K extends keyof Fence>(k: K, v: Fence[K]) => { setSaved(''); setFence({ ...fence, [k]: v }); };
  const num = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? NaN : Number(s));

  const search = async () => {
    setHits([]); setError('');
    if (query.trim().length < 3) return;
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(query)}`);
      setHits(await r.json());
    } catch { setError('Place search is unavailable right now. Click the map or type the coordinates instead.'); }
  };
  const choose = (h: Hit) => {
    setSaved(''); setHits([]);
    setFence({ ...fence, lat: Number(h.lat), lng: Number(h.lon), name: fence.name || h.display_name.split(',')[0] });
  };
  const save = async () => {
    setBusy(true); setError(''); setSaved('');
    try {
      const d = await api<{ fence: Fence; audit: Audit }>('/admin/location', { method: 'PUT', body: fence });
      setFence(d.fence); setAudit(d.audit); setSaved('Saved. The website and the WhatsApp bot now use this area.');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <>
      <h1 className={pageTitle}>Service area</h1>
      <p className={muted}>Only people inside this circle can bid, on the website and on WhatsApp. Click the map or drag the pin to move the centre.</p>
      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-5 items-start max-[800px]:grid-cols-[minmax(0,1fr)]">
        <GeoMap lat={Number.isFinite(fence.lat) ? fence.lat : DEFAULT_CENTRE.lat} lng={Number.isFinite(fence.lng) ? fence.lng : DEFAULT_CENTRE.lng}
          radiusKm={Number.isFinite(fence.radiusKm) && fence.radiusKm > 0 ? fence.radiusKm : 1}
          onPick={(lat, lng) => { setSaved(''); setFence((f) => f && { ...f, lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 }); }} />
        <form className={`grid gap-2.5 ${panel()}`} onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className={check}><input type="checkbox" checked={fence.enabled} onChange={(e) => set('enabled', e.target.checked)} />
            <span><b>Restrict bidding to this area</b> (turn off to let everyone bid)</span></label>
          <label className={lab} htmlFor="q">Search a place</label>
          <div className={btns}><input id="q" type="text" className={adminInput} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Koramangala, Bengaluru"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }} />
            <button type="button" className={btnClass('ghost', true)} onClick={search}>Search</button></div>
          {hits.length > 0 && <ul className="list-none mt-1 mx-0 mb-0 p-0 border border-border rounded-lg bg-surface">{hits.map((h) => <li key={h.display_name}><button type="button" className="block w-full px-2.5 py-2 cursor-pointer text-[.88rem] text-left hover:bg-warn-soft" onClick={() => choose(h)}>{h.display_name}</button></li>)}</ul>}
          <label className={lab} htmlFor="name">Location name</label>
          <input id="name" type="text" className={adminInput} value={fence.name} maxLength={80} onChange={(e) => set('name', e.target.value)} />
          <div className="grid grid-cols-2 gap-2.5">
            <div><label className={lab} htmlFor="lat">Latitude</label><input id="lat" className={adminInput} type="number" step="any" value={fence.lat} onChange={(e) => set('lat', num(e.target.value))} /></div>
            <div><label className={lab} htmlFor="lng">Longitude</label><input id="lng" className={adminInput} type="number" step="any" value={fence.lng} onChange={(e) => set('lng', num(e.target.value))} /></div>
          </div>
          <label className={lab} htmlFor="rad">Allowed radius (km)</label>
          <input id="rad" className={adminInput} type="number" step="0.1" min="0.1" max="500" value={fence.radiusKm} onChange={(e) => set('radiusKm', num(e.target.value))} />
          <div className="grid grid-cols-2 gap-2.5">
            <div><label className={lab} htmlFor="ttl">Check valid for (min)</label><input id="ttl" className={adminInput} type="number" min="1" max="1440" value={fence.ttlMinutes} onChange={(e) => set('ttlMinutes', num(e.target.value))} /></div>
            <div><label className={lab} htmlFor="acc">Max GPS error (m)</label><input id="acc" className={adminInput} type="number" min="10" max="5000" value={fence.maxAccuracyM} onChange={(e) => set('maxAccuracyM', num(e.target.value))} /></div>
          </div>
          <button className={btnClass()} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          {saved && <p className="text-accent mt-2.5 mb-0 font-semibold" role="status">{saved}</p>}
          {error && <ErrorNote>{error}</ErrorNote>}
          {fence.version > 0 && <p className={mutedSm}>Version {fence.version} · last changed {new Date(fence.updatedAt).toLocaleString()}. Saving asks everyone to re-verify their location.</p>}
          <p className={mutedSm}>A GPS or WhatsApp location is what the device reports. It can be faked, so this limits who bids; it does not prove someone is physically there.</p>
        </form>
      </div>
      {audit.length > 0 && (
        <section className={panel()}>
          <h2 className={hSm}>Change history</h2>
          <table className="w-full border-collapse text-[.85rem]"><thead><tr><th className={cell}>When</th><th className={cell}>Admin</th><th className={cell}>Change</th></tr></thead><tbody>
            {audit.map((a, i) => (
              <tr key={i}><td className={cell}>{new Date(a.at).toLocaleString()}</td><td className={cell}>{a.admin}</td>
                <td className={cell}>{String(a.after.enabled ? 'On' : 'Off')} · {String(a.after.name)} · {String(a.after.radiusKm)} km{a.before ? ` (was ${String(a.before.enabled ? 'On' : 'Off')} · ${String(a.before.radiusKm)} km)` : ''}</td></tr>
            ))}
          </tbody></table>
        </section>
      )}
    </>
  );
}
