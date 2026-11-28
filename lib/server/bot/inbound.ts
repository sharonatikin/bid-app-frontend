import { createHmac, timingSafeEqual } from 'node:crypto';
import { env, isDryRun } from '../env';
import { Processed } from '../models';
import { handleInbound, type Msg } from './flow';
import { enqueue } from './queue';

/** Meta signs every webhook with the app secret. Without a secret we only accept unsigned calls in dry-run mode. */
export function validSignature(raw: string, header: string | null): boolean {
  const secret = env.wa.appSecret;
  if (!secret) return isDryRun();
  const expected = 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(header ?? '');
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

type WaMessage = {
  id: string; from: string; type: string; timestamp?: string;
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  text?: { body?: string }; image?: { id?: string; caption?: string };
  interactive?: { button_reply?: { id?: string }; list_reply?: { id?: string } };
  button?: { payload?: string; text?: string };
};

export function normalise(m: WaMessage): Msg {
  switch (m.type) {
    case 'text': return { type: 'text', text: m.text?.body ?? '' };
    case 'image': return { type: 'image', mediaId: m.image?.id, text: m.image?.caption ?? '' };
    case 'location': {
      const ts = Number(m.timestamp);
      return {
        type: 'location', lat: m.location?.latitude, lng: m.location?.longitude, label: m.location?.name,
        at: Number.isFinite(ts) && ts > 0 ? ts * 1000 : undefined,
      };
    }
    case 'interactive': return { type: 'button', buttonId: m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id };
    case 'button': return { type: 'button', buttonId: m.button?.payload ?? m.button?.text };
    default: return { type: 'other' };
  }
}

/** True the first time a message id is seen. WhatsApp re-delivers when we are slow, so duplicates are common. */
async function firstTime(id: string) {
  try {
    await Processed.create({ _id: id });
    return true;
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return false;
    throw e;
  }
}

export async function processPayload(payload: { entry?: { changes?: { value?: { messages?: WaMessage[] } }[] }[] }) {
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const m of change.value?.messages ?? []) {
        const phone = String(m.from).replace(/\D/g, '');
        // dedupe inside the per-person queue so order is preserved
        void enqueue(phone, async () => {
          if (!(await firstTime(m.id))) return;
          await handleInbound(phone, normalise(m));
        });
      }
    }
  }
}
