import { api, body, json } from '@/lib/server/http';
import { createSession, sessionCookie, verifyCode } from '@/lib/server/auth';
import { meView } from '@/lib/server/views';

export const dynamic = 'force-dynamic';

export const POST = api(async (req) => {
  const { phone, code, agree } = await body<{ phone?: unknown; code?: unknown; agree?: unknown }>(req);
  const user = await verifyCode(String(phone ?? ''), String(code ?? ''), agree === true);
  const token = await createSession(user._id);
  return json({ me: meView(user) }, 200, { 'Set-Cookie': sessionCookie(token) });
});
