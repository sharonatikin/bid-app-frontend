'use client';
import { useEffect, useRef } from 'react';
import type { Map as LMap, Marker } from 'leaflet';
import 'leaflet/dist/leaflet.css';

type Pt = { lat: number; lng: number };
type Props = { value: Pt | null; center: Pt; onPick: (lat: number, lng: number) => void };

/** Tap the map or drag the pin to choose a spot. The service-area limit is enforced by the server when you save. */
export default function LocationPicker({ value, center, onPick }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const state = useRef<{ map: LMap; marker: Marker | null; L: typeof import('leaflet') } | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const start = useRef({ value, center });

  useEffect(() => {
    let dead = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (dead || !el.current || state.current) return;
      const { value: v, center: c } = start.current;
      const map = L.map(el.current).setView([(v ?? c).lat, (v ?? c).lng], v ? 16 : 13);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
      state.current = { map, marker: null, L };
      const place = (lat: number, lng: number) => {
        const s = state.current!;
        if (s.marker) { s.marker.setLatLng([lat, lng]); return; }
        const icon = L.divIcon({ className: '', html: '<div style="width:18px;height:18px;border-radius:50%;background:#0f7a4a;border:3px solid #fff;box-shadow:0 0 0 2px #0f7a4a"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });
        const m = L.marker([lat, lng], { draggable: true, icon }).addTo(map);
        m.on('dragend', () => { const p = m.getLatLng(); pick.current(p.lat, p.lng); });
        s.marker = m;
      };
      if (v) place(v.lat, v.lng);
      map.on('click', (e) => { place(e.latlng.lat, e.latlng.lng); pick.current(e.latlng.lat, e.latlng.lng); });
    })();
    return () => { dead = true; state.current?.map.remove(); state.current = null; };
  }, []);

  // keep the pin in step when the position is set from outside (e.g. "Use my current location")
  useEffect(() => {
    const s = state.current;
    if (!s || !value) return;
    if (s.marker) s.marker.setLatLng([value.lat, value.lng]);
    else {
      const icon = s.L.divIcon({ className: '', html: '<div style="width:18px;height:18px;border-radius:50%;background:#0f7a4a;border:3px solid #fff;box-shadow:0 0 0 2px #0f7a4a"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });
      s.marker = s.L.marker([value.lat, value.lng], { draggable: true, icon }).addTo(s.map);
      s.marker.on('dragend', () => { const p = s.marker!.getLatLng(); pick.current(p.lat, p.lng); });
    }
    s.map.setView([value.lat, value.lng], Math.max(s.map.getZoom(), 16));
  }, [value?.lat, value?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className="h-[260px] rounded-xl border border-border z-0" role="application" aria-label="Map: tap to choose the spot" />;
}
