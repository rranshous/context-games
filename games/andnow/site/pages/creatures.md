---
title: Reading a creature
description: Every creature in the Climb is a program sitting on a body of cells. How to read the program, and what the cells below it do.
---

<p class="kicker">Anatomy</p>

# A program on a body

<p class="lede">A creature here is a connected cluster of cells. Each cell holds one glyph, and each glyph is both an instruction and an organ. The cells its instruction pointer walks through are its program. The rest is the body that program drives.</p>

<figure>
<img src="/img/survey/mast-cldm.png" alt="A tall, thin creature: a row of four glyph cells on top of a long column of cells">
<figcaption>A looker from seed 2. Its IP loops along the top row, <code>C L D M</code>: that is its whole program. The column hanging below it, the <em>mast</em>, is never run; it is anatomy.</figcaption>
</figure>

## The program is wherever the IP goes

Every body has an *instruction pointer*, or IP: a marker sitting on one of its cells, with a direction. The body runs the glyph under its IP, then the IP steps to the next of its own cells in that direction, skipping gaps. When it runs off the edge of the body, it wraps around to the far side. Some glyphs turn it: `^` and `v` send it north or south, `[` and `]` turn it left or right, `?` sends it one of the four ways at random. So the program is whatever path the IP traces through the body, and any cell can be on that path.

In practice, the common creatures we found all settled on the simplest path: the IP runs east or west along one row and wraps, a loop of four to seven glyphs, and never touches the cells below. We call that row the *code row* and name creatures by it: the looker above is `CLDM`. The exceptions are some of the most interesting creatures here. A turn in the row can send the IP down a column of the body, which is how the [giants](/guide/giants/) reach the `G` that grows them, and how a comb's IP passes both of its `G`s on every loop.

A body's *pace* sets how many glyphs it runs each tick, two simple instructions per unit of pace, and it depends on the body: more `M` makes it faster, more mass makes it slower. A founder runs about two simple instructions a tick; the fastest sprinters run dozens; a giant may run one every fifty ticks. Moving costs two, and dividing costs one per cell copied.

The glyphs pass numbers to each other on a short *stack*. Reading the looker's loop aloud:

- `C` **collect**: eat every plant or dead cell touching my body.
- `L` **look**: push the distance and the kind of the first thing I see, up to 14 cells away. Look takes its direction from the stack, which is empty here, so this looker always looks east.
- `D` **divide**: take the top number as a direction, and copy my whole body that way. The kind of thing I saw decides where my child goes.
- `M` **move**: take the next number as a direction, and shift my whole body one cell. The distance to what I saw decides where I go.

Four glyphs, and the creature eats, looks, breeds and walks, steered by what it sees.

## The rest of the body is anatomy

Cells off the IP's path are never run. They matter because of what they *are*. Every cell adds to the body's traits:

| glyph | what it adds |
|---|---|
| `I` | **insulation**: one point lets the body live one step higher |
| `K` | **armor**: one point lets the body live one step deeper; it also soaks up bites |
| `M` | **move**: more `M` cells means a faster body |
| `C` | a taste for plants |
| `B` | a taste for meat (plants need more `C` than `B`, so a body with at least as many `B` as `C` eats only meat; one with both gets 60% of each) |
| `x` | doubles the trait of each cell beside it |
| `n` | makes the cells beside it weigh nothing |
| `.` | fat: stores four times as much food as a plain cell, weighs double |

The `x` matters most. An `I` with an `x` on each side counts four times. Doubling is how a body reaches insulation 6 or 7 without carrying six or seven separate `I` cells, and how the fastest creatures here get ten times the founders' speed out of a handful of `M` cells.

<figure>
<img src="/img/survey/sprinter-s4.png" alt="A sprinter: a short code row above a diagonal staircase of x M x cells">
<figcaption>A sprinter from seed 4. Its program is <code>C m M D</code>. Below it, the <em>staircase</em>: diagonal steps of <code>x M x</code>, each <code>M</code> doubled twice. Move 26–34, ten times a founder's speed.</figcaption>
</figure>

## Evolution works on both

A child is a copy of its parent, and each copied cell has a small chance to change into a different glyph. Now and then a copy also gains a cell of fat or loses a cell, which is how a mast can grow or shrink by one. A change on the IP's path changes what the creature *does*. A change anywhere else changes what it *is*: how cold it can stand, how heavy it is, how fast it goes.

So the two evolve separately. A sprinter in seed 4 and a sprinter in seed 1 can have the same four glyphs in a different order and wildly different bodies, and the same body plan can carry different programs. Much of what we saw in the Climb was one or the other: a program that took over a run, or a body that let an old program live somewhere new.

## Life and death

A body has a *store* of food (the simulation calls it *max size*). It can hold at most four per ordinary cell and sixteen per fat cell. Every cell burns some of it every tick, and the burn doubles with every step away from sea level. Eating refills the store. Dividing splits it in half with the child, and needs a store of at least three times the body's cell count.

A hungry body *sheds*: it drops a cell a tick, fat first, then plain and code cells, and its protection last. A body that runs out of store entirely starves. A body that loses its *core*, the cell its IP is on, to cold, pressure, or a bite, dies on the spot. And every body ages, faster the faster it runs; 0.1 to 8% of deaths in a run are old age.

<p class="note">Most deaths in the Climb are hunger in disguise. A hungry body sheds its protection last, but it does shed it, and then the cold or the pressure finishes it. <a href="/studies/cold-is-hunger/">Cold is hunger</a> tells that story.</p>

## A short glossary

- **Cell.** One square of the world: rock, open, a plant, a dead cell, or part of a body.
- **Body**, or **creature.** A connected group of cells that lives, moves and divides as one.
- **Glyph.** The character in a body cell: an instruction and an organ at once.
- **Code row.** The row a common creature's IP loops along, which is its whole program. We name creatures by it; blank (fat) cells drop out of the name.
- **IP.** The instruction pointer: the cell the body runs next.
- **Stack.** The short list of numbers the glyphs hand each other. An empty stack reads as 0, which as a direction is east.
- **Step.** A horizontal band of the world. Step 0 is sea level; up is air, down is water. A body at step *n* needs *n* points of insulation (up) or armor (down).
- **Pace.** How fast a body runs its program: about two simple instructions a tick for a founder, many more for a sprinter, one every fifty ticks for a giant.
- **Lineage.** Every body descends from one of three founders: the Climber, the Diver or the Hunter.
- **Tick.** One turn of the world's clock.
- **Checkpoint.** A saved copy of the whole world at one tick, from which any moment can be replayed exactly. Every clip on this site is a replay from a checkpoint.
