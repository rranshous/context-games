---
path: /world/
title: The world
description: The Climb is a tower of horizontal steps. What each step costs a creature, what it offers, how new steps open, and how life is spread across them.
---

<p class="kicker">The world</p>

# A tower of steps

<p class="lede">The Climb is two thousand cells wide and has no top or bottom. It is cut into horizontal bands called steps. Step 0 is a thin strip of sea level, twenty rows deep. Above it is air, below it is water, and every step out is taller, richer, colder or deeper, and more expensive to live in than the one before.</p>

The layout borrows from the MEGA-plate experiment, where bacteria crossed bands of rising antibiotic one breakthrough at a time (see [about](/about/)).

<figure>
<img src="/img/sky.png" alt="A wide view of the upper steps, dense with small creatures">
<figcaption>The upper steps of a crowded run. Each pixel is one cell.</figcaption>
</figure>

## What a step costs and what it gives

Four rules apply to every step *n*, the same up or down:

- **Protection.** A body at step *n* needs *n* points of insulation (`I`) going up, or armor (`K`) going down. Each point it is short makes its cells freeze or be crushed ten times as often.
- **Upkeep.** Every cell burns 2<sup>|n|</sup> times what it burns at sea level. A full store lasts about 1,500 ticks at step 0, and 12 at step 7.
- **Richness.** A plant at step *n* is worth 10<sup>|n|</sup>. From about step 2 out, one plant fills any body to the brim, so richness stops mattering. What matters is how often a body finds a plant.
- **Crowding.** A body can't divide where its 64 × 64 patch already holds 24 bodies. That caps every step at about 12 bodies per row.

Two rules differ between up and down:

- **Air plants regrow faster** with height, every 40/(1+*n*) ticks: 20 at step 1, 6 at step 6. Water plants regrow every 40 ticks at every depth, as at sea level.
- **Water is rockier.** Air plants grow at half the density of water plants, but the air has far more open floor. Step 3 in the air has about 5.6 million open cells. Step −3 has 0.6 to 1.6 million, depending on the seed; the rest is rock.

| step | rows | a full store lasts | plants regrow every | room for about |
|---|---:|---:|---:|---:|
| ±1 | 200 | 750 ticks | 20 up, 40 down | 2,300 |
| ±2 | 2,000 | 375 | 13 · 40 | 23,000 |
| ±3 | 3,008 | 190 | 10 · 40 | 35,000 |
| ±4 | 4,544 | 94 | 8 · 40 | 53,000 |
| ±5 | 6,848 | 47 | 7 · 40 | 80,000 |
| ±6 | 10,304 | 23 | 6 · 40 | 121,000 |
| ±7 | 15,488 | 12 | 5 · 40 | 181,000 |

"Room for" is the crowding cap if the whole step were open floor. Rock lowers it, more so in the water.

## How the world grows

The world starts with steps −2 to +2. Every 100 ticks it checks whether any body's instruction pointer is within 256 rows of the top or bottom edge. If one is, a new step opens beyond it. So the world only grows where something lives at its edge.

A new step is empty and untouched: every plant spot is standing. The settled steps behind it are crowded to their cap, and their plants are eaten down to 15–43% standing. That is the pull outward. A body at a new frontier lands in empty patches where it can divide, among standing food.

## How life is spread

The whole of seed 4 at 2,318,000 ticks, in a 200-tick replay from its checkpoint:

| step | bodies | most common program | median age | survived 200 ticks | births per body in 200 ticks |
|---|---:|---|---:|---:|---:|
| 7 | 7,910 | `CLMD` | 15 | 5% | 14.8 |
| 6 | 64,225 | `CLMD` | 19 | 4% | 7.6 |
| 5 | 54,297 | `CmMD` | 39 | 8% | 3.9 |
| 4 | 45,807 | `CmMD` | 79 | 15% | 1.8 |
| 3 | 34,152 | `CmMD` | 159 | 41% | 0.8 |
| 2 | 23,538 | `CmMD` | 359 | 67% | 0.34 |
| 1 | 2,244 | `CmMD` | 668 | 83% | 0.18 |
| 0 | 306 | mixed | 898 | 88% | 0.06 |
| −1 | 2,327 | `CxmMD` | 579 | 82% | 0.21 |
| −2 | 18,543 | `CxmMD` | 202 | 50% | 0.53 |
| −3 | 1 | `CxmMD` | 192 | 0% | 0 |

Steps 1, 0 and −1 sit at their crowding cap. Seeds 1, 2 and 3 look the same in outline: full low steps where bodies live hundreds of ticks, and thin, fast, dying upper steps.

Life runs faster the farther it gets from sea level. Across every seed, the median body is about 900 ticks old at step 0 and 15 to 20 at steps 6 and 7. Bodies at the edges are born, eat, divide and die inside a few dozen ticks. At step 0 they hardly change at all.

<climb-clip src="/clips/step6-s4.bin" caption="Step 6 of seed 4 at 2.2 million ticks. Most bodies here live about 20 ticks."></climb-clip>

## Colonies are bred, not walked

Bodies hardly ever cross from one step to another. In a 200-tick replay of a run of 120,000 to 250,000 bodies, only tens of survivors change step at each border. Children born on a different step from their parent are rarer still: 2 in seed 1, about 50 in seed 4, about 180 in seed 2.

A new step is settled when a lineage living just below its edge gains one more point of protection. It then breeds into the new step and fills it, because there is room there to divide. Seed 4's step 7 opened shortly before 2,223,000 ticks. The first two bodies in it, at 2,228,000, had insulation 6, one point short, and died. Then a line of lookers with insulation 7 arrived and filled it: 1,069 bodies at 2,242,000 ticks, 7,959 at 2,318,000.

Without that extra point, a frontier stays a trickle of visitors who die there. Seed 2 has had 13 to 22 bodies on its step 7 since 2 million ticks, all with insulation 6. Seed 1 has had 7 to 33 on step 5 since 7 million, all one point short, all in the bottom dozen rows. Every run's step −3 holds one to seven bodies, mostly with armor 2.

## What kills

At step 2 and beyond, nearly every death is recorded as a core frozen or crushed, and most of the dead are newborns. A replay of seed 1 that tracked why protected bodies lost their protection found that 99% of the time it was by shedding when hungry. Bites, vandalism and everything else accounted for about 200 cases in 90,000. The cold and the pressure are how hunger shows. [Cold is hunger](/studies/cold-is-hunger/) tells that story, and [the high sink](/studies/the-high-sink/) the one at the top, where bodies starve outright before they have time to shed.

<p class="note">Why the runs went so much farther up than down is its own study: <a href="/studies/up-and-down/">Why up, not down</a>.</p>
