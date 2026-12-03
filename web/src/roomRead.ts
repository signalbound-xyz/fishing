/**
 * The chain, as a Trophy Room is read from it: the room's own contract (which fish, which design, published or
 * not), and the game's lens (the fish the account holds, what it has discovered, its records). Plain reads through
 * viem; nothing is ever sent. The page reads with its own client (play/room.ts), the share pages with theirs
 * (server/shareEntry.ts): both see exactly what the contracts say, and neither keeps a copy.
 */
import { formatEther, type PublicClient } from 'viem';
import { gameLensAbi, trophyRoomsAbi } from './abi';
import { designFromNumber, publicRoomOf, type AnglerProgress, type OnchainRoom, type PublicRoom, type RoomFish } from './game/room';

type Address = `0x${string}`;

export interface RoomContracts {
  rooms: Address;
  lens: Address;
}

export interface RoomReader {
  /** The account's room as its contract keeps it. */
  room(owner: Address): Promise<OnchainRoom>;
  /** Every fish the account holds right now. */
  keepnet(owner: Address): Promise<RoomFish[]>;
  progress(owner: Address): Promise<AnglerProgress>;
  /** What a visitor is shown; null for a room that is not published. Throws when the chain cannot be read. */
  publicRoom(owner: Address): Promise<PublicRoom | null>;
}

export function roomReader(client: PublicClient, at: RoomContracts): RoomReader {
  const lens = { address: at.lens, abi: gameLensAbi } as const;
  const reader: RoomReader = {
    async room(owner) {
      const [published, design, updatedAt, ids, held] = await client.readContract({ address: at.rooms, abi: trophyRoomsAbi, functionName: 'roomOf', args: [owner] });
      const saved = ids.map((id) => id.toString());
      return { published, design: designFromNumber(design), updatedAt: Number(updatedAt), saved, held: saved.filter((_, i) => held[i]) };
    },
    async keepnet(owner) {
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
    },
    async progress(owner) {
      const v = await client.readContract({ ...lens, functionName: 'playerView', args: [owner] });
      const bests: Record<number, number> = {};
      v.dex.forEach((d, speciesId) => {
        if (d.count > 0) bests[speciesId] = d.best;
      });
      return { species: v.p.dexCount, legends: v.p.legends, best: v.best.weight > 0 ? { speciesId: v.best.speciesId, weight: v.best.weight } : null, bests };
    },
    async publicRoom(owner) {
      const room = await reader.room(owner);
      // an unpublished room costs one read and tells nothing
      if (!room.published) return null;
      const [keepnet, progress] = await Promise.all([reader.keepnet(owner), reader.progress(owner)]);
      return publicRoomOf(owner, room, keepnet, progress);
    },
  };
  return reader;
}
