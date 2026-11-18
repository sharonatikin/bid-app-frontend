export const inr = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

export function timeAgo(iso: string) {
  const s = (Date.now() - +new Date(iso)) / 1000;
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export function timeLeft(iso: string) {
  const s = (+new Date(iso) - Date.now()) / 1000;
  if (s <= 0) return 'expired';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min left`;
  return `${Math.round(s / 3600)} h left`;
}

export const km = (d: number | null) => (d === null ? '' : d < 0.1 ? 'Nearby' : `${d.toFixed(1)} km`);
