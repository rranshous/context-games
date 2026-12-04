---
path: /guide/giants/
title: Giants
description: Growth mutants that become poles, threads and combs of fat, hundreds to over a thousand cells long. Sterile, glacial, and the holders of every size record.
---

<p class="kicker">Field guide</p>

# Giants

<p class="lede">A typical creature is twenty cells. A giant can be fifteen hundred. Giants are growth mutants: somewhere on their IP's path sits a <code>G</code>, which adds a cell of fat to the end of a line every time it runs, whenever its store has room. They grow for as long as they keep eating.</p>

![](/img/survey/giants.png)

## How a giant is made

Every giant's IP runs a `G` (grow), either in its code row or below it, reached by a turn (`v`, `|`, `[`) that sends the IP down a column. Each pass of the loop adds one fat cell in the direction on the stack. Giants are 97 to 99% fat.

The direction decides the shape. **Poles** grow straight up or down: seed 3's tallest was 1,299 cells in a column 1,288 tall and 5 wide. **Threads** grow sideways: seed 4's grew to 1,184 cells in a 1,170 × 5 box. **Combs**, seed 2's speciality, are masts with two `G`s, growing two threads side by side, one cell on each per loop.

| a thread, the code end (seed 4) | a pole, the code end (seed 3) |
|---|---|
| ![](/img/survey/giant-thread-s4-core.png) | ![](/img/survey/giant-pole-s3-core.png) |

![](/img/survey/combs-s2.png)
<p class="caption">The code ends of three combs in seed 2. Each tooth is a thread a few hundred cells long, cut short here.</p>

## The simplest giant

In seed 1, one sprinter's `C` became `[`, a left turn. Its IP now loops down a column of three cells, `[`, `G`, `C`, and never reaches its divide or move again. The `G` takes an empty stack as 0, which is east, so the body grows one thread east forever, eating as it goes. At 7 million ticks it was 485 cells, a thread 479 long, and 62,658 ticks old.

![](/img/survey/giant-turn-s1-core.png)

## How they live

Giants are sterile in practice: a divide needs a store of three times the body's cells, and a giant never gets there. Mass makes them glacial: seed 2's 1,447-cell giant acted about once every 50 ticks. A sprawling body has narrow points: that one lost 1,141 cells to a single bite, regrew to 360, and was dead within 110,000 ticks. At any moment they're about 1% of a run, but they hold every size record:

| run | biggest body | at |
|---|---|---|
| seed 4 | 1,607 cells | 1.464M |
| seed 3 | 1,542 cells | 7.322M |
| seed 1 | 1,509 cells | 6.162M |
| seed 2 | 1,447 cells | 1.124M |

<climb-clip src="/clips/giant-s4.bin" caption="The working end of a 931-cell thread giant in seed 4, at pace 0.1: its IP (the dark cell) works beside the G that lays its thread, one fat cell at a time, too slowly to see in a clip."></climb-clip>
