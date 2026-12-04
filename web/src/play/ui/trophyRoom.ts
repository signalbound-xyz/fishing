/**
 * The Trophy Room: every saved fish of the keepnet, framed. There is one action that fills it (☆ Save, on a keepnet
 * card or on the card of a fresh catch) and one that empties it (★ Remove from favorites, on the frame). What is
 * saved is here, and what is here is protected from selling.
 *
 * The player's own room is a page of its own (`#/room`, ui/myRoom.ts) and an angler's public room is another
 * (`#/angler/0x…`, ui/angler.ts). Both are drawn by the same `gallery` from plain data (`Trophy`), so a room looks
 * the same to its owner and to a visitor; the only difference is the remove button, which a visitor's frame never
 * gets.
 *
 * A large room is drawn a page at a time, so hundreds of trophies are never in the page at once.
 *
 * Above the owner's wall is what the room is: where it is kept (this browser, or onchain for the account), whether
 * it is public, and, folded away, the design it wears (play/room.ts, contracts/src/TrophyRooms.sol). An onchain
 * room keeps `MAX_SAVED` fish; a star given beyond that stays in this browser and the page says so.
 */
import { LOCATIONS, SPECIES } from '../../game/content';
import { ALL, pageOf, trophiesOf, type TrophySort } from '../../game/favorites';
import type { FishInstance, Quality, Save } from '../../game/types';
import { RARITY_CLASS, RARITY_NAMES } from '../../i18n';
import { state } from '../../store';
import { MAX_SAVED, ROOM_DESIGNS, designOf, designsFor, isDesign, wornDesign, type RoomDesign, type RoomProgress } from '../../game/room';
import { EXPLORER_URL, deployment } from '../../config';
import { confirmDialog } from '../../ui/confirm';
import { openFluentConnect } from '../../fluent';
import { fmtWeight, h, icon } from '../../ui/dom';
import { dropdown } from '../../ui/dropdown';
import { toast } from '../../ui/toast';
import { fishArt } from '../fishSprite';
import { CHAIN, ops, playerVerified, refresh } from '../ops';
import { roomHash, roomLink, roomSync } from '../room';
import type { RoomView } from '../roomSync';
import { getSave } from '../state';
import { pearl, qualityTag, rarityTag } from './fmt';

// ------------------------------------------------------------------ what a frame shows

export interface Trophy {
  id: string;
  speciesId: number;
  rarity: number;
  /** Grams. */
  weight: number;
  quality: Quality;
  locationId: number;
  /** ms since epoch */
  caughtAt: number;
  /** PEARL it sells for once it is no longer saved. */
  value: number;
  special: boolean;
  /** The player's heaviest fish of all, or the heaviest of its species. */
  record: 'overall' | 'species' | null;
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const catchDate = (ms: number): string => DATE.format(ms);

/** Is this fish the player's record? Judged by the encyclopedia and the records, which outlive any sale. */
export function recordOf(s: Save, f: FishInstance): Trophy['record'] {
  const top = s.records.overall;
  if (top && top.speciesId === f.speciesId && top.weight === f.weight) return 'overall';
  return s.dex[f.speciesId]?.best === f.weight ? 'species' : null;
}

export const trophyOf = (s: Save, f: FishInstance): Trophy => ({
  id: f.id,
  speciesId: f.speciesId,
  rarity: f.rarity,
  weight: f.weight,
  quality: f.quality,
  locationId: f.locationId,
  caughtAt: f.caughtAt,
  value: f.sellPrice,
  special: f.isSpecial,
  record: recordOf(s, f),
});

const RECORD_LABEL = { overall: 'Heaviest catch ever', species: 'Personal best' } as const;
const label = (t: { speciesId: number; weight: number }): string => `${SPECIES[t.speciesId]?.name ?? 'Fish'} ${fmtWeight(t.weight)}`;

/** The page of the fish NFT in the block explorer, where the network has one. */
export const nftUrl = (id: string): string | null => (EXPLORER_URL && deployment?.fish ? `${EXPLORER_URL}/token/${deployment.fish}/instance/${id}` : null);

/** Everything known about one trophy, in a dialog: what the frame says, the NFT's number and where to look it up. */
export function openTrophy(t: Trophy): void {
  const sp = SPECIES[t.speciesId];
  const where = LOCATIONS[t.locationId]?.name ?? 'Unknown waters';
  const url = CHAIN ? nftUrl(t.id) : null;
  const row = (k: string, ...v: (Node | string | null)[]): HTMLElement => h('div', null, h('dt', { text: k }), h('dd', null, ...v));
  const dialog: HTMLDialogElement = h(
    'dialog',
    { class: `confirm trophy-dialog ${RARITY_CLASS[t.rarity]}`, attrs: { 'aria-label': `${sp.name}, ${fmtWeight(t.weight)}` } },
    h('div', { class: 'confirm-title', text: sp.name }),
    fishArt(t.speciesId, { cls: 'frame-art' }),
    h(
      'dl',
      { class: 'confirm-rows' },
      row('Rarity', rarityTag(t.rarity), t.special ? h('span', { class: 'badge', text: 'Special' }) : null),
      row('Weight', fmtWeight(t.weight)),
      row('Quality', qualityTag(t.quality)),
      row('Caught in', where),
      row('Caught on', catchDate(t.caughtAt)),
      t.record ? row('Record', RECORD_LABEL[t.record]) : null,
      row('Sells for', `${pearl(t.value)} PEARL`),
      CHAIN ? row('NFT', `#${t.id}`) : null,
    ),
    h(
      'div',
      { class: 'confirm-actions' },
      url ? h('a', { class: 'btn', text: 'View NFT in the explorer', attrs: { href: url, target: '_blank', rel: 'noopener noreferrer' } }) : null,
      h('button', { class: 'btn btn-primary', text: 'Close', attrs: { type: 'button', autofocus: '' }, onclick: () => dialog.close() }),
    ),
  );
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/**
 * One framed trophy. Without `onRemove` it is a picture, as in somebody else's room. `details` makes the picture a
 * button that opens everything known about the fish.
 */
export function frame(t: Trophy, onRemove?: () => void, details = false): HTMLElement {
  const sp = SPECIES[t.speciesId];
  const where = LOCATIONS[t.locationId]?.name ?? 'Unknown waters';
  const art = fishArt(t.speciesId, { cls: 'frame-art' });
  return h(
    'article',
    { class: `frame ${RARITY_CLASS[t.rarity]}`, attrs: { 'aria-label': `${sp.name}, ${RARITY_NAMES[t.rarity]}, ${fmtWeight(t.weight)}, quality ${t.quality}, caught in ${where} on ${catchDate(t.caughtAt)}` } },
    details ? h('button', { class: 'frame-open', title: 'Open the details of this fish', attrs: { type: 'button', 'aria-label': `Details of ${label(t)}` }, onclick: () => openTrophy(t) }, art) : art,
    h(
      'div',
      { class: 'frame-plate' },
      h('span', { class: 'frame-name', text: sp.name }),
      h('span', { class: 'item-tags' }, rarityTag(t.rarity), qualityTag(t.quality), t.special ? h('span', { class: 'badge', text: 'Special' }) : null),
      h('span', { class: 'frame-meta' }, h('span', { class: 'frame-weight', text: fmtWeight(t.weight) }), h('span', { class: 'pearl', title: 'What it sells for once it is no longer a favorite', text: `${pearl(t.value)} P` })),
      h('span', { class: 'frame-where', text: `${where} · ${catchDate(t.caughtAt)}` }),
      // a medal, not the star: the star means "saved"
      t.record ? h('span', { class: 'frame-record' }, icon('medal'), RECORD_LABEL[t.record]) : null,
    ),
    onRemove
      ? h('button', {
          class: 'btn btn-sm btn-ghost frame-remove',
          text: '★ Remove from favorites',
          title: 'Takes it out of your Trophy Room. The fish stays in your Keepnet and can be sold again',
          attrs: { type: 'button', 'aria-label': `Remove ${label(t)} from favorites` },
          onclick: onRemove,
        })
      : null,
  );
}

// ------------------------------------------------------------------ the wall: one gallery for every room

const SORTS: [TrophySort, string][] = [
  ['date', 'Newest'],
  ['rarity', 'Rarest'],
  ['weight', 'Heaviest'],
  ['value', 'Most valuable'],
];
/** Trophies that tie keep the order they were given in (the keepnet's). */
const ORDER: Record<TrophySort, (a: Trophy, b: Trophy) => number> = {
  date: (a, b) => b.caughtAt - a.caughtAt,
  rarity: (a, b) => b.rarity - a.rarity || b.weight - a.weight,
  weight: (a, b) => b.weight - a.weight,
  value: (a, b) => b.value - a.value,
};

/** Frames drawn at first, and added by every "Load more": a few rows of a wide wall. */
export const ROOM_PAGE = 24;

/** What a visitor of a wall has chosen: its order, its filters and how much of it is drawn. */
export interface GalleryState {
  sort: TrophySort;
  rarity: number;
  location: number;
  shown: number;
}
export const galleryState = (): GalleryState => ({ sort: 'date', rarity: ALL, location: ALL, shown: ROOM_PAGE });

function select<T extends string | number>(name: string, value: T, options: [T, string][], onPick: (v: string) => void): HTMLElement {
  return dropdown({ label: name, value: String(value), small: true, options: options.map(([v, text]) => ({ value: String(v), label: text })), onPick });
}

/**
 * A room's wall: the order and the filters, the frames, and "Load more". With `onRemove` every frame has its
 * remove button (the owner's room); without it the wall is only looked at.
 */
export function gallery(o: {
  all: Trophy[];
  design: RoomDesign;
  ui: GalleryState;
  rerender: () => void;
  /** What the wall is called for assistive technology. */
  label: string;
  /** Shown instead of the wall when there is nothing to hang. */
  empty: HTMLElement;
  onRemove?: (t: Trophy) => void;
  cls?: string;
}): HTMLElement {
  const { all, ui, rerender } = o;
  const attrs = { 'aria-label': o.label, 'data-design': o.design };
  const cls = `room${o.cls ? ` ${o.cls}` : ''}`;
  if (all.length === 0) return h('section', { class: cls, attrs }, o.empty);
  // a filter whose last trophy is gone would hide the rest of the room behind an option that no longer exists
  const rarities = [...new Set(all.map((t) => t.rarity))].sort((a, b) => a - b);
  const places = [...new Set(all.map((t) => t.locationId))].sort((a, b) => a - b);
  if (!rarities.includes(ui.rarity)) ui.rarity = ALL;
  if (!places.includes(ui.location)) ui.location = ALL;
  const list = all.filter((t) => (ui.rarity === ALL || t.rarity === ui.rarity) && (ui.location === ALL || t.locationId === ui.location)).sort(ORDER[ui.sort]);
  const page = pageOf(list, ui.shown, ROOM_PAGE);
  /** A new order or filter starts from the first page again. */
  const pick = (change: () => void): void => {
    change();
    ui.shown = ROOM_PAGE;
    rerender();
  };
  const onRemove = o.onRemove;
  return h(
    'section',
    { class: cls, attrs },
    h(
      'div',
      { class: 'toolbar room-tools' },
      h('span', { class: 'muted small', attrs: { role: 'status' }, text: list.length !== all.length ? `${list.length} of ${all.length} match` : 'Tap a fish for its details' }),
      h('div', { class: 'spacer' }),
      select('Sort', ui.sort, SORTS, (v) => pick(() => (ui.sort = v as TrophySort))),
      select('Rarity', ui.rarity, [[ALL, 'All rarities'], ...rarities.map((r) => [r, RARITY_NAMES[r]] as [number, string])], (v) => pick(() => (ui.rarity = Number(v)))),
      select('Location', ui.location, [[ALL, 'All locations'], ...places.map((l) => [l, LOCATIONS[l]?.name ?? `Location ${l}`] as [number, string])], (v) => pick(() => (ui.location = Number(v)))),
    ),
    list.length === 0
      ? h('p', { class: 'empty', text: 'No trophies match these filters.' })
      : h(
          'div',
          { class: 'room-grid' },
          page.items.map((t) => frame(t, onRemove ? () => onRemove(t) : undefined, true)),
        ),
    page.rest > 0
      ? h(
          'div',
          { class: 'room-more' },
          h('span', { class: 'muted small', text: `Showing ${page.items.length} of ${list.length}` }),
          h('button', {
            class: 'btn btn-sm',
            text: `Load more (${page.next})`,
            attrs: { type: 'button', id: 'room-more', 'aria-label': `Load ${page.next} more trophies, ${page.rest} not shown yet` },
            onclick: () => {
              ui.shown = page.items.length + ROOM_PAGE;
              rerender();
            },
          }),
        )
      : null,
  );
}

// ------------------------------------------------------------------ the player's own room

const ui = galleryState();
/** The room's design is chosen rarely: its picker is folded away until asked for. */
let settingsOpen = false;

/** Part of the room page's render signature. */
export const roomSig = (): unknown => [ui, roomSync.view(), localDesign(), copied, settingsOpen, sending];

/** What the save says the account has discovered: what the designs are unlocked by (game/room.ts). */
export const roomProgress = (s: Save): RoomProgress => ({ species: Object.keys(s.dex).length, legends: SPECIES.filter((sp) => sp.rarity >= 4 && s.dex[sp.id]).length });

const DESIGN_KEY = 'onchain-fishing:room-design';
/** The local game has no account to keep a design for: this browser remembers it. */
function localDesign(): RoomDesign {
  try {
    const v = localStorage.getItem(DESIGN_KEY);
    return isDesign(v) ? v : 'wood';
  } catch {
    return 'wood';
  }
}

/** The design the player's own room wears right now: the chosen one, if the account has unlocked it. */
function myDesign(s: Save): RoomDesign {
  return wornDesign(CHAIN ? roomSync.view().design : localDesign(), roomProgress(s));
}

function chooseDesign(d: RoomDesign, s: Save, rerender: () => void): void {
  if (!CHAIN) {
    try {
      localStorage.setItem(DESIGN_KEY, d);
    } catch {
      /* a convenience only */
    }
    return rerender();
  }
  void during({ design: d }, roomSync.setDesign(d, roomProgress(s)), rerender);
}

/**
 * The one change of the room that is on its way to the chain from this page, so its own button can say so: a
 * transaction takes its time, and a button that only goes grey does not say what is happening.
 */
type Sending = { design: RoomDesign } | 'publish' | 'unpublish';
let sending: Sending | null = null;
async function during(what: Sending, sent: Promise<boolean>, rerender: () => void): Promise<boolean> {
  sending = what;
  rerender();
  try {
    return await sent;
  } finally {
    if (sending === what) sending = null;
    rerender();
  }
}
const sendingDesign = (): RoomDesign | null => (sending && typeof sending === 'object' && roomSync.view().busy ? sending.design : null);

function designPicker(s: Save, rerender: () => void): HTMLElement {
  const worn = myDesign(s);
  const v = roomSync.view();
  const mine = designsFor(roomProgress(s));
  const going = sendingDesign();
  return h(
    'div',
    { class: `room-designs${v.busy ? ' busy' : ''}`, attrs: { role: 'group', 'aria-label': 'Room design' } },
    ROOM_DESIGNS.map((d) => {
      const open = mine.includes(d.id);
      return h(
        'button',
        {
          class: `room-design d-${d.id}${worn === d.id ? ' active' : ''}${open ? '' : ' locked'}${going === d.id ? ' sending' : ''}`,
          title: open ? d.about : `${d.about} ${d.needs} to unlock it.`,
          disabled: !open || v.busy,
          attrs: { type: 'button', id: `room-design-${d.id}`, 'aria-pressed': String(worn === d.id), ...(going === d.id ? { 'aria-busy': 'true' } : {}) },
          onclick: () => chooseDesign(d.id, s, rerender),
        },
        h('span', { class: 'room-swatch', attrs: { 'aria-hidden': 'true' } }),
        h('span', { class: 'room-design-name' }, open ? null : icon('lock'), d.name),
        h('span', { class: 'room-design-needs', text: going === d.id ? 'Saving onchain…' : open ? (worn === d.id ? 'In use' : 'Unlocked') : d.needs }),
      );
    }),
  );
}

/** The room's settings, folded: one line that says what the room wears, and the picker behind it. */
function settings(s: Save, rerender: () => void): HTMLElement {
  const id = 'room-settings';
  return h(
    'div',
    { class: `room-settings${settingsOpen ? ' open' : ''}` },
    h(
      'button',
      {
        class: 'room-settings-head',
        attrs: { type: 'button', id: 'room-settings-toggle', 'aria-expanded': String(settingsOpen), 'aria-controls': id },
        onclick: () => {
          settingsOpen = !settingsOpen;
          rerender();
        },
      },
      h('span', { class: 'dd-caret', attrs: { 'aria-hidden': 'true' } }),
      h('span', { text: 'Room settings' }),
      // folded, the line says what the room wears; open, the picker below says it already
      settingsOpen ? null : h('span', { class: `room-settings-now d-${myDesign(s)}` }, h('span', { class: 'room-swatch', attrs: { 'aria-hidden': 'true' } }), designOf(myDesign(s)).name),
    ),
    settingsOpen ? h('div', { class: 'room-settings-body', attrs: { id } }, h('p', { class: 'muted small', text: 'The design your room wears, here and on its public page. A look only: it changes nothing about the fish.' }), designPicker(s, rerender)) : null,
  );
}

let copied = 0;
/** Copies the public link of the signed-in account's room. */
export function copyRoomLink(rerender: () => void): void {
  const me = state.wallet?.address;
  if (!me) return;
  const text = roomLink(me);
  void navigator.clipboard
    ?.writeText(text)
    .then(() => {
      copied = Date.now();
      rerender();
      toast('Link copied', 'ok');
      setTimeout(rerender, 2100);
    })
    .catch(() => toast(`Could not copy. ${text}`, 'info', 9000));
}
/** The words of a Copy link button: it says so for a moment after it worked. */
export const copyLabel = (idle = 'Copy link'): string => (Date.now() - copied < 2000 ? 'Copied' : idle);

/** A chain is public: the player is told so before the first fish goes there. */
async function keepOnchain(): Promise<void> {
  const yes = await confirmDialog({
    title: 'Keep your Trophy Room onchain?',
    rows: [
      ['What is recorded', 'which fish you saved, your room design, and whether the room is published'],
      ['Who can read it', 'anyone. A chain is public, published or not: publishing only decides whether the game shows your room as a page'],
      ['What it takes', 'one transaction now, and one whenever you save or remove a fish'],
      ['How many fish', `up to ${MAX_SAVED}. Fish saved beyond that stay in this browser`],
    ],
    note: 'Your saved fish then follow your account to every device. Nothing changes for the fish themselves: they stay in your Keepnet.',
    confirm: 'Keep onchain',
    wordy: true,
  });
  if (yes) void roomSync.connect();
}

async function publish(rerender: () => void): Promise<void> {
  const yes = await confirmDialog({
    title: 'Publish your Trophy Room?',
    rows: [
      ['Your page shows', 'the fish you saved: species, weight, quality, water and date'],
      ['Also shown', 'your wallet address, your room design and which of those fish are your records'],
      ['Not shown', 'fish you did not save, and your balances'],
    ],
    note: 'One transaction. Fish you save or remove later appear on the page or leave it by themselves, and a fish you sell or transfer leaves it too. You can unpublish at any time.',
    confirm: 'Publish',
    wordy: true,
  });
  if (yes && (await during('publish', roomSync.setPublished(true), rerender))) toast('Your Trophy Room is public. Copy the link to share it.', 'ok');
}

async function unpublish(rerender: () => void): Promise<void> {
  const yes = await confirmDialog({
    title: 'Unpublish your Trophy Room?',
    note: 'One transaction. The game stops showing your room as a page. Your saved fish and your design stay onchain for your account; what a chain has recorded stays readable there.',
    confirm: 'Unpublish',
  });
  if (yes && (await during('unpublish', roomSync.setPublished(false), rerender))) toast('Your Trophy Room has no public page any more.', 'info');
}

/** Where a room is kept and whether it is public, in two or three words: for the header of My Room. */
export function roomStatus(v: RoomView = roomSync.view()): { text: string; cls: string; title: string } {
  if (!CHAIN) return { text: 'Local game', cls: '', title: 'Kept in this browser, like the rest of the local game.' };
  switch (v.status) {
    case 'unavailable':
    case 'local':
      return { text: 'This browser only', cls: '', title: 'Your Trophy Room is kept in this browser. It is not onchain and has no public page.' };
    case 'unread':
      return { text: 'Not read yet', cls: 'warn', title: 'The chain could not be read: it is not known yet whether this account keeps a room onchain.' };
    case 'syncing':
      return { text: 'Saving onchain…', cls: '', title: 'A change to your Trophy Room is on its way to the chain.' };
    case 'error':
      return { text: 'Not saved onchain', cls: 'warn', title: v.error ?? 'The last read or transaction did not go through. Nothing was lost.' };
    case 'synced':
      if (v.over) return { text: v.published ? 'Public · some not onchain' : 'Onchain · some not saved', cls: 'warn', title: `${v.over} saved fish do not fit in the onchain room, which keeps ${MAX_SAVED}.` };
      return v.published
        ? { text: 'Public', cls: 'public', title: 'Anyone with the link sees the fish you saved.' }
        : { text: 'Onchain · private', cls: '', title: 'Kept onchain for your account, the same on every device. It has no public page until you publish it.' };
  }
}

/** Where the room is kept, and whether it has a public page: always on screen, so a failure is never folded away. */
function account(rerender: () => void): HTMLElement | null {
  if (!CHAIN || !state.wallet) return null;
  const v = roomSync.view();
  const me = state.wallet.address;
  const line = (cls: string, ...kids: (Node | string | null)[]): HTMLElement => h('div', { class: `room-acct ${cls}`, attrs: { role: 'status' } }, ...kids);
  const note = (text: string): HTMLElement => h('span', { class: 'muted small', text });
  const act = (text: string, onclick: () => void, primary = false, disabled = false, busy = false): HTMLElement =>
    h('button', { class: `btn btn-sm${primary ? ' btn-primary' : ''}${busy ? ' busy' : ''}`, text, disabled, attrs: { type: 'button', ...(busy ? { 'aria-busy': 'true' } : {}) }, onclick });
  // which of this page's buttons the transaction on its way belongs to
  const going = v.busy ? sending : null;
  switch (v.status) {
    case 'unavailable':
      return line('', h('span', { class: 'room-state', text: 'This browser only' }), note('Kept in this browser for this account. Onchain Trophy Rooms are not on this network yet.'));
    case 'local':
      return line(
        '',
        h('span', { class: 'room-state', text: 'This browser only' }),
        note('Keep your Trophy Room onchain to have it on every device, and to publish it.'),
        act('Keep it onchain', () => void keepOnchain(), true),
      );
    case 'unread':
      return line('warn', h('span', { class: 'room-state', text: 'Onchain room not read' }), note(v.error ?? 'The chain could not be read.'), act('Try again', () => void roomSync.retry(), true));
    case 'syncing':
      return line('', h('span', { class: 'room-state', text: 'Saving onchain…' }), note('If your wallet asks, confirm the transaction.'));
    case 'error':
      return line('warn', h('span', { class: 'room-state', text: 'Not saved onchain' }), note(v.error ?? 'The last transaction did not go through. Nothing was lost.'), act('Try again', () => void roomSync.retry(), true));
    case 'synced': {
      // the stars that do not fit are told apart below: they are not "on their way"
      const sendable = Math.max(0, v.pending - v.over);
      const waiting = sendable ? `${sendable} ${sendable === 1 ? 'change is' : 'changes are'} not onchain yet. ` : '';
      return line(
        v.published ? 'public' : '',
        h('span', { class: 'room-state', text: v.published ? 'Public' : 'Onchain · not published' }),
        note(v.busy ? 'Saving your change onchain… If your wallet asks, confirm the transaction.' : waiting + (v.published ? 'Anyone with the link sees the fish you saved here.' : 'Kept onchain for your account: the same on every device. It has no public page until you publish.')),
        sendable ? act('Save onchain', () => void roomSync.retry(), !v.published) : null,
        v.published ? h('a', { class: 'btn btn-sm btn-primary', text: 'View public room', attrs: { href: roomHash(me) } }) : act(going === 'publish' ? 'Publishing…' : 'Publish my Trophy Room', () => void publish(rerender), !sendable, v.busy, going === 'publish'),
        v.published ? act(copyLabel(), () => copyRoomLink(rerender)) : null,
        v.published ? act(going === 'unpublish' ? 'Unpublishing…' : 'Unpublish', () => void unpublish(rerender), false, v.busy, going === 'unpublish') : null,
      );
    }
  }
}

/** From this many fish on, an onchain room says how full it is. */
const NEARLY_FULL = MAX_SAVED - 32;

/** How full the onchain room is, once that matters; and the stars that found no place in it. */
function capacity(): HTMLElement | null {
  if (!CHAIN) return null;
  const v = roomSync.view();
  if (v.status !== 'synced') return null;
  if (v.over) {
    return h(
      'div',
      { class: 'room-acct warn', attrs: { role: 'status' } },
      h('span', { class: 'room-state', text: `${v.over} not onchain` }),
      h('span', {
        class: 'muted small',
        text: `An onchain Trophy Room keeps ${MAX_SAVED} fish, and yours is full. ${v.over === 1 ? 'One saved fish does' : `${v.over} saved fish do`} not fit: ${
          v.over === 1 ? 'it stays' : 'they stay'
        } saved in this browser and protected from selling, but ${v.over === 1 ? 'is' : 'are'} not on other devices or on your public page. Remove a trophy and ${v.over === 1 ? 'it takes' : 'one of them takes'} its place.`,
      }),
    );
  }
  if (v.onchain < NEARLY_FULL) return null;
  const left = Math.max(0, MAX_SAVED - v.onchain);
  return h(
    'div',
    { class: 'room-acct', attrs: { role: 'status' } },
    h('span', { class: 'room-state', text: `${v.onchain}/${MAX_SAVED} onchain` }),
    h('span', { class: 'muted small', text: left ? `An onchain Trophy Room keeps ${MAX_SAVED} fish: ${left} ${left === 1 ? 'place is' : 'places are'} left.` : `An onchain Trophy Room keeps ${MAX_SAVED} fish: yours is full. The next fish you save stays in this browser until a place is free.` }),
  );
}

/** Opens the player's own room. */
export function showRoom(): void {
  location.hash = '#/room';
}

function remove(t: Trophy): void {
  // explicit, one fish at a time; nothing is sold, the fish only stops being protected
  if (ops.toggleFavorite(t.id)) toast(`${label(t)} is no longer a favorite. It stays in your Keepnet and can be sold again.`, 'info');
}

/** The first thing an empty wall says, and the way to fill it. */
function emptyRoom(): HTMLElement {
  return h(
    'div',
    { class: 'room-empty room-start' },
    h('h3', { text: 'Your story starts with your first catch.' }),
    h('p', { class: 'muted', text: 'Tap ☆ Save on a fish in your Keepnet, or on the card of a fresh catch, and it hangs here: framed, and protected from selling.' }),
    h('a', { class: 'btn btn-primary', text: 'Go fishing', attrs: { href: '#/' } }),
  );
}

/** How many fish the player has saved: for a link that leads to the room. */
export const savedCount = (): number => trophiesOf(getSave()).length;

/** The player's own room, as the body of its page (ui/myRoom.ts). */
export function renderRoom(rerender: () => void): HTMLElement[] {
  // on the contracts the room belongs to an account: with nobody signed in there is nothing to show
  if (CHAIN && !state.wallet) {
    return [
      h(
        'section',
        { class: 'card pf-card pf-empty' },
        h('p', { text: 'Sign in to open your Trophy Room.' }),
        h('p', { class: 'muted small', text: 'The fish you save hang here, and you can publish the room to share it.' }),
        h('button', { class: 'btn btn-wallet', text: 'Connect with Fluent', attrs: { type: 'button' }, onclick: openFluentConnect }),
      ),
    ];
  }
  // the chain has not answered for this account: an empty keepnet is not an empty room
  if (!playerVerified()) {
    return [
      h(
        'section',
        { class: 'card pf-card pf-empty', attrs: { role: 'status' } },
        h('p', { text: 'Your keepnet could not be read from the chain.' }),
        h('p', { class: 'muted small', text: 'Your Trophy Room is drawn from the fish you hold, so it is not shown rather than shown empty. Your saved fish are not affected.' }),
        h('button', { class: 'btn btn-primary', text: 'Try again', attrs: { type: 'button', id: 'room-retry' }, onclick: () => void refresh() }),
      ),
    ];
  }
  const s = getSave();
  const all = trophiesOf(s).map((f) => trophyOf(s, f));
  const total = all.length;
  return [
    h(
      'div',
      { class: 'room-top' },
      h(
        'div',
        { class: 'room-title' },
        h('h2', { text: 'My Trophy Room' }),
        h('span', { class: 'room-count', text: total ? `${total} ${total === 1 ? 'trophy' : 'trophies'}` : 'no trophies yet' }),
        h('div', { class: 'spacer' }),
        h('span', {
          class: 'muted small room-about',
          text: `Your favorite catches, protected from selling.${CHAIN ? ' The star does not lock the NFT: outside the game a fish can still be transferred or traded.' : ''}`,
        }),
      ),
      account(rerender),
      capacity(),
      settings(s, rerender),
    ),
    gallery({ all, design: myDesign(s), ui, rerender, label: 'My Trophy Room', empty: emptyRoom(), onRemove: remove, cls: 'room-wall' }),
  ];
}
