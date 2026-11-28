import { NextResponse } from 'next/server';
import { currentUser } from './auth';
import { env } from './env';
import { connect } from './db';
import { HttpError } from './errors';
import type { IUser } from './models';
import { maybeSweep } from './services/sweep';

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
export const fail = (status: number, error: string, code?: string) => json(code ? { error, code } : { error }, status);

type Ctx<P> = { params: Promise<P> };

/**
 * Wraps every API handler: blocks cross-site writes, connects to MongoDB, runs housekeeping,
 * and turns thrown HttpErrors into clean JSON errors (anything unexpected becomes a plain 500).
 */
export function api<P extends Record<string, string> = Record<string, never>>(
  handler: (req: Request, ctx: Ctx<P>) => Promise<Response>,
) {
  return async (req: Request, ctx: Ctx<P>): Promise<Response> => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        // CSRF defence on top of SameSite=Lax cookies: a browser always sends Origin on cross-site writes.
        const origin = req.headers.get('origin');
        const host = req.headers.get('host');
        if (origin && host && new URL(origin).host !== host) throw new HttpError(403, 'Cross-site request blocked');
      }
      await connect();
      maybeSweep();
      return await handler(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return fail(e.status, e.message, e.code);
      console.error(e);
      return fail(500, 'Something went wrong');
    }
  };
}

export const viewer = (req: Request): Promise<IUser | null> => currentUser(req);

export async function requireUser(req: Request): Promise<IUser> {
  const u = await currentUser(req);
  if (!u) throw new HttpError(401, 'Sign in required');
  return u;
}

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

export const coords = (url: URL) => {
  const lat = Number(url.searchParams.get('lat'));
  const lng = Number(url.searchParams.get('lng'));
  return url.searchParams.has('lat') && url.searchParams.has('lng') && Number.isFinite(lat) && Number.isFinite(lng)
    ? { lat, lng }
    : null;
};

/** First hop of X-Forwarded-For. Only meaningful behind a proxy you control. */
export const clientIp = (req: Request) => req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';

/** Ad ids in URLs are the short numbers people see ("12"). */
export const adNumber = (s: string) => {
  const n = Number(s);
  if (!Number.isInteger(n) || n < 1) throw new HttpError(404, 'Ad not found');
  return n;
};

/** Admin = a signed-in user whose WhatsApp number is listed in ADMIN_PHONES. Gives us a real admin id for audit logs. */
export async function requireAdmin(req: Request): Promise<IUser> {
  const u = await requireUser(req);
  if (!env.adminPhones.has(u.phone)) throw new HttpError(403, 'Admins only');
  return u;
}
