'use client';
import { useEffect, useRef } from 'react';
import type { Map as LMap, Marker, Circle } from 'leaflet';
import 'leaflet/dist/leaflet.css';

type Props = { lat: number; lng: number; radiusKm: number; onPick: (lat: number, lng: number) => void };

/** Interactive map: click or drag the pin to set the centre; the circle shows the allowed radius. */
export default function GeoMap({ lat, lng, radiusKm, onPick }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const state = useRef<{ map: LMap; marker: Marker; circle: Circle } | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    let dead = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (dead || !el.current || state.current) return;
      const map = L.map(el.current).setView([lat, lng], 12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
      const icon = L.divIcon({ className: '', html: '<div style="width:18px;height:18px;border-radius:50%;background:#0f7a4a;border:3px solid #fff;box-shadow:0 0 0 2px #0f7a4a"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });
      const marker = L.marker([lat, lng], { draggable: true, icon }).addTo(map);
      const circle = L.circle([lat, lng], { radius: radiusKm * 1000, color: '#0f7a4a', fillOpacity: 0.12 }).addTo(map);
      marker.on('dragend', () => { const p = marker.getLatLng(); pick.current(p.lat, p.lng); });
      map.on('click', (e) => pick.current(e.latlng.lat, e.latlng.lng));
      state.current = { map, marker, circle };
      map.fitBounds(circle.getBounds());
    })();
    return () => { dead = true; state.current?.map.remove(); state.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const s = state.current;
    if (!s) return;
    s.marker.setLatLng([lat, lng]);
    s.circle.setLatLng([lat, lng]);
    s.circle.setRadius(radiusKm * 1000);
  }, [lat, lng, radiusKm]);

  return <div ref={el} className="h-[420px] rounded-xl border border-border z-0" role="application" aria-label="Map of the permitted area" />;
}
