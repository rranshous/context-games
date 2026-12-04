---
path: /studies/cold-is-hunger/
title: Cold is hunger
description: Nine in ten creatures in the Climb die of cold. Feeding half of them in a replay showed that almost all of those deaths are starvation.
---

<p class="kicker">Field study · seed 1 · 7 million ticks</p>

# Cold is hunger

<p class="lede">Count the dead in any run and the cold wins: 82 to 99.5% of deaths are a creature's core, the cell its program is running on, freezing. But the creatures aren't living above their insulation. They're losing it.</p>

## How a body freezes

A body's store burns down every tick, and when it falls below the body's cell count, the body sheds a cell: fat first, then plain and code cells, protection last. Shed an `I`, or an `x` beside one, and insulation drops a whole level. From then on, every cell rolls each tick to freeze: 0.5% a tick at one level short, 5% at two, 50% at three. A body down to no insulation at step 4 loses the cell under its instruction pointer within a few ticks, and dies.

## What we measured

In seed 1, 95% of frozen bodies had shed protection first. Their insulation fell from about 3.6 to 0.35 by death. Bodies that never shed froze 6% of the time; bodies that shed protection, 89%.

## The experiment

We replayed seed 1 twice from the same checkpoint. In one copy, we filled the store of a random half of its 98,572 bodies at the start.

- Frozen deaths over 200 ticks fell from 26,636 to 17,827.
- Of the 10,572 deaths that feeding prevented, 10,562 were bodies that had shed protection in the unfed copy.
- The freeze formula, applied tick by tick to the fed bodies' insulation, predicted their deaths to within 0.2%.

Fat doesn't insulate, and the fed bodies didn't move to warmer steps. They just didn't shed.

So "frozen" is how hunger ends at most heights. Deep down it's "crushed", and at the very top, where the burn outruns the shedding, it's plain ["starved"](/studies/the-high-sink/). One cause, three names.

![](/img/survey/husk-s4.png)
<p class="caption">A husk: what's left of a sprinter that has shed down to its insulated corner.</p>
