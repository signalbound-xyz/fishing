import { describe, expect, it } from 'vitest';
import { STANDINGS_PAGE, rankRows, readStandings, rowOf, visibleRows, type BoardRow, type StandingsSource } from './standings';

const addr = (i: number): string => `0x${i.toString(16).padStart(40, '0')}`;

/** A week as the lens keeps it: anglers in the order of their first catch, with their totals; it only grows. */
function week(totals: number[]) {
  const list = totals.map((total, i) => ({ address: addr(i + 1), total }));
  const calls: [number, number][] = [];
  const src: StandingsSource = {
    count: async () => list.length,
    async page(offset, limit) {
      calls.push([offset, limit]);
      return list.slice(offset, offset + limit).map((r) => ({ ...r }));
    },
  };
  return { list, calls, src };
}

describe('reading a week’s leaderboard', () => {
  it('reads every page, so an angler past the first 200 can lead', async () => {
    // 450 anglers; the highest score belongs to the 431st to land a fish
    const totals = Array.from({ length: 450 }, (_, i) => 100 + (i % 7));
    totals[430] = 9000;
    const w = week(totals);
    const done = await readStandings(w.src);
    expect(done.state).toBe('complete');
    if (done.state !== 'complete') return;
    expect(done.rows.length).toBe(450);
    expect(done.count).toBe(450);
    // one page at a time, in order: never a burst
    expect(w.calls).toEqual([
      [0, STANDINGS_PAGE],
      [200, STANDINGS_PAGE],
      [400, STANDINGS_PAGE],
    ]);
    const table = rankRows(done.rows);
    expect(table[0]).toMatchObject({ address: addr(431), total: 9000, rank: 1 });
    expect(rowOf(table, addr(431).toUpperCase().replace('0X', '0x'))?.rank).toBe(1);
  });

  it('asks once more when the last page was full, so a week of exactly one page is known to be whole', async () => {
    const w = week(Array.from({ length: 200 }, () => 5));
    const done = await readStandings(w.src);
    expect(done.state).toBe('complete');
    expect(w.calls.length).toBe(2);
  });

  it('orders by score, and settles a tie by who landed a fish first', () => {
    const rows: BoardRow[] = [
      { address: addr(1), total: 300, index: 0 },
      { address: addr(2), total: 700, index: 1 },
      { address: addr(3), total: 300, index: 2 },
      { address: addr(4), total: 700, index: 3 },
    ];
    const table = rankRows(rows);
    expect(table.map((r) => r.address)).toEqual([addr(2), addr(4), addr(1), addr(3)]);
    expect(table.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    // the same rows in another order give the same table
    expect(rankRows([...rows].reverse()).map((r) => r.address)).toEqual(table.map((r) => r.address));
    // and the input is left as it was
    expect(rows[0].address).toBe(addr(1));
  });

  it('counts an address once, with its later total and its first place in the order', async () => {
    // the list shifts while it is read: the second page begins with the last angler of the first
    const first = Array.from({ length: 3 }, (_, i) => ({ address: addr(i + 1), total: 10 }));
    const second = [
      { address: addr(3).toUpperCase().replace('0X', '0x'), total: 25 },
      { address: addr(4), total: 40 },
    ];
    const src: StandingsSource = { count: async () => 4, page: async (offset) => (offset === 0 ? first : second) };
    const done = await readStandings(src, { pageSize: 3 });
    expect(done.state).toBe('complete');
    if (done.state !== 'complete') return;
    expect(done.rows.length).toBe(4);
    expect(done.rows.find((r) => r.address === addr(3))).toMatchObject({ total: 25, index: 2 });
  });

  it('reads the anglers who joined while it was reading', async () => {
    const w = week(Array.from({ length: 5 }, () => 10));
    let grown = false;
    const src: StandingsSource = {
      count: w.src.count,
      async page(offset, limit) {
        const out = await w.src.page(offset, limit);
        if (!grown) {
          grown = true;
          w.list.push({ address: addr(99), total: 500 });
        }
        return out;
      },
    };
    const done = await readStandings(src, { pageSize: 5 });
    expect(done.state === 'complete' && done.rows.length).toBe(6);
    expect(done.state === 'complete' && done.count).toBe(6);
  });

  it('is an empty table for a week nobody has fished', async () => {
    const done = await readStandings(week([]).src);
    expect(done).toEqual({ state: 'complete', rows: [], count: 0 });
    expect(rankRows([])).toEqual([]);
    expect(visibleRows([], 25, addr(1))).toEqual({ rows: [], mine: null, rest: 0 });
  });

  it('hands out what it has read page by page, and fails without calling a part the whole', async () => {
    const w = week(Array.from({ length: 250 }, (_, i) => i));
    const seen: [number, number][] = [];
    const src: StandingsSource = {
      count: w.src.count,
      async page(offset, limit) {
        if (offset >= 200) throw new Error('rpc down');
        return w.src.page(offset, limit);
      },
    };
    await expect(readStandings(src, { onPage: (rows, count) => void seen.push([rows.length, count]) })).rejects.toThrow('rpc down');
    // the first page was shown as 200 of 250: a part, with its size known
    expect(seen).toEqual([[200, 250]]);
  });

  it('stops quietly when the week turns or the page is closed', async () => {
    const w = week(Array.from({ length: 450 }, () => 1));
    let alive = true;
    const pages: number[] = [];
    const done = await readStandings(w.src, {
      alive: () => alive,
      onPage: (rows) => {
        pages.push(rows.length);
        alive = false;
      },
    });
    expect(done).toEqual({ state: 'stopped' });
    expect(pages).toEqual([200]);
    expect(w.calls.length).toBe(2);
  });

  it('says so when it gives up on a week too long to read', async () => {
    const w = week(Array.from({ length: 50 }, () => 1));
    const done = await readStandings(w.src, { pageSize: 10, maxPages: 3 });
    expect(done.state).toBe('capped');
    if (done.state !== 'capped') return;
    expect(done.rows.length).toBe(30);
    expect(done.count).toBe(50);
  });
});

describe('the rows a page of the table shows', () => {
  const table = rankRows(Array.from({ length: 60 }, (_, i) => ({ address: addr(i + 1), total: 1000 - i, index: i })));

  it('shows the first rows and says how many are left', () => {
    const v = visibleRows(table, 25, null);
    expect(v.rows.length).toBe(25);
    expect(v.rest).toBe(35);
    expect(v.mine).toBeNull();
  });

  it('adds the player’s own row when it lies further down, and only then', () => {
    expect(visibleRows(table, 25, addr(40)).mine).toMatchObject({ rank: 40 });
    expect(visibleRows(table, 25, addr(7)).mine).toBeNull();
    expect(visibleRows(table, 50, addr(40)).mine).toBeNull();
    // an account that landed nothing this week has no row
    expect(visibleRows(table, 25, addr(999)).mine).toBeNull();
  });

  it('shows everything once asked for more than there is', () => {
    const v = visibleRows(table, 500, addr(60));
    expect(v.rows.length).toBe(60);
    expect(v.rest).toBe(0);
    expect(v.mine).toBeNull();
  });
});
