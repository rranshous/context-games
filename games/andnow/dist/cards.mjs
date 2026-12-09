// src/cards.ts
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
var args = process.argv.slice(2);
var opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
var dir = opt("--dir", "runs/ring1/ecology");
var prefix = opt("--prefix", "ring1");
var notesFile = opt("--notes", "docs/species-notes.json");
var notes = existsSync(notesFile) ? JSON.parse(readFileSync(notesFile, "utf8")) : {};
var rowOf = (key) => {
  if (key === "?" || key === "self" || !key) return key;
  return key.split(";").map((s) => s.split(",")).filter(([, y]) => y === "0").sort((a, b) => +a[0] - +b[0]).map(([, , g]) => g).join("");
};
var newest = /* @__PURE__ */ new Map();
for (const f of existsSync(dir) ? readdirSync(dir) : []) {
  const m = f.match(/^s(\d+)-t(\d+)\.json$/);
  if (!m) continue;
  const cur = newest.get(m[1]);
  if (!cur || +cur.match(/-t(\d+)/)[1] < +m[2]) newest.set(m[1], f);
}
for (const [seed, f] of newest) {
  const out = join("runs/bake", `${prefix}-s${seed}`);
  if (!existsSync(out)) continue;
  const r = JSON.parse(readFileSync(join(dir, f), "utf8"));
  const cards = {};
  for (const [row, s] of Object.entries(r.rows ?? {})) {
    const bites = /* @__PURE__ */ new Map(), writes = /* @__PURE__ */ new Map();
    for (const b of r.bites) if (rowOf(b.pair[0]) === row) {
      const k = rowOf(b.pair[1]), v = bites.get(k) ?? [0, 0];
      v[0] += b.hits;
      v[1] += b.killed;
      bites.set(k, v);
    }
    for (const w of r.writes) if (rowOf(w.pair[0]) === row) {
      const k = rowOf(w.pair[1]);
      writes.set(k, (writes.get(k) ?? 0) + w.n);
    }
    const good = [], bad = [];
    for (const e of r.eco) for (const [me, other, x] of [[e.b, e.a, e.onB], [e.a, e.b, e.onA]]) {
      if (me !== row || !x || e.a === e.b && x === e.onA) continue;
      const who = other === row ? "its own kind" : other;
      if (x.z >= 3 && x.d >= 0.05) good.push(who);
      else if (x.z <= -3 && x.d <= -0.05) bad.push(who);
    }
    const top = (m, score, say) => [...m].filter(([, v]) => score(v) >= 10).sort((a, b) => score(b[1]) - score(a[1])).slice(0, 3).map(([k, v]) => say(k, v));
    cards[row === "(fat only)" ? "" : row] = {
      t: r.t,
      n: s.n,
      share: s.n / r.alive,
      climates: s.climates,
      levels: s.levels,
      diet: s.diet,
      surv: s.surv,
      births: s.births,
      moved: s.moved,
      bites: top(bites, (v) => v[0], (k, v) => `${k === row ? "its own kind" : k || "husks"} ${v[0]}\xD7 (${v[1]} killed)`),
      writes: top(writes, (v) => v, (k, v) => `${v} glyphs into ${k === row ? "its own kind" : k || "husks"}`),
      good,
      bad,
      note: [notes[row], notes[`s${seed}|${row}`]].filter(Boolean).join("\n\n") || void 0
    };
  }
  writeFileSync(join(out, "species.json"), JSON.stringify({ from: f, t: r.t, rows: cards }));
  console.log(`${out}/species.json: ${Object.keys(cards).length} rows from ${f}`);
}
//# sourceMappingURL=cards.mjs.map
