import { api, json, viewer } from '@/lib/server/http';
import { locationStatus } from '@/lib/server/services/geo';

export const dynamic = 'force-dynamic';

/** Is the restriction on, and does this person currently have a valid check? (The centre point is not revealed.) */
export const GET = api(async (req) => json(await locationStatus(await viewer(req))));
