/**
 * An angler's public Trophy Room: `#/angler/0x…`. Anybody may open it, signed in or not, and it asks for nothing.
 *
 * What is drawn is read from the chain (play/room.ts, roomRead.ts): the fish the owner saved in the Trophy Rooms
 * contract and holds right now, as the game's contracts describe them, in the design the owner chose and has
 * unlocked. A room that is not published is not drawn, whoever asks; the owner changes theirs on their own page
 * (`#/room`), never here, so this page has no control a visitor could misuse. The wall itself is the same one the
 * owner sees (`gallery`, ui/trophyRoom.ts), without the remove buttons.
 *
 * The room is read again while it is open, and reads can overlap: an answer is only put on screen if no later
 * read has been before it (game/latest.ts), and a read that fails leaves the room on screen marked as possibly
 * behind the chain. Unpublishing takes the page away here; what the chain recorded stays readable on the chain.
 */
import { EXPLORER_URL } from '../../config';
import { QUALITIES, SPECIES } from '../../game/content';
import { latest, type Latest } from '../../game/latest';
import { designOf, parseAddress, roomRecord, type PublicRoom } from '../../game/room';
import { state } from '../../store';
import { fmtWeight, h, icon, mount, sigOf } from '../../ui/dom';
import { accountName, nameSig } from './accountLink';
import { toast } from '../../ui/toast';
import { readPublicRoom, roomLink, type PublicAnswer } from '../room';
import { gallery, galleryState, type Trophy } from './trophyRoom';

const PREFIX = '#/angler/';
/** Is the address bar on an angler's room? */
export const atAngler = (): boolean => location.hash.startsWith(PREFIX);
/** The account the address bar names; null when it names none that could exist. */
export const anglerInHash = (): `0x${string}` | null => (atAngler() ? parseAddress(location.hash.slice(PREFIX.length).split(/[/?]/)[0]) : null);

/**
 * What the page knows about the room in the address bar. `for` is the address it was asked for; `at` is when the
 * answer on screen was read, and `stale` says a later read failed, so it may be behind the chain.
 */
let loaded: { for: string; answer: PublicAnswer | null; at: number; stale: boolean } = { for: '', answer: null, at: 0, stale: false };
/** The reads of the room on screen, in the order they were started: another room starts another count. */
let reads: Latest = latest();
const ui = galleryState();
let copied = '';
let redraw: () => void = () => undefined;

/**
 * Reads the room and puts the answer on screen, unless a later read got there first. `forgiving` keeps what is
 * shown when this read fails (the next one is a moment away) and marks it as possibly old; otherwise the failure
 * is shown, so that a room just opened is never older than that.
 */
function read(address: string, forgiving: boolean): void {
  const room = reads;
  const ticket = room.begin();
  void readPublicRoom(address).then((answer) => {
    // another angler's room is on screen now, or a later read of this one already is
    if (loaded.for !== address || reads !== room || !room.fresh(ticket)) return;
    if (forgiving && answer.state === 'error' && loaded.answer && loaded.answer.state !== 'error') {
      if (!loaded.stale) {
        loaded = { ...loaded, stale: true };
        redraw();
      }
      return;
    }
    room.accept(ticket);
    loaded = { for: address, answer, at: Date.now(), stale: false };
    redraw();
  });
}

function ask(address: string, again = false): void {
  if (loaded.for === address && !again) return;
  // another angler: nothing of the last room stays on screen while this one is on its way, and none of its reads
  // that are still in the air may land here
  if (loaded.for !== address) {
    reads = latest();
    Object.assign(ui, galleryState());
  }
  loaded = { for: address, answer: null, at: 0, stale: false };
  read(address, false);
}

/** Called now and then while the game is open: an open room follows the chain. */
export function refreshAngler(): void {
  if (!atAngler()) return;
  const address = anglerInHash();
  if (address && loaded.for === address && loaded.answer) read(address, true);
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

/** The player's own room, where it is changed. */
const MY_ROOM = '#/room';

/** The way around for somebody who came by a link: the game and the season. */
function nav(): HTMLElement | null {
  if (!isGuest()) return null;
  return h(
    'nav',
    { class: 'ang-nav', attrs: { 'aria-label': 'Onchain Fishing' } },
    h('a', { class: 'brand ang-brand', title: 'About the game', attrs: { href: '#', 'aria-label': 'Onchain Fishing' } }, h('span', { class: 'logo' }, icon('bobber')), h('span', { class: 'wordmark' }, h('span', { class: 'wm-top', text: 'Onchain' }), h('span', { class: 'wm-main', text: 'Fishing' }))),
    h('div', { class: 'spacer' }),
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
      h('h1', { class: 'ang-addr', title: address, text: accountName(address) }),
      h(
        'div',
        { class: 'ang-actions' },
        h('button', { class: 'btn btn-sm btn-primary', text: copied === 'Link' ? 'Copied' : 'Copy room link', attrs: { type: 'button' }, onclick: () => copy(link, 'Link') }),
        h('button', { class: 'btn btn-sm', text: copied === 'Address' ? 'Copied' : 'Copy address', title: address, attrs: { type: 'button' }, onclick: () => copy(address, 'Address') }),
        EXPLORER_URL ? h('a', { class: 'btn btn-sm btn-ghost', text: 'Explorer ↗', title: 'This account in the block explorer', attrs: { href: `${EXPLORER_URL}/address/${address}`, target: '_blank', rel: 'noopener noreferrer' } }) : null,
        mine ? h('a', { class: 'btn btn-sm btn-ghost', text: 'Manage my room', title: 'Remove fish, change the design, unpublish', attrs: { href: MY_ROOM } }) : null,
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

/** The room on screen could not be read again just now: it is what the chain said at `at`, not what it says now. */
function staleNote(address: string): HTMLElement | null {
  if (!loaded.stale) return null;
  const at = new Date(loaded.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return h(
    'div',
    { class: 'room-acct warn', attrs: { role: 'status' } },
    h('span', { class: 'room-state', text: 'Not up to date' }),
    h('span', { class: 'muted small', text: `The chain could not be read just now. This is the room as it was at ${at}: fish may have been added, removed, or the room taken down since.` }),
    h('button', { class: 'btn btn-sm', text: 'Try again', attrs: { type: 'button' }, onclick: () => read(address, true) }),
  );
}

/** The wall of somebody's room: the same gallery its owner sees, with nothing on it that changes the room. */
function wall(room: PublicRoom, all: Trophy[], mine: boolean): HTMLElement {
  const text = mine ? 'Your public room is empty. Tap ☆ Save on a fish in your Keepnet and it hangs here.' : 'No trophies hang here right now. Fish that are sold or transferred leave the room.';
  return gallery({ all, design: room.design, ui, rerender: redraw, label: 'Trophies', empty: h('p', { class: 'empty room-empty', text }), cls: 'ang-room' });
}

function body(): (HTMLElement | null)[] {
  const address = anglerInHash();
  if (!address) return [nav(), notice('That is not an angler’s address', 'A Trophy Room is found by its owner’s wallet address: 0x and forty characters. Check the link you followed.')];
  const answer = loaded.for === address ? loaded.answer : null;
  if (!answer) return [nav(), h('section', { class: 'card ang-notice', attrs: { 'aria-busy': 'true' } }, h('h1', { text: accountName(address) }), h('p', { class: 'muted', text: 'Opening the Trophy Room…' }))];
  const mine = state.wallet?.address.toLowerCase() === address;
  const manage = h('a', { class: 'btn btn-primary', text: 'Open My Trophy Room', attrs: { href: MY_ROOM } });
  switch (answer.state) {
    case 'unpublished':
      return [
        nav(),
        mine
          ? notice('Your Trophy Room is private', 'Nobody else can see it. Publish it from My Trophy Room and this link will show the fish you saved.', manage)
          : notice(`${accountName(address)} has no public Trophy Room`, 'This angler has not published a room, or has taken it down. Fish are only shown when their owner chooses to show them.'),
      ];
    case 'unavailable':
      return [nav(), notice('Trophy Rooms are not on this network yet', 'Public rooms live in a contract that is not deployed here. Trophies saved in the game stay with their owners.')];
    case 'error':
      return [nav(), notice('The Trophy Room could not be opened', answer.message, h('button', { class: 'btn btn-primary', text: 'Try again', attrs: { type: 'button' }, onclick: () => (ask(address, true), redraw()) }))];
    case 'room': {
      const list = trophies(answer.room);
      return [nav(), header(address, answer.room, list), staleNote(address), wall(answer.room, list, mine)];
    }
  }
}

/** The title of the browser tab while a room is open. */
export function anglerTitle(): string {
  const address = anglerInHash();
  return address ? `${accountName(address)} · Trophy Room · Onchain Fishing` : 'Trophy Room · Onchain Fishing';
}

export function initAngler(host: HTMLElement, guest: () => boolean): () => void {
  isGuest = guest;
  redraw = mount(
    host,
    () => sigOf(location.hash, loaded.for, loaded.answer, loaded.stale, ui, copied, state.wallet?.address, isGuest(), nameSig()),
    () => body(),
  );
  let open = false;
  return () => {
    const entered = atAngler() && !open;
    open = atAngler();
    if (!open) return;
    const address = anglerInHash();
    // coming back to a room that was read before: what it was is shown at once, and read again
    if (address && entered && loaded.for === address && loaded.answer) read(address, false);
    else if (address) ask(address);
    redraw();
  };
}
