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
import { button, linkButton } from '../../ui/button';
import { badge } from '../../ui/badge';
import { tabs } from '../../ui/tabs';

export type MyPage = 'room' | 'stats';

/** Part of the render signature of both pages: what the shared header draws from. */
export const personalSig = (): unknown => [state.wallet?.address, nameSig(), CHAIN ? roomSync.view() : null, copyLabel()];

/** The two pages of My Room, as tabs. The one that is open is marked for assistive technology. */
function pageTabs(active: MyPage): HTMLElement {
  const n = savedCount();
  return tabs({
    label: 'My Room',
    items: [
      { id: 'room', label: 'Trophy Room', href: '#/room', count: n ? String(n) : '' },
      { id: 'stats', label: 'My Stats', href: '#/profile' },
    ],
    active,
    class: 'me-tabs',
  });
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
              badge(`Level ${levelOf(s.xp)}`),
              badge(masterySummary(allMastery(s.dex)).title, { tone: 'ok', title: 'Your water mastery: what you have explored, landed and mastered across the waters. See Collection for each water.' }),
              w || !CHAIN ? badge(status.text, { tone: status.cls === 'warn' ? 'danger' : status.cls === 'public' ? 'accent' : 'neutral', title: status.title, class: 'me-room' }, h('span', { class: 'k', text: 'Trophy Room ' })) : null,
            )
          : null,
      ),
      published && w
        ? h(
            'div',
            { class: 'me-share' },
            button({ text: copyLabel('Copy room link'), variant: 'primary', size: 'sm', title: 'The link to your public Trophy Room, to share', id: 'me-copy', onclick: () => copyRoomLink(rerender) }),
            linkButton({ href: roomHash(w.address), text: 'View as a visitor', size: 'sm' }),
          )
        : null,
    ),
    pageTabs(active),
  ];
}

/** While the sign-in is being restored or the account is read: the header's shape, with nothing in it yet. */
export function personalSkeleton(active: MyPage, label: string): HTMLElement[] {
  return [
    h('header', { class: 'me-head', attrs: { 'aria-busy': 'true', 'aria-label': label, role: 'status' } }, h('div', { class: 'me-who' }, h('h1', { class: 'me-name' }, blank('0x0000…0000')), h('div', { class: 'me-facts' }, blank('Level 00'), blank('Explorer of 0 waters')))),
    pageTabs(active),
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
