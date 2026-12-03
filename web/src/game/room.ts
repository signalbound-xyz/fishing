/**
 * The Trophy Room, as plain rules shared by the page and the share pages (server/share.ts): what a room keeps,
 * which designs there are and what unlocks them, how a list of saved fish changes, and what a visitor is shown.
 *
 * A room lives in a contract of its own (contracts/src/TrophyRooms.sol) and keeps almost nothing: which fish its
 * owner saved (NFT ids), which design it wears and whether it is published. Everything else a visitor sees (who
 * holds a fish, its species, weight, quality, water and date) is read from the game's contracts when the room is
 * opened. A fish that was sold or transferred is simply not there.
 *
 * The designs are cosmetic. They are unlocked by what the account has discovered, which the game contract counts
 * (`Player.dexCount`, `Player.legends`), at the thresholds of achievements the game already has. The room's
 * contract stores the owner's wish; whoever draws a room checks the wish against the game (`wornDesign`). There is
 * no room level, nothing to buy, and no effect on fishing.
 */

export type RoomDesign = 'wood' | 'master' | 'legend';

export interface RoomProgress {
  /** Species discovered (the game's `dexCount`). */
  species: number;
  /** Of them Legendary or Mythic (the game's `legends`). */
  legends: number;
}

/** "10 species": the Master Angler Room. */
export const MASTER_SPECIES = 10;
/** "20 species" and "Legend hunter" (one Legendary or Mythic species): the Legendary Room. */
export const LEGEND_SPECIES = 20;
export const LEGEND_LEGENDS = 1;

export interface DesignDef {
  id: RoomDesign;
  name: string;
  about: string;
  /** What unlocks it, in the words of the achievements it follows. */
  needs: string;
  unlocked(p: RoomProgress): boolean;
}

export const ROOM_DESIGNS: readonly DesignDef[] = [
  { id: 'wood', name: 'Wooden Room', about: 'A fishing cabin: plank walls and plain wooden frames.', needs: 'Open to every angler', unlocked: () => true },
  {
    id: 'master',
    name: 'Master Angler Room',
    about: 'Dark panelling, brass frames and a lantern over the wall.',
    needs: `Discover ${MASTER_SPECIES} species`,
    unlocked: (p) => p.species >= MASTER_SPECIES,
  },
  {
    id: 'legend',
    name: 'Legendary Room',
    about: 'A hall for the rarest: gilded frames, and a glow around every legend.',
    needs: `Discover ${LEGEND_SPECIES} species, a Legendary or Mythic one among them`,
    unlocked: (p) => p.species >= LEGEND_SPECIES && p.legends >= LEGEND_LEGENDS,
  },
];

export const isDesign = (x: unknown): x is RoomDesign => x === 'wood' || x === 'master' || x === 'legend';
export const designOf = (id: RoomDesign): DesignDef => ROOM_DESIGNS.find((d) => d.id === id) ?? ROOM_DESIGNS[0];

/** The designs an account may wear, the plain one first. */
export const designsFor = (p: RoomProgress): RoomDesign[] => ROOM_DESIGNS.filter((d) => d.unlocked(p)).map((d) => d.id);

/** The designs as the contract numbers them. */
export const DESIGN_IDS: readonly RoomDesign[] = ['wood', 'master', 'legend'];
export const designNumber = (d: RoomDesign): number => DESIGN_IDS.indexOf(d);
export const designFromNumber = (n: number): RoomDesign => DESIGN_IDS[n] ?? 'wood';

/** The design to draw: the chosen one while it is still unlocked, else the plain room. */
export const wornDesign = (chosen: RoomDesign, p: RoomProgress): RoomDesign => (designOf(chosen).unlocked(p) ? chosen : 'wood');

// ------------------------------------------------------------------ the list of saved fish

/** A fish id is an NFT id: a positive whole number in decimal, as the contracts count them. */
const FISH_ID = /^[1-9]\d{0,29}$/;
export const isFishId = (x: unknown): x is string => typeof x === 'string' && FISH_ID.test(x);

/** How many fish a room keeps (the contract's `MAX_SAVED`), and how many one transaction adds or removes. */
export const MAX_SAVED = 256;
export const MAX_BATCH = 100;

/** The valid, distinct ids of a list, in its order. */
export function fishIds(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.filter(isFishId))] : [];
}

/**
 * A list of saved fish after some are added and some removed. A change is told as what was done ("add these,
 * remove those"), never as the whole list, so two devices changing the room at once both keep what they did.
 * A fish both added and removed is removed.
 */
export function applyOps(saved: readonly string[], add: readonly string[], remove: readonly string[]): string[] {
  const gone = new Set(remove);
  return [...new Set([...saved, ...add])].filter((id) => !gone.has(id));
}

// ------------------------------------------------------------------ what a visitor is told

/** A fish of a public room, as the chain describes it. */
export interface RoomFish {
  id: string;
  speciesId: number;
  /** Grams. */
  weight: number;
  /** 0 D … 4 S. */
  quality: number;
  locationId: number;
  /** Unix seconds. */
  caughtAt: number;
  /** PEARL the game would pay for it right now. */
  value: number;
}

export interface RoomRecords {
  /** The owner's heaviest fish ever. */
  overall: { speciesId: number; weight: number } | null;
  /** The owner's heaviest of a species, by species id, for the species shown. */
  species: Record<number, number>;
}

export interface PublicRoom {
  address: string;
  published: true;
  design: RoomDesign;
  fish: RoomFish[];
  records: RoomRecords;
  /** ms since epoch of the owner's last change. */
  updatedAt: number;
}

/** An account's room as its contract keeps it. */
export interface OnchainRoom {
  published: boolean;
  /** The owner's wish; what is drawn is `wornDesign` of it. */
  design: RoomDesign;
  /** Unix seconds of the last change; 0 for an account that never wrote a room. */
  updatedAt: number;
  /** Every fish in the list. */
  saved: string[];
  /** Of them, the ones the account holds right now. */
  held: string[];
}

/** What the game knows of an account that a room shows: what unlocks its designs, and its records. */
export interface AnglerProgress extends RoomProgress {
  best: { speciesId: number; weight: number } | null;
  /** The heaviest of each discovered species, by species id. */
  bests: Record<number, number>;
}

/**
 * The room a visitor is shown, or null for a room that is not published. Only fish that are both in the room's
 * list and in the owner's keepnet right now are in it, newest first, and the design is one the owner has earned.
 */
export function publicRoomOf(address: string, room: OnchainRoom, keepnet: readonly RoomFish[], progress: AnglerProgress): PublicRoom | null {
  if (!room.published) return null;
  const saved = new Set(room.held);
  const fish = keepnet.filter((f) => saved.has(f.id)).sort((a, b) => b.caughtAt - a.caughtAt || Number(b.id) - Number(a.id));
  const species: Record<number, number> = {};
  for (const f of fish) if (progress.bests[f.speciesId] !== undefined) species[f.speciesId] = progress.bests[f.speciesId];
  return { address: address.toLowerCase(), published: true, design: wornDesign(room.design, progress), fish, records: { overall: progress.best, species }, updatedAt: room.updatedAt * 1000 };
}

/** Is this fish the owner's record? The same judgement as in the player's own room (ui/trophyRoom.ts). */
export function roomRecord(r: RoomRecords, f: { speciesId: number; weight: number }): 'overall' | 'species' | null {
  if (r.overall && r.overall.speciesId === f.speciesId && r.overall.weight === f.weight) return 'overall';
  return r.species[f.speciesId] === f.weight ? 'species' : null;
}

/** An account address, checked: 0x and forty hex digits. Null for anything else. */
export function parseAddress(raw: unknown): `0x${string}` | null {
  return typeof raw === 'string' && /^0x[0-9a-fA-F]{40}$/.test(raw) ? (raw.toLowerCase() as `0x${string}`) : null;
}
