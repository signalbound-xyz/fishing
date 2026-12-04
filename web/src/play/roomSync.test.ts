import { describe, expect, it } from 'vitest';
import { MAX_SAVED, type OnchainRoom, type RoomDesign } from '../game/room';
import { createRoomSync, type RoomCall, type SyncDeps } from './roomSync';

/**
 * The Trophy Rooms contract and the fish collection, as far as a room is concerned, in memory: the same rules as
 * contracts/src/TrophyRooms.sol (a fish is saved only by its holder, anything can be removed, removals first, a
 * room has a limit, one account never writes another's room).
 */
function chain() {
  const holder = new Map<string, string>();
  const rooms = new Map<string, { ids: string[]; published: boolean; design: RoomDesign; updatedAt: number }>();
  const net = { down: false, deployed: true };
  let clock = 1_800_000_000;
  const roomOf = (a: string) => {
    if (!rooms.has(a)) rooms.set(a, { ids: [], published: false, design: 'wood', updatedAt: 0 });
    return rooms.get(a)!;
  };
  return {
    net,
    /** The fish `a` holds from now on. */
    give: (a: string, ...ids: string[]): void => ids.forEach((id) => void holder.set(id, a)),
    /** The fish is sold: nobody holds it. */
    burn: (id: string): void => void holder.delete(id),
    onchain: (a: string): string[] => [...roomOf(a).ids].sort((x, y) => Number(x) - Number(y)),
    room: roomOf,
    async read(a: string): Promise<OnchainRoom | null> {
      if (net.down) throw new Error('rpc down');
      if (!net.deployed) return null;
      const r = roomOf(a);
      return { published: r.published, design: r.design, updatedAt: r.updatedAt, saved: [...r.ids], held: r.ids.filter((id) => holder.get(id) === a) };
    },
    /** A transaction of `sender`: all of its calls, or none. */
    send(sender: string, calls: RoomCall[]): void {
      const r = roomOf(sender);
      const next = { ...r, ids: [...r.ids] };
      for (const c of calls) {
        if (c.do === 'update') {
          next.ids = next.ids.filter((id) => !c.remove.includes(id));
          for (const id of c.add) {
            if (next.ids.includes(id) || holder.get(id) !== sender) continue;
            if (next.ids.length === MAX_SAVED) throw new Error('RoomFull');
            next.ids.push(id);
          }
        } else if (c.do === 'publish') next.published = c.published;
        else next.design = c.design;
      }
      next.updatedAt = ++clock;
      rooms.set(sender, next);
    },
  };
}

/** A browser: its own storage and its own list of stars, with the account's wallet in it. */
function browser(net: ReturnType<typeof chain>, me: string, stars: string[] = []) {
  const kv = new Map<string, string>();
  const saved = new Map<string, string[]>([[me, [...stars]]]);
  const told: string[] = [];
  const txs: RoomCall[][] = [];
  const queued: (() => void)[] = [];
  const wallet = { refuse: false, account: me };
  const deps: SyncDeps = {
    read: (a) => net.read(a),
    async write(a, calls) {
      if (wallet.refuse) throw new Error('you rejected the transaction');
      if (net.net.down) throw new Error('the network cannot be reached');
      // the wallet signs as the account it holds, whatever the page asks
      if (wallet.account !== a) throw new Error('The wallet changed');
      net.send(wallet.account, calls);
      txs.push(calls);
    },
    kv: { getItem: (k) => kv.get(k) ?? null, setItem: (k, v) => void kv.set(k, v) },
    localSaved: (a) => saved.get(a) ?? [],
    adopt: (a, ids) => void saved.set(a, ids),
    changed: () => undefined,
    later: (job) => void queued.push(job),
    tell: (text) => void told.push(text),
    scope: '20994:0xf1',
  };
  const sync = createRoomSync(deps);
  /** Stars or unstars here, as the game does: this browser's list first, then the note. */
  const star = (id: string, on = true): void => {
    const now = saved.get(me) ?? [];
    saved.set(me, on ? [...new Set([...now, id])] : now.filter((x) => x !== id));
    sync.note(me, on ? [id] : [], on ? [] : [id]);
  };
  /** Lets the burst timer fire and waits for what it started. */
  const settle = async (): Promise<void> => {
    while (queued.length) {
      queued.shift()!();
      await sync.watch(me);
    }
  };
  return { sync, me, saved: () => [...(saved.get(me) ?? [])].sort((a, b) => Number(a) - Number(b)), star, settle, told, txs, wallet, kv, queued };
}

const A = '0x00000000000000000000000000000000000000a1';
const B = '0x00000000000000000000000000000000000000b2';

describe('keeping a Trophy Room onchain', () => {
  it('sends nothing until the player chooses to keep the room onchain', async () => {
    const net = chain();
    net.give(A, '1', '2');
    const b = browser(net, A, ['1']);
    await b.sync.watch(A);
    expect(b.sync.view()).toMatchObject({ status: 'local', linked: false, pending: 0 });
    b.star('2');
    await b.settle();
    expect(b.txs).toEqual([]);
    expect(net.onchain(A)).toEqual([]);
    expect(b.saved()).toEqual(['1', '2']);
  });

  it('moves this browser’s stars onchain in one transaction when the player asks', async () => {
    const net = chain();
    net.give(A, '1', '2', '3');
    const b = browser(net, A, ['1', '3']);
    await b.sync.watch(A);
    await b.sync.connect();
    expect(b.txs).toEqual([[{ do: 'update', add: ['1', '3'], remove: [] }]]);
    expect(net.onchain(A)).toEqual(['1', '3']);
    expect(b.sync.view()).toMatchObject({ status: 'synced', linked: true, pending: 0, published: false });
    expect(b.saved()).toEqual(['1', '3']);
  });

  it('gives a second device the account’s room without asking, and sends nothing from it unasked', async () => {
    const net = chain();
    net.give(A, '1', '2', '3');
    const phone = browser(net, A, ['3']);
    await phone.sync.watch(A);
    await phone.sync.connect();
    // the laptop starred other fish long ago, in its own storage
    const laptop = browser(net, A, ['1', '2']);
    await laptop.sync.watch(A);
    expect(laptop.txs).toEqual([]);
    expect(laptop.sync.view()).toMatchObject({ status: 'synced', linked: true, pending: 2 });
    // it shows the account's fish and its own, which are still to be sent
    expect(laptop.saved()).toEqual(['1', '2', '3']);
    expect(net.onchain(A)).toEqual(['3']);
    // the player sends them
    await laptop.sync.retry();
    expect(laptop.txs).toEqual([[{ do: 'update', add: ['1', '2'], remove: [] }]]);
    expect(net.onchain(A)).toEqual(['1', '2', '3']);
    expect(laptop.sync.view().pending).toBe(0);
    // and the phone has them the next time it looks
    await phone.sync.refresh();
    expect(phone.saved()).toEqual(['1', '2', '3']);
  });

  it('sends a star given later as a transaction, a burst of them as one', async () => {
    const net = chain();
    net.give(A, '1', '2', '3', '4');
    const b = browser(net, A, ['1']);
    await b.sync.watch(A);
    await b.sync.connect();
    b.star('2');
    b.star('3');
    b.star('1', false);
    expect(b.sync.view().pending).toBe(3);
    expect(b.queued.length).toBe(1);
    await b.settle();
    expect(b.txs[1]).toEqual([{ do: 'update', add: ['2', '3'], remove: ['1'] }]);
    expect(net.onchain(A)).toEqual(['2', '3']);
    expect(b.sync.view()).toMatchObject({ status: 'synced', pending: 0 });
    // a star given and taken back before it was sent is no transaction at all
    b.star('4');
    b.star('4', false);
    await b.settle();
    expect(b.txs.length).toBe(2);
  });

  it('keeps what both devices did when they change the room at once', async () => {
    const net = chain();
    net.give(A, '1', '2', '3', '4');
    const phone = browser(net, A, ['1', '2']);
    await phone.sync.watch(A);
    await phone.sync.connect();
    const laptop = browser(net, A);
    await laptop.sync.watch(A);
    expect(laptop.saved()).toEqual(['1', '2']);
    // both act on the room they see, neither knows of the other
    phone.star('3');
    laptop.star('4');
    laptop.star('1', false);
    await phone.settle();
    await laptop.settle();
    expect(net.onchain(A)).toEqual(['2', '3', '4']);
    expect(laptop.saved()).toEqual(['2', '3', '4']);
    await phone.sync.refresh();
    expect(phone.saved()).toEqual(['2', '3', '4']);
  });

  it('loses nothing when the player refuses the transaction, and sends it when they try again', async () => {
    const net = chain();
    net.give(A, '1', '2');
    const b = browser(net, A, ['1']);
    await b.sync.watch(A);
    await b.sync.connect();
    b.wallet.refuse = true;
    b.star('2');
    await b.settle();
    expect(b.sync.view().status).toBe('error');
    expect(b.sync.view().error).toContain('you rejected the transaction');
    expect(b.sync.view().pending).toBe(1);
    // still starred here, not onchain
    expect(b.saved()).toEqual(['1', '2']);
    expect(net.onchain(A)).toEqual(['1']);
    b.wallet.refuse = false;
    await b.sync.retry();
    expect(net.onchain(A)).toEqual(['1', '2']);
    expect(b.sync.view()).toMatchObject({ status: 'synced', pending: 0 });
  });

  it('keeps a change made before the page was closed, and offers it again without sending it', async () => {
    const net = chain();
    net.give(A, '1', '2');
    const b = browser(net, A, ['1']);
    await b.sync.watch(A);
    await b.sync.connect();
    b.star('2');
    // the page is closed before the burst timer fires; the same browser opens again
    const again = browser(net, A, b.saved());
    for (const [k, v] of b.kv) again.kv.set(k, v);
    await again.sync.watch(A);
    expect(again.txs).toEqual([]);
    expect(again.sync.view()).toMatchObject({ status: 'synced', pending: 1 });
    expect(again.saved()).toEqual(['1', '2']);
    await again.sync.retry();
    expect(net.onchain(A)).toEqual(['1', '2']);
  });

  it('leaves the room in this browser when the first save is refused', async () => {
    const net = chain();
    net.give(A, '1');
    const b = browser(net, A, ['1']);
    await b.sync.watch(A);
    b.wallet.refuse = true;
    await b.sync.connect();
    expect(b.sync.view()).toMatchObject({ status: 'local', linked: false });
    expect(b.saved()).toEqual(['1']);
    expect(net.onchain(A)).toEqual([]);
    // and a later star is not sent behind the player's back
    b.star('1', false);
    await b.settle();
    expect(b.txs).toEqual([]);
  });

  it('does not empty this browser’s room when the chain cannot be read', async () => {
    const net = chain();
    net.give(A, '1', '2');
    const b = browser(net, A, ['1']);
    await b.sync.watch(A);
    await b.sync.connect();
    const again = browser(net, A, ['1']);
    for (const [k, v] of b.kv) again.kv.set(k, v);
    net.net.down = true;
    await again.sync.watch(A);
    expect(again.sync.view().status).toBe('error');
    expect(again.saved()).toEqual(['1']);
  });

  it('does not take a chain that cannot be read for an account without a room', async () => {
    const net = chain();
    net.give(A, '1', '2');
    // the account keeps its room onchain from another device
    const first = browser(net, A, ['1']);
    await first.sync.watch(A);
    await first.sync.connect();
    // a new device, and the chain does not answer: nothing is known, and the page must not say "this browser only"
    net.net.down = true;
    const fresh = browser(net, A, ['2']);
    await fresh.sync.watch(A);
    expect(fresh.sync.view()).toMatchObject({ status: 'unread', linked: false });
    expect(fresh.sync.view().error).toMatch(/not known yet/);
    expect(fresh.saved()).toEqual(['2']);
    // a room that was not read is not put onchain over whatever is there
    await fresh.sync.connect();
    expect(fresh.txs).toEqual([]);
    expect(fresh.sync.view().status).toBe('unread');
    // a quiet look that fails changes nothing
    await fresh.sync.refresh();
    expect(fresh.sync.view().status).toBe('unread');
    // the chain answers: the account's room is here, with this browser's own star waiting on top of it
    net.net.down = false;
    await fresh.sync.retry();
    expect(fresh.sync.view()).toMatchObject({ status: 'synced', linked: true, pending: 1, error: undefined });
    expect(fresh.saved()).toEqual(['1', '2']);
    expect(fresh.txs).toEqual([]);
  });

  it('is this browser’s room once a chain that did not answer says the account has none', async () => {
    const net = chain();
    net.give(A, '1');
    net.net.down = true;
    const b = browser(net, A, ['1']);
    await b.sync.watch(A);
    expect(b.sync.view().status).toBe('unread');
    net.net.down = false;
    // the next quiet look settles it, with nothing sent
    await b.sync.refresh();
    expect(b.sync.view()).toMatchObject({ status: 'local', linked: false, error: undefined });
    expect(b.saved()).toEqual(['1']);
    expect(b.txs).toEqual([]);
  });

  it('is this browser’s room, as before, on a network without the contract', async () => {
    const net = chain();
    net.net.deployed = false;
    net.give(A, '1');
    const b = browser(net, A, ['1']);
    await b.sync.watch(A);
    expect(b.sync.view().status).toBe('unavailable');
    await b.sync.connect();
    expect(b.txs).toEqual([]);
    expect(await b.sync.setPublished(true)).toBe(false);
    expect(b.saved()).toEqual(['1']);
  });

  it('lets a fish the account no longer holds go, and clears it out of the list with the next change', async () => {
    const net = chain();
    net.give(A, '1', '2', '3');
    const b = browser(net, A, ['1', '2']);
    await b.sync.watch(A);
    await b.sync.connect();
    net.burn('2');
    await b.sync.refresh();
    // the sold fish is not shown, though the contract still lists it
    expect(b.saved()).toEqual(['1']);
    expect(net.onchain(A)).toEqual(['1', '2']);
    b.star('3');
    await b.settle();
    expect(b.txs[1]).toEqual([{ do: 'update', add: ['3'], remove: ['2'] }]);
    expect(net.onchain(A)).toEqual(['1', '3']);
  });

  it('says so when a star was for a fish that left the account before it was sent', async () => {
    const net = chain();
    net.give(A, '1', '2');
    const b = browser(net, A, ['1']);
    await b.sync.watch(A);
    await b.sync.connect();
    b.star('2');
    net.burn('2');
    await b.settle();
    expect(net.onchain(A)).toEqual(['1']);
    expect(b.saved()).toEqual(['1']);
    expect(b.told.join(' ')).toContain('no longer in this account');
    expect(b.sync.view().pending).toBe(0);
  });

  it('does not write one account’s room with another’s wallet when the wallet is switched', async () => {
    const net = chain();
    net.give(A, '1', '2');
    net.give(B, '7');
    const b = browser(net, A, ['1']);
    await b.sync.watch(A);
    await b.sync.connect();
    b.star('2');
    // the wallet is switched before the burst timer fires
    b.wallet.account = B;
    await b.sync.watch(B);
    while (b.queued.length) b.queued.shift()!();
    await b.sync.watch(B);
    expect(net.onchain(A)).toEqual(['1']);
    expect(net.onchain(B)).toEqual([]);
    expect(b.sync.view()).toMatchObject({ address: B, status: 'local' });
  });

  it('sends a large room in several transactions and stops at the room’s limit', async () => {
    const net = chain();
    const ids = Array.from({ length: MAX_SAVED + 5 }, (_, i) => String(i + 1));
    net.give(A, ...ids);
    const b = browser(net, A, ids);
    await b.sync.watch(A);
    await b.sync.connect();
    expect(b.txs.length).toBe(Math.ceil(MAX_SAVED / 100));
    expect(net.onchain(A).length).toBe(MAX_SAVED);
    expect(b.told.join(' ')).toContain(`keeps ${MAX_SAVED} fish`);
    // the five that do not fit are not dropped: they stay starred here, and are counted as not onchain
    expect(b.saved().length).toBe(MAX_SAVED + 5);
    expect(b.sync.view()).toMatchObject({ status: 'synced', pending: 5, over: 5, onchain: MAX_SAVED });
  });

  it('gives a star that did not fit the place of a trophy that is removed, and says it once', async () => {
    const net = chain();
    const ids = Array.from({ length: MAX_SAVED + 2 }, (_, i) => String(i + 1));
    net.give(A, ...ids);
    const b = browser(net, A, ids);
    await b.sync.watch(A);
    await b.sync.connect();
    expect(b.sync.view()).toMatchObject({ over: 2, onchain: MAX_SAVED });
    const said = b.told.length;
    const waiting = ids.filter((id) => !net.onchain(A).includes(id));
    expect(waiting.length).toBe(2);
    // one trophy leaves the room: one of the two takes its place, in the same transaction
    const sent = b.txs.length;
    b.star('1', false);
    await b.settle();
    expect(b.txs.length).toBe(sent + 1);
    expect(net.onchain(A)).not.toContain('1');
    expect(net.onchain(A).length).toBe(MAX_SAVED);
    expect(net.onchain(A)).toContain(waiting[0]);
    expect(b.sync.view()).toMatchObject({ status: 'synced', over: 1, pending: 1 });
    expect(b.saved().length).toBe(MAX_SAVED + 1);
    // the count changed, so it is said again; a look that changes nothing says nothing
    expect(b.told.length).toBe(said + 1);
    await b.sync.refresh();
    await b.sync.retry();
    expect(b.told.length).toBe(said + 1);
    expect(b.txs.length).toBe(sent + 1);
    // the star that does not fit can be taken back: nothing is sent for it
    b.star(waiting[1], false);
    await b.settle();
    expect(b.txs.length).toBe(sent + 1);
    expect(b.sync.view()).toMatchObject({ status: 'synced', over: 0, pending: 0 });
    expect(b.saved().length).toBe(MAX_SAVED);
  });

  it('does not publish a star that does not fit as if it were onchain', async () => {
    const net = chain();
    const ids = Array.from({ length: MAX_SAVED + 1 }, (_, i) => String(i + 1));
    net.give(A, ...ids);
    const b = browser(net, A, ids);
    await b.sync.watch(A);
    await b.sync.connect();
    expect(await b.sync.setPublished(true)).toBe(true);
    expect(net.room(A).published).toBe(true);
    expect(net.onchain(A).length).toBe(MAX_SAVED);
    expect(b.sync.view()).toMatchObject({ published: true, over: 1, onchain: MAX_SAVED });
  });

  it('publishes and unpublishes with a transaction of the account, what was waiting first', async () => {
    const net = chain();
    net.give(A, '1', '2');
    const b = browser(net, A, ['1']);
    await b.sync.watch(A);
    // a room that is this browser's only cannot be published
    expect(await b.sync.setPublished(true)).toBe(false);
    await b.sync.connect();
    b.star('2');
    expect(await b.sync.setPublished(true)).toBe(true);
    expect(b.txs.slice(1)).toEqual([[{ do: 'update', add: ['2'], remove: [] }], [{ do: 'publish', published: true }]]);
    expect(net.room(A).published).toBe(true);
    expect(b.sync.view().published).toBe(true);
    b.wallet.refuse = true;
    expect(await b.sync.setPublished(false)).toBe(false);
    expect(b.sync.view().published).toBe(true);
    expect(b.told.join(' ')).toContain('Nothing was changed');
    b.wallet.refuse = false;
    expect(await b.sync.setPublished(false)).toBe(true);
    expect(net.room(A).published).toBe(false);
  });

  it('takes a design only if the account has unlocked it, and onchain with the room', async () => {
    const net = chain();
    net.give(A, '1');
    const b = browser(net, A, ['1']);
    await b.sync.watch(A);
    expect(await b.sync.setDesign('legend', { species: 12, legends: 0 })).toBe(false);
    // chosen while the room is local: kept here
    expect(await b.sync.setDesign('master', { species: 12, legends: 0 })).toBe(true);
    expect(b.sync.view().design).toBe('master');
    expect(b.txs).toEqual([]);
    // and it goes with the room, in the same transaction
    await b.sync.connect();
    expect(b.txs).toEqual([[{ do: 'update', add: ['1'], remove: [] }, { do: 'design', design: 'master' }]]);
    expect(net.room(A).design).toBe('master');
    // once onchain a change of design is a transaction of its own
    expect(await b.sync.setDesign('legend', { species: 20, legends: 1 })).toBe(true);
    expect(net.room(A).design).toBe('legend');
    expect(b.sync.view().design).toBe('legend');
    expect(await b.sync.setDesign('legend', { species: 20, legends: 1 })).toBe(true);
    expect(b.txs.length).toBe(2);
  });
});
