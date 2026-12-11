/**
 * Made-up players for the catalogue. Every save is made with the game's own rules (game/actions.ts), cast by cast,
 * so that each number on screen is one the game can really produce. Stories only: the game does not import this.
 */
import { buyLure, buyRod, equipLure, equipRod, hookFish, landFish, recordEscape, rollBite, sellFish, startCast, toggleFavorite } from '../src/game/actions';
import { LOCATIONS, QUALITIES, TUNING } from '../src/game/content';
import { canEnter } from '../src/game/progress';
import { freshSave } from '../src/game/save';
import type { Quality, Rng, Save } from '../src/game/types';
import { rodById } from '../src/tackle/catalog';

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** The same numbers every time: a made-up player does not change between two looks at a story. */
function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mostly B, now and then an S: how well a fight usually goes. */
const qualityOf = (rng: Rng): Quality => QUALITIES[[0, 1, 1, 2, 2, 2, 2, 3, 3, 4][Math.floor(rng() * 10)]];

/** `casts` casts at one water, spread evenly from `from` to `to`, with whatever is on the line. */
function fish(s: Save, rng: Rng, locationId: number, casts: number, from: number, to: number): Save {
  if (!canEnter(s, LOCATIONS[locationId])) return s;
  for (let i = 0; i < casts; i++) {
    const now = Math.round(from + ((to - from) * (i + 1)) / (casts + 1));
    // a rested angler with a mended rod: the story is about the catch, not about the wait
    const rod = rodById(s.equipped.rod);
    s = { ...s, location: locationId, energy: TUNING.maxEnergy, energyAt: now, rods: rod && rod.wear > 0 && s.rods[rod.id].durability < 5 ? { ...s.rods, [rod.id]: { durability: rod.wear } } : s.rods };
    const cast = startCast(s, now);
    s = cast.save;
    if (!rollBite(cast.ticket, rng)) continue;
    const hooked = hookFish(s, cast.ticket, rng, 0);
    if (rng() < 0.12) {
      s = recordEscape(s);
      continue;
    }
    s = landFish(s, cast.ticket, hooked, qualityOf(rng), now).save;
  }
  return s;
}

/** Nobody yet: the save a first visit starts from. */
export const newcomer = (now = Date.now()): Save => freshSave(now);

/**
 * An angler of three weeks: three waters open and the rest still locked, two rods and a few lures, a keepnet with
 * common fish and a few to be proud of, a week's score and today's challenges under way.
 */
export function regular(now = Date.now()): Save {
  const rng = seeded(20261211);
  let s: Save = { ...freshSave(now - 24 * DAY), pearl: 40_000 };
  s = fish(s, rng, 0, 70, now - 24 * DAY, now - 17 * DAY);
  s = equipRod(buyRod(s, 'carbon'), 'carbon');
  s = buyLure(s, 'spoon');
  s = fish(s, rng, 1, 60, now - 17 * DAY, now - 11 * DAY);
  s = fish(s, rng, 0, 25, now - 11 * DAY, now - 9 * DAY);
  s = equipLure(buyLure(s, 'spinner'), 'spinner');
  s = fish(s, rng, 2, 55, now - 9 * DAY, now - 3 * DAY);
  s = fish(s, rng, 1, 30, now - 3 * DAY, now - 1 * DAY);
  // today: the day's challenges have something to count, and the newest fish are still fresh
  s = fish(s, rng, 0, 7, now - 5 * HOUR, now - 2 * HOUR);
  s = fish(s, rng, 1, 6, now - 40 * 60_000, now - 60_000);

  // the best five hang in the Trophy Room; of the rest only the last two dozen are still in the net
  const best = [...s.fish].sort((a, b) => b.rarity - a.rarity || b.sellPrice - a.sellPrice).slice(0, 5);
  for (const f of best) s = toggleFavorite(s, f.id);
  const keep = new Set([...best.map((f) => f.id), ...s.fish.slice(0, 22).map((f) => f.id)]);
  s = sellFish(
    s,
    s.fish.filter((f) => !keep.has(f.id) && !f.isSpecial).map((f) => f.id),
    now - 2 * DAY,
  ).save;
  s = buyLure(s, 'popper');
  return { ...s, pearl: 3_480, blend: 3, location: 1, energy: 14, energyAt: now, rods: { ...s.rods, carbon: { durability: 31 } } };
}

/** The same angler with an empty energy bar and a rod worn to nothing: what the game says when a cast is not possible. */
export function spent(now = Date.now()): Save {
  const s = regular(now);
  return { ...s, energy: 0, energyAt: now, pearl: 40, rods: { ...s.rods, carbon: { durability: 0 } } };
}
