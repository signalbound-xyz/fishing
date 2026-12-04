/**
 * The week's leaderboard, read whole. The game's lens hands out a week's anglers a page at a time, in the order of
 * their first catch of the week and unsorted (`GameLens.weekStandings`); the list only ever grows. A rank is a
 * place among ALL of them, so every page has to be read before anybody is told a place: the first page alone can
 * miss the leader.
 *
 * Plain rules with no chain client in them: the reader below asks a `StandingsSource` for pages one after another
 * (never a burst of requests), stops when it is told the answer is no longer wanted, and never returns a part of
 * the week as if it were all of it.
 */

export interface BoardRow {
  address: string;
  total: number;
  /** The angler's place in the contract's list: the order of first catches. It settles ties. */
  index: number;
}

export interface RankedRow extends BoardRow {
  /** 1 for the highest score. */
  rank: number;
}

export interface StandingsSource {
  /** How many anglers the week has. Used to say how far a read has come, never to stop one early. */
  count(): Promise<number>;
  /** `limit` anglers from `offset` on, in the contract's order; fewer at the end of the list. */
  page(offset: number, limit: number): Promise<{ address: string; total: number }[]>;
}

export const STANDINGS_PAGE = 200;
/** A read gives up after this many pages and says so (`capped`): it is never a silent cut. */
export const STANDINGS_MAX_PAGES = 100;

export interface ReadOptions {
  pageSize?: number;
  maxPages?: number;
  /** False once the answer is no longer wanted (another week, the page closed): the read stops quietly. */
  alive?: () => boolean;
  /** After each page: everything read so far, unsorted, and how many anglers there are to read. */
  onPage?: (rows: BoardRow[], count: number) => void;
}

export type ReadResult =
  /** Every angler of the week. */
  | { state: 'complete'; rows: BoardRow[]; count: number }
  /** The page limit was reached with anglers left unread: `rows` is a part, and ranks among them are not global. */
  | { state: 'capped'; rows: BoardRow[]; count: number }
  | { state: 'stopped' };

/**
 * Reads the whole week. Pages are asked for one at a time until a short one comes back, so anglers who join while
 * it runs are read too (they are appended to the list). An address met twice keeps its first place in the order
 * and takes the later total. Rejects when a page cannot be read; what was read before that went to `onPage`.
 */
export async function readStandings(src: StandingsSource, o: ReadOptions = {}): Promise<ReadResult> {
  const size = Math.max(1, Math.floor(o.pageSize ?? STANDINGS_PAGE));
  const maxPages = Math.max(1, Math.floor(o.maxPages ?? STANDINGS_MAX_PAGES));
  const alive = o.alive ?? (() => true);
  const seen = new Map<string, BoardRow>();
  let count = await src.count();
  if (!alive()) return { state: 'stopped' };
  let offset = 0;
  for (let n = 0; n < maxPages; n++) {
    const page = await src.page(offset, size);
    if (!alive()) return { state: 'stopped' };
    page.forEach((r, i) => {
      const key = r.address.toLowerCase();
      const had = seen.get(key);
      if (had) had.total = r.total;
      else seen.set(key, { address: r.address, total: r.total, index: offset + i });
    });
    offset += page.length;
    count = Math.max(count, seen.size);
    o.onPage?.([...seen.values()], count);
    if (page.length < size) return { state: 'complete', rows: [...seen.values()], count: seen.size };
  }
  return { state: 'capped', rows: [...seen.values()], count: Math.max(count, seen.size) };
}

/**
 * The table in its order: the highest total first; anglers with the same total stand in the order of their first
 * catch of the week, the earlier one above (the order the unsorted list had always been shown in). Places are
 * counted one by one, so no two rows share a number.
 */
export function rankRows(rows: readonly BoardRow[]): RankedRow[] {
  return [...rows].sort((a, b) => b.total - a.total || a.index - b.index).map((r, i) => ({ ...r, rank: i + 1 }));
}

/** The row of one account; null when it is not in the table. */
export const rowOf = (rows: readonly RankedRow[], address: string | null | undefined): RankedRow | null => {
  const key = address?.toLowerCase();
  return key ? (rows.find((r) => r.address.toLowerCase() === key) ?? null) : null;
};

/**
 * The rows a page of the table shows: the first `shown`, and the player's own row after them when it lies further
 * down (`mine`), so nobody scrolls a long table to find themselves.
 */
export function visibleRows(rows: readonly RankedRow[], shown: number, me: string | null | undefined): { rows: RankedRow[]; mine: RankedRow | null; rest: number } {
  const n = Math.min(rows.length, Math.max(1, Math.floor(shown)));
  const mine = rowOf(rows, me);
  return { rows: rows.slice(0, n), mine: mine && mine.rank > n ? mine : null, rest: rows.length - n };
}
