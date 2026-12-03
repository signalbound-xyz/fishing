/**
 * The Trophy Room service as a Vercel Function. `pnpm build:api` bundles this file into web/api/room.js, which is
 * what Vercel serves at /api/room; the bundle is committed, and a test fails when it is stale.
 */
import { createRoomHandler, roomSetupFrom, type RoomSetup } from './roomHttp';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

// built on the first request and kept for the life of the instance; a host that is not configured says so on every request
let setup: RoomSetup | null | undefined;
export function roomSetup(): RoomSetup | null {
  if (setup === undefined) {
    const made = roomSetupFrom(env);
    if ('missing' in made) console.warn(`[room] not configured: ${made.missing}`);
    setup = 'missing' in made ? null : made;
  }
  return setup;
}

export default { fetch: createRoomHandler(roomSetup) };
