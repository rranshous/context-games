# Journal: 2D Code-Cloud Warriors (Tierra × Core War × RTS)

Seed document carrying over a design conversation (2026-10-09) into the project repo.
Goal of the next session: **build a first browser prototype**.

---

## How we got here (background)

Started from an interest in genetic programming and artificial life:

- **Push / PushGP** (Lee Spector): stack-based GP language with one stack per type;
  instructions lacking args are no-ops, so every program is valid. Push3 added the
  `exec` stack (code can manipulate its own pending execution).
- **Pushpop / AutoPush**: autoconstructive evolution, programs produce their own
  children. Populations tended to collapse into clones; diversity was the key to
  adaptation. AutoPush added anti-cloning constraints. (Details recalled loosely.)
- **Core War** (Dewdney, 1984): Redcode warriors in a shared circular memory (MARS);
  kill the opponent by making it execute `DAT`. Imp, Dwarf, rock-paper-scissors
  strategy cycle (stone/paper/scissors).
- **Tierra** (Tom Ray, ~1990): self-replicating code in a shared "soup". Mutation via
  background bit flips, copy errors, execution flaws. Robustness via a 5-bit
  instruction set (every pattern valid) and template-based addressing. Write
  protection + shared read/execute led to parasites, host defenses, hyper-parasites.
  The reaper culls old/error-prone creatures.
- **Avida**: rewards CPU time ("merit") for computing logic functions on inputs;
  Lenski et al. 2003 showed complex features evolving from simpler rewarded ones.

The user also has a separate proof-of-work project. Early idea: resource cells that pay
out for correct answers, with PoW-style difficulty adjustment to balance the economy.
Parked for now in favor of a more literal game-like resource model (below).

Motivation: Claude can implement these systems quickly, so we can try ideas fast.
Warriors will mainly be **Claude-generated**, not written by human players.

---

## The concept

A **2D board** split into **rooms connected by narrow corridors** (chokepoints).
Each **warrior is a cloud of cells**: a connected 2D region where every cell holds one
instruction. The cloud is a single entity: its code, memory, body and health together.
Think *intersection of Tierra and an RTS*.

---

## Decisions made

### Code & execution: Befunge-style, with two changes
- Befunge basics: a 2D grid of instructions; the IP has a position + direction; arrows
  turn it; conditionals are directional branches; stack-based data.
- **Change 1: skip gaps, wrap within self.** The IP advances to the *next cell owned by
  this warrior* in its current direction, skipping empty/foreign cells, and wraps to
  the far end of the warrior's body on that row/column. So a row of code = "my cells on
  this row, in order". Shearing/stretching keeps the program mostly intact; only
  changing cells' relative row/column order breaks it. Deformation = gradual damage.
- **Change 2: the IP rides on its cell.** If the cell the IP sits on moves, the IP moves
  with it.
- **Single IP per warrior** for now. (No multiple threads yet.)
- **No executing enemy cells.** Your IP only ever runs your own cells.

### Movement
- `SHIFT dir`: rigid translation of the whole cloud; only if every destination is free.
  Fast, keeps the program intact.
- `FLOW x,y dir`: move one of your own cells into an adjacent free cell (the cloud
  should stay connected). Slow, deforms you, but lets you squeeze through anything.
- `SWAP a,b`: swap the contents of two of your own cells; used to repair layout after
  squeezing.
- Design consequence: **crossing chokepoints costs time and coherence.** Warriors should
  have a compact executing core plus flexible "cargo" cells (storage/armor/eyes).

### Resources: size and speed
- **Size** = max number of cells the cloud may have.
- **Speed** = instructions executed per world tick. Each warrior has its own sub-clock
  (fractional accumulator, e.g. 1.5 instr/tick).
- Resources **spawn periodically at fixed spots** on the board. Collected with an
  instruction targeting a cell (e.g. `COLLECT dir`). Separate "size" and "speed" pickups.
- **Upkeep: both size and speed decay over time, down to a floor.** You have to keep
  collecting to stay big/fast, so holding resource spots matters all game.

### Line of sight
- **Seen from every cell** of the cloud. A larger body sees more; that's a real
  advantage of size.
- You can only affect/observe cells you have LoS to (bomb, read, write).
- Walls block LoS.

### Damage & disconnection
- Cells destroyed by bombs are gone; the warrior loses that size.
- If a cloud is **cut into disconnected pieces, the piece(s) without the IP become
  debris**: no longer part of the warrior; the warrior loses that size. (Debris could
  become a collectible resource; not decided.)
- **Poisoning:** since you can't execute enemy cells, the Core War-style kill is
  *writing* a bad instruction into an enemy's cell (`WRITE`) so *they* execute it.

### Platform
- **Browser, fully client-side.**

---

## Deferred (prove the base first)
- **Splitting/budding** (spend size to split off a child cloud with its own IP). Liked,
  but after the base game works.
- **Multiple IPs / threads.**
- **Evolution** (mutation, selection over warriors). The world comes first, with
  Claude-written warriors.
- **Mutable mutation rates** (copy routines that decide their own fidelity).
- PoW-style puzzle resources / difficulty adjustment.

---

## Draft instruction set (not final)

Leaning game-like / higher-level, since Claude writes the warriors.

- **Flow (Befunge-ish):** `>` `<` `^` `v` (set direction), horizontal/vertical
  conditional branch (pop, turn), skip-next (`#`-like), halt/no-op.
- **Stack & math:** push literal, dup, swap, drop, add, sub, mul, div, mod, compare
  (lt/eq), not.
- **Self-knowledge:** my size, my max size, my speed, my position/bounds, resource
  levels, IP position.
- **Sensing (LoS from all cells):** `LOOK dir` (distance + type of first thing seen),
  `SCAN type` (nearest visible enemy/resource/wall → coordinates), `READ x,y`
  (instruction at a visible cell).
- **Actions:** `SHIFT dir`, `FLOW x,y dir`, `SWAP a,b`, `GROW` (add a cell, up to max
  size), `COLLECT dir`, `BOMB x,y` (destroy a visible cell in range),
  `WRITE x,y,instr` (overwrite a visible cell, including an enemy's = poison).

Open details: coordinate system for instructions (absolute vs. relative to the cell
or IP), ranges for BOMB/WRITE, action costs (cycles), what an empty stack means
(Push-style no-op is a good default), what happens when the IP's own cell is destroyed
(probably death).

---

## Open questions
- Exact connectivity rule: 4-neighbor vs. 8-neighbor; can `FLOW` ever temporarily
  disconnect you?
- Debris: inert, collectible as size, or capturable?
- Resource spawn rates, decay rates, floors; tune by playing.
- Do actions cost extra (cooldowns, multiple cycles) or just one instruction?
- Win condition: last warrior standing? Score over time? Territory?
- Warrior file format so Claude can author warriors as text (a 2D grid of glyphs plus
  metadata like start direction).

---

## Next step: first prototype
1. Board: grid with rooms + narrow corridors, walls; resource spawn points.
2. World tick loop with per-warrior sub-clocks (speed); size/speed decay with floors.
3. Warrior = connected cloud of owned cells + one IP + stack.
4. Befunge-style interpreter with skip-gap/wrap-in-self + IP-rides-cell.
5. LoS from all cells (walls block).
6. Instructions: flow, stack/math, sensing, SHIFT/FLOW/SWAP/GROW/COLLECT/BOMB/WRITE.
7. Debris rule on disconnection.
8. Canvas viewer: color by owner, show IPs, resources; play/pause/step/speed controls.
9. A few Claude-written warriors (e.g. a collector, a bomber, a poisoner, a turtle
   that holds a chokepoint) to check whether it's fun before going further.

Note: the user started to say "when you build it make sure you can .." and didn't
finish. Ask what that was.

---

## Session 1 (2026-10-09): first build

### Decisions settled in conversation before building
- **Relative coordinates**: every instruction target is relative to the IP's cell. The
  IP rides its cell, so a warrior's frame of reference travels with it and code keeps
  working after a `SHIFT`.
- **WRITE needs adjacency** (the target must touch one of my cells). Longer ranges maybe later.
- **Connectivity**: 4-neighbor. `FLOW` can never disconnect you (it fails instead), so
  only enemy damage creates debris.
- **Glyphs**: single characters that are also numbers (index in the glyph table), so a
  warrior file is a plain text grid, `READ` pushes a number, `WRITE`/`GROW` pop one.
- **The IP is hidden** from other warriors (the spectator view can show it).
- **Win**: last standing; tick cap falls back to most cells.
- **Sim core is pure TS, no DOM**: runs headless in Node for tournaments, and the
  browser viewer just draws it. Plus a `window.explorer` hook (that was the unfinished
  "make sure you can ..." from the seed conversation: headless + the explorer pattern).

### Layout
- `src/sim/`: `world.ts` (cells, interpreter, actions, LoS, economy, tick), `board.ts`
  (rooms + corridors), `glyphs.ts` (instruction table, docs, costs), `warrior-file.ts`
  (text format), `ascii.ts` (text views), `match.ts` (matches + round-robin), `rng.ts`.
- `src/headless.ts` → `dist/headless.mjs`: `node dist/headless.mjs a.warrior b.warrior
  [--seed N] [--ticks N] [--frames K] [--glyphs] [--events]`, `--tournament [--seeds N]`,
  `--solo`. A 5-warrior × 6-board round robin runs in well under a second.
- `warriors/*.warrior`: header (`name`, `dir`, `ip`), `---`, glyph grid (space = no cell).

### Implementation choices (made while building; open to revisiting)
- **Board** is four-way mirror symmetric (3×2 rooms: four corner starts, two middle
  rooms), so every seat is equally good. 2-player matches seat TL vs TR: they share the
  top-middle room, the obvious contested ground.
- **Resources**: size spot in each corner room; size + speed pair in each middle room;
  respawn 120 ticks after being taken.
- **`COLLECT` takes no direction**: it takes every resource or debris touching my body.
  (The seed doc said `COLLECT dir`; this is simpler to write warriors for.)
- **Debris** blocks movement, can be bombed, and can be collected for +0.5 max size.
- **`TOWARD` (`T`)** added: pop dx,dy → push the direction that heads there (random for
  0,0). Game-like, saves a pile of sign math. Because T(0,0) is random, "SCAN, TOWARD,
  SHIFT" is a complete one-row gatherer: `C6S$TM`.
- **`o` (over)** added, for copying a dx,dy pair (`oo`).
- **`e`** pushes whether the last action succeeded; actions push nothing themselves (no
  stack junk to clean up).
- **Costs** (cycles): SHIFT 2, GROW 2, WRITE 3, BOMB 4, everything else 1. Speed (start
  2, floor 1, cap 8) is cycles per tick. BOMB range 6, sight 14.
- **BOMB can't target your own cells.** WRITE can (that's self-modification).
- **Upkeep shedding** drops the cell farthest (by path) from the IP, which can never
  disconnect the rest.
- **The single-row loop.** Because the IP wraps within its body, any row is an infinite
  loop by itself. Multi-row programs branch with `|` into a side row, and that row wraps
  back to a first cell that points the IP back into the main row. Gaps are free: a row
  can be `v   >T\$:M`, and the IP skips straight from `>` back to `v`.

### Found while testing (all with `node dist/headless.mjs`)
- **The Stalker poisoned itself.** When SCAN finds nothing it returns 0,0, and under
  relative coordinates 0,0 is *my own IP cell*. So `2S$'@W` wrote `@` into the cell
  being executed. "Nothing found" points at "me". Kept the engine honest (writing your
  own cells is how self-modification works) and fixed the warrior with a branch.
- **Free-size loop**: the Turtle would GROW a cell, shed it as upkeep debris, and
  COLLECT the debris for +0.5. Fix: cells shed from upkeep vanish; debris only comes
  from cut-offs and deaths.
- **Nobody met anybody.** Every early result was a tick-cap decision on starting size.
  Causes: opposite-corner seating, sight 10, random-walk wandering, and 2-wide corridors
  that 3-row warriors can't SHIFT through (nobody knows how to FLOW yet). Fixes: TL vs TR
  seating, sight 14, hunters keep a wander direction on the stack (turn right when
  blocked), horizontal corridors 3–5 wide. Vertical corridors stay narrow, so FLOWing
  through a chokepoint is still an open frontier.
- **Carrying your own poison is a liability.** Bomber vs Stalker (seed 3): one bomb cut
  14 cells off the Stalker, and 7 ticks later it executed its own `@`. Checked in the
  viewer: what survived was only its top row, `>oo'@WT\$:M`, cut off from the SCAN row.
  That row is a loop on its own (rows wrap), so it kept running `oo'@W` on stale stack
  values, wrote `@` over its own `>`, and then ran into it. A damaged program poisoning
  itself: the deformation-as-damage idea showing up on its own. (First guess, that the
  `'` skip got lost, was wrong; the explorer's `body(id)` showed the real thing.)

### First tournament (5 warriors × 6 boards × both seatings, 3000-tick cap)
```
Bomber    W 39 L  9      Bomber 6 / Stalker 6   Bomber 9 / Turtle 3
Stalker   W 32 L 16      Stalker 9 / Turtle 3   Stalker 9 / Roamer 3
Turtle    W 30 L 18      Turtle 12 / Roamer 0   Turtle 12 / Gatherer 0
Roamer    W 15 L 33
Gatherer  W  4 L 44
```
Caveat: many wins are still tick-cap decisions on cell count, and starting size (bigger
program = more cells) skews that. Upkeep should even it out over a longer cap.

### Viewer + explorer hook
- `index.html` + `src/main.ts` → `dist/main.js`. Canvas, 14px cells, each warrior's
  cells tinted its color with the glyph drawn on top, so **you read the program right off
  the body**. Debris grey (glyphs still visible), size pickups green dots, speed yellow
  diamonds. IPs outlined (spectator toggle; warriors can't see each other's). Hover a cell
  for its glyph's meaning. Pickers for up to 4 bundled warriors, seed, play/step/speed
  (1–256 ticks/s), warrior cards (cells/max, speed, current glyph, heading, stack, last
  action), event log. URL params: `?w=bomber,stalker&seed=3`.
- Fully static: works from the vanilla dev server (`/dev/andnow/index.html`) or any static
  server (`python3 -m http.server` in `games/andnow`).
- `window.explorer`: `help()`, `warriors()`, `source(name)`, `load(names, seed)`,
  `loadSource(texts, seed)`, `step(n)`, `runUntilOver(max)`, `play()/pause()/setSpeed()`,
  `state()`, `ascii({glyphs})`, `body(id)`, `events(n)`, `screenshot()`, `config`, `world`.
- Browser and headless runs replay identically for the same seed + warriors (checked:
  same events at the same ticks).

### Watching a 4-player match to the end (bomber, stalker, turtle, roamer; seed 5)
- **Upkeep rotted every program.** Draw at tick 5000. Shedding dropped the cell farthest
  from the IP, and since the IP moves around inside its own code, that's usually code. The
  Bomber lost `>C` (no more collecting), the Roamer's branch rows were cut down to `>T` and
  `>$`, every card said "last action failed". Warriors decayed into crippled fragments
  instead of fighting. (The Stalker poisoned itself again, with `@@` in its debris.)
- **Change: shedding burns fat first.** Upkeep drops the farthest `.` cell whose removal
  keeps the body connected, and only drops code when there's no fat left. Padding is now a
  reserve, and how much fat to carry is a design choice for each warrior. Aging as code
  loss is still there, just later.
- Resources are probably too scarce for 20+ cell programs: a size pickup is +4 and decay
  is 1 per 250 ticks, but warriors only see their own room, so they rarely reach the
  middle-room spawns. Not tuned yet.

### Open threads after session 1
- Most wins are still tick-cap decisions; starting size (program length) skews them.
  Maybe compare to starting size, or give every warrior the same starting max size.
- Self-poisoning is common (2 of 2 Stalker deaths). Is that a fun hazard or a trap for
  authors? Leaning hazard: it's the most Core War thing that's happened.
- Nobody FLOWs. Writing a chokepoint-squeezer by hand would tell us if FLOW is usable.
- Warriors are blind outside their room; exploration is the bottleneck to fights.

---

## Session 1, part 2: equal starts, and a GA to search for warriors

User: equal starting size; the Roamer finds a wall and sticks to it; rather than
hand-tuning, set up a GA + tournaments to search for starting warriors.

### Why the Roamer sticks
Traced with the explorer (step 1 tick at a time, read glyph/dir/stack). It sees a
resource at (-2,-2) sitting in a nook formed by **its own body's gap** (the empty
stretch in `v   >T\$:M`). TOWARD picks the dominant axis, west; west is a wall. The
found-branch never checks `e`, so it repeats the same blocked SHIFT forever. A greedy
pathing trap. Left it for the GA to find its way around rather than hand-patching.

### Equal starting size
- Every warrior starts at max size 30 (`CONFIG.startSize`), and a body can't have more
  than 30 cells. (Before, starting max size was body + 4.)
- That alone didn't fix tick-cap results: the smoke-test "champion" was a 27-cell
  Stalker mutant beating the 6-cell Gatherer on *cell count*. Program length still
  decided it.
- **Tick-cap rule changed: the largest max size wins.** Everyone starts at 30 and decays
  the same, so this measures who collected best; nobody collected = draw. Cell count no
  longer matters at the cap. Tournament after: Bomber/Stalker 29W, Gatherer 21W, and the
  Turtle can no longer win by sitting still (0W).

### The GA (`src/ga/genome.ts`, `src/evolve.ts` → `dist/evolve.mjs`)
- **Genome** = the warrior itself: cells (x, y, glyph), IP start cell, start direction.
  Always 4-connected, ≤ 30 cells. `repair()` keeps the IP's piece and trims farthest-first.
- **Random bodies** grow mostly sideways (rows are loops, so wide bodies run), with glyph
  weights leaning toward S/T/M/C/B/W so random programs have a chance of doing something.
- **Mutation** (1+ edits, geometric count): point change, add cell, remove cell,
  duplicate a glyph into a new neighbor cell, swap two glyphs, move IP, change dir.
- **Crossover**: 2D block swap. Line both parents up by their IP cells, take a random
  rectangle from parent B into parent A (cells B lacks inside the rectangle are removed),
  repair.
- **Fitness**: average match score against the 5 hand-written warriors (fixed benchmark)
  plus 4 hall-of-fame champions from earlier generations (so the bar rises), on 3 fresh
  boards per generation (all individuals see the same boards; seatings alternate).
  Match score: win by kill 3, win at cap 2, draw 1, loss 0, plus small shaping so there's
  a slope before anything can win: +0.05/pickup (≤0.5), +0.1/bomb hit (≤1),
  +0.25/poison write (≤1), +0.5 × fraction of the match survived.
- **Selection**: 4 elites; the rest are size-3 tournament picks, 30% crossover (half of
  those also mutated), 70% mutated clones.
- **Start population**: each hand-written warrior, a mutant of each, the rest random.
- **Workers**: matches run across `availableParallelism()` worker threads (same bundle
  file is main and worker).
- **Output**: `runs/<name>/log.jsonl` (one line per generation: best/mean fitness,
  record, wins vs benchmarks, lineage, the best warrior's text) and `best-gNNN.warrior`
  whenever the best improves (`runs/` is gitignored). At the end, the last 15 hall-of-fame
  entries are re-tested on 10 held-out boards against the benchmarks, and the top 3 go
  to `warriors/evolved/<run>-N.warrior` with their record in the header, plus
  `manifest.json`. The viewer fetches the manifest and lists them as `evo:<name>`.
- Smoke test (pop 16, 3 gens): 1.4 s. A pop-96 generation is ~2–5 s on 8 cores.

### First real run: evo1 (pop 96, 100 gens, 3 boards/gen, 1500 ticks, ~6 min)
- Fitness hit its ceiling (~3.0, i.e. winning nearly every game) by **generation 8** and
  stayed flat for 90 more generations; the mean hovered ~1.5. The benchmarks are too easy,
  and once they're beaten, the hall-of-fame opponents are close relatives.
- Early leader (gen 6), a Stalker descendant, **got rid of its own poison**: the `@` is
  gone and the `'` now pushes the code of `T`. Self-poisoning was the Stalker's main way
  of dying, so the GA's first discovery was "stop carrying poison".
- Champion `evo1-1` (held-out: 46/50 vs benchmarks; Bomber 8-2, Stalker 8-2, the rest 10-0):
  ```
   MC: L
  ^>CfS|  \T
   ^y m>$$:M2eBR
  ```
  It SCANs for type `f` (speed × 10, so ≥ 10, which matches nothing), so SCAN always
  fails and it always takes the wander branch. It wanders into its home corner and
  **camps the corner size spawn**: it sits touching the spot and collects every respawn
  (+4 per 120 ticks vs 0.5 decay per 120 ticks), rides max size up to the 64 cap, and wins
  every game on the tick-cap rule. No fights. All of its wins are tick-cap economy wins.
- So the GA found the dominant strategy in 8 generations, and it's "don't play". That's
  what the economy design says, not a GA problem. The home spawn is too generous and
  completely safe.
- Logging bug fixed: the "vs bench" column read results by index after sorting the
  population (so it showed the wrong individual's games). Fitness/selection weren't affected.

### What to change next (to discuss)
- **Economy**: move resources out of the home rooms (contested middle rooms only),
  and/or a spot doesn't regrow while anything touches it (no camping; you have to
  leave and come back, so being there at the right time is contested).
- **Fitness**: coevolution. Score against the current population (round robin or a sample),
  not just the fixed benchmarks + a few relatives, so the bar keeps moving.
- **Ticks**: evolution runs 1500-tick matches, but the real cap is 5000; economy-heavy
  play may look different over the long game.

---

## Session 1, part 3: contested economy + coevolution

User: go ahead with all three (economy, coevolution, rerun); larger runs are fine.

### Changes
- **Resources only in the middle rooms.** Home rooms have nothing. Each middle room has
  a speed pair and a size pair (size spots near the room's far corners, 2 in from the walls).
- **No regrowth while touched.** A spot's respawn timer resets whenever any cell (any
  warrior, or debris) sits on or touches it. Camping can't work; you have to leave and come back.
- Quick check (6 boards, 2000 ticks): the camper `evo1-1` falls from champion to 2W 13L.
  Gatherer/Roamer now lead (they go out and find things). Lots of draws: when nobody
  collects, everyone decays to the floor (8) and ties.
- **Coevolution**: each individual plays all 5 benchmarks + 3 hall-of-fame + 6 random
  peers from the current population, on 2 boards (28 matches each).
- **Fight metrics in the log**: % of games ending in a death, bomb hits per game, poison
  writes per game, so we can see if fighting emerges.

### evo2 (pop 128, 150 gens, 2 boards/gen, 3000 ticks, coevolution; ~17 min)
Fitness never saturated this time (best bounced 2.0–3.0, mean 1.4–2.0): the bar moves
with the population, as intended. Fight metrics across all of each generation's games:

| gen | games ending in a death | bomb hits/game | poison writes/game |
|----:|---:|---:|---:|
| 0 | 6% | 0.01 | 0 |
| 40 | 12% | 0.72 | 0 |
| 90 | 19% | 1.11 | 0 |
| 120 | 22% | 1.49 | 0 |
| 140 | 14% | 0.59 | 0 |

**Bombing emerged; poison never did.** Poison needs adjacency plus an enemy IP that
happens to run over the written cell; bombing works at range 6 and cuts bodies apart.
The champions are packed with `B` (five in `evo2-2`), plus `S`, `T`, `M`, `C`:
```
evo2-2           evo2-1             evo2-3
 S                 S                 B+vF|B3<7
 T                 W                B^`?|T\SB-
FT^^B G3<          BvvF|73<$         7 CBTM?:
\' B: \BB-:      T|^`?BT SB-:M
 STCBTM? TT        7oCBTM?
```
Shared motif across all three: `CBTM?` / `TCBTM?`, i.e. collect, bomb, head toward, move,
random turn. Lots of `B`s means stack junk gets fired off as bomb offsets: spray bombing.

Watched `evo2-2` vs Bomber (seed 1) in the viewer: evo2-2 holds the middle room; at t4702
one bomb cut 11 cells off the Bomber, leaving a **3-cell zombie** (`T\$`, IP stranded in
it) that lives on but can't do anything, and loses at the cap.

### Full tournament at the real cap (9 warriors × 10 boards × both seatings, 5000 ticks)
```
evo2-2    W 68 L 29 D 63      Gatherer  W 64 L 20 D 76
evo2-1    W 62 L 38 D 60      evo2-3    W 47 L 34 D 79
Bomber    W 35 L 29 D 96      Roamer    W 25 L 34 D 101
Stalker   W 12 L 68 D 80      Turtle    W  7 L 35 D 118
evo1-1    W  5 L 38 D 117   (the old camper)
```
How matches ended: draw at tick cap 395, largest max size at cap 198, last standing 127.
- **Why so many draws:** max size decays linearly, so at the cap
  `max = 30 + 4 × size pickups − decay`. A draw just means both took the same number
  of size pickups (often zero). The cap rule is effectively "more size pickups".
- The hand-written Gatherer is still a top-2 warrior; it never fights, it just goes out
  and collects. evo2-2 is only 6–5 against it.
- `explorer.ready` added (a promise; resolves after evolved warriors are fetched); `load()`
  throws on unknown names. Tournament output now lists how matches ended.

---

## Session 1, part 4: write range, kill pay, tiebreaks, free-for-alls

User: WRITE range 2; killing pays in size and speed (a small fraction of the deceased);
tiebreaking is my call. Then keep pushing while they're away.

### Changes
- **WRITE range 2**: a foreign target must be within 2 (Chebyshev) of one of my cells,
  with line of sight from that cell. (`CONFIG.writeRange`)
- **Kill pay**: the killer takes 25% of the victim's max size and speed
  (`CONFIG.killPay`). Credit goes to whoever last bombed or wrote into the victim, if
  within 500 ticks (`CONFIG.creditWindow`). So running into someone's poison credits the
  poisoner, and breaking yourself after being bombed credits the bomber.
- **Tiebreaks at the cap** (my call): largest max size, then speed, then cell count;
  still tied → draw. Remaining draws are real stalemates (neither side collected, so
  both decayed identically on all three).
- **Free-for-alls in the GA**: kill pay only matters when a death doesn't end the match,
  i.e. 3+ players. Jobs are now "warriors in seat order + which seat is me". Each
  individual also plays `--ffa N` 4-player matches against 3 opponents drawn from its
  opponent pool, its seat rotating. Kills add +0.5 each (≤1) to the match score.
- `--bench dir1,dir2`: benchmarks (and starting-population seeds) can include evolved
  champions, so a run can start from the last run's best.

Tournament after these changes (hand-written + evo2 champions, 10 boards, 5000 ticks):
evo2-2 71W, evo2-1 61W, Gatherer 57W (but 83 losses, 0 draws: the tiebreaks turned all
its draws into decisions, mostly losses), evo2-3 57W. Ends: 190 true draws, 166 on max
size, 88 on tiebreaks, 116 last standing.

### evo3 launched
pop 128, 150 gens, 3000 ticks, 2 boards + 6 FFAs per individual per gen, benchmarks =
hand-written + evo1/evo2 champions.

### evo3 results (pop 128, 150 gens, 2 boards + 6 FFAs, benchmarks = hand-written + evo1/evo2; ~45 min)
- Fight metrics held around 12–19% deaths, ~1–1.7 bomb hits/game; **still zero poison**.
- Champions share an identical bottom row, **`.TMS7C-BTM?`**, a conserved "engine"
  that crossover keeps carrying, with different control rows on top. Held-out: ~55% vs
  the 11 benchmarks, winning records against every evo2 champion.
- Duels at 5000 ticks: evo2-2 still on top (111W); evo3-1..3 next (101–106W).
- **New: `--ffa` in the headless runner** (random 4-player free-for-alls, seeds 1000+).
  400 FFAs, 12 warriors: evo2-2 wins 38%, **Gatherer 34% with zero kills**, evo3-1 33%.
  Evolved warriors make all the kills (~0.25 per game each), but **none of the 400 FFAs
  ended last-standing**. Kill pay is weak late in a match: 25% of a decayed victim
  (max size ~10) is +2.5, less than one size pickup (+4).

### Why poison never evolved: offsets went stale
Wrote a range-2 poisoner, **Viper** (Bomber layout, writes code 9 = `@` instead of
bombing; carries no `@` itself). Zero writes, even while **touching** the Turtle.
Traced with the explorer: SCAN at the `S` cell returned 10,0 ("10 east of here"), but by
the time `W` ran, the IP had walked ~7 cells through the body. Offsets were relative to
the IP's *current* cell, so every offset went stale as the IP moved. Bombing half-worked
anyway thanks to range 6 and spraying; WRITE at range 2 couldn't.

That breaks the intent of the relative-coordinates decision (a frame that travels with
the warrior, so code keeps working after a SHIFT). The IP frame moves on every
instruction, not just on SHIFT.

**Change: a body frame.** Each warrior has an origin point that starts at its IP's start
cell and moves only with SHIFT (`wr.ox/oy`). SCAN, READ, BOMB, WRITE, FLOW and SWAP
offsets are relative to it, so a SCAN result stays valid until the warrior moves. (LOOK
still casts from the IP; GROW still extends the IP's current line.) `CONFIG.frame` =
`'origin'` (default) or `'ip'` (the old behavior); `--frame ip|origin` on the headless
runner and the evolver (workers get the parent's argv).

Effect, same 8 warriors, 8 boards, 5000 ticks:
```
frame ip:      evo2-2 59W, evo3-1 47W, Bomber 46W, Gatherer 42W, Roamer 38W, Viper 33W ...
frame origin:  Bomber 60W, Viper 52W, Stalker 49W, evo2-2 38W, Gatherer 37W, evo3-1 28W ...
```
Under the body frame **the hand-written hunters work as designed** and take the top three
spots; the evolved warriors (adapted to the IP frame's quirks) drop. First poison kill
ever: Viper vs evo2-2, seed 1, t2156, "evo2-2 died: executed @".

### "Only the Bomber gets out of its start room" (user, trying evolved warriors in the viewer)
- Part of it was the viewer: default speed was 4 ticks/s, and evolved warriors take a
  median 120–313 ticks to leave home (hand-written ones ~40), i.e. over a minute of real
  time. Default is now 32 ticks/s. New `left` event ("X left its start room", when the IP
  first leaves the start room) and `node dist/headless.mjs --explore <warriors> [--seeds N]`
  (solo runs: on how many boards, and how fast, each warrior gets out).
- The real cause: **body height vs corridor width.** The top corridor out of the home
  room is 3 tall on 7 of 20 boards (4 on 4, 5 on 9). SHIFT moves the body rigidly, and
  evolved bodies grew 4–5 rows tall to fit 30 cells: evo3-1 (4 rows) can SHIFT out on 13/20
  boards, evo2-2 (5 rows) on 9/20, the 3-row Bomber on all 20. Seed 7 in the viewer:
  evo3-1 stuck half in its doorway after grabbing one size pickup, every move since
  failing; evo2-2 pinned in its home corner. Nothing has learned FLOW.
- The GA sees only 2 boards per generation, so a body that's stuck on a third of the maps
  barely costs fitness.

### evo4: the body frame unlocks aiming (pop 128, 150 gens, origin frame; ~55 min)
Fight metrics climbed far past every earlier run:

| gen | deaths | bomb hits/game | best fitness |
|----:|---:|---:|---:|
| 0 | 9% | 0.12 | 2.45 |
| 30 | 19% | 1.72 | 3.45 |
| 75 | 42% | 3.27 | 3.79 |
| 105 | 47% | 4.34 | 3.99 |
| 135 | 60% | 4.60 | 4.24 |

(Earlier runs: ~15% deaths, ~1 hit/game, fitness ceiling ~3.) Held-out: **evo4-1 won
145/150** against all 15 benchmarks, every earlier champion included. All three
champions share the row **`:M>2S$B8yCM`**: SCAN for an enemy (`2S`), drop the found
flag, BOMB exactly that offset. Aimed bombing, which the IP frame made impossible.
```
evo4-1              evo4-2             evo4-3
$T                   S                   S
FBC-  rS\+!:        !3 - S1\S+!R        SM3 -?.\S`Me
 :M>2S$B8yCM         :M>2S$B8yCM          :M>2S$B8yCM
  4r>4    -[          >  S  -[-R           >  4 S-[MM
```
Poison appeared at gen 0 (0.08 writes/game, from the Viper-seeded mutants) then died out.

Duels, 11 warriors, 10 boards, 5000 ticks: evo4-1 158W 16L, evo4-2 145W, evo4-3 138W,
then Bomber 78W, Viper 61W, Stalker 57W, evo2-2 54W, Gatherer 49W (151 losses).
FFAs (400): evo4-1 wins 57% with 122 kills; Gatherer 16% and **dies 46%** of the time
(it's the fattest target). Still almost no last-standing FFAs (3/400).

**evo4-1 is an ambush predator.** Solo, it leaves home on 0/20 boards. In a duel vs the
Gatherer (seed 3), it sits in its home corner until ~t2143, then comes out and bombs the
Gatherer's core at t2412, after the Gatherer has fattened up to max size 62. Kill pay
(25%) makes waiting for the collector to get fat worth it.

### Corridors: user chose "the GA sees more boards"
`--boards N`: a pool of N boards per generation; each opponent is played on `--seeds` of
them, rotating through the pool, so every individual sees all N boards at the same match
count. `--bench` now also takes individual files (dropped the evo1 campers).
evo5 launched: 6 boards/gen (2 per opponent), benchmarks = 6 hand-written + evo2-2,
evo3-1, evo4-1..3.

### Varied boards (user: more rooms, various corridor sizes)
New generator, `CONFIG.board = 'varied'` (now the default; the first board is still
`'classic'`; `--board varied|classic` on headless/evolve, a picker in the viewer, `?board=`).
Still generated in the top-left quadrant and mirrored four ways, so seats stay fair:
- A 2–3 × 1–2 grid of rooms per quadrant (4–24 rooms total), column/row sizes split
  randomly (the start column/row gets enough room for any warrior). Rooms sit well
  inside their cells (40%–full minus 3), so there's wall between them and corridors have
  length: halls, closets, pillars.
- Corridors 1–5 wide (weighted toward 3), straight when the rooms overlap across the
  gap, otherwise L-shaped. Random spanning tree over the grid plus 40% extra edges for loops.
- Axis rooms sometimes (25%) stretch to the mirror axis and merge with their mirror into
  a central hall; otherwise corridors cross the axes (at least one per axis).
- The start room always has at least one exit ≥ 3 wide.
- Resources: 2 size spots + 1 speed spot (×4 mirrored) in random non-start rooms.
- Re-rolled until every start and spawn is reachable; unreachable pockets filled in.
- First pass made rooms nearly fill their cells, which read as open plains with gaps;
  shrinking rooms inside the cells fixed that.

Check on 200 varied boards: every warrior fits; leaving home: Bomber 105/200 (median
tick 37), evo3-1 167/200 (152), evo4-1..3 only ~20/200 (they're ambushers).

Generalization (none of these evolved on varied boards), 10 boards, 5000 ticks:
duels evo4-1..3 119W each, Bomber 79W, Stalker 70W, Viper 63W, evo2-2/evo3-1 55W,
Gatherer 41W (159 L). FFAs: evo4 ~30% wins (57% on classic), deaths only 2–4%. More
draws than on classic (341/1100 duels): more places to hide.

### No backward-compat modes
User: "You keep doing backward compatibility like 'classic'. No need, this is a journey.
As long as you are journaling and committing regularly we can always peek backwards."
Removed the `classic` board generator and the `ip` offset frame (and their `--board` /
`--frame` flags, `CONFIG.board` / `CONFIG.frame`, the viewer's board picker). The room
board and the body frame are simply how it works now. To look back: the classic board is
in commit 6918b68's `src/sim/board.ts`; the IP frame is in any commit before b52e3ca.
From here on, superseded mechanics get replaced, not kept behind switches.

### Correctness guard before optimizing: golden replays
User: optimize the sim after evo5, but double-check correctness ("I'd hate to gain speed
but lose correctness").
- `src/check.ts` → `node dist/check.mjs --record|--verify test/golden.json`. Runs 433
  matches (every known pair once, 150 random duels, 100 four-player FFAs, 30 solos) over
  all known warriors plus 40 random and 40 mutated genomes, 2000 ticks each, and folds a
  fingerprint of **the full world state into a running hash every tick**: every cell's
  owner/glyph/resource, every warrior's IP, origin, dir, stack, max size, speed,
  accumulator, stats, last action, harm record, death, plus the event count, latest event
  text, and match result. Checkpoints every 50 ticks locate the first divergence.
- The corpus (warrior texts + seeds) is stored in the golden file, so verify replays exactly
  what was recorded even as warriors/ changes.
- Baseline recorded from commit-current code: 831,517 ticks; self-verify OK (the sim is
  fully deterministic). Coverage, warrior-ticks by last action: SHIFT 540k, BOMB 495k,
  COLLECT 453k, GROW 86k, WRITE 59k, FLOW 16k, SWAP 10k.

### Sim optimization, round 1 (verified identical against the golden replays)
Profile before: 48% in `opScan` (read a ~60×40 window, classify every cell, sort, then
LoS), plus whole-board scans in `cellsOf` (SHIFT, COLLECT, SCAN, `seer`).
Changes, each followed by `check --verify` (all 433 matches identical on every tick):
1. **Per-owner cell sets** (`cellSets`, plus a cached board-ordered array), kept in step
   by `setOwner()`, now the only way `owner` changes (SHIFT does a bulk equivalent).
2. **SCAN from candidates**: other warriors' cells / the debris set / spawn points (the only
   places resources can exist), same window bounds, sorted by distance then board index,
   exactly the order the old row-major scan + stable sort produced.
3. **No per-instruction closures**: `step()` allocated `pop`/`push` arrow functions on every
   instruction; now direct calls.
4. **`advance()` walks the owner grid by index** instead of `inBounds`/`idx` calls.
5. Spawn loop without a `forEach` callback; `checkOver` fast path (nothing to decide while
   2+ are alive before the cap); `cellsOf` sorts via `Int32Array` (native numeric sort).
6. **Bulk SHIFT**: a translation keeps board order and touches only the mover's cells, so
   the moved list stays sorted; no per-cell set churn.
`check --bench` (same corpus, no hashing; noisy while evo5 holds all 8 cores): old ~58–108k
ticks/s, new ~150–190k ticks/s, roughly 2–2.5×. Tournament output byte-identical old vs new.
Clean numbers (CPU idle): golden corpus **177k → 480k ticks/s (2.7×)**; fight-heavy
tournament (Bomber, Viper, evo4-1, evo4-2, evo3-1; 6 boards; 3000 ticks) **1.65 s → 0.71 s (2.3×)**.
evo5 (38 generations in, on the old build) was stopped and restarted on the fast build.

### evo5: varied boards + 6-board pool (pop 128, 150 gens; ~20 min on the fast sim)
Restarted on the optimized sim (gen 0 came out identical to the old-build run's gen 0:
best 2.70, 32W 5L, 17/22 vs bench, more evidence the speedup changed nothing).
Benchmarks were the hand-written warriors + evo2-2, evo3-1, evo4-1..3, so the bar was high.
- Champions are **compact**: 3-row bodies (evo4's were 4–5), and they kept evo4's aiming
  row (`:M>2S$B8CyM`). Held-out vs benchmarks: 47–53/110 wins, losing records vs evo4-2/3.
```
evo5-1          evo5-2             evo5-3
 .G$3-CC3-          y^MWFS_ :       y$M  ^_ :W-
:M>2S$B8CyM     6>28M>2S$B8CyMC    :M>2S$B8CyMC
er     XM-@d        F4 M   R$S      y4 T <-4$>
=
```
- **Mobile**: leaving home solo on 100 varied boards: evo5-2 90/100 (median tick 36!),
  evo5-3 85, evo5-1 75; evo4-2/3 63 (median tick 1857), evo4-1 15, Bomber 58.
- Duels (12 warriors, 10 boards, 5000 ticks): **evo5-3 121W** tops, then evo4-1 115W,
  evo4-3 114W, evo4-2 112W, evo5-1 101W, evo5-2 95W; Bomber 68W.
- FFAs (400): evo4-3 27%, evo4-1 26%, evo5-1 26%, evo5-3 26%, evo4-2 25%, evo5-2 17%.
  Still essentially no last-standing FFAs (4/400).
- So: more boards per generation → compact, mobile warriors that hold their own against
  the ambushers. The "only the Bomber leaves home" complaint is answered by evolution, not
  by a rule change.

### Potluck: the GA on a browser farm (`platforms/potluck/`, see its journal)
Talked through Cloudflare Workers and installing a sim server on the other home
machines; Robby's idea won: a local server as orchestrator and **any browser that opens
its page as a worker**, a named pattern (Potluck) other projects can use.
- andnow side: match scoring moved to `src/ga/job.ts` (shared by local threads and the farm
  task), state fingerprinting to `src/sim/fingerprint.ts` (shared by `check` and canaries).
  `src/farm-task.ts` → `dist/farm-task.mjs` (browser-safe): `run(batch)` runs a batch of
  matches (distinct warrior texts sent once, jobs by index); `canary()` replays 15 golden
  cases (`test/canary.json`, from `check --canary`) and checks every final hash.
- `node dist/evolve.mjs ... --farm http://localhost:7700` registers the task and sends each
  generation as batches of 24 jobs.
- Verified: a local run and a farm run with the same args produce identical output; the
  farm runs at local-thread speed on the same cores.

### The GA never depends on the farm
Robby: GA runs must not depend on a browser being open, and no capacity must never
block. The evolver now always runs generations through Potluck's `runHybrid()` with its
own worker threads as the local runner (a batch at a time); `--farm <url>` only adds the
farm, which takes what verified capacity it has. Six scenarios (no farm flag, server
down, server up with no browser, browser helping, server killed mid-run, server started
mid-run) all produce output identical to a local-only run; see the Potluck journal.
The log line shows the farm's share: `(1426ms, farm 20/52 batches)`.

### evo6: the first farm run (pop 128, 150 gens, evo5 settings, `--farm`)
The farm grew during the run: the living room PC ("calendar", passively cooled, later
turned down to 2 threads), **Pinky's gaming PC** (8 of 12 cores, ~1,600 batches/min) and
**Robby's Android phone** (8 threads, ~690 batches/min, twice the living room PC). All
passed the canary, including the phone: an ARM CPU in a mobile browser runs the sim
bit-for-bit like this desktop's Node. **The farm did 59% of the run's batches** (24,399 of
41,635); generations went from ~7 s (farm = living room only) to ~4 s with everyone on;
12 minutes of generation time in all.

Results: champions keep the aiming row (`:M>2S$B8CyMC`); held-out 61–65/140 vs a strong
bench (winning records vs most of evo4/evo5). Tournaments (12 warriors, 10 boards, 5000
ticks): duels evo5-3 104W, evo6-2 99W, evo4-2 95W, evo4-1 94W, evo4-3 90W, evo6-1 90W, ...
FFAs: evo4-1 25%, evo5-3 22%, evo5-2 20%, evo6-1..3 17–19%. Leaving home: evo6 69–79/100.

**Plateau.** evo4, evo5 and evo6 are now within noise of each other. Since the body frame
unlocked aimed bombing (evo4), the population has converged on that one motif and the GA
is only refining it. Getting further probably takes a change in pressure (bigger or more
diverse populations, niches/speciation, longer matches) or in the game itself, not just
more generations.

---

## Session 1, part 5: breaking the plateau with diversity (MAP-Elites)

The farm grew again: two **Xboxes** (8 threads each, Edge) joined, for 35 browser threads
plus this desktop's 8.

User asked how BOMB works (answer: pop dx,dy in the body frame; target must be a foreign
cell (enemy or debris) within 6, Chebyshev, of one of my cells that can see it; 4 cycles;
destroys the cell; the IP's cell kills (+25% of the victim's size and speed); cut-off pieces
become debris; the victim records the bomber as last harmer. No defense exists: no
shields, no blocking LoS except walls, no repair) and chose option 1: change the
selection pressure to keep diversity.

**MAP-Elites** (`src/map-elites.ts` → `dist/map.mjs`): an archive with one slot per
playstyle, each holding the best warrior found for it; offspring come from elites picked
uniformly across filled slots and are filed into their slot if they beat the incumbent.
Playstyle, averaged over an individual's games:
- weapon: none (< 0.25 attacks/game) | bomber (poison < 20% of attacks) | mixed | poisoner (> 80%)
- economy: pickups/game, bins 0–½, ½–1, 1–2, 2–4, 4+
- mobility: share of games it left its home room, bins of ¼
= 80 slots. Opponents: all benchmarks + 6 elites from the archive, rotating boards, plus FFAs.
Ends by printing the map (fitness per slot) and writing the best of each weapon class to
`warriors/evolved/<run>-<class>.warrior`.

Plumbing: the thread pool + hybrid farm runner moved to `src/ga/runner.ts` (shared by
evolve and map); `JobResult` now also reports pickups and whether the side left home
(a new farm task, so every device re-ran its canary automatically). Golden replays still
identical.

### map1 (pop 384/gen, farm) and why it stalled
- Filled 39 slots by gen ~40 (20 "none", 19 "bomber"), then **stagnated**: no new slots and
  no improvements for ~90 generations; stopped at gen ~127 (archive saved at 119).
- **Never found a mixed or poisoner warrior.** Cause: the "armed" bar was 0.25 attacks/game,
  so a budding poisoner (the smoke test had one at 0.21 poison writes/game) was filed under
  "none" and competed with the pacifists instead of getting its own slot. → map2: 0.05.
- **Lucky elites.** The best slot (a bomber, fitness 3.46, the highest ever) dated from gen
  14 and was never beaten: an elite's score was a single round of games vs random
  opponents, so a lucky round held the slot forever. → map2 re-evaluates 64 elites per
  generation and keeps a running average over all their games (`--reeval`).
- Saved `map1-bomber` (5 hits, 2 pickups/game, leaves home 91%) and `map1-none` (a pure
  collector: 3.6 pickups/game) from the archive.

Farm: Pinky's PC at 10 threads (~2,600 batches/min), calendar, both Xboxes; the farm did
~70% of each generation (~6 s/gen). Xboxes are slow per thread (~51 batches/min vs ~260
on Pinky's PC): probably the console caps apps' CPU share (and/or Xbox One cores). Added a
per-thread rate column to the farm table.

---

## Session 1, part 6: self-modification, and evolution inside a game

User (heading out): "Self modification is possible for warriors right? We could see
evolution during a game?"

### Do evolved warriors rewrite themselves? No.
Added self-modification counters (writes that changed one of my own glyphs, grows, swaps,
flows) and `node dist/headless.mjs --selfmod <warriors>`, which also compares each body at
the start and end of a match, aligned on its body frame. Every evolved champion (evo4-1,
evo5-3, evo6-2, map1-*): **zero** self-writes, grows, swaps and flows; every starting cell
ends the match with its starting glyph. Only the hand-written Turtle grows armor. A random
rewrite of your own running code is almost always damage, so selection removed it.

### DIVIDE: reproduction, with copy errors
- **`D` (DIVIDE)**: pop dir; if max size ≥ 2× cells (and ≥ 2× the floor) and the space just
  beyond my body that way is free, copy my whole body there as a **new warrior with its own
  IP**. Parent and child each get half the max size; same speed; fresh stack. Each copied
  cell becomes a random glyph with chance `CONFIG.copyError` (2%). Costs a cycle per cell
  (1 if it fails). Appended to the glyph table, so existing codes are unchanged.
- **Lineages**: each warrior has `lineage` (its founder's id) and `gen`. Matches are won by
  lineages; a lineage's cap score is the sum of its members' max size above the floor plus
  one floor (= just max size for a lone warrior, so nothing changes for existing play;
  splitting into many floor-sized members earns nothing). GA scoring credits a seat with
  its whole lineage.
- **Kin are rivals** (user's call, over my first version where kin were allies): lineage
  only decides who won and who's scored; in play a copy is a warrior like any other:
  SCAN's "enemy" is anyone not me, kin can bomb and poison kin. Kin recognition, if it
  matters, has to evolve.
- Viewer: colored by lineage, descendants lighter per generation, one card per lineage
  with its descendant count; births in the log.
- Golden replays identical (existing warriors never DIVIDE).

### The petri dish (`src/petri.ts` → `node dist/petri.mjs <replicators...>`)
One (or several) replicators alone on a board, faster food (`--spawn 40`), copy errors,
a **reaper** (`CONFIG.reaperCap`: at the cap, a birth kills the oldest living warrior) and a
**lifespan** (`CONFIG.lifespan`: death of old age). Both are world rules that are off in
normal play. Reports population, births, deaths, generation depth, and the most common
living genomes over time; with several replicators, a count per lineage.

What happened:
1. **Upkeep shedding is a mutation pressure.** A 9-cell Amoeba (`C6S$TM4yD`) never took off:
   after a split, each half decays toward the 8-cell floor and sheds a cell, usually code.
   Descendants lost their `C` (can divide, can't collect) or had `D` copied wrong (collects,
   can't divide). A replicator has to fit under the floor. → 7-cell `C6S$TMD`.
2. **Purifying selection.** Seed 1, 30k ticks: population hit the cap (40), 108 births,
   generation 13; mutants kept appearing but the founder's genome held ~88%.
3. **Stasis without death.** Run longer and the dish filled: births need free space beyond
   the body, nobody could divide, the reaper only acts at a birth, so nothing died: frozen
   for 270k ticks. → lifespan (6000 ticks).
4. **Evolution in one game.** With turnover (seed 1, 300k ticks, copy error 5%): 1,365
   births, generations 118 deep; **the founder's genome was extinct by tick 30k**, and a
   succession of genomes took over: `C6S$TMD` → `C7SyTMD` → `C+S$TMD` → `C+SdTMD` →
   `CoSdTMD` → `C=!%TMD` → `C0DCTMD` → `6%DCTMD`. Trends: **targeted foraging abandoned for
   random walking** (`6S` mutated into scans for types that match nothing, so TOWARD picks
   a random direction: in a crowded dish everyone heading for the same food loses), and a
   **second DIVIDE** (`C0DCTMD`: two tries at reproducing per loop). Even a few bombs and a
   kill appeared late on.
5. **Did it improve anything? Yes.** Head-to-head in the dish (20 boards × both seatings, no
   mutation): first takeover `C7SyTMD` beat the founder **32–8**; later `C0DCTMD` beat it **29–11**.

Also: `warriors/amoeba.warrior` is the 7-cell replicator (bundled in the viewer).

### Farm utilization (user: "waiting" often shows 0)
- `runHybrid` now keeps ~3 items per verified thread queued (was 2) and tops up every 100 ms
  (was 250).
- MAP-Elites runs **overlapping generations** (`--overlap 2`): the next generation is bred
  from the current archive and sent out while the last one's stragglers finish, so the
  farm doesn't go idle at generation boundaries. (map2 was already running on the old
  code, so it still shows gaps.)

### Petri dish, continued
- Viewer: **petri dish mode** (`?petri=1`, or the "Petri dish" button): same rules as
  `dist/petri.mjs`, with a live panel of the most common living genomes (colored by
  lineage, founder marked), births, deaths, generation depth. Seed 1 in the viewer matches
  the headless run tick for tick (15 × `C7SyTMD` at t30000 in both).
- `CONFIG.endless` (dish only): don't end when one lineage is left.
- **Predators**: a replicating bomber, Hunter (`C2S$BTMD`). Alone it bombs its own newborn
  copies (they appear right next to it, the nearest "enemy") and goes extinct by t6.5k.
  With amoebas (seed 1): hunters died out early (cannibalism again), amoebas grew to 14,
  then **the whole dish went extinct between t15k and t30k**: with a fixed lifespan a cohort
  born together dies together, and a small population whose births stall in that window
  empties. → **lifespans now vary per warrior** (50–150% of the setting, drawn at birth;
  only when a lifespan is set, so normal matches are unchanged). Seed 1, cap 60: stable at
  ~22–25 alive through t150k, generation 64.
- Most boards don't work for this amoeba: it can only divide east, and from the middle of
  its start room there's no room to the east; its max size decays below what dividing
  needs (16) before it wanders somewhere useful. Seed 1 works; choose dish boards accordingly.

### map2: diversity search works (pop 384/gen, 250 gens, farm; armed at 0.05, elite re-evaluation)
- **77 of 80 slots filled** (map1: 39). By weapon class: none 20, bomber 19, mixed 19,
  poisoner 19. Re-evaluation deflates lucky elites (a bomber at 3.03 at gen 244 settled to
  2.67 after re-tests).
- The map (fitness per slot): within every weapon class the top-right corner (lots of
  pickups, leaves home most games) is best; bombers top out highest (2.67), poisoners
  2.28, pacifists 2.03, mixed 1.97.
- Showcases: `map2-bomber` (3.4 hits, 2.2 pickups/game), `map2-poisoner` / `map2-mixed`
  (descendants of the Stalker's `oo'@W`: collectors, 3.4–3.5 pickups/game, poisoning
  opportunistically ~0.14 writes/game), `map2-none` (pure collector, 3.6 pickups/game).

**Strategy depends on format.** 10 warriors, 10 boards, 5000 ticks:
- Duels: **map2-mixed 89W, map2-poisoner 87W, map2-none 82W** top the table, ahead of
  evo6-2 79W, map2-bomber 77W, map1-bomber 75W, evo5-3 74W, evo4-1 72W. Pairwise over 20
  games, the collectors beat every aimed-bomber lineage modestly (map2-mixed vs evo4-1
  10–6, vs evo5-3 10–6, vs evo6-2 9–7, vs map1-bomber 9–6) and crush Bomber (12–3) and
  Gatherer (17–3).
- FFAs: the same collectors are the **worst** evolved warriors (5–9% wins, die ~26% of the
  time); bombers dominate (map1-bomber and evo6-2 26%, evo5-3 23%, evo4-1 21%).
So the diversity search found a genuinely different strategy that beats the plateau's
aimed bombers one-on-one (out-collect them and win on the cap) but loses in four-player
chaos. Non-transitive dynamics the single-population GA had collapsed away.

### map3: seeded from map2, full 5000-tick matches (200 gens, overlapping generations)
- `--from runs/map2/archive.json`: map2's 77 elites were gen 0's candidates. Under 5000-tick
  conditions they first collapsed into 25 slots (longer games shift playstyles), then the
  map refilled: **all 80 slots by the end**.
- First run with the farm-feeding fixes: the queue held ~175 waiting items throughout
  (map2 often showed 0). The farm did ~78% of the batches.
- Showcases: `map3-bomber` (fitness 2.95: 3.65 hits *and* 4.6 pickups/game, leaves home in
  every game), `map3-none` (fitness 2.34: **7.2 pickups/game**), `map3-mixed` 2.01,
  `map3-poisoner` 1.86 (poison weakens in longer games).

Tournament (11 warriors: map3 + map2 showcases, map1-bomber, evo5-3, evo6-2; 10 boards; 5000 ticks):
- Duels: **map3-none 99W** tops, then map2-poisoner 89W, map3-mixed 84W, map2-mixed 83W,
  map3-poisoner 81W, map2-none 79W, map2-bomber 71W, evo6-2 67W, map1-bomber 66W, evo5-3 62W,
  and **map3-bomber last (50W 98L)**.
- FFAs: map1-bomber 30%, evo5-3 26%, evo6-2 25%, **map3-none 23% with zero kills** (the best
  non-bomber, ahead of map2-bomber 21%), map3-bomber 15%, the rest ≤ 12%.
- **Lesson: an archive score measured against a weak field doesn't transfer.** map3-bomber's
  2.95 came from map3's opponent mix (all of `warriors/`, i.e. the hand-written weaklings
  and the Amoeba, plus archive peers): it farms weak opponents and loses to strong ones.
  Benchmarks for future runs should be the strong evolved champions, not everything.
- The economy line keeps strengthening: a pure collector now wins duels outright and
  holds its own in FFAs. Aimed bombers still own four-player chaos.

## Session 1, part 7: an overnight run (map4, petri series, grand tournament)
Chain in `runs/overnight/run.sh` (01:36–03:56): map4, then 21 long petri dishes, then a
19-warrior grand tournament. The farm was mostly the calendar machine (other devices slept),
~150 of 672 matches per generation.

### map4: seeded from map3, strong-only benchmarks (300 gens)
- Benchmarks were only the strong champions (evo5-3, evo6-2, map1-bomber, the map2 and map3
  showcases except map3-bomber): the fix for map3's weak-field lesson.
- The map3 archive collapsed to 42 slots at gen 0 under the harder field and refilled to
  79–80 by gen 27. Best fitness wandered between 2.2 and 3.1 (re-evaluation keeps
  deflating lucky elites) and ended 2.90 (bomber); none 2.19, mixed 2.25, poisoner 2.19.
- **All four showcases are one family**: Stalker's `oo'@W` descendant with a
  `C2S|`/`$$:Mem+` loop, differing in a cell or two. A strong benchmark field rewards one
  robust design and its variants fill every behavior niche. The "none" showcase even
  carries a `B` (it just doesn't fire in archive games).

### Grand tournament (19 warriors: all showcases + the best of each evo run; 10 boards, 5000 ticks)
- Duels: **map4-none 195W, map4-mixed 191W, map4-bomber 186W**, map3-none 184W,
  map4-poisoner 183W, then map2-poisoner 156, map3-mixed 154, map2-mixed 148,
  map3-poisoner 146, map2-none 140, map1-bomber 128, map2-bomber 128, evo6-2 127,
  evo4-1 124, evo5-3 117, map3-bomber 101, map1-none 83, evo2-2 63, evo3-1 55.
  Head to head: map4-none beats map3-none 11–7, evo6-2 13–3, map1-bomber 12–4;
  map4-bomber beats map1-bomber 11–4 and map3-none 14–4.
- FFAs (800 four-player matches): the old aimed bombers still lead (map1-bomber 26%,
  map2-bomber / evo6-2 / evo5-3 23%), but **map4-bomber and map4-none are right there at
  22%** and rarely die (7% / 11%, vs map3-none's 27%). map4-mixed 10%.
- So map4 closed most of the duel/FFA gap: the first warriors that top duels *and* sit in
  the FFA lead pack. Strong-only benchmarks were the right call.

### Petri series: most boards can't start a dish
- 21 dishes (seeds 1, 11–30; 300k ticks, cap 60, copy error 0.05). **Only seed 1 got
  going**, and even it went extinct between t250k and t300k (13 alive at t250k). The other
  20 died within ~8k ticks: the founder never divides, or its few children die of old age.
- Cause (traced on seed 2): the Amoeba steers greedily at the nearest visible resource.
  From most start rooms that's through a wall, so it shoves against the wall forever while
  food sits uneaten in other rooms; and from the middle of its room, an east DIVIDE has no
  space. Faster food or longer lives didn't help (0/10).
- Screening 120 boards: the Amoeba sustains a dish on 6 (1, 52, 76, 79, 102, 113). Long runs
  on those: 52, 76 and 113 alive at t300k (generation 87–101), 79 and 102 died out early.
- **Convergent evolution to random walking.** In dishes 1, 52 and 76 the founder's genome
  vanished and descendants gave up food-seeking: `C0SyTMD` (seed 1: `y` turns the scan
  into a jittery walk), `Ce0%TMD` (seed 52: `e0%` is always 0, so TOWARD gets 0,0 and picks
  a random direction: collect, step randomly, divide), `C=FDTM>` (seed 76: divide first,
  then a random step). A random walker doesn't crowd one food spot with its kin.
  On seed 113, where greedy steering works, the founder's genome *held* (83% at t300k):
  stabilizing selection.
- The evolved walkers are better founders: on 20 boards where the Amoeba starts 0 dishes,
  `Ce0%TMD`, `C0SyTMD` and `C=FDTM>` each start 4. My hand-made wander variants
  (`C6S$TMTMD` etc.) didn't; evolution's are shorter (7 cells, under the size floor).
- Next: make an evolved walker the default dish founder, or find out what the 16 boards
  it still fails on have in common (probably food that's far or behind narrow corridors).

## Session 1, part 8: amorphous warriors (OOZE)
The user, watching the viewer: nothing ever changes shape to get through a corridor, never
self-modifies, never grows. Measured: the champions (map4-none, map4-bomber, map3-none,
evo6-2) do **0.0 self-writes, 0.0 grows, 0.0 swaps, 0.0 flows per game**. Picking up size
raises max size (a budget), not the body; cells come only from GROW, and nothing rewards it.

Is corridor-fitting shape change possible with the current ops? Effectively no:
- FLOW moves one cell one step and the body must stay connected, so a cell can only slide
  around a corner of the body. A straight line can't FLOW at all; nothing can turn a
  1-wide L-bend.
- GROW can push out a tentacle, but there's no voluntary way to drop cells (shedding only
  follows the slow max-size decay).
- SHIFT is rigid.

First try: CRAWL, a snake move for chain-shaped bodies, with the IP reading along the
chain's bends. The user: too limited, they want **amorphous** bodies and a GA toward
programs that survive shape change. Reverted (it's in the git history only as this note).

**OOZE (`A`, pop dir)**: amoeboid movement one cell at a time. The rearmost cell (least
far along dir) that can leave without splitting the body moves, code and all, to the free
floor touching the body that is farthest along dir (ties: nearest the body's middle). It
must land farther along than it was. The IP and the frame origin ride the cell under
them. Repeated, a blob pours itself through any gap and re-forms beyond it; its program
is rearranged along the way (a straight line oozing along its own axis just rotates its
code cyclically, which a wrap-around loop doesn't even notice).
- Appending the glyph left all 433 golden replays identical.
- New stats: `oozes`, and `squeezed` = ticks the IP spent in a narrow passage (a floor
  cell whose run across or down is ≤ 2).
- Hand seeds: `Oozer` (`C6S$TA`, the Gatherer with OOZE) and `Blob` (same plus two rows of
  fat). Solo, 20 boards, 3000 ticks: they leave home in 16–17/20 games (Gatherer 10/20) and
  squeeze through narrow passages, but collect ~0.9 pickups/game (Gatherer 7.8): oozing
  scrambles the program. Making programs resilient to that is the GA's job.

### morph1: MAP-Elites toward amorphous, resilient warriors
`--axes morph`: weapon (4) × **shape change** per game (cells oozed + flowed + grown: 0–1,
1–10, 10–50, 50–200, 200+) × **squeeze** (share of games through a ≤ 2-wide passage).
Fitness is unchanged (match score vs strong benchmarks + peers + FFAs), so a high-morph
slot keeps only warriors that win while reshaping themselves. Seeded from map4's archive
plus Oozer/Blob and mutants of them; benchmarks: map4 ×4, map3-none, evo6-2, map1-bomber.

#### morph1 results (250 gens)
- 62 of 80 slots; 39 of them morph 10+ cells a game. The best warrior in the whole archive
  (bomber, 2.42) is a morpher (17 cells/game), and morphers at 50–200/game reach 2.36:
  **oozing code can win**. Top fitnesses are noisy (reeval of 64), ±0.3 gen to gen.
- Showcases (`warriors/evolved/morph1-{still,twitch,morph,ooze,amoeba}`) are all the
  map4 SHIFT lineage (`>C2S| … $$:Mem+`) with `A` cells sprinkled into branches. They
  still travel by SHIFT; OOZE fires in side branches, mostly in fights.
- Solo probe (`dist/probe.mjs`, new: 20 boards, 3000 ticks):

  | warrior | pickups | oozes | left home | squeezed |
  |---|---|---|---|---|
  | morph1-still | 5.6 | 0 | 19/20 | 1/20 |
  | morph1-morph | 5.5 | 10.6 | 20/20 | 2/20 |
  | morph1-ooze | 7.1 | 11.3 | 19/20 | 1/20 |
  | morph1-amoeba | 5.4 | 28.8 | 19/20 | 1/20 |
  | Oozer (seed) | 0.8 | 848 | 16/20 | 1/20 |
  | map4-none | 5.8 | 0 | 19/20 | 1/20 |

  Nobody grows (0 grows everywhere) and nobody needs to squeeze: the boards guarantee a
  ≥ 3-wide exit from the start room and most corridors are 3–5 wide, so a 3-row SHIFTer
  reaches everything. The squeeze axis was measuring board luck.
- `--selfmod` did catch real amorphousness once: morph1-morph vs morph1-amoeba went from
  its 3-row block to a single 17-cell line (`B|>B·A$2:M>C22A+S`) and kept fighting.
- **Lesson**: the axes reward tolerance of shape change, not *use* of it. Shape change
  has to pay, which means the boards and the win rule have to ask for it. → morph2.

### Rule changes for morph2: bodies win, corridors narrow
- **Tick cap: the biggest body wins** (total cells of the lineage; ties → max size, then
  speed). Before it was the largest max size, i.e. collecting alone. Collecting still only
  raises the cap; to win on size a warrior now has to GROW into it before decay sheds it.
  The old objection to cell count (a 27-cell program beat a 6-cell one on length alone)
  is gone because decay sheds everyone to ~10 cells by tick 5000 unless they feed: a
  sitter ends at ~10, a gatherer that never grows ends at its 6.
- **Corridors**: widths drawn from [1, 1, 2, 2, 3, 4] (was [1, 2, 3, 3, 4, 5]); the start
  room's guaranteed exit is 2 wide (was ≥ 3). A 3-row SHIFT block can't take most
  corridors any more; OOZE or a thin body can.
- Probe on the new boards (20 boards, 3000 ticks): pickups fall from ~5.5 to ~1.4 a game
  for every evolved warrior (map4, map3, morph1 alike); squeezing jumps to 10–13/20 (that's
  the IP stepping into a narrow mouth, mostly). Nobody grows. Plenty of room to evolve.
- Golden replays re-recorded (1315 matches), canary regenerated (46 cases).

#### morph2, first try: the splitting exploit
By gen 107 the top of every column was a 4–6-cell body (`A]v/BWD/ e41/ Mdo/C2/`) that
never left home, collected nothing, and DIVIDEd. Each member keeps its own max-size floor
(8), so six 5-cell bodies are 30 cells at the cap while a lone feeder decays to ~10. The
old max-size rule already counted "each member above the floor, plus one floor" for this
exact reason; my cell-count version dropped it. Fixed the same way (each member's cells
above the floor, plus one floor). Re-checked: the splitter goes 0–24 against map4-none
and morph1-ooze. Run killed and kept as `runs/morph2-split`; morph2 restarted fresh.

#### morph2 results (250 gens, narrow corridors, biggest body wins)
- 78 of 80 slots. Pinky's computer rejoined the farm near gen 200 (11 threads, ~195
  batches/min each, twice a calendar thread): gens fell from ~63 s to ~21 s, farm doing
  ~77% of jobs.
- Solo probe on the narrow boards (20 boards, 5000 ticks):

  | warrior | pickups | oozes | final cells |
  |---|---|---|---|
  | map4-none | 2.3 | 0 | 14.8 |
  | morph1-ooze | 3.4 | 86 | 14.3 |
  | morph2-still | 5.8 | 0 | 19.1 |
  | morph2-morph | 4.3 | 122 | 18.4 |
  | morph2-ooze | 3.9 | 153 | 16.6 |
  | morph2-amoeba | 3.9 | 235 | 16.4 |

  The narrow boards made morph2 feed better than every older champion, and its oozers
  reshape 5–10× more than morph1's. Still the SHIFT lineage underneath.
- **Still zero grows.** A diagnostic (wrapping opGrow) found `G` almost never even runs,
  and the one attempt hit a full body. Why: evolved bodies are 25–29 cells and max size
  started at 30, so there was no room to grow until after feeding; and cap ties between
  two non-growers fall to max size, so collecting alone already won.

### Room to grow: max size starts at 40, bodies at most 30 cells
- `CONFIG.startCells = 30` (the most cells a warrior file / genome may have) split from
  `CONFIG.startSize = 40` (starting max size). Every warrior has 10+ cells of room from
  tick 0 that only GROW fills; with biggest-body-wins, a grower beats an equal collector.
  (Side effect: DIVIDE, which needs max size ≥ 2× cells, opens up for ≤ 20-cell bodies.)
- Kept existing warrior files valid (no trimming). Golden re-recorded (1555 matches),
  canary 54 cases.
- morph3: seeded from morph2's archive, same axes, benchmarks = morph2 showcases + map4-none.

### The "left home" and "squeezed" stats were wrong (caught by the user, watching)
Watching matches in the UI, the user saw no warrior ever fully leave its room: a tip of
the body pokes into a corridor mouth as it wanders, nothing more. They were right:
- "left home" fired when the **IP** was outside the start room; "squeezed" when the
  **IP** stood on a narrow cell. A body poking one cell into a corridor counted for both.
  So every "left home 97%" / "squeezed 50%" since map1, and the squeeze axis of morph1–3,
  measured tips, not travel. The morph1/morph2 conclusions about squeezing are void.
- Fixed to whole-body measures: **left home** = no cell of the body in the start room;
  **squeezed** = at least half of a 4+ cell body inside ≤ 2-wide passages.
- Re-probed (narrow boards, 20 boards, 5000 ticks): morph2/map4 warriors fully leave on
  5–8/20 boards and are never mostly inside a narrow passage (0/20). Only the hand-made
  6-cell Oozer really threads corridors (5/20 squeezed, 9/20 left).

### Making travel the point
- **Every exit from the start room is 1–2 wide** (start-room links capped at 2; the start
  room never stretches to merge with its mirror; axis crossings from it capped at 2).
  Getting anywhere now means threading a corridor.
- **"Entered another room" (the user's suggestion)**: boards keep their room rects; a
  warrior counts a room once its whole body (bounding box) is inside a room other than its
  start room. Children inherit the parent's set (so DIVIDE can't double-count). Fitness
  gets +0.5 per room, up to +1. The MAP-Elites morph axes now use the share of games
  with a room entered instead of the squeeze rate.
- Probe after: morph2/map4 warriors get wholly into another room on 3/20 boards; Oozer
  9/20, Blob 3/20. morph3 (old metric) stopped at gen ~100, kept as runs/morph3-badmetric.
- morph4: from morph2's archive + Oozer/Blob seeds, 400 gens.

#### morph4 results (400 gens; whole-body metrics, narrow start exits, room bonus)
- 69 of 80 slots. Pinky's computer left around gen 200 (gens ~34 s → ~95 s).
- **crawler** (pulled out early, gen ~115): 22 cells, mostly fat, oozes ~850 cells/game and
  gets its whole body into another room on 18/20 solo boards. Frames show it threading the
  2-wide start corridor across the map in ~100 ticks, then reshaping: a 1-wide line along a
  wall, a 2-wide column, a 20-cell line through a corridor. First warrior that really
  changes shape to travel. It barely collects (0.2/game) and loses most duels (3W 49L).
- A new lineage (`*T / 1SBCs / +=\ / emLA / dWC L`) took the top of the archive from gen
  ~220 on and became **morph4-amoeba**: ~640 oozes/game, whole body into another room on
  10/20 solo boards (79% of GA games), and 2nd in the showcase tournament.
- `--selfmod`: morph4-amoeba turns from an 8-row blob into a 1–2-wide, 16-row vertical
  snake mid-match (6 of its starting cells end up with different glyphs around them) and
  keeps fighting. Amorphous and resilient, which is what we were after.
- Solo probe (narrow boards, 20 boards, 5000 ticks):

  | warrior | pickups | oozes | left | squeeze | room |
  |---|---|---|---|---|---|
  | morph4-amoeba | 1.1 | 639 | 12/20 | 0/20 | 10/20 |
  | morph4-twitch | 2.0 | 33 | 8/20 | 3/20 | 5/20 |
  | morph4-morph | 2.0 | 29 | 6/20 | 2/20 | 4/20 |
  | morph4-still | 1.9 | 0.5 | 3/20 | 0/20 | 3/20 |
  | crawler | 0.2 | 849 | 19/20 | 1/20 | 18/20 |
  | morph2-still | 4.0 | 0 | 3/20 | 0/20 | 3/20 |
  | map4-none | 1.1 | 0 | 3/20 | 0/20 | 3/20 |

  ("Squeeze" stays near 0 because it needs half the body inside narrow cells at once;
  snakes count, but a blob that streams through a corridor mouth keeps most of itself in
  the rooms on either side.)
- Tournament (8 warriors, 6 boards, both seatings): morph4-twitch 30W 9L, morph4-amoeba
  28W 9L, morph4-morph 23W, morph2-still 23W, morph4-still 15W, morph4-ooze 12W,
  map4-none 9W, crawler 3W 49L. 193 of 336 matches are draws at the cap.
- In GA matches the collectors log ~8 pickups/game vs ~2 solo: debris from bombed cells
  counts as a pickup, so fights feed them.
- **Still zero grows**, with 10 cells of room. GROW needs to sit on the executed path with
  sensible stack args, and a grown cell becomes code the IP walks into; evolution hasn't
  found the trade worth it. Next lever if we want growth: a cheaper/safer GROW (e.g. grow
  fat only, no code arg) or growth tied to COLLECT.

## Session 1, part 9: anatomy of the shape-changers, and GROW makes fat

### Why can the amoeba change shape and keep operating?
Tools: an execution tracer (every instruction the IP runs, plus the body every N ticks)
and a shuffle test (same body shape, glyphs randomly permuted, 10 shuffles × 10 boards).
Both are scratch scripts, not committed; the findings are what matter.

**The rule that makes it possible.** The IP runs "the next cell of my own body along my
current direction, skipping gaps, wrapping around." So the program actually running is
whichever cells line up with the IP *right now*: for an IP heading west, the cells of its
current row, in a loop. Change the body and the program changes with it.

**1. No direction glyphs, no poison.** The two travelers contain zero direction changers
(`> < ^ v _ | ? r [ ] #`) and zero `@`:

| warrior | direction glyphs | `@` |
|---|---|---|
| morph4-amoeba | 0 | 0 |
| crawler | 0 | 0 |
| Oozer (hand seed) | 0 | 0 |
| morph4-still / twitch / morph / ooze | 7 / 5 / 8 / 6 | 1 each |
| map4-none | 7 | 1 |

With no way to turn, the amoeba's IP heads west for the whole match. It can't be routed
into a dead end or onto a poison cell however the body is rearranged; it just loops over
whatever its row holds. The SHIFT collectors are the opposite: their programs are 2D
circuits (`v … >C2S| … ^`) that route the IP between rows, with an `@` parked where the
IP never goes *in that layout*. Rearrange them and the IP takes a wrong turn: shuffled,
they die on 1–3 of 10 boards (the amoeba and crawler never do).

**2. OOZE takes from the back; the IP lives at the front.** OOZE moves the *rearmost*
cell (along the ooze direction) to the free spot *farthest ahead*, preferring spots near
the body's middle across that direction. The amoeba oozes mostly west (its row runs `d`,
"push my direction", before `A`), so cells leave the trailing edge and land on the leading
edge, which is where its IP's row is. The code being executed is almost never what gets
moved, and every moved cell *joins* the running row. Trace (seed 2, solo):

```
t0      5-cell row   +em[L]A           executes  A L m e + …
t250   13-cell row   :BdLmL[m]s\eA     loop  dB:Ae\smLmL   (cells from the back joined it)
t500   22-cell row   R+C[=]M1BdLmLms\e.*=4A   now has C (collect) and M (shift) in the loop
t1500  27-cell row   eC.*=4A+C=M1BdL[L]R/TCmWW\s
t2000  snake, 2 wide: the row is just  m[A]  →  loops  AmAmAm…
```

So the body self-assembles its program: it starts with a tiny engine (`A` plus something
that pushes a direction), and oozing streams the rest of its code into the loop.

**3. Most of its code is order-insensitive.** Almost everything in the row is a stack
push/pop (`m s d e 1 4 : \ + * =`), a sense (`L`), or an action that needs no arguments
(`C`) or tolerates any (`A`, `M`, `B`, `W` take whatever is on the stack, and an empty
stack pops 0, which is a valid direction). Any order of those cells is a valid program
that does roughly "ooze/shift somewhere, collect, poke around." The *direction* it oozes
does depend on the order (the value just before `A`), so the arrangement steers it, a
random walk that reshapes itself, not a planned gait.

**4. Endgame quirk: steering by decay.** As a 2-wide vertical snake, its row holds two
cells, `m A`: push max size, ooze that way (mod 4). Max size decays 1 per 250 ticks, so the
ooze direction rotates east → north → west → south every 250 ticks; a pickup adds 4,
which leaves it unchanged. Eventually it parks against a wall (`W A`, stack empty,
oozing east into nothing).

**But it is not "any arrangement works."** Shuffled from the start, the amoeba never
oozes at all (527 oozes → 0): the IP's *starting row* has to contain the engine (`A` with
a direction source). Its resilience is to the rearrangements its *own oozing* produces,
which keep the engine at the leading edge.

| warrior | original: room / oozes | shuffled ×10: room / oozes |
|---|---|---|
| morph4-amoeba | 5/10, 527 | 0/10, 0 |
| crawler | 9/10, 713 | 1.6/10, 103 |
| Oozer (6 cells) | 3/10, 896 | 4.4/10, 793 |
| morph4-morph | 2/10, 0 | 0.2/10, 91 |
| map4-none | 2/10, 0 | 0/10, 0 |

Oozer is the only one that truly doesn't care (6 cells, almost every row has `A`).

### The other entities
- **crawler** is the same design turned 90°: IP heads south, so its program is its
  *column*. 22 cells, 12 of them fat (`.`): the fat is spacer that is harmless in any
  order. Loop at t200: `AM..d!..6.=..TC` (ooze, shift, push direction, a TOWARD). It
  travels best (whole body into another room on 18/20) but its `C` is rarely in the
  running column, so it barely feeds.
- **morph4-still / twitch / morph** (the SHIFT lineage since map2): a 3–4 row circuit
  that SCANs for resources, TOWARDs them and SHIFTs the whole block. Fast and good at
  feeding when the way is wide, but a block can't fit a 1–2-wide exit, and oozing breaks
  the circuit, so they ooze only in side branches (0–30/game) and mostly stay home.
- **morph4-ooze**: a SHIFT-lineage warrior with `A` in a branch; oozes when blocked,
  which scrambles it (shuffles kill it on 3–4 boards of 10).
- **Oozer / Blob** (hand seeds): Oozer `C6S$TA` aims at the nearest resource and oozes
  there; tiny, so robust, but too small to win. Blob (Oozer plus fat) mostly loses its
  engine row.

### GROW now makes fat
- Old GROW popped a direction *and a code* and added that code as a new cell. Nothing
  ever used it: it needs two sensible stack values, and the new cell is code the IP then
  runs into. **New GROW pops only a direction and adds a fat cell (`.`)** at the end of my
  line that way, if max size has room. Fat is a no-op, sheds first, and counts as body.
- One-cell test: morph4-amoeba with its row's `e` changed to `G` (**amoeba-g**,
  `warriors/amoeba-g.warrior`): grows 12 cells/game, peaks at 41 cells (cap 40 + pickups),
  feeds 3× better (3.2 vs 1.1 pickups solo: a bigger body touches more), ends with 29 cells
  vs 23, and wins a 3-way tournament (amoeba-g 12W 6L, morph4-twitch 8W, morph4-amoeba
  4W 10L).
- Golden re-recorded (1933 matches), canary 67 cases.
- morph5: from morph4's archive + amoeba-g/Oozer seeds, 300 gens.

### Aside: "spawn camping" is jitter (user observation, morph5 gen ~80)

Watching a match, the user saw an entity sitting at a resource, losing and regaining a cell fast. Measured solo over 10 boards × 3000 ticks:

- Resources can't be camped: a spawn regrows only after 120 consecutive ticks with nothing on or next to it (`spawnInterval`), and touching it resets the timer. Sitting next to one denies it to everyone, yourself included.
- Body size barely churns: growers gain about 10–14 cells a game (GROW) and shed 5–9 to decay, with only 1–2 swings between gaining and losing.
- What flickers is oozing back and forth. Of all the cells an oozer vacates, 35–60% are refilled within 20 ticks: amoeba-g 188 of 404, m68-26220 316 of 524. Its loop pops directions that alternate, so the same tip moves off and back. Very few of these happen next to a resource spot (1–13 a game), so it isn't camping. Much of the "oozes per game" count is this wasted motion. Only whole-body room entries, which are in the fitness, mean real travel.

### Viewer: fewer choices, no tick limit (user request)

- **The picker** now offers only the curated evolved warriors in `warriors/evolved/manifest.json`. That's five, the winners of the recent tournaments: morph4-twitch, morph4-amoeba, amoeba-g, morph4-morph and morph2-still.
  - The hand-made warriors and the older evolved ones still load by name from `?w=`.
  - The evolvers no longer append their showcases to the manifest. A warrior goes in by hand once it wins a tournament.
- **The default match** is morph4-twitch vs amoeba-g.
- **No tick limit in the viewer:** a match runs until one lineage is left. `?ticks=N` brings back the body-size judgement at tick N. `explorer.runUntilOver()` still stops at 20000 ticks by default so it can't hang.
- **The viewer is served for the LAN** at `http://lilg:8765/`.

### Size decays to 0, slower when small (user request); Copy link button

**Decay.** The user suggested letting size decay all the way to 0, with smaller bodies decaying more slowly. Max size had stopped at a floor of 8, so a warrior that stopped feeding lived forever at 8 cells, and an endless viewer match could never end that way.

- **The rule:** max size now loses `sizeDecay × √(max size / startSize)` per tick. That's 0.004 at the starting 40, 0.0018 at 8 and 0.0006 at 1. When max size drops below 1 the warrior starves.
- **Why √:** proportional decay (exponential) would never reach 0, and a flat rate isn't "slower when small". With √ the body shrinks fast while big, slowly while small, and still reaches 0 in finite time. With no food it goes 40→8 in about 11000 ticks (the old flat rate took 8000), then 8→starved in about 6000 more, about 17000 ticks in all.
- **Inside the 5000-tick GA horizon** little changes: 40 falls to about 22, where the old rule gave 20.
- **The size floor is gone:**
  - The tick-cap rule now just sums a lineage's cells, then its max size. The "above the floor, plus one floor" accounting only existed because every member kept a free floor.
  - DIVIDE now needs max size ≥ 2× its cells and ≥ `divideMin` (16, the old 2× floor).
- **Long solo probe** (30000 ticks, 10 boards), survivors at the end:

  | Warrior | Survived | Pickups per game |
  |---|---|---|
  | morph4-twitch | 1/10 | 4.8 |
  | morph4-amoeba | 0/10 | 1.8 |
  | amoeba-g | 0/10 | 3.4 |
  | morph4-morph | 1/10 | 4.4 |
  | morph2-still | 3/10 | 15 |

  Over a long match only steady feeders last. The travellers explore but eat about one size pickup per 6000 ticks, which isn't enough. Food density and pickup value are now real knobs for how long matches run.
- Golden re-recorded (1991 matches), canary 69 cases.
- morph5, already running, keeps the old floor rules to the end: its workers loaded the sim at start. Its results get tested under the new rules in the tournament.

**Copy link** (viewer). Copies `andnow match <url>` plus a status line (tick, who's alive, cells). The URL has the warriors, seed, any other settings (e.g. petri) and `t=<tick>`, so opening it replays the deterministic match to that tick and pauses there. Over the LAN there's no secure context, so `navigator.clipboard` is missing; it falls back to `execCommand('copy')`, then to a prompt. Links replay under the current rules, so a rule change can make an old link play out differently. Also `explorer.share()`.

### Fitness bugs stomped (morph5 stopped at gen 220 → runs/morph5-roombug; morph6)

The user asked to stomp out fitness bugs. At gen 211, morph5's top five never moved, yet scored "whole body into another room" on 3/20 solo boards (and 36–64% of archive games). Every warrior that stayed home showed the same 3/20. Audit of every stat the score uses:

1. **The start room merged with its mirror (the bug behind it).** On boards with one row of rooms, the start room's position clamp let it reach the edge of its grid cell, which there is the mirror axis. The start room and its mirror image became one hall twice as tall, a "start exit" as wide as the room.
   - A block-shaped warrior SHIFTed down into the other half: that's left home plus entered another room, with no corridor and no reshaping. It also fed from that half: those warriors' pickups fall to 0 with the fix.
   - Fix: keep a wall between the start room and its cell's far edge.
   - New guard: the generator measures the widest opening around the start room (`widestExit`) and re-rolls any board where it's over 2, so no future cause can slip through. 3000 boards checked, widest 2.
2. **DIVIDE copied through walls.** A child only needed free target cells, so it could be born in the next room over. That gave room credit without travel, and skipped corridors entirely.
   - Fix: the straight line from each cell to its copy must be open floor.
   - A child also isn't credited for the room it's born in (it starts with that room in `roomsSeen`).
3. **Combat credit on kin.** Bomb hits, poison writes and kills counted against a warrior's own lineage, so dividing and bombing your children could earn up to +3 a game. Nothing in morph5's archive did it (0/66 scored combat alone), but it was open.
   - Fix: these stats count rival lineages only.
   - Kill *pay* still applies to kin, since petri-dish relatives are rivals.
4. **Merged axis halls counted twice.** A non-start room stretched to an axis merges with its mirror, but `rooms` listed both halves, so wandering inside one hall counted as two rooms, the full room bonus. Fix: such a hall is listed once.

Checked and fine:
- **Pickups:** debris doesn't count, and spawns need 120 untouched ticks.
- **Survival:** any member alive counts, which is a fair reward for dividing.
- **Draws:** fine.
- **Tick-cap:** sums cells.

Re-probe (20 boards):

| Warrior | Left home (before → after) | Other room (before → after) | Pickups (before → after) |
|---|---|---|---|
| morph5's top five | 3 → 0 | 3 → 0 | 0.5–0.9 → 0 |
| m163-62881 (oozing bomber) | 19 | 17 | 2.4 |
| amoeba-g | 17 | 9 | |
| crawler | 18 | 18 | |

The travellers keep their credit; the "after" columns are blank where the value didn't change.

Golden re-recorded, canary 69 cases. morph5 ranked with the bug, so it was stopped at gen 220 (kept as runs/morph5-roombug). morph6 starts from that archive's warriors, scored fresh under the fixed rules and decay-to-0, with the five viewer warriors and crawler as benchmarks.

## Session 1, part 10: the petri dish becomes a toxin-gradient plate (Tierra × MEGA-plate)

The user asked why things would reproduce in Tierra (they don't need a reason: whatever copies itself is what persists), then: build a petri dish in that spirit, and make it the focus after morph6. They remembered the MEGA-plate experiment (Harvard, 2016): bacteria on a huge plate with bands of rising antibiotic, stalling at each band until a resistant mutant breaks through and floods it. (The real plate went edge → center; ours goes center → rim, as they remembered it.) The old room-board dish is replaced outright.

**Rules** (`src/sim/dish.ts`, used by `dist/petri.mjs` and the viewer's `?petri=1`):
- **No score, no reaper.** Only birth (DIVIDE), starvation (max size decays to 0), old age (lifespan 50–150% of 6000), and a cap on how many are alive at once (300; DIVIDE fails at the cap), which keeps it fast.
- **The plate** (`makePlate`): round, 120 across, open.
  - Rings of toxin, levels 0–4. The clean middle is two bands wide: with a one-band middle, 4 of 6 dishes died out before getting started.
  - Food spots everywhere, about one per 5×5 cells, 1 in 5 of them speed.
- **Toxin:** each tick, a cell on a level above its warrior's armor dies with chance 0.001 × 10^(levels over − 1). Losing the IP cell kills.
  - The 10× steps are the MEGA-plate's.
  - A linear rate either killed everything (0.003) or let unarmored life reach the rim (0.001).
- **Armor is genetic:** a new glyph `K`, a no-op. A warrior with n K cells lives n levels deeper. It costs a body cell (more max size per division, more food).
- **Tierra-style copy errors:** substitution (2% per cell), plus insertion (2%: a fat cell stuck on, which later substitutions can turn into K) and deletion (2%). So genome size can evolve, which climbing past level 1 needs.
- **Founder:** the Amoeba (`C6S$TMD`) plus two spare fat cells.
- **Engine changes:** a living list (a dish has far more dead than alive), Int32 owners (more than 32k births), a per-lineage birth counter, and `maxWarriors` counting the living.

**First results** (50k ticks, 8 seeds): 7 of 8 thrive, and 4 reached the rim. The staircase shows clearly. Seed 1 (the first version):

| Tick | What happened |
|---|---|
| 10000 | Stuck at ring 1; first 1K mutants |
| 20000 | 1K swept (95/106); front at ring 2 |
| 30000 | 2K swept (133/189); front at ring 3 |
| 35000 | First 3K |
| 40000 | Life at the rim |

Seed 6 at 50k: armor 3K:214, 2K:61, and the first 4K.

**Evolved genome** (seed 6, t40k): `CK.$TMD`, 50 of 176. The founder's `6S` (scan for food) became `K.`: armor, and food-seeking dropped. `T` now gets 0,0 and walks randomly, the same convergence to random walking the old dish showed.

**Viewer:**
- Toxin rings are tinted.
- Warriors are colored by armor (blue 0K → green → yellow → orange → red), so a resistant strain spreading out shows as a color wave.
- The panel counts warriors by level and by armor.
- The plate is scaled to the screen; the frame loop gets a 40 ms sim budget.
- Viewer and headless match tick for tick (seed 6, t40000: 176 alive, 4748 born).

Golden re-recorded (glyph table 56), canary 69 cases.

### Ripening food and bigger rings (user: "no sustained greens" by 76k; give breakthroughs a food advantage)

What was missing next to the MEGA-plate: there, bacteria deplete the nutrients where they live, so a fresh band is a feast. Ours regrew every food spot in 40 ticks, so new territory offered nothing.

- **Ripening food:** an uneaten size pickup grows by one pickup's worth every 300 ticks, up to 5× (`foodRipen`, `foodRipeMax`; off in matches). Crowded ground stays at 1×; untouched rings fill with 5× food, so the first warrior through can divide at once. The viewer draws riper food bigger.
- **Bigger plate:** 120 → 160 across, cap 300 → 500.
- **Results** (80k ticks, 8 seeds): all 8 thrive and every one steps through the armor levels, each sweep then holding.

  | Seed | Ticks | What happened |
  |---|---|---|
  | 7 | 20k → 30k | 0K only, then 1K sweeps (209/294) |
  | 7 | 50k–80k | 2K sweeps and holds (420/500) |
  | 4 | by 20k | 3K is the majority |
  | 6 | 60k | 4K is the majority (291/500) |
  | 6 | 80k | 4K at 403/500 |

- **Caveat:** the population reaches the 500 cap by about 20–40k. After that a birth needs a death somewhere, which may blunt the breakthrough "explosion" at later rings.

Golden replays unaffected: ripening is off in matches.

### No population cap; offense doesn't appear (yet)

The user removed the cap: are offense and defense worth it on a saturated plate? 8 seeds × 100k ticks, uncapped:
- **Population** levels off at about 800–990, set by food and space. Most dishes end on 3K; seed 3 has 4K in front (363/990). 100k ticks takes 5–8 min headless.
- **Offense never takes hold.** Only 0–14 of ~800 living warriors carry `B` at any time, and it never spreads. There are a few thousand bomb hits per dish over 100k ticks (mostly mutants firing at random) and almost no poison writes. `world.attacks` counts all hits, kin included; the per-warrior stats count rivals only, so everything would read 0 in a dish.
- **Why, probably:**
  - Aiming is a big jump from a random walker: `B` needs a dx dy on the stack.
  - A kill pays only 25% of a small victim's max size.
  - Nothing defends, so there's no arms race to start.

### Farm by default for everything that's many independent games (user request)

- **What happened:** morph6 had fallen back to local-only. A single failed request while the machine was loaded turned the farm off for the rest of that call.
- **Fix in `runHybrid`:** retry with backoff, and only give up after 6 failures in a row. It also takes a `leaseMs`, so a long item (a dish) isn't re-queued after the default 60 s.
- **One farm task, `andnow`** (`src/work.ts`), runs any unit of work: GA match batches, a whole match (tournaments, FFAs), a solo probe game, or a whole dish. Each item carries its settings and runs from the default CONFIG.
- **Every tool that runs many independent games now farms by default** (`http://localhost:7700`; `--farm off` to skip): map-elites, evolve, `headless --tournament` / `--ffa`, probe, and the new **`dist/dishes.mjs`** sweep (one dish per seed).
- **Still local:** a single `petri.mjs` dish (sequential) and the golden check.
- **Verified:**
  - The probe gives identical numbers via the runner.
  - A 16-seed dish sweep ran 8 dishes locally and 8 on the farm in 190 s, with seeds matching the earlier local runs.
  - Golden replays are unchanged.
- **Potluck page:** a "whole farm" total row (threads, items done, items per minute).

### Are they growing? No. Plus: bombs aim themselves; farm page shows the work

- **Body size in dishes** (8 seeds × 80k):
  - Bodies average about 6 cells, below the 9-cell founder. GROW is essentially unused (0.00–0.08 per warrior).
  - The winning genome in most dishes is `CKKKTMD`: the food-seeking code `6S$` mutated into armor, and the two spare fat cells were dropped.
  - Small wins the copying race, since DIVIDE needs max size ≥ 2× cells. One exception: seed 3 stacked armor on top (`KK` above `CKDKTM`, 8 cells).
  - The user: not to be addressed directly for now.
- **BOMB with an empty stack (user's rule)** hits the visible foreign cell nearest the IP, within range. One mutation to `B` is now a working weapon. Golden re-recorded.
- **Farm page:**
  - Jobs carry a label: the tool and run, plus the kind of work, e.g. "dish sweep, seeds 1-8: petri dishes".
  - The queue line shows labels, and each device has a "working on" column.
  - The server was restarted to load this.

### Kin recognition (user picked it)

The empty-stack BOMB skips cells holding a glyph the bomber's own body has. A near-copy is immune, a stranger is hit where it differs, and a mimic carrying the bomber's glyphs is spared.

16 seeds × 80k (11 dishes run locally, 5 on the farm, 613 s):
- **Bombers still mostly a minority:** 2–26 B carriers out of ~700 in most dishes. Bomb hits fell from 10–19k to 3–11k per dish, so less cannibalism.
- **First sign of spread in seed 7:** B carriers went 3 → 46 between 60k and 80k, and the population fell 708 → 570.
- **3 dishes went extinct early** (seeds 10–12, by tick 9.5k–21k), where no early dish had died before. A likely way: a mutant whose `B` replaced its `D` has no `D` of its own, so it hits exactly the `D` cells of its clone siblings. One mutant can sterilize a young population.
- **Seed 9** went 337 → 154 alive between 40k and 80k, with bombers present.

### Does armor past 4 help? (two dishes to 300k, every death after 150k logged)

The rim is toxin level 4, so 4 K makes a warrior immune everywhere. Among warriors that reached the rim, the 3-armor ones lived 833–851 ticks on average and 94% died of the toxin. The 4-armor ones lived about 5,700 ticks and 92–94% died of old age (the lifespan is 3–9k). A 5th K therefore does nothing against the toxin directly. It's a spare: each copy has a 2% error chance per glyph, so a 4K parent has roughly an 8% chance per child of making a 3K child that dies at the rim, while a 5K parent needs two errors. A spare K also covers a K lost to a bomb or to shedding. Neither dish reached 4K in numbers or grew a T shape by 300k; the viewer dish the user watched at 421k has both. Hypothesis for the T (a row plus one cell under it): the IP only walks its own row, so the cell underneath is never executed. A K there is armor that costs no tick per loop, unlike the in-line Ks (CKKKTMD spends 3 of every 7 ticks on no-ops). The founder's two spare cells sat there for exactly this reason. Not yet confirmed.

Viewer: the far right of the speed slider runs the sim flat out and redraws about 4 times a second.

## Safari (the user is out for the day: "go wide and long, find interesting types of things")

New tools:
- **`dist/safari.mjs <round> <variants.json>`** runs many dishes across variants (founders plus dish settings) on threads plus the farm. It saves each dish as it finishes to `runs/safari/<round>/` and skips finished ones on a re-run.
- **`dist/look.mjs <out> --seed --at t1,t2`** writes a PNG of the plate (a colour per genome) and a census. For each top genome, the census marks which cells the IP actually ran (`*`) and which it never ran (`·`).
- **DishSnapshot** now carries the top 12 genomes, the top 12 body outlines, the distinct-genome count, glyph carriers, and per-warrior acts.
- **Potluck `runHybrid`** gained `onResult` (fires as each item finishes) and `depth` (items queued per farm thread; dishes use 1).
- **`warriors/amoeba-roomy.warrior`**: the founder plus two rows of fat cells. The first version put a fat row on top, where the IP starts, so it ran no-ops forever and never divided.

**Find: off-path storage (the T or hat).** Seed 4's winner is `KCKTMD` with a `K` on top. The census confirms the IP never runs the top K. It's armor that costs no tick, and the in-line K count fell from 3 to 2. The winners also dropped the founder's `6S$` food scan. With an empty stack, T heads in a random direction, so they're random walkers.

**Find: 3 armor holds the rim because no working 4-armor exists.** Seed 4, 36,579 lives between 200k and 270k:
- Rim 3-armors live 279 ticks and leave 0.96 children each, so the rim is a sink refilled from band 3, where 3-armors leave 1.46 children.
- The 19 rim 4-armors live 3,824 ticks, eat 7× more, and leave 0.05 children. Every one is a broken T: `KCKTKD`, `KCKKMD`, `KCKTMK`. The 4th K overwrote M, T or D.
- A working 4K needs an insertion and then a K mutation of the new cell. That's two rare events, plus a bigger division threshold.

**Find: single-cell turrets and the xenophobe crash.** Small, young dishes (cold-mutation s1, two-founders s1, the 3 early extinctions in the kin sweep) die to tiny warriors such as `B`, `BSF` and `BSFTM`. A body that sheds down to a lone B core can't eat, but bombs every tick. Kin recognition makes a glyph-poor body treat almost every cell as foreign, its own clones included.

**Find: competition versus colonization (divide-before-move).** `D` before `M` won in 4 of 19 round-1 dishes, and 3 of those were stalled fronts (fronts that never reach the outer bands). Controlled test, 250k ticks, 4 seeds each: founders `CKKTMD` (move then divide) and `CKKDTM` (divide then move).
- Solo, both reach the rim. Move-first gets there sooner: 20+ on the rim by tick 5k, 10k, 35k and 40k, versus 5k, 55k, 70k and 225k.
- Head to head, divide-first wins all 4 dishes. In 2 of them the plate never reaches the rim, so it stays 2-armor and stalled.

Divide-first is the better competitor in the crowd and the worse colonist, and once it beats the colonist nobody pushes out. Mechanism not pinned down yet. One candidate: a child starts right after the D, so a divide-first child moves away from its parent at once, while a move-first child first collects and runs its Ks.

Gallery so far (pictures in runs/look/):
- off-path armor: seed 4's T, the arch (roomy-hot s1, `CKK TMD` over `K?K`, whose middle slot drifts freely), the keel (roomy s1), the table (`C TMD` over `KKK`);
- the pseudogene `6` (two-founders s2);
- the graveyard ring and gene-surgery bombers (two-founders s1);
- the stalled front (roomy s2).

**Round 2** (600k ticks): ring founder, a race of three body plans, steep gradient, roomy on a wide plate, no old age.

**Find: the MEGA-plate staircase, cleanly (ring s1).** The population sat near 100–230 for 400k ticks.
- 100k: `>C6!eTv` became `>C6!KTv` (1 armor); population 100 → 217, band 1 opens.
- 410k: `>C9!KT^` became `>C-KKT^` (2 armor); 200 → 350, band 2.
- 490k: became `>CKKKT^` (3 armor); 350 → 580, bands 3–4.

Each step is one point mutation of a code cell that had drifted into junk. The ring deleted its three spare no-ops early (`^DM   <`, a shorter loop pays), so it had no spare parts and waited a long time for junk to appear.

**Find: an in-line silent slot via the quote glyph (ring-gentle s1).** `'` pushes the next cell's code and skips it, so `>C'@$Tv` carries a DIE glyph that never runs. The skipped slot drifted `@ → o → r → W` and became K at the 230k breakout (`>CKK$Tv`, 2 armor in one jump). It's off-path storage reached through the code row instead of the body shape.

**Ring hot s2:** the ring dissolved into arch forms (`CD KTM` over `K7KK`). **Roomy wide s2:** an arch plus keel, three rows (`CK KTMD` / ` KKK` / `  K`), 6 armor. **No toxin (round 1):** the founder `C6S$TMD` never changes (stasis), while the population booms and busts (850–1,500), with 46–50k bomb deaths per dish.

**Find: predator–prey cycles (no toxin, seeds 1–2, 200k ticks, sampled every 500).** Classes: predators (have B, no C), armed grazers (B and C), grazers (C, no B).
- Predators are scarce, averaging 18–21 alive (plus 11–13 armed grazers) out of ~1,200.
- Both series oscillate. Their autocorrelation dips at about 8k ticks and peaks again at about 15–16k ticks, so the period is roughly 15k ticks.
- A predator peak comes before a grazer trough. The correlation of predators now with grazers 2–3k ticks later is −0.75 and −0.84; at zero lag it is only −0.52 and −0.65.
- A grazer peak comes before a predator rise. The correlation of grazers now with predators 6k ticks later is +0.23 and +0.26: weak but positive.

That is the Lotka–Volterra signature: predators lead prey down, and prey lead predators up a quarter-cycle later. With toxin on, the gradient pins everyone to their band and the cycle never shows. The C-less predators are `BTMD`, `B$TM` and `B$TMD`: bodies that dropped their collector.

**Field guide published** (private artifact: https://claude.ai/artifact/KCWB6oErfVfyUf8FWH2qhB). It ranks seven types:
1. The unread genome (off-path storage). This takes the prize.
2. Predator–prey cycles.
3. The staircase (punctuated equilibrium).
4. The rim sink.
5. Competition versus colonization.
6. The xenophobe and the turret.
7. Neutral filler and self-measured constants.

New from round 4 (no toxin):
- `CMsDT` (hot mutation s2) dropped the food scan. `s` pushes the body's cell count (5), and `D` pops it as the divide direction, so body size is the gene for where children go.
- The ring evolved stack-neutral filler, `> C:$Tv` (dup then drop). Its row has a hole that the IP skips at no cost.
- Small and scarce no-toxin plates went extinct to turret-like `B$TM` and `BTM` remnants.

**Round 5** (400k ticks: deep plates, fat and lean copying, a population cap, quick life, fast regrowth).

**Find: the armor ceiling (deep plates, 9 bands, so the rim needs 8 armor).** Armor tops out at 3–4 in all 4 deep dishes. Bands 5–8 stay all but empty for 400k ticks: deep s1 holds 41/3/0/0 in bands 5–8, and at most 1–4 warriors per dish have 5 armor. It's the rim sink again, one level up. Each extra K needs an insertion plus a mutation, plus a body shape that keeps it off the code row. Even the gentle gradient (step 3) only sends strays into bands 7–8. Round 6 runs deep plates to 1.5M ticks to see whether the ceiling breaks.

**Find: the shrinking replicator (no toxin).** With nothing to armor against, bodies shrink toward the minimal walker-divider `CTMD` (collect, toward, move, divide). In nt-fat s2, even an insertion rate of 0.08 can't keep them big: insertions survive only as off-path tails (`CTMD/ !`, `CTMD/ _`). nt-hot s1 goes the same way (TM, TMD, CTMD by 300k). This is Spiegelman's monster: when only replication speed counts, the genome sheds everything else. Other no-toxin forms compute their divide direction with filler, such as `C=!DTM` and `CsSDTM`.

**Hitchhiker:** in fat s2, 353 carriers hold a DIE glyph `@` hanging off-path below a K (`CKKKTMD/   K/   @`). It's harmless as long as it never runs.

Population cap (crowded) and quick life changed little: the same `CKKKTMD`, plus hats.

**Round 6: the armor ceiling breaks (deep plates, 9 bands, 1.5M ticks).** It breaks in both seeds, and once it breaks it cascades.
- **s1:** stuck at 4 armor for about 900k ticks. Then it climbs to 5 armor (1.01M), 7 (1.11M) and 8 (1.21M). At 1.5M, 345 warriors have 8 armor, 161 live on the rim, and the population is 1,337 (it was about 650 during the stall).
- **s2:** 3 → 4 armor at about 500k, 6 by 710k, 7 by 1.01M and 8 by 1.31M. At 1.5M, 461 warriors have 8 armor, 224 live on the rim, and the population is 1,535.

Nearly all the new armor is off the code row. s1's winner is `     K/  CKKKTMD/KKK   K` (3 in-line K and 5 off-path). s2's winner is `KK/CKTMD/KKKKK`: one in-line K and seven off-path, a 5-cell program wrapped in armor.

Why a long stall followed by a fast cascade: the hard step is growing the first off-path shelf, a row that needs an insertion in the right place plus a K mutation. Once a shelf exists, each insertion on it is one more K, costs no tick, and can't break the program, so climbing from 5 to 8 took 200–300k ticks against 500–900k for the first step. The rim sink and the ceiling were waiting times, not limits.

**Round 6: both no-toxin dishes went extinct after more than 1M ticks (evolutionary suicide).** The founder `C6S$TMD` stayed on top for about 700k ticks. Then both dishes switched to divide-before-move: `C6SDTM` in s1, and `CTDTM` / `C6DTM` in s2. After that, the boom–bust swings grew until a trough hit zero.
- **s1:** collectors faded. `SDTM`, which has no C, took the lead, and C carriers fell 892 → 240 → 327 → 6 of 536 (1.14M → 1.18M). By 1,187,443 everyone was dead.
- **s2:** the swings went 538 → 1,231 → 625 → 1,387 → 1,059 → 18 (1.41M → 1.46M). In the last 10k ticks, 880 died by bomb, 730 of old age and 150 starved. The bombers were glyph-poor (`BD`, `BDTM`), so kin recognition treats nearly everyone as foreign. That's the xenophobe crash again, this time in a crowded, low-diversity population.

With toxin on, no dish has died past 100k ticks (the latest extinction was slow-regrow s1 at 86k). Without the gradient to sort the plate into bands, the dish has no refuge, and selection for faster breeding (divide-first, dropping C) eventually breaks it.

## Island survival (the user: "a bigger pivot... entities dive for food; water pressure (K), mines, big strong things in the deep")

A side view (`?island=1`, or `--island 1` in the runners). The board is `size` wide and half as tall. From the top:
- Sky.
- Three islands rising out of the sea. The middle one is home.
- Water down to an uneven seabed.
- Rock below.

Two evolving realms:
- **Seals** (islanders, realm 0). They start on the home island and eat only vegetation. Pressure rises with depth on the same rule as the petri toxin, and K resists it: the top two slices are safe, then bands 1…4. Kelp gets thicker with depth, which pays them to dive.
- **Sharks** (sea creatures, realm 1, from a warrior file with `realm: sea`). They start in the deep middle and eat only dead cells. Their pressure is the mirror image: they need the deep, need K to come up, and die out of the water. They starve at a quarter of the usual rate (`hunger`, the user's idea: sharks can wait). Each dead cell is worth 2 max size (`seafeed`).

Mines are fixed cells in the middle band. Every 30 ticks each one blows up the nearest living cell within 5, from either realm.

Dead cells sink one row every 6 ticks, even through kelp, so seals that die in the shallows feed the deep ("marine snow"). A dead cell that can't sink rots away (0.001 per tick).

Rules settled while balancing:
- **Sharks eat dead cells by swimming into them and trample kelp.** At first a dead cell blocked a shark like a wall, so a shark heading for food stopped at the first dead cell in its way. Big bodies also wedged against kelp they couldn't eat.
- **In island mode, an empty-stack bomb targets only the other realm.** Kin recognition made every mutant look foreign. Sharks born next to each other bombed each other out (19 of the first sharks' deaths were shark kills), and a seal bomb mutant sterilized the young island. Now sharks hunt seals, seals can evolve to fight sharks, and mines hit everyone.
- **The shark founder is a scavenger first** (`C3S$TMBD` over a fat row): head for the nearest dead cell, bomb whatever strays near. The first shark scanned for the nearest warrior, so sharks locked onto each other and jammed.
- **Founders of one realm start side by side** (`w=amoeba,shark,shark,shark`).

**First balance:** seals and sharks coexist through 40k ticks in both seeds tried, with 150–210 seals and 50–150 sharks rising and falling. They zone cleanly: seals in bands 0–1, sharks in bands 2–4, the mines between.

**Viewer:** one pixel per cell, scaled up crisp. Sky gradient, sand and grass islands, water darkening with depth plus faint pressure bands, kelp greener as it ripens. Seals are cream, warming toward pink with armor. Sharks are red, warming toward yellow and green with armor. Mines are ringed and flash when they fire.

### Island survival, round 2 (rules from the user as they watched)

**Changes the user asked for:**
- **Mines removed.** They weren't doing anything.
- **Sparse kelp in the shallows, rich kelp in the deep.**
- **A shark that kills a seal eats it whole:** all its cells' worth, with no corpse left.
- **Sharks are never hurt anywhere,** and they leave no corpse.
- **Sharks never bite or eat sharks.**
- **Sharks can't go into the top 40% of the water.** They're blocked, not hurt, and a dashed line marks it in the viewer. Seals can haul out on the islands, where sharks can't bite.
- **A bigger sea:** 320 wide by default.
- **Hunger:** "about 10 meals a lifetime." An unfed seal with max size 20 lasts about 600 ticks (`starve`), so a kelp is now a real meal: 15 per bite, times ripeness (`kelp`).
  - Sharks live 10× as long as seals (`sharklife`) and starve 10× slower (`sharkstarve` 6000), so they also need about 10 meals a life. A kill is worth 3 per seal cell (`seafeed`).
- **The opening is a "peaceful archipelago the sharks discover."**
  - 60 seals start spread through the calm water (`seals`).
  - A reef walls off a bay at the left edge of the deep. At `arrive` (default 20k), weather opens a channel and two sharks swim in.

**Changes needed to make that work:**
- **Pressure starts at 50% depth (`calm`) instead of 33%.** That leaves a 40–50% overlap where seals feed on richer kelp within sharks' reach.
- **Sharks can't see into the shallows,** and a shark's prey scan never finds sharks. Before this, the scan locked onto unreachable seals above the line, and sharks starved pressed against it.
- **The shark founder is one row,** a hunter: `C2S$TMB3S$TMD`. The two-row body needed a reserve of 52 to divide.
- **On the island, dividing needs 3× the body size in reserve, and founders start full.** With fast hunger, two halves at exactly body size shed cells within a couple of hundred ticks. The early sharks rotted into fragments like `MB3` and `B3`.
- **Shark bite reach is 2.** A shark at 48 or more is full and doesn't bite (satiation).

**Balance:** 4 seeds to 40k ticks (160 wide, arrival at 3k). All coexist: seals 90–140, sharks 50–95, no crash. Every version before this crashed, because a predator that can reach all of its prey's habitat eats the prey out. A refuge (the shallows, the land) plus long-lived, slow-starving sharks steadied it.

**Potluck:**
- A thread that joined while the farm's share was all leased out was never asked to verify, so it never got work. Fixed in the server.
- A subagent redid the farm page for long items: per-thread clocks, job progress, and estimated times.

### Pace (the user's idea: speed and lifespan should be related, and the code should set the speed)

On the island, each body has a pace, worked out from what it's made of:

**pace = (1 + M cells) ÷ (1 + mass ÷ 11)**

Mass is the cell count, with armor (K) and fat (`.`) counting double. The seal founder works out to exactly 1.
- **Pace sets three things:** speed (2 × pace instructions per tick), hunger (burn rate × pace) and aging (biological age advances by pace each tick). Every body therefore gets about the same moves and meals per lifetime, fast or slow.
- **Pace follows the body as it changes.** It's recomputed every tick, so a bitten shark gets lighter and quicker, and a seal that grows armor slows down and lives longer.
- **Speed pickups are gone from the island.** Speed now comes from the body.
- **Sharks are big and slow by design:** a code row over a row of fat, pace about 0.66. They keep their 10× lifespan and hunger as a different kind of animal. Their size cap is 128 (`sharkCap`) so a 26-cell body can still breed at 3×, and satiation is now 75% of that cap.

The plan is to start with counts. A "mask" version, where only cells the program runs set the pace, is for later. It would make off-path armor weightless.

**First check:** 4 seeds to 40k ticks (160 wide, sharks at 3k). All coexist: seals 120–180, sharks 45–100.

**Seen by the user, in both the petri dish and the island: the rake.** Some lineages grow a long vertical column of cells and use it to sweep up food. COLLECT takes everything touching any cell of the body, so a tall column moving sideways clears a whole band of rows each step, like a trawl net. A column off the code row also costs nothing to run (the unread-genome trick again).

None of the saved dishes have one among their top-12 genomes (the tallest are 4-row armor keels such as `CKTMD/KK/K`), so rakes are probably rare individuals. My guess is they're built by GROW, which adds fat at the end of the body in the IP's direction, so repeated G pointing down makes a column, or by stacked copy insertions. I'm waiting on a share link to dissect one.

Under pace, fat counts double for mass, so a rake is now slow: more water swept per step, fewer steps. Worth watching whether rakes survive that.

**Kelp ripens into a feast, and sharks wait longer (the user).** Ripening was already on, but it barely mattered: a kelp was worth 15 fresh and the reserve cap is 64. On the island it's now worth 8 fresh and ripens +1× every 250 ticks up to 8×, so untouched kelp grows into a full reserve (64) over about 1,750 ticks. Grazed shallows offer snacks, while untouched deep kelp is a jackpot. The viewer draws kelp dark green when fresh, golden when ripe, with a frond above it. Sharks now arrive at 60k, giving seals time to dive. Balance check (4 seeds, 160 wide, sharks at 3k, 30k ticks): about 100 seals and 50–75 sharks, stable in all four.

**The rake, dissected (the user's sighting: default island, seed 2, about 40k; replayed with the current rules, one turned up at t2000).** The genome is `C6SGTMD` with a column of 15 fat cells under the `G`. It's one point mutation of the founder, `$` → `G`.
- The founder's `$` drops the scan's "found" flag before T steers on dx, dy.
- GROW pops one number too, so it drops the same flag and the program runs exactly as before.
- But G uses that number as a direction: 1 grows down, 0 grows right. Whenever food is in sight, a fat cell grows downward from the G, and the column lengthens every loop until the body reaches its max size.
- The column sweeps food into COLLECT along its whole length.

So a "discard" instruction was replaced by one that discards *and* builds, with growth gated on food being near. Under pace, each fat cell counts double for mass, so rakes are now slow. The same replay also had a fully vertical warrior, `$/A/C/S/6/T/M`, with its program stacked top to bottom.

**The user's cross-shaped seal (island seed 1, t18889)** is an ooze sculpture: `AS$` / `6D` / ` C` / ` T`, a vertical spine (A, D, C, T) with arms. It carries `A` (OOZE), which moves the body one cell at a time and rearranges the program as it goes. The other odd seal alive then, an upside-down T (`D` / `$` / `MTCAS`), carries `A` too.

### A deeper, rockier sea (the user: "deepen the ocean, same number of depth bands, more room for armored seals to eat... bigger in all dimensions, with features that block line of sight, like mountains and caves, so sharks have to search and separate groups can form")

The user watched armored (yellow) seals bloom and then starve. Unarmored seals dip into band 1 and eat its food, the same problem the petri dish had before its bands were widened.
- **Depth:** the sea is now 0.75× its width deep (`depth`), was 0.5×. The 5 pressure bands stay, so each band is much thicker and a dip only reaches its top.
- **Size:** 360 wide by default, so 360×270, about 2× the old area and about half the speed. One island every ~100 columns (5 at 360). The surface sits at a fixed row 14.
- **Rock:** cellular automata on a coarse 4×4 grid, so the features are big. Seeding is 37% plus 13% × depth, smoothed 4 times (rock at 5+ rock neighbours, open water at 3 or fewer). There's none above the shark line or in the sharks' bay. Getting the density right took three tries:
  - fine-grained at 25–55% was a sponge with no open water;
  - coarse at 30–50% with a weak erosion rule went solid at the bottom;
  - coarse at 26–42% left only scattered boulders.

  Where it ended up: caves, chambers, overhangs and outcrops with open water between.
- **Sealed-off water:** any water not reachable from the surface is filled in.
- **Kelp:** grows along every rock floor as well as in the open water.

**Banding check (the user: yellow seals have a narrow band, white seals operate over 60% of the water).** Confirmed:
- Pressure only started at 50% depth. It had been moved there for shark overlap.
- Band 1 cost a white seal a 0.1% chance per cell per tick. Its core cell lasted about 1,000 ticks there, longer than its 600-tick starvation clock, so whites effectively owned everything down to about 62%.
- Yellows (1 armor) were left the narrow slice of band 1 that whites hadn't already grazed.

Fixed:
- Pressure starts at 35% (`calm`), just above the 40% shark line. Measured on the 360 board, the bands now fall at 0–35, 35–51, 52–67, 68–83 and 84–99%.
- On the island, pressure is 5× harsher (`toxin` 0.005; still ×10 per band past your armor): about 200 ticks to lose the core one band too deep. A dip is fine; living there isn't.

Balance (200 wide, sharks at 3k, 30k ticks, 4 seeds): 160–230 seals, 70–95 sharks, stable.

**Armor takes three bites (the user).** Until now, K cells only resisted pressure: a bite destroyed a K cell like any other, costing that cell and a point of armor. On the island, a bite or bomb that lands on a K cell now dents the body's armor instead, and every third dent breaks one K cell (`armorBites` 3). The counter is kept per body rather than per cell, so it doesn't have to follow cells around as they move and rearrange; for a body with one or two K's it comes to the same thing. It applies to everyone, sharks included. Pressure still crushes armor directly. Heavy, deep seals become tanky: slow (K is double mass under pace), but hard to eat.

**Smaller safe zone (the user).** Sharks were walling up at the top of their zone, the 40% line. White seals dipping into band 1 (from 35%) crossed through the top of shark territory, so a shark parked at the line got a steady trickle of food, and the large white population (top 35%) kept that trickle going. `calm` is now 25%. The bands fall at 0–25, 25–44, 44–62, 63–81 and 81–99%. Whites live in the top quarter and mostly dip above the shark line. Yellows (1 armor) own band 1, overlapping sharks only in its bottom 4%, and sharks mostly meet armored seals. That also gives three-bite armor something to do. I didn't go to 20%: band 1 would then sit entirely above the shark line, a perfect refuge for yellows. Balance (200 wide, sharks at 3k, 30k ticks, 4 seeds): seals 104–201, sharks 51–90, stable.

## Next mode: The Climb (designed with the user, to be built after the island batch is analysed)

A fixed-width world, infinite up and down. Food and step height both grow 10× per step out; depth needs armor and height needs insulation. Traits come from a body chemistry: a base table plus modifier glyphs (flip, double, mask) that change how neighbouring cells count, so evolution can rewire what its own cells mean. To start: designed creatures (a climber, a diver, a hunter). Design note: docs/climb.md.

### Island batch isl4: analysis (calm 25%, three-bite armor, pace; 360×270, sharks at 60k; stopped at 10 of 20 dishes, 150k ticks each)

Five dishes with sharks (seeds 3, 4, 6, 7, 8) and five without (seeds 6–10). Seeds 6, 7 and 8 ran both ways and are identical up to 60k.

**Armor evolves without sharks, and sometimes all the way down.**
- Seeds 6 and 9 climbed the whole staircase: by 150k, 4-armor seals live in band 4 (71 and 39 there).
  - Seed 9 held about 1,400 seals spread over every band.
  - Its winners carry the armor off the code row (`C4S$TMD/ K`), or several K's in-line (`CKKDmM/ K`).
- Seeds 8 and 10 got to 1 armor by about 100k and stopped there.
- Seed 7 never armored at all. That's the stalled front again.

**Sharks cap armor at 1, by eating the deep seals.** Seed 6 is the clean case:
- At 60k (both runs identical), 2- and 3-armor seals were spreading through bands 2 and 3 (169 and 24 seals).
- Without sharks, they went on to 4 armor and band 4.
- With sharks (116 by 100k, 191 by 150k, most in bands 1–2), bands 2 and up were emptied (1, then 7 seals), and armor fell back to at most 1.
- In every shark dish, seals end up confined to bands 0–1.

The exception is seed 7: without sharks it never armored, but with sharks, 1-armor seals rose to 313 by 100k. One guess is that sharks thinning the crowd of whites gave 1-armor mutants room to establish. That's one case, so not proven.

**What kills seals:** starvation (80k–140k deaths per dish) and pressure (50k–200k). Sharks killed only 200–2,500 per dish. Predation matters by being targeted: it takes out the deep, armored frontier, not many seals overall.

**Sharks still crowd the top of their zone.** Most sharks sit in band 1, just under the 40% line, even with the smaller safe zone.

**Sharks evolve.** The founder `C2S$TMB3S$TMD` drifted into forms like `Cs/$TMB3S$9eD` (54 alive in seed 6), `` `TMB3SFTMD `` and `C2S$TMB34.T2D`, often dropping the C and keeping the hunt-and-bite core.

**New seal trick, the hunger compass:** `CKKDmM`, 121 alive in seed 9. `m` pushes the body's own max size, and `M` moves in that direction (max size mod 4). Its heading changes as it eats and starves. It's a cousin of `CMsDT`, which set its divide direction from its own cell count.

## The Climb, first build

`?climb=1`. A 2,000-wide world with five steps: +2, +1, 0, −1, −2, heights 2000 / 200 / 20 / 200 / 2000 rows (×10 per step). That's 2000×4420, about 8.8M cells, built in about 0.6 s. The generator (`makeClimb`) is a pure function of the seed and works for any number of steps; going further only needs more memory.
- **Rock:** wide, flat ledges in the air (cellular automata on a 10×3 grid) and caves in the water (5×5). None in step 0. Unreachable pockets are filled.
- **Plants:** meadows across the width × a rich layer partway through each step, ×2 on ledges and floors, sparse in the air but regrowing faster there (spawn interval ÷ (1 + step up)).
- **Food:** worth 10^|step|. The size cap is 64 × 2^|step|.
- **Damage:** "levels over" = steps short of insulation (up) or armor (down), at the island's harsh rate (0.005, ×10 per level).
- **Compute only where life is:** tiles are 64×64. Food regrowth and ripening run only in tiles within one tile of a living body, recomputed every 20 ticks. A tile that wakes after a long sleep catches up at once: its plants regrow and ripen as if time had passed. Typically 130–170 of 2,240 tiles are active. Memory is still allocated for the whole map; only compute is sparse.
- **Body chemistry (`traitsOf`, recomputed every tick):**
  - K is armor, I is insulation, M is move, B is bite and a taste for meat, C is a taste for plants (if C outnumber B).
  - K, I and fat weigh 2; everything else weighs 1.
  - Modifier cells act on their same-body neighbours: `~` flips K ⇄ I, `x` doubles a trait, `n` makes a cell weightless.
  - Pace = (1 + move) / (1 + mass/11), and it sets speed, hunger and aging as on the island.
  - There are no realms: diet decides who eats what. A body eating both gets 60% of each. A meat eater that kills eats the victim whole (3 per cell × richness).
  - Three-bite armor, with a stronger bite denting more.
- **The new glyphs `I ~ x n` sit at the end of the glyph table.** Copy errors and WRITE use them only in the Climb (`glyphCount`), so every other mode replays exactly as before: the golden check passes, 1,991 matches identical.
- **Founders:**
  - climber: `C6S$TMD` over ` .I.`
  - diver: `C6S$TMD` over ` .K.`
  - hunter: `C2S$TMB3S$TMD` over a fat row with one K, starting at the top of step −1 (`realm: deep`)

  There are 40 copies of each, spread across their starts. The population is capped at 2,500.

**Bugs found while building:**
- **The SCAN looped over every food spot in the world** (32k) for every creature: 165 ms per tick. The Climb now uses a ring search outward from the frame origin that stops at the first visible match, the same answer as the classic scan. 14–42 ms per tick at 600–2,500 alive.
- **Climbers exploded** (3,200 in step +1 within 1,000 ticks): food worth 10×, regrowing twice as fast, and a 4×-per-step reserve cap funded bursts of divisions. Fixed with a cap of 2× per step, sparser air plants and a population cap.
- **Hunters bunched at the start and attacked each other** (23 hunter-on-hunter kills; most never ate), the same jam the sharks had. In the Climb, a creature's scan and its bite on the nearest stranger now skip its own lineage.
- **Hunters started in step +1** instead of −1 (a step index slip), and traits weren't computed for bodies the damage step skipped.

**Viewer (`src/climb-view.ts`):**
- a camera (drag to pan, wheel or +/- to zoom, WASD or arrows);
- a minimap strip with every step given an equal share, life as dots, the camera box, click to jump;
- step boundaries labelled with what each needs and its food multiplier;
- bodies coloured by chemistry: insulated cool blue, armored warm orange, meat eaters red;
- a stats panel: by step, armor and insulation counts, diets, top genomes, deaths, active tiles;
- hover shows a cell's traits and genome; Copy link includes the camera (`&cam=x,y,zoom`).

**Climb tuning, then an overnight batch.**
- **The global cap backfired.** Reaping the oldest at each birth let climbers, the fastest breeders in the rich air, push every diver and hunter out through the cap: by tick 8,000 only climbers were left.
- **Replaced by local crowding:** DIVIDE fails where the parent's 64×64 tile already holds 24 bodies (`crowd`). It never limits the world's total, so a boom in one step can't erase another.
- **Side by side over 12k ticks:**
  - crowding 24: 1,690 alive and levelling off, 40 ms per tick; climbers about 1,000, divers about 600.
  - no limit: 5,074 by 6k and still climbing, 139 ms per tick.
- **Hunters die out either way** (54 → 2 with crowding, 100 → 50 without). That's still to dig into.
- **Viewer:** zoom out to 0.05 px per cell (scenery sampled per pixel, bodies drawn as dots); minimap sections sized by the square root of step height.
- **Overnight (`safari/climb1.json`):** 4 seeds each at 700k, 400k and 200k ticks, defaults, all 8 cores plus the farm, longest first. The snapshots now carry Climb data: by step, armor and insulation counts, diets, founders, top genomes, the biggest body (kraken watch), chemistry glyph carriers, active tiles.

## 2026-10-14 — climb1 overnight results (7 of 12 dishes)

The overnight batch ran 8 local threads without nice at first (reniced to 19 mid-run). Its RAM grew to 29 GB and the process died with `ERR_WORKER_OUT_OF_MEMORY` after 7 dishes: all four c200k, plus c400k seeds 1, 3 and 4. c400k s2 and every c700k dish were lost. The memory growth has to be found before the next long run; suspects are uncapped populations (9,490 alive in c400k s4) and tiles that are never freed.

Findings:
- **Both frontiers broke, and the chemistry did it.**
  - **Seeds 3 and 4 went deep, to step −2** (795 and 5,798 bodies at 400k), through the armor doubler. The winning genome in seed 4 is `CxKDTM`: the diver moved its armor cell onto the run path with an `x` beside it, and doubled armor gets it down to −2. x appears 4,728 times in that dish.
  - **Seed 2 went high, to step +2** (1,061 bodies by 200k; it broke out between 170k and 190k). It used `CyI-TMD/  I` (one insulation on the path and one off it) and `C*I-TMD/  x` (insulation doubled by an x stored off the path). Flips (`~`) show up 428 times.
- **Hunters died out in every dish.** Meat eaters are ≤77 bodies, all mutants. No krakens: the largest body is 154 cells.
- In seeds 1 and 3 nothing has passed ±1 by 200–400k. The ±1 populations sit at about 1,000–2,000 each.

## 2026-10-14: memory, bakes, a viewer that jumps

- **The overnight OOM came from keeping every dead body.** That's about 2.5 KB each, and a long climb dish has over a million births. Dishes (`CONFIG.endless`) now point each dead id at one shared record per lineage, and keep deaths as a tally (`world.deaths`). Snapshots are identical and the golden replays still match. The viewer no longer walks the whole graveyard every frame either.
- **Bakes: `dist/bake.mjs "<query>" <ticks> --out runs/bake/<name> [--resume]`** saves the whole world every 1,000 ticks.
  - The format (`src/sim/save.ts`) is a JSON object table, so shared objects stay shared, followed by the raw typed arrays. Gzipped it's about 0.7–1 MB.
  - Restoring is exact: the state hash after save, load and 1,500 more ticks matches a run that never stopped.
  - A V8 gotcha: building restored objects key by key with computed keys gave slow dictionary objects, and the restored world ticked 3× slower (it even slowed a fresh world on the same page). Patching JSON.parse's own objects in place fixed it.
- **The viewer can jump.**
  - With `?bake=runs/bake/<name>`, a timeline under the board shows alive (grey) and the biggest body (red) per checkpoint. Tap or drag it to jump.
  - A go-to-tick box loads the nearest checkpoint and fast-forwards from there.
  - `?t=` no longer freezes the page.
  - Climb: "biggest now: follow it" (key B) and "biggest in this run: go see it". The camera follows and outlines the body.
- **The climb scan is about 2.5× faster.** One linear sweep of the window, keyed (distance, index), gives the same order as the ring-by-ring search. Results are identical.
- Baking now: climb seed 2 to 220k (the 154-cell tower appears around 200k) and seed 4 to 400k (the `CxKDTM` deep colony).

## 2026-10-14: runs that never stop, and a list to hop between them

- **Bakes can run forever.** `dist/bake.mjs "<query>" forever` keeps going until the dish dies out, or until the disk drops under 20 GB free. When it stops, `index.json` says `done: true`. Checkpoints cost about 3 MB per 1,000 ticks at 150k, so roughly 3–4 GB per million ticks per run; there's 257 GB free.
- **The viewer has a runs list.** `serve.py` now answers `/bakes.json`: every bake in `runs/bake`, with its tick, alive count, biggest now, biggest ever, and live/done/stopped. The viewer lists them under the finder; click one to hop to it. The timeline now spans what's been baked so far, not the target, since a forever run has no end to scale to.
- **Four runs going, all at nice 19:**
  - **Seeds 2 and 4** finish their targets (220k, 400k), then carry on forever via `--resume`.
  - **Seeds 7 and 13** are new.
- **Two start-up bugs in the climb, found by trying seed 7:**
  - **The diver founder was placed on top of the climber founder.** Both are centred in the shared step-0 start, so in every climb dish founder 0 was a ghost: it counted 10 cells and owned none. (Its 40 settled copies were fine.)
  - **On seeds 6, 7 and 10, the hunter's centred spot in step −1 hit rock**, and the dish wouldn't start.
  - Fix: a founder goes centred if it fits there, else to the nearest free spot. Every other mode's founders already fit centred, so they're unchanged (golden replays). New climb dishes differ from old ones from tick 0. The existing bakes don't change, since they resume from checkpoints.
- **Follow centres on the body's middle**, not its IP. The IP runs all over a big body, so the view kept jumping. The camera also eases toward the body (a quarter-second time constant) instead of snapping each frame.

## 2026-10-15: viewer fixes from watching the forever runs

- **Follow vibrated.** A big body's middle wobbles by a cell or so as it gains and loses cells at its ends, and the camera chased every wobble. That's 1–2 px of shake. Now the camera only picks a new spot once the middle has drifted about 12% of the view away. It glides there, each step moving at least a pixel, and stops on a whole screen pixel. Playing at speed 5, the camera didn't move once in 6 s while following a 126-cell body.
- **Wheel zoom was too strong:** ×1.25 per wheel event, and trackpads fire dozens of events. Now zoom scales with the scroll delta, with a notch of about ×1.1.
- **Runs open at their latest checkpoint**, not tick 0, unless the link has `?t=`.
- **A colour legend for bodies.** It was already in the colours but unlabelled: meat red, both magenta, plant-eaters blue (insulated), orange (armored) or pale (plain).
- `explorer.view` exposes the climb camera, so Claude can test camera behaviour.
- **What the runs show (at 300–490k):**
  - Seeds 2, 7 and 13 all reached step +2. Each has about 24k bodies there, and they press against the top wall (y=1).
  - Seeds 4 and 7 fill step −2 down to the bottom wall.
  - The world has ends, and life is at both of them; that's the next limit.
  - Meat eaters came back. Seed 13 has 5,938 meat and 541 both at 492k; in the overnight batch, hunters had died out everywhere.
- **Tap a body to pick it (the user: "sometimes I can't tell if an entity is up against another entity or if it's all part of the same entity").** Everything else dims to 45%, and the body's true edge is traced in white: every side of its cells that doesn't touch another of its own cells. A body pressed against a neighbour now stands apart. Tap it again, or tap empty space, to let go. Following a body also picks it. A press only counts as a drag once it moves 5 px, so a tap's jitter no longer drops a follow. The finder shows "picked: N cells, name · follow it · let go", and "following" has a "stop" link.

## 2026-10-15: plan, a climb that never ends

The user's intent is that the world keeps scaling up and down forever. Life already presses against both walls in the forever runs. The 10× rule can't continue as a flat grid: step +3 would be 20,000 rows and +4 200,000. Of the three options, the user chose **lazy steps with slower growth**:
- **Heights:** steps ±0..2 stay as they are (20, 200, 2,000 rows). Past ±2, each step is about 1.5× the last (3,008, 4,480, 6,720…), rounded to the 64-row tile so tile maps stay aligned when rows are added above.
- **Rules don't change:** food is still 10× richer per step, the size cap still 2× per step, and harshness is still one insulation (up) or armor (down) per step. So climbing keeps getting harder and better.
- **Lazy generation:** when a living IP comes within 256 rows of the top or bottom wall, the next step is made from its own seeded rng (a pure function of seed and step) and joined on, and the old wall row opens. Growing down appends rows. Growing up prepends them, so every stored cell index and y shifts: cell sets, spawns, tiles, IPs, origins, homes, starts and sea level. `world.yShift` counts the rows added above, so the viewer can keep its camera on the same spot.
- **Memory:** about 13 bytes per cell, so roughly 80–170 MB per new step at a width of 2,000.
- **The bakes:** old checkpoints get `stepLo`/`stepHi` filled in from `climbSteps` when loaded, so the four forever runs can resume straight into a world that grows.

## 2026-10-15: the climb grows forever (built)

- **Built as planned.**
  - `World.addStep(dir)` joins step n on above or below. The step comes from `makeClimbStep(seed, w, n, H)`: its own rng, rock and plants, with unreachable pockets walled off by a flood from the opened wall row.
  - `growClimb()` checks every 100 ticks and grows wherever a living IP is within 256 rows of the top or bottom wall.
  - Heights come from `climbStepH`: 20, 200 and 2,000 rows, then 3,008, 4,544… (×1.5, whole 64-row tiles).
  - `board.stepLo`/`stepHi` replace `climbSteps`. Step arrays are indexed by `n − stepLo`.
  - Old checkpoints get upgraded on load. Fresh climb worlds are byte-identical to before (same hash at t0 and t2000, seed 2), and the golden replays pass.
- **Test on seed 7 at t303,000** (39,700 alive, life at both walls). At the first check, +3 joined above and −3 below: h 4,420 → 10,436, and the sea moved from row 2,210 to 5,218. Invariants held: every body's cell set equals the cells it owns equals its count, IPs in bounds, edge rows walled, and step rows matching `stepTop`/`stepH`. A save/load round trip right after growing hashes equal, and still equal 150 ticks later.
- **Bugs caught by the test:**
  - The bottom check used the bottom row from before growing up, so a world reaching both walls grew only one way per check.
  - Plants generated in pockets later walled off sat inside rock.
- **Viewer:** `world.yShift` counts rows added above. The camera moves with it, so growing above doesn't jump the view, and that holds across seeks between checkpoints of different heights. The minimap and step labels follow the steps that exist.
- **The wheel scrolled the page too (the user).** It only zoomed over the board canvas itself, so a wheel over the minimap, the timeline or the borders scrolled the page. Now the wheel anywhere on the stage zooms (around the pointer over the board, else around the view's middle) and never scrolls the page. I couldn't reproduce a page scroll over the board itself in Chromium.
- **Memory scare right after.** On the restart I gave each bake `--max-old-space-size=12000`, and V8 took that as permission to put off collecting garbage. The four bakes reached 26 GB (one at 8.9 GB), and the machine got down to 1 GB free. Claude Code's memory guard killed the viewer server. I stopped the bakes and resumed them with a 4 GB heap through `runs/bake-resume.sh <seed>`: now 3.2–3.8 GB each (5 GB briefly while saving), about 14 GB in all, with 10–12 GB free. Typed arrays live outside the V8 heap, so the cap only bounds the object graph. **Lesson: don't raise V8's heap limit "for headroom" on a shared machine.**

## 2026-10-16: a README to show it off, and the bakes hit their heap cap

- **A README with screenshots** (`README.md`, `docs/img/`), taken from seed 7 at 371k: the overview, step +3's sky, step −2's caves, and the biggest body picked. That body is a 252-cell thread lying along the boundary into step +3. andnow is also listed in the games README, under a new "Artificial Life" heading.
- **All four bakes died overnight with "JavaScript heap out of memory"**, between 05:00 and 09:30, and the 4 GB cap is what stopped them. Seed 7 had grown to 77k alive (it was 40k when growth began) and to steps +4 and −3. The other three crashed while a Map was growing, which looks like the save's object table on top of a heap of about 3.5 GB. Last checkpoints: s2 534k, s4 1,024k, s7 371k, s13 594k. The machine itself was fine, with 25 GB free. Next: find what's big in the heap per body, before picking a cap or running fewer runs.
- **Glyphs in the climb view (the user wanted a screenshot of a body with its glyphs).** The Climb viewer never drew them; the glyphs box only worked on the classic board. Now each body cell's instruction is drawn in a dark shade of the body's colour, from 10 px per cell, and max zoom went from 12 to 24 px so they're readable. The box is off by default (the user). README shot: a climber running `C+xC?GD`, whose `x` doubles the `I` below it, so one cell gives insulation 2.
- **Found the leak.** `world.cellSets` held an empty `Set` for **every body that ever lived**. That's 7.5 million in seed 2: when a body died its cells became debris, but its set stayed. `cellsOf()` also cached an empty array for any dead id it was asked about (650k). `kill()` now drops both, and `loadWorld` prunes them from old checkpoints. On the same seed-2 checkpoint, run 300 ticks: heap after load **1,553 → 142 MB**, a checkpoint **50 → 8.3 MB** gzipped, a save 22 s → 4.6 s, and **the same state hash** as the old code. The golden replays still match. The save's object table had to encode every one of those sets, which is why three of the four crashed with a Map growing. The 4 GB cap now has plenty of room. All four bakes resumed from their last checkpoints.
- **Seed 7 showed as "stopped" while it was running.** At 77k alive it takes about 1 s per tick, so a checkpoint every ~17 minutes, and the runs list called anything quiet for 10 minutes stopped. A run is now judged against its own pace: it's live until its next checkpoint is 3× overdue, judged by the gap between its last two.
- **Links to a body (the user: "copy a link to tick + entity").** A picked body gets *copy link* in the finder. Copy link (the button too) adds `&pick=<id>` while a body is picked, and the link opens at that tick with the body picked and followed. Ids are stable within a run, so the same id is the same body at any tick it's alive. The finder now shows one "picked: … · following · stop · copy link · let go" line instead of two.
- **Copy link's camera was off in a grown world.** It saved the camera's y in the grown world's rows, but loading starts from a fresh world (`yShift` 0) and moves the camera down by the run's yShift, so the shift was counted twice (7,552 rows in seed 7). The link now saves y as it was before any rows were added above, and the round trip comes back exact.
- **Copy link copies just the URL** (the user), ready to paste into a browser. It used to add a status line ("andnow climb … / tick …; N alive"); `explorer.share()` keeps that for Claude. Links keep `/` unescaped too (`bake=runs/bake/climb-s7`).

## 2026-10-16: plan, scaling one sim out without changing it

The user: "figure out how to make the sim farm out the work so that we can have a fast single sim … I do not want to change the rules or the deterministic sim. I want to figure out how to horizontally scale it."

- **First pitch, rejected:** bands that take turns (even bands run K ticks while odd bands sit frozen, then swap). It changes the sim (frozen neighbours, a K-tick lag between bands), and "the shape feels wrong."
- **The constraint now:** the scaled engine must give **the same state hash as the serial engine on every tick.** This is *deterministic parallel execution of an ordered sequence*, the problem behind Block-STM (Aptos), Calvin and Bohm, and Blelloch et al.'s deterministic reservations. A tick is an ordered list of turns (each body's turn, in the rotating order) over shared state.
- **The tricks:**
  1. **Footprints.** A turn only reaches near its body: sight 14, the scan window ±30, bombs 6, its child's landing spot, cuts through a victim's whole body, and kill credit to a far killer. Give each turn a conservative footprint (chunks plus distant bodies). A turn waits only for earlier turns whose footprints overlap its own. The turn order is effectively random in space, so the longest chain of turns waiting on each other is about e × (overlapping neighbours) ≈ 50–100 turns, against 78k turns in a tick.
  2. **The random stream as a prefix sum.** mulberry32's state is a counter (each draw adds 0x6d2b79f5), so the k-th number is f(seed + k·C) and the stream can be read at any position. A turn needs only its offset, which is the total of all earlier turns' draws. Turns run speculatively and record each draw as the *outcome it led to*: `chance(p)` keeps its true/false, a pick keeps its value. Once the true offsets are known (one prefix sum), each recorded outcome is re-checked there. `rng() < 0.003` usually comes out the same at any offset, so few turns need a redo.
  3. **Ids, names and lifespans are relabelled after the fact.** A child's id is only "how many born so far", and its id, name and lifespan don't change what happens in this tick. Births get temporary ids, then are renumbered in order with prefix sums.
  4. **The other phases.** Plant regrowth is per plant, so fully parallel. Falling debris is per column (each cell depends only on the one below), plus a prefix sum for rot draws. Upkeep is another ordered list of turns.
  5. **Undo logs,** for the turns that do need a redo: a log of grid writes, plus snapshots of the bodies a turn may change. Validate in order; on a failure at turn j, undo j's dependency cone and redo it. That is Block-STM's shape.
- **Then regions** (the user's "cut it into overlapping regions"). Each worker owns a band of rows plus a halo wider than any footprint. Only turns near a border need a neighbour. There's one small global exchange per tick (draw counts and birth counts).
- **The user's bet:** local threads will beat the network. Potluck's stateless HTTP tasks (about 100 ms of polling per item) can't carry a per-tick exchange. It would need a session mode (pinned workers holding a region, on a fast channel). We'll measure before building that.
- **Order of work, each step proven before the next:**
  1. An engine seam, plus a checker that runs serial and experimental engines side by side from a checkpoint and stops at the first tick whose hashes differ.
  2. Single process: measure the chain lengths, the share of turns that draw, how often outcomes fail to re-check, and cone sizes. Then build the transactional executor and prove it matches serial.
  3. Worker threads.
  4. Maybe potluck.
- And keep it easy to run (the user): one command per piece, sensible defaults.

## 2026-10-16: step 1, the engine seam and the twin check

- `World.tick()` is now named phases: `beginTick` (the clock, growth, tiles), `regrow`, `drift`, `turnOrder`/`runTurns`/`turn`, `upkeep(wr)` and `checkOver`. The golden replays still match, all 1,991.
- `src/sim/engine.ts`: an `Engine` runs a world's ticks. `serial` is World.tick. `par` is the experimental one; for now it runs the same phases in order, which is the seam, proven identical before anything moves.
- **`node dist/twin.mjs <bake dir | checkpoint | query> [--engine par] [--ticks N]`** runs serial and the other engine side by side and stops at the first tick where they differ. It compares the grids, rng state, every living body field by field, cell sets in insertion order, tiles, spawn timers, events, deaths and births.
  - `par` matched for 300 ticks of a fresh climb.
  - A sabotaged `par` (turns reversed) was caught on tick 1: `events[0].text: Climber·12 took size ≠ Hunter·32 took size`.
- **A subtlety for later:** the upkeep step's cold and pressure checks draw one random number per body cell, in the order the cells joined the body's `Set`. That insertion order is part of the rules, so a parallel engine has to keep it exactly.

## 2026-10-16: step 2, measuring a real tick (seed 13, t690k, 29k bodies)

- **A probe** runs real ticks exactly as World.tick does, and gives each turn a conservative footprint: the body's bounding box widened by 34 cells (the scan window, plus a few moves) or by a child's landing distance, plus the whole bodies of everything inside, plus their last attackers. Footprints are counted in 16×16 chunks, and each turn's round is 1 + the latest round among earlier turns that overlap it. Draws are read from the rng counter (state delta × the inverse of mulberry32's step, mod 2^32).
- **Schedule:** about **450 rounds per tick, 64 turns per round on average** (widest 169). Footprints average 36 chunks and about 40 bodies. That's deeper than the theory's 50–100 because the world is dense, but 64-wide is far more than 8 threads need.
- **The global rng is the hard part.** About **10% of turns draw every tick**:

  | where | draws per tick | kind |
  |---|---|---|
  | `World.step` | ~2,700 | `?`, `y` and `T` with (0,0): a random *direction* |
  | `opDivide` | ~2,200 | copy errors, mostly yes/no |
  | upkeep | ~4,100 | cold and pressure, yes/no |

  The yes/no draws (`rng() < small p`) come out the same at almost any offset, so re-checking their outcomes saves them. But the step draws are values: a climber whose scan finds nothing (`S` gives 0,0) heads in a random direction via `T`, about 2,700 times a tick. A wrong offset changes the direction 3 times in 4, and what the body does next with it.
  - So about 9% of turns need their exact offset: the draw count of *every* earlier turn in the tick.
  - That makes them a chain through the tick, so even ideal threading tops out around 1/(0.09 + 0.91/8) ≈ 5× on 8 threads, before overheads (undo logs, redoing dependent turns).
- **A bug found while reading `ringScan`:** each match was packed as `distance × 2^24 + cell index` and decoded with `% 2^24`, which assumes fewer than 16.7M cells (8,388 rows at width 2,000). Grown worlds are past that: seed 2 has 20.9M cells, seed 7 has 30M. So bodies below row 8,388 sorted their scan matches wrongly and decoded cells 8,388 rows away, since growth began (around t300k for seed 7). Now packed as `distance × 2^32 + index`, exact in a double. Small worlds are unchanged, and the golden replays still match.

## 2026-10-16: step 3, a random stream per body (and fresh sims)

- **Decision:** option B. Every body draws from its own stream instead of one shared rng: `streamSeed(seed, tick, key)` (a murmur-style mix) picks where mulberry32 starts, and the world points its rng there at the start of each body's turn (key 2·id), its upkeep (2·id + 1) and the drift (−1). Whatever happens inside, a kill or a birth, draws from that stream. Setup (founders, settling) still uses the seed's own stream.
  - The rules and determinism don't change: same seed, same history. But the numbers do. A draw no longer depends on how many draws anyone else made that tick, which is what lets non-touching turns run apart.
  - Golden replays re-recorded with it (2,491 matches, from the committed warriors only: five untracked `morph6-*` warriors in the folder were left out).
- **The old bakes stop here.** Seeds 2, 4, 7 and 13 ran under the shared rng, and 2 and 7 also had the scan bug. They stay in `runs/bake` as they were. New runs start from tick 0 with all three fixes (leak, scan, streams), as `climb2-s<seed>`.
- **The schedule, measured** (seed 13, t703k, 29k turns). A footprint is now computed at the *start* of the tick and bounds anything the turn can do:
  - a body can take at most ⌊accum + speed⌋ steps and moves at most one cell per step, so its box can grow by that much (M);
  - its reach is M ± 30 (the scan window); a child lands within one body-width of M;
  - every body whose box comes within bite range (M ± 6) adds its whole box, since a bite can cut a whole body, plus its object, plus whoever recently harmed it (a death pays the killer, wherever it is).
  - Every owner write landed inside its footprint (checked on 88k turns).
- **Workers by region,** and a turn's level is the most, over earlier turns it overlaps, of their level plus one if they're on another worker. Levels are the sync points a tick needs:

  | workers | 2 | 4 | 8 | 16 |
  |---|---|---|---|---|
  | levels (x columns) | 82 | 85 | 114 | 148 |

  Even 2 workers need about 80 levels: chains of turns along the border, where neighbours on either side keep touching. A barrier per level wouldn't pay (about 30 turns of work per worker per level). So no barriers: each worker runs its own turns in order and waits only on the specific remote turns it overlaps. It can't deadlock, since a wait always points earlier in the tick's order. The critical path is about 100 hops a tick.

## 2026-10-16: step 4, the threaded engine works (bit for bit) but is slow

- **Built:** `--engine par` (src/par.ts, src/par-worker.ts, src/sim/schedule.ts, src/sim/replica.ts).
  - Every worker thread holds a whole replica of the world.
  - The main thread plans each tick's turns from the footprints above and deals them out by column.
  - Each worker runs its own turns in order. Before each one it waits only for the latest overlapping turn on another worker.
  - What a worker's turns changed (cells, bodies, deaths, births, crowd counts) goes out as a batch. All batches pass through the main thread, which applies them to its own replica and forwards them; one hub keeps them in an order everyone can apply.
  - Children get provisional ids and names (`\0<id>\0`). Once every turn is in, `relabel()` gives them, on every replica, the ids and names serial order would have.
  - Upkeep is a second phase. Its only cross-body edge is a death paying its killer.
  - A tick that can't go parallel (not a climb, a global cap, a lineage with no tombstone yet) runs serially on every replica.
- **Twin check:** bit-identical to the serial engine for 600 ticks of a fresh seed 3 (440 of them parallel), and for 40 ticks of seed 13's 29k-body checkpoint on 4 threads.
- **A twin-check slowdown that looked like a hang:** comparing the four big typed arrays through one generic loop took about a second a tick. Now `Buffer.equals`, native.
- **Speed:** seed 13, 4 threads: **about 2,000 ms a tick against 257 serial**:

  | part | ms |
  |---|---|
  | plan | 250 |
  | turns | 900 |
  | upkeep | 750 (113 serial) |

  The profile is about 30% GC, with workers idle a third of the time.
- **Diagnosis:** full replication. Every body changes twice a tick (its turn, then its upkeep), so every replica deserialises and applies about 58k body packs a tick, and the main thread clones each batch once per worker. That costs as much as just running the tick.
- **Next:** partial replicas, which is the "overlapping regions" shape. The main thread stays the one full copy and the router. A worker only gets the changes inside its own turns' footprints. Anything stale it's about to need is refreshed from the main copy before its turns start, tracked by a version per chunk and per body. Packs become typed arrays, not objects. Upkeep runs on the worker that ran the body's turn, since it already has that body fresh.
- **Bakes:** the four old runs are stopped (kept as they were). One fresh run, `climb2-s4`, runs on the serial engine with all the fixes. `runs/bake-resume.sh <seed> [prefix] [engine]` starts or resumes one; a run can switch engines at any checkpoint.

## 2026-10-16: step 5, no full copies: shared cells, strips, bodies handed along the edges

You said syncing a full copy to every thread was the wrong shape, and it was. Rebuilt as domain decomposition:

- **Cells are shared memory.** `owner`, `code`, `resource`, `ripe` and the tile arrays live in `SharedArrayBuffer`s: one copy, and no cell is ever sent.
- **The plan is the sync.** A turn waits on the last earlier write to any 16×16 chunk it reads, and on the last write plus every read since for a chunk it writes (RAW, WAW and WAR, at chunk grain).
  - A wait is a shared done-flag per position plus `Atomics.waitAsync`, not a message.
  - Each worker runs whichever of its turns are ready, in any order (a heap, front-of-order and someone-is-waiting-on-it first). So a border turn that's waiting doesn't hold up its strip.
- **Bodies are copies that move.** Each body is held by one worker at a time and sent along an edge when the next turn to touch it is elsewhere (a victim across the cut, a killer being paid, a body that crossed into the next strip).
  - Children born this tick move as "the children of B".
  - Everyone else has a stub (lineage and name never change: enough for a scan).
- **Strips of whole tiles, one per worker.** Each worker wakes, regrows and sinks its own strip. To make that possible, drift's rot now draws from a stream per column (golden replays re-recorded: 2,491 matches), and `refreshTiles` split into marking (from every body's IP) and waking (per strip).
- **The main thread keeps no live copy.** It plans from compact per-body summaries, renames children, and gathers a whole world only for checkpoints and the twin check (`sync`).
- **Footprints by what a body can do (capsOf).** A body can only reach as far as its glyphs allow:
  - no `B` or `W`: it touches no other body;
  - no `S`: it reads only as far as it can see;
  - no `D`: no children;
  - no `M`, `A`, `F` or `G`: it doesn't move.
  - On seed 13 only 28% can bite and 15% scan. The exception is a `W` that can reach a body earlier in the tick (it could be given any glyph); in turn order, that body gets everything.
  - Also: a parent whose tiles are all at the crowding limit can't divide.
  - Result: levels 269 → 34, cross-worker waits 12k → 3.2k a tick.
- **Bugs the twin check caught on the way:**
  - workers re-sent the event log they were loaded with;
  - provisional child ids overlapped the final ids they're renamed to (renaming clobbered itself);
  - body 0's children key is `-1 − 0`, the same as the "tile" sentinel.
- **Where it stands** (seed 13, 29k bodies, 4 threads, bit-identical over 30 ticks): about 270 ms a tick against 265 serial.
  - main plans ~60 ms (a persistent, stamped planner, after a version that spent 40% in GC);
  - turns ~110, of which ~70 is real work per worker;
  - relabel and upkeep plan ~25;
  - upkeep ~55.
  - 7 threads is no better yet: more cuts, more turns across them.

## 2026-10-17: step 6, faster than serial: 179 ms a tick against 253

Seed 13, 29k bodies, 4 workers, bit-identical:

| change | ms/tick |
|---|---|
| step 5 (shared cells, capability footprints) | 255 |
| plan arrays transferred, not cloned; typed holders; summaries merged k-way | 236 |
| the plan streamed in waves (workers start on the front of the order while the rest is planned; hand-offs and wake-ups a later wave adds to earlier items go as "late" ones) | 221–234 |
| 32×32 chunks, not 16 (cheaper plan, *fewer* cross-worker waits: 3.2k → 2.8k) | 221 |
| worker bookkeeping as flat typed arrays and linked lists (it was ~1.5 µs a body a phase) | **189** |
| planner: no per-item subarray views, chunk coordinates by shift | **179** |

- **The machine is 4 physical cores** (an i7-4770, hyperthreaded to 8). That explains the plateau:
  - 4 workers plus the main thread planning share 4 cores. A worker runs a turn ~1.5× slower than the serial engine when all are busy, but at the same speed when it runs alone (1 worker: 176 ms of turns against serial's 175).
  - 3 workers: 216 ms; 4: 179–189; 5: 188. 4 it is.
  - The main thread's plan (~40 ms on a quiet core) is the critical path: it takes ~100 ms while the workers run beside it.
  - Re-nicing the workers below the main thread does nothing: hyperthreads on one core slow each other whatever their priority.
- **Tried, measured, dropped:**
  - **Upkeep as items in the turn phase.** Each body's upkeep waits only on the turns on its cells, its own and its biters' turns, and whoever its death could pay, so there's no barrier between turns and upkeep. Correct, but no faster (192 against 189): those items can only be planned once every turn is.
  - **Workers planning their own share.** The main thread plans only objects; each worker plans the chunks in its own window of columns, from the same summaries, so nothing is sent; the two halves merge. Correct (after a lost-late-wake-up bug), but slower here (262): every worker repeats the per-body setup, and on 4 cores five planners at once slow everyone. It's the shape for a bigger machine, or for machines on a network, where the main thread mustn't be the bottleneck. Kept as a patch, not in the tree.
- **Still serial, and next:** the main thread's ~40 ms plan, ~11 ms renaming children and planning their upkeep, and ~45 ms of upkeep phase (25 ms of it real work per worker).

## 2026-10-17: three bugs the long twin runs found

Short runs were clean; 200+ ticks on a big world weren't. Each was found by narrowing to the first differing tick: `--check-every 1`, then `--save <tick>` to write the serial world just before it, then watching one body's cells across both engines.

- **Reused provisional ids renamed old cells.** A child handed to another worker left its cell set behind on the sender, under its provisional id. Provisional ids are numbered from `warriors.length` each tick, so a later tick could hand the same number to a new child on that worker. Its cells joined the stale set, and the renaming then stamped the new child's final id over the old child's cells. Seen as zeroed glyphs seven ticks later. Fix: a body handed off leaves no cell set behind, and every provisional id's set is dropped at renaming.
- **After a reload, every worker regrew every tile.** A worker loaded with a whole world got the whole active-tile list, so until the next tile refresh each plant ripened once per worker. Fix: on load, keep only the strip's own tiles.
- **A scan met a child born this tick on another worker,** a reserved empty slot locally, and read its lineage. The ordering was right (the scan waited on that birth); the worker just didn't know the child. Fix: children's lineages go into a shared table at birth, before their cells; `World.lineageOf` reads it when the body isn't known locally.
- **Also:**
  - **Size switch.** The engine now runs serially on the main thread until the world has 8,000 living bodies (`ANDNOW_PAR_MIN`), and gives back below 4,000; on a small world threads cost more than they save.
  - **`./bake.sh <seed>`** (committed) starts or resumes a run in the background, on the parallel engine by default.
- **Validated:** bit-identical to serial for 2,000 ticks of seed 13 (29k bodies), 300 of seed 7 (79k) and 500 of seed 4 (25k), each from a big checkpoint.
- **Speed alone, 4 workers, 4-core machine:**

  | seed | bodies | serial ms/tick | par ms/tick | speed-up |
  |---|---|---|---|---|
  | 4 | 25k | 199 | 169 | 1.18× |
  | 13 | 29k | 242 | 184 | 1.32× |
  | 7 | 79k | 685 | 566 | 1.21× |

- **Bakes:** `climb2-s4` restarted from tick 0 with every rule change (`./bake.sh 4`). It runs serially until 8,000 bodies, then on the threads.

## 2026-10-17: the parallel engine comes out

1.2–1.3× on 4 cores wasn't worth what it cost:
- about 1,500 lines (`par.ts`, `par-worker.ts`, `schedule.ts`, `replica.ts`, `engine.ts`, `twin.ts`);
- hooks inside `World`;
- three bugs that only showed after 200+ ticks of a big world.

So it's gone, along with the engine seam and the twin check, which only existed to compare engines. Git has it (last at `3d83486`), and the entries above have the design and the numbers if a big-core machine makes it worth another try.

- **Kept:** the per-body random streams, and the per-column streams for sinking dead cells. They cost nothing and keep the door open. They're also what the current runs are on, so checkpoints still load and replay the same, and the golden set is unchanged (2,491 identical).
- **New:** `bench.mjs <checkpoint> [ticks]` times the serial sim on a saved world and hashes where it ends. That's the check for the single-thread speed work that comes next: same checkpoint and ticks, same hash.

## 2026-10-17: single-thread speed, round 1

Bench: `climb2-s4` at t281000 (60k living, 2000×11972 cells), 100 ticks, `bench.mjs`. Same end hash after each change; golden 2,491 identical.

| change | ms/tick |
|---|---|
| before | 557 |
| `advance` walks the body's own cells, not the board | 374 |
| upkeep: one cheap pass once a body has left home (no rooms in a climb), traits loop without per-cell arrays, no `doomed` array unless something is doomed | 332 |
| traits cached per body, cleared when one of its cells changes owner or code (a whole-body shift keeps them) | 285 |

- **The big one:** finding the IP's next cell walked the board's row (2,000 cells) or column (12,000) to the body's next cell, and wrapped round the whole board at the body's edge. Bodies average 9 cells (7×3), so going through the body's own cell set is far cheaper, and gives the same cell (the nearest ahead, counting round the edge).
- Phases now: turns ~180 ms, upkeep ~95, the rest ~10.

## 2026-10-17: groundwork for threads later (the sim changes, on purpose)

The parallel engine is gone, but the worlds keep growing, so the rules that made it hard got changed now, while restarting the runs is cheap. Each is a detail, not the core.

- **Ids by zone.** The columns are cut into 64 bands (zones). Each zone numbers its own births: id = n·64 + zone.
  - A body names its children from its zone, which is where its IP was at its last upkeep, so the zone stays fixed through the turn phase.
  - So whoever runs a band's turns can number its births alone. The parallel engine needed provisional ids, a renaming pass and renamed cells for this.
  - Founders keep 0, 1, 2… (each zone's slot 0 is kept for a founder), so the tools that mean "founder 0" still do.
  - Bodies are stored per zone (`world.warrior(id)`, `everLived()`, `allWarriors()`).
- **Names from ids.** A child is `Founder·<id>`, not `Founder·<nth birth in the lineage>`, which depended on the global order of births. The lineage birth count stays: it's a sum.
- **Tombstones from the founder.** The shared record for a lineage's dead is made from the founder, not copied from whichever descendant died first.
- **Kills leave rich corpses (option C).** Before, a death paid whoever harmed the body in the last 500 ticks: a cut of its max size and speed, or (climb meat eater, island shark) the whole body eaten at once. That wrote into a body that might be far away by then, in any phase, and depended on whether the killer was alive and what it ate at that moment. Now:
  - a body remembers only when it was last harmed (`harmedAt`);
  - if it dies within the window, its dead cells share the whole body's worth (`flesh`, in quarters of an ordinary dead cell: about 3× each in the climb, since a third of the cells survive as debris); in duels, a cut of its max size goes on top;
  - whoever eats them gets it, killer or scavenger; dead cells keep their worth as they sink.
  - The kill stat now counts only cores bombed by the killer itself (a poisoned body that later dies credits no one).
  - Considered and set aside: paying killers at the end of each phase (keeps the rule, needs a merge step), and paying at the bite (fully local, but poison would stop paying).
- **Kept as they are:** turn order, the event log order, crowding by tile, all sums. A parallel engine can merge those in a known order.
- Golden re-recorded (2,491) and canary regenerated. Old checkpoints don't load (no zones), so the runs start fresh.
- **Runs:** `climb3-s2`, `-s4`, `-s7`, `-s13` started fresh on these rules (`./bake.sh <seed> climb3`), one core each at nice 19. They're there to see what rich corpses do to the food chain: compare meat eaters and scavengers against the `climb-*` runs at the same ticks. `climb2-s4` (old rules, t286000) is stopped; checkpoints from before this change can't continue.
- **Runs list shows only the current rules.** `RULES` (now 3) in `world.ts` is bumped with any change that makes runs play out differently. A bake writes it into `index.json` and refuses to carry on a run made on other rules. `serve.py` passes it along, and the viewer lists only runs on the current rules. The `climb-*` and `climb2-s4` runs stay on disk for comparison, out of the list.

## 2026-10-17: baseline for rich corpses vs kill credit

`diet.mjs` counts who eats what at each checkpoint. These are the old `climb-*` runs (kill credit), every 100k ticks: share of living bodies that eat meat (meat only, or both):

| tick | s2 | s4 | s7 | s13 |
|---|---|---|---|---|
| 100k | 0.9% | 1.4% | 1.1% | 0.7% |
| 200k | 1.3% | 0.9% | 29% | 0.9% |
| 300k | 24% | 0.6% | 38% | 47% |
| 400k | 22% | 0.8% | 51% | 30% |
| 600k | 17% | 1.9% | | 25% |
| 800k | | 6.3% | | |
| 1.1M | | 21% | | |

- Meat eaters sit around 1% for the first 100–200k ticks in every run, then take off at some point: 200k–300k in three runs, and not until 700k–1M in s4. After that they settle at 17–50%.
- Eating both (`both`) grew late in s4 and s7.
- Meat eaters stay small on average (7–13 cells), but the biggest bodies in a run are often meat eaters (200–250 cells).
- Caveat: the old runs also predate the per-body random streams and a few other rule changes since, so the comparison isn't corpses alone. With four seeds a side it should still show a big effect, such as an earlier take-off, more scavenging, or bigger meat eaters.
- To check: `node dist/diet.mjs runs/bake/climb3-s2 runs/bake/climb3-s4 runs/bake/climb3-s7 runs/bake/climb3-s13 --every 100000`.
- **Six runs, not four:** `climb3-s1` and `-s3` added (more seeds for the rich-corpse comparison; no old runs to pair them with). Cost to the four already running, measured over five checkpoints each with body counts about the same: 24–29% fewer ticks a second each (s2 45→33, s4 29→21, s7 45→34, s13 24→17). Two of the six always share a core's hyperthreads. Total work done is up only about 10–15%, but six seeds beat four for this question. Watch memory once they pass 50k bodies (six runs of a few GB each, on 31 GB).

## Rich corpses, first look (six climb3 runs, 130k–265k ticks)

Meat eaters (meat only or both) as a share of living bodies, from `diet.mjs --every 50000`:

| tick | s1 | s2 | s3 | s4 | s7 | s13 |
|---|---|---|---|---|---|---|
| 100k | 0.3% | 0.1% | 0.1% | 0.2% | 0.2% | 0.3% |
| 150k | 0.3% | 0.2% | | 0.7% | 0.1% | 0.2% |
| 200k | | 0.3% | | | 0.3% | |
| 250k | | 0.4% | | | 0.4% | |

- Lower than the kill-credit runs at the same ticks (0.7–1.4% at 100k). Seed 7 had taken off to 29% by 200k under kill credit; here it's at 0.4% at 250k. Not a clean comparison (the old runs predate the per-body streams), but no early take-off anywhere.
- Rich corpses are rare: 0–5 rich cells on the board at any checkpoint, against 500–1,000 dead cells. Kills within the window are uncommon, and the rich cells get eaten or stop being debris fast.
- Meat eaters stay at 7–10 cells, with the odd one near 100.
- Too early to call. Kill credit took off at 200k–1M; check again around 500k.

## Rich corpses at 500–690k ticks

Meat eaters (meat only or both) as a share of living bodies; living bodies in brackets:

| tick | s1 | s2 | s3 | s4 | s7 | s13 |
|---|---|---|---|---|---|---|
| 300k | 0.6% (3.2k) | 0.6% (3.4k) | 0.5% (3.5k) | 0.1% (4.0k) | 0.9% (7.9k) | 0.2% (4.3k) |
| 400k | 10% (16k) | 2.0% (5.6k) | 0.1% (3.5k) | 0.1% (4.0k) | 2.9% (14k) | 0.4% (4.2k) |
| 500k | 27% (27k) | 1.0% (11k) | 7.6% (25k) | 0.3% (4.1k) | 10% (16k) | 0.3% (4.5k) |
| 600k | | 0.6% (14k) | | 1.0% (4.4k) | | 0.3% (4.5k) |

- Meat eaters do take off under rich corpses: s1, s3 and s7, at 400–500k. That's later than kill credit (200–300k in three of four runs). s1's 27% is in the old 17–50% range.
- Each take-off comes with a population boom: from 3–4k to 15–27k within 100k ticks. s2 boomed (to 14k) without meat eaters taking hold: they went up to 2% and then back down. s4 and s13 have neither boomed nor taken off.
- Booms come first: s7 reached 7.9k bodies at 0.9% meat. More bodies means more dead cells (s3: 11.6k dead, 287 rich), and that's what meat eaters live on.
- "Both" eaters show up after a take-off: 2,126 in s1 and 717 in s7.
- Meat eaters still average 9–12 cells, and the biggest are around 250 cells, the same as under kill credit.
- Cost: s3 is at 49k bodies, 387 ms/tick (3 ticks/s), and s1 is at 27k, 233 ms/tick. All six together use 9 GB.

## Rich corpses at 610k–1.05M ticks

| run | took off | meat eaters, latest | bodies |
|---|---|---|---|
| s1 | 400k | 31% (600k) | 28k |
| s3 | 500k | 30% (600k) | 66k |
| s4 | 700k | 37% (800k) | 31k |
| s7 | 400–500k | 14% (700k) | 17k |
| s13 | 1M | 5.9% (1M), rising | 23k |
| s2 | not yet | 2.6% (800k) | 16k |

- Five of six have taken off now, from 400k to 1M ticks. Under kill credit it was 200k–1M, mostly around 200–300k. So corpses alone are enough for a food chain; it just takes longer to get going.
- It still always comes with a boom. s13 had sat at about 4.4k bodies and 0.3% meat for 900k ticks, then went to 23k bodies and 5.9% meat by 1M. s4 did the same at 600k–700k.
- Where it's settled, meat eaters are 30–37% of bodies (17–50% under kill credit), with a big share eating both: 4,510 of s4's 11,410 meat eaters.
- The biggest bodies are bigger now: 499 cells in s1 and 424 in s3. Under kill credit they topped out at 200–250.
- Speed: s3 at 66k bodies runs 539 ms/tick (2 ticks/s), and checkpoints are 14 MB. Memory is 11 GB for all six.

## The cross

- Spotted in the viewer on the long climb3 runs: a big cross is a very common body shape, with arms running out from the middle in the four cardinal directions. There are lots of examples once runs get past ~500k ticks and the populations boom. Worth a look at why: whether it's one lineage spreading or the same shape arising in many lineages, and what the arms are for (reach for food, armor, laying eggs further out).

## Speed round 2 (66k bodies)

Benched on climb3-s3 at t611000 (65.6k bodies) with the six runs going. Under that load the wall clock is noisy, so bench now reports CPU time too; every step was also checked against the hash of the saved world 100 ticks on. `perf` is off limits here (perf_event_paranoid 4), so `node --cpu-prof` with per-line ticks.

| step | CPU ms/tick |
|---|---|
| start | 568 |
| scan looks only within sight of the body | 514 |
| collect skips empty neighbours first | |
| step: cost and action by code number | 476 |
| shift moves the body in place | 453 |
| bodies in one object shape | 347 |
| upkeep: no closure per body (rooms.forEach on an empty list) | 329 |
| upkeep walks the cells once; advance walks the array | 301 |
| a body's cells as a `Cells` array, not a Set | 292 |
| sorted cells and trait freshness on the `Cells`; bodies link to theirs | 263 |

s1 (33k bodies): 297 → 140. Fresh dishes for 4,000 ticks: petri 8.7 → 6.9 ms/tick, island 17.4 → 13.8, climb 17.0 → 7.1.

- **Object shapes were the big one.** Bodies came in six shapes (optional fields like `harmedAt`, `leftHomeAt`, `dents` appear in different orders, and loads build objects from whatever keys were saved). Past four, V8 property reads on hot paths go generic and slow. `shaped()` gives every body every field in one order, and loads reshape the living. It took a quarter off on its own.
- **Saves now sort object keys.** That was needed to check the shape change, since key order is all that differs, and it means the same world always saves the same bytes. Old checkpoints load as before.
- **`Cells`** behaves like a Set (insertion order; a delete keeps the rest in order) and saves as one, so checkpoints are unchanged. It's an array: quicker to walk, with no hash table to reallocate when a body moves. Membership is the owner grid's job. The dead cells, about 11k of them, stay a real Set.
- **What's left is memory latency.** The hot lines are each body's first touch: `wr.alive`, `wr.stats`, its cells' places on the board (`narrow`, `step`). GC is ~30 ms a tick; a bigger young generation halves that but costs as much again in cache misses. The next step would be laying bodies out as typed arrays (struct of arrays), which is a much bigger change.
- Everything is the same run bit for bit: s1 and s3 against a reference build (the old code with sorted saves), fresh petri, island and climb dishes with a save and load halfway, and the golden replay (2,491 matches). The six runs carry on from their checkpoints on the new build.

## Zoom buttons (the user)

- **The wheel no longer zooms.** Scroll-to-zoom never felt right (too strong, then too touchy, then it hijacked the page). A plain wheel or two-finger scroll now just scrolls the page.
- **Zoom − / + buttons** in the side panel under show IPs / glyphs, shown only in the Climb (the other views don't zoom). Each press is ×1.25 or ×0.8 around the middle of the view, so what you're looking at stays put. The `+`/`-` keys do the same and now also zoom around the middle (they used to zoom around the top-left corner).
- One `zoomBy(factor, point)` does it all: buttons, keys and trackpad pinch.
- **Pinch stays.** Touch pinch (two pointers) is untouched. Trackpad pinch on desktop arrives as a wheel event with `ctrlKey` set, so that one case is still handled: zoom around the pointer, and stop the browser zooming the page.
- Checked in Chromium on climb3-s2: the view's centre cell is the same after +, + and −; a plain wheel event leaves the zoom alone; a ctrl wheel zooms.

## Crosses, scavengers and the frontier (analysis of the six climb3 runs)

Two kinds of look. A census of checkpoints: shape (crosses, lines, blobs), diet, step, program. And three live runs of 3,000 ticks from the latest checkpoints of s4 (t865k), s1 (t671k) and s3 (t621k), with hooks on death, destroy, eat, bomb and divide.

**Crosses are fat on a tiny program, and they don't breed.**
- The biggest bodies in a run are crosses: in s4, 201 of them, with 154 meat or both-eaters taking 67 of the top 100 spots. A cross is a ~10-cell program at the middle with fat arms: the biggest, 224 cells, has 214 fat. GROW makes the shape: it adds fat at the first free cell in a straight line from the IP, so repeated G in a few directions draws arms.
- Their programs have G (100%, against 2% of other bodies) and mostly no M (27% against 81%). A typical body runs something like `CDKMTx` (collect, divide, armor, move); a cross is that kind of program with GROW in it and, usually, without MOVE.
- Fat weighs double, so pace falls to ~0.05–0.1. Hunger and aging go by pace, so crosses are 20–50k ticks old where blobs are ~2.4k. In the live runs crosses died 10× less often (s4: plant and both-eater crosses had none in 3,000 ticks; meat crosses had 7, all of old age).
- They sit at their step's size cap (64·2^|step|: ~256 at ±2, ~508 at +3) and grow about 2 cells per 1,000 ticks. Their max size stays pinned at the cap the whole time, so they eat enough to stay full and grow fat into the spare room.
- They have no children: 0.00–0.01 living children born in the last 20k ticks per cross, against 0.56 per blob. A divide copies the whole body, and a sessile 200-cell body never finds room for the copy. 181 distinct programs among 201 crosses, almost none shared with living non-crosses: each cross is its own mutant, made over and over by many lineages, and they pile up because each lives so long.
- Plant crosses barely eat: 0.03–0.14 plant meals per 1,000 ticks. At step 2 one plant is worth 100× a step-0 plant and fills a body to its cap. Meat crosses eat 1.5–2 dead cells per 1,000 ticks. Dead cells sink and come to rest on whatever's below: 23 per 1,000 cells on plant crosses (which can't eat them), 8 on meat crosses, 7.5 on plant blobs.
- Long plant lines are GROW mutants that kept MOVE (59% G, 91% M): the biggest is 243 cells, 233 of them fat, pace 0.04, 112k ticks old.

**Meat eaters are scavengers, fed by the climate.**
- Bombing almost never connects: s4's meat blobs tried 231,585 bombs in 3,000 ticks and hit 339 (0.15%). Bites in 3,000 ticks: 438 (s4), 1,079 (s1), 1,884 (s3), across 30–66k bodies. Deaths within the kill window of a bite are a few hundred of tens of thousands.
- In s1 the meat lines do go after plant lines (222 bites, 89 plant lines dying soon after one), but it's a small share of their deaths; freezing is most of it.
- The food is cells that freezing or pressure destroy. A destroyed cell cuts the rest of a limb off from the IP, and the cut part turns to dead cells too. s4 in 3,000 ticks: 65k cut-off cells (nearly all from pressure) and 47k from corpses. Bodies at a step their armor or insulation can't take (a copy error that loses a K or I is enough) get ground into food.
- Rich corpses hardly matter: every diet eats 0.01–0.02 rich cells per body per 1,000 ticks. What shapes the food chain is how much climate damage there is to eat.
- Eating both is the safest diet: both-eater blobs die about half as often as plant-only or meat-only ones. Bodies with no diet (no C or B left) die within a few hundred ticks.

**The frontier: sieges, then explosions, then a meat front.**
- Every run sits for 100k–900k ticks with ~1–2k bodies on each of steps ±1, while step ±2 next door has 8–12k plants standing and almost nobody living there. The barrier is chemistry: step n needs n insulation (up) or n armor (down).
- When a lineage gets there, the step fills in tens of thousands of ticks. s3's step +2 went from 1,013 bodies to 21k between 480k and 500k ticks, then step +3 to 36.5k by 560k. This is the population boom in every run.
- Out there, food stops being the limit. With food 10^|step| richer and the cap only 2^|step| higher, a single meal fills a body. The inner steps die of hunger (step 0/1: starvation is a top cause). The outer steps die of the climate and old age (starved: ~0). Outer bodies live longer and breed less per tick (births 395 per 1,000 bodies per 1,000 ticks at s3's step 3, ~800 at step 1).
- Meat eaters' share rises with each step out: ~0–1% at steps 0 and ±1, ~20% at ±2, 26% at s3's +3, 93% at its +4.
- The newest step is held by meat eaters first: s3's +4 (421 bodies, 93% meat, 96% of their gain from dead cells while 18.8k plants stand there uneaten), s1's +3 at 600k (84% meat), s4's −3 (49% meat, 26% both), s7's −3 (57% both). A likely mechanism (not traced cell by cell): plant eaters one step in, whose cells reach over the line, lose those cells to the cold or pressure. The cells turn to dead cells worth 10^|step| each, eaten by meat eaters camped on the border with one more I or K. On the deep side, dead cells also sink into the lower steps.
- Plants on a new step mostly stay uneaten until plant eaters catch up, probably because the cap is the binding limit and richer food barely helps them.

## Hunger is upkeep (2026-10-18)

The analysis above showed hunger running backwards. It was `pace × √(max size)`, and fat lowers pace about as 1/mass, so per tick a big fat body burned *less* than a small blob. Armor and insulation cost nothing to carry. With food 10^|step| and the cap only 2^|step|, one plant at step 2 (up to 800) refilled a 256-cap body that then burned ~0.009 a tick: one meal lasted ~27k ticks. The user: "we need being big or well armored to require more energy."

The new rule, climb only:
- **Every cell burns, whatever the pace.** A plain cell burns 1 unit a tick, fat ½, armor (K) and insulation (I) 3 (`shellBurn`, `fatBurn`). Each cell burns 2^|step| more for the step it sits in, so a body reaching over a border pays the outer step's rate for those cells.
- **A unit is `stomach / hunger` of max size** (4 / 1,500; `shell` and `fat` are dish knobs too): a full body of plain cells at step 0 lasts 1,500 ticks unfed, about what a 64-cap founder lasted before.
- **The per-step size cap is gone.** It dated from the petri dish's fixed `sizeCap` 64, and the climb doubled it per step to make room for big bodies. The store now grows with the body: max size ≤ 4 × cells (`stomach`, a dish knob, as is `hunger`). Divide still needs 3× the cells, so a parent must be ¾ full to split.
- Pace still sets speed and aging, so slow bodies still live long in ticks; they just have to keep eating through it.
- The burn is summed in upkeep's existing walk of the cells (the one that draws the cold and pressure), so it adds no pass.

First look: a 20k-tick seed-4 sample has 1,239 alive (old rules at 20k: 2,918), all on steps ±1 and 0, biggest 106 cells. Petri and island runs are untouched (golden replay: all 2,491 matches identical).

New runs `climb4-s4`, `climb4-s1`, `climb4-s3` (same queries and seeds as the climb3 bakes) run forever at normal priority for comparison. The six climb3 bakes keep running on the old rules in their already-loaded code. If one restarts it resumes on the new rules, so treat climb3 past a restart as mixed.

### Upkeep hunger, first 340–560k ticks (2026-10-18)

The climb4 runs at 342k (s4), 496k (s1) and 564k (s3), against the climb3 runs (old rules) at the same ticks:

| run | alive, new | alive, old | step +1 new / old | step −1 new / old | beyond ±1 |
|---|---|---|---|---|---|
| s4 | 2,207 | ~4,050 | 1,091 / 1,814 | 918 / 2,069 | none either way |
| s1 | 1,496 | 27,076 | 430 / 1,657 | 874 / 1,667 | old opened +2 at ~300k and had 23k there by 500k; new: none |
| s3 | 1,374 | 25,058 | 1 / 1,916 | 1,230 / 1,939 | old opened +2 at ~480k; new: 2 bodies at −2 |

- **Meat eaters: ~0% in every step, but that's no change.** The old runs were also ~0–1% meat on steps 0 and ±1. Meat only paid on the outer steps, eating the cells the climate destroyed, so with no frontier there's no meat niche yet.
- **The populations are about half, and younger** (average age ~600–900 against ~1,400–1,800): more bodies starve.
- **The frontier is stalled.** Living at step n means carrying n K or I, and each burns 3 × 2^n there: 6 a tick per I cell at +1, 12 at +2. s3's step +1 has all but died out (1–5 bodies since 100k, where the old s3 kept ~1,400). s1's +1 holds 400 against 1,650.
- **No crosses to speak of** (0–2 per run); the biggest bodies are ~130 cells.
- About 30% of bodies count as neither plant nor meat eaters (old runs: ~15%). Not looked into yet.
- **Reading:** armor and insulation cost so much that the steps that need them are thinly held, and the jump to ±2 hasn't happened. It's too early to be sure: the old s4 didn't open −2 until ~850k. s1 and s3 are already well past where the old runs broke through, though.

**Next: separating size from protection.** `shell` (armor and insulation burn, default 3) and `fat` (½) are now dish knobs. Three more runs at normal priority, with the same seeds as the stalled ones:
- `climb4-shell1-s1` and `climb4-shell1-s3`: armor and insulation cost the same as a plain cell, so only size and the 2^|step| climate rate cost.
- `climb4-shell2-s3`: in between.

If the shell=1 runs break out to ±2 around where the old runs did (~300k for s1, ~480k for s3) and the shell=3 runs don't, it's the protection cost that holds the frontier back.

### Upkeep hunger at 0.76–1.44M ticks (2026-10-18, evening)

Nothing has broken out yet. Bodies beyond ±1 at the latest checkpoint, with population:

| run | tick | alive | step ±2 bodies | step +1 |
|---|---|---|---|---|
| s4, shell 3 | 902k | 2,413 | 1 | 1,240 |
| s1, shell 3 | 1,356k | 1,534 | 1 | 526 |
| s3, shell 3 | 1,442k | 1,435 | 0 | 6 (dead since ~100k) |
| s3, shell 2 | 1,110k | 1,518 | 1 | 313 (just recolonised after ~800k of 1–6) |
| s1, shell 1 | 803k | 2,342 | 5 | 1,180 |
| s3, shell 1 | 766k | 3,265 | **38** (8 at 600k), insulation 1.7 | 1,577 |

- The old runs broke out at ~300k (s1) and ~480k (s3), so every new run is far behind, even with shell 1.
- **Protection cost is part of it.** On seed 3, step +1 died out at shell 3 and 2 but thrives at shell 1 (1,577 bodies, more than the old run's ~1,400). shell1-s3 is the only run growing a population at +2, and its bodies there are young (~330 ticks): still being seeded from +1, not yet established.
- **Something else holds the frontier too.** Even at shell 1, populations are smaller than the old runs (old s3 had ~3,500 by 200k) and ±2 is barely held. Likely suspect: the store limit. A 10-cell body holds at most 40, so a plant worth 800 at step 2 only fills it to 40, which burns in ~375 ticks at the 4× climate rate. Rich food no longer buys time, only the right to stay. Next candidate knob: `stomach`.
- Meat eaters are still ~0% everywhere, as expected with no frontier to scavenge.

**Stomach 8.** Stopped `climb4-s3` (shell 3, at 1.44M) and `climb4-shell2-s3` (at 1.11M): both had settled and weren't telling us anything new. Their checkpoints stay. Started `climb4-shell1-st8-s1` and `climb4-shell1-st8-s3` (`shell=1&stomach=8`), at normal priority. A body can now store 8× its cells, so a rich meal buys twice the time. Still running: `climb4-s4`, `climb4-s1` (shell 3), `climb4-shell1-s1` and `climb4-shell1-s3`.

### Breakout in shell1-s3: a 10-cell double-insulated forager (2026-10-18, night)

`climb4-shell1-s3` (shell 1, stomach 4) broke out between 766k and 827k ticks:

| tick | alive | step +2 | step +3 |
|---|---|---|---|
| 700k | 3,336 | 66 | — |
| 800k | 9,275 | 6,034 | 13 (step +3 joined) |
| 827k | 25,178 | 21,018 | 39 |

The old s3 broke out at ~480k, so this is ~300k later, but it's the same kind of explosion.

**What broke out is a new kind of body, not a cross.** 9,919 of the 21k bodies at +2 run one program, and most of the rest are one-cell variants of it:
```
 BC
CMxDm
IxM
```
- `x` doubles its neighbours' traits. The lower `x` sits beside the one `I`, so one insulation cell counts as 2: enough for step +2 at the upkeep of a single cell. The doubled `M`s make it fast.
- B and two C: it eats both plants and dead cells.
- 10 cells, so it's cheap to run, and its store is only 40. It lives by eating often, not by banking.

**Diets flipped.** Step +2 is 78% both-eaters, 7% meat, 12% plants. In the old runs it was 65–78% plants, ~10–20% meat and ~0–9% both when it filled. At +1 it's 38% both-eaters, against ~0% before. With every cell costing upkeep and the store capped, eating whatever's at hand pays.

**The stomach-8 runs** (415k on seed 1, 454k on seed 3) haven't broken out yet. They're still before or at the old runs' breakout ticks, so no verdict. The shell 3 runs (s4 at 1.21M, s1 at 1.78M) are still stuck at ±1.

## Rules 4: upkeep hunger with shell 1 (2026-10-18)

The user picked `climb4-shell1-s3` as the way forward ("much more so than the others"). So:
- **`shell` defaults to 1:** armor and insulation burn like any other cell. Size and the 2^|step| climate rate still cost. `stomach` stays 4.
- **`RULES` = 4,** so the viewer lists only runs on these rules.
- **All twelve bakes stopped:** the six climb3 (old hunger) and the six climb4 tests. Their checkpoints stay on disk, out of the list.
- **The two shell-1 runs carry on as `climb5-s3` (from 835k) and `climb5-s1` (from 1.197M).** Their directories were renamed, their index.json moved to rules 4, and `&shell=1` was dropped from the query (now the default; the saved CONFIG already had it).
- **New: `climb5-s2`, `-s4`, `-s7`, `-s13`** from tick 0, via `./bake.sh <seed>`, whose default prefix is now climb5.
- All six run at nice 19.
- The stomach-8 runs were stopped at ~415–455k, before they showed anything. That question is still open.

## Viewer: live (2026-10-18)

The user asked for a poor man's follow-along of a bake. A **live** checkbox sits beside "go to tick". When it's ticked, the viewer polls the bake's index every 10 s (30 s otherwise) and jumps to the newest checkpoint whenever it's ahead of the screen. The camera and the followed body stay. If it was playing, it keeps playing from there: same rules, same run.
- It's ticked by default when a run opens at its newest checkpoint (no `?t`).
- Any jump back in time (timeline, go to tick, a "go see it" link) unticks it.
- Checked in Chromium on climb5-s2: 50k → 55k → 58k on its own. Going to 20k unticked it; ticking it again jumped back to the newest.

## Rules 5: fat stores food (2026-10-18)

The user's idea: tie how much a body can store to its fat, not a flat multiplier, and lose fat first when starving.
- **A body's store (largest max size) is 4 per cell, 16 per fat cell** (`stomach`, `fatstore`). Fat still burns half a cell's upkeep and weighs double, so it slows the body. Lean bodies stay fast and cheap and must eat often; fat bodies can bank a rich meal and travel or wait on it. Founders start full: the climber's store is 64 (10 cells: 8 × 4 + 2 fat × 16).
- **Starving sheds fat first.** That was already so: `shed` drops the farthest fat cell it can lose without cutting the body apart, and only then other cells. Fat gives nothing back when shed. GROW makes fat for free, so a refund would be a free-food loop.
- `fat` is now a trait (count of fat cells). The store reads it through the cached traits, which are recomputed whenever the body's cells change.
- **`RULES` = 5.** A 20k-tick seed-4 sample: 1,787 alive (rules 4: 1,239), older and bigger. Golden replay: all 2,491 matches identical.
- **Runs:** all six climb5 runs stopped (s1 at 1.25M, s3 at 839k, the fresh seeds at 95–150k), out of the list. New `climb6-s1`, `-s2`, `-s3`, `-s4`, `-s7` and `-s13` from tick 0 at nice 19 (`./bake.sh <seed>` now defaults to climb6).

### Rules 5 at 1.4–1.8M ticks: stalled, and why (2026-10-19)

All six climb6 runs are still on steps ±1 at 1.4–1.8M ticks. Each holds ~3,000–3,600 bodies, more than rules 4 (~1,400–2,400) and close to the old rules 3 at the same stage. Only a handful (1–15) ever sit at ±2, plus s4's brief outpost of 68 at −2 around 800k. Meat eaters are still scarce: both-eaters are a few percent at s4's +1 and briefly 15% at s3's −1, living off the debris of frozen bodies.

**The outposts starve, and it shows up as "crushed".** An instrumented 3,000-tick run of climb6-s4 from 800k, looking at step −2:
- The colonists are `C6SDTMD/ xK .`: an `x` beside the `K` doubles it, so 2 armor from one K (the same trick that broke rules 4's s3 out at +2, on the armor side). They're 10 cells with 1 fat, a store of 52.
- Births 327, deaths 406 in 5,000 ticks, all "core crushed by the pressure". Bodies live ~100–300 ticks.
- But no body with 2 armor took pressure damage: every crushed cell belonged to a body already down to armor 0 or 1.
- They lost it by shedding: 1,405 sheds in 3,000 ticks, including 257 `x` and 148 `K`. After the one fat cell, `shed` drops the farthest cell, whatever it is. A body short of food sheds its fat, then its armor, then gets crushed.
- They're short of food with 11,970 plants standing: they gain ~0.1 a tick and burn ~0.1 a tick (10 cells at 4× for step −2). Each plant is worth up to 800 but fills only the 52 store, and a slow 10-cell body doesn't find the next plant in time.
- At step −1 the same pattern likely hides inside the "crushed" count (4,646, against 577 starved).

So "crushed" and "frozen" in these runs are often starvation in disguise. The outer steps are expensive twice: the 2^|step| upkeep, and the store cap that throws away most of a rich meal. Rules 4's breakout in s3 was a fast forager (`x`-doubled M) that found plants often enough.

## Rules 6: shedding keeps protection last (2026-10-19)

The user picked shedding of the three fixes, and wants to keep the 2^|step| doubling (if it has to give, 1.5× per step, or armor and insulation that compound).
- **`shed` order:** fat, then plain cells, then protection. Protection is K, I, and an `x` or `~` beside one of them. Within each group it drops the farthest cell (by path from the IP) it can lose without cutting the body apart; if none will do, the farthest cell. A hungry colonist now loses its code before its armor: it starves as a starving body rather than turning into a crushed one, and the death counts say so.
- **Same 3,000 ticks of climb6-s4 from 800k, step −2,** old against new shedding:
  - Deaths still all "crushed": 813 old against 839 new. Bodies live a little longer (most deaths at age 200–400, not 100–300).
  - Sheds of `x`/`K`: 405 against 643. They still go, but only after the rest, and there are more sheds in all (3,200 against 1,700). The bodies are just underfed: this buys time, it doesn't feed them.
- **`RULES` = 6.** Golden replay: all 2,491 matches identical (no shedding of code in them).
- **Runs:** climb6 stopped at 1.4–1.8M (out of the list). New `climb7-s1`, `-s2`, `-s3`, `-s4`, `-s7` and `-s13` from tick 0 at nice 19 (`./bake.sh` defaults to climb7).

### Rules 6 at 470–650k: s4 breaks out at +2 (2026-10-19)

Five of the six climb7 runs look like climb6 at the same age: ~2,400–3,200 bodies on steps ±1, a stray few at ±2, almost no meat eaters (≤1%).

**climb7-s4 broke out upward at ~445k.** Step +2 went 13 bodies (440k) → 53 → 88 → 319 → 1,817 (460k) → 4,902 at 468k. The world grew a step (now −2..3), and the run holds 8,556 bodies.
- The colonists are the rules-4 s3 breakout's design again: `Cm MmMD/MIxx`, 9–12 cells. Several M for speed, and one I with two `x` beside it, so 4 insulation from one cell wherever the x's both touch it (the step averages 1.9). They eat plants, and the fat variants (`./Cm MmMD/MIxx`, `Cm MmMD/MIxx.`) are the most common.
- They're fast foragers, which is what step −2's slow armored colonists lacked. Whether the new shedding order helped them get there (keeping the `xx` around the I through hungry spells) isn't measured yet.

### Rules 6 at 812k: s2 takes +2 and +3, with meat eaters and fat whales (2026-10-19)

The user spotted it in the viewer: climb7-s2 at 812k is a forest of long pink lines and T's.
- **The rise:** +2 went 1 body (660k) → 18 (680k) → 308 (700k) → 870 (720k) → 11,656 (740k). The world grew to +3 by 740k, and +3 went 10 (760k) → 76 → 4,603 (800k) → 12,098 at 812k. The run holds 34,619 bodies. Its first +2 colonists at 680k were 39% meat eaters.
- **Diets have flipped.** At +2: 72% both-eaters, 22% meat eaters, 3% plant eaters (+3 is about the same). Meat had been ≤1% everywhere in every rules-5/6 run.
- **Three kinds of body at +2** (from a makeup script, scratchpad `an/comp.ts`):
  - Small hunters, 1–14 cells, mostly meat: `L/IB` and `LD/IB` (one I for insulation, one B to bite) and bare `L` cells.
  - The bulk, 16,000 both-eaters of 15–39 cells: an even mix of fat, M, C, I, D and B, with `x` around.
  - Fat whales: 391 bodies of 100+ cells, up to 344 now (534 at 810k), and over 90% fat. Their store is up to ~4,600 (16 per fat cell), pace 0.03–0.08, and they live 12–48k ticks against ~1,000 for everyone else. They're the long lines and crosses on screen. They bank a meal and wait, which is what rules 5 made fat for.
- Every body at +2 and +3 is of the climber lineage.
- Elsewhere: s4 (the +2 plant-eater breakout) is at 584k with 23,715 alive. s1, s3, s7 and s13 are at 1.2–1.3M and still ~3,000 bodies on ±1.

**Do the whales get eaten?** (The user asked.) A 2,000-tick instrumented replay of climb7-s2 from 812k (scratchpad `an/nibble.ts`), with whale = 100+ cells:
- 421 whales at the start (59,243 cells), 385 of them alive at the end; 20 died of old age, none were killed.
- Bites are rare: 526 in all, among ~35,000 bodies. 468 hit mid-size bodies, 51 small, and 7 whales (4 by meat eaters, 3 by both-eaters).
- But a bite on a whale costs it a lot: 6 of the 7 cut a piece off (a cross's arm, its link to the core gone), 376 cells in all. Most of a cut-off piece dissolves rather than staying as a dead cell, so the biters got little: 71 whale cells were eaten.
- Whales lost 909 cells to shedding over the same span.
- Meat comes from the dead: ~575,000 dead cells eaten, ~84% by both-eaters. ~111,000 were from small bodies that died during the replay, ~2,100 from mid-size ones, and the rest from dead cells already lying there at 812k.

So the meat eaters scavenge, and the whales are effectively out of reach, though a lucky bite can take a whole arm off.

### Rules 6 at 603k: s4's plant eaters turn both-eaters (2026-10-19)

The user saw climb7-s4 blooming with both-eaters in the viewer.
- **Diets at +2:** 0% both-eaters at 520k, then 23% (560k) and 40% at 603k. Plant eaters went 84% → 45%, meat eaters 3–5%. +3 (250–315 bodies) is ~62% both-eaters. The run holds ~24,000 bodies, ~19,600 of them at +2.
- **It's the same body with a mouth added.** The plant eater is `Cm MmMD/MIxx` with fat around it. The both-eaters keep that core (`xmMD/…IxM`) and add one B, plus a second C so C still outnumbers B (more B than C would make it a pure meat eater). Example: `B/C  xmMD/AIxMx./  .C.`. A both-eater gets 0.6 of each food's worth, against 1 for a specialist.
- **The +2 colony is the diver's lineage, not the climber's** (s2's is the climber's): two runs, two founders, the same insulated fast-forager plan.
- **s4 has whales too**, 79 bodies of 100+ cells, over 90% fat and mostly both-eaters. They move 3–5× faster than s2's (pace 0.15–0.4 against 0.03–0.08), from `x`-doubled M cells.

### What the breakout bodies run (2026-10-20)

The user asked for interesting programs in s2 and s4. Traced with scratchpad `an/trace.ts` (draws a body with its IP, then logs what it executes). The IP runs along a body's top row, so most cells are never executed: they're there for their traits (I, x, B, fat).
- **s4's forager** (`Cm MmMD` over `.Ixx.`) loops `m M D C`: push my max size, move that way (mod 4), divide, collect. Its direction is set by how full it is, so every meal turns it. A random walk steered by hunger. The both-eaters run the same loop (`C xmMD`); their B is never executed, it's only there to digest meat. The `x` beside the M doubles its move trait.
- **s2's both-eater** (`CLDM` with a long tail down to `Ix`) loops `C . M D L`: LOOK pops nothing (looks east) and pushes distance and type. MOVE takes the type as its direction and DIVIDE the distance, so what it sees decides where it goes and where its child lands. The tail is the T and spine shapes on screen; its bottom cells are the I and x that give the insulation.
- **s2's whales** run `C m L f ? M G` on a row of fat. `G` grows a fat cell at the end of the body's line in some direction, which makes the long straight arms and crosses. The `?` turns the IP in a random direction, and it then walks dozens of fat no-ops before it gets back to the code. The arms are a delay loop: a whale moves, eats and grows once every few dozen instructions, which keeps it from moving off its food.
- **The commonest small "programs" are scraps:** lone `L`, `D`, `T` or `M` cells, and `L/IB`. These are bodies shed down to the cell under the IP, looping one instruction until they freeze.

### The breakout programs, with pictures (2026-10-20)

The user asked for screenshots, and pointed out that a program isn't just a body's top row: `> < ^ v [ ] r ? _ |` all turn the IP. Fair. The bodies I'd traced all kept the IP on one row, and I wrote that up as if it were a rule. So I measured it: scratchpad `an/turn.ts` watches every body for 300 ticks and flags the ones whose IP ran on both axes. About 1% do: in s2, 1,981 of 212,540 bodies; in s4, 1,317 of 147,817; in the four stuck runs, 14–54 of 4,000–9,000. Most programs really are one row, and the turners are mostly in the two runs that broke out.

The screenshots are from the viewer with **glyphs** ticked. Each picked body is outlined, and the darker cell is its IP.

![s4 at 600k: plant-eating foragers Cm MmMD over .Ixx., with both-eaters (pink) among them](img/s4-forager.png)

**s4's forager** (`Cm MmMD` over `.Ixx.`, blue) loops `m M D C`: push my max size, move that way, divide, collect. How full it is picks its direction: a random walk steered by meals. Its `I` has two `x` beside it, so it counts as 4. The pink bodies are early both-eaters.

![s4 at 746k: both-eaters C xmMD over .IxMxC. with IB on top](img/s4-both.png)

**s4's both-eaters** keep the same loop (`C xmMD`) and add a `B`, here up top beside an extra `I`. The `B` is never run; it's what lets the body digest meat.

![s4 at 746k: C [mMD over CIxMx B, a program that loops through its row and a column](img/s4-turner.png)

**A turner in s4** (picked, right): `C  [mMD` over `CIxMx B`. The `[` (turn left) makes a circuit. East along the row (`m M D C`), turn north and run up the column below the `[` (`x M`, wrapping round), back at `[` turn west and run the row backwards (`C D M m`), turn south down the column (`M x`), then east again. One loop runs the row both ways and the column both ways, so it moves four times and divides twice. Its neighbours are the same body without the `[`.

![s2 at 919k: CLDM bodies with long tails, and Co:TMMD T shapes](img/s2-look.png)

**s2's lookers** (picked, centre): `CLDMK` with a tail down to `@II`. The loop is `L C . M D`: LOOK (east) pushes distance and type, MOVE takes the type as its direction and DIVIDE the distance, so what it sees steers it and places its child. The tail holds the insulation. Around it are **`Co:TMMD`** T's: `T` with nothing on the stack picks a random direction, `: o` copy it twice, then collect, divide that way, and move that way twice. A random walk in strides of two.

![s2 at 919k: C?MTD bodies with long tails](img/s2-random.png)

**`C?MTD`** (picked): `?` turns the IP a random way. East runs `M T D C`, west runs `C D T M`, and north or south finds no other cell in that column, so it spins on `?` until it gets east or west. The row runs forwards or backwards at random.

![s2 at 919k: a 239-cell whale, a cross of fat arms over 100 cells wide](img/s2-whale.png)

![The whale's core zoomed in: CLGTDM where the arms cross](img/s2-whale-core.png)

**A whale** (239 cells, 77k ticks old). Zoomed in, its program is `CLGTDM` where the arms cross; the IP (the dark cell) is out on the right arm. Running west it does `M D T G L C`, then walks ~100 fat cells round the row before it gets back. `T` with nothing on the stack picks a random direction, and `G` grows a fat cell at the end of the body's line that way. So the arms are random growth in four directions, which is why whales are crosses. The column hanging below holds its insulation (`I` at the bottom).

**Turning programs, so far:**
- **Bouncers:** a `[` or `]` at the end of a row whose column has no other cell. The IP turns, can't move, turns again, and comes back. The row runs forwards then backwards (s1's `C6SDT[`, s2's `C[MTDML`).
- **Circuits:** the `[` above, running a row and a column both ways.
- **Random order:** `?` on the row (s2's `C?MTD`, s4's `C  x?MD`).
- **Arm walkers:** 122 of s2's 215-cell meat-eating whales walk down a fat arm, hit a `G` and `]`, turn east to run `C L D`, then `]` turns them south to the next `G`. They grow from the joints.

### Bites on the long arms (2026-10-20)

The user wanted to see bites taken, and asked how the long arms survive when one bite can cut most of an arm off. Scratchpad `an/bites.ts` logs every bite over a replay: 2,000 ticks of s2 from 812k, and 1,000 of s4 from 746k.

**Why arms are rarely bitten: auto-bites can't target them.** `B` bites in two ways:
- **Auto** (empty stack): the nearest foreign cell within 6 holding a glyph the biter doesn't have, never one of its own lineage. At s2's +2/+3 everyone is the climber's lineage, and at s4's +2 the diver's, so there is no one to auto-bite. Arms are fat (`.`), and nearly every biter has a fat cell, so fat wouldn't be a target anyway. s2 had no auto-bites at all, and s4 had 13, all on rival-lineage small bodies.
- **Aimed** (dx dy off the stack): whatever cell is there, kin included. Every bite on a big body was this kind, aimed by whatever numbers happened to be on the stack. In s2, 526 aimed bites hit a body and 4,461 failed.

**When one lands, it can take most of the arm.** In s2, bodies of 40+ cells were hit 18 times in 2,000 ticks. Most cost 1–19 cells, but three cost 85–139 each: 112 → 27, 125 → 10, 304 → 165. s4 had one: 115 → 100.

![A 304-cell both-eater hanging down across the +1/+2 line loses its lower 139 cells to one bite](img/bite.png)

*s2, tick 813,492 → 813,495. A 304-cell both-eater (picked), its core at the top and one long tail hanging down across the line between +2 and +1. One aimed bite from a 21-cell kin both-eater cut the tail just below the line: 139 cells gone. The camera re-centred on the shorter body, so the two frames are lined up by its core.*

![A 112-cell meat eater's long arm vanishes after one bite near its core, leaving scattered dead cells](img/bite2.png)

*s2, tick 812,408 → 812,411, camera fixed. The red line is a 112-cell meat eater's arm. One bite near the core and 85 cells are gone; the grey specks are what's left as dead cells (most of a cut piece dissolves).*

**How the arms survive:** not by being hard to cut, but by rarely being targeted, and by being cheap. An arm is fat: it costs half a cell's upkeep and holds 16 of store, and `G` grows it back for free while the body has the store to fill. The core survives the cut, and a body that loses an arm just has less store until it grows more.

## After a reboot: half-written checkpoints

The machine rebooted mid-run. s1, s7 and s13 were each writing a checkpoint when it went down
and left a 0-byte `.gz`. `--resume` read the last mark and died on it ("unexpected end of
file"). Two fixes in `bake.ts`: checkpoints and `index.json` are written to a `.tmp` file and
renamed into place, so a crash never leaves half a file; and resume walks back to the newest
checkpoint that reads, dropping the marks after it. The three runs lost one checkpoint each
(1,000 ticks) and carried on from 4,436k, 4,642k and 6,324k. s2, s3 and s4 resumed cleanly
(919k, 5,392k, 777k). `bake.sh` now adds `ionice -c3` on top of `nice 19`, so the bakes get
the disk only when nothing else wants it.

## s2 and s4 outgrew the save format

After the reboot s2 and s4 resumed and then died at their first checkpoint: "RangeError:
Invalid string length" in `JSON.stringify(header)`. They had died the same way before the
reboot, which is why they sat at 919k and 777k. The header carried the whole object table,
and 85k bodies (about 4 KB of JSON each with the table's wrappers) is more than the
~512 MB a V8 string can hold. Save format 2 keeps the header small and writes the table
after it, one entry per line, encoded and decoded a few MB at a time. Version 1 saves still
load: every checkpoint on disk is one. Checked on s2's 919k checkpoint: v1 → v2 → re-saved
is the same bytes, and the worlds from v1 and from v2 match byte for byte after 200 ticks.
Saving that world takes about 50 s, and the file is 866 MB unzipped.

## The disk: checkpoints thin out

The disk got to 99%: 209 GB of bake checkpoints, one every 1,000 ticks, never deleted
(climb7-s13 alone was 14,406 files, 58 GB). Two cleanups:

- The 29 bakes from older rules (climb, climb2–climb6; rules 1–5, which can't carry on)
  are deleted, 94 GB. The journal keeps what they showed.
- Bakes thin their checkpoints as they go (`bake-thin.ts`): every one for the newest 100,
  every 10th for the 1,000 before that, every 100th further back, and the first. A thinned
  mark stays in `index.json` with its facts and without its file, so the timeline graph and
  "biggest ever" still see the whole run. The index is saved before any file is deleted,
  so it never names a missing file, and only checkpoint files no kept mark names are deleted.
  `dist/thin.mjs` does the same to an existing bake (with `--dry` to look first), and won't
  touch one that's baking: a bake holds `.baking` with its pid while it runs.

The viewer's timeline snaps to kept checkpoints; any other tick loads the one before and
simulates on. That's slow in the browser (about a tick a second on these worlds), so a link
to a tick deep in an old stretch can take a long while to arrive. Tested on a throwaway bake
saved every tick (1,251 marks, 202 files kept, index and disk agree, resume works), then on
the six climb7 runs: 109.7 GB freed, 334 files kept for s13, all of the index matching disk.
`runs/bake` is 11.5 GB now.

## Memory: the save was the hog

s2 died out of memory with an 8 GB heap at 100k bodies. A pass on s1 (30k alive, 4.9M
ticks) found the world itself small: about 620 MB, 1–2 KB a body plus its cells. Saving it
took about 3.3 GB more, held all at once: the whole world as table objects (1.5 GB), those
as strings (0.5 GB), as bytes (0.5 GB), and the finished buffer (0.75 GB).

Save format 3 streams. The table is written breadth first, so every entry is done when
it's reached and goes straight out; `saveChunks` yields the save in ~1 MB pieces and the
bake pipes them through gzip into the file. The header goes last (only then is the table's
length known), behind a magic first line. On s1: the process grew 110 MB while saving
(3.3 GB before), 11 s; the bytes match the one-buffer save, the reloaded world re-saves the
same, and both still match after 200 ticks. Formats 1 and 2 still load.

## Memory: one slot a birth

The other half of the memory: the body registry kept a slot for every body ever born
(`zoneBodies[zone][n]`). s1 at 4.9M ticks had 36,109,495 slots for 29,648 living bodies;
every dead one pointed at one of three shared records (a lineage's tombstone, one each for
climber, diver, hunter). 8 bytes a slot in memory and ~13 bytes of JSON in every save: most
of the heap, most of each checkpoint, and `allWarriors()` walked all of them (the viewer
calls it on every render).

Now: `bodies`, a Map of the living, the founders, and the dead outside endless dishes; and
for an endless dish's dead only which lineage they were, `deadAs[zone][n]` = 1 + the index
of its tombstone, a byte each while there are under 255 lineages (16 or 32 bits past that).
`warrior(id)` answers as before. `allWarriors()` lists each record once, in id order: the
same list as before wherever there are no tombstones (duels, the GA), and in a dish the
same records without the millions of repeats. Old checkpoints are converted at load.

A trap on the way: the conversion did `delete world.zoneBodies`, and a delete drops an
object to V8's slow dictionary properties. Every tick ran 70% slower (330 against 193
ms/tick) until it set the field to undefined instead.

Checked against the code before: all 2,491 golden duel matches identical on every tick; a
fresh climb (3,000 ticks) and petri dish (4,000) identical in grid, rng, every living body,
dead-id lookups and the record list; s1's checkpoint run 200 ticks on both, identical.
On s1 now: heap 414 → 49 MB, rss 2.7 GB → 0.65 GB, a save 745 → 293 MB unzipped (most
of what's left is the grid's typed arrays) in 2.8 s, ticks as fast as before.

## s2 and s4 on the new code; how the giant fell

s2 and s4 restarted from their first format-3 checkpoints (`HEAP=12288 ./bake.sh 2`, `4`)
on 2026-10-24. Three days on (s2 1.25M ticks, s4 1.19M): no errors, about 3.2 GB each and
flat for two days while the populations levelled off (s2 ~151k, s4 ~124k; they were 8–13 GB
and climbing before the memory fixes). Ticks have slowed with crowding, 0.8 → 1.4 s for s2,
1.2 → 1.5 s for s4. Thinning holds `runs/bake` at about 14 GB. s1, s3, s7 and s13 stay
paused (4.9M, 5.9M, 6.7M, 14.4M ticks).

s2's timeline: ~2,400 bodies and a biggest of 191 from 300k to 700k, then the breakout boom
(2k → 100k by 1M), then one body. Climber·27349073 held the biggest from ~1.03M to 1.124M,
growing 7 cells every 2,000 ticks to 1,447, spread 998 columns wide over 20 rows, its IP's y fixed at
~10,310: it barely moved. Mass 2,880 gives it a pace of 0.019, an action every ~50 ticks.
Nobody had bitten it since tick 976,783.

A replay from the t1,120,000 checkpoint, watching it tick by tick (scratch scripts
`watch.ts`, `cut.ts`): it didn't die when it dropped off the timeline. At t1,124,521 one
bite (`destroy` → `unreached`) cut it at a narrow point: 1,141 cells cut off at once, 388
to debris, 752 gone, 308 kept. It regrew to 360 by 1.128M; by 1.235M it's dead (a
tombstone keeps no cause or tick). The biggest since: ~600–700 cells.
A sprawling giant carries its own weak points: the one bite that cost it 80% of itself.

Loose thread: that tick also had 6,894 births (the ticks around it ~280), then 4,331,
1,948, 1,381, while the population barely moved, so as many died. A coincidence of
something worldwide or the counting; not run down yet.

Noted, not fixed: a tombstone's `home` is the founder's `home` object, and the y-shift
walks every record (`shift(wr.home)`), so a founder's start room may shift twice whenever
its lineage has a tombstone. Only the start-room stats read it.

A correction: I'd been reading the `genome` string in index.json's `biggest` as a genome
length. It's a picture of the body (`genomeOf`): its bounding box, one character per square,
a space where the box isn't the body, `/` between rows. Its length measures sprawl, not
code: the giant's 12,818 characters are 1,447 cells across a 998 × 20 box; s3's 912-cell
biggest at 6.02M had 17,371 for a box 614 × 187. Every cell is exactly one glyph.

## Two weeks on: second booms

All four bakes (s1, s3 restarted 2026-10-27; s2, s4 10-24) ran without an error to
2026-11-09. Where they are:

| | tick | alive (10-29 → 11-09) | rss | ms/tick |
|---|---|---|---|---|
| s1 | 6.25M | 55k → 89k, flat ~87k since ~6M | 2.6 GB | 860 |
| s2 | 1.77M | 153k → 203k, +35k in the last 100k ticks | 4.7 GB | 2,040 |
| s3 | 7.10M | 56k → 110k | 3.0 GB | 960 |
| s4 | 1.67M | 124k → 183k, most of it in one 50k-tick jump, 1.45M → 1.5M | 3.6 GB | 2,170 |

The plateaus each run seemed to reach weren't the end: every one boomed again. New biggest
bodies, each displaced within tens of thousands of ticks: s4 1,607 cells at 1.464M (the
largest so far), s1 1,509 at 6.162M, s3 1,037 at 6.912M. The biggest at any time are
threads: s4's 1,068 at 1.31M was 1,056 × 4, s1's 939 now 928 × 4.

Memory grows with the population, about 20–30 KB of rss a living body: the four use 14 GB of
the machine's 31 (12 GB free). If s2 keeps climbing it'll get tight in a few weeks; s1,
flat, is the one to pause first. `runs/bake` is 24 GB (checkpoints grow with the
population; thinning holds the count), 266 GB free.

## A field survey

[docs/survey.md](survey.md): the species of the four live runs, with pictures. The method: a
census of every living body in 72 checkpoints, body plans at 33, and the newest checkpoint
of each run replayed 200–300 ticks following ~114k bodies. What it found:

- The IP runs only a body's top row (frame row 0) in every common form; the rest is
  anatomy, counted only through its traits. Programs and body plans evolve separately.
- Each run's boom is a new program taking over: s1 `CDmM`, s3 `CMxDm` → `CMDm`, s4
  `CmMmMD` → `CmMD` (blind "sprinters": no SCAN, steered by their max size, 10× the
  founders' pace from off-path `M`s doubled by `x`s, insulation 4 the same way), and s2
  `CLDM` lookers hung on fat masts (77% of s2, steps 5–6). The sprinter evolved three
  times; s4's Divers became sky creatures with it.
- Giants are growth mutants: a `G` in the code row, 97–99% fat, poles or threads by the
  direction on the stack.
- Husks (no `C`, can't eat) are 12–25% of every run: what the cold and starvation leave.
- No predation: one lineage per run, auto-bite spares kin, zero bites in the replays;
  bitten-to-death is ≤0.02% of all deaths. Cold is 82–99.5%.
- Climbers and Divers coexisted through each quiet era (s3 level at 1,823 each at 4M);
  the boom forms swamped that. Hunters were gone by 100k–1M.

The survey scripts (survey.ts, classify.ts, render.py, chart.py) live in the session
scratchpad, not the repo.

## Combs in s2 (2026-11-14)

s2's biggest body today isn't a single thread. It's a mast with two `G`s that grows two threads side by side: 885 cells, teeth 409 and 461. The code row has a turn (`v`, `^` or `|`), so the IP runs the whole mast and passes both `G`s on every loop. That keeps the teeth about equal in length. The form isn't new to s2. A two-`G` comb has been s2's biggest body at 40% of checkpoints since 945k, with 14 different combs holding the title since 870k, under both sprinter and looker heads. It's nearly absent elsewhere (1% of s3's checkpoints, none in s1 or s4). It's written up in the survey, which now has a "New finds" table to log forms as they turn up.

## An ecology scan (2026-11-14)

New tool: `dist/ecology.mjs <checkpoint>` (and `./ecology.sh 1 2 3 4` for each run's newest checkpoint). It replays 200 ticks with the world's interaction methods wrapped on the instance: `opBombAt`, `opWrite`, `die`, `destroy`, `toDebris`, `sink`, `opCollect` and `opShift`. It reports bites, writes, whose dead cells get eaten, blocked moves and pairs that move together, all by body plan. It also has a "who's good for whom" table: bodies touching each kind of neighbour against the same kind alone on the same step, scored as survival plus children, with a Welch z.

Bugs on the way:
- The dead are looked up as their lineage's tombstone (`w.warrior(id)` after death), so they all looked like one fat-only plan. The tool now keeps every body it meets.
- Newborns that freeze in their first tick lose their cells one by one before `die`, so the tool now takes a plan in `destroy`.
- The first z used the baseline's spread alone and blew up (z 3,000) when every exposed body had the same outcome.
- Whole plans split too finely to meet (s2 has 92,000), so the matrix groups by code row.

Findings, written up in survey.md: the earlier replays (common plans only) said there were no bites or writes. In fact rare mutants do both, nearly always to kin:
- `W` vandals write fat or `@` into their parent or child. In s2, `CTDW` mutants write turn arrows into their children.
- Once, in s4, a Diver sprinter (`CmM]`) killed 3 relict Climber grazers.
- Crowding hurts in every run.
- `G` growers hurt the bodies they touch by 0.3–0.5. In s2 they cause 3× their share of blocked moves.
- Husks touching the living do better, unexplained so far. The next check is whether it's age.

## Discovery every 12 hours (2026-11-14)

Robby: "I want to check every 12 hours and search for new things and document it. Let's discover all the things."
The ecology scans had also squeezed lilg's memory, with two of them at once beside four bakes, so this does two things.

- **`ecology.sh` is safer.** Scans queue on a lock, so only one runs at a time. Each waits until 10 GB are free (`NEED`). Each logs its peak memory and time. The report JSON keeps only the top 2,000 scavenging and blocking pairs, which shrinks a report from 250 MB to a few MB.
- **`novelty.mjs` keeps a ledger** (`runs/ecology/known.json`) of everything seen, keyed mostly by code row. For each report and index mark it hasn't read, it lists what is new everywhere, what is new to that run, and records, flips and swings. The things it tracks:
  - common species and plans;
  - bites (10+ in a scan), kills (3+) and writes (50+ into 3+ bodies), by row pair;
  - glyphs written into others;
  - good/bad-for pairs (\|z\| ≥ 3) and sign flips;
  - death causes and share swings;
  - speed records and the share that never moved;
  - giant records, rows and shapes (thread, blob, sprawl);
  - ±25% population swings.
- **Tuning.** The first try listed every one-off mutant that killed once. The thresholds above keep it to things with a count behind them. The ledger was started from today's eight reports, so the first round reports only what's new since.
- **`discover.sh`** runs a round: it scans 1 2 3 4, then runs novelty into `runs/ecology/new-<date>.md`.
- **Schedule.** A Claude session job runs a round every 12 hours. It reads the list, looks at the candidates in the viewer, writes up anything real in the survey (with a New finds row and images), and commits.

## Discovery round 1 (2026-11-15 morning)

This was the first scheduled round. It scanned s1 6.616M, s2 1.897M, s3 7.423M and s4 1.835M, one at a time, in 50 minutes. Peak memory was 4.1, 12.3, 4.6 and 8.8 GB. s2 sits right at its 12 GB heap cap, so it may need `HEAP` raised as it grows.

**Real find: lookers in s4.**
- `CLMD` is the s4 sprinter's staircase with `m` turned to `L`.
- It grew from 1.6k bodies at 1.5M to 17.8k at 1.835M.
- It leads the way onto step 6: 1,321 lookers live there against 112 sprinters.
- It's convergent with s2's `CLDM`. Written up in the survey (Lookers in s4).

**The rest of the list was variations on known finds:**
- vandals writing fat, or `1`, into kin;
- `D→B` biter mutants biting kin;
- growers and stuck mutants doing worse beside their parent species;
- husks doing better beside the living.

Some good-for/bad-for pairs sit near |z| = 3 and flicker in and out of the list.

**Detector fix.** Novelty counted species from the top 40 plans only, and `CLMD`'s 15k bodies are spread over hundreds of plans. Ecology reports now carry body counts by code row (`species`). Novelty flags any row with 1% of the bodies, and any row that rises 1.5× or halves between looks. The report header now uses local time.

## Discovery round 2, and s2's crash (2026-11-15 evening)

**s2 crashed at 2:36am, just after 1.897M.** The log showed `TypeError: Cannot read properties of undefined (reading 'delete')` in `setOwner`, called from a copy-delete mutation in `opDivide`.
- **Cause:** body ids passed 2^31. An id is `n·64 + zone`, and s2's busiest zone has had more than 33 million births. The board kept owners in an `Int32Array`, so the newest child's cells held a wrapped, negative id that had no cell set.
- **Fix:** `owner` is a `Float64Array` now. Loading a checkpoint unwraps any value below `DEBRIS` by adding 2^32. That's a small load-time repair, but without it s2 would be lost.
- **Checks:**
  - Nothing else changes: s7 run for 1,500 ticks on the old build and the new one gives the same hash (with owners turned back to Int32 for the hash).
  - `check.mjs`: all 2,491 golden matches are identical.
  - It costs 4 more bytes a cell for the owner array.
- s2 is restarted from 1.897M on the fixed build. The other runs will reach the same limit when one zone passes 33M births. It saved 1,898,000 at 9:35pm and runs on, past the crash.

**Round 2** read s1 6.65M, s3 7.452M and s4 1.85M. s2 was still on its old checkpoint, so it was skipped. Scan peaks were 4.1, 13.0, 4.5 and 8.3 GB; s2 needed the new 14 GB cap.
- **A second hunter.** s3's `CMx]m` is a deep Climber sprinter whose `D` became `]`. Its IP turns south onto the `B` below, and the empty-stack bite finds the relict Divers' `C4SDTMD` grazers: 13 bites and 4 kills. It's the same mutation as s4's `CmM]` hunter, and both hunted the other lineage's relict. Written up in the survey.
- **Lookers and sprinters.** Sprinters touching s4's lookers did 0.44 worse, at z −3.0, which is just at the bar. Noted in the looker section as one to watch.
- The rest was known: kin-biting mutants, vandals, husks.

## Discovery round 3, and scans in half the memory (2026-11-16)

**The s2 scan was OOM-killed** at tick ~190 of 200, at 7:35am. Nothing else died. The bakes, s2's included, run on. It had been the riskiest part of a round: 13.7 GB at its peak, next to bakes that take 2–8 GB each. Robby asked if there was a lower-memory way, and there were two:
- **Loading:** a load held the checkpoint about three times over: `gunzipSync`'s chunks, the buffer it joins them into, and a `slice` copy of every array in the world (s2's checkpoint is 3.8 GB unzipped).
  - `readSave` (`src/readsave.ts`) inflates straight into one buffer the size the gzip trailer gives.
  - `loadWorld(bytes, true)` makes the world's arrays views onto that buffer, not copies. Only the tools that replay a while and exit use it (ecology, diet). A bake still copies: once the board grows, a view would keep the old arrays pinned in the buffer for good.
  - s1's scan peak went from 4.3 GB to 2.8 GB, and its report came out byte for byte the same.
- **Heap cap:** the rest was garbage. The scan's live heap at the end is about 2.7 GB, but with a 14 GB cap V8 let it climb past 5 GB before it collected. `ecology.sh` now caps the heap at 6 GB.
- **Together:** s2's scan peaked at 8.5 GB instead of 13.7, and took 23 minutes instead of 29.
- Scans now log heap, buffers and RSS with each progress line.

**Round 3** read s1 6.68M, s3 7.478M, s4 1.863M, and s2 1.914M (rescanned in the evening).
- **T-crawlers (s2).** `Cx:TMMD` is the crawler with a `T` for its `m`, so it walks at random, not steered by how full it is. It's 5% of s2 and lives on step 3, one step above the crawlers. It's been there since at least 1.0M (the README's "T shapes"), but the survey never had it. It was flagged now because s2's reports had no species counts until this one. Written up in the survey.
- **Giants with new rows:**
  - s4's biggest, `mvD` (a forager whose `M` became `v`: its IP turns down to `C G` and it grows a thread, 1,132 cells by 1.874M);
  - s1's `^DmM`;
  - s3's `:G`.
  
  All are the known giant route: a turn into a column with a `G`.
- **Noise:** the rest of the good-for/bad-for pairs were a row next to a piece bitten off it (`CLMD` and `LMD`, `C4SDTM` and `C4SDT`, `CMxDm` and `MxDm`), and `CmM$`, a sterile `D → $` mutant.
- **Unchecked in s2:**
  - looker rows without their `M` (`CLD` 4.0k, `LD` 2.8k, `L` 2.1k);
  - a few kills between sprinters (`C[DM`, `C^DM` on `CLDM`);
  - `CLWM` writing turn arrows into its kin.

  These are for next round, once a second s2 report shows whether they're steady.

**Detector fix.** Novelty skips a good-for/bad-for pair when one row is part of the other: that's a bitten piece, not a relationship.

## Discovery round 4 (2026-11-16 evening)

Read s1 6.71M, s2 1.915M, s3 7.504M and s4 1.876M. All four scans ran in an hour, s2 peaking at 8.6 GB.

**Hungry lookers shed their row (s2).** Last round's open lead was looker rows without their `M` (`CLD`, `LD`, `L`, `CL`), steady at about 10,400 bodies across both s2 scans. They're not mutants:
- **Parents:** a `CLDM`'s children include `CLD`s, and a `CLD`'s children are more often `CLDM` than `CLD`. That's too often for copy errors, and climb runs have no copy inserts or deletes.
- **Replay:** a 30-tick replay that watched each looker's row-end cell caught 42,000 of the 131,000 `CLDM` losing their `M`, one cell, the slot left empty. Not one grew it back.
- **Cause:** shedding. When hunger brings a body's max size below its cell count, `shed()` drops fat first, then code, farthest from the IP first, keeping the body connected.
  - A looker's fat is all inside its mast, and its foot (`I`, `x`) is protected.
  - So the ends of its row go first: `CLDM` → `CLD` → `LD`/`CL` → `L`.
  - A parent sheds after dividing, which is why a `CLD` has `CLDM` children.

Written up in the survey with pictures.

**T-crawlers** do worse beside their own row in both s2 scans (z −3.2), and `CTDM` does worse beside them (z −2.4, then −3.8). It's noted in their section as one to watch.

**Noise:** the only other pairs were `CDmM` crowding s1's relict `C4SDTM` (z −3.5), and `CmM3`, another sterile `D` mutant.

**Detectors:**
- Novelty now skips good-for/bad-for pairs with a sterile copy of the other row (one glyph different, and that glyph was the `D`).
- It labels a common row that's part of a commoner one as "likely what's left after shedding or a bite", instead of listing it as a new species.

## Discovery round 5 (2026-11-17 morning)

Read s1 6.744M, s2 1.926M, s3 7.533M and s4 1.891M, in 53 minutes, with s2 peaking at 8.6 GB.

Nothing new this time. Every flag was a known kind turning up in a new mutant:
- **Vandals:** `WmMD` in s4 writing fat and `0` into its kin.
- **Kin-biters:** `BTDM`, whose `C` became `B`, biting its siblings; `CLBM` biting a grower.
- **Growers smothering:** `CGDM` is bad for the shed `CLD` lookers (z −7.1).
- **T-crawlers:** another crowding pair (`C::TMMD` on `Co:TMMD`, z −3.4), as noted last round.
- **The rest:**
  - s1's relict `C4SDTM` and `C6SDTM` now compete;
  - s3's fastest mover yet is `MxD`, a husk;
  - s3's `Gfs` giant grows the usual way;
  - two new top-10 plans are mast variants of known rows.

**Detector:** novelty now tags each bite, kill, write and good-for/bad-for line with the known kinds its rows look like, so a round's list can be skimmed for what isn't one. The kinds are:
- vandal (`W` in the row);
- grower (`G`);
- biter (`B`);
- hunter-like (no `D`, and a `[` or `]`);
- husk (no `C`);
- sterile (no `D`).

## Discovery round 6 (2026-11-18 evening)

Three round prompts queued up while the session was logged out. One round covered them all. It read s1 6.848M, s2 1.961M, s3 7.625M and s4 1.938M in 87 minutes, with s2 peaking at 9.5 GB.

Nothing new:
- **`C6SDTM` grazers:** their plans entered the top 10 in s1 and s3. That's the relict scanner with SCAN type 6 (either resource) instead of 4 (size). It has been steady at about 2,000 in s1 and 1,700 in s3 through every scan, and the survey already notes s1's `C6SDTM` colony.
- **s1's husks rose:** `D` 693 → 1,220 and `Dm` 1,176 → 1,774, as the population went from 94.9k to 98.0k. One to watch: s3 has held 9.5k `Dm` steadily.
- **The rest:**
  - a hunter-shaped `C]DM` killing four `CLDM` in s2 (all one lineage there, so its bites must be aimed by stray numbers);
  - a vandal and a sterile biter;
  - giants whose code rows are pieces (`%`, `8`, `C1GM`);
  - two flips that sit near the bar.

**Detector fix.** A bitten or shed piece needn't be a substring of the whole: `CMD` is `CLMD` without its `L`. Novelty now tests for a subsequence, for both the good-for/bad-for filter and the species label.

## Discovery round 7 (2026-11-19 morning)

Read s1 6.865M, s2 1.966M, s3 7.641M and s4 1.946M in 87 minutes (s2 peaked at 9.7 GB).

Nothing new:
- **Three "new" top-10 plans** (`CDmM+BCIMMxxxxx` in s1; `CMDm+BCIMnxxxx` and `CMDm+BCIMnnxxxx` in s3) are the sprinters with a few more or fewer tail cells than plans already seen.
- **s1's husks** kept rising, more slowly: `D` 1,220 → 1,304 and `Dm` 1,774 → 1,900, at 98.3k bodies.
- **The rest are known kinds:**
  - s2: a `Co:vMMD` biting its own lineage's grower `CoGTMMD`, `CLDB` biters killing each other, and two vandals;
  - s3: a vandal;
  - s4: a `CLMB` biter killing `CLMD`;
  - two good-for/bad-for flips near the bar.

**Detector fix.** A top-10 plan is no longer listed when it only has more or fewer of the same off-row glyphs than a plan already seen (same row, same set of tail glyphs). It still goes in the ledger.

## Discovery round 8, and seeds 1, 3 and 4 on the fixed build (2026-11-19 evening)

**Restarts.** Robby asked to move s1, s3 and s4 onto the build with the id fix (owners in a Float64Array). Each resumed from its newest checkpoint (6.885M, 7.658M, 1.955M).
- **Memory.** The new processes came up 1.5–4 GB bigger each, and swap filled while the round's scans waited. Two causes:
  - the wider owner array (8 bytes a tile, not 4);
  - the unzipped save left over from loading, which V8 under a 12 GB cap doesn't hurry to collect.
- **Fix.** Bakes now call `gc()` right after loading (`bake.sh` passes `--expose-gc`). That saved about half a GB each.
- **Seed 4** sat out the round to make room and restarted after it.
- **Total.** All four bakes now take about 22 GB, against about 16 GB on the old build.

**Round 8** read s1 6.885M, s2 1.973M, s3 7.658M and s4 1.955M in 89 minutes (s2 peaked at 9.6 GB).
- **The one candidate:** s4's grower `CmGD` did better beside seven different rows. A scratch count on the checkpoint showed that touching growers are much bigger and older than lone ones. Size makes a body touch more and survive the replay, so it's a confound (survey, under the ecology scan).
- **Husks re-checked:** s4's husks show no such size gap, so "husks do better beside the living" stays unexplained.
- **The rest are known kinds:** biters (`CBLM` killing sprinters in s1, `BM` killing `C4SDTM` in s4), a `C8M]` hunter-like biting its own lineage, a vandal and near-bar flips.

**Detector.** When one row has the same significant effect from three or more different partners, novelty now writes one line for the row instead of one per pair. The line says "mostly growers" (or whichever kind) when two thirds of the partners are one kind, and "touching anyone against being alone" otherwise. Bitten-off pieces and sterile copies are dropped before counting.

## Discovery round 9 (2026-11-20)

The first round to pause a bake. With all four on the fixed build only 6 GB was free, so the round waited from 7:47 until Robby said to pause one. `discover.sh` now stops seed 4's bake before the scans and starts it again after them, even if they fail (`PAUSE=` to skip). Seed 4 came back at 1.976M, nothing lost.

Read s1 6.932M, s2 1.990M, s3 7.702M and s4 1.976M. Nothing new:
- **Speed record:** s1's `M+IMxx` moved 1.64 cells a tick net, the fastest in any run. It's a sprinter's piece with no `C` or `D`: a husk that only moves, with its `x`s doubling the `M`s (pace above one action a tick, as in the survey's sprinter anatomy).
- **Watch: s2's `CommMMD`** (a crawler variant) doubled, 502 → 1,030 (0.5% of s2).
- **The rest are known kinds:**
  - hunter-likes (`CM[6`, `C5]m`) biting and killing s3's sprinters, and a biter in s4;
  - a steerer (`WTDM` writing arrows into sibling `CTDM`s);
  - giants on piece rows (s3's `` `T ``, s4's `Cm[D` turner);
  - near-bar flips.

**Detector:** speed records now carry the known-kinds tag, so a husk record says so.

## Discovery round 10 (2026-11-20 evening)

Read s1 6.938M, s2 1.992M, s3 7.708M and s4 1.978M in 46 minutes. The pause worked unattended: seed 4's bake stopped for the scans and came back after them. Nothing new:
- **Sibling one-offs:** a husk `ADm|` biting `CDmM` (all one lineage), a `C[DM` biting `CTDM`, and a vandal `CWDM` blanking three sibling `CLD`s.
- **Husk commensalism again:** s1's `DmM` does better beside the sprinter `C4SDTM` (z 3.0, at the bar). It's the same unexplained pattern as before.
- **Near-bar churn:** an `CfmmMMD`/`Cf:mMMD` amensalism and a flip in `CLD`/`CLGM`.
- **Watch items:**
  - s1's husks hold: `D` is about 1,700 and `Dm` about 2,150.
  - s2's `CommMMD` fell back, 1,030 → 905.
  - Every seed's top rows are flat across the last three checkpoints.

No new detector: nothing slipped past this round.

## The husk puzzle, explained (2026-11-20 night)

Robby asked for a proper chase of "husks do better beside the living". Three subagents worked on it: one read the rules, one dug through the data, one ran an experiment. Seed 4's bake was paused for about three hours to make room. The scratch work is in the session scratchpad's `husk/` folder.

- **We had it backwards.**
  - The ecology table's "A on B" column is the effect on B. The husk row is often the A, so every husk row's + was on the living partner.
  - A husk's own score can't move: nearly all of them die within the replay, and none has children.
  - Also, `C` is COLLECT, not copy.
- **Rules.** Cold and pressure are checked per body against its own cells, and nothing passes energy between bodies. So a neighbour can't warm, shield or feed a husk.
- **s2: the lookers eat their dying kin.**
  - Lookers touching a husk `L` gain +0.40, all of it in births. The husk is always a relative of the same lineage, and it dies, nearly always within 50 ticks.
  - Lookers that ate its corpse gain +0.74; those that didn't, −0.34. The gain survives matching on step, size, fat, age and local food.
  - In the experiment, making the husks vanish at t0 wipes out the gain (births −0.17, z −8). Turning them into dead cells at t0 raises it (+0.24). So it's the corpse as food.
- **s1 is a confound.** Vanishing s1's husks changes almost nothing, because its neighbours eat only an eighth as much corpse as s2's. The +0.11 births comes from fast-paced strains sitting in husk-dense patches, and matched on those it's 0. Tonight's `DmM`/`C4SDTM` row is a false hit: the grazers can't eat dead cells.
- **Open: feeding also cuts cold deaths** (core-frozen deaths fall 15–30% when fed), and why isn't worked out.

**Fix for the misreading.** `ecology.ts`'s table now heads its columns "B's score beside an A" and "A's score beside a B". Novelty's lines name the body that gains: "`C4SDTM` beside `DmM` +0.35".

## Mystery night (2026-11-21)

Robby: "keep trying to figure out mysteries!" Subagents took one mystery each. All four bakes were paused from about 1:30am for the memory (s1 6.948M, s2 1.996M, s3 7.717M, s4 1.979M). One agent swept the survey, journal and scan reports for open questions; the rest are in the survey.

**Solved:**
- **Cold deaths are hunger.** A starving body sheds cells, keeping protection till last. Once it sheds its `I`/`x` its IP cell freezes in a few ticks, which counts as "core frozen". Filling the store of half of s1 cut those deaths by a third, and the freeze formula predicts the result to 0.2%.
- **Height sets the pace of life.** Survival against births across plans is the step, not pace. A divide halves the parent's store, which starves it at high steps; blocking divides raised survival. s2 dies four times faster only because it lives highest.
- **s4's famine** was a surge of lookers onto step 6.
- **Breakouts** are single meadow foundings. s7 went down because divers drop children south. s13 isn't missing anything and is probably just unlucky.
- **Grazer convoys** are two grazers chasing the same plant, not kin. Blinding one's scan breaks the pair; shifting its phase doesn't. It costs them half their births. Sprinter convoys are a real lockstep, since heading is the store mod 4.
- **East travellers:** popping an empty stack gives 0, which is east. The table picks out mutants with a stuck heading.
- **Grazer one-way competition** was noise. `C4SDTM` and `C6SDTM` are the same program on climb boards, and what's real is plain crowding. That makes the third false positive from the ecology table, after the `DmM`/`C4SDTM` row and the backwards husk reading. A separate agent is calibrating the ecology z.
- **`@` deaths** match the copy-error rate.

**Methods that worked:** paired interventions on a loaded checkpoint, i.e. change half the bodies and replay the same world (determinism checked: two control runs matched on all 77,732 bodies). The baseline was an RNG-only change, because any pair selected on one replay regresses toward the mean. The kill path was `World.kill` with `CONFIG.corpse` 0 or 1.

**Still open:**
- the old-age bump in s4's `CmMD` at 1.88M;
- why s2's `:` is giving way to `m` in slot 1;
- s1's husk rows reshuffling.
The list is in the session scratchpad at `m2/mysteries.md`.

**Measure.** "Survived + births" counts a child that dies like a survivor, and 65–88% of children die within the window. The lineage's living mass at the end, compared within a step, would be a better ecology fitness. Not adopted yet.

**The ecology z, calibrated** (subagent, the same night).
- **How loose the old z was.** Fake partners drawn from whole tiles of lone bodies, so the true effect is 0, crossed |z| ≥ 3 in 0.7–1.4% of tests, against the 0.27% chance should give. Groups of n 20–49 were worst, at 1–2%.
- **Why:**
  - confounds (size, pace, husk-dense patches);
  - clumps of kin that share their fate;
  - groups that all scored the same, so their spread was 0 (32 of 32 growers surviving read as z 6).
- **The fix,** in `ecology.ts`:
  - lone bodies are matched on step × size quartile × pace tercile × husks within 10 cells, falling back to coarser groups when fewer than 20 fit;
  - the standard error is clustered by 64×64 tile and read as a t with tiles − 1 degrees of freedom;
  - a group's spread is never allowed below the lone bodies' spread.
- **Result:**
  - The false rate is 0–0.55%, and significant pairs fall 48 → 27 over five checkpoints.
  - **Dropped:** `C4SDTM`/`DmM`, `CDmM` beside `D`/`Dm`, and the s2 groups that all scored the same.
  - **Kept:** growers smothering (z −11 to −17), crowding by own kind, and s2's lookers beside husks (+0.32, z 4.7). The lookers' gain shrinks because lone lookers near husks eat corpses too.
- **Replication** across two scans was rejected as a second test: consecutive z's correlate 0.7–0.95, so confounds replicate too. If noise persists, a 3.5 bar is the next lever.

## Speed round 3 (100k bodies, 2026-11-21)

Two lines of work at once, merged after: hot spots (CPU) and memory and garbage. Benched on climb7-s1 at t6942000 (98k bodies, 2000×18820 cells, a billion births), 100 ticks, `bench.mjs`, CPU ms/tick, with the bakes running. Every step gives the same end hash (`daa73a0a43769d72`). Bench now reports rss after the run, once V8 has let the save's bytes go (it frees big buffers a few seconds after a collection).

**Combined (the merge), two runs each, in turn under one lock:**

| checkpoint | main | merged | merged + semi64 (bake.sh) | rss main → merged + semi64 |
|---|---|---|---|---|
| s1 t6942000, 100 ticks (`daa73a0a43769d72`) | 1,256 / 1,272 | 794 / 787 | 722 / 727 | 2,073 → 1,416 MB |
| s3 t7717000, 60 ticks (`0b72f6d57c619872`) | 1,343 / 1,297 | 850 / 796 | 804 / 771 | 2,342 → 1,537 MB |

So −43% CPU and −32% rss on s1, about the same on s3. Hashes unchanged; golden 2,491 identical; eight fresh dishes (petri ×3, island ×2, climb ×3, one with forced steps up and down), run straight and with a save and load halfway, hash every 1,000 ticks, all the same as main's build.

### Hot spots

A profile showed 1.1M instructions a tick, nearly all `CMDm`-style loops: 288k shifts (71% succeed), 257k collects (99.4% find nothing), 285k divides (fail on the size check).

| step | CPU ms/tick |
|---|---|
| start | 1,204 / 1,203 |
| upkeep: step by row, a body's burn sum kept while its codes are, no narrow reads in a climb | ~6% off (A/B pairs) |
| shift checks the leading edge only, moves owners on the two edges, refills its cells in place | |
| collect: food counts per 8×8 block say "nothing near" without the board | 877 / 958 |
| advance's answer and collect's column extent kept per shape | |
| shed: articulation points from one DFS | |
| a busy byte per cell for shift's check and scan's sweep | 765 / 789 |
| step tests M, D, m, C first; shed keeps one map | 749 / 749 |
| the climb's regrowth on the busy bytes | 743 / 747 |
| a dead-cell bit, for collect's neighbour test and dead-cell scans | 729 (one run) |

(Two rounds, run in turn under one lock; the steps without a number were only timed alone, in noisier runs.)

A bigger world, climb7-s4 at t1979000 (198k bodies), 50 ticks: 2,653 → 1,702 CPU ms/tick, same hash. Its save is past 2 GB, more than one `hash.update` takes, so this was hashed a chunk at a time from `saveChunks`.

- **Caches, not state.** The per-world ones (step by row, food blocks, busy bytes) sit under a symbol, so saves skip them, and are rebuilt when the grids are new arrays (a step joining) or the terrain changes. The per-shape ones (edges, advance's next cell, column extent) live on `Cells`, kept while `sorted` is the same array: a shift moves it in place, any other change makes a new one.
- **Exactness.** The burn sum is exact while the burn factors are dyadic (they are: 1, ½), so 2^|n| × the sum is the same bits as the per-cell sum. Other factors fall back to the per-cell loop. Shed's tried cells still end at the end of the set in the order tried, as when each was taken out and put back.

### Memory and garbage

| step | CPU ms/tick | rss MB |
|---|---|---|
| start | 1346 | 2180 |
| the dead (`deadAs`) in pages | 1357 | 1637 |
| shift rewrites its cell list in place; sorted lists without an iterator; divide tries without x/y arrays; unreached and shed mark in scratch | 1105 | 1237 |
| `ripe`, `flesh`, `narrow` in pages | 1113 | 1050 |
| upkeep walks the living list unfiltered | 1127 | 1038 |
| + `--max-semi-space-size=64` (now in bake.sh) | 997 | 1133 |

(Two runs each, other work on the machine.)

- **`Paged`** (`src/sim/paged.ts`) is a typed array in pages, where a page whose entries are all one value is just that number. It reads and writes like the array (`get`/`set`, values rounded as the array would store them) and saves as the array: same table entry, same bytes. So checkpoints load and save unchanged.
  - `deadAs` was 944 MB of bytes, one per body ever born. 85% of its pages are one lineage's dead, so it's ~150 MB now, and it grows far slower than births.
  - `ripe` (Float32, 150 MB), `flesh` and `narrow` matter only at plants and dead cells, and a climb never computes `narrow`, so upkeep skips its reads (`isZero`). Together they were 220 MB; now a few tens.
  - Viewers and `diet.ts` read `ripe` and `flesh` with `get()`.
- **Garbage was 183 MB a tick.** Found with V8's sampling heap profiler, counting collected objects too (`HeapProfiler.startSampling` with `includeObjectsCollectedBy*`). The sources:
  - `Cells.clear()` drops the array's store, so every shift regrew its body's list: 67 MB.
  - Divide tries mapped x/y arrays and spread them into `Math.max`: 43 MB. 290k tries a tick, 1.5k succeed.
  - `Array.from(Int32Array.from(..).sort())` for sorted lists walked an iterator: 21 MB.
  - unreached/shed allocated a Set, a Map and copies per try. Shed also took each candidate off the board and back, re-sorting each time.
  - Now about 40 MB a tick. Of that, opDivide still accounts for 15 MB; not pinned down.
- **The living list.** Filtering 98k bodies is a large-object allocation straight into old space. It happened ~2.6 times a tick: upkeep's copy, plus a divide try after any death. Upkeep now walks the list as it stands, with the same bodies in the same order. A divide try filters only when the cap could be near, and dishes have none.
- **GC flags.** Even at 40 MB a tick, a tick's survivors get promoted and then die. That brought a 100–250 ms mark-compact every few ticks. A 64 MB semi-space lets them die young, for 12% less CPU and ~100 MB more rss. 128 MB is no faster and costs 230 MB. `--heap-growing-percent=100` adds a little on top of semi64 (2 runs, within noise). `--initial-old-space-size=2048` costs 500 MB.

### The merge

- **Shed** takes both: the BFS marks by place in the sorted cells (memory's scratch, no Map), and keeps each cell's queue place there for the articulation-point DFS (hot). A body that isn't one connected piece from its IP falls back to trying each candidate with unreached's skip and moving it to the set's end.
- **Shift** is the hot version (owners change on the two edges only, busy bytes kept); it already rewrote the cell list in place.
- **Narrow:** the hot side's "any narrow cell" scan read the grid as an array; with `narrow` paged it's `isZero()`.
- The caches see every write: `ripe` and `flesh` aren't in the food blocks or busy bytes (those are of `owner`, `resource`, terrain), and resource writes go through `setResource`.
- **rss:** the merge's heap is 295 MB to the memory side's ~176 at s1, most likely the per-shape caches (typed arrays on each body's `Cells`). That's the CPU side's price, ~120 MB.

**Where it stands** (s1): 1,256 → 722 CPU ms/tick, rss 2,073 → 1,416 MB.
- The grids are most of the memory now: `owner` 301 MB (Float64), then `code`, `resource`, `terrain`, `step` and the busy bytes at 37 MB each.
- What's left of the CPU is each body's first touch (the body, its `Cells`, its arrays) and the destination cells of a shift: cache misses on a 37M-cell board, with bodies in id order, not place.
- Peak rss is still ~3.9 GB while loading, because the whole unzipped save is held.

Not done:
- `owner` as Int32 slots (dense living-body numbers, with a slot → id table) would halve it and pack more of the board into cache. Every `owner[i]` reader, viewers included, would need to change, and saves would convert back to Float64 ids.
- Struct-of-arrays bodies: each turn reads a whole body, so SoA would spread one body across more cache lines. A packed record per body in body order is the version worth trying.
- A streaming load would cut the load peak.

**Bakes back on speed round 3** (4:50am, 2026-11-21). All four resumed from their checkpoints (s1 6.948M, s2 1.996M, s3 7.717M, s4 1.979M), with `--max-semi-space-size=64` now in `bake.sh`. On main's build, s3 again ended at hash `0b72f6d57c619872` (740 CPU ms/tick against 1,309) and golden passed. A few minutes after loading they held 3.3, 8.5, 3.6 and 5.2 GB, 20.6 in all against 22–24 before.

## Discovery round 11 (2026-11-21 morning)

The first round on the speed-round-3 build, and the first with the calibrated z. Scan 7:47–8:27, s1 t6959000, s2 t2000000, s3 t7728000, s4 t1984000. Two subagents checked the candidates.

- **s4: a second starvation wave.** Starved deaths per 60 ticks went 142 → 1,184 between 1.978M and 1.984M (0.1% → 1.2% of deaths). It isn't the new code: the pre-speed3 build replays the same counts. 98% are at steps 5–6, with insulation matched to the step, and three in four are husks (`LMD`, `LM`, `mMD`). Up there the store burns about twice as fast as a body can shed, so an insulated body runs dry before it can shed down to freezing. Step 6 isn't crowded this time (1,440 against 2,426 in the 1.86M famine), so the source of the husks is still open. In the survey, with a re-pick due at 2.0M.
- **s4: the `CmMD` old-age bump is solved.** A fast double-`M` sprinter (pace 10–12) replaced the slow single-`M` one at step 3 between 1.83M and 1.89M. Age runs at pace, and both are over-insulated at step 3, so old age took them sooner. It faded as the slow form came back.
- **s4: `CmR?` biting kin.** An `M` → `R` mutant aims its `B` with what `R` read, and aimed bites don't spare kin. One body, 12 hits in 309 tries, no kills, a dead end. Logged as "nibblers".
- **s2: `C9:mMMD` in the top 10** is the crawler with a neutral digit (9 ≡ 5 ≡ 1 mod 4, all south), the older strain in its own colonies. `C0:mMMD` (east) does worse beside its own kind (z −3.2); first significant scan, one to watch.
- **s2, noise or known:** `CLBM` biting shed `CLD` kin (the D→B mutant again); `5` written 39 times by one `W` vandal writing its own cell count; the speed record (0.262, step-6 lookers drifting west).
- **Detector fix.** The speed record came from bodies that died young: 124 of the 126 froze, and those that lived 100+ ticks scored only 0.199. The ecology scan now keeps net distance and ticks for bodies that lived 100+ ticks, and novelty's speed records use only those. The old speed records in runs/ecology/known.json were cleared, so the next scans will set new ones.

## Speed round 4: owner as slots (2026-11-21)

`owner` was a Float64Array of body ids: 301 MB on s1's 37M-cell board. It's now an Int32Array of slots, a dense number for each body with cells on the board. Same bench as round 3, CPU ms/tick, two runs each in turn under one lock, with the bakes running (a noisier machine than last round: main alone ran 847–1,258 on s1).

| checkpoint | main | slots | rss after | load peak |
|---|---|---|---|---|
| s1 t6942000, 100 ticks (`daa73a0a43769d72`) | 951 / 916 | 935 / 918 | 1,402–1,477 → 1,251–1,358 MB | 3,979 → 3,837 MB |
| s3 t7717000, 60 ticks (`0b72f6d57c619872`) | 997 / 974 | 1,034 / 988 | 1,712–1,728 → 1,368–1,376 MB | 4,327 → 4,160 MB |

So memory only: arrays 642 → 499 MB on s1 (774 → 607 on s3), and no change in CPU. Packing more of the board into cache didn't pay: the hot reads of `owner` land on scattered cells, a cache line each whatever an entry's size, and the sweeps already read the busy bytes. Hashes unchanged; golden 2,491 identical; eight fresh dishes (petri ×3, island ×2, climb ×3, one with forced steps), straight and with a save and load halfway, hash every 1,000 ticks, all the same as main's build. A checkpoint loaded and saved at once gives the same bytes on both builds.

- **Slots.** `Slots` (under a symbol, not saved) holds slot → id and each slot's count of cells. A body's own slot is on its `Cells` (`slot`, NO_SLOT without cells), so id → slot is the body's link or `cellSets`, with no Map. A slot is freed when its last cell goes and is reused; nothing walks the slots, so which body gets which can't change a run.
- **Who writes.** `setOwner` still takes ids. Shift's bulk move writes the slot and keeps the count. `addStep` carries each body's slot onto its new Cells.
- **Who reads.** `ownerOf(i)` and `ownerAt(x, y)` give ids, for the viewers, the tools and the cold paths. The hot loops (unreached, shed and its articulation points, traits, ringScan, a shift's edges, ooze) compare slots.
- **Saves are byte-identical.** `owner` is saved as the Float64 ids it was (`ownerBytes`, a MB at a time), and a load turns them back into slots (`slotOwners`, once the Cells are made). It reads the saved ids as a view onto the save, not a copy, so the load peak drops ~140 MB.
- **An id → slot Map was slow.** s1's ids are past 2^30, so they're heap numbers in V8, not small integers. A Map lookup per shift made shifts ~8% slower; the slot on `Cells` costs nothing.

Not done:
- A packed record per body in body order. Skipped: today's noise (±10%) is bigger than what it could plausibly show.
- A streaming load (the peak is still ~3.8 GB).

**Merged and the bakes restarted** (2:02pm). On main's build, s3 t7717000 60 ticks ended at `0b72f6d57c619872` (963 CPU ms/tick) and golden passed. All four resumed from their checkpoints: s1 6.982M, s2 2.007M, s3 7.748M, s4 1.993M.

## Discovery round 12 (2026-11-21 evening)

Scan 7:47–8:46, s1 t7003000, s2 t2014000, s3 t7769000, s4 t2003000, the first on the owner-slots build. Mostly known kinds:
- **s1: a new giant row, `[DmM`.** A `CDmM` sprinter whose `C` became `[` (turn south). Its IP loops down a 3-cell column (`[`, `G`, `C`) and never reaches `D`/`m`/`M` again, and `G` pops an empty stack (0, east), so it grows one thread east. At 7.0M it's 485 cells (479 × 3) and 62,658 ticks old. In the survey under Giants, with an image of the code end. The other flagged giant (row `?`, 547 cells) had died by 7.0M; the form was seen in s3 before.
- **Known:** kin bites in s2 (`Cm:7MBD`) and s3 (`CMvm`, a turn mutant like the nibblers); vandals writing `L`/`M` in s2 and a `CmW5` vandal in s4 (259 writes into 3 bodies); `CMxDm` crowding in s3 (−0.07, z −3.0, tiny).
- **s4's fastest sustained mover:** `CMD+BCIIMMnxxxx`, a sprinter that lost its `m`, 0.82 cells a tick net over 100+ ticks: an east traveller. A sentence in the east-travellers section.
- **Detector fix.** With the speed records cleared last round, every plan beat the one before within one scan, giving a cascade of "records". Novelty now takes the scan's fastest plan per run and compares only that. The ledger now holds the right baselines (s1 0.19, s2 0.16, s3 0.18, s4 0.82).
- The s4 starvation wave's viewer link is still at 1.984M. The 2.0M checkpoint exists now; re-pick next round.

## Discovery round 13 (2026-11-22 morning)

Scan 7:47–8:51, s1 t7037000, s2 t2025000, s3 t7800000, s4 t2017000. Two subagents checked the real candidates.

- **s4: the starvation wave is a change of label.** Starved rose to 5.8% of deaths (21,669 per 200 ticks). At step 6, starved went 79 → 6,488 per 60 ticks from 1.978M to 2.017M while frozen fell 4,568 → 1,394, and deaths per step-6 body held at about 2.7 per 60 ticks. Plants, meals per body and a child's starting store didn't change either. The step-6 lookers turned over to plans that keep their `I` inside the body and carry plain cells on dangling tails: a hungry body sheds the tails and runs dry with insulation 6 intact (99% never shed protection). The old plans hung an `I` on an outlying stalk that went about third, so they froze. Step 6 also more than doubled since 2.0M (1,237 → 2,941). Why it's growing is open. The survey section is rewritten, with the viewer link at 2.0M.
- **s2: `Ce:mMMD`** places its child by whether its last step went through (`e` reads the second MOVE's result; `C` comes after it). 57% of children go south, 43% east, with the same fitness as `C9`. Not new: 2,700–3,950 bodies since 1.9M. The same check found the survey wrong about the crawler's digit: the IP runs west, both MOVEs take max size, and only the DIVIDE takes the digit. Fixed. `C0`'s self-crowding didn't repeat (a blip; `C0` is down to 140).
- **Known:** kin bites (`CTDB`, `CLM[`), vandals writing fat (`WCD`, `WCDM`, `MWDm`), `1` written in s4, and `mM` husks drifting at 0.47 cells a tick (store-steered, an east-traveller cousin).
- **Detector:** a death-cause share swing now also gives all deaths per body, then and now, so a cause taking over another's deaths reads differently from more dying.

## Discovery round 14 (2026-11-22 evening)

Scan 7:47–8:53, s1 t7073000, s2 t2037000, s3 t7833000, s4 t2032000 (the bakes had been paused with SIGSTOP for a while in the afternoon while Robby used the CPUs).
- **s2: the `:` → `m` drift is solved.** `C9mmMMD` rose 612 → 1,123. Read west, its row is `D M M m m 9 C` against `C9:mMMD`'s `D M M m : 9 C`: push-push and push-dup leave the same stack, so the change is synonymous. Survival and births match (0.80/0.43 against 0.78/0.37 at 2.037M), so its spread is drift. The rise of `C::TMMD` (1,653 → 2,603) and fall of `Cs:mMMD` (1,387 → 540) are the same churn among equivalent rows.
- **One to watch:** `CGDm` growers do better beside `CMDm` sprinters in s3 (+0.45, z 3.1, one scan).
- **Known:** kin bites (`C5BmM`, `CLB`, `CM|m`, `CmM?`), `CL[M` killing 3 `CLDM` kin, `CTDW` steerers, small self-crowding in `C9:mMMD` and `CCLDM`; giants with rows `I4`, `IG`, `I` (threads, s3/s4) and s4's `C]M4` (992 cells), another turn mutant, noted under Giants.

## Discovery round 15 (2026-11-23 morning)

Scan 7:47–8:51, s1 t7103000, s2 t2047000, s3 t7861000, s4 t2044000.
- **s1: the husk-row reshuffle is solved.** The new top-10 plan `DmM+IMxxx` (604) is a husk. Each husk row is what one layout of `CDmM` keeps when it sheds. The two common layouts differ only in where the `I` sits: below the second `M` (the husk keeps that `M`) or beside the second `C` (husk `DmM+Ixx`). From 7.0M to 7.1M the first layout rose from about 7,800 to 9,400 bodies and its husk from 325 to 604. The second fell from about 7,400 to 4,200 and its husk from 788 to 425. The two do about the same: 23% and 27% survive 200 ticks, about 1.3 children each. So it's relabelling, like s4's starvation wave. In the survey under Husks, with an image of both layouts and their husks.
- **s4: `CxLMD`, new, 0 → 1,345 in two scans.** It's a `CLMD` looker whose `x` sits on its `I`, doubling its insulation to 8. 1,326 of the bodies are at step 6, which needs 6. It's 43% of step 6's lookers but no fitter there: 0.1% survive 200 ticks, against 0.3% of `CLMD`; step 6 is a sink. The spare insulation would matter if a step 7 opens. Written up under Lookers in s4. There's no viewer link yet, since the row didn't exist at 2.0M; one goes in at 2.1M. Also found 12 armored sprinters at step −2 that happen to have the same row.
- **Known:** `CL]` kin bites and a `CWD0` vandal in s2; a 677-cell thread giant (row `CL?M`); `>` written in s4 (first seen in s2). s2's new speed record, `CLDM+BCIIMxxx` at 0.214 cells a tick, rests on 31 long-lived bodies of a tall mast looker. Only 2 of 224 survived the replay.
- **Detector:** a new top-10 plan with no `C` is now named as a husk of the commonest living layout whose code cells it contains, so a husk row that rises reads as its parent layout rising.
- Mysteries left open: why s4's step 6 keeps growing; `CGDm` beside `CMDm` in s3 didn't repeat this scan.

## Discovery round 16 (2026-11-23 evening)

Scan 7:47–8:53, s1 t7133000, s2 t2057000, s3 t7889000, s4 t2056000. Written up the next morning: the waiter's notice never came through.
- **Nothing new in kind.** Kin bites and kills in s2 by turn mutants (`C7:]MMD`, `C9m[MMM`, `C9:[MMD`, `CL]M`: a `D` or `m` turned into `[`/`]`, as with the nibblers), plus `CLBM`, `C?DM` and the sterile `CL?M`. s1 has a new thread giant, row `G6` (559 cells, 545 × 5), the same kind as `[DmM` and `C]M4`.
- **One to watch:** `C9:mMMD` crawlers do worse beside `Ce:mMMD` (−0.37, z −3.1; the other way −0.04). Both run the same program apart from where the child goes. One scan, like `C0`'s self-crowding that turned out a blip.
- s3 and s4 flagged nothing.

## Discovery round 17 (2026-11-24 morning)

Scan 7:47–8:53, s1 t7162000, s2 t2067000, s3 t7916000, s4 t2068000.
- **s2: `Ce` crawlers are losing to `C9` by drift.** `Ce:mMMD` fell from 3,454 to 1,861 between 2.025M and 2.067M while `C9:mMMD` rose from 3,625 to 6,866. A 200-tick replay at 2.067M (scratch `rows.mjs`) found them equal at step 2: survival 0.725 vs 0.758, children 0.356 vs 0.323, 1.08 each. Last night's amensalism (`C9` worse beside `Ce`) points the wrong way to explain the swing. Noted under the crawler's digit.
- **s1/s3: growers touching sprinters do better, scan after scan.** `CDmG` beside `CDmM` in s1 (+0.42, z 3.1) and the s3 growers beside `CMDm` (+0.18 to +0.45) lean the same way in each of the last three scans, and the sprinters a little worse. It's the s2/s4 smothering, weaker. Noted in the ecology section.
- **s4: `CxLMD` crashed** from 1,386 to 227: churn in the step-6 sink, as expected.
- **Known or false-new:** `Co:TMMD` was flagged as a new species, but it's a T-crawler already in the survey, now just over 1% (2,615). `LMD` looker husks are 1.2% in s4. Also vandals writing `.` (`CWD`, `CTWM`, `WMD`, `MxWm`), `FxmWD` writing glyphs into `CxmMD`, `C?D` biting husks, and `CM^m` (sterile) killing `CMDm`.
- **Detector: leans.** Novelty only reported a pairing once it passed z 3 in one scan. Now, for each run, it averages z over every row pair by kind against kind (growers on sprinters, say) and notes a lean that goes the same way (mean |z| ≥ 1.5) three scans running. Tested on the last five scans of each run with a scratch ledger: it flags s2's and s4's smothering (mean z −5.6 and −1.8) and is building a streak for s1's.

## Discovery round 18 (2026-11-24 evening): skipped

The bakes have been paused (SIGSTOP) since this morning at Robby's request, so the checkpoints haven't moved since round 17. Also, discover.sh waits for s4's bake to exit, and a stopped process never does. Nothing was scanned. The next round runs once the bakes are resumed.

## Discovery round 19 (2026-11-25 morning): skipped

The bakes are still paused (SIGSTOP since the morning of 11-24), so there's nothing new to scan.

## Discovery round 20 (2026-11-25 evening, s2 and s4 only)

Robby had s2 and s4 resumed in the afternoon; s1 and s3 stay paused. Scan 6:45–7:24, `./discover.sh 2 4`: s2 t2076000, s4 t2078000. The 7:47 cron round is folded into this one.
- **s2: `LDMC`, an old looker line, rising.** 150 → 815 → 1,208 → 1,542 since 2.047M. Its row is `CLDM`'s, with the `C` moved to the end (the same cycle). What sets it apart is an `xM` foot on the mast, giving move 5 against 1: pace about 1.8 against 0.67. Median generation is about 9,400 against `CLDM`'s 23,300, and it's longer-lived (age 98 against 39). Nearly all are at step 4, where survival matches `CLDM`'s there (0.236 against 0.212). It crowds itself more each scan (−0.27, z −3.8 now). In the survey under Lookers, with an image; the viewer link comes at 2.1M.
- **Known:** a `CW` vandal writing 309 dots into its children, and a thread giant in s1's index record (row `RRA_CDG=[2~$\``, 386 cells; from s1's last checkpoint before the pause).
- s4 flagged nothing.
- **Detector: steady climbers.** Novelty flagged a riser only on a 1.5× jump in one scan, so `LDMC` went by unflagged. A row up 10%+ in each of three or more scans running, doubled since its climb began and now 1,000+, is now a note. Tested on the last six s2/s4 scans with a scratch ledger: it flags `LDMC` (150 → 1,542) and `CsmmMMD` (348 → 1,202, a crawler row; likely more synonym drift).

## Discovery round 21 (2026-11-26 morning, s2 and s4 only)

Scan 7:47–8:25, s2 t2089000, s4 t2094000 (s1 and s3 still paused). Nothing new in kind.
- **Known:** kin bites by turn and `?` mutants (`C9:?MMD`, `CLM]`, `CL[D`) and the `CBM6` biter. Thread giants: row `L^` in s2 (790 cells), `C]FD` (807) and `X` (811) in s4.
- `C9mmMMD` fell from 1,414 to 695: the synonym crawler drifting back down.
- `LDMC` is still climbing (1,878) and still crowding itself (z −3.4); one line in its survey entry.

## Discovery round 22 (2026-11-26 evening, s2 and s4 only)

Scan 7:47–8:20, s2 t2101000, s4 t2108000. Nothing new in kind.
- **Leans:** the new detector reported s2's and s4's grower smothering (mean z −5.0 and −2.5), the known pattern firing once on the real ledger, as expected.
- **Known:** `C[D` biting its own children, `CLM]` biting `CmMD` kin, and a new top-10 s4 sprinter layout (`CmMD+0BCIMMxxx`, 616; a `0` in a plain cell).
- **Viewer links at 2.1M:** `LDMC` is 1,599 bodies, all at step 4, and has its link now (pick 2803306648). Not every one has the `xM` foot: one of two drawn had move 1, so the survey now says "the ones we drew". The step-6 `CxLMD` lookers are gone: only 4 armored step −2 sprinters with that row remain, so it gets no link.

## Discovery round 23 (2026-11-30, catch-up)

The 12-hour cron had expired after 7 days (no rounds 11-27 to 11-29). Robby resumed s1/s3 on 11-28 and asked for the rounds back. They're rescheduled at 7:47am/pm, session-only, expiring after 7 days again. Catch-up scan 12:11–1:00pm on all four: s1 t7330000, s2 t2226000, s3 t8086000, s4 t2232000. Three agents checked the big swings, sharing the memory lock.
- **s2: a selective sweep, the doubled foot.** A second `x` on the right of the crawler's foot `M` (`xMx`) gives move 18 against 10 and pace about 5.5 against 3.2. In replays at 2.1M, 2.15M and 2.2M, carriers had more children at the same survival, about 7% more survival plus children every time. It went from 15% to 40% to 62% of the about 17,700 crawlers. It's gained again and again (0.4–1% of births) rather than inherited from one founder. `C9:mMMD`'s crash (7,530 → 974) and the `mm` rows' rise (in every digit family) were labels riding along with it: the sweep happened to run through the `mm` colonies in the west. Ruled out a step change, a predator, and one lineage taking over. The first real selected change in the crawlers since the survey began; written up under the crawler's digit with an image and three viewer links.
- **s2: `LDMC` crashed** from 1,599 (2.1M) to 4 (2.2M). By 2.1M its step-4 edge had reversed (survival plus children 0.46 against `CLDM`'s 0.51), and `CLDM` filled its tiles.
- **s4: step 6 boomed five-fold** (10,062 → 51,814 bodies, 2.1M → 2.2M), nearly all of s4's growth from 196k to 246k. It's `CLMD` lookers (6k → 34k) and their `LMD` husks (1.5k → 7.7k), living about 30 ticks: 0.3% survive 200 ticks, and each body dies 8 times per 200 ticks with a birth in its place, as before. So starvation's share (18% → 48%) and deaths per body (2.29 → 3.48) are the same sink, only bigger. There's no new step (the top is still 6) and no new layout, and the sprinters didn't lose a step. Why step 6 filled now is open.
- **s1: sprinters settled step −2** (1 → 15,717 bodies, 7.16M → 7.3M) in the `K` version of the third layout (`xK`, armor 2). That's the new top-10 plan `CDmM+BCKMMxxx`. Their starving are the new "core crushed" deaths (0.2% → 7.5%; 7,493 of 7,755 in a replay are at step −2): bodies shed their armor last and are crushed once it's gone. `Dm` and `m` rose with them. Slower lives than the sky's, as in s3/s4 (18% die per 200 ticks against 58%).
- **s1's `CM` speed record (0.725) isn't a traveller:** it's a sky sprinter shedding toward death, with no `m` (so it heads east) and no `D` (sterile).
- **Known:** vandals (`CLWM` writing `^`, `FmWD`), thread giants (s1 `0R` and `W`; s2 `G<`, `C1[M`, `[DM`, `2[DM`; s3 `Iv`; s4 `C]D`, `^m`, and `CLMv` at 1,081 cells). `CLM` (sterile) rose steadily in s4 with the step-6 churn.
- **Detector:** speed records skip rows without a `D`. They breed nothing, so a sprint toward death isn't a traveller.

## Discovery round 24 (2026-11-30 evening)

Scan 7:47–8:36pm on all four: s1 t7357000, s2 t2236000, s3 t8115000, s4 t2239000. Nothing new in kind. (My waiter's pattern left out the seconds and never fired, so this round was read the next morning.)
- **s1: `CmM`** (1,236) is new as a row, but it's a husk of `CDmM` (it lacks the `D`), most likely the new step −2 colony's starving bodies shedding.
- **s2:** `C5mmMMD` (1,361 → 2,244) and `C9:mMMD` (974 → 1,466) are rising: crawler labels again, as the doubled-foot sweep carries on through them. `C9:mMMD` is coming back from its crash.
- **Known:** kin bites (`m?MM` husks and `C1m?MMD` biting their own lineage, `CL]D` biting `CLMD`), a sterile `CmM|` killing 3 `C4SDTM`, and vandals writing into their children (`CLW`, `mWD`, `CLWD`).

## Discovery round 25 (2026-12-01 morning)

Scan 7:47–8:36am on all four: s1 t7398000, s2 t2253000, s3 t8162000, s4 t2251000. Nothing new in kind.
- **s1:** `C` and `CM` (about 1,300 each) are new as rows, but both are husks of `CDmM`, more of the step −2 colony's starving shedding. `0` and `1` written into others: new to s1, already known in s2.
- **s2:** `C5mmMMD` climbed steadily (57 → 1,361 → 2,244 → 3,556), and `C:mmMMD` and `Ce:mMMD` fell. These are label swings in the crawler: all the `…mMMD` rows together held at about 17,100 across the last three scans.
- **Known:** kin bites (`CL|M`, `CM]`), the `CCA4mxB` biter biting `C6SDTM`, a `CWMD` vandal writing into its children, and `CGDM` growers crowding themselves.
- **Detector: label shifts.** A row's family is the rows of the same length that differ from it in at most two glyphs. Rising, falling and steady-climbing notes now say when the family total held within 15%: the row swung but the kind didn't. Tested on the last eight s2 scans with a scratch ledger. It marks every crawler swing since 2.1M (including `C9:mMMD`'s crash, which was the foot sweep riding through that label), but not `LDMC`'s crash.

## Discovery round 26 (2026-12-01 evening)

Scan 7:47–8:37pm on all four: s1 t7440000, s2 t2269000, s3 t8208000, s4 t2263000. Nothing new in kind; the quietest round yet.
- **s1:** a thread giant running row `C` (548 cells, thread 539×5), a kind first seen in s3. `#` and `|` are written into others, as in s2.
- **s2:** `C9mmMMD` is rising (679 → 1,218). The new note marks it as a label shift: the crawler family held at about 17,000.
- **Known:** kin bites (`CM[4` in s3; `CL?D` in s4, killing 3 of its own `CLMD` kin), and s4 vandals writing dots into their children and kin (`CWMD`, `WmMD`).

## Discovery round 27 (2026-12-02 morning)

Scan 7:47–8:37am on all four: s1 t7482000, s2 t2286000, s3 t8255000, s4 t2275000. Nothing new in kind.
- **Known:** a thread giant running row `CL|D` in s4 (851 cells, thread 837×6). A `CLDW` vandal in s2 writes dots into its children. Kin bites: `C9BM` on `CDmM` (s1), `CM?m` on `CMDm` (s3), and `CLM?` on `CLMD` and `CmM?` on `CmMD` (s4).
- **Detector: kin bites go on one line.** Most new bite and kill pairs each round are a mutant biting its own kin. These now go on one line per seed ("kin bites by near-mutants of their prey: …"): the biter's row is at most two glyphs off its prey's, or a part of it, and none of the bites are on other lineages. They're still remembered in the ledger. Tested on this round's four scans with a scratch ledger: all four of this round's bite lines collapse, and the vandal stays.

## Discovery round 28 (2026-12-02 evening)

Scan 7:47–8:51pm on all four: s1 t7521000, s2 t2301000, s3 t8299000, s4 t2286000.
- **s2: `CmDM` climbing steadily** (267 → 298 → 460 → 974 → 3,313 since 2.236M), on 60 → 194 tiles in the last scan. Its row is the looker's `CLDM` with an `m` where the `L` is, so a looker that may have lost its eye; `mDM` husks (25) appeared with it. `CLDM` held at about 133k, and the lookers grew by about 2.5k, about what `CmDM` gained. No crowding against `CLDM` either way (z within ±2). It's too rare for the top-40 plans and movement rows, so the scan alone can't say what it does. The 2.3M replay comparing it with `CLDM` was stopped by Claude Code because the machine was low on memory (bakes plus a scan used 22 of 31 GB); it's not rerun and is left for the next round. The family note doesn't apply: rows under five glyphs have no family.
- **s4:** a new top-10 looker plan `CLMD+BCIIMxxxx` (476), double insulation (the shape that's common in s2's `CLDM+BCIIMxx`), and its husk `mMD+BIMnxxx`.
- **s3:** `C4SDTM` and `C6SDTM`, two digit variants, flipped from amensalism to competition (z −3.4 and −3.2).
- **Known:** kin bites in s2 and s4, a `]MD` husk writing dots, and `C5mmMMD` crowding itself.

## Discovery round 29 (2026-12-03 morning)

Scan 7:47–8:51am on all four: s1 t7554000, s2 t2315000, s3 t8335000, s4 t2295000. Nothing new in kind.
- **s2: `CmDM` is still climbing**, 3,313 → 4,709 (1.42×, under the rising note's 1.5×; `CLDM` is at 132,874). The 2.3M replay was tried again with 14 GB free and was stopped for memory a second time: with the replay loaded, s2 plus the bakes went past the machine's 31 GB. Not rerun; Robby decides.
- **s4:** another double-insulated looker plan in the top 10 (`CLMD+BIIMxxxx`, 373), alongside last round's `CLMD+BCIIMxxxx`.
- **Known:** thread giants (s1 `CR?M` at 693 cells; s4 `CLvD` at 833), vandals writing dots (`WM` into `CDmM`; `CWDM` into the new `CmDM`), kin bites (`CMBm` in s3), growers beside growers in s2 (`CGDM`/`CLDG`), and crawler label shifts (`CmmmMMD` up, `C9mmMMD` down, family held at about 17k).
- **Later, the `CmDM` replay.** Robby said to pause the sims for analysis. s1–s3 were SIGSTOPped and s4's bake was stopped as discover.sh stops it (19 GB free); the 2.3M replay ran, then s1–s3 resumed and s4 restarted. `CmDM` is a young line (median generation 4,350 against 27,800) with an `xM` walking foot (pace 3–4), and 92% of it is at step 3, the bottom of the lookers' range, where `CLDM` has 2% of its bodies. There it survives 0.517 against `CLDM`'s 0.412 and has 0.36 children a body against 0.16. In the survey under Lookers, with an image and a viewer link at 2.3M.

## Discovery round 30 (2026-12-03 evening)

Scan 7:47–8:37pm on all four: s1 t7588000, s2 t2328000, s3 t8374000, s4 t2304000.
- **s2: `CmmMMD` rose 61 → 145 → 467 → 1,393**, a crawler row a glyph short, while the crawlers held at about 28,500. With the sims paused (s1–s3 SIGSTOPped, s4's bake stopped and then restarted), a 200-tick replay at 2.328M showed it's a crawler with a plain cell in the digit's slot (`C mmMMD`; plain cells drop out of a row's name). It fares like its neighbours: survival plus children 1.09, against 1.07 for `C5mmMMD` and 1.08 for `CmmmMMD`, at the same generation depth (about 3,500) and step 2. Drift, a line in the survey's crawler's digit section. Where its children go without a digit isn't traced.
- **`CmDM` is still climbing**: 4,709 → 6,221 (`CLDM` 132,020).
- **Known:** kin bites (`?DmM` in s1, `CL^M` in s2), a `CLBM` biter killing 3 `CLD`, and `CmmmMMD` up (a label shift).
- **Detector:** a row's family now also takes in rows one glyph longer or shorter that are otherwise the same, so a blank digit is counted. Tested on the last seven s2 scans: `CmmMMD` is now marked a label shift (family 14,733 → 15,338).

## Discovery round 31 (2026-12-04 morning)

Scan 7:47–8:51am on all four: s1 t7622000, s2 t2341000, s3 t8411000, s4 t2313000. Nothing new in kind.
- **s2: `CmDW`**, a vandal mutant of the new `CmDM` line, writes into its own kin. It writes many glyphs (`W`, `I`, `D`, `K`, `B`, `A`, digits and more) where the vandals in the survey mostly write fat. That isn't new either: in this scan s2's vandals as a group wrote about 2,400 non-fat glyphs (1,625 from `CLWM` alone). It's the first time `D` was written. `CmDM` itself keeps climbing: 6,221 → 7,764 (`CLDM` 130,500).
- **Known:** thread giants (s1 `G7` at 567 cells; s4 `B` at 843, a kind first seen in s3), crawler label shifts (`C1mmMMD` up, `CemmMMD` down, family held at about 17,700), and a kin bite.

## Steps: new heights and depths (2026-12-04)

Robby asked whether any sim had reached a new height or depth. The scans didn't record steps at all, so with the sims paused a census counted bodies per step at an older and the latest checkpoint of each seed:
- **s4 reached step 7**: the board ran to 6 at 2.0M and to 7 at 2.317M, where step 7 holds 7,959 bodies (step 6 is now 63,602). Round 23 said "the top is still 6" at 2.232M, so it opened after that.
- **s1 reached step −3**: the board grew from −2 to −3, with 6 bodies there (step −2 is now 20,072).
- **s3:** 3 bodies at −3, which was already on the board. **s2:** unchanged (22 at step 7, and −2 is empty).

Robby wants steps to be part of every round, and wants to know why they expand up more readily than down, and how each step treats them. A code read (an agent, `src/sim/board.ts` and `world.ts`):
- **Symmetric:** step heights (±3 is 3,008 rows, ±7 is 15,488), the trigger that opens a new step (any body's IP within 256 rows of the edge, checked every 100 ticks), the protection needed, the damage without it, upkeep (`2^|n|` a cell a tick), and richness (`10^|n|`).
- **Not symmetric:** plants regrow every `40/(1+max(0,n))` ticks, so faster with height and only upward (step 6 every 6 ticks; every water step every 40). Air is seeded at half density, so per area up has (1+n)/2 times the plant flow of the same depth down: 1.5× at ±2 and 3.5× at ±6, while burn doubles each step either way. Water rock gets denser with depth (0.42 → 0.50, caves rather than ledges). The hunters start at −1, dead cells sink (meat flows down), and a `K` cell also absorbs bites.
- Once a plant fills any body (from about ±2), what limits a body is meals per tick against `2^|n|`, and that's where up wins. Inferred from the code; a census replay is measuring it.

**Detectors.** The ecology scan now has a "By step" table (and `steps` in its JSON). For each step it lists the bodies at the start, survival and births a body over the replay, survivors that moved up or down a step, children born a step up or down, and deaths by cause. Novelty prints a step line for each seed every round and notes:
- the board opening a new step;
- a new height or depth held by 10+ bodies;
- a step filling (1.5×, to 1,000+) or emptying (halving).

Tested on a 50-tick s3 scan with a doctored scratch ledger. At s3 8.427M, survival over 50 ticks falls with height (0.98 at step 0, 0.92 at 2, 0.58 at 4) and less steeply with depth (0.96 at −1, 0.88 at −2), while births rise with height (0.02 at step 0, 0.40 at 4). Children are never born a step away from their parent; steps are bands hundreds to thousands of rows tall.

## Next: theclimb.site, then new runs (2026-12-04)

Robby: it's time to tweak the sim and start new runs, but first publish what we've learned. He registered **theclimb.site**. The plan, which he approved:
- **A field-notes site,** written as a scientist's expedition report on a newly found world: the world's physics (the Climb, why up is easier than down), a field guide to the species, chronicles of the runs, field studies (the doubled-foot sweep, `CmDM` taking step 3, the step-6 boom, why the hunters died out), and methods with honest caveats. The pages feature **s2 and s4**.
- **Pre-rendered moments, not the live sim.** A checkpoint takes 3–8 GB to load in node, far too much for a visitor's browser. Moments are baked offline into small clips, and the pages embed them as little video boxes. An **explore** view lets people watch each world develop over time. It's for exploring concluded runs, not running the sim.
- **Every run's data goes to Cloudflare** (R2), all four seeds; the site is static on Pages.
- **Licence:** Robby keeps all rights but wants people to be able to republish with a link back. Recommended: CC BY-NC-ND 4.0 for the writing, images and data (share it unchanged, non-commercially, with credit and a link); the code stays all rights reserved. (`package.json` still says MIT; to fix.)
- **Then:** check the upload, clean out this machine (the disk is 97% full: 1.7 of 1.8 TB used, and the runs are 36 GB, 32 GB of it checkpoints), change the sim, and start new runs.

**The discovery rounds stopped** (cron 522a061b deleted) after round 31. The bakes keep running until the archive is taken. The step census agent is still finishing; its results become a chapter.
- **Licence decided** (Robby, 2026-12-04): CC BY-NC-ND 4.0 for the site's writing, images and data. The code is all rights reserved: `package.json` now says `UNLICENSED`. Wrangler is re-authorised; theclimb.site is a zone on Robby's Cloudflare account (Cloudflare nameservers), and R2 bucket `theclimb-data` was created for the run archive.
- **The site's first pages (2026-12-04).** A moments-and-outline agent read the survey and journal and proposed a site map (home, the world, reading a creature, field guide, two chronicles, field studies, explore, methods) and 25 ranked moments to clip.
  - **A catch.** Fine checkpoints off the 10k grid (s4's step-7 opening, 2.228–2.317M) get thinned by the bakes. All checkpoints are now hardlinked into `runs/archive/` (no extra space), and the R2 upload (`runs/site/upload.sh`, background, nice 19) reads from there.
  - **A fix.** The divide threshold is 3× the cells in the Climb (`opDivide`); the glyph help's "2×" is the non-climb rule.
  - **The site** is `site/`: pages are markdown in `site/pages/` with a small header, built by `site/build.mjs` (marked) through `site/template.html` into `site/dist/`. The look is a field notebook: Newsreader and IBM Plex Mono, a paper and night palette, dark plates for creatures and clips.
  - **Drafted:** home, Reading a creature, and the field guide (index, founders and grazers, sprinters and deep sprinters, lookers with `LDMC` and `CmDM`, crawlers, giants, husks, mutants, Hunters). The clips they name are still to bake. Local preview: http://lilg:8791/.
- **More pages:** chronicles (index, seed 4, seed 2), field studies (index; the doubled foot; two walking lookers; the high sink; cold is hunger; the living eat their dying kin; why nobody eats anybody; height sets the pace of life), methods and caveats, and about. The world page and "why up, not down" wait for the step census. The clips all pages name still need baking.
- **Fact-check (Robby asked).** Robby caught "the program is one row": the IP goes wherever its direction and the turns send it, and only the common creatures settled on a one-row loop. Fixed (0ebbffa). A reviewer agent then checked every page against the code, survey and journal and found 20 issues; fixed in a07129c:
  - **Hunters and nibblers were conflated.** `D`→`]` hunters bite with an empty stack, so they skip kin and bit the other lineage's relicts: the only hunting between lineages. The aimed kin bites are the `M`→`R` nibblers.
  - **The Hunters' extinction isn't explained by the lineage rule.** They were their own lineage and died out long before any breakout. The rule only explains why no hunting returned; the pages now say we didn't establish why the Hunters died.
  - **Sprinters' children go east.** Shed cells vanish (they can't be eaten; corpses can). A plant's worth grows tenfold a step, not twofold. As we read the sprinter program, the move takes the max size and the divide pops an empty stack (east); `CmDM` is likewise only half steered.
  - **Smaller fixes:** pace is about two instructions a tick for a founder, not one action. The diet rule: plants need more `C` than `B`. Lookers reach step 7. Two seed-2 images were mislabelled (the whale is from 919k; the bite picture isn't the giant). Per-step totals now match their census tick. Seed 7 broke out downward and stalled. The calibrated kin effect is +0.32. "Core", "tile" and "z" are now explained. Old age is mentioned, and mutation can also insert fat or delete a cell.
  - Still to settle: the step-7 dates (2.223M opening, 2.228M first settlers) come from the census agent's run and aren't yet confirmed.
- **A second fact-check pass** (Robby asked; a fresh agent). It confirmed the first round's fixes and found more:
  - Seed 4's Hunters outlasted its breakout; they lost their `B` by 100k, not 500k.
  - The death-cause table is now dated (mid-November, seed 4 to 1.835M), with a note that starvation grew to about half of seed 4's deaths by 2.2M.
  - Seed 2 "lives highest" holds only at about 1.9M; seed 4 now has step 7.
  - Looker pace is 0.6–2, mostly under 1. The "1.2 children" figure is dropped.
  - `m` pushes the current store, which falls every tick, not the capacity; the pages now say "store".
  - Lookers with an empty stack only look east, up to 14 cells.
  - The crawler rows are partly synonyms and partly slightly different programs, all faring the same.
  - `W` writes where its stack points, within 2 cells.
  - Nibblers changed their `D` too, and didn't starve in the replay.
  - Giants grow while their store has room; "they end cut by a bite" was overgeneralised.
  - Smaller: s4's 445k colonists were already sprinters; "nearly every" Diver; "deep water empty"; husks can starve at the top with insulation on; `?` picks one of four ways; 200 ticks is six or seven lives at step 6; the home table's end counts match the chronicles.

### Page clips baked (2026-12-04)

All eleven page clips are baked into runs/site/clips (72 KB to 850 KB each), replayed from checkpoints with s1–s3 paused once for 41 minutes. The baker gained window-finding after load (densest by step, code row or pace; a step's edge; follow biggest/fastest/id), a lineage colouring, and `recut` for cropping, thinning and recolouring a baked clip without the sim. Watching the footage changed some captions. The CmDM clip shows a colony, not a walker among still lookers. The giant at pace 0.1 lays no cell in 240 ticks, so its caption now says growth is too slow to see. The Hunters at 100k are coloured by line because by then they graze like Divers. The step-7 clip is coloured by protection, so blue means insulation 7 above the line and 6 below. Showing growth needs a checkpoint time-lapse, which is the same machinery the explore page wants.

### Step census: why up, not down (2026-12-04)

A census agent loaded every seed's latest checkpoint, measured each step's floor, plants and bodies, and replayed 200 ticks counting births, deaths, crossings and why protected bodies lost protection. The findings went into two new pages, /world/ and /studies/up-and-down/.
- **Food.** Richness stops mattering past step 2, because one plant fills any body. What counts is meals per tick against an upkeep that doubles. Air regrows 120/(1+n) ticks, water 120 at every depth, and deep water is mostly rock. Per 10k floor, water gives about 0.38 plants a tick at every depth, while the air rises to 0.95 at +4. Step −3 offers a fifteenth of the meals of +3 to bodies that burn just as fast.
- **The crowd cap.** The cap (24 bodies per 64×64 tile, about 12 per row) holds steps ±1 to 3 exactly at their population.
- **Settling.** Bodies almost never cross a border; lineages breed across it once one gains the missing protection point. Frontiers one point short stay sinks: s2's step 7 at I6, s1's step 5 at I4, every −3 at K2.
- **Survival.** Step −2's survival, about 50%, is like +3's.
- **Why protection fails.** On s1, 99% of protection loss was hunger shedding.
- **Corrections.** The census also corrected the pages. Air regrowth is 120/(1+n), so step 6 regrows every 17 ticks, not 6. Step 7 had opened by 2,223,000. s1's step −2 was empty at 7.18M and filled to 14.8k by 7.29M.
- **Lock incident.** A bake restarted from a flock'd script inherited heavy.lock and held it, which stalled every heavy job. bake.sh now closes inherited file handles.
- **Open.** Why s1 hasn't found I5 in 600k ticks.

### The runs are final (2026-12-04)

Robby asked why the sims were still running, and there was no good reason left: the site describes them as concluded, and every new checkpoint is one more to upload. All four bakes were stopped at about 18:00. Checkpoint writes are atomic, so the newest checkpoint of each was complete. The final checkpoints are s1 t7647000, s2 t2352000, s3 t8438000 and s4 t2319000. They were hardlinked into runs/archive along with fresh index.json files. A final upload pass, runs/site/upload-final.sh, is queued behind the running one. It sends the newest checkpoints, re-sends index.json and retries the 15 network failures.

### Theme: reports from another world (2026-12-04)

Robby asked for the site to be "a little more on the nose w/ reports from another world." The pages stay the same words; the frame around them changed:
- **Masthead.** It reads "The Climb · Reports from another world", with a survey-archive line: 4 worlds, 20.7 million ticks observed, runs concluded.
- **Report slip.** Every page is a numbered report: 05.3 is the third field study. The old kicker line becomes its slip, which is stamped *Filed*, or *Open questions* when the page leaves one open.
- **Plates and recordings.** Figures, including lone images, are numbered plates. Clips are numbered recordings; the player takes a `label` and the site's colour tokens.
- **Paper.** Sections carry § numbers. Observer's notes and open questions are labelled in the margin. Ledgers have double rules. The background is survey-grid paper by day and an observatory by night.
- **Home.** The home page is now "Reports from the Climb".

### The Explore atlas (2026-12-04)

The Explore page lets a visitor pick a seed, scrub from tick 0 to the last checkpoint and watch the whole tower change, then open any step up close. `site/bake/atlas.ts` (→ `dist/site-atlas.mjs`) bakes it into `runs/site/atlas/sN/` (untracked). `site/build.mjs` copies that to `site/dist/atlas/`, and `site/web/explore-demo.html` is a rough viewer for it.
- **No World.** The baker reads a checkpoint without `loadWorld`. It gunzips with `readSave`, finds the save table's entries (v3 and v2 lines, or v1's array items inside the header, found by a bracket scan), and parses only the root, the board, the living, their cell sets and the plant spots. The board's arrays are views onto the buffer. It recomputes traits from cells, as `traitsOf` does. s4's 2.319M checkpoint (6 GB unzipped, 252k alive) takes 17 s and 6 GB RSS, against minutes and 2× the memory for a full load. Early checkpoints take 1–7 s.
- **Frames.** Each seed gets 100 frames (s7 and s13 get 40). The frames include t0, the last checkpoint, the checkpoints on either side of every step opening, the six biggest swings in the living, and the rest spread evenly in √t. Early on that means every 100k checkpoint. All checkpoints are peeked cheaply first, from the first MB of each, for the board range.
- **Per frame:** 
  - a tower map (`-map.webp`, 500 px wide at 4 columns a px, every step a 56 px band, unopened steps hatched);
  - a true-proportion strip (`-true.webp`, 20 cells a px);
  - for each step, a crop of its densest 480×270 window at one cell a px (`-sp3`/`-m2`/`-s0.webp`), coloured like the clips;
  - a JSON with the board range and per-step stats: bodies, top 5 code rows, median insulation/armor/pace/age/cells, share protected enough, diet and kinds, plants standing of spots, dead cells, and the crop rectangle (`yAbs` is the row less yShift, so it lines up across frames).
- **Manifest.** Each seed has a `manifest.json` with the frames, the colour legend, the step openings and index.json's whole alive and biggest series, for a population chart.
- **Colour.** Bodies are coloured by protection: the clips' chemistry colours without their magenta for eating both, which in the late runs covers nearly everyone and hides what each step asks for. Insulation ramps from light blue to violet at I7, armor from yellow to orange at K4 and then brown, and meat-only bodies are red. The maps' floor is kept neutral (grey-blue air, slate water, dark rock, muted plants): with a blue sky under blue bodies, an empty step read as a full one. Bodies are drawn as strong as they are dense.
- **Cost.** The full bake took 49 min at nice 19 under heavy.lock: s4 15.6, s2 19.5, s1 6.8, s3 5.9, s7 and s13 about 1 each. The output is 134 MB: s4 40, s2 36, s1 24, s3 24, s7 7, s13 6. Map median is 52 KB (max 70), crops median 27 KB, and frame JSON is about 7 KB. Rerunning skips frames already written (the JSON is written last).
- **Seen in passing.** The long straight lines in the crops are the thread giants' fat rows, not an artefact. s4's step −3 holds 3 bodies at 2.319M; its band is nearly all rock and dark water.

### The Explore page (2026-12-04)

/explore/ is built on the atlas.
- **Runs.** Tabs for seeds 4, 2, 1 and 3; the s7 and s13 atlases are baked but not shown.
- **Timeline.** It's the population chart: click or drag to move, play steps through the frames, and arrow keys work too. Moments from the reports are pinned in rust and step openings are dotted, and the same moments are listed below with links to their reports.
- **The tower.** It has clickable step labels and the true-proportion strip beside it.
- **Close-up.** The chosen step shows its close-up and a small census: what it needs, bodies and the share protected enough, top programs, the typical body, diet, and plants standing.
- **Links.** `?run=s2&t=900000` deep-links to a run and moment.

The first maps drew the sky blue, the same as insulated bodies, so an empty step looked full; they were recoloured to a neutral floor so only bodies are saturated. Checked at desktop and phone width. Deploy waits on Robby's review.

### theclimb.site is live (2026-12-04)

Robby reviewed the site and said go. It now runs on Cloudflare as Workers static assets: the worker is `theclimb-site`, its config is `site/wrangler.jsonc`, and it is served at theclimb.site and www.theclimb.site. The deploy is 5,169 files and 142 MB, mostly the atlas. To redeploy, run `node site/build.mjs`, then `cd site && npx wrangler deploy`. Missing paths get a "No report filed here" 404 page. Checked live: the pages, the clips, the atlas, the explorer at a deep link, and the 404. The raw checkpoints are still uploading to the R2 bucket `theclimb-data`, which has no public address yet.

### R2 upload verified (2026-12-05)
Final pass retried the one failure (s3 t8437000). Then checked against R2 itself, not the upload log: the Cloudflare API's object listing for `theclimb-data` has all 1,577 archive files (checkpoints + index.json for s1, s2, s3, s4, s7, s13), every size matching, 37.59 GB. The archive is safe to clear from the machine whenever Robby says so.

### Site credits; climb runs cleared from the machine (2026-12-05)
- About now names the Climb's third ancestor, the MEGA-plate (Baym, Kishony et al., Harvard Medical School, 2016), linked to HMS's video; World says the steps borrow from it. Tierra and Core War link to Wikipedia (Ray's life.ou.edu page is dead). Deployed.
- `runs/site/prune-backed-up.py` deletes a climb7 file from runs/archive or runs/bake only when R2 holds the identical bytes (same key, size, and ETag = MD5); dry run by default. Robby asked for the script so it could be reviewed before deleting. Dry run: 3,138 files (both hardlinked copies of 1,577 objects) to delete, 37.6 GB.
- It kept one checkpoint, s4 t1320000: same size as the R2 object, different MD5. The local copy failed `gzip -t` (CRC error) and the R2 copy passed. The two differed by a single bit (0xC8 vs 0xCC at byte 6,218,113), so the copy on disk rotted after the upload. Deleted it too, since R2 has the good one. A single flipped bit points to the disk or RAM: worth a SMART check / memtest.
- Disk 97% → 95% (98 GB free). The climb runs were only 37 GB of the 1.7 TB in use.

## The Ring: next world, planned (2026-12-05)
With the climb runs archived and cleared, Robby wanted something new: wide instead of (or as well as) high. Brainstormed a flat MEGA-plate, two-direction stressors, a ring (ring species), a 2D landscape, seasons/tides, food that runs out, and islands. Robby picked the ringworld with 3–4 climate bands, plus the 2D landscape, seasons and food that runs out, and said to pick speeds and see what happens. The plan is in `docs/ring.md`: a 4,000-wide ring that wraps in x; Temperate / Frozen / Barren / Scorched bands; altitude adds cold (2D need); the climate pattern turns one revolution per 1M ticks; plant spots have fertility (eaten ×0.7, recovering over about 20k ticks). It replaces the Climb in the sim (RULES 7). A mapping pass of the code turned up two things: there's no wrap anywhere (edge columns are wall), and the climb's real regrowth is 40/(1+n), not 120 (dish.ts sets spawn 40). The site pages said "every six ticks"→17, figured from 120; to recheck.
- **Correction to the correction (2026-12-05).** The climb runs used `spawnInterval` 40, not 120. `applyDish` sets it from `DISH_DEFAULTS.spawn` (40, since 2026-10-10), and s4's t0 checkpoint in R2 confirms 40. The census used CONFIG's classic default of 120. Real regrowth is round(40/(1+n)): step 6 every 6 ticks (the old "six" was right), water 40. Fixed world.md (text and table), chronicle-s4, study-high-sink and study-up-and-down. In the supply table, plants per tick and per 10k cells rescale ×3 (×3.08 at ±2); the up-versus-down conclusion is unchanged, since both sides scale alike.
- Deployed the regrowth fix (version 46bcdde9). The live /world/ and /studies/up-and-down/ now show 40/(1+n) and the rescaled supply table.

## The Ring: build started (2026-12-05)
Robby said to build it. One agent is building the sim side in a single pass, because the x wrap runs through most of world.ts and doesn't split well: the Ring replaces the Climb (RULES 7, `ring=1`), x wraps, climates and altitude give each cell a need, the seasons turn, plant spots have fertility, bake defaults change, and it adds tests (the existing golden, a ring golden, a wrap test, a save/load round trip). The viewer and the site atlas come after, once the board's shape is settled.

## The Ring: build (2026-12-05)
Built in one pass, commit 92f95c1 (RULES 7). `docs/ring.md` is now the spec of what was built; this is how it went.

**Numbers chosen.**
- **Size 4,096 around, 1,536 tall.** The plan said "about 4,000"; the width is rounded up to whole 64-column tiles, so tiles and the 8-column food blocks never straddle the seam, and each of the 64 id zones is one tile column. `size=4000` gives 4,032.
- **Altitude:** 5 equal bands of about 307 rows from the bottom. Level 0 holds the ground (a 5% floor band plus hills up to 10% of the height) and the start; the ledges (CA on 8×3 cells, up to 18% of the height above the hilltops) reach into level 1.
- **Climates:** quarters from x′ = 0 in the order Temperate, Frozen, Barren, Scorched; Frozen's interior needs 4 I and Scorched's 4 K; graded edges 300 columns wide, centred on the borders. The need is the climate's weight in whole levels, `min(4, floor(weight × 5))`: 60 columns a level, 2 at the border itself.
- **Shortfall: max, not sum.** `over = max(I need − I, K need − K)`. Two separate hazards, and with 10× a level the worse one dominates anyway: the exact sum of the two chances is within 2× of the max. A sum of shortfalls would make one level short of each as deadly as two short of one, which reads wrong for heat and cold.
- **Seasons** turn the pattern toward +x, one column per 250 ticks; a spot sees the climate to its west arrive. The start (Temperate's middle, x 362–661) meets Scorched's edge after about 53k–90k ticks.
- **Barren's tenth of the plants moves with the seasons.** Rather than placing fewer spots in Barren at generation (which would pin the desert's poverty to the ground while its need turned away), every spot gets a random rank and grows only while rank < 1 − 0.9 × barren(x′); its fertility is capped at 1 − 0.7 × barren(x′). So Barren's interior has a tenth of its spots growing, capped at 0.3, and both slide round with the climate.
- **Fertility** recovers as 1 − (1 − f₀)e^(−Δt/20000) from the tick it was last eaten, so nothing is kept up to date; eating takes the current (capped) f × 0.7, floor 0.05. A spot asks its fertility only once it has waited the shortest regrowth, 40 ticks, so a standing or busy spot costs what it did.
- **Founders:** all three in one 300 × 48 band just above the highest ground in Temperate's middle, 40 copies each.

**The wrap.** The Climb's edge columns were wall, so nothing had ever needed to wrap. Now `idx` wraps any x, with `wx` (onto the board), `dxw` (the short way round) and `nbr(c, d)` as helpers. Every `% w`, `c ± 1`, clamp and `inBounds` in world.ts went through one of them: unreached, shed and its articulation points, traits, shed tiers, collect, grow, flow, ooze, divide, edges, the bulk shift, LOS, the scan window, BOMB's search, food blocks, regrowth's "touched", tiles. Things worth remembering:
- **The bulk shift** moved a body's sorted cells in place, since a translation keeps board order. Across the seam it doesn't (x = 4,095 + 1 lands at the start of its row), so a body with a cell on the seam's edge is moved cell by cell and re-sorted into a new array, which also drops its shape caches (they go by place in the sorted cells).
- **Board order as a tie-break** isn't translation-invariant at the seam. SCAN now breaks ties by place in its own window (row, then column from the window's left), which is board order anywhere else, so it's the same answer; OOZE breaks ties by row and column measured from the IP. Per-body bounding boxes (scan window, food search, divide, genomes, the burn fast path) are measured from one of the body's cells, the short way round: a body must be narrower than 2,048 columns, and GROW gives up after a full turn (a fat thread right round the ring has no end).
- **What can't be made identical:** draws made cell by cell in board order (climate damage, copy errors, which cell becomes a dead cell, the per-column rot of sinking dead cells) land on different cells at the seam than mid-board. Statistically the same, not bit for bit.
- **Upkeep's fast path** is kept: a body whose cells share one altitude level and one constant-need run of climate columns burns 2^need × its cached burn sum. The column span comes from the shape cache when it's there, else a pass.

**Tests.**
- Classic golden: `OK: all 2491 matches identical on every tick`, unchanged (no golden had to change: the non-ring paths are as they were, `wrap` is false there).
- `dist/ringtest.mjs` with `test/ring.json`, all passing: the golden ring (640 × 384, 3 levels, season 100, seed 2, hashed every 500 ticks to 5,000; alive 132 → 51); saved at 2,500, loaded and carried on, it lands on the same hash at 5,000, and a loaded save re-saves byte for byte; a 12-cell chemistry probe (K ~ I x n) straddling the seam has the same traits and neighbour counts as mid-board, and stays whole and the same after shifting 6 east and 9 west over it.
- **The turned copy** is the strong one: a flat ring (no climate) and a copy with its ground and plants turned half way round, the same 8 founders placed mid-board in one and straddling the seam in the other, played for 3,000 ticks: identical cell for cell (turned back) every 25 ticks, 935 alive, 5,636 body-ticks straddling the seam. The first try differed at tick 9: an empty SCAN leaves T a random direction, and the copy's children had other ids (ids are by zone, zones are by column), so other random streams. The test numbers the copy's births by the zones of the original; nothing else needed changing.
- **Small rings die out.** At 640 × 384 with 5 levels the start sits partly in level 1, so divers and hunters freeze; and with season 20 the climates sweep 250 of 640 columns in 5,000 ticks. Hence 3 levels and season 100 in the golden. Also the hunter now starts among the grazers: it bites the one glyph a climber has that it lacks (`6`, beside C), which cuts the C off, so the start fills with bodies that can't eat (diet "none", 30–70% early on in small rings). In the Climb the hunter started apart in step −1. Worth watching in real runs.

**First look at the default ring** (seed 1, 20k ticks, 42 s): 120 founders → 556 alive at 10k → 433 at 20k, all in Temperate, nearly all at altitude 0; deaths mostly starvation, then the edges (1,232 burned, 899 frozen). Divers outnumber climbers 5:1 by 20k: the K helps against Scorched's edge creeping in from the west. 18,977 plant spots, mean fertility 0.78.

**Speed** (`bench.mjs`, 200 ticks, nice 19): 5.7 ms/tick at 1,350 bodies (seed 1, seals 1000, t2000); a flat ring (no climate) grown to thousands gives 15.6 ms/tick at 3,000 and 28.4 at 4,800. About 5 µs a body, against the Climb's 7 at 98k. rss about 300 MB.

**Other tools.** `dishSnapshot` has a ring section (by climate, altitude and need; plants standing and mean fertility) and `petri.mjs` prints it; `ecology.ts` reports by altitude level and wraps its neighbours and moves; `genomeOf` crops the short way round; `safari` and `main` say `ring=1`; the viewer is a first cut (`src/ring-view.ts`, replacing climb-view.ts: a strip tinted by climate, altitude lines, no wrapping camera); `save.ts` takes Int16Arrays and lost the climb-only upgrades (Climb, zone-less and rules 1–2 saves no longer load). The hunter's `realm: deep` header is gone.

**Broken or deferred.**
- The site bakers (`site/bake/atlas.ts`, `clip.ts`, `recut.ts`) still assume steps, `yShift` and sea level: they build but won't run on ring checkpoints. `novelty.ts` looks for `climb7-s*` bakes.
- The viewer's camera doesn't wrap; the real ring viewer is the next task.
- `ecology.ts`'s husk count near a body doesn't wrap (a body by the seam undercounts).

### The Ring: viewer (2026-12-05)
The first cut's camera clamped at the seam; the real viewer replaces it (`src/ring-view.ts`; `docs/ring.md` under Engineering → Viewer has the full list).
- **Wrapping:** the camera's x is kept mod w and every drawn column is taken mod w, so the ring scrolls without end and the seam isn't there to see (checked by dragging the mouse from x 4,000 across to 54, and a zoomed shot centred on x 4,096). Overlays (picked body, followed box) place each cell at whichever copy of its column is nearest the view; a followed body's middle and the camera's glide go the short way round. The farthest zoom is the whole ring once across the view, so nothing draws twice.
- **Colours from the climate now:** a colour per climate column (each climate weighted by its need across the edges, Barren's smooth weight) and a paleness per row are worked out once per world; a cell's tint is a lookup by `climateCol(x)`, so the seasons move it for free. Plants were saturated gold when ripe and fought the bodies; softened to sage → wheat, fading into the scenery with their spot's fertility. Bodies got new colours to read on muted ground: blue → violet with I, orange → brown with K, cyan for I = K (high Scorched needs both).
- **Strip on top, not a minimap at the side:** the ring is 2.7 times wider than tall, and the questions are about where along it life is. Its background redraws only when the season turns a column.
- **Speed:** a full-screen far view (1,200 × 750 px) is about 45 ms a frame; the near view is a lookup per cell. The panel reads every body's genome, so it's throttled (0.5 s, or 20× its own cost) and comes back by timer when paused.
- Checked in Playwright on a 20k-tick bake of seed 1 (all 433 alive still in Temperate, offset 80) and a live `season=20` run: no console errors; phone width has no sideways scroll. Not done: hunting for a body that crosses the seam to watch the follow camera do it (the math goes through `dxw`, as genomeOf does).

### The Ring: seam review and fixes (2026-12-05)
A read-only review of the wrap (world.ts, board.ts, save, ringtest) found world.ts's seam handling solid. It checked the neighbour walks, bulk shift with re-sort, ringScan ordering, the upkeep fast path (forcing every body onto the slow path matches exactly for 4k ticks), fertility, and save/load. Fixed:
- **Plant spots doubled just east of the seam.** makeRing's plant loop let the last 5-column bucket wrap onto columns 0–3 (4096 isn't a multiple of 5). Over 30 seeds, columns 0–3 had 941 spots against about 470 anywhere else, and some cells got two spots (seed 11 at (0,715)). With two spots on one cell, `spawnAt` kept only the second: grazing never lowered the first spot's fertility, so that cell never ran out, and its plant ripened twice as fast. Now the bucket skips px ≥ w: 429 against 472, no duplicates. The ring golden is unchanged, because its 640-wide test ring divides by 5. The turned-copy seam test couldn't catch this, since it turns the spots too.
- **asciiBody (the explorer's `body(id)`)** took min/max of raw x, so a body straddling the seam rendered 4096 columns wide. It now measures x relative to the first cell with `dxw`.
- ring.md's season timing: Scorched's edge is first felt at the start after about 53k ticks, need 1 by about 68k, and the middle of the start by about 105k (not "about 90k").
- Left alone: `fertility()` uses Math.exp, which isn't guaranteed bit-identical across JS engines. It only matters if ring runs are ever farmed to non-V8 browsers.

### The Ring: founders spread round the ring (2026-12-05)
- With the hunter starting among the grazers, its bites cut the climber's C off and many early bodies couldn't eat. Robby: sprinkle the hunters across the ring. New warrior header `start: spread` (the Ring only): `settle()` puts the founder's `seals` copies evenly round the ring, on the ground (the column's `ground` row), each at a random spot within its 1/seals share of the circumference. The gen-0 founder itself still starts in Temperate.
- **Hunters alone spread (seed 1, 40k):** all 40 copies starved by 10k. Meat only, and nothing to eat where they landed. Grazers did better without them: ~800 alive against ~430 with the hunters among them.
- Robby then: populate the whole ring with everything. Climber and diver now `start: spread` too. **Seed 1, 40k:** 123 at t0 (about 10 of each founder per climate). By 5k there were 725: Frozen and Scorched were empty at once (one point of protection against four), Barren held 146 but was down to 9 by 10k, and every hunter was gone by 10k. Then everyone was back in Temperate, falling: 454 at 10k, ~410 at 30k, 312 at 40k, with the climbers falling fastest (73).
- Ring golden re-recorded (the starts changed).

### The Ring: three trials, all spread, seed 1, 100k ticks (2026-12-05)
Robby: try option 2 (hunters that can graze), then each option in turn. Three trials ran in parallel (scratch script, alive by founder × climate every 5k):

| tick | baseline | omnivore hunter (`CC2S$TMB3S$TMD`) | gentler (cold=2, heat=2) |
|---|---:|---:|---:|
| 5k | 725 | 581 | 634 |
| 20k | 452 | 453 | 850 |
| 50k | 323 | 327 | 609 |
| 80k | 112 | 73 | 253 |
| 100k | 1 | 65 | 52 |

- **Omnivore hunter:** dead by 10k, the same as meat-only, so grazing didn't save it. Divers held 2–5 bodies in Scorched from 30k to 75k.
- **Gentler:** the only real breakout. Divers settled Scorched's edge, 15–64 bodies from 5k to 95k, and the population peaked at 850 at 20k.
- **All three:** climbers died out (35k–55k). Divers were the last left. The population fell steadily, which points at something shared rather than at the founders: likely the depleting food (eaten spots drop to f 0.05, a 20× slower regrow, recovering over about 20k), or the season bringing Scorched's edge onto the start (offset 400 by 100k). Next: two checks to separate them, graze=1 (no depletion) and season=0 (still).
- **Diagnostics (seed 1, 100k, spread start):**
  - **graze=1 (food never depletes):** ~1,500–1,650 alive through 50k, three times the baseline. Then a steady fall to ~650 by 100k as the seasons push in. Climbers thrive (~1,200 at 10k–50k), so depletion was what starved them. Divers settled Scorched's edge once it arrived (31–52 from 65k on): the frontier came to them.
  - **season=0 (still):** no collapse. It holds 480–980 to 100k, with divers the majority and climbers fading (28 at 100k).
  - **Read:** both pressures are real. Depletion cuts the carrying capacity to a third, and the turning climate drives the decline after ~50k. With both on, nothing is left by 100k.
- **More variants (seed 1, 100k, spread):**

  | variant | 10k | 30k | 50k | 70k | 100k |
  |---|---:|---:|---:|---:|---:|
  | recover=5000 | 980 | 936 | 661 | 438 | 176 |
  | graze=0.9 | 1,280 | 914 | 710 | 413 | 346 |
  | seals=200 | 873 | 757 | 369 | 218 | 54 |

  Gentler depletion raises the early peak, but every variant still declines once the seasons press in. A denser start doesn't help (seals=200 is the worst of the three). graze=0.9 keeps a few divers on Scorched's edge (3–18 from 40k). Next: a 32-bin map of bodies, plants and climate round the ring every 25k, to see whether the populations follow Temperate as it moves.
- **Robby: it would take a while to evolve the ability to move with the seasons.** Agreed. The founders only head for the nearest plant, and plants don't follow the climate, so nothing tells a body which way Temperate is going. Next: (1) much slower seasons (`season=2500`, a 10M-tick turn), and (3) tides instead of a turn.
- **Tides built:** `tide` (amplitude in columns) and `tideperiod`, an integer triangle wave added to the season offset (exact, no Math.sin). The ring golden was re-recorded: the save hash includes CONFIG, which gained two keys. Alive counts are identical at every mark.
- **Where the bodies are (32 bins round the ring, seed 1, baseline):** the population never follows Temperate. At 25k it fills bins 0–7. As Scorched comes in from the west it loses the west (bins 0–1 empty by 50k), and it doesn't gain the east either: bins 7–9 stay nearly empty even after the climate there turned Temperate. Those bins are a meadow trough (standing plants `1` against `3` in the start's bins), so the population is caught between a food-poor gap to the east and the heat coming from the west. With food that never runs out (graze=1) it's the same shape at 1,581 bodies. So the failure to migrate here comes from the terrain too, not just from the lack of a cue. (The plant row hardly changes over the run: most spots are in open air no one reaches, so the bins are dominated by uneaten ones.)
- **Slow seasons (season=2500, seed 1, 300k):** it survives. 600–1,000 alive throughout, and by 200k–300k it creeps east into bins 7–8 as Temperate moves. The edge reaches the start about ten times later, and the population holds.
- **Tides, 300 columns over a 200k period (season=0, seed 1, 300k): a crash, then a breakout.** 793 alive at 50k. As the tide swung Scorched in, it fell to 77 at 100k, 43 at 150k and 7 at 200k (all climbers; divers and hunters gone). Then it recovered: 96 at 250k, 424 at 260k, 2,064 at 270k, 3,477 at 280k, **5,304 at 300k**, filling bins 0–11 and 29–31, with 1,179 in Scorched and 173 in Frozen. All of them are climbers. Something evolved in the bottleneck. Replaying it as a checkpointed bake (`runs/bake/ringtide300-s1`, every 5k) to see what.
- **What broke out of the tide bottleneck (census of the replay bake, `runs/bake/ringtide300-s1`, which matches the trial tick for tick):**
  - **200k:** 7 climbers, all at altitude 0–1, insulation 1, no armor.
  - **250k, 96 bodies: they went up.** By altitude [7 31 48 10 0]; insulation from 1 to 5 (37/22/20/13 at 1–4). Squeezed on the ground between heat and the food gap, the survivors escaped vertically into the open air over Temperate, where the only need is the altitude's cold. The Climb's ladder came back, sideways.
  - **300k, 5,304 bodies:** every altitude level is full ([447 1128 1315 1247 1167]); insulation runs up to 7 and armor up to 6 (880 at 4K, which is how they hold Scorched's interior). **Predation took off**, which the Climb never got: diets meat 2,452, both 2,260, plants 306; B in 4,683 bodies; W in 642, @ in 1,326. Deaths since 250k: 640k frozen, 73k burned. The biggest body is 576 cells. The common forms are tall threads (`/`-separated rows of single cells).
- **Big tides (600 columns, 400k period, seed 1):** **the population follows the tide.** 967 at 50k; 740 at 100k; at 200k (offset 600) the bodies sit in bins 3–13, shifted east with Temperate; 4,095 at 250k back across bins 1–11. A slower, wider swing gives a population time to track it. The small, faster tide pushed it to the edge of extinction first.

## The Ring: long runs (2026-12-05)
Robby: tides look much more interesting, so keep them as the default for now and start four seeds as long runs, viewable live in the UI like the Climb. Defaults are now `season=0, tide=300, tideperiod=200000` (CONFIG and DISH_DEFAULTS), and bake.sh's query spells them out. The ring golden was re-recorded (its query doesn't set tide, so the new default applies). Started `./bake.sh 1..4` (prefix ring1) at nice 19 / ionice 3. They're listed in the viewer's runs list (serve.py /bakes.json).
- The viewer lists ring1-s1…s4 live, with no console errors. The panel used to say "(still)" whenever `season=0`; it now shows the tide ("tide: −270 columns (of ±300), 3% through a 200,000-tick cycle"). Quirk, kept as is: the triangle wave starts at −tide (phase 0), so at tick 0 the climates sit 300 columns west and then sweep east. The seed-1 trials had the same start.
- ring1-s1 has the same settings as `runs/bake/ringtide300-s1` (the 320k replay), so it should repeat that history: crash to 7 at 200k, breakout by 300k. It's a determinism check across the query reorder. Delete ringtide300-s1 once ring1-s1 passes 320k and matches.
- **Run speed in the UI (Robby: "that would be a nice stat to have").** serve.py's /bakes.json now has `rate`, the ticks per second over the last checkpoint gap (from the files' mtimes, so the running bakes didn't need a restart). The viewer's runs list shows it in place of "● live" ("● 128/s"), and the tooltip gives ms a tick with checkpoints included. First readings: s1 128, s2 135, s3 100, s4 115 ticks/s. The 320k replay, crowded at 8.4k bodies, does 14. Checkpoint saving every 1,000 ticks looks like about half the cost: the replay, saving every 5k, ran at 1.5–3.5 ms/tick against the long runs' 6–10.
- **Checkpoints every 5,000 (Robby: try it).** bake.sh now passes `--every ${EVERY:-5000}`. A bake can't change its spacing on resume, so the four runs (≤65k ticks, minutes old) were stopped by PID, deleted and restarted fresh. Their old logs are kept as runs/bake-ring1-sN.every1000.log.
- Deleted the 320k replay `runs/bake/ringtide300-s1` at Robby's word (stopped by PID at 315k). ring1-s1 has the same settings, so it should repeat that history; the census numbers above stay as the record.
- **Big tides at 300k (seed 1, 600 columns, 400k period):** 10,571 alive, all climbers, spread over most of the ring. Bins 0–24 are full: Temperate 5,854, Frozen 2,264, Barren 2,013, Scorched 440. Only bins 25–30 (Scorched's interior) are empty. The population tracked the tide and then went everywhere that was survivable.

## Ring watches, twice a day (2026-12-05)

Robby: watch and journal these twice a day, as with the Climb. A session job runs a round at 7:47 am and pm: `./discover.sh`, then a "Ring watch N" entry here, then a commit.
- **The Climb's discovery tools now point at the Ring.** `ecology.sh`, `discover.sh` and `novelty.mjs` default to the `ring1` prefix, with their own reports, ledger and logs in `runs/ring1/` (the Climb's ledger stays in `runs/ecology`). Links go to the Ring viewer on :8792. discover.sh no longer stops a bake for the scans by default (`PAUSE=<seed>` does): a scan of 15k bodies peaks at about 0.5 GB and takes 30 s.
- **A ring census in each scan.** `ringSnapshot` (dish.ts) is exported, and the ecology report opens with "The ring": bodies by climate, altitude level and need, insulation, armor, diets, founders, plants and fertility, the biggest body. Novelty notes a climate held for the first time (10+ bodies), a climate filling (×1.5) or emptying (÷2) at 500+, new highs of insulation and armor held by 10+, and new diets. Altitude levels go through the Climb's step notes (a new height is a new level held).
- **ring1-s1 repeats the deleted replay:** 7 alive at 200k, 5,304 at 300k, as before. The bakes are deterministic across the query reorder.

## Ring watch 1 (2026-12-05 evening, the baseline)

Scans 8:38–8:41pm: s1 t380000, s2 t1560000, s3 t180000, s4 t570000. Everything is new to the ledger, so this is the baseline.
- **Three of four broke out and went ring-wide, and most of their bodies eat meat.** In s1, s3 and s4 about two thirds of the bodies eat only meat and another fifth eat both. *Correction, same evening:* they aren't hunters. Their `B` sits off the loop, so it never runs and only gives the taste for meat. They live on the dead: each 200-tick replay saw 140,000–180,000 dead cells eaten in s1 and s3 (75,000 in s4), and fewer than a dozen bites, almost all between kin. Plant-only bodies are 3–12%. They hold every climate and every altitude level: s1 has Temperate 5,470, Frozen 1,995, Barren 5,204 and Scorched 2,827. s4 is the exception in heat: only 269 in Scorched, with armor no higher than 4 held by 7 bodies.
- **Insulation runs high.** s3 has 665 bodies at insulation 7, 46 at 8, and a few at 10. Level 4 holds about 2,500–2,800 bodies in each of the three, but survival there is 0.16–0.18 over 200 ticks, against 0.45–0.51 at level 0. Most deaths are frozen or burned: in s1, 21,117 frozen and 10,629 burned against 271 starved.
- **s1's rows converge on the Climb's lookers:** `CLMD` is 61% of s1. `CTMD` is the next species at 2%. s3 and s4 have hunter-style plans with lots of I and K below the row (`CLMDI+BIIIKMx`, `CKDLM+#BIIKMRx`).
- **s2 has never broken out.** It's still in Temperate after 1.56M ticks, on plants (758) or no diet (575), with `C6SDTM` at 46%. It rises and crashes with each 200k tide cycle: 1,000–1,700 at the peaks, 100–450 at the troughs. It runs fast because it's small.
- **Giants:** s1's largest yet is a 520-cell `C[MD` thread lying flat, 502 × 16. Threads of the founder's `C6SGTM…` growers in all runs reach 100–280 cells.

## How it works: a card for a picked body (2026-12-05)

Robby: when I click an entity, could I get a little description of how it works, using the periodic reports? Built in two layers.
- **A live decode, always there** (`src/sim/describe.ts`, `describeBody`). It follows the picked body's IP round the loop it runs, from where the IP is now, through turns and skips. It reads the loop twice with a stack of meanings instead of numbers and says what each working instruction does with them, from the second pass, since a pass's leftovers feed the next. Examples: "`S` scans for the nearest plant it can see … `T` turns that into a direction: toward the plant … `M` moves its whole body one step toward the plant", or "`M` moves … a way set by what it saw (nothing → east, wall → south …)". Branches (`_ | ?`) are followed one way, and the card says so. Then the gist: what it senses, whether it moves (pace), what it digests, whether it divides, and where its insulation and armor let it live ("Temperate and Barren up to level 3; Frozen's edge only"). It also says what's off the loop: fat, `I`, `x`, and so on. A meat-eater whose `B` is off the loop is called out as living on the dead.
- **Its kind now:** the body's code row (the reports' species name), how many alive share it, and by climate and level. This is counted live in the viewer.
- **The watch's card:** the ecology report now carries `rows`, which gives each code row with 20+ bodies its climates, levels and diets at t0, plus survival, children a body and the share that moved over the replay. `dist/cards.mjs` (run by discover.sh) turns each run's newest report into `runs/bake/<run>/species.json`. Each card adds who the row bites and writes into, who it does better or worse beside (|z| ≥ 3), and the watch's own words from `docs/species-notes.json` (by row, or `s<seed>|<row>` for one run). The viewer fetches the file with the bake. A row the last round didn't have says "not in the last watch round".
- The panel shows the card on top while a body is picked; the cache now keys on the pick. Checked in Playwright on s3 and s1: a rare mutant (`C/LxMX`, 1 alive) gets the decode and the fallback, and a `CLMD` gets the decode plus s1's card (9,585 alive, 29% survive 200 ticks, 0.78 children, worse beside its own kind). No console errors apart from the 404 before cards existed.
- The scheduled watch now also refreshes species notes for each run's top rows and anything new.

## Ring watch 2 (2026-12-06 morning)

Scans 8:17–8:24am: s1 t585000 (16,909 alive, 3 ticks a second), s2 t4720000 (1,616, 49 a second), s3 t340000 (19,729, 2.3 a second), s4 t775000 (18,357, 2.7 a second). All four bakes are alive.
- **s3 and s4 split into a cold lineage and a hot lineage.** The looker's layouts have sorted themselves by climate.
  - s3: `CLMD` (6,662) lives in Temperate, Frozen and Barren, with none in Scorched. `LMDC` (6,553, the same four instructions one place round) lives in Barren and Scorched, with none in Frozen. Their top plans carry `II` and `K` respectively. The two have the same survival and children, and they meet in Temperate and Barren.
  - s4: `MDCL` is the armored hot side (Scorched 2,288, Frozen 5). `IDCLM` and `DCLM` hold the cold side, with none in Scorched.
  - This is a first answer to ring.md's question about whether the two directions give separate lineages. They do, marked by layout. s1 hasn't split: `CLMD` is 65% of s1 and lives in every climate. Logged in survey.md ("Two layouts split the ring").
- **s4 took Scorched.** 181 bodies at 575k, 3,209 at 775k. Armor 4 went from 3 bodies to 2,889, and "core burned" went from 1% to 27% of deaths as the bodies moved in. s4 is now ring-wide like s1 and s3.
- **s2 is still Temperate-bound at 4.72M,** on plants, with 1,616 alive. Two things are new:
  - The grazer has a second digit form. `C4SDTM` (25%) sits beside `C6SDTM` (30%) and survives as well.
  - 880 bodies carry an insulation cell (`I`), and a few dozen briefly held Frozen at 1.64M (31 bodies). At 4.72M none were there.
- **Only known, or small:**
  - Bites are still a handful per 200 ticks, almost all between kin. Bodies still live on the dead.
  - Level 4 survival is still 0.17–0.19.
  - Giants: s3's 1,086-cell `C]MF` thread (1,069 × 13, t300k) is the biggest in any run. s4's biggest is a 912-cell `I2C[M`.
  - s1's 0.24 cells-a-tick "fastest" is the husk `MD` and doesn't count. `CmMD` (0.18) is the real one: a Temperate ground looker on plants that survives 94% of the time.
- Species notes were refreshed for the top rows of each run, plus the husks `L`, `CL` and `D`, and the cards were rebuilt.

## What this kind does: written descriptions on top of the card (2026-12-06)

Robby: when I click a body, I was hoping for a model-written description of its kind, its habits and what it does, rather than computed numbers, and expected it at the top of the card. The watch notes were short, mixed with numbers, and printed below the stats.
- **The card now opens with "`<row>` — what this kind does, from the watch at tick N"**, followed by prose: first a general paragraph on how the kind lives (`"<row>"` in docs/species-notes.json), then one on its place in this run (`"s<seed>|<row>"`). The decode, its kind now, and the grey report numbers follow.
- **`dist/stories.mjs <checkpoint>`** is new raw material for those descriptions. For each common row it samples bodies, decodes them with `describeBody`, and groups them by loop and gist, so the watch can see what a row's bodies typically run.
- **Descriptions written** for the top rows of all four runs:
  - the looker and its five layouts (`CLMD`, `LMDC`, `MDCL`, `DCLM`, `CMDL`, `IDCLM`);
  - the grazers (`C6SDTM`, `C4SDTM`);
  - the blind runner `CmMD`;
  - the variants `CLM` (no D), `CLMG` (grows instead of breeding), still lookers (`CLGD`, `DCL`, `IDCL`), `DCT` and `LMD`;
  - and the husks.
  - One finding while writing them: `C4SDTM`'s 4 scans for one plant kind and `C6SDTM`'s 6 for either, but the Ring grows only that one kind, so the two live alike.
- **Two decode phrases fixed.** "scans for the nearest whatever … names" now reads "scans for the nearest thing of a kind set by …", and "toward the that spot" now reads "toward the spot set by …".
- Checked in Playwright on s4: `MDCL`, `IDCLM` and `C4SDTM` bodies show the description on top. A rare mutant goes straight to the decode.
- The scheduled watch rounds now write and refresh both paragraphs for each run's top ~8 rows (cron recreated as e1018249).

## Timeline: alive in red, biggest as the grey fill (2026-12-06)

Robby asked for the bake timeline under the board to swap its series. Alive is now the red line and the biggest body is the grey filled area, and the labels read "biggest ≤N" (grey) then "alive ≤N" (red). Checked on s4: the alive line climbs to about 20k after the breakout, over the biggest body's ragged fill (up to 912 cells).

## Ring watch 3 (2026-12-06 evening)

Scans 8:17–8:20pm: s1 t825000 (17,056 alive, 7.9 ticks a second), s2 t9495000 (1,402, 143 a second), s3 t535000 (21,203, 5.8 a second), s4 t970000 (20,075, 6.2 a second). All four bakes are alive. Every climate is held in s1, s3 and s4, with 2,800–7,200 bodies each. s2 is still Temperate only.
- **s3's split collapsed.** The hot-side `LMDC` replaced the cold-side `CLMD` all round the ring. A sweep of checkpoints with `stories.mjs` shows `CLMD` 7,338 and `LMDC` 5,412 at 380k, `LMDC` ahead by 400k, and `CLMD` down to 801 at 460k and under 20 at 535k. The total stayed around 19–21k throughout. `LMDC` is now 71% of s3, in every climate and at every level.
- **s4's cold side changed hands.**
  - `IDCLM` (2,992 at 775k) was gone by 890k, and `DCLM` went from 2,480 to 80.
  - `CMDL` rose from 1,160 to 4,360 and now holds Frozen (2,406, none in Scorched).
  - A blind runner laid out `MDCm` (the `CmMD` program) appeared around 830k. It reached 2,683 at 970k, in Temperate at levels 1–3. It has the best survival of s4's big kinds (0.55) and nearly all of it moves.
  - The hot side, `MDCL`, held at about a third of the run. Armor 6 is now held by 42 bodies.
- **s1:** a new layout, `LMDCI` (looker loop plus an insulation cell), has 1,441 bodies, nearly all in Barren at levels 2–3. It survives at 0.54, against `CLMD`'s 0.28. Insulation 9 is held by 23 bodies. The biggest body yet is an 831-cell `C[MD` thread.
- **s2** has grown an insulated grazer, `IC4SDTM` (23.5%): `C4SDTM` with an `I` cell on the loop. 266 of its 330 bodies live at level 1, and it has more children than `C4SDTM`. `C6SDTM` has faded below 20.
- **Only known:** bites are still a handful and almost all between kin, and starvation rose to 8% of deaths in s1 and s4.
- Survey: added a follow-up to "Two layouts split the ring". Species descriptions were written for the new rows (`LMDCI`, `MDCm`, `IC4SDTM`, `CGMD`, `GMDC`, `LMGC`, `LGDC` and the husks), and every per-run paragraph was refreshed.

## Ring watch 4 (2026-12-07 morning)

Scans 8:17–8:20am: s1 t1155000 (18,180 alive), s2 t13795000 (12,527), s3 t785000 (21,649), s4 t1215000 (21,226). All four bakes are alive.
- **s2 broke out after 13M ticks in Temperate.** It had cycled with the tides between about 300 and 1,700 bodies since the start. From 13.3M it climbed to 13,017 at 13.8M, in all four climates and levels 0–4. The grazers that held it before fell below 20 each.
  - The breakout came through a new lineage, mirrored biters: one-row threads with near-palindrome code rows and a turn or reverse pair at the middle, so the IP bounces through the row, biting, growing, eating and dividing on each pass.
  - It's the Ring's first real predation: 13,966 bites and 183 kills in 200 ticks, mostly between kin, and 2,125 deaths within 500 ticks of a bite.
  - Rows are nearly all unique, so I added `--random N` to `stories.mjs`, which decodes bodies picked evenly through the run. Logged in survey.md ("s2 breaks out: mirrored biters") with an image.
- **s1 split at last, the other way round from s3.** `CLMD` fell from 10,039 to 3,691 and is now the hot side (Scorched 2,475, none in Frozen). `LMDC` (new to s1, 4,858) and `LMDCI` (3,958) hold the cold side. So `LMDC` is cold in s1 but was the hot lineage in s3: the layout is a lineage marker, not an adaptation.
- **s3:** `LMDC` is still 64% of the run everywhere. A blind runner, `mMDC`, rose from 146 to 1,654 in Temperate and Barren at level 1, with 0.81 survival.
- **s4:** `MDCm` rose to 4,379 and is now in Frozen too. `MCDL` (819, Frozen level 1) is new. The biggest body yet in any run is 1,188 cells, at 1.18M.
- Species descriptions were added for `mMDC`, `MCDL` and `I`, and the per-run paragraphs refreshed. s2's mirrored biters have no card, since no row of theirs reaches 20 bodies.

## Ring watch 5 (2026-12-08 evening; the rounds of 12-07 evening and 12-08 morning didn't fire)

The session's scheduled rounds stalled: watch 4's write-up was left uncommitted (committed now as cf6eb5c), and two rounds were missed. The bakes and the viewer kept running throughout (uptime 48 days). Scans 5:40–5:46pm: s1 t1885000 (21,541 alive), s2 t14545000 (22,623), s3 t1475000 (21,817), s4 t1875000 (22,486), each at about 5.5 ticks a second now that all four are crowded. All four runs hold every climate.
- **In all three looker runs, one layout now holds the whole ring.**
  - s1: `LMDC`, which arose in s1 on its own, went from 4,858 to 14,965 (70%). `LMDCI` fell from 3,958 to 28, and `CLMD`, s1's majority for its first million ticks, is under 20.
  - s4: the hot-side `MDCL` crossed into Frozen (3,248) and replaced `CMDL`, and is now 43% everywhere. The blind runner `MDCm` (29%) shares Temperate and Barren with it.
  - s3: `LMDC`, as before.
  - So the climate splits of watches 2–4 were a stage. `LMDC` won twice, and why that layout wins is an open question. Logged in survey.md.
- **s2's mirrored biters keep growing:** 13,017 → 22,288 by 14.55M, with level 4 newly full (3,312 bodies). Biting is real and heavy: 70,848 bites and 854 kills in 200 ticks, mostly kin on kin, against about 100 bites in each looker run. Survival stays high (0.51–0.67 at every level). The old grazer `C6SDTM` still holds Temperate's ground (303). The biggest s2 body yet has 944 cells.
- **Only known, or small:** armor 8 is held in s4 (10 bodies). Giants reach 1,144 cells in s1. Bites in the looker runs are still a handful, among kin.
- Descriptions were added for s2's commonest biter rows, and every per-run paragraph was refreshed. Most s2 bodies still have no card: few of their rows reach 20 bodies.

## Ring watch 6 (2026-12-08 evening)

Scans 8:17–8:31pm: s1 t1910000 (21,024 alive), s2 t14570000 (22,828), s3 t1500000 (21,517), s4 t1900000 (22,510). All four bakes are alive and hold every climate. They've slowed about threefold since 6pm: a 5,000-tick checkpoint took 15 minutes before and takes 45 now, about 1.9 ticks a second. The bakes still get a full core each. A Chrome tab that has used about two cores since 5:42pm is the likeliest cause (hyperthread contention); I left it alone.
- **The blind runner `mMDC` keeps rising in s3:** 146 at 535k, 2,063 at 1.475M, 2,407 now (11%), in Temperate and Barren at level 1. 81% survive 200 ticks, against 27% for `LMDC` (60%, down from 63%). In s1 it's 904, almost all in Barren.
- **New in s3: `TMDC`, a random walker** (303 bodies, mostly Barren). Its T aims at 0, 0, which gives a random direction each round. The decoder used to call that "toward the spot set by 0 and 0"; it now says the way is random (describe.ts).
- **s2** holds steady at 22.8k with the same kin biting (76,824 bites, 932 kills in 200 ticks). Its biter rows churn too fast for any to stay common; the commonest now are `IxMxMI]CGIDdBIRMr` (156, Frozen level 1) and `MxIxMx>dGCDoBIRM[` (89, Barren level 4). These now have descriptions. Card coverage stays thin, partly because ecology names a row from its frame's top row and the viewer from the IP's row, and for multi-row bodies those can differ.
- **Only known, or small:** insulation 12 (10 bodies) and armor 8 (16) are records for s1. s4 has a 754-cell thread giant. `GDCL` and `LGDC` growers crowd their looker neighbours (amensalism, z −3.4 to −3.8).

## Ring watch 7 (2026-12-09 morning)

Scans 8:17–8:29am: s1 t2140000 (21,067 alive), s2 t14790000 (23,305), s3 t1735000 (21,803), s4 t2120000 (22,316). All four bakes are alive and back to about 5.5 ticks a second, so last night's slowdown is over. Every climate is held in all four runs.
- **s2's biters armored up and are taking Scorched.** Scorched went from 3,208 to 3,844 bodies. The new rows put a K at each end of the mirrored row: `KxMxMxrdGDCB=CMrKxI` has armor 4 and eats plants as well as the dead (72 bodies in Scorched), and `KxMxMx>dGCDCB!CM[KxI` has 53. New families also live in Temperate's upper air: `SxMxIxrdGCD…` at level 4 and `4xMxIxrdGCD…` at level 3.
- **s2's grazer is going:** `C6SDTM` went from 303 to 212 to 79 since 14.545M, still all on Temperate's ground.
- **s2 giants:** many threads one cell tall now reach 300–1,100 cells. The biggest, at 1,112 cells (row `KFMxMKrdGC<IBRIMrdxMxKI$D*`), is a record for s2. The biggest body yet in s1 is a thread of 1,170 cells (`]MDC`).
- **The blind runners fell back:** `mMDC` went from 2,407 to 2,067 in s3 and from 904 to 452 in s1. In s3 it now does worse beside its own kind (z −3.3), so it's crowding itself. `TMDC` went from 303 to 85 in s3, and turned up in s1 (138). In s4, `MDCm` gained (6,064 → 6,708) against `MDCL` (10,118 → 9,118).
- **A naming fix:** `+` is a glyph (add), and ecology and novelty also used it to separate a code row from the body's other cells, so any row containing `+` was cut short there. Those rows never matched the viewer's code row, which is a big reason s2's bodies had no cards. The separator is now " + " with spaces, and this round's scans were redone. Plan names with other cells all read as new once in this round's new-finds list. Also, the "(fat only)" row's card is now filed under the empty row, as the viewer looks it up.

## Ring watch 8 (2026-12-09 evening)

Scans 8:17–8:22pm: s1 t2380000 (21,322 alive), s2 t15010000 (23,976), s3 t1980000 (21,945), s4 t2345000 (22,367). All four bakes are alive at about 5.5 ticks a second, and every climate is held in all four runs. Nothing new in kind.
- **s2:** steady at 24k, and Scorched holds at 3,878. The biter rows have turned over again: the commonest are now Frozen and Barren biters with 4–5 insulation, and armored `KxMxMM…KxI` rows in Scorched. Armor 8 (11 bodies) is a record for s2. Giants come and go, threads one cell tall of 260–500 cells, plus one sprawl of 366 cells. The grazer `C6SDTM` is back up to 114 from 79.
- **Looker runs:** `LMDC` holds 74% of s1 and 65% of s3, and `MDCL` 43% of s4. The blind runner `mMDC` keeps sliding in s3 (2,067 → 1,769). In s1, `CmMD` grows on Temperate's ground (266 → 351). The last of `LMDCI` in s3 is down to 172. s4's fastest body yet moves 0.182 cells a tick.

## Ring watch 9 (2026-12-10 morning)

Scans 8:17–8:22am: s1 t2620000 (21,454 alive), s2 t15225000 (24,300), s3 t2225000 (22,048), s4 t2575000 (22,560). All four bakes are alive at about 5.5 ticks a second, and every climate is held in all four runs.
- **A new biter family swept s2:** rows like `MxIxMxI_GCDdBRCM<`, with a branch (`_`) where the older rows had a plain turn, and 6 insulation. They now hold s2's top rows in Barren's upper levels and in Frozen at levels 1–2. Insulation 6 went from 1,584 to 7,209 bodies. Biting rose to 98,478 bites and 1,271 kills in 200 ticks, still kin on kin. Scorched fell back from 3,878 to 3,279 as the armored rows lost ground.
- **s2's grazer line changed label:** `C6SDTM` has left the common rows, and `C4SDTM`, a one-glyph mutant that behaves the same, holds Temperate's ground (219, all surviving 200 ticks).
- **Only known:** armor 8 (12 bodies) is a record for s3. `mMD` husks drifting at 0.309 cells a tick are the fastest in any run. The looker runs are unchanged: `LMDC` holds 70% of s1 and 65% of s3, `MDCL` 45% of s4, and s3's blind runner `mMDC` has levelled off at about 1,780.

## The side panel widens with the window (2026-12-10)

Robby asked for the side panel to use more of a very wide window. `#side` is now `clamp(340px, 30vw, 760px)` instead of a fixed 340 px, and the Ring view's canvas takes the width that's left, measured from the panel. At 2,800 px the panel is 760 px and the view 1,970 px. Sizes are still set once at load, so a window resized later needs a reload, as before.

## s2's giants (2026-12-10)

Robby asked about s2's giants. The write-up is in survey.md, under "s2's giants: fat threads that can't divide". The method was a set of one-off scripts in the session scratchpad, built with esbuild against src/, each loading a checkpoint:
- **A census** of 18 checkpoints from 12M to 15.3M: bodies of 100+, 200+ and 500+ cells, height, fat share, food store per cell, age.
- **A 2,000-tick replay** from 15.435M with `opDivide` and `opGrow` wrapped, to tell why each divide failed: food store under 3× its cells, a crowded tile, or no room for the copy.
- **A 600-tick replay** with `opCollect` wrapped, giving food per `C` by body size.
- **A 1,500-tick replay** with `log` wrapped, giving cuts, sheds and deaths for the 200+ cell bodies, against a sample of bodies of 30–60 cells.

In short: giants are a side effect of the mirrored loop, which runs `G` twice a round, adding fat at the row's tip. A long thread almost never manages to divide (1.5% of tries), since a whole copy needs a clear strip as long as itself and the tiles are crowded. So the food it can't spend on children becomes more thread. The length then pays: as a net it catches three times the food of smaller bodies. Bites cut it in two again and again (57% of its starting size lost in 1,500 ticks), but the IP's piece lives on, and half the giants outlast the replay, against 10% of mid-sized bodies. They have few children. Still open: whether the run gains from them, and why the looker runs have so few.

## Ring watch 10 (2026-12-10 evening)

Scans 8:24–8:30pm: s1 t2860000 (20,442 alive), s2 t15440000 (24,799), s3 t2455000 (21,590), s4 t2795000 (22,676). All four bakes are alive. They ran at 3–5 ticks a second this hour, slowed by the giant replays, and every climate is held in all four runs. Nothing new in kind.
- **s2:** the I_G family's branch has become a plain turn (`MxIxMxI>GCDdB…`), and armored versions with a K in the row now hold Scorched (3,850). Biting is at 99,912 bites and 1,647 kills in 200 ticks. The grazer line `C4SDTM` keeps Temperate's ground (158).
- **Only known:** s1's biggest body yet, and the biggest in any run, is a 1,215-cell `[MDC` thread (1,198×14). The looker runs can make giants too, but this one is 14 rows tall, not one. Insulation 9 (16 bodies) is a record for s3. `mMD` and `MD` husks set drift-speed records in s3 and s4. Looker shares are unchanged: `LMDC` 73% of s1 and 63% of s3, `MDCL` 44% of s4.

## Ring watch 11 (2026-12-11 morning)

Scans 8:17–8:22am: s1 t3100000 (20,589 alive), s2 t15650000 (25,092), s3 t2690000 (21,541), s4 t3020000 (22,789). All four bakes are alive at 5–5.7 ticks a second. Every climate is held in all four runs, Temperate and Barren most.

- **s2:** the I> family turned over again. The new top biter, `MxIxMxI>GDCdBCRM]` (243), buds before it eats (`G D C`) and turns right twice at the row's end to come back; it holds Barren. A blind `r` version (`MxIxMxIrGDCdBC=M]`, 156) holds Frozen, and an armored blind one (`MxKxMxI>GCDdB=CM<`, 93) joins Scorched. Biting eased a little: 93,930 bites and 1,400 kills in 200 ticks (from 99,912 and 1,647). The grazer line `C4SDTM` (252) is now the run's most common row. Giants go on: 29 flagged this round, 227–455 cells, nearly all one-row threads.
- **Only known:** insulation 11 in s1 (11 bodies), a first for that run. s3's `mMDC` fell from about 1,760 to 1,040. s4's `MDCm` rose to 30%. The looker runs' giants are thick: 551–704 cells, 8–17 rows tall.
- Notes: general ones for the new s2 rows, `MDC`, `DCm` and `MGCL`; every run's top rows refreshed.

## Ring watch 12 (2026-12-11 evening)

Scans 8:17–8:22pm: s1 t3345000 (21,275 alive), s2 t15865000 (25,294), s3 t2930000 (21,595), s4 t3245000 (22,479). All four bakes are alive at 4.9–5.6 ticks a second. Every climate is held in all four runs, Temperate and Barren most.

- **s2:** the I> biters turned over again, and this time the run swung to meat. The new rows mostly digest only the dead: meat-only bodies went from 8,295 to 18,271 and both-diet ones from 13,672 to 3,609 (s2's mix has swung between the two since 12-08, but never this far). One new branch has a `'` where the outward bite was, so it bites only on the way back; it carries 30–45 fat cells, moves slowly and lives high (levels 3–4) in Barren. A blind one (`…BCMe[`) holds Frozen's ground and bites its own kind most (18 kills). Bites are steady at 101,480, kills 1,579. The grazer line `C4SDTM` rose to 394.
- **s3:** an armored `LMDCI` (K off the loop) rose from 27 to 1,062, almost all low in Scorched. It breeds fast, and 19% survive.
- **Only known:** insulation 20 held by one body each in s3 and s4, the highest yet. 41 giants flagged across the runs, up to 573 cells; one in s1 (`GM5C`, 545 cells) is a thread standing up, 7 wide and 534 tall.
- Notes: general ones for the eight new s2 rows; every run's top rows refreshed. A stuck wait (`pgrep -f` matching its own shell) cost ten minutes; I killed it by PID.

## Ring watch 13 (2026-12-12 morning)

Scans 8:17–8:22am: s1 t3580000 (21,217 alive), s2 t16080000 (25,523), s3 t3165000 (22,046), s4 t3480000 (22,511). All four bakes are alive at 4.9–5.5 ticks a second. Every climate is held in all four runs, Temperate and Barren most.

- **s1:** the blind runner `mMDC`, s3's answer to the looker, has arisen in s1 on its own: 481 → 1,591, nearly all in Temperate, 74% surviving against the looker's 26%. `LMDC` slipped from 71% to 66%. Logged in the survey.
- **s2:** the biters turned over again. A new branch starts its row with insulation (`IxIxMxM…`) and steps before it reads; it eats only meat and holds Frozen and high Barren. Two armored rows with an `r` end hold Scorched. Bites 98,427, kills 1,655. A 921-cell one-row thread is the longest thread yet.
- **s3:** the armored `LMDCI` keeps rising (1,548, mostly low in Scorched); `mMDC` spread into Barren (279).
- **s4:** the grazer line now runs as `CsSDTM` (119), a mutant of its `C4SDTM`, nothing new in kind. An 836-cell thread stands upright (5×820).
- **Only known:** insulation 10 held by 55 bodies in s1; s2's fastest walker yet (`KxIxMxM>GDCdBMx1<`, 0.133 cells a tick).

## Who eats the giants' pieces? (2026-12-12)

Robby liked "a long-lived food store that the others keep biting pieces off" and asked to check it. A replay script (scratch `pieces.ts`) wraps `toDebris`, `destroy`, `die`, `sink`, `setOwner`, `opCollect` and `opBombAt` on the instance: every dead cell made during the replay is tagged with its source (a body of 150+ cells or not) and cause (bitten off, cut off by cold or heat, death), the tag follows the cell as it sinks, and a removal inside `opCollect` credits the eater. Two 2,000-tick runs, from s2 t15450000 and t16080000.

- Giants' pieces are eaten as reliably as anyone's (94–95%), mostly by bodies of 30–149 cells (78%); the giant itself takes back 2%.
- But they're a small pantry: 1.0–1.4% of living cells, 0.3–0.5% of the dead cells made, about 0.25% of bites. They're bitten less than their size would suggest.
- The run eats itself: 1.3–1.4M cells bitten off per 2,000 ticks, a fifth eaten straight back by the biter. Every eater was the same lineage as its food (s2 is one lineage now), so the "kin" split in the script told nothing.
- Survey's giants section updated: the "food store" is true in kind, small in size.

## Ring watch 14 (2026-12-12 evening)

Scans 8:17–8:22pm: s1 t3810000 (20,708 alive), s2 t16285000 (25,638), s3 t3390000 (21,907), s4 t3700000 (22,213). All four bakes are alive at 4.7–5.3 ticks a second. Every climate is held in all four runs, Temperate and Barren most.

- **s1:** after `mMDC`, the random walker `TMDC` has arisen on its own too (605, mostly level 3 in Temperate and Barren): s1 is retracing s3's pair of challengers to the looker. Logged in the survey. `mMDC` eased to 1,008.
- **s2:** another turnover. The armored rows now have `]` after the I, so a double right turn sits at each end of the row (five of the top eight, mostly in Scorched); the `I_` branch is back in Frozen (`MxIxMxI_GDCdBMx1r`, 235, the top biter); and a K-for-I mutant (armor 2, insulation 4) lives at the very top of Temperate. Bites 98,681, kills 1,619, steady.
- **s3:** armored `LMDCI` keeps climbing (2,256, 10% of the run) and has reached Frozen (539); `LMDC` is down to 56%.
- **Only known:** the biggest body in any run, s1's 1,309-cell `^MDC` thread (1,291×14), and s3's biggest yet (1,213, `[MDC`). Both are 11–14 rows tall.

## Ring watch 15 (2026-12-13 morning)

Scans 8:17–8:22am: s1 t4040000 (20,923 alive), s2 t16495000 (26,057), s3 t3625000 (21,754), s4 t3925000 (22,599). All four bakes are alive at 4.8–5.6 ticks a second. Every climate is held in all four runs, Temperate and Barren most.

- **s1:** two new lookers with a spare step hold Barren: `LMDXC` (277, levels 1–2, 76% survive against the plain looker's 24%) and `LMD_C` (188, level 3). `LMDXC`'s X never swaps anything: a 200-tick replay of all 277 saw 17,931 tries, every one 0, 0 with 0, 0, all failing. `LMDC` is down to 61%.
- **s2:** another turnover, back to biters that eat plants too. The top two rows are new: an armored `MxKxMxI>…M]` (453, Scorched and Temperate) and an `I_` row with two left turns at the end (419, Barren and Frozen, levels 2–4). An `IxKx` row has both armor 4 and insulation 4 and lives at the top of Temperate. Bites 105,229, kills 1,613. s2's fastest walker yet: `MxIxMxI_GDCdBCR`, 0.184 cells a tick.
- **s3:** armored `LMDCI` keeps climbing (2,745, 13%), now as much in Frozen (1,027) as in Scorched (1,298); `LMDC` 53%.
- **Only known:** s4's first armor 9 (11 bodies) and insulation 9 (15); `C6SDTM` in s4's top 10 (155), a one-glyph cousin of its grazer line.

## The lookers' death engine (2026-12-13)

Followed up on watch 15's puzzle (`LMDXC` 76% surviving 200 ticks, the plain looker 24%) at Robby's ask to dig into anything that catches the eye. Scratch replays from s1 t4040000 / t4140000, s3 t3735000, s4 newest: `spare.ts`, `chill.ts`, `loss.ts`, `lifecycle.ts`, `engine.ts` in the session scratchpad.

- **The spare step didn't matter: place did.** `LMDXC` sat at Barren level 1, the gentlest place for a looker. Like for like, median time to death was 577 ticks against `LMDC`'s 428 at level 1, and 274 against 249 at level 2. By t4140000 `LMDXC` and `LMD_C` were both gone.
- **Barren lookers starve, then freeze.** Of 2,068 lookers in Barren levels 1–3 with enough insulation at their core, 1,921 froze within 1,500 ticks. The need at their core at death equalled the need at the start for 1,874 of them: they didn't climb or drift. Their insulation fell instead, by 2–4 levels. Every insulation drop came with the store at about 1× the cells, i.e. while shedding. The cells shed most were their own loop (C 1,715, M 1,646) and protection (I 1,575, x 1,498). In a thin body the plain cells are articulation points, so the I goes early. The Climb's "it's hunger" finding holds in the Ring.
- **The real story is the whole species: lookers live about 20 ticks.** Every `LMDC` born in s1's first 400 ticks was followed to death (4,000 ticks): 107,801 born, a median life of 24 ticks (18–19 in Frozen and Scorched, about 80 in Barren and Temperate), first child at age 7, death 13 ticks after its last child, 1.1 children each. Most never grow and eat one or two dead cells in their lives. s3 is the same (`LMDC` median 26, 94,262 born; armored `LMDCI` 36 ticks in Scorched, dying of heat). s4's `MDCL`: 83,174 born in 300 ticks.
- **What feeds it: richness on dead cells.** A dead cell is worth `seaFeed` 2 × 10^need where it's eaten, and a 20-cell looker's store holds about 116, so at need 2 or more one dead cell fills it, and dividing needs only 3× its cells (60). s1's `LMDC` ate 354,001 dead cells in 300 ticks, most at need 5–8, high in Frozen and Scorched, where a looker (at most insulation 4) is 3+ levels short and each cell dies with chance about 0.5 a tick. The food there is the dead the cold just made: `LMDC`'s own deaths and pieces, and other kinds' (about half each). s4's `MDCL` is the same, with need 8 in Scorched its richest ground.
- **So s1, s3 and s4 hold a standing wave of births and deaths in the harshest air.** It turns over the whole looker population every few dozen ticks (s1: 80,873 born, 45,323 died in 300 ticks, in a run of 21k), and crowding (24 bodies a tile) caps it, not food. A body that dies at need n leaves about a third of its cells as dead cells, each worth 2·10^n, so the climate that kills it pays several new bodies for each death. That's a free lunch: "food is richer the harsher the place" was meant to pay protected bodies for the upkeep of living there, but for dead cells the place that pays is also the place that makes them.
- **Who really lives.** The blind runner `mMDC` lives 467 (s1) and 540 (s3) ticks, about 560 in Temperate. s2's top biters barely turn over (fewer than 20 born in 300 ticks); s2's mean 200-tick survival over all bodies is 0.53, against 0.32–0.37 in the looker runs.
- **For Robby (a rules question, needs new bakes):** the simplest fix is richness on plants only, so a dead cell stays worth 2 anywhere. A dying looker would then leave about 13 store against the 60 a division needs, and the engine stops. It would also cut what biters in the harsh climates earn from the dead, which may be the point of the question.

## Ring watch 16 (2026-12-13 evening)

Scans 8:17–8:29pm: s1 t4225000 (21,024 alive), s2 t16660000 (25,897), s3 t3810000 (22,272), s4 t4095000 (22,653). All four bakes are live but at 2.1–2.4 ticks a second, down from 4.8–5.6 this morning, probably from the afternoon's replays (several at once, 10+ minutes each) plus a busy Chrome; recheck next round. Every climate is held in all four runs.

- **s1:** `LMDC` 66% (13,976), most in Barren. `LMDXC` and `LMD_C` are gone. `mMDC` 1,463 in Temperate. The heavy non-breeders `LMGC`, `LGDC`, `GMDC` (150–200 each) survive 95–98%.
- **s2:** split up further: the top row is the old grazer `C4SDTM` with only 1.3% (336, Temperate's ground). Seven new top rows, all close variants of the `I_`/`I>` biter family: insulated ones high in Barren and Temperate, armored ones in Scorched. Notes written for all.
- **s3:** `LMDC` 53%; armored `LMDCI` 3,050 (14%), level 1 of Scorched and Frozen; `mMDC` 1,805.
- **s4:** `MDCL` 42%, `MDCm` 30%. Giants of 472 and 708 cells (`MDG^`), and the run's biggest body now 1,144 cells.
- **Doubler knots (the protection records).** Armor 20 (s1), insulation 13 and armor 16 (s3), insulation 20 and armor 16 (s4), up from a top of 9. An x doubles each cell it touches and the doubling stacks, so a `K` with x on all four sides counts 16: s1's armor-20 looker is 2 K and 1 I among 4 x. Twins with the same knot show it's inherited. All are lookers, mostly young (5–30 ticks); s3 has a family of armor-12 lookers in Temperate level 2, one 1,639 ticks old.
- **Correction to "The lookers' death engine".** I wrote that lookers feed where they're 3+ levels short of insulation. Measured, 94% of the bodies at need 5+ have no shortfall at all (5,372 in s1, 5,839 in s3, 6,156 in s4, 6,427 in s2's biters), nearly all through a ×4 knot (an I with an x each side). Yet only 2–5% are alive 1,000 ticks later, after about one child each. What kills them is upkeep: 2^need a cell a tick, 32–256× at need 5–8, so a full store lasts a few dozen ticks. Of 4,171 protected s1 lookers at need 5+, 4,144 lost their first cell within 300 ticks, nearly all to starvation shedding with the store at ≤1× the cells, and the cell shed first is most often the `C` at the far end of the code row, so the body can't eat again. Then the knot goes (insulation down by exactly 4 for 1,883 of 2,260 deaths) and the core freezes. The engine is as described: food from the dead at 10^need, eaten once, divide, starve. s2's biters run it too. Survey and notes corrected.
- **Only known:** survival by level falls with height in every run (s1: 0.44 at level 0 to 0.17 at level 4).
