---
path: /methods/
title: Methods and caveats
description: How the runs were made, how we watched them, and what our measurements can and can't tell you.
---

<p class="kicker">Methods</p>

# How we watched

<p class="lede">Everything on this site comes from four long runs of one simulation, saved as checkpoints and replayed. Here is how, and where the measurements are weak.</p>

## The runs

The simulation is called *andnow*. The world on this site is one of its modes, the Climb. Each run started from the same 123 founders, differing only in its random seed. They ran on a single four-core desktop machine at low priority, starting in October 2026, for between 2.3 and 8.4 million ticks each. Two other runs were set aside: seed 13 never broke out of its quiet era, and seed 7 broke out downward to step −2 and stalled there.

The simulation is deterministic: the same seed always produces the same history, and a checkpoint replays exactly. Pauses and restarts change nothing. One repair was needed: seed 2's body ids outgrew a 32-bit field at 1.897 million ticks; the field was widened and the run resumed from its checkpoint.

A checkpoint of the whole world was saved every 1,000 ticks. Older ones were thinned (every tenth kept, then every hundredth), so every 100,000th tick is kept for the whole run. All of them are in the archive.

## How we looked

- **Census.** Every living body in a checkpoint, counted by its code row, body plan, step and traits.
- **Replays.** A checkpoint run forward 200 to 300 ticks, following the bodies: what they ate, where they went, whether they divided, how they died. Life-history numbers in the field guide come from the 80 commonest body plans per run, which in seed 2, with its endlessly varied masts, covers only 4% of the bodies.
- **The ecology scan.** In a replay, compare creatures touching a given neighbour against matched creatures on the same step that aren't, for survival and children. Scores are tested against chance by 64×64-cell patch of ground (a *tile*), giving a z score: how many standard errors from no effect. Its false-alarm rate, calibrated by pairing lone bodies with fake partners, is under 1% at the threshold we used (|z| ≥ 3). Three early "findings" turned out false and are kept on record as corrections.
- **Experiments.** A replay run twice from the same checkpoint, changing one thing for a random half of the bodies (fill their store, block their dividing, remove their dead neighbours) and comparing.
- **Discovery rounds.** For the last three weeks, every twelve hours, a scan of each run looked for anything never seen before: a new row, a new kind of bite, a new height. Each round was read and checked by hand. Thirty-one rounds in all.

## Caveats

- **"Survival plus children" overstates success.** Most children counted as births die within the 200-tick window (65 to 88% of them). It's the measure we used throughout, and it favours fast breeders.
- **Replays are short.** 200 ticks is six or seven lives at step 6, and a fifth of a life for a grazer.
- **Names are labels.** A creature's row name can change while its program doesn't (a blank cell, a synonym), and the same name can hide different bodies. Several of our early "events" were labels drifting.
- **Two runs featured, four in all.** The strongest claim here is convergence: the sprinter evolved three times, lookers twice. Claims about what "always" happens rest on four worlds.

## Open questions

We stopped watching with these unanswered:

1. Why did seed 4 fill step 7 in 100,000 ticks while seed 2's step 7, open longer, held only 13 to 22 bodies when we counted?
2. Why did seed 4's step 6 boom five-fold between 2.1 and 2.2 million ticks?
3. What drove seed 2's second boom, from 168,000 to 217,000 bodies, at 1.7 to 1.8 million?
4. Seed 1 and 3's growers and sprinters lean against each other scan after scan. Never tested by experiment.
5. At tick 1,124,521 seed 2 had 6,894 births in one tick, against about 280 normally. Not run down.
