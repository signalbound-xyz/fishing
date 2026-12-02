import { describe, expect, it } from 'vitest';
import { EXPERIENCED, SHOWS, TIPS, freshMemory, readMemory, retire, tipFor, type CoachMemory, type CoachStep } from './coach';

describe('first-time hints', () => {
  it('walks a newcomer through the controls one hint at a time, in order', () => {
    let m = freshMemory();
    expect(tipFor(m, 'idle', 0)).toBe('water');
    m = retire(m, 'water');
    expect(tipFor(m, 'idle', 0)).toBe('tackle');
    m = retire(m, 'tackle');
    expect(tipFor(m, 'idle', 0)).toBe('cast');
    m = retire(m, 'cast');
    expect(tipFor(m, 'idle', 0)).toBeNull();
  });

  it('a first cast retires the hints of everything before it', () => {
    const m = retire(freshMemory(), 'water', 'tackle', 'cast');
    expect(tipFor(m, 'idle', 0)).toBeNull();
    // the ones over the water are still to come
    expect(tipFor(m, 'float', 0)).toBe('hook');
    expect(tipFor(m, 'fight', 0)).toBe('reel');
  });

  it('shows the hook and the reel hints for the first couple of fish, then stops', () => {
    let m = freshMemory();
    for (const step of ['hook', 'reel'] as CoachStep[]) {
      const moment = step === 'hook' ? 'float' : 'fight';
      for (let i = 0; i < SHOWS[step]; i++) {
        expect(tipFor(m, moment, 0), `${step} #${i + 1}`).toBe(step);
        m = retire(m, step);
      }
      expect(tipFor(m, moment, 0)).toBeNull();
    }
  });

  it('never talks over a moment it has nothing to say about', () => {
    expect(tipFor(freshMemory(), 'other', 0)).toBeNull();
    expect(tipFor(freshMemory(), 'float', 0)).toBe('hook');
    expect(tipFor(freshMemory(), 'fight', 0)).toBe('reel');
  });

  it('an angler with a few fish landed gets no hints, whatever this browser remembers', () => {
    for (const moment of ['idle', 'float', 'fight'] as const) {
      expect(tipFor(freshMemory(), moment, EXPERIENCED - 1)).not.toBeNull();
      expect(tipFor(freshMemory(), moment, EXPERIENCED)).toBeNull();
      expect(tipFor(freshMemory(), moment, 500)).toBeNull();
    }
  });

  it('skipping switches every hint off', () => {
    const off: CoachMemory = { ...freshMemory(), off: true };
    for (const moment of ['idle', 'float', 'fight', 'other'] as const) expect(tipFor(off, moment, 0)).toBeNull();
  });

  it('reads back what it stored, and a broken value as a fresh memory', () => {
    const m = retire(retire(freshMemory(), 'water', 'hook'), 'hook');
    expect(readMemory(JSON.stringify(m))).toEqual(m);
    expect(readMemory(JSON.stringify({ ...m, off: true })).off).toBe(true);
    for (const bad of [null, '', 'nope', '[]', '{"seen":7}', '{"seen":{"water":"x","hook":-2,"other":3}}', '{"off":"yes"}']) expect(readMemory(bad), String(bad)).toEqual(freshMemory());
  });

  it('every hint is short enough to read at a glance', () => {
    for (const [step, tip] of Object.entries(TIPS)) {
      expect(tip.title.length, step).toBeLessThanOrEqual(40);
      expect(tip.text.length, step).toBeLessThanOrEqual(160);
    }
  });
});
