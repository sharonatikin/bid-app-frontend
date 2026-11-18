import { api, body, json, requireUser } from '@/lib/server/http';
import { listMessages, postMessage } from '@/lib/server/services/orders';

export const dynamic = 'force-dynamic';

const view = (m: { _id: unknown; from: string; text: string; at: Date }) => ({ id: String(m._id), from: m.from, text: m.text, at: m.at.toISOString() });

export const GET = api<{ id: string }>(async (req, ctx) => {
  const u = await requireUser(req);
  return json((await listMessages(u, (await ctx.params).id)).map(view));
});

export const POST = api<{ id: string }>(async (req, ctx) => {
  const u = await requireUser(req);
  const { text } = await body<{ text?: unknown }>(req);
  return json(view(await postMessage(u, (await ctx.params).id, text)), 201);
});
