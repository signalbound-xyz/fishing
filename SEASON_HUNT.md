# Season Hunt

One target fish, one BLEND prize, and the first angler to hook the fish, on a cast that also ends with a landed
fish, takes all of it. Rods, lures and waters change the chance; nothing guarantees it. Seasons are run as **weekly seasons**: three hunts one after another,
each with its own fish, rules and prize (see [Weekly seasons](#weekly-seasons)). Season Hunt is the game's
competition; the tournaments of `Tournaments.sol` are kept as they are on the chain and are no longer in the
navigation (see [Legacy tournaments](#legacy-tournaments)).

This file is the design, the security assessment, the deployment instructions and the list of what must change
before a public launch. The balance numbers are in [web/SEASON_HUNT_BALANCE.md](web/SEASON_HUNT_BALANCE.md); the
upgrade-safety report is the "season hunt" section of [contracts/UPGRADES.md](contracts/UPGRADES.md).

**Status: version 2 is the hunt on Fluent Testnet since 3 December 2026, with prizes of test tokens only.** The
game (release 006, with the reel judge attached) listens to `SeasonHunt`
`0xDd9D5b9ef9C5Aef3b06e8E8Ffc1E9f5C0C06D050` (`VERSION` 2) on the drand beacon
`0x89FC0F3216f0a5fC1f8C2862C402fa45f816aA8b`: **hooking the target is not enough, the seasonal cast must also end
with a successfully landed fish.** The first hunt, `0xb09eA27cA0B980f4A1031FD19084F8EdA4dbe5E0` (live since 24
November 2026, the draw alone decided), is retired: it takes no more casts, nobody won there, and its 1,000 Mock
BLEND go back to their sponsor on that contract from 10 December 2026 00:00 UTC ("The move to version 2" under
[The deployment on Fluent Testnet](#the-deployment-on-fluent-testnet)). The first weekly season there, `2026-w49` "The First
Landing" (Golden Carp, Wels Catfish, Bluefin Tuna; 200, 300 and 500 Mock BLEND; free to enter), runs from 4 to
11 December 2026, 00:00 UTC. It is not ready for a prize of value: see
[Before a public launch](#before-a-public-launch).

| Piece | Where |
|---|---|
| The hunt: seasons, attempts, the winner, the escrow | `contracts/src/SeasonHunt.sol` (15,455 bytes, a plain contract) |
| Randomness | `contracts/src/HuntBeacon.sol` (the interface and the block-hash prototype), `contracts/src/DrandBeacon.sol` (drand, verified on chain) |
| The game's hook | `FishingGame.castFor`, `landFor`, `seasonHunt`, `setSeasonHunt` (+605 bytes) |
| Scripts | `contracts/script/SeasonHunt.s.sol`, `contracts/script/DrandProbe.sol`, `contracts/script/seasons/*.json`, `contracts/script/seasons/weeks/*.json` (weekly seasons) |
| Tests | `contracts/test/SeasonHunt.t.sol`, `SeasonHunt.invariant.t.sol`, `SeasonWeek.t.sol`, `DrandBeacon.t.sol`, and the hunt cases of `Upgrade.t.sol` |
| Client | `web/src/game/hunt.ts` (rules), `web/src/game/week.ts` (weekly seasons), `web/src/play/hunt.ts` (chain), `web/src/play/ui/hunt.ts` (page and pond strip) |
| Simulation | `web/sim/hunt.ts`, `web/sim/hunt.sim.ts` (`pnpm sim:hunt`); `web/sim/week.ts`, `web/sim/week.sim.ts` (`pnpm sim:week`) |

## How a season runs

1. **Announced.** The owner creates a season: name, target species, waters, dates, daily cap, base chance, bonus
   table, prize. The rules are stored once and can never be changed.
2. **Funded.** Anyone (the sponsor) deposits the whole prize before the start. An unfunded season never opens.
3. **Active.** A player casts through the hunt (`hunt.cast(seasonId, water)`). The hunt asks the game to make an
   ordinary cast for that player: the game charges the energy, wears the rod, uses the lure and later lands the
   ordinary catch exactly as for `game.cast`. The hunt numbers the cast as an attempt (`seq`) and remembers who
   made it, when, with which rod and lure, in which water.
4. **The draw.** Once the attempt's randomness exists, anyone can ask the contract whether the attempt hooked the
   target (`outcome`, a read). A miss needs no transaction. A hit is recorded with `settle(seasonId, seq, proof)`,
   which anyone may send for anyone.
5. **Winner found.** The lowest-numbered recorded hit holds the catch. Once its settle window is over it is final.
6. **Claim.** The winner calls `claim`: the whole prize, and a trophy fish of the target species minted into the
   game's own `FishNFT`.
7. **Expired.** If nobody hooked it by `end + settleWindow`, the sponsor takes the prize back (`reclaim`) or moves
   it into a later season (`rollOver`).

Statuses in the contract and on the page: Upcoming, Active, Closing (casting is over, late hits can still be
recorded), Winner found, Expired, Cancelled (called off before the start, or never funded).

MVP parameters, all of them per-season data and none hardcoded: 7 days, free entry, 20 attempts per wallet and UTC
day, one winner takes 100%, prize in escrow before the start. A season can also require a minimum level
(`minLevel`), restrict the rods that may be used (`rods`) and ask every wallet for a ticket (below), which are the
Sybil levers discussed further down.

**A season ticket (in the source, not on the chain yet).** `createTicketed(rules, ticket)` announces a season with
a price in PEARL that is final like its rules; `create(rules)` announces a free one, as before. In a ticketed
season a wallet calls `buyTicket(seasonId)` once, before its first seasonal cast: the hunt takes exactly that much
PEARL from the wallet and burns it. Nobody receives it, the owner cannot take it out, and it is not returned,
whoever wins. A ticket is sold only to a wallet that could cast at that moment (the season is funded and running,
nobody holds the catch, the wallet has the level), so nobody pays for a season that is already decided or not
open. `cast` without the ticket reverts with `TicketRequired` before anything is charged. `ticketsBurned` is the
running total. The hunt on Fluent Testnet is the first release and has no tickets; see "What is in the source and
not on the chain".

## Weekly seasons

A weekly season is three hunts announced together and fished one after another. **The contract knows nothing of
weeks and was not changed for them**: each hunt is an ordinary season of `SeasonHunt`, with its own target fish,
waters, bonus table, dates, escrowed prize, winner, claim and refund. A week is a grouping kept beside the
contracts, and it decides nothing: when a hunt runs, what it pays, who won and whether the prize was taken are
read from the contract.

| | Hunt 1 | Hunt 2 | Hunt 3 |
|---|---|---|---|
| Suggested days (UTC) | Monday, Tuesday | Wednesday, Thursday | Friday to Sunday |
| Difficulty | Easy | Medium | Hard |
| Share of the pool | 20% | 30% | 50% |

All of it is data of the week file: the start, the length, the hours of each hunt, the shares, the fish, the
waters and every number of the rules. Nothing of the schedule is in the code.

### The data model

| What | Where | Who writes it | What it holds |
|---|---|---|---|
| The week file | `contracts/script/seasons/weeks/<id>.json` | the organiser, by hand | `version`, `id`, `title`, `description`, `start` (UTC, `2026-12-07T00:00:00Z`), `days`, `totalPrizeBlend`, `settleWindowSeconds`, and three `hunts`: `name`, `description`, `difficulty`, `startHour`, `durationHours`, `prizeShare`, and the season's rules (`speciesId`, `waters`, `rods`, `minLevel`, `dailyAttempts`, `baseChance`, `maxBonus`, `rodBonus`, `lureBonus`, `waterBonus`); optionally `ticketPearl`, the hunt's ticket in whole PEARL (left out: free; refused on a hunt that sells no tickets) |
| The hunts | `SeasonHunt` on the chain | `createWeek` | three seasons with consecutive dates; rules final once created |
| The record | `deployments/weeks/<chainId>/<id>.json` | the script, from the chain | `version`, `id`, `chainId`, `seasonHunt`, `huntIds` (the three on-chain season ids, in order) |
| The registry | `web/src/generated/weeks.ts` | `pnpm sync`, from the two files above | per chain: the week's id, title, description, dates and `{seasonId, difficulty}` of each hunt |

The format is versioned (`version: 1`); a file or record of another version is refused, not guessed at. The
client groups the contract's seasons by the registry (`groupWeeks` in `web/src/game/week.ts`). A season that no
week claims is shown as a week of its own, with one hunt: that is how seasons from before weekly seasons, such as
"The Stray Taimen", stay on the page with their winners and their claims. A record that names a season the
contract does not have is shown as "Not on this network" and can never be cast into.

### How a week runs

- **A hunt starts at its own time, and at no other.** When the first fish is hooked on Monday morning, the first
  hunt is over and the page counts down to Wednesday; the second hunt is not brought forward. Its start is a
  timestamp in a season that already exists on the chain, so nobody can move it.
- **Each hunt has its own winner and its own prize.** The three prizes are three escrows, put up before each
  hunt's start. One angler may win more than one.
- **No rollover without the sponsor.** A hunt that nobody won pays nobody: its prize stays in the contract until
  its sponsor takes it back (`reclaim`) or moves it into a later season themselves (`rollOver`, sponsor only). The
  week tooling does neither.
- **An unfunded hunt never opens**, as for any season; the other two are not affected.

What a hunt's card says, from the contract's status and the clock (`cardStatus`):

| On the page | Means | In the contract |
|---|---|---|
| Upcoming | not started; nobody can cast | Upcoming |
| Active | casts are taken | Active |
| Pending finalization | casting is over, or the fish is hooked, and the result can still change | Closing, or Winner found inside its settle window |
| Winner found | it has a winner for good; the prize is the winner's to claim | Winner found, final |
| No winner | it ended and nobody hooked the fish; the prize is the sponsor's to take back | Expired |
| Called off | cancelled, or it started without its prize | Cancelled |

The week itself is Upcoming, Running, Finalizing (the last hunt is waiting for its result) or Over, and the page
counts down to the next thing that happens in it: the end of the hunt being fished, else the start of the next
hunt, else a result becoming final.

### Creating and funding a week

Nothing here is run by the application, by a schedule or by a build: an organiser runs these commands, and every
one that sends a transaction needs the owner's go-ahead. `<id>` is the file's name without `.json`.

1. **Write the week file.** Copy `contracts/script/seasons/weeks/2026-w49.json` (written for a version 2 hunt
   and a crowd of five; `2026-w50.json` is the older template the tests read), set the `id`, the `start` (in the
   future, at least ten minutes away when the first hunt is created) and the hunts. Take each hunt's `baseChance`
   from `cd web && pnpm sim:week` for the crowd expected (see the balance report); `pnpm test` checks the file's
   shape against the game's content (`validateWeek`).
2. **Check it against the chain.** Reads only, needs no key.
   ```bash
   WEEK=<id> forge script script/SeasonHunt.s.sol --sig "checkWeek()" --rpc-url fluent_testnet
   ```
   It refuses a file that does not have exactly three hunts, hunts that overlap, are out of order or leave the
   week, shares that do not add up to 100, a species, water or rod the game does not have, a settle window the
   beacon cannot serve, and a hunt that would run while any other live season of the contract does. It prints
   each hunt's dates and prize, whether it is on the chain already, and the BLEND still to be put up.
3. **Create the three hunts** (the owner's key). Their rules are final once mined. Refused when the sender does
   not own the hunt contract, when a hunt still to be created starts in less than ten minutes or more than 60
   days from now, and by the contract itself for rules it does not take (a chance above its limit among them).
   ```bash
   WEEK=<id> forge script script/SeasonHunt.s.sol --sig "createWeek()" --rpc-url fluent_testnet --broadcast --private-key <owner key>
   ```
4. **Fund them** (the sponsor's key), before the first hunt starts. This moves BLEND from the sender into escrow:
   the whole pool, approved for exactly that amount.
   ```bash
   WEEK=<id> forge script script/SeasonHunt.s.sol --sig "fundWeek()" --rpc-url fluent_testnet --broadcast --private-key <sponsor key>
   ```
   An owner who is also the sponsor can do 3 and 4 in one run with `--sig "announceWeek()"`.
5. **Record it.** `createWeek`, `fundWeek` and `announceWeek` write `deployments/weeks/<chainId>/<id>.json`
   themselves; `--sig "recordWeek()"` writes it again from the chain at any time and sends nothing.
6. **Ship the client.** `cd web && pnpm sync` joins the record and the week file into the registry; commit the
   record and the registry and publish the web build. Until then the three hunts are on the page as three
   single seasons, which is correct and merely ungrouped.

**Keys.** The scripts take the key from the command line (`--private-key`, or a keystore with `--account`); it is
never read from the week file, never written to the record and never printed. Do not put a key in a file of the
repository.

**Running it twice, and after a failure.** A hunt counts as created when the contract has a season that was not
called off with exactly the file's rules (compared by the hash of the whole rule set, dates included). `createWeek`
creates only the hunts that are missing and `fundWeek` funds only the ones with no prize, so a run that stopped
after the first or second transaction is finished by running the same command again, and a completed week run
again sends nothing. For the same reason a week file must not be edited after its first hunt is created: the
edited hunt would no longer be found, and the script refuses it because it overlaps the one already there. To
change a week that has not started, call its hunts off (`--sig "cancel()"` with `SEASON_ID`, then `reclaim` if
funded) and announce the corrected file.

**What the client must never do** is take the registry's word over the chain's: a cast is offered only for a hunt
the contract reports as running and funded (`takesCasts`), and the pond's hunt switch follows that, not the
calendar of the week file.

### Legacy tournaments

Season Hunt is the game's competition from here on, and **Tournaments** are no longer in the navigation. Nothing
was removed from the chain or from the build:

- `Tournaments.sol`, its proxy, its state, every result and every prize are untouched. No contract was
  redeployed, upgraded or reconfigured for this.
- The page is still there at `#/cup`, titled "Legacy tournaments", and linked from the Season Hunt page. A
  tournament that is running can be entered and fished there, standings and past results can be read, and a
  winner can still claim an outstanding prize with the same button as before.
- Nothing in the application or the tooling opens a tournament by itself, before or after this change;
  `contracts/new-tournament.sh` is still a command an organiser runs by hand. Stopping to run it is the whole of
  "no new standard tournaments".
- The weekly leaderboard stays under **Stats** as "My week", a personal record of the week's catches. It pays
  nothing and says so.

## Architecture

Three ways to build it were compared.

| | A. No change to the game | **B. A separate hunt behind a thin hook (built)** | C. Inside `FishingGame` |
|---|---|---|---|
| How a seasonal cast is made | The player casts in the game, then registers that cast with the hunt in a second transaction | One transaction to the hunt, which calls `game.castFor(player, water)` | One transaction to the game |
| Change to `FishingGame` | None | +605 bytes: two functions, one setter, one storage slot appended | Several kilobytes |
| Fits the 24,576-byte limit | Yes | Yes, 283 bytes left | **No**: the game had 888 bytes free |
| Energy, rod wear, lures | Charged by the game | Charged by the game, same code path as `cast` | Charged by the game |
| Player transactions per attempt | 2 (+1 for a hit) | 1 (+1 for a hit) | 1 (+1 for a hit) |
| Weak point | The registration must land before the cast's randomness block, 2 blocks later, or it could be made only for casts already known to be worth registering; a slow wallet review loses the attempt | The game trusts one address to cast for players and to mint a fish | Every hunt bug is a bug in the contract that holds all player progress |
| Trophy | Its own NFT, not a game fish | A real `FishNFT` fish | A real `FishNFT` fish |
| Trust added | None | The game's owner chooses the hunt; the hunt's code is immutable | None, but the upgrade surface grows |
| If the hunt has a bug | The game is untouched | The owner detaches it with one transaction; player progress cannot be affected | Needs a game upgrade |

**B is recommended and built.** It is the only one that both fits and keeps the rule "one cast is one
transaction". The hunt is a plain contract, not a proxy: nobody can change the code that holds a prize. It can be
replaced by deploying another and pointing `seasonHunt` at it; seasons already funded in the old one stay
claimable there.

### The hook

```solidity
address public seasonHunt;                                         // appended after energyGranter
function setSeasonHunt(address hunt) external onlyOwner;
function castFor(address player, uint8 locationId) external;       // only seasonHunt
function landFor(address player, FishNFT.Fish calldata f) external; // only seasonHunt
```

`cast` became a one-line wrapper around an internal `_cast(player, locationId)`, and `castFor` calls the same
function, so a seasonal cast and an ordinary cast cannot drift apart: same energy, same wear, same lure, same
pending cast, same randomness block, same `reel`. `landFor` forwards one `fishNft.mint`.

What the hook lets the hunt do, and nothing more:

- make a cast for an address. `SeasonHunt` only ever passes `msg.sender`, so a player's energy and tackle are
  spent only by that player's own transaction;
- mint a fish. `SeasonHunt` mints one per won season, of the season's species, to the winner. It cannot burn,
  transfer, mint PEARL or touch any other state of the game.

With `seasonHunt` zero, which is its value after the upgrade, nobody can call either function.

**What was deliberately not done:** nothing in `_reel`, the catalog, the config, energy or pricing changed. The
target is a separate draw in a separate contract, so the rarity and special-fish odds of ordinary fishing are
exactly what they were. `test_the_ordinary_catch_is_the_same_through_the_hunt` proves that the same cast lands the
same fish, XP and state whether it is made directly or through the hunt.

**The trophy is a real fish with less bookkeeping.** It is minted by the game's fish contract and can be kept,
shown, listed on the market or given away like any fish. It is not entered into the collection (dex), gives no XP
and emits no `Caught` event: routing it through the game's own landing code cost 2,078 bytes and did not fit.

**The game does not buy a trophy (release 005, on Fluent Testnet since 25 November 2026).** `landFor` marks the fish
it mints (`isTrophy`, one mapping appended to the game's storage, read through `GameLens.isTrophy`), and
`sellFish` reverts with `TrophyNotForSale` for a marked fish. Without this, each won season could mint the PEARL
price of one fish of the target species for a catch no cast paid for; with it the hunt does not touch the PEARL
supply at all, except to burn tickets. The mark stays with the fish whoever owns it. A trophy minted before the
upgrade would not be marked; on Fluent Testnet there is none, season 0 was still unwon at the upgrade. The client leaves the trophies it knows of out of its Sell buttons
today, on either release.

## Who wins

> The winner is the lowest-numbered attempt that hooked the target and was recorded within its settle window.

On a version 2 hunt (the one on Fluent Testnet since 3 December 2026) a recorded hit also needs its cast's fish
landed ("The reel fight and the hunt"). Everything below is the same with it: an attempt whose fish was not landed cannot be recorded, which
to every other attempt is the same as a hit nobody recorded.

- **Numbering.** `seq` is assigned inside `hunt.cast`, so it is the order in which the casts were executed on the
  chain: by block, and by position inside a block. Two attempts never share a number, so **there are no ties** and
  no tie-break is needed.
- **Settling is not racing.** `settle` proves a hit from the attempt's own randomness. Who sends it, with how
  much gas, and in which order compared with other settlements changes nothing about which attempt it is. A later
  hit that is recorded first simply holds the catch until an earlier one is recorded (`TargetHooked` is emitted
  again) and can never take it back.
- **The grace period is bounded and per attempt.** An attempt can be settled for `settleWindow` seconds after its
  cast and never later.
- **Finality needs no waiting on anyone.** Attempts with a lower number were cast no later, so their windows
  close no later than the window of the recorded hit. When that window is over, no earlier attempt can be settled
  any more and the result is final. The season never loops over attempts and never waits for an attempt that is
  not coming. `testFuzz_earlier_attempts_never_outlast_later_ones` and the invariant suite check exactly this.
- **Once a hit is recorded, new casts are refused** (`TargetAlreadyHooked`): they would all be later than the hit
  and could not win.

The cases the specification lists:

| Case | What happens |
|---|---|
| A casts first, B settles first, both hit | B holds the catch until A settles; then A holds it for good. Tested in `test_the_earlier_cast_wins_even_when_it_is_settled_later` |
| Casts in nearby blocks | The lower block has the lower numbers |
| Two hits in the same block | The one executed first in the block wins, whoever settles first (`test_two_hits_in_one_block_go_to_the_one_cast_first`) |
| A hit that is never settled | It runs out with its window. A later recorded hit becomes final when its own window ends (`test_an_earlier_hit_that_is_never_settled_runs_out`) |
| Randomness no longer readable (block-hash beacon, after 256 blocks) | `settle` reverts with `RandomnessLost`; the attempt is gone. A drand signature never expires |
| The season ends with casts pending | The status is Closing. Casts made before the end can still be settled inside their own windows; the season is Expired only after `end + settleWindow` |
| Several hits | The lowest number among those recorded in time |
| Sequencer ordering | The sequencer decides the order of transactions and so the numbers. With the drand beacon it cannot know which attempt will hit when it orders them, so ordering buys nothing. With the block-hash beacon it could; see below |

## Randomness

### What Fluent offers today

Checked on 24 November 2026 against each provider's published network list and, where possible, the chain itself:

| Source | On Fluent Testnet (20994) / Fluent (25363) |
|---|---|
| Pyth Entropy, Chainlink VRF v2.5, Supra dVRF, API3 QRNG, Witnet, Randamu / dcipher, Band VRF, Switchboard | Not listed for either network |
| Gelato VRF, Orochi | Could not be confirmed either way |
| `PREVRANDAO` | The sequencer's own `mixHash`: chosen by the block producer |
| `blockhash` | Works, 256 blocks; chosen by the block producer |
| EIP-2935 history contract | Active (8,191 blocks); still block hashes |
| BN254 pairing, `ecAdd`, `ecMul`, `modexp` precompiles | Present and correct (probed with read-only calls) |

There is one operator building blocks and no forced inclusion, so anything derived from a block is the
sequencer's to choose. No VRF provider could be verified as available. What does work is checking a public
randomness beacon's signature on the chain, which needs no provider at all.

### The drand beacon (`DrandBeacon`)

[drand](https://drand.love) (the League of Entropy) publishes a threshold BLS signature every few seconds. Round
`r` is the signature of the number `r`, so its value is fixed before anyone can know it and is the same wherever
it is read. The `evmnet` network signs on BN254, the curve the EVM has precompiles for.

- An attempt cast at block time `t` is bound to the first round made at `t + margin` or later (`margin` = 30 s as
  deployed by the script). The round does not exist when the cast is made.
- The proof of an attempt is that round's 64-byte signature, fetched by anyone from any drand relay. The contract
  hashes the round number to the curve (RFC 9380, keccak-256, the Shallue–van de Woestijne map) and checks the
  pairing against the network's public key. No oracle, no keeper, no trust in whoever brings the signature.
- The attempt's draw is `keccak256(randomness, chainId, hunt, seasonId, seq, player) mod 10⁹ < chance`, so no
  attempt, season, contract or chain shares a draw with another, and nothing can be replayed.
- Verification costs about 135,000 gas; a `settle` with a drand proof about 207,000 in total. A hit is known about
  35 seconds after its cast: the margin, and the round that follows it.

**Verified, not assumed.** `test/DrandBeacon.t.sol` checks four rounds the live drand network made and refuses
wrong rounds, altered signatures and malformed points. `script/DrandProbe.sol` asks a live node to do the same
inside one read-only call (it deploys the beacon and verifies a real round in a simulated creation; nothing is
sent). Run against Fluent Testnet on 24 November 2026 it returned the expected randomness
`0xa5a3bdc9…58c1845`. The whole path with rounds fetched live from a public relay was run on a local chain; see
"Rehearsals" at the end.

Residual risks of the drand beacon:

- **Block timestamps.** If blocks carry timestamps more than `margin` behind real time (a sequencer catching up
  after a halt, or one that lies), a round is public before the cast it decides is in a block, and a player could
  submit only casts that win. Fluent Testnet's timestamps were measured about 1 s behind real time. `margin` is the
  knob. The keeper measures the lag on every pass and says so when it reaches half the margin ("If the clock
  lags", below). Mixing a later block hash into the draw was considered and not done: a block hash can be read
  back for 8,191 blocks (EIP-2935), a little over two hours on Fluent, so it would cap the settle window at that
  and make every hit older than it unrecordable, which is the loss the long window exists to prevent. It would
  also need a new beacon and a new hunt.
- **drand itself.** A threshold of League of Entropy members colluding could know rounds early. An outage of
  drand longer than a settle window would make the hits cast in that time unrecordable.
- **The verifier is not audited.** It is about 190 lines, mostly field arithmetic, checked against live rounds.

### If the clock lags

The keeper's report has `clock: { lagSeconds, marginSeconds }`: real time minus the head block's timestamp when
the pass began, and the beacon's margin. A second or two is the block time and the node's delay.

| Lag | What the keeper says | What to do |
|---|---|---|
| under half the margin | nothing | nothing |
| half the margin or more | a note with the seconds to spare | watch it; find out whether the chain has stopped or is stamping late |
| the margin or more, a season taking casts | a note that starts with `DANGER` | a cast made now is decided by a round that is already public. Stop seasonal casting with `--sig "detach()"` (hits already cast stay recordable, prizes already won stay claimable) or pause all casting (`contracts/script/Water.s.sol`), and attach again when blocks are on time |
| the margin or more, no season taking casts | a note | do not let a season start while it is so |

A chain that has stopped shows the same lag as one that stamps late, and only the second is dangerous: when a
stopped chain resumes, its next block carries the current time. The keeper cannot tell the two apart, so it
reports both. It only reports: the contracts cannot know real time, and nothing on the chain stops a cast in a
late-stamped block. A season after an incident can be judged from the chain alone: compare the timestamps of its
blocks with the drand rounds of its attempts.

### The prototype beacon (`BlockhashBeacon`)

The hash of the block two after the cast, as the game itself uses. One sequencer builds every block, so it could
grind a block until its own attempt wins or drop a block in which somebody else's does. The beacon says so
(`unbiasable() == false`), and **`SeasonHunt.fund` then refuses to take a prize on any chain but Fluent Testnet
(20994) and a local chain (31337)** with `PrototypeRandomness`. A hunt on this beacon cannot hold a prize on a
network with value. It exists for local development and as the fallback if drand verification were ever
unavailable.

## The chance of an attempt

```
chance = baseChance × (100 + min(rodBonus + lureBonus + waterBonus, maxBonus)) / 100      (in billionths)
```

- Free tackle is never zero: the Willow Rod with a bare hook has exactly `baseChance`.
- Bonuses are percentages of the base chance, **added**, never multiplied, and their sum is capped by `maxBonus`,
  so stacking is bounded by construction.
- `create` refuses a season whose best possible chance is above 10% per cast (`MAX_CHANCE`), so no tackle
  guarantees anything. All arithmetic is on `uint256` with inputs of at most 32 bits: nothing can overflow.
- The table is public and immutable per season. `chance(seasonId, rod, lure, water)` returns the exact number the
  draw uses, and every `SeasonCast` event carries the chance of that attempt. The client shows it as "1 in N"
  from the same arithmetic (`web/src/game/hunt.ts`, tested against the contract's own numbers).

The recommended table gives the best tackle three times the chance of the free rod (2.45× for mid-range gear);
see the balance report for why, and for the base chance by expected crowd.

## The prize

- `create` (owner) → `fund` (anyone, once, the whole amount, before the start). `fund` measures the balance before
  and after and refuses a token that delivers less (`BadToken`).
- The prize leaves the contract in exactly one of two ways: to the winner (`claim`), or back to the sponsor
  (`reclaim`, or `rollOver` into a later season) when the season was called off before its start or ended with no
  winner. Never while a season runs, never when there is a winner, never twice.
- `rollOver(id, nextId)` moves the unwon prize into a season that is announced, unfunded and not yet started, and
  returns what the later season does not need.
- `cancel` (owner) works only before the start. Nothing can stop a season that has started, and its rules cannot
  be edited.
- `rescue` (owner) sends out tokens that arrived by mistake; of BLEND only what is above `escrowed`, the sum of
  all prizes owed.
- Pull payments only, `SafeERC20`, `nonReentrant` on every function that moves tokens, state written before the
  transfer. The hunt mints no PEARL and holds no other asset. Total BLEND paid out can never exceed total BLEND
  deposited: there is no emission.
- Events: `SeasonCreated`, `SeasonFunded`, `SeasonCancelled`, `SeasonCast`, `TargetHooked`, `SeasonFinalized`,
  `PrizeClaimed`, `TrophyLanded`, `PrizeReturned`, `PrizeRolledOver`.
- If the game refuses the trophy mint (the hunt was detached), the prize is paid all the same and the fish can be
  minted later with `mintTrophy`, by anyone, to the winner.

## Security assessment

| Threat | Assessment |
|---|---|
| **Sybil: many wallets in one hand** | **Open in a free season; priced, not closed, in a ticketed one.** A per-wallet cap does not limit a person. Energy is free and refills, so a wallet costs gas only. See the numbers below. Levers that exist: `minLevel` (each wallet must be played up first, once), `rods` (each wallet must own a paid rod, once), and a ticket in PEARL burned by every wallet in every season (in the source, not on the chain). Not built: identity attestation |
| Bots | On the chain a seasonal cast needs no skill for the target: its draw asks for no fight. In the source a hit needs its cast's fish landed ("The reel fight and the hunt"), which a script does every time, since the judge checks a recording and not who made it. Either way a script is a player who never misses a day. Bounded per wallet by the cap and energy; many wallets is the Sybil row |
| Sequencer picks the randomness | Possible with the block-hash beacon (testnet only, enforced). Not possible with drand unless block timestamps lag by more than the margin; the keeper measures that lag on every pass ("If the clock lags") |
| A hit nobody records in time | A hit counts only if `settle` is sent within the season's settle window after the cast; after that it is gone, by design (it is what makes the result final). The winner's own page sends it, the keeper sends it for a closed tab, and the page of a returning player finds its casts on the chain for the whole window. The season files give six hours, so both would have to be away that long. The price of a long window: the result is final, and the prize claimable, that much later |
| Front-running a settlement | Gains nothing: the prize goes to the attempt's caster, whoever sends the proof |
| Front-running a cast | With drand nobody knows which cast will hit, so position is worth nothing in expectation |
| Selective settlement | A player cannot hide another player's hit; anyone can settle it. Holding back one's own hit only risks losing it |
| Delaying one's own hit | A hit can sit unrecorded for up to `settleWindow` (six hours in the season files), during which others keep casting attempts that will lose to it, and in a ticketed season keep buying tickets. They still land their ordinary catches, so they lose only the hope. A keeper that settles every hit as it appears removes this; it is built ([web/KEEPER.md](web/KEEPER.md)) and not yet run |
| Censoring a settlement | The sequencer could ignore a `settle` for the whole window. Same trust as every transaction on the chain; a longer window makes it harder to do unnoticed |
| Replay | The draw is bound to chain, contract, season, attempt number and player; the proof to one drand round by the cast's own timestamp |
| Draining the escrow | One exit per prize, checked by unit, reentrancy and invariant tests (`balance == escrowed == sum of prizes owed`) |
| Reentrancy | `nonReentrant` and checks-effects-interactions; tested with a token that calls back |
| Griefing by filling a season | No loop runs over attempts; storage is paid by the caster; there is no global cap to exhaust |
| Denial of service on finalization | Finality is a time comparison; nothing an attacker does can keep a season open |
| A free cast that skips costs | Not possible: the hunt has no path that records an attempt without `game.castFor` succeeding, and that is the game's own cast |
| Owner powers over a running season | None over its rules, its escrow or its winner. The game's owner can detach the hunt; casting then stops, recorded hits and prizes are unaffected, and an unwon prize returns to the sponsor after the end |
| One key | The same testnet deployer key owns the game, the proxies and would own the hunt. A network with value needs a multisig behind a timelock (see `contracts/UPGRADES.md`, "Secrets") |

### Sybil, in numbers

From `pnpm sim:hunt`, recommended table: the chance that the winner is one of the extra wallets when someone adds
free-tackle wallets that each make all 20 casts every day.

| Honest anglers | 10 wallets | 100 wallets | 1,000 wallets |
|---|---|---|---|
| 100 | 10% | 52% | 92% |
| 1,000 | 1% | 10% | 52% |
| 10,000 | 0% | 1% | 10% |

A hundred scripted wallets take half of a season fished by a hundred real players. **The MVP season is therefore
fit for a testnet and for prizes nobody would script for, and for nothing else.** What raises the price of a
wallet today: `minLevel` 5 costs about 139 ordinary casts (2.9 days of a wallet's energy) before it may hunt, and a
required paid rod costs 1,500 PEARL per wallet. What a launch with real value needs is in the checklist below.

### What a ticket does about it, and what it does not

The numbers are in [web/SEASON_HUNT_BALANCE.md](web/SEASON_HUNT_BALANCE.md), "A season ticket". In short:

- **Against bought PEARL it works, and the price is a formula.** One more free-tackle wallet is worth its share
  of the season's chance times the prize. A ticket at that price (the "break-even" ticket: 512 PEARL for a
  500 BLEND prize and 100 honest anglers) makes every wallet of a pack a loss, the first one included, and a pack
  that comes anyway burns more than it wins. At half that price a pack of 39 wallets still nets 42 BLEND; at a
  quarter, 93 wallets net 120. The break-even price falls as the honest crowd grows and rises with the prize.
- **Against earned PEARL it is a delay, not a wall.** PEARL is earned by fishing, energy is free, and the exchange
  does not buy PEARL back, so PEARL a script earns costs its owner only time and gas. A wallet that fishes the
  pond with all its energy earns about 1,100 PEARL a day. A 512 PEARL ticket is 21 ordinary casts, under half a
  day of one wallet's energy, every season. That is a recurring cost per wallet where `minLevel` and a paid rod
  are paid once, and it is a real PEARL sink, but a patient farm pays it.
- **It is flat, and anglers are not.** The break-even ticket is 2.5 times what a newcomer's own chance is worth
  and 0.4 times what the best-equipped angler's is. A ticket priced against packs makes the hunt a poor bet for
  the casual player it was free for. A week can ask for a ticket on its medium and hard hunts and keep the easy
  one free.

So a ticket prices the attack; it does not identify people. A prize worth scripting for still needs one of the
other items of the checklist beside it.

## Deployment

These steps were run on Fluent Testnet on 24 November 2026, in this order (see "Rehearsals" at the end). Every
step that changes a network needs the owner's explicit go-ahead.

Before anything: `cd contracts && ./preflight.sh fluent_testnet` (layout, OpenZeppelin validation, sizes, tests,
releases against the chain, the upgrade rehearsed on a fork).

1. **Upgrade the game** so that it has the hook (the standard procedure of `contracts/UPGRADES.md`). After it the
   hook exists and is closed: `seasonHunt` is zero.
   ```bash
   TARGET=game forge script script/Upgrade.s.sol --rpc-url fluent_testnet --broadcast --private-key <owner key>
   ```
   Then record the release: `./release.sh record fluent_testnet`.
2. **Ask the node whether it can verify drand** (read-only, sends nothing). The answer must be
   `0xa5a3bdc9c0bffab8d41349329a6a97d206b4c8ebd119e18b934f2272d58c1845`.
   ```bash
   cast call --rpc-url fluent_testnet --create $(forge inspect DrandProbe bytecode)
   ```
3. **Deploy the hunt and its beacon.** The game does not listen to it yet. Writes `seasonHunt` into
   `deployments/20994.json`.
   ```bash
   BEACON=drand forge script script/SeasonHunt.s.sol --sig "deploy()" --rpc-url fluent_testnet --broadcast --private-key <owner key>
   ```
4. **Attach it.** From here on seasonal casts are possible in a funded, running season.
   ```bash
   forge script script/SeasonHunt.s.sol --sig "attach()" --rpc-url fluent_testnet --broadcast --private-key <owner key>
   ```
5. **Announce a season** from a file in `contracts/script/seasons/`, starting at a unix time at least ten minutes
   away. Its rules are final once this is mined.
   ```bash
   SEASON=stray-taimen START=<unix seconds> forge script script/SeasonHunt.s.sol --sig "create()" --rpc-url fluent_testnet --broadcast --private-key <owner key>
   ```
6. **Fund it**, before the start. This moves BLEND from the sender into escrow.
   ```bash
   SEASON_ID=0 forge script script/SeasonHunt.s.sol --sig "fund()" --rpc-url fluent_testnet --broadcast --private-key <sponsor key>
   ```
7. **Ship the client**: commit `deployments/20994.json` and deploy the web build; it picks the hunt up from there.

`--sig "status()"` prints the hunt and its seasons at any time and sends nothing. For an incident:
`--sig "detach()"` stops all seasonal casting at once (prizes already won stay claimable), and `--sig "cancel()"`
with `SEASON_ID` calls off a season that has not started.

**Rolling back.** Detach the hunt first. Pointing the game's proxy back at release 002 is then safe: the old code
never reads the new slot. With the hunt still attached to old code, `hunt.cast` reverts as a whole (the game has no
`castFor`), so nothing is charged and no attempt is recorded.

`contracts/script/seasons/stray-taimen.json` is a season for the testnet's present crowd of a handful of players:
base chance 1 in 125, best tackle 1 in 42, 1,000 BLEND. For another crowd take the base chance from the balance
report, and change the prize to what the sponsor actually holds.

`contracts/script/seasons/stray-taimen-2.json` is the same season with the base chance raised to 1 in 50 (best
tackle 1 in 17), for a testnet where a whole week saw three seasonal casts. The script has no step for
`rollOver`; the sponsor sends it directly: `cast send <hunt> "rollOver(uint256,uint256)" <ended id> <next id>`.

## The client

- **Season Hunt** is its own page (`#/hunt`) and the one competition in the navigation (Pond, Season Hunt,
  Tackle, Stats). It reads from the top down: the week (name, dates, pool, how many hunts are concluded, a
  countdown to the next thing that happens); three hunt cards (target, difficulty, prize, days, status); then the
  selected hunt with one line on where it stands, the player's own rod, lure and water with the chance of one
  cast, and one primary action, **Go Fishing**. Two blocks open on request: **Optimize Your Setup**, the full
  odds calculator, and the rules. Completed weeks are in the archive beside it, each with its three results, and
  a prize that was won and not yet taken is offered at the top of the page whichever week it belongs to.
- Where a hunt stands is one of: upcoming, upcoming with the prize not in, active, confirming your catch, awaiting
  the final result (casting over, or a winner whose window is still open), yours to claim, completed with a
  winner, prize claimed, ended with no winner, called off (`huntStage`, `web/src/game/week.ts`); with no season
  running or announced the page says so. The page says "Prize secured" for a prize the contract holds.
- The calculator tries tackle and waters on without touching anything: every row says whether it is equipped,
  owned, to be bought first (with its price) or a locked water, a tried setup is labelled a what-if beside the
  player's own chance, and nothing is bought or equipped from this page. Its numbers are the chance to hook the
  target, exactly the contract's; on a version 2 hunt the page adds that the fish of the cast also has to be
  landed and that this is not in the number.
- On a development server `?huntDemo=<scene>` (`upcoming`, `monday`, `early`, `midweek`, `friday`, `finalizing`,
  `over`) shows a made-up week in that state, for looking at the page before a week exists on a chain. It reads
  nothing from a contract, sends nothing, cannot cast, and is not part of the production build.
- Fishing for the season happens at the pond. A gold strip under the Cast button is the switch: with the hunt on,
  the button reads "Hunt cast" and turns gold, and the cast goes to `hunt.cast` instead of `game.cast`. Everything
  after it (the bite, the reel, the catch card) is the ordinary flow, because it is an ordinary cast.
- The result of an attempt is the contract's answer. The client waits for the attempt's drand round, fetches its
  signature from a public relay (only the round number is sent), asks `outcome`, and sends `settle` only for a
  hit. A refused or failed `settle` leaves a "Confirm the catch" button on the page until the window closes. On
  a version 2 hunt (it answers `VERSION`) the client first asks `landingOf`: a hit whose fish is still on the
  line is shown as such and followed until the fish is landed or lost, and only a landed one is sent.
- Because the answer comes about 35 seconds after the cast, a player who keeps casting can make several more
  attempts before learning that an earlier one already hooked the fish. Those casts are ordinary casts with their
  ordinary catches; as attempts they are spent.
- Attempts are remembered in the browser and also found again from the hunt's event log, so a hit made on another
  device or just before a reload is not lost while its window is open.
- Odds are shown as "1 in N" and as a multiple of the base chance, from the season's own table. The page never
  shows a chance of winning the season: that depends on everybody else and cannot be known.
- History is read from the contract a page at a time (`list(player, offset, limit)`); nothing is duplicated off
  the chain.
- What the browser keeps about a hunt is kept per chain and per hunt contract (`web/src/game/huntStore.ts`): the
  switch at the pond, the attempts waiting for their round, and the wins already announced with a sound (these
  per player too). A hunt that replaces another starts with nothing remembered; entries written by builds that
  did not name the hunt are removed, and nothing else in the browser's storage is touched.
- The hunts under `seasonHuntLegacy` are read once per account and shown in an "Earlier hunt" block beside the
  archive: each season's fish, prize and ending, a Claim button for its winner and a take-back button for its
  sponsor when the contract would accept them. Nothing there can be fished. When the game does not listen to
  the hunt the client was built for (`game.seasonHunt()` is another address), the page says so and no seasonal
  cast is offered at the pond.

## The reel fight and the hunt

> A hooked fish is not a caught fish. A seasonal attempt can win only if the cast it was made with ended with its
> fish on the pier.

That is the rule of the hunt (`SeasonHunt`, `VERSION = 2`), and **since 3 December 2026 it is the rule on Fluent
Testnet**: the game listens to the version 2 hunt `0xDd9D5b9e…`. The first hunt, `0xb09eA27c…`, decided a hit by
its draw alone and its seasons kept that rule to their end: a plain contract cannot be changed, and a season's
rules are not changed under it. Getting the new rule onto a network was a game upgrade and a new hunt ("The
migration" below), each with the owner's explicit go-ahead.

Said to players, always in these words: **Hooking the target is not enough. Your seasonal cast must also end with
a successfully landed fish.** The target's draw rides on an ordinary cast. The fish in the reel fight is the
ordinary catch of that cast, whatever bit; the target is never on the line, there is no second fight for it, and
its trophy is minted for the winner with the prize.

### What ties an attempt to a landed fish

```
attempt (season, seq)  →  player  →  the game's number of that cast (Cast.nonce)  →  landed?  →  the target's draw
        hunt                hunt            hunt, kept at cast time               game          hunt + beacon
```

- **The game marks a cast when it mints the cast's fish** (`FishingGame.landedCasts`, one bit per cast number of a
  player, appended to the storage; release 006 in `contracts/UPGRADES.md`). With a judge attached that takes the
  player's own recording of the reel fight, replayed by `ReelJudge` inside `reel`. Nothing else sets the bit: a
  cast with no bite, a bottle, a fish that got away, a line reeled in empty, a cast left in the water.
- **The hunt keeps the game's number of the cast with the attempt** (`_castNonce[id][seq]`, read from
  `game.castOf` in the same transaction as `castFor`), and `settle` asks the game for exactly that bit
  (`extsload` of the mapping's word) after the draw has been proven. No bit: `NotLanded`.
- **A seasonal cast is refused while the game has no judge** (`NoReelJudge`). With no judge every bite is minted
  without a fight, and its mark would stand for a fight that never happened.
- `landingOf(id, seq)` says which of three things an attempt's cast is: in the water, landed, lost. It is for
  clients and the keeper, so that nobody sends a `settle` that cannot stand; `settle` itself reads the bit.

| The cast of an attempt that hooked the target | What `settle` does | Test |
|---|---|---|
| found nothing (no bite) | `NotLanded`, for good | `test_a_hit_on_a_cast_with_no_bite_wins_nothing` |
| bit, and the fight was lost | `NotLanded`, for good | `test_a_hit_whose_fish_got_away_wins_nothing` |
| bit, and was never reeled in (600 blocks ran out, or the next cast swept it) | `NotLanded`, for good | `test_an_abandoned_cast_wins_nothing` |
| is still in the water | `NotLanded` for now: the player lands the fish, then it can be settled inside its window | `test_a_hit_counts_once_its_fish_is_landed` |
| was landed | the hit is recorded, by anyone, as before | `test_a_hit_counts_once_its_fish_is_landed` |
| was landed, and an earlier hit lost its fish | the later, landed one wins | `test_an_earlier_hit_that_lost_its_fish_does_not_beat_a_later_landed_one` |
| was landed after a later hit was recorded | the earlier one takes the catch over, inside its window | `test_an_earlier_hit_still_on_the_line_takes_over_once_it_is_landed` |

**Replay and reuse.** A cast number belongs to one cast of one player and is never reused; the bit is written
once, by the game, for that number. A fight won on another cast marks another number
(`test_a_fight_won_on_another_cast_does_not_count`). A recording cannot be sent twice: `reel` deletes the cast.
The hunt has no function that takes a recording, a flag or an address in place of the game's mark
(`test_no_call_reaches_the_prize_without_a_landed_hit` walks every external function).

### Why it is built this way

An earlier design in this document gave the target a second fight of its own, sent by the winner. This one
replaced it because it needs none of what made that expensive:

1. **`settle` stays open to everyone.** The landing is not something the settler brings: it is the player's own
   `reel`, already checked by the judge, written down by the game. So nobody can hide a hit, the keeper still
   records hits for closed tabs, and who sends the transaction still does not matter. The keeper computes no
   recording and could not use one.
2. **No third outcome to store in the hunt.** "Hooked and lost" is simply an attempt whose cast is not marked.
3. **The game pays 75 bytes** for it (337 are left), and nothing about a cast, a fight, a fish or the economy
   changes. The mapping has no getter in the game; `GameLens.landed(player, nonce)` names it.
4. **The page decides nothing.** The client and the keeper read `landingOf` to know what to do; the prize depends
   on the bit `settle` reads itself.

The hunt reads the game's storage by slot (`LANDED_SLOT = 31`). The game's layout is append-only and checked on
every upgrade (`check-layout.sh`), and `test_the_hunt_reads_the_games_own_mark` fails if the slot ever moves.

### What it changes for players, and what it does not

- **The chance shown is the chance to hook the target.** To win, the same cast also has to bite (65% to 95% by
  tackle) and be reeled in, so fewer hits stand than before. The base chance is the organiser's number, and the
  simulations now fit it to **hits that can win** (hooked, and the fish of the cast landed) instead of hooks:
  `pnpm sim:week` and `pnpm sim:hunt` take the share of casts that end with a landed fish from the cast model of
  the main game with the reel judge on (about two casts in three for the model anglers), and the balance report
  shows the chance to hook the target and the chance of a cast that can win side by side. A week file written
  for a version 2 hunt carries base chances fitted that way (`2026-w49.json`: roughly 1.5 times what the same
  crowd would have got under the first rule).
- **The target has to be landed in time.** The fish is the player's for 600 blocks, and the hit has to be settled
  inside the season's settle window. With the block-hash beacon the attempt's randomness can be read for 256
  blocks only, so on the prototype the fish has to be on the pier and the hit settled within those.
- **Order and finality are unchanged.** The winner is the lowest-numbered attempt that hooked the target, landed
  its catch and was settled inside its window; a hit that lost its fish is, to everybody else, a hit that was
  never recorded. The argument under "Who wins" holds word for word, and so do
  `testFuzz_earlier_attempts_never_outlast_later_ones` and the invariant suite, which now also plays the reel
  (`invariant_the_catch_is_held_by_a_landed_cast`).
- **It does not tell a person from a script.** The judge checks that a recording lands the fish, not who or what
  made it. A script lands every fish, so this rule costs honest players more than it costs a farm. Everything
  under "Sybil" and "Bots" in the security assessment stands. No agent detection, CAPTCHA or identity check is
  part of this.

### The migration

Done on Fluent Testnet on 3 December 2026, each step with the owner's go-ahead. The record of what was read and
sent is "The move to version 2" under "The deployment on Fluent Testnet".

1. **Upgrade the game to release 006** and ship this build's `GameLens` with it, by `contracts/UPGRADES.md`
   (still water, layout check, rehearsal on a fork). The upgrade alone changes nothing a player can see: the first
   hunt does not read the marks. *Done: block 44,291,516, lens `0x5822FD219D487965Cc37bb4e4b13615bb4703A54`.*
2. **Deploy the new hunt** (and its beacon) with `script/SeasonHunt.s.sol`, `deploy()`. Nothing is attached yet.
   *Done: block 44,291,450, `SeasonHunt` `0xDd9D5b9ef9C5Aef3b06e8E8Ffc1E9f5C0C06D050` (`VERSION` 2),
   `DrandBeacon` `0x89FC0F3216f0a5fC1f8C2862C402fa45f816aA8b`.*
3. **Settle what the first hunt owes.** `landFor` answers only the attached hunt, so a prize won on the hunt being
   replaced must be claimed with its trophy (or `mintTrophy` called) before another hunt is attached: `attach()`
   refuses while a season won there has no trophy. Everything else stays good on the old contract without the
   game: a hit can still be settled inside its window, a prize claimed, and a prize nobody won taken back by its
   sponsor with `reclaim` once `end + settleWindow` has passed. A started season cannot be cancelled and its
   prize cannot be moved to another contract, by anybody; there is no shortcut and none was added. *On Fluent
   Testnet there was nothing to settle: no attempt of either season hooked the target.*
4. **Name the new hunt in `deployments/<chainId>.json`**: `seasonHunt` is the hunt the game is to listen to, and
   every hunt before it is kept under `seasonHuntLegacy` (an array, oldest first). The client, the keeper and
   `attach()` all read `seasonHunt`; the client shows the legacy ones read-only.
5. **`attach()`.** The script refuses when the game still runs a release without the marks (it compares the
   implementation's code with the recorded releases below 006), when the lens has no `landed`, or when the hunt
   being replaced has a winner without the trophy; it warns when no judge is attached (on such a game a version 2
   hunt takes no cast) and names every season of the replaced hunt that is not over. From this transaction on the
   old hunt takes no cast: `castFor` answers the attached hunt alone. *Done: block 44,340,028,
   transaction 
   `0xe3181c64871d30df2bdf5b77c58c4bd42e95463074fe03b47e801d9c6c747e70`.*
6. **Publish the client** built from the new deployments file right after, so that nobody is offered a seasonal
   cast on the old hunt (it would be refused, nothing is lost by it).
7. **Create and fund seasons on the new hunt**, with base chances fitted to hits that can win ("Weekly seasons").
   *Done: the week `2026-w49`, seasons 0 to 2, block 44,340,254.*

## Before a public launch

A hunt with a prize of real value needs all of these; none is done, and two (the keeper and the ticket) are built.
The landing rule of version 2 is not one of them and does not stand in for any: a recording that lands a fish
can be computed by a script, so **the rule does not tell a person from a bot** and costs honest players more
than it costs a farm.

1. **Sybil resistance.** Free entry with free tackle cannot carry a real prize. A ticket in PEARL is built (not
   deployed) and prices a pack of wallets without stopping a patient one ("What a ticket does about it, and what
   it does not"). For a prize worth scripting for, add at least one of: an entry fee in BLEND that funds the prize
   (the tournaments' model, so a farm only wins what others paid), a meaningful `minLevel` plus a paid rod, or an
   identity attestation signed by a verifier (the daily reward's pattern).
2. **An audit** of `SeasonHunt`, `DrandBeacon` and the hook.
3. **The clock.** The keeper reports the block-timestamp lag on every pass once it runs ("If the clock lags").
   Collect it over time and under load, and set `margin` from it. Mixing in a later block hash was decided
   against (it caps the settle window at about two hours).
4. **A keeper** that settles every hit the moment its round exists, so that no hit depends on its owner's browser
   and nobody can sit on one. **Built, not running:** [web/KEEPER.md](web/KEEPER.md) has what it does, what its
   key can do (pay gas, nothing else) and how to switch it on. It still needs a key with gas, a schedule and
   monitoring, and a rehearsal against the live network with drand proofs.
5. **Ownership.** The game, the proxies and the hunt behind a multisig with a delay.
6. **A drand outage plan**: a settle window comfortably longer than any outage drand has had, and monitoring. The
   season files give six hours (`settleWindowSeconds`); a season keeps the window it was created with.
7. **The trophy's bookkeeping** (dex entry, XP, `Caught` event), if it should count as a catch; it needs room in
   `FishingGame` first.

## What is in the source and not on the chain

Except where the table says "done", nothing below has been sent to a network. Each step changes a live contract
and needs the owner's explicit go-ahead; `contracts/UPGRADES.md` has the procedure and "Release 005" there has the
details.

| Change | In the source | On Fluent Testnet | To get it there |
|---|---|---|---|
| The game does not buy a trophy | `FishingGame` (`isTrophy`, `TrophyNotForSale`), `GameLens.isTrophy` | **done**: release 005, 25 November 2026 | — |
| Four views moved from the game to the lens | `FishingGame`, `GameLens` | **done**: release 005 | — |
| The reel fight in ordinary fishing: a lost fight loses the fish (412 bytes left free in the game) | `FishingGame` (`reel(bytes)`, `setReelJudge`), `ReelJudge` | **done**: a `ReelJudge` attached on 26 November 2026, replaced on 30 November 2026 by a gentler one for rough water, `0xb707de13…` | — (`detach()` takes it off again: `contracts/UPGRADES.md`, "The reel fight", step 5) |
| A hit counts only when its cast's fish was landed | `FishingGame` (`landedCasts`, 75 bytes, 337 left), `GameLens.landed`, `SeasonHunt` version 2 (`NotLanded`, `NoReelJudge`, `landingOf`), the keeper and the client | **done**: release 006 and the version 2 hunt `0xDd9D5b9e…`, attached on 3 December 2026 | — |
| Season tickets | `SeasonHunt` (`createTicketed`, `buyTicket`, `tickets`) | **available** on the version 2 hunt; no season with a ticket has been created, and the first version 2 week is free | a week file with a `ticketPearl` line |
| Six hours to record a hit | the season files | season 0 was created with one hour and keeps it | nothing: it applies to seasons created from now on, on either hunt |
| The keeper's clock check, the client's ticket and trophy handling, the longer search for one's own casts | `web/` | the keeper is not running | ship the client; switch the keeper on ([web/KEEPER.md](web/KEEPER.md)) |

Replacing the hunt: the old one keeps its seasons, and a prize already won there stays claimable there. The game
listens to one hunt at a time, and the client shows the one named as `seasonHunt` in `deployments/<chainId>.json`,
so the page's seasons are those of the new hunt only; the hunts listed under `seasonHuntLegacy` are shown in a
read-only "Earlier hunt" block beside the archive, with a Claim button for a winner and a take-back button for a
sponsor where one applies. Best replaced between weeks, with no season running or closing on the old one. A
season that is still running there when the hunt is replaced simply takes no more casts: its attempts made so
far keep their settle windows, and its prize, if nobody won, waits on the old contract for its own end. A week file with a `ticketPearl` line is refused by the script on a hunt without tickets, before anything is
sent; a week file without one runs on either.

## Tests

`cd contracts && forge test` runs all of it; `./preflight.sh` adds the layout and upgrade validation.

- `SeasonHunt.t.sol`: creation and refused rules, funding and escrow, the prototype-randomness guard, start and
  end, waters, rods, levels, the bounds of the chance (fuzz), the share of hits against the chance, daily caps and
  the UTC reset, energy, rod wear and lure accounting, that a cast through the hunt lands the same ordinary catch,
  hits and misses, concurrent hits, settlement order, unsettled and expired attempts, finality, claiming, the
  trophy, double claims, refunds, roll-over, unauthorized withdrawals, history paging, tournaments running beside
  a season, the season file, reentrancy with a hostile token, a hunt on the drand beacon with a real round, and
  that the game refuses to buy a trophy. The landing rule: a hit whose cast found nothing, lost its fight or was
  abandoned wins nothing; a hit still on the line counts once its fish is landed; an earlier hit that lost its
  fish does not beat a later landed one, and one landed late still takes over; a fight won on another cast does
  not count; the hunt reads the game's own mark; no seasonal cast without a judge; no external call reaches the
  prize without a landed hit.
- `SeasonTicket.t.sol`: a ticketed season and a free one side by side. The price is final and announced; no cast
  without the ticket, and nothing charged for the refusal; the PEARL is burned (the supply falls, the hunt holds
  none, `ticketsBurned` counts it); once per wallet and per season; no ticket before the start, after the end, in
  an unfunded, cancelled or unknown season, after the fish is hooked or below the level; allowance and balance;
  a ticketed season won and paid, and one nobody won returned to its sponsor; `rescue` finds no PEARL; two fuzz
  tests over prices and buyers.
- `SeasonHunt.invariant.t.sol`: random sequences of every action anyone can take. The escrow always equals the
  prizes owed and the tokens held; every BLEND that went in is still there, went to a winner or went back to its
  sponsor; a prize leaves once; a final result never changes; the catch is always held by the lowest hit settled,
  and by a cast the game marked as landed (the handler reels, well and badly); no PEARL is minted.
- `DrandBeacon.t.sol`: real rounds, wrong rounds, altered and malformed proofs.
- `Upgrade.t.sol`: the hunt attached on top of the released state after an upgrade; a player from the released
  world casts, lands the fish, wins and claims, and every other player, fish and tournament is as before.
- `ReelFight.t.sol`: only a cast that lands its fish is marked, and marks across a whole word of casts.
- `UpgradeFork.t.sol` (`FORK_RPC=fluent_testnet`, part of `./preflight.sh fluent_testnet`): the upgrade, the
  hunt's deployment by its script, a season from the season file funded with the network's own BLEND, a cast, a
  real drand round, the prize and the trophy, on a fork of the live network.
- `SeasonWeek.t.sol`: the week tooling on a local chain. The week file's shape and its refusals (two or four
  hunts, overlapping hunts, shares, a species, water or rod the game does not have, a start too close, another
  season in the way); creating and funding three hunts; a second run that sends nothing; a run
  that failed part-way and is finished by repeating it; an edited file; owner-only creation; three hunts with
  three results, an early winner that does not start the next hunt, one angler winning two, an unfunded hunt
  that never runs, and roll-over by the sponsor only. Tickets: a week file with `ticketPearl` on one hunt creates
  that hunt ticketed and the others free, a second run finds them, a changed price does not pass for the hunt
  that exists, a price written in wei is refused, and a hunt without tickets takes free weeks and refuses
  ticketed ones before anything is sent.
- `GameLens.t.sol`: the four reads moved to the lens (weekly totals and players, pity counters) and `isTrophy`
  against the compiler's own getters on the same storage.
- `web`: `src/game/hunt.test.ts` (the chance arithmetic against the contract's numbers, the drand round of a cast,
  the block ranges in which a player's own casts are looked for over a six-hour window),
  `src/server/keeper.test.ts` (the keeper, its clock check among the rest, and on a version 2 hunt: a hit whose
  fish is still on the line waits, one whose fish was lost is dropped, a landed one is recorded),
  `src/game/week.test.ts` (the week file's validation with and without tickets, grouping by the registry, every card and week status, the
  countdown, the archive, claims, seasons from before weekly seasons, a registry that disagrees with the chain,
  and where a hunt stands for the angler looking at it: upcoming, prize not in, active, confirming a catch,
  awaiting the final result, yours to claim, claimed, no winner, called off),
  `sim/week.test.ts` (the week simulation, and that the week file's base chances are the fitted ones),
  `src/play/routes.test.ts` (the navigation without Tournaments, the legacy page still routed).

### Rehearsals

Run on 24 November 2026, before the deployment; none of them sent anything to a live network.

- **Fluent Testnet, read-only.** `./preflight.sh fluent_testnet` passed: storage layout and OpenZeppelin
  validation against release 002, 235 tests, the releases rebuilt and compared with the chain, and the six fork
  tests, the hunt's among them (the five players the chain can name were compared before and after). The drand
  probe returned the expected randomness from a live node.
- **A local chain (anvil), with the repository's scripts and live drand rounds.** `deploy`, `attach`, `create`
  and `fund` as in "Deployment". Twenty addresses made 400 seasonal casts at the base chance of 1 in 125; asked
  with signatures fetched from api.drand.sh, the contract named four of them hits. A miss could not be settled.
  The later hit (attempt 70) was recorded first, by a stranger; the earlier one (attempt 47) then took the catch
  over; a still later hit and new casts were refused. Inside the window nobody could claim; after it the other
  hitter and the sponsor were refused, the winner received the 1,000 mock BLEND and a Taimen (`fishValue` 1,136
  PEARL), the escrow was zero and a second claim was refused. Gas there: `settle` 209,631 and 187,530, the first
  `claim` with the trophy 351,352.
- **The client against that chain.** The Season Hunt page was looked at in every state (upcoming, active, target
  hooked and its takeover, winner found, claimed), on a desktop and a phone-sized viewport. With a second,
  high-chance season, a seasonal cast was made with the page's own button, its outcome came back from drand in
  the browser, further casts went through the client's cast function, the client recorded the hit by itself, and
  the prize was claimed with the page's button. **What this did not exercise:** signing through Fluent Connect.
  There is no wallet for a local chain, so for this rehearsal transactions were handed to the local node by a
  temporary shim in place of the sign-in module (not in the repository). The first cast on Fluent Testnet through
  the real wallet is still to be made.

### The deployment on Fluent Testnet

24 November 2026, with the owner's go-ahead, by the steps of "Deployment":

- the game upgraded to release 003 (implementation `0x294a9a59B29055C13b8bfba934c9b886d1C24a4b`, 24,293 bytes);
  the release was recorded and rebuilt from its commit; after the upgrade `seasonHunt` was zero, the daily reward
  contract was still attached and the cast counter was unchanged;
- the drand probe answered with the expected randomness, and the deployed beacon verifies the same real round;
- `SeasonHunt` deployed and attached; season 0 announced from `stray-taimen.json` and funded by the owner's
  address with 1,000 Mock BLEND (the testnet's BLEND is a mock that anyone can mint; the prize was minted for
  this).

**Season 1, 2 December 2026**, at the owner's request ("a new season", the same hunt with a higher chance):

- season 0 ended on 1 December with 3 attempts and no hit, its 1,000 Mock BLEND still in escrow;
- season 1 announced from `stray-taimen-2.json` (block 44,242,758): The Stray Taimen again, 2 December 18:00 UTC
  to 9 December 18:00 UTC, base chance 1 in 50, everything else as season 0;
- the prize of season 0 moved into it with `rollOver(0, 1)` (block 44,242,776): no BLEND was minted or left the
  contract, and the sponsor is the owner's address as before.

**The move to version 2, 3 December 2026**, at the owner's request (retire the first hunt early, keep every
legitimate reward, reset the competition and not the game). One transaction was sent.

What the first hunt held when it was replaced, read from the chain at block 44,339,998:

- two seasons, 1,000 Mock BLEND in escrow, equal to the contract's BLEND balance;
- season 0: expired on 1 December, 3 attempts (all by `0x92b7…b8C7`), no hit, its prize rolled into season 1;
- season 1, "The Stray Taimen": active until 9 December 18:00 UTC, 2 attempts, both by `0x92b7…b8C7` (blocks
  44,317,009 and 44,335,628; drand rounds 22,928,897 and 22,935,103). The contract's own `outcome`, asked with
  the real drand signatures of those rounds, answered **false for both**: no hit to record, no winner, no claim
  outstanding, no trophy owed. The second attempt was still inside its settle window (to 4 December 01:32 UTC),
  which changes nothing for an attempt that missed. The keeper's dry run against the hunt agreed (one attempt in
  its window, no hit);
- nothing to cancel or refund early: a started season cannot be cancelled, and `reclaim` is open to the sponsor
  (the owner's address) only after `end + settleWindow`, **10 December 2026 00:00 UTC**. Until then the 1,000
  Mock BLEND stay in the first hunt's escrow. No shortcut exists in the contract and none was built.

What was checked before the transaction, without sending anything:

- the version 2 hunt `0xDd9D5b9ef9C5Aef3b06e8E8Ffc1E9f5C0C06D050`: `VERSION` 2, the live game, fish contract and
  BLEND, owned by the game's owner, no season, nothing in escrow; its drand beacon verifies a round drand really
  made (`test_seasonHuntOnTheForkAfterTheUpgrade`, on a fork);
- the game runs release 006 (`release.sh verify --source`), the lens answers `landed` (true for a cast landed
  after the upgrade, false before it), and the reel judge `0xb707de13…` is attached;
- `./preflight.sh fluent_testnet`: layout, OpenZeppelin validation, sizes, 365 tests, every release rebuilt from
  its commit, and the fork rehearsal, which now replaces the hunt with `rehearseAttach` as the owner and then
  plays the version 2 rule against the live contracts: the old hunt kept every season and every BLEND and
  refused a cast; a hit whose fish was let go could not be recorded, nor with a fish landed on a later cast; of
  two landed hits the later was recorded first and the earlier took the catch; the winner claimed the prize and
  the trophy; the 7 players the chain can name were compared before and after.

What was sent:

- `attach()` of `script/SeasonHunt.s.sol`, by the owner: `setSeasonHunt(0xDd9D5b9e…)`, block 44,340,028,
  transaction `0xe3181c64871d30df2bdf5b77c58c4bd42e95463074fe03b47e801d9c6c747e70`.

What was read afterwards:

- `game.seasonHunt()` is `0xDd9D5b9ef9C5Aef3b06e8E8Ffc1E9f5C0C06D050`; a seasonal cast on the first hunt is
  refused (`OwnableUnauthorizedAccount`, the first hunt's address);
- for the six wallets that played in the last three weeks and the owner: `playerOf`, `castOf`, PEARL, BLEND and
  fish balances identical at blocks 44,339,998 and 44,340,040; so are the game's cast counter, the PEARL supply,
  the fish counter and the proxy's implementation; both seasons of the first hunt read word for word the same,
  and its escrow and balance are 1,000 Mock BLEND as before. The game was not upgraded, redeployed or paused,
  and no token or fish contract was touched.

`deployments/20994.json` names the version 2 hunt as `seasonHunt` and keeps the first one under
`seasonHuntLegacy`. In the client, what the browser remembers of a hunt (the switch at the pond, the attempts
waiting for their round, the wins already announced with a sound) is kept per chain and per hunt contract, so
season 0 of the first hunt is never taken for season 0 of the second; the unscoped entries of earlier builds are
removed and nothing else in the browser's storage is touched.

Still to do on the first hunt, by its sponsor, any time from 10 December 2026 00:00 UTC: `reclaim(1)` (the page's
"Earlier hunt" block offers it to the sponsor's wallet), which returns the 1,000 Mock BLEND.

**The first week on the version 2 hunt, 3 December 2026**, announced right after the move at the owner's request
(a fresh weekly season at once, not from the following Monday; all times UTC):

| Hunt | Season | Runs | Target | Waters | Level | Casts a day | Chance to hook, base / best | Prize |
|---|---|---|---|---|---|---|---|---|
| 1. The Gilded Guest (Easy) | 0 | 4 Dec 00:00 to 6 Dec 00:00 | Golden Carp | Village Pond, Forest River | any | 20 | 1 in 31 / 1 in 21 | 200 Mock BLEND |
| 2. The Night Catfish (Medium) | 1 | 6 Dec 00:00 to 8 Dec 00:00 | Wels Catfish | Village Pond, Forest River, Deep Lake | 2 | 16 | 1 in 42 / 1 in 21 | 300 Mock BLEND |
| 3. The Wandering Bluefin (Hard) | 2 | 8 Dec 00:00 to 11 Dec 00:00 | Bluefin Tuna | Forest River, Deep Lake, Northern Sea | 3 | 12 | 1 in 51 / 1 in 17 | 500 Mock BLEND |

- from `contracts/script/seasons/weeks/2026-w49.json`, with `announceWeek()`: three `create`, one `approve` and
  three `fund`, all in block 44,340,254 (the hashes are in
  `contracts/broadcast/SeasonHunt.s.sol/20994/announceWeek-latest.json`); the record is
  `deployments/weeks/20994/2026-w49.json`;
- **funding**: the sponsor is the owner's address, which held 74 Mock BLEND. With the owner's explicit go-ahead
  for exactly this, 1,000 Mock BLEND were minted to it (the testnet's BLEND is a mock with an open `mint`;
  transaction `0x7c6bbbfadd4970cdc173a3c29269fa7bd67d95f18fdfa479f3997b07f86214dd`, block 44,340,232) and put
  into the three hunts. No player's wallet was involved and nothing of value was spent;
- read back from the chain afterwards: three seasons, each Upcoming, funded by that sponsor, with no ticket; the
  dates follow one another without a gap or an overlap; the settle window is six hours; the hunt holds 1,000
  Mock BLEND and has 1,000 in escrow; the sponsor is back at 74;
- **entry is free** (no `ticketPearl` line) and no paid lure or ticket was introduced;
- the base chances are fitted to five anglers under the landing rule (`pnpm sim:week`,
  `web/SEASON_HUNT_BALANCE.md`): about 3, 2.5 and 2 hits that can win expected per hunt, a winner in about 95%,
  92% and 86% of hunts. The page shows the chance to hook the target and says that landing the fish is not in
  that number.

**Not exercised on the live network:** a seasonal cast by a real player on the version 2 hunt through Fluent
Connect, a real hit settled there, and a real claim. The whole flow ran against the live contracts on a fork
(above) and the keeper is not running, so the first real hit will be recorded by its player's own page.
