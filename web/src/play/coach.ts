/**
 * First-time hints: a short line at the moment it is useful, for somebody who has not fished here before.
 *
 *   water, tackle, cast   beside the controls, one at a time, before the first casts
 *   hook                  over the water, while the float is out
 *   reel                  in the reel panel, in place of its rule, during the fight (the panel fills a phone's scene)
 *
 * A hint goes away for good when the player says "Got it", when what it explains has been done, or after it was
 * shown a couple of times; "Skip tips" switches all of them off. An angler with a few fish landed gets none, on any
 * device: that is read from the game's own count of catches, not from this browser.
 *
 * What is remembered is a convenience kept in this browser. It is not progress, and nothing in the game depends
 * on it.
 */
export type CoachStep = 'water' | 'tackle' | 'cast' | 'hook' | 'reel';

export interface CoachMemory {
  /** The player switched the hints off. */
  off: boolean;
  /** How many times each hint has been retired or shown out. */
  seen: Partial<Record<CoachStep, number>>;
}

/** Landed fish after which nobody is a first-timer. */
export const EXPERIENCED = 3;

/** How many times a hint is shown before it stops by itself. The ones beside the controls stay until dismissed or done. */
export const SHOWS: Record<CoachStep, number> = { water: 1, tackle: 1, cast: 1, hook: 2, reel: 2 };

export const TIPS: Record<CoachStep, { title: string; text: string }> = {
  water: { title: 'Choose a water', text: 'Each water has its own fish and its own energy cost. Village Pond is calm and open to everyone: a good first spot.' },
  tackle: { title: 'Check your rod and lure', text: 'The rod widens the safe zone while you reel; a lure makes fish bite more often. The free Willow Rod is enough for a first fish.' },
  cast: { title: 'Cast your line', text: 'Press Cast and watch the float. A cast costs energy, and energy comes back by itself.' },
  hook: { title: 'Press Hook! when the float dips', text: 'Be quick: a fish that is not hooked in time lets go.' },
  reel: { title: 'Hold to reel, let go to ease off', text: 'Keep the needle in the green. At the end of the red the line snaps; a slack line lets the fish go. One try: lose it and that fish is gone.' },
};

const ORDER: CoachStep[] = ['water', 'tackle', 'cast'];

export type CoachMoment = 'idle' | 'float' | 'fight' | 'other';

export const freshMemory = (): CoachMemory => ({ off: false, seen: {} });

const done = (m: CoachMemory, step: CoachStep): boolean => (m.seen[step] ?? 0) >= SHOWS[step];

/** The hint for this moment, or none. `catches` is the game's own count of the fish the player has landed. */
export function tipFor(m: CoachMemory, moment: CoachMoment, catches: number): CoachStep | null {
  if (m.off || catches >= EXPERIENCED) return null;
  if (moment === 'idle') return ORDER.find((s) => !done(m, s)) ?? null;
  if (moment === 'float') return done(m, 'hook') ? null : 'hook';
  if (moment === 'fight') return done(m, 'reel') ? null : 'reel';
  return null;
}

/** One showing of `step` is over. */
export function retire(m: CoachMemory, ...steps: CoachStep[]): CoachMemory {
  const seen = { ...m.seen };
  for (const s of steps) seen[s] = (seen[s] ?? 0) + 1;
  return { ...m, seen };
}

/** What a stored value is worth: anything that is not a memory is a fresh one. */
export function readMemory(raw: string | null): CoachMemory {
  try {
    const v: unknown = JSON.parse(raw ?? 'null');
    if (!v || typeof v !== 'object') return freshMemory();
    const o = v as { off?: unknown; seen?: unknown };
    const seen: CoachMemory['seen'] = {};
    if (o.seen && typeof o.seen === 'object') {
      for (const step of Object.keys(SHOWS) as CoachStep[]) {
        const n = (o.seen as Record<string, unknown>)[step];
        if (typeof n === 'number' && Number.isFinite(n) && n > 0) seen[step] = Math.floor(n);
      }
    }
    return { off: o.off === true, seen };
  } catch {
    return freshMemory();
  }
}

// ------------------------------------------------------------------ this browser's memory

const KEY = 'onchain-fishing:coach';
let memory: CoachMemory | null = null;

export function coachMemory(): CoachMemory {
  if (memory) return memory;
  try {
    memory = readMemory(localStorage.getItem(KEY));
  } catch {
    memory = freshMemory();
  }
  return memory;
}

function keep(next: CoachMemory): void {
  memory = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage is blocked: the hints come back next time, nothing else is lost */
  }
}

/** Retires hints that were acted on or dismissed. Returns whether anything changed. */
export function retireTips(...steps: CoachStep[]): boolean {
  const m = coachMemory();
  const live = steps.filter((s) => !done(m, s));
  if (live.length === 0) return false;
  keep(retire(m, ...live));
  return true;
}

export function skipTips(): void {
  keep({ ...coachMemory(), off: true });
}

/** For render signatures. */
export const coachSig = (): unknown => coachMemory();
