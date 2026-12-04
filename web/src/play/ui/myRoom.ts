/**
 * My Room: the player's own corner of the game, two pages under one header.
 *
 *   #/room      Trophy Room   the saved fish, framed, full width (ui/trophyRoom.ts)
 *   #/profile   My Stats      the fishing career (ui/profile.ts)
 *
 * The header is the same on both: who the player is (the X handle when Fluent Connect knows one, else the short
 * address), their level and the title their water mastery has earned, where their Trophy Room is kept, and the way
 * to share it once it is public. PEARL and energy are not repeated here: the game's header has them.
 */
import { levelOf } from '../../game/economy';
import { handleOf, shortAddress } from '../../game/accountName';
import { allMastery, masterySummary } from '../../game/mastery';
import { state } from '../../store';
import { h, keepFocus, mount, sigOf } from '../../ui/dom';
import { nameSig } from './accountLink';
import { blank, blankBox, whilePlayerLoads } from './skeleton';
import { CHAIN, playerRead, playerVerified } from '../ops';
import { roomHash, roomSync } from '../room';
import { getSave, rev } from '../state';
import { copyLabel, copyRoomLink, renderRoom, roomSig, roomStatus, savedCount } from './trophyRoom';

export type MyPage = 'room' | 'stats';

/** Part of the render signature of both pages: what the shared header draws from. */
export const personalSig = (): unknown => [state.wallet?.address, nameSig(), CHAIN ? roomSync.view() : null, copyLabel()];

/** The two pages of My Room, as tabs. The one that is open is marked for assistive technology. */
function tabs(active: MyPage): HTMLElement {
  const n = savedCount();
  const tab = (id: MyPage, text: string, href: string, count = ''): HTMLElement =>
    h('a', { class: `me-tab${active === id ? ' active' : ''}`, attrs: { href, ...(active === id ? { 'aria-current': 'page' } : {}) } }, text, count ? h('span', { class: 'chip-n', text: count }) : null);
  return h('nav', { class: 'me-tabs', attrs: { 'aria-label': 'My Room' } }, tab('room', 'Trophy Room', '#/room', n ? String(n) : ''), tab('stats', 'My Stats', '#/profile'));
}

/**
 * The header both pages share. `rerender` redraws the page it is on (the Copy link button says "Copied" for a
 * moment).
 */
export function personalHead(active: MyPage, rerender: () => void): HTMLElement[] {
  const w = state.wallet;
  // the level and the title are the account's own: not shown until the chain has answered for it
  const known = playerVerified();
  const s = getSave();
  const handle = w ? handleOf(w.address, { address: w.address, xHandle: state.xHandle }) : null;
  const name = w ? (handle ? `@${handle}` : shortAddress(w.address)) : CHAIN ? 'My Room' : 'Local angler';
  const status = roomStatus();
  const published = CHAIN && !!w && roomSync.view().status === 'synced' && roomSync.view().published;
  return [
    h(
      'header',
      { class: 'me-head' },
      h(
        'div',
        { class: 'me-who' },
        h('h1', { class: 'me-name', text: name, title: w?.address }),
        // with a handle on show, the address is the second line; without one it is the name already
        w && handle ? h('span', { class: 'me-addr muted', text: shortAddress(w.address), title: w.address }) : null,
        known
          ? h(
              'div',
              { class: 'me-facts' },
              h('span', { class: 'badge', text: `Level ${levelOf(s.xp)}` }),
              h('span', { class: 'badge badge-on', text: masterySummary(allMastery(s.dex)).title, title: 'Your water mastery: what you have explored, landed and mastered across the waters. See Collection for each water.' }),
              w || !CHAIN ? h('span', { class: `me-room ${status.cls}`, title: status.title }, h('span', { class: 'k', text: 'Trophy Room' }), status.text) : null,
            )
          : null,
      ),
      published && w
        ? h(
            'div',
            { class: 'me-share' },
            h('button', { class: 'btn btn-sm btn-primary', text: copyLabel('Copy room link'), title: 'The link to your public Trophy Room, to share', attrs: { type: 'button', id: 'me-copy' }, onclick: () => copyRoomLink(rerender) }),
            h('a', { class: 'btn btn-sm', text: 'View as a visitor', attrs: { href: roomHash(w.address) } }),
          )
        : null,
    ),
    tabs(active),
  ];
}

/** While the sign-in is being restored or the account is read: the header's shape, with nothing in it yet. */
export function personalSkeleton(active: MyPage, label: string): HTMLElement[] {
  return [
    h('header', { class: 'me-head', attrs: { 'aria-busy': 'true', 'aria-label': label, role: 'status' } }, h('div', { class: 'me-who' }, h('h1', { class: 'me-name' }, blank('0x0000…0000')), h('div', { class: 'me-facts' }, blank('Level 00'), blank('Explorer of 0 waters')))),
    tabs(active),
  ];
}

/** The Trophy Room page: the header, then the room. */
export function initMyRoom(host: HTMLElement): () => void {
  const draw = mount(
    host,
    () => (location.hash === '#/room' ? sigOf(rev(), playerRead(), playerVerified(), personalSig(), roomSig()) : 'closed'),
    () => (location.hash === '#/room' ? [...personalHead('room', () => redraw()), ...renderRoom(() => redraw())] : []),
    whilePlayerLoads(() => [...personalSkeleton('room', 'Loading your Trophy Room'), blankBox(64), blankBox(320)]),
  );
  // the room is redrawn when a setting is changed and when the chain is read again: the keyboard stays where it was
  const redraw = keepFocus(host, draw);
  return redraw;
}
