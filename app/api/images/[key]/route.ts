import { Readable } from 'node:stream';
import { connect } from '@/lib/server/db';
import { readImage } from '@/lib/server/images';

export const dynamic = 'force-dynamic';

/**
 * Photos are stored in MongoDB and served from here, so the Next.js pages can use them as ordinary image URLs:
 *   /api/images/<key>              full size (max 1280 px)
 *   /api/images/<key>?size=thumb   640x480 for lists
 * The key is random and the content never changes, so browsers and CDNs may cache it for a year.
 */
export async function GET(req: Request, ctx: { params: Promise<{ key: string }> }) {
  try {
    await connect();
    const { key } = await ctx.params;
    const variant = new URL(req.url).searchParams.get('size') === 'thumb' ? 'thumb' : 'full';
    const etag = `"${key}-${variant}"`;
    if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { ETag: etag } });
    const img = await readImage(key, variant);
    if (!img) return new Response('Not found', { status: 404 });
    return new Response(Readable.toWeb(img.stream) as ReadableStream, {
      headers: {
        'Content-Type': 'image/webp',
        'Content-Length': String(img.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
        ETag: etag,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    console.error(e);
    return new Response('Error', { status: 500 });
  }
}
