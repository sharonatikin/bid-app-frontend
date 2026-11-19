import { api, coords, json, viewer } from '@/lib/server/http';
import { listPublic } from '@/lib/server/services/ads';
import { adPublicList } from '@/lib/server/views';

export const dynamic = 'force-dynamic';

// GET /api/ads?lat=&lng=&radius=5&q=&sort=nearest|newest|price_asc|price_desc&limit=24&offset=0
export const GET = api(async (req) => {
  const u = await viewer(req);
  console.log(req)
  const url = new URL(req.url);
  const from = coords(url);
  const ads = await listPublic({
    q: (url.searchParams.get('q') ?? '').trim(),
    from,
    radius: Number(url.searchParams.get('radius')) || 0,
  });
  console.log(ads)
  const items = await adPublicList(ads, u ? String(u._id) : null, from, url.searchParams.get('sort') ?? 'nearest');
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 24, 1), 100);
  const offset = Math.max(Number(url.searchParams.get('offset')) || 0, 0);
  console.log(items)
  return json({ total: items.length, items: items.slice(offset, offset + limit) });
});
