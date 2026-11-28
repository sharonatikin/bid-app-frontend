import { api, body, clientIp, json, requireAdmin } from '@/lib/server/http';
import { getFence, recentAudit, updateFence } from '@/lib/server/services/geo';

export const dynamic = 'force-dynamic';

/** Admin only (signed in with a number listed in ADMIN_PHONES). */
export const GET = api(async (req) => {
  await requireAdmin(req);
  return json({ fence: await getFence(), audit: await recentAudit() });
});

export const PUT = api(async (req) => {
  const admin = await requireAdmin(req);
  const fence = await updateFence(admin, await body(req), clientIp(req));
  return json({ fence, audit: await recentAudit() });
});
