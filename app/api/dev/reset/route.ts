import { api, json } from '@/lib/server/http';
import { env } from '@/lib/server/env';
import { HttpError } from '@/lib/server/errors';
import { resetAndSeed } from '@/lib/server/seed';

export const dynamic = 'force-dynamic';

/** Wipes the database and loads demo data. Only exists when ALLOW_DEV_ENDPOINTS=true. */
export const POST = api(async () => {
  if (!env.allowDev) throw new HttpError(404, 'Not found');
  return json(await resetAndSeed());
});
