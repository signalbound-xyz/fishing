/**
 * Which sound goes with which moment. The moments are the game's own: the scene's phases (scene.ts, set by the
 * game when a cast really starts, a fish really bites, a catch is really settled), the fight's needle, a hunt
 * that is really won. Nothing here is on a timer of its own, so a sound cannot drift from what it belongs to.
 */
import type { SceneCue } from '../scene';
import type { GameAudio } from './engine';

/**
 * The sounds of the water scene. `gain` quietens a scene that is only a demonstration; `when` lets it stay silent
 * (the front page, once it has been scrolled away).
 */
export function sceneSounds(audio: GameAudio, gain = 1, when: () => boolean = () => true): (cue: SceneCue) => void {
  return (cue) => {
    if (!when()) return;
    switch (cue.to) {
      case 'casting':
        return void audio.play('cast', { gain });
      // the float touches the water
      case 'landed':
        return void audio.play('splash', { gain });
      case 'bite':
        return void audio.play('bite', { gain });
      case 'reeling':
        // the hook is set once; a fight that is already on is not hooked again
        if (cue.from !== 'reeling') audio.play('hook', { gain });
        return;
      case 'caught':
        return void audio.play(cue.how === 'rare' ? 'legendaryCatch' : 'catch', { gain });
      case 'missed':
        // a line that snapped and a line that went slack are two different losses; anything else is a fish that let go
        return void audio.play(cue.how === 'snapped' ? 'lineSnap' : cue.how === 'slack' ? 'fishEscape' : 'slip', { gain });
    }
  };
}

export interface ReelMoment {
  /** The player is reeling in. */
  holding: boolean;
  /** Line tension, 0 (limp) … 1 (the line parts). */
  tension: number;
  /** The needle is in the red. */
  danger: boolean;
  /** The fish is pulling hard right now. */
  surge: boolean;
}

/**
 * The sound of the fight. It is told where the fight stands as often as the screen is drawn and decides for
 * itself what is worth a sound: the reel turns while the player reels, the rod creaks when the fish surges, the
 * line sings when the needle enters the red and again every second or so it stays there. It never tells the
 * fight anything.
 */
export function reelSounds(audio: GameAudio, now: () => number): { update(m: ReelMoment): void; stop(): void } {
  let surging = false;
  let inDanger = false;
  let warnedAt = -Infinity;
  return {
    update(m) {
      // a tighter line turns the reel slower and louder
      if (m.holding) audio.loop('reel', 0.6 + 0.4 * m.tension, 1.12 - 0.3 * m.tension);
      else audio.stopLoop('reel');
      if (m.surge && !surging) audio.play('strain', { gain: 0.7 + 0.3 * m.tension });
      surging = m.surge;
      const t = now();
      if (m.danger && (!inDanger || t - warnedAt >= 1100)) {
        if (audio.play('tension')) warnedAt = t;
        else if (!inDanger) warnedAt = t;
      }
      inDanger = m.danger;
    },
    stop() {
      audio.stopLoop('reel');
      surging = false;
      inDanger = false;
      warnedAt = -Infinity;
    },
  };
}

/**
 * The water around the pond: a quiet loop, and now and then a bird (a cricket at night). Only while the player
 * asked for it, is at the pond, and can hear it.
 */
export function ambience(audio: GameAudio, o: { enabled: () => boolean; night: () => boolean; random: () => number; later: (f: () => void, ms: number) => unknown; cancel: (id: unknown) => void }): { want(on: boolean): void; sync(): void } {
  let wanted = false;
  let timer: unknown = null;
  const call = (): void => {
    timer = null;
    if (!wanted || !o.enabled() || !audio.audible()) return;
    audio.play(o.night() ? 'cricket' : 'bird', { rate: 0.92 + o.random() * 0.2, gain: 0.6 + o.random() * 0.4, late: 2000 });
    timer = o.later(call, 7000 + o.random() * 16000);
  };
  const sync = (): void => {
    const on = wanted && o.enabled() && audio.audible();
    if (on) {
      audio.loop('ambience');
      if (timer === null) timer = o.later(call, 4000 + o.random() * 8000);
    } else {
      audio.stopLoop('ambience');
      if (timer !== null) o.cancel(timer);
      timer = null;
    }
  };
  return {
    want(on) {
      if (on === wanted) return;
      wanted = on;
      sync();
    },
    sync,
  };
}

/**
 * Which of the hunts this player has won have not been heard yet. A win is one the chain has made final; what was
 * heard is remembered, so a reload or a second visit does not play it again.
 */
export function unheardWins(won: string[], heard: string | null): string[] {
  let known: unknown = [];
  try {
    known = JSON.parse(heard ?? '[]');
  } catch {
    // a broken note: nothing counts as heard
  }
  const set = new Set(Array.isArray(known) ? known.map(String) : []);
  return won.filter((id) => !set.has(id));
}
