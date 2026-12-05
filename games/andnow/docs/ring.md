# The Ring (plan)

The mode after the Climb, designed with Robby on 2026-12-05. It's a plan: nothing is built yet.

## Why

The Climb answered what it could. Each run ended up with one lineage. Frontiers were crossed by breeding across a border, and the frontier always paid. The Ring tries for more than one lineage, migrations, and boom-and-bust. It does that by making the world wide, banding its climates, moving them, and letting food run out.

## World

- **A ring.** About 4,000 cells around, wrapping in x with no edge. It has a fixed height of about 1,500 rows: ground with hills and ledges at the bottom, open air above. Nothing opens over time; the whole world exists from tick 0.
- **Four climates in bands around the ring**, each about a quarter of it, with graded edges a few hundred cells wide so a frontier is a slope, not a cliff:
  - **Temperate:** needs nothing. The founders start here.
  - **Frozen:** needs insulation (`I`).
  - **Scorched:** needs armor (`K`), reusing K as "shell" against heat.
  - **Barren:** needs nothing, but has few plants.

  Going round the ring: Temperate, Frozen, Barren, Scorched, back to Temperate. Barren sits opposite Temperate, so lineages heading the two ways meet across a desert.
- **Altitude is the second axis.** Height adds cold: need for `I` = the climate's cold + altitude level (0 at the ground, up to about 4 at the top). High in Scorched needs both K and I. The two-stress corner asks which adaptation came first, and whether that choice locks in the route.
- **Rules carried over from the Climb**, with "step" replaced by need. Need is a whole number per cell: the I need plus the K need.
  - Being short of protection does damage as before (0.005 × 10^(over−1) per cell per tick).
  - Upkeep is ×2^need.
  - Plant richness is ×10^need, capped so one plant fills a body. Hard places still pay, but now they also move and run dry.
  - Crowding and the body chemistry are unchanged.

## Seasons

The whole climate pattern turns around the ring. Its offset moves 1 column every 250 ticks, so a full turn takes 1,000,000 ticks. A band about 1,000 wide passes over a fixed spot in about 250,000 ticks: long enough to settle, short enough that a population lives through several changes. Altitude doesn't move. If it proves too fast or too slow, change it and run again.

## Food runs out

Each plant spot has **fertility** f, from 0.05 to 1, starting at 1.
- Eating it multiplies f by 0.7.
- Untouched, it recovers toward 1 with a time constant of about 20,000 ticks.
- It regrows after `spawnInterval / f` ticks.

So a grazed-out patch slows to a twentieth of its normal regrowth and takes tens of thousands of ticks to recover. Recovery is computed lazily from the last-touched tick, so sleeping tiles cost nothing. Barren has a tenth of the plant spots, and its fertility is capped at 0.3.

## Founders

Climber (`I`) and diver (`K`), 40 copies each in Temperate. The hunter goes in too, with no special realm. Same warriors as the Climb, so the two worlds compare.

## Engineering

- **Replaces the Climb in the sim** (no classic modes): `ring=1` and `RULES` 7. Climb checkpoints become unreadable by the new build. They're archived in R2, and the site's clips and atlas are already baked.
- **Wrap in x** is the big job. Neighbour maths (shift, divide, shed, ooze, unreached), `traitsOf`, the scan window and line of sight, tiles and zones (and so ids), the busy and food blocks, `stepRows`, and the viewer all need it.
- **Per-cell need** = f(column − season offset, altitude row). It's computed, not stored, so moving the seasons costs nothing. Every `board.step[i]` use moves to `needAt(i)`, returning I need and K need. Upkeep's fast path caches per row and per column band.
- **Fertility:** a Float32 per spot plus a last-touched tick.
- **Viewer:** the ring drawn unrolled as a strip, tinted by climate (Temperate green, Frozen blue-white, Scorched rust, Barren sand), with the season offset shown as a marker that moves.
- **Tests:** a small golden ring replay (hash at 5k ticks), a wrap check (a body crossing x = 0 behaves as it does anywhere else), and a save/load round trip.
- **Runs:** seeds 1–4 baked in parallel at nice 19 / ionice 3, one thread each. Memory is about 13 B/cell × 6M cells ≈ 80 MB of grids, fine at 4 runs on 31 GB.

## Questions to watch

- Do the two directions give separate lineages? When they meet across Barren, or on the far side of Scorched, what happens?
- Do populations follow their band (migration) or adapt in place?
- Does food that runs out give nomads and boom-and-bust waves?
- High in Scorched: which came first, `K` or `I`, and is the route the same across seeds?
