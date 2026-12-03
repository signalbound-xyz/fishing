# Public Trophy Rooms

A player's Trophy Room is the wall of fish they saved (☆ Save). This document describes how a room is kept for
the account instead of one browser, how it becomes public, and what has to be set up for that to work.

Nothing here touches the contracts, the economy or fishing. A room is a list of NFT ids, a cosmetic design and a
"published" flag.

## What a player sees

| Where | What |
| --- | --- |
| Collection → Trophy Room | the room, its design picker, and one line that says whose the room is: this browser's, the account's (synced), or public |
| `Sync across devices` | signs one sign-in message (not a transaction) and keeps the saved fish for the account |
| `Publish my Trophy Room` | explains what becomes visible, then makes the room public; `Unpublish` takes it back |
| `View public room`, `Copy link` | the room as others see it, and its address |
| `#/angler/0x…` | anybody's public room: no wallet and no sign-in needed |
| Season Hunt winner, weekly log, legacy tournament tables | the account's name leads to its room (`src/play/ui/accountLink.ts`); the block explorer is a second link |

A visitor never sees a control that changes a room. The owner, opening their own public room, gets one link back
to the place where it is edited.

## Addresses

| Address | What answers |
| --- | --- |
| `https://<site>/#/angler/0x<40 hex>` | the room inside the game (client-side route) |
| `https://<site>/angler/0x<40 hex>` | the share page: HTML with the link preview, which sends a browser on to the address above. This is what `Copy link` gives when the host serves it |
| `GET /api/room?address=0x…` | the public room as JSON, or `{ address, published: false }` |
| `POST /api/room` | the owner's own room: `challenge`, `login`, `state`, `sync`, `settings`, `logout` |
| `GET /api/share?address=0x…&image=1` | the preview picture (PNG, 1200×630) |

An address that is not `0x` and forty hex digits gets a friendly "not an angler's address" page. A room that is
not published, and an account that never made one, look exactly the same: "no public Trophy Room".

## Storage

One small record per room, in a key-value store:

```
room:{chainId}:{fish collection}:{address}  →  { v: 1, saved: ["71", "70", …], design: "wood", published: false, updatedAt: 1796298346930 }
nonce:{nonce}                               →  the sign-in challenge it belongs to, for five minutes
```

That is everything that is stored. The species, weight, quality, water, date and value of a fish are **not**
copied: they are read from the chain (`GameLens.keepnet`) every time a room is shown, for a few seconds cached in
the function's memory. So a fish that was sold, transferred or burned is simply not in the room, whatever the
record says, and nothing has to be cleaned up when it leaves.

The store is reached through three operations (`src/server/roomStore.ts`): `get`, `swap` (write only if the key
still holds what was read: compare-and-set) and `take` (read and delete in one step). Three stores stand behind
them:

- **Upstash Redis over REST** in production. It is what Vercel's storage integration provides; a request is one
  HTTPS call, so the function needs no driver and no connection pool. A room is at most about 14 kB (2,000 ids,
  `MAX_SAVED`) and typically well under 1 kB; a public view costs one `GET`, a change costs a `GET` and an `EVAL`.
  The free plan is far more than a testnet game needs; check Upstash's current limits before relying on that.
- **A JSON file** for development (`TROPHY_ROOM_FILE`). One process, one writer. Never for a deployed function.
- **A Map** in the tests.

### Two devices at once

A change is told as what was done (`add` these ids, `remove` those), never as the whole list, and it is written
with compare-and-set: if another device changed the record in between, the service reads it again and applies
the change on top (up to five tries, then `busy`, and the page retries). Neither device can silently overwrite
the other: both changes land, in the order they arrived.

## Authentication

**An address in a request proves nothing.** To change a room the page must prove it speaks for the account:

1. `challenge`: the service makes a sign-in message in the EIP-4361 style (site, address, chain id, a random
   nonce, issue and expiry times) and remembers the nonce for five minutes.
2. The wallet signs it through Fluent Connect (`widget.signMessage`): an ordinary personal signature, not a
   transaction. The player starts this with a button; it is never asked for unasked.
3. `login`: the service takes the nonce back (read-and-delete, before anything is checked, so it can never be
   used twice), rebuilds the message itself and asks the chain whether the signature is that account's
   (`verifyMessage` in viem): ECDSA for an external wallet, **ERC-1271 for a smart account such as a Fluent ID**,
   ERC-6492 for a smart account that is not deployed yet. There is no EOA-only shortcut.
4. A good signature buys a session: `{ address, chain, expiry }` signed with HMAC-SHA256
   (`TROPHY_ROOM_SESSION_SECRET`), in the cookie `tr_session` (`HttpOnly`, `SameSite=Strict`, `Secure` on HTTPS,
   `Path=/api/room`, 30 days). Page scripts cannot read it.

Every changing request must also carry the header `x-trophy-room: 1` and come from the site's own origin (or one
listed in `TROPHY_ROOM_ALLOW_ORIGIN`), so another site cannot make a signed-in browser change a room. A session
is bound to one address: asking for another account's room with it is refused (`wrong_account`).

What the server never receives: a private key, the Fluent/Privy session or token, an email, any identifier of
the wallet provider. The Fluent auth token (`getAuthToken`) is deliberately not used: its subject is an opaque
per-app id, not the address.

### What is checked on the server, always

| Thing | Check |
| --- | --- |
| Saving a fish | the id must be in the account's keepnet on the chain right now; others are dropped and reported back (`rejected`) |
| Showing a room | saved ids ∩ the keepnet, read at that moment. A failed chain read answers "try again"; it never shows a stale room and never empties one |
| Choosing a design | the unlock is computed from `GameLens.playerView` (`dexCount`, `legends`). A flag from the page is not looked at |
| Wearing a design | checked again on every public view: a design that is no longer unlocked is drawn as the Wooden Room |
| Publishing | the session's own address only |

### What a public answer contains

The address, the design, the saved fish as the chain describes them, which of them are the owner's records (from
the game contract's own record fields), the time of the last change, and the share address. Nothing else: no
session data, no balances, no fish that were not saved, no preferences.

## Migration from the browser-only room

Before this, the stars lived in `localStorage` only (`onchain-fishing:prefs:{chainId}:{collection}:{address}`).
They still do: the game reads them from there, at once and offline, and nothing changes for a player who never
presses `Sync across devices`.

- The first time a browser syncs an account it sends **every** star it has. They join whatever the account
  already keeps from another device (a union; nothing is dropped except fish the account no longer holds).
- The browser's list is replaced only by an answer the service really gave. A failed sync changes nothing here.
- Changes made while the service cannot be reached wait in this browser
  (`onchain-fishing:room-sync:{chainId}:{collection}:{address}`) and are sent again. The room line says
  `Not synced` with `Try again`; saving and removing keep working locally meanwhile.
- **Nothing becomes public by migrating.** A synced room is private. Publishing is a separate button with a
  dialog that lists what will be visible.

## Designs

Three cosmetic designs (`src/game/room.ts`). They follow achievements the game already has, counted by the game
contract; there is no room level, no currency, nothing to buy, and no effect on fishing.

| Design | Unlocked by |
| --- | --- |
| Wooden Room | every angler |
| Master Angler Room | 10 species discovered ("10 species") |
| Legendary Room | 20 species discovered, at least one of them Legendary or Mythic ("20 species" and "Legend hunter") |

In the Legendary Room the frames of Legendary and Mythic fish glow (still with `prefers-reduced-motion`).

## Link previews

The game is a single page with its rooms behind `#/…`. A crawler that builds a link preview does not run
scripts and never sees the part after `#`, so changing meta tags in the page would do nothing. The smallest thing
that works reliably is a real address that answers with the tags already in the HTML:

- `/angler/0x…` is rewritten (`vercel.json`) to the function `api/share.js`, which returns a few lines of HTML:
  Open Graph and Twitter tags (title, description, picture) and a redirect to `#/angler/0x…` for a person.
- The picture is drawn by the same function from the game's own pixel art (`src/game/fishPixels.ts`) and encoded
  as PNG with `node:zlib`. No image library, no headless browser, no external service.
- An unpublished room, an account without one, and a room that cannot be read right now all get the game's
  generic title and picture, with nothing about the owner.

Networks keep their own copy of a preview once they have fetched it. After `Unpublish` this site stops serving
the room at once, but a preview a network already stored may live on there for a while; that is outside this
site's control and is the usual behaviour of link previews.

## Setting it up on Vercel

Until this is done the site works as before: rooms stay in the browser, the room line says so, and `/api/room`
answers `not_configured`.

1. **Create the store.** Vercel dashboard → the project → Storage → Create → Upstash → Redis. Pick the region
   nearest to the functions, connect it to the project for Production (and Preview if wanted). The integration
   adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` to the project's environment. (An Upstash database created
   directly at upstash.com works too: copy its REST URL and token into `UPSTASH_REDIS_REST_URL` and
   `UPSTASH_REDIS_REST_TOKEN`.)
2. **Create the session secret.** Generate one locally and add it as `TROPHY_ROOM_SESSION_SECRET` (Production,
   marked Sensitive):

   ```bash
   openssl rand -hex 32
   ```

3. **Redeploy** (environment variables apply to new deployments only).
4. **Check.** `https://<site>/api/room?address=0x0000000000000000000000000000000000000001` answers
   `{"address":"0x…","published":false}`. In the game, the room line offers `Sync across devices`.

### Environment

| Variable | Needed | What |
| --- | --- | --- |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | yes (or the `UPSTASH_REDIS_REST_*` pair) | the store |
| `TROPHY_ROOM_SESSION_SECRET` | yes | at least 32 characters; signs the sessions. Changing it signs everybody out and loses nothing |
| `TROPHY_ROOM_CHAIN_ID` | no (20994) | the chain whose deployment (`deployments/*.json`) is served |
| `TROPHY_ROOM_RPC_URL` | no | an RPC other than the chain's public one |
| `TROPHY_ROOM_SESSION_DAYS` | no (30) | how long a session lasts, 1 to 90 |
| `TROPHY_ROOM_ALLOW_ORIGIN` | no | other origins that may use the service, comma separated (a game hosted elsewhere) |
| `TROPHY_ROOM_SHARE_PAGES` | no | `0` on a host without the `/angler/…` rewrite: links then point at `#/angler/…` |
| `TROPHY_ROOM_FILE` | development only | the JSON file store |
| `VITE_TROPHY_ROOM_API` (build time) | no (`/api/room`) | where the page finds the service, for a game hosted apart from it. Cross-site hosting also needs the cookie to be allowed by the browser; same-origin is the supported setup |

None of these is a wallet key. Nothing here can move funds or sign for a player.

### On this machine

```bash
TROPHY_ROOM_FILE=.rooms/rooms.json TROPHY_ROOM_SESSION_SECRET=$(openssl rand -hex 32) TROPHY_ROOM_ALLOW_ORIGIN=http://localhost:5173 pnpm api:dev
```

```bash
DAILY_REWARD_PROXY=http://127.0.0.1:8787 pnpm exec vite --port 5173 --strictPort
```

The dev server forwards `/api/*` and `/angler/0x…` to the local functions. `.rooms/` is ignored by git.

## Limits and what is not done

- A room keeps at most 2,000 fish (`MAX_SAVED`); one request adds or removes at most 500.
- Sessions are stateless: `logout` clears the cookie, and there is no server-side list of sessions to revoke one
  by one. Rotating the secret ends them all.
- The request limits (120 a minute per client, 12 sign-ins) are kept in the function's memory, per instance: a
  brake, not a wall.
- A public view reads the chain. If the RPC is down, rooms answer "try again" instead of showing old data.
- The room shows what the account holds. The star still does not lock the NFT (as before): a fish traded outside
  the game leaves the room by itself.

## Backlog (documented, not built)

These were considered and deliberately left out of this change. None of them needs a contract.

- **Admire**: a signed-in visitor leaves one "admire" on a room or a fish. Needs a counter per room with one mark
  per account (a set, or a HyperLogLog), the same session as above, and a decision about showing counts
  ("do not display invented statistics" means the number must come from the store, never from the page).
- **Featured collections**: a hand-picked or rule-picked row of rooms on the landing page. Needs an index of
  published rooms (today there is none on purpose: rooms are found by address only), and moderation of what is
  featured.
- **Public trophy achievements**: badges on a public room for things the chain already proves (all species of a
  water, a Mythic, a season's prize fish). Read-only from `playerView`; the only work is the design.
- **Friends / following**: a private list of accounts whose rooms a player wants to find again. Kept per account
  in the same store. A public follower graph, feeds and notifications are a social network and stay out.
