// The game's sound effects, made from nothing: `pnpm sfx` writes them to public/sfx/.
//
// Every sound is synthesised here, deterministically (a seeded generator, no samples, no recordings), so the files
// are the project's own work and can be rebuilt bit for bit. Water is modelled the way it makes sound: a splash is
// a burst of filtered noise and a crowd of bubbles, each a short sine whose pitch rises as it dies away (the
// resonance of an air bubble, after van den Doel, "Physically based models for liquid sounds", 2005). Line and rod
// are plucked strings, clicks and stick-slip creaks; the cues for a catch are a few soft mallet notes.
//
// The synthesis is plain JavaScript; only the last step, packing to AAC, needs `afconvert` (macOS). With `--wav`
// the uncompressed files are kept as well: `node scripts/make-sfx.mjs --wav /tmp/sfx`.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SR = 44100;
const TAU = Math.PI * 2;
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/sfx');

// ------------------------------------------------------------------ tools

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const buf = (sec) => new Float32Array(Math.ceil(sec * SR));
const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = (k) => Math.max(0, Math.min(1, k));
/** From `a` to `b` along a ratio, the way pitch and cutoff are heard. */
const glide = (a, b, k) => a * Math.pow(b / a, clamp01(k));
const bell = (t, at, width) => Math.exp(-0.5 * ((t - at) / width) ** 2);
const between = (r, lo, hi) => lo + (hi - lo) * r();
const logBetween = (r, lo, hi) => lo * Math.pow(hi / lo, r());

/** A state-variable filter that can be swept every sample. */
class Filter {
  ic1 = 0;
  ic2 = 0;
  set(fc, q) {
    const g = Math.tan((Math.PI * Math.min(Math.max(fc, 20), SR * 0.45)) / SR);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
    return this;
  }
  run(v0) {
    const v3 = v0 - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    this.lp = v2;
    this.bp = v1;
    this.hp = v0 - this.k * v1 - v2;
    return this;
  }
}

/**
 * Filtered noise from `t0` for `dur` seconds. `amp(t)`, `fc(t)` take the time since `t0`; `kind` picks the output
 * of the filter. With `wrap` what runs past the end comes back in at the start (for loops).
 */
function noise(out, r, t0, dur, { amp, fc, q = 0.8, kind = 'lp', wrap = false }) {
  const f = new Filter();
  const start = Math.round(t0 * SR);
  const n = Math.round(dur * SR);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if ((i & 15) === 0) f.set(typeof fc === 'function' ? fc(t) : fc, q);
    const v = f.run(r() * 2 - 1)[kind] * amp(t);
    const at = start + i;
    if (at < out.length) out[at] += v;
    else if (wrap) out[at % out.length] += v;
  }
}

/** A sine that dies away: `tau` seconds to 1/e. `rise` bends the pitch up (per second). */
function ping(out, t0, f0, amp, tau, { rise = 0, wrap = false, attack = 0.001 } = {}) {
  const start = Math.round(t0 * SR);
  const n = Math.round(Math.min(tau * 7, 3) * SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    ph += (TAU * f0 * (1 + rise * t)) / SR;
    const v = Math.sin(ph) * amp * Math.exp(-t / tau) * Math.min(1, t / attack);
    const at = start + i;
    if (at < out.length) out[at] += v;
    else if (wrap) out[at % out.length] += v;
  }
}

/**
 * An air bubble in water: damped the way a bubble of that pitch is, its pitch rising as it nears the surface. The
 * rise is tied to the damping (`xi` of the pitch for each time constant of decay), as it is in water: without
 * that a slow bubble slides up like a whistle.
 */
function bubble(out, t0, f0, amp, { xi = 0.12, slow = 1, wrap = false } = {}) {
  const d = (0.043 * f0 + 0.0014 * Math.pow(f0, 1.5)) / slow;
  ping(out, t0, f0, amp, 1 / d, { rise: xi * d, wrap, attack: 0.0015 });
}

/**
 * Water being broken. `body` is the rush of the splash itself, `bubbles` the air it drags under, `spray` the drops
 * that fall back afterwards, `thump` the weight of what hit it.
 */
function water(out, r, t0, o) {
  const { body = 0.6, bodyDur = 0.2, from = 6000, to = 900, hiss = body * 0.35, bubbles = 40, span = 0.45, lo = 400, hi = 3000, bubbleAmp = 0.22, spray = 0, sprayTo = 1, thump = 0 } = o;
  if (body > 0) {
    noise(out, r, t0, bodyDur * 2.2, { amp: (t) => body * Math.min(1, t / 0.004) * Math.exp(-t / (bodyDur / 2.6)), fc: (t) => glide(from, to, t / bodyDur), q: 0.7 });
    // the fizz on top of it: brighter and gone sooner
    noise(out, r, t0, bodyDur * 1.4, { amp: (t) => hiss * Math.min(1, t / 0.003) * Math.exp(-t / (bodyDur / 4)), fc: (t) => glide(7000, 3500, t / bodyDur), q: 0.9, kind: 'bp' });
  }
  if (thump > 0) ping(out, t0, 105, thump, 0.045, { rise: -4, attack: 0.003 });
  for (let i = 0; i < bubbles; i++) {
    const f = logBetween(r, lo, hi);
    // most of the air goes under at once; big bubbles are louder
    bubble(out, t0 + 0.004 + span * Math.pow(r(), 1.9), f, bubbleAmp * between(r, 0.35, 1) * Math.pow(lo / f, 0.45), { xi: between(r, 0.05, 0.22) });
  }
  for (let i = 0; i < spray; i++) bubble(out, t0 + lerp(bodyDur * 0.6, sprayTo, r()), logBetween(r, 1400, 5200), between(r, 0.03, 0.1), { xi: between(r, 0.05, 0.2) });
}

/** A plucked string (Karplus-Strong) whose pitch can move while it rings: `f(t)` in Hz, `decay` seconds. */
function pluck(out, r, t0, dur, { f, amp, decay, bright = 0.5 }) {
  const max = Math.ceil(SR / 60);
  const line = new Float32Array(max);
  for (let i = 0; i < max; i++) line[i] = r() * 2 - 1;
  const start = Math.round(t0 * SR);
  const n = Math.round(dur * SR);
  let w = 0;
  let last = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const len = Math.min(max - 2, SR / f(t));
    const at = (w - len + max * 2) % max;
    const i0 = Math.floor(at);
    const x = line[i0] + (line[(i0 + 1) % max] - line[i0]) * (at - i0);
    // the loss per trip around the string sets how long it rings; the low-pass is how dull it is
    const y = (x * bright + last * (1 - bright)) * Math.pow(0.001, len / SR / decay);
    last = x;
    line[w] = y;
    w = (w + 1) % max;
    if (start + i < out.length) out[start + i] += y * amp * Math.min(1, t / 0.0008);
  }
}

/** A soft mallet note: the tine of a kalimba, a little of the octave and a short knock on top. */
function note(out, r, t0, f, amp, tau) {
  ping(out, t0, f, amp, tau, { attack: 0.002 });
  ping(out, t0, f * 2, amp * 0.2, tau * 0.45, { attack: 0.002 });
  ping(out, t0, f * 5.4, amp * 0.12, 0.028);
  noise(out, r, t0, 0.012, { amp: (t) => amp * 0.18 * Math.exp(-t / 0.003), fc: 2400, q: 1.2, kind: 'bp' });
}

/** A small room: four combs and two all-passes, mixed in quietly. Lengthens the buffer by nothing: tails are cut. */
function room(x, mix, size = 1) {
  const wet = new Float32Array(x.length);
  for (const [ms, fb] of [[29.7, 0.74], [37.1, 0.72], [41.1, 0.7], [43.7, 0.68]]) {
    const d = Math.round((ms * size * SR) / 1000);
    const line = new Float32Array(d);
    let lp = 0;
    for (let i = 0; i < x.length; i++) {
      const y = line[i % d];
      lp = y * 0.6 + lp * 0.4;
      line[i % d] = x[i] + lp * fb;
      wet[i] += y * 0.25;
    }
  }
  for (const ms of [5.0, 1.7]) {
    const d = Math.round((ms * SR) / 1000);
    const line = new Float32Array(d);
    for (let i = 0; i < wet.length; i++) {
      const y = line[i % d];
      const v = wet[i] + y * 0.5;
      line[i % d] = v;
      wet[i] = y - v * 0.5;
    }
  }
  for (let i = 0; i < x.length; i++) x[i] += wet[i] * mix;
  return x;
}

/** Brings the loudest moment to `peak`, rounds off anything above it, and closes the ends without a click. */
function master(x, peak, { loop = false, sharp = false } = {}) {
  let top = 0;
  for (const v of x) top = Math.max(top, Math.abs(v));
  const k = top > 0 ? peak / top : 1;
  for (let i = 0; i < x.length; i++) x[i] *= k;
  if (!loop) {
    const fade = Math.min(x.length, Math.round(0.012 * SR));
    for (let i = 0; i < fade; i++) x[x.length - 1 - i] *= i / fade;
    // `sharp` keeps a crack a crack: it starts at full height
    const lead = sharp ? 0 : Math.round(0.001 * SR);
    for (let i = 0; i < lead; i++) x[i] *= i / lead;
  }
  return x;
}

function wav(x) {
  const out = Buffer.alloc(44 + x.length * 2);
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + x.length * 2, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(SR, 24);
  out.writeUInt32LE(SR * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2);
  return out;
}

// ------------------------------------------------------------------ the sounds

const SOUNDS = {
  /** The rod comes round and the line runs out: the float is in the air for what follows the whip. */
  cast() {
    const r = rng(11);
    const x = buf(1.15);
    // the rod drawn back
    noise(x, r, 0, 0.3, { amp: (t) => 0.07 * bell(t, 0.17, 0.07), fc: (t) => glide(300, 700, t / 0.3), q: 1.2, kind: 'bp' });
    // the whip
    noise(x, r, 0.24, 0.42, { amp: (t) => 0.95 * bell(t, 0.19, 0.062), fc: (t) => (t < 0.19 ? glide(700, 3600, t / 0.19) : glide(3600, 1100, (t - 0.19) / 0.2)), q: 1.7, kind: 'bp' });
    noise(x, r, 0.3, 0.3, { amp: (t) => 0.3 * bell(t, 0.14, 0.05), fc: 5200, q: 0.8, kind: 'hp' });
    // the line paying out through the rings, slowing as the float drops
    let t = 0.44;
    while (t < 1.06) {
      const k = (t - 0.44) / 0.62;
      noise(x, r, t, 0.004, { amp: (u) => 0.2 * (1 - k) ** 1.6 * Math.exp(-u / 0.0012), fc: between(r, 3000, 4200), q: 2.5, kind: 'bp' });
      t += lerp(0.0068, 0.03, k ** 1.4) * between(r, 0.9, 1.1);
    }
    noise(x, r, 0.42, 0.6, { amp: (u) => 0.07 * Math.exp(-u / 0.2), fc: 2600, q: 4, kind: 'bp' });
    return master(x, 0.8);
  },

  /** The float drops in: one round plop and the drops it throws up. */
  splash() {
    const r = rng(23);
    const x = buf(0.62);
    water(x, r, 0, { body: 0.3, bodyDur: 0.11, from: 3200, to: 700, bubbles: 9, span: 0.32, lo: 1100, hi: 3400, bubbleAmp: 0.16 });
    bubble(x, 0.003, 610, 0.85, { xi: 0.3, slow: 1.5 });
    bubble(x, 0.034, 960, 0.5, { xi: 0.3, slow: 1.3 });
    bubble(x, 0.071, 1380, 0.22, { xi: 0.25 });
    return master(x, 0.78);
  },

  /** A fish takes the lure: the float is pulled under twice, in a splash. */
  bite() {
    const r = rng(37);
    const x = buf(0.95);
    water(x, r, 0, { body: 0.5, bodyDur: 0.17, from: 5200, to: 800, bubbles: 55, span: 0.42, lo: 450, hi: 3200, bubbleAmp: 0.2, spray: 10, sprayTo: 0.7, thump: 0.2 });
    // the cue: two deep gulps a moment apart, each with the knock of the float
    for (const [at, f, a] of [[0.0, 340, 1], [0.125, 405, 0.9]]) {
      bubble(x, at, f, a, { xi: 0.4, slow: 2.4 });
      ping(x, at, 1750, a * 0.3, 0.006);
    }
    return master(x, 0.86);
  },

  /** The hook is set: the rod snaps up, the line sings tight, the water stirs. */
  hook() {
    const r = rng(41);
    const x = buf(0.6);
    noise(x, r, 0, 0.16, { amp: (t) => 0.7 * bell(t, 0.058, 0.026), fc: (t) => glide(1100, 4400, t / 0.11), q: 1.6, kind: 'bp' });
    pluck(x, r, 0.045, 0.36, { f: (t) => glide(470, 640, t / 0.09), amp: 0.5, decay: 0.2, bright: 0.62 });
    water(x, r, 0.085, { body: 0.3, bodyDur: 0.12, from: 3800, to: 800, bubbles: 22, span: 0.3, lo: 500, hi: 2600, bubbleAmp: 0.18 });
    return master(x, 0.8);
  },

  /** The reel turning: a ratchet of fourteen clicks that closes on itself. */
  reel() {
    const r = rng(53);
    const x = buf(0.7);
    const clicks = 14;
    for (let i = 0; i < clicks; i++) {
      const t = (i / clicks) * 0.7 + between(r, 0.0004, 0.0024);
      const a = between(r, 0.78, 1) * (i % 2 ? 0.9 : 1);
      noise(x, r, t, 0.006, { amp: (u) => a * 0.55 * Math.exp(-u / 0.0011), fc: between(r, 2400, 2900), q: 3, kind: 'bp', wrap: true });
      ping(x, t, between(r, 1700, 1800), a * 0.26, 0.003, { wrap: true, attack: 0.0003 });
      ping(x, t, between(r, 3800, 4000), a * 0.12, 0.0015, { wrap: true, attack: 0.0003 });
      ping(x, t, 420, a * 0.1, 0.004, { wrap: true });
    }
    // the gears under the clicks
    noise(x, r, 0, 0.7, { amp: () => 0.02, fc: 900, q: 2, kind: 'bp', wrap: true });
    return master(x, 0.7, { loop: true });
  },

  /** The fish surges: rod and line creak under the load. */
  strain() {
    const r = rng(61);
    const x = buf(0.56);
    const a = new Filter().set(540, 11);
    const b = new Filter().set(1360, 9);
    let next = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      let hit = 0;
      if (t >= next) {
        // stick, slip: faster as the load comes on, and never quite even
        hit = between(r, 0.6, 1);
        next = t + (1 / (58 + 44 * bell(t, 0.22, 0.14))) * between(r, 0.82, 1.2);
      }
      const env = Math.min(1, t / 0.05) * Math.exp(-Math.max(0, t - 0.2) / 0.13);
      x[i] += (a.run(hit).bp * 0.9 + b.run(hit).bp * 0.5) * env;
    }
    noise(x, r, 0, 0.5, { amp: (t) => 0.02 * bell(t, 0.2, 0.12), fc: 2200, q: 1, kind: 'bp' });
    return master(x, 0.7);
  },

  /** The line near its limit: it sings, thin and rising. A warning, not an alarm. */
  tension() {
    const r = rng(67);
    const x = buf(0.46);
    const env = (t) => Math.min(1, t / 0.06) * Math.min(1, Math.max(0, 0.44 - t) / 0.16);
    const f = (t) => glide(1120, 1520, t / 0.42);
    noise(x, r, 0, 0.44, { amp: (t) => 5 * env(t) * (0.8 + 0.2 * Math.sin(TAU * 19 * t)), fc: f, q: 26, kind: 'bp' });
    let ph = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      ph += (TAU * f(t)) / SR;
      x[i] += Math.sin(ph) * 0.16 * env(t) * (0.8 + 0.2 * Math.sin(TAU * 19 * t));
    }
    return master(x, 0.55);
  },

  /** The line parts: a crack, the loose end whipping back, and the fish gone under. */
  lineSnap() {
    const r = rng(71);
    const x = buf(1.0);
    noise(x, r, 0, 0.07, { amp: (t) => 1.1 * Math.exp(-t / 0.008), fc: 2600, q: 0.7, kind: 'hp' });
    noise(x, r, 0, 0.1, { amp: (t) => 0.8 * Math.exp(-t / 0.017), fc: 1250, q: 1.1, kind: 'bp' });
    // what was tight goes slack: the pitch falls away
    pluck(x, r, 0.004, 0.42, { f: (t) => glide(980, 170, t / 0.24), amp: 0.55, decay: 0.24, bright: 0.7 });
    noise(x, r, 0.01, 0.2, { amp: (t) => 0.28 * bell(t, 0.07, 0.04), fc: (t) => glide(3400, 800, t / 0.16), q: 1.5, kind: 'bp' });
    water(x, r, 0.23, { body: 0.42, bodyDur: 0.22, from: 4200, to: 600, bubbles: 48, span: 0.55, lo: 280, hi: 2000, bubbleAmp: 0.24, spray: 6, sprayTo: 0.6, thump: 0.3 });
    return master(x, 0.92, { sharp: true });
  },

  /** The line went slack and the fish is off: a heave under water and the slap of its tail. */
  fishEscape() {
    const r = rng(79);
    const x = buf(1.1);
    noise(x, r, 0, 0.6, { amp: (t) => 1.6 * Math.min(1, t / 0.09) * Math.exp(-Math.max(0, t - 0.09) / 0.16), fc: (t) => (t < 0.14 ? glide(200, 540, t / 0.14) : glide(540, 240, (t - 0.14) / 0.3)), q: 1.1 });
    ping(x, 0.02, 68, 0.5, 0.11, { rise: -1.8, attack: 0.03 });
    const deep = rng(83);
    for (let i = 0; i < 46; i++) bubble(x, 0.04 + 0.56 * Math.pow(deep(), 1.5), logBetween(deep, 170, 900), between(deep, 0.12, 0.34), { xi: between(deep, 0.1, 0.3), slow: 1.6 });
    water(x, r, 0.17, { body: 0.75, bodyDur: 0.26, from: 6200, to: 850, bubbles: 80, span: 0.6, lo: 380, hi: 3400, bubbleAmp: 0.2, spray: 16, sprayTo: 0.85, thump: 0.35 });
    return master(x, 0.9);
  },

  /** Nothing dramatic: the fish lets go of the lure and turns away. */
  slip() {
    const r = rng(89);
    const x = buf(0.6);
    noise(x, r, 0, 0.4, { amp: (t) => 0.8 * Math.min(1, t / 0.05) * Math.exp(-Math.max(0, t - 0.05) / 0.1), fc: (t) => glide(280, 720, t / 0.25), q: 1 });
    const b = rng(97);
    for (let i = 0; i < 14; i++) bubble(x, 0.03 + 0.36 * Math.pow(b(), 1.4), logBetween(b, 340, 1600), between(b, 0.1, 0.3), { xi: between(b, 0.1, 0.3), slow: 1.3 });
    water(x, r, 0.06, { body: 0.22, bodyDur: 0.1, from: 3000, to: 700, bubbles: 0 });
    return master(x, 0.62);
  },

  /** A fish lifted out: the water it brings with it, and three rising notes. */
  catch() {
    const r = rng(101);
    const x = buf(1.3);
    water(x, r, 0, { body: 0.8, bodyDur: 0.3, from: 7000, to: 1000, bubbles: 110, span: 0.7, lo: 350, hi: 4000, bubbleAmp: 0.2, spray: 34, sprayTo: 1.15, thump: 0.32 });
    const cue = buf(1.3);
    for (const [at, f, a, tau] of [[0.16, 783.99, 0.3, 0.2], [0.27, 987.77, 0.3, 0.2], [0.38, 1174.66, 0.34, 0.3]]) note(cue, r, at, f, a, tau);
    room(cue, 0.5);
    for (let i = 0; i < x.length; i++) x[i] += cue[i];
    return master(x, 0.88);
  },

  /** A Legendary or Mythic fish, or the bottle: a heavier splash, four notes that open out, and a glint over them. */
  legendaryCatch() {
    const r = rng(109);
    const x = buf(2.0);
    water(x, r, 0, { body: 0.9, bodyDur: 0.38, from: 7500, to: 900, bubbles: 150, span: 0.9, lo: 300, hi: 4200, bubbleAmp: 0.2, spray: 54, sprayTo: 1.6, thump: 0.42 });
    const cue = buf(2.0);
    for (const [at, f, a, tau] of [[0.18, 587.33, 0.3, 0.26], [0.3, 880, 0.3, 0.26], [0.42, 1174.66, 0.32, 0.3], [0.56, 1479.98, 0.36, 0.52]]) note(cue, r, at, f, a, tau);
    // the octave under the last note, swelling in
    for (const f of [293.66, 440]) {
      let ph = 0;
      for (let i = 0; i < cue.length; i++) {
        const t = i / SR;
        ph += (TAU * f) / SR;
        cue[i] += Math.sin(ph) * 0.05 * clamp01((t - 0.4) / 0.35) * Math.exp(-Math.max(0, t - 0.9) / 0.4);
      }
    }
    const g = rng(113);
    for (let i = 0; i < 12; i++) ping(cue, between(g, 0.6, 1.45), logBetween(g, 2900, 6800), between(g, 0.02, 0.05), between(g, 0.07, 0.2));
    room(cue, 0.6, 1.25);
    for (let i = 0; i < x.length; i++) x[i] += cue[i];
    return master(x, 0.9);
  },

  /** The season's hunt is won: no water at all, so it is taken for nothing else. Four notes up and a chord. */
  seasonWin() {
    const r = rng(127);
    const x = buf(2.4);
    for (const [at, f, a, tau] of [[0.0, 783.99, 0.3, 0.2], [0.12, 1046.5, 0.3, 0.2], [0.24, 1318.51, 0.3, 0.22], [0.38, 1567.98, 0.34, 0.3]]) {
      note(x, r, at, f, a, tau);
      ping(x, at, f * 3, a * 0.07, tau * 0.5);
    }
    for (const [f, a] of [[523.25, 0.24], [659.25, 0.2], [783.99, 0.2], [1046.5, 0.24], [2093, 0.06]]) note(x, r, 0.58, f, a, 0.75);
    for (const f of [130.81, 261.63]) {
      let ph = 0;
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        ph += (TAU * f) / SR;
        x[i] += Math.sin(ph) * 0.07 * clamp01((t - 0.5) / 0.2) * Math.exp(-Math.max(0, t - 0.9) / 0.5);
      }
    }
    const g = rng(131);
    for (let i = 0; i < 16; i++) ping(x, between(g, 0.62, 1.7), logBetween(g, 3100, 7200), between(g, 0.02, 0.05), between(g, 0.08, 0.22));
    room(x, 0.65, 1.3);
    return master(x, 0.86);
  },

  /** Still water against the pier, ten seconds that close on themselves. Everything in it turns a whole number of times. */
  ambience() {
    const r = rng(137);
    const len = 10;
    const x = buf(len);
    const swell = (t) => Math.max(0.06, 0.42 + 0.26 * Math.sin((TAU * 3 * t) / len + 1) + 0.2 * Math.sin((TAU * 4 * t) / len + 2.3) + 0.12 * Math.sin((TAU * 7 * t) / len + 0.4));
    // run the filter in before the start so the join is not heard
    const f = new Filter().set(600, 0.7);
    let pink = 0;
    for (let i = -SR; i < x.length; i++) {
      const t = ((i + x.length) % x.length) / SR;
      if ((i & 31) === 0) f.set(380 + 620 * swell(t), 0.7);
      pink = pink * 0.985 + (r() * 2 - 1) * 0.12;
      const v = f.run(pink).lp * swell(t) ** 2;
      if (i >= 0) x[i] = v;
    }
    const b = rng(139);
    for (let i = 0; i < 34; i++) bubble(x, between(b, 0, len), logBetween(b, 650, 2600), between(b, 0.004, 0.014), { xi: between(b, 0.1, 0.3), wrap: true });
    return master(x, 0.5, { loop: true });
  },

  /** A small bird some way off: one call, then two. */
  bird() {
    const x = buf(1.3);
    const chirp = (t0, f1, f2, f3, dur, amp) => {
      let ph = 0;
      const n = Math.round(dur * SR);
      for (let i = 0; i < n; i++) {
        const k = i / n;
        const f = (k < 0.45 ? glide(f1, f2, k / 0.45) : glide(f2, f3, (k - 0.45) / 0.55)) * (1 + 0.012 * Math.sin(TAU * 38 * (i / SR)));
        ph += (TAU * f) / SR;
        const env = Math.sin(Math.PI * k) ** 1.5;
        x[Math.round(t0 * SR) + i] += (Math.sin(ph) + 0.18 * Math.sin(2 * ph)) * amp * env;
      }
    };
    chirp(0.02, 3100, 4500, 3700, 0.1, 0.5);
    chirp(0.36, 3300, 4700, 3900, 0.085, 0.45);
    chirp(0.5, 3500, 4900, 3600, 0.11, 0.5);
    room(x, 0.9, 1.6);
    return master(x, 0.5);
  },

  /** A cricket in the reeds: three chirps of three strokes each. */
  cricket() {
    const x = buf(1.1);
    for (const [t0, a] of [[0.02, 0.8], [0.36, 1], [0.7, 0.85]]) {
      for (let s = 0; s < 3; s++) {
        const start = Math.round((t0 + s * 0.029) * SR);
        const n = Math.round(0.019 * SR);
        for (let i = 0; i < n; i++) x[start + i] += Math.sin((TAU * 4650 * i) / SR) * a * 0.5 * Math.sin((Math.PI * i) / n) ** 2 * (0.7 + 0.3 * Math.sin((TAU * 2100 * i) / SR));
      }
    }
    room(x, 0.5, 1.2);
    return master(x, 0.4);
  },
};

// ------------------------------------------------------------------ writing them out

const keep = process.argv.includes('--wav') ? resolve(process.argv[process.argv.indexOf('--wav') + 1] ?? 'sfx-wav') : null;
const work = keep ?? mkdtempSync(join(tmpdir(), 'sfx-'));
mkdirSync(work, { recursive: true });
mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--wav');
for (const [name, make] of Object.entries(SOUNDS)) {
  if (only.length && !only.includes(name)) continue;
  const x = make();
  let peak = 0;
  let sum = 0;
  for (const v of x) {
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
  }
  const file = join(work, `${name}.wav`);
  writeFileSync(file, wav(x));
  // AAC in an MPEG-4 file: every current browser decodes it, and a second of it is about ten kilobytes
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', name === 'ambience' ? '64000' : '96000', file, join(OUT, `${name}.m4a`)]);
  console.log(`${name.padEnd(15)} ${(x.length / SR).toFixed(2)} s  peak ${peak.toFixed(2)}  rms ${(20 * Math.log10(Math.sqrt(sum / x.length))).toFixed(1)} dB`);
}
if (!keep) rmSync(work, { recursive: true, force: true });
