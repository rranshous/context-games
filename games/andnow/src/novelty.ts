// What's new since we last looked: reads every ecology report (runs/ecology/s<seed>-t<tick>.json)
// it hasn't read before, and each run's index marks since the last look, and lists what has never
// been seen before (in any run, or in that run), keeping a ledger of everything seen:
//   node dist/novelty.mjs [--dir runs/ring1/ecology] [--ledger <dir>/known.json] [--prefix ring1] [--quiet] [--out f.md]
// --quiet reads and remembers without reporting (to start a ledger from the reports already there).
// Things it looks for, by code row (a species) unless said otherwise:
//   species (1%+ of bodies, rising 1.5× or halving) and body plans among the commonest; who bites
//   whom (10+ bites in a scan), and kills (3+); who writes into whom, and
//   what (50+ writes into 3+ bodies); who is good or bad for whom (and when that flips); causes of death and their shares; the
//   fastest movers and the share that never moves; record bodies, the giants' rows and shapes; booms
//   and crashes; and the ring: climates and altitude levels newly held, climates filling or emptying,
//   new heights of insulation and armor, and new diets.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name: string, def: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const dir = opt('--dir', 'runs/ring1/ecology');
const prefix = opt('--prefix', 'ring1');
const ledgerFile = opt('--ledger', join(dir, 'known.json'));
const out = opt('--out', '');
const quiet = args.includes('--quiet');

type Seen = { first: string; seeds: string[] };
type Ledger = {
  read: string[]; // report files already read
  seen: Record<string, Seen>; // "kind|key" → where it was first seen
  eco: Record<string, string>; // "A|B" → the last kind measured, to catch flips
  records: Record<string, { v: number; at: string }>; // "s2|speed", "all|giant" ...
  last: Record<string, { t: number; alive: number }>; // per seed: the last index mark looked at
};
const ledger: Ledger = existsSync(ledgerFile)
  ? JSON.parse(readFileSync(ledgerFile, 'utf8'))
  : { read: [], seen: {}, eco: {}, records: {}, last: {} };

// Same as ecology's nameOf: the code row, then the other working glyphs sorted.
const nameOf = (key: string) => {
  if (key === '?' || key === 'self') return key;
  const cells = key ? key.split(';').map((s) => { const [x, y, g] = s.split(','); return { x: +x, y: +y, g }; }) : [];
  const row = cells.filter((c) => c.y === 0).sort((a, b) => a.x - b.x).map((c) => c.g).join('');
  const rest = cells.filter((c) => c.y !== 0).map((c) => c.g).sort().join('');
  return rest ? `${row} + ${rest}` : row || '(fat only)';
};
const rowOf = (key: string) => nameOf(key).split(' + ')[0];
// Is row a what's left of row b after losing cells: its glyphs in b's order, gaps allowed (CMD in CLMD)?
const partOf = (a: string, b: string) => { let i = 0; for (const g of b) if (g === a[i]) i++; return a !== b && i === a.length; };
// Kinds the survey already knows, by what's in a code row: most of a round's list is these
// turning up again in new mutants, so each line says which it looks like.
const kindOf = (row: string) =>
  row.includes('W') ? 'vandal' : row.includes('G') ? 'grower' : row.includes('B') ? 'biter'
  : !row.includes('D') && /[[\]]/.test(row) ? 'hunter-like (D turned into a turn)' : !row.includes('C') ? 'husk' : !row.includes('D') ? 'sterile' : '';
const known = (...rows: string[]) => {
  const ks = [...new Set(rows.map((r) => (kindOf(r) ? `\`${r}\` ${kindOf(r)}` : '')).filter(Boolean))];
  return ks.length ? ` · *known kinds: ${ks.join(', ')}*` : '';
};
const link = (seed: string, t: number, id?: number) =>
  `http://lilg:8792/?ring=1&bake=runs/bake/${prefix}-s${seed}&t=${t}${id ? `&pick=${id}` : ''}`;

// Findings, per seed: everNew (never seen in any run), runNew (new to this run), notes (records, flips, swings).
const found = new Map<string, { everNew: string[]; runNew: string[]; notes: string[] }>();
const at = (seed: string) => { let f = found.get(seed); if (!f) found.set(seed, (f = { everNew: [], runNew: [], notes: [] })); return f; };
const note = (seed: string, kind: string, key: string, where: string, text: string) => {
  const k = `${kind}|${key}`, s = ledger.seen[k];
  if (!s) { ledger.seen[k] = { first: where, seeds: [seed] }; at(seed).everNew.push(text); }
  else if (!s.seeds.includes(seed)) { s.seeds.push(seed); at(seed).runNew.push(`${text} (first seen ${s.first})`); }
};
const record = (seed: string, key: string, v: number, where: string, text: string, margin = 1) => {
  const r = ledger.records[key];
  if (!r || v > r.v * margin) { if (r) at(seed).notes.push(`${text} (record; was ${+r.v.toFixed(3)} at ${r.at})`); ledger.records[key] = { v, at: where }; }
};

type Report = {
  src: string; t: number; ticks: number; alive: number;
  plans: { key: string; name: string; n: number }[];
  bites: { pair: string[]; hits: number; killed: number; rel: string; ex?: { by: number; on: number; t: number } }[];
  writes: { pair: string[]; n: number; victims: number; glyphs: Record<string, number>; rel: string; ex?: { by: number; on: number; t: number } }[];
  deaths: Record<string, number>;
  movement: { key: string; n: number; moved: number; ticks: number; never: number; net: number; surv: number; births: number; longN?: number; longNet?: number; longTicks?: number }[];
  eco: { a: string; b: string; kind: string; onB?: { n: number; d: number; z: number }; onA?: { n: number; d: number; z: number } }[];
  species?: Record<string, number>;
  ring?: { offset: number; climates: Record<string, number>; levels: number[]; armor: number[]; insulation: number[]; diet: Record<string, number> };
  steps?: { lo: number; hi: number; rows: { step: number; n: number; surv: number; births: number; up: number; down: number; kidsUp: number; kidsDown: number; deaths: Record<string, number> }[] };
};

const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^s\d+-t\d+\.json$/.test(f) && !ledger.read.includes(f)) : [];
files.sort((a, b) => +a.match(/-t(\d+)/)![1] - +b.match(/-t(\d+)/)![1]);
for (const f of files) {
  const seed = f.match(/^s(\d+)/)![1];
  const r: Report = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const where = `s${seed} t${r.t}`;

  // Species (code rows) with 1% of the bodies, and risers; plans among the commonest. Counting rows
  // over every body matters: a species can spread over hundreds of plans, none of them common.
  const rows = new Map<string, number>(Object.entries(r.species ?? {}));
  if (!r.species) for (const p of r.plans) rows.set(p.name.split(' + ')[0], (rows.get(p.name.split(' + ')[0]) ?? 0) + p.n);
  // A row that's part of a commoner one (CLD, LD, L beside CLDM) is mostly what's left of it after
  // shedding or a bite: say so, as it's rarely a species of its own.
  const whole = (row: string, n: number) => [...rows].find(([o, m]) => m > n && partOf(row, o))?.[0];
  // A row's family: rows as long, differing in at most two glyphs (C5mmMMD, CfmmMMD, C9:mMMD). When
  // the family's total holds while one row swings, the swing is a label shift, not a change in kind.
  // Last scan's counts, taken before this scan's loop overwrites them.
  const before = new Map(Object.entries(ledger.records).filter(([k]) => k.startsWith(`s${seed}|row|`) && !k.endsWith('|climb')).map(([k, r]) => [k.slice(`s${seed}|row|`.length), r.v]));
  const prevOf = (row: string) => before.get(row) ?? 0;
  // Or one glyph shorter or longer and otherwise the same: a plain cell drops out of a row's name, so
  // a blank digit (CmmMMD beside C5mmMMD) reads as a shorter row.
  const kin = (a: string, b: string) => Math.min(a.length, b.length) >= 5 && (a.length === b.length ? [...a].filter((g, i) => g !== b[i]).length <= 2
    : Math.abs(a.length - b.length) === 1 && (partOf(a, b) || partOf(b, a)));
  const flat = (row: string) => {
    const fam = [...new Set([...rows.keys(), ...before.keys()])].filter((o) => o === row || kin(row, o));
    const now = fam.reduce((t, o) => t + (rows.get(o) ?? 0), 0), was = fam.reduce((t, o) => t + prevOf(o), 0);
    return fam.length > 2 && was > 0 && Math.abs(now / was - 1) < 0.15 ? ` · *its family (${fam.length} rows within two glyphs) held at ${Math.round(was).toLocaleString()} → ${now.toLocaleString()}: a label shift*` : '';
  };
  for (const [row, n] of rows) {
    const of = whole(row, n);
    if (n >= r.alive / 100) note(seed, 'species', row, where, `species **${row}**: ${n.toLocaleString()} bodies, ${(100 * n / r.alive).toFixed(1)}%${of ? ` (part of **${of}**: likely what's left after shedding or a bite)` : ''}`);
    const k = `s${seed}|row|${row}`, prev = ledger.records[k];
    if (prev && n >= 1000 && n >= prev.v * 1.5) at(seed).notes.push(`**${row}** rising: ${Math.round(prev.v).toLocaleString()} at ${prev.at} → ${n.toLocaleString()}${flat(row)}`);
    if (prev && prev.v >= 1000 && n <= prev.v / 2) at(seed).notes.push(`**${row}** falling: ${Math.round(prev.v).toLocaleString()} at ${prev.at} → ${n.toLocaleString()}${flat(row)}`);
    // A steady climb that never jumps 1.5× in one scan (LDMC in s2: 150 → 815 → 1,208 → 1,542):
    // up 10%+ every scan, three or more running, and doubled since the climb began.
    const ck = `${k}|climb`, c = ledger.records[ck], up = !!prev && n >= prev.v * 1.1;
    if (up) {
      const streak = (c?.v ?? 0) + 1, from = c && c.v > 0 ? c.at : `${Math.round(prev!.v)}@${prev!.at}`;
      ledger.records[ck] = { v: streak, at: from };
      const [n0, at0] = from.split('@');
      if (streak >= 3 && n >= 1000 && n >= 2 * +n0) note(seed, 'climb', row, where, `**${row}** climbing steadily: ${Number(n0).toLocaleString()} at ${at0} → ${n.toLocaleString()} over ${streak} scans${known(row)}${flat(row)}`);
    } else if (c) ledger.records[ck] = { v: 0, at: '' };
    if (n >= 100 || prev) ledger.records[k] = { v: n, at: where };
  }
  // A plan that only has more or fewer of the same off-row glyphs than one seen before (CMDm+BCIMnxxxx
  // beside CMDm+BCIMMnnxxxxx) is the same body with a longer or shorter tail: noted, but not listed.
  const shape = (name: string) => { const [row, rest = ''] = name.split(' + '); return `${row} + ${[...new Set(rest)].join('')}`; };
  const shapes = new Set(Object.keys(ledger.seen).filter((k) => k.startsWith('plan|')).map((k) => shape(k.slice(5))));
  // A husk (no C) is what a starving body's protection holds onto; name the commonest living layout
  // whose code cells it is a part of, since the husk rows follow their parents' layouts.
  const huskOf = (p: Report['plans'][number]) => {
    if (p.name.split(' + ')[0].includes('C')) return '';
    const mine = p.key.split(';'), from = r.plans.find((q) => q.name.split(' + ')[0].includes('C') && mine.every((c) => q.key.split(';').includes(c)));
    return from ? ` · *a husk of the layout **${from.name}** (${from.n.toLocaleString()}): it follows that layout's numbers*` : '';
  };
  for (const p of r.plans.slice(0, 10)) {
    if (!ledger.seen[`plan|${p.name}`] && shapes.has(shape(p.name))) { ledger.seen[`plan|${p.name}`] = { first: where, seeds: [seed] }; continue; }
    note(seed, 'plan', p.name, where, `body plan **${p.name}** in the top 10 (${p.n})${huskOf(p)}`);
  }

  // Altitude levels (the Climb called them steps; its board grew as bodies reached its edge). A new top or
  // bottom is a breakout (s4 reached step 7 at about 2.25M; s1 step -3 by 7.6M). Every scan lists
  // each step's bodies and survival; new extremes and booms or crashes of a step are noted.
  if (r.steps) {
    const st = r.steps, by = new Map(st.rows.map((x) => [x.step, x]));
    at(seed).notes.push(`levels ${st.lo}..${st.hi}: ${st.rows.map((x) => `${x.step}: ${x.n.toLocaleString()} (${x.surv ? (x.surv / x.n).toFixed(2) : '0'})`).join(' · ')} *(bodies, and survival over ${r.ticks} ticks)*`);
    for (const [end, v] of [['hi', st.hi], ['lo', st.lo]] as const) {
      const k = `s${seed}|board|${end}`, prev = ledger.records[k];
      if (prev && (end === 'hi' ? v > prev.v : v < prev.v)) at(seed).notes.push(`**the board opened level ${v}** (it ran to ${prev.v} at ${prev.at})`);
      if (!prev || (end === 'hi' ? v > prev.v : v < prev.v)) ledger.records[k] = { v, at: where };
    }
    const held = st.rows.filter((x) => x.n >= 10).map((x) => x.step);
    if (held.length) for (const [end, v] of [['top', Math.max(...held)], ['bottom', Math.min(...held)]] as const) {
      const k = `s${seed}|held|${end}`, prev = ledger.records[k], x = by.get(v)!;
      if (prev && (end === 'top' ? v > prev.v : v < prev.v)) note(seed, 'frontier', `${end} ${v}`, where, `**a new ${end === 'top' ? 'height' : 'depth'}: level ${v}** holds ${x.n.toLocaleString()} bodies (was level ${prev.v} at ${prev.at}); survival ${(x.surv / x.n).toFixed(2)}, ${(x.births / x.n).toFixed(2)} births a body`);
      if (!prev || (end === 'top' ? v > prev.v : v < prev.v)) ledger.records[k] = { v, at: where };
    }
    for (const x of st.rows) {
      const k = `s${seed}|step|${x.step}`, prev = ledger.records[k];
      if (prev && x.n >= 1000 && x.n >= prev.v * 1.5) at(seed).notes.push(`**level ${x.step} filling**: ${Math.round(prev.v).toLocaleString()} at ${prev.at} → ${x.n.toLocaleString()}`);
      if (prev && prev.v >= 1000 && x.n <= prev.v / 2) at(seed).notes.push(`**level ${x.step} emptying**: ${Math.round(prev.v).toLocaleString()} at ${prev.at} → ${x.n.toLocaleString()}`);
      ledger.records[k] = { v: x.n, at: where };
    }
  }

  // The ring: where life is (climate × altitude at the IP), how protected, what it eats.
  if (r.ring) {
    const g = r.ring, n = (o: Record<string, number> | number[]) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k} ${v.toLocaleString()}`).join(', ');
    at(seed).notes.push(`ring: climates turned ${g.offset} · ${n(g.climates)} · levels ${n(g.levels)} · insulation ${n(g.insulation)} · armor ${n(g.armor)} · diets ${n(g.diet)}`);
    for (const [c, v] of Object.entries(g.climates)) {
      const k = `s${seed}|climate|${c}`, prev = ledger.records[k];
      if (v >= 10) note(seed, 'climate', c, where, `**${c} held** (${v.toLocaleString()} bodies)`);
      if (prev && v >= 500 && v >= prev.v * 1.5) at(seed).notes.push(`**${c} filling**: ${Math.round(prev.v).toLocaleString()} at ${prev.at} → ${v.toLocaleString()}`);
      if (prev && prev.v >= 500 && v <= prev.v / 2) at(seed).notes.push(`**${c} emptying**: ${Math.round(prev.v).toLocaleString()} at ${prev.at} → ${v.toLocaleString()}`);
      ledger.records[k] = { v, at: where };
    }
    for (const [what, arr] of [['insulation', g.insulation], ['armor', g.armor]] as const) {
      let hi = 0; arr.forEach((v, i) => { if (v >= 10) hi = i; });
      record(seed, `s${seed}|${what}`, hi, where, `**${what} ${hi}** held by ${arr[hi].toLocaleString()} bodies in s${seed}`);
      note(seed, what, String(hi), where, `**${what} ${hi}** held by ${arr[hi].toLocaleString()} bodies`);
    }
    for (const [d, v] of Object.entries(g.diet)) if (v >= 10) note(seed, 'diet', d, where, `diet **${d}** held by ${v.toLocaleString()} bodies`);
  }

  // Bites and kills, by row pair.
  const bites = new Map<string, { hits: number; killed: number; ex?: Report['bites'][0]['ex']; rel: string; rows: string[] }>();
  for (const b of r.bites) {
    const k = `${rowOf(b.pair[0])} → ${rowOf(b.pair[1])}`, e = bites.get(k) ?? { hits: 0, killed: 0, rel: b.rel, rows: [rowOf(b.pair[0]), rowOf(b.pair[1])] };
    e.hits += b.hits; e.killed += b.killed; e.ex ??= b.ex; bites.set(k, e);
  }
  // Most new bite pairs each round are a mutant of a row biting its own kin (CLM? → CLMD, CM?m → CMDm):
  // its row at most two glyphs off its prey's, or a part of it, and no other lineage. Those go on one line.
  const near = (a: string, b: string) => partOf(a, b) || partOf(b, a) || (a.length === b.length && [...a].filter((g, i) => g !== b[i]).length <= 2);
  const kinNew: string[] = [];
  for (const [k, e] of bites) {
    const ex = e.ex ? ` [example](${link(seed, e.ex.t, e.ex.by)})` : '';
    const kinMut = !/other/.test(e.rel) && near(e.rows[0], e.rows[1]);
    const say = (kind: string, text: string, short: string) => {
      if (!kinMut) return note(seed, kind, k, where, text);
      const s = ledger.seen[`${kind}|${k}`];
      if (!s) { ledger.seen[`${kind}|${k}`] = { first: where, seeds: [seed] }; kinNew.push(short); }
      else if (!s.seeds.includes(seed)) s.seeds.push(seed);
    };
    if (e.hits >= 10) say('bite', `bites **${k}**: ${e.hits} in ${r.ticks} ticks (${e.rel})${ex}${known(...e.rows)}`, `${k} (${e.hits} bites)`);
    if (e.killed >= 3) say('kill', `kills **${k}**: ${e.killed}${ex}${known(...e.rows)}`, `${k} (${e.killed} kills)`);
  }
  if (kinNew.length) at(seed).everNew.push(`kin bites by near-mutants of their prey: ${kinNew.join(', ')}`);

  // Code written into others, by row pair, and which glyphs.
  type W = { n: number; victims: number; glyphs: Map<string, number>; rel: string; ex?: Report['writes'][0]['ex'] };
  const writes = new Map<string, W>();
  for (const w of r.writes) {
    const k = `${rowOf(w.pair[0])} → ${rowOf(w.pair[1])}`, e: W = writes.get(k) ?? { n: 0, victims: 0, glyphs: new Map(), rel: w.rel };
    e.n += w.n; e.victims += w.victims; e.ex ??= w.ex;
    for (const [g, n] of Object.entries(w.glyphs)) e.glyphs.set(g, (e.glyphs.get(g) ?? 0) + n);
    writes.set(k, e);
  }
  const glyphs = new Map<string, number>();
  for (const [k, e] of writes) {
    for (const [g, n] of e.glyphs) glyphs.set(g, (glyphs.get(g) ?? 0) + n);
    const ex = e.ex ? ` [example](${link(seed, e.ex.t, e.ex.by)})` : '';
    const gs = [...e.glyphs].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([g, n]) => `\`${g}\`×${n}`).join(' ');
    if (e.n >= 50 && e.victims >= 3) note(seed, 'write', k, where, `writes **${k}**: ${e.n} into ${e.victims} bodies, ${gs} (${e.rel})${ex}${known(...k.split(' → '))}`);
  }
  for (const [g, n] of glyphs) if (n >= 30) note(seed, 'written', g, where, `glyph \`${g}\` written into others ${n} times`);

  // Who's good or bad for whom, and flips.
  const strength = (e: Report['eco'][0]) => Math.max(Math.abs(e.onA?.z ?? 0), Math.abs(e.onB?.z ?? 0));
  // A row that does better (or worse) beside three or more different rows, all the same way (CmGD
  // beside husks, sprinters and growers alike), is better off touching anyone than alone on its step:
  // one line for the row, not one per partner.
  // A row that's part of the other (CLMD and LMD or CMD, C4SDTM and C4SDT) is a piece bitten off it,
  // and does worse beside the whole ones: damage, not a relationship. So is a sterile copy of the
  // other (CmMD and CmM$: its D became something else), which exists only by fresh mutation.
  const sterile = (x: string, y: string) => x.length === y.length && !x.includes('D') && y.includes('D') && [...x].filter((g, i) => g !== y[i]).length === 1;
  const damage = (e: Report['eco'][0]) => partOf(e.a, e.b) || partOf(e.b, e.a) || sterile(e.a, e.b) || sterile(e.b, e.a);
  const sig = (x?: { d: number; z: number }) => (!x ? 0 : x.z >= 3 && x.d >= 0.05 ? 1 : x.z <= -3 && x.d <= -0.05 ? -1 : 0);
  const onRow = new Map<string, { sign: number; by: string; d: number }[]>();
  for (const e of r.eco) {
    if (e.a === e.b || damage(e)) continue;
    for (const [row, by, x] of [[e.b, e.a, e.onB], [e.a, e.b, e.onA]] as const) {
      const sg = sig(x);
      if (sg) onRow.set(row, [...(onRow.get(row) ?? []), { sign: sg, by, d: x!.d }]);
    }
  }
  const fan = new Map<string, number>();
  for (const [row, fx] of onRow) for (const sg of [1, -1]) {
    const same = fx.filter((f) => f.sign === sg);
    if (same.length < 3) continue;
    fan.set(row, sg);
    const ds = same.map((f) => f.d).sort((a, b) => a - b), pm = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
    // Mostly one kind of partner (growers, say) is that kind's doing; a mix is touching anyone.
    const kinds = same.map((f) => kindOf(f.by)), top = [...new Set(kinds)].sort((a, b) => kinds.filter((k) => k === b).length - kinds.filter((k) => k === a).length)[0];
    const why = top && kinds.filter((k) => k === top).length * 3 >= same.length * 2 ? `mostly ${top}s` : 'touching anyone against being alone, not one partner';
    note(seed, 'fan', `${row}|${sg}`, where, `**${row}** does ${sg > 0 ? 'better' : 'worse'} beside ${same.length} different rows (${same.map((f) => `\`${f.by}\``).join(', ')}; ${pm(ds[0])} to ${pm(ds[ds.length - 1])}): ${why}${known(row)}`);
  }
  // A lean too weak to pass z 3 in any one scan but the same way scan after scan: kind against kind
  // (growers beside sprinters, say), averaged over every pair of rows. Three scans in a row is a note.
  const leans = new Map<string, number[]>();
  for (const e of r.eco) {
    if (e.a === e.b || damage(e)) continue;
    for (const [row, by, x] of [[e.b, e.a, e.onB], [e.a, e.b, e.onA]] as const)
      if (x && !/husk/.test(kindOf(by))) { const k = `${kindOf(row) || 'plain'}<-${kindOf(by) || 'plain'}`; leans.set(k, [...(leans.get(k) ?? []), x.z]); }
  }
  for (const [k, zs] of leans) {
    const z = zs.reduce((a, b) => a + b, 0) / zs.length, sg = zs.length >= 2 && z >= 1.5 ? 1 : zs.length >= 2 && z <= -1.5 ? -1 : 0;
    const lk = `s${seed}|lean|${k}`, prev = ledger.records[lk]?.v ?? 0, streak = sg && Math.sign(prev) === sg ? prev + sg : sg;
    ledger.records[lk] = { v: streak, at: where };
    const [on, by] = k.split('<-');
    if (Math.abs(streak) === 3) note(seed, 'lean', `${k}|${sg}`, where, `${on} rows lean ${sg > 0 ? 'better' : 'worse'} beside ${by} rows three scans running (mean z ${z.toFixed(1)} over ${zs.length} pairs now): the same way scan after scan`);
  }
  for (const e of r.eco) {
    if (/neutral|same row: 0|same row: \?|too rare/.test(e.kind) || strength(e) < 3) continue;
    // Its pairs are covered by the line above when the fan row's side is all there is.
    if (e.a !== e.b && !(sig(e.onB) && fan.get(e.b) !== sig(e.onB)) && !(sig(e.onA) && fan.get(e.a) !== sig(e.onA))) continue;
    if (damage(e)) continue;
    const pair = e.a === e.b ? e.a : `${e.a} / ${e.b}`;
    // Each side names who gains: "X beside Y +0.40" is X's own score (A on B once got read backwards).
    const d = (x?: { d: number; z: number }) => (x ? `${x.d >= 0 ? '+' : ''}${x.d.toFixed(2)} (z ${x.z.toFixed(1)})` : '?');
    note(seed, 'eco', `${pair}|${e.kind}`, where, `**${pair}**: ${e.kind}, \`${e.b}\` beside \`${e.a}\` ${d(e.onB)}${e.a === e.b ? '' : `, \`${e.a}\` beside \`${e.b}\` ${d(e.onA)}`}${known(e.a, e.b)}`);
    const was = ledger.eco[`${seed}|${pair}`];
    if (was && was !== e.kind) at(seed).notes.push(`**${pair}** flipped: was ${was}, now ${e.kind}`);
    ledger.eco[`${seed}|${pair}`] = e.kind;
  }

  // Causes of death and their shares.
  // A swing comes with the death rate per body, then and now: one cause can take over another's
  // deaths (s4's step-6 lookers went from "core frozen" to "starved" at the same rate, 2.0M).
  const dead = Object.values(r.deaths).reduce((a, b) => a + b, 0) || 1;
  const rk = `s${seed}|deathrate`, rate = dead / Math.max(1, r.alive), was = ledger.records[rk];
  const rates = was ? `; all deaths per body ${was.v.toFixed(3)} → ${rate.toFixed(3)}` : '';
  for (const [cause, n] of Object.entries(r.deaths)) {
    note(seed, 'death', cause, where, `death by **${cause}** (${n})`);
    const share = n / dead, k = `s${seed}|death|${cause}`, prev = ledger.records[k];
    if (prev && share > 0.01 && (share > prev.v * 2 || share < prev.v / 2)) at(seed).notes.push(`death by ${cause}: ${(share * 100).toFixed(1)}% of deaths, was ${(prev.v * 100).toFixed(1)}%${rates}`);
    ledger.records[k] = { v: share, at: where };
  }
  ledger.records[rk] = { v: rate, at: where };

  // Movement: the fastest plan (cells per tick, net), and the share that never moved.
  // (The scan's fastest plan only, against the record: plan by plan, each beat the one before.)
  let never = 0, all = 0, best: (typeof r.movement)[number] | undefined, top = 0;
  for (const m of r.movement) {
    never += m.never; all += m.n;
    // Only bodies that lived 100+ ticks count: a plan of short-lived bodies scores high on a few steps.
    // A row without D (CM: a sky sprinter shedding toward death) sprints but never breeds: not a traveller.
    if (!m.longN || m.longN < 20 || !nameOf(m.key).split(' + ')[0].includes('D')) continue;
    const speed = m.longNet! / m.longTicks!;
    if (speed > top) { top = speed; best = m; }
  }
  if (best) {
    const m = best, speed = top;
    record(seed, `s${seed}|speed`, speed, where, `fastest yet in s${seed}: **${nameOf(m.key)}**, ${speed.toFixed(3)} cells a tick net (${m.longN} bodies that lived 100+ ticks)${known(rowOf(m.key))}`, 1.2);
    record(seed, 'all|speed', speed, where, `fastest in any run: **${nameOf(m.key)}**, ${speed.toFixed(3)} cells a tick (s${seed})${known(rowOf(m.key))}`, 1.2);
  }
  if (all) {
    const share = never / all, k = `s${seed}|still`, prev = ledger.records[k];
    if (prev && Math.abs(share - prev.v) > 0.15) at(seed).notes.push(`share of common bodies that never moved: ${(share * 100).toFixed(0)}%, was ${(prev.v * 100).toFixed(0)}%`);
    ledger.records[k] = { v: share, at: where };
  }
  ledger.read.push(f);
}

// The runs' index marks since the last look: record bodies, giants' rows and shapes, booms and crashes.
type Mark = { t: number; file?: string; alive: number; biggest?: { id: number; cells: number; genome: string } };
const shape = (genome: string) => {
  const rows = genome.split('/'), h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const cells = rows.reduce((a, r) => a + r.replace(/ /g, '').length, 0), fill = cells / (w * h);
  return { w, h, fill, form: Math.max(w, h) >= 8 * Math.min(w, h) ? 'thread' : fill >= 0.5 ? 'blob' : 'sprawl', row: rows[0].replace(/[ .]/g, '') };
};
const bakes = existsSync('runs/bake') ? readdirSync('runs/bake').filter((d) => d.startsWith(`${prefix}-s`) && /-s\d+$/.test(d)) : [];
for (const d of bakes) {
  const seed = d.match(/s(\d+)$/)![1], ixf = join('runs/bake', d, 'index.json');
  if (!existsSync(ixf)) continue;
  const marks: Mark[] = JSON.parse(readFileSync(ixf, 'utf8')).marks;
  const last = ledger.last[seed], fresh = marks.filter((m) => !last || m.t > last.t);
  if (!fresh.length) continue;
  let top: Mark | undefined;
  for (const m of fresh) {
    const b = m.biggest;
    if (!b || b.cells < 100) continue;
    if (!top || b.cells > top.biggest!.cells) top = m;
    const s = shape(b.genome), where = `s${seed} t${m.t}`;
    note(seed, 'giant', s.row, where, `a giant (${b.cells} cells, ${s.form} ${s.w}×${s.h}) runs row **${s.row}** [view](${link(seed, m.t, b.id)})`);
    note(seed, 'giantform', s.form, where, `a giant shaped as a **${s.form}** (${b.cells} cells, ${s.w}×${s.h}, ${(s.fill * 100).toFixed(0)}% full) [view](${link(seed, m.t, b.id)})`);
  }
  if (top) { // the largest since the last look, against the records
    const b = top.biggest!, s = shape(b.genome), where = `s${seed} t${top.t}`;
    record(seed, `s${seed}|giant`, b.cells, where, `biggest body yet in s${seed}: ${b.cells} cells, ${s.form} ${s.w}×${s.h}, row **${s.row}** [view](${link(seed, top.t, b.id)})`);
    record(seed, 'all|giant', b.cells, where, `biggest body in any run: ${b.cells} cells (s${seed}) [view](${link(seed, top.t, b.id)})`);
  }
  const now = fresh[fresh.length - 1];
  if (last && last.alive && Math.abs(now.alive - last.alive) / last.alive > 0.25)
    at(seed).notes.push(`${now.alive > last.alive ? 'boom' : 'crash'}: ${last.alive.toLocaleString()} alive at t${last.t} → ${now.alive.toLocaleString()} at t${now.t}`);
  ledger.last[seed] = { t: now.t, alive: now.alive };
}

writeFileSync(ledgerFile, JSON.stringify(ledger));
if (!quiet) {
  const lines: string[] = [`# What's new (${new Date().toLocaleString('sv').slice(0, 16)})`, ''];
  lines.push(files.length ? `Read ${files.join(', ')}.` : 'No new ecology reports.', '');
  for (const [seed, f] of [...found].sort((a, b) => +a[0] - +b[0])) {
    if (!f.everNew.length && !f.runNew.length && !f.notes.length) continue;
    lines.push(`## s${seed}`, '');
    if (f.everNew.length) lines.push('**Never seen before, in any run:**', '', ...f.everNew.map((x) => `- ${x}`), '');
    if (f.runNew.length) lines.push('**New to this run:**', '', ...f.runNew.map((x) => `- ${x}`), '');
    if (f.notes.length) lines.push('**Records, flips and swings:**', '', ...f.notes.map((x) => `- ${x}`), '');
  }
  if (!found.size) lines.push('Nothing new.');
  const text = lines.join('\n');
  console.log(text);
  if (out) writeFileSync(out, text + '\n');
}
