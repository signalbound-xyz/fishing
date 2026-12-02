/**
 * The week's fishing log, a section of the Stats page (ui/profile.ts): the sum of the player's best catches of the
 * week beside every other angler's, the catches that count, and past weeks. Community statistics and history, not
 * a competition: nothing is won here, and no table of prizes is shown. The game's competition is the Season Hunt
 * (ui/hunt.ts). The scores are the game contract's own and stay there.
 */
import { SPECIES } from '../../game/content';
import { COUNTED_CATCHES, standings, weekEnd, weekId, weekStart, weekTotal } from '../../game/tournament';
import { RARITY_CLASS } from '../../i18n';
import { fmtWeight, h, shortAddr } from '../../ui/dom';
import { EXPLORER_URL } from '../../config';
import { world } from '../chain';
import { CHAIN } from '../ops';
import { getSave } from '../state';
import { state } from '../../store';
import { duration, pearl, qualityTag } from './fmt';

let countdownEl: HTMLElement | null = null;
/** The table of every angler of the week is long: it opens on request. */
let boardOpen = false;

/** Part of the Stats page's render signature: what the week's log draws from besides the save. */
export const weekSig = (): unknown => [weekId(Date.now()), world.standings, world.history, boardOpen];

export function tickRanks(): void {
  if (countdownEl && countdownEl.isConnected) countdownEl.textContent = `resets in ${duration(weekEnd(weekId(Date.now())) - Date.now())}`;
}

/** An angler's name linking to their address in the block explorer (plain text when the network has none). */
function anglerLink(name: string, address: string): HTMLElement | string {
  if (!EXPLORER_URL) return name;
  return h('a', { class: 'addr-link', text: name, title: `${address} · open in the explorer`, attrs: { href: `${EXPLORER_URL}/address/${address}`, target: '_blank', rel: 'noopener noreferrer' } });
}

/** Rows of the week's table shown before "Show all". The player's own row is always shown. */
const BOARD_ROWS = 10;

const dot = (speciesId: number): HTMLElement => h('span', { class: RARITY_CLASS[SPECIES[speciesId].rarity] }, h('span', { class: 'dot' }), SPECIES[speciesId].name);

/** The week's log, as the blocks of one card of the Stats page. `rerender` redraws the page. */
export function renderWeek(rerender: () => void): HTMLElement[] {
  const s = getSave();
  const now = Date.now();
  const week = weekId(now);
  const mine = s.weeks[week] ?? [];
  const total = weekTotal(mine);
  const me = state.wallet?.address.toLowerCase();
  // on the contracts the table is every angler who landed a fish this week; locally it is the labelled demo field
  const table: { name: string; total: number; demo: boolean; you?: boolean; address?: string }[] = CHAIN
    ? world.standings.map((r) => ({ name: r.address.toLowerCase() === me ? 'You' : shortAddr(r.address), total: r.total, demo: false, you: r.address.toLowerCase() === me, address: r.address }))
    : standings(week, now, total);
  const rank = table.findIndex((r) => r.you) + 1;
  countdownEl = h('span', { class: 'muted small' });
  tickRanks();
  const past = Object.keys(s.weeks)
    .map(Number)
    .filter((w) => w < week)
    .sort((a, b) => b - a)
    .slice(0, 8);
  return [
    h(
      'section',
      { class: 'shop-sec' },
      h('div', { class: 'dex-head' }, h('h4', { text: 'This week' }), h('div', { class: 'spacer' }), countdownEl),
      h(
        'div',
        { class: 'weekly' },
        h('div', { class: 'weekly-weight', text: pearl(total) }),
        h(
          'div',
          null,
          h('b', { text: mine.length ? (rank > 0 ? `Your week · ${rank} of ${table.length} anglers by score` : 'Your week') : 'No catches this week yet' }),
          h('div', { class: 'muted small', text: `Sum of your ${COUNTED_CATCHES} best catches this week (${mine.length}/${COUNTED_CATCHES} counted). Points are fixed when the fish is landed: selling it keeps them.` }),
        ),
      ),
      CHAIN
        ? h('p', { class: 'muted small' }, 'Community statistics, read from the game contract: every angler who landed a fish this week. It is a log, not a contest, and nothing is won here. The game’s competition is the ', h('a', { class: 'link', text: 'Season Hunt', attrs: { href: '#/hunt' } }), '.')
        : h(
            'p',
            { class: 'note-demo small' },
            h('span', { class: 'badge badge-demo', text: 'Demo' }),
            ' The anglers below are generated for preview. They are not real players, and nothing is won here.',
          ),
      table.length === 0 ? h('p', { class: 'empty', text: 'Nobody has landed a fish this week yet.' }) : null,
      table.length === 0
        ? null
        : h(
            'table',
            // a log of who fished, not a podium: no medal colours for its first rows
            { class: 'board board-list' },
            h('thead', null, h('tr', null, h('th', { text: '#' }), h('th', { text: 'Angler' }), h('th', { text: 'Score' }))),
            h(
              'tbody',
              null,
              table
                .map((r, i) => ({ r, i }))
                .filter(({ r, i }) => boardOpen || i < BOARD_ROWS || r.you)
                .map(({ r, i }) =>
                  h(
                    'tr',
                    { class: r.you ? 'me' : '' },
                    h('td', { text: String(i + 1) }),
                    h('td', null, r.address ? anglerLink(r.name, r.address) : r.name, r.demo ? h('span', { class: 'badge badge-demo', text: 'Demo' }) : null),
                    h('td', { text: pearl(r.total) }),
                  ),
                ),
            ),
          ),
      table.length > BOARD_ROWS
        ? h('button', {
            class: 'btn btn-sm btn-ghost pf-toggle',
            text: boardOpen ? 'Show fewer anglers' : `Show all ${table.length} anglers`,
            attrs: { type: 'button', 'aria-expanded': String(boardOpen) },
            onclick: () => {
              boardOpen = !boardOpen;
              rerender();
            },
          })
        : null,
    ),
    h(
      'section',
      { class: 'shop-sec' },
      h('h4', { text: 'Your counted catches' }),
      mine.length === 0
        ? h('p', { class: 'empty', text: 'Land a fish and it is counted here.' })
        : h(
            'table',
            { class: 'board' },
            h('thead', null, h('tr', null, h('th', { text: '#' }), h('th', { text: 'Fish' }), h('th', { text: 'Weight' }), h('th', { text: 'Q' }), h('th', { text: 'Pts' }))),
            h(
              'tbody',
              null,
              mine.map((e, i) => h('tr', null, h('td', { text: String(i + 1) }), h('td', null, dot(e.speciesId)), h('td', { text: fmtWeight(e.weight) }), h('td', null, qualityTag(e.quality)), h('td', { text: String(e.score) }))),
            ),
          ),
      h('p', { class: 'muted small', text: 'Score = rarity points × weight factor (0.7–1.5 of the species average) × quality (D 0.8 … S 1.3). Only ten catches count.' }),
    ),
    CHAIN ? chainHistory() : null,
    !CHAIN && past.length
      ? h(
          'section',
          { class: 'shop-sec' },
          h('h4', { text: 'Past weeks' }),
          h(
            'table',
            { class: 'board board-list' },
            h('thead', null, h('tr', null, h('th', { text: 'Week of' }), h('th', { text: 'Score' }), h('th', { text: 'Best fish' }), h('th', { text: 'Demo place' }))),
            h(
              'tbody',
              null,
              past.map((w) => {
                const list = s.weeks[w];
                const t = weekTotal(list);
                const place = standings(w, weekEnd(w) - 1, t).findIndex((r) => r.you) + 1;
                return h(
                  'tr',
                  null,
                  h('td', { text: new Date(weekStart(w)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) }),
                  h('td', { text: pearl(t) }),
                  h('td', null, list[0] ? dot(list[0].speciesId) : '—'),
                  h('td', { text: String(place) }),
                );
              }),
            ),
          ),
        )
      : null,
  ].filter((x): x is HTMLElement => !!x);
}

function chainHistory(): HTMLElement | null {
  if (world.history.length === 0) return null;
  return h(
    'section',
    { class: 'shop-sec' },
    h('h4', { text: 'Past weeks' }),
    h(
      'table',
      { class: 'board board-list' },
      h('thead', null, h('tr', null, h('th', { text: 'Week of' }), h('th', { text: 'Score' }))),
      h(
        'tbody',
        null,
        world.history.map((w) =>
          h('tr', null, h('td', { text: new Date(weekStart(w.week)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) }), h('td', { text: pearl(w.total) })),
        ),
      ),
    ),
  );
}
