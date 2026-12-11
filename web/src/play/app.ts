/** Entry of the game: layout, routing (the rules are in play/routes.ts) and render wiring. */
import { fluentWallet } from '../clients';
import { CHAIN_ID, chain, deployment } from '../config';
import { FLUENT_CONFIGURED, disconnectFluent, mountFluent, openFluentAccount, openFluentConnect, type FluentAccountState } from '../fluent';
import { emit, state, subscribe } from '../store';
import { initTackle } from '../tackle/page';
import { h } from '../ui/dom';
import { toast } from '../ui/toast';
import { spaceWouldScroll } from '../ui/keys';
import { initCollection, openCollection, type CollectionView } from './ui/collection';
import { audio, pondAmbience } from '../audio';
import { hearHuntWins } from './winSound';
import { anglerTitle, atAngler, initAngler, refreshAngler } from './ui/angler';
import { initCup, tickCup } from './ui/cup';
import { initHunt, tickHunt } from './ui/hunt';
import { dailyBadge, initDaily } from './ui/daily';
import { initLocalHeader, playerExpected, tickLocalHeader } from './ui/header';
import { initKeepnet } from './ui/keepnet';
import { initLanding } from './ui/landing';
import { initPond, pondBusy, tickPond } from './ui/pond';
import { initRanks, tickRanks } from './ui/ranks';
import { initProfile, wantProfile } from './ui/profile';
import { initMyRoom } from './ui/myRoom';
import { NavMemory, TITLES, guardRoute, parseRoute } from './routes';
import { wantBoard } from './board';
import { initStats } from './ui/stats';
import { catalogMismatches, forgetInventory } from './chain';
import { CHAIN, refresh, refreshStandings } from './ops';
import { initRoomSync, roomSync } from './room';
import { tickDaily } from './daily';
import { replaceSave } from './state';
import { freshSave } from '../game/save';
import { cleanHandle } from '../game/accountName';
import { safeAvatar } from '../game/accountMenu';
import { linkButton } from '../ui/button';
import { setActiveTab, tabs } from '../ui/tabs';

const app = document.getElementById('app')!;

// `/angler/0x…` is the address a Trophy Room is shared by (server/share.ts answers it with a link preview and
// sends a browser here). A host that serves this page there instead is moved on to the room all the same.
{
  const shared = /^\/angler\/(0x[0-9a-fA-F]{40})\/?$/.exec(location.pathname);
  if (shared) location.replace(`/#/angler/${shared[1].toLowerCase()}`);
}

const headerEl = h('header', { class: 'header' });
const sceneEl = h('div', { class: 'scene' });
const controlsEl = h('div', { class: 'controls card' });

// Three tabs beside the water: what is in the net, what today asks for, and everything collected. The special fish
// are a section of the Collection; the Trophy Room, the leaderboard and the player's stats are pages of their own.
type Tab = 'inv' | 'daily' | 'dex';
const TABS: [Tab, string][] = [
  ['inv', 'Keepnet'],
  ['daily', 'Daily'],
  ['dex', 'Collection'],
];
const panels: Record<Tab, HTMLElement> = {
  inv: h('div', { class: 'panel' }),
  daily: h('div', { class: 'panel' }),
  dex: h('div', { class: 'panel' }),
};
/** Where the names other parts of the page ask for lead inside the Collection. */
const SECTIONS: Record<string, CollectionView> = { dex: 'species', species: 'species', special: 'special', achievements: 'achievements' };
/** What used to be a tab or a section and is a page now: a request for the old place is sent to the new one. */
const MOVED: Record<string, string> = { trophy: '#/room', room: '#/room', ranks: '#/ranks', leaderboard: '#/ranks', stats: '#/profile', profile: '#/profile' };
const TAB_KEY = 'onchain-fishing:play-tab';
let tab: Tab = (() => {
  try {
    const t = localStorage.getItem(TAB_KEY);
    return TABS.some(([k]) => k === t) ? (t as Tab) : 'inv';
  } catch {
    return 'inv';
  }
})();
const tabRow = tabs({ label: 'Your catch, the day and the collection', items: TABS.map(([k, label]) => ({ id: k, label })), active: null, onpick: (k) => selectTab(k), class: 'tabs-fill' });
const tabBtns = [...tabRow.querySelectorAll<HTMLElement>('.tab')];
/** The Daily tab carries the day's count, so it can be read without opening it. */
const dailyTab = tabBtns[TABS.findIndex(([k]) => k === 'daily')];
let dailyTabText = '';
function paintDailyTab(): void {
  const b = dailyBadge();
  const text = b ? `Daily ${b.text}` : 'Daily';
  if (text !== dailyTabText) dailyTab.textContent = dailyTabText = text;
  dailyTab.classList.toggle('tab-done', !!b?.complete);
}
// Another part of the page asks for a tab (the daily strip under the Cast button): open it and bring it into view,
// since on a phone the tabs sit under the controls.
window.addEventListener('fishing:open-tab', (e) => {
  const want = (e as CustomEvent<string>).detail;
  if (Object.hasOwn(MOVED, want)) {
    location.hash = MOVED[want];
    return;
  }
  const section = SECTIONS[want];
  const k: Tab | undefined = section ? 'dex' : TABS.find(([t]) => t === want)?.[0];
  if (!k) return;
  // asked for from another page: the pond is opened first
  if (parseRoute(location.hash).page !== 'pond') location.hash = '#/';
  if (section) openCollection(section);
  selectTab(k);
  tabBtns[0].parentElement?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
function selectTab(k: Tab): void {
  tab = k;
  try {
    localStorage.setItem(TAB_KEY, k);
  } catch {
    /* a remembered tab is a convenience only */
  }
  setActiveTab(tabRow, k);
  // on a narrow column keep the chosen tab in sight
  const btn = tabBtns.find((b) => b.dataset.tab === k);
  const nav = btn?.parentElement;
  if (btn && nav) nav.scrollLeft = btn.offsetLeft - (nav.clientWidth - btn.offsetWidth) / 2;
  (Object.keys(panels) as Tab[]).forEach((p) => panels[p].classList.toggle('hidden', p !== k));
}

const landingEl = h('main', { class: 'landing hidden' });
const tackleEl = h('main', { class: 'tackle hidden' });
const cupEl = h('main', { class: 'layout cup hidden' });
const huntEl = h('main', { class: 'layout hunt hidden' });
const statsEl = h('main', { class: 'playstats hidden' });
const profileEl = h('main', { class: 'profile hidden' });
const roomEl = h('main', { class: 'myroom hidden' });
const ranksEl = h('main', { class: 'ranks hidden' });
/** An address that names no page: said plainly, with the way back. */
const lostEl = h(
  'main',
  { class: 'lost hidden' },
  h(
    'section',
    { class: 'card ang-notice' },
    h('h1', { text: 'This page does not exist' }),
    h('p', { class: 'muted', text: 'The address names no page of the game. Check the link you followed, or go back to the water.' }),
    linkButton({ href: '#/', text: 'Back to the pond', variant: 'primary' }),
  ),
);
const anglerEl = h('main', { class: 'angler hidden' });
const pondEl = h(
  'main',
  { class: 'layout' },
  h('div', { class: 'col-left' }, sceneEl, controlsEl),
  h('div', { class: 'col-right card' }, tabRow, ...Object.values(panels)),
);

app.append(
  headerEl,
  landingEl,
  pondEl,
  huntEl,
  cupEl,
  tackleEl,
  ranksEl,
  roomEl,
  profileEl,
  statsEl,
  anglerEl,
  lostEl,
  h(
    'footer',
    { class: 'footer' },
    CHAIN ? `${chain.name} (${CHAIN_ID}) · game ${deployment?.game} · every catch is decided and stored onchain` : 'Local game · progress is saved in this browser · no contracts or transactions',
    // the player's own numbers are on My Stats (#/profile); this one is the browser's telemetry log, for debugging.
    // It is a page of the game, so the front page does not offer it
    h(
      'span',
      { class: 'ft-debug' },
      ' · ',
      h('a', { text: 'Debug telemetry', title: 'What this browser has recorded about your play, for debugging. Nothing is sent anywhere. Your fishing career is in My Room, under My Stats.', attrs: { href: '#/stats' } }),
    ),
  ),
);
selectTab(tab);

/**
 * On the contracts the game is for a signed-in player and the front page is for everybody else. A player (signed
 * in, or on the way in) never stays on the front page; a visitor never gets past it: any page of the game they
 * ask for is remembered and opened once they are in. Signing out leads to the front page at once. Without a way
 * to sign in (the local game, or no Fluent Connect configured) nothing is closed.
 *
 * One page is open to everybody: an angler's public Trophy Room (`#/angler/0x…`), which is made to be shared.
 */
const GATED = CHAIN && FLUENT_CONFIGURED;
let wanted: string | null = null;
let signingOut = false;
function guard(): boolean {
  const at = parseRoute(location.hash);
  const out = guardRoute({ page: at.page, hash: location.hash, gated: !!GATED, player: playerExpected(Date.now()), wanted, signingOut });
  wanted = out.wanted;
  if (out.to === null) return false;
  // leaving a page of the game as a visitor uses up the sign-out, whichever way it went
  if (at.page !== 'landing') signingOut = false;
  history.replaceState(null, '', out.to === '' ? location.pathname + location.search : out.to);
  return true;
}

function route(): void {
  guard();
  let at = parseRoute(location.hash);
  // the same page written another way (a trailing slash, a query): the address bar says it the one way
  if (at.hash !== location.hash && at.page !== 'unknown' && at.page !== 'landing') {
    history.replaceState(history.state, '', at.hash);
    at = parseRoute(location.hash);
  }
  const page = at.page;
  const show = (el: HTMLElement, on: boolean): void => void el.classList.toggle('hidden', !on);
  // entering the site with no page in the address opens the landing; the pond is `#/`
  show(landingEl, page === 'landing');
  document.body.classList.toggle('at-landing', page === 'landing');
  show(pondEl, page === 'pond');
  show(huntEl, page === 'hunt');
  show(tackleEl, page === 'tackle');
  show(ranksEl, page === 'ranks');
  show(roomEl, page === 'room');
  show(profileEl, page === 'stats');
  show(anglerEl, page === 'angler');
  show(cupEl, page === 'cup');
  show(statsEl, page === 'debug');
  show(lostEl, page === 'unknown');
  // the water is heard only at the pond (and only by a player who asked for it)
  pondAmbience.want(page === 'pond');
  // what is read from the chain only while its page is open: the history by water, and the week's table
  wantProfile(page === 'stats');
  wantBoard(page === 'ranks');
  document.title = page === 'angler' ? anglerTitle() : TITLES[page];
  emit();
}

/**
 * Every entry of the browser's history remembers how far it was scrolled (play/routes.ts): a new page opens at its
 * top, and Back returns to where the page was left, so a visit to an angler's room from the leaderboard ends on
 * the row it began from.
 */
const places = new NavMemory();
// the browser's own memory of this would move the page before `hashchange` says which page it is
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
function arrive(leftAt: number, scroll = true): void {
  const at = places.enter(history.state, leftAt);
  if (at.fresh) history.replaceState({ nav: at.seq }, '');
  // the page is drawn after this task (store.emit): it is scrolled once it has its height
  if (scroll) queueMicrotask(() => window.scrollTo(0, at.scroll));
}
window.addEventListener('hashchange', () => {
  const leftAt = window.scrollY;
  route();
  arrive(leftAt);
});

// Space sets the hook and reels. It never scrolls the page as well (ui/keys.ts), on any page of the game: a
// press of it means the same thing everywhere.
window.addEventListener('keydown', (e) => {
  if (spaceWouldScroll(e)) e.preventDefault();
});

// The local game does not depend on the sign-in. On the contracts the connected account is the player.
function onFluentChange(s: FluentAccountState): void {
  state.fluentStatus = s.status;
  const before = state.wallet?.address;
  if (s.status === 'connected' && s.address) state.wallet = fluentWallet(s.address, s.kind);
  else if (s.status === 'disconnected') state.wallet = null;
  // the name the player is shown by, where the page names them (ui/accountLink.ts)
  // both belong to the sign-in as it is now: another account, or none, never keeps the last one's
  if (s.status === 'connected') {
    state.xHandle = cleanHandle(s.xHandle);
    state.avatarUrl = safeAvatar(s.avatarUrl);
  } else if (s.status === 'disconnected') {
    state.xHandle = null;
    state.avatarUrl = null;
  }
  if (CHAIN && state.wallet?.address !== before) {
    if (state.wallet) void refresh().then(refreshStandings);
    else {
      // signed out: back to an empty view
      forgetInventory();
      replaceSave(freshSave(Date.now()));
    }
  }
  emit();
}
if (FLUENT_CONFIGURED) {
  state.fluentStatus = 'restoring';
  mountFluent(onFluentChange, (m) => {
    state.fluentStatus = 'off';
    toast(`Fluent Connect: ${m}`, 'err');
    emit();
  });
}

/** A visitor in somebody's room: nobody is signed in, so the game's header, which is the player's, is not shown. */
const visiting = (): boolean => !!GATED && atAngler() && !playerExpected(Date.now());

const renders = [
  () => document.body.classList.toggle('at-angler-guest', visiting()),
  initLocalHeader(headerEl, {
    connectFluent: openFluentConnect,
    openAccount: openFluentAccount,
    disconnect: () => {
      signingOut = true;
      state.wallet = null;
      state.xHandle = null;
      state.avatarUrl = null;
      if (CHAIN) {
        forgetInventory();
        replaceSave(freshSave(Date.now()));
      }
      emit();
      void disconnectFluent().catch((e) => console.warn('fluent disconnect', e));
    },
  }),
  initPond(sceneEl, controlsEl),
  initKeepnet(panels.inv),
  initDaily(panels.daily, pondBusy),
  paintDailyTab,
  initCollection(panels.dex),
  initTackle(tackleEl, true),
  initLanding(
    landingEl,
    GATED
      ? (page) => {
          wanted = page;
          openFluentConnect();
        }
      : null,
  ),
  initHunt(huntEl),
  initCup(cupEl),
  initStats(statsEl),
  initRanks(ranksEl),
  initMyRoom(roomEl),
  initProfile(profileEl),
  initAngler(anglerEl, visiting),
];
subscribe(() => {
  // the sign-in can finish while the front page is open, and a player can sign out on any page
  if (guard()) {
    route();
    arrive(0);
  }
  renders.forEach((r) => r());
  // the player's own name can arrive after their room was opened
  if (atAngler()) document.title = anglerTitle();
  hearHuntWins();
});
route();
// the entry the site was opened on: it opens at its top
arrive(0, false);
setInterval(() => {
  // a new UTC day: the local game turns the page itself, on the contracts the player's state is read again
  if (tickDaily()) void refresh();
  tickLocalHeader();
  tickRanks();
  tickPond();
  tickCup();
  tickHunt();
}, 1000);

initRoomSync();
// a win that became final while the page was silent is heard at the player's next touch
audio.subscribe(hearHuntWins);

if (CHAIN) {
  void refreshStandings();
  // other tabs, a keeper finishing a cast, or a marketplace trade can change the player's state
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    void refresh();
    void refreshStandings();
    // what another device did to the Trophy Room
    void roomSync.refresh();
    // and what its owner did to the room a visitor has open
    refreshAngler();
  }, 20_000);
  void catalogMismatches()
    .then((diff) => {
      if (diff.length === 0) return;
      console.warn('[catalog] the client and the contracts disagree:', diff);
      toast(`The game data in this client differs from the contracts in ${diff.length} place(s). Numbers on screen may be off; see the console.`, 'err', 12_000);
    })
    .catch((e) => {
      console.warn('catalog check failed', e);
      toast(`Cannot read the game contracts on ${chain.name}. Check the network and reload.`, 'err', 12_000);
    });
}
