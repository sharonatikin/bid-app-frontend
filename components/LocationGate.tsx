'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/client/api';
import type { LocationStatus } from '@/lib/types';
import { ErrorNote } from './Ui';
import { btnClass, hSm, muted } from '@/lib/client/ui';

/** Reads the restriction state from the server. `verified` is the server's answer, never something the page decides. */
export function useLocationStatus(signedIn: boolean) {
  const [status, setStatus] = useState<LocationStatus | null>(null);
  const refresh = useCallback(() => {
    api<LocationStatus>('/location/status').then(setStatus).catch(() => setStatus(null));
  }, []);
  useEffect(() => { refresh(); }, [refresh, signedIn]);
  // re-check shortly before the verification lapses, so the form switches back by itself
  useEffect(() => {
    if (!status?.expiresAt) return;
    const t = setTimeout(refresh, Math.max(1000, +new Date(status.expiresAt) - Date.now() + 500));
    return () => clearTimeout(t);
  }, [status?.expiresAt, refresh]);
  return { status, refresh };
}

const geoMessage = (e: GeolocationPositionError) =>
  e.code === e.PERMISSION_DENIED
    ? 'Location access is blocked. Location is required to bid here: allow it for this site in your browser settings, then try again.'
    : e.code === e.TIMEOUT
      ? 'Finding your location took too long. Check that GPS / location is on and try again.'
      : 'Your location is not available right now. Check that location is turned on for this device.';

/** Asks the browser for a position and sends it to the server, which decides if it is inside the area. */
export function LocationGate({ status, onDone }: { status: LocationStatus; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [outside, setOutside] = useState(false);

  const verify = () => {
    setError(''); setOutside(false);
    if (!('geolocation' in navigator)) return setError('This browser cannot share your location, so you cannot bid from it.');
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const r = await api<{ inside: boolean }>('/location/verify', {
            method: 'POST', body: { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy },
          });
          if (!r.inside) setOutside(true);
          onDone();
        } catch (e) {
          setError(e instanceof ApiError && e.status !== 0 ? e.message : 'Could not reach the server. Check your connection and try again.');
        } finally { setBusy(false); }
      },
      (e) => { setError(geoMessage(e)); setBusy(false); },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  return (
    <div className="grid gap-2.5 p-3 border border-dashed border-border rounded-xl bg-surface">
      <h3 className={hSm}>Confirm you are nearby</h3>
      <p className={muted}>
        Bidding is open to people within {status.radiusKm} km of <b>{status.areaName}</b>. We check your device&apos;s location
        once, it stays valid for {status.validMinutes} minutes, and we don&apos;t show it to anyone.
      </p>
      <button className={btnClass()} onClick={verify} disabled={busy}>{busy ? 'Checking…' : 'Verify my location'}</button>
      {outside && <ErrorNote>You appear to be outside {status.areaName} ({status.radiusKm} km), so bidding is not available to you.</ErrorNote>}
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}
