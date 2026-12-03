/**
 * The share pages of the Trophy Rooms as a Vercel Function. `pnpm build:api` bundles this file into
 * web/api/share.js, which Vercel serves at /api/share and, through the rewrite in vercel.json, at /angler/0x….
 */
import { roomSetup } from './roomEntry';
import { createShareHandler } from './share';

export default { fetch: createShareHandler(roomSetup) };
