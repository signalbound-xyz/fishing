/**
 * The game's own blocks and pages, set up for the catalogue: the local game (no contracts, no sign-in) on a
 * made-up save (./fixtures.ts). Stories only: the game does not import this.
 *
 * The game's pages are written to be set up once per visit (`initPond`, `initKeepnet`, …) and to follow one shared
 * state. So the catalogue sets each of them up once as well, the first time a story asks for it, and every story
 * that shows the block shows that same one. What changes from story to story is the state: `enter` puts the save,
 * the address and the signed-in account of the story in place.
 */
import type { Address } from 'viem';
import type { Save } from '../src/game/types';
import { tickDaily } from '../src/play/daily';
import { previewHunt } from '../src/play/hunt';
import { replaceSave } from '../src/play/state';
import { initCollection, openCollection, type CollectionView } from '../src/play/ui/collection';
import { initDaily } from '../src/play/ui/daily';
import { initLocalHeader, tickLocalHeader } from '../src/play/ui/header';
import { initHunt, tickHunt } from '../src/play/ui/hunt';
import { initKeepnet } from '../src/play/ui/keepnet';
import { initLanding } from '../src/play/ui/landing';
import { initMyRoom } from '../src/play/ui/myRoom';
import { initPond, pondBusy, tickPond } from '../src/play/ui/pond';
import { initProfile, wantProfile } from '../src/play/ui/profile';
import { initRanks, tickRanks } from '../src/play/ui/ranks';
import { emit, state, subscribe } from '../src/store';
import { initTackle } from '../src/tackle/page';
import { h } from '../src/ui/dom';
import { setActiveTab, tabs } from '../src/ui/tabs';
import { toast } from '../src/ui/toast';
import { regular } from './fixtures';

/** The account a story is signed in with. It is nobody's: nothing is ever sent from it. */
export const ME = '0x00000000000000000000000000000000000000a1' as Address;

export interface Setup {
  /** The player of the story. Default: an angler of three weeks (`regular`). */
  save?: (now?: number) => Save;
  /** The address the page thinks it is at: `#/ranks`, `#/room`… Default: the pond, `#/`. An empty one is the front page. */
  at?: string;
  /** Somebody is signed in (the Season Hunt shows the player's own row and prize). */
  signedIn?: boolean;
  /** The made-up Season Hunt week to show (game/fixtures/weekDemo.ts). */
  hunt?: string;
}

const draws: (() => void)[] = [];
const ticks: (() => void)[] = [];
let clock = false;
let shown = '';

/**
 * Puts the state of story `id` in place. Called at the top of every render; it does its work when the story on
 * screen changes and nothing when the same story is drawn again (a control or the time of day was changed), so
 * that what was done in the story so far is kept.
 */
export function enter(id: string, o: Setup = {}): void {
  if (!clock) {
    clock = true;
    subscribe(() => draws.forEach((d) => d()));
    // what the game does once a second (play/app.ts): the day turns, energy comes back, countdowns move
    setInterval(() => {
      tickDaily();
      ticks.forEach((t) => t());
    }, 1000);
  }
  if (shown !== id) {
    shown = id;
    state.wallet = o.signedIn ? { address: ME, kind: 'smart' } : null;
    state.xHandle = o.signedIn ? 'pixel_angler' : null;
    const at = o.at ?? '#/';
    history.replaceState(history.state, '', at === '' ? location.pathname + location.search : at);
    document.body.classList.toggle('at-landing', at === '');
    wantProfile(at === '#/profile');
    replaceSave((o.save ?? regular)());
    if (o.hunt) void previewHunt(o.hunt).then(emit);
  }
  emit();
}

const built = new Map<string, unknown>();
/** Sets a block up the first time it is asked for. */
function once<T>(key: string, build: () => T): T {
  if (!built.has(key)) built.set(key, build());
  return built.get(key) as T;
}
/** A page of the game: its `<main>`, drawn by the function its `init` returns. */
function pageOf(key: string, cls: string, init: (host: HTMLElement) => () => void, tick?: () => void): HTMLElement {
  return once(key, () => {
    const host = h('main', { class: cls });
    draws.push(init(host));
    if (tick) ticks.push(tick);
    return host;
  });
}

// ------------------------------------------------------------------ the pond and what stands beside it

/** The water and the controls under it: one cast flow, as at the pond. */
export function pond(): { scene: HTMLElement; controls: HTMLElement } {
  return once('pond', () => {
    const scene = h('div', { class: 'scene' });
    const controls = h('div', { class: 'controls card' });
    draws.push(initPond(scene, controls));
    ticks.push(tickPond);
    return { scene, controls };
  });
}

const panel = (key: string, init: (host: HTMLElement) => () => void): HTMLElement =>
  once(key, () => {
    const host = h('div', { class: 'panel' });
    draws.push(init(host));
    return host;
  });
export const keepnet = (): HTMLElement => panel('keepnet', initKeepnet);
export const daily = (): HTMLElement => panel('daily', (host) => initDaily(host, pondBusy));
export function collection(view: CollectionView = 'species'): HTMLElement {
  const el = panel('collection', initCollection);
  openCollection(view);
  return el;
}

type Side = 'inv' | 'daily' | 'dex';
/** The right column of the pond: three tabs over the keepnet, the day and the collection (as play/app.ts lays it out). */
export function sideColumn(open: Side = 'inv'): HTMLElement {
  const panels: Record<Side, HTMLElement> = { inv: keepnet(), daily: daily(), dex: collection() };
  const pick = (k: Side): void => {
    setActiveTab(row, k);
    (Object.keys(panels) as Side[]).forEach((p) => panels[p].classList.toggle('hidden', p !== k));
  };
  const row = tabs<Side>({
    label: 'Your catch, the day and the collection',
    items: [
      { id: 'inv', label: 'Keepnet' },
      { id: 'daily', label: 'Daily' },
      { id: 'dex', label: 'Collection' },
    ],
    active: null,
    onpick: pick,
    class: 'tabs-fill',
  });
  pick(open);
  return h('div', { class: 'col-right card' }, row, ...Object.values(panels));
}
/** One of those panels alone, on the card of the right column. */
export function sidePanel(el: HTMLElement): HTMLElement {
  el.classList.remove('hidden');
  return h('div', { class: 'col-right card sb-side' }, el);
}

// ------------------------------------------------------------------ pages

const said = (what: string) => (): void => toast(`${what}: the catalogue has no sign-in`, 'info');
/** The game's header: brand and pages, the player's numbers, sound, settings and the account. */
export const header = (): HTMLElement =>
  once('header', () => {
    const host = h('header', { class: 'header' });
    draws.push(initLocalHeader(host, { connectFluent: said('Connect'), openAccount: said('Account'), disconnect: said('Sign out') }));
    ticks.push(tickLocalHeader);
    return host;
  });
export const tackleShop = (): HTMLElement => pageOf('tackle', 'tackle', (host) => initTackle(host, true));
export const leaderboard = (): HTMLElement => pageOf('ranks', 'ranks', initRanks, tickRanks);
export const trophyRoom = (): HTMLElement => pageOf('room', 'myroom', initMyRoom);
export const myStats = (): HTMLElement => pageOf('profile', 'profile', initProfile);
export const seasonHunt = (): HTMLElement => pageOf('hunt', 'layout hunt', initHunt, tickHunt);
export const landing = (): HTMLElement => pageOf('landing', 'landing', (host) => initLanding(host, null));

/** A whole screen: the header over a page, as the game stacks them. */
export const screen = (...parts: HTMLElement[]): HTMLElement => h('div', { class: 'sb-screen' }, ...parts);

/**
 * A part of a page that is a plain function of the game's state (`locationPicker()`): drawn again whenever the
 * state changes, and only then, so that a hover or an open list is not lost to the game's once-a-second tick.
 */
export function live(build: () => HTMLElement | HTMLElement[], cls = ''): HTMLElement {
  const host = h('div', { class: `sb-live${cls ? ` ${cls}` : ''}` });
  let last = '';
  const draw = (): void => {
    const next = [build()].flat();
    const html = next.map((n) => n.outerHTML).join('');
    if (html === last) return;
    last = html;
    host.replaceChildren(...next);
  };
  draws.push(draw);
  draw();
  return host;
}
