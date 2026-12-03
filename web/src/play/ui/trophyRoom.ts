/**
 * My Trophy Room: every saved fish of the keepnet, framed. There is one action that fills it (☆ Save, on a keepnet
 * card or on the card of a fresh catch) and one that empties it (★ Remove from favorites, on the frame). No slots,
 * no limit, no second list: what is saved is here, and what is here is protected from selling.
 *
 * A frame is drawn from plain data (`Trophy`), not from the save: a public room of another account can be drawn
 * with the same `frame` once the saved ids come from an account-based store (game/favorites.ts).
 *
 * A large room is drawn a page at a time (`pageOf`), so hundreds of trophies are never in the page at once.
 *
 * Above the wall is the room's desk: the design it wears (cosmetic, unlocked by what the account has discovered),
 * whether the room is kept onchain for the account or in this browser only, and whether it is public
 * (play/room.ts, contracts/src/TrophyRooms.sol). The public room of an account is another page (ui/angler.ts),
 * drawn with the same frames.
 */
import { LOCATIONS, SPECIES } from '../../game/content';
import { ALL, TROPHY_PAGE, defaultQuery, pageOf, trophiesOf, trophyFish, type TrophySort } from '../../game/favorites';
import type { FishInstance, Quality, Save } from '../../game/types';
import { RARITY_CLASS, RARITY_NAMES } from '../../i18n';
import { state } from '../../store';
import { ROOM_DESIGNS, designsFor, isDesign, wornDesign, type RoomDesign, type RoomProgress } from '../../game/room';
import { EXPLORER_URL, deployment } from '../../config';
import { confirmDialog } from '../../ui/confirm';
import { fmtWeight, h, icon } from '../../ui/dom';
import { dropdown } from '../../ui/dropdown';
import { toast } from '../../ui/toast';
import { fishArt } from '../fishSprite';
import { CHAIN, ops } from '../ops';
import { roomHash, roomLink, roomSync } from '../room';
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

// ------------------------------------------------------------------ the player's own room

const SORTS: [TrophySort, string][] = [
  ['date', 'Newest'],
  ['rarity', 'Rarest'],
  ['weight', 'Heaviest'],
  ['value', 'Most valuable'],
];

const ui = {
  ...defaultQuery(),
  /** How many trophies are drawn: a page, plus one more for every "Load more". */
  shown: TROPHY_PAGE,
};

/** Part of the Collection tab's render signature. */
export const roomSig = (): unknown => [ui, roomSync.view(), localDesign(), copied];

// ------------------------------------------------------------------ the desk: design, sync, publication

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
  void roomSync.setDesign(d, roomProgress(s));
}

function designPicker(s: Save, rerender: () => void): HTMLElement {
  const worn = myDesign(s);
  const v = roomSync.view();
  const mine = designsFor(roomProgress(s));
  return h(
    'div',
    { class: 'room-designs', attrs: { role: 'group', 'aria-label': 'Room design' } },
    ROOM_DESIGNS.map((d) => {
      const open = mine.includes(d.id);
      return h(
        'button',
        {
          class: `room-design d-${d.id}${worn === d.id ? ' active' : ''}${open ? '' : ' locked'}`,
          title: open ? d.about : `${d.about} ${d.needs} to unlock it.`,
          disabled: !open || v.busy,
          attrs: { type: 'button', 'aria-pressed': String(worn === d.id) },
          onclick: () => chooseDesign(d.id, s, rerender),
        },
        h('span', { class: 'room-swatch', attrs: { 'aria-hidden': 'true' } }),
        h('span', { class: 'room-design-name' }, open ? null : icon('lock'), d.name),
        h('span', { class: 'room-design-needs', text: open ? (worn === d.id ? 'In use' : 'Unlocked') : d.needs }),
      );
    }),
  );
}

let copied = 0;
function copyLink(text: string, what: string, rerender: () => void): void {
  void navigator.clipboard
    ?.writeText(text)
    .then(() => {
      copied = Date.now();
      rerender();
      toast(`${what} copied`, 'ok');
      setTimeout(rerender, 2100);
    })
    .catch(() => toast(`Could not copy. ${text}`, 'info', 9000));
}

/** A chain is public: the player is told so before the first fish goes there. */
async function keepOnchain(): Promise<void> {
  const yes = await confirmDialog({
    title: 'Keep your Trophy Room onchain?',
    rows: [
      ['What is recorded', 'which fish you saved, your room design, and whether the room is published'],
      ['Who can read it', 'anyone. A chain is public, published or not: publishing only decides whether the game shows your room as a page'],
      ['What it takes', 'one transaction now, and one whenever you save or remove a fish'],
    ],
    note: 'Your saved fish then follow your account to every device. Nothing changes for the fish themselves: they stay in your Keepnet.',
    confirm: 'Keep onchain',
    wordy: true,
  });
  if (yes) void roomSync.connect();
}

async function publish(): Promise<void> {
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
  if (yes && (await roomSync.setPublished(true))) toast('Your Trophy Room is public. Copy the link to share it.', 'ok');
}

async function unpublish(): Promise<void> {
  const yes = await confirmDialog({
    title: 'Unpublish your Trophy Room?',
    note: 'One transaction. The game stops showing your room as a page. Your saved fish and your design stay onchain for your account; what a chain has recorded stays readable there.',
    confirm: 'Unpublish',
  });
  if (yes && (await roomSync.setPublished(false))) toast('Your Trophy Room has no public page any more.', 'info');
}

/** Where the room is kept, and whether it has a public page. */
function account(rerender: () => void): HTMLElement | null {
  if (!CHAIN || !state.wallet) return null;
  const v = roomSync.view();
  const me = state.wallet.address;
  const line = (cls: string, ...kids: (Node | string | null)[]): HTMLElement => h('div', { class: `room-acct ${cls}` }, ...kids);
  const note = (text: string): HTMLElement => h('span', { class: 'muted small', text });
  const act = (text: string, onclick: () => void, primary = false, disabled = false): HTMLElement => h('button', { class: `btn btn-sm${primary ? ' btn-primary' : ''}`, text, disabled, attrs: { type: 'button' }, onclick });
  switch (v.status) {
    case 'unavailable':
      return line('', note('Kept in this browser for this account. Onchain Trophy Rooms are not on this network yet.'));
    case 'local':
      return line(
        '',
        h('span', { class: 'room-state', text: 'This browser only' }),
        note('Keep your Trophy Room onchain to have it on every device, and to publish it.'),
        act('Keep it onchain', () => void keepOnchain(), true),
      );
    case 'syncing':
      return line('', h('span', { class: 'room-state', text: 'Saving onchain…' }), note('If your wallet asks, confirm the transaction.'));
    case 'error':
      return line('warn', h('span', { class: 'room-state', text: 'Not saved onchain' }), note(v.error ?? 'The last transaction did not go through. Nothing was lost.'), act('Try again', () => void roomSync.retry(), true));
    case 'synced': {
      const link = roomLink(me);
      const waiting = v.pending ? `${v.pending} ${v.pending === 1 ? 'change is' : 'changes are'} not onchain yet. ` : '';
      return line(
        v.published ? 'public' : '',
        h('span', { class: 'room-state', text: v.published ? 'Public' : 'Onchain · not published' }),
        note(waiting + (v.published ? 'Anyone with the link sees the fish you saved here.' : 'Kept onchain for your account: the same on every device. It has no public page until you publish.')),
        v.pending ? act('Save onchain', () => void roomSync.retry(), !v.published) : null,
        v.published ? h('a', { class: 'btn btn-sm btn-primary', text: 'View public room', attrs: { href: roomHash(me) } }) : act('Publish my Trophy Room', () => void publish(), !v.pending, v.busy),
        v.published ? act(Date.now() - copied < 2000 ? 'Copied' : 'Copy link', () => copyLink(link, 'Link', rerender)) : null,
        v.published ? act('Unpublish', () => void unpublish(), false, v.busy) : null,
      );
    }
  }
}

function desk(s: Save, rerender: () => void): HTMLElement {
  return h('div', { class: 'room-desk' }, designPicker(s, rerender), account(rerender));
}

/** Brings the room into view. */
export function showRoom(): void {
  window.dispatchEvent(new CustomEvent('fishing:open-tab', { detail: 'trophy' }));
}

/** On the contracts the room belongs to an account: with nobody signed in there is nothing to show. */
const isGuest = (): boolean => CHAIN && !state.wallet;

function remove(f: FishInstance): void {
  // explicit, one fish at a time; nothing is sold, the fish only stops being protected
  if (ops.toggleFavorite(f.id)) toast(`${label(f)} is no longer a favorite. It stays in your Keepnet and can be sold again.`, 'info');
}

function select<T extends string | number>(name: string, value: T, options: [T, string][], onPick: (v: string) => void): HTMLElement {
  return dropdown({ label: name, value: String(value), small: true, options: options.map(([v, text]) => ({ value: String(v), label: text })), onPick });
}

export function renderRoom(rerender: () => void): HTMLElement[] {
  const s = getSave();
  const all = trophiesOf(s);
  const total = all.length;
  // a filter whose last trophy is gone would hide the rest of the room behind an option that no longer exists
  const rarities: number[] = [...new Set(all.map((f) => f.rarity))].sort((a, b) => a - b);
  const places = [...new Set(all.map((f) => f.locationId))].sort((a, b) => a - b);
  if (!rarities.includes(ui.rarity)) ui.rarity = ALL;
  if (!places.includes(ui.location)) ui.location = ALL;

  const list = trophyFish(s, ui);
  const page = pageOf(list, ui.shown);
  /** A new order or filter starts from the first page again. */
  const ask = (change: () => void): void => {
    change();
    ui.shown = TROPHY_PAGE;
    rerender();
  };

  const head = h('div', { class: 'dex-head' }, h('h3', { text: total ? `My Trophy Room — ${total} ${total === 1 ? 'trophy' : 'trophies'}` : 'My Trophy Room' }));
  const about = h('p', {
    class: 'muted small',
    text: `Your favorite catches, protected from selling. Tap ★ to remove a fish from your collection.${
      CHAIN ? ' The star does not lock the NFT: outside the game a fish can still be transferred or traded.' : ''
    }`,
  });
  if (total === 0) {
    return [
      h(
        'section',
        { class: 'room', attrs: { 'aria-label': 'My Trophy Room', 'data-design': myDesign(s) } },
        head,
        about,
        isGuest() ? null : desk(s, rerender),
        h('p', {
          class: 'empty room-empty',
          text: isGuest() ? 'Your Trophy Room is empty. Sign in, catch a fish and tap ☆ Save to add your first trophy.' : 'Your Trophy Room is empty. Catch a fish and tap ☆ Save to add your first trophy.',
        }),
      ),
    ];
  }

  const filtered = list.length !== total;
  const toolbar = h(
    'div',
    { class: 'toolbar' },
    h('span', { class: 'muted small', attrs: { role: 'status' }, text: filtered ? `${list.length} of ${total} match` : '' }),
    h('div', { class: 'spacer' }),
    select('Sort', ui.sort, SORTS, (v) => ask(() => (ui.sort = v as TrophySort))),
    select('Rarity', ui.rarity, [[ALL, 'All rarities'], ...rarities.map((r) => [r, RARITY_NAMES[r]] as [number, string])], (v) => ask(() => (ui.rarity = Number(v)))),
    select('Location', ui.location, [[ALL, 'All locations'], ...places.map((l) => [l, LOCATIONS[l]?.name ?? `Location ${l}`] as [number, string])], (v) => ask(() => (ui.location = Number(v)))),
  );

  return [
    h(
      'section',
      { class: 'room', attrs: { 'aria-label': 'My Trophy Room', 'data-design': myDesign(s) } },
      head,
      about,
      desk(s, rerender),
      toolbar,
      list.length === 0
        ? h('p', { class: 'empty', text: 'No trophies match these filters.' })
        : h(
            'div',
            { class: 'room-grid' },
            page.items.map((f) => frame(trophyOf(s, f), () => remove(f), true)),
          ),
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
                rerender();
              },
            }),
          )
        : null,
    ),
  ];
}
