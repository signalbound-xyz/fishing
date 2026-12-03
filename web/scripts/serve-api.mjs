#!/usr/bin/env node
// Runs the game's functions (the same files Vercel serves from api/) on this machine, for development and for
// rehearsals against a fork:
//
//   /api/daily-reward   the reward verifier       (DAILY_REWARDS.md)
//   /api/room           the Trophy Room service   (TROPHY_ROOM.md)
//   /api/share          the share pages of the rooms
//
// Each reads the same environment as the deployed function, for example:
//
//   DAILY_REWARD_SIGNER_KEY=0x… DAILY_REWARD_RPC_URL=http://127.0.0.1:8545 DAILY_REWARD_CONTRACT=0x… pnpm api:dev
//   TROPHY_ROOM_FILE=.rooms/rooms.json TROPHY_ROOM_SESSION_SECRET=<32+ characters> TROPHY_ROOM_ALLOW_ORIGIN=http://localhost:5173 pnpm api:dev
//
// and the game's dev server reaches them with DAILY_REWARD_PROXY=http://127.0.0.1:8787 pnpm exec vite.
// A key given here is a verifier key made for this, never a wallet that holds anything.
import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 8787);
const ROUTES = { '/api/daily-reward': '../api/daily-reward.js', '/api/room': '../api/room.js', '/api/share': '../api/share.js' };
const loaded = new Map();
/** A function is loaded when it is first asked for: one that is not configured costs nothing. */
const load = (path) => {
  if (!loaded.has(path)) loaded.set(path, import(ROUTES[path]).then((m) => m.default));
  return loaded.get(path);
};

createServer(async (req, res) => {
  try {
    const path = (req.url ?? '/').split('?')[0];
    if (!ROUTES[path]) return void res.writeHead(404).end();
    const fn = await load(path);
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    // behind the game's dev server the address the browser used is in the forwarded headers (vite: xfwd)
    const host = req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost';
    const proto = req.headers['x-forwarded-proto'] ?? 'http';
    const out = await fn.fetch(new Request(`${proto}://${host}${req.url ?? '/'}`, { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  } catch (e) {
    console.error('[api]', e);
    res.writeHead(500).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`[api] functions on http://127.0.0.1:${port}: ${Object.keys(ROUTES).join(', ')}`));
