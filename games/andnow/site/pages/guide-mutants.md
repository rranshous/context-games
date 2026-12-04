---
path: /guide/mutants/
title: Vandals, biters and other mutants
description: Rare creatures one glyph away from a common row, whose one change turns them on their own kin.
---

<p class="kicker">Field guide</p>

# Vandals, biters and other mutants

<p class="lede">Every scan of every run turns up a handful of strange creatures, each one glyph away from a common row. Most of them do one new thing, over and over, to whoever is closest. Whoever is closest is almost always family.</p>

## Vandals

A copy error can turn a code-row glyph into `W`, *write*. The mutant loses its divide or its move, and its loop now writes into the nearest body instead, again and again: more than a hundred times in 200 ticks. Usually it writes fat over its victim's code. Some write `@`, the poison glyph, which kills whatever runs it. Some write whatever number is on their stack, spraying digits, turns and stray instructions. The victim is usually the vandal's own parent or child, who happened to be beside it when it was born.

## Biters

An automatic bite (`B` with nothing on the stack) never targets the biter's own lineage, and each run became practically one lineage. So most `B` cells sit in bodies as a taste for meat, eating the dead. But a mutant whose `D` became `]`, a turn, runs its bite with numbers on the stack. Then the bite aims at a spot instead of choosing a stranger, and whatever is there gets bitten, kin included.

![](/img/survey/mrbiter-s4.png)

Not one of them has children (the `D` is gone), so each lasts a single life. Together, bites killed under 0.02% of the dead in every run.

## Steerers, nibblers and giants

The same kind of single change makes the [giants](/guide/giants/) (a turn that sends the IP past a `G`), and steerers like seed 2's `Ce:mMMD` crawlers, which aim their child by whether their last step worked: south after a step that went through, east after a blocked one. It's as common as the plain crawler, and as fit: steering its children this way buys nothing we could measure.
