// The Ring's tests: a golden replay, the seam, and a save/load round trip.
//
//   node dist/ringtest.mjs --record test/ring.json
//   node dist/ringtest.mjs --verify test/ring.json
//
// - Golden: a small ring (640 × 384, three altitude levels, the seasons turning 50 columns) from its founders, hashed (the
//   whole saved world) every 500 ticks to 5,000. Any change to how a ring plays fails it.
// - Round trip: the same ring saved at 2,500, loaded, and carried on to 5,000 lands on the
//   golden's hash at 5,000 (and a save of the loaded world is the save it was loaded from).
// - Seam: (1) a body's traits, edges and neighbours are the same straddling x = 0 as mid-board;
//   (2) a ring and its copy turned half way round (so what was mid-board straddles the seam)
//   play out the same, cell for cell, turned. That needs a world where where you are can't
//   matter: the copy numbers its births by the zones of the original (ids are by zone, and
//   each body draws from its own stream by id), and nothing draws cell by cell in board order,
//   which the seam reorders (no climate, no copy errors, no dead cells).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { applyDish } from './sim/dish';
import { loadWorld, saveWorld } from './sim/save';
import { parseWarrior, WarriorSpec } from './sim/warrior-file';
import { CONFIG, World } from './sim/world';
import { BUNDLED } from './warriors';

const args = process.argv.slice(2);
const mode = args[0], file = args[1];
if (!['--record', '--verify'].includes(mode) || !file) { console.log('usage: node dist/ringtest.mjs --record|--verify <ring.json>'); process.exit(1); }

const QUERY = 'ring=1&size=640&tall=384&levels=3&season=100&w=climber,diver,hunter&seed=2';
const TICKS = 5000, EVERY = 500;
const spec = (n: string) => parseWarrior(BUNDLED[n], n);
const configured = (q: string, extra: Record<string, string> = {}) => { const p = new URLSearchParams(q); applyDish((k) => extra[k] ?? p.get(k)); return p; };
const make = (q: string) => { const p = configured(q); return new World(Number(p.get('seed')), p.get('w')!.split(',').map(spec)); };
const hash = (w: World) => {
  (w as unknown as { sortedCells: Map<number, number[]> }).sortedCells.clear(); // (a cache: see bench.ts)
  return createHash('sha1').update(saveWorld(w, QUERY)).digest('hex').slice(0, 16);
};
let failed = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

// ---------- golden, and the round trip ----------
const t0 = Date.now();
const world = make(QUERY);
const hashes: string[] = [], alive: number[] = [];
let mid: Uint8Array | null = null;
while (world.t < TICKS) {
  world.tick();
  if (world.t % EVERY === 0) { hashes.push(hash(world)); alive.push(world.living().length); }
  if (world.t === TICKS / 2) mid = saveWorld(world, QUERY);
}
console.log(`golden ring: ${TICKS} ticks in ${Date.now() - t0} ms; alive ${alive.join(' ')}`);
if (mode === '--record') {
  writeFileSync(file, JSON.stringify({ query: QUERY, ticks: TICKS, every: EVERY, hashes, alive }, null, 1));
  console.log(`recorded ${file}`);
} else {
  const g = JSON.parse(readFileSync(file, 'utf8')) as { hashes: string[]; alive: number[] };
  const at = g.hashes.findIndex((h, k) => h !== hashes[k]);
  check(at < 0 && g.hashes.length === hashes.length, `golden ring replay${at < 0 ? '' : `: first differs at tick ${(at + 1) * EVERY}`}`);
}
{
  const back = loadWorld(mid!);
  check(Buffer.from(saveWorld(back, QUERY)).equals(Buffer.from(mid!)), 'a loaded ring saves as the save it came from');
  while (back.t < TICKS) back.tick();
  check(hash(back) === hashes[hashes.length - 1], `save at ${TICKS / 2}, load, carry on to ${TICKS}: the same world as straight through`);
}

// ---------- the seam ----------
// A world where where you are can't matter: no climate (one level, no cold or heat), no
// Barren, no copy errors or size mutations, no corpses.
const FLAT = { cold: '0', heat: '0', levels: '1', barren: '1', barrencap: '1', error: '0', insert: '0', delete: '0' };
const flat = () => { configured('ring=1&size=640&tall=384&seed=5', FLAT); CONFIG.corpse = 0; return new World(5, []); };
type Placer = { place(s: WarriorSpec, at: [number, number]): { id: number } };

// (1) A body straddling x = 0 has the same traits, edges and cut-off cells as one mid-board.
{
  const a = flat(), W = a.w;
  // A chemistry-rich body: flips, doubles and masks reach across the seam when it straddles it.
  const body = parseWarrior('name: Probe\n---\nK~Ix\nnIK.\nMBC.\n', 'probe');
  const y = 40;
  const pa = (a as unknown as Placer).place(body, [W / 2 - 2, y]), pb = (a as unknown as Placer).place(body, [W - 2, y + 10]);
  const wa = a.warrior(pa.id), wb = a.warrior(pb.id);
  const ta = a.traitsOf(wa), tb = a.traitsOf(wb);
  check(JSON.stringify(ta) === JSON.stringify(tb), `traits the same across the seam (${JSON.stringify(tb)})`);
  const xs = a.cellsOf(pb.id).map((c) => c % W).sort((p, q) => p - q);
  check(xs[0] === 0 && xs[xs.length - 1] === W - 1, 'the probe really straddles the seam');
  for (let d = 0; d < 4; d++) {
    const n = (id: number) => a.cellsOf(id).filter((c) => a.ownerOf(a.nbr(c, d)) === id).length;
    check(n(pa.id) === n(pb.id), `neighbours ${['east', 'south', 'west', 'north'][d]}: ${n(pa.id)} mid-board, ${n(pb.id)} across the seam`);
  }
  // Moving it across the seam and back keeps it whole and its traits the same.
  const shift = (wr: { id: number }, d: number) => (a as unknown as { opShift(w: unknown, d: number): boolean }).opShift(a.warrior(wr.id), d);
  let moved = 0;
  for (let k = 0; k < 6; k++) moved += +shift(pb, 0);
  for (let k = 0; k < 9; k++) moved += +shift(pb, 2);
  const unreached = (a as unknown as { unreached(w: unknown): number[] }).unreached(a.warrior(pb.id));
  check(moved === 15 && unreached.length === 0 && a.cellsOf(pb.id).length === 12, `shifted 6 east and 9 west over the seam: ${moved} moves, ${a.cellsOf(pb.id).length} cells, ${unreached.length} cut off`);
  check(JSON.stringify(a.traitsOf(a.warrior(pb.id))) === JSON.stringify(ta), 'traits the same after crossing');
  const ip = a.warrior(pb.id);
  check(ip.ipX >= 0 && ip.ipX < W && ip.ox >= 0 && ip.ox < W, `IP and frame stay on the board (ipX ${ip.ipX}, ox ${ip.ox})`);
  check(a.dxw(1, W - 1) === 2 && a.dxw(W - 1, 1) === -2 && a.wx(-1) === W - 1 && a.wx(W) === 0 && a.idx(-1, 3) === 3 * W + W - 1, 'wrap helpers');
  check(a.nbr(5 * W + W - 1, 0) === 5 * W && a.nbr(5 * W, 2) === 5 * W + W - 1, 'neighbours east and west round the seam');
}

// (2) The same ring turned half way round plays out the same, turned.
{
  const a = flat(), W = a.w, H = a.h, S = W / 2;
  const b = loadWorld(saveWorld(a, ''));
  // Turn b's ground and plants by S columns (plant spots keep their order, so their state lines up).
  const turn = <T extends Uint8Array>(src: T): T => { const out = src.slice() as T; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[y * W + (x + S) % W] = src[y * W + x]; return out; };
  b.board.terrain = turn(a.board.terrain);
  (b as unknown as { resource: Uint8Array }).resource = turn(a.resource);
  b.board.spawns = a.board.spawns.map((s) => ({ ...s, x: (s.x + S) % W }));
  (b as unknown as { initTiles(): void }).initTiles();
  // Ids are by zone (a band of columns), and each body draws from its own random stream by id:
  // b numbers its births from the zone the same place has in a, so the two draw alike.
  b.zoneOf = (x: number) => World.prototype.zoneOf.call(b, (x - S + W) % W);
  // Founders mid-board in a, so across the seam in b: grazers and a hunter, in the open air.
  const names = ['climber', 'diver', 'hunter', 'climber', 'diver', 'climber', 'diver', 'hunter'];
  let placed = 0;
  for (let k = 0, x = S - 60; k < names.length && x < S + 60; x += 3) {
    const s = spec(names[k]);
    const y = Math.min(...Array.from({ length: s.width + 2 }, (_, i) => a.board.ring!.ground[(x + i) % W])) - 6 - 4 * (k % 3);
    const fits = (w: World, dx: number) => s.cells.every((c) => w.isFree(x + dx + c.x, y + c.y));
    if (!fits(a, 0) || !fits(b, S)) continue;
    (a as unknown as Placer).place(s, [x, y]);
    (b as unknown as Placer).place(s, [x + S, y]);
    placed++; k++; x += s.width;
  }
  // What's on the board, turned back by S in b: each cell's owner's lineage and code, and the plants.
  const view = (w: World, by: number) => {
    const out: string[] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + (x + by) % W, o = w.ownerOf(i);
      if (o >= 0) out.push(`${x},${y}:${w.warrior(o).lineage}:${w.code[i]}`);
      else if (w.resource[i]) out.push(`${x},${y}:plant`);
    }
    return out.join(' ');
  };
  let same = view(a, 0) === view(b, S), at = 0, crossed = 0;
  for (let t = 1; t <= 3000 && same; t++) {
    a.tick(); b.tick();
    for (const wr of b.living()) { const xs = b.cellsOf(wr.id).map((c) => c % W); if (Math.min(...xs) === 0 && Math.max(...xs) === W - 1) crossed++; }
    if (t % 25 === 0 || t === 3000 || process.env.RINGDEBUG) {
      same = view(a, 0) === view(b, S) && a.living().length === b.living().length; at = t;
      if (!same && process.env.RINGDEBUG) {
        const va = new Set(view(a, 0).split(' ')), vb = new Set(view(b, S).split(' '));
        console.log(`tick ${t}: only in a`, [...va].filter((v) => !vb.has(v)).slice(0, 20).join(' '), '| only in b', [...vb].filter((v) => !va.has(v)).slice(0, 20).join(' '));
        for (const w of a.living()) { const v = b.living().find((u) => u.name.split('·')[0] === w.name.split('·')[0] && u.ipY === w.ipY && (u.ipX - S + W) % W === w.ipX); if (!v) console.log('a body unmatched', w.name, w.ipX, w.ipY, w.dir, w.lastAct, w.stack.join(',')); }
        for (const w of b.living()) { const v = a.living().find((u) => u.name.split('·')[0] === w.name.split('·')[0] && u.ipY === w.ipY && (w.ipX - S + W) % W === u.ipX); if (!v) console.log('b body unmatched', w.name, (w.ipX - S + W) % W, w.ipY, w.dir, w.lastAct, w.stack.join(',')); }
      }
    }
  }
  check(placed === 8, `placed ${placed} founders in both`);
  check(same, `a ring and its turned copy play the same for ${at} ticks (${a.living().length} alive, ${a.everLived()} ever; ${crossed} body-ticks straddling the seam)`);
  check(crossed > 0, 'bodies did straddle the seam');
}

console.log(failed ? `FAIL: ${failed} checks` : 'OK: the Ring golden, its seam and its round trip');
process.exit(failed ? 1 : 0);
