import { api, json } from '@/lib/server/http';
import { clearedCookie, endSession } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

export const POST = api(async (req) => {
  await endSession(req); // deletes only THIS browser's session; other devices stay signed in
  return json({ ok: true }, 200, { 'Set-Cookie': clearedCookie() });
});
