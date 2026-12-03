/**
 * The sound of the game: named effects played through one Web Audio context.
 *
 * Presentation only. Nothing here is awaited by the game and nothing here can stop it: every call returns at once,
 * and where there is no sound (no Web Audio, a blocked context, a file that did not load) the calls do nothing.
 *
 * A browser lets a page make sound only after its visitor has touched it. So the context is not made at load: it
 * is made by `unlock()`, which is called from inside a click or a key press, and until then every `play` is
 * dropped (not queued: a sound belongs to its moment).
 */
import type { SoundSettings, SoundStore } from './settings';
import { silent } from './settings';
import { CORE, SOUNDS, fileOf, type SoundName } from './sounds';

// The few things of Web Audio that are used, so a test can stand in for them.
export interface Param {
  value: number;
  setTargetAtTime(value: number, at: number, timeConstant: number): unknown;
}
export interface Node {
  connect(to: unknown): unknown;
  disconnect(): void;
}
export interface GainNode extends Node {
  gain: Param;
}
export interface SourceNode extends Node {
  buffer: unknown;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  playbackRate: Param;
  onended: (() => void) | null;
  start(when?: number, offset?: number, duration?: number): void;
  stop(when?: number): void;
}
export interface Decoded {
  duration: number;
}
export interface Context {
  state: string;
  currentTime: number;
  destination: unknown;
  createGain(): GainNode;
  createBufferSource(): SourceNode;
  decodeAudioData(data: ArrayBuffer): Promise<Decoded>;
  resume(): Promise<void>;
  suspend(): Promise<void>;
}

export interface AudioHost {
  /** Makes the context: called once, from inside a gesture. Null, or a throw, means there is no sound here. */
  context(): Context | null;
  /** The bytes of a file in public/sfx/. */
  fetch(file: string): Promise<ArrayBuffer>;
  /** Is the page out of sight (another tab, a locked phone). */
  hidden(): boolean;
  /** Milliseconds, for telling two plays of a sound apart. */
  now(): number;
}

export interface PlayOptions {
  /** On top of the sound's own place in the mix. */
  gain?: number;
  rate?: number;
  /** A sound whose file is still on its way may start this many milliseconds late; later than that it is dropped. */
  late?: number;
}

export interface GameAudio {
  /**
   * Call from inside a user's gesture. Makes the context the first time, wakes it afterwards. With `gesture`
   * false it is an attempt outside one (at load, where the browser may already allow this site to play): the
   * context is used only if the browser really starts it.
   */
  unlock(gesture?: boolean): void;
  /** Has the player touched the page, with a working context to show for it. */
  unlocked(): boolean;
  /** Would a sound played now be heard. */
  audible(): boolean;
  /** Plays a sound once. False if it was not played: no sound here, muted, hidden, or asked for again too soon. */
  play(name: SoundName, options?: PlayOptions): boolean;
  /** Keeps a sound going round at this gain and rate until `stopLoop`. Cheap to call every frame. */
  loop(name: SoundName, gain?: number, rate?: number): void;
  stopLoop(name: SoundName): void;
  /** Everything that sounds, now. */
  stopAll(): void;
  /** The page was hidden or shown again. */
  visibility(): void;
  /** Called when what can be heard changes: unlocked, muted, hidden. */
  subscribe(f: () => void): () => void;
}

/** The slider is what the ear hears as loudness; the gain behind it is steeper. */
export const levelOf = (s: SoundSettings): number => (silent(s) ? 0 : Math.pow(s.volume, 1.6));

/** An AAC file begins with this much silence unless the decoder takes it off (most do). */
const PRIMING = 2112 / 44100;
const MAX_VOICES = 12;

interface Loop {
  src: SourceNode;
  gain: GainNode;
  level: number;
  rate: number;
}

export function createAudio(host: AudioHost, settings: SoundStore): GameAudio {
  let ctx: Context | null = null;
  let master: GainNode | null = null;
  /** No sound in this browser, or the context could not be made: nothing is tried again. */
  let dead = false;
  /** A gesture stands behind the context: it will run. Without one, only a context that is seen running is used. */
  let trusted = false;
  const buffers = new Map<SoundName, Decoded>();
  const loading = new Map<SoundName, Promise<Decoded | null>>();
  const last = new Map<SoundName, number>();
  const voices = new Set<SourceNode>();
  const loops = new Map<SoundName, Loop>();
  /** Loops asked for whose file is still loading: what they should play at once it is here. */
  const wanted = new Map<SoundName, { gain: number; rate: number }>();
  const listeners = new Set<() => void>();
  const tell = (): void => listeners.forEach((f) => f());

  // a context the browser has not started is not played into: what was put there would all sound at once later
  const audible = (): boolean => !!ctx && !dead && (trusted || ctx.state === 'running') && !silent(settings.get()) && !host.hidden();

  function load(name: SoundName): Promise<Decoded | null> {
    const have = buffers.get(name);
    if (have) return Promise.resolve(have);
    let p = loading.get(name);
    if (!p) {
      const c = ctx;
      // a file that fails is not asked for again: no storm of requests, and the game goes on without that sound
      p = c
        ? host
            .fetch(fileOf(name))
            .then((bytes) => c.decodeAudioData(bytes))
            .then((b) => (buffers.set(name, b), b))
            .catch(() => null)
        : Promise.resolve(null);
      loading.set(name, p);
    }
    return p;
  }

  /** Where the sound itself starts in its buffer, and how long it is. */
  const span = (name: SoundName, b: Decoded): { lead: number; dur: number } => {
    const dur = SOUNDS[name].dur;
    return b.duration - dur > 0.02 ? { lead: PRIMING, dur } : { lead: 0, dur: Math.min(dur, b.duration) };
  };

  function start(name: SoundName, b: Decoded, o: PlayOptions): void {
    if (!ctx || !master || voices.size >= MAX_VOICES) return;
    try {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = b;
      if (o.rate) src.playbackRate.value = o.rate;
      g.gain.value = SOUNDS[name].gain * (o.gain ?? 1);
      src.connect(g);
      g.connect(master);
      voices.add(src);
      src.onended = () => {
        voices.delete(src);
        src.disconnect();
        g.disconnect();
      };
      const { lead, dur } = span(name, b);
      src.start(0, lead, dur);
    } catch {
      // a context that was closed under us: this sound is skipped
    }
  }

  function play(name: SoundName, o: PlayOptions = {}): boolean {
    if (!audible()) return false;
    const t = host.now();
    if (t - (last.get(name) ?? -Infinity) < SOUNDS[name].gap) return false;
    last.set(name, t);
    const b = buffers.get(name);
    if (b) start(name, b, o);
    else void load(name).then((got) => got && audible() && host.now() - t <= (o.late ?? 250) && start(name, got, o));
    return true;
  }

  function startLoop(name: SoundName, b: Decoded, level: number, rate: number): void {
    if (!ctx || !master || loops.has(name)) return;
    try {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = b;
      src.loop = true;
      const { lead, dur } = span(name, b);
      src.loopStart = lead;
      src.loopEnd = lead + dur;
      src.playbackRate.value = rate;
      // from nothing, quickly: a loop never starts with a click
      g.gain.value = 0;
      g.gain.setTargetAtTime(SOUNDS[name].gain * level, ctx.currentTime, 0.03);
      src.connect(g);
      g.connect(master);
      src.start(0, lead);
      loops.set(name, { src, gain: g, level, rate });
    } catch {
      // skipped
    }
  }

  function loop(name: SoundName, level = 1, rate = 1): void {
    if (!audible()) return stopLoop(name);
    const on = loops.get(name);
    if (on) {
      // the ear does not hear a smaller change, and the audio thread is spared the message
      if (Math.abs(on.level - level) > 0.04) {
        on.level = level;
        on.gain.gain.setTargetAtTime(SOUNDS[name].gain * level, ctx!.currentTime, 0.05);
      }
      if (Math.abs(on.rate - rate) > 0.02) {
        on.rate = rate;
        on.src.playbackRate.setTargetAtTime(rate, ctx!.currentTime, 0.08);
      }
      return;
    }
    const b = buffers.get(name);
    if (b) return startLoop(name, b, level, rate);
    const first = !wanted.has(name);
    wanted.set(name, { gain: level, rate });
    if (first)
      void load(name).then((got) => {
        const w = wanted.get(name);
        wanted.delete(name);
        if (got && w && audible()) startLoop(name, got, w.gain, w.rate);
      });
  }

  function stopLoop(name: SoundName): void {
    wanted.delete(name);
    const on = loops.get(name);
    if (!on) return;
    loops.delete(name);
    try {
      const t = ctx?.currentTime ?? 0;
      on.gain.gain.setTargetAtTime(0, t, 0.025);
      on.src.onended = () => {
        on.src.disconnect();
        on.gain.disconnect();
      };
      on.src.stop(t + 0.15);
    } catch {
      // already stopped
    }
  }

  function stopAll(): void {
    for (const name of [...loops.keys(), ...wanted.keys()]) stopLoop(name);
    for (const src of voices) {
      try {
        src.stop();
      } catch {
        // already over
      }
    }
    voices.clear();
  }

  /** The context runs only while there is something to hear: a muted or hidden game costs the battery nothing. */
  function settle(): void {
    if (!ctx || dead) return;
    const on = !silent(settings.get()) && !host.hidden();
    if (master) master.gain.setTargetAtTime(levelOf(settings.get()), ctx.currentTime, 0.02);
    if (!on) stopAll();
    if (on && ctx.state === 'suspended')
      void ctx
        .resume()
        .then(tell)
        .catch(() => undefined);
    if (!on && ctx.state === 'running') void ctx.suspend().catch(() => undefined);
    if (on) for (const name of CORE) void load(name);
  }

  function unlock(gesture = true): void {
    if (dead) return;
    const news = gesture && !trusted;
    if (gesture) trusted = true;
    if (!ctx) {
      try {
        ctx = host.context();
      } catch {
        ctx = null;
      }
      if (!ctx) {
        dead = true;
        return;
      }
      try {
        master = ctx.createGain();
        master.gain.value = levelOf(settings.get());
        master.connect(ctx.destination);
      } catch {
        dead = true;
        ctx = null;
        return;
      }
      settle();
      tell();
      return;
    }
    // a context the browser put to sleep (a phone that was locked), or would not start without a touch, is woken by one
    if (ctx.state === 'suspended' && !silent(settings.get()) && !host.hidden()) void ctx.resume().catch(() => undefined);
    if (news) tell();
  }

  settings.subscribe(() => {
    settle();
    tell();
  });

  return {
    unlock,
    unlocked: () => !!ctx && !dead,
    audible,
    play,
    loop,
    stopLoop,
    stopAll,
    visibility: () => {
      settle();
      tell();
    },
    subscribe: (f) => {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
  };
}
