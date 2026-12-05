// Atlas baker for theclimb.site's Explore page: a seed's checkpoints turned into small static
// frames a visitor can scrub through (the whole tower, then a step up close).
//
//   node dist/site-atlas.mjs <runs/archive/climb7-sN> [--frames 80] [--only t,t,…] [--out runs/site/atlas] [--plan-only]
//
// A checkpoint is read without building a World: the save's arrays are views onto the gunzipped
// bytes and only the table entries we need are parsed (the root, the board, the living, their
// cell sets, the plant spots). That's ~5 s of parsing plus the gunzip, and the buffer's size in
// memory, against minutes and 2× that for loadWorld.
//
// Out, per seed (runs/site/atlas/sN/):
//   peek.json        every checkpoint's tick and board range (cheap: the first MB of each)
//   plan.json        the ticks chosen for frames
//   manifest.json    the frames baked so far, the tower's bands, and index.json's whole series
//   t{tick}.json     a frame: tick, alive, board, per step stats and crop rectangles (see Frame)
//   t{tick}-map.png  the tower: every step a band of BAND px over 500 px (4 columns a px)
//   t{tick}-true.png the board in true proportion, 20 cells a px
//   t{tick}-s{n}.png a step's densest 480×270 window, one cell a px (n as p3 / m2 / 0)
// A frame's JSON is written last, so a rerun skips frames that are done (resumable).
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, writeFileSync, createReadStream } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createGunzip, deflateSync } from 'node:zlib';
import { CODE, glyphOf } from '../../src/sim/glyphs';
import { readSave } from '../../src/readsave';

const BAND = 56, MAPW = 500, MAPC = 4, TRUEC = 20, CW = 480, CH = 270, DEBRIS = -2;
const K = CODE['K'], INSUL = CODE['I'], FLIP = CODE['~'], DOUBLE = CODE['x'], MASK = CODE['n'], FAT = CODE['.'], MOVE = CODE['M'], BITE = CODE['B'], COLLECT = CODE['C'];

type J = any; // (save table entries: plain JSON)
const args = process.argv.slice(2), dir = args[0];
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args[i + 1]; };
if (!dir) { console.error('usage: site-atlas <runs/archive/climb7-sN> [--frames 80] [--only t,t] [--out dir] [--plan-only]'); process.exit(1); }
const seedName = dir.replace(/\/$/, '').replace(/.*climb7-/, '');
const out = join(opt('out') ?? 'runs/site/atlas', seedName);
mkdirSync(out, { recursive: true });
const T0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0)}s rss ${(process.memoryUsage().rss / 2 ** 30).toFixed(1)}G] ${s}`);
const file = (t: number) => join(dir, `t${String(t).padStart(7, '0')}.andnow.gz`);

// ---------------------------------------------------------------- reading saves

/** Where each table entry is in `b` (from..to, exclusive), given where the table starts. Lines (v2, v3) or a JSON array's items (v1). */
function entryOffsets(b: Uint8Array, from: number, to: number, lines: boolean): number[] {
  const offs = [from];
  if (lines) { for (let i = from; i < to; i++) if (b[i] === 10) offs.push(i + 1); if (offs[offs.length - 1] !== to) offs.push(to + 1); return offs; }
  let depth = 0, inStr = false, i = from;
  for (; i < to; i++) {
    const c = b[i];
    if (inStr) { if (c === 92) i++; else if (c === 34) inStr = false; continue; }
    if (c === 34) inStr = true;
    else if (c === 123 || c === 91) depth++;
    else if (c === 125 || c === 93) { if (depth === 0) break; depth--; }
    else if (c === 44 && depth === 0) offs.push(i + 1);
  }
  offs.push(i + 1);
  return offs; // (entry k is offs[k] .. offs[k+1]-1, either way)
}

const MAGIC = 'andnow save 3\n', td = new TextDecoder();
const TYPED: Record<string, any> = { Int8Array, Uint8Array, Uint16Array, Int32Array, Float32Array, Float64Array };

class Save {
  header: J; offs: number[]; blobAt: number;
  constructor(public b: Uint8Array, prefix = false) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (td.decode(b.subarray(0, 14)) === MAGIC) {
      if (prefix) { this.header = { root: { $r: 0 } }; this.offs = entryOffsets(b, 14, b.length, true); this.blobAt = 0; return; }
      const n = dv.getUint32(b.length - 4, true);
      this.header = JSON.parse(td.decode(b.subarray(b.length - 4 - n, b.length - 4)));
      this.offs = entryOffsets(b, 14, 14 + this.header.tableBytes, true);
      this.blobAt = Math.ceil((14 + this.header.tableBytes) / 8) * 8;
      return;
    }
    const n = dv.getUint32(0, true), hb = b.subarray(4, Math.min(b.length, 4 + n));
    const at = Buffer.from(hb.buffer, hb.byteOffset, hb.length).indexOf('"table":[');
    if (at < 0) { // v2: header, then the table's lines
      this.header = prefix ? { root: { $r: 0 } } : JSON.parse(td.decode(hb));
      const from = 4 + n, to = prefix ? b.length : from + this.header.tableBytes;
      this.offs = entryOffsets(b, from, to, true);
      this.blobAt = Math.ceil(to / 8) * 8;
      return;
    }
    // v1: the table is inside the header (up to 500 MB of JSON): scan it, parse the rest of the header alone.
    this.offs = entryOffsets(b, 4 + at + 9, prefix ? b.length : 4 + n, false);
    if (prefix) { this.header = { root: { $r: 0 } }; this.blobAt = 0; return; }
    const end = this.offs[this.offs.length - 1] - 4; // (just past the table's ']', in hb)
    this.header = JSON.parse(td.decode(hb.subarray(0, at + 8)) + '0' + td.decode(hb.subarray(end)));
    this.blobAt = Math.ceil((4 + n) / 8) * 8;
  }
  get count() { return this.offs.length - 1; }
  entry(k: number): J { return JSON.parse(td.decode(this.b.subarray(this.offs[k], this.offs[k + 1] - 1))); }
  /** An object entry by reference, its fields still references. */
  obj(r: J): J { return this.entry(r.$r).$o; }
  list(r: J): J[] { return this.entry(r.$r).$a; }
  /** A typed array as a view onto the save. */
  arr(r: J): any {
    const e = this.entry(r.$r), C = TYPED[e.$ta], at = this.b.byteOffset + this.blobAt + e.off;
    if (at % C.BYTES_PER_ELEMENT) return new C(this.b.buffer.slice(at, at + e.len * C.BYTES_PER_ELEMENT));
    return new C(this.b.buffer, at, e.len);
  }
  num(v: J): number { return typeof v === 'object' && v && '$n' in v ? Number(v.$n) : v; }
}

/** A checkpoint's board range from its first MB (the root and board are among the first entries). */
async function peek(t: number): Promise<{ t: number; lo: number; hi: number; h: number }> {
  const chunks: Buffer[] = []; let n = 0;
  const s = createReadStream(file(t)).pipe(createGunzip());
  for await (const c of s as AsyncIterable<Buffer>) { chunks.push(c); n += c.length; if (n > 1 << 20) break; }
  s.destroy();
  const b = new Uint8Array(Buffer.concat(chunks));
  const sv = new Save(b, true);
  // (the last entry may be cut off: only the first few are read)
  const root = sv.entry(0).$o, board = sv.obj(root.board);
  return { t, lo: board.stepLo ?? -2, hi: board.stepHi ?? 2, h: root.h };
}

// ---------------------------------------------------------------- planning

interface Mark { t: number; file?: string; alive: number; biggest?: { cells: number } }
const index: { marks: Mark[] } = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
const ticks = readdirSync(dir).map((f) => f.match(/^t(\d+)\.andnow\.gz$/)).filter(Boolean).map((m) => Number(m![1])).sort((a, b) => a - b);
const aliveAt = new Map(index.marks.map((m) => [m.t, m.alive]));

const peekPath = join(out, 'peek.json');
const peeks: { t: number; lo: number; hi: number; h: number }[] = existsSync(peekPath) ? JSON.parse(readFileSync(peekPath, 'utf8')) : [];
{
  const have = new Set(peeks.map((p) => p.t)); let added = 0;
  for (const t of ticks) if (!have.has(t)) { peeks.push(await peek(t)); added++; }
  peeks.sort((a, b) => a.t - b.t);
  if (added) { writeFileSync(peekPath, JSON.stringify(peeks)); log(`peeked ${added} checkpoints`); }
}
const seedLo = Math.min(...peeks.map((p) => p.lo)), seedHi = Math.max(...peeks.map((p) => p.hi));

function plan(N: number): { ticks: number[]; why: Record<number, string> } {
  const why: Record<number, string> = {}, add = (t: number, w: string) => { if (!(t in why)) why[t] = w; };
  add(ticks[0], 'start'); add(ticks[ticks.length - 1], 'last');
  // Every step opening: the checkpoint before and the one after.
  for (let i = 1; i < peeks.length; i++) {
    const a = peeks[i - 1], b = peeks[i];
    if (a.lo !== b.lo || a.hi !== b.hi) { add(a.t, `before step ${b.hi > a.hi ? '+' + b.hi : b.lo} opens`); add(b.t, `step ${b.hi > a.hi ? '+' + b.hi : b.lo} open`); }
  }
  // Breakouts and crashes: the biggest swings in the living between checkpoints (per 100k ticks, so fine checkpoints don't win on noise).
  const swings: [number, number, number][] = [];
  for (let i = 1; i < ticks.length; i++) {
    const a = aliveAt.get(ticks[i - 1]), b = aliveAt.get(ticks[i]);
    if (a && b) swings.push([Math.abs(Math.log(b / a)) * Math.min(1, 100000 / (ticks[i] - ticks[i - 1])) ** 0.3, ticks[i - 1], ticks[i]]);
  }
  swings.sort((x, y) => y[0] - x[0]);
  for (const [, a, b] of swings.slice(0, 6)) { add(a, 'before a swing in the living'); add(b, `living ${aliveAt.get(a)} → ${aliveAt.get(b)}`); }
  // The rest spread evenly in √t (dense early, when the world changes fastest): each time the
  // checkpoint farthest from any chosen one.
  const chosen = () => Object.keys(why).map(Number);
  while (Object.keys(why).length < N) {
    const have = chosen().map(Math.sqrt);
    let best = -1, bt = -1;
    for (const t of ticks) { if (t in why) continue; const d = Math.min(...have.map((h) => Math.abs(h - Math.sqrt(t)))); if (d > best) { best = d; bt = t; } }
    if (bt < 0) break;
    add(bt, 'spread');
  }
  return { ticks: Object.keys(why).map(Number).sort((a, b) => a - b), why };
}

const planPath = join(out, 'plan.json');
const N = Number(opt('frames') ?? 80);
const thePlan = existsSync(planPath) && !args.includes('--replan') ? JSON.parse(readFileSync(planPath, 'utf8')) : plan(N);
writeFileSync(planPath, JSON.stringify(thePlan, null, 1));
log(`${seedName}: ${ticks.length} checkpoints, steps ${seedLo}..${seedHi}, plan ${thePlan.ticks.length} frames`);
if (args.includes('--plan-only')) { console.log(thePlan.ticks.map((t: number) => `${t} ${thePlan.why[t]}`).join('\n')); writeManifest(); process.exit(0); }

// ---------------------------------------------------------------- colours (as the clips)

type RGB = number[];
const mix = (a: RGB, b: RGB, f: number): RGB => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
interface Traits { armor: number; insulation: number; mass: number; fat: number; move: number; bite: number; plants: boolean; meat: boolean; pace: number }
/**
 * Bodies coloured by protection: the Climb viewer's chemistry colours (climb-view.ts bodyColor:
 * insulation blue, armor orange, meat-only red, plain white) without its magenta for eating
 * both, which in the late runs paints nearly everyone and hides what each step asks for. The
 * ramps go on past the viewer's 4 to the steps' 7.
 */
function kindOf(t: Traits): [string, RGB] {
  if (t.meat && !t.plants) return ['meat', mix([200, 40, 60], [255, 120, 160], Math.min(1, (t.bite - 1) / 3))];
  if (t.insulation > t.armor) return ['insulated', t.insulation <= 4 ? mix([140, 220, 255], [40, 110, 255], (t.insulation - 1) / 3) : mix([40, 110, 255], [130, 50, 225], Math.min(1, (t.insulation - 4) / 3))];
  if (t.armor > t.insulation) return ['armored', t.armor <= 4 ? mix([255, 210, 110], [255, 110, 40], (t.armor - 1) / 3) : mix([255, 110, 40], [175, 75, 15], Math.min(1, (t.armor - 4) / 3))];
  return ['plain', [235, 235, 225]];
}
/** Empty floor: air bluer then violet the higher, water darker the deeper (climb-clip.js sky, with the seed's whole range). */
function sky(n: number, fr: number, aboveSea: boolean): RGB {
  return n > 0 ? mix([150, 200, 240], [40, 20, 80], Math.min(1, (n - 1 + fr) / Math.max(2, seedHi)))
    : n < 0 ? mix([30, 110, 160], [4, 8, 30], Math.min(1, (-n - 1 + fr) / Math.max(2, -seedLo)))
      : aboveSea ? [170, 215, 245] : [50, 140, 190];
}
/**
 * The maps' floor: neutral and quiet, so bodies are the only saturated colour on them (a blue
 * sky under blue insulated bodies made an empty step read as a full one). Air a pale grey-blue
 * darkening with height, water a dark slate, rock a dark grey-brown.
 */
function mapFloor(n: number, fr: number, aboveSea: boolean): RGB {
  return n > 0 || (n === 0 && aboveSea) ? mix([206, 211, 217], [124, 130, 142], Math.min(1, Math.max(0, n - 1 + fr) / Math.max(2, seedHi)))
    : n < 0 ? mix([78, 98, 104], [40, 52, 58], Math.min(1, (-n - 1 + fr) / Math.max(2, -seedLo))) : [84, 104, 110];
}
const MAP_ROCK: RGB = [50, 43, 38], MAP_PLANT_AIR: RGB = [120, 152, 98], MAP_PLANT_WATER: RGB = [72, 112, 82], MAP_DEAD: RGB = [150, 140, 132];
const rockRGB = (n: number, r: number): RGB => (n > 0 ? mix([120, 110, 120], [90, 80, 95], r) : n < 0 ? mix([60, 50, 45], [38, 32, 30], r) : [90, 80, 70]);
const hash = (x: number, y: number) => ((Math.imul(x * 73856093 ^ y * 19349663, 2654435761) >>> 0) % 100) / 100;

// ---------------------------------------------------------------- PNG

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(b: Uint8Array) { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type: string, data: Uint8Array) {
  const o = Buffer.alloc(12 + data.length); o.writeUInt32BE(data.length, 0); o.write(type, 4, 'latin1'); Buffer.from(data).copy(o, 8);
  o.writeUInt32BE(crc32(o.subarray(4, 8 + data.length)), 8 + data.length); return o;
}
/** RGB pixels to a PNG, each row with whichever filter (none, sub, up, paeth) leaves the smallest sum. */
function png(w: number, h: number, rgb: Uint8Array): Buffer {
  const stride = w * 3, raw = new Uint8Array(h * (stride + 1)), cand = Array.from({ length: 4 }, () => new Uint8Array(stride));
  for (let y = 0; y < h; y++) {
    const row = rgb.subarray(y * stride, (y + 1) * stride), up = y ? rgb.subarray((y - 1) * stride, y * stride) : new Uint8Array(stride);
    let best = 0, bestSum = Infinity;
    for (let f = 0; f < 4; f++) {
      const o = cand[f]; let sum = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= 3 ? row[i - 3] : 0, b = up[i], c = i >= 3 ? up[i - 3] : 0;
        let p: number;
        if (f === 0) p = 0; else if (f === 1) p = a; else if (f === 2) p = b;
        else { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        const v = (row[i] - p) & 255; o[i] = v; sum += v < 128 ? v : 256 - v;
      }
      if (sum < bestSum) { bestSum = sum; best = f; }
    }
    raw[y * (stride + 1)] = best === 3 ? 4 : best; raw.set(cand[best], y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array(0))]);
}

// ---------------------------------------------------------------- a frame

/** What a pixel of a map adds up: cells of each kind, and body colour summed. */
class Acc {
  total: Uint32Array; body: Uint32Array; rock: Uint32Array; plant: Uint32Array; dead: Uint32Array; rgb: Float32Array;
  constructor(public w: number, public h: number) {
    const n = w * h; this.total = new Uint32Array(n); this.body = new Uint32Array(n); this.rock = new Uint32Array(n);
    this.plant = new Uint32Array(n); this.dead = new Uint32Array(n); this.rgb = new Float32Array(3 * n);
  }
  /** One pixel's colour over the floor colour `base` (rock, plants and the dead shading it, bodies on top). */
  colour(p: number, base: RGB, n: number): RGB {
    const T = this.total[p]; if (!T) return base;
    let c = mix(base, MAP_ROCK, this.rock[p] / T);
    const pl = this.plant[p] / T, dd = this.dead[p] / T, bd = this.body[p] / T;
    if (pl) c = mix(c, n > 0 ? MAP_PLANT_AIR : MAP_PLANT_WATER, Math.min(0.7, 0.15 + Math.sqrt(pl) * 1.3));
    if (dd) c = mix(c, MAP_DEAD, Math.min(0.5, 0.1 + Math.sqrt(dd) * 1.2));
    // Bodies: their mean colour, as strong as they're dense (a sparse step looks sparse).
    if (bd) { const k = this.body[p], body: RGB = [this.rgb[3 * p] / k, this.rgb[3 * p + 1] / k, this.rgb[3 * p + 2] / k]; c = mix(c, body, Math.min(0.95, Math.sqrt(bd) * 3.2)); }
    return c;
  }
}

interface StepOut {
  n: number; rows: number; top: number; open: boolean; bodies: number; bodyCells: number;
  codeRows: { row: string; share: number }[]; kinds: Record<string, number>; diet: Record<string, number>;
  median: { insulation: number; armor: number; pace: number; age: number; cells: number } | null;
  protected: number | null; plants: number; plantSpots: number; plantsStanding: number | null; dead: number;
  crop?: { file: string; x: number; y: number; yAbs: number; w: number; h: number; bodies: number };
}

async function bake(t: number) {
  const tl = Date.now();
  const sv = new Save(await readSave(file(t)));
  const tRead = Date.now() - tl;
  const root = sv.obj(sv.header.root), board = sv.obj(root.board), cfg = sv.obj(sv.header.config);
  const W: number = root.w, H: number = root.h, lo: number = board.stepLo ?? -2, hi: number = board.stepHi ?? 2;
  const stepTop: number[] = sv.list(board.stepTop), stepH: number[] = sv.list(board.stepH), sea: number = board.seaLevel, yShift: number = root.yShift ?? 0;
  const terrain: Uint8Array = sv.arr(board.terrain), step: Int8Array = sv.arr(board.step), code: Uint8Array = sv.arr(root.code), resource: Uint8Array = sv.arr(root.resource);
  const ripe: Float32Array = sv.arr(root.ripe), flesh: ArrayLike<number> = root.flesh ? sv.arr(root.flesh) : new Uint8Array(0), ownerRaw: Float64Array | Int32Array = sv.arr(root.owner);
  const wide = ownerRaw instanceof Int32Array;
  const ownerAt = (i: number) => { const v = ownerRaw[i]; return wide && v < DEBRIS ? v + 2 ** 32 : v; };
  const paceMass = sv.num(cfg.paceMass ?? 11);
  // Cell sets by id (the dead's huge DEBRIS set never parsed).
  const sets = new Map<number, J>();
  for (const [id, r] of sv.entry(root.cellSets.$r).$m) if (id >= 0) sets.set(id, r);
  // The living: what the stats need, and their colours.
  interface B { id: number; ipX: number; ipY: number; n: number; row: string; t: Traits; kind: string; rgb: RGB; age: number; cells: number }
  const bodies = new Map<number, B>();
  for (const r of sv.list(root.livingList ?? root.living)) {
    const wr = sv.obj(r);
    if (!wr.alive) continue;
    const cells: number[] = sets.has(wr.id) ? sv.entry(sets.get(wr.id).$r).$s : [];
    let armor = 0, insulation = 0, mass = 0, move = 0, bite = 0, plants = 0, meat = 0, fat = 0;
    const row: [number, string][] = [];
    for (const c of cells) {
      let g = code[c], flip = false, dbl = 1, weightless = false;
      for (const nb of [c - 1, c + 1, c - W, c + W]) {
        if (ownerAt(nb) !== wr.id) continue;
        const m = code[nb];
        if (m === FLIP) flip = !flip; else if (m === DOUBLE) dbl *= 2; else if (m === MASK) weightless = true;
      }
      if (((c / W) | 0) === wr.oy && code[c] !== FAT) row.push([c, glyphOf(code[c])]);
      if (flip) g = g === K ? INSUL : g === INSUL ? K : g;
      if (!weightless) mass += g === K || g === INSUL || g === FAT ? 2 : 1;
      if (g === K) armor += dbl; else if (g === INSUL) insulation += dbl; else if (g === MOVE) move += dbl;
      else if (g === BITE) { bite += dbl; meat++; } else if (g === COLLECT) plants++; else if (g === FAT) fat++;
    }
    const tr: Traits = { armor, insulation, mass, fat, move, bite: Math.max(1, bite), plants: plants > meat, meat: meat > 0, pace: (1 + move) / (1 + mass / paceMass) };
    const [kind, rgb] = kindOf(tr);
    bodies.set(wr.id, { id: wr.id, ipX: wr.ipX, ipY: wr.ipY, n: step[wr.ipY * W + wr.ipX], row: row.sort((a, b) => a[0] - b[0]).map((x) => x[1]).join('') || '(fat only)', t: tr, kind, rgb, age: t - wr.born, cells: cells.length });
  }
  const spotsBy = new Map<number, number>();
  for (const r of sv.list(board.spawns)) { const s = sv.obj(r); const n = step[s.y * W + s.x]; spotsBy.set(n, (spotsBy.get(n) ?? 0) + 1); }
  const tParse = Date.now() - tl - tRead;

  // One pass over the board: the tower map, the true map, and each step's crop score in 60×45 bins.
  const nb = seedHi - seedLo + 1, map = new Acc(MAPW, nb * BAND), tru = new Acc(Math.ceil(W / TRUEC), Math.ceil(H / TRUEC));
  const BX = CW / 8, BY = CH / 6, binsW = Math.ceil(W / BX);
  const bins = new Map<number, Float32Array>(), bodyBins = new Map<number, Uint32Array>();
  const plantsBy = new Map<number, number>(), deadBy = new Map<number, number>();
  for (let n = lo; n <= hi; n++) { const rows = Math.ceil(stepH[n - lo] / BY); bins.set(n, new Float32Array(rows * binsW)); bodyBins.set(n, new Uint32Array(rows * binsW)); }
  for (let y = 0; y < H; y++) {
    const n = step[y * W], top = stepTop[n - lo], sh = stepH[n - lo];
    const mrow = (seedHi - n) * BAND + Math.min(BAND - 1, Math.floor(((y - top) * BAND) / sh));
    const trow = (y / TRUEC) | 0, bin = bins.get(n)!, bbin = bodyBins.get(n)!, brow = (((y - top) / BY) | 0) * binsW;
    let pl = 0, dd = 0;
    for (let x = 0; x < W; x++) {
      const c = y * W + x, mp = mrow * MAPW + (x >> 2), tp = trow * tru.w + ((x / TRUEC) | 0), bi = brow + ((x / BX) | 0);
      map.total[mp]++; tru.total[tp]++;
      const o = ownerAt(c);
      if (o >= 0) {
        const b = bodies.get(o);
        if (b) { map.body[mp]++; tru.body[tp]++; for (let k = 0; k < 3; k++) { map.rgb[3 * mp + k] += b.rgb[k]; tru.rgb[3 * tp + k] += b.rgb[k]; } bin[bi] += 4; }
      } else if (terrain[c] !== 0) { map.rock[mp]++; tru.rock[tp]++; }
      else if (o === DEBRIS) { map.dead[mp]++; tru.dead[tp]++; bin[bi] += 1; dd++; }
      else if (resource[c]) { map.plant[mp]++; tru.plant[tp]++; bin[bi] += 1; pl++; }
    }
    plantsBy.set(n, (plantsBy.get(n) ?? 0) + pl); deadBy.set(n, (deadBy.get(n) ?? 0) + dd);
  }
  for (const b of bodies.values()) { const top = stepTop[b.n - lo]; if (top === undefined) continue; bodyBins.get(b.n)![(((b.ipY - top) / BY) | 0) * binsW + ((b.ipX / BX) | 0)]++; }
  const tPass = Date.now() - tl - tRead - tParse;

  const name = `t${String(t).padStart(7, '0')}`;
  // The tower map.
  {
    const img = new Uint8Array(MAPW * map.h * 3);
    for (let n = seedHi; n >= seedLo; n--) {
      const y0 = (seedHi - n) * BAND, open = n >= lo && n <= hi;
      for (let j = 0; j < BAND; j++) for (let i = 0; i < MAPW; i++) {
        const p = (y0 + j) * MAPW + i;
        let c: RGB;
        if (!open) c = ((i + j) % 8 < 2 ? [58, 58, 64] : [34, 34, 38]); // (not open yet: hatched)
        else {
          const top = stepTop[n - lo], sh = stepH[n - lo], y = top + Math.floor(((j + 0.5) * sh) / BAND);
          c = map.colour(p, mapFloor(n, n > 0 ? 1 - (j + 0.5) / BAND : (j + 0.5) / BAND, y < sea), n);
          if (j === 0) c = mix(c, [255, 255, 255], 0.3);
        }
        img.set([c[0] | 0, c[1] | 0, c[2] | 0], 3 * p);
      }
    }
    writeFileSync(join(out, `${name}-map.png`), png(MAPW, map.h, img));
  }
  // The true-proportion map.
  {
    const img = new Uint8Array(tru.w * tru.h * 3);
    for (let j = 0; j < tru.h; j++) {
      const y = Math.min(H - 1, j * TRUEC + (TRUEC >> 1)), n = step[y * W], top = stepTop[n - lo], sh = stepH[n - lo];
      const base = mapFloor(n, n > 0 ? 1 - (y - top) / sh : (y - top) / sh, y < sea);
      for (let i = 0; i < tru.w; i++) { const p = j * tru.w + i, c = tru.colour(p, base, n); img.set([c[0] | 0, c[1] | 0, c[2] | 0], 3 * p); }
    }
    writeFileSync(join(out, `${name}-true.png`), png(tru.w, tru.h, img));
  }
  // Per step: stats and a crop.
  const ips = new Set<number>(); for (const b of bodies.values()) ips.add(b.ipY * W + b.ipX);
  const med = (a: number[]) => { if (!a.length) return NaN; a.sort((x, y) => x - y); return a[a.length >> 1]; };
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const steps: StepOut[] = [];
  for (let n = seedHi; n >= seedLo; n--) {
    const open = n >= lo && n <= hi;
    const here = [...bodies.values()].filter((b) => b.n === n);
    const rows = new Map<string, number>(), kinds: Record<string, number> = {}, diet: Record<string, number> = { plants: 0, meat: 0, both: 0, neither: 0 };
    for (const b of here) {
      rows.set(b.row, (rows.get(b.row) ?? 0) + 1); kinds[b.kind] = (kinds[b.kind] ?? 0) + 1;
      diet[b.t.meat ? (b.t.plants ? 'both' : 'meat') : b.t.plants ? 'plants' : 'neither']++;
    }
    const prot = here.filter((b) => (n > 0 ? b.t.insulation >= n : n < 0 ? b.t.armor >= -n : true)).length;
    const spots = spotsBy.get(n) ?? 0, plants = plantsBy.get(n) ?? 0;
    const s: StepOut = {
      n, open, rows: open ? stepH[n - lo] : 0, top: open ? stepTop[n - lo] - yShift : 0, bodies: here.length, bodyCells: here.reduce((a, b) => a + b.cells, 0),
      codeRows: [...rows].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([row, k]) => ({ row, share: r2(k / here.length) })), kinds, diet,
      median: here.length ? { insulation: med(here.map((b) => b.t.insulation)), armor: med(here.map((b) => b.t.armor)), pace: r2(med(here.map((b) => b.t.pace))), age: med(here.map((b) => b.age)), cells: med(here.map((b) => b.cells)) } : null,
      protected: here.length ? r2(prot / here.length) : null, plants, plantSpots: spots, plantsStanding: spots ? r2(plants / spots) : null, dead: deadBy.get(n) ?? 0,
    };
    steps.push(s);
    if (!open) continue;
    // The densest window: the best 8×6 block of bins (cells of this step only).
    const bin = bins.get(n)!, bb = bodyBins.get(n)!, rowsN = bin.length / binsW, top = stepTop[n - lo], sh = stepH[n - lo];
    let best = -1, bx = 0, by = 0, bodiesIn = 0;
    const sum = new Float64Array((rowsN + 1) * (binsW + 1)), bsum = new Float64Array((rowsN + 1) * (binsW + 1)), S = binsW + 1;
    for (let r = 0; r < rowsN; r++) for (let q = 0; q < binsW; q++) {
      sum[(r + 1) * S + q + 1] = bin[r * binsW + q] + sum[r * S + q + 1] + sum[(r + 1) * S + q] - sum[r * S + q];
      bsum[(r + 1) * S + q + 1] = bb[r * binsW + q] + bsum[r * S + q + 1] + bsum[(r + 1) * S + q] - bsum[r * S + q];
    }
    const box = (A: Float64Array, r0: number, q0: number, r1: number, q1: number) => A[r1 * S + q1] - A[r0 * S + q1] - A[r1 * S + q0] + A[r0 * S + q0];
    for (let r = 0; r < Math.max(1, rowsN - 5); r++) for (let q = 0; q <= binsW - 8; q++) {
      const v = box(sum, r, q, Math.min(rowsN, r + 6), q + 8);
      if (v > best) { best = v; bx = q; by = r; bodiesIn = box(bsum, r, q, Math.min(rowsN, r + 6), q + 8); }
    }
    if (best <= 0) continue;
    // Window in board rows: a short step is centred in it (it shows the neighbours too).
    const cx = Math.max(0, Math.min(W - CW, bx * BX)), cy = sh < CH ? Math.max(0, Math.min(H - CH, top + (sh >> 1) - (CH >> 1))) : Math.max(0, Math.min(H - CH, top + by * BY));
    const img = new Uint8Array(CW * CH * 3);
    for (let j = 0; j < CH; j++) {
      const y = cy + j, m = step[y * W], mt = stepTop[m - lo], mh = stepH[m - lo];
      const skyC = sky(m, m > 0 ? 1 - (y - mt) / mh : (y - mt) / mh, y < sea), line = y === mt && y > 0;
      for (let i = 0; i < CW; i++) {
        const x = cx + i, c = y * W + x, o = ownerAt(c);
        let col: RGB;
        if (o >= 0) {
          const b = bodies.get(o); col = b ? b.rgb : [200, 200, 200];
          if (ips.has(c)) col = mix(col, [0, 0, 0], 0.45); else if (code[c] === FAT) col = mix(col, [255, 255, 255], 0.25);
        } else if (terrain[c] !== 0) col = rockRGB(m, hash(x, y - yShift));
        else if (o === DEBRIS) col = mix(skyC, flesh[c] ? [200, 120, 120] : [170, 160, 150], 0.4);
        else if (resource[c]) {
          const r = Math.max(0, Math.min(4, (ripe[c] || 1) - 1)) / 4, fresh: RGB = m > 0 ? [150, 220, 90] : [40, 150, 70];
          col = r < 0.5 ? mix(fresh, [110, 230, 100], r * 2) : mix([110, 230, 100], [255, 210, 60], (r - 0.5) * 2);
        } else col = skyC;
        if (line) col = mix(col, [255, 255, 255], 0.35);
        img.set([col[0] | 0, col[1] | 0, col[2] | 0], 3 * (j * CW + i));
      }
    }
    const f = `${name}-s${n > 0 ? 'p' + n : n < 0 ? 'm' + -n : '0'}.png`;
    writeFileSync(join(out, f), png(CW, CH, img));
    s.crop = { file: f, x: cx, y: cy, yAbs: cy - yShift, w: CW, h: CH, bodies: bodiesIn };
  }
  const frame = {
    t, alive: bodies.size, board: { w: W, h: H, stepLo: lo, stepHi: hi, yShift, sea: sea - yShift },
    map: { file: `${name}-map.png`, w: MAPW, h: map.h, band: BAND, colsPerPx: MAPC, from: seedHi, to: seedLo },
    true: { file: `${name}-true.png`, w: tru.w, h: tru.h, cellsPerPx: TRUEC },
    steps, why: thePlan.why[t] ?? 'extra',
  };
  // PNG → WebP (PIL): the maps lossy at 70 (smooth shading), the crops at 85 (single cells stay crisp).
  const pngs = [frame.map, frame.true, ...steps.map((s) => s.crop).filter(Boolean)] as { file: string }[];
  execFileSync('python3', ['-I', '-c', `
import sys, os
from PIL import Image
for f in sys.argv[1:]:
    q = 85 if '-s' in os.path.basename(f) else 70
    Image.open(f).save(f[:-4] + '.webp', 'WEBP', quality=q, method=6)
    os.remove(f)
`, ...pngs.map((p) => join(out, p.file))]);
  for (const p of pngs) p.file = p.file.replace(/\.png$/, '.webp');
  writeFileSync(join(out, `${name}.json`), JSON.stringify(frame));
  log(`${name}: alive ${bodies.size} steps ${lo}..${hi} board ${W}×${H} · read ${(tRead / 1000).toFixed(1)}s parse ${(tParse / 1000).toFixed(1)}s pass ${(tPass / 1000).toFixed(1)}s total ${((Date.now() - tl) / 1000).toFixed(1)}s`);
}

/** The seed's frames so far, its bands, and the whole living series (from index.json). */
function writeManifest() {
  const frames = readdirSync(out).filter((f) => /^t\d+\.json$/.test(f)).map((f) => {
    const fr = JSON.parse(readFileSync(join(out, f), 'utf8'));
    return { t: fr.t, json: f, alive: fr.alive, stepLo: fr.board.stepLo, stepHi: fr.board.stepHi, why: fr.why };
  }).sort((a, b) => a.t - b.t);
  const m = index.marks;
  writeFileSync(join(out, 'manifest.json'), JSON.stringify({
    seed: seedName, band: BAND,
    legend: { colour: 'protection', insulated: [1, 2, 3, 4, 5, 6, 7].map((n) => kindOf({ insulation: n, armor: 0 } as Traits)[1].map(Math.round)), armored: [1, 2, 3, 4, 5, 6, 7].map((n) => kindOf({ insulation: 0, armor: n } as Traits)[1].map(Math.round)), meat: [200, 40, 60], plain: [235, 235, 225], map: { air: [mapFloor(1, 0, true), mapFloor(seedHi, 1, true)].map((c) => c.map(Math.round)), water: [mapFloor(-1, 0, false), mapFloor(seedLo, 1, false)].map((c) => c.map(Math.round)), rock: MAP_ROCK, plants: [MAP_PLANT_AIR, MAP_PLANT_WATER], dead: MAP_DEAD, unopened: [46, 46, 51] }, crop: { plants: [[150, 220, 90], [40, 150, 70], [255, 210, 60]], dead: [170, 160, 150], corpse: [200, 120, 120] } }, mapW: MAPW, steps: { from: seedHi, to: seedLo },
    stepOpens: peeks.filter((p, i) => i && (p.lo !== peeks[i - 1].lo || p.hi !== peeks[i - 1].hi)).map((p) => ({ t: p.t, stepLo: p.lo, stepHi: p.hi })),
    frames,
    series: { t: m.map((x) => x.t), alive: m.map((x) => x.alive), biggest: m.map((x) => x.biggest?.cells ?? null) },
  }));
}

const only = opt('only')?.split(',').map(Number);
const todo = (only ?? thePlan.ticks).filter((t: number) => !existsSync(join(out, `t${String(t).padStart(7, '0')}.json`)));
log(`${todo.length} frames to bake`);
for (const t of todo) {
  if (!ticks.includes(t)) { log(`no checkpoint at ${t}`); continue; }
  await bake(t);
  writeManifest();
}
writeManifest();
log('done');
