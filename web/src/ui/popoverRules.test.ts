/** The rules of the header's menus that need no page: which one a press opens, where it hangs, where the arrows go. */
import { describe, expect, it } from 'vitest';
import { placeUnder, pressPop, stepIndex } from './popoverRules';

describe('a press on a menu button', () => {
  it('opens its menu', () => {
    expect(pressPop(null, 'settings', 'header')).toEqual({ id: 'settings', place: 'header' });
  });

  it('closes the menu that is open under it', () => {
    expect(pressPop({ id: 'settings', place: 'header' }, 'settings', 'header')).toBeNull();
  });

  it('opens the other menu in place of the open one: there are never two', () => {
    expect(pressPop({ id: 'settings', place: 'header' }, 'account', 'header')).toEqual({ id: 'account', place: 'header' });
  });

  it('tells the gear of the front page from the gear of the game', () => {
    expect(pressPop({ id: 'settings', place: 'landing' }, 'settings', 'header')).toEqual({ id: 'settings', place: 'header' });
  });
});

describe('where a menu goes', () => {
  const desktop = { width: 1280, height: 700 };
  const gear = { left: 1170, right: 1204, top: 14, bottom: 48 };

  it('hangs under its button, right edges together', () => {
    expect(placeUnder(gear, 292, desktop)).toEqual({ left: 912, top: 54, maxHeight: 638 });
  });

  it('stays inside the window on a phone, whichever side its button is on', () => {
    const phone = { width: 320, height: 640 };
    for (const anchor of [{ left: 4, right: 44, top: 8, bottom: 48 }, { left: 216, right: 256, top: 8, bottom: 48 }, { left: 276, right: 316, top: 8, bottom: 48 }]) {
      const at = placeUnder(anchor, 292, phone)!;
      expect(at.left).toBeGreaterThanOrEqual(8);
      expect(at.left + 292).toBeLessThanOrEqual(320 - 8);
    }
  });

  it('keeps to the left edge in a window narrower than itself', () => {
    expect(placeUnder({ left: 200, right: 240, top: 8, bottom: 48 }, 292, { width: 280, height: 500 })!.left).toBe(0);
  });

  it('is given the room under the button, to scroll inside when it is taller', () => {
    expect(placeUnder(gear, 292, { width: 1280, height: 300 })!.maxHeight).toBe(238);
    expect(placeUnder({ ...gear, top: 150, bottom: 184 }, 292, { width: 1280, height: 200 })!.maxHeight).toBe(96);
  });

  it('has nowhere to go once its button has left the window', () => {
    expect(placeUnder({ left: 1170, right: 1204, top: -80, bottom: -46 }, 292, desktop)).toBeNull();
    expect(placeUnder({ left: 1170, right: 1204, top: 720, bottom: 754 }, 292, desktop)).toBeNull();
  });
});

describe('the arrow keys in a menu', () => {
  it('go down and up, and round at the ends', () => {
    expect(stepIndex(0, 7, 'ArrowDown')).toBe(1);
    expect(stepIndex(6, 7, 'ArrowDown')).toBe(0);
    expect(stepIndex(0, 7, 'ArrowUp')).toBe(6);
    expect(stepIndex(3, 7, 'ArrowUp')).toBe(2);
  });

  it('go sideways the same way, for the five times of day', () => {
    expect(stepIndex(4, 5, 'ArrowRight')).toBe(0);
    expect(stepIndex(0, 5, 'ArrowLeft')).toBe(4);
  });

  it('start at an end when nothing in the menu has the keyboard yet', () => {
    expect(stepIndex(-1, 7, 'ArrowDown')).toBe(0);
    expect(stepIndex(-1, 7, 'ArrowUp')).toBe(6);
  });

  it('jump with Home and End', () => {
    expect(stepIndex(3, 7, 'Home')).toBe(0);
    expect(stepIndex(3, 7, 'End')).toBe(6);
  });

  it('leave every other key alone, the keys of the game among them', () => {
    for (const key of [' ', 'Enter', 'Tab', 'Escape', 'a']) expect(stepIndex(2, 7, key)).toBeNull();
    expect(stepIndex(0, 0, 'ArrowDown')).toBeNull();
  });
});
