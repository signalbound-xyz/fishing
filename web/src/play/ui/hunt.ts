/**
 * The Season Hunt page, and the hunt's strip under the pond's Cast button.
 *
 * A weekly season is three hunts, one after another: each has its own target fish, its own waters and bonus table,
 * its own prize and its own winner: the first angler whose seasonal cast hooks the fish and ends with a landed
 * catch (LANDING_RULE below; the first hunt contract counted the hook alone). The page reads from the top down:
 *
 *   the week       what it is called, its dates, what it pays in all, how far it has got, what comes next
 *   three hunts    a tile each, the one that matters now picked
 *   the hunt       its fish and prize, where it stands, the player's own setup and chance, and one action: Go Fishing
 *   on request     Optimize Your Setup (the full odds calculator), and how the hunt works
 *
 * Fishing happens at the pond, with the player's own tackle: a seasonal cast is an ordinary cast that is also an
 * attempt at the target. Nothing on this page buys or equips anything.
 *
 * Which seasons make a week is a list kept beside the contracts (game/week.ts). Everything else on the page is the
 * contract's: the dates, the prizes, who holds the catch, whether it was claimed. The chance of a cast is the
 * season's own table (game/hunt.ts mirrors the contract's arithmetic exactly), and whether a cast hooked the target
 * is the contract's answer, never a guess.
 */
import { EXPLORER_URL, deployment } from '../../config';
import { accountExplorerLink, accountLink, accountName, nameSig } from './accountLink';
import { LOCATIONS, SPECIES } from '../../game/content';
import { atLeastOnce, bestChance, bonusParts, chanceOf, countdown, levelOfXp, oddsText, shareText, timesText, type HuntStatus } from '../../game/hunt';
import { canEnter } from '../../game/progress';
import type { Save } from '../../game/types';
import { CARD_LABEL, DIFFICULTY_LABEL, PRIZE_LABEL, STAGE_LABEL, claimable, concluded, featuredHunt, huntStage, pageState, prizeState, progressText, type CardStatus, type HuntStage, type WeekHunt, type WeekView } from '../../game/week';
import { openFluentConnect } from '../../fluent';
import { emit, state } from '../../store';
import { LURES, RODS } from '../../tackle/catalog';
import { h, mount, shortAddr, sigOf } from '../../ui/dom';
import { fishArt } from '../fishSprite';
import { HUNT_DEPLOYED, huntDemo, activeHunt, armHunt, earlier, earlierOps, huntBlocker, huntCastFor, huntNow, huntOps, hunts, isFinal, loadHunts, myChance, myHits, myOnTheLine, myWaiting, needsTicket, showMoreHunts, statusNow, syncHunt, tackleOf, ticketBlocker, ticketText, weekNow, weeksNow, type EarlierHunt, type HuntSeason, type PendingAttempt } from '../hunt';
import { CHAIN, ops, refresh } from '../ops';
import { getSave, rev } from '../state';
import { rarityTag, difficultyTag } from './fmt';
import { playerLoading } from './header';
import { button, linkButton, type ButtonOpts, textButton, textLink } from '../../ui/button';
import { badge, type BadgeOpts } from '../../ui/badge';
import { foldHead } from '../../ui/fold';

type Week = WeekView<HuntSeason>;
type Hunt = WeekHunt<HuntSeason>;

const visible = (): boolean => location.hash === '#/hunt';
/** The hunt is shown: it is deployed and the game runs on the contracts, or its made-up preview is on (play/hunt.ts). */
const live = (): boolean => HUNT_DEPLOYED && (CHAIN || huntDemo());
const blend = (n: number): string => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const fishName = (s: HuntSeason): string => SPECIES[s.speciesId]?.name ?? `Fish #${s.speciesId}`;
const waterName = (id: number): string => LOCATIONS[id]?.name ?? `Water ${id}`;
const rodName = (id: number): string => RODS[id]?.name ?? `Rod ${id}`;
const lureName = (id: number | null): string => (id === null ? 'No lure' : (LURES[id]?.name ?? `Lure ${id}`));
const date = (unix: number): string => new Date(unix * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const explorer = (path: string, text: string, title?: string): HTMLElement =>
  EXPLORER_URL ? textLink({ href: `${EXPLORER_URL}/${path}`, text, title, external: true }) : h('span', { text, title });

const utc = (unix: number, opts: Intl.DateTimeFormatOptions): string => new Date(unix * 1000).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
const monthDay = (unix: number): string => utc(unix, { month: 'short', day: 'numeric' });
/** `Wednesday, Dec 9, 00:00 UTC`: when something is scheduled. */
const utcMoment = (unix: number): string => `${utc(unix, { weekday: 'long', month: 'short', day: 'numeric' })}, ${new Date(unix * 1000).toISOString().slice(11, 16)} UTC`;

/** `Dec 7 – 13` or `Nov 30 – Dec 6`: the days from `start` to the last second before `end`, in UTC. */
export function dateRange(start: number, end: number): string {
  const last = Math.max(start, end - 1);
  if (monthDay(start) === monthDay(last)) return monthDay(start);
  return utc(start, { month: 'short' }) === utc(last, { month: 'short' }) ? `${monthDay(start)} – ${utc(last, { day: 'numeric' })}` : `${monthDay(start)} – ${monthDay(last)}`;
}

/** `Mon–Tue`: the weekdays a hunt runs on, in UTC. */
export function weekdays(start: number, end: number): string {
  const a = utc(start, { weekday: 'short' });
  const b = utc(Math.max(start, end - 1), { weekday: 'short' });
  return a === b && end - start <= 86_400 ? a : `${a}–${b}`;
}

/** The week the page shows; null = the current one. The hunt of it that is open; null = the one that matters now. */
let pickedWeek: string | null = null;
let pickedHunt: number | null = null;
let loadingMore = false;
/** Tackle and water tried on in the odds block instead of the player's own: a what-if, nothing is equipped. */
let tried: { rod?: number; lure?: number | null; water?: number } = {};
function tryOn(patch: typeof tried): void {
  tried = { ...tried, ...patch };
  emit();
}
/** Weeks listed in the archive before "show older". */
let archiveShown = 4;
/** The two blocks that open on request: the odds calculator, and how the hunt works. */
let optimizeOpen = false;
let rulesOpen = false;

/** A hooked target counts only once the fish of that cast is landed: the rule of the hunt this build talks to. */
const LANDING_RULE = 'Hooking the target is not enough. Your seasonal cast must also end with a successfully landed fish.';
const landingRule = (): boolean => hunts.landingRule === true;

/** A card that folds: its heading is the button. `body` is built only while it is open. */
function fold(cls: string, title: string, hint: string, open: boolean, toggle: () => void, body: () => (HTMLElement | null)[]): HTMLElement {
  return h(
    'section',
    { class: `card hunt-card hunt-fold ${cls}${open ? ' open' : ''}` },
    h(
      'h3',
      null,
      foldHead({ open: open, class: 'hunt-fold-btn', ontoggle: () => {
            toggle();
            emit();
          } },
        h('span', { text: title }),
        h('span', { class: 'hunt-fold-hint', text: hint }),
      ),
    ),
    ...(open ? body() : []),
  );
}

function shownWeek(weeks: Week[]): Week | null {
  return (pickedWeek !== null ? weeks.find((w) => w.id === pickedWeek) : undefined) ?? weekNow();
}

function shownHunt(w: Week): Hunt | null {
  return (pickedHunt !== null ? w.hunts.find((x) => x.seasonId === pickedHunt) : undefined) ?? featuredHunt(w);
}

function pick(week: string | null, hunt: number | null): void {
  pickedWeek = week;
  pickedHunt = hunt;
  emit();
}

/** A countdown the page repaints every second without re-rendering: `data-until` holds the unix time. */
function until(unix: number, cls = ''): HTMLElement {
  return h('span', { class: `hunt-clock ${cls}`, text: countdown(unix - huntNow()), attrs: { 'data-until': String(unix) } });
}

function paintClocks(root: ParentNode = document): void {
  const now = huntNow();
  root.querySelectorAll<HTMLElement>('[data-until]').forEach((el) => {
    const text = countdown(Number(el.dataset.until) - now);
    if (el.textContent !== text) el.textContent = text;
  });
}

/** How a status reads at a glance: live is filled green, a prize to take is filled gold, waiting is amber, over is dim. */
const CARD_LOOK: Record<CardStatus, BadgeOpts> = { upcoming: { tone: 'accent' }, active: { tone: 'ok', solid: true }, pending: { tone: 'warn' }, winner: { tone: 'gold', solid: true }, none: { tone: 'dim' }, off: { tone: 'dim' }, missing: { tone: 'dim' } };
const WEEK_LOOK: Record<Week['state'], BadgeOpts> = { upcoming: { tone: 'accent' }, running: { tone: 'ok', solid: true }, finalizing: { tone: 'warn' }, over: { tone: 'dim' } };
const STAGE_LOOK: Record<HuntStage, BadgeOpts> = {
  upcoming: { tone: 'accent' },
  unfunded: { tone: 'warn' },
  active: { tone: 'ok', solid: true },
  confirming: { tone: 'gold', solid: true },
  closing: { tone: 'warn' },
  awaiting: { tone: 'warn' },
  claimable: { tone: 'gold', solid: true },
  won: { tone: 'gold' },
  claimed: { tone: 'gold' },
  expired: { tone: 'dim' },
  off: { tone: 'dim' },
};
const cardPill = (c: CardStatus): HTMLElement => badge(CARD_LABEL[c], { ...CARD_LOOK[c], class: 'hunt-pill' });
const WEEK_STATE: Record<Week['state'], string> = { upcoming: 'Upcoming', running: 'In progress', finalizing: 'Finalizing', over: 'Completed' };
const weekPill = (w: Week): HTMLElement => badge(WEEK_STATE[w.state], { ...WEEK_LOOK[w.state], class: 'hunt-pill' });
const who = (player: string): string => (state.wallet?.address.toLowerCase() === player.toLowerCase() ? 'you' : accountName(player));

// ------------------------------------------------------------------ the page

export function initHunt(root: HTMLElement): () => void {
  if (!live()) {
    root.append(
      h(
        'div',
        { class: 'card hunt-off' },
        h('span', { class: 'hunt-kicker', text: 'Season Hunt' }),
        h('h2', { text: 'One week. Three fish. Three prizes.' }),
        h('p', {
          class: 'muted',
          text: CHAIN
            ? 'The Season Hunt is not deployed on this network yet. When a weekly season opens, its three hunts are fished right at the pond, with your own rod and lures.'
            : 'The Season Hunt runs on the contracts: its casts, its winner and its prize live onchain. This is the local game, so there is none here.',
        }),
      ),
    );
    return () => undefined;
  }
  const main = h('div', { class: 'col-left hunt-main' });
  const side = h('div', { class: 'col-right card hunt-side' });
  root.append(main, side);
  const sig = (): string => {
    const save = getSave();
    // every hunt's card status: the page follows the clock from one read of the chain to the next
    const statuses = weeksNow()
      .map((w) => `${w.id}:${w.hunts.map((x) => x.status).join(',')}`)
      .join('|');
    return sigOf(
      hunts.rev,
      statuses,
      hunts.loaded,
      hunts.failed,
      state.wallet?.address,
      nameSig(),
      visible(),
      rev(),
      save.location,
      save.equipped,
      hunts.busy,
      loadingMore,
      pickedWeek,
      pickedHunt,
      archiveShown,
      tried,
      playerLoading(Date.now()),
      optimizeOpen,
      rulesOpen,
      hunts.landingRule,
      myHits().length,
      myOnTheLine().length,
    );
  };
  const renderMain = mount(main, sig, mainView);
  const renderSide = mount(side, sig, sideView);
  return () => {
    syncHunt();
    if (!visible()) return;
    renderMain();
    renderSide();
  };
}

let ticks = 0;
/** Once a second: the countdowns, a status that the clock moved on, and a fresh read every 15 seconds. */
export function tickHunt(): void {
  if (!live()) return;
  paintClocks();
  ticks++;
  const open = visible() && document.visibilityState === 'visible';
  // the pond shows the hunt's strip, so the seasons are kept fresh there too, less often
  if (ticks % (open ? 15 : 45) === 0 && document.visibilityState === 'visible' && !hunts.busy) void loadHunts();
  else if (ticks % 5 === 0) emit(); // statuses and the strip follow the clock
}

function mainView(): HTMLElement[] {
  const weeks = weeksNow();
  const page = pageState({ loaded: hunts.loaded, failed: hunts.failed, seasons: hunts.list.length, weeks: weeks.length });
  if (page === 'loading' || page === 'error') {
    return [h('div', { class: 'card hunt-card', attrs: { role: 'status' } }, h('p', { class: page === 'error' ? 'warn' : 'muted', text: page === 'error' ? 'Cannot read the seasons from the network. Trying again…' : 'Reading the seasons…' }))];
  }
  const w = shownWeek(weeks);
  if (page === 'empty' || !w) {
    return [
      h(
        'div',
        { class: 'card hunt-card' },
        h('span', { class: 'hunt-kicker', text: 'Season Hunt' }),
        h('h2', { text: 'No season has been announced yet' }),
        h('p', { class: 'muted', text: `A weekly season is three hunts, one after another. Each names a target fish and a BLEND prize for the first angler to catch it. ${landingRule() ? `${LANDING_RULE} ` : ''}Check back soon.` }),
      ),
    ];
  }
  const hunt = shownHunt(w);
  const s = hunt?.season ?? null;
  return [
    huntDemo() ? h('p', { class: 'hunt-note warn', text: 'Preview with made-up seasons: nothing here is read from the contract, and nothing is sent to it.' }) : null,
    page === 'stale' ? h('p', { class: 'hunt-note warn', attrs: { role: 'status' }, text: 'Could not refresh from the network just now. This is what was read last; trying again…' }) : null,
    ...claimNotes(weeks, hunt),
    weekHeader(w),
    // a season of one hunt has nothing to choose between: the hunt itself is right below
    w.hunts.length > 1 ? huntTiles(w, hunt) : null,
    ...(s && hunt ? [overview(s, hunt, w), ...hitBanners(s), resultCard(s), optimizeCard(s), rulesCard(s, w)] : [missingCard()]),
  ].filter((x): x is HTMLElement => !!x);
}

/** A prize the player has won and not taken, in a hunt that is not the one on the page. */
function claimNotes(weeks: Week[], shown: Hunt | null): HTMLElement[] {
  return claimable(weeks, state.wallet?.address, huntNow())
    .filter((x) => x.seasonId !== shown?.seasonId)
    .map((x) => {
      const s = x.season!;
      const week = weeks.find((w) => w.hunts.includes(x));
      return h(
        'section',
        { class: 'card hunt-card hunt-hit' },
        h('b', { text: `You won ${blend(s.prize)} BLEND: ${s.name}` }),
        h('span', { class: 'muted', text: 'The prize is secured and waits for you until you claim it.' }),
        button({ text: 'Open the hunt', variant: 'primary', onclick: () => pick(week?.id ?? null, x.seasonId) }),
      );
    });
}

/** The week as one event: what it is called, when it runs, what it pays in all, how far it has got, what is next. */
function weekHeader(w: Week): HTMLElement {
  const current = weekNow();
  const fact = (k: string, v: Node | string, d: Node | string | null, cls = ''): HTMLElement => h('div', { class: `hunt-fact ${cls}` }, h('span', { class: 'k', text: k }), h('span', { class: 'v' }, v), d ? h('span', { class: 'd' }, d) : null);
  const unfunded = w.hunts.filter((x) => x.season && !x.season.sponsor && !concluded(x.status)).length;
  const prizes = w.hunts.filter((x) => x.season).length;
  const n = w.next;
  const NEXT = { 'hunt-starts': 'starts in', 'hunt-ends': 'ends in', 'result-final': 'result final in' } as const;
  const label = (index: number): string => (w.legacy ? 'The hunt' : `Hunt ${index + 1}`);
  return h(
    'section',
    { class: `card hunt-card hunt-week hunt-week-is-${w.state}` },
    h('div', { class: 'hunt-hero-top' }, h('span', { class: 'hunt-kicker', text: w.legacy ? 'Season Hunt · single season' : 'Season Hunt · weekly season' }), weekPill(w)),
    h('h2', { text: w.title }),
    w.description ? h('p', { class: 'hunt-desc', text: w.description }) : null,
    h(
      'div',
      { class: 'hunt-week-facts' },
      fact('Dates', dateRange(w.start, w.end), `${utc(w.start, { year: 'numeric' })} · UTC`, 'dates'),
      fact(
        'Prize pool',
        h('span', null, `${blend(w.totalPrize)} `, h('small', { text: 'BLEND' })),
        unfunded ? `${unfunded} of ${prizes} ${prizes === 1 ? 'prize' : 'prizes'} not funded yet` : prizes === 1 ? 'one prize · winner takes all' : `${prizes} prizes, one per hunt`,
        unfunded ? 'pool warn' : 'pool',
      ),
      fact(
        'Hunts concluded',
        h('span', { class: 'hunt-dots', attrs: { role: 'img', 'aria-label': `${w.concluded} of ${w.hunts.length} hunts concluded` } }, ...w.hunts.map((x) => h('i', { class: concluded(x.status) ? 'done' : x.status === 'active' || x.status === 'pending' ? 'now' : '' })), h('b', { text: progressText(w) })),
        w.state === 'over' ? 'every result is final' : w.state === 'finalizing' ? 'waiting for the last result' : null,
      ),
      n ? fact(`${label(n.index)} ${NEXT[n.kind]}`, until(n.at), utcMoment(n.at), 'next') : fact('Next', w.state === 'over' ? 'Completed' : '—', null, 'next'),
    ),
    // the latest season is over and nothing is announced after it
    w.state === 'over' && current?.id === w.id
      ? h('p', { class: 'hunt-idle', attrs: { role: 'status' }, text: 'No hunt is running right now. The next weekly season has not been announced yet; its three hunts will appear here when it is.' })
      : null,
    current && current.id !== w.id ? button({ text: `← Back to ${current.state === 'over' ? 'the latest season' : 'the current season'}`, size: 'sm', class: 'hunt-back', onclick: () => pick(null, null) }) : null,
  );
}

/** The foot of a hunt's tile: the one thing to know about it right now. */
function tileFoot(x: Hunt): (Node | string)[] {
  const s = x.season;
  if (!s) return ['Not on the chain'];
  switch (x.status) {
    case 'upcoming':
      return s.sponsor ? ['Starts in ', until(s.start)] : ['Not funded yet · starts in ', until(s.start)];
    case 'active':
      return ['Ends in ', until(s.end)];
    case 'pending':
      return s.winner ? [`Hooked by ${who(s.winner.player)} · final in `, until(s.finalAt)] : ['Late catches for ', until(s.finalAt)];
    case 'winner':
      return [`Won by ${who(s.winner!.player)}`];
    case 'none':
      return [landingRule() ? 'Nobody won it' : 'Nobody hooked it'];
    default:
      return ['Did not run'];
  }
}

/** The hunts of the week, in order: three tiles, the one being fished the most prominent, the open one outlined. */
function huntTiles(w: Week, shown: Hunt | null): HTMLElement {
  return h(
    'div',
    { class: `hunt-tiles hunt-tiles-${w.hunts.length}`, attrs: { role: 'tablist', 'aria-label': 'Hunts of the season' } },
    w.hunts.map((x) => {
      const s = x.season;
      const sel = shown?.seasonId === x.seasonId;
      const sp = s ? SPECIES[s.speciesId] : undefined;
      return h(
        'button',
        {
          class: `hunt-tile hunt-tile-${x.status}${sel ? ' sel' : ''}`,
          attrs: { type: 'button', role: 'tab', 'aria-selected': String(sel) },
          onclick: () => pick(pickedWeek ?? (weekNow()?.id === w.id ? null : w.id), x.seasonId),
        },
        h('span', { class: 'hunt-tile-top' }, h('span', { class: 'hunt-tile-n', text: w.legacy ? 'Hunt' : `Hunt ${x.index + 1}` }), x.difficulty ? difficultyTag(x.difficulty, true) : null),
        s ? fishArt(s.speciesId, { cls: 'hunt-tile-art' }) : h('span', { class: 'hunt-tile-art' }),
        h('span', { class: 'hunt-tile-name' }, h('b', { text: s ? fishName(s) : 'Unknown' }), sp ? rarityTag(sp.rarity) : null),
        h('span', { class: 'hunt-tile-prize' }, s ? `${blend(s.prize)} ` : '— ', h('small', { text: 'BLEND' })),
        h('span', { class: 'hunt-tile-when', text: s ? `${weekdays(s.start, s.end)} · ${dateRange(s.start, s.end)}` : '' }),
        cardPill(x.status),
        h('span', { class: 'hunt-tile-foot' }, ...tileFoot(x)),
      );
    }),
  );
}

function missingCard(): HTMLElement {
  return h('section', { class: 'card hunt-card' }, h('h3', { text: 'This hunt is not on the chain' }), h('p', { class: 'muted', text: 'The season lists it, but the hunt contract does not have it. Nothing can be cast for it.' }));
}

/**
 * The water a Go Fishing from this page leads to: where the player stands, if the fish is hunted there; else the
 * best of the season's waters they have opened. Undefined when they have opened none.
 */
function fishingWater(s: HuntSeason, save: Save): number | undefined {
  if (s.waters.includes(save.location)) return save.location;
  return s.waters
    .filter((w) => LOCATIONS[w] && canEnter(save, LOCATIONS[w]))
    .sort((x, y) => myChance(s, save, y) - myChance(s, save, x))[0];
}

/** Where the hunt stands, in one sentence. */
function stageLine(s: HuntSeason, stage: HuntStage): (Node | string)[] {
  const fish = fishName(s);
  const holder = s.winner ? who(s.winner.player) : '';
  const Holder = holder === 'you' ? 'You' : holder;
  switch (stage) {
    case 'upcoming':
      return [`Opens ${utcMoment(s.start)}. The prize is secured already.`];
    case 'unfunded':
      return ['The prize is not in yet. The hunt opens only if the whole prize arrives before the start.'];
    case 'active':
      return [s.attempts > 0 ? `The ${fish} is still out there: ${s.attempts.toLocaleString('en-US')} seasonal ${s.attempts === 1 ? 'cast' : 'casts'} so far and nobody holds it.` : `The ${fish} is out there and nobody has tried for it yet.`];
    case 'confirming':
      return [landingRule() ? `One of your casts hooked the ${fish}. Land the fish on that cast and confirm the catch below to hold it.` : `One of your casts hooked the ${fish}. Confirm the catch below to hold it.`];
    case 'closing':
      return ['Casting is over. A catch made before the end can still be confirmed for ', until(s.finalAt), '.'];
    case 'awaiting':
      return [`${Holder} ${holder === 'you' ? 'hold' : 'holds'} the catch. It becomes final in `, until(s.finalAt), `, unless an earlier cast that also hooked the fish${landingRule() ? ' and landed its catch' : ''} is confirmed first.`];
    case 'claimable':
      return [`You won this hunt: ${blend(s.prize)} BLEND and the trophy fish are yours to claim below.`];
    case 'won':
      return [`Won by ${holder}. The prize is waiting for the winner to claim.`];
    case 'claimed':
      return [`Won by ${holder}. The prize has been claimed.`];
    case 'expired':
      return [landingRule() ? `Nobody won the ${fish}: no cast both hooked it and landed its fish. The prize goes back to its sponsor.` : `Nobody hooked the ${fish}. The prize goes back to its sponsor.`];
    default:
      return ['This hunt was called off before it started.'];
  }
}

/** The hunt in full: its fish and prize, where it stands, the player's own setup and chance, and the one action. */
function overview(s: HuntSeason, x: Hunt, w: Week): HTMLElement {
  const st = statusNow(s);
  const sp = SPECIES[s.speciesId];
  const now = huntNow();
  const save = getSave();
  const mine = (list: PendingAttempt[]): boolean => list.some((p) => p.season === s.id);
  const stage = huntStage(s, now, state.wallet?.address, mine(myHits()) || mine(myOnTheLine()));

  let clock: HTMLElement;
  if (st === 'upcoming') clock = h('div', { class: 'hunt-when' }, h('span', { class: 'k', text: 'Starts in' }), until(s.start, 'v'), h('span', { class: 'd', text: utcMoment(s.start) }));
  else if (st === 'active') clock = h('div', { class: 'hunt-when' }, h('span', { class: 'k', text: 'Ends in' }), until(s.end, 'v'));
  else if (st === 'closing') clock = h('div', { class: 'hunt-when' }, h('span', { class: 'k', text: 'Casting is over · final in' }), until(s.finalAt, 'v'));
  else if (st === 'winner' && now <= s.finalAt) clock = h('div', { class: 'hunt-when' }, h('span', { class: 'k', text: 'Result final in' }), until(s.finalAt, 'v'));
  else clock = h('div', { class: 'hunt-when' }, h('span', { class: 'k', text: st === 'cancelled' ? 'Called off' : 'Ended' }), h('span', { class: 'v', text: date(Math.min(s.end, st === 'winner' ? s.finalAt : s.end)) }));

  // what is asked of the angler, in one line; the waters and their bonuses are in Optimize Your Setup
  const entry: string[] = [];
  entry.push(`Hunted in ${s.waters.map(waterName).join(', ')}`);
  entry.push(s.rods.length ? `${s.rods.map(rodName).join(' or ')} only` : 'any rod');
  if (s.minLevel > 1) entry.push(`level ${s.minLevel} and up`);
  if (s.ticket > 0) entry.push(s.hasTicket ? `ticket ${ticketText(s)}, yours already` : `ticket ${ticketText(s)}, once per wallet, burned`);
  entry.push(`${s.dailyAttempts} seasonal casts a day`);

  const prize = prizeState(s, now);
  return h(
    'section',
    { class: `card hunt-card hunt-hero hunt-is-${st}` },
    h(
      'div',
      { class: 'hunt-hero-top' },
      h('span', { class: 'hunt-kicker', text: w.legacy ? 'The hunt' : `Hunt ${x.index + 1} of ${w.hunts.length}${x.difficulty ? ` · ${DIFFICULTY_LABEL[x.difficulty]}` : ''}` }),
      badge(STAGE_LABEL[stage], { ...STAGE_LOOK[stage], class: 'hunt-pill' }),
    ),
    h(
      'div',
      { class: 'hunt-hero-body' },
      h('div', { class: 'hunt-target' }, fishArt(s.speciesId, { cls: 'hunt-art' }), h('div', { class: 'hunt-target-name' }, h('span', { class: 'k', text: 'Target' }), h('b', { text: fishName(s) }), sp ? rarityTag(sp.rarity) : null)),
      h(
        'div',
        { class: 'hunt-hero-text' },
        h('h2', { text: s.name }),
        s.description ? h('p', { class: 'hunt-desc', text: s.description }) : null,
        h(
          'div',
          { class: 'hunt-facts' },
          h(
            'div',
            { class: 'hunt-prize', title: s.sponsor ? 'The whole prize has been set aside for this hunt since before it started, and nobody can take it back while the hunt runs. It goes to the winner, all of it.' : 'The prize has not arrived yet: nobody can cast until it has.' },
            h('span', { class: 'k', text: 'Prize' }),
            h('span', { class: 'v' }, `${blend(s.prize)} `, h('small', { text: 'BLEND' })),
            h('span', { class: s.sponsor ? 'd' : 'd warn', text: s.sponsor ? (prize === 'escrow' ? 'Prize secured · winner takes all' : PRIZE_LABEL[prize]) : 'not funded yet' }),
          ),
          clock,
        ),
      ),
    ),
    h('p', { class: `hunt-stage hunt-stage-is-${stage}`, attrs: { role: 'status' } }, ...stageLine(s, stage)),
    setupBlock(s, st, save),
    heroAction(s, st, save),
    st === 'active' || st === 'upcoming' ? h('p', { class: 'hunt-entry', text: `${entry.join(' · ')}.` }) : null,
  );
}

/**
 * The player's own setup and what it is worth here: the rod and lure they have equipped, the water Go Fishing
 * leads to, and the chance of one cast. Everything else about odds is in Optimize Your Setup.
 */
function setupBlock(s: HuntSeason, st: HuntStatus, save: Save): HTMLElement | null {
  if (st !== 'active' && st !== 'upcoming') return null;
  const fish = fishName(s);
  const how = landingRule()
    ? `Every cast with the hunt on is one try at the ${fish}. ${LANDING_RULE} Be the first to do both and the whole prize is yours.`
    : `Every cast with the hunt on is one try at the ${fish}. The first angler to hook it wins the whole prize.`;
  // the number is the chance to hook the target; landing the fish is the angler's part and is not in it
  const honest = landingRule() ? 'The chance shown is to hook the target. Whether a fish bites on that cast and whether you win its reel fight is not in the number.' : null;
  const more = textButton({
    text: optimizeOpen ? 'Hide the comparison' : 'Optimize your setup',
    expanded: optimizeOpen,
    class: 'hunt-setup-more',
    onclick: () => {
      optimizeOpen = !optimizeOpen;
      emit();
      if (optimizeOpen) requestAnimationFrame(() => document.querySelector('.hunt-optimize')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    },
  });
  const block = (label: string, setup: Node | string, where: string, chance: Node | string, note: string | null, busy = false): HTMLElement =>
    h(
      'div',
      { class: 'hunt-setup', attrs: busy ? { 'aria-busy': 'true', 'aria-label': 'Loading your setup' } : {} },
      h('div', { class: 'hunt-setup-mine' }, h('span', { class: 'k', text: label }), h('b', null, setup), h('span', { class: 'd', text: where })),
      h('div', { class: 'hunt-setup-chance' }, h('span', { class: 'k', text: 'Chance per cast' }), h('span', { class: 'v' }, chance), note ? h('span', { class: 'd', text: note }) : null),
      h('p', { class: 'hunt-setup-how' }, how, honest ? ` ${honest}` : '', ' ', more),
    );
  const skel = (text: string): HTMLElement => h('span', { class: 'skel', text });
  if (playerLoading(Date.now())) return block('Your setup', skel('Willow Rod · No lure'), 'at …', skel('1 in 00'), null, true);
  if (!state.wallet) {
    return block('Without your tackle', 'Free rod · no lure', `in ${waterName(s.waters[0])}`, oddsText(chanceOf(s.odds, 0, null, s.waters[0])), `up to ${oddsText(bestChance(s.odds))} with the best tackle and water`);
  }
  const t = tackleOf(save);
  const water = fishingWater(s, save);
  if (water === undefined) return block('Your setup', `${rodName(t.rod)} · ${lureName(t.lure)}`, 'none of this hunt’s waters is open to you yet', '—', null);
  const chance = myChance(s, save, water);
  const best = bestChance(s.odds);
  const elsewhere = water !== save.location;
  return block(
    'Your setup',
    `${rodName(t.rod)} · ${lureName(t.lure)}`,
    elsewhere ? `at ${waterName(water)} · you are at ${waterName(save.location)}, where this fish is not hunted` : `at ${waterName(water)}`,
    oddsText(chance),
    chance >= best ? 'the best this hunt allows' : `${timesText(s.odds, chance)} the base chance · up to ${oddsText(best)}`,
  );
}

const TICKET_NOTE = 'One ticket per wallet for this hunt. The PEARL is burned: nobody receives it, and it is not returned, whoever wins.';

/** Buys the season's ticket; the PEARL balance on the page follows. */
function ticketButton(s: HuntSeason, save: Save, look: Pick<ButtonOpts, 'variant' | 'size' | 'class'>): HTMLElement {
  const blocker = ticketBlocker(s, save);
  const buying = hunts.busy === 'ticket';
  return button({
    ...look,
    text: buying ? 'Buying the ticket…' : `Buy the ticket · ${ticketText(s)}`,
    busy: buying,
    title: blocker ?? TICKET_NOTE,
    disabled: !!blocker || !!hunts.busy,
    onclick: () => void huntOps.ticket(s).then((ok) => (ok ? refresh() : undefined)),
  });
}

/** The one thing to do about the hunt right now. While it takes casts that is always Go Fishing. */
function heroAction(s: HuntSeason, st: HuntStatus, save: Save): HTMLElement | null {
  if (st === 'upcoming') {
    return h('div', { class: 'hunt-cta' }, h('span', { class: 'muted', text: 'Nothing can be cast for it until it opens. A seasonal cast uses your own rod and lure, and costs energy like any cast.' }), linkButton({ href: '#/tackle', text: 'Tackle shop' }));
  }
  if (st !== 'active') return null;
  // who is fishing is not known yet: neither "sign in" nor the player's own water and casts can be offered
  if (playerLoading(Date.now())) {
    return h(
      'div',
      { class: 'hunt-cta', attrs: { 'aria-busy': 'true', 'aria-label': 'Loading your game' } },
      button({ text: 'Go Fishing', variant: 'gold', disabled: true, class: 'hunt-go skel' }),
      h('span', { class: 'hunt-left skel', text: `00 of ${s.dailyAttempts} seasonal casts left today` }),
    );
  }
  if (!state.wallet) return h('div', { class: 'hunt-cta' }, button({ text: 'Sign in to hunt', variant: 'gold', class: 'hunt-go', onclick: openFluentConnect }));
  const water = fishingWater(s, save);
  if (water === undefined) return h('div', { class: 'hunt-cta' }, h('span', { class: 'warn', text: 'You have not opened any of this hunt’s waters yet.' }));
  if (needsTicket(s)) return h('div', { class: 'hunt-cta' }, ticketButton(s, save, { variant: 'gold', class: 'hunt-go' }), h('span', { class: ticketBlocker(s, save) ? 'warn' : 'muted', text: ticketBlocker(s, save) ?? TICKET_NOTE }));
  const blocker = huntBlocker(s, save, water);
  const left = h('span', { class: s.attemptsLeft > 0 ? 'hunt-left' : 'hunt-left warn', text: `${s.attemptsLeft} of ${s.dailyAttempts} seasonal casts left today`, title: 'The count starts again at midnight UTC' });
  return h(
    'div',
    { class: 'hunt-cta' },
    button({ text: 'Go Fishing', variant: 'gold', disabled: !!blocker, title: blocker ?? `Opens ${waterName(water)} with the hunt switched on: every cast there counts for the hunt until you switch it off`, class: 'hunt-go', onclick: () => {
        if (getSave().location !== water) ops.setLocation(water);
        armHunt(true);
        location.hash = '#/';
      } }),
    blocker ? h('span', { class: 'warn', text: blocker }) : left,
  );
}

/** The player's casts that hooked the target: the ones whose fish is still on the line, then the ones to confirm. */
function hitBanners(s: HuntSeason): HTMLElement[] {
  return [
    ...myOnTheLine()
      .filter((p) => p.season === s.id)
      .map((p) => lineBanner(s, p)),
    ...myHits()
      .filter((p) => p.season === s.id)
      .map((p) => hitBanner(s, p)),
  ];
}

/** The target is hooked and the fish of that cast is not in the net yet: nothing to confirm until it is. */
function lineBanner(s: HuntSeason, p: PendingAttempt): HTMLElement {
  return h(
    'section',
    { class: 'card hunt-card hunt-hit hunt-online' },
    h('b', { text: `Your cast #${p.seq + 1} hooked the ${fishName(s)}!` }),
    h('span', { class: 'muted' }, 'The fish of that cast is still on your line. Reel it in at the pond: once it is landed the catch is confirmed for you. If it gets away, this catch goes with it. Time left: ', until(p.deadline), '.'),
    linkButton({ href: '#/', text: 'Back to the pond', variant: 'primary' }),
  );
}

function hitBanner(s: HuntSeason, p: PendingAttempt): HTMLElement {
  return h(
    'section',
    { class: 'card hunt-card hunt-hit' },
    h('b', { text: `Your cast #${p.seq + 1} hooked the ${fishName(s)}!` }),
    h('span', { class: 'muted' }, 'Confirm it within ', until(p.deadline), ' or it is lost. An earlier cast that also hooked it would still come first.'),
    button({ text: hunts.busy === 'record' ? 'Confirming…' : 'Confirm the catch', variant: 'primary', busy: hunts.busy === 'record', disabled: !!hunts.busy, onclick: () => void huntOps.record(p) }),
  );
}

/** Who holds the catch, with what and when; the prize and the trophy. */
function resultCard(s: HuntSeason): HTMLElement | null {
  const st = statusNow(s);
  const me = state.wallet?.address.toLowerCase();
  const w = s.winner;
  if (!w) {
    if (st !== 'expired' && st !== 'cancelled') return null;
    const mine = !!me && s.sponsor?.toLowerCase() === me;
    return h(
      'section',
      { class: 'card hunt-card hunt-result' },
      h('h3', { text: st === 'cancelled' ? 'This hunt did not run' : landingRule() ? 'Nobody won it' : 'Nobody hooked it' }),
      h('p', {
        class: 'muted',
        text:
          st === 'cancelled'
            ? s.sponsor
              ? 'It was called off before it started. The prize goes back to its sponsor.'
              : 'Its prize was never put up, so nobody could cast.'
            : `The hunt is over for good. ${s.attempts.toLocaleString('en-US')} seasonal casts were made and ${landingRule() ? `none both hooked the ${fishName(s)} and landed its fish` : `the ${fishName(s)} got away from every one`}. The prize goes back to its sponsor, who may put it into a later hunt.`,
      }),
      s.sponsor ? h('div', { class: 'hunt-row' }, h('span', { class: 'k', text: 'Prize' }), h('span', { text: s.returned ? `${blend(s.prize)} BLEND · returned to the sponsor` : `${blend(s.prize)} BLEND · still held by the hunt` })) : null,
      mine && !s.returned
        ? button({ text: hunts.busy === 'reclaim' ? 'Taking it back…' : 'Take the prize back', busy: hunts.busy === 'reclaim', disabled: !!hunts.busy, onclick: () => void huntOps.reclaim(s) })
        : null,
    );
  }
  const final = isFinal(s);
  const isMe = !!me && w.player.toLowerCase() === me;
  const row = (k: string, ...v: (Node | string | null)[]): HTMLElement => h('div', { class: 'hunt-row' }, h('span', { class: 'k', text: k }), h('span', null, ...v));
  const chance = chanceOf(s.odds, w.rod, w.lure, w.water);
  return h(
    'section',
    { class: `card hunt-card hunt-result${final ? ' final' : ''}${isMe ? ' mine' : ''}` },
    h('h3', { text: final ? (isMe ? (s.paid ? 'You won this hunt · prize claimed' : 'You won this hunt') : 'Winner') : isMe ? 'You hold the catch' : 'The target is hooked' }),
    final
      ? null
      : h('p', { class: 'muted' }, 'Awaiting the final result. This cast holds the catch and casting is closed. It becomes final in ', until(s.finalAt), `: until then a cast made earlier that also hooked the fish${landingRule() ? ' and landed its catch' : ''} can still be confirmed, and would come first.`),
    row('Angler', accountLink(w.player), isMe ? badge('you', { tone: 'gold', solid: true, small: true, class: 'hunt-you' }) : null, ' ', accountExplorerLink(w.player)),
    row('Fish', `${fishName(s)} at ${waterName(w.water)}`),
    row('Tackle', `${rodName(w.rod)} · ${lureName(w.lure)}`),
    row('Odds of that cast', `${oddsText(chance)} (${timesText(s.odds, chance)} the base chance)`),
    row('Cast', `#${w.seq + 1} of ${s.attempts.toLocaleString('en-US')} · `, explorer(`block/${w.blockNumber}`, `block ${w.blockNumber.toLocaleString('en-US')}`, 'The block the winning cast was made in')),
    row('Prize', `${blend(s.prize)} BLEND · ${s.paid ? 'claimed' : final ? 'waiting for the winner' : 'secured'}`),
    row('Trophy', s.trophyId > 0n ? `${fishName(s)} · fish #${s.trophyId}` : final ? 'not landed yet' : 'landed with the prize'),
    final && isMe && !s.paid
      ? button({ text: hunts.busy === 'claim' ? 'Claiming…' : `Claim ${blend(s.prize)} BLEND`, variant: 'gold', busy: hunts.busy === 'claim', disabled: !!hunts.busy, class: 'hunt-go', onclick: () => void huntOps.claim(s) })
      : null,
    final && s.paid && s.trophyId === 0n
      ? button({ text: hunts.busy === 'trophy' ? 'Landing…' : 'Land the trophy fish', busy: hunts.busy === 'trophy', disabled: !!hunts.busy, title: 'The prize was paid without the fish. Anyone may send this; the fish goes to the winner.', onclick: () => void huntOps.trophy(s) })
      : null,
  );
}

/** The full odds calculator, on request: the primary view of the hunt shows the player's own setup only. */
function optimizeCard(s: HuntSeason): HTMLElement | null {
  const st = statusNow(s);
  if (st !== 'active' && st !== 'upcoming') return null;
  return fold('hunt-optimize', 'Optimize Your Setup', 'compare rods, lures and waters', optimizeOpen, () => (optimizeOpen = !optimizeOpen), () => [tackleSection(s)]);
}

function rulesCard(s: HuntSeason, w: Week): HTMLElement {
  const b = hunts.beacon;
  const minutes = Math.max(1, Math.round(s.settleWindow / 60));
  const landing = landingRule();
  return fold('hunt-rules', w.legacy ? 'How the hunt works' : 'How a weekly season works', 'the rules in full', rulesOpen, () => (rulesOpen = !rulesOpen), () => [
    h(
      'ol',
      null,
      w.legacy ? null : h('li', { text: `A season is ${w.hunts.length} hunts, one after another. Each has its own fish, its own waters and its own prize, and opens at its own time: a fish hooked early does not bring the next hunt forward.` }),
      h('li', { text: 'A seasonal cast is an ordinary cast made with the hunt switched on. It costs the same energy, wears the same rod and uses the same lure, and you land whatever bites, as always.' }),
      h('li', { text: `On top of that, each such cast is one attempt at the ${fishName(s)}: a separate draw, with the odds shown here for your tackle and water. It changes nothing about your ordinary catch.` }),
      landing
        ? h('li', { text: `${LANDING_RULE} The fish of that same cast has to bite, and you have to win its reel fight. No bite, a snapped or slack line, a fish that gets away or a cast left in the water takes the catch with it, and a fish landed on another cast does not help. The game checks this itself; the page cannot decide it.` })
        : null,
      landing
        ? h('li', { text: `The fish you fight on the reel is your ordinary catch, whatever bit on that cast. The ${fishName(s)} is never on your line: there is no second fight for it, and its trophy is minted for the winner with the prize.` })
        : null,
      h('li', {
        text: landing
          ? 'Casts are numbered in the order they enter the chain. The lowest-numbered cast that hooks the target and lands its fish wins the whole prize. Sending a transaction faster later on does not change that order.'
          : 'Casts are numbered in the order they enter the chain. The lowest-numbered cast that hooks the target wins the whole prize. Sending a transaction faster later on does not change that order.',
      }),
      h('li', { text: `A hit has to be confirmed on the chain within ${minutes} min of its cast; the game does that for you, and anyone may do it for anyone. Once that time is over for the confirmed hit, the result is final.` }),
      h('li', { text: `The winner claims the prize and a trophy fish of the target species.${w.legacy ? '' : ' One angler may win more than one hunt.'} If nobody hooks it, the prize goes back to its sponsor.` }),
    ),
    b
      ? h(
          'p',
          { class: b.unbiasable ? 'hunt-rng' : 'hunt-rng warn' },
          b.unbiasable
            ? 'Randomness: a drand round fixed by the time of your cast and not yet made when you cast. Its signature is checked by the contract, so neither the network’s operator nor the game can choose it.'
            : 'Test randomness: the hash of a later block, which the network’s operator could in principle choose. This hunt is a testnet prototype and must not carry a prize of real value.',
        )
      : null,
    deployment?.seasonHunt ? h('p', { class: 'muted small' }, 'Contract: ', explorer(`address/${deployment.seasonHunt}`, shortAddr(deployment.seasonHunt), deployment.seasonHunt)) : null,
  ]);
}

// ------------------------------------------------------------------ the side column: every season there has been

function sideView(): HTMLElement[] {
  if (!hunts.loaded) return [h('p', { class: 'muted', text: '…' })];
  const weeks = weeksNow();
  const w = shownWeek(weeks);
  return [
    hunts.attached === false ? h('p', { class: 'hunt-note warn', attrs: { role: 'status' }, text: 'The game is not taking seasonal casts from this hunt right now, so none are offered. Ordinary fishing is not affected.' }) : null,
    archiveSection(weeks, w),
    earlierSection(),
    h('p', { class: 'hunt-also' }, 'Tournaments are retired: no new ones are announced. Their results and any prize not yet claimed are kept: ', textLink({ href: '#/cup', text: 'Legacy tournaments →' })),
  ].filter((x): x is HTMLElement => !!x);
}

/**
 * The odds calculator: what the player's setup is worth in the hunt, and what other tackle or water would be.
 * Tapping a row tries it on: a what-if, nothing is bought or equipped. Every row says whether it is the player's
 * equipped one, one they own, or one they would have to buy first, so that a tried chance is never mistaken for
 * their own.
 */
function tackleSection(s: HuntSeason): HTMLElement | null {
  const st = statusNow(s);
  if (st !== 'active' && st !== 'upcoming') return null;
  const allowed = (rod: number): boolean => s.rods.length === 0 || s.rods.includes(rod);
  if (playerLoading(Date.now())) return tackleSkeleton(s, allowed);
  const save = getSave();
  const me = !!state.wallet;
  const t = tackleOf(save);
  const mine = { rod: t.rod, lure: t.lure, water: fishingWater(s, save) ?? s.waters[0] };
  // a try that the season does not take (another hunt's water, a rod it bars) falls back to the player's own
  const shown = {
    rod: tried.rod !== undefined && allowed(tried.rod) ? tried.rod : mine.rod,
    lure: tried.lure !== undefined ? tried.lure : mine.lure,
    water: tried.water !== undefined && s.waters.includes(tried.water) ? tried.water : mine.water,
  };
  const trying = shown.rod !== mine.rod || shown.lure !== mine.lure || shown.water !== mine.water;
  const own = chanceOf(s.odds, mine.rod, mine.lure, mine.water);
  const chance = chanceOf(s.odds, shown.rod, shown.lure, shown.water);
  const parts = bonusParts(s.odds, shown.rod, shown.lure, shown.water);
  const today = Math.max(1, me && st === 'active' ? s.attemptsLeft : s.dailyAttempts);
  const tile = (k: string, v: string, d: string, title: string): HTMLElement => h('div', { class: 'tk-big', title }, h('span', { class: 'k', text: k }), h('span', { class: 'v', text: v }), h('span', { class: 'd', text: d }));

  /** `kind` is what the row is to the player: 'equipped', 'owned', 'shop' (to buy first), 'locked' or '' (no difference to tell). */
  type Kind = 'equipped' | 'owned' | 'shop' | 'locked' | '';
  const option = (name: string, bonus: number, on: boolean, kind: Kind, note: string, pick: () => void): HTMLElement =>
    h(
      'li',
      null,
      h(
        'button',
        { class: `hunt-opt${on ? ' on' : ''}${kind ? ` is-${kind}` : ''}`, onclick: pick, attrs: { type: 'button', 'aria-pressed': String(on) } },
        h('span', { class: 'n', text: name }),
        h('span', { class: 'note', text: note }),
        h('span', { class: bonus ? 'b' : 'b zero', text: bonus ? `+${bonus}%` : '—' }),
      ),
    );
  const price = (n: number): string => `${n.toLocaleString('en-US')} PEARL`;
  const hasRod = (i: number): boolean => !!save.rods[RODS[i].id];
  const hasLure = (i: number): boolean => !!save.lures[LURES[i].id];
  const waterOpen = (w: number): boolean => !LOCATIONS[w] || canEnter(save, LOCATIONS[w]);
  const rods = RODS.map((r, i) => ({ r, i }))
    .filter(({ i }) => allowed(i))
    .map(({ r, i }) => {
      const kind: Kind = !me ? '' : i === mine.rod ? 'equipped' : hasRod(i) ? 'owned' : 'shop';
      return option(r.name, s.odds.rodBonus[i] ?? 0, i === shown.rod, kind, kind === 'equipped' ? 'Equipped' : kind === 'owned' ? 'Owned' : kind === 'shop' ? `Not owned · ${price(r.price)}` : r.price ? price(r.price) : 'free', () => tryOn({ rod: i }));
    });
  const lures = [
    option('No lure', 0, shown.lure === null, me && mine.lure === null ? 'equipped' : '', me && mine.lure === null ? 'Equipped' : 'a bare hook', () => tryOn({ lure: null })),
    ...LURES.map((l, i) => {
      const kind: Kind = !me ? '' : i === mine.lure ? 'equipped' : hasLure(i) ? 'owned' : 'shop';
      const casts = save.lures[l.id]?.casts;
      return option(l.name, s.odds.lureBonus[i] ?? 0, i === shown.lure, kind, kind === 'equipped' ? `Equipped · ${casts} casts left` : kind === 'owned' ? `Owned · ${casts} casts left` : kind === 'shop' ? `Not owned · ${price(l.price)}` : price(l.price), () => tryOn({ lure: i }));
    }),
  ];
  const waters = s.waters.map((w) => {
    const loc = LOCATIONS[w];
    const here = me && w === save.location;
    const kind: Kind = !me ? '' : here ? 'equipped' : waterOpen(w) ? 'owned' : 'locked';
    return option(waterName(w), s.odds.waterBonus[w] ?? 0, w === shown.water, kind, here ? 'You are here' : kind === 'locked' ? 'Locked for you' : `${me ? 'Open · ' : ''}${loc?.energyCost ?? '?'} energy a cast`, () => tryOn({ water: w }));
  });

  // what stands between the player and the setup they are trying on, in words
  const missing: string[] = [];
  if (me && trying) {
    if (!hasRod(shown.rod)) missing.push(`you do not own the ${rodName(shown.rod)}`);
    if (shown.lure !== null && !hasLure(shown.lure)) missing.push(`you do not own the ${lureName(shown.lure)}`);
    if (!waterOpen(shown.water)) missing.push(`${waterName(shown.water)} is locked for you`);
  }
  const whatIf = !trying
    ? null
    : h(
        'p',
        { class: `hunt-whatif${missing.length ? ' warn' : ''}`, attrs: { role: 'status' } },
        !me
          ? 'A what-if: sign in to compare it with your own tackle.'
          : missing.length
            ? `A what-if, not your chance: ${missing.join(', ')}. Nothing is bought or equipped here.`
            : 'A what-if: everything in it is yours, but it is not what you have equipped. Nothing is equipped here: change your rod, lure or water at the pond.',
        ' ',
        me && missing.length ? textLink({ href: '#/tackle', text: 'Tackle shop →' }) : null,
      );

  const base = `The base chance is ${oddsText(s.odds.baseChance)} per cast, with the free rod and a bare hook. Bonuses add up, they do not multiply, and stop at +${s.odds.maxBonus}%: ${oddsText(bestChance(s.odds))} at best.`;
  return h(
    'div',
    { class: 'hunt-tackle' },
    h(
      'p',
      { class: 'hunt-try' },
      trying ? 'Trying on: ' : me ? 'Your setup: ' : 'Free tackle: ',
      h('b', { text: `${rodName(shown.rod)} · ${lureName(shown.lure)} · ${waterName(shown.water)}` }),
      trying ? textButton({ text: me ? 'Back to mine' : 'Reset', onclick: () => ((tried = {}), emit()) }) : null,
    ),
    h(
      'div',
      { class: `hunt-odds${trying ? ' trying' : ''}` },
      tile(trying ? 'One cast · what-if' : 'One cast', oddsText(chance), trying && me ? `yours now: ${oddsText(own)}` : `${timesText(s.odds, chance)} the base chance`, `The chance that one seasonal cast with this tackle in this water hooks the target. Exactly what the contract uses. ${base}`),
      tile(
        trying ? `${today} casts · what-if` : `${today} casts`,
        shareText(atLeastOnce(chance, today)),
        trying && me ? `yours now: ${shareText(atLeastOnce(own, today))}` : me && st === 'active' ? 'your casts left today' : 'a full day of casts',
        landingRule() ? 'The chance that at least one of that many casts hooks the target. A hook counts only with a landed fish, and somebody else may get there first: this is your own luck with the draw, not your chance to win.' : 'The chance that at least one of that many casts hooks the target. Somebody else may hook it first: this is your own luck, not your chance to win.',
      ),
    ),
    whatIf,
    h('p', { class: 'hunt-parts', title: base }, `Rod +${parts.rod}% · lure +${parts.lure}% · water +${parts.water}%`, parts.capped ? ` · capped at +${s.odds.maxBonus}%` : '', trying ? '' : ' · tap any row to try it on'),
    h('div', { class: 'hunt-opts' }, h('div', null, h('h4', { text: 'Rods' }), h('ul', null, rods)), h('div', null, h('h4', { text: 'Lures' }), h('ul', null, lures)), h('div', null, h('h4', { text: 'Waters' }), h('ul', null, waters))),
    h(
      'p',
      { class: 'muted small' },
      landingRule()
        ? 'These are the chances to hook the target, exactly as the hunt counts them. To keep the catch, the fish of that cast also has to bite and be reeled in; and somebody may hook the target before you. Neither is in these numbers. '
        : 'These are the chances to hook the target, exactly as the hunt counts them. Somebody may hook it before you: that is not in these numbers. ',
      textLink({ href: '#/tackle', text: 'Tackle shop →' }),
    ),
    me && s.minLevel > 1 && levelOfXp(save.xp) < s.minLevel ? h('p', { class: 'warn small', text: `This hunt starts at level ${s.minLevel}; you are level ${levelOfXp(save.xp)}.` }) : null,
  );
}

/**
 * The calculator while the player's rod, lure and water are still being read: the same boxes, with blank blocks
 * for everything that depends on them. The season's own bonus table is known already and is shown as it is.
 */
function tackleSkeleton(s: HuntSeason, allowed: (rod: number) => boolean): HTMLElement {
  const blank = (cls: string, text: string): HTMLElement => h('span', { class: `${cls} skel`, text });
  const tile = (k: string, v: string, d: string): HTMLElement => h('div', { class: 'tk-big' }, h('span', { class: 'k', text: k }), blank('v', v), blank('d', d));
  const row = (name: string, bonus: number): HTMLElement =>
    h('li', null, h('button', { class: 'hunt-opt', disabled: true, attrs: { type: 'button' } }, h('span', { class: 'n', text: name }), blank('note', '0,000 PEARL'), h('span', { class: bonus ? 'b' : 'b zero', text: bonus ? `+${bonus}%` : '—' })));
  const rods = RODS.map((r, i) => ({ r, i }))
    .filter(({ i }) => allowed(i))
    .map(({ r, i }) => row(r.name, s.odds.rodBonus[i] ?? 0));
  const lures = [row('No lure', 0), ...LURES.map((l, i) => row(l.name, s.odds.lureBonus[i] ?? 0))];
  const waters = s.waters.map((w) => row(waterName(w), s.odds.waterBonus[w] ?? 0));
  return h(
    'div',
    { class: 'hunt-tackle', attrs: { 'aria-busy': 'true', 'aria-label': 'Loading your tackle' } },
    h('p', { class: 'hunt-try' }, blank('', 'Your setup: Willow Rod · No lure · Village Pond')),
    h('div', { class: 'hunt-odds' }, tile('One cast', '1 in 00', '×0.0 the base chance'), tile(`${s.dailyAttempts} casts`, '00%', 'a full day of casts')),
    h('p', { class: 'hunt-parts' }, blank('', 'Rod +00% · lure +00% · water +00%')),
    h('div', { class: 'hunt-opts' }, h('div', null, h('h4', { text: 'Rods' }), h('ul', null, rods)), h('div', null, h('h4', { text: 'Lures' }), h('ul', null, lures)), h('div', null, h('h4', { text: 'Waters' }), h('ul', null, waters))),
  );
}

/** One hunt of an archived week, in a line: its fish, its prize, and how it ended. */
function archiveLine(x: Hunt): HTMLElement {
  const s = x.season;
  if (!s) return h('li', { class: 'hunt-arc-line' }, h('span', { class: 'hunt-arc-art' }), h('span', { class: 'n', text: 'Not on the chain' }), h('span', { class: 'e' }));
  const now = huntNow();
  let end: string;
  if (x.status === 'winner') end = `${who(s.winner!.player)} · ${s.paid ? 'claimed' : 'not claimed yet'}`;
  else if (x.status === 'none') end = s.returned ? 'no winner · prize returned' : 'no winner';
  else if (x.status === 'pending') end = s.winner ? `${who(s.winner.player)} · not final` : 'awaiting the result';
  else if (x.status === 'off') end = 'did not run';
  else end = CARD_LABEL[x.status].toLowerCase();
  return h(
    'li',
    { class: `hunt-arc-line hunt-arc-${x.status}`, title: `${s.name} · ${PRIZE_LABEL[prizeState(s, now)]}` },
    fishArt(s.speciesId, { cls: 'hunt-arc-art' }),
    h('span', { class: 'n' }, h('b', { text: fishName(s) }), h('span', { class: 'muted', text: ` · ${blend(s.prize)} BLEND` })),
    h('span', { class: 'e', text: end }),
  );
}

/**
 * Every weekly season there has been, newest first, each with its three fish, its prizes and how each hunt ended.
 * A click opens one on the left, with the winning casts and the trophies. Nothing leaves this list when a new
 * season starts.
 */
function archiveSection(weeks: Week[], shown: Week | null): HTMLElement {
  const rows = weeks.slice(0, archiveShown).map((w) => {
    const won = w.hunts.filter((x) => x.status === 'winner').length;
    const sel = shown?.id === w.id;
    return h(
      'div',
      { class: `hunt-arc${sel ? ' sel' : ''}` },
      h(
        'button',
        {
          class: 'hunt-arc-head',
          attrs: { type: 'button', 'aria-pressed': String(sel) },
          onclick: () => {
            pick(weekNow()?.id === w.id ? null : w.id, null);
            if (matchMedia('(max-width: 980px)').matches) window.scrollTo({ top: 0 });
          },
        },
        h('span', { class: 'hunt-arc-title' }, h('b', { text: w.title }), h('span', { class: 'muted small', text: `${dateRange(w.start, w.end)}, ${utc(w.start, { year: 'numeric' })} · ${blend(w.totalPrize)} BLEND` })),
        h('span', { class: 'hunt-arc-end' }, weekPill(w), w.state === 'over' ? h('span', { class: 'muted small', text: won === 0 ? 'no winners' : `${won} of ${w.hunts.length} won` }) : null),
      ),
      h('ul', { class: 'hunt-arc-lines' }, w.hunts.map(archiveLine)),
    );
  });
  const older = weeks.length - archiveShown;
  return h(
    'section',
    { class: 'hunt-history' },
    h('h3', { text: 'All seasons' }),
    rows.length ? h('div', { class: 'hunt-arc-list' }, rows) : h('p', { class: 'muted', text: 'No seasons yet.' }),
    older > 0 ? button({ text: `Show older seasons (${older})`, size: 'sm', onclick: () => ((archiveShown += 8), emit()) }) : null,
    older <= 0 && hunts.list.length < hunts.total
      ? button({ text: loadingMore ? 'Loading…' : 'Load older seasons', size: 'sm', disabled: loadingMore, onclick: () => {
            loadingMore = true;
            emit();
            void showMoreHunts().finally(() => {
              loadingMore = false;
              archiveShown += 8;
              emit();
            });
          } })
      : null,
  );
}

/**
 * The hunt contracts before this one (play/hunt.ts): what was announced there and how it ended. Nothing can be
 * fished there any more; a prize that was won is still the winner's to claim there, and a prize nobody won goes
 * back to its sponsor once that season's own time is over. Those two are the only buttons.
 */
function earlierSection(): HTMLElement | null {
  const shown = earlier.filter((e) => e.loaded && e.seasons.length > 0);
  if (shown.length === 0) return null;
  const me = state.wallet?.address.toLowerCase();
  const now = huntNow();
  const line = (e: EarlierHunt, s: HuntSeason): HTMLElement => {
    const over = now >= s.finalAt;
    const mine = !!me && s.winner?.player.toLowerCase() === me;
    const sponsor = !!me && s.sponsor?.toLowerCase() === me;
    let end: (Node | string)[];
    let action: HTMLElement | null = null;
    if (s.winner) {
      end = [`${who(s.winner.player)} · ${s.paid ? 'claimed' : over ? 'not claimed yet' : 'not final'}`];
      if (mine && over && !s.paid) {
        action = button({ text: hunts.busy === 'earlier-claim' ? 'Claiming…' : `Claim ${blend(s.prize)} BLEND`, size: 'sm', busy: hunts.busy === 'earlier-claim', disabled: !!hunts.busy, onclick: () => void earlierOps.claim(e, s) });
      }
    } else if (!s.sponsor || statusNow(s, now) === 'cancelled') {
      end = ['did not run'];
    } else if (s.returned) {
      end = ['no winner · prize returned or moved on'];
    } else if (over) {
      end = ['no winner · prize goes back to its sponsor'];
      if (sponsor) {
        action = button({ text: hunts.busy === 'earlier-reclaim' ? 'Taking it back…' : 'Take the prize back', size: 'sm', busy: hunts.busy === 'earlier-reclaim', disabled: !!hunts.busy, onclick: () => void earlierOps.reclaim(e, s) });
      }
    } else {
      end = ['closed early, no winner · prize goes back to its sponsor in ', until(s.finalAt)];
    }
    return h(
      'li',
      { class: 'hunt-arc-line hunt-earlier-line', title: s.name },
      fishArt(s.speciesId, { cls: 'hunt-arc-art' }),
      h('span', { class: 'n' }, h('b', { text: fishName(s) }), h('span', { class: 'muted', text: ` · ${blend(s.prize)} BLEND` })),
      h('span', { class: 'e' }, ...end),
      action,
    );
  };
  return h(
    'section',
    { class: 'hunt-history hunt-earlier' },
    h('h3', { text: 'Earlier hunt' }),
    h('p', { class: 'muted small', text: 'The first Season Hunt, where hooking the target alone won, is retired and takes no more casts. Its results are kept here. A prize won there can still be claimed, and a prize nobody won goes back to its sponsor.' }),
    ...shown.map((e) =>
      h(
        'div',
        { class: 'hunt-arc' },
        h('ul', { class: 'hunt-arc-lines' }, e.seasons.map((s) => line(e, s))),
        EXPLORER_URL ? textLink({ href: `${EXPLORER_URL}/address/${e.address}`, text: `Contract ${shortAddr(e.address)} ↗`, external: true, class: 'small' }) : null,
      ),
    ),
  );
}

// ------------------------------------------------------------------ at the pond

/** What the pond's controls depend on of the hunt, for their render signature. */
export function huntStripSig(): unknown {
  if (!live()) return null;
  const s = activeHunt();
  return [hunts.rev, s?.id, s ? statusNow(s) : null, hunts.armed, myWaiting().length, myHits().length, myOnTheLine().length, s?.hasTicket, hunts.busy, hunts.landingRule];
}

/** True when the next cast at the pond will count for the season: the Cast button says so. */
export const huntCastArmed = (): HuntSeason | null => (CHAIN && HUNT_DEPLOYED ? huntCastFor(getSave()) : null);

/**
 * The hunt at the pond: a strip under the Cast button while a season is being fished. It is the switch between
 * ordinary casts and seasonal ones, it says what a cast here is worth, and what became of the last one.
 */
export function huntStrip(busy: boolean): HTMLElement | null {
  if (!live() || !state.wallet) return null;
  syncHunt();
  const s = activeHunt();
  if (!s) return null;
  const save = getSave();
  const blocker = huntBlocker(s, save);
  // a ticket is the one thing in the way that the player can deal with here
  const ticket = needsTicket(s) && huntBlocker({ ...s, hasTicket: true }, save) === null;
  const on = hunts.armed && !blocker;
  const chance = myChance(s, save);
  const hits = myHits().filter((p) => p.season === s.id);
  const onLine = myOnTheLine().filter((p) => p.season === s.id);
  const waiting = myWaiting().filter((p) => p.season === s.id).length;

  let line: string;
  if (blocker) line = hunts.armed ? `${blocker}. Casts here are ordinary casts.` : blocker;
  else if (on) line = `Every cast here is also a shot at the ${fishName(s)}: ${oddsText(chance)} per cast (${timesText(s.odds, chance)})${landingRule() ? ', if you also land the fish of that cast' : ''} · ${s.attemptsLeft} left today`;
  else line = `Switch the hunt on to make your casts here count: ${oddsText(chance)} per cast · ${s.attemptsLeft} left today`;

  const last = hunts.last && hunts.last.season === s.id && hunts.last.player.toLowerCase() === state.wallet.address.toLowerCase() ? hunts.last : null;
  const week = weeksNow().find((w) => w.hunts.some((x) => x.seasonId === s.id));
  const place = week && !week.legacy ? ` · hunt ${week.hunts.findIndex((x) => x.seasonId === s.id) + 1}/${week.hunts.length}` : '';
  const LAST: Record<string, string> = {
    miss: `no ${fishName(s)} this time`,
    recorded: `HOOKED the ${fishName(s)}! It is confirmed for you`,
    beaten: `hooked the ${fishName(s)}, but an earlier cast had it first`,
    lost: 'its result could not be read in time',
    late: 'hooked it, but was not confirmed in time',
    slipped: `hooked the ${fishName(s)}, but the fish of that cast was not landed`,
  };
  const status = waiting > 0 ? `Checking ${waiting === 1 ? 'your seasonal cast' : `${waiting} seasonal casts`}…` : last ? `Seasonal cast #${last.seq + 1}: ${LAST[last.result]}` : null;

  return h(
    'div',
    { class: `hunt-strip${on ? ' on' : ''}` },
    h(
      'div',
      { class: 'hunt-strip-head' },
      h('a', { class: 'hunt-strip-name', attrs: { href: '#/hunt' }, title: 'Open the Season Hunt page' }, h('span', { class: 'hunt-kicker', text: `Season Hunt${place}` }), h('b', { text: s.name }), h('span', { class: 'hunt-strip-prize', text: `${blend(s.prize)} BLEND` })),
      button({ text: hunts.armed ? 'Hunt: on' : 'Hunt: off', variant: hunts.armed ? 'gold' : 'default', size: 'sm', pressed: hunts.armed, disabled: busy, title: hunts.armed ? 'Switch off: your casts become ordinary casts again' : 'Switch on: your casts in this season’s waters also count as attempts at its fish', class: 'hunt-switch', onclick: () => armHunt(!hunts.armed) }),
    ),
    h('div', { class: blocker && hunts.armed ? 'hunt-strip-line warn' : 'hunt-strip-line', text: line }),
    ticket ? h('div', { class: 'hunt-strip-hit' }, ticketButton(s, save, { variant: 'primary', size: 'sm' }), h('span', { class: 'muted small', text: 'once per wallet, burned' })) : null,
    status ? h('div', { class: `hunt-strip-last${last?.result === 'recorded' && waiting === 0 ? ' win' : ''}`, text: status }) : null,
    ...onLine.map((p) => h('div', { class: 'hunt-strip-hit' }, h('b', { text: `Cast #${p.seq + 1} hooked the ${fishName(s)}!` }), h('span', { class: 'small' }, 'Land the fish on your line to keep it · ', until(p.deadline)))),
    ...hits.map((p) =>
      h(
        'div',
        { class: 'hunt-strip-hit' },
        h('b', { text: `Cast #${p.seq + 1} hooked the ${fishName(s)}!` }),
        button({ text: hunts.busy === 'record' ? 'Confirming…' : 'Confirm the catch', variant: 'primary', size: 'sm', busy: hunts.busy === 'record', disabled: !!hunts.busy, onclick: () => void huntOps.record(p) }),
        h('span', { class: 'muted small' }, 'within ', until(p.deadline)),
      ),
    ),
  );
}
