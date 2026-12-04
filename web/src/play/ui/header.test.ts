// @vitest-environment happy-dom
/**
 * The game's header on a page, on the contracts: the five destinations, the game HUD, and the three utilities at
 * the far right, through the states a real session goes through (signed out, loading, playing, another account,
 * logged out). The wallet and the chain are stand-ins; everything that draws is the real thing.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({ read: true, refills: 0, settleRefill: (): void => {} }));
vi.mock('../ops', () => ({
  CHAIN: true,
  playerRead: () => env.read,
  ops: {
    refillEnergy: () => {
      env.refills++;
      return new Promise<void>((done) => (env.settleRefill = done));
    },
  },
}));
vi.mock('../../fluent', () => ({ FLUENT_CONFIGURED: true }));

import { TUNING } from '../../game/content';
import { xpForLevel } from '../../game/economy';
import { emit, state, subscribe } from '../../store';
import type { HeaderHandlers } from '../../ui/header';
import { closePop } from '../../ui/popover';
import { NAV } from '../routes';
import { getSave, replaceSave } from '../state';
import { initLocalHeader, playerExpected, playerLoading } from './header';

const box = { left: 900, right: 934, top: 14, bottom: 48, width: 34, height: 34, x: 900, y: 14, toJSON: () => ({}) } as DOMRect;
HTMLElement.prototype.getBoundingClientRect = () => box;
HTMLElement.prototype.getClientRects = () => [box] as unknown as DOMRectList;

const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 30));
};

const ANN = '0x92b7A1c4D5e6F708192a3B4c5D6e7F8091a2b8C7' as const;
const BOB = '0x1111111111111111111111111111111111111111' as const;

const calls = { connect: 0, account: 0, logout: 0 };
const on: HeaderHandlers = {
  connectFluent: () => void calls.connect++,
  openAccount: () => void calls.account++,
  // what the app does on Log out: the account and everything known about its person are dropped
  disconnect: () => {
    calls.logout++;
    state.wallet = null;
    state.xHandle = null;
    state.avatarUrl = null;
    state.fluentStatus = 'disconnected';
    emit();
  },
};

const header = document.createElement('header');
header.className = 'header';
document.body.append(header);
subscribe(initLocalHeader(header, on));

const $ = <T extends HTMLElement = HTMLElement>(sel: string): T | null => header.querySelector<T>(sel);
const text = (sel: string): string => $(sel)?.textContent ?? '';
const menu = (): HTMLElement => document.querySelector<HTMLElement>('[data-pop-panel="account"]')!;
const menuOpen = (): boolean => !!menu() && !menu().classList.contains('hidden');
const items = (): string[] => [...menu().querySelectorAll('[role="menuitem"]')].map((e) => e.textContent!.replace('↗', '').trim());
const item = (id: string): HTMLElement => menu().querySelector<HTMLElement>(`[data-act="${id}"]`)!;

/** A player at the water: signed in, the chain has answered. */
async function play(over: { pearl?: number; energy?: number; xp?: number } = {}, who: { address?: `0x${string}`; kind?: 'smart' | 'eoa'; xHandle?: string | null; avatarUrl?: string | null } = {}): Promise<void> {
  state.wallet = { address: who.address ?? ANN, kind: who.kind ?? 'smart' };
  state.xHandle = who.xHandle ?? null;
  state.avatarUrl = who.avatarUrl ?? null;
  state.fluentStatus = 'connected';
  env.read = true;
  replaceSave({ ...getSave(), pearl: over.pearl ?? 4900, energy: over.energy ?? TUNING.maxEnergy, energyAt: Date.now(), xp: over.xp ?? 0, refills: { day: 0, count: 0 } });
  await settle();
}

beforeEach(async () => {
  closePop();
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  location.hash = '#/';
  calls.connect = calls.account = calls.logout = 0;
  env.refills = 0;
  await play();
});

// ------------------------------------------------------------------ navigation

describe('the navigation', () => {
  const links = (): HTMLAnchorElement[] => [...header.querySelectorAll<HTMLAnchorElement>('.topnav a')];

  it('is the five destinations, each one press away, in this order', () => {
    expect(links().map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Pond', '#/'],
      ['Hunt', '#/hunt'],
      ['Tackle', '#/tackle'],
      ['Ranks', '#/ranks'],
      ['My Room', '#/room'],
    ]);
    expect(links()).toHaveLength(NAV.length);
    expect($('.topnav')!.getAttribute('aria-label')).toBe('Pages');
    // nothing of the navigation is behind a menu
    expect(header.querySelectorAll('.topnav [aria-haspopup]')).toHaveLength(0);
  });

  it('says "Hunt" and still means Season Hunt', () => {
    const hunt = links().find((a) => a.dataset.nav === 'hunt')!;
    expect(hunt.textContent).toBe('Hunt');
    expect(hunt.getAttribute('aria-label')).toBe('Season Hunt');
    expect(NAV.find((n) => n.id === 'hunt')).toMatchObject({ label: 'Hunt', name: 'Season Hunt' });
  });

  it('marks the open page, and only that one', async () => {
    const lit = (): (string | undefined)[] => links().filter((a) => a.classList.contains('active')).map((a) => a.dataset.nav);
    const current = (): (string | undefined)[] => links().filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.dataset.nav);
    for (const [hash, id] of [['#/', 'pond'], ['#/hunt', 'hunt'], ['#/tackle', 'tackle'], ['#/ranks', 'ranks'], ['#/room', 'room']] as const) {
      location.hash = hash;
      emit();
      await settle();
      expect(lit(), hash).toEqual([id]);
      expect(current(), hash).toEqual([id]);
    }
  });

  it('keeps My Room lit on My Stats, and lights nothing on a page outside the five', async () => {
    location.hash = '#/profile';
    emit();
    await settle();
    expect(links().filter((a) => a.classList.contains('active')).map((a) => a.dataset.nav)).toEqual(['room']);
    for (const hash of [`#/angler/${BOB}`, '#/cup', '#/nowhere']) {
      location.hash = hash;
      emit();
      await settle();
      expect(links().filter((a) => a.classList.contains('active')), hash).toHaveLength(0);
    }
  });
});

// ------------------------------------------------------------------ what is no longer in the header

describe('the header itself', () => {
  it('has three groups: navigation, the game HUD, the utilities', () => {
    expect([...header.children].map((e) => e.className.split(' ')[0])).toEqual(['brand', 'topnav', 'hud', 'header-utils']);
  });

  it('has no time-of-day switch, no volume menu, no name or address and no Log out button of its own', async () => {
    await play({}, { xHandle: 'pond_angler' });
    expect(header.querySelector('[role="radiogroup"], [role="radio"], input[type="range"], input[type="checkbox"]')).toBeNull();
    expect(header.textContent).not.toMatch(/Log out|pond_angler|0x92b7|Morning|Evening|Volume/);
    expect([...header.querySelectorAll('.header-utils > *')].map((e) => e.getAttribute('aria-label'))).toEqual(['Mute sound', 'Settings', 'Account: @pond_angler']);
  });
});

// ------------------------------------------------------------------ the game HUD

describe('the game HUD', () => {
  it('shows the level with its XP, PEARL and energy', async () => {
    await play({ xp: xpForLevel(7) + 30, pearl: 4900, energy: 20 });
    expect(text('.hud-level .k')).toBe('Level Lv 7');
    expect($('.hud-level')!.getAttribute('data-tip')).toBe(`Level 7 · ${xpForLevel(7) + 30} XP · ${xpForLevel(8) - xpForLevel(7) - 30} to level 8`);
    expect($('.hud-level .segbar')).not.toBeNull();
    expect(text('.hud-pearl .v')).toBe('4,900');
    expect(text('.hud-energy .v')).toBe(`20/${TUNING.maxEnergy}`);
    expect(text('.hud-energy .regen')).toBe('full');
    expect($('.hud')!.getAttribute('aria-label')).toBe('Your game');
  });

  it('shortens a large balance and keeps the exact one in the hint and for a screen reader', async () => {
    await play({ pearl: 1_234_567 });
    expect(text('.hud-pearl .v')).toBe('1.23M');
    expect($('.hud-pearl')!.getAttribute('data-tip')).toBe('1,234,567 PEARL exactly');
    expect($('.hud-pearl')!.getAttribute('aria-label')).toBe('1,234,567 PEARL');
  });

  it('counts down to the next point of energy while it is not full', async () => {
    await play({ energy: 3 });
    expect(text('.hud-energy .v')).toBe(`3/${TUNING.maxEnergy}`);
    expect(text('.hud-energy .regen')).toMatch(/^\+1 in \d+:\d\d$/);
    expect($('.hud-energy')!.getAttribute('aria-label')).toBe(`Energy 3 of ${TUNING.maxEnergy}`);
  });
});

describe('Refill', () => {
  const refill = (): HTMLButtonElement | null => $<HTMLButtonElement>('#hud-refill');
  const dialog = (): HTMLElement | null => document.querySelector('dialog.confirm');
  const answer = (label: RegExp): void => [...dialog()!.querySelectorAll('button')].find((b) => label.test(b.textContent ?? ''))!.click();

  it('is not offered while the energy is full', () => {
    expect(refill()).toBeNull();
  });

  it('is offered with its price when there is energy to refill', async () => {
    await play({ energy: 3 });
    expect(refill()!.textContent).toBe(`Refill · + ${TUNING.refillPrice}`);
    expect(refill()!.getAttribute('aria-label')).toBe(`Refill energy for ${TUNING.refillPrice} PEARL`);
    expect(refill()!.disabled).toBe(false);
  });

  it('asks before it spends PEARL, and does nothing on Cancel', async () => {
    await play({ energy: 3, pearl: 4900 });
    refill()!.click();
    await settle();
    expect(dialog()!.textContent).toContain('Refill energy?');
    expect(dialog()!.textContent).toContain(`3 → ${TUNING.maxEnergy}`);
    expect(dialog()!.textContent).toContain(`${TUNING.refillPrice} PEARL`);
    expect(dialog()!.textContent).toContain('4,800');
    answer(/Cancel/);
    await settle();
    expect(env.refills).toBe(0);
    expect(refill()!.disabled).toBe(false);
  });

  it('sends one refill on Confirm, and waits for it without taking a second one', async () => {
    await play({ energy: 3 });
    refill()!.click();
    await settle();
    answer(/^Refill/);
    await settle();
    expect(env.refills).toBe(1);
    expect(refill()!.disabled).toBe(true);
    expect(refill()!.textContent).toBe('Refilling…');
    expect(refill()!.getAttribute('aria-label')).toBe('Refilling energy');
    refill()!.click();
    await settle();
    expect(dialog()).toBeNull();
    expect(env.refills).toBe(1);
    // the transaction is done, and the chain has been read again
    env.settleRefill();
    replaceSave({ ...getSave(), energy: TUNING.maxEnergy, pearl: 4800 });
    await settle();
    expect(refill()).toBeNull();
    expect(text('.hud-pearl .v')).toBe('4,800');
  });

  it('is there but cannot be pressed without the PEARL for it, and says why', async () => {
    await play({ energy: 3, pearl: TUNING.refillPrice - 1 });
    expect(refill()!.disabled).toBe(true);
    expect(refill()!.getAttribute('data-tip')).toBe(`Not enough PEARL: a refill costs ${TUNING.refillPrice} now.`);
  });
});

// ------------------------------------------------------------------ loading and signed out

describe('while the player\'s state is on its way', () => {
  it('draws the HUD blank in its own shape, and says it is loading', async () => {
    env.read = false;
    emit();
    await settle();
    expect(playerLoading(Date.now())).toBe(true);
    expect($('.hud')!.getAttribute('aria-busy')).toBe('true');
    expect($('.hud')!.getAttribute('aria-label')).toBe('Loading your game');
    expect(header.querySelectorAll('.hud .skel').length).toBeGreaterThanOrEqual(5);
    // no number of the game is shown before it is known
    expect(text('.hud-pearl .v')).toMatch(/^0+$/);
    expect($('.hud .hud-refill')?.hasAttribute('disabled') ?? true).toBe(true);
  });

  it('keeps the navigation, the speaker and the gear working', async () => {
    env.read = false;
    emit();
    await settle();
    expect(header.querySelectorAll('.topnav a')).toHaveLength(5);
    expect($('.util-mute')).not.toBeNull();
    expect($<HTMLButtonElement>('.util-settings')!.disabled).toBe(false);
  });

  it('fills in when the chain has answered', async () => {
    env.read = false;
    emit();
    await settle();
    env.read = true;
    replaceSave({ ...getSave(), pearl: 777 });
    await settle();
    expect($('.hud')!.hasAttribute('aria-busy')).toBe(false);
    expect(header.querySelectorAll('.hud .skel')).toHaveLength(0);
    expect(text('.hud-pearl .v')).toBe('777');
  });
});

describe('with nobody signed in', () => {
  beforeEach(async () => {
    state.wallet = null;
    state.xHandle = null;
    state.fluentStatus = 'disconnected';
    emit();
    await settle();
  });

  it('shows no game HUD and no account, only the way in', () => {
    expect($('.hud')).toBeNull();
    expect($('.util-account')).toBeNull();
    expect(playerExpected(Date.now())).toBe(false);
    $<HTMLButtonElement>('.btn-wallet')!.click();
    expect(calls.connect).toBe(1);
  });

  it('still has the navigation, the speaker and Settings', () => {
    expect(header.querySelectorAll('.topnav a')).toHaveLength(5);
    expect($('.util-mute')).not.toBeNull();
    expect($('.util-settings')).not.toBeNull();
  });
});

// ------------------------------------------------------------------ the account menu

describe('the account menu', () => {
  const openMenu = async (): Promise<void> => {
    $('.util-account')!.click();
    await settle();
  };

  it('opens from one small button that carries no name', async () => {
    await play({}, { xHandle: 'pond_angler' });
    expect($('.util-account')!.textContent).toBe('');
    expect($('.util-account')!.getAttribute('aria-haspopup')).toBe('menu');
    await openMenu();
    expect(menuOpen()).toBe(true);
    expect($('.util-account')!.getAttribute('aria-expanded')).toBe('true');
  });

  it('says who is signed in: the X handle, the short address, the kind of account', async () => {
    await play({}, { xHandle: 'pond_angler', kind: 'smart' });
    await openMenu();
    expect(menu().querySelector('.acct-name')!.textContent).toBe('@pond_angler');
    expect(menu().querySelector('.acct-addr')!.textContent).toBe('0x92b7…b8C7');
    expect(menu().querySelector('.acct-type')!.textContent).toBe('Fluent ID');
    expect(items()).toEqual(['My Room', 'My Stats', 'Manage account', 'Copy wallet address', 'View on X', 'View in block explorer', 'Log out']);
    expect(item('x').getAttribute('href')).toBe('https://x.com/pond_angler');
    expect(item('x').getAttribute('rel')).toBe('noopener noreferrer');
    expect(item('explorer').getAttribute('href')).toMatch(new RegExp(`/address/${ANN}$`));
  });

  it('falls back to the short address and the neutral angler when there is no handle and no picture', async () => {
    await play({}, { kind: 'eoa' });
    await openMenu();
    expect(menu().querySelector('.acct-name')!.textContent).toBe('0x92b7…b8C7');
    expect(menu().querySelector('.acct-addr')).toBeNull();
    expect(menu().querySelector('.acct-type')!.textContent).toBe('External wallet');
    expect(items()).not.toContain('View on X');
    expect(menu().querySelector('.acct-face img')).toBeNull();
    expect(menu().querySelector('.acct-face svg')).not.toBeNull();
    expect($('.util-account img')).toBeNull();
  });

  it('shows the picture Fluent Connect reports, and the neutral angler if it does not load', async () => {
    await play({}, { xHandle: 'pond_angler', avatarUrl: 'https://pbs.twimg.com/profile_images/1/a.jpg' });
    const img = $<HTMLImageElement>('.util-account img')!;
    expect(img.getAttribute('src')).toBe('https://pbs.twimg.com/profile_images/1/a.jpg');
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
    img.dispatchEvent(new Event('error'));
    expect($('.util-account img')).toBeNull();
    expect($('.util-account svg')).not.toBeNull();
  });

  it('sets Log out apart at the end', async () => {
    await openMenu();
    const groups = [...menu().querySelectorAll('.pop-group')];
    expect(groups.at(-1)!.querySelectorAll('[role="menuitem"]')).toHaveLength(1);
    expect(item('logout').classList.contains('danger')).toBe(true);
    expect(groups.at(-1)!.contains(item('logout'))).toBe(true);
  });

  it('opens the Fluent account from Manage account, and closes', async () => {
    await openMenu();
    item('manage').click();
    await settle();
    expect(calls.account).toBe(1);
    expect(menuOpen()).toBe(false);
  });

  it('copies the whole wallet address', async () => {
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t: string) => ((copied = t), Promise.resolve()) } });
    await openMenu();
    item('copy').click();
    await settle();
    expect(copied).toBe(ANN);
    expect(menuOpen()).toBe(false);
  });

  it('links My Room and My Stats to their pages', async () => {
    await openMenu();
    expect(item('room').getAttribute('href')).toBe('#/room');
    expect(item('stats').getAttribute('href')).toBe('#/profile');
  });

  it('logs out: the menu closes, the HUD and the account are gone, the way in is back', async () => {
    await play({}, { xHandle: 'pond_angler' });
    await openMenu();
    item('logout').click();
    await settle();
    expect(calls.logout).toBe(1);
    expect(menuOpen()).toBe(false);
    expect($('.hud')).toBeNull();
    expect($('.util-account')).toBeNull();
    expect($('.btn-wallet')).not.toBeNull();
    // nothing of the player is left on the page, in sight or out of it
    expect(document.body.textContent).not.toMatch(/pond_angler|0x92b7/);
    expect(menu().childElementCount).toBe(0);
  });

  it('closes when another account signs in under it, and shows nothing of the last player afterwards', async () => {
    await play({}, { xHandle: 'pond_angler', avatarUrl: 'https://pbs.twimg.com/profile_images/1/a.jpg' });
    await openMenu();
    // the wallet changed in the widget: the app drops what it knew about the person, as play/app.ts does
    state.wallet = { address: BOB, kind: 'eoa' };
    state.xHandle = null;
    state.avatarUrl = null;
    emit();
    await settle();
    expect(menuOpen()).toBe(false);
    expect(document.body.textContent).not.toMatch(/pond_angler|0x92b7/);
    expect(document.body.innerHTML).not.toContain('twimg');
    expect($('.util-account')!.getAttribute('aria-label')).toBe('Account: 0x1111…1111');
    expect($('.util-account img')).toBeNull();
    await openMenu();
    expect(menu().textContent).not.toMatch(/pond_angler|0x92b7/);
    expect(menu().querySelector('.acct-name')!.textContent).toBe('0x1111…1111');
    expect(menu().querySelector('.acct-type')!.textContent).toBe('External wallet');
    expect(items()).not.toContain('View on X');
    expect(item('explorer').getAttribute('href')).toMatch(new RegExp(`/address/${BOB}$`));
  });

  it('is drawn again in place when the handle of the same account arrives late', async () => {
    await openMenu();
    expect(menu().querySelector('.acct-name')!.textContent).toBe('0x92b7…b8C7');
    state.xHandle = 'pond_angler';
    emit();
    await settle();
    expect(menuOpen()).toBe(true);
    expect(menu().querySelector('.acct-name')!.textContent).toBe('@pond_angler');
    expect(items()).toContain('View on X');
  });

  it('stays open while the HUD under it changes', async () => {
    await play({ energy: 3 });
    await openMenu();
    const before = menu();
    replaceSave({ ...getSave(), energy: 4, pearl: 5000, xp: 120 });
    await settle();
    replaceSave({ ...getSave(), energy: 5 });
    await settle();
    expect(menuOpen()).toBe(true);
    expect(menu()).toBe(before);
    expect(text('.hud-energy .v')).toBe(`5/${TUNING.maxEnergy}`);
    expect($('.util-account')!.getAttribute('aria-expanded')).toBe('true');
  });
});
