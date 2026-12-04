// @vitest-environment happy-dom
/**
 * Settings (the gear) and the speaker beside it, on a page: the game's header, which is redrawn from the store, and
 * the front page, which is not. Both have the same two buttons and must show and change the same preferences.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { soundSettings } from '../../audio';
import { SOUND_KEY } from '../../audio/settings';
import { timeAtHour, timeOfDay, timeSetting } from '../../daytime';
import { subscribe } from '../../store';
import { closePop } from '../../ui/popover';
import { onUtilChange, quickMute, settingsButton, utilSig } from './settingsMenu';

const box = { left: 900, right: 934, top: 14, bottom: 48, width: 34, height: 34, x: 900, y: 14, toJSON: () => ({}) } as DOMRect;
HTMLElement.prototype.getBoundingClientRect = () => box;
HTMLElement.prototype.getClientRects = () => [box] as unknown as DOMRectList;

const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 30));
};

// the game's header: drawn again on every change of the store
const header = document.createElement('header');
// the front page: drawn again only when a setting or the menu changes
const landing = document.createElement('div');
document.body.append(header, landing);
let headerDraws = 0;
const drawHeader = (): void => {
  headerDraws++;
  header.replaceChildren(quickMute('header'), settingsButton('header'));
};
const drawLanding = (): void => landing.replaceChildren(quickMute('landing'), settingsButton('landing'));
subscribe(drawHeader);
onUtilChange(drawLanding);

const mute = (at: HTMLElement): HTMLElement => at.querySelector<HTMLElement>('.util-mute')!;
const gear = (at: HTMLElement): HTMLElement => at.querySelector<HTMLElement>('.util-settings')!;
const panel = (): HTMLElement => document.querySelector<HTMLElement>('[data-pop-panel="settings"]')!;
const open = (): boolean => !!panel() && !panel().classList.contains('hidden');
const time = (id: string): HTMLElement => panel().querySelector<HTMLElement>(`[data-time="${id}"]`)!;
const slider = (): HTMLInputElement => panel().querySelector<HTMLInputElement>('.sound-range')!;
const ambience = (): HTMLInputElement => panel().querySelector<HTMLInputElement>('.sound-amb input')!;
const stored = (): Record<string, unknown> => JSON.parse(localStorage.getItem(SOUND_KEY) ?? '{}') as Record<string, unknown>;
const key = (target: EventTarget, k: string): boolean => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true }));

beforeEach(async () => {
  closePop();
  soundSettings.setVolume(0.35);
  soundSettings.setMuted(false);
  soundSettings.setAmbience(false);
  drawHeader();
  drawLanding();
  await settle();
});

describe('the gear', () => {
  it('opens Settings with the time of day and the sound in it, and nothing else in the header', async () => {
    expect(header.textContent).toBe('');
    gear(header).click();
    await settle();
    expect(open()).toBe(true);
    expect([...panel().querySelectorAll('.set-time-name')].map((e) => e.textContent)).toEqual(['Auto', 'Morning', 'Day', 'Evening', 'Night']);
    expect(panel().querySelector('.set-times')!.getAttribute('role')).toBe('radiogroup');
    expect(slider().getAttribute('aria-label')).toBe('Volume');
    expect(panel().textContent).toContain('Water & nature ambience');
    expect(gear(header).getAttribute('aria-expanded')).toBe('true');
  });

  it('closes on Escape and gives the keyboard back', async () => {
    gear(header).click();
    await settle();
    key(document.activeElement!, 'Escape');
    await settle();
    expect(open()).toBe(false);
    expect(document.activeElement).toBe(gear(header));
  });

  it('is one panel for the front page and the game', async () => {
    gear(landing).click();
    await settle();
    const fromLanding = panel();
    expect(gear(landing).getAttribute('aria-expanded')).toBe('true');
    expect(gear(header).getAttribute('aria-expanded')).toBe('false');
    gear(header).click();
    await settle();
    expect(panel()).toBe(fromLanding);
    expect(document.querySelectorAll('[data-pop-panel="settings"]')).toHaveLength(1);
    expect(gear(landing).getAttribute('aria-expanded')).toBe('false');
    expect(gear(header).getAttribute('aria-expanded')).toBe('true');
  });
});

describe('the time of day', () => {
  it('changes at once on a press, and is remembered', async () => {
    gear(header).click();
    await settle();
    time('night').click();
    await settle();
    expect(timeSetting()).toBe('night');
    expect(timeOfDay()).toBe('night');
    expect(document.documentElement.dataset.time).toBe('night');
    expect(localStorage.getItem('fishing.time')).toBe('night');
    expect(time('night').getAttribute('aria-checked')).toBe('true');
    expect(time('auto').getAttribute('aria-checked')).toBe('false');
    time('morning').click();
    await settle();
    expect(document.documentElement.dataset.time).toBe('morning');
    expect(localStorage.getItem('fishing.time')).toBe('morning');
    // the menu is still open: the player may try another one
    expect(open()).toBe(true);
  });

  it('is chosen with the arrow keys as in any group of radio buttons', async () => {
    gear(header).click();
    await settle();
    time('day').click();
    time('day').focus();
    key(time('day'), 'ArrowRight');
    expect(timeSetting()).toBe('evening');
    expect(document.activeElement).toBe(time('evening'));
    key(time('evening'), 'ArrowLeft');
    key(time('day'), 'ArrowLeft');
    expect(timeSetting()).toBe('morning');
    // only the chosen one is a stop for Tab
    expect([...panel().querySelectorAll<HTMLElement>('.set-time')].map((b) => b.tabIndex)).toEqual([-1, 0, -1, -1, -1]);
  });

  it('follows the clock again on Auto, and forgets the choice', async () => {
    gear(header).click();
    await settle();
    time('night').click();
    time('auto').click();
    await settle();
    expect(timeSetting()).toBe('auto');
    expect(localStorage.getItem('fishing.time')).toBeNull();
    expect(document.documentElement.dataset.time).toBe(timeAtHour(new Date().getHours()));
    expect(time('auto').getAttribute('aria-checked')).toBe('true');
  });

  it('is the chosen one again after a reload', async () => {
    gear(header).click();
    await settle();
    time('evening').click();
    vi.resetModules();
    const again = await import('../../daytime');
    expect(again.timeSetting()).toBe('evening');
    again.initDaytime();
    expect(again.timeOfDay()).toBe('evening');
    time('auto').click();
  });
});

describe('the speaker', () => {
  it('mutes with one press and unmutes with the next, keeping the volume', async () => {
    soundSettings.setVolume(0.6);
    await settle();
    expect(mute(header).getAttribute('aria-pressed')).toBe('false');
    expect(mute(header).getAttribute('data-tip')).toBe('Sound is on (60%): mute');
    mute(header).click();
    await settle();
    expect(soundSettings.get()).toMatchObject({ muted: true, volume: 0.6 });
    expect(mute(header).getAttribute('aria-pressed')).toBe('true');
    expect(mute(header).classList.contains('off')).toBe(true);
    expect(mute(header).getAttribute('data-tip')).toBe('Sound is off: turn it on');
    expect(stored()).toMatchObject({ muted: true, volume: 0.6 });
    mute(header).click();
    await settle();
    expect(soundSettings.get()).toMatchObject({ muted: false, volume: 0.6 });
    expect(mute(header).getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps the keyboard across the redraw its own press causes', async () => {
    mute(header).focus();
    const pressed = mute(header);
    pressed.click();
    await settle();
    expect(mute(header)).not.toBe(pressed);
    expect(document.activeElement).toBe(mute(header));
  });

  it('says the same on the front page and in the game, whichever one was pressed', async () => {
    mute(landing).click();
    await settle();
    expect(mute(landing).getAttribute('aria-pressed')).toBe('true');
    expect(mute(header).getAttribute('aria-pressed')).toBe('true');
    mute(header).click();
    await settle();
    expect(mute(landing).getAttribute('aria-pressed')).toBe('false');
    expect(mute(header).getAttribute('aria-pressed')).toBe('false');
  });

  it('and Settings show each other\'s changes', async () => {
    mute(header).click();
    await settle();
    gear(header).click();
    await settle();
    expect(panel().querySelector('.set-mute-text')!.textContent).toBe('Sound is off');
    expect(panel().querySelector('.set-mute')!.getAttribute('aria-pressed')).toBe('true');
    expect(panel().querySelector('.sound-value')!.textContent).toBe('Off');
    // the volume it was at is still on the slider
    expect(slider().value).toBe('35');
    panel().querySelector<HTMLElement>('.set-mute')!.click();
    await settle();
    expect(open()).toBe(true);
    expect(panel().querySelector('.set-mute-text')!.textContent).toBe('Sound is on');
    expect(panel().querySelector('.sound-value')!.textContent).toBe('35%');
    expect(mute(header).getAttribute('aria-pressed')).toBe('false');
    expect(mute(landing).getAttribute('aria-pressed')).toBe('false');
  });

  it('is painted into an open Settings when the sound changes somewhere else', async () => {
    gear(header).click();
    await settle();
    const before = panel();
    // another tab of the game changed it
    soundSettings.adopt(JSON.stringify({ muted: true, volume: 0.9, ambience: true }));
    await settle();
    expect(open()).toBe(true);
    expect(panel()).toBe(before);
    expect(panel().querySelector('.set-mute-text')!.textContent).toBe('Sound is off');
    expect(slider().value).toBe('90');
    expect(ambience().checked).toBe(true);
    expect(mute(header).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('the volume and the ambience', () => {
  const drag = (to: number): void => {
    slider().value = String(to);
    slider().dispatchEvent(new Event('input', { bubbles: true }));
  };

  it('follow the slider, and are remembered', async () => {
    gear(header).click();
    await settle();
    drag(70);
    await settle();
    expect(soundSettings.get().volume).toBe(0.7);
    expect(panel().querySelector('.sound-value')!.textContent).toBe('70%');
    expect(stored()).toMatchObject({ volume: 0.7 });
    expect(mute(header).getAttribute('data-tip')).toBe('Sound is on (70%): mute');
  });

  it('keep the menu open and the slider in hand while the header is redrawn under them', async () => {
    gear(header).click();
    await settle();
    const hand = slider();
    hand.focus();
    const from = headerDraws;
    for (const to of [40, 45, 50, 55, 60]) {
      drag(to);
      await settle();
    }
    expect(headerDraws - from).toBeGreaterThanOrEqual(5);
    expect(open()).toBe(true);
    expect(slider()).toBe(hand);
    expect(document.activeElement).toBe(hand);
    expect(hand.value).toBe('60');
  });

  it('turn the sound back on when the slider is moved while muted', async () => {
    gear(header).click();
    soundSettings.setMuted(true);
    await settle();
    drag(50);
    await settle();
    expect(soundSettings.get()).toMatchObject({ muted: false, volume: 0.5 });
    expect(mute(header).getAttribute('aria-pressed')).toBe('false');
  });

  it('have the ambience off until it is asked for, and remember that it was', async () => {
    gear(header).click();
    await settle();
    expect(ambience().checked).toBe(false);
    ambience().checked = true;
    ambience().dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(soundSettings.get().ambience).toBe(true);
    expect(stored()).toMatchObject({ ambience: true });
    ambience().checked = false;
    ambience().dispatchEvent(new Event('change', { bubbles: true }));
    expect(stored()).toMatchObject({ ambience: false });
  });

  it('are the same after a reload, for the front page and the game alike', async () => {
    soundSettings.setVolume(0.8);
    soundSettings.setAmbience(true);
    soundSettings.setMuted(true);
    vi.resetModules();
    const again = await import('../../audio');
    expect(again.soundSettings.get()).toEqual({ muted: true, volume: 0.8, ambience: true });
  });

  it('are one preference: the page has no second place where sound is kept', () => {
    const keys = Object.keys(localStorage).filter((k) => /sound|volume|mute|ambien/i.test(k));
    expect(keys).toEqual([SOUND_KEY]);
  });
});

describe('what the buttons are drawn from', () => {
  it('changes with the sound and with the menu, so a view that redraws on change does', async () => {
    const quiet = utilSig();
    soundSettings.setVolume(0.5);
    const louder = utilSig();
    soundSettings.setMuted(true);
    const muted = utilSig();
    gear(header).click();
    const opened = utilSig();
    expect(new Set([quiet, louder, muted, opened]).size).toBe(4);
  });
});
