# Sound effects

Every file here is **original work of this project**: it is synthesised from nothing by
[`scripts/make-sfx.mjs`](../../scripts/make-sfx.mjs) (a seeded generator, no samples, no recordings, no
third-party audio). There is nothing to attribute and nothing borrowed from another game.

**License:** [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain dedication). Use them
for anything.

| File | What it is | Played when | Length |
| --- | --- | --- | --- |
| `cast.m4a` | the rod coming round, the line running out | a cast starts | 1.15 s |
| `splash.m4a` | the float dropping in | the float of that cast touches the water | 0.62 s |
| `bite.m4a` | a splash and two deep gulps | a fish bites | 0.95 s |
| `hook.m4a` | the rod snapping up, the line singing tight | the hook is set | 0.60 s |
| `reel.m4a` | a reel's ratchet, a loop | while the player reels in a fight | 0.70 s |
| `strain.m4a` | rod and line creaking | the fish surges | 0.56 s |
| `tension.m4a` | a thin rising whine | the needle is in the red | 0.46 s |
| `lineSnap.m4a` | a crack, the line whipping back, the fish going under | the line snapped | 1.00 s |
| `fishEscape.m4a` | a heave under water and a tail slap | the line went slack and the fish left | 1.10 s |
| `slip.m4a` | a small swirl | a fish let go without a fight | 0.60 s |
| `catch.m4a` | a big splash and three rising notes | a fish is landed | 1.30 s |
| `legendaryCatch.m4a` | a heavier splash, four notes, a glint | a Legendary or Mythic fish, or the bottle | 2.00 s |
| `seasonWin.m4a` | four notes up and a chord, no water | a Season Hunt win has become final | 2.40 s |
| `ambience.m4a` | still water against the pier, a loop | at the pond, if the player turned Ambience on | 10 s |
| `bird.m4a`, `cricket.m4a` | a bird by day, a cricket at night | now and then, with the ambience | 1.3 s, 1.1 s |

All are mono AAC in an MPEG-4 file (44.1 kHz, about 96 kbit/s; the ambience 64), 312 KB together. Every current
browser decodes them; where one cannot, the game is silent and otherwise unchanged.

## How they are made

Water is modelled the way it makes sound: a splash is a burst of filtered noise and a crowd of bubbles, each a
short sine whose pitch rises as it dies away (the resonance of an air bubble; after K. van den Doel, "Physically
based models for liquid sounds", 2005). Line and rod are plucked strings, clicks and stick-slip creaks. The cues
for a catch are a few soft mallet notes in a small synthetic room.

```bash
pnpm sfx
```

rebuilds every file, bit for bit (the synthesis is plain JavaScript with fixed seeds; packing to AAC uses
`afconvert`, which ships with macOS). `node scripts/make-sfx.mjs --wav <dir>` keeps the uncompressed files too, and
`node scripts/make-sfx.mjs catch bite` rebuilds only those.

## Replacing one

Put a file of the same name here. If its length differs, update `dur` in `src/audio/sounds.ts`; `gain` there is its
place in the mix. A replacement must be your own or CC0 (or equally free for commercial use), and its source and
license belong in this file.
