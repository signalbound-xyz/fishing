/**
 * An angler's public Trophy Room: `#/angler/0x…`. Anybody may open it, signed in or not, and it asks for nothing.
 *
 * What is drawn is read from the chain (play/room.ts, roomRead.ts): the fish the owner saved in the Trophy Rooms
 * contract and holds right now, as the game's contracts describe them, in the design the owner chose and has
 * unlocked. A room that is not published is not drawn, whoever asks; the owner changes theirs in the Collection,
 * never here, so this page has no control a visitor could misuse.
 */
import { EXPLORER_URL } from '../../config';
import { LOCATIONS, QUALITIES, SPECIES } from '../../game/content';
import { ALL, TROPHY_PAGE, pageOf, type TrophySort } from '../../game/favorites';
import { designOf, parseAddress, roomRecord, type PublicRoom } from '../../game/room';
import { RARITY_NAMES } from '../../i18n';
import { state } from '../../store';
import { fmtWeight, h, icon, mount, shortAddr, sigOf } from '../../ui/dom';
import { dropdown } from '../../ui/dropdown';
import { toast } from '../../ui/toast';
import { readPublicRoom, roomLink, type PublicAnswer } from '../room';
import { frame, type Trophy } from './trophyRoom';

const PREFIX = '#/angler/';
/** Is the address bar on an angler's room? */
export const atAngler = (): boolean => location.hash.startsWith(PREFIX);
/** The account the address bar names; null when it names none that could exist. */
export const anglerInHash = (): `0x${string}` | null => (atAngler() ? parseAddress(location.hash.slice(PREFIX.length).split(/[/?]/)[0]) : null);

const SORTS: [TrophySort, string][] = [
  ['date', 'Newest'],
  ['rarity', 'Rarest'],
  ['weight', 'Heaviest'],
  ['value', 'Most valuable'],
];
const ORDER: Record<TrophySort, (a: Trophy, b: Trophy) => number> = {
  date: (a, b) => b.caughtAt - a.caughtAt,
  rarity: (a, b) => b.rarity - a.rarity || b.weight - a.weight,
  weight: (a, b) => b.weight - a.weight,
  value: (a, b) => b.value - a.value,
};

/** What the page knows about the room in the address bar. `for` is the address it was asked for. */
let loaded: { for: string; answer: PublicAnswer | null } = { for: '', answer: null };
const ui = { sort: 'date' as TrophySort, rarity: ALL, location: ALL, shown: TROPHY_PAGE };
let copied = '';
let redraw: () => void = () => undefined;

function ask(address: string, again = false): void {
  if (loaded.for === address && !again) return;
  // another angler: nothing of the last room stays on screen while this one is on its way
  loaded = { for: address, answer: null };
  Object.assign(ui, { sort: 'date', rarity: ALL, location: ALL, shown: TROPHY_PAGE });
  void readPublicRoom(address).then((answer) => {
    if (loaded.for !== address) return;
    loaded = { for: address, answer };
    redraw();
  });
}

/**
 * Reads the room that is on screen once more, leaving it on screen meanwhile: its owner may have saved a fish,
 * published it or taken it down since. `forgiving` keeps what is shown when this read fails (the next one is a
 * moment away); otherwise the failure is shown, so that a room is never older than the last time it was opened.
 */
function reread(address: string, forgiving: boolean): void {
  void readPublicRoom(address).then((answer) => {
    if (loaded.for !== address) return;
    if (forgiving && answer.state === 'error' && loaded.answer) return;
    loaded = { for: address, answer };
    redraw();
  });
}

/** Called now and then while the game is open: an open room follows the chain. */
export function refreshAngler(): void {
  if (!atAngler()) return;
  const address = anglerInHash();
  if (address && loaded.for === address && loaded.answer) reread(address, true);
}

const trophies = (room: PublicRoom): Trophy[] =>
  room.fish.map((f) => ({
    id: f.id,
    speciesId: f.speciesId,
    rarity: SPECIES[f.speciesId]?.rarity ?? 0,
    weight: f.weight,
    quality: QUALITIES[f.quality] ?? 'B',
    locationId: f.locationId,
    caughtAt: f.caughtAt * 1000,
    value: f.value,
    special: !!SPECIES[f.speciesId]?.special,
    record: roomRecord(room.records, f),
  }));

function copy(text: string, what: string): void {
  void navigator.clipboard
    ?.writeText(text)
    .then(() => {
      copied = what;
      redraw();
      toast(`${what} copied`, 'ok');
      setTimeout(() => {
        copied = '';
        redraw();
      }, 2000);
    })
    .catch(() => toast(`Could not copy. ${text}`, 'info', 9000));
}

/** With nobody signed in the game's header is not on the page (app.ts): the room brings its own way around. */
let isGuest: () => boolean = () => false;

/** To the player's own room: the pond first, then its Collection tab, once the page has turned. */
function manageMine(): void {
  window.addEventListener('hashchange', () => setTimeout(() => window.dispatchEvent(new CustomEvent('fishing:open-tab', { detail: 'trophy' })), 0), { once: true });
}

/** The way around for somebody who came by a link: the game and the season. */
function nav(): HTMLElement | null {
  if (!isGuest()) return null;
  return h(
    'nav',
    { class: 'ang-nav', attrs: { 'aria-label': 'Onchain Fishing' } },
    h('a', { class: 'brand ang-brand', title: 'About the game', attrs: { href: '#', 'aria-label': 'Onchain Fishing' } }, h('span', { class: 'logo' }, icon('bobber')), h('span', { class: 'wordmark' }, h('span', { class: 'wm-top', text: 'Onchain' }), h('span', { class: 'wm-main', text: 'Fishing' }))),
    h('div', { class: 'spacer' }),
    h('a', { class: 'btn btn-sm', text: 'Season Hunt', attrs: { href: '#/hunt' } }),
    h('a', { class: 'btn btn-sm btn-primary', text: 'Play the game', attrs: { href: '#' } }),
  );
}

function notice(title: string, text: string, ...more: (Node | null)[]): HTMLElement {
  return h('section', { class: 'card ang-notice' }, h('h1', { text: title }), h('p', { class: 'muted', text }), ...more);
}

function header(address: string, room: PublicRoom, list: Trophy[]): HTMLElement {
  const mine = state.wallet?.address.toLowerCase() === address;
  const species = new Set(list.map((t) => t.speciesId)).size;
  const best = room.records.overall;
  const design = designOf(room.design);
  const stat = (k: string, v: string, title?: string): HTMLElement => h('div', { class: 'ang-stat', title }, h('span', { class: 'k', text: k }), h('span', { class: 'v', text: v }));
  const link = roomLink(address);
  return h(
    'header',
    { class: 'ang-head' },
    h(
      'div',
      { class: 'ang-who' },
      h('span', { class: 'ang-kicker', text: mine ? 'Your public Trophy Room' : 'Trophy Room of' }),
      h('h1', { class: 'ang-addr', title: address, text: shortAddr(address) }),
      h(
        'div',
        { class: 'ang-actions' },
        h('button', { class: 'btn btn-sm btn-primary', text: copied === 'Link' ? 'Copied' : 'Copy room link', attrs: { type: 'button' }, onclick: () => copy(link, 'Link') }),
        h('button', { class: 'btn btn-sm', text: copied === 'Address' ? 'Copied' : 'Copy address', title: address, attrs: { type: 'button' }, onclick: () => copy(address, 'Address') }),
        EXPLORER_URL ? h('a', { class: 'btn btn-sm btn-ghost', text: 'Explorer ↗', title: 'This account in the block explorer', attrs: { href: `${EXPLORER_URL}/address/${address}`, target: '_blank', rel: 'noopener noreferrer' } }) : null,
        mine ? h('a', { class: 'btn btn-sm btn-ghost', text: 'Manage my room', title: 'Save and remove fish, change the design, unpublish', attrs: { href: '#/' }, onclick: manageMine }) : null,
      ),
    ),
    h(
      'div',
      { class: 'ang-stats' },
      stat('Trophies', String(list.length)),
      stat('Species', String(species)),
      best && SPECIES[best.speciesId] ? stat('Personal best', `${SPECIES[best.speciesId].name} · ${fmtWeight(best.weight)}`, 'The heaviest fish this angler has ever landed, by the game contract’s own record') : null,
      stat('Room', design.name, design.about),
    ),
  );
}

function gallery(room: PublicRoom, all: Trophy[], mine: boolean): HTMLElement {
  if (all.length === 0) {
    const text = mine ? 'Your public room is empty. Tap ☆ Save on a fish in your Keepnet and it hangs here.' : 'No trophies hang here right now. Fish that are sold or transferred leave the room.';
    return h('section', { class: 'room ang-room', attrs: { 'data-design': room.design } }, h('p', { class: 'empty room-empty', text }));
  }
  const rarities = [...new Set(all.map((t) => t.rarity))].sort((a, b) => a - b);
  const places = [...new Set(all.map((t) => t.locationId))].sort((a, b) => a - b);
  if (!rarities.includes(ui.rarity)) ui.rarity = ALL;
  if (!places.includes(ui.location)) ui.location = ALL;
  const list = all.filter((t) => (ui.rarity === ALL || t.rarity === ui.rarity) && (ui.location === ALL || t.locationId === ui.location)).sort(ORDER[ui.sort]);
  const page = pageOf(list, ui.shown);
  const pick = (change: () => void): void => {
    change();
    ui.shown = TROPHY_PAGE;
    redraw();
  };
  const select = <T extends string | number>(name: string, value: T, options: [T, string][], onPick: (v: string) => void): HTMLElement =>
    dropdown({ label: name, value: String(value), small: true, options: options.map(([v, text]) => ({ value: String(v), label: text })), onPick });
  return h(
    'section',
    { class: 'room ang-room', attrs: { 'aria-label': 'Trophies', 'data-design': room.design } },
    h(
      'div',
      { class: 'toolbar' },
      h('span', { class: 'muted small', attrs: { role: 'status' }, text: list.length !== all.length ? `${list.length} of ${all.length} match` : 'Tap a fish for its details' }),
      h('div', { class: 'spacer' }),
      select('Sort', ui.sort, SORTS, (v) => pick(() => (ui.sort = v as TrophySort))),
      select('Rarity', ui.rarity, [[ALL, 'All rarities'], ...rarities.map((r) => [r, RARITY_NAMES[r]] as [number, string])], (v) => pick(() => (ui.rarity = Number(v)))),
      select('Location', ui.location, [[ALL, 'All locations'], ...places.map((l) => [l, LOCATIONS[l]?.name ?? `Location ${l}`] as [number, string])], (v) => pick(() => (ui.location = Number(v)))),
    ),
    list.length === 0 ? h('p', { class: 'empty', text: 'No trophies match these filters.' }) : h('div', { class: 'room-grid' }, page.items.map((t) => frame(t, undefined, true))),
    page.rest > 0
      ? h(
          'div',
          { class: 'room-more' },
          h('span', { class: 'muted small', text: `Showing ${page.items.length} of ${list.length}` }),
          h('button', {
            class: 'btn btn-sm',
            text: `Load more (${page.next})`,
            attrs: { type: 'button', 'aria-label': `Load ${page.next} more trophies, ${page.rest} not shown yet` },
            onclick: () => {
              ui.shown = page.items.length + TROPHY_PAGE;
              redraw();
            },
          }),
        )
      : null,
  );
}

function body(): (HTMLElement | null)[] {
  const address = anglerInHash();
  if (!address) return [nav(), notice('That is not an angler’s address', 'A Trophy Room is found by its owner’s wallet address: 0x and forty characters. Check the link you followed.')];
  const answer = loaded.for === address ? loaded.answer : null;
  if (!answer) return [nav(), h('section', { class: 'card ang-notice', attrs: { 'aria-busy': 'true' } }, h('h1', { text: shortAddr(address) }), h('p', { class: 'muted', text: 'Opening the Trophy Room…' }))];
  const mine = state.wallet?.address.toLowerCase() === address;
  const manage = h('a', { class: 'btn btn-primary', text: 'Open My Trophy Room', attrs: { href: '#/' }, onclick: manageMine });
  switch (answer.state) {
    case 'unpublished':
      return [
        nav(),
        mine
          ? notice('Your Trophy Room is private', 'Nobody else can see it. Publish it from My Trophy Room and this link will show the fish you saved.', manage)
          : notice(`${shortAddr(address)} has no public Trophy Room`, 'This angler has not published a room, or has taken it down. Fish are only shown when their owner chooses to show them.'),
      ];
    case 'unavailable':
      return [nav(), notice('Trophy Rooms are not on this network yet', 'Public rooms live in a contract that is not deployed here. Trophies saved in the game stay with their owners.')];
    case 'error':
      return [nav(), notice('The Trophy Room could not be opened', answer.message, h('button', { class: 'btn btn-primary', text: 'Try again', attrs: { type: 'button' }, onclick: () => (ask(address, true), redraw()) }))];
    case 'room': {
      const list = trophies(answer.room);
      return [nav(), header(address, answer.room, list), gallery(answer.room, list, mine)];
    }
  }
}

/** The title of the browser tab while a room is open. */
export function anglerTitle(): string {
  const address = anglerInHash();
  return address ? `${shortAddr(address)} · Trophy Room · Onchain Fishing` : 'Trophy Room · Onchain Fishing';
}

export function initAngler(host: HTMLElement, guest: () => boolean): () => void {
  isGuest = guest;
  redraw = mount(
    host,
    () => sigOf(location.hash, loaded.for, loaded.answer, ui, copied, state.wallet?.address, isGuest()),
    () => body(),
  );
  let open = false;
  return () => {
    const entered = atAngler() && !open;
    open = atAngler();
    if (!open) return;
    const address = anglerInHash();
    // coming back to a room that was read before: what it was is shown at once, and read again
    if (address && entered && loaded.for === address && loaded.answer) reread(address, false);
    else if (address) ask(address);
    redraw();
  };
}
