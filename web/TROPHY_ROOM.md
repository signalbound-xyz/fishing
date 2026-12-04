# Trophy Rooms

A player's Trophy Room is the wall of fish they saved (☆ Save). A room can be kept **onchain** for the account, so
it is the same on every device, and published as a page anybody can open.

There is no server behind it and nothing to configure: a room lives in a contract of its own
(`contracts/src/TrophyRooms.sol`), a change is a transaction of the account, and whoever shows a room reads it
from the chain. The game contracts are not touched; a room is a list of NFT ids, a cosmetic design and a
"published" flag, with no effect on fishing or the economy.

| | Fluent Testnet (20994) |
| --- | --- |
| `TrophyRooms` | `0x51CB01B74741819EabD79B55FCD158b9DB3fc5Eb` (`trophyRooms` in `deployments/20994.json`) |

## What a player sees

| Where | What |
| --- | --- |
| My Room → Trophy Room (`#/room`) | the room on a page of its own, full width: the wall, the design picker folded under `Room settings`, and one line, always on the page, that says where the room is kept (this browser, onchain, or onchain and public) and anything that failed |
| `Keep it onchain` | explains that a chain is public, then sends everything saved in this browser to the account's room in one transaction |
| ☆ / ★ on a fish, afterwards | a transaction a moment later (a burst of stars is one) |
| `Publish my Trophy Room` | explains what the page shows, then one transaction; `Unpublish` takes the page down |
| `View public room`, `Copy link` | the room as others see it, and its address |
| `#/angler/0x…` | anybody's public room: no wallet and no sign-in needed |
| Season Hunt winner, Leaderboard (`#/ranks`), legacy tournament tables | the account's name leads to its room (`src/play/ui/accountLink.ts`); the block explorer is a second link |

A visitor never sees a control that changes a room. The owner, opening their own public room, gets one link back
to the place where it is edited (`Manage my room`, to `#/room`). Both rooms are drawn by the same code (`gallery`
in `src/play/ui/trophyRoom.ts`): the same frames, sorting, filters and paging, so the public page is the owner's
room without the owner's buttons.

## Addresses

| Address | What answers |
| --- | --- |
| `https://<site>/#/angler/0x<40 hex>` | the room inside the game (client-side route), read from the chain by the visitor's browser |
| `https://<site>/angler/0x<40 hex>` | the share page: HTML with the link preview, which sends a browser on to the address above. This is what `Copy link` gives |
| `GET /api/share?address=0x…&image=1` | the preview picture (PNG, 1200×630) |

An address that is not `0x` and forty hex digits gets a friendly "not an angler's address" page. A room that is
not published, and an account that never made one, look exactly the same: "no public Trophy Room".

## The contract

`TrophyRooms` keeps, per account: the ids of the saved fish (at most 256), a design number, a `published` flag and
the time of the last change. It has no owner, no settings, no upgrade and holds nothing of value.

```solidity
function update(uint256[] add, uint256[] remove) external;   // the sender's room: removes, then adds
function setPublished(bool published) external;
function setDesign(uint8 design) external;                   // 0 wood, 1 master, 2 legend
function roomOf(address angler) external view
    returns (bool published, uint8 design, uint40 updatedAt, uint256[] ids, bool[] held);
```

- **Who may change a room**: only the account itself. `msg.sender` is the angler; there is no other way to name a
  room in a write. A Fluent ID (a smart account) and an external wallet are the same to it.
- **Ownership on write**: a fish is saved only if `FishNFT.ownerOf(id)` is the sender at that moment. A fish that
  is not the sender's (or does not exist) is skipped, not reverted, so that a batch made a moment ago still goes
  through; the page reads the room back and tells the player which stars did not stick.
- **Ownership on read**: `roomOf` checks every saved fish again and marks the ones the account still holds. A fish
  that was sold (burned), transferred or put on the marketplace is not shown. It stays in the list until its
  angler removes it; the page clears such fish out with the next change it sends.
- **Two devices at once**: a change is what was done (`add` these, `remove` those), never the whole list, and the
  chain puts transactions in order. Neither device can overwrite the other.
- **Designs** are not checked by the contract: it stores the owner's wish. Which designs an account has earned is
  the game's knowledge, and every reader checks the wish against it (below). This keeps the contract independent
  of the game, which is upgradeable and whose lens changes address with each release.

Tests: `contracts/test/TrophyRooms.t.sol` (against the real game: fish are caught, sold, listed and transferred by
the game's own contracts). Deployment and status: `contracts/script/TrophyRooms.s.sol`.

## What is public

Everything a chain records is readable by anyone, and the game says so before the first fish goes there
(`Keep it onchain` opens with that explanation). So:

- a room that is **not kept onchain** is in the player's browser and nowhere else;
- a room **kept onchain** is the account's list of saved fish in a public contract;
- a **published** room is, in addition, shown by the game as a page and described in link previews.

`published` is the owner's switch for the page, not a privacy lock: the game, its share pages and its preview
pictures show only published rooms, and `Unpublish` takes them down at once, but what the chain has recorded
stays readable there. Nothing but fish ids, a design number and that flag is ever written: no email, no session,
no identifier of the wallet provider, no balances, no fish that were not saved.

## How a room is read

`src/roomRead.ts`, used by the page (with the visitor's own RPC connection) and by the share pages alike:

1. `TrophyRooms.roomOf(owner)`: published or not, the design wished for, the saved fish and which are still held.
   An unpublished room stops here.
2. `GameLens.keepnet(owner)`: the fish the account holds, with species, weight, quality, water, date and value.
   Only fish that are in both are shown. Nothing about a fish is ever copied anywhere.
3. `GameLens.playerView(owner)`: what the account has discovered (which unlocks designs) and its records.

A room is read when its page is opened, again every time the page is come back to, and every 20 seconds while
it stays open, so a fish saved, a `Publish` or an `Unpublish` shows up without a reload. A read that fails on
opening shows "try again"; a failed background read keeps what is on screen until the next one.

## Moving from the browser-only room

Before this, the stars lived in `localStorage` only (`onchain-fishing:prefs:{chainId}:{collection}:{address}`).
They still do: the game reads them from there at once, and nothing changes for a player who never presses
`Keep it onchain`.

- **Nothing goes onchain unasked.** A room goes onchain when its player chooses so, after the explanation. Opening
  the page never sends a transaction.
- The first save sends **every** star this browser has, in one transaction (several for a room of more than a
  hundred fish).
- On a second device the account's room simply appears: it is read from the chain. Stars that only that browser
  has are shown as "not onchain yet" with a `Save onchain` button; they are not sent by themselves.
- This browser's list is replaced only by what the chain really holds, with the changes still waiting here on
  top. A transaction that was refused or failed leaves them waiting
  (`onchain-fishing:room-sync:{chainId}:{collection}:{address}`): the line says `Not saved onchain` with
  `Try again`, and saving and removing keep working locally meanwhile.
- **Nothing is published by moving.** A room kept onchain has no page until `Publish`.
- **A chain that did not answer is not a room in the browser.** On a browser that never linked this account, a
  failed first read is its own state (`unread`): the page says it is not known yet whether the account keeps a
  room onchain, offers `Try again`, reads again quietly, and does not offer `Keep it onchain` meanwhile. Only an
  answer from the chain that the account has no room makes it a room of this browser.
- **More stars than the room holds.** The contract keeps 256 fish. Stars beyond that are not sent and not dropped:
  they stay starred (and protected from selling) in this browser, the page says once how many do not fit, and one
  of them takes the place of a trophy as soon as one is removed (`planRoom`). The public page shows only what is
  onchain.
- **Answers out of order.** A public room is read again while it is open; an answer that arrives after a newer
  one, or for an angler who is no longer on screen, is dropped (`src/game/latest.ts`). A failed background read
  keeps the room on screen and marks it "Not up to date".

The logic is `src/play/roomSync.ts` (pure, tested against a model of the contract); its wiring to the wallet and
the chain is `src/play/room.ts`.

## Designs

Three cosmetic designs (`src/game/room.ts`). They follow achievements the game already has, counted by the game
contract (`Player.dexCount`, `Player.legends`); there is no room level, no currency, nothing to buy, and no effect
on fishing.

| Design | Unlocked by |
| --- | --- |
| Wooden Room | every angler |
| Master Angler Room | 10 species discovered ("10 species") |
| Legendary Room | 20 species discovered, at least one of them Legendary or Mythic ("20 species" and "Legend hunter") |

The picker offers only what the account's own chain state unlocks, and **every reader checks again**: a room is
drawn in the wished design only if `playerView` says the account has earned it, otherwise as the Wooden Room. A
design number written to the contract by hand changes nothing a visitor sees. In the Legendary Room the frames of
Legendary and Mythic fish glow (still with `prefers-reduced-motion`).

## Link previews

The game is a single page with its rooms behind `#/…`. A crawler that builds a link preview does not run scripts
and never sees the part after `#`, so changing meta tags in the page would do nothing. The smallest thing that
works reliably is a real address that answers with the tags already in the HTML:

- `/angler/0x…` is rewritten (`vercel.json`) to the function `api/share.js`, which returns a few lines of HTML:
  Open Graph and Twitter tags (title, description, picture) and a redirect to `#/angler/0x…` for a person.
- The function reads the room from the chain as above and keeps nothing. The picture is drawn from the game's own
  pixel art (`src/game/fishPixels.ts`) and encoded as PNG with `node:zlib`: no image library, no headless browser,
  no external service.
- An unpublished room, an account without one, and a room that cannot be read right now all get the game's
  generic title and picture, with nothing about the owner.

This function is the only server-side part, and it is optional: without it (a static host) the game still shows
every room, links are `…/#/angler/0x…`, and only the previews are missing. Networks keep their own copy of a
preview once they have fetched it; after `Unpublish` this site stops serving the room at once, but a stored
preview may live on at the network for a while.

## Deploying

Nothing to provision: no database, no secret, no environment variable is required.

```bash
forge script script/TrophyRooms.s.sol --sig "deploy()" --rpc-url fluent_testnet --broadcast --private-key <any funded key>
```

```bash
pnpm sync
```

The script (run in `contracts/`) writes `trophyRooms` to `deployments/<chainId>.json` and refuses to run where
one is already recorded: a second deployment would start every room from nothing. `pnpm sync` (in `web/`) gives
the page the address and the ABI; then `pnpm build:api` and publish the page. On a network without the contract
the game works as before, with rooms in the browser.

Optional settings of the share function: `TROPHY_ROOM_CHAIN_ID` (default 20994) and `TROPHY_ROOM_RPC_URL` (an RPC
other than the chain's public one).

## Limits and what is not done

- A room keeps at most 256 fish (`MAX_SAVED` in the contract); one transaction adds or removes at most 100
  (about 53k gas per fish saved). The page shows `n/256 onchain` when the room is nearly full, and what does not
  fit stays in the browser (above).
- Every change is a transaction: it needs the wallet's confirmation and gas, like a cast. Stars given in quick
  succession go as one.
- A star still does not lock the NFT (as before): a fish traded outside the game leaves the room by itself.
- The contract is not upgradeable. Changing its rules means a new contract and rooms that start empty.

## Backlog (documented, not built)

These were considered and deliberately left out. None of them needs a change to the game.

- **Admire**: a signed-in visitor leaves one "admire" on a room: a small contract (or a function here) with one
  mark per account and a counter. The number shown must come from the chain, never from the page.
- **Featured collections**: a row of rooms on the landing page. Rooms are found by address only today; a list of
  published rooms can be built from the `Published` events, and what is featured needs moderation.
- **Public trophy achievements**: badges on a public room for things the chain already proves (all species of a
  water, a Mythic, a season's prize fish). Read-only from `playerView`; the only work is the design.
- **Friends / following**: a list of accounts whose rooms a player wants to find again, kept in the browser or
  onchain. A public follower graph, feeds and notifications are a social network and stay out.
