/**
 * The preview picture of a published Trophy Room: 1200×630, the size the social networks ask for. Drawn from the
 * same pixels as the fish on the page (game/fishPixels.ts) and a five-row pixel alphabet, and written out as a PNG
 * with nothing but the platform's own compression: no image library, no fonts, no browser.
 */
import { deflateSync } from 'node:zlib';
import { SPECIES } from '../game/content';
import { FISH_H, FISH_W, fishPixels } from '../game/fishPixels';
import type { RoomDesign } from '../game/room';

export const SHARE_W = 1200;
export const SHARE_H = 630;

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

class Canvas {
  readonly data: Uint8Array;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.data = new Uint8Array(w * h * 3);
  }
  rect(x: number, y: number, w: number, h: number, c: Rgb): void {
    const x1 = Math.max(0, x);
    const y1 = Math.max(0, y);
    const x2 = Math.min(this.w, x + w);
    const y2 = Math.min(this.h, y + h);
    for (let yy = y1; yy < y2; yy++) {
      let i = (yy * this.w + x1) * 3;
      for (let xx = x1; xx < x2; xx++) {
        this.data[i++] = c[0];
        this.data[i++] = c[1];
        this.data[i++] = c[2];
      }
    }
  }
}

// ------------------------------------------------------------------ a 3×5 alphabet

const GLYPHS: Record<string, string> = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
  G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '111101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101111011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111',
  0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001',
  5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001110',
  '.': '000000000000010', '-': '000000111000000', ' ': '000000000000000',
};

const textWidth = (s: string, scale: number): number => (s.length ? s.length * 4 * scale - scale : 0);

function text(c: Canvas, s: string, x: number, y: number, scale: number, color: Rgb): void {
  let at = x;
  for (const ch of s.toUpperCase()) {
    const g = GLYPHS[ch] ?? GLYPHS[' '];
    for (let i = 0; i < 15; i++) if (g[i] === '1') c.rect(at + (i % 3) * scale, y + Math.floor(i / 3) * scale, scale, scale, color);
    at += 4 * scale;
  }
}

const centered = (c: Canvas, s: string, y: number, scale: number, color: Rgb): void => text(c, s, Math.round((c.w - textWidth(s, scale)) / 2), y, scale, color);

// ------------------------------------------------------------------ the picture

interface Look {
  wall: string;
  seam: string;
  title: string;
  ink: string;
  frame: [hi: string, mid: string, lo: string];
  mat: string;
}

const LOOKS: Record<RoomDesign, Look> = {
  wood: { wall: '#3b2c20', seam: '#2a1f17', title: '#f0e2c4', ink: '#c9b594', frame: ['#a57c52', '#7b593b', '#4a3523'], mat: '#1c1814' },
  master: { wall: '#1f2f2a', seam: '#15211d', title: '#f1d98c', ink: '#b7c7b2', frame: ['#e2c26a', '#a8873a', '#5c4a1f'], mat: '#111a17' },
  legend: { wall: '#171a33', seam: '#0e1022', title: '#ffe9a6', ink: '#c3c6e8', frame: ['#fff0b8', '#d9ac3f', '#7a5a16'], mat: '#0b0c1a' },
};

const RARITY: string[] = ['#93a0b0', '#86b872', '#6fa3d8', '#ab8ad0', '#dbb565', '#e98397'];

export interface ShareCard {
  /** "0x1234…abcd", or nothing for the picture of the game itself. */
  owner?: string;
  design: RoomDesign;
  /** Species ids of the fish to hang, the best first; at most five are drawn. */
  fish: number[];
  trophies: number;
  species: number;
}

function hang(c: Canvas, look: Look, speciesId: number, x: number, y: number, scale: number): void {
  const w = FISH_W * scale + 40;
  const h = FISH_H * scale + 40;
  const rarity = SPECIES[speciesId]?.rarity ?? 0;
  const [hi, mid, lo] = rarity >= 4 ? [RARITY[rarity], look.frame[1], look.frame[2]] : look.frame;
  c.rect(x + 6, y + 6, w, h, rgb(look.seam)); // the shadow on the wall
  c.rect(x, y, w, h, rgb(lo));
  c.rect(x + 4, y + 4, w - 8, h - 8, rgb(mid));
  c.rect(x + 12, y + 12, w - 24, h - 24, rgb(hi));
  c.rect(x + 16, y + 16, w - 32, h - 32, rgb(look.mat));
  for (const [k, col] of fishPixels(speciesId)) {
    const [px, py] = k.split(',').map(Number);
    c.rect(x + 20 + px * scale, y + 20 + py * scale, scale, scale, rgb(col));
  }
  c.rect(x + 20, y + h - 14, w - 40, 4, rgb(RARITY[rarity] ?? RARITY[0])); // the plate, in the rarity's colour
}

/** The pixels of the card, three bytes each. */
export function drawShareCard(card: ShareCard): Canvas {
  const look = LOOKS[card.design] ?? LOOKS.wood;
  const c = new Canvas(SHARE_W, SHARE_H);
  c.rect(0, 0, SHARE_W, SHARE_H, rgb(look.wall));
  for (let y = 90; y < SHARE_H; y += 90) c.rect(0, y, SHARE_W, 6, rgb(look.seam)); // planks
  c.rect(0, 0, SHARE_W, 12, rgb(look.frame[1]));
  c.rect(0, SHARE_H - 12, SHARE_W, 12, rgb(look.frame[1]));

  centered(c, 'Trophy Room', 54, 14, rgb(look.title));
  if (card.owner) centered(c, card.owner.replace('…', '...'), 146, 7, rgb(look.ink));

  const shown = card.fish.slice(0, 5);
  if (shown.length) {
    const scale = shown.length <= 3 ? 9 : 6;
    const fw = FISH_W * scale + 40;
    const gap = 28;
    const total = shown.length * fw + (shown.length - 1) * gap;
    const top = 218 + (shown.length <= 3 ? 0 : 36);
    shown.forEach((id, i) => hang(c, look, id, Math.round((SHARE_W - total) / 2) + i * (fw + gap), top, scale));
  } else centered(c, 'Onchain pixel fishing', 300, 8, rgb(look.ink));

  const count = card.owner ? `${card.trophies} ${card.trophies === 1 ? 'trophy' : 'trophies'} - ${card.species} species` : 'Catch. Keep. Show.';
  centered(c, count, 490, 8, rgb(look.title));
  centered(c, 'Onchain Fishing', 562, 6, rgb(look.ink));
  return c;
}

// ------------------------------------------------------------------ PNG

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** An 8-bit RGB PNG of the canvas. */
export function png(c: { w: number; h: number; data: Uint8Array }): Uint8Array<ArrayBuffer> {
  const head = new Uint8Array(13);
  const hv = new DataView(head.buffer);
  hv.setUint32(0, c.w);
  hv.setUint32(4, c.h);
  head.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB, deflate, no filter set, not interlaced
  const raw = new Uint8Array((c.w * 3 + 1) * c.h);
  for (let y = 0; y < c.h; y++) raw.set(c.data.subarray(y * c.w * 3, (y + 1) * c.w * 3), y * (c.w * 3 + 1) + 1);
  const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', head), chunk('IDAT', new Uint8Array(deflateSync(raw))), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(new ArrayBuffer(parts.reduce((n, p) => n + p.length, 0)));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export const shareImage = (card: ShareCard): Uint8Array<ArrayBuffer> => png(drawShareCard(card));
