/**
 * The share pages of the Trophy Rooms as a Vercel Function. `pnpm build:api` bundles this file into
 * web/api/share.js, which Vercel serves at /api/share and, through the rewrite in vercel.json, at /angler/0x….
 *
 * It reads the chain and nothing else: no store, no secret. The only settings are which chain
 * (TROPHY_ROOM_CHAIN_ID, Fluent Testnet by default) and, if the public one will not do, its RPC
 * (TROPHY_ROOM_RPC_URL).
 */
import { createPublicClient, http, type PublicClient } from 'viem';
import type { PublicRoom } from '../game/room';
import { deployments } from '../generated/deployments';
import { roomReader } from '../roomRead';
import { createShareHandler } from './share';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
const RPC: Record<number, string> = { 20994: 'https://rpc.testnet.fluent.xyz', 25363: 'https://rpc.fluent.xyz' };
/** A room asked for again within this long is answered from memory: a link shared widely is one read, not many. */
const CACHE_MS = 8_000;

type Read = (address: `0x${string}`) => Promise<PublicRoom | null>;

function reading(): Read | null {
  const chainId = Number(env.TROPHY_ROOM_CHAIN_ID ?? 20994);
  const d = deployments[String(chainId)];
  const rpcUrl = env.TROPHY_ROOM_RPC_URL ?? RPC[chainId];
  if (!d?.trophyRooms || !rpcUrl) {
    console.warn(`[share] no Trophy Rooms on chain ${chainId}: every room gets the game's own card`);
    return null;
  }
  const client = createPublicClient({ transport: http(rpcUrl, { timeout: 8_000, retryCount: 1 }) }) as PublicClient;
  const reader = roomReader(client, { rooms: d.trophyRooms, lens: d.lens });
  const kept = new Map<string, { at: number; value: Promise<PublicRoom | null> }>();
  return (address) => {
    const hit = kept.get(address);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const value = reader.publicRoom(address);
    kept.set(address, { at: Date.now(), value });
    // a failed read is not worth repeating
    value.catch(() => kept.get(address)?.value === value && kept.delete(address));
    if (kept.size > 2_000) kept.delete(kept.keys().next().value as string);
    return value;
  };
}

// built on the first request and kept for the life of the instance
let read: Read | null | undefined;
export default { fetch: (request: Request): Promise<Response> => createShareHandler((read ??= reading()))(request) };
