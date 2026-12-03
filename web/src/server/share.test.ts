import { inflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { publicRoomOf, type AnglerProgress, type OnchainRoom, type RoomFish } from '../game/room';
import { createShareHandler } from './share';
import { SHARE_H, SHARE_W, shareImage } from './shareImage';

const ORIGIN = 'https://fishing.example';
const me = '0x00000000000000000000000000000000000000a1' as const;
const fish = (id: number, speciesId: number, weight: number): RoomFish => ({ id: String(id), speciesId, weight, quality: 3, locationId: 1, caughtAt: 1_700_000_000 + id, value: 5 });

/** The share pages over a chain in memory: one angler with three fish, whose room the test writes. */
function setup() {
  const held: RoomFish[] = [fish(1, 0, 300), fish(2, 9, 8_200), fish(3, 32, 4_100)];
  const progress: AnglerProgress = { species: 3, legends: 1, best: { speciesId: 9, weight: 8_200 }, bests: { 0: 300, 9: 8_200, 32: 4_100 } };
  const state = { down: false };
  const rooms = new Map<string, OnchainRoom>();
  /** The angler's room onchain: these fish saved, published or not. */
  const save = (ids: string[], published: boolean): void => void rooms.set(me, { published, design: 'wood', updatedAt: 1_800_000_000, saved: ids, held: ids });
  const handler = createShareHandler(async (address) => {
    if (state.down) throw new Error('down');
    const room = rooms.get(address);
    return room ? publicRoomOf(address, room, address === me ? held : [], progress) : null;
  });
  const page = async (address: string): Promise<string> => (await handler(new Request(`${ORIGIN}/api/share?address=${address}`))).text();
  const image = (address: string): Promise<Response> => handler(new Request(`${ORIGIN}/api/share?image=1&address=${address}`));
  return { save, handler, page, image, state };
}

/** Width, height and the decoded pixels of a PNG made by shareImage. */
function decode(bytes: Uint8Array): { w: number; h: number; rows: Uint8Array } {
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const w = view.getUint32(16);
  const h = view.getUint32(20);
  const idat = view.getUint32(33);
  expect(String.fromCharCode(...bytes.subarray(37, 41))).toBe('IDAT');
  return { w, h, rows: inflateSync(bytes.subarray(41, 41 + idat)) };
}

describe('the share page of a Trophy Room', () => {
  it('describes a published room to a crawler and sends a person on to it', async () => {
    const { save, page } = setup();
    save(['1', '2', '3'], true);
    const html = await page(me);
    expect(html).toContain('<title>0x0000…00a1&#39;s Trophy Room · Onchain Fishing</title>');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('3 trophies · 3 species');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toMatch(new RegExp(`property="og:image" content="${ORIGIN}/api/share\\?image=1&#38;address=${me}`));
    expect(html).toContain(`url=${ORIGIN}/#/angler/${me}`);
    expect(html).toContain(`location.replace("${ORIGIN}/#/angler/${me}")`);
  });

  it('tells nothing about a room that is not published', async () => {
    const { save, page } = setup();
    save(['1', '2', '3'], false);
    const html = await page(me);
    expect(html).toContain('<title>Trophy Room · Onchain Fishing</title>');
    expect(html).not.toMatch(/0x0000…00a1|trophies ·|rarest/);
    // the link still leads to the room's own page, which says it is not published
    expect(html).toContain(`url=${ORIGIN}/#/angler/${me}`);
  });

  it('is the game’s own page for an address that is not one, and when the chain cannot be read', async () => {
    const { save, page, state } = setup();
    const bad = await page('"><script>alert(1)</script>');
    expect(bad).not.toContain('<script>alert');
    expect(bad).toContain(`url=${ORIGIN}/"`);
    save(['1'], true);
    state.down = true;
    expect(await page(me)).toContain('<title>Trophy Room · Onchain Fishing</title>');
  });
});

describe('the preview picture', () => {
  it('is a 1200×630 PNG that shows the room’s fish', async () => {
    const { save, image } = setup();
    save(['1', '2', '3'], true);
    const res = await image(me);
    expect(res.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await res.arrayBuffer());
    const { w, h, rows } = decode(bytes);
    expect([w, h]).toEqual([SHARE_W, SHARE_H]);
    expect(rows.length).toBe((SHARE_W * 3 + 1) * SHARE_H);
    expect(bytes.length).toBeLessThan(60_000);
    if (process.env.SHARE_IMAGE_OUT) writeFileSync(process.env.SHARE_IMAGE_OUT, bytes);
  });

  it('is the game’s own picture on a host without the Trophy Rooms contract', async () => {
    const res = await createShareHandler(null)(new Request(`${ORIGIN}/api/share?image=1&address=${me}`));
    expect(Buffer.from(new Uint8Array(await res.arrayBuffer())).equals(Buffer.from(shareImage({ design: 'wood', fish: [], trophies: 0, species: 0 })))).toBe(true);
  });

  it('is the same generic picture for an unpublished room as for no room', async () => {
    const { save, image } = setup();
    save(['1', '2', '3'], false);
    const hidden = new Uint8Array(await (await image(me)).arrayBuffer());
    const nobody = new Uint8Array(await (await image('0x00000000000000000000000000000000000000b2')).arrayBuffer());
    expect(Buffer.from(hidden).equals(Buffer.from(nobody))).toBe(true);
    expect(Buffer.from(hidden).equals(Buffer.from(shareImage({ design: 'wood', fish: [], trophies: 0, species: 0 })))).toBe(true);
  });
});
