/**
 * The Trophy Room of the signed-in account, wired to the game: the sync engine (roomSync.ts) with this page's
 * fetch, storage, wallet and keepnet behind it, and a reader for other anglers' public rooms.
 */
import { CHAIN_ID, LOCAL_GAME, deployment } from '../config';
import { fluentSign } from '../fluent';
import type { PublicRoom } from '../game/room';
import { emit, state, subscribe } from '../store';
import { toast } from '../ui/toast';
import { adoptSaved, inventoryReadFor, onSavedChange, savedOf } from './chain';
import { createRoomSync, type ApiAnswer } from './roomSync';
import { getSave, replaceSave } from './state';

/** Where the Trophy Room service answers (web/TROPHY_ROOM.md). Default: /api/room on the game's own origin. */
const API: string = import.meta.env.VITE_TROPHY_ROOM_API ?? '/api/room';

async function answer<T>(res: Response): Promise<ApiAnswer<T>> {
  // a host without the service answers with its own page, not with JSON
  const data = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  if (res.ok && data) return { ok: true, data: data as T };
  return { ok: false, status: res.status || 404, code: data?.error?.code ?? (data ? 'failed' : 'not_configured'), message: data?.error?.message ?? 'Trophy Rooms are not available here.' };
}

async function post<T>(body: Record<string, unknown>): Promise<ApiAnswer<T>> {
  try {
    return await answer<T>(await fetch(API, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-trophy-room': '1' }, body: JSON.stringify(body) }));
  } catch {
    return { ok: false, status: 0, code: 'offline', message: 'Trophy Rooms cannot be reached.' };
  }
}

function storage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

type Address = `0x${string}`;

export const roomSync = createRoomSync({
  api: post,
  sign: fluentSign,
  kv: storage(),
  localSaved: (a) => savedOf(a as Address),
  adopt: (a, saved) => adoptSaved(a as Address, saved, replaceSave, getSave()),
  changed: emit,
  later: (job, ms) => void setTimeout(job, ms),
  tell: toast,
  scope: `${CHAIN_ID}:${(deployment?.fish ?? '0x').toLowerCase()}`,
});

/**
 * Follows the signed-in account: once its keepnet has been read, the service is asked whether this browser still
 * keeps that account's room in sync. Signing out of the game ends the room's session too.
 */
export function initRoomSync(): void {
  if (LOCAL_GAME) return;
  onSavedChange((a, added, removed) => roomSync.note(a, added, removed));
  let had: string | null = null;
  subscribe(() => {
    const me = state.wallet?.address ?? null;
    if (!me) {
      if (had) roomSync.signOut();
      had = null;
      void roomSync.watch(null);
      return;
    }
    if (!inventoryReadFor(me)) return;
    had = me;
    void roomSync.watch(me);
  });
}

// ------------------------------------------------------------------ somebody's public room

export type PublicAnswer = { state: 'room'; room: PublicRoom } | { state: 'unpublished' } | { state: 'unavailable' } | { state: 'error'; message: string };

/** The public room of `address`, as the service tells it. Needs no wallet and no session. */
export async function readPublicRoom(address: string): Promise<PublicAnswer> {
  try {
    const res = await answer<PublicRoom | { published: false }>(await fetch(`${API}?address=${address}`, { credentials: 'omit' }));
    if (res.ok) return res.data.published ? { state: 'room', room: res.data } : { state: 'unpublished' };
    if (res.code === 'not_configured' || res.status === 404 || res.status === 405) return { state: 'unavailable' };
    return { state: 'error', message: res.message };
  } catch {
    return { state: 'error', message: 'Trophy Rooms cannot be reached. Check the connection and try again.' };
  }
}

/** The address of an angler's room inside the game. */
export const roomHash = (address: string): string => `#/angler/${address.toLowerCase()}`;
/** The address to hand to somebody else: the share page where the host serves one, else the room itself. */
export const roomLink = (address: string, shareUrl?: string): string => shareUrl ?? `${location.origin}${location.pathname}${roomHash(address)}`;
