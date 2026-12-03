/**
 * The chain, as the Trophy Room service reads it (server/room.ts): who holds which fish, what an account has
 * discovered, and whether a signature is an account's. Plain JSON-RPC reads through viem; nothing is ever sent.
 */
import { createPublicClient, formatEther, http } from 'viem';
import { gameLensAbi } from '../abi';
import type { RoomChain } from './room';

type Address = `0x${string}`;

export function roomChain(opts: { chainId: number; rpcUrl: string; lens: Address; collection: Address; timeoutMs?: number; cacheMs?: number; now?: () => number }): RoomChain {
  const client = createPublicClient({ transport: http(opts.rpcUrl, { timeout: opts.timeoutMs ?? 8_000, retryCount: 1 }) });
  const lens = { address: opts.lens, abi: gameLensAbi } as const;
  const now = opts.now ?? Date.now;
  const cacheMs = opts.cacheMs ?? 8_000;

  /** A read repeated within a few seconds is answered from memory: a room opened by many is one read, not many. */
  function cached<T>(read: (owner: Address) => Promise<T>): (owner: Address, fresh?: boolean) => Promise<T> {
    const kept = new Map<string, { at: number; value: Promise<T> }>();
    return (owner, fresh) => {
      const hit = kept.get(owner);
      if (hit && !fresh && now() - hit.at < cacheMs) return hit.value;
      const value = read(owner);
      kept.set(owner, { at: now(), value });
      // a failed read is not worth repeating
      value.catch(() => kept.get(owner)?.value === value && kept.delete(owner));
      if (kept.size > 2_000) kept.delete(kept.keys().next().value as string);
      return value;
    };
  }

  return {
    chainId: opts.chainId,
    collection: opts.collection.toLowerCase(),
    keepnet: cached(async (owner) => {
      const [ids, list, values] = await client.readContract({ ...lens, functionName: 'keepnet', args: [owner] });
      return ids.map((id, i) => ({
        id: id.toString(),
        speciesId: list[i].speciesId,
        weight: list[i].weight,
        quality: list[i].quality,
        locationId: list[i].spotId,
        caughtAt: Number(list[i].caughtAt),
        value: Number(formatEther(values[i])),
      }));
    }),
    progress: cached(async (owner) => {
      const v = await client.readContract({ ...lens, functionName: 'playerView', args: [owner] });
      const bests: Record<number, number> = {};
      v.dex.forEach((d, speciesId) => {
        if (d.count > 0) bests[speciesId] = d.best;
      });
      return { species: v.p.dexCount, legends: v.p.legends, best: v.best.weight > 0 ? { speciesId: v.best.speciesId, weight: v.best.weight } : null, bests };
    }),
    // ECDSA for a key-held account, ERC-1271 for a contract account, ERC-6492 for one that is not deployed yet
    verify: (address, message, signature) => client.verifyMessage({ address, message, signature }),
  };
}
