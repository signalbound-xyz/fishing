/**
 * The Trophy Room, kept onchain for the account and not only in this browser.
 *
 * The stars a player gives their fish live in this browser (play/prefs.ts): that is where the game reads them,
 * at once. What this adds is the account's own room in the Trophy Rooms contract (contracts/src/TrophyRooms.sol):
 * the same stars on every device, and a room the player may publish. There is no server and no sign-in: a change
 * is a transaction of the account, and the room is read from the chain.
 *
 * **Nothing goes onchain unasked.** A room stays in this browser until its player chooses to keep it onchain
 * (`connect`), having been told that a chain is public. From then on a star given or taken here is sent as a
 * transaction a moment later (a burst of them as one). Nothing is ever sent when the page merely opens.
 *
 * **Nothing is lost.** A change is told as what was done ("saved these, removed those"), so two devices never
 * overwrite each other, and this browser's list is replaced only by what the chain really holds, with the changes
 * still waiting here on top. A transaction that was refused or failed leaves them waiting.
 *
 * **A chain that does not answer says nothing.** A read that fails on a device that has never kept the room
 * onchain is not "this account has no room": it is not known (`unread`), and the page offers to try again. And a
 * room has a limit (`MAX_SAVED`): a star given beyond it stays in this browser, still protecting its fish from
 * selling, and is counted as not fitting (`over`) rather than dropped or shown as saved onchain.
 */
import { MAX_BATCH, MAX_SAVED, applyOps, designsFor, isDesign, type OnchainRoom, type RoomDesign, type RoomProgress } from '../game/room';
import type { KV } from './prefs';

export type SyncStatus =
  /** There is no Trophy Rooms contract on this network: the room is this browser's, as before. */
  | 'unavailable'
  /** The player has not chosen to keep the room onchain: it is this browser's. */
  | 'local'
  /** The chain could not be read, and this browser has never kept the room onchain: whether the account has one is not known. */
  | 'unread'
  /** The chain is being read, or a transaction is on its way. */
  | 'syncing'
  /** The room is the account's, and the chain was read. `pending` says how much of it is still to be sent. */
  | 'synced'
  /** The last read or transaction failed: nothing was lost. */
  | 'error';

export interface RoomView {
  address: string | null;
  status: SyncStatus;
  /** Is the room kept onchain (by this browser's choice, or because the account already has one)? */
  linked: boolean;
  /** Changes made here that are not onchain yet, the stars that do not fit (`over`) among them. */
  pending: number;
  /** Stars given here that the onchain room has no place for: they stay in this browser until one is free. */
  over: number;
  /** Fish in the account's onchain list, of the `MAX_SAVED` it can keep. */
  onchain: number;
  error?: string;
  published: boolean;
  design: RoomDesign;
  /** A request of the player is on its way. */
  busy: boolean;
}

/** One call of the Trophy Rooms contract. */
export type RoomCall = { do: 'update'; add: string[]; remove: string[] } | { do: 'publish'; published: boolean } | { do: 'design'; design: RoomDesign };

export interface SyncDeps {
  /** The account's room as the chain has it; null where there is no rooms contract. Throws when the chain cannot be read. */
  read(address: string): Promise<OnchainRoom | null>;
  /** One transaction of the account, the calls in order. Rejects (with words for the player) when it is refused or fails. */
  write(address: string, calls: RoomCall[], label: string): Promise<void>;
  kv: KV | null;
  /** This browser's saved fish for the account, the ones in its keepnet. */
  localSaved(address: string): string[];
  /** Replaces this browser's saved fish with the account's. */
  adopt(address: string, saved: string[]): void;
  /** Something a view shows has changed. */
  changed(): void;
  /** Runs `job` a little later (a burst of stars is one transaction). */
  later(job: () => void, ms: number): void;
  /** Says something to the player. */
  tell(text: string, kind: 'ok' | 'err' | 'info'): void;
  /** `chainId:collection`, so that another chain or collection is another room. */
  scope: string;
}

interface Kept {
  linked: boolean;
  add: string[];
  remove: string[];
  /** A design chosen here that is not onchain yet. */
  design?: RoomDesign;
}

const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : []);
const words = (e: unknown): string => (e instanceof Error && e.message ? e.message : 'the transaction did not go through');
const READ_FAILED = 'The chain could not be read. Your Trophy Room is safe; try again in a moment.';
const UNREAD = 'The chain could not be read, so it is not known yet whether this account keeps a Trophy Room onchain. The fish you saved in this browser are safe.';

/**
 * What a room's next transaction would carry: the stars that fit, what leaves, and the stars that do not fit
 * (`over`). Fish that left the account still take a place in the contract's list; they go out with whatever is
 * sent, so their places count as free.
 */
export function planRoom(room: OnchainRoom, add: readonly string[], remove: readonly string[]): { add: string[]; remove: string[]; unwanted: string[]; over: string[] } {
  const on = new Set(room.saved);
  const held = new Set(room.held);
  const wanted = add.filter((id) => !on.has(id));
  const unwanted = remove.filter((id) => on.has(id));
  const stale = room.saved.filter((id) => !held.has(id));
  const out = [...new Set([...unwanted, ...stale])];
  const free = Math.max(0, MAX_SAVED - (room.saved.length - out.length));
  return { add: wanted.slice(0, free), remove: out, unwanted, over: wanted.slice(free) };
}
/** How long a star waits for the next one before it is sent. */
const BURST_MS = 1_200;

export function createRoomSync(deps: SyncDeps) {
  const fresh = (address: string | null): RoomView => ({ address, status: 'local', linked: false, pending: 0, over: 0, onchain: 0, published: false, design: 'wood', busy: false });
  let view: RoomView = fresh(null);
  /** The room of the account on screen, as the chain last answered. */
  let chain: OnchainRoom | null = null;
  /** One conversation with the chain at a time. */
  let working: Promise<void> = Promise.resolve();
  let flushQueued = false;
  /** How many stars the player was last told do not fit, so the same thing is not said after every change. */
  let toldOver = 0;

  const key = (address: string): string => `onchain-fishing:room-sync:${deps.scope}:${address.toLowerCase()}`;
  function kept(address: string): Kept {
    try {
      const o = JSON.parse(deps.kv?.getItem(key(address)) ?? 'null') as Partial<Kept> | null;
      if (o && typeof o === 'object') return { linked: o.linked === true, add: strings(o.add), remove: strings(o.remove), ...(isDesign(o.design) ? { design: o.design } : {}) };
    } catch {
      // unreadable: as if this browser had never kept a room onchain
    }
    return { linked: false, add: [], remove: [] };
  }
  function keep(address: string, k: Kept): void {
    try {
      deps.kv?.setItem(key(address), JSON.stringify(k));
    } catch {
      // not stored: the changes are still sent while the page is open, and the next visit starts from the chain's list
    }
  }
  const waiting = (k: Kept): number => k.add.length + k.remove.length + (k.design ? 1 : 0);

  function set(patch: Partial<RoomView>): void {
    view = { ...view, ...patch };
    deps.changed();
  }
  /** Still the account this conversation was started for? A wallet switched meanwhile must not get its answer. */
  const still = (address: string): boolean => view.address === address;

  /** Reads the account's room. False when there is none to show: no contract, or no answer (the view says which). */
  async function read(address: string, quiet = false): Promise<boolean> {
    let room: OnchainRoom | null;
    try {
      room = await deps.read(address);
    } catch {
      if (still(address) && !quiet) set({ status: 'error', error: READ_FAILED });
      return false;
    }
    if (!still(address)) return false;
    if (!room) {
      chain = null;
      set({ status: 'unavailable', error: undefined });
      return false;
    }
    chain = room;
    return true;
  }

  /** Shows the chain's room, with what this browser has still to send on top of it. */
  function show(address: string): void {
    if (!chain || !still(address)) return;
    const k = kept(address);
    // a star that does not fit onchain is still a star here: its fish stays protected from selling
    deps.adopt(address, applyOps(chain.held, k.add, k.remove));
    const over = planRoom(chain, k.add, k.remove).over.length;
    set({ status: 'synced', linked: true, pending: waiting(k), over, onchain: chain.saved.length, published: chain.published, design: k.design ?? chain.design, error: undefined });
    if (over && over !== toldOver) {
      deps.tell(
        `An onchain Trophy Room keeps ${MAX_SAVED} fish. ${over === 1 ? 'One saved fish does' : `${over} saved fish do`} not fit: ${over === 1 ? 'it stays' : 'they stay'} saved in this browser, protected from selling, but ${over === 1 ? 'is' : 'are'} not in your onchain room. Remove a trophy to make room.`,
        'info',
      );
    }
    toldOver = over;
  }

  /** Sends what this browser did and takes the chain's list back. Resolves to whether the room is in step. */
  async function flush(address: string): Promise<boolean> {
    if (!still(address)) return false;
    set({ status: 'syncing', error: undefined });
    if (!(await read(address)) || !chain) return false;
    const before = kept(address);
    const p = planRoom(chain, before.add, before.remove);
    const { add, remove } = p;
    const design = before.design && before.design !== chain.design ? before.design : undefined;
    const settle = (): void => {
      const now = kept(address);
      // a star that did not fit was not sent: it keeps waiting here for a free place
      const held = new Set(p.over);
      const sentAdd = new Set(before.add.filter((id) => !held.has(id)));
      const sentRemove = new Set(before.remove);
      keep(address, { linked: true, add: now.add.filter((id) => !sentAdd.has(id)), remove: now.remove.filter((id) => !sentRemove.has(id)), ...(now.design && now.design !== before.design ? { design: now.design } : {}) });
    };
    if (!add.length && !p.unwanted.length && !design) {
      settle();
      show(address);
      return true;
    }
    // one transaction when it fits; a large room goes over in several, what leaves first
    const calls: RoomCall[][] = [];
    if (add.length <= MAX_BATCH && remove.length <= MAX_BATCH) {
      if (add.length || remove.length) calls.push([{ do: 'update', add, remove }]);
    } else {
      for (let i = 0; i < remove.length; i += MAX_BATCH) calls.push([{ do: 'update', add: [], remove: remove.slice(i, i + MAX_BATCH) }]);
      for (let i = 0; i < add.length; i += MAX_BATCH) calls.push([{ do: 'update', add: add.slice(i, i + MAX_BATCH), remove: [] }]);
    }
    if (design) calls.length ? calls[0].push({ do: 'design', design }) : calls.push([{ do: 'design', design }]);
    try {
      for (const batch of calls) await deps.write(address, batch, 'Save Trophy Room');
    } catch (e) {
      if (still(address)) set({ status: 'error', error: `Not saved onchain: ${words(e)}. Your changes are kept in this browser.` });
      return false;
    }
    if (!(await read(address)) || !chain) return false;
    settle();
    show(address);
    const now = new Set(chain.saved);
    const refused = add.filter((id) => !now.has(id)).length;
    if (refused) deps.tell(`${refused === 1 ? 'A saved fish is' : `${refused} saved fish are`} no longer in this account and left the Trophy Room.`, 'info');
    // something was starred or unstarred while this was on its way; the stars that do not fit are not sent again
    if (waiting(kept(address)) > view.over) queueFlush(address);
    return true;
  }

  function queueFlush(address: string): void {
    if (flushQueued) return;
    flushQueued = true;
    deps.later(() => {
      flushQueued = false;
      void run(async () => void (await flush(address)));
    }, BURST_MS);
  }

  const run = (job: () => Promise<void>): Promise<void> => (working = working.then(job, job));

  /** One setting of the room, as a transaction of its own. */
  function change(call: RoomCall, label: string): Promise<boolean> {
    const a = view.address;
    if (!a || !view.linked || view.busy || view.status === 'unavailable') return Promise.resolve(false);
    set({ busy: true });
    let done = false;
    return run(async () => {
      try {
        await deps.write(a, [call], label);
        done = true;
      } catch (e) {
        deps.tell(`${label}: ${words(e)}. Nothing was changed.`, 'err');
      }
      if (done && (await read(a, true))) show(a);
      if (still(a)) set({ busy: false });
    }).then(() => done);
  }

  /**
   * The first look at an account's room. An account that already keeps a room onchain gets it here too; nothing is
   * sent and nothing is asked. A chain that does not answer leaves a room that was never kept onchain `unread`.
   */
  async function open(a: string): Promise<void> {
    const k = kept(a);
    if (!(await read(a)) || !chain) {
      // no answer is not "no room": this account may keep one onchain from another device
      if (still(a) && view.status === 'error' && !k.linked) set({ status: 'unread', error: UNREAD });
      return;
    }
    if (!k.linked) {
      if (chain.updatedAt === 0) return set({ status: 'local', error: undefined });
      // the account keeps its room onchain already (another device did it): what only this browser has waits here
      const on = new Set(chain.saved);
      keep(a, { linked: true, add: deps.localSaved(a).filter((id) => !on.has(id)), remove: [] });
    }
    show(a);
  }

  return {
    view: (): RoomView => view,

    /**
     * The account whose keepnet is on screen (null: nobody). Reads its room from the chain. An account that already
     * keeps a room onchain gets it here too; nothing is sent and nothing is asked.
     */
    watch(address: string | null): Promise<void> {
      const a = address?.toLowerCase() ?? null;
      if (a === view.address) return working;
      view = fresh(a);
      chain = null;
      toldOver = 0;
      deps.changed();
      if (!a) return working;
      const k = kept(a);
      set({ linked: k.linked, pending: waiting(k), design: k.design ?? 'wood' });
      return run(() => open(a));
    },

    /** The player chooses to keep the room onchain: everything saved here is sent, in one transaction if it fits. */
    connect(): Promise<void> {
      const a = view.address;
      // a room that could not be read yet is read first (`retry`): it may be onchain already
      if (!a || view.status === 'syncing' || view.status === 'unavailable' || view.status === 'unread') return working;
      return run(async () => {
        const was = kept(a);
        if (!was.linked) keep(a, { ...was, linked: true, add: [...new Set([...deps.localSaved(a), ...was.add])] });
        const ok = await flush(a);
        // a first save that did not happen leaves the room where it was: in this browser
        if (!ok && !was.linked && still(a) && (!chain || chain.updatedAt === 0)) {
          keep(a, { ...kept(a), linked: false });
          if (view.status !== 'unavailable') set(chain ? { status: 'local', linked: false, pending: 0 } : { status: 'unread', linked: false, pending: 0, error: UNREAD });
        }
      });
    },

    /** Sends what is waiting; tries again after a failure. A room that could not be read is read again. */
    retry(): Promise<void> {
      const a = view.address;
      if (a && view.status === 'unread') {
        set({ status: 'syncing', error: undefined });
        return run(() => open(a));
      }
      if (!a || !view.linked) return working;
      return run(async () => void (await flush(a)));
    },

    /** Reads the room again, quietly: what another device did shows up here. Sends nothing. */
    refresh(): Promise<void> {
      const a = view.address;
      // a room that could not be read is asked for again, as quietly: an answer settles what it is
      if (a && view.status === 'unread') {
        return run(async () => {
          if (still(a) && view.status === 'unread') await open(a);
        });
      }
      if (!a || !view.linked || view.status !== 'synced' || view.busy) return working;
      return run(async () => {
        if (still(a) && view.status === 'synced' && (await read(a, true))) show(a);
      });
    },

    /** The player starred or unstarred fish here. */
    note(address: string, added: readonly string[], removed: readonly string[]): void {
      const a = address.toLowerCase();
      const k = kept(a);
      // a room that is this browser's only sends nothing; if it goes onchain one day, everything saved here goes
      if (!k.linked) return;
      const add = new Set(k.add);
      const remove = new Set(k.remove);
      for (const id of added) {
        remove.delete(id);
        add.add(id);
      }
      for (const id of removed) {
        add.delete(id);
        remove.add(id);
      }
      const next = { ...k, add: [...add], remove: [...remove] };
      keep(a, next);
      if (!still(a)) return;
      set({ pending: waiting(next) });
      if (view.status === 'synced' || view.status === 'error') queueFlush(a);
    },

    /** Publishes or unpublishes the room. Resolves to whether it was done. */
    async setPublished(published: boolean): Promise<boolean> {
      const a = view.address;
      if (!a || !view.linked || view.busy) return false;
      // what is published is the room onchain: what waits here goes first
      if (published && view.pending) {
        await run(async () => void (await flush(a)));
        if (!still(a) || view.status !== 'synced') return false;
      }
      return change({ do: 'publish', published }, published ? 'Publish Trophy Room' : 'Unpublish Trophy Room');
    },

    /**
     * Chooses a design the account has unlocked (`progress`: what the game says it discovered). While the room is
     * this browser's only, the choice is kept here and goes onchain with the room.
     */
    async setDesign(design: RoomDesign, progress: RoomProgress): Promise<boolean> {
      const a = view.address;
      if (!a || view.busy || !designsFor(progress).includes(design)) return false;
      if (!view.linked || view.status !== 'synced') {
        keep(a, { ...kept(a), design });
        set({ design, pending: view.linked ? waiting(kept(a)) : 0 });
        return true;
      }
      if (design === view.design) return true;
      return change({ do: 'design', design }, 'Change room design');
    },
  };
}

export type RoomSync = ReturnType<typeof createRoomSync>;
