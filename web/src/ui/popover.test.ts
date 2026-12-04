// @vitest-environment happy-dom
/**
 * The header's menus on a page: a header that is redrawn like the game's (every button replaced on each change of
 * the store), and a menu that has to stay open, in one piece and under the player's hand through all of it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emit, subscribe } from '../store';
import { h } from './dom';
import { closePop, definePop, isPopOpen, onPopChange, popButton, popSig, togglePop } from './popover';

// the test page has no layout: every button is given a place in the window, as a drawn one has
const box = { left: 900, right: 934, top: 14, bottom: 48, width: 34, height: 34, x: 900, y: 14, toJSON: () => ({}) } as DOMRect;
HTMLElement.prototype.getBoundingClientRect = () => box;
HTMLElement.prototype.getClientRects = () => [box] as unknown as DOMRectList;

/** The store tells its listeners after the current task; a menu is placed again on the next frame. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 30));
};

// ------------------------------------------------------------------ a header like the game's

const header = document.createElement('header');
document.body.append(header, h('main', { attrs: { id: 'page', tabindex: '-1' } }, 'the water'));
let withAccount = true;
let redraws = 0;
function drawHeader(): void {
  redraws++;
  header.replaceChildren(
    popButton('t-settings', 'header', { class: 'gear', label: 'Settings' }, 'gear'),
    ...(withAccount ? [popButton('t-account', 'header', { class: 'acct', label: 'Account' }, 'me')] : []),
  );
}
subscribe(drawHeader);

let who = 'ann';
let alive = true;
let fills = 0;
definePop({
  id: 't-settings',
  label: 'Settings',
  role: 'dialog',
  fill(el) {
    // built once and kept, like the real Settings panel
    if (!el.firstChild) el.append(h('input', { attrs: { type: 'range', id: 'vol' } }), h('button', { text: 'Mute', attrs: { type: 'button', id: 'mute' } }), h('p', { text: 'A line of text' }));
  },
});
definePop({
  id: 't-account',
  label: 'Account',
  role: 'menu',
  forget: true,
  sig: () => who,
  alive: () => alive,
  fill(el, api) {
    fills++;
    el.replaceChildren(
      h('div', { text: who }),
      ...['My Room', 'My Stats', 'Log out'].map((text) => h('button', { text, attrs: { type: 'button', role: 'menuitem' }, onclick: () => api.close() })),
    );
  },
});

const gear = (): HTMLElement => header.querySelector<HTMLElement>('.gear')!;
const acct = (): HTMLElement => header.querySelector<HTMLElement>('.acct')!;
const panel = (id: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-pop-panel="${id}"]`);
const shown = (id: string): boolean => !!panel(id) && !panel(id)!.classList.contains('hidden');
const key = (target: EventTarget, type: 'keydown' | 'keyup', k: string, code = k, more: KeyboardEventInit = {}): KeyboardEvent => {
  const e = new KeyboardEvent(type, { key: k, code, bubbles: true, cancelable: true, ...more });
  target.dispatchEvent(e);
  return e;
};
const press = (target: EventTarget): boolean => target.dispatchEvent(new Event('pointerdown', { bubbles: true }));

beforeEach(async () => {
  closePop();
  withAccount = true;
  who = 'ann';
  alive = true;
  drawHeader();
  await settle();
  (document.getElementById('page') as HTMLElement).focus();
});

// ------------------------------------------------------------------ opening and closing

describe('a menu of the header', () => {
  it('opens under its button on a press, as one panel of the page and not a part of the header', async () => {
    gear().click();
    await settle();
    expect(shown('t-settings')).toBe(true);
    expect(panel('t-settings')!.parentElement).toBe(document.body);
    expect(header.contains(panel('t-settings'))).toBe(false);
    expect(panel('t-settings')!.getAttribute('role')).toBe('dialog');
    expect(panel('t-settings')!.getAttribute('aria-label')).toBe('Settings');
    expect(panel('t-settings')!.style.top).toBe('54px');
    expect(isPopOpen('t-settings', 'header')).toBe(true);
    expect(popSig()).toBe('t-settings@header');
  });

  it('says on its button whether it is open', async () => {
    expect(gear().getAttribute('aria-expanded')).toBe('false');
    expect(gear().getAttribute('aria-haspopup')).toBe('dialog');
    expect(acct().getAttribute('aria-haspopup')).toBe('menu');
    gear().click();
    await settle();
    expect(gear().getAttribute('aria-expanded')).toBe('true');
    expect(gear().classList.contains('active')).toBe(true);
    expect(acct().getAttribute('aria-expanded')).toBe('false');
  });

  it('takes the keyboard when it opens', async () => {
    gear().click();
    await settle();
    expect(document.activeElement?.id).toBe('vol');
    closePop();
    acct().click();
    await settle();
    expect(document.activeElement?.textContent).toBe('My Room');
  });

  it('closes on a second press of its button', async () => {
    gear().click();
    await settle();
    gear().click();
    await settle();
    expect(shown('t-settings')).toBe(false);
    expect(gear().getAttribute('aria-expanded')).toBe('false');
    expect(popSig()).toBe('');
  });

  it('closes on Escape, and the keyboard goes back to its button', async () => {
    gear().click();
    await settle();
    const e = key(document.getElementById('vol')!, 'keydown', 'Escape');
    await settle();
    expect(shown('t-settings')).toBe(false);
    expect(e.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(gear());
  });

  it('closes on a press anywhere outside it', async () => {
    gear().click();
    await settle();
    press(document.getElementById('page')!);
    await settle();
    expect(shown('t-settings')).toBe(false);
  });

  it('stays open on a press inside it, on text as much as on a control', async () => {
    gear().click();
    await settle();
    press(document.getElementById('vol')!);
    press(panel('t-settings')!.querySelector('p')!);
    await settle();
    expect(shown('t-settings')).toBe(true);
  });

  it('closes when the page changes', async () => {
    gear().click();
    await settle();
    window.dispatchEvent(new Event('hashchange'));
    await settle();
    expect(shown('t-settings')).toBe(false);
  });

  it('closes when one of its actions is taken', async () => {
    acct().click();
    await settle();
    [...panel('t-account')!.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((b) => b.textContent === 'My Stats')!.click();
    await settle();
    expect(shown('t-account')).toBe(false);
  });

  it('is the only one open: the other one takes its place', async () => {
    gear().click();
    await settle();
    acct().click();
    await settle();
    expect(shown('t-settings')).toBe(false);
    expect(shown('t-account')).toBe(true);
    expect(gear().getAttribute('aria-expanded')).toBe('false');
    expect(acct().getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelectorAll('[data-pop-panel]:not(.hidden)')).toHaveLength(1);
  });

  it('keeps nothing of an account once it is closed, while Settings keeps its controls', async () => {
    acct().click();
    await settle();
    expect(panel('t-account')!.textContent).toContain('ann');
    gear().click();
    await settle();
    // put away by the other menu opening, as much as by a press outside
    expect(panel('t-account')!.childElementCount).toBe(0);
    acct().click();
    await settle();
    expect(panel('t-settings')!.querySelector('#vol')).not.toBeNull();
    press(document.getElementById('page')!);
    await settle();
    expect(panel('t-account')!.childElementCount).toBe(0);
    expect(document.body.textContent).not.toContain('ann');
  });

  it('tells a view outside the store that it opened and closed', async () => {
    let told = 0;
    onPopChange(() => told++);
    togglePop('t-settings', 'header');
    togglePop('t-settings', 'header');
    expect(told).toBe(2);
  });
});

// ------------------------------------------------------------------ a header that keeps being redrawn

describe('while the header is redrawn under an open menu', () => {
  it('the menu stays open, the same element, with the keyboard where it was', async () => {
    gear().click();
    await settle();
    const before = panel('t-settings')!;
    const slider = document.getElementById('vol') as HTMLInputElement;
    slider.focus();
    slider.value = '70';
    const firstGear = gear();
    const from = redraws;
    // energy came back, a balance was read, a transaction changed state, the volume moved: each one redraws the header
    for (let i = 0; i < 6; i++) {
      emit();
      await settle();
    }
    expect(redraws - from).toBeGreaterThanOrEqual(6);
    expect(gear()).not.toBe(firstGear);
    expect(shown('t-settings')).toBe(true);
    expect(panel('t-settings')).toBe(before);
    expect(document.getElementById('vol')).toBe(slider);
    expect(document.activeElement).toBe(slider);
    expect(slider.value).toBe('70');
    expect(gear().getAttribute('aria-expanded')).toBe('true');
  });

  it('a menu drawn from the account is not drawn again while nothing in it changed', async () => {
    acct().click();
    await settle();
    const from = fills;
    for (let i = 0; i < 4; i++) {
      emit();
      await settle();
    }
    expect(fills).toBe(from);
    expect(shown('t-account')).toBe(true);
  });

  it('it is drawn again in place when what it shows changes, the keyboard staying on the same action', async () => {
    acct().click();
    await settle();
    key(document.activeElement!, 'keydown', 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('My Stats');
    who = 'ann (handle arrived)';
    emit();
    await settle();
    expect(shown('t-account')).toBe(true);
    expect(panel('t-account')!.textContent).toContain('handle arrived');
    expect(document.activeElement?.textContent).toBe('My Stats');
  });

  it('it closes when what it was opened for is gone', async () => {
    acct().click();
    await settle();
    alive = false;
    emit();
    await settle();
    expect(shown('t-account')).toBe(false);
  });

  it('it closes when its button is no longer in the header', async () => {
    acct().click();
    await settle();
    withAccount = false;
    emit();
    await settle();
    expect(shown('t-account')).toBe(false);
  });

  it('there is still one panel per menu, and one set of page listeners, after many openings', async () => {
    const added = vi.spyOn(document, 'addEventListener');
    const addedToWindow = vi.spyOn(window, 'addEventListener');
    for (let i = 0; i < 5; i++) {
      gear().click();
      await settle();
      acct().click();
      await settle();
      key(document.body, 'keydown', 'Escape');
      await settle();
    }
    expect(document.querySelectorAll('[data-pop-panel="t-settings"]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-pop-panel="t-account"]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-pop-panel]:not(.hidden)')).toHaveLength(0);
    // the listeners were added with the first menu ever opened, and never again
    expect(added).not.toHaveBeenCalled();
    expect(addedToWindow).not.toHaveBeenCalled();
    added.mockRestore();
    addedToWindow.mockRestore();
  });
});

// ------------------------------------------------------------------ the keyboard

describe('the keyboard in a menu', () => {
  const texts = (): string | null | undefined => document.activeElement?.textContent;

  it('walks the actions with the arrows, round the ends, and jumps with Home and End', async () => {
    acct().click();
    await settle();
    expect(texts()).toBe('My Room');
    key(document.activeElement!, 'keydown', 'ArrowDown');
    expect(texts()).toBe('My Stats');
    key(document.activeElement!, 'keydown', 'ArrowDown');
    expect(texts()).toBe('Log out');
    key(document.activeElement!, 'keydown', 'ArrowDown');
    expect(texts()).toBe('My Room');
    key(document.activeElement!, 'keydown', 'ArrowUp');
    expect(texts()).toBe('Log out');
    key(document.activeElement!, 'keydown', 'Home');
    expect(texts()).toBe('My Room');
    expect(key(document.activeElement!, 'keydown', 'End').defaultPrevented).toBe(true);
    expect(texts()).toBe('Log out');
  });

  it('leaves the arrows to the controls of a panel that is not a list of actions', async () => {
    gear().click();
    await settle();
    const e = key(document.getElementById('vol')!, 'keydown', 'ArrowRight');
    expect(e.defaultPrevented).toBe(false);
    expect(document.activeElement?.id).toBe('vol');
  });
});

/** Space and Enter set the hook and reel at the pond (a listener on the window): a menu must not fish. */
describe('the keys of the game', () => {
  const heard: string[] = [];
  window.addEventListener('keydown', (e) => heard.push(`down:${e.code}`));
  window.addEventListener('keyup', (e) => heard.push(`up:${e.code}`));
  beforeEach(() => void (heard.length = 0));

  it('reach the water when no menu is open', () => {
    key(document.getElementById('page')!, 'keydown', ' ', 'Space');
    key(document.getElementById('page')!, 'keyup', ' ', 'Space');
    expect(heard).toEqual(['down:Space', 'up:Space']);
  });

  it('do not reach it when pressed inside a menu, down or up', async () => {
    acct().click();
    await settle();
    heard.length = 0;
    const item = document.activeElement!;
    key(item, 'keydown', 'Enter');
    key(item, 'keyup', 'Enter');
    key(item, 'keydown', ' ', 'Space');
    key(item, 'keydown', ' ', 'Space', { repeat: true });
    key(item, 'keyup', ' ', 'Space');
    expect(heard).toEqual([]);
  });

  it('do not scroll the page from a part of a menu that has no use for Space', async () => {
    gear().click();
    await settle();
    const text = panel('t-settings')!.querySelector('p')!;
    expect(key(text, 'keydown', ' ', 'Space').defaultPrevented).toBe(true);
    // a button still gets its own Space
    expect(key(document.getElementById('mute')!, 'keydown', ' ', 'Space').defaultPrevented).toBe(false);
  });

  it('are still released to the water when they were held before the menu took the keyboard', async () => {
    // the player is reeling (Space is down) and the menu opens
    key(document.getElementById('page')!, 'keydown', ' ', 'Space');
    gear().click();
    await settle();
    heard.length = 0;
    const slider = document.getElementById('vol')!;
    key(slider, 'keydown', ' ', 'Space', { repeat: true });
    key(slider, 'keyup', ' ', 'Space');
    expect(heard).toEqual(['down:Space', 'up:Space']);
  });

  it('are the game\'s again once the menu is closed', async () => {
    gear().click();
    await settle();
    key(document.getElementById('vol')!, 'keydown', ' ', 'Space');
    key(document.body, 'keydown', 'Escape');
    await settle();
    heard.length = 0;
    key(document.getElementById('page')!, 'keydown', ' ', 'Space');
    key(document.getElementById('page')!, 'keyup', ' ', 'Space');
    expect(heard).toEqual(['down:Space', 'up:Space']);
  });
});
