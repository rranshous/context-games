# The Ring

The mode after the Climb, designed with Robby on 2026-12-05 and built the same day (RULES 7). This page describes what was built; the build's decisions and numbers are in the journal under "The Ring: build".

## Why

The Climb answered what it could. Each run ended up with one lineage. Frontiers were crossed by breeding across a border, and the frontier always paid. The Ring tries for more than one lineage, migrations, and boom-and-bust. It does that by making the world wide, banding its climates, moving them, and letting food run out.

## World

- **A ring.** 4,096 columns around by default (`size`, rounded up to whole 64-column tiles), wrapping in x with no edge: column 4,095's east neighbour is column 0. It's 1,536 rows tall (`tall`); the top and bottom rows are wall. Nothing opens over time; the whole world exists from tick 0.
- **Terrain** (all of it whole waves round the ring, so the seam is like anywhere else):
  - a floor band 5% of the height thick at the bottom, with hills up to another 10% (three sine waves, 2, 5 and 13 to a revolution);
  - ledges and overhangs above the ground: cellular automata on 8×3 cells, wrapping in x, from the valleys to about 18% of the height above the hilltops, thicker near the ground;
  - open air above that; pockets the air can't reach are filled in.
- **Four climates in quarters around the ring.** Going round from x′ = 0: Temperate, Frozen, Barren, Scorched, back to Temperate. Barren sits opposite Temperate, so lineages heading the two ways meet across a desert.
  - **Temperate:** needs nothing. The founders start here.
  - **Frozen:** needs insulation (`I`): 4 in its interior (`cold`).
  - **Barren:** needs nothing, but few plants grow and they're poor (see Food).
  - **Scorched:** needs armor (`K`): 4 in its interior (`heat`), K reused as "shell" against heat.
  - **Graded edges** 300 columns wide (`edge`, at most half a quarter), centred on each border. A climate's weight ramps 0 → 1 across its edge; its need is the weight in whole levels, `min(n, floor(weight × (n + 1)))`, so each level of a 0–4 edge is 60 columns wide and the border itself needs 2.
- **Altitude is the second axis.** `levels` (5) equal bands of rows from the bottom up, each about 307 rows: level 0 holds the ground and the hills, the ledges reach into level 1, and level 4 is the top. Each level adds 1 to the insulation need. High in Scorched needs both K and I.
- **Need is a whole number per cell, computed, never stored.** A cell's climate column is x′ = (x − season offset) mod w. Its insulation need is `cold[x′] + altitude(y)` and its armor need is `heat[x′]`; its need is the two together.

## Rules (the Climb's, with "step" replaced by need)

- **Short of protection:** a cell dies with chance `toxinRate × toxinStep^(over − 1)` a tick (0.005 × 10^(over − 1)), where `over = max(insulation need − insulation, armor need − armor)`. The larger shortfall decides: two hazards, the worse one dominating (an exact sum of the two chances is within 2× of it). A cell killed this way dies "frozen (too cold)" or "burned (too hot)", whichever shortfall is bigger.
- **Upkeep:** every cell burns ×2^need on top of the Climb's per-glyph burn (plain 1, K and I 1, fat ½); a full body of plain cells lasts 1,500 ticks unfed where nothing is needed (`hunger`).
- **Food is richer the harsher the place:** a plant or dead cell is worth ×10^need where it's eaten, still capped so one meal can't take a body past its store (4 per cell, 16 per fat cell).
- **Unchanged:** body chemistry (K, I, ~, x, n), shedding order (fat, plain cells, protection last), crowding (DIVIDE fails in a 64×64 tile holding 24 bodies), rich corpses, marine snow (dead cells sink), lifespans by pace, upkeep only in tiles near life.

## Seasons

**Default since 2026-12-05: tides alone** (`season=0&tide=300&tideperiod=200000`). In the seed-1 trials, a steady turn wiped out every variant by about 100k ticks: the founders can't migrate, so the heat crosses them. Tides let a crash and a recovery happen, and in seed 1 the survivors climbed into the air and a predator boom followed. `bake.sh` spells the settings out in the query, so every run describes itself. The steady turn below is still there (`season`), and it adds to the tides.

The whole climate pattern turns around the ring toward +x: the offset is `floor(t / season) mod w`, one column every 250 ticks (`season`; 0 holds it still), so a full turn of the default ring takes 1,024,000 ticks. A fixed spot sees the climate to its west arrive: the founders' Temperate middle first feels Scorched's graded edge after about 53,000 ticks (need 1 by about 68,000; Scorched reaches the start's middle by about 105,000). A climate's 1,024-column quarter passes over a spot in about 256,000 ticks. Altitude doesn't move.

**Tides** (`tide`, `tideperiod`; off by default): the pattern also sways `tide` columns each way and back every `tideperiod` ticks, as an integer triangle wave added to the season's turn. `season=0&tide=300` gives tides alone: an edge sweeps 600 columns and comes back, so a population can survive by adapting in place or by waiting out the bad half, without having to migrate.

## Food runs out

- **Plant spots** are placed like the Climb's: on a grid every 5 cells, with chance 0.3 × meadow(x) (meadows and barrens across the width: three whole waves round the ring) × 2 on a ledge or the ground × ½ above level 0. About 19,000 at the default size.
- **Fertility** f per spot, from 0.05 to 1 (`fertMin`), starting at 1:
  - eating its plant multiplies f by 0.7 (`graze`);
  - untouched, it recovers toward 1: f(t) = 1 − (1 − f₀)·e^(−(t − t₀)/20,000) (`recover`), worked out from the tick it was last eaten (a Float32 and a Float64 per spot), so sleeping tiles cost nothing;
  - an empty, untouched spot regrows after `spawnInterval / f` ticks (spawnInterval 40), checked against its fertility only once it has waited the shortest time, 40.
- **Barren moves with the seasons.** Every spot has a fixed random rank; a spot grows only while rank < 1 − 0.9 × barren(x′), so a tenth of the spots grow in Barren's interior (`barren`), and fertility is capped at 1 − 0.7 × barren(x′), 0.3 in the interior (`barrencap`). Both are graded across Barren's edges. A plant standing when Barren arrives stays until it's eaten.
- Plants ripen as in the Climb: one more meal's worth every 250 ticks left uneaten, up to 8.

## Founders

`w=climber,diver,hunter`: each founder plus 40 copies (`seals`) scattered through the start, a 300 × 48 band just above the highest ground in the middle of Temperate (x 362–661 at the default size). The hunter starts with the grazers; nothing gets a special realm.

## Engineering

- **Replaces the Climb in the sim.** `ring=1` (no `climb=1`), RULES 7. The Climb's growing steps, `yShift`, the `realm: deep` start, and the old-save upgrades that served it (zone-less saves, Int32 owners, rules 1–2 registries) are gone: Climb checkpoints no longer load (they're archived in R2, and the site's clips and atlas are already baked).
- **Wrap in x.** `idx(x, y)` wraps any x onto the board; `wx`, `dxw` (the short way round) and `nbr(c, d)` are the helpers. Everything that touches neighbours wraps: traits, shed, cut-off cells, articulation points, collect, grow, flow, ooze, divide, the bulk shift (a body stepping over the seam is re-sorted, since its board order changes), edges, LOS (Bresenham the short way), the scan window, BOMB's search, food blocks, regrowth's "touched", and tiles (with zones and so ids). Per-body bounding boxes (scan window, food search, divide, ooze, genomes) are taken relative to one of the body's cells, so a body must be narrower than half the ring (2,048 columns). The Ring's width is whole 64-column tiles and 8-column food blocks, so tiles and blocks don't straddle the seam.
- **Where board order mattered**, the seam uses local order instead, so it plays like anywhere else: SCAN breaks ties by place in its own window (row, then column from its left edge), OOZE by row and column measured from the IP.
- **Upkeep's fast path:** a body whose cells all share one need (one altitude level, and one constant-need run of climate columns) burns 2^need × its cached burn sum, with no reads of the code grid. Otherwise cell by cell.
- **Board:** `board.ring` holds per-climate-column tables (cold, heat, barren, constant-need runs), the altitude by row, the spots' ranks and the ground's top row by column. World holds `fert` and `fertAt` per spot.
- **Viewer** (`src/ring-view.ts`, `?ring=1` or the Ring button; bakes with `?bake=runs/bake/<name>`, `&cam=x,y,zoom`):
  - **A camera that wraps.** Drag, keys or the strip pan endlessly left and right; the seam isn't drawn or marked (the camera's x is kept on 0 … w and every column is taken mod w). Zoom with pinch, ctrl-wheel, +/- or the buttons, from 24 px a cell (glyphs from 10) out to the whole ring once across the view; below 1 px a cell the view samples a cell per pixel and draws bodies as dots at their IPs.
  - **Colours.** The scenery is tinted by each cell's climate now (Temperate green, Frozen blue-white, Barren sand, Scorched rust, muted), weighted across the graded edges so each need level of an edge shows as a step; each altitude level is paler and colder. Rock is dark with a touch of its climate. Bodies are the only saturated colour: meat-eaters red, both diets magenta, grazers by protection (insulated blue → violet with more I, armored orange → brown with more K, I = K cyan, neither near-white). Plants go green → gold as they ripen and fade into the scenery as their spot's fertility drops.
  - **Overview strip** above the view: the whole ring unrolled at its current season, a climate band with names, the world squashed to the strip's height with bodies as dots, population density along the bottom, a marker where the pattern has turned to (climate column 0) with "turned N", and the view's box (two pieces across the seam). Tap or drag along it to jump.
  - **Labels:** altitude lines with each level's insulation; each climate's name and need over its middle, or, close in, the climate under the view's middle (with "edge").
  - **Panel:** tick, alive, season (columns turned, share of a turn), plants standing and mean fertility, a climate × altitude grid of the living (by IP, shaded by count), armor and insulation, diets, colour key, the top two body plans per climate, deaths. Recomputed at most every 0.5 s (longer if it's slow).
  - **Hover:** the body or dead cell there, the plant (food, ripeness), the plant spot's fertility and regrowth time (or dormant in Barren), and the place: climate, altitude, insulation and armor need, food multiplier.
  - **What this kind does** (a picked body, at the top of the card): the watch's own description of the body's kind (code row), written by the model at each watch round from `dist/stories.mjs` (the decoded loops of each common row in a checkpoint) and the reports: a general paragraph on the kind's habits (`"<row>"` in docs/species-notes.json) and one on its place in this run (`"s<seed>|<row>"`). Rows without one go straight to the decode.
  - **How it works** (a picked body): its IP's loop decoded step by step with what each value means (`describeBody`, src/sim/describe.ts), the gist (senses, moves, diet, breeding, where its protection lets it live), what's off the loop, its kind (code row) alive now by climate and level, and the last watch round's card for that row from the bake's `species.json` (`dist/cards.mjs`, notes in docs/species-notes.json).
  - **Explorer:** `explorer.ring()` (tick, offset, alive by climate × level, plants, view), `look(x, y?, zoom?)`, `follow(id)`, `pick(id)`, `hover(x, y)`, and `screenshot()` with the strip on top.
- **Tests:** `node dist/ringtest.mjs --verify test/ring.json`: a golden ring (640 × 384, 3 levels, seasons turning 50 columns, hashed every 500 ticks to 5,000), a save at 2,500 carried on to the same hash, a loaded save that re-saves byte for byte, traits and neighbours of a body straddling the seam, and a ring turned half way round playing out cell for cell the same as the original for 3,000 ticks. `node dist/check.mjs --verify test/golden.json` still covers the classic modes.
- **Speed:** about 5 µs a body a tick (bench: 5.7 ms/tick at 1,350 bodies, 15.6 at 3,000, 28.4 at 4,800), and about 300 MB for the default ring.
- **Runs:** seeds 1–4 baked in parallel at nice 19 / ionice 3, one thread each (`./bake.sh <seed>`, run names `ring1-sN`).

## Questions to watch

- Do the two directions give separate lineages? When they meet across Barren, or on the far side of Scorched, what happens?
- Do populations follow their band (migration) or adapt in place?
- Does food that runs out give nomads and boom-and-bust waves?
- High in Scorched: which came first, `K` or `I`, and is the route the same across seeds?
