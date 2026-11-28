import { api, body, json, requireUser } from '@/lib/server/http';
import { recordLocation } from '@/lib/server/services/geo';

export const dynamic = 'force-dynamic';

/** The website sends the browser's position here. The server, not the page, decides whether it is inside the area. */
export const POST = api(async (req) => {
  const u = await requireUser(req);
  const { lat, lng, accuracy } = await body<{ lat?: unknown; lng?: unknown; accuracy?: unknown }>(req);
  const r = await recordLocation(u, 'web', { lat, lng, accuracyM: accuracy });
  return json({ ...r, ignored: undefined });
});
