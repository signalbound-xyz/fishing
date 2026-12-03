/** Entry of the local game: layout, routing and render wiring. No contracts and no RPC are involved. */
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
import { atLanding, initLanding } from './ui/landing';
import { initPond, pondBusy, tickPond } from './ui/pond';
import { tickRanks } from './ui/ranks';
import { initProfile } from './ui/profile';
import { initStats } from './ui/stats';
import { catalogMismatches, forgetInventory } from './chain';
import { wantCareer } from './career';
import { CHAIN, refresh, refreshStandings } from './ops';
import { initRoomSync, roomSync } from './room';
import { tickDaily } from './daily';
import { replaceSave } from './state';
import { freshSave } from '../game/save';
import { cleanHandle } from '../game/accountName';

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

// Three tabs beside the water: what is in the net, what today asks for, and everything collected. The trophies and
// the special fish are sections of the Collection; the week's log is on the Stats page.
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
/** Where the names other parts of the page ask for lead, the two former tabs among them. */
const SECTIONS: Record<string, CollectionView> = { dex: 'species', species: 'species', trophy: 'room', special: 'special', achievements: 'achievements' };
const TAB_KEY = 'onchain-fishing:play-tab';
let tab: Tab = (() => {
  try {
    const t = localStorage.getItem(TAB_KEY);
    return TABS.some(([k]) => k === t) ? (t as Tab) : 'inv';
  } catch {
    return 'inv';
  }
})();
const tabBtns = TABS.map(([k, label]) => h('button', { class: 'tab', text: label, attrs: { role: 'tab', 'data-tab': k }, onclick: () => selectTab(k) }));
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
  // the week's log moved to the Stats page
  if (want === 'ranks') {
    location.hash = '#/profile';
    return;
  }
  const section = SECTIONS[want];
  const k: Tab | undefined = section ? 'dex' : TABS.find(([t]) => t === want)?.[0];
  if (!k) return;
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
  tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === k));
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
const anglerEl = h('main', { class: 'angler hidden' });
const pondEl = h(
  'main',
  { class: 'layout' },
  h('div', { class: 'col-left' }, sceneEl, controlsEl),
  h('div', { class: 'col-right card' }, h('nav', { class: 'tabs', attrs: { role: 'tablist' } }, tabBtns), ...Object.values(panels)),
);

app.append(
  headerEl,
  landingEl,
  pondEl,
  huntEl,
  cupEl,
  tackleEl,
  profileEl,
  statsEl,
  anglerEl,
  h(
    'footer',
    { class: 'footer' },
    CHAIN ? `${chain.name} (${CHAIN_ID}) · game ${deployment?.game} · every catch is decided and stored onchain` : 'Local game · progress is saved in this browser · no contracts or transactions',
    // the player's own numbers are on the Stats page (#/profile); this one is the browser's telemetry log, for debugging.
    // It is a page of the game, so the front page does not offer it
    h(
      'span',
      { class: 'ft-debug' },
      ' · ',
      h('a', { text: 'Debug telemetry', title: 'What this browser has recorded about your play, for debugging. Nothing is sent anywhere. Your fishing career is on the Stats page.', attrs: { href: '#/stats' } }),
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
  const player = playerExpected(Date.now());
  if (atLanding()) {
    if (!player) return false;
    history.replaceState(null, '', wanted ?? '#/');
    wanted = null;
    return true;
  }
  if (!GATED || player || atAngler()) return false;
  // after an explicit sign-out the next sign-in starts at the pond, not where the last player left off
  wanted = signingOut ? null : location.hash;
  signingOut = false;
  history.replaceState(null, '', location.pathname + location.search);
  return true;
}

function route(): void {
  guard();
  const tackle = location.hash === '#/tackle';
  const cup = location.hash === '#/cup';
  const hunt = location.hash === '#/hunt';
  const stats = location.hash === '#/stats';
  const profile = location.hash === '#/profile';
  const angler = atAngler();
  // entering the site with no page in the address opens the landing; the pond is `#/`
  const landing = atLanding();
  landingEl.classList.toggle('hidden', !landing);
  document.body.classList.toggle('at-landing', landing);
  pondEl.classList.toggle('hidden', landing || tackle || cup || hunt || stats || profile || angler);
  anglerEl.classList.toggle('hidden', !angler);
  // the water is heard only at the pond (and only by a player who asked for it)
  pondAmbience.want(!pondEl.classList.contains('hidden'));
  statsEl.classList.toggle('hidden', !stats);
  profileEl.classList.toggle('hidden', !profile);
  // the history by water is read from the chain only while its page is open
  wantCareer(profile);
  cupEl.classList.toggle('hidden', !cup);
  huntEl.classList.toggle('hidden', !hunt);
  tackleEl.classList.toggle('hidden', !tackle);
  document.title = angler ? anglerTitle() : tackle ? 'Tackle · Onchain Fishing' : hunt ? 'Season Hunt · Onchain Fishing' : cup ? 'Legacy tournaments · Onchain Fishing' : profile ? 'My Stats · Onchain Fishing' : stats ? 'Debug telemetry · Onchain Fishing' : 'Onchain Fishing';
  emit();
}
window.addEventListener('hashchange', () => {
  route();
  window.scrollTo(0, 0);
});

// Space sets the hook and reels. Where the game is played it never scrolls the page as well (ui/keys.ts):
// not while the float is out, not after a fight. Elsewhere it is the browser's own key.
window.addEventListener('keydown', (e) => {
  const atWater = !pondEl.classList.contains('hidden') || !cupEl.classList.contains('hidden');
  if (atWater && spaceWouldScroll(e)) e.preventDefault();
});

// The local game does not depend on the sign-in. On the contracts the connected account is the player.
function onFluentChange(s: FluentAccountState): void {
  state.fluentStatus = s.status;
  const before = state.wallet?.address;
  if (s.status === 'connected' && s.address) state.wallet = fluentWallet(s.address, s.kind);
  else if (s.status === 'disconnected') state.wallet = null;
  // the name the player is shown by, where the page names them (ui/accountLink.ts)
  if (s.status === 'connected') state.xHandle = cleanHandle(s.xHandle);
  else if (s.status === 'disconnected') state.xHandle = null;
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
  initProfile(profileEl),
  initAngler(anglerEl, visiting),
];
subscribe(() => {
  // the sign-in can finish while the front page is open, and a player can sign out on any page
  if (guard()) {
    route();
    window.scrollTo(0, 0);
  }
  renders.forEach((r) => r());
  // the player's own name can arrive after their room was opened
  if (atAngler()) document.title = anglerTitle();
  hearHuntWins();
});
route();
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
