/**
 * The sound of the game against a stand-in for Web Audio: what is remembered, when a context is made, what is
 * played and what is not, and that everything that was started is stopped.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ambience, reelSounds, sceneSounds, unheardWins } from './cues';
import { createAudio, levelOf, type AudioHost, type Context, type GameAudio } from './engine';
import { DEFAULT_SOUND, SOUND_KEY, createSoundSettings, readSound } from './settings';
import { CORE, SOUNDS, type SoundName } from './sounds';

// ------------------------------------------------------------------ stand-ins

function memory(initial: Record<string, string> = {}): Storage & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) } as Storage & { data: Record<string, string> };
}

interface FakeSource {
  buffer: { name: string; duration: number } | null;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  playbackRate: { value: number; setTargetAtTime: (v: number) => void };
  onended: (() => void) | null;
  started: [number?, number?, number?] | null;
  stopped: boolean;
  gain: number;
  start(when?: number, offset?: number, duration?: number): void;
  stop(): void;
  connect(to: unknown): void;
  disconnect(): void;
}

function world(o: { broken?: boolean; noFetch?: boolean; noDecode?: boolean; extra?: number; stored?: Record<string, string>; refuses?: boolean } = {}) {
  const sources: FakeSource[] = [];
  const made = { contexts: 0, resumes: 0, suspends: 0 };
  const fetched: string[] = [];
  const pending: (() => void)[] = [];
  const env = { hidden: false, now: 0, hold: false, refuses: !!o.refuses };
  let masterGain = { value: -1, target: -1 };
  const ctx = {
    state: 'suspended',
    currentTime: 0,
    destination: {},
    createGain() {
      const g = { gain: { value: 1, target: 1, setTargetAtTime(v: number) { this.target = v; this.value = v; } }, to: null as unknown, connect(to: unknown) { this.to = to; if (to === ctx.destination) masterGain = g.gain; }, disconnect() {} };
      return g;
    },
    createBufferSource(): FakeSource {
      const s: FakeSource = {
        buffer: null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        playbackRate: { value: 1, setTargetAtTime(v: number) { this.value = v; } },
        onended: null,
        started: null,
        stopped: false,
        gain: 0,
        start(when, offset, duration) { this.started = [when, offset, duration]; },
        stop() { this.stopped = true; this.onended?.(); },
        connect(to: unknown) { this.gain = (to as { gain: { value: number } }).gain.value; },
        disconnect() {},
      };
      sources.push(s);
      return s;
    },
    decodeAudioData: (data: ArrayBuffer) => (o.noDecode ? Promise.reject(new Error('cannot decode')) : Promise.resolve({ name: new TextDecoder().decode(data), duration: SOUNDS[new TextDecoder().decode(data) as SoundName].dur + (o.extra ?? 0) })),
    // a browser that will not start a context without a gesture leaves it asleep, and says nothing
    resume() { made.resumes++; if (env.refuses) return new Promise<void>(() => undefined); this.state = 'running'; return Promise.resolve(); },
    suspend() { made.suspends++; this.state = 'suspended'; return Promise.resolve(); },
  };
  const host: AudioHost = {
    context: () => {
      made.contexts++;
      if (o.broken) throw new Error('NotAllowedError');
      return ctx as unknown as Context;
    },
    fetch: (file) => {
      fetched.push(file);
      if (o.noFetch) return Promise.reject(new Error('404'));
      const bytes = new TextEncoder().encode(file.replace('.m4a', '')).buffer as ArrayBuffer;
      return env.hold ? new Promise((res) => pending.push(() => res(bytes))) : Promise.resolve(bytes);
    },
    hidden: () => env.hidden,
    now: () => env.now,
  };
  const storage = memory(o.stored);
  const settings = createSoundSettings(storage);
  const audio = createAudio(host, settings);
  /** Lets the fetches and decodes that are under way finish. */
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  };
  const playing = (name: string): FakeSource[] => sources.filter((s) => s.buffer?.name === name && s.started && !s.stopped);
  return { audio, settings, storage, sources, made, fetched, pending, env, ctx, flush, playing, master: () => masterGain };
}

async function ready(o: Parameters<typeof world>[0] = {}) {
  const w = world(o);
  w.audio.unlock();
  await w.flush();
  return w;
}

// ------------------------------------------------------------------ the setting

describe('the sound setting', () => {
  it('starts on, at 35%, with no ambience', () => {
    expect(createSoundSettings(memory()).get()).toEqual({ muted: false, volume: 0.35, ambience: false });
    expect(DEFAULT_SOUND.ambience).toBe(false);
  });

  it('remembers the volume across a reload', () => {
    const storage = memory();
    createSoundSettings(storage).setVolume(0.6);
    expect(createSoundSettings(storage).get().volume).toBe(0.6);
  });

  it('remembers being muted across a reload', () => {
    const storage = memory();
    createSoundSettings(storage).setMuted(true);
    expect(createSoundSettings(storage).get()).toMatchObject({ muted: true, volume: 0.35 });
  });

  it('mutes and unmutes with the speaker, keeping the volume', () => {
    const s = createSoundSettings(memory());
    s.setVolume(0.8);
    s.toggleMuted();
    expect(s.get()).toMatchObject({ muted: true, volume: 0.8 });
    s.toggleMuted();
    expect(s.get()).toMatchObject({ muted: false, volume: 0.8 });
  });

  it('gives a slider at zero its first volume back when the speaker turns sound on', () => {
    const s = createSoundSettings(memory());
    s.setVolume(0);
    s.toggleMuted();
    expect(s.get()).toMatchObject({ muted: false, volume: 0.35 });
  });

  it('unmutes when the slider is moved', () => {
    const s = createSoundSettings(memory());
    s.setMuted(true);
    s.setVolume(0.5);
    expect(s.get()).toMatchObject({ muted: false, volume: 0.5 });
  });

  it('keeps the volume between 0 and 100%', () => {
    const s = createSoundSettings(memory());
    s.setVolume(7);
    expect(s.get().volume).toBe(1);
    s.setVolume(-1);
    expect(s.get().volume).toBe(0);
  });

  it('tells every control of a change, and only of a change', () => {
    const s = createSoundSettings(memory());
    const seen = { header: 0, landing: 0 };
    s.subscribe(() => seen.header++);
    s.subscribe(() => seen.landing++);
    s.setVolume(0.5);
    s.setVolume(0.5);
    s.toggleMuted();
    expect(seen).toEqual({ header: 2, landing: 2 });
  });

  it('follows a change made in another tab', () => {
    const s = createSoundSettings(memory());
    let told = 0;
    s.subscribe(() => told++);
    s.adopt(JSON.stringify({ muted: true, volume: 0.9, ambience: true }));
    expect(s.get()).toEqual({ muted: true, volume: 0.9, ambience: true });
    expect(told).toBe(1);
  });

  it('falls back to the defaults for a stored value it cannot read', () => {
    expect(readSound('not json')).toEqual(DEFAULT_SOUND);
    expect(readSound('{"volume":"loud","muted":1}')).toEqual(DEFAULT_SOUND);
    expect(readSound('null')).toEqual(DEFAULT_SOUND);
    expect(createSoundSettings(memory({ [SOUND_KEY]: '{"volume":0.2}' })).get()).toEqual({ muted: false, volume: 0.2, ambience: false });
  });

  it('works for the visit where the browser gives no storage', () => {
    const refusing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    const s = createSoundSettings(refusing);
    s.setVolume(0.7);
    expect(s.get().volume).toBe(0.7);
    expect(createSoundSettings(null).get()).toEqual(DEFAULT_SOUND);
  });
});

// ------------------------------------------------------------------ the engine

describe('before the player has touched the page', () => {
  it('makes no context and plays nothing', () => {
    const w = world();
    expect(w.audio.play('cast')).toBe(false);
    w.audio.loop('reel');
    w.audio.visibility();
    expect(w.made.contexts).toBe(0);
    expect(w.fetched).toEqual([]);
    expect(w.audio.unlocked()).toBe(false);
  });

  it('does not keep a sound for later: what was asked for before the touch is never played', async () => {
    const w = world();
    w.audio.play('bite');
    w.audio.unlock();
    await w.flush();
    expect(w.sources).toEqual([]);
  });
});

describe('the first touch', () => {
  it('makes one context, wakes it and fetches the sounds a cast needs', async () => {
    const w = await ready();
    expect(w.made).toMatchObject({ contexts: 1, resumes: 1 });
    expect(w.audio.unlocked()).toBe(true);
    expect(w.fetched.sort()).toEqual(CORE.map((n) => `${n}.m4a`).sort());
    expect(w.master().value).toBeCloseTo(levelOf(DEFAULT_SOUND));
  });

  it('makes no second context however often it is touched', async () => {
    const w = await ready();
    w.audio.unlock();
    w.audio.unlock();
    expect(w.made.contexts).toBe(1);
    expect(w.fetched.length).toBe(CORE.length);
  });

  it('fetches nothing while the sound is off, and catches up when it is turned on', async () => {
    const w = await ready({ stored: { [SOUND_KEY]: '{"muted":true}' } });
    expect(w.fetched).toEqual([]);
    expect(w.made.resumes).toBe(0);
    w.settings.setMuted(false);
    await w.flush();
    expect(w.fetched.length).toBe(CORE.length);
    expect(w.made.resumes).toBe(1);
  });
});

describe('a page that tries to sound before it is touched', () => {
  it('plays at once where the browser lets it', async () => {
    const w = world();
    w.audio.unlock(false);
    await w.flush();
    expect(w.audio.audible()).toBe(true);
    expect(w.audio.play('cast')).toBe(true);
    expect(w.playing('cast').length).toBe(1);
  });

  it('plays nothing into a context the browser has not started, and keeps nothing for later', async () => {
    const w = world({ refuses: true });
    w.audio.unlock(false);
    await w.flush();
    expect(w.audio.audible()).toBe(false);
    expect(w.audio.play('cast')).toBe(false);
    expect(w.sources).toEqual([]);
    // the first press: the same context, now with a gesture behind it
    w.env.refuses = false;
    w.audio.unlock();
    await w.flush();
    expect(w.made.contexts).toBe(1);
    expect(w.audio.play('bite')).toBe(true);
    expect(w.sources.map((s) => s.buffer?.name)).toEqual(['bite']);
  });
});

describe('a browser without sound', () => {
  it('is asked for a context once, and the game goes on', () => {
    const w = world({ broken: true });
    w.audio.unlock();
    w.audio.unlock();
    expect(w.made.contexts).toBe(1);
    expect(w.audio.unlocked()).toBe(false);
    expect(() => {
      w.audio.play('cast');
      w.audio.loop('reel');
      w.audio.stopLoop('reel');
      w.audio.stopAll();
      w.audio.visibility();
    }).not.toThrow();
    expect(w.audio.play('catch')).toBe(false);
  });

  it('asks for a missing file once and plays nothing for it', async () => {
    const w = await ready({ noFetch: true });
    w.env.now = 10_000;
    expect(() => w.audio.play('cast')).not.toThrow();
    w.env.now = 20_000;
    w.audio.play('cast');
    await w.flush();
    expect(w.fetched.filter((f) => f === 'cast.m4a').length).toBe(1);
    expect(w.sources).toEqual([]);
  });

  it('survives a file it cannot decode', async () => {
    const w = await ready({ noDecode: true });
    w.audio.play('bite');
    w.audio.loop('reel');
    await w.flush();
    expect(w.sources).toEqual([]);
  });
});

describe('playing', () => {
  it('plays a sound at its place in the mix', async () => {
    const w = await ready();
    expect(w.audio.play('bite')).toBe(true);
    expect(w.playing('bite').length).toBe(1);
    expect(w.playing('bite')[0].gain).toBeCloseTo(SOUNDS.bite.gain);
    expect(w.playing('bite')[0].started).toEqual([0, 0, SOUNDS.bite.dur]);
  });

  it('plays the same cue once when it is asked for twice in a row', async () => {
    const w = await ready();
    w.audio.play('bite');
    w.env.now += 30;
    expect(w.audio.play('bite')).toBe(false);
    w.audio.play('bite');
    expect(w.playing('bite').length).toBe(1);
    w.env.now += SOUNDS.bite.gap;
    expect(w.audio.play('bite')).toBe(true);
    expect(w.playing('bite').length).toBe(2);
  });

  it('lets different sounds overlap', async () => {
    const w = await ready();
    w.audio.play('lineSnap');
    w.audio.play('strain');
    w.audio.play('splash');
    expect(w.sources.filter((s) => s.started).length).toBe(3);
  });

  it('starts past the silence an undecoded AAC lead-in leaves', async () => {
    const w = await ready({ extra: 0.066 });
    w.audio.play('hook');
    const [, offset, duration] = w.playing('hook')[0].started!;
    expect(offset).toBeCloseTo(2112 / 44100);
    expect(duration).toBe(SOUNDS.hook.dur);
  });

  it('plays a sound whose file is a moment late, and drops one that is too late', async () => {
    const w = await ready();
    w.env.hold = true;
    w.env.now = 1000;
    w.audio.play('seasonWin', { late: 4000 });
    w.audio.play('bird');
    w.env.now = 1900;
    w.pending.forEach((f) => f());
    await w.flush();
    expect(w.playing('seasonWin').length).toBe(1);
    expect(w.playing('bird').length).toBe(0);
  });

  it('plays nothing while muted, at zero volume, or out of sight', async () => {
    const w = await ready();
    w.settings.setMuted(true);
    expect(w.audio.play('cast')).toBe(false);
    w.settings.setMuted(false);
    w.settings.setVolume(0);
    expect(w.audio.play('cast')).toBe(false);
    w.settings.setVolume(0.5);
    w.env.hidden = true;
    expect(w.audio.play('cast')).toBe(false);
    expect(w.sources).toEqual([]);
  });

  it('follows the volume', async () => {
    const w = await ready();
    w.settings.setVolume(1);
    expect(w.master().value).toBe(1);
    w.settings.setVolume(0.5);
    expect(w.master().value).toBeCloseTo(Math.pow(0.5, 1.6));
    w.settings.setMuted(true);
    expect(w.master().value).toBe(0);
  });
});

describe('a sound that goes round', () => {
  it('is one source however often it is asked for', async () => {
    const w = await ready();
    for (let frame = 0; frame < 200; frame++) w.audio.loop('reel', 0.8, 1);
    expect(w.playing('reel').length).toBe(1);
    expect(w.playing('reel')[0].loop).toBe(true);
    expect(w.playing('reel')[0].loopEnd).toBeCloseTo(SOUNDS.reel.dur);
  });

  it('is stopped by stopLoop, and can start again', async () => {
    const w = await ready();
    w.audio.loop('reel');
    w.audio.stopLoop('reel');
    expect(w.playing('reel').length).toBe(0);
    w.audio.loop('reel');
    expect(w.playing('reel').length).toBe(1);
  });

  it('never starts if it was stopped while its file was loading', async () => {
    const w = await ready();
    w.env.hold = true;
    w.audio.loop('ambience');
    w.audio.stopLoop('ambience');
    w.pending.forEach((f) => f());
    await w.flush();
    expect(w.playing('ambience').length).toBe(0);
  });

  it('is stopped by muting', async () => {
    const w = await ready();
    w.audio.loop('reel');
    w.audio.play('catch');
    w.settings.setMuted(true);
    expect(w.sources.every((s) => s.stopped)).toBe(true);
    w.audio.loop('reel');
    expect(w.playing('reel').length).toBe(0);
  });

  it('is stopped when the page goes out of sight, and the context put to sleep', async () => {
    const w = await ready();
    w.audio.loop('reel');
    w.audio.play('bite');
    w.env.hidden = true;
    w.audio.visibility();
    expect(w.sources.every((s) => s.stopped)).toBe(true);
    expect(w.made.suspends).toBe(1);
    w.env.hidden = false;
    w.audio.visibility();
    expect(w.made.resumes).toBe(2);
  });
});

// ------------------------------------------------------------------ the game's moments

function recorder(): { audio: GameAudio; played: string[]; loops: Set<string>; calls: string[]; audibleNow: { value: boolean } } {
  const played: string[] = [];
  const loops = new Set<string>();
  const calls: string[] = [];
  const audibleNow = { value: true };
  const audio: GameAudio = {
    unlock: () => undefined,
    unlocked: () => true,
    audible: () => audibleNow.value,
    play: (name) => (audibleNow.value ? (played.push(name), true) : false),
    loop: (name) => (audibleNow.value ? void (loops.add(name), calls.push(`loop:${name}`)) : void loops.delete(name)),
    stopLoop: (name) => void (loops.delete(name), calls.push(`stop:${name}`)),
    stopAll: () => loops.clear(),
    visibility: () => undefined,
    subscribe: () => () => undefined,
  };
  return { audio, played, loops, calls, audibleNow };
}

describe('the sounds of a cast', () => {
  it('follow the scene: cast, the float landing, bite, hook, catch', () => {
    const r = recorder();
    const cue = sceneSounds(r.audio);
    cue({ to: 'casting', from: 'idle' });
    cue({ to: 'landed', from: 'casting' });
    cue({ to: 'waiting', from: 'casting' });
    cue({ to: 'bite', from: 'waiting' });
    cue({ to: 'reeling', from: 'bite' });
    cue({ to: 'caught', from: 'reeling' });
    cue({ to: 'idle', from: 'caught' });
    expect(r.played).toEqual(['cast', 'splash', 'bite', 'hook', 'catch']);
  });

  it('tell a snapped line from a slack one, and both from a fish that only let go', () => {
    const r = recorder();
    const cue = sceneSounds(r.audio);
    cue({ to: 'missed', from: 'reeling', how: 'snapped' });
    cue({ to: 'missed', from: 'reeling', how: 'slack' });
    cue({ to: 'missed', from: 'bite' });
    expect(r.played).toEqual(['lineSnap', 'fishEscape', 'slip']);
  });

  it('give a Legendary fish or a bottle the richer catch', () => {
    const r = recorder();
    sceneSounds(r.audio)({ to: 'caught', from: 'reeling', how: 'rare' });
    expect(r.played).toEqual(['legendaryCatch']);
  });

  it('are silent for a cast picked up again after a reload: it is already in the water', () => {
    const r = recorder();
    const cue = sceneSounds(r.audio);
    cue({ to: 'waiting', from: 'idle' });
    cue({ to: 'idle', from: 'waiting' });
    expect(r.played).toEqual([]);
  });

  it('do not set the hook twice in a fight that is already on', () => {
    const r = recorder();
    const cue = sceneSounds(r.audio);
    cue({ to: 'reeling', from: 'bite' });
    cue({ to: 'reeling', from: 'reeling' });
    expect(r.played).toEqual(['hook']);
  });

  it('stay silent where the scene is only a demonstration that is not being looked at', () => {
    const r = recorder();
    let looking = false;
    const cue = sceneSounds(r.audio, 0.5, () => looking);
    cue({ to: 'casting', from: 'idle' });
    looking = true;
    cue({ to: 'bite', from: 'waiting' });
    expect(r.played).toEqual(['bite']);
  });
});

describe('the sound of the fight', () => {
  const calm = { holding: false, tension: 0.3, danger: false, surge: false };

  it('turns the reel only while the player reels', () => {
    const r = recorder();
    const reel = reelSounds(r.audio, () => 0);
    reel.update(calm);
    expect(r.loops.has('reel')).toBe(false);
    reel.update({ ...calm, holding: true });
    expect(r.loops.has('reel')).toBe(true);
    reel.update(calm);
    expect(r.loops.has('reel')).toBe(false);
  });

  it('plays nothing new for a fight that stands still, tick after tick', () => {
    const r = recorder();
    let t = 0;
    const reel = reelSounds(r.audio, () => t);
    // twenty seconds of fifty-millisecond ticks, the needle in the green
    for (let i = 0; i < 400; i++, t += 50) reel.update({ ...calm, holding: true });
    expect(r.played).toEqual([]);
  });

  it('creaks once for each surge of the fish, not for each tick of it', () => {
    const r = recorder();
    let t = 0;
    const reel = reelSounds(r.audio, () => t);
    for (let i = 0; i < 20; i++, t += 50) reel.update({ ...calm, surge: true });
    for (let i = 0; i < 20; i++, t += 50) reel.update(calm);
    for (let i = 0; i < 20; i++, t += 50) reel.update({ ...calm, surge: true });
    expect(r.played).toEqual(['strain', 'strain']);
  });

  it('warns when the needle enters the red, and about once a second while it stays there', () => {
    const r = recorder();
    let t = 0;
    const reel = reelSounds(r.audio, () => t);
    // three seconds in the red
    for (let i = 0; i < 60; i++, t += 50) reel.update({ ...calm, danger: true });
    expect(r.played).toEqual(['tension', 'tension', 'tension']);
    reel.update(calm);
    reel.update({ ...calm, danger: true });
    expect(r.played.length).toBe(4);
  });

  it('is silent the moment the fight is over', () => {
    const r = recorder();
    const reel = reelSounds(r.audio, () => 0);
    reel.update({ holding: true, tension: 0.9, danger: true, surge: true });
    reel.stop();
    expect(r.loops.size).toBe(0);
  });
});

describe('the water around the pond', () => {
  function pond(on: boolean) {
    const r = recorder();
    const timers: { f: () => void; ms: number }[] = [];
    const set = { enabled: on, night: false };
    const a = ambience(r.audio, { enabled: () => set.enabled, night: () => set.night, random: () => 0.5, later: (f, ms) => timers.push({ f, ms }), cancel: (id) => void timers.splice(0, timers.length, ...timers.filter((_, i) => i + 1 !== id)) });
    return { ...r, a, timers, set };
  }

  it('is not heard unless the player asked for it', () => {
    const p = pond(false);
    p.a.want(true);
    expect(p.loops.size).toBe(0);
    expect(p.timers).toEqual([]);
  });

  it('is heard at the pond once asked for, with a bird now and then', () => {
    const p = pond(true);
    p.a.want(true);
    expect(p.loops.has('ambience')).toBe(true);
    expect(p.timers.length).toBe(1);
    p.timers[0].f();
    expect(p.played).toEqual(['bird']);
    p.set.night = true;
    p.timers[1].f();
    expect(p.played).toEqual(['bird', 'cricket']);
  });

  it('stops on leaving the pond, on being turned off, and when nothing can be heard', () => {
    const p = pond(true);
    p.a.want(true);
    p.a.want(false);
    expect(p.loops.size).toBe(0);
    p.a.want(true);
    p.set.enabled = false;
    p.a.sync();
    expect(p.loops.size).toBe(0);
    p.set.enabled = true;
    p.a.sync();
    expect(p.loops.has('ambience')).toBe(true);
    p.audibleNow.value = false;
    p.a.sync();
    expect(p.loops.size).toBe(0);
  });
});

describe('a Season Hunt won', () => {
  it('is new until it has been heard', () => {
    expect(unheardWins(['3', '5'], null)).toEqual(['3', '5']);
    expect(unheardWins(['3', '5'], '["3"]')).toEqual(['5']);
    expect(unheardWins(['3'], '["3"]')).toEqual([]);
    expect(unheardWins(['3'], 'broken')).toEqual(['3']);
  });
});

// ------------------------------------------------------------------ the game does not know

describe('the rules of the game', () => {
  it('know nothing of sound: no file of the game logic imports it', () => {
    const dir = join(__dirname, '../game');
    const offenders = readdirSync(dir)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .filter((f) => /from ['"][^'"]*audio/.test(readFileSync(join(dir, f), 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('have a file for every sound the game can ask for', () => {
    const files = new Set(readdirSync(join(__dirname, '../../public/sfx')));
    expect((Object.keys(SOUNDS) as SoundName[]).filter((n) => !files.has(`${n}.m4a`))).toEqual([]);
  });
});
