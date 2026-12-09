// src/novelty.ts
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
var args = process.argv.slice(2);
var opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
var dir = opt("--dir", "runs/ring1/ecology");
var prefix = opt("--prefix", "ring1");
var ledgerFile = opt("--ledger", join(dir, "known.json"));
var out = opt("--out", "");
var quiet = args.includes("--quiet");
var ledger = existsSync(ledgerFile) ? JSON.parse(readFileSync(ledgerFile, "utf8")) : { read: [], seen: {}, eco: {}, records: {}, last: {} };
var nameOf = (key) => {
  if (key === "?" || key === "self") return key;
  const cells = key ? key.split(";").map((s) => {
    const [x, y, g] = s.split(",");
    return { x: +x, y: +y, g };
  }) : [];
  const row = cells.filter((c) => c.y === 0).sort((a, b) => a.x - b.x).map((c) => c.g).join("");
  const rest = cells.filter((c) => c.y !== 0).map((c) => c.g).sort().join("");
  return rest ? `${row} + ${rest}` : row || "(fat only)";
};
var rowOf = (key) => nameOf(key).split(" + ")[0];
var partOf = (a, b) => {
  let i = 0;
  for (const g of b) if (g === a[i]) i++;
  return a !== b && i === a.length;
};
var kindOf = (row) => row.includes("W") ? "vandal" : row.includes("G") ? "grower" : row.includes("B") ? "biter" : !row.includes("D") && /[[\]]/.test(row) ? "hunter-like (D turned into a turn)" : !row.includes("C") ? "husk" : !row.includes("D") ? "sterile" : "";
var known = (...rows) => {
  const ks = [...new Set(rows.map((r) => kindOf(r) ? `\`${r}\` ${kindOf(r)}` : "").filter(Boolean))];
  return ks.length ? ` \xB7 *known kinds: ${ks.join(", ")}*` : "";
};
var link = (seed, t, id) => `http://lilg:8792/?ring=1&bake=runs/bake/${prefix}-s${seed}&t=${t}${id ? `&pick=${id}` : ""}`;
var found = /* @__PURE__ */ new Map();
var at = (seed) => {
  let f = found.get(seed);
  if (!f) found.set(seed, f = { everNew: [], runNew: [], notes: [] });
  return f;
};
var note = (seed, kind, key, where, text) => {
  const k = `${kind}|${key}`, s = ledger.seen[k];
  if (!s) {
    ledger.seen[k] = { first: where, seeds: [seed] };
    at(seed).everNew.push(text);
  } else if (!s.seeds.includes(seed)) {
    s.seeds.push(seed);
    at(seed).runNew.push(`${text} (first seen ${s.first})`);
  }
};
var record = (seed, key, v, where, text, margin = 1) => {
  const r = ledger.records[key];
  if (!r || v > r.v * margin) {
    if (r) at(seed).notes.push(`${text} (record; was ${+r.v.toFixed(3)} at ${r.at})`);
    ledger.records[key] = { v, at: where };
  }
};
var files = existsSync(dir) ? readdirSync(dir).filter((f) => /^s\d+-t\d+\.json$/.test(f) && !ledger.read.includes(f)) : [];
files.sort((a, b) => +a.match(/-t(\d+)/)[1] - +b.match(/-t(\d+)/)[1]);
for (const f of files) {
  const seed = f.match(/^s(\d+)/)[1];
  const r = JSON.parse(readFileSync(join(dir, f), "utf8"));
  const where = `s${seed} t${r.t}`;
  const rows = new Map(Object.entries(r.species ?? {}));
  if (!r.species) for (const p of r.plans) rows.set(p.name.split(" + ")[0], (rows.get(p.name.split(" + ")[0]) ?? 0) + p.n);
  const whole = (row, n) => [...rows].find(([o, m]) => m > n && partOf(row, o))?.[0];
  const before = new Map(Object.entries(ledger.records).filter(([k]) => k.startsWith(`s${seed}|row|`) && !k.endsWith("|climb")).map(([k, r2]) => [k.slice(`s${seed}|row|`.length), r2.v]));
  const prevOf = (row) => before.get(row) ?? 0;
  const kin = (a, b) => Math.min(a.length, b.length) >= 5 && (a.length === b.length ? [...a].filter((g, i) => g !== b[i]).length <= 2 : Math.abs(a.length - b.length) === 1 && (partOf(a, b) || partOf(b, a)));
  const flat = (row) => {
    const fam = [.../* @__PURE__ */ new Set([...rows.keys(), ...before.keys()])].filter((o) => o === row || kin(row, o));
    const now = fam.reduce((t, o) => t + (rows.get(o) ?? 0), 0), was2 = fam.reduce((t, o) => t + prevOf(o), 0);
    return fam.length > 2 && was2 > 0 && Math.abs(now / was2 - 1) < 0.15 ? ` \xB7 *its family (${fam.length} rows within two glyphs) held at ${Math.round(was2).toLocaleString()} \u2192 ${now.toLocaleString()}: a label shift*` : "";
  };
  for (const [row, n] of rows) {
    const of = whole(row, n);
    if (n >= r.alive / 100) note(seed, "species", row, where, `species **${row}**: ${n.toLocaleString()} bodies, ${(100 * n / r.alive).toFixed(1)}%${of ? ` (part of **${of}**: likely what's left after shedding or a bite)` : ""}`);
    const k = `s${seed}|row|${row}`, prev = ledger.records[k];
    if (prev && n >= 1e3 && n >= prev.v * 1.5) at(seed).notes.push(`**${row}** rising: ${Math.round(prev.v).toLocaleString()} at ${prev.at} \u2192 ${n.toLocaleString()}${flat(row)}`);
    if (prev && prev.v >= 1e3 && n <= prev.v / 2) at(seed).notes.push(`**${row}** falling: ${Math.round(prev.v).toLocaleString()} at ${prev.at} \u2192 ${n.toLocaleString()}${flat(row)}`);
    const ck = `${k}|climb`, c = ledger.records[ck], up = !!prev && n >= prev.v * 1.1;
    if (up) {
      const streak = (c?.v ?? 0) + 1, from = c && c.v > 0 ? c.at : `${Math.round(prev.v)}@${prev.at}`;
      ledger.records[ck] = { v: streak, at: from };
      const [n0, at0] = from.split("@");
      if (streak >= 3 && n >= 1e3 && n >= 2 * +n0) note(seed, "climb", row, where, `**${row}** climbing steadily: ${Number(n0).toLocaleString()} at ${at0} \u2192 ${n.toLocaleString()} over ${streak} scans${known(row)}${flat(row)}`);
    } else if (c) ledger.records[ck] = { v: 0, at: "" };
    if (n >= 100 || prev) ledger.records[k] = { v: n, at: where };
  }
  const shape2 = (name) => {
    const [row, rest = ""] = name.split(" + ");
    return `${row} + ${[...new Set(rest)].join("")}`;
  };
  const shapes = new Set(Object.keys(ledger.seen).filter((k) => k.startsWith("plan|")).map((k) => shape2(k.slice(5))));
  const huskOf = (p) => {
    if (p.name.split(" + ")[0].includes("C")) return "";
    const mine = p.key.split(";"), from = r.plans.find((q) => q.name.split(" + ")[0].includes("C") && mine.every((c) => q.key.split(";").includes(c)));
    return from ? ` \xB7 *a husk of the layout **${from.name}** (${from.n.toLocaleString()}): it follows that layout's numbers*` : "";
  };
  for (const p of r.plans.slice(0, 10)) {
    if (!ledger.seen[`plan|${p.name}`] && shapes.has(shape2(p.name))) {
      ledger.seen[`plan|${p.name}`] = { first: where, seeds: [seed] };
      continue;
    }
    note(seed, "plan", p.name, where, `body plan **${p.name}** in the top 10 (${p.n})${huskOf(p)}`);
  }
  if (r.steps) {
    const st = r.steps, by = new Map(st.rows.map((x) => [x.step, x]));
    at(seed).notes.push(`levels ${st.lo}..${st.hi}: ${st.rows.map((x) => `${x.step}: ${x.n.toLocaleString()} (${x.surv ? (x.surv / x.n).toFixed(2) : "0"})`).join(" \xB7 ")} *(bodies, and survival over ${r.ticks} ticks)*`);
    for (const [end, v] of [["hi", st.hi], ["lo", st.lo]]) {
      const k = `s${seed}|board|${end}`, prev = ledger.records[k];
      if (prev && (end === "hi" ? v > prev.v : v < prev.v)) at(seed).notes.push(`**the board opened level ${v}** (it ran to ${prev.v} at ${prev.at})`);
      if (!prev || (end === "hi" ? v > prev.v : v < prev.v)) ledger.records[k] = { v, at: where };
    }
    const held = st.rows.filter((x) => x.n >= 10).map((x) => x.step);
    if (held.length) for (const [end, v] of [["top", Math.max(...held)], ["bottom", Math.min(...held)]]) {
      const k = `s${seed}|held|${end}`, prev = ledger.records[k], x = by.get(v);
      if (prev && (end === "top" ? v > prev.v : v < prev.v)) note(seed, "frontier", `${end} ${v}`, where, `**a new ${end === "top" ? "height" : "depth"}: level ${v}** holds ${x.n.toLocaleString()} bodies (was level ${prev.v} at ${prev.at}); survival ${(x.surv / x.n).toFixed(2)}, ${(x.births / x.n).toFixed(2)} births a body`);
      if (!prev || (end === "top" ? v > prev.v : v < prev.v)) ledger.records[k] = { v, at: where };
    }
    for (const x of st.rows) {
      const k = `s${seed}|step|${x.step}`, prev = ledger.records[k];
      if (prev && x.n >= 1e3 && x.n >= prev.v * 1.5) at(seed).notes.push(`**level ${x.step} filling**: ${Math.round(prev.v).toLocaleString()} at ${prev.at} \u2192 ${x.n.toLocaleString()}`);
      if (prev && prev.v >= 1e3 && x.n <= prev.v / 2) at(seed).notes.push(`**level ${x.step} emptying**: ${Math.round(prev.v).toLocaleString()} at ${prev.at} \u2192 ${x.n.toLocaleString()}`);
      ledger.records[k] = { v: x.n, at: where };
    }
  }
  if (r.ring) {
    const g = r.ring, n = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k} ${v.toLocaleString()}`).join(", ");
    at(seed).notes.push(`ring: climates turned ${g.offset} \xB7 ${n(g.climates)} \xB7 levels ${n(g.levels)} \xB7 insulation ${n(g.insulation)} \xB7 armor ${n(g.armor)} \xB7 diets ${n(g.diet)}`);
    for (const [c, v] of Object.entries(g.climates)) {
      const k = `s${seed}|climate|${c}`, prev = ledger.records[k];
      if (v >= 10) note(seed, "climate", c, where, `**${c} held** (${v.toLocaleString()} bodies)`);
      if (prev && v >= 500 && v >= prev.v * 1.5) at(seed).notes.push(`**${c} filling**: ${Math.round(prev.v).toLocaleString()} at ${prev.at} \u2192 ${v.toLocaleString()}`);
      if (prev && prev.v >= 500 && v <= prev.v / 2) at(seed).notes.push(`**${c} emptying**: ${Math.round(prev.v).toLocaleString()} at ${prev.at} \u2192 ${v.toLocaleString()}`);
      ledger.records[k] = { v, at: where };
    }
    for (const [what, arr] of [["insulation", g.insulation], ["armor", g.armor]]) {
      let hi = 0;
      arr.forEach((v, i) => {
        if (v >= 10) hi = i;
      });
      record(seed, `s${seed}|${what}`, hi, where, `**${what} ${hi}** held by ${arr[hi].toLocaleString()} bodies in s${seed}`);
      note(seed, what, String(hi), where, `**${what} ${hi}** held by ${arr[hi].toLocaleString()} bodies`);
    }
    for (const [d, v] of Object.entries(g.diet)) if (v >= 10) note(seed, "diet", d, where, `diet **${d}** held by ${v.toLocaleString()} bodies`);
  }
  const bites = /* @__PURE__ */ new Map();
  for (const b of r.bites) {
    const k = `${rowOf(b.pair[0])} \u2192 ${rowOf(b.pair[1])}`, e = bites.get(k) ?? { hits: 0, killed: 0, rel: b.rel, rows: [rowOf(b.pair[0]), rowOf(b.pair[1])] };
    e.hits += b.hits;
    e.killed += b.killed;
    e.ex ??= b.ex;
    bites.set(k, e);
  }
  const near = (a, b) => partOf(a, b) || partOf(b, a) || a.length === b.length && [...a].filter((g, i) => g !== b[i]).length <= 2;
  const kinNew = [];
  for (const [k, e] of bites) {
    const ex = e.ex ? ` [example](${link(seed, e.ex.t, e.ex.by)})` : "";
    const kinMut = !/other/.test(e.rel) && near(e.rows[0], e.rows[1]);
    const say = (kind, text, short) => {
      if (!kinMut) return note(seed, kind, k, where, text);
      const s = ledger.seen[`${kind}|${k}`];
      if (!s) {
        ledger.seen[`${kind}|${k}`] = { first: where, seeds: [seed] };
        kinNew.push(short);
      } else if (!s.seeds.includes(seed)) s.seeds.push(seed);
    };
    if (e.hits >= 10) say("bite", `bites **${k}**: ${e.hits} in ${r.ticks} ticks (${e.rel})${ex}${known(...e.rows)}`, `${k} (${e.hits} bites)`);
    if (e.killed >= 3) say("kill", `kills **${k}**: ${e.killed}${ex}${known(...e.rows)}`, `${k} (${e.killed} kills)`);
  }
  if (kinNew.length) at(seed).everNew.push(`kin bites by near-mutants of their prey: ${kinNew.join(", ")}`);
  const writes = /* @__PURE__ */ new Map();
  for (const w of r.writes) {
    const k = `${rowOf(w.pair[0])} \u2192 ${rowOf(w.pair[1])}`, e = writes.get(k) ?? { n: 0, victims: 0, glyphs: /* @__PURE__ */ new Map(), rel: w.rel };
    e.n += w.n;
    e.victims += w.victims;
    e.ex ??= w.ex;
    for (const [g, n] of Object.entries(w.glyphs)) e.glyphs.set(g, (e.glyphs.get(g) ?? 0) + n);
    writes.set(k, e);
  }
  const glyphs = /* @__PURE__ */ new Map();
  for (const [k, e] of writes) {
    for (const [g, n] of e.glyphs) glyphs.set(g, (glyphs.get(g) ?? 0) + n);
    const ex = e.ex ? ` [example](${link(seed, e.ex.t, e.ex.by)})` : "";
    const gs = [...e.glyphs].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([g, n]) => `\`${g}\`\xD7${n}`).join(" ");
    if (e.n >= 50 && e.victims >= 3) note(seed, "write", k, where, `writes **${k}**: ${e.n} into ${e.victims} bodies, ${gs} (${e.rel})${ex}${known(...k.split(" \u2192 "))}`);
  }
  for (const [g, n] of glyphs) if (n >= 30) note(seed, "written", g, where, `glyph \`${g}\` written into others ${n} times`);
  const strength = (e) => Math.max(Math.abs(e.onA?.z ?? 0), Math.abs(e.onB?.z ?? 0));
  const sterile = (x, y) => x.length === y.length && !x.includes("D") && y.includes("D") && [...x].filter((g, i) => g !== y[i]).length === 1;
  const damage = (e) => partOf(e.a, e.b) || partOf(e.b, e.a) || sterile(e.a, e.b) || sterile(e.b, e.a);
  const sig = (x) => !x ? 0 : x.z >= 3 && x.d >= 0.05 ? 1 : x.z <= -3 && x.d <= -0.05 ? -1 : 0;
  const onRow = /* @__PURE__ */ new Map();
  for (const e of r.eco) {
    if (e.a === e.b || damage(e)) continue;
    for (const [row, by, x] of [[e.b, e.a, e.onB], [e.a, e.b, e.onA]]) {
      const sg = sig(x);
      if (sg) onRow.set(row, [...onRow.get(row) ?? [], { sign: sg, by, d: x.d }]);
    }
  }
  const fan = /* @__PURE__ */ new Map();
  for (const [row, fx] of onRow) for (const sg of [1, -1]) {
    const same = fx.filter((f2) => f2.sign === sg);
    if (same.length < 3) continue;
    fan.set(row, sg);
    const ds = same.map((f2) => f2.d).sort((a, b) => a - b), pm = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}`;
    const kinds = same.map((f2) => kindOf(f2.by)), top2 = [...new Set(kinds)].sort((a, b) => kinds.filter((k) => k === b).length - kinds.filter((k) => k === a).length)[0];
    const why = top2 && kinds.filter((k) => k === top2).length * 3 >= same.length * 2 ? `mostly ${top2}s` : "touching anyone against being alone, not one partner";
    note(seed, "fan", `${row}|${sg}`, where, `**${row}** does ${sg > 0 ? "better" : "worse"} beside ${same.length} different rows (${same.map((f2) => `\`${f2.by}\``).join(", ")}; ${pm(ds[0])} to ${pm(ds[ds.length - 1])}): ${why}${known(row)}`);
  }
  const leans = /* @__PURE__ */ new Map();
  for (const e of r.eco) {
    if (e.a === e.b || damage(e)) continue;
    for (const [row, by, x] of [[e.b, e.a, e.onB], [e.a, e.b, e.onA]])
      if (x && !/husk/.test(kindOf(by))) {
        const k = `${kindOf(row) || "plain"}<-${kindOf(by) || "plain"}`;
        leans.set(k, [...leans.get(k) ?? [], x.z]);
      }
  }
  for (const [k, zs] of leans) {
    const z = zs.reduce((a, b) => a + b, 0) / zs.length, sg = zs.length >= 2 && z >= 1.5 ? 1 : zs.length >= 2 && z <= -1.5 ? -1 : 0;
    const lk = `s${seed}|lean|${k}`, prev = ledger.records[lk]?.v ?? 0, streak = sg && Math.sign(prev) === sg ? prev + sg : sg;
    ledger.records[lk] = { v: streak, at: where };
    const [on, by] = k.split("<-");
    if (Math.abs(streak) === 3) note(seed, "lean", `${k}|${sg}`, where, `${on} rows lean ${sg > 0 ? "better" : "worse"} beside ${by} rows three scans running (mean z ${z.toFixed(1)} over ${zs.length} pairs now): the same way scan after scan`);
  }
  for (const e of r.eco) {
    if (/neutral|same row: 0|same row: \?|too rare/.test(e.kind) || strength(e) < 3) continue;
    if (e.a !== e.b && !(sig(e.onB) && fan.get(e.b) !== sig(e.onB)) && !(sig(e.onA) && fan.get(e.a) !== sig(e.onA))) continue;
    if (damage(e)) continue;
    const pair = e.a === e.b ? e.a : `${e.a} / ${e.b}`;
    const d = (x) => x ? `${x.d >= 0 ? "+" : ""}${x.d.toFixed(2)} (z ${x.z.toFixed(1)})` : "?";
    note(seed, "eco", `${pair}|${e.kind}`, where, `**${pair}**: ${e.kind}, \`${e.b}\` beside \`${e.a}\` ${d(e.onB)}${e.a === e.b ? "" : `, \`${e.a}\` beside \`${e.b}\` ${d(e.onA)}`}${known(e.a, e.b)}`);
    const was2 = ledger.eco[`${seed}|${pair}`];
    if (was2 && was2 !== e.kind) at(seed).notes.push(`**${pair}** flipped: was ${was2}, now ${e.kind}`);
    ledger.eco[`${seed}|${pair}`] = e.kind;
  }
  const dead = Object.values(r.deaths).reduce((a, b) => a + b, 0) || 1;
  const rk = `s${seed}|deathrate`, rate = dead / Math.max(1, r.alive), was = ledger.records[rk];
  const rates = was ? `; all deaths per body ${was.v.toFixed(3)} \u2192 ${rate.toFixed(3)}` : "";
  for (const [cause, n] of Object.entries(r.deaths)) {
    note(seed, "death", cause, where, `death by **${cause}** (${n})`);
    const share = n / dead, k = `s${seed}|death|${cause}`, prev = ledger.records[k];
    if (prev && share > 0.01 && (share > prev.v * 2 || share < prev.v / 2)) at(seed).notes.push(`death by ${cause}: ${(share * 100).toFixed(1)}% of deaths, was ${(prev.v * 100).toFixed(1)}%${rates}`);
    ledger.records[k] = { v: share, at: where };
  }
  ledger.records[rk] = { v: rate, at: where };
  let never = 0, all = 0, best, top = 0;
  for (const m of r.movement) {
    never += m.never;
    all += m.n;
    if (!m.longN || m.longN < 20 || !nameOf(m.key).split(" + ")[0].includes("D")) continue;
    const speed = m.longNet / m.longTicks;
    if (speed > top) {
      top = speed;
      best = m;
    }
  }
  if (best) {
    const m = best, speed = top;
    record(seed, `s${seed}|speed`, speed, where, `fastest yet in s${seed}: **${nameOf(m.key)}**, ${speed.toFixed(3)} cells a tick net (${m.longN} bodies that lived 100+ ticks)${known(rowOf(m.key))}`, 1.2);
    record(seed, "all|speed", speed, where, `fastest in any run: **${nameOf(m.key)}**, ${speed.toFixed(3)} cells a tick (s${seed})${known(rowOf(m.key))}`, 1.2);
  }
  if (all) {
    const share = never / all, k = `s${seed}|still`, prev = ledger.records[k];
    if (prev && Math.abs(share - prev.v) > 0.15) at(seed).notes.push(`share of common bodies that never moved: ${(share * 100).toFixed(0)}%, was ${(prev.v * 100).toFixed(0)}%`);
    ledger.records[k] = { v: share, at: where };
  }
  ledger.read.push(f);
}
var shape = (genome) => {
  const rows = genome.split("/"), h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const cells = rows.reduce((a, r) => a + r.replace(/ /g, "").length, 0), fill = cells / (w * h);
  return { w, h, fill, form: Math.max(w, h) >= 8 * Math.min(w, h) ? "thread" : fill >= 0.5 ? "blob" : "sprawl", row: rows[0].replace(/[ .]/g, "") };
};
var bakes = existsSync("runs/bake") ? readdirSync("runs/bake").filter((d) => d.startsWith(`${prefix}-s`) && /-s\d+$/.test(d)) : [];
for (const d of bakes) {
  const seed = d.match(/s(\d+)$/)[1], ixf = join("runs/bake", d, "index.json");
  if (!existsSync(ixf)) continue;
  const marks = JSON.parse(readFileSync(ixf, "utf8")).marks;
  const last = ledger.last[seed], fresh = marks.filter((m) => !last || m.t > last.t);
  if (!fresh.length) continue;
  let top;
  for (const m of fresh) {
    const b = m.biggest;
    if (!b || b.cells < 100) continue;
    if (!top || b.cells > top.biggest.cells) top = m;
    const s = shape(b.genome), where = `s${seed} t${m.t}`;
    note(seed, "giant", s.row, where, `a giant (${b.cells} cells, ${s.form} ${s.w}\xD7${s.h}) runs row **${s.row}** [view](${link(seed, m.t, b.id)})`);
    note(seed, "giantform", s.form, where, `a giant shaped as a **${s.form}** (${b.cells} cells, ${s.w}\xD7${s.h}, ${(s.fill * 100).toFixed(0)}% full) [view](${link(seed, m.t, b.id)})`);
  }
  if (top) {
    const b = top.biggest, s = shape(b.genome), where = `s${seed} t${top.t}`;
    record(seed, `s${seed}|giant`, b.cells, where, `biggest body yet in s${seed}: ${b.cells} cells, ${s.form} ${s.w}\xD7${s.h}, row **${s.row}** [view](${link(seed, top.t, b.id)})`);
    record(seed, "all|giant", b.cells, where, `biggest body in any run: ${b.cells} cells (s${seed}) [view](${link(seed, top.t, b.id)})`);
  }
  const now = fresh[fresh.length - 1];
  if (last && last.alive && Math.abs(now.alive - last.alive) / last.alive > 0.25)
    at(seed).notes.push(`${now.alive > last.alive ? "boom" : "crash"}: ${last.alive.toLocaleString()} alive at t${last.t} \u2192 ${now.alive.toLocaleString()} at t${now.t}`);
  ledger.last[seed] = { t: now.t, alive: now.alive };
}
writeFileSync(ledgerFile, JSON.stringify(ledger));
if (!quiet) {
  const lines = [`# What's new (${(/* @__PURE__ */ new Date()).toLocaleString("sv").slice(0, 16)})`, ""];
  lines.push(files.length ? `Read ${files.join(", ")}.` : "No new ecology reports.", "");
  for (const [seed, f] of [...found].sort((a, b) => +a[0] - +b[0])) {
    if (!f.everNew.length && !f.runNew.length && !f.notes.length) continue;
    lines.push(`## s${seed}`, "");
    if (f.everNew.length) lines.push("**Never seen before, in any run:**", "", ...f.everNew.map((x) => `- ${x}`), "");
    if (f.runNew.length) lines.push("**New to this run:**", "", ...f.runNew.map((x) => `- ${x}`), "");
    if (f.notes.length) lines.push("**Records, flips and swings:**", "", ...f.notes.map((x) => `- ${x}`), "");
  }
  if (!found.size) lines.push("Nothing new.");
  const text = lines.join("\n");
  console.log(text);
  if (out) writeFileSync(out, text + "\n");
}
//# sourceMappingURL=novelty.mjs.map
