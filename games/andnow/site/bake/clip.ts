// Clip baker for theclimb.site: load a checkpoint, replay it, and record a window of the board
// every few ticks into a small gzipped clip the <climb-clip> player draws. A browser can't load
// the sim (a checkpoint is GBs in memory), so a moment is baked here once, cell by cell.
//
//   node dist/site-clip.mjs <ckpt> --x X --y Y --w W --h H --ticks N --every K --out clip.bin [--follow id]
//   node dist/site-clip.mjs <ckpt> --jobs jobs.json --ticks N --every K   (many windows, one replay)
//   --colour lineage  colours bodies by founder line (Climber blue, Diver orange, Hunter red) instead of chemistry
//   node dist/site-clip.mjs <ckpt> --scan                                 (where to point a window)
//
// Clip format (all of it gzipped): u32 LE header length, the header as JSON (see Header), then
// one record per frame: varint run count, then runs of (varint skip, varint length, length
// varint cell values). A frame is coded against the one before it moved to this frame's
// origin (so a panning clip only sends the cells that came into view or changed); the first
// is coded against all zeros. A cell value is a kind (V.*) below 16, or a body cell:
// 16 + (((body index × 64) + glyph code) × 2 + 1 if it's the body's IP).
import { readFileSync } from 'node:fs';
import { encodeFrame, writeClip } from './clipfile';
import { bodyColor } from '../../src/climb-view';
import { GLYPHS, glyphOf } from '../../src/sim/glyphs';
import { readSave } from '../../src/readsave';
import { loadWorld } from '../../src/sim/save';
import { CONFIG, DEBRIS, type Warrior } from '../../src/sim/world';

/** Cell kinds under 16 (the player's palette is keyed by these). */
const V = { open: 0, rock: 1, debris: 2, corpse: 3, plant: 4 /* 4..8: ripeness 1..5 */, body: 16 } as const;
if (GLYPHS.length > 64) throw new Error('glyph codes no longer fit 6 bits');

/**
 * One window to record. A jobs file may leave the window to be found once the checkpoint is
 * loaded (so a scan and a bake share one load): among the living bodies on `step` whose code
 * row matches `name` (a regex) and whose pace is at least `minPace`, follow the `biggest` or
 * `fastest` (or the given id, falling back to the biggest if it's dead), or with no x/y and
 * no follow, sit on the densest patch of them; `edge: n` puts the line below step n across the
 * window's middle.
 */
interface Job { x: number; y: number; w: number; h: number; out: string; follow?: number; colour?: string; pick?: { step?: number; name?: string; minPace?: number; follow?: number | 'biggest' | 'fastest'; edge?: number } }
interface Header {
  v: 1; run: string; seed: number; t0: number; every: number; frames: number;
  w: number; h: number; worldW: number;
  /** Each frame's top-left cell, in the checkpoint's rows (fixed unless following). */
  origin: [number, number][];
  follow?: number;
  /** The steps the clip's rows cross: n, first row, height (the player shades sky and rock from them). */
  steps: { n: number; top: number; h: number }[]; stepLo: number; stepHi: number; sea: number; ripeMax: number;
  /** Bodies by index (as first seen): id, code-row name, colour, born, diet and shell. */
  bodies: { id: number; name: string; rgb: number[]; born: number; diet: string; armor: number; insulation: number; line: string }[];
  /** What body colours mean: 'chemistry' (as the Climb's viewer) or 'lineage' (each founder's line its own colour). */
  colour: string;
}

const args = process.argv.slice(2), src = args[0];
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args[i + 1]; };
const num = (k: string, d?: number) => { const s = opt(k); if (s === undefined) { if (d === undefined) throw new Error(`--${k} needed`); return d; } return Number(s); };
if (!src) { console.error('usage: site-clip <ckpt> --x --y --w --h --ticks --every --out [--follow id] | --jobs f.json | --scan'); process.exit(1); }

const t0 = Date.now();
const w = loadWorld(await readSave(src), true);
console.log(`loaded ${src} t${w.t} ${w.w}×${w.h} alive ${w.living().length} in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
const b = w.board, W = w.w;

// A body's name: the glyphs of its y=0 row relative to its origin, '.' dropped (as ecology.ts names rows).
const nameOf = (id: number) => {
  const wr = w.warrior(id);
  const row = w.cellsOf(id).filter((c) => ((c / W) | 0) === wr.oy && w.code[c] !== 0).sort((a, c) => a - c).map((c) => glyphOf(w.code[c])).join('');
  return row || '(fat only)';
};
const stepAt = (y: number) => b.step![y * W];

if (args.includes('--scan')) { scan(); if (!opt('jobs')) process.exit(0); }

const jobs: Job[] = opt('jobs') ? JSON.parse(readFileSync(opt('jobs')!, 'utf8'))
  : [{ x: num('x'), y: num('y'), w: num('w', 200), h: num('h', 150), out: opt('out') ?? 'clip.bin', follow: opt('follow') ? Number(opt('follow')) : undefined }];
for (const j of jobs) if (j.pick) resolve(j);
const colourBy = opt('colour') ?? 'chemistry';
/** Lineage colours: the three founders' as their starting chemistry, any other line from its name. */
const lineRGB = (line: string): number[] => ({ Climber: [90, 170, 255], Diver: [255, 170, 60], Hunter: [220, 50, 70] } as Record<string, number[]>)[line]
  ?? [0, 8, 16].map((s) => 110 + ((([...line].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> s) & 255) * 0.55) | 0);
const N = num('ticks', 120), K = num('every', 1), frames = Math.floor(N / K) + 1;

interface Rec { job: Job; head: Header; bodyIx: Map<number, number>; prev: Uint32Array; px: number; py: number; out: number[]; cx: number; cy: number }
const shift0 = w.yShift;
const recs: Rec[] = jobs.map((job) => ({
  job, bodyIx: new Map(), prev: new Uint32Array(job.w * job.h), px: job.x, py: job.y, out: [], cx: job.x + job.w / 2, cy: job.y + job.h / 2,
  head: { v: 1, run: src.replace(/.*\/(climb[^/]*)\/.*/, '$1'), seed: w.seed, t0: w.t, every: K, frames, w: job.w, h: job.h, worldW: W, origin: [], follow: job.follow, colour: job.colour ?? colourBy,
    steps: [], stepLo: b.stepLo!, stepHi: b.stepHi!, sea: b.seaLevel!, ripeMax: CONFIG.foodRipeMax, bodies: [] },
}));

/**
 * Where a following window sits now: centred on the body's IP (for a giant that's where the
 * action is, not the middle of its thread), moving only once the IP strays past a slack box,
 * then just enough (so the IP's running about inside a body doesn't shake the picture).
 */
function place(r: Rec) {
  const { job } = r, D = w.yShift - shift0; // (rows joined on above move everything down)
  const wr = job.follow === undefined ? undefined : w.warrior(job.follow);
  if (!wr?.alive) return [r.px, r.py];
  const mx = wr.ipX + 0.5, my = wr.ipY - D + 0.5, sl = Math.max(3, Math.min(job.w, job.h) * 0.15);
  if (r.head.origin.length === 0) { r.cx = mx; r.cy = my; }
  r.cx += Math.max(0, Math.abs(mx - r.cx) - sl) * Math.sign(mx - r.cx);
  r.cy += Math.max(0, Math.abs(my - r.cy) - sl) * Math.sign(my - r.cy);
  return [Math.max(0, Math.min(W - job.w, Math.round(r.cx - job.w / 2))), Math.max(0, Math.min(w.h - D - job.h, Math.round(r.cy - job.h / 2)))];
}

function record(r: Rec) {
  const { job, head } = r, D = w.yShift - shift0, [ox, oy] = place(r), cur = new Uint32Array(job.w * job.h);
  for (let j = 0; j < job.h; j++) for (let i = 0; i < job.w; i++) {
    const x = ox + i, y = oy + j + D;
    if (x < 0 || y < 0 || x >= W || y >= w.h) { cur[j * job.w + i] = V.rock; continue; }
    const c = y * W + x, o = w.ownerOf(c);
    let v: number;
    if (o >= 0) {
      let k = r.bodyIx.get(o);
      if (k === undefined) {
        const wr = w.warrior(o), t = (wr.traits ??= w.traitsOf(wr));
        k = head.bodies.length; r.bodyIx.set(o, k);
        const line = wr.name.split('·')[0];
        head.bodies.push({ id: o, name: nameOf(o), rgb: (r.job.colour ?? colourBy) === 'lineage' ? lineRGB(line) : bodyColor(w, o).map(Math.round), born: wr.born, diet: t.meat ? (t.plants ? 'both' : 'meat') : 'plants', armor: t.armor, insulation: t.insulation, line });
      }
      const wr = w.warrior(o);
      v = V.body + ((k * 64 + w.code[c]) * 2 + (c === wr.ipY * W + wr.ipX ? 1 : 0));
    } else if (b.terrain[c] !== 0) v = V.rock;
    else if (o === DEBRIS) v = w.flesh.get(c) ? V.corpse : V.debris;
    else if (w.resource[c]) v = V.plant + Math.max(0, Math.min(4, w.ripe.get(c) - 1));
    else v = V.open;
    cur[j * job.w + i] = v;
  }
  encodeFrame(r.out, cur, head.origin.length ? r.prev : null, ox - r.px, oy - r.py, job.w, job.h);
  head.origin.push([ox, oy]);
  r.prev = cur; r.px = ox; r.py = oy;
}

const tb = Date.now();
for (let f = 0; f < frames; f++) {
  if (f) for (let k = 0; k < K; k++) w.tick();
  for (const r of recs) record(r);
  if (f % 10 === 0) console.log(`frame ${f}/${frames - 1} t${w.t} ${((Date.now() - tb) / 1000).toFixed(0)}s`);
}
for (const r of recs) {
  const { head } = r, D = w.yShift - shift0;
  const ys = head.origin.map((o) => o[1]), lo = Math.min(...ys), hi = Math.max(...ys) + head.h;
  // Step bands in the checkpoint's rows (the board now may have grown above: shift back by D).
  for (let n = b.stepLo!; n <= b.stepHi!; n++) {
    const top = b.stepTop![n - b.stepLo!] - D, h = b.stepH![n - b.stepLo!];
    if (top < hi && top + h > lo) head.steps.push({ n, top, h });
  }
  head.stepLo = b.stepLo!; head.stepHi = b.stepHi!; head.sea = b.seaLevel! - D;
  const gz = writeClip(r.job.out, head, r.out);
  console.log(`${r.job.out}: ${frames} frames ${head.w}×${head.h}, ${head.bodies.length} bodies, ${(r.out.length / 1024).toFixed(0)} KB raw → ${(gz / 1024).toFixed(0)} KB gz`);
}
console.log(`replayed ${N} ticks in ${((Date.now() - tb) / 1000).toFixed(0)}s`);

/** Find a job's window from its pick (see Job). */
function resolve(j: Job) {
  const p = j.pick!, re = p.name ? new RegExp(p.name) : null;
  const cands = w.living().filter((wr) => (p.step === undefined || stepAt(wr.ipY) === p.step) && (!p.minPace || (wr.traits ??= w.traitsOf(wr)).pace >= p.minPace) && (!re || re.test(nameOf(wr.id))));
  const say = (s: string) => console.log(`${j.out}: ${cands.length} candidates; ${s}`);
  if (p.follow !== undefined) {
    const by = (f: (wr: Warrior) => number) => cands.reduce((a, c) => (f(c) > f(a) ? c : a), cands[0]);
    let id = typeof p.follow === 'number' && w.warrior(p.follow)?.alive ? p.follow : undefined;
    if (id === undefined && cands.length) id = (p.follow === 'fastest' ? by((wr) => (wr.traits ??= w.traitsOf(wr)).pace) : by((wr) => wr.cellCount)).id;
    if (id === undefined) throw new Error(`${j.out}: nobody to follow`);
    const wr = w.warrior(id);
    j.follow = id; j.x = wr.ipX - (j.w >> 1); j.y = wr.ipY - (j.h >> 1);
    say(`following ${id} ${nameOf(id)} cells ${wr.cellCount} pace ${(wr.traits ??= w.traitsOf(wr)).pace.toFixed(2)} at ${wr.ipX},${wr.ipY}`);
    return;
  }
  // Densest: count IPs in quarter-window bins, take the best 4×4 block (or the best run of 4 along the edge row).
  const bw = Math.max(1, j.w >> 2), bh = Math.max(1, j.h >> 2), line = p.edge === undefined ? -1 : b.stepTop![p.edge - b.stepLo!] + b.stepH![p.edge - b.stepLo!];
  const y0 = line >= 0 ? line - (j.h >> 1) : 0, grid = new Map<string, number>();
  for (const wr of cands) {
    if (line >= 0 && Math.abs(wr.ipY - line) > j.h >> 1) continue;
    const k = `${Math.floor(wr.ipX / bw)},${line >= 0 ? 0 : Math.floor(wr.ipY / bh)}`;
    grid.set(k, (grid.get(k) ?? 0) + 1);
  }
  let best = -1, bx = 0, by = 0;
  for (const k of grid.keys()) {
    const [kx, ky] = k.split(',').map(Number);
    for (let ax = kx - 3; ax <= kx; ax++) for (let ay = line >= 0 ? 0 : ky - 3; ay <= (line >= 0 ? 0 : ky); ay++) {
      let n = 0;
      for (let dx = 0; dx < 4; dx++) for (let dy = 0; dy < (line >= 0 ? 1 : 4); dy++) n += grid.get(`${ax + dx},${ay + dy}`) ?? 0;
      if (n > best) { best = n; bx = ax; by = ay; }
    }
  }
  j.x = Math.max(0, Math.min(W - j.w, bx * bw)); j.y = line >= 0 ? y0 : Math.max(0, Math.min(w.h - j.h, by * bh));
  say(`densest window ${j.x},${j.y} holds ${best}`);
}

/** Where's the action: the board's steps, the biggest bodies, and the most crowded 200×150 windows per step. */
function scan() {
  console.log('steps', Array.from({ length: b.stepHi! - b.stepLo! + 1 }, (_, k) => `${k + b.stepLo!}: rows ${b.stepTop![k]}+${b.stepH![k]}`).join(' · '), 'sea', b.seaLevel);
  const living = w.living();
  const big = living.map((wr) => ({ wr, n: w.cellsOf(wr.id).length })).sort((a, c) => c.n - a.n).slice(0, 15);
  for (const { wr, n } of big) { const t = (wr.traits ??= w.traitsOf(wr)); console.log(`big ${wr.id} cells ${n} at ${wr.ipX},${wr.ipY} step ${stepAt(wr.ipY)} pace ${t.pace.toFixed(2)} arm ${t.armor} ins ${t.insulation} ${t.meat ? 'meat' : ''} ${nameOf(wr.id)}`); }
  for (const id of (opt('ids') ?? '').split(',').filter(Boolean).map(Number)) {
    const wr = w.warrior(id), t = wr?.alive ? (wr.traits ??= w.traitsOf(wr)) : undefined;
    console.log(`id ${id}`, t ? `at ${wr.ipX},${wr.ipY} step ${stepAt(wr.ipY)} cells ${wr.cellCount} pace ${t.pace.toFixed(2)} ${nameOf(id)}` : 'not alive');
  }
  const BW = 200, BH = 150, grid = new Map<string, { n: number; cells: number; names: Map<string, number>; lin: Map<string, number> }>();
  for (const wr of living) {
    const k = `${Math.floor(wr.ipX / BW)},${Math.floor(wr.ipY / BH)}`, g = grid.get(k) ?? { n: 0, cells: 0, names: new Map(), lin: new Map() };
    g.n++; g.cells += wr.cellCount ?? 0;
    const nm = nameOf(wr.id); g.names.set(nm, (g.names.get(nm) ?? 0) + 1);
    const ln = wr.name.split('·')[0]; g.lin.set(ln, (g.lin.get(ln) ?? 0) + 1);
    grid.set(k, g);
  }
  const bySteps = new Map<number, [string, typeof grid extends Map<string, infer G> ? G : never][]>();
  for (const e of grid) { const s = stepAt(Number(e[0].split(',')[1]) * BH); (bySteps.get(s) ?? bySteps.set(s, []).get(s)!).push(e); } // (a window by the step at its top row)
  for (const [s, es] of [...bySteps].sort((a, c) => a[0] - c[0])) {
    es.sort((a, c) => c[1].n - a[1].n);
    console.log(`step ${s}: ${es.reduce((a, e) => a + e[1].n, 0)} bodies in ${es.length} windows`);
    const here = living.filter((wr) => stepAt(wr.ipY) === s).map((wr) => ({ wr, t: (wr.traits ??= w.traitsOf(wr)), n: wr.cellCount }));
    const line = (a: typeof here) => a.map(({ wr, t, n }) => `${wr.id}@${wr.ipX},${wr.ipY} ${nameOf(wr.id)} n${n} p${t.pace.toFixed(1)}`).join(' | ');
    console.log('  fastest', line(here.sort((a, c) => c.t.pace - a.t.pace).slice(0, 4)));
    console.log('  biggest', line(here.sort((a, c) => c.n - a.n).slice(0, 4)));
    for (const [k, g] of es.slice(0, num('top', 6))) { const [tx, ty] = k.split(',').map(Number); console.log(`  window ${tx * BW},${ty * BH} bodies ${g.n} kinds ${[...g.names].sort((a, c) => c[1] - a[1]).slice(0, 4).map(([n, c]) => `${n}×${c}`).join(' ')} · ${[...g.lin].map(([n, c]) => `${n} ${c}`).join(', ')}`); }
  }
}
