import sharp from 'sharp';
import { env, isDryRun } from './env';
import { HttpError } from './errors';
import { Notification } from './models';

const graph = () => `https://graph.facebook.com/${env.wa.graphVersion}`;
const authHeader = () => ({ Authorization: `Bearer ${env.wa.token}` });

/** Every outbound message is recorded. With no WhatsApp token this IS the delivery: read it as the outbox. */
export async function record(
  phone: string, kind: string, channel: 'text' | 'template' | 'skipped', text: string, ok = true, error?: string,
) {
  try {
    await Notification.create({ phone, kind, channel, text, dryRun: isDryRun(), ok, error });
  } catch (e) {
    console.error('could not record notification', e);
  }
}

async function post(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  if (isDryRun()) return { ok: true };
  try {
    const res = await fetch(`${graph()}/${env.wa.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
    });
    if (!res.ok) return { ok: false, error: `${res.status} ${(await res.text()).slice(0, 300)}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

export async function sendText(to: string, text: string, kind = 'bot') {
  const r = await post({ to, type: 'text', text: { body: text, preview_url: false } });
  if (!r.ok) console.error('WhatsApp send failed', r.error);
  await record(to, kind, 'text', text, r.ok, r.error);
  return r.ok;
}

/** Reply buttons: max 3, titles max 20 characters. Only allowed inside the 24 h window. */
export async function sendButtons(to: string, text: string, buttons: { id: string; title: string }[], kind = 'bot') {
  const r = await post({
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text },
      action: { buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })) },
    },
  });
  if (!r.ok) console.error('WhatsApp send failed', r.error);
  await record(to, kind, 'text', `${text}\n${buttons.map((b) => `[${b.title}]`).join(' ')}`, r.ok, r.error);
  return r.ok;
}

/** Utility template with one body variable, for messages outside the 24 h window. */
export async function sendUpdateTemplate(to: string, oneLine: string, kind: string) {
  const r = await post({
    to,
    type: 'template',
    template: {
      name: env.wa.tplUpdate,
      language: { code: env.wa.tplLang },
      components: [{ type: 'body', parameters: [{ type: 'text', text: oneLine.slice(0, 900) }] }],
    },
  });
  if (!r.ok) console.error('WhatsApp template failed', r.error);
  await record(to, kind, 'template', `Preowned update: ${oneLine}`, r.ok, r.error);
  return r.ok;
}

/** Authentication template (with a copy-code button) for login codes outside the 24 h window. */
export async function sendOtpTemplate(to: string, code: string) {
  const r = await post({
    to,
    type: 'template',
    template: {
      name: env.wa.tplOtp,
      language: { code: env.wa.tplLang },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', parameter_name: 'code', text: code },
            { type: 'text', parameter_name: 'text', text: 'login' },
          ],
        },
        {
          type: 'button',
          sub_type: 'url',
          index: '0',
          parameters: [{ type: 'text', text: code }],
        },
      ],
    },
  });
  if (!r.ok) console.error('WhatsApp OTP template failed', r.error);
  await record(to, 'otp', 'template', `Your Preowned login code is ${code}`, r.ok, r.error);
  return r.ok;
}

// ---------------------------------------------------------------------------
// Incoming photos
// ---------------------------------------------------------------------------
const MAX_BYTES = 8 * 1024 * 1024;
const OK_MIME = ['image/jpeg', 'image/png', 'image/webp'];

/** Downloads a photo the user sent. In dry-run mode returns a generated photo (with fake EXIF so the privacy strip can be tested). */
export async function downloadMedia(mediaId: string): Promise<Buffer> {
  if (isDryRun()) return placeholderPhoto(mediaId);

  const metaRes = await fetch(`${graph()}/${encodeURIComponent(mediaId)}`, { headers: authHeader() });
  if (!metaRes.ok) throw new Error(`media lookup failed: ${metaRes.status}`);
  const meta = (await metaRes.json()) as { url: string; mime_type: string; file_size?: number };
  if (!OK_MIME.includes(meta.mime_type)) throw new HttpError(422, 'Please send a JPG, PNG or WebP photo.');
  if (meta.file_size && meta.file_size > MAX_BYTES) throw new HttpError(422, 'That photo is too large (max 8 MB).');

  const fileRes = await fetch(meta.url, { headers: authHeader() });
  if (!fileRes.ok) throw new Error(`media download failed: ${fileRes.status}`);
  const buf = Buffer.from(await fileRes.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new HttpError(422, 'That photo is too large (max 8 MB).');
  return buf;
}

async function placeholderPhoto(seed: string) {
  const h = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 360;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='1200'><defs>` +
    `<linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${h} 55% 78%)'/>` +
    `<stop offset='1' stop-color='hsl(${(h + 50) % 360} 50% 58%)'/></linearGradient></defs>` +
    `<rect width='1600' height='1200' fill='url(#g)'/><circle cx='800' cy='600' r='260' fill='white' fill-opacity='.85'/>` +
    `<rect x='560' y='420' width='480' height='360' rx='30' fill='hsl(${h} 45% 40%)' fill-opacity='.8'/></svg>`;
  return sharp(Buffer.from(svg))
    .withExif({ IFD0: { Copyright: 'SECRET-EXIF-MARKER' } }) // proves metadata is stripped later
    .jpeg({ quality: 85 })
    .toBuffer();
}
