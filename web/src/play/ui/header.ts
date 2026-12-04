/**
 * Header: three groups, read left to right.
 *
 *   brand and navigation   the five destinations of the game (play/routes.ts)
 *   the game HUD           level and XP, PEARL, energy and Refill (ui/hud.ts)
 *   utilities              a speaker that mutes, a gear for Settings (ui/settingsMenu.ts), the account menu
 *                          (ui/accountMenu.ts), or the way in for a visitor
 *
 * The time of day, the volume and the ambience are behind the gear; the player's name, the account's actions and
 * Log out are behind the account button. The lifetime numbers are in My Room, under My Stats (ui/profile.ts).
 */
import { energyNow } from '../../game/actions';
import { emit, state } from '../../store';
import { h, icon, mount, sigOf } from '../../ui/dom';
import { fluentButton, type HeaderHandlers } from '../../ui/header';
import { CHAIN, playerRead } from '../ops';
import { NAV, parseRoute } from '../routes';
import { getSave, rev } from '../state';
import { accountButton, accountButtonSig } from './accountMenu';
import { forgetHudShape, hudBusy, loadingHud, playerHud, rememberedPlayer, tickHud } from './hud';
import { levelShow } from './levelup';
import { quickMute, settingsButton, utilSig } from './settingsMenu';

/** If the sign-in has not come back by then, the header stops waiting and offers to connect. */
const RESTORE_WAIT_MS = 15_000;
/** The same for an account that is being prepared after its login: it can fail to, and the way in must come back. */
const CONNECT_WAIT_MS = 20_000;
const bootAt = Date.now();
/** When the widget began preparing the account ("connecting"); null while it is not. */
let connectingSince: number | null = null;

/**
 * The player's own numbers are not known yet: the account's first read is on its way, or the session of a
 * browser that was signed in last time is still being restored. Other blocks that show the player's state
 * (the hunt's odds calculator) wait on the same rule, so the page fills in together.
 */
export function playerLoading(now: number): boolean {
  return loading(now);
}

/**
 * Somebody is signed in here, or is about to be (the session of a browser that was signed in last time is being
 * restored). The front page is for visitors: with a player expected, the site opens straight into the game.
 */
export function playerExpected(now: number): boolean {
  return CHAIN && (!!state.wallet || loading(now));
}

function loading(now: number): boolean {
  if (!CHAIN) return false;
  if (state.fluentStatus !== 'connecting') connectingSince = null;
  if (state.wallet) return !playerRead();
  // the login is done and its account is on the way: the player is as good as signed in, the numbers are not here yet
  if (state.fluentStatus === 'connecting') {
    if (connectingSince === null) {
      connectingSince = now;
      setTimeout(emit, CONNECT_WAIT_MS + 50);
    }
    return now - connectingSince < CONNECT_WAIT_MS;
  }
  return state.fluentStatus === 'restoring' && rememberedPlayer() && now - bootAt < RESTORE_WAIT_MS;
}

export function initLocalHeader(host: HTMLElement, on: HeaderHandlers): () => void {
  if (loading(bootAt)) setTimeout(emit, RESTORE_WAIT_MS + 50);
  return mount(
    host,
    () => sigOf(rev(), energyNow(getSave(), Date.now()), state.wallet?.address, state.fluentStatus, location.hash, hudBusy(), utilSig(), levelShow(Date.now()) !== null, loading(Date.now()), accountButtonSig()),
    () => render(on),
  );
}

export function tickLocalHeader(): void {
  tickHud();
}

/** Brand and navigation: the five destinations, the open one marked. */
function headerNavigation(player: boolean): HTMLElement[] {
  // My Room stays lit on both of its pages; a page outside the five (a public room, the tournaments) lights none
  const lit = parseRoute(location.hash).nav;
  const links = NAV.map((n) =>
    // the navigation says "Hunt"; the page it opens keeps its full name, and so does what a screen reader says
    h('a', { class: lit === n.id ? 'active' : '', text: n.label, attrs: { href: n.href, 'data-nav': n.id, ...(n.name !== n.label ? { 'aria-label': n.name } : {}), ...(lit === n.id ? { 'aria-current': 'page' } : {}) } }),
  );
  return [
    h(
      'a',
      // the front page is for visitors: a signed-in player's way "home" is the pond
      { class: 'brand', title: player ? 'Onchain Fishing' : 'About the game', attrs: { href: player ? '#/' : '#', 'aria-label': 'Onchain Fishing' } },
      h('span', { class: 'logo' }, icon('bobber')),
      h('span', { class: 'wordmark' }, h('span', { class: 'wm-top', text: 'Onchain' }), h('span', { class: 'wm-main', text: 'Fishing' })),
    ),
    h('nav', { class: 'topnav', attrs: { 'aria-label': 'Pages' } }, links),
  ];
}

/** The far right: sound, settings, and the account (or, for a visitor on the contracts, the way in). */
function utilities(on: HeaderHandlers, wait: boolean): HTMLElement {
  const signedOut = CHAIN && !state.wallet;
  return h(
    'div',
    { class: 'header-utils', attrs: { role: 'group', 'aria-label': 'Sound, settings and account' } },
    quickMute('header'),
    settingsButton('header'),
    // while the sign-in is on its way there is no account to open a menu for yet: its place is kept
    wait && signedOut ? h('span', { class: 'util-btn util-account skel', attrs: { 'aria-hidden': 'true' } }) : signedOut ? fluentButton(on) : accountButton(on),
  );
}

function render(on: HeaderHandlers): HTMLElement[] {
  const now = Date.now();
  const wait = loading(now);
  const head = headerNavigation(!!state.wallet || wait);
  if (wait) return [...head, loadingHud(), utilities(on, true)];
  // on the contracts the numbers belong to an account: with nobody signed in there is nothing to show but the way in
  if (CHAIN && !state.wallet) {
    if (state.fluentStatus !== 'restoring' && state.fluentStatus !== 'connecting') forgetHudShape();
    return [...head, utilities(on, false)];
  }
  return [...head, playerHud(now), utilities(on, false)];
}
