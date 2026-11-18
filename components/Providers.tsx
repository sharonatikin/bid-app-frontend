'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '@/lib/client/api';
import { LOCALITIES, localityById, type Locality } from '@/lib/localities';
import type { Me } from '@/lib/types';

export type Place = { label: string; lat: number; lng: number };
const DEFAULT_PLACE: Place = { label: 'Koramangala', lat: 12.9352, lng: 77.6245 };
const PLACE_KEY = 'localbid:place';
const RADIUS_KEY = 'localbid:radius';

type Session = {
  /** The signed-in person, or null. `loading` is true until the first answer from the server. */
  user: Me | null;
  loading: boolean;
  setUser: (m: Me | null) => void;
  logout: () => Promise<void>;
  localities: Locality[];
  place: Place;
  setPlace: (p: Place) => void;
  radius: number;
  setRadius: (r: number) => void;
};

const Ctx = createContext<Session | null>(null);
export const useSession = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession must be used inside <Providers>');
  return s;
};

const read = <T,>(key: string): T | null => {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
};
const write = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } };

export function Providers({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [place, setPlaceState] = useState<Place>(DEFAULT_PLACE);
  const [radius, setRadiusState] = useState(5);

  useEffect(() => {
    const saved = read<Place>(PLACE_KEY);
    if (saved) setPlaceState(saved);
    setRadiusState(read<number>(RADIUS_KEY) ?? 5);
    api<{ me: Me | null }>('/me')
      .then(({ me }) => {
        setUserState(me);
        // first visit: start from the person's own neighbourhood
        const loc = localityById(me?.localityId);
        if (!saved && loc) setPlaceState({ label: loc.name, lat: loc.lat, lng: loc.lng });
      })
      .catch(() => setUserState(null))
      .finally(() => setLoading(false));
  }, []);

  const setUser = useCallback((m: Me | null) => setUserState(m), []);
  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setUserState(null);
  }, []);
  const setPlace = useCallback((p: Place) => { write(PLACE_KEY, p); setPlaceState(p); }, []);
  const setRadius = useCallback((r: number) => { write(RADIUS_KEY, r); setRadiusState(r); }, []);

  const value = useMemo<Session>(
    () => ({ user, loading, setUser, logout, localities: LOCALITIES, place, setPlace, radius, setRadius }),
    [user, loading, setUser, logout, place, setPlace, radius, setRadius],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
