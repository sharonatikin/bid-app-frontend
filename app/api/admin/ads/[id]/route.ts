import { timingSafeEqual } from 'node:crypto';
import { adNumber, api, body, json } from '@/lib/server/http';
import { env } from '@/lib/server/env';
import { HttpError } from '@/lib/server/errors';
import { setAdStatusAdmin } from '@/lib/server/services/ads';

export const dynamic = 'force-dynamic';

const STATUSES = ['active', 'pending', 'hidden', 'removed'] as const;

/** Moderation: approve (active) pending ads, or hide spam. Header: x-admin-token = ADMIN_TOKEN. */
export const PATCH = api<{ id: string }>(async (req, ctx) => {
  const given = Buffer.from(req.headers.get('x-admin-token') ?? '');
  const want = Buffer.from(env.adminToken);
  if (!want.length || given.length !== want.length || !timingSafeEqual(given, want)) throw new HttpError(401, 'Unauthorized');
  const { status } = await body<{ status?: string }>(req);
  if (!STATUSES.includes(status as (typeof STATUSES)[number])) throw new HttpError(422, `status must be one of ${STATUSES.join(' | ')}`);
  return json({ updated: await setAdStatusAdmin(adNumber((await ctx.params).id), status as (typeof STATUSES)[number]) });
});
