import { LOCALITIES, type Locality } from '@/lib/localities';

/** "500", "₹1,500", "5k", "1.5k", "2 lakh" -> whole rupees, or null */
export function parsePrice(token: string): number | null {
  const m = token.replace(/,/g, '').toLowerCase().match(/(\d+(?:\.\d+)?)\s*(k|lakh|lac|l)?(?![a-z])/);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (m[2] === 'k') n *= 1_000;
  else if (m[2]) n *= 100_000;
  n = Math.round(n);
  return Number.isFinite(n) && n >= 1 && n <= 10_000_000 ? n : null;
}

/**
 * "500-600", "500 to 600", "₹500 – ₹600", "5k-6k" -> { min, max }. A single number means a fixed price (min = max).
 * Numbers typed the wrong way round ("600-500") are put in order.
 */
export function parseRange(text: string): { min: number; max: number } | null {
  const t = text.replace(/₹|rs\.?|inr/gi, ' ').trim();
  const parts = t.split(/\s*(?:-|–|—|\bto\b)\s*/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 1 || parts.length > 2) return null;
  const nums = parts.map(parsePrice);
  if (nums.some((n) => n === null)) return null;
  const [a, b] = nums as number[];
  return { min: Math.min(a, b ?? a), max: Math.max(a, b ?? a) };
}

/** A number from the list ("2") or a name ("hsr", "Indira") -> locality */
export function parseArea(text: string): Locality | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (/^\d+$/.test(t)) return LOCALITIES[Number(t) - 1] ?? null;
  return (
    LOCALITIES.find((l) => l.name.toLowerCase() === t || l.id === t) ??
    LOCALITIES.find((l) => l.name.toLowerCase().startsWith(t) || l.name.toLowerCase().includes(t)) ??
    null
  );
}

export const areaMenu = () => LOCALITIES.map((l, i) => `${i + 1}. ${l.name}`).join('\n');
