import { describe, expect, it } from 'vitest';
import { verifyMessage } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import type { RoomFish } from '../game/room';
import type { RoomChain, RoomService } from '../server/room';
import { createRoomHandler, type RoomSetup } from '../server/roomHttp';
import { memoryStore } from '../server/roomStore';
import { createRoomSync, type ApiAnswer, type SyncDeps } from './roomSync';

const ORIGIN = 'https://fishing.example';
const fish = (id: number): RoomFish => ({ id: String(id), speciesId: id % 30, weight: 400 + id, quality: 2, locationId: 0, caughtAt: 1_700_000_000 + id, value: 3 });

/** The real service (rules, HTTP, cookies) over a store and a chain in memory. */
function server() {
  const held = new Map<string, RoomFish[]>();
  const progress = new Map<string, { species: number; legends: number }>();
  const net = { down: false, configured: true };
  const chain: RoomChain = {
    chainId: 20994,
    collection: '0x00000000000000000000000000000000000000f1',
    keepnet: async (o) => held.get(o) ?? [],
    progress: async (o) => ({ ...(progress.get(o) ?? { species: 0, legends: 0 }), best: null, bests: {} }),
    verify: (address, message, signature) => verifyMessage({ address, message, signature }),
  };
  const service: RoomService = { store: memoryStore(), chain, secret: 'a-test-secret-that-is-long-enough-000', now: () => Date.now(), sessionSeconds: 3_600, challengeSeconds: 300 };
  const conf: RoomSetup = { service, allowOrigins: [], sharePages: true };
  const handler = createRoomHandler(() => (net.configured ? conf : null), { perClient: 10_000, signIns: 10_000 });
  return { held, progress, net, handler, service };
}

/** A browser: its own storage, its own cookies, its own list of stars, talking to the server. */
function browser(srv: ReturnType<typeof server>, acc: ReturnType<typeof privateKeyToAccount>, stars: string[] = []) {
  const kv = new Map<string, string>();
  const jar = { cookie: '' };
  const saved = new Map<string, string[]>([[acc.address.toLowerCase(), [...stars]]]);
  const told: string[] = [];
  const sent: Record<string, unknown>[] = [];
  const queued: (() => void)[] = [];
  const will = { refuse: false };
  const deps: SyncDeps = {
    async api<T>(body: Record<string, unknown>): Promise<ApiAnswer<T>> {
      sent.push(body);
      if (srv.net.down) return { ok: false, status: 0, code: 'offline', message: 'offline' };
      const res = await srv.handler(new Request(`${ORIGIN}/api/room`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-trophy-room': '1', cookie: jar.cookie }, body: JSON.stringify(body) }));
      const set = res.headers.get('set-cookie');
      if (set) jar.cookie = set.split(';')[0];
      const data = (await res.json()) as { error?: { code: string; message: string } };
      return res.ok ? { ok: true, data: data as T } : { ok: false, status: res.status, code: data.error?.code ?? 'failed', message: data.error?.message ?? 'failed' };
    },
    sign: (message) => (will.refuse ? Promise.reject(new Error('rejected')) : acc.signMessage({ message })),
    kv: { getItem: (k) => kv.get(k) ?? null, setItem: (k, v) => void kv.set(k, v) },
    localSaved: (a) => saved.get(a) ?? [],
    adopt: (a, ids) => void saved.set(a, ids),
    changed: () => undefined,
    later: (job) => void queued.push(job),
    tell: (text) => void told.push(text),
    scope: '20994:0xf1',
  };
  const sync = createRoomSync(deps);
  const me = acc.address.toLowerCase();
  /** Stars or unstars here, as the game does: this browser's list first, then the note. */
  const star = (id: string, on = true): void => {
    const now = saved.get(me) ?? [];
    saved.set(me, on ? [...new Set([...now, id])] : now.filter((x) => x !== id));
    sync.note(me, on ? [id] : [], on ? [] : [id]);
  };
  /** Lets the queued requests go out and waits for them. */
  const settle = async (): Promise<void> => {
    while (queued.length) queued.shift()!();
    await sync.retry().catch(() => undefined);
  };
  return { sync, me, saved: () => [...(saved.get(me) ?? [])].sort((a, b) => Number(a) - Number(b)), star, settle, told, sent, jar, will, kv };
}

const account = () => privateKeyToAccount(generatePrivateKey());

describe('keeping a Trophy Room for the account', () => {
  it('asks the player for nothing until they ask to sync', async () => {
    const srv = server();
    const acc = account();
    srv.held.set(acc.address.toLowerCase(), [fish(1)]);
    const b = browser(srv, acc, ['1']);
    await b.sync.watch(b.me);
    expect(b.sync.view().status).toBe('local');
    expect(b.sent.map((s) => s.op)).toEqual(['state']);
    expect(b.saved()).toEqual(['1']);
  });

  it('moves this browser’s stars to the account on the first sync, and merges them with the account’s', async () => {
    const srv = server();
    const acc = account();
    srv.held.set(acc.address.toLowerCase(), [fish(1), fish(2), fish(3)]);
    const phone = browser(srv, acc, ['3']);
    await phone.sync.watch(phone.me);
    await phone.sync.connect();
    // the laptop starred other fish long ago, in its own localStorage
    const laptop = browser(srv, acc, ['1', '2']);
    await laptop.sync.watch(laptop.me);
    await laptop.sync.connect();
    expect(laptop.sync.view()).toMatchObject({ status: 'synced', linked: true, pending: 0 });
    expect(laptop.saved()).toEqual(['1', '2', '3']);
    // and the phone has them the next time it looks
    const phoneAgain = browser(srv, acc, ['3']);
    phoneAgain.jar.cookie = phone.jar.cookie;
    for (const [k, v] of phone.kv) phoneAgain.kv.set(k, v);
    await phoneAgain.sync.watch(phoneAgain.me);
    expect(phoneAgain.saved()).toEqual(['1', '2', '3']);
  });

  it('carries a star and its removal from one device to the other', async () => {
    const srv = server();
    const acc = account();
    srv.held.set(acc.address.toLowerCase(), [fish(1), fish(2)]);
    const a = browser(srv, acc, ['1']);
    await a.sync.watch(a.me);
    await a.sync.connect();
    const b = browser(srv, acc);
    await b.sync.watch(b.me);
    await b.sync.connect();
    expect(b.saved()).toEqual(['1']);
    b.star('2');
    b.star('1', false);
    await b.settle();
    expect(b.sync.view().pending).toBe(0);
    await a.sync.retry();
    expect(a.saved()).toEqual(['2']);
  });

  it('keeps what both devices did when they change the room at once', async () => {
    const srv = server();
    const acc = account();
    srv.held.set(acc.address.toLowerCase(), [fish(1), fish(2), fish(3)]);
    const a = browser(srv, acc);
    const b = browser(srv, acc);
    for (const d of [a, b]) {
      await d.sync.watch(d.me);
      await d.sync.connect();
    }
    a.star('1');
    b.star('2');
    await Promise.all([a.settle(), b.settle()]);
    await a.sync.retry();
    await b.sync.retry();
    expect(a.saved()).toEqual(['1', '2']);
    expect(b.saved()).toEqual(['1', '2']);
  });

  it('loses nothing when the service cannot be reached, and sends it later', async () => {
    const srv = server();
    const acc = account();
    srv.held.set(acc.address.toLowerCase(), [fish(1), fish(2)]);
    const b = browser(srv, acc, ['1']);
    await b.sync.watch(b.me);
    await b.sync.connect();
    srv.net.down = true;
    b.star('2');
    await b.settle();
    expect(b.sync.view().status).toBe('error');
    expect(b.sync.view().error).toMatch(/kept in this browser/);
    expect(b.sync.view().pending).toBe(1);
    expect(b.saved()).toEqual(['1', '2']);
    srv.net.down = false;
    await b.sync.retry();
    expect(b.sync.view()).toMatchObject({ status: 'synced', pending: 0 });
    const other = browser(srv, acc);
    await other.sync.watch(other.me);
    await other.sync.connect();
    expect(other.saved()).toEqual(['1', '2']);
  });

  it('does not empty this browser’s room when the first sync fails', async () => {
    const srv = server();
    const acc = account();
    srv.held.set(acc.address.toLowerCase(), [fish(1)]);
    const b = browser(srv, acc, ['1']);
    await b.sync.watch(b.me);
    // signed in, and then the service goes away before the first sync
    const realApi = b.sync;
    srv.net.down = false;
    await realApi.connect();
    expect(b.saved()).toEqual(['1']);
    const c = browser(srv, acc, ['1']);
    srv.net.down = true;
    await c.sync.watch(c.me);
    await c.sync.connect();
    expect(c.sync.view().linked).toBe(false);
    expect(c.saved()).toEqual(['1']);
  });

  it('stays local when the player refuses to sign, and sends nothing but the request for a challenge', async () => {
    const srv = server();
    const acc = account();
    const b = browser(srv, acc, ['1']);
    await b.sync.watch(b.me);
    b.will.refuse = true;
    await b.sync.connect();
    expect(b.sync.view()).toMatchObject({ status: 'local', linked: false });
    expect(b.sent.map((s) => s.op)).toEqual(['state', 'challenge']);
    expect(b.saved()).toEqual(['1']);
  });

  it('is this browser’s room, as before, where the service is not switched on', async () => {
    const srv = server();
    srv.net.configured = false;
    const acc = account();
    const b = browser(srv, acc, ['1']);
    await b.sync.watch(b.me);
    expect(b.sync.view().status).toBe('unavailable');
    b.star('2');
    expect(b.saved()).toEqual(['1', '2']);
    expect(b.sent.map((s) => s.op)).toEqual(['state']);
  });

  it('lets a star on a fish the account no longer holds go, and says so', async () => {
    const srv = server();
    const acc = account();
    srv.held.set(acc.address.toLowerCase(), [fish(1)]);
    const b = browser(srv, acc, ['1', '7']);
    await b.sync.watch(b.me);
    await b.sync.connect();
    expect(b.saved()).toEqual(['1']);
    expect(b.told.join(' ')).toMatch(/no longer in this account/);
  });

  it('does not hand one account’s room to another when the wallet is switched', async () => {
    const srv = server();
    const first = account();
    const second = account();
    srv.held.set(first.address.toLowerCase(), [fish(1)]);
    srv.held.set(second.address.toLowerCase(), [fish(2)]);
    const b = browser(srv, first, ['1']);
    await b.sync.watch(b.me);
    await b.sync.connect();
    // the same browser, the same cookie, another account
    const other = second.address.toLowerCase();
    await b.sync.watch(other);
    expect(b.sync.view()).toMatchObject({ address: other, status: 'local', linked: false, published: false });
    expect(b.sent.at(-1)).toMatchObject({ op: 'state', address: other });
  });

  it('publishes and unpublishes only a room that is the account’s', async () => {
    const srv = server();
    const acc = account();
    srv.held.set(acc.address.toLowerCase(), [fish(1)]);
    const b = browser(srv, acc, ['1']);
    await b.sync.watch(b.me);
    expect(await b.sync.setPublished(true)).toBe(false);
    await b.sync.connect();
    expect(await b.sync.setPublished(true)).toBe(true);
    expect(b.sync.view()).toMatchObject({ published: true, shareUrl: `${ORIGIN}/angler/${b.me}` });
    expect(await b.sync.setPublished(false)).toBe(true);
    expect(b.sync.view().published).toBe(false);
  });

  it('takes a design chosen in this browser to the account, if the chain agrees it is unlocked', async () => {
    const srv = server();
    const acc = account();
    srv.progress.set(acc.address.toLowerCase(), { species: 12, legends: 0 });
    const b = browser(srv, acc);
    await b.sync.watch(b.me);
    expect(await b.sync.setDesign('legend', { species: 12, legends: 0 })).toBe(false);
    expect(await b.sync.setDesign('master', { species: 12, legends: 0 })).toBe(true);
    expect(b.sync.view().design).toBe('master');
    await b.sync.connect();
    expect(b.sync.view()).toMatchObject({ status: 'synced', design: 'master', unlocked: ['wood', 'master'] });
    // the service, not the page, refuses a design that is not unlocked
    expect(await b.sync.setDesign('legend', { species: 99, legends: 9 })).toBe(false);
    expect(b.sync.view().design).toBe('master');
    expect(b.told.join(' ')).toMatch(/not unlocked/);
  });
});
