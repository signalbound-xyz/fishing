/**
 * The Trophy Room of the signed-in account, wired to the game: the sync engine (roomSync.ts) with this page's
 * chain client, wallet, storage and keepnet behind it, and a reader for other anglers' public rooms.
 *
 * Everything is read from the chain and written to it: the Trophy Rooms contract for the room itself, the game's
 * lens for the fish (roomRead.ts). There is no server in between.
 */
import { trophyRoomsAbi } from '../abi';
import { publicClient } from '../clients';
import { CHAIN_ID, LOCAL_GAME, deployment } from '../config';
import { friendlyError } from '../errors';
import { fluentSend, type FluentCall } from '../fluent';
import { designNumber, type PublicRoom } from '../game/room';
import { roomReader } from '../roomRead';
import { emit, state, subscribe } from '../store';
import { toast } from '../ui/toast';
import { adoptSaved, inventoryReadFor, onSavedChange, savedOf } from './chain';
import { createRoomSync, type RoomCall } from './roomSync';
import { getSave, replaceSave } from './state';

type Address = `0x${string}`;

/** The Trophy Rooms contract of this network; undefined where it is not deployed (and in the local game). */
const ROOMS: Address | undefined = LOCAL_GAME ? undefined : deployment?.trophyRooms;
const reader = ROOMS && deployment ? roomReader(publicClient, { rooms: ROOMS, lens: deployment.lens }) : null;

function storage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function call(c: RoomCall): FluentCall {
  const to = ROOMS as Address;
  if (c.do === 'update') return { to, abi: trophyRoomsAbi, method: 'update', args: [c.add.map(BigInt), c.remove.map(BigInt)] };
  if (c.do === 'publish') return { to, abi: trophyRoomsAbi, method: 'setPublished', args: [c.published] };
  return { to, abi: trophyRoomsAbi, method: 'setDesign', args: [designNumber(c.design)] };
}

/** One transaction of the signed-in account: the calls as one batch, then its receipt. */
async function write(address: string, calls: RoomCall[], label: string): Promise<void> {
  try {
    if (!ROOMS) throw new Error('Trophy Rooms are not deployed on this network');
    // the wallet may have been switched since the change was made: a room is only ever written by its own account
    if (state.wallet?.address.toLowerCase() !== address) throw new Error('The wallet changed');
    const hash = await fluentSend(calls.map(call), label);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, pollingInterval: 300 });
    if (receipt.status !== 'success') throw new Error('Transaction reverted');
  } catch (e) {
    console.warn(`[room] ${label} failed`, e);
    throw new Error(friendlyError(e));
  }
}

export const roomSync = createRoomSync({
  read: async (a) => (reader ? reader.room(a as Address) : null),
  write,
  kv: storage(),
  localSaved: (a) => {
    const held = new Set(getSave().fish.map((f) => f.id));
    return savedOf(a as Address).filter((id) => held.has(id));
  },
  adopt: (a, saved) => adoptSaved(a as Address, saved, replaceSave, getSave()),
  changed: emit,
  later: (job, ms) => void setTimeout(job, ms),
  tell: toast,
  scope: `${CHAIN_ID}:${(deployment?.fish ?? '0x').toLowerCase()}`,
});

/** Follows the signed-in account: once its keepnet has been read, its room is read from the chain. */
export function initRoomSync(): void {
  if (LOCAL_GAME) return;
  onSavedChange((a, added, removed) => roomSync.note(a, added, removed));
  subscribe(() => {
    const me = state.wallet?.address ?? null;
    if (!me) return void roomSync.watch(null);
    if (!inventoryReadFor(me)) return;
    void roomSync.watch(me);
  });
}

// ------------------------------------------------------------------ somebody's public room

export type PublicAnswer = { state: 'room'; room: PublicRoom } | { state: 'unpublished' } | { state: 'unavailable' } | { state: 'error'; message: string };

/** The public room of `address`, read from the chain. Needs no wallet. */
export async function readPublicRoom(address: string): Promise<PublicAnswer> {
  if (!reader) return { state: 'unavailable' };
  try {
    const room = await reader.publicRoom(address as Address);
    return room ? { state: 'room', room } : { state: 'unpublished' };
  } catch (e) {
    console.warn('[room] could not read a public room', e);
    return { state: 'error', message: 'The chain could not be read. Check the connection and try again.' };
  }
}

/** The address of an angler's room inside the game. */
export const roomHash = (address: string): string => `#/angler/${address.toLowerCase()}`;
/**
 * The address to hand to somebody else. Served from the root of a site the game shares `/angler/0x…`: an address
 * that a social network can preview, and that leads here (server/share.ts, vercel.json; where no such page is
 * served the game itself answers there and moves on, see app.ts). Under a sub-path it is the room itself.
 */
export const roomLink = (address: string): string =>
  location.pathname === '/' ? `${location.origin}/angler/${address.toLowerCase()}` : `${location.origin}${location.pathname}${roomHash(address)}`;
