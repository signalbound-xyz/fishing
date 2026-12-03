/**
 * The rules of a public Trophy Room that the page and the server share: the designs follow achievements the game
 * already has, and a list of saved fish changes by what was done to it.
 */
import { describe, expect, it } from 'vitest';
import { SPECIES } from './content';
import { achievements } from './progress';
import {
  DESIGN_IDS,
  LEGEND_LEGENDS,
  LEGEND_SPECIES,
  MASTER_SPECIES,
  ROOM_DESIGNS,
  applyOps,
  designFromNumber,
  designNumber,
  designsFor,
  fishIds,
  isFishId,
  parseAddress,
  publicRoomOf,
  roomRecord,
  wornDesign,
  type AnglerProgress,
  type OnchainRoom,
  type RoomFish,
  type RoomProgress,
} from './room';
import { freshSave } from './save';
import type { Save } from './types';

/** A save that has discovered these species. */
function discovered(ids: number[]): Save {
  const s = freshSave(0);
  for (const id of ids) s.dex[id] = { count: 1, best: 100 } as Save['dex'][number];
  return s;
}
const progressOf = (s: Save): RoomProgress => ({ species: Object.keys(s.dex).length, legends: SPECIES.filter((sp) => sp.rarity >= 4 && s.dex[sp.id]).length });
const done = (s: Save, id: string): boolean => achievements(s).find((a) => a.id === id)!.done;

describe('room designs', () => {
  const common = SPECIES.filter((sp) => sp.rarity < 4).map((sp) => sp.id);
  const legend = SPECIES.find((sp) => sp.rarity >= 4)!.id;

  it('are three, the plain one open to everybody', () => {
    expect(ROOM_DESIGNS.map((d) => d.id)).toEqual(['wood', 'master', 'legend']);
    expect(designsFor({ species: 0, legends: 0 })).toEqual(['wood']);
  });

  it('the Master Angler Room opens with the "10 species" achievement, not before', () => {
    const nine = discovered(common.slice(0, MASTER_SPECIES - 1));
    const ten = discovered(common.slice(0, MASTER_SPECIES));
    expect(done(nine, 'dex:10')).toBe(false);
    expect(designsFor(progressOf(nine))).toEqual(['wood']);
    expect(done(ten, 'dex:10')).toBe(true);
    expect(designsFor(progressOf(ten))).toEqual(['wood', 'master']);
  });

  it('the Legendary Room needs both "20 species" and "Legend hunter"', () => {
    const many = discovered(common.slice(0, LEGEND_SPECIES));
    expect(done(many, 'dex:20')).toBe(true);
    expect(done(many, 'legend:1')).toBe(false);
    expect(designsFor(progressOf(many))).toEqual(['wood', 'master']);

    const few = discovered([...common.slice(0, 5), legend]);
    expect(done(few, 'legend:1')).toBe(true);
    expect(designsFor(progressOf(few))).toEqual(['wood']);

    const both = discovered([...common.slice(0, LEGEND_SPECIES - 1), legend]);
    expect(done(both, 'dex:20') && done(both, 'legend:1')).toBe(true);
    expect(progressOf(both).legends).toBeGreaterThanOrEqual(LEGEND_LEGENDS);
    expect(designsFor(progressOf(both))).toEqual(['wood', 'master', 'legend']);
  });

  it('are numbered as the contract numbers them, and an unknown number is the plain room', () => {
    expect(DESIGN_IDS).toEqual(ROOM_DESIGNS.map((d) => d.id));
    expect(DESIGN_IDS.map(designNumber)).toEqual([0, 1, 2]);
    expect([0, 1, 2, 3, 255].map(designFromNumber)).toEqual(['wood', 'master', 'legend', 'wood', 'wood']);
  });

  it('a design that is not unlocked is drawn as the plain room', () => {
    expect(wornDesign('legend', { species: 12, legends: 0 })).toBe('wood');
    expect(wornDesign('master', { species: 12, legends: 0 })).toBe('master');
    expect(wornDesign('legend', { species: 20, legends: 1 })).toBe('legend');
  });
});

describe('the list of saved fish', () => {
  it('takes NFT ids only', () => {
    expect(['1', '71', '123456789012345678901234567890'].every(isFishId)).toBe(true);
    expect(['0', '01', '-1', '1.5', '1e3', ' 1', '', 'abc', '1234567890123456789012345678901'].some(isFishId)).toBe(false);
    expect(fishIds(['2', 2, '2', null, '3', 'x'])).toEqual(['2', '3']);
    expect(fishIds('2')).toEqual([]);
  });

  it('changes by what was done: added, removed, and removed wins', () => {
    expect(applyOps(['1', '2'], ['3', '2'], ['1'])).toEqual(['2', '3']);
    expect(applyOps(['1'], ['5'], ['5'])).toEqual(['1']);
    expect(applyOps([], [], ['9'])).toEqual([]);
  });
});

describe('what a visitor is told', () => {
  it('an address is 0x and forty hex digits, and is read in lower case', () => {
    expect(parseAddress('0x92b70EDC8975E9Cac4dB54C75c136465817Bb8C7')).toBe('0x92b70edc8975e9cac4db54c75c136465817bb8c7');
    for (const bad of ['', '0x123', '92b70EDC8975E9Cac4dB54C75c136465817Bb8C7', '0x92b70EDC8975E9Cac4dB54C75c136465817Bb8Cz', '0x92b70EDC8975E9Cac4dB54C75c136465817Bb8C7/../x', null, 5]) expect(parseAddress(bad)).toBeNull();
  });

  it('a record is the owner’s heaviest fish of all, or of its species', () => {
    const records = { overall: { speciesId: 35, weight: 7512 }, species: { 3: 983, 35: 7512 } };
    expect(roomRecord(records, { speciesId: 35, weight: 7512 })).toBe('overall');
    expect(roomRecord(records, { speciesId: 3, weight: 983 })).toBe('species');
    expect(roomRecord(records, { speciesId: 3, weight: 982 })).toBeNull();
    expect(roomRecord({ overall: null, species: {} }, { speciesId: 3, weight: 1 })).toBeNull();
  });
});

describe('a public room, put together from the chain', () => {
  const me = '0x00000000000000000000000000000000000000A1';
  const fish = (id: number, speciesId: number, weight: number, caughtAt = 1_700_000_000 + id): RoomFish => ({ id: String(id), speciesId, weight, quality: 2, locationId: 1, caughtAt, value: 4 });
  const keepnet = [fish(1, 0, 300), fish(2, 9, 8_200), fish(3, 4, 900), fish(4, 0, 250)];
  const progress: AnglerProgress = { species: 12, legends: 0, best: { speciesId: 9, weight: 8_200 }, bests: { 0: 300, 4: 950, 9: 8_200 } };
  const room = (over: Partial<OnchainRoom> = {}): OnchainRoom => ({ published: true, design: 'wood', updatedAt: 1_800_000_000, saved: ['1', '2'], held: ['1', '2'], ...over });

  it('is nothing at all while it is not published', () => {
    expect(publicRoomOf(me, room({ published: false }), keepnet, progress)).toBeNull();
  });

  it('shows the saved fish the account holds, newest first, and no others', () => {
    const shown = publicRoomOf(me, room({ saved: ['1', '2', '3'], held: ['1', '2', '3'] }), keepnet, progress)!;
    expect(shown.fish.map((f) => f.id)).toEqual(['3', '2', '1']);
    expect(shown.address).toBe(me.toLowerCase());
    expect(shown.updatedAt).toBe(1_800_000_000_000);
  });

  it('leaves out a saved fish that is not in the keepnet, whatever the list says', () => {
    // 9 was sold: the rooms contract says it is not held, and the game's keepnet does not have it either
    expect(publicRoomOf(me, room({ saved: ['1', '9'], held: ['1'] }), keepnet, progress)!.fish.map((f) => f.id)).toEqual(['1']);
    // and a list that claimed more than the keepnet holds shows only what is there
    expect(publicRoomOf(me, room({ saved: ['1', '9'], held: ['1', '9'] }), keepnet, progress)!.fish.map((f) => f.id)).toEqual(['1']);
    expect(publicRoomOf(me, room(), [], progress)!.fish).toEqual([]);
  });

  it('wears the chosen design only if the game says the account unlocked it', () => {
    expect(publicRoomOf(me, room({ design: 'master' }), keepnet, progress)!.design).toBe('master');
    expect(publicRoomOf(me, room({ design: 'legend' }), keepnet, progress)!.design).toBe('wood');
    expect(publicRoomOf(me, room({ design: 'legend' }), keepnet, { ...progress, species: 20, legends: 1 })!.design).toBe('legend');
  });

  it('tells the records of the species on show, from the game’s own record', () => {
    const shown = publicRoomOf(me, room({ saved: ['1', '2', '3'], held: ['1', '2', '3'] }), keepnet, progress)!;
    expect(shown.records).toEqual({ overall: { speciesId: 9, weight: 8_200 }, species: { 0: 300, 4: 950, 9: 8_200 } });
    expect(shown.fish.map((f) => roomRecord(shown.records, f))).toEqual([null, 'overall', 'species']);
  });
});
