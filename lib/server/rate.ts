// Small in-process sliding-window limiter. Fine for one server; use Redis (or Mongo counters) if you run several.
const g = globalThis as unknown as { __hits?: Map<string, number[]> };
const hits = (g.__hits ??= new Map<string, number[]>());

/** true = allowed (and counted), false = over the limit */
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t: number) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 20_000) for (const [k, v] of hits) if (now - v[v.length - 1] > windowMs) hits.delete(k);
  return true;
}

/** Dev/test only: forget all counts (used by /api/dev/reset). */
export function resetRateLimits() { hits.clear(); }
