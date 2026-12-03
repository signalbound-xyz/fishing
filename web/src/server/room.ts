/**
 * The Trophy Room service: what an account saved, which design its room wears and whether it is public, kept for
 * the account and served to visitors. Rules only; HTTP is in roomHttp.ts, the chain in roomChain.ts, the store in
 * roomStore.ts.
 *
 * **Who may change a room.** Only the account itself, and an address in a request proves nothing. The account
 * signs a challenge this service made up (a sign-in message with a nonce that is handed out once, remembered for
 * five minutes and taken back when it is used), and the signature is checked by the chain's own rules for that
 * address: a key's signature for an ordinary account, ERC-1271 for a contract account such as a Fluent ID, ERC-6492
 * for one that is not deployed yet. A good signature buys a session: a token this service signs (HMAC), bound to
 * the address and the chain, with an end date, carried in an HttpOnly cookie. No private key and no wallet
 * session ever reaches the server.
 *
 * **What a room may show.** Only fish its owner holds right now. The keepnet is read from the chain when fish are
 * saved and again whenever the room is shown; a fish that was sold, transferred or burned is not in it, whatever
 * the store says. A read that fails changes nothing and shows nothing: it never empties a room.
 *
 * **What is public.** Nothing until the owner publishes. An unpublished room answers exactly like one that does
 * not exist.
 */
import { applyOps, fishIds, isDesign, designsFor, wornDesign, MAX_BATCH, MAX_SAVED, type PublicRoom, type RoomDesign, type RoomFish, type RoomProgress } from '../game/room';
import type { RoomStore } from './roomStore';

type Address = `0x${string}`;

/** What the service asks the chain. Every method throws when the chain cannot be read. */
export interface RoomChain {
  chainId: number;
  /** The fish NFT contract, lower case. */
  collection: string;
  /** Every fish the account holds right now. */
  keepnet(owner: Address, fresh?: boolean): Promise<RoomFish[]>;
  /** What the account has discovered, and its records. */
  progress(owner: Address, fresh?: boolean): Promise<RoomProgress & { best: { speciesId: number; weight: number } | null; bests: Record<number, number> }>;
  /** Is `signature` the account's signature of `message`? ECDSA, ERC-1271 or ERC-6492, whichever the account is. */
  verify(address: Address, message: string, signature: `0x${string}`): Promise<boolean>;
}

export interface RoomService {
  store: RoomStore;
  chain: RoomChain;
  /** Signs the sessions. At least 32 characters, from the host's environment, never from the page. */
  secret: string;
  now(): number;
  /** How long a session lasts, seconds. */
  sessionSeconds: number;
  /** How long a challenge can be answered, seconds. */
  challengeSeconds: number;
}

export type RoomErrorCode = 'bad_request' | 'bad_nonce' | 'bad_signature' | 'signed_out' | 'wrong_account' | 'locked_design' | 'chain_unavailable' | 'store_unavailable' | 'busy';

const STATUS: Record<RoomErrorCode, number> = {
  bad_request: 400,
  bad_nonce: 401,
  bad_signature: 401,
  signed_out: 401,
  wrong_account: 401,
  locked_design: 403,
  chain_unavailable: 503,
  store_unavailable: 503,
  busy: 409,
};

export class RoomError extends Error {
  readonly status: number;
  constructor(
    readonly code: RoomErrorCode,
    message: string,
  ) {
    super(message);
    this.status = STATUS[code];
  }
}

// ------------------------------------------------------------------ the record

interface RoomRecord {
  v: 1;
  saved: string[];
  design: RoomDesign;
  published: boolean;
  /** ms since epoch */
  updatedAt: number;
}

const emptyRecord = (): RoomRecord => ({ v: 1, saved: [], design: 'wood', published: false, updatedAt: 0 });

function parseRecord(raw: string | null): RoomRecord {
  if (!raw) return emptyRecord();
  try {
    const o = JSON.parse(raw) as Partial<RoomRecord>;
    return { v: 1, saved: fishIds(o.saved), design: isDesign(o.design) ? o.design : 'wood', published: o.published === true, updatedAt: Number.isFinite(o.updatedAt) ? Number(o.updatedAt) : 0 };
  } catch {
    // a record nobody can read is an empty room; the next change writes a good one over it
    return emptyRecord();
  }
}

const roomKey = (svc: RoomService, address: Address): string => `room:${svc.chain.chainId}:${svc.chain.collection}:${address}`;
const nonceKey = (nonce: string): string => `nonce:${nonce}`;

async function stored<T>(job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (e) {
    if (e instanceof RoomError) throw e;
    throw new RoomError('store_unavailable', 'Trophy Rooms cannot be reached right now. Nothing was changed; try again in a moment.');
  }
}

async function fromChain<T>(job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch {
    throw new RoomError('chain_unavailable', 'The chain cannot be read right now. Nothing was changed; try again in a moment.');
  }
}

// ------------------------------------------------------------------ signing in

const hex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function unb64url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const utf8 = new TextEncoder();

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export interface Challenge {
  nonce: string;
  /** The text to sign, exactly. */
  message: string;
  /** ms since epoch */
  expiresAt: number;
}

interface NonceRecord {
  address: Address;
  message: string;
  expiresAt: number;
}

/** The sign-in message, in the form of EIP-4361, so that a wallet shows it for what it is. */
export function signInMessage(p: { origin: string; address: Address; chainId: number; nonce: string; issuedAt: number; expiresAt: number }): string {
  const host = p.origin.replace(/^https?:\/\//, '');
  return [
    `${host} wants you to sign in with your account:`,
    p.address,
    '',
    'Sign in to keep your Trophy Room across devices and to publish it. This is not a transaction: it moves nothing and costs nothing.',
    '',
    `URI: ${p.origin}`,
    'Version: 1',
    `Chain ID: ${p.chainId}`,
    `Nonce: ${p.nonce}`,
    `Issued At: ${new Date(p.issuedAt).toISOString()}`,
    `Expiration Time: ${new Date(p.expiresAt).toISOString()}`,
  ].join('\n');
}

/** A challenge for `address`, asked from the page at `origin`. It can be answered once, within five minutes. */
export async function challenge(svc: RoomService, address: Address, origin: string): Promise<Challenge> {
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const issuedAt = svc.now();
  const expiresAt = issuedAt + svc.challengeSeconds * 1000;
  const message = signInMessage({ origin, address, chainId: svc.chain.chainId, nonce, issuedAt, expiresAt });
  const record: NonceRecord = { address, message, expiresAt };
  const kept = await stored(() => svc.store.swap(nonceKey(nonce), null, JSON.stringify(record), svc.challengeSeconds));
  if (!kept) throw new RoomError('busy', 'Could not start the sign-in. Try again.');
  return { nonce, message, expiresAt };
}

export interface Session {
  token: string;
  address: Address;
  /** ms since epoch */
  expiresAt: number;
}

/**
 * Answers a challenge. The nonce is taken out of the store before anything is checked, so whatever happens next
 * it cannot be answered a second time.
 */
export async function login(svc: RoomService, address: Address, nonce: string, signature: string): Promise<Session> {
  if (!/^[0-9a-f]{32}$/.test(nonce) || !/^0x([0-9a-fA-F]{2})+$/.test(signature) || signature.length > 20_002) throw new RoomError('bad_request', 'Send the nonce you were given and a signature.');
  const raw = await stored(() => svc.store.take(nonceKey(nonce)));
  if (!raw) throw new RoomError('bad_nonce', 'This sign-in request has expired or was already used. Start again.');
  let record: NonceRecord;
  try {
    record = JSON.parse(raw) as NonceRecord;
  } catch {
    throw new RoomError('bad_nonce', 'This sign-in request cannot be read. Start again.');
  }
  if (record.address !== address) throw new RoomError('bad_nonce', 'This sign-in request was made for another account. Start again.');
  if (svc.now() >= record.expiresAt) throw new RoomError('bad_nonce', 'This sign-in request has expired. Start again.');
  const good = await fromChain(() => svc.chain.verify(address, record.message, signature as `0x${string}`));
  if (!good) throw new RoomError('bad_signature', 'The signature is not this account’s signature of the sign-in message.');
  return openSession(svc, address);
}

async function openSession(svc: RoomService, address: Address): Promise<Session> {
  const expiresAt = svc.now() + svc.sessionSeconds * 1000;
  const body = b64url(utf8.encode(JSON.stringify({ a: address, c: svc.chain.chainId, e: expiresAt })));
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(svc.secret), utf8.encode(body)));
  return { token: `${body}.${b64url(mac)}`, address, expiresAt };
}

/** The session a token stands for, or null: forged, cut short, expired, or made for another chain. */
export async function sessionOf(svc: RoomService, token: string | null | undefined): Promise<Session | null> {
  if (!token || token.length > 600) return null;
  const [body, mac, extra] = token.split('.');
  if (!body || !mac || extra !== undefined) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(svc.secret), unb64url(mac), utf8.encode(body));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(unb64url(body))) as { a?: unknown; c?: unknown; e?: unknown };
    if (typeof p.a !== 'string' || !/^0x[0-9a-f]{40}$/.test(p.a) || p.c !== svc.chain.chainId || typeof p.e !== 'number' || svc.now() >= p.e) return null;
    return { token, address: p.a as Address, expiresAt: p.e };
  } catch {
    return null;
  }
}

/** The session must be this account's: a page that switched wallets is told to sign in again, and changes nothing. */
export function requireOwner(session: Session | null, address: Address): void {
  if (!session) throw new RoomError('signed_out', 'Sign in to change your Trophy Room.');
  if (session.address !== address) throw new RoomError('wrong_account', 'You are signed in to the Trophy Room with another account. Sign in again with this one.');
}

// ------------------------------------------------------------------ the owner's room

export interface OwnerRoom {
  address: Address;
  saved: string[];
  published: boolean;
  design: RoomDesign;
  /** The designs the account may wear; null when the chain could not be asked just now. */
  unlocked: RoomDesign[] | null;
  updatedAt: number;
  /** Fish the request asked to save and the account does not hold. */
  rejected?: string[];
}

const view = (address: Address, r: RoomRecord, unlocked: RoomDesign[] | null, rejected?: string[]): OwnerRoom => ({
  address,
  saved: r.saved,
  published: r.published,
  design: r.design,
  unlocked,
  updatedAt: r.updatedAt,
  ...(rejected?.length ? { rejected } : {}),
});

/** How many times a change is tried again when another device wrote first. */
const TRIES = 5;

/** Reads the record, changes it, and writes it back only if nobody else wrote meanwhile. */
async function change(svc: RoomService, address: Address, edit: (r: RoomRecord) => RoomRecord | null): Promise<RoomRecord> {
  const key = roomKey(svc, address);
  for (let i = 0; i < TRIES; i++) {
    const raw = await stored(() => svc.store.get(key));
    const before = parseRecord(raw);
    const after = edit(before);
    if (!after) return before;
    const next: RoomRecord = { ...after, updatedAt: svc.now() };
    if (await stored(() => svc.store.swap(key, raw, JSON.stringify(next)))) return next;
  }
  throw new RoomError('busy', 'Your Trophy Room is being changed from another device. Try again.');
}

/** The room as its owner sees it. */
export async function ownerRoom(svc: RoomService, address: Address): Promise<OwnerRoom> {
  const record = parseRecord(await stored(() => svc.store.get(roomKey(svc, address))));
  const unlocked = await svc.chain
    .progress(address)
    .then(designsFor)
    .catch(() => null);
  return view(address, record, unlocked);
}

/**
 * Saves and removes fish. The request says what was done, not what the list should be, so a change made on another
 * device meanwhile is kept. Only fish the account holds right now are saved; the others are named in `rejected`.
 * What the room held and the account no longer holds leaves it here too.
 */
export async function sync(svc: RoomService, address: Address, addRaw: unknown, removeRaw: unknown): Promise<OwnerRoom> {
  const add = fishIds(addRaw ?? []);
  const remove = fishIds(removeRaw ?? []);
  if ((Array.isArray(addRaw) && addRaw.length !== add.length) || (Array.isArray(removeRaw) && removeRaw.length !== remove.length)) throw new RoomError('bad_request', 'Fish are named by their NFT ids, each once.');
  if (add.length > MAX_BATCH || remove.length > MAX_BATCH) throw new RoomError('bad_request', `At most ${MAX_BATCH} fish in one request.`);
  // read before anything is written: a chain that does not answer changes nothing
  const [fish, progress] = await fromChain(() => Promise.all([svc.chain.keepnet(address, true), svc.chain.progress(address).catch(() => null)]));
  const owned = new Set(fish.map((f) => f.id));
  const rejected = add.filter((id) => !owned.has(id));
  const record = await change(svc, address, (r) => {
    const saved = applyOps(r.saved, add, remove)
      .filter((id) => owned.has(id))
      .slice(0, MAX_SAVED);
    return saved.length === r.saved.length && saved.every((id, i) => id === r.saved[i]) ? null : { ...r, saved };
  });
  return view(address, record, progress ? designsFor(progress) : null, rejected);
}

/** Publishes or unpublishes the room, or changes its design. A design the account has not unlocked is refused. */
export async function settings(svc: RoomService, address: Address, want: { published?: unknown; design?: unknown }): Promise<OwnerRoom> {
  if (want.published !== undefined && typeof want.published !== 'boolean') throw new RoomError('bad_request', 'published is true or false.');
  if (want.design !== undefined && !isDesign(want.design)) throw new RoomError('bad_request', 'There is no such room design.');
  if (want.published === undefined && want.design === undefined) throw new RoomError('bad_request', 'Nothing to change.');
  // the unlock is the chain's word, never the request's
  const progress = await fromChain(() => svc.chain.progress(address, true));
  const unlocked = designsFor(progress);
  const design = want.design as RoomDesign | undefined;
  if (design && !unlocked.includes(design)) throw new RoomError('locked_design', 'This account has not unlocked that room design yet.');
  const record = await change(svc, address, (r) => {
    const next = { ...r, published: (want.published as boolean | undefined) ?? r.published, design: design ?? r.design };
    return next.published === r.published && next.design === r.design ? null : next;
  });
  return view(address, record, unlocked);
}

// ------------------------------------------------------------------ what visitors see

export type RoomAnswer = PublicRoom | { address: Address; published: false };

/**
 * The room as anybody may see it: nothing unless it is published, and then only fish the owner holds at this
 * moment, as the chain describes them.
 */
export async function publicRoom(svc: RoomService, address: Address): Promise<RoomAnswer> {
  const record = parseRecord(await stored(() => svc.store.get(roomKey(svc, address))));
  if (!record.published) return { address, published: false };
  const [fish, progress] = await fromChain(() => Promise.all([svc.chain.keepnet(address), svc.chain.progress(address)]));
  const saved = new Set(record.saved);
  const shown = fish.filter((f) => saved.has(f.id)).sort((a, b) => b.caughtAt - a.caughtAt);
  const species: Record<number, number> = {};
  for (const f of shown) if (progress.bests[f.speciesId] !== undefined) species[f.speciesId] = progress.bests[f.speciesId];
  return {
    address,
    published: true,
    design: wornDesign(record.design, progress),
    fish: shown,
    records: { overall: progress.best, species },
    updatedAt: record.updatedAt,
  };
}
