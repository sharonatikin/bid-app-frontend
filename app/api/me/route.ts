import { api, body, json, requireUser, viewer } from '@/lib/server/http';
import { HttpError } from '@/lib/server/errors';
import { User } from '@/lib/server/models';
import { meView } from '@/lib/server/views';
import { localityById } from '@/lib/localities';

export const dynamic = 'force-dynamic';

export const GET = api(async (req) => {
  const u = await viewer(req);
  return json({ me: u ? meView(u) : null });
});

/** Complete or edit your profile: first name and neighbourhood. */
export const PATCH = api(async (req) => {
  const u = await requireUser(req);
  const { name, localityId } = await body<{ name?: unknown; localityId?: unknown }>(req);
  const set: Record<string, unknown> = {};
  if (name !== undefined) {
    const n = String(name).replace(/\s+/g, ' ').trim();
    if (n.length < 2 || n.length > 40 || /https?:|@|\d{3,}/i.test(n)) throw new HttpError(422, 'Enter your first name (2 to 40 characters).');
    set.name = n;
  }
  if (localityId !== undefined) {
    if (!localityById(String(localityId))) throw new HttpError(422, 'Choose one of the listed areas.');
    set.localityId = String(localityId);
  }
  const updated = await User.findOneAndUpdate({ _id: u._id }, { $set: set }, { returnDocument: 'after' }).lean();
  return json({ me: meView(updated!) });
});
