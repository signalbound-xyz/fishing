/**
 * The week's leaderboard in the browser: every angler of the week, read from the game's lens a page at a time
 * (game/standings.ts) and ranked. Read only while the Ranks page is open, and again every now and then while it
 * stays open.
 *
 * What the page may say depends on how much has been read: a place among all anglers is only ever told from a
 * table that was read to its end. While a first read runs the rows so far are shown as a part; a later read
 * replaces the whole table at once when it is done, so the rows on screen never shuffle halfway through.
 */
import { LOCAL_GAME } from '../config';
import { rankRows, readStandings, type RankedRow } from '../game/standings';
import { weekId } from '../game/tournament';
import { emit } from '../store';
import { weekSource } from './chain';

export interface Board {
  /** The week the rows are of; 0 before the first read. */
  week: number;
  /**
   * 'idle': nothing was asked for yet. 'reading': the first read of the week is running, `rows` is what it has.
   * 'ready': `rows` is the week's table. 'error': the first read failed, `rows` is what it got to.
   */
  status: 'idle' | 'reading' | 'ready' | 'error';
  /** Ranked among themselves. Places in them are places among all anglers only when `complete`. */
  rows: RankedRow[];
  /** Every angler of the week is in `rows`. */
  complete: boolean;
  /** The read stopped at its page limit with anglers left: the table is a part and stays one. */
  capped: boolean;
  /** How many anglers the week has, as far as is known. */
  count: number;
  /** A later read failed: `rows` is the last table that was read, and may be behind the chain. */
  stale: boolean;
  /** A read is running. */
  busy: boolean;
  /** When `rows` was read to its end, ms; 0 when it never was. */
  at: number;
}

const empty = (week: number): Board => ({ week, status: 'idle', rows: [], complete: false, capped: false, count: 0, stale: false, busy: false, at: 0 });
export let board: Board = empty(0);
/** Counts the changes of `board`: a page's render signature takes this instead of the rows themselves. */
export let boardRev = 0;

let wanted = false;
/** Each read has a number: an answer of a read that is not the newest one is dropped. */
let reading = 0;

const set = (patch: Partial<Board>): void => {
  board = { ...board, ...patch };
  boardRev++;
  emit();
};

/** The Ranks page says whether it is on screen. Opening it starts a read. */
export function wantBoard(on: boolean): void {
  if (wanted === on) return;
  wanted = on;
  if (on) void refreshBoard();
  // a read that nobody is waiting for stops at its next page
  else if (board.busy) set({ busy: false });
}

/** Reads the week again, if its page is open and no read is running. `force`: the player asked (Retry). */
export async function refreshBoard(force = false): Promise<void> {
  if (LOCAL_GAME || !wanted) return;
  const week = weekId(Date.now());
  // a new week: nothing of the last one stays on screen
  if (board.week !== week) {
    reading++;
    board = empty(week);
    boardRev++;
  } else if (board.busy && !force) return;
  const mine = ++reading;
  const alive = (): boolean => mine === reading && wanted && weekId(Date.now()) === week;
  const first = !board.complete;
  set({ busy: true, ...(first ? { status: 'reading' as const } : {}) });
  try {
    const done = await readStandings(weekSource(week), {
      alive,
      // only a first read shows its pages as they come: a table that is on screen already is replaced whole
      onPage: (rows, count) => alive() && first && set({ rows: rankRows(rows), count }),
    });
    if (done.state === 'stopped') return;
    set({ status: 'ready', rows: rankRows(done.rows), count: done.count, complete: done.state === 'complete', capped: done.state === 'capped', stale: false, busy: false, at: Date.now() });
  } catch (e) {
    console.warn('[board] the leaderboard could not be read', e);
    if (!alive()) return;
    // a table that was read before stays, marked as old; a first read that failed says so
    set(board.status === 'ready' ? { stale: true, busy: false } : { status: 'error', busy: false });
  }
}
