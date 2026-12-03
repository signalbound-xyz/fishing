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
 */
import { MAX_BATCH, MAX_SAVED, applyOps, designsFor, isDesign, type OnchainRoom, type RoomDesign, type RoomProgress } from '../game/room';
import type { KV } from './prefs';

export type SyncStatus =
  /** There is no Trophy Rooms contract on this network: the room is this browser's, as before. */
  | 'unavailable'
  /** The player has not chosen to keep the room onchain: it is this browser's. */
  | 'local'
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
  /** Changes made here that are not onchain yet. */
  pending: number;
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
/** How long a star waits for the next one before it is sent. */
const BURST_MS = 1_200;

export function createRoomSync(deps: SyncDeps) {
  const fresh = (address: string | null): RoomView => ({ address, status: 'local', linked: false, pending: 0, published: false, design: 'wood', busy: false });
  let view: RoomView = fresh(null);
  /** The room of the account on screen, as the chain last answered. */
  let chain: OnchainRoom | null = null;
  /** One conversation with the chain at a time. */
  let working: Promise<void> = Promise.resolve();
  let flushQueued = false;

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
    deps.adopt(address, applyOps(chain.held, k.add, k.remove));
    set({ status: 'synced', linked: true, pending: waiting(k), published: chain.published, design: k.design ?? chain.design, error: undefined });
  }

  /** Sends what this browser did and takes the chain's list back. Resolves to whether the room is in step. */
  async function flush(address: string): Promise<boolean> {
    if (!still(address)) return false;
    set({ status: 'syncing', error: undefined });
    if (!(await read(address)) || !chain) return false;
    const before = kept(address);
    const on = new Set(chain.saved);
    const held = new Set(chain.held);
    const wanted = before.add.filter((id) => !on.has(id));
    const unwanted = before.remove.filter((id) => on.has(id));
    const design = before.design && before.design !== chain.design ? before.design : undefined;
    const settle = (): void => {
      const now = kept(address);
      const sentAdd = new Set(before.add);
      const sentRemove = new Set(before.remove);
      keep(address, { linked: true, add: now.add.filter((id) => !sentAdd.has(id)), remove: now.remove.filter((id) => !sentRemove.has(id)), ...(now.design && now.design !== before.design ? { design: now.design } : {}) });
    };
    if (!wanted.length && !unwanted.length && !design) {
      settle();
      show(address);
      return true;
    }
    // fish that left the account still take a place in the list: they go out with whatever is sent
    const stale = chain.saved.filter((id) => !held.has(id));
    const remove = [...new Set([...unwanted, ...stale])];
    const room = Math.max(0, MAX_SAVED - (chain.saved.length - remove.length));
    const add = wanted.slice(0, room);
    const over = wanted.length - add.length;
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
    if (over) deps.tell(`A Trophy Room keeps ${MAX_SAVED} fish. ${over === 1 ? 'One fish was' : `${over} fish were`} not added: remove some first.`, 'info');
    if (waiting(kept(address))) queueFlush(address);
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
      deps.changed();
      if (!a) return working;
      const k = kept(a);
      set({ linked: k.linked, pending: waiting(k), design: k.design ?? 'wood' });
      return run(async () => {
        if (!(await read(a)) || !chain) {
          // a browser that never kept a room onchain has nothing to retry: it is simply local
          if (still(a) && view.status === 'error' && !k.linked) set({ status: 'local', error: undefined });
          return;
        }
        if (!k.linked) {
          if (chain.updatedAt === 0) return set({ status: 'local' });
          // the account keeps its room onchain already (another device did it): what only this browser has waits here
          const on = new Set(chain.saved);
          keep(a, { linked: true, add: deps.localSaved(a).filter((id) => !on.has(id)), remove: [] });
        }
        show(a);
      });
    },

    /** The player chooses to keep the room onchain: everything saved here is sent, in one transaction if it fits. */
    connect(): Promise<void> {
      const a = view.address;
      if (!a || view.status === 'syncing' || view.status === 'unavailable') return working;
      return run(async () => {
        const was = kept(a);
        if (!was.linked) keep(a, { ...was, linked: true, add: [...new Set([...deps.localSaved(a), ...was.add])] });
        const ok = await flush(a);
        // a first save that did not happen leaves the room where it was: in this browser
        if (!ok && !was.linked && still(a) && (!chain || chain.updatedAt === 0)) {
          keep(a, { ...kept(a), linked: false });
          if (view.status !== 'unavailable') set({ status: 'local', linked: false, pending: 0 });
        }
      });
    },

    /** Sends what is waiting; tries again after a failure. */
    retry(): Promise<void> {
      const a = view.address;
      if (!a || !view.linked) return working;
      return run(async () => void (await flush(a)));
    },

    /** Reads the room again, quietly: what another device did shows up here. Sends nothing. */
    refresh(): Promise<void> {
      const a = view.address;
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
