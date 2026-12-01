import { timingSafeEqual } from 'node:crypto';
import { porterEnv } from '@/lib/server/env';
import { api, body, fail, json } from '@/lib/server/http';
import { mapStatus } from '@/lib/server/porter';
import { applyPorterStatus } from '@/lib/server/services/delivery';

export const dynamic = 'force-dynamic';

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Porter calls this when an order is accepted / live / ended / cancelled / reopened.
 * Give Porter this URL:  https://YOUR-DOMAIN/api/porter/webhook?token=PORTER_WEBHOOK_TOKEN
 * Check the field names below against the webhook payload in your Porter docs (order_id + status).
 */
export const POST = api(async (req) => {
  const token = porterEnv.webhookToken;
  if (!token || !same(new URL(req.url).searchParams.get('token') ?? '', token)) return fail(401, 'Unauthorized');
  const b = await body<Record<string, unknown>>(req);
  const id = String(b.order_id ?? b.orderId ?? '');
  if (!id) return fail(422, 'order_id missing');
  await applyPorterStatus(id, mapStatus(b.status ?? b.event ?? b.event_type));
  return json({ ok: true }); // always answer 200 for a known-good call so Porter does not keep retrying
});
