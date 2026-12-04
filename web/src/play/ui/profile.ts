/**
 * My Stats (#/profile), the second page of My Room (ui/myRoom.ts): the player's fishing career as a small
 * dashboard. What matters most is on screen at once (four numbers, the biggest catch, a row of progress); the
 * detail is behind four sections that are folded until asked for.
 *
 * Where each number comes from, because there are two kinds on this page:
 * - the lifetime numbers, the records, the encyclopedia, mastery, the achievements: the player's state
 *   (game/career.ts `lifetime`, game/mastery.ts, game/progress.ts). On the contracts that is the game's own state,
 *   the same on every device;
 * - casts and catches by water: on the contracts, the game's events (play/career.ts); in the local game, the
 *   save's own counts. That history is read from the chain only while its section is open, and the section says
 *   when the counts are still being read or do not cover everything.
 *
 * The page never shows a row of zeros for a state it could not read: until the chain has answered for the account
 * it says so. The community leaderboard is another page (`#/ranks`); the week here is the player's own.
 *
 * Nothing here reads the telemetry log: that is the debug page (#/stats, ui/stats.ts), a different thing.
 */
import { SPECIES, LOCATIONS } from '../../game/content';
import { fmtRate, lifetime, type Lifetime, type WaterStats } from '../../game/career';
import { trophiesOf } from '../../game/favorites';
import { TIERS, allMastery, masterySummary, percent, type LocationMastery } from '../../game/mastery';
import { achievements, isUnlocked } from '../../game/progress';
import type { Save } from '../../game/types';
import { openFluentConnect } from '../../fluent';
import { RARITY_CLASS, RARITY_NAMES } from '../../i18n';
import { emit, state } from '../../store';
import { fmtWeight, h, icon, keepFocus, mount, segBar, sigOf } from '../../ui/dom';
import { blankBox, whilePlayerLoads } from './skeleton';
import { careerView, wantCareer, type CareerView } from '../career';
import { dailyView } from '../daily';
import { fishArt } from '../fishSprite';
import { CHAIN, playerRead, playerVerified, refresh } from '../ops';
import { getSave, rev } from '../state';
import { rarityTag } from './fmt';
import { personalHead, personalSig, personalSkeleton } from './myRoom';
import { catchDate } from './trophyRoom';
import { weekDetails, weekSig, weekSummary } from './weekLog';

type SectionId = 'waters' | 'species' | 'progress' | 'week';
/** The sections that are unfolded. All start folded: the page opens as a summary. */
const openSections = new Set<SectionId>();
/** Waters whose details are open, inside "Fishing by location". */
const openWaters = new Set<number>();
/** What is typed into the species search: kept here, so a redraw of the page does not empty the field. */
let speciesQuery = '';
let pageOpen = false;

const num = (n: number): string => n.toLocaleString('en-US');
const castWord = (n: number): string => (n === 1 ? 'cast' : 'casts');
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** The history by water is read from the chain only while the page and its section are both open. */
const syncWants = (): void => wantCareer(pageOpen && openSections.has('waters'));
/** The router says whether the page is on screen. */
export function wantProfile(on: boolean): void {
  pageOpen = on;
  syncWants();
}

let redraw: () => void = () => {};

export function initProfile(host: HTMLElement): () => void {
  const draw = mount(
    host,
    () => {
      if (location.hash !== '#/profile') return 'closed';
      // the counts by water are part of the page only while their section is open: a read that runs for another
      // reason, or its progress, never redraws a page that does not show it
      const c = openSections.has('waters') ? careerView() : null;
      const d = dailyView();
      return sigOf(
        rev(),
        playerRead(),
        playerVerified(),
        personalSig(),
        c && [c.status, c.stale, Math.round(c.progress * 100), c.counted, c.gap, c.pending],
        [d.status, d.streak, d.streakOpen],
        [...openSections],
        [...openWaters],
        openSections.has('week') ? weekSig() : null,
      );
    },
    render,
    // the sign-in is being restored or the account is being read: neither "sign in" nor an empty career
    whilePlayerLoads(() => [...personalSkeleton('stats', 'Loading your stats'), blankBox(96), blankBox(170), blankBox(56), blankBox(56)]),
  );
  // a refresh in the background redraws the page: the search field and the folds keep the keyboard
  return (redraw = keepFocus(host, draw));
}

const dot = (speciesId: number): HTMLElement => h('span', { class: RARITY_CLASS[SPECIES[speciesId].rarity] }, h('span', { class: 'dot' }), SPECIES[speciesId].name);

/** Opens a tab of the pond, or one section of its Collection (play/app.ts answers the event). */
const goTab = (tab: string): (() => void) => () => void window.dispatchEvent(new CustomEvent('fishing:open-tab', { detail: tab }));

// ------------------------------------------------------------------ 1. the four numbers

function overview(l: Lifetime): HTMLElement {
  const tile = (k: string, v: string, d: string | HTMLElement): HTMLElement =>
    h('div', { class: 'pf-prime' }, h('span', { class: 'k', text: k }), h('span', { class: 'v', text: v }), typeof d === 'string' ? h('span', { class: 'd', text: d }) : d);
  return h(
    'section',
    { class: 'card pf-card pf-top', attrs: { 'aria-label': 'Overview' } },
    h(
      'div',
      { class: 'pf-primes' },
      tile('Fish caught', num(l.catches), l.catches ? 'landed in all' : 'no catches yet'),
      tile('Catch rate', fmtRate(l.rate), l.casts ? 'of your casts land a fish' : 'no casts yet'),
      tile('Species', `${l.discovered}/${l.species}`, segBar(l.discovered, l.species, 12, 'pf-meter')),
      tile('Waters', `${l.unlocked}/${l.waters}`, segBar(l.unlocked, l.waters, l.waters, 'pf-meter')),
    ),
    h('p', { class: 'muted small pf-top-note', text: `${num(l.casts)} ${castWord(l.casts)} in all · ${CHAIN ? 'lifetime numbers kept by the game contract, the same on every device' : 'lifetime numbers of this local game'}` }),
  );
}

// ------------------------------------------------------------------ 2. the biggest catch

function personalBest(s: Save): HTMLElement {
  const o = s.records.overall;
  if (!o) {
    return h(
      'section',
      { class: 'card pf-card pf-best none', attrs: { 'aria-label': 'Personal best' } },
      h('h3', { text: 'Personal best' }),
      h('p', { class: 'empty', text: 'No catches yet. Your biggest fish will be framed here.' }),
      h('a', { class: 'btn btn-sm btn-primary', text: 'Go fishing', attrs: { href: '#/' } }),
    );
  }
  const sp = SPECIES[o.speciesId];
  return h(
    'section',
    { class: `card pf-card pf-best ${RARITY_CLASS[sp.rarity]}`, attrs: { 'aria-label': 'Personal best' } },
    h('h3', { text: 'Personal best' }),
    h(
      'div',
      { class: 'pf-best-body' },
      fishArt(o.speciesId, { cls: 'pf-best-art' }),
      h(
        'div',
        { class: 'pf-best-facts' },
        h('span', { class: 'pf-best-weight', text: fmtWeight(o.weight) }),
        h('span', { class: 'pf-best-name' }, sp.name, ' ', rarityTag(sp.rarity)),
        h('span', { class: 'muted small', text: `${LOCATIONS[o.locationId]?.name ?? 'Unknown waters'}${o.at > 0 ? ` · ${catchDate(o.at)}` : ''}` }),
      ),
    ),
    // a record is of the catch, not of what is in the keepnet today
    h('p', { class: 'muted small', text: 'The heaviest fish you have ever landed. The record stays yours whatever became of the fish.' }),
  );
}

// ------------------------------------------------------------------ 3. progress, in one row

function progressRow(s: Save, l: Lifetime, mastery: LocationMastery[]): HTMLElement {
  const sum = masterySummary(mastery);
  const ach = achievements(s);
  const done = ach.filter((a) => a.done).length;
  const waiting = ach.filter((a) => a.done && !a.claimed).length;
  const d = dailyView();
  const streak = d.streak === null ? '—' : `${d.streak}${d.streakOpen && d.streak > 0 ? '+' : ''}`;
  const streakNote = d.streak === null ? (d.status === 'guest' ? 'sign in to see it' : d.status === 'error' ? 'could not be read just now' : 'being counted…') : `${d.streak === 1 ? 'day' : 'days'} in a row`;
  const mini = (id: string, k: string, v: string, note: string, go: string, onclick: () => void, cls = ''): HTMLElement =>
    h(
      'button',
      { class: `pf-mini ${cls}`, title: go, attrs: { type: 'button', id: `pf-mini-${id}` }, onclick },
      h('span', { class: 'k', text: k }),
      h('span', { class: 'v', text: v }),
      h('span', { class: 'd', text: note }),
    );
  return h(
    'section',
    { class: 'card pf-card pf-progress', attrs: { 'aria-label': 'Progress' } },
    h('h3', { text: 'Progress' }),
    h(
      'div',
      { class: 'pf-minis' },
      mini('mastery', 'Water mastery', `${sum.tiers}/${sum.tiersTotal}`, 'tiers complete', 'Open the Collection: every water and its mastery', goTab('species')),
      mini('ach', 'Achievements', `${done}/${ach.length}`, waiting ? `${waiting} to claim` : 'complete', 'Open the achievements', goTab('achievements'), waiting ? 'ready' : ''),
      mini('daily', 'Daily streak', streak, streakNote, 'Open today’s challenges', goTab('daily')),
      h(
        'div',
        { class: 'pf-mini pf-mini-pair' },
        h('span', { class: 'k', text: 'Rare catches' }),
        h('span', { class: 'v' }, h('span', { class: 'r4', text: num(l.legendary), title: `${num(l.legendary)} Legendary fish landed` }), h('span', { class: 'sep', text: '·' }), h('span', { class: 'r5', text: num(l.mythic), title: `${num(l.mythic)} Mythic fish landed` })),
        h('span', { class: 'd', text: 'Legendary · Mythic' }),
      ),
    ),
  );
}

// ------------------------------------------------------------------ the folds

/** A section that is folded until asked for: its title, one line that says what is inside, and the body. */
function fold(id: SectionId, title: string, summary: string, body: () => (HTMLElement | null)[]): HTMLElement {
  const isOpen = openSections.has(id);
  const bodyId = `pf-sec-${id}`;
  return h(
    'section',
    { class: `card pf-fold${isOpen ? ' open' : ''}` },
    h(
      'h3',
      { class: 'pf-fold-h' },
      h(
        'button',
        {
          class: 'pf-fold-head',
          attrs: { type: 'button', id: `pf-fold-${id}`, 'aria-expanded': String(isOpen), 'aria-controls': bodyId },
          onclick: () => {
            if (!openSections.delete(id)) openSections.add(id);
            syncWants();
            emit();
          },
        },
        h('span', { class: 'dd-caret', attrs: { 'aria-hidden': 'true' } }),
        h('span', { class: 'pf-fold-title', text: title }),
        h('span', { class: 'pf-fold-sum', text: summary }),
      ),
    ),
    isOpen ? h('div', { class: 'pf-fold-body', attrs: { id: bodyId } }, ...body()) : null,
  );
}

// ------------------------------------------------------------------ 4a. fishing by location

/** What the page says about how whole the counts by water are. Null: they are whole and there is nothing to add. */
function careerNote(c: CareerView): HTMLElement | null {
  const pct = Math.round(c.progress * 100);
  if (c.status === 'reading') {
    return h(
      'div',
      { class: 'pf-note', attrs: { role: 'status' } },
      h('b', { text: `Reading your fishing history from the chain… ${pct}%` }),
      segBar(pct, 100, 20, 'pf-meter'),
      h('span', { class: 'muted small', text: 'The counts below are incomplete until this reaches the end. It is done once per device; later visits read only what is new.' }),
    );
  }
  if (c.status === 'error') {
    return h(
      'div',
      { class: 'pf-note warn-box', attrs: { role: 'status' } },
      h('b', { text: 'Your fishing history could not be read from the chain.' }),
      h('span', { class: 'muted small', text: `${pct > 0 ? `It was read ${pct}% of the way: the counts below are incomplete. ` : 'Nothing is shown by water rather than a guess. '}Trying again shortly.` }),
    );
  }
  const stale = c.stale ? ' The chain could not be read just now: this is the last copy kept on this device.' : '';
  if (c.status === 'partial') {
    const parts = [c.gap.catches ? `${num(c.gap.catches)} fish` : '', c.gap.casts ? `${num(c.gap.casts)} ${castWord(c.gap.casts)}` : ''].filter(Boolean).join(' and ');
    const why =
      c.source === 'local'
        ? `This game counts by water since ${DATE.format(c.since ?? Date.now())}. What you fished before that is in your lifetime totals, but no water can be named for it.`
        : 'The game’s event history does not account for all of your lifetime totals, so the counts by water are incomplete.';
    return h('div', { class: 'pf-note warn-box', attrs: { role: 'status' } }, h('b', { text: `Not counted by water: ${parts}.` }), h('span', { class: 'muted small', text: why + stale }));
  }
  if (c.status === 'unverified') {
    return h(
      'div',
      { class: 'pf-note warn-box', attrs: { role: 'status' } },
      h('b', { text: 'These counts could not be checked against the game’s own totals.' }),
      h('span', { class: 'muted small', text: `They are every cast and catch found in the game’s events, but treat them as possibly incomplete.${stale}` }),
    );
  }
  if (stale) return h('div', { class: 'pf-note warn-box', attrs: { role: 'status' } }, h('span', { class: 'muted small', text: stale.trim() }));
  if (c.pending.casts || c.pending.catches) {
    const parts = [c.pending.catches ? `${num(c.pending.catches)} fish` : '', c.pending.casts ? `${num(c.pending.casts)} ${castWord(c.pending.casts)}` : ''].filter(Boolean).join(' and ');
    return h('div', { class: 'pf-note', attrs: { role: 'status' } }, h('span', { class: 'muted small', text: `Your latest ${parts} will be counted here in a few seconds, once the chain has settled them.` }));
  }
  return null;
}

function waterRow(s: Save, w: WaterStats, m: LocationMastery, c: CareerView): HTMLElement {
  const loc = LOCATIONS[w.locationId];
  const isOpen = openWaters.has(loc.id);
  const locked = !isUnlocked(s, loc);
  const best = s.records.byLocation[loc.id];
  const most = Math.max(1, ...c.waters.map((x) => x.catches));
  const id = `pf-water-${loc.id}`;
  const fact = (k: string, v: string | HTMLElement): HTMLElement => h('div', { class: 'pf-fact' }, h('dt', { text: k }), h('dd', null, v));
  return h(
    'article',
    { class: `pf-water${isOpen ? ' open' : ''}${w.catches === 0 && w.casts === 0 ? ' idle' : ''}` },
    h(
      'button',
      {
        class: 'pf-water-head',
        attrs: { type: 'button', id: `${id}-head`, 'aria-expanded': String(isOpen), 'aria-controls': id },
        onclick: () => {
          if (isOpen) openWaters.delete(loc.id);
          else openWaters.add(loc.id);
          emit();
        },
      },
      h('span', { class: 'pf-water-name' }, locked ? icon('lock', 'Locked') : null, loc.name),
      segBar(w.catches, most, 24, 'pf-bar'),
      h('span', { class: 'pf-water-n', text: `${num(w.catches)} fish` }),
      h('span', { class: 'pf-water-r muted', text: w.casts ? `${num(w.casts)} ${castWord(w.casts)} · ${fmtRate(w.rate)}` : 'no casts' }),
      h('span', { class: 'pf-caret', text: isOpen ? '−' : '+', attrs: { 'aria-hidden': 'true' } }),
    ),
    isOpen
      ? h(
          'div',
          { class: 'pf-water-more', attrs: { id } },
          h(
            'dl',
            { class: 'pf-facts' },
            fact('Fish caught', num(w.catches)),
            fact('Casts', num(w.casts)),
            fact('Catch rate', fmtRate(w.rate)),
            c.source === 'chain' ? fact('No bite', num(w.misses)) : null,
            fact('Biggest fish here', best ? h('span', null, dot(best.speciesId), ` · ${fmtWeight(best.weight)}`) : '—'),
            fact('Most caught', w.top ? h('span', null, dot(w.top.speciesId), ` ×${num(w.top.count)}`) : '—'),
            fact('Mastery', m.level > 0 ? TIERS[m.level - 1].name : m.current ? `${percent(m.progress, false)}% of ${TIERS[0].name}` : '—'),
          ),
          w.species.length > 1
            ? h(
                'div',
                { class: 'pf-species' },
                w.species.map((x) => h('span', { class: 'pf-chip' }, dot(x.speciesId), ` ×${num(x.count)}`)),
              )
            : null,
          locked ? h('p', { class: 'muted small', text: 'This water is still locked.' }) : w.casts === 0 && w.catches === 0 ? h('p', { class: 'muted small', text: 'Nothing fished here yet.' }) : null,
        )
      : null,
  );
}

function byLocation(s: Save, mastery: LocationMastery[]): (HTMLElement | null)[] {
  const c = careerView();
  const empty = c.status === 'error' && c.counted.casts === 0 && c.counted.catches === 0;
  return [
    h('p', { class: 'muted small', text: c.source === 'chain' ? 'Counted from the game’s own events on chain, water by water. Fish you sold or sent away are still here.' : 'Counted by this game as you fish, water by water.' }),
    careerNote(c),
    empty ? null : h('div', { class: 'pf-waters' }, c.waters.map((w) => waterRow(s, w, mastery[w.locationId], c))),
  ];
}

// ------------------------------------------------------------------ 4b. records by species

function bySpecies(s: Save, l: Lifetime): (HTMLElement | null)[] {
  const list = Object.entries(s.dex)
    .map(([id, e]) => ({ id: Number(id), ...e }))
    .sort((a, b) => b.best - a.best);
  const rows = list.map((e, i) =>
    h('tr', { attrs: { 'data-name': SPECIES[e.id].name.toLowerCase() } }, h('td', { text: String(i + 1) }), h('td', null, dot(e.id)), h('td', { text: fmtWeight(e.best) }), h('td', { text: `×${num(e.count)}` })),
  );
  const none = h('p', { class: 'muted small hidden', text: 'No species matches.' });
  /** Filters the rows in place: redrawing the table would take the cursor out of the field. */
  const filter = (): void => {
    const q = speciesQuery.trim().toLowerCase();
    let shown = 0;
    for (const r of rows) {
      const hit = (r.dataset.name ?? '').includes(q);
      r.classList.toggle('hidden', !hit);
      if (hit) shown++;
    }
    none.classList.toggle('hidden', shown > 0 || rows.length === 0);
  };
  const search = h('input', {
    class: 'pf-search',
    attrs: { type: 'search', id: 'pf-species-search', placeholder: 'Find a species', 'aria-label': 'Find a species', value: speciesQuery },
    oninput: (e: Event) => {
      speciesQuery = (e.target as HTMLInputElement).value;
      filter();
    },
  });
  filter();
  return [
    h(
      'div',
      { class: 'pf-rarities' },
      l.byRarity.map((r) =>
        h(
          'div',
          { class: `pf-rarity ${RARITY_CLASS[r.rarity]}`, title: `${num(r.caught)} ${RARITY_NAMES[r.rarity]} fish caught in all` },
          h('span', { class: 'k' }, h('span', { class: 'dot' }), RARITY_NAMES[r.rarity]),
          h('span', { class: 'v', text: `${r.discovered}/${r.species}` }),
          h('span', { class: 'd', text: `${num(r.caught)} caught` }),
        ),
      ),
    ),
    list.length === 0
      ? h('p', { class: 'empty', text: 'No species discovered yet. Each one you land gets its row here, with your best weight.' })
      : h(
          'div',
          { class: 'pf-by-species' },
          search,
          h('table', { class: 'board' }, h('thead', null, h('tr', null, h('th', { text: '#' }), h('th', { text: 'Species' }), h('th', { text: 'Personal best' }), h('th', { text: 'Caught' }))), h('tbody', null, rows)),
          none,
        ),
  ];
}

// ------------------------------------------------------------------ 4c. achievements and progress

function progressDetails(s: Save, l: Lifetime, mastery: LocationMastery[]): (HTMLElement | null)[] {
  const sum = masterySummary(mastery);
  const ach = achievements(s);
  const collections = ach.filter((a) => a.id.startsWith('loc:'));
  const waiting = ach.filter((a) => a.done && !a.claimed);
  // what is nearest to done, so the next thing to fish for is on the page
  const next = ach
    .filter((a) => !a.done && a.goal > 0)
    .sort((a, b) => b.have / b.goal - a.have / a.goal)
    .slice(0, 3);
  const trophies = trophiesOf(s).length;
  const link = (id: string, text: string, tab: string): HTMLElement => h('button', { class: 'pf-link', text, attrs: { type: 'button', id: `pf-link-${id}` }, onclick: goTab(tab) });
  const fact = (k: string, ...v: (Node | string | null)[]): HTMLElement => h('div', { class: 'pf-fact' }, h('dt', { text: k }), h('dd', null, ...v));
  return [
    h(
      'dl',
      { class: 'pf-facts pf-facts-wide' },
      fact('Experience', `${num(l.xp)} XP in all · ${num(l.levelNeeds - l.levelXp)} to level ${l.level + 1}`),
      fact('Water mastery', `${sum.title}. `, link('mastery', 'Each water in the Collection →', 'species')),
      fact('Collections complete', `${collections.filter((a) => a.done).length}/${collections.length} waters. `, link('collections', 'Species →', 'species')),
      fact('Saved trophies', `${num(trophies)} in your keepnet now. `, h('a', { class: 'pf-link', text: 'My Trophy Room →', attrs: { href: '#/room', id: 'pf-link-room' } })),
    ),
    waiting.length
      ? h('div', { class: 'pf-note', attrs: { role: 'status' } }, h('b', { text: `${waiting.length} ${waiting.length === 1 ? 'reward is' : 'rewards are'} ready to claim.` }), h('span', { class: 'small' }, link('claim', 'Claim in Achievements →', 'achievements')))
      : null,
    h('h4', { text: next.length ? 'Closest to done' : 'Achievements' }),
    next.length
      ? h(
          'div',
          { class: 'pf-next' },
          next.map((a) => h('div', { class: 'pf-next-row' }, h('span', { class: 'pf-next-name' }, h('b', { text: a.title }), h('span', { class: 'muted small', text: a.desc })), segBar(a.have, a.goal, 12, 'pf-meter'), h('span', { class: 'pf-next-n', text: `${a.have}/${a.goal}` }))),
        )
      : h('p', { class: 'muted small', text: 'Every achievement is complete.' }),
    h('p', { class: 'muted small' }, 'Every achievement and its reward: ', link('all', 'Achievements →', 'achievements')),
  ];
}

// ------------------------------------------------------------------ the page

function render(): HTMLElement[] {
  const w = state.wallet;
  const head = personalHead('stats', () => redraw());
  if (CHAIN && !w) {
    return [
      ...head,
      h(
        'section',
        { class: 'card pf-card pf-empty' },
        h('p', { text: 'Sign in to see your fishing career.' }),
        h('p', { class: 'muted small', text: 'Your catches, records and progress are kept by the game contract, so they follow your account to any device.' }),
        h('button', { class: 'btn btn-wallet', text: 'Connect with Fluent', attrs: { type: 'button' }, onclick: openFluentConnect }),
      ),
    ];
  }
  if (CHAIN && !playerRead()) {
    return [...head, h('section', { class: 'card pf-card pf-empty', attrs: { role: 'status', 'aria-busy': 'true' } }, h('p', { class: 'muted', text: 'Reading your game from the chain…' }))];
  }
  // the chain has not answered for this account: an empty save is not a career of zeros
  if (!playerVerified()) {
    return [
      ...head,
      h(
        'section',
        { class: 'card pf-card pf-empty', attrs: { role: 'status' } },
        h('p', { text: 'Your stats could not be read from the chain.' }),
        h('p', { class: 'muted small', text: 'Nothing is shown rather than numbers that might be wrong. Your progress is kept by the game contract and is not affected.' }),
        h('button', { class: 'btn btn-primary', text: 'Try again', attrs: { type: 'button', id: 'pf-retry' }, onclick: () => void refresh() }),
      ),
    ];
  }
  const s = getSave();
  const l = lifetime(s);
  const mastery = allMastery(s.dex);
  const ach = achievements(s);
  const best = Object.entries(s.dex).sort((a, b) => b[1].best - a[1].best)[0];
  return [
    ...head,
    overview(l),
    h('div', { class: 'pf-pair' }, personalBest(s), progressRow(s, l, mastery)),
    fold('waters', 'Fishing by location', CHAIN ? 'casts, catches and catch rate in each water · read from the chain when opened' : 'casts, catches and catch rate in each water', () => byLocation(s, mastery)),
    fold('species', 'Records by species', best ? `${l.discovered} species · heaviest: ${SPECIES[Number(best[0])].name}, ${fmtWeight(best[1].best)}` : 'no species yet', () => bySpecies(s, l)),
    fold('progress', 'Achievements & progress', `${ach.filter((a) => a.done).length}/${ach.length} achievements · level ${l.level}`, () => progressDetails(s, l, mastery)),
    fold('week', 'Weekly history', weekSummary(), weekDetails),
  ];
}
