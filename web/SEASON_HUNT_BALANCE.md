# Season Hunt: balance

How likely one seasonal cast should be to hook the target, what tackle should add to it, and what follows for the
length of a season, the share of wins and the price of a wallet. The design is in
[SEASON_HUNT.md](../SEASON_HUNT.md).

## Recommendation

| Parameter | Value | Why |
|---|---|---|
| Bonus table | **Recommended**: rod, lure and water bonuses added, capped at +200% | The best tackle is worth exactly 3×, mid-range tackle 2.45×, a first bought rod and lure 1.7×: inside the 2–3× the brief asks for, and every step up the ladder buys something |
| Base chance | **3 divided by the casts the crowd is expected to make**, counted at base-chance weight: about 1 in 43 per expected angler (1 in 4,300 for 100, 1 in 42,800 for 1,000) | Three expected hits a season: about one season in twenty ends with no winner, the median season is won on day 2, about a third are over on day 1 |
| Daily cap | 20 casts per wallet and UTC day | A full energy bar's worth. Players in the model stay under it; it stops a scripted pond wallet at 140 casts a season where its energy would allow 356 |
| Length | 7 days | Long enough that a player who joins on day 3 still has most of their chances |
| Entry | Free on the testnet. **Not free for a prize worth scripting for**: see "Many wallets in one hand" | A free wallet has the base chance at no cost |

Three things in these tables do not depend on how the model crowd is drawn, and they are the ones to rely on:

1. **Tackle changes who wins, not whether somebody does.** With the base chance fitted to the crowd, every table
   gives the same season: the same share with no winner, the same winning day. The cap only moves the wins between
   kinds of players.
2. **The base chance has to match the crowd, and nothing else matters as much.** Set for 1,000 anglers when 100
   come, three seasons in four end empty; set for 100 when 1,000 come, the season is over on its first day. A tenfold
   miss in either direction breaks the season. Until attendance is known from real seasons, set the base chance
   from the last season's cast count, not from hope.
3. **A free season belongs to whoever runs the most wallets.** A wallet with the free rod costs nothing and is
   worth 140 base-chance casts; a hundred of them equal a hundred real players.

The season file in the repository (`contracts/script/seasons/stray-taimen.json`) uses the recommended table with a
base chance of 1 in 125, which is this rule applied to the testnet's present crowd of about five players.

## How it is simulated

`pnpm sim:hunt` (`sim/hunt.ts`, `sim/hunt.sim.ts`) plays whole seasons and rewrites the tables below.

- **The chance of a cast is the contract's arithmetic**, taken from `src/game/hunt.ts`, the module the client
  uses, which is tested against the contract's own numbers. Energy, prices, rod wear and XP come from the game's
  content tables.
- **The crowd is a model, not a measurement.** Four kinds of anglers, each with a tackle set, a water, a number of
  casts they would like to make a day and a share of the crowd. The testnet has had three or four active players a
  week, far too few to measure a mix from. The shares and appetites are written down in `ANGLERS` and can be
  changed in one place.
- **Casts are limited as in the game**: by the daily cap and by energy (a full bar of 20 and a point every half
  hour, 356 over a week), at the energy price of the angler's water.
- **A season is played day by day.** Each cast is an independent draw. Within a day everybody's casts are taken
  to be evenly mixed, so the earliest hit of the day is equally likely to be any of the day's hits; it wins and
  ends the season. 20,000 seasons per row (4,000 per cell of the mismatch matrix), from a fixed seed, so the
  tables are reproducible.
- **Fitting.** The base chance of a row is chosen so that the crowd's casts add up to a given number of expected
  hits, three unless stated.

What is not modelled: players changing behaviour during a season (stopping after a few days, or fishing harder as
the end nears), the casts refused after a hit is recorded but before it is final, and anybody's choice of water for
ordinary reasons. None of these changes the three conclusions above.

## Tables

<!-- sim:hunt:begin -->
### The model crowd

A season of 7 days, 20 seasonal casts per wallet and UTC day. A wallet has 356 energy over the season (a full bar and a point every half hour).

| Angler | Tackle and water | Share of the crowd | Casts a day | Energy per cast |
|---|---|---|---|---|
| Newcomer | Willow Rod, bare hook, Village Pond | 55% | 8.0 | 1 |
| Regular | Carbon Spinner, Copper Spinner, Forest River | 30% | 14.0 | 1 |
| Enthusiast | Taiga Fly, Feather Fly, Deep Lake | 12% | 18.0 | 2 |
| Best equipped | Pearl Master, Abyss Spoon, Northern Sea | 3% | 17.0 | 3 |

### What tackle buys under each bonus table

The chance of one cast as a multiple of the base chance.

| Table | Newcomer | Regular | Enthusiast | Best equipped | Cap |
|---|---|---|---|---|---|
| Flat: tackle changes nothing | ×1.00 | ×1.00 | ×1.00 | ×1.00 | ×1 |
| Gentle: the same bonuses, capped at +100% (2×) | ×1.00 | ×1.70 | ×2.00 | ×2.00 | ×2 |
| Recommended: capped at +200% (3×) | ×1.00 | ×1.70 | ×2.45 | ×3.00 | ×3 |
| Steep: every bonus doubled, capped at +400% (5×) | ×1.00 | ×2.40 | ×3.90 | ×5.00 | ×5 |

### The recommended table, item by item

Bonuses are percentages of the base chance. They are added, and the sum is capped at +200%.

| Rod | Bonus | Lure | Bonus | Water | Bonus |
|---|---|---|---|---|---|
| Willow Rod | +0% | Silver Spoon | +20% | Village Pond | +0% |
| Carbon Spinner | +30% | Copper Spinner | +30% | Forest River | +10% |
| Ironwood Rod | +20% | Feather Fly | +60% | Deep Lake | +25% |
| Taiga Fly Rod | +60% | Glow Jig | +20% | Northern Sea | +40% |
| Deep Troller | +30% | Topwater Popper | +10% |  |  |
| Pearl Master | +80% | Abyss Spoon | +80% |  |  |

### Seasons by crowd size, each with the base chance fitted to it

The base chance is set so that the crowd hooks the target 3 times a season on average; 20,000 seasons per row.

| Table | Anglers | Casts in a season | Base chance per cast | Nobody wins | Casts until the win, median | mean | Winning day, median | Over on day 1 | Won by Newcomer | Won by Regular | Won by Enthusiast | Won by Best equipped |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Flat | 10 | 756 | 1 in 252 | 5.0% | 163 | 213 | 2 | 35% | 45% | 39% | 16% | 0% |
| Flat | 100 | 7,888 | 1 in 2,630 | 5.1% | 1,691 | 2,184 | 2 | 35% | 39% | 37% | 19% | 5% |
| Flat | 1,000 | 78,880 | 1 in 26,300 | 5.2% | 17,021 | 22,175 | 2 | 35% | 39% | 37% | 19% | 5% |
| Flat | 10,000 | 788,800 | 1 in 263,000 | 5.0% | 167,605 | 218,766 | 2 | 35% | 39% | 37% | 19% | 4% |
| Gentle | 10 | 756 | 1 in 363 | 4.6% | 165 | 214 | 2 | 35% | 31% | 46% | 23% | 0% |
| Gentle | 100 | 7,888 | 1 in 3,940 | 4.7% | 1,701 | 2,220 | 2 | 34% | 25% | 42% | 26% | 6% |
| Gentle | 1,000 | 78,880 | 1 in 39,400 | 5.0% | 16,667 | 21,979 | 2 | 35% | 26% | 42% | 25% | 6% |
| Gentle | 10,000 | 788,800 | 1 in 393,900 | 4.8% | 166,227 | 218,969 | 2 | 35% | 26% | 42% | 26% | 6% |
| Recommended | 10 | 756 | 1 in 381 | 5.0% | 165 | 214 | 2 | 35% | 30% | 44% | 27% | 0% |
| Recommended | 100 | 7,888 | 1 in 4,280 | 5.0% | 1,689 | 2,210 | 2 | 35% | 24% | 39% | 29% | 8% |
| Recommended | 1,000 | 78,880 | 1 in 42,800 | 4.9% | 17,027 | 22,139 | 2 | 35% | 24% | 39% | 29% | 8% |
| Recommended | 10,000 | 788,800 | 1 in 428,300 | 4.8% | 170,234 | 222,721 | 2 | 35% | 24% | 39% | 29% | 8% |
| Steep | 10 | 756 | 1 in 511 | 4.9% | 165 | 214 | 2 | 34% | 22% | 46% | 32% | 0% |
| Steep | 100 | 7,888 | 1 in 5,940 | 4.9% | 1,688 | 2,214 | 2 | 35% | 17% | 40% | 33% | 10% |
| Steep | 1,000 | 78,880 | 1 in 59,400 | 4.9% | 17,025 | 22,247 | 2 | 35% | 17% | 40% | 33% | 10% |
| Steep | 10,000 | 788,800 | 1 in 593,800 | 5.1% | 171,705 | 223,818 | 2 | 34% | 17% | 40% | 33% | 10% |

### Who wins, against who fishes (1,000 anglers)

| Table | Newcomer | Regular | Enthusiast | Best equipped |
|---|---|---|---|---|
| Share of the anglers | 55% | 30% | 12% | 3% |
| Share of the casts | 39% | 37% | 19% | 5% |
| Share of the wins, Flat | 39% | 37% | 19% | 4% |
| Share of the wins, Gentle | 26% | 43% | 25% | 6% |
| Share of the wins, Recommended | 24% | 39% | 29% | 8% |
| Share of the wins, Steep | 17% | 40% | 33% | 10% |

### When the crowd is not the one the season was set for (recommended table)

Rows: the crowd the base chance was fitted to. Columns: the crowd that came. Each cell: seasons nobody wins / the median winning day of the seasons that are won / seasons over on day 1.

| Fitted to | 10 came | 100 came | 1,000 came | 10,000 came |
|---|---|---|---|---|
| 10 (1 in 381) | 5% / day 2 / 35% | 0% / day 1 / 99% | 0% / day 1 / 100% | 0% / day 1 / 100% |
| 100 (1 in 4,280) | 76% / day 4 / 4% | 5% / day 2 / 34% | 0% / day 1 / 99% | 0% / day 1 / 100% |
| 1,000 (1 in 42,800) | 98% / day 4 / 0% | 75% / day 4 / 4% | 5% / day 2 / 35% | 0% / day 1 / 99% |
| 10,000 (1 in 428,300) | 100% / no winner / 0% | 97% / day 4 / 1% | 75% / day 4 / 4% | 5% / day 2 / 34% |

### How often a season has no winner, by how many hits it is set for

1,000 anglers, recommended table. Fewer expected hits make a season last longer and end empty more often.

| Expected hits in a season | Base chance per cast | Nobody wins | Winning day, median | Over on day 1 |
|---|---|---|---|---|
| 1 | 1 in 128,500 | 37.1% | 3 | 13% |
| 2 | 1 in 64,300 | 13.1% | 2 | 25% |
| 3 | 1 in 42,800 | 5.3% | 2 | 35% |
| 5 | 1 in 25,700 | 0.7% | 1 | 51% |
| 8 | 1 in 16,100 | 0.0% | 1 | 68% |

### What a season costs a player (recommended table, 1,000 anglers)

| Angler | Casts | Energy | Share of the season’s energy | PEARL for lures | PEARL of rod wear | Rod, once | Chance per cast | Own chance to hook it in the season |
|---|---|---|---|---|---|---|---|---|
| Newcomer | 56 | 56 | 16% | 0 | 0 | 0 | 1 in 42,800 | 0.13% |
| Regular | 98 | 98 | 28% | 300 | 147 | 1,500 | 1 in 25,200 | 0.39% |
| Enthusiast | 126 | 252 | 71% | 1,200 | 378 | 12,000 | 1 in 17,500 | 0.72% |
| Best equipped | 119 | 357 | 100% | 15,000 | 1,190 | 150,000 | 1 in 14,300 | 0.83% |

### Many wallets in one hand (recommended table)

Extra wallets with free tackle, each making all 20 casts every day, join the crowd. The cell is the chance that the winner is one of them.

| Honest anglers | 10 wallets | 100 wallets | 1,000 wallets | 10,000 wallets |
|---|---|---|---|---|
| 10 | 55% | 92% | 99% | 100% |
| 100 | 10% | 52% | 92% | 99% |
| 1,000 | 1% | 10% | 52% | 92% |
| 10,000 | 0% | 1% | 10% | 52% |

What each extra wallet costs its owner under a season’s entry rules:

| Entry rule | Cost per wallet |
|---|---|
| None (the MVP season) | Nothing but gas: energy is free and refills |
| Level 3 | 300 XP: about 42 ordinary casts at the pond, 0.9 days of a wallet’s energy |
| Level 5 | 1,000 XP: about 139 ordinary casts at the pond, 2.9 days of a wallet’s energy |
| Level 8 | 2,800 XP: about 390 ordinary casts at the pond, 8.1 days of a wallet’s energy |
| A paid rod (Carbon Spinner) | 1,500 PEARL, earned by selling fish or bought |

For scale: the honest crowd of 1,000 makes 128,504 base-chance casts’ worth of attempts a season, and one full-cap free wallet 140.

### A season ticket: what it has to cost (recommended table)

A ticket is PEARL burned once per wallet and season. The exchange sells 100 PEARL for 1 BLEND and buys none back. The cell is the ticket at which one more free-tackle wallet at the daily cap (140 casts) is worth exactly what it pays: its share of the season’s chance, times the prize, times the 95% of seasons that are won. At that price and above, no pack of wallets pays for itself with bought PEARL.

| Honest anglers | Prize 200 BLEND | Prize 300 BLEND | Prize 500 BLEND | Prize 1,000 BLEND |
|---|---|---|---|---|
| 10 | 2,071 PEARL | 3,107 PEARL | 5,178 PEARL | 10,357 PEARL |
| 100 | 205 PEARL | 307 PEARL | 512 PEARL | 1,024 PEARL |
| 1,000 | 21 PEARL | 31 PEARL | 52 PEARL | 103 PEARL |
| 10,000 | 2 PEARL | 3 PEARL | 5 PEARL | 10 PEARL |

### A pack of wallets against a ticket (100 honest anglers, prize 500 BLEND)

The pack is the size that earns its owner the most at that price (capped at 10,000 wallets where every further wallet pays). BLEND, averaged over seasons; the tickets are bought at the exchange.

| Ticket | Best pack | Chance the winner is in it | Wins | Pays for tickets | Net |
|---|---|---|---|---|---|
| none | 10,000 wallets | 99% | 470.8 | 0.0 | +470.8 |
| 128 PEARL (a quarter of break-even) | 93 wallets | 50% | 239.1 | 119.0 | +120.1 |
| 256 PEARL (half of break-even) | 39 wallets | 30% | 141.7 | 99.8 | +41.8 |
| 512 PEARL (break-even) | 1 wallet | 1% | 5.1 | 5.1 | +0.0 |
| 1,024 PEARL (twice break-even) | 0 wallets | 0% | 0.0 | 0.0 | +0.0 |

A pack of 100 wallets that comes anyway at the break-even price wins 247.7 BLEND on average and burns 512.0 BLEND of PEARL.

### What the same ticket is to an honest angler (100 honest anglers, prize 500 BLEND)

The ticket is the break-even one of the table above, 512 PEARL. “Worth” is the angler’s own share of the season’s chance times the prize, in PEARL at the exchange’s rate. An ordinary cast at the Village Pond with the free rod brings 23.8 PEARL, and a wallet’s energy 1,144 PEARL a day there.

| Angler | Own share of the season’s chance | Worth of that share | Ticket | Ticket ÷ worth | Ticket in pond casts |
|---|---|---|---|---|---|
| Newcomer | 0.44% | 207 PEARL | 512 PEARL | ×2.5 | 21 |
| Regular | 1.30% | 616 PEARL | 512 PEARL | ×0.8 | 21 |
| Enthusiast | 2.40% | 1,141 PEARL | 512 PEARL | ×0.4 | 21 |
| Best equipped | 2.77% | 1,316 PEARL | 512 PEARL | ×0.4 | 21 |

### Version 2: from a hooked target to a catch that can win

On a version 2 hunt, hooking the target is not enough: the seasonal cast must also end with a landed fish. The two are independent, so of the casts that hook the target only the share whose fish bites and is reeled in can win. That share, by angler, from the cast model of the main game with the reel judge on (`sim/lab.ts`, the model players of the reel simulation):

| Angler | Water | A fish bites | The reel fight is won | The cast ends with a landed fish |
|---|---|---|---|---|
| Newcomer | Village Pond | 65% | 99% | 64% |
| Regular | Forest River | 71% | 100% | 71% |
| Enthusiast | Deep Lake | 65% | 94% | 61% |
| Best equipped | Northern Sea | 65% | 99% | 64% |

What that does to a season of 7 days under the recommended table, for the small crowds of a testnet. "Fitted to hooks" is the base chance of the first hunt contract's rule (3 hooks expected): under version 2 it leaves fewer hits that can win and more seasons without a winner. "Fitted to landed hits" is the base chance that brings the 3 back; it is the number a version 2 season should carry.

| Anglers | Fitted to hooks | Hits that can win at that chance | Nobody wins | Fitted to landed hits | Hooks expected | Hits that can win | Nobody wins |
|---|---|---|---|---|---|---|---|
| 1 | 1 in 30 | 1.20 | 30.0% | 1 in 30 | 1.87 | 1.20 | 30.0% |
| 5 | 1 in 214 | 1.94 | 14.4% | 1 in 138 | 4.65 | 3.00 | 5.0% |
| 10 | 1 in 381 | 1.99 | 13.7% | 1 in 253 | 4.52 | 3.00 | 5.0% |
| 25 | 1 in 1,080 | 1.97 | 13.9% | 1 in 709 | 4.56 | 3.00 | 5.0% |
| 50 | 1 in 2,090 | 1.98 | 13.8% | 1 in 1,380 | 4.54 | 3.00 | 5.0% |
| 100 | 1 in 4,280 | 1.98 | 13.8% | 1 in 2,830 | 4.55 | 3.00 | 5.0% |

### A ticket earned, not bought

PEARL is also earned by fishing, and energy is free. A wallet that fishes the pond with all its energy and sells every fish earns about 1,144 PEARL a day, 8,005 a week. This is what a ticket costs such a wallet in its own time, every season:

| Ticket | Pond casts to earn it | Days of a wallet’s energy | BLEND, if bought instead |
|---|---|---|---|
| 100 PEARL | 4 | 0.1 | 1.0 |
| 250 PEARL | 10 | 0.2 | 2.5 |
| 500 PEARL | 21 | 0.4 | 5.0 |
| 1,000 PEARL | 42 | 0.9 | 10.0 |
| 2,500 PEARL | 105 | 2.2 | 25.0 |
| 5,000 PEARL | 210 | 4.4 | 50.0 |

<!-- sim:hunt:end -->

## Setting a ticket

A hunt can ask every wallet for a ticket in PEARL, burned once per season (`ticketPearl` in a week file;
SEASON_HUNT.md, "How a season runs"). The four tables above it are arithmetic on the same model crowd, with no
sampling. What they say:

1. **The price that stops a bought pack is `rate × prize × 95% × 140 ÷ (the honest crowd's weighted casts)`.**
   It is the worth of one more free-tackle wallet. It falls as the crowd grows (512 PEARL for 500 BLEND and 100
   anglers, 52 for 1,000 anglers) and it has to be set for the crowd that is expected, like the base chance. Set
   too low it leaves a profit: at half the price a pack still nets 8% of the prize, at a quarter 24%.
2. **A flat ticket weighs most on the player with the least.** At the break-even price a newcomer pays 2.5 times
   what their own chance is worth and the best-equipped angler 0.4 times. The easy hunt of a week is the one a
   newcomer fishes; a ticket there costs the hunt its open door.
3. **Earned PEARL is cheap.** One ordinary cast at the pond brings about 24 PEARL and a wallet has 48 energy a
   day, so the 512 PEARL ticket is under half a day of one wallet's play. PEARL cannot be sold back for BLEND, so
   to a farm that earns it, it costs time and gas only. Against such a farm the ticket is a recurring delay per
   wallet and season, on top of the one-time `minLevel`; it is not a wall.

A way to use it that follows from this: no ticket on the easy hunt, and on the medium and hard hunts the
break-even price for the crowd expected, rounded up. For prizes of 200, 300 and 500 BLEND and a crowd of 100
that is 0, about 310 and about 520 PEARL. The week files in the repository have no `ticketPearl` lines: the first
week on the version 2 hunt is free on purpose, and the price is the organiser's decision.

Assumptions to keep in mind: the pack fishes free tackle at the pond at the daily cap, which is its cheapest
wallet; the honest crowd is the model crowd; a season is won 95% of the time. A pack with paid tackle has a
larger share per wallet and a larger cost per wallet; the tables do not cover it.

## Weekly seasons: three hunts

A weekly season is three hunts one after another, each a season of the contract with its own fish, rules and
prize (see "Weekly seasons" in [SEASON_HUNT.md](../SEASON_HUNT.md)). `pnpm sim:week` (`sim/week.ts`,
`sim/week.sim.ts`) reads the repository's week file, `contracts/script/seasons/weeks/2026-w49.json` (another one
with `WEEK=<id> pnpm sim:week`), and rewrites the tables of this section, so they describe the rules that would be
created and not a copy of them.

**The simulation plays the rule of a version 2 hunt.** Hooking the target is not enough: the seasonal cast must
also end with a landed fish. So a hit is counted only for the share of an angler's casts on which a fish bites
and the reel fight is won, taken from the cast model of the main game with the reel judge on (`landingOf` in
`sim/hunt.ts`: about two casts in three for the model anglers, by water and tackle). Every "hits" number below is
of hits that can win; "hooks" is what the draw alone gives, and the gap between the two is what the landing rule
costs. The page shows the chance to hook the target and says in words that landing is not in it; it never shows
the combined number as if it were the contract's.

**What makes a hunt harder.** Not a rarer fish alone: the target's ordinary rarity plays no part in the seasonal
draw, and ordinary fishing odds, equipment attributes, energy and cast prices are not touched. A hunt's difficulty
is five numbers of its own rules:

| Lever | Easy | Medium | Hard | What it does |
|---|---|---|---|---|
| Who may enter (`minLevel`, `waters`) | everybody, from the first water | level 2, three waters | level 3, and no Village Pond | Fewer anglers and fewer casts for the same prize |
| Casts a day (`dailyAttempts`) | 20 | 16 | 12 | Fewer chances per wallet, and a scripted wallet is worth less |
| Expected hits (the base chance against the crowd) | 3 | 2.5 | 2 | A longer hunt, and one that ends with no winner more often |
| What tackle can add (`maxBonus` and the bonus tables) | +50% | +100% | +200% | Progress counts for more: the best tackle is worth 1.5×, 2× and 3× the base chance |
| Length | 2 days | 2 days | 3 days | Room for the lower chance to be met |

The prizes follow the same order: 20%, 30% and 50% of the pool.

**What the first version 2 week is balanced for.** A crowd of five, about what the testnet has (six wallets
played in the three weeks before it, three of them in its own week). The base chances in the file are the ones
`fitBase` gives for five model anglers under the landing rule (1 in 31, 1 in 42, 1 in 51 to hook the target; for
a newcomer at the pond that is about 1 in 49 and 1 in 65 for a cast that can win), and a test fails if the file
and the model disagree. The tables then say, for that crowd: a winner in 95%, 92% and 86% of hunts; half of the
hunts over after 9, 11 and 25 hours; about three weeks in four pay all three prizes, and about one week in a
hundred has every hunt over within two hours of opening. With a single angler fishing, the first two hunts are
won about half of the time each and no model newcomer can enter the third. If ten times the crowd comes, every
hunt is over within the hour: a week's chances are for the crowd it was written for.

**What the simulation assumes**, beyond the season simulation above:

- *Levels and waters.* The four model anglers are given a level (2, 5, 8, 12) and opened waters (`LEVEL`,
  `OPENED` in `sim/week.ts`). An angler who cannot enter a hunt makes no casts in it. An angler who can fishes the
  water that gives the most chance a day, counting what the water's energy price lets them cast: a full bar when
  the hunt opens and what regenerates while it runs.
- *The hour of a cast.* A hunt is played hour by hour. Of the anglers fishing on a hunt's first day, 15% (`EAGER`)
  are taken to be waiting for it to open and make that day's casts in its first two hours; everybody else, and
  everybody on later days, is spread evenly over the day. This is the number the "within 2 h" column leans on, and
  it is a guess: nobody has watched a hunt open yet. At 30% the easy hunt would be over within two hours about
  four times in ten.
- *The Hard hunt on a small testnet.* With level 3 required and no Village Pond, more than half of the model crowd
  cannot enter: 2 of 5. That is the intent (it is the hunt progress is for), and it is also why its prize is the
  largest. If the real crowd has nobody at level 3 the hunt cannot be won; check before announcing a week and
  lower `minLevel` in the file if so. On 3 December 2026 the six recent testnet players were at levels 1, 1, 1,
  1, 2 and 4: one could enter that day. Level 3 is 300 XP, which also opens the Forest River: about a day of
  fishing the pond, and the Hard hunt opens on the fifth day of the week, so it is within reach of anybody who
  plays the first two hunts.
- *One angler, three hunts.* The three hunts are drawn independently. The same wallet may win more than one of
  them; nothing in the contract or in the model stops it.

**What does not depend on the crowd model.** As for a single season: fitted to its crowd, a hunt behaves the same
at any size, and the fit is what matters. The last but one table shows the week file meeting a crowd ten times
larger than it was written for: every hunt is over in under an hour. A week's base chances must be set from the
casts of the week before, hunt by hunt, and the file is the place to do it: `pnpm sim:week` prints the fitted
value for each size.

<!-- sim:week:begin -->
### The three hunts of `2026-w49` ("The First Landing")

From `contracts/script/seasons/weeks/2026-w49.json`: 7 days from 2026-12-04T00:00:00Z, 1,000 BLEND in all.

| Hunt | Difficulty | Runs | Prize | Target | Waters (bonus) | Level | Casts a day | Tackle cap | Best tackle | Set for |
|---|---|---|---|---|---|---|---|---|---|---|
| 1. The Gilded Guest | Easy | day 1 to 2, 48 h | 200 BLEND (20%) | Golden Carp | Village Pond, Forest River (+10%) | any | 20 | +50% | ×1.5 | 3 hits |
| 2. The Night Catfish | Medium | day 3 to 4, 48 h | 300 BLEND (30%) | Wels Catfish | Village Pond, Forest River (+15%), Deep Lake (+30%) | 2+ | 16 | +100% | ×2.0 | 2.5 hits |
| 3. The Wandering Bluefin | Hard | day 5 to 7, 72 h | 500 BLEND (50%) | Bluefin Tuna | Forest River, Deep Lake (+25%), Northern Sea (+40%) | 3+ | 12 | +200% | ×3.0 | 2 hits |

### Who can enter, and how they fish each hunt

The model anglers of the season simulation, with a level and opened waters each. A cell is the water the angler fishes, the seasonal casts a day, the chance of a cast against the base chance, and how many of their casts end with a landed fish; "cannot enter" is the level or the waters.

| Angler | Share of the crowd | Level | Waters opened | 1. The Gilded Guest | 2. The Night Catfish | 3. The Wandering Bluefin |
|---|---|---|---|---|---|---|
| Newcomer | 55% | 2 | Village Pond | Village Pond, 8 a day, ×1.00, 64% landed | Village Pond, 8 a day, ×1.00, 64% landed | cannot enter |
| Regular | 30% | 5 | Village Pond, Forest River, Deep Lake | Forest River, 14 a day, ×1.30, 71% landed | Deep Lake, 14 a day, ×1.70, 66% landed | Deep Lake, 12 a day, ×1.85, 66% landed |
| Enthusiast | 12% | 8 | Village Pond, Forest River, Deep Lake, Northern Sea | Forest River, 18 a day, ×1.50, 69% landed | Forest River, 16 a day, ×1.95, 69% landed | Northern Sea, 12 a day, ×2.60, 62% landed |
| Best equipped | 3% | 12 | Village Pond, Forest River, Deep Lake, Northern Sea | Forest River, 20 a day, ×1.50, 65% landed | Forest River, 16 a day, ×2.00, 65% landed | Northern Sea, 12 a day, ×3.00, 64% landed |

### From a hooked target to a cast that can win

Hooking the target is not enough: the seasonal cast must also end with a landed fish. With the base chances of the week file, per cast: the chance to hook the target (the number the page shows, exactly what the contract draws), the share of the angler's casts whose fish bites and is landed (the cast model of the main game, with the reel judge), and the two together, the chance that one cast is a hit that can win. No bite, a lost fight and a cast left in the water all fall in the gap between the two.

| Hunt | Angler | Water | Hooks the target | Fish bites and is landed | A cast that can win |
|---|---|---|---|---|---|
| 1. The Gilded Guest | Newcomer | Village Pond | 1 in 31 | 64% | 1 in 49 |
| 1. The Gilded Guest | Regular | Forest River | 1 in 24 | 71% | 1 in 34 |
| 1. The Gilded Guest | Enthusiast | Forest River | 1 in 21 | 69% | 1 in 30 |
| 1. The Gilded Guest | Best equipped | Forest River | 1 in 21 | 65% | 1 in 32 |
| 2. The Night Catfish | Newcomer | Village Pond | 1 in 42 | 64% | 1 in 65 |
| 2. The Night Catfish | Regular | Deep Lake | 1 in 25 | 66% | 1 in 37 |
| 2. The Night Catfish | Enthusiast | Forest River | 1 in 22 | 69% | 1 in 31 |
| 2. The Night Catfish | Best equipped | Forest River | 1 in 21 | 65% | 1 in 32 |
| 3. The Wandering Bluefin | Newcomer | cannot enter | — | — | — |
| 3. The Wandering Bluefin | Regular | Deep Lake | 1 in 28 | 66% | 1 in 41 |
| 3. The Wandering Bluefin | Enthusiast | Northern Sea | 1 in 20 | 62% | 1 in 32 |
| 3. The Wandering Bluefin | Best equipped | Northern Sea | 1 in 17 | 64% | 1 in 26 |

### Each hunt by crowd size, with the base chance fitted to the crowd

The base chance is set so that the crowd makes the number of hits that can win (target hooked, fish landed) the hunt is set for; "hooks" is how many casts hook the target for that, landed or not. Where nobody of a crowd can enter, or the chance would pass the contract's cap, the row says so. Worked out from the model, not sampled. "Within 2 h" is the chance that the hunt is over 2 hours after it opens; "half are over by" is the median time to the first catch; "mean" is the average among the hunts that have a winner.

| Hunt | Anglers | Can enter | Eligible casts | Base chance | Best tackle | Hooks | Hits that can win | A winner | No winner | Within 2 h | Half are over by | Mean time to the catch | Casts before the win |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1. The Gilded Guest | 1 | 1 | 16 | 1 in 15 | 1 in 10 | 1.07 | 0.69 | 49.7% | 50.3% | 7.3% | never | 20.3 h | 7 |
| 1. The Gilded Guest | 5 | 5 | 112 | 1 in 31 | 1 in 21 | 4.43 | 3.00 | 95.0% | 5.0% | 28.2% | 8.8 h | 12.0 h | 31 |
| 1. The Gilded Guest | 10 | 10 | 216 | 1 in 59 | 1 in 39 | 4.41 | 3.00 | 95.0% | 5.0% | 28.2% | 8.8 h | 12.0 h | 61 |
| 1. The Gilded Guest | 25 | 25 | 568 | 1 in 158 | 1 in 106 | 4.42 | 3.00 | 95.0% | 5.0% | 28.2% | 8.8 h | 12.0 h | 160 |
| 1. The Gilded Guest | 50 | 50 | 1,124 | 1 in 312 | 1 in 208 | 4.41 | 3.00 | 95.0% | 5.0% | 28.2% | 8.8 h | 12.0 h | 316 |
| 1. The Gilded Guest | 100 | 100 | 2,272 | 1 in 634 | 1 in 423 | 4.41 | 3.00 | 95.0% | 5.0% | 28.2% | 8.8 h | 12.0 h | 639 |
| 2. The Night Catfish | 1 | 1 | 16 | 1 in 20 | 1 in 10 | 0.80 | 0.52 | 40.3% | 59.7% | 5.5% | never | 21.0 h | 7 |
| 2. The Night Catfish | 5 | 5 | 108 | 1 in 42 | 1 in 21 | 3.75 | 2.50 | 91.8% | 8.2% | 24.1% | 11.4 h | 13.5 h | 34 |
| 2. The Night Catfish | 10 | 10 | 212 | 1 in 80 | 1 in 40 | 3.77 | 2.50 | 91.8% | 8.2% | 24.1% | 11.4 h | 13.5 h | 66 |
| 2. The Night Catfish | 25 | 25 | 548 | 1 in 214 | 1 in 107 | 3.77 | 2.50 | 91.8% | 8.2% | 24.1% | 11.4 h | 13.5 h | 170 |
| 2. The Night Catfish | 50 | 50 | 1,092 | 1 in 425 | 1 in 212 | 3.77 | 2.50 | 91.8% | 8.2% | 24.1% | 11.4 h | 13.5 h | 339 |
| 2. The Night Catfish | 100 | 100 | 2,200 | 1 in 862 | 1 in 431 | 3.77 | 2.50 | 91.8% | 8.2% | 24.1% | 11.4 h | 13.5 h | 684 |
| 3. The Wandering Bluefin | 1 | 0 | 0 | — | — | 0 | 0 | 0% | 100% | 0% | never | — | — |
| 3. The Wandering Bluefin | 5 | 2 | 72 | 1 in 51 | 1 in 17 | 3.14 | 2.00 | 86.5% | 13.5% | 13.7% | 25.0 h | 23.8 h | 25 |
| 3. The Wandering Bluefin | 10 | 4 | 144 | 1 in 95 | 1 in 32 | 3.08 | 2.00 | 86.5% | 13.5% | 13.7% | 25.0 h | 23.8 h | 49 |
| 3. The Wandering Bluefin | 25 | 11 | 396 | 1 in 276 | 1 in 92 | 3.09 | 2.00 | 86.5% | 13.5% | 13.7% | 25.0 h | 23.8 h | 136 |
| 3. The Wandering Bluefin | 50 | 22 | 792 | 1 in 540 | 1 in 180 | 3.09 | 2.00 | 86.5% | 13.5% | 13.7% | 25.0 h | 23.8 h | 272 |
| 3. The Wandering Bluefin | 100 | 45 | 1,620 | 1 in 1,110 | 1 in 372 | 3.09 | 2.00 | 86.5% | 13.5% | 13.7% | 25.0 h | 23.8 h | 557 |

### What tackle and progress buy (100 anglers)

The share of each hunt’s casts and of its wins by kind of angler, and the same as an advantage: wins per cast against the hunt’s average.

| Hunt | | Newcomer | Regular | Enthusiast | Best equipped |
|---|---|---|---|---|---|
| 1. The Gilded Guest | Anglers who can enter | 55 | 30 | 12 | 3 |
| | Share of the casts | 39% | 37% | 19% | 5% |
| | Share of the wins | 30% | 41% | 23% | 6% |
| | Wins per cast, against the average | ×0.77 | ×1.10 | ×1.23 | ×1.16 |
| 2. The Night Catfish | Anglers who can enter | 55 | 30 | 12 | 3 |
| | Share of the casts | 40% | 38% | 17% | 4% |
| | Share of the wins | 26% | 44% | 24% | 6% |
| | Wins per cast, against the average | ×0.66 | ×1.15 | ×1.37 | ×1.33 |
| 3. The Wandering Bluefin | Anglers who can enter | — | 30 | 12 | 3 |
| | Share of the casts | — | 67% | 27% | 7% |
| | Share of the wins | — | 60% | 31% | 9% |
| | Wins per cast, against the average | — | ×0.89 | ×1.16 | ×1.41 |

### The week as a whole, fitted to its crowd

20,000 weeks per row, sampled hour by hour. "Every hunt over within 2 h" is the week the design is meant to avoid: three hunts that all end right after they open.

| Anglers | 3 winners | 2 | 1 | None | Every hunt over within 2 h | A hunt still on a day after it opened | Share of the pool paid out |
|---|---|---|---|---|---|---|---|
| 1 | 0% | 20% | 50% | 29.9% | 0.0% | 93% | 22% |
| 5 | 76% | 23% | 2% | 0.1% | 0.9% | 73% | 90% |
| 10 | 76% | 22% | 2% | 0.1% | 0.9% | 73% | 90% |
| 25 | 76% | 22% | 2% | 0.1% | 0.9% | 72% | 90% |
| 50 | 75% | 23% | 2% | 0.0% | 0.9% | 73% | 90% |
| 100 | 76% | 22% | 2% | 0.0% | 0.9% | 73% | 90% |

### The week file as written, when another crowd comes

The file's base chances are fitted to 5 anglers. Each cell: no winner / over within 2 h / half are over by.

| Hunt | Base chance in the file | 1 come | 5 come | 10 come | 25 come | 50 come | 100 come |
|---|---|---|---|---|---|---|---|
| 1. The Gilded Guest | 1 in 31 | 72% / 4% / never | 5% / 28% / 8.8 h | 0% / 46% / 2.7 h | 0% / 81% / 0.8 h | 0% / 96% / 0.4 h | 0% / 100% / 0.2 h |
| 2. The Night Catfish | 1 in 42 | 78% / 3% / never | 8% / 24% / 11.4 h | 1% / 41% / 4.0 h | 0% / 75% / 1.0 h | 0% / 94% / 0.5 h | 0% / 100% / 0.2 h |
| 3. The Wandering Bluefin | 1 in 51 | 100% / 0% / never | 14% / 14% / 25.0 h | 2% / 24% / 11.5 h | 0% / 55% / 1.7 h | 0% / 79% / 0.9 h | 0% / 96% / 0.4 h |

### How many hits to set a hunt for

Fewer expected hits make a hunt last longer and end empty more often. Any crowd, with the base chance fitted to it; the opening rush is 15% of the first day's anglers in the first 2 hours.

| Expected hits | No winner | 48 h hunt: within 2 h / half over by | 72 h hunt: within 2 h / half over by |
|---|---|---|---|
| 1 | 36.8% | 10% / 33.3 h | 7% / 2.1 d |
| 1.5 | 22.3% | 15% / 21.9 h | 10% / 33.3 h |
| 2 | 13.5% | 20% / 15.3 h | 14% / 25.0 h |
| 2.5 | 8.2% | 24% / 11.4 h | 17% / 19.3 h |
| 3 | 5.0% | 28% / 8.8 h | 20% / 15.3 h |
| 4 | 1.8% | 36% / 5.6 h | 26% / 10.4 h |
| 5 | 0.7% | 42% / 3.6 h | 31% / 7.5 h |
<!-- sim:week:end -->

## Reading the tables

**Why 3× and not more.** Under the steep table the 15% of the crowd with the two best tackle sets take 43% of the
wins and the newcomers, more than half the crowd, 17%. Under the recommended table the newcomers keep 24%, about
two thirds of their share of the casts, and the best-equipped 3% take 8%. Under the gentle table the best rod buys
nothing over the mid-range one, because both hit the cap. The recommended cap is the highest one at which the whole
ladder still matters.

**Why bonuses are added, not multiplied.** Multiplied bonuses compound: a rod at 1.8×, a lure at 1.8× and a water
at 1.4× would be 4.5×, and every new item would move the top of the range. Added and capped, the best possible
chance is `baseChance × (100 + maxBonus) / 100`, known when the season is announced.

**No tackle guarantees the fish.** With the best tackle, every cast of the week and the base chance fitted to a
crowd of 1,000, a player hooks the target in fewer than one season in a hundred. The contract also refuses a season
whose best chance is above 10% per cast.

**Three expected hits.** One expected hit leaves 37% of seasons empty. Five make the season shorter than a day
half of the time. Three is the lowest setting at which an empty season is rare (about 5%) while the median season
still reaches its second day. An empty season is not lost: its prize goes back to the sponsor or rolls into the
next one.

**What a season costs.** Seasonal casts are ordinary casts, so their price is the ordinary price: energy, lure
uses, rod wear. A newcomer spends 56 energy and no PEARL. The best-equipped player spends the whole week's energy
at the Northern Sea and about 16,000 PEARL on lures and repairs, for a chance per cast three times the newcomer's.
All of them also land their ordinary catches on those casts, so none of this is spent on the hunt alone.

**Many wallets in one hand.** The cap is per wallet and cannot be anything else. The matrix shows that a farm
needs about as many wallets as there are honest players to take half of the seasons. For a testnet prize that is
nobody's business case; for a prize of value it is, and a season then needs an entry rule that costs something
per wallet. The two the contract already has are `minLevel` and `rods`; their prices per wallet are in the last
table. Neither stops a patient farm, they only price it, and a real launch needs more (see "Before a public
launch" in SEASON_HUNT.md).
