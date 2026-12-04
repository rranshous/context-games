---
path: /guide/mutants/
title: Vandals, biters and other mutants
description: Rare creatures one glyph away from a common row, whose one change turns them on their neighbours, usually their own kin.
---

<p class="kicker">Field guide</p>

# Vandals, biters and other mutants

<p class="lede">Every scan of every run turns up a handful of strange creatures, each one glyph away from a common row. Most of them do one new thing, over and over, to whoever is closest. Whoever is closest is almost always family.</p>

## Vandals

A copy error can turn a code-row glyph into `W`, *write*. The mutant loses its divide or its move, and its loop now writes instead, again and again: up to 112 times in 200 ticks. `W` writes wherever the numbers on its stack point, within two cells, which is usually into a neighbour. Usually it writes fat over its victim's code. Some write `@`, the poison glyph, which kills whatever runs it. Some write whatever number is on their stack, spraying digits, turns and stray instructions. The victim is usually the vandal's own parent or child, who happened to be beside it when it was born.

In seed 2, *steerers* (`CTDW`) write turn arrows into their own children, rewriting the direction the child's program runs: the closest thing we saw to one body controlling another, though nothing showed it helps the writer.

## Nibblers

A bite with nothing on the stack chooses its own target, and never one of the biter's own lineage. A bite with numbers on the stack aims at that spot instead, and bites whatever is there.

In seed 4, sprinters whose `M` became `R` (*read*), and whose `D` changed too (`CmR?`, `CmRB`), leave a reading on the stack, and the row's `B` fires with it. These *nibblers* bite whatever sits above them, usually a sprinter of their own kind travelling stacked in lockstep. One tried 309 bites in 200 ticks, hit its kin 12 times, killed none, and gained nothing: its store fell from 99 to 22.

![](/img/survey/mrbiter-s4.png)
<p class="caption">A nibbler from seed 4: a sprinter whose <code>M</code> became <code>R</code>.</p>

## Hunters, made by one glyph

Twice, in seeds 4 and 3, a sprinter's `D` became `]`, a right turn. Both had a `B` just below that slot, so the turn sends the IP straight onto it, with an empty stack. An empty-stack bite skips kin, so these bites found the nearest stranger: the small relict population of the other lineage. Seed 4's bit the relict Climbers 12 times in 200 ticks and killed 3; seed 3's bit relict Divers 13 times at step −2 and killed 4. It's the only hunting between lineages our scans ever found.

![](/img/survey/hunter-s3.png)

None of these biters can divide: the glyph they lost was the `D`. Each lasts one life. Together, bites killed at most one creature in five thousand in any run.

## Giants

The same kind of single change makes the [giants](/guide/giants/): a turn that sends the IP past a `G`, which grows the body by a cell of fat on every loop.
