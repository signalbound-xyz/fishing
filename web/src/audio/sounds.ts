/**
 * The sounds the game has (public/sfx/, made by scripts/make-sfx.mjs). `dur` is the length the file was made
 * with, `gain` its place in the mix, `gap` the least time in milliseconds between two plays of it: the same cue
 * asked for twice in a row is one cue.
 */
export const SOUNDS = {
  cast: { dur: 1.15, gain: 0.7, gap: 500 },
  splash: { dur: 0.62, gain: 0.6, gap: 250 },
  bite: { dur: 0.95, gain: 0.95, gap: 600 },
  hook: { dur: 0.6, gain: 0.75, gap: 400 },
  reel: { dur: 0.7, gain: 0.3, gap: 0 },
  strain: { dur: 0.56, gain: 0.5, gap: 900 },
  tension: { dur: 0.46, gain: 0.5, gap: 1000 },
  lineSnap: { dur: 1.0, gain: 1, gap: 1500 },
  fishEscape: { dur: 1.1, gain: 0.95, gap: 1500 },
  slip: { dur: 0.6, gain: 0.6, gap: 800 },
  catch: { dur: 1.3, gain: 0.85, gap: 1500 },
  legendaryCatch: { dur: 2.0, gain: 0.9, gap: 2500 },
  seasonWin: { dur: 2.4, gain: 0.9, gap: 4000 },
  ambience: { dur: 10, gain: 0.22, gap: 0 },
  bird: { dur: 1.3, gain: 0.16, gap: 2000 },
  cricket: { dur: 1.1, gain: 0.12, gap: 1500 },
} as const satisfies Record<string, { dur: number; gain: number; gap: number }>;

export type SoundName = keyof typeof SOUNDS;

/** Fetched as soon as the player has touched the page: a cast must not wait for its sound. The rest come when asked for. */
export const CORE: SoundName[] = ['cast', 'splash', 'bite', 'hook', 'reel', 'strain', 'tension', 'lineSnap', 'fishEscape', 'slip', 'catch', 'legendaryCatch'];

export const fileOf = (name: SoundName): string => `${name}.m4a`;
