---
path: /guide/lookers/
title: Lookers
description: Creatures whose program looks before it moves. Seed 2's lookers hang on masts of fat; seed 4's evolved from its sprinters. They live highest of all.
---

<p class="kicker">Field guide</p>

# Lookers

<p class="lede">A looker's program sees. What it sees decides where it walks and where its child goes. Lookers evolved twice: in seed 2's Climbers at about 700,000 ticks, and in seed 4's Divers at about 1.5 million. They live higher than anything else in the world.</p>

| seed 2, `CLDM`, on its mast | seed 4, `CLMD` | its ancestor, the sprinter `CmMD` |
|---|---|---|
| ![](/img/survey/mast-cldm.png) | ![](/img/survey/looker-s4.png) | ![](/img/survey/sprinter-s4.png) |

## Program: `C L D M`

Collect; **look**, which pushes the distance and the kind of the first thing it sees, up to 14 cells away (with nothing on the stack to give it a direction, it looks east); divide, using the kind as its direction; move, using the distance. 128,000 of seed 2's 221,000 bodies at 1.9M ran exactly this row.

Seed 4's lookers came from its sprinters by one glyph: the sprinter's `m` (push my store of food) became `L` (look). Their row is `C L M D`, the same four instructions with the last two swapped.

## Anatomy: the mast

Seed 2's lookers hang their working cells on a column 9 to 12 cells long, mostly fat: an `I` near the top, a `C` and a `B` further down, and at the foot `x M` over `I x`. 77% of seed 2's bodies have a mast. Because a gap of fat of any length works, masts vary endlessly: at one census seed 2 held 92,000 distinct body plans, against 26,000 to 56,000 in the other runs.

Seed 4's lookers grew no mast. They kept the sprinter's staircase.

<climb-clip src="/clips/lookers-s2-masts.bin" caption="Seed 2's lookers at step 5: masts hanging side by side, heads packed in rows. Slow, pace mostly under 1: they barely move."></climb-clip>

## How they live: high, slow, brief

Insulation 5 to 7 takes the lookers to steps 5 and 6 and, in seed 4, step 7: the highest anyone lives. They are slow, pace 0.6 to 2 and mostly under 1, and in 300 ticks travel about 25 cells. They breed quickly and die young, median age 60 to 200 ticks. In seed 4, lookers led the way onto step 6 and then [step 7](/studies/the-high-sink/).

When a looker goes hungry it can only drop the ends of its row: its fat is inside the mast, where losing a cell would cut the body in two, and its foot is protection, kept to the last. So a starving `CLDM` becomes `CLD` (it can't walk), then `LD` (it can't eat), then a bare `L` that only looks. About one in twenty of seed 2's bodies is a looker shedding this way.

| `CLD` | `LD` | `L` |
|---|---|---|
| ![](/img/survey/shed-cld.png) | ![](/img/survey/shed-ld.png) | ![](/img/survey/shed-l.png) |

## Two lines with feet

Most lookers barely move. Twice in seed 2 a line with a walking foot (an `M` doubled by an `x` at the bottom of the mast) rose out of the crowd.

![](/img/survey/looker-ldmc-s2.png)

**`LDMC`**, an old line with the `C` moved to the end of its row, walked at pace 1.7 to 2.1 against the usual 0.67. It rose from 150 to 1,878 bodies at step 4, then crashed to 4 as ordinary lookers filled the ground it held.

![](/img/survey/looker-cmdm-s2.png)

**`CmDM`**, a young line with `m` where the looker has `L` (so it doesn't look), walks at pace 3 to 4.4 and lives almost entirely at step 3, the bottom of the lookers' range, where few others do. It climbed from 267 to 7,764 bodies in 100,000 ticks. [How one took a step and the other didn't](/studies/two-feet/).

<climb-clip src="/clips/cmdm-s2.bin" caption="A CmDM colony at step 3 in seed 2, 2.3 million ticks: the busiest cross 50 cells in 240 ticks."></climb-clip>
