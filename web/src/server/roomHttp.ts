/**
 * The Trophy Room service as an HTTP endpoint (web/api/room.js on Vercel, `pnpm api:dev` on this machine).
 *
 *   GET  /api/room?address=0x…                         a published room, for anybody; `published: false` otherwise
 *   POST /api/room  { op: "challenge", address }        a sign-in message to sign
 *   POST /api/room  { op: "login", address, nonce, signature }    opens a session (an HttpOnly cookie)
 *   POST /api/room  { op: "state", address }            the owner's room
 *   POST /api/room  { op: "sync", address, add, remove } saves and removes fish
 *   POST /api/room  { op: "settings", address, published?, design? }
 *   POST /api/room  { op: "logout" }
 *
 * Every POST must come from the game's own page: it carries a header a form cannot send (`x-trophy-room`), and its
 * Origin must be the endpoint's own or one the host allows. The session cookie is SameSite=Strict on top of that,
 * so another site can neither read a room's private state nor change it. Configuration is the host's environment,
 * read once (web/TROPHY_ROOM.md lists it); the session secret and the store token are used here and nowhere else.
 */
import { parseAddress } from '../game/room';
import { deployments } from '../generated/deployments';
import { rateLimiter } from './dailyReward';
import { RoomError, challenge, login, ownerRoom, publicRoom, requireOwner, sessionOf, settings, sync, type OwnerRoom, type RoomService, type Session } from './room';
import { roomChain } from './roomChain';
import { fileStore, upstashStore, type RoomStore } from './roomStore';

type Env = Record<string, string | undefined>;
type Address = `0x${string}`;

const RPC: Record<number, string> = { 20994: 'https://rpc.testnet.fluent.xyz', 25363: 'https://rpc.fluent.xyz' };
export const COOKIE = 'tr_session';

export interface RoomSetup {
  service: RoomService;
  /** Origins besides the endpoint's own that the page may be served from (development behind a proxy). */
  allowOrigins: string[];
  /** Does this host serve the share pages (`/angler/0x…`, server/share.ts)? */
  sharePages: boolean;
}

const int = (raw: string | undefined, fallback: number, min: number, max: number): number => {
  const n = Number(raw);
  return raw !== undefined && raw !== '' && Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};

/** The store this environment names, or null. A JSON file is for development only. */
export function storeFrom(env: Env): RoomStore | null {
  const url = env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return upstashStore(url, token);
  const path = env.TROPHY_ROOM_FILE;
  if (!path) return null;
  // loaded on first use: a deployed function never touches the disk
  const fs = (): Promise<typeof import('node:fs/promises')> => import('node:fs/promises');
  return fileStore(path, {
    readFile: async (p, enc) => (await fs()).readFile(p, enc),
    writeFile: async (p, data) => (await fs()).writeFile(p, data),
    rename: async (a, b) => (await fs()).rename(a, b),
    mkdir: async (p, o) => (await fs()).mkdir(p, o),
  });
}

/** The service this environment describes, or what is missing. */
export function roomSetupFrom(env: Env): RoomSetup | { missing: string } {
  const chainId = int(env.TROPHY_ROOM_CHAIN_ID, 20994, 1, 2 ** 31);
  const d = deployments[String(chainId)];
  if (!d) return { missing: `no deployment for chain ${chainId}` };
  const store = storeFrom(env);
  if (!store) return { missing: 'a store: KV_REST_API_URL and KV_REST_API_TOKEN (or TROPHY_ROOM_FILE in development)' };
  const secret = env.TROPHY_ROOM_SESSION_SECRET?.trim();
  if (!secret || secret.length < 32) return { missing: 'TROPHY_ROOM_SESSION_SECRET (at least 32 characters)' };
  const rpcUrl = env.TROPHY_ROOM_RPC_URL ?? RPC[chainId];
  if (!rpcUrl) return { missing: 'TROPHY_ROOM_RPC_URL' };
  return {
    service: {
      store,
      chain: roomChain({ chainId, rpcUrl, lens: d.lens, collection: d.fish }),
      secret,
      now: () => Date.now(),
      sessionSeconds: int(env.TROPHY_ROOM_SESSION_DAYS, 30, 1, 90) * 86_400,
      challengeSeconds: 300,
    },
    allowOrigins: (env.TROPHY_ROOM_ALLOW_ORIGIN ?? '')
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    sharePages: env.TROPHY_ROOM_SHARE_PAGES !== '0',
  };
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const failure = (status: number, code: string, message: string, headers: Record<string, string> = {}): Response => json(status, { error: { code, message } }, headers);

function cookieOf(request: Request): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) return rest.join('=');
  }
  return null;
}

const setCookie = (value: string, maxAge: number, secure: boolean): string => `${COOKIE}=${value}; Path=/api/room; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;

export const shareUrlOf = (origin: string, address: string): string => `${origin}/angler/${address}`;

export interface RoomHandlerOptions {
  now?: () => number;
  /** Requests per minute from one client; sign-ins per minute from one client. */
  perClient?: number;
  signIns?: number;
}

/** `setup` is a function so that a host that is not configured still answers, with a clear refusal. */
export function createRoomHandler(setup: () => RoomSetup | null, opts: RoomHandlerOptions = {}): (request: Request) => Promise<Response> {
  const now = opts.now ?? Date.now;
  const clientOk = rateLimiter(opts.perClient ?? 120, 60_000, now);
  const signInOk = rateLimiter(opts.signIns ?? 12, 60_000, now);

  return async (request) => {
    const url = new URL(request.url);
    const client = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
    if (!clientOk(client)) return failure(429, 'rate_limited', 'Too many requests. Wait a minute and try again.', { 'retry-after': '60' });
    if (request.method !== 'GET' && request.method !== 'POST') return failure(405, 'bad_request', 'GET a room, or POST a change to your own.', { allow: 'GET, POST' });

    const s = setup();
    if (!s) return failure(503, 'not_configured', 'Public Trophy Rooms are not switched on yet.');
    const svc = s.service;

    // the page's origin: its own word in a browser, checked against what this host serves
    const own = `${request.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '')}://${request.headers.get('x-forwarded-host') ?? url.host}`;
    const asked = request.headers.get('origin')?.replace(/\/+$/, '') ?? null;
    const allowed = asked === null || asked === own || asked === url.origin || s.allowOrigins.includes(asked);
    const origin = asked && allowed ? asked : own;

    try {
      if (request.method === 'GET') {
        const address = parseAddress(url.searchParams.get('address'));
        if (!address) return failure(400, 'bad_address', 'That is not an account address.');
        const room = await publicRoom(svc, address);
        return json(200, room.published && s.sharePages ? { ...room, shareUrl: shareUrlOf(origin, address) } : room);
      }

      // a change: only from the game's own page
      if (!allowed || request.headers.get('x-trophy-room') !== '1') return failure(403, 'forbidden', 'This request did not come from the game.');
      let body: Record<string, unknown>;
      try {
        const text = await request.text();
        if (text.length > 40_000) throw new Error('too long');
        const parsed = JSON.parse(text) as unknown;
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('not an object');
        body = parsed as Record<string, unknown>;
      } catch {
        return failure(400, 'bad_request', 'Send JSON.');
      }
      const secure = origin.startsWith('https://');
      const op = body.op;
      if (op === 'logout') return json(200, { ok: true }, { 'set-cookie': setCookie('', 0, secure) });

      const address = parseAddress(body.address) as Address | null;
      if (!address) return failure(400, 'bad_address', 'That is not an account address.');
      const answer = (room: OwnerRoom, session: Session, headers: Record<string, string> = {}): Response =>
        json(200, { room, session: { expiresAt: session.expiresAt }, ...(s.sharePages ? { shareUrl: shareUrlOf(origin, address) } : {}) }, headers);

      if (op === 'challenge') {
        if (!signInOk(client)) return failure(429, 'rate_limited', 'Too many sign-in attempts. Wait a minute and try again.', { 'retry-after': '60' });
        return json(200, await challenge(svc, address, origin));
      }
      if (op === 'login') {
        if (!signInOk(client)) return failure(429, 'rate_limited', 'Too many sign-in attempts. Wait a minute and try again.', { 'retry-after': '60' });
        const session = await login(svc, address, String(body.nonce ?? ''), String(body.signature ?? ''));
        return answer(await ownerRoom(svc, address), session, { 'set-cookie': setCookie(session.token, svc.sessionSeconds, secure) });
      }

      const session = await sessionOf(svc, cookieOf(request));
      requireOwner(session, address);
      if (op === 'state') return answer(await ownerRoom(svc, address), session!);
      if (op === 'sync') return answer(await sync(svc, address, body.add, body.remove), session!);
      if (op === 'settings') return answer(await settings(svc, address, { published: body.published, design: body.design }), session!);
      return failure(400, 'bad_request', 'There is no such operation.');
    } catch (e) {
      if (e instanceof RoomError) return failure(e.status, e.code, e.message);
      console.error('[room]', e instanceof Error ? e.message : e);
      return failure(500, 'failed', 'Something went wrong. Nothing was changed.');
    }
  };
}
