'use client';
import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api } from './api';
import { useSession } from '@/components/Providers';

/** GET a path; refetches when the path or the signed-in person changes, and optionally on an interval. */
export function useApi<T>(path: string | null, refreshMs = 0) {
  const { user } = useSession();
  const who = user?.id ?? 'anon';
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({
    data: null, error: null, loading: true,
  });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!path) return;
    let live = true;
    api<T>(path)
      .then((data) => live && setState({ data, error: null, loading: false }))
      .catch((e: Error) => live && setState({ data: null, error: e.message, loading: false }));
    return () => { live = false; };
  }, [path, who, tick]);

  useEffect(() => {
    if (!refreshMs) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') setTick((n) => n + 1); }, refreshMs);
    return () => clearInterval(t);
  }, [refreshMs]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { ...state, reload };
}

export function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/** For pages that need an account: sends signed-out people to the login page and brings them back afterwards. */
export function useRequireUser() {
  const { user, loading } = useSession();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (!loading && (!user || user.needsProfile)) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [loading, user, router, path]);
  return { user, ready: !loading && !!user && !user.needsProfile };
}
