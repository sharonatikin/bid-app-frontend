import { api, json } from '@/lib/server/http';
import { env } from '@/lib/server/env';
import { HttpError } from '@/lib/server/errors';
import { LocationCheck } from '@/lib/server/models';

export const dynamic = 'force-dynamic';

/** Test helper: make every stored location check look expired. Only when ALLOW_DEV_ENDPOINTS=true. */
export const POST = api(async () => {
  if (!env.allowDev) throw new HttpError(404, 'Not found');
  const r = await LocationCheck.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  return json({ expired: r.modifiedCount });
});
