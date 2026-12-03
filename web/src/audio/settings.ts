/**
 * What the player chose for sound: on or off, how loud, and whether the water is heard while fishing. One
 * preference for the whole site (the game and its front page), kept in the browser.
 */
export interface SoundSettings {
  muted: boolean;
  /** 0 … 1, as the slider shows it. */
  volume: number;
  /** The quiet water and birds around the pond. Off unless asked for. */
  ambience: boolean;
}

export const DEFAULT_SOUND: SoundSettings = { muted: false, volume: 0.35, ambience: false };
export const SOUND_KEY = 'fishing.sound';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const clamp = (v: number): number => Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;

/** What a stored value says, with the defaults for anything it does not say or says badly. */
export function readSound(raw: string | null): SoundSettings {
  if (!raw) return { ...DEFAULT_SOUND };
  try {
    const v = JSON.parse(raw) as Partial<Record<keyof SoundSettings, unknown>> | null;
    if (!v || typeof v !== 'object') return { ...DEFAULT_SOUND };
    return {
      muted: typeof v.muted === 'boolean' ? v.muted : DEFAULT_SOUND.muted,
      volume: typeof v.volume === 'number' && Number.isFinite(v.volume) ? clamp(v.volume) : DEFAULT_SOUND.volume,
      ambience: typeof v.ambience === 'boolean' ? v.ambience : DEFAULT_SOUND.ambience,
    };
  } catch {
    return { ...DEFAULT_SOUND };
  }
}

/** Is anything to be heard at all with these settings. */
export const silent = (s: SoundSettings): boolean => s.muted || s.volume <= 0;

export interface SoundStore {
  get(): SoundSettings;
  setMuted(muted: boolean): void;
  /** The speaker button: off if it is on, on if it is off. Turning a silent slider on gives it its first volume back. */
  toggleMuted(): void;
  /** Moving the slider up from silence is asking for sound: it unmutes. */
  setVolume(volume: number): void;
  setAmbience(on: boolean): void;
  /** Another tab changed the stored value. */
  adopt(raw: string | null): void;
  subscribe(f: () => void): () => void;
}

/** `store` is the browser's storage, or null where there is none: the choice then holds for the visit. */
export function createSoundSettings(store: Store | null): SoundStore {
  let now = { ...DEFAULT_SOUND };
  try {
    now = readSound(store?.getItem(SOUND_KEY) ?? null);
  } catch {
    // storage refused (a private window): the defaults
  }
  const listeners = new Set<() => void>();
  const put = (next: SoundSettings): void => {
    if (next.muted === now.muted && next.volume === now.volume && next.ambience === now.ambience) return;
    now = next;
    try {
      store?.setItem(SOUND_KEY, JSON.stringify(now));
    } catch {
      // not saved; the choice still holds for this visit
    }
    listeners.forEach((f) => f());
  };
  return {
    get: () => now,
    setMuted: (muted) => put({ ...now, muted }),
    toggleMuted: () => (silent(now) ? put({ ...now, muted: false, volume: now.volume > 0 ? now.volume : DEFAULT_SOUND.volume }) : put({ ...now, muted: true })),
    setVolume: (volume) => {
      const v = clamp(volume);
      put({ ...now, volume: v, muted: v > 0 && v !== now.volume ? false : now.muted });
    },
    setAmbience: (ambience) => put({ ...now, ambience }),
    adopt: (raw) => {
      const next = readSound(raw);
      if (next.muted === now.muted && next.volume === now.volume && next.ambience === now.ambience) return;
      now = next;
      listeners.forEach((f) => f());
    },
    subscribe: (f) => {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
  };
}
