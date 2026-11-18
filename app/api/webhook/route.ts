import { after } from 'next/server';
import { processPayload, validSignature } from '@/lib/server/bot/inbound';
import { connect } from '@/lib/server/db';
import { env } from '@/lib/server/env';

export const dynamic = 'force-dynamic';

// Meta calls this once when you save the webhook URL in the dashboard
export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if (q.get('hub.mode') === 'subscribe' && env.wa.verifyToken && q.get('hub.verify_token') === env.wa.verifyToken) {
    return new Response(q.get('hub.challenge') ?? '', { status: 200 });
  }
  return new Response(null, { status: 403 });
}

// ...and this for every incoming message
export async function POST(req: Request) {
  const raw = await req.text(); // the signature covers the exact bytes, so read the body as text first
  if (!validSignature(raw, req.headers.get('x-hub-signature-256'))) return new Response(null, { status: 401 });
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  // Answer straight away (WhatsApp retries if we are slow) and do the work after the response is sent.
  after(async () => {
    try {
      await connect();
      await processPayload(payload);
    } catch (e) {
      console.error('webhook processing failed', e);
    }
  });
  return new Response(null, { status: 200 });
}
