/**
 * The game's sound, wired to the browser. Import `audio` and play; see engine.ts for what it promises.
 */
import { timeOfDay } from '../daytime';
import { ambience, reelSounds, sceneSounds } from './cues';
import { createAudio, type Context } from './engine';
import { createSoundSettings, silent, SOUND_KEY } from './settings';

const storage = ((): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

export const soundSettings = createSoundSettings(storage);

export const audio = createAudio(
  {
    context: () => {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      return Ctor ? (new Ctor({ latencyHint: 'interactive' }) as unknown as Context) : null;
    },
    fetch: async (file) => {
      const res = await fetch(`${import.meta.env.BASE_URL}sfx/${file}`);
      if (!res.ok) throw new Error(`sfx ${file}: ${res.status}`);
      return res.arrayBuffer();
    },
    hidden: () => document.visibilityState !== 'visible',
    now: () => performance.now(),
  },
  soundSettings,
);

export const pondAmbience = ambience(audio, {
  enabled: () => soundSettings.get().ambience,
  night: () => timeOfDay() === 'night',
  random: Math.random,
  later: (f, ms) => window.setTimeout(f, ms),
  cancel: (id) => window.clearTimeout(id as number),
});

/** The sounds of a water scene: `scene.onCue = sceneCues()`. */
export const sceneCues = (gain = 1, when?: () => boolean): ReturnType<typeof sceneSounds> => sceneSounds(audio, gain, when);
export const reelSound = reelSounds(audio, () => performance.now());

/**
 * May this page make sound right now, before anybody has touched it. A browser says no to a first visit and yes
 * to a visitor who has already pressed something here or lets this site play. Where it cannot be asked, a sound
 * too quiet to hear is tried: a browser that refuses says so to the page and to nobody else.
 */
async function allowedNow(): Promise<boolean> {
  if (silent(soundSettings.get())) return false;
  const nav = navigator as Navigator & { getAutoplayPolicy?: (kind: string) => string; userActivation?: { hasBeenActive: boolean } };
  if (nav.userActivation?.hasBeenActive) return true;
  try {
    if (nav.getAutoplayPolicy) return nav.getAutoplayPolicy('audiocontext') === 'allowed';
    const probe = new Audio(`${import.meta.env.BASE_URL}sfx/splash.m4a`);
    probe.volume = 0.001;
    await probe.play();
    probe.pause();
    return true;
  } catch {
    return false;
  }
}

/**
 * Once, at start-up. Sound starts at once where the browser allows it, and otherwise with the visitor's first
 * press of anything (a click, a key, a tap: the gestures a browser counts; nothing a page does can stand in for
 * one). It follows the page in and out of sight, and follows the setting when another tab changes it.
 */
export function initAudio(): void {
  void allowedNow().then((ok) => ok && audio.unlock(false));
  // cheap to call again: it makes the context once, and afterwards only wakes one the browser put to sleep
  // (a phone behind its lock screen)
  for (const gesture of ['mousedown', 'pointerup', 'click', 'keydown', 'touchend']) window.addEventListener(gesture, () => audio.unlock(), { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => audio.visibility());
  window.addEventListener('storage', (e) => {
    if (e.key === SOUND_KEY) soundSettings.adopt(e.newValue);
  });
  audio.subscribe(() => pondAmbience.sync());
}
