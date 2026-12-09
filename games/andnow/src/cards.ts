// Species notes for the viewer: from each run's newest ecology report, a card per common code row
// (where it lives, what it eats, how it did in the replay, who it bites, writes into, or does better
// or worse beside), plus the watch's own words on it from docs/species-notes.json. Written to the
// run's bake folder as species.json, which the viewer fetches beside index.json.
//   node dist/cards.mjs [--dir runs/ring1/ecology] [--prefix ring1] [--notes docs/species-notes.json]
// species-notes.json: { "<row>": "what the kind does, in any run", "s2|<row>": "its place in s2" }; a card gets both, in that order.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name: string, def: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const dir = opt('--dir', 'runs/ring1/ecology'), prefix = opt('--prefix', 'ring1'), notesFile = opt('--notes', 'docs/species-notes.json');
const notes: Record<string, string> = existsSync(notesFile) ? JSON.parse(readFileSync(notesFile, 'utf8')) : {};

// A plan key's code row (as ecology's nameOf: frame row 0, west to east).
const rowOf = (key: string) => {
  if (key === '?' || key === 'self' || !key) return key;
  return key.split(';').map((s) => s.split(',')).filter(([, y]) => y === '0').sort((a, b) => +a[0] - +b[0]).map(([, , g]) => g).join('');
};
type Eff = { d: number; z: number };
type Report = {
  t: number; alive: number;
  rows?: Record<string, { n: number; climates: Record<string, number>; levels: number[]; diet: Record<string, number>; surv: number; births: number; moved: number }>;
  bites: { pair: string[]; hits: number; killed: number }[];
  writes: { pair: string[]; n: number; victims: number }[];
  eco: { a: string; b: string; onB?: Eff; onA?: Eff }[];
};

const newest = new Map<string, string>();
for (const f of existsSync(dir) ? readdirSync(dir) : []) {
  const m = f.match(/^s(\d+)-t(\d+)\.json$/);
  if (!m) continue;
  const cur = newest.get(m[1]);
  if (!cur || +cur.match(/-t(\d+)/)![1] < +m[2]) newest.set(m[1], f);
}
for (const [seed, f] of newest) {
  const out = join('runs/bake', `${prefix}-s${seed}`);
  if (!existsSync(out)) continue;
  const r: Report = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const cards: Record<string, Record<string, unknown>> = {};
  for (const [row, s] of Object.entries(r.rows ?? {})) {
    const bites = new Map<string, [number, number]>(), writes = new Map<string, number>();
    for (const b of r.bites) if (rowOf(b.pair[0]) === row) { const k = rowOf(b.pair[1]), v = bites.get(k) ?? [0, 0]; v[0] += b.hits; v[1] += b.killed; bites.set(k, v); }
    for (const w of r.writes) if (rowOf(w.pair[0]) === row) { const k = rowOf(w.pair[1]); writes.set(k, (writes.get(k) ?? 0) + w.n); }
    // Beside whom it does better or worse (|z| ≥ 3 and a real difference, as novelty counts it).
    const good: string[] = [], bad: string[] = [];
    for (const e of r.eco) for (const [me, other, x] of [[e.b, e.a, e.onB], [e.a, e.b, e.onA]] as const) {
      if (me !== row || !x || (e.a === e.b && x === e.onA)) continue;
      const who = other === row ? 'its own kind' : other;
      if (x.z >= 3 && x.d >= 0.05) good.push(who); else if (x.z <= -3 && x.d <= -0.05) bad.push(who);
    }
    const top = <T,>(m: Map<string, T>, score: (v: T) => number, say: (k: string, v: T) => string) =>
      [...m].filter(([, v]) => score(v) >= 10).sort((a, b) => score(b[1]) - score(a[1])).slice(0, 3).map(([k, v]) => say(k, v));
    cards[row === '(fat only)' ? '' : row] = {
      t: r.t, n: s.n, share: s.n / r.alive, climates: s.climates, levels: s.levels, diet: s.diet, surv: s.surv, births: s.births, moved: s.moved,
      bites: top(bites, (v) => v[0], (k, v) => `${k === row ? 'its own kind' : k || 'husks'} ${v[0]}× (${v[1]} killed)`),
      writes: top(writes, (v) => v, (k, v) => `${v} glyphs into ${k === row ? 'its own kind' : k || 'husks'}`),
      good, bad,
      note: [notes[row], notes[`s${seed}|${row}`]].filter(Boolean).join('\n\n') || undefined,
    };
  }
  writeFileSync(join(out, 'species.json'), JSON.stringify({ from: f, t: r.t, rows: cards }));
  console.log(`${out}/species.json: ${Object.keys(cards).length} rows from ${f}`);
}
