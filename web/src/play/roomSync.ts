/**
 * The Trophy Room, kept for the account and not only for this browser.
 *
 * The stars a player gives their fish live in this browser (play/prefs.ts). That is still where the game reads
 * them, at once and offline. What this adds is the account's own copy at the Trophy Room service (server/room.ts):
 * the same stars on every device, and a room the player may publish.
 *
 * **Nothing is asked of the player unasked.** Keeping the room for the account needs proof that the page speaks
 * for the account: one signature of a sign-in message (not a transaction), which the player starts with a button.
 * After that a session cookie carries it for a month.
 *
 * **Nothing is lost.** A change is told to the service as what was done ("saved these, removed those"), and this
 * browser's list is replaced only by an answer the service really gave. The first time a browser syncs it sends
 * every star it has, so what was saved here before joins what the account already keeps elsewhere. Changes made
 * while the service cannot be reached wait in this browser and are sent again.
 */
import { MAX_BATCH, applyOps, designsFor, isDesign, type RoomDesign, type RoomProgress } from '../game/room';
import type { KV } from './prefs';

export type SyncStatus =
  /** The service is not there (not switched on, or a host without it): the room is this browser's, as before. */
  | 'unavailable'
  /** Not signed in to the service: the room is this browser's until the player asks to sync. */
  | 'local'
  | 'signing'
  | 'syncing'
  | 'synced'
  /** The last attempt failed: nothing was lost, and it will be tried again. */
  | 'error';

export interface RoomView {
  address: string | null;
  status: SyncStatus;
  /** Has this browser ever synced this account? */
  linked: boolean;
  /** Changes made here that the service has not confirmed yet. */
  pending: number;
  error?: string;
  published: boolean;
  design: RoomDesign;
  /** The designs the service says the account may wear; null before it said. */
  unlocked: RoomDesign[] | null;
  shareUrl?: string;
  /** A request of the player is on its way. */
  busy: boolean;
}

export interface ServerRoom {
  saved: string[];
  published: boolean;
  design: RoomDesign;
  unlocked: RoomDesign[] | null;
  rejected?: string[];
}

export type ApiAnswer<T> = { ok: true; data: T } | { ok: false; status: number; code: string; message: string };

export interface SyncDeps {
  /** One POST to the service. Never throws: a request that did not get through is `status: 0`. */
  api<T>(body: Record<string, unknown>): Promise<ApiAnswer<T>>;
  /** The account's signature of a message; rejects when the player says no. */
  sign(message: string): Promise<string>;
  kv: KV | null;
  /** This browser's saved fish for the account. */
  localSaved(address: string): string[];
  /** Replaces this browser's saved fish with the account's. */
  adopt(address: string, saved: string[]): void;
  /** Something a view shows has changed. */
  changed(): void;
  /** Runs `job` a little later (a burst of stars is one request). */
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
  /** The design chosen while the room was this browser's only. */
  design?: RoomDesign;
}

type RoomAnswer = { room: ServerRoom; shareUrl?: string };

const gone = (a: ApiAnswer<unknown>): boolean => !a.ok && (a.code === 'not_configured' || a.status === 404 || a.status === 405);
const signedOut = (a: ApiAnswer<unknown>): boolean => !a.ok && a.status === 401;
const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : []);

export function createRoomSync(deps: SyncDeps) {
  const fresh = (address: string | null): RoomView => ({ address, status: 'local', linked: false, pending: 0, published: false, design: 'wood', unlocked: null, busy: false });
  let view: RoomView = fresh(null);
  /** One conversation with the service at a time. */
  let talking: Promise<void> = Promise.resolve();
  let flushQueued = false;

  const key = (address: string): string => `onchain-fishing:room-sync:${deps.scope}:${address.toLowerCase()}`;
  function kept(address: string): Kept {
    try {
      const o = JSON.parse(deps.kv?.getItem(key(address)) ?? 'null') as Partial<Kept> | null;
      if (o && typeof o === 'object') return { linked: o.linked === true, add: strings(o.add), remove: strings(o.remove), ...(isDesign(o.design) ? { design: o.design } : {}) };
    } catch {
      // unreadable: as if this browser had never synced
    }
    return { linked: false, add: [], remove: [] };
  }
  function keep(address: string, k: Kept): void {
    try {
      deps.kv?.setItem(key(address), JSON.stringify(k));
    } catch {
      // not stored: the changes are still sent while the page is open, and the next visit starts from the service's list
    }
  }

  function set(patch: Partial<RoomView>): void {
    view = { ...view, ...patch };
    deps.changed();
  }
  /** Still the account this conversation was started for? A wallet switched meanwhile must not get its answer. */
  const still = (address: string): boolean => view.address === address;

  function fromServer(address: string, a: RoomAnswer): void {
    if (!still(address)) return;
    set({ published: a.room.published, design: a.room.design, unlocked: a.room.unlocked ?? view.unlocked, shareUrl: a.shareUrl });
  }

  function failed(address: string, a: ApiAnswer<unknown> & { ok: false }): void {
    if (!still(address)) return;
    if (gone(a)) set({ status: 'unavailable', error: undefined });
    else if (signedOut(a)) set({ status: 'local', error: view.linked ? 'Your Trophy Room session has ended. Sign in again to keep it in sync.' : undefined });
    else set({ status: 'error', error: a.status === 0 ? 'Trophy Rooms cannot be reached. Your changes are kept in this browser and will be sent again.' : a.message });
  }

  /** Sends what this browser did and takes the account's list back. */
  async function flush(address: string): Promise<void> {
    if (!still(address)) return;
    const before = kept(address);
    // the first sync of a browser sends every star it has: nothing saved here before is left behind
    const add = before.linked ? before.add : [...new Set([...deps.localSaved(address), ...before.add])];
    const remove = before.remove;
    set({ status: 'syncing', error: undefined });
    let last: RoomAnswer | null = null;
    const rejected: string[] = [];
    // a large room goes over in several requests
    for (let i = 0; i === 0 || i < Math.max(add.length, remove.length); i += MAX_BATCH) {
      const a = await deps.api<RoomAnswer>({ op: 'sync', address, add: add.slice(i, i + MAX_BATCH), remove: remove.slice(i, i + MAX_BATCH) });
      if (!a.ok) return failed(address, a);
      last = a.data;
      rejected.push(...(a.data.room.rejected ?? []));
    }
    if (!last || !still(address)) return;
    // what was done here while the requests were out is still to be sent, and stays on top of the account's list
    const sentAdd = new Set(add);
    const sentRemove = new Set(remove);
    const now = kept(address);
    const next: Kept = { ...now, linked: true, add: now.add.filter((id) => !sentAdd.has(id)), remove: now.remove.filter((id) => !sentRemove.has(id)) };
    keep(address, next);
    deps.adopt(address, applyOps(last.room.saved, next.add, next.remove));
    set({ status: 'synced', linked: true, pending: next.add.length + next.remove.length, error: undefined });
    fromServer(address, last);
    if (rejected.length) deps.tell(`${rejected.length === 1 ? 'A saved fish is' : `${rejected.length} saved fish are`} no longer in this account and left the Trophy Room.`, 'info');
    // the design chosen before the room was the account's goes with it, once
    if (next.design && next.design !== last.room.design && (last.room.unlocked ?? []).includes(next.design)) {
      const d = await deps.api<RoomAnswer>({ op: 'settings', address, design: next.design });
      if (d.ok) fromServer(address, d.data);
    }
    if (next.design) keep(address, { ...kept(address), design: undefined });
    if (next.add.length || next.remove.length) queueFlush(address);
  }

  function queueFlush(address: string): void {
    if (flushQueued) return;
    flushQueued = true;
    deps.later(() => {
      flushQueued = false;
      talking = talking.then(() => flush(address));
    }, 700);
  }

  const run = (job: () => Promise<void>): Promise<void> => (talking = talking.then(job, job));

  return {
    view: (): RoomView => view,

    /**
     * The account whose keepnet is on screen (null: nobody). Asks the service whether this browser is still signed
     * in to that account's room, and syncs if it is. It never asks the player for anything.
     */
    watch(address: string | null): Promise<void> {
      const a = address?.toLowerCase() ?? null;
      if (a === view.address) return talking;
      view = fresh(a);
      deps.changed();
      if (!a) return talking;
      const k = kept(a);
      set({ linked: k.linked, pending: k.add.length + k.remove.length, design: k.design ?? 'wood' });
      return run(async () => {
        const res = await deps.api<RoomAnswer>({ op: 'state', address: a });
        if (!still(a)) return;
        if (!res.ok) {
          // a browser that never synced has nothing to retry: it is simply local
          if (!gone(res) && !signedOut(res) && !k.linked) return set({ status: 'local' });
          return failed(a, res);
        }
        fromServer(a, res.data);
        await flush(a);
      });
    },

    /** The player asks to keep the room for the account: one signature, then the first sync. */
    connect(): Promise<void> {
      const a = view.address;
      if (!a || view.status === 'signing' || view.status === 'syncing') return talking;
      return run(async () => {
        set({ status: 'signing', error: undefined });
        const ch = await deps.api<{ nonce: string; message: string }>({ op: 'challenge', address: a });
        if (!ch.ok) return failed(a, ch);
        // sign only what names this account: the widget shows the text, this is the page's own check
        if (!ch.data.message.toLowerCase().includes(a)) return set({ status: 'local', error: 'The sign-in message was not made for this account.' });
        let signature: string;
        try {
          signature = await deps.sign(ch.data.message);
        } catch {
          if (still(a)) set({ status: 'local', error: undefined });
          return;
        }
        const res = await deps.api<RoomAnswer>({ op: 'login', address: a, nonce: ch.data.nonce, signature });
        if (!still(a)) return;
        if (!res.ok) return set({ status: 'local', error: res.status === 0 ? 'Trophy Rooms cannot be reached. Try again.' : res.message });
        fromServer(a, res.data);
        await flush(a);
      });
    },

    /** Tries again after a failure. */
    retry(): Promise<void> {
      const a = view.address;
      if (!a) return talking;
      return run(() => flush(a));
    },

    /** The player starred or unstarred fish here. */
    note(address: string, added: readonly string[], removed: readonly string[]): void {
      const a = address.toLowerCase();
      const k = kept(a);
      // a browser that never synced sends everything it has when it first does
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
      keep(a, { ...k, add: [...add], remove: [...remove] });
      if (!still(a)) return;
      set({ pending: add.size + remove.size });
      if (view.status === 'synced' || view.status === 'error') queueFlush(a);
    },

    /** Publishes or unpublishes the room. Resolves to whether it was done. */
    async setPublished(published: boolean): Promise<boolean> {
      const a = view.address;
      if (!a || view.status !== 'synced' || view.busy) return false;
      set({ busy: true });
      const res = await deps.api<RoomAnswer>({ op: 'settings', address: a, published });
      if (still(a)) set({ busy: false });
      if (!res.ok) {
        if (signedOut(res)) failed(a, res);
        deps.tell(res.status === 0 ? 'Trophy Rooms cannot be reached. Nothing was changed.' : res.message, 'err');
        return false;
      }
      fromServer(a, res.data);
      return true;
    },

    /**
     * Chooses a design. While the room is this browser's only, the choice is kept here (`local` says what the save
     * has unlocked); once it is the account's, the service decides, by what the chain says.
     */
    async setDesign(design: RoomDesign, local: RoomProgress): Promise<boolean> {
      const a = view.address;
      if (!a || view.busy) return false;
      if (view.status !== 'synced') {
        if (!designsFor(local).includes(design)) return false;
        keep(a, { ...kept(a), design });
        set({ design });
        return true;
      }
      set({ busy: true });
      const res = await deps.api<RoomAnswer>({ op: 'settings', address: a, design });
      if (still(a)) set({ busy: false });
      if (!res.ok) {
        if (signedOut(res)) failed(a, res);
        deps.tell(res.status === 0 ? 'Trophy Rooms cannot be reached. Nothing was changed.' : res.message, 'err');
        return false;
      }
      fromServer(a, res.data);
      return true;
    },

    /** The player signed out of the game: the room's session goes with it. */
    signOut(): void {
      void deps.api({ op: 'logout' });
    },
  };
}

export type RoomSync = ReturnType<typeof createRoomSync>;
