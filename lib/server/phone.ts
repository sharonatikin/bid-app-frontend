import { env } from './env';

/**
 * Canonical form: digits only, with country code, no "+" (the format WhatsApp uses): 919876543210.
 * Handles "+91 98765 43210", "098765 43210" (leading trunk zero), "00919876543210" and plain 10 digits.
 */
export function normalizePhone(input: string): string | null {
  let d = String(input ?? '').replace(/\D/g, '').replace(/^0+/, '');
  if (d.length === 10) d = env.countryCode + d;
  if (d.length < 11 || d.length > 15) return null;
  if (d.startsWith('91')) {
    // Indian numbers: 91 + 10 digits, mobile numbers start with 6-9
    if (d.length !== 12 || !/[6-9]/.test(d[2])) return null;
  }
  return d;
}

/** +91 ••••• 5290: the full number is never needed in the browser */
export const maskPhone = (p: string) => `+${p.slice(0, p.length - 10)} ••••• ${p.slice(-4)}`;
