import { api, json } from '@/lib/server/http';
import { env } from '@/lib/server/env';
import { HttpError } from '@/lib/server/errors';
import { Notification } from '@/lib/server/models';

export const dynamic = 'force-dynamic';

/** Messages the app sent (or would have sent) to a WhatsApp number. Only when ALLOW_DEV_ENDPOINTS=true. */
export const GET = api(async (req) => {
  if (!env.allowDev) throw new HttpError(404, 'Not found');
  const phone = new URL(req.url).searchParams.get('phone');
  const rows = await Notification.find(phone ? { phone } : {}).sort({ createdAt: 1 }).limit(200).lean();
  return json(rows.map((r) => ({ phone: r.phone, kind: r.kind, channel: r.channel, text: r.text, ok: r.ok, at: r.createdAt.toISOString() })));
});
