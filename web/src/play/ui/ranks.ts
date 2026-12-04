/**
 * Ranks (`#/ranks`): the community leaderboard of the week. Every angler who landed a fish this week, by the sum
 * of their ten best catches, each with the way to their public Trophy Room.
 *
 * A light, social page and not a second competition: nothing is won here and no prize is shown. The game's one
 * competition with prizes is the Season Hunt (ui/hunt.ts). The scores are the game contract's own.
 *
 * On the contracts the table is read whole from the lens, a page at a time (play/board.ts, game/standings.ts), and
 * a place is only told from a table that was read to its end: a part of it is labelled as a part, and a read that
 * failed offers to try again. The table on screen is itself drawn a page at a time (`shown`); the player's own row
 * is always on it. In the local game the other anglers are generated and labelled as a demo.
 *
 * Kept open for more rankings later (biggest catch, collector, season wins): `CATEGORIES` lists what there is, and
 * today that is the weekly score alone.
 */
import { LOCAL_GAME } from '../../config';
import { visibleRows, type RankedRow } from '../../game/standings';
import { COUNTED_CATCHES, standings, weekEnd, weekId, weekStart, weekTotal } from '../../game/tournament';
import { emit, state } from '../../store';
import { h, keepFocus, mount, segBar, sigOf } from '../../ui/dom';
import { accountLink, accountName, nameSig } from './accountLink';
import { board, boardRev, refreshBoard } from '../board';
import { CHAIN, playerRead } from '../ops';
import { roomHash } from '../room';
import { getSave, rev } from '../state';
import { pearl } from './fmt';
import { blankBox, whilePlayerLoads } from './skeleton';
import { SCORE_RULE, resetCountdown, tickWeek } from './weekLog';

/** The rankings the page can show. One today; a later one is added here and gets a tab by itself. */
const CATEGORIES = [{ id: 'week', label: 'Weekly score' }] as const;

/** Rows of the table drawn at first, and added by every "Load more". */
export const RANKS_PAGE = 25;
let shown = RANKS_PAGE;
/** The long explanation of the score is folded away. */
let rulesOpen = false;
let lastWeek = weekId(Date.now());

/** Once a second: the countdowns, and the turn of the week (a new table, from its first row). */
export function tickRanks(): void {
  tickWeek();
  const week = weekId(Date.now());
  if (week === lastWeek) return;
  lastWeek = week;
  shown = RANKS_PAGE;
  void refreshBoard();
  emit();
}

interface Row {
  rank: number;
  name: string;
  total: number;
  you: boolean;
  demo: boolean;
  address?: string;
}

const UTC_DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** "4 Dec – 10 Dec": the week in UTC, its last day included. */
const period = (week: number): string => `${UTC_DAY.format(weekStart(week))} – ${UTC_DAY.format(weekEnd(week) - 1)}`;

function head(week: number): HTMLElement {
  return h(
    'header',
    { class: 'card rk-head' },
    h(
      'div',
      { class: 'rk-title' },
      h('h1', { text: 'Leaderboard' }),
      CATEGORIES.length > 1 ? h('div', { class: 'chips' }, CATEGORIES.map((c) => h('span', { class: 'chip active', text: c.label }))) : h('span', { class: 'badge', text: CATEGORIES[0].label }),
      h('div', { class: 'spacer' }),
      h('span', { class: 'rk-period', title: 'A week runs from Thursday 00:00 UTC to the next Thursday 00:00 UTC' }, `Week of ${period(week)} (UTC)`, ' · ', resetCountdown('rk-reset')),
    ),
    h(
      'p',
      { class: 'muted small rk-about' },
      `Every angler who landed a fish this week, by the sum of their ${COUNTED_CATCHES} best catches. Nothing is won here: the game's prize competition is the `,
      h('a', { class: 'link', text: 'Season Hunt', attrs: { href: '#/hunt' } }),
      '. ',
      h('button', {
        class: 'link',
        text: rulesOpen ? 'Hide how scores are counted' : 'How scores are counted',
        attrs: { type: 'button', id: 'rk-rules-toggle', 'aria-expanded': String(rulesOpen), 'aria-controls': 'rk-rules' },
        onclick: () => {
          rulesOpen = !rulesOpen;
          emit();
        },
      }),
    ),
    rulesOpen
      ? h(
          'div',
          { class: 'pf-note', attrs: { id: 'rk-rules' } },
          h('span', { class: 'small', text: SCORE_RULE }),
          h('span', { class: 'muted small', text: `Your weekly score is the sum of your ${COUNTED_CATCHES} highest-scoring catches of the week; a better catch replaces the lowest one. Anglers with the same score stand in the order of their first catch of the week. Weeks turn on Thursdays at 00:00 UTC.` }),
        )
      : null,
  );
}

/** What the page may say about the table: is it all of the week, a part, or old? */
function tableNote(): HTMLElement | null {
  if (!CHAIN) {
    return h('p', { class: 'note-demo small' }, h('span', { class: 'badge badge-demo', text: 'Demo' }), ' The other anglers are generated for preview in the local game. They are not real players.');
  }
  const b = board;
  const retry = h('button', { class: 'btn btn-sm', text: 'Try again', attrs: { type: 'button', id: 'rk-retry' }, disabled: b.busy, onclick: () => void refreshBoard(true) });
  if (b.status === 'error') {
    return h(
      'div',
      { class: 'pf-note warn-box', attrs: { role: 'status' } },
      h('b', { text: 'The leaderboard could not be read from the chain.' }),
      h('span', { class: 'muted small', text: b.rows.length ? `${b.rows.length} of ${b.count} anglers were read before it stopped: the rows below are a part of the week, so no places are shown.` : 'Check the connection and try again.' }),
      retry,
    );
  }
  if (b.status === 'reading') {
    return h(
      'div',
      { class: 'pf-note', attrs: { role: 'status' } },
      h('b', { text: b.count ? `Reading the leaderboard… ${b.rows.length} of ${b.count} anglers` : 'Reading the leaderboard…' }),
      b.count ? segBar(b.rows.length, b.count, 20, 'pf-meter') : null,
      b.rows.length ? h('span', { class: 'muted small', text: 'The rows below are a part of the week. Places are shown once every angler has been read.' }) : null,
    );
  }
  if (b.status === 'ready' && b.capped) {
    return h('div', { class: 'pf-note warn-box', attrs: { role: 'status' } }, h('b', { text: `Only the first ${b.rows.length} of ${b.count} anglers were read.` }), h('span', { class: 'muted small', text: 'The week has more anglers than this page reads, so the rows below are a part of it and no places are shown.' }));
  }
  if (b.status === 'ready' && b.stale) {
    const at = new Date(b.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return h('div', { class: 'pf-note warn-box', attrs: { role: 'status' } }, h('span', { class: 'muted small', text: `The chain could not be read just now. This is the table as it was at ${at}; scores may have changed since.` }), retry);
  }
  return null;
}

/** The player's own place, said only as far as it is known. */
function position(mineCount: number, total: number, mine: Row | null, of: number, complete: boolean): HTMLElement {
  const card = (title: string, ...more: (Node | string | null)[]): HTMLElement => h('section', { class: 'card rk-me', attrs: { 'aria-label': 'Your position' } }, h('div', { class: 'rk-me-rank' }, h('span', { class: 'k', text: 'Your position' }), h('span', { class: 'v', text: title })), ...more);
  if (CHAIN && !state.wallet) return card('—', h('p', { class: 'muted small', text: 'Sign in to see where you stand this week.' }));
  if (mineCount === 0) {
    return card('Not ranked yet', h('p', { class: 'muted small', text: 'Land a fish this week and you are on the board.' }), h('a', { class: 'btn btn-sm btn-primary', text: 'Go fishing', attrs: { href: '#/' } }));
  }
  const place =
    complete && mine
      ? `#${mine.rank}`
      : // has catches, and the table is still being read, is a part, or has not caught up with a fish landed seconds ago
        board.status === 'error' || (board.status === 'ready' && !complete)
        ? 'Not known'
        : 'Working it out…';
  return card(
    place,
    complete && mine ? h('span', { class: 'rk-me-of muted small', text: `of ${of} ${of === 1 ? 'angler' : 'anglers'}` }) : null,
    h('div', { class: 'rk-me-stat' }, h('span', { class: 'k', text: 'Weekly score' }), h('span', { class: 'v', text: pearl(total) })),
    h('div', { class: 'rk-me-stat' }, h('span', { class: 'k', text: 'Catches counted' }), h('span', { class: 'v', text: `${mineCount}/${COUNTED_CATCHES}` }), segBar(mineCount, COUNTED_CATCHES, COUNTED_CATCHES, 'pf-meter')),
    complete && mine ? null : h('p', { class: 'muted small', text: 'A place is shown once the whole leaderboard has been read, so it is never a guess.' }),
  );
}

function tableRow(r: Row, places: boolean): HTMLElement {
  // the local game calls the player "You" already
  const name = r.you && r.name !== 'You' ? `${r.name} · you` : r.name;
  return h(
    'tr',
    { class: r.you ? 'me' : '', attrs: r.you ? { id: 'rk-me-row' } : {} },
    h('td', { class: 'rk-rank', text: places ? String(r.rank) : '·' }),
    h('td', { class: 'rk-who' }, r.address ? accountLink(r.address, name) : name, r.demo ? h('span', { class: 'badge badge-demo', text: 'Demo' }) : null),
    h('td', { class: 'rk-score', text: pearl(r.total) }),
    h(
      'td',
      { class: 'rk-room' },
      r.address && !LOCAL_GAME
        ? h('a', { class: 'rk-room-link', text: r.you ? 'My room →' : 'Trophy Room →', title: r.you ? 'Open your Trophy Room' : 'Open this angler’s public Trophy Room', attrs: { href: r.you ? '#/room' : roomHash(r.address), 'aria-label': r.you ? 'Open my Trophy Room' : `Open the Trophy Room of ${r.name}` } })
        : h('span', { class: 'muted', text: '—' }),
    ),
  );
}

function render(): HTMLElement[] {
  const s = getSave();
  const now = Date.now();
  const week = weekId(now);
  const mineEntries = s.weeks[week] ?? [];
  const total = weekTotal(mineEntries);
  const me = state.wallet?.address.toLowerCase() ?? null;

  // on the contracts: every angler the lens has for the week; locally: the labelled demo field with the player in it
  let rows: Row[];
  let complete: boolean;
  let visible: Row[];
  let mine: Row | null;
  let pinned: Row | null = null;
  let rest: number;
  if (CHAIN) {
    const toRow = (r: RankedRow): Row => ({ rank: r.rank, name: accountName(r.address), total: r.total, you: r.address.toLowerCase() === me, demo: false, address: r.address });
    const v = visibleRows(board.rows, shown, me);
    rows = board.rows.map(toRow);
    complete = board.status === 'ready' && board.complete;
    visible = v.rows.map(toRow);
    pinned = v.mine ? toRow(v.mine) : null;
    mine = rows.find((r) => r.you) ?? null;
    rest = v.rest;
  } else {
    // a player with no catch this week has no row: a zero at the foot of the table is not a place
    rows = standings(week, now, total)
      .filter((r) => !r.you || mineEntries.length > 0)
      .map((r, i) => ({ rank: i + 1, name: r.name, total: r.total, you: !!r.you, demo: r.demo }));
    complete = true;
    visible = rows.slice(0, shown);
    mine = rows.find((r) => r.you) ?? null;
    pinned = mine && mine.rank > visible.length ? mine : null;
    rest = rows.length - visible.length;
  }
  const next = Math.min(RANKS_PAGE, rest);
  const empty = rows.length === 0 && (!CHAIN || board.status === 'ready');

  return [
    head(week),
    position(mineEntries.length, total, mine, rows.length, complete),
    h(
      'section',
      { class: 'card rk-board', attrs: { 'aria-label': 'Leaderboard of the week', 'aria-busy': String(CHAIN && board.busy) } },
      tableNote(),
      empty ? h('p', { class: 'empty', text: 'Nobody has landed a fish this week yet. The first catch of the week leads the board.' }) : null,
      rows.length === 0
        ? null
        : h(
            'table',
            // the first three places are coloured only when they are places: a part of the week has no podium
            { class: `board rk-table${complete ? '' : ' board-list'}` },
            h('thead', null, h('tr', null, h('th', { text: '#' }), h('th', { text: 'Angler' }), h('th', { text: 'Weekly score' }), h('th', { text: 'Room' }))),
            h(
              'tbody',
              null,
              visible.map((r) => tableRow(r, complete)),
              // the player's own row, when it lies further down than what is drawn
              pinned ? h('tr', { class: 'rk-gap', attrs: { 'aria-hidden': 'true' } }, h('td', { text: '⋯', attrs: { colspan: '4' } })) : null,
              pinned ? tableRow(pinned, complete) : null,
            ),
          ),
      rows.length === 0
        ? null
        : h(
            'div',
            { class: 'room-more rk-more' },
            h('span', { class: 'muted small', attrs: { role: 'status' }, text: `Showing ${visible.length} of ${rows.length} ${rows.length === 1 ? 'angler' : 'anglers'}${CHAIN && !complete && board.count > rows.length ? ` read so far (${board.count} this week)` : ''}` }),
            rest > 0
              ? h('button', {
                  class: 'btn btn-sm',
                  text: `Load more (${next})`,
                  attrs: { type: 'button', id: 'rk-more', 'aria-label': `Show ${next} more anglers, ${rest} not shown yet` },
                  onclick: () => {
                    shown = visible.length + RANKS_PAGE;
                    emit();
                  },
                })
              : null,
          ),
    ),
  ];
}

export function initRanks(host: HTMLElement): () => void {
  const draw = mount(
    host,
    () => (location.hash === '#/ranks' ? sigOf(rev(), state.wallet?.address, playerRead(), nameSig(), weekId(Date.now()), boardRev, shown, rulesOpen) : 'closed'),
    () => (location.hash === '#/ranks' ? render() : []),
    whilePlayerLoads(() => [blankBox(96), blankBox(88), blankBox(320)]),
  );
  // a table that refreshes itself must not take the keyboard off "Load more" or a link in it
  return keepFocus(host, draw);
}
