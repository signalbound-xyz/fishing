/**
 * The player's own week, a section of My Stats (ui/profile.ts): this week's score, the catches that count toward
 * it, and the weeks before. Personal history only. Where the score stands among every angler is the leaderboard's
 * business (`#/ranks`, ui/ranks.ts), and this section links there instead of repeating it.
 */
import { SPECIES } from '../../game/content';
import { COUNTED_CATCHES, weekEnd, weekId, weekStart, weekTotal } from '../../game/tournament';
import { RARITY_CLASS } from '../../i18n';
import { fmtWeight, h, segBar } from '../../ui/dom';
import { world } from '../chain';
import { CHAIN } from '../ops';
import { getSave } from '../state';
import { duration, pearl, qualityTag } from './fmt';
import { emptyNote } from '../../ui/panel';
import { textLink } from '../../ui/button';

const dot = (speciesId: number): HTMLElement => h('span', { class: RARITY_CLASS[SPECIES[speciesId].rarity] }, h('span', { class: 'dot' }), SPECIES[speciesId].name);
const weekOf = (week: number): string => new Date(weekStart(week)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** How the score of a catch is worked out, in one line: the same words on this page and on the leaderboard. */
export const SCORE_RULE = 'Score of a catch = rarity points × weight factor (0.7–1.5 of the species average) × quality (D 0.8 … S 1.3). Points are fixed when the fish is landed: selling it keeps them.';

/** Countdowns to the week's reset that are on screen: `tickWeek` keeps them running between renders. */
const countdowns = new Set<HTMLElement>();
export function resetCountdown(cls = 'muted small'): HTMLElement {
  const el = h('span', { class: cls });
  countdowns.add(el);
  paint(el);
  return el;
}
const paint = (el: HTMLElement): void => void (el.textContent = `resets in ${duration(weekEnd(weekId(Date.now())) - Date.now())}`);
export function tickWeek(): void {
  for (const el of countdowns) {
    if (el.isConnected) paint(el);
    else countdowns.delete(el);
  }
}

/** Part of the Stats page's render signature while this section is open. */
export const weekSig = (): unknown => [weekId(Date.now()), world.history];

/** The section's one line while it is folded. */
export function weekSummary(): string {
  const mine = getSave().weeks[weekId(Date.now())] ?? [];
  return mine.length ? `This week: ${pearl(weekTotal(mine))} points · ${mine.length}/${COUNTED_CATCHES} catches counted` : 'No catches this week yet';
}

export function weekDetails(): HTMLElement[] {
  const s = getSave();
  const week = weekId(Date.now());
  const mine = s.weeks[week] ?? [];
  const total = weekTotal(mine);
  // on the contracts the past weeks are the lens's answer; the local game keeps them in the save
  const past: { week: number; total: number; best: number | null }[] = CHAIN
    ? world.history.map((w) => ({ week: w.week, total: w.total, best: null }))
    : Object.keys(s.weeks)
        .map(Number)
        .filter((w) => w < week)
        .sort((a, b) => b - a)
        .slice(0, 8)
        .map((w) => ({ week: w, total: weekTotal(s.weeks[w]), best: s.weeks[w][0]?.speciesId ?? null }));
  return [
    h(
      'div',
      { class: 'weekly' },
      h('div', { class: 'weekly-weight', text: pearl(total) }),
      h(
        'div',
        { class: 'pf-week-now' },
        h('b', { text: mine.length ? 'Your score this week' : 'No catches this week yet' }),
        h('div', { class: 'pf-week-count' }, segBar(mine.length, COUNTED_CATCHES, COUNTED_CATCHES, 'pf-meter'), h('span', { class: 'muted small', text: `${mine.length}/${COUNTED_CATCHES} catches counted` }), resetCountdown()),
      ),
    ),
    h('p', { class: 'muted small' }, `The sum of your ${COUNTED_CATCHES} best catches of the week. Where it stands among all anglers is on the `, textLink({ href: '#/ranks', text: 'Leaderboard →' })),
    h('h4', { text: 'Counted catches' }),
    mine.length === 0
      ? emptyNote('Land a fish and it is counted here.')
      : h(
          'table',
          { class: 'board board-list' },
          h('thead', null, h('tr', null, h('th', { text: '#' }), h('th', { text: 'Fish' }), h('th', { text: 'Weight' }), h('th', { text: 'Q' }), h('th', { text: 'Pts' }))),
          h(
            'tbody',
            null,
            mine.map((e, i) => h('tr', null, h('td', { text: String(i + 1) }), h('td', null, dot(e.speciesId)), h('td', { text: fmtWeight(e.weight) }), h('td', null, qualityTag(e.quality)), h('td', { text: String(e.score) }))),
          ),
        ),
    h('p', { class: 'muted small', text: `${SCORE_RULE} Only ${COUNTED_CATCHES} catches count.` }),
    h('h4', { text: 'Past weeks' }),
    past.length === 0
      ? emptyNote('No earlier week with a catch yet.')
      : h(
          'table',
          { class: 'board board-list' },
          h('thead', null, h('tr', null, h('th', { text: 'Week of' }), h('th', { text: 'Score' }), CHAIN ? null : h('th', { text: 'Best fish' }))),
          h(
            'tbody',
            null,
            past.map((w) => h('tr', null, h('td', { text: weekOf(w.week) }), h('td', { text: pearl(w.total) }), CHAIN ? null : h('td', null, w.best === null ? '—' : dot(w.best)))),
          ),
        ),
  ];
}
