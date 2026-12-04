/**
 * The pages of the game and how the address bar names them. Plain rules with no browser in them, so the routing
 * can be tested: which page a hash opens, which item of the navigation is lit for it, who may open it, and where
 * the page was scrolled to when the player comes back to it.
 *
 *   (no hash)        the landing, for visitors
 *   #/               Pond
 *   #/hunt           Season Hunt
 *   #/tackle         Tackle
 *   #/ranks          the community leaderboard
 *   #/room           My Room: the player's Trophy Room
 *   #/profile        My Room: My Stats
 *   #/angler/0x…     an angler's public Trophy Room, open to everybody
 *   #/cup            the legacy tournaments
 *   #/stats          the debug telemetry of this browser
 *
 * Anything else is `unknown` and gets a page that says so: an address that names no page never shows another one.
 */

export type Page = 'landing' | 'pond' | 'hunt' | 'tackle' | 'ranks' | 'room' | 'stats' | 'angler' | 'cup' | 'debug' | 'unknown';
/** The five destinations of the top navigation. */
export type NavId = 'pond' | 'hunt' | 'tackle' | 'ranks' | 'room';

export interface Route {
  page: Page;
  /** The navigation item that is lit while the page is open; null for a page that belongs to none. */
  nav: NavId | null;
  /** The hash this page is written as; the address bar is moved to it when it says the same thing another way. */
  hash: string;
}

/**
 * `label` is the word in the navigation, kept short so five of them fit beside the game's numbers; `name` is what
 * the destination is called in full, on its own page and to a screen reader.
 */
export const NAV: readonly { id: NavId; label: string; name: string; href: string; title: string }[] = [
  { id: 'pond', label: 'Pond', name: 'Pond', href: '#/', title: 'Fishing, your keepnet, the daily challenges and the collection' },
  { id: 'hunt', label: 'Hunt', name: 'Season Hunt', href: '#/hunt', title: 'The seasonal competition and its BLEND prizes' },
  { id: 'tackle', label: 'Tackle', name: 'Tackle', href: '#/tackle', title: 'Rods, lures, upgrades and PEARL' },
  { id: 'ranks', label: 'Ranks', name: 'Ranks', href: '#/ranks', title: 'The community leaderboard of the week' },
  { id: 'room', label: 'My Room', name: 'My Room', href: '#/room', title: 'Your Trophy Room and your fishing statistics' },
];

const PAGES: Record<string, { page: Page; nav: NavId | null }> = {
  '/': { page: 'pond', nav: 'pond' },
  '/hunt': { page: 'hunt', nav: 'hunt' },
  '/tackle': { page: 'tackle', nav: 'tackle' },
  '/ranks': { page: 'ranks', nav: 'ranks' },
  '/room': { page: 'room', nav: 'room' },
  // My Stats is the second half of My Room; its address is older than the room's and is kept
  '/profile': { page: 'stats', nav: 'room' },
  '/cup': { page: 'cup', nav: null },
  '/stats': { page: 'debug', nav: null },
};

export const ANGLER_PREFIX = '#/angler/';

/** The page a hash names. A trailing slash and a query after the path are forgiven; an unknown path is not a page. */
export function parseRoute(hash: string): Route {
  if (hash === '' || hash === '#') return { page: 'landing', nav: null, hash: '' };
  // a public room keeps its address as it was written: the owner's address is read from it (ui/angler.ts)
  if (hash.startsWith(ANGLER_PREFIX)) return { page: 'angler', nav: null, hash };
  if (!hash.startsWith('#/')) return { page: 'unknown', nav: null, hash };
  const path = hash.slice(1).split('?')[0].replace(/\/+$/, '') || '/';
  const hit = Object.hasOwn(PAGES, path) ? PAGES[path] : null;
  return hit ? { ...hit, hash: `#${path}` } : { page: 'unknown', nav: null, hash };
}

export const TITLES: Record<Exclude<Page, 'angler'>, string> = {
  landing: 'Onchain Fishing',
  pond: 'Onchain Fishing',
  hunt: 'Season Hunt · Onchain Fishing',
  tackle: 'Tackle · Onchain Fishing',
  ranks: 'Leaderboard · Onchain Fishing',
  room: 'My Trophy Room · Onchain Fishing',
  stats: 'My Stats · Onchain Fishing',
  cup: 'Legacy tournaments · Onchain Fishing',
  debug: 'Debug telemetry · Onchain Fishing',
  unknown: 'Page not found · Onchain Fishing',
};

// ------------------------------------------------------------------ who may open what

export interface GuardInput {
  page: Page;
  /** The hash in the address bar, as written. */
  hash: string;
  /** The game takes signed-in players only (the contracts, with a way to sign in). */
  gated: boolean;
  /** Somebody is signed in, or is on the way in. */
  player: boolean;
  /** The page a visitor asked for before signing in. */
  wanted: string | null;
  /** The player has just chosen to sign out. */
  signingOut: boolean;
}

export interface GuardOutput {
  /** Where the address bar is moved to; null when the page may stay. '' is the landing. */
  to: string | null;
  wanted: string | null;
}

/**
 * A player never stays on the landing; a visitor never gets past it, except into an angler's public room. The page
 * a visitor asked for is remembered and opened once they are in; after an explicit sign-out the next sign-in
 * starts at the pond.
 */
export function guardRoute(i: GuardInput): GuardOutput {
  if (i.page === 'landing') return i.player ? { to: i.wanted ?? '#/', wanted: null } : { to: null, wanted: i.wanted };
  if (!i.gated || i.player || i.page === 'angler') return { to: null, wanted: i.wanted };
  return { to: '', wanted: i.signingOut ? null : i.hash };
}

// ------------------------------------------------------------------ where a page was left

/**
 * Remembers how far each entry of the browser's history was scrolled, so that Back from an angler's room returns
 * to the row of the leaderboard it was opened from. An entry is known by a number kept in `history.state`; an
 * entry without one is a new page and opens at its top.
 */
export class NavMemory {
  private readonly y = new Map<number, number>();
  private last = 0;
  private current = 0;

  /**
   * The address bar now shows another entry. `state` is that entry's `history.state`, `leftAt` how far the page
   * that was on screen had been scrolled. `fresh` entries have to be given `{ nav: seq }` as their state.
   */
  enter(state: unknown, leftAt: number): { seq: number; fresh: boolean; scroll: number } {
    if (this.current) this.y.set(this.current, Math.max(0, leftAt));
    const known = seqOf(state);
    if (known === null) {
      this.current = ++this.last;
      return { seq: this.current, fresh: true, scroll: 0 };
    }
    // a number from before a reload is still its entry's own: new ones are counted on from it
    this.last = Math.max(this.last, known);
    this.current = known;
    return { seq: known, fresh: false, scroll: this.y.get(known) ?? 0 };
  }
}

function seqOf(state: unknown): number | null {
  if (!state || typeof state !== 'object') return null;
  const n = (state as { nav?: unknown }).nav;
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : null;
}
