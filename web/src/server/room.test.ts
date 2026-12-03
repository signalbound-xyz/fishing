import { describe, expect, it } from 'vitest';
import { verifyMessage } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import type { RoomFish } from '../game/room';
import { RoomError, challenge, login, ownerRoom, publicRoom, requireOwner, sessionOf, settings, sync, type RoomChain, type RoomService } from './room';
import { COOKIE, createRoomHandler, type RoomSetup } from './roomHttp';
import { fileStore, memoryStore, upstashStore, type RoomStore } from './roomStore';

type Address = `0x${string}`;

const fishOf = (id: number, speciesId = 0, weight = 500): RoomFish => ({ id: String(id), speciesId, weight, quality: 2, locationId: 0, caughtAt: 1_700_000_000 + id, value: 10 });

/** A chain in memory: who holds what, what each account discovered, and contract accounts with their own word on signatures. */
function fakeChain() {
  const held = new Map<string, RoomFish[]>();
  const progress = new Map<string, { species: number; legends: number }>();
  /** Contract accounts (ERC-1271): the signatures each one accepts, by message. No key recovers to their address. */
  const contracts = new Map<string, Map<string, string>>();
  const state = { down: false, reads: 0 };
  const chain: RoomChain = {
    chainId: 20994,
    collection: '0x00000000000000000000000000000000000000f1',
    async keepnet(owner) {
      state.reads++;
      if (state.down) throw new Error('rpc down');
      return held.get(owner) ?? [];
    },
    async progress(owner) {
      if (state.down) throw new Error('rpc down');
      const p = progress.get(owner) ?? { species: 0, legends: 0 };
      const mine = held.get(owner) ?? [];
      const bests: Record<number, number> = {};
      for (const f of mine) bests[f.speciesId] = Math.max(bests[f.speciesId] ?? 0, f.weight);
      const top = [...mine].sort((a, b) => b.weight - a.weight)[0];
      return { ...p, best: top ? { speciesId: top.speciesId, weight: top.weight } : null, bests };
    },
    async verify(address, message, signature) {
      if (state.down) throw new Error('rpc down');
      const wallet = contracts.get(address);
      if (wallet) return wallet.get(message) === signature;
      return verifyMessage({ address, message, signature });
    },
  };
  return { chain, held, progress, contracts, state };
}

function setup(over: Partial<RoomService> = {}) {
  const clock = { t: 1_800_000_000_000 };
  const c = fakeChain();
  const store = memoryStore(() => clock.t);
  const svc: RoomService = { store, chain: c.chain, secret: 'a-test-secret-that-is-long-enough-000', now: () => clock.t, sessionSeconds: 3_600, challengeSeconds: 300, ...over };
  return { svc, clock, store, ...c };
}

const ORIGIN = 'https://fishing.example';
const account = () => privateKeyToAccount(generatePrivateKey());
const lower = (a: string): Address => a.toLowerCase() as Address;

async function signIn(svc: RoomService, acc: ReturnType<typeof account>) {
  const ch = await challenge(svc, lower(acc.address), ORIGIN);
  return login(svc, lower(acc.address), ch.nonce, await acc.signMessage({ message: ch.message }));
}

const code = async (p: Promise<unknown>): Promise<string> => p.then(() => 'ok', (e) => (e instanceof RoomError ? e.code : `threw ${String(e)}`));

describe('signing in to a Trophy Room', () => {
  it('opens a session for the account that signed the challenge', async () => {
    const { svc } = setup();
    const acc = account();
    const session = await signIn(svc, acc);
    expect(session.address).toBe(lower(acc.address));
    expect((await sessionOf(svc, session.token))?.address).toBe(lower(acc.address));
  });

  it('names the page, the account, the chain and a nonce in what is signed', async () => {
    const { svc } = setup();
    const acc = account();
    const ch = await challenge(svc, lower(acc.address), ORIGIN);
    expect(ch.message).toContain('fishing.example wants you to sign in');
    expect(ch.message).toContain(lower(acc.address));
    expect(ch.message).toContain('Chain ID: 20994');
    expect(ch.message).toContain(`Nonce: ${ch.nonce}`);
    expect(ch.message).toContain('not a transaction');
  });

  it('refuses a signature made by another key', async () => {
    const { svc } = setup();
    const acc = account();
    const ch = await challenge(svc, lower(acc.address), ORIGIN);
    expect(await code(login(svc, lower(acc.address), ch.nonce, await account().signMessage({ message: ch.message })))).toBe('bad_signature');
  });

  it('refuses a signature of another message', async () => {
    const { svc } = setup();
    const acc = account();
    const ch = await challenge(svc, lower(acc.address), ORIGIN);
    expect(await code(login(svc, lower(acc.address), ch.nonce, await acc.signMessage({ message: `${ch.message} ` })))).toBe('bad_signature');
  });

  it('answers a challenge once: the same signature cannot be replayed', async () => {
    const { svc } = setup();
    const acc = account();
    const ch = await challenge(svc, lower(acc.address), ORIGIN);
    const signature = await acc.signMessage({ message: ch.message });
    await login(svc, lower(acc.address), ch.nonce, signature);
    expect(await code(login(svc, lower(acc.address), ch.nonce, signature))).toBe('bad_nonce');
  });

  it('spends the nonce even when the signature is bad', async () => {
    const { svc } = setup();
    const acc = account();
    const ch = await challenge(svc, lower(acc.address), ORIGIN);
    expect(await code(login(svc, lower(acc.address), ch.nonce, await account().signMessage({ message: ch.message })))).toBe('bad_signature');
    expect(await code(login(svc, lower(acc.address), ch.nonce, await acc.signMessage({ message: ch.message })))).toBe('bad_nonce');
  });

  it('refuses a challenge answered too late', async () => {
    const { svc, clock } = setup();
    const acc = account();
    const ch = await challenge(svc, lower(acc.address), ORIGIN);
    const signature = await acc.signMessage({ message: ch.message });
    clock.t += 301_000;
    expect(await code(login(svc, lower(acc.address), ch.nonce, signature))).toBe('bad_nonce');
  });

  it('refuses a challenge made for one account and answered by another', async () => {
    const { svc } = setup();
    const a = account();
    const b = account();
    const ch = await challenge(svc, lower(a.address), ORIGIN);
    expect(await code(login(svc, lower(b.address), ch.nonce, await b.signMessage({ message: ch.message })))).toBe('bad_nonce');
  });

  it('refuses a nonce it never handed out', async () => {
    const { svc } = setup();
    const acc = account();
    expect(await code(login(svc, lower(acc.address), 'ab'.repeat(16), await acc.signMessage({ message: 'x' })))).toBe('bad_nonce');
    expect(await code(login(svc, lower(acc.address), 'not-a-nonce', '0x00'))).toBe('bad_request');
  });

  it('signs in a contract account by the chain’s word, not by key recovery (a Fluent ID)', async () => {
    const { svc, contracts } = setup();
    const wallet = lower('0x00000000000000000000000000000000000c0de1');
    const accepted = new Map<string, string>();
    contracts.set(wallet, accepted);
    const ch = await challenge(svc, wallet, ORIGIN);
    // what its signer produced: an ERC-1271 signature the contract accepts and no key recovers to the address
    const signature = `0x${'12'.repeat(120)}`;
    accepted.set(ch.message, signature);
    const session = await login(svc, wallet, ch.nonce, signature);
    expect(session.address).toBe(wallet);
    // and an ordinary key cannot sign for it
    const ch2 = await challenge(svc, wallet, ORIGIN);
    expect(await code(login(svc, wallet, ch2.nonce, await account().signMessage({ message: ch2.message })))).toBe('bad_signature');
  });

  it('signs nobody in while the chain cannot be asked', async () => {
    const { svc, state } = setup();
    const acc = account();
    const ch = await challenge(svc, lower(acc.address), ORIGIN);
    state.down = true;
    expect(await code(login(svc, lower(acc.address), ch.nonce, await acc.signMessage({ message: ch.message })))).toBe('chain_unavailable');
  });
});

describe('a Trophy Room session', () => {
  it('ends', async () => {
    const { svc, clock } = setup();
    const session = await signIn(svc, account());
    clock.t += 3_600_001;
    expect(await sessionOf(svc, session.token)).toBeNull();
  });

  it('cannot be forged, edited or moved to another chain or secret', async () => {
    const { svc } = setup();
    const victim = account();
    const session = await signIn(svc, account());
    const [body, mac] = session.token.split('.');
    const forged = btoa(JSON.stringify({ a: lower(victim.address), c: 20994, e: svc.now() + 1e9 })).replace(/=+$/, '');
    expect(await sessionOf(svc, `${forged}.${mac}`)).toBeNull();
    expect(await sessionOf(svc, `${body}.${mac.slice(0, -2)}AA`)).toBeNull();
    expect(await sessionOf(svc, body)).toBeNull();
    expect(await sessionOf(svc, '')).toBeNull();
    expect(await sessionOf({ ...svc, secret: 'another-secret-that-is-long-enough-00' }, session.token)).toBeNull();
    expect(await sessionOf({ ...svc, chain: { ...svc.chain, chainId: 1 } }, session.token)).toBeNull();
  });

  it('is good for its own account only', async () => {
    const { svc } = setup();
    const a = account();
    const session = await signIn(svc, a);
    expect(() => requireOwner(session, lower(a.address))).not.toThrow();
    expect(() => requireOwner(session, lower(account().address))).toThrow(/another account/);
    expect(() => requireOwner(null, lower(a.address))).toThrow(/Sign in/);
  });
});

describe('saving fish', () => {
  const me = lower('0x00000000000000000000000000000000000000a1');

  it('saves fish the account holds and refuses the others', async () => {
    const { svc, held } = setup();
    held.set(me, [fishOf(1), fishOf(2)]);
    const room = await sync(svc, me, ['1', '2', '99'], []);
    expect(room.saved).toEqual(['1', '2']);
    expect(room.rejected).toEqual(['99']);
  });

  it('removes duplicates and refuses ids that are not NFT ids', async () => {
    const { svc, held } = setup();
    held.set(me, [fishOf(1)]);
    expect((await sync(svc, me, ['1'], [])).saved).toEqual(['1']);
    expect((await sync(svc, me, ['1'], [])).saved).toEqual(['1']);
    expect(await code(sync(svc, me, ['1', '1'], []))).toBe('bad_request');
    expect(await code(sync(svc, me, ['-1'], []))).toBe('bad_request');
    expect(await code(sync(svc, me, ['1e3'], []))).toBe('bad_request');
    expect(await code(sync(svc, me, [{ id: 1, speciesId: 30 }], []))).toBe('bad_request');
  });

  it('keeps what two devices did at once', async () => {
    const { svc, held, store } = setup();
    held.set(me, [fishOf(1), fishOf(2), fishOf(3)]);
    await sync(svc, me, ['1'], []);
    // device B writes between device A's read and A's write: A must not overwrite it
    let raced = false;
    const racing: RoomStore = {
      ...store,
      async swap(key, expected, next, ttl) {
        if (!raced && key.startsWith('room:')) {
          raced = true;
          await sync({ ...svc, store }, me, ['3'], ['1']);
        }
        return store.swap(key, expected, next, ttl);
      },
    };
    const room = await sync({ ...svc, store: racing }, me, ['2'], []);
    expect(raced).toBe(true);
    expect(room.saved.sort()).toEqual(['2', '3']);
  });

  it('changes nothing when the chain cannot be read', async () => {
    const { svc, held, state } = setup();
    held.set(me, [fishOf(1), fishOf(2)]);
    await sync(svc, me, ['1', '2'], []);
    state.down = true;
    expect(await code(sync(svc, me, [], ['1']))).toBe('chain_unavailable');
    state.down = false;
    expect((await ownerRoom(svc, me)).saved).toEqual(['1', '2']);
  });

  it('changes nothing when the store cannot be reached', async () => {
    const { svc, held } = setup();
    held.set(me, [fishOf(1)]);
    const broken: RoomStore = { get: async () => { throw new Error('down'); }, swap: async () => { throw new Error('down'); }, take: async () => { throw new Error('down'); } };
    expect(await code(sync({ ...svc, store: broken }, me, ['1'], []))).toBe('store_unavailable');
    expect((await ownerRoom(svc, me)).saved).toEqual([]);
  });

  it('lets a fish that was sold leave the room at the next change', async () => {
    const { svc, held } = setup();
    held.set(me, [fishOf(1), fishOf(2)]);
    await sync(svc, me, ['1', '2'], []);
    held.set(me, [fishOf(2), fishOf(3)]);
    expect((await sync(svc, me, ['3'], [])).saved).toEqual(['2', '3']);
  });
});

describe('a public Trophy Room', () => {
  const me = lower('0x00000000000000000000000000000000000000a1');
  const other = lower('0x00000000000000000000000000000000000000b2');

  it('is not shown until it is published, and an unpublished room looks like no room at all', async () => {
    const { svc, held } = setup();
    held.set(me, [fishOf(1)]);
    await sync(svc, me, ['1'], []);
    expect(await publicRoom(svc, me)).toEqual({ address: me, published: false });
    expect(await publicRoom(svc, other)).toEqual({ address: other, published: false });
  });

  it('shows the saved fish as the chain describes them, and no others', async () => {
    const { svc, held } = setup();
    held.set(me, [fishOf(1, 4, 900), fishOf(2, 5, 1200), fishOf(3, 6, 300)]);
    await sync(svc, me, ['1', '2'], []);
    await settings(svc, me, { published: true });
    const room = await publicRoom(svc, me);
    if (!room.published) throw new Error('expected a published room');
    expect(room.fish.map((f) => f.id)).toEqual(['2', '1']);
    expect(room.fish[0]).toMatchObject({ speciesId: 5, weight: 1200, locationId: 0 });
    expect(room.records.overall).toEqual({ speciesId: 5, weight: 1200 });
    expect(room.records.species).toEqual({ 4: 900, 5: 1200 });
    expect(JSON.stringify(room)).not.toMatch(/token|session|secret/i);
  });

  it('drops a fish that was sold, transferred or burned the moment the chain says so', async () => {
    const { svc, held } = setup();
    held.set(me, [fishOf(1), fishOf(2)]);
    await sync(svc, me, ['1', '2'], []);
    await settings(svc, me, { published: true });
    // fish 1 goes to another account; fish 2 is burned
    held.set(me, []);
    held.set(other, [fishOf(1)]);
    const room = await publicRoom(svc, me);
    expect(room.published && room.fish).toEqual([]);
    // and the new holder's room does not gain it by that
    expect(await publicRoom(svc, other)).toEqual({ address: other, published: false });
  });

  it('shows nothing, and keeps everything, when the chain cannot be read', async () => {
    const { svc, held, state } = setup();
    held.set(me, [fishOf(1)]);
    await sync(svc, me, ['1'], []);
    await settings(svc, me, { published: true });
    state.down = true;
    expect(await code(publicRoom(svc, me))).toBe('chain_unavailable');
    state.down = false;
    const room = await publicRoom(svc, me);
    expect(room.published && room.fish.map((f) => f.id)).toEqual(['1']);
  });

  it('disappears when it is unpublished, and stays kept', async () => {
    const { svc, held } = setup();
    held.set(me, [fishOf(1)]);
    await sync(svc, me, ['1'], []);
    await settings(svc, me, { published: true });
    await settings(svc, me, { published: false });
    expect(await publicRoom(svc, me)).toEqual({ address: me, published: false });
    expect((await ownerRoom(svc, me)).saved).toEqual(['1']);
  });
});

describe('room designs', () => {
  const me = lower('0x00000000000000000000000000000000000000a1');

  it('are unlocked by what the chain says the account discovered, never by the request', async () => {
    const { svc, progress } = setup();
    expect(await code(settings(svc, me, { design: 'master' }))).toBe('locked_design');
    expect(await code(settings(svc, me, { design: 'legend' }))).toBe('locked_design');
    progress.set(me, { species: 10, legends: 0 });
    expect((await settings(svc, me, { design: 'master' })).design).toBe('master');
    expect(await code(settings(svc, me, { design: 'legend' }))).toBe('locked_design');
    progress.set(me, { species: 20, legends: 1 });
    const room = await settings(svc, me, { design: 'legend' });
    expect(room.design).toBe('legend');
    expect(room.unlocked).toEqual(['wood', 'master', 'legend']);
    expect(await code(settings(svc, me, { design: 'diamond' }))).toBe('bad_request');
  });

  it('cannot be chosen while the chain cannot be asked', async () => {
    const { svc, state } = setup();
    state.down = true;
    expect(await code(settings(svc, me, { design: 'wood' }))).toBe('chain_unavailable');
  });
});

// ------------------------------------------------------------------ over HTTP

function http(over: Partial<RoomSetup> = {}) {
  const s = setup();
  const conf: RoomSetup = { service: s.svc, allowOrigins: [], sharePages: true, ...over };
  const handler = createRoomHandler(() => conf, { now: () => s.clock.t });
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    handler(new Request(`${ORIGIN}/api/room`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-trophy-room': '1', ...headers }, body: JSON.stringify(body) }));
  const get = (address: string) => handler(new Request(`${ORIGIN}/api/room?address=${address}`));
  /** The whole sign-in over HTTP; resolves to the cookie the browser would keep. */
  const enter = async (acc: ReturnType<typeof account>): Promise<string> => {
    const ch = (await (await post({ op: 'challenge', address: acc.address })).json()) as { nonce: string; message: string };
    const res = await post({ op: 'login', address: acc.address, nonce: ch.nonce, signature: await acc.signMessage({ message: ch.message }) });
    expect(res.status).toBe(200);
    return res.headers.get('set-cookie')!.split(';')[0];
  };
  return { ...s, handler, post, get, enter };
}

describe('the Trophy Room endpoint', () => {
  it('keeps the session in a cookie the page cannot read and other sites cannot send', async () => {
    const { post } = http();
    const acc = account();
    const ch = (await (await post({ op: 'challenge', address: acc.address })).json()) as { nonce: string; message: string };
    const res = await post({ op: 'login', address: acc.address, nonce: ch.nonce, signature: await acc.signMessage({ message: ch.message }) });
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toMatch(new RegExp(`^${COOKIE}=`));
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Secure');
    const body = JSON.stringify(await res.json());
    expect(body).not.toContain(cookie.split(';')[0].split('=')[1]);
  });

  it('changes a room only for its signed-in owner', async () => {
    const { post, enter, held } = http();
    const a = account();
    const b = account();
    held.set(lower(a.address), [fishOf(1)]);
    held.set(lower(b.address), [fishOf(2)]);
    // nobody signed in
    expect((await post({ op: 'sync', address: a.address, add: ['1'], remove: [] })).status).toBe(401);
    const cookie = await enter(a);
    const ok = await post({ op: 'sync', address: a.address, add: ['1'], remove: [] }, { cookie });
    expect(((await ok.json()) as { room: { saved: string[] } }).room.saved).toEqual(['1']);
    // the wallet was switched: the old session is not the new account's
    const switched = await post({ op: 'sync', address: b.address, add: ['2'], remove: [] }, { cookie });
    expect(switched.status).toBe(401);
    expect(((await switched.json()) as { error: { code: string } }).error.code).toBe('wrong_account');
    expect((await post({ op: 'settings', address: b.address, published: true }, { cookie })).status).toBe(401);
    expect((await post({ op: 'state', address: b.address }, { cookie })).status).toBe(401);
  });

  it('refuses a change that did not come from the game’s own page', async () => {
    const { post, enter, held } = http();
    const a = account();
    held.set(lower(a.address), [fishOf(1)]);
    const cookie = await enter(a);
    // another site, even with the cookie in hand
    expect((await post({ op: 'sync', address: a.address, add: ['1'], remove: [] }, { cookie, origin: 'https://evil.example' })).status).toBe(403);
    // a form post: no custom header
    expect((await post({ op: 'sync', address: a.address, add: ['1'], remove: [] }, { cookie, 'x-trophy-room': '' })).status).toBe(403);
  });

  it('accepts the page of a development proxy only when the host allows it', async () => {
    const dev = 'http://localhost:5173';
    expect((await http().post({ op: 'challenge', address: account().address }, { origin: dev })).status).toBe(403);
    const res = await http({ allowOrigins: [dev] }).post({ op: 'challenge', address: account().address }, { origin: dev });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { message: string }).message).toContain('localhost:5173 wants you to sign in');
  });

  it('serves a published room to anybody, with a link to share, and nothing of an unpublished one', async () => {
    const { post, get, enter, held } = http();
    const a = account();
    held.set(lower(a.address), [fishOf(1, 3, 700)]);
    const cookie = await enter(a);
    await post({ op: 'sync', address: a.address, add: ['1'], remove: [] }, { cookie });
    expect(await (await get(a.address)).json()).toEqual({ address: lower(a.address), published: false });
    await post({ op: 'settings', address: a.address, published: true }, { cookie });
    const room = (await (await get(a.address)).json()) as { published: boolean; fish: { id: string }[]; shareUrl: string };
    expect(room.published).toBe(true);
    expect(room.fish.map((f) => f.id)).toEqual(['1']);
    expect(room.shareUrl).toBe(`${ORIGIN}/angler/${lower(a.address)}`);
    expect((await get(a.address)).headers.get('cache-control')).toBe('no-store');
  });

  it('answers a bad address, a missing configuration and a flood politely', async () => {
    const { get } = http();
    expect((await get('0x123')).status).toBe(400);
    expect((await get('not-an-address')).status).toBe(400);
    const off = createRoomHandler(() => null);
    const res = await off(new Request(`${ORIGIN}/api/room?address=0x00000000000000000000000000000000000000a1`));
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('not_configured');
    const busy = createRoomHandler(() => null, { perClient: 2 });
    const hit = () => busy(new Request(`${ORIGIN}/api/room?address=0x00000000000000000000000000000000000000a1`, { headers: { 'x-forwarded-for': '9.9.9.9' } }));
    await hit();
    await hit();
    expect((await hit()).status).toBe(429);
  });

  it('signs out by dropping the cookie', async () => {
    const { post } = http();
    const res = await post({ op: 'logout' });
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
  });
});

// ------------------------------------------------------------------ the stores

describe('the room stores', () => {
  const contract = async (store: RoomStore): Promise<void> => {
    expect(await store.get('k')).toBeNull();
    expect(await store.swap('k', 'x', 'a')).toBe(false);
    expect(await store.swap('k', null, 'a')).toBe(true);
    expect(await store.swap('k', null, 'b')).toBe(false);
    expect(await store.swap('k', 'a', 'b')).toBe(true);
    expect(await store.get('k')).toBe('b');
    expect(await store.take('k')).toBe('b');
    expect(await store.take('k')).toBeNull();
  };

  it('memory: writes only over what was read, and hands a value out once', async () => {
    const clock = { t: 0 };
    const store = memoryStore(() => clock.t);
    await contract(store);
    await store.swap('n', null, 'v', 10);
    clock.t = 10_001;
    expect(await store.get('n')).toBeNull();
  });

  it('file: the same, kept in one JSON file', async () => {
    const disk = new Map<string, string>();
    const files = {
      readFile: async (p: string) => {
        if (!disk.has(p)) throw new Error('ENOENT');
        return disk.get(p)!;
      },
      writeFile: async (p: string, data: string) => void disk.set(p, data),
      rename: async (a: string, b: string) => {
        disk.set(b, disk.get(a)!);
        disk.delete(a);
      },
      mkdir: async () => undefined,
    };
    await contract(fileStore('/tmp/x/rooms.json', files));
    const again = fileStore('/tmp/x/rooms.json', files);
    await again.swap('kept', null, 'yes');
    expect(await fileStore('/tmp/x/rooms.json', files).get('kept')).toBe('yes');
  });

  it('upstash: one authorized POST per command, and a refusal throws instead of guessing', async () => {
    const sent: { url: string; auth: string; command: unknown[] }[] = [];
    const answers: unknown[] = [{ result: 'v' }, { result: 1 }, { result: 0 }, { result: null }];
    const fetcher = async (url: string, init: { headers: Record<string, string>; body: string }) => {
      sent.push({ url, auth: init.headers.authorization, command: JSON.parse(init.body) as unknown[] });
      return { ok: true, status: 200, json: async () => answers.shift() };
    };
    const store = upstashStore('https://db.example/', 'tok', fetcher);
    expect(await store.get('a')).toBe('v');
    expect(await store.swap('a', 'v', 'w', 30)).toBe(true);
    expect(await store.swap('a', null, 'w')).toBe(false);
    expect(await store.take('a')).toBeNull();
    expect(sent.map((s) => s.command[0])).toEqual(['GET', 'EVAL', 'EVAL', 'GETDEL']);
    expect(sent[0]).toMatchObject({ url: 'https://db.example', auth: 'Bearer tok' });
    expect(sent[1].command.slice(2)).toEqual([1, 'a', '1', 'v', 'w', '30']);
    expect(sent[2].command.slice(2)).toEqual([1, 'a', '0', '', 'w', '0']);
    const down = upstashStore('https://db.example', 'tok', async () => ({ ok: false, status: 500, json: async () => ({ error: 'ERR' }) }));
    await expect(down.get('a')).rejects.toThrow(/refused/);
  });
});
