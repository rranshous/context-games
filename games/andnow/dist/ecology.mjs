// src/ecology.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// src/sim/glyphs.ts
var GLYPHS = ".><^v_|#?@r[]0123456789:\\$o+-*/%!`='ysmfdeLSRTMFXGCBWDAKI~xn";
var CLASSIC_GLYPHS = GLYPHS.indexOf("I");
var CODE = {};
for (let i = 0; i < GLYPHS.length; i++) CODE[GLYPHS[i]] = i;
function glyphOf(code) {
  return GLYPHS[code] ?? ".";
}
var DX = [1, 0, -1, 0];
var DY = [0, 1, 0, -1];
var COST = { M: 2, G: 2, B: 4, W: 3 };
var T_NOTHING = 0;
var T_WALL = 1;
var T_ENEMY = 2;
var T_DEBRIS = 3;
var T_SIZE = 4;
var T_SPEED = 5;
var T_RESOURCE = 6;

// src/readsave.ts
import { closeSync, createReadStream, fstatSync, openSync, readSync } from "node:fs";
import { createGunzip } from "node:zlib";
async function readSave(path) {
  const fd = openSync(path, "r"), tail = Buffer.alloc(4);
  readSync(fd, tail, 0, 4, Math.max(0, fstatSync(fd).size - 4));
  closeSync(fd);
  let out2 = new Uint8Array(tail.readUInt32LE(0)), n = 0;
  for await (const c of createReadStream(path).pipe(createGunzip())) {
    if (n + c.length > out2.length) {
      const o = new Uint8Array(out2.length + 2 ** 32);
      o.set(out2.subarray(0, n));
      out2 = o;
    }
    out2.set(c, n);
    n += c.length;
  }
  return n === out2.length ? out2 : out2.subarray(0, n);
}

// src/sim/rng.ts
function makeRng(seed) {
  let a = seed >>> 0;
  const rng = () => {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  Object.defineProperty(rng, "state", { get: () => a, set: (v) => {
    a = v >>> 0;
  } });
  return rng;
}
function randInt(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}
function streamSeed(seed, t, key) {
  let h = fmix(seed ^ 2654435769);
  h = fmix(h + Math.imul(t >>> 0, 2246822507) >>> 0);
  h = fmix((h ^ Math.imul(key >>> 0, 3266489909) ^ Math.imul(key / 4294967296 | 0, 668265263)) >>> 0);
  return h;
}
function fmix(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  return (h ^ h >>> 16) >>> 0;
}

// src/sim/board.ts
var FLOOR = 0;
var WALL = 1;
var CLIMATES = ["Temperate", "Frozen", "Barren", "Scorched"];
var BOARD_W = 64;
var BOARD_H = 40;
function makeBoard(seed) {
  for (let k = 0; ; k++) {
    const b = makeRooms(seed, k);
    if (b) return b;
  }
}
function canvas(w2, h) {
  const terrain = new Uint8Array(w2 * h).fill(WALL);
  const carve = (r) => {
    for (const [mx, my] of [[false, false], [true, false], [false, true], [true, true]]) {
      for (let y = r.y; y < r.y + r.h; y++) {
        for (let x = r.x; x < r.x + r.w; x++) {
          const cx = mx ? w2 - 1 - x : x;
          const cy = my ? h - 1 - y : y;
          if (cx > 0 && cy > 0 && cx < w2 - 1 && cy < h - 1) terrain[cy * w2 + cx] = FLOOR;
        }
      }
    }
  };
  const spawns = [];
  const spawnAll = (x, y, kind) => {
    for (const [px, py] of [[x, y], [w2 - 1 - x, y], [x, h - 1 - y], [w2 - 1 - x, h - 1 - y]]) {
      if (!spawns.some((s) => s.x === px && s.y === py)) spawns.push({ x: px, y: py, kind });
    }
  };
  const mirrorRect = (r, mx, my) => ({
    x: mx ? w2 - r.x - r.w : r.x,
    y: my ? h - r.y - r.h : r.y,
    w: r.w,
    h: r.h
  });
  const startsFrom = (r) => [mirrorRect(r, false, false), mirrorRect(r, true, false), mirrorRect(r, true, true), mirrorRect(r, false, true)];
  return { terrain, carve, spawns, spawnAll, startsFrom };
}
var WIDTHS = [1, 1, 2, 2, 3, 4];
function split(rng, total, n, first, min) {
  if (n === 1) return [total];
  const a = randInt(rng, first, Math.max(first, total - min * (n - 1)));
  const rest = total - a;
  const parts = [a];
  let left = rest;
  for (let i = 1; i < n - 1; i++) {
    const p = randInt(rng, min, Math.max(min, left - min * (n - 1 - i)));
    parts.push(p);
    left -= p;
  }
  parts.push(left);
  return parts;
}
function widestExit(terrain, w2, r) {
  let widest = 0;
  const sides = [
    [r.x, r.y - 1, 1, 0, r.w],
    [r.x, r.y + r.h, 1, 0, r.w],
    [r.x - 1, r.y, 0, 1, r.h],
    [r.x + r.w, r.y, 0, 1, r.h]
  ];
  for (const [x0, y0, dx, dy, n] of sides) {
    let run = 0;
    for (let k = 0; k < n; k++) {
      run = terrain[(y0 + k * dy) * w2 + x0 + k * dx] === FLOOR ? run + 1 : 0;
      if (run > widest) widest = run;
    }
  }
  return widest;
}
function makeRooms(seed, attempt) {
  const w2 = BOARD_W, h = BOARD_H, hw = w2 / 2, hh = h / 2;
  const rng = makeRng(seed * 7919 + attempt * 104729 ^ 5369127);
  const { terrain, carve, spawns, spawnAll, startsFrom } = canvas(w2, h);
  const qcols = randInt(rng, 2, 3), qrows = randInt(rng, 1, 2);
  const colW = split(rng, hw - 1, qcols, 18, 7);
  const rowH = split(rng, hh - 1, qrows, 10, 6);
  const rooms = [];
  let y0 = 1;
  for (let r = 0; r < qrows; r++) {
    rooms.push([]);
    let x0 = 1;
    for (let c = 0; c < qcols; c++) {
      const cw = colW[c], ch = rowH[r];
      const start2 = r === 0 && c === 0;
      const rw = start2 ? randInt(rng, 16, Math.max(16, cw - 2)) : randInt(rng, Math.max(4, Math.floor(cw * 0.4)), Math.max(4, cw - 3));
      const rh = start2 ? randInt(rng, Math.min(8, ch - 2), ch - 2) : randInt(rng, Math.max(3, Math.floor(ch * 0.4)), Math.max(3, ch - 3));
      const room = { x: x0 + randInt(rng, 0, cw - rw - 1) + (start2 ? 1 : 0), y: y0 + randInt(rng, 0, ch - rh - 1) + (start2 ? 1 : 0), w: rw, h: rh };
      if (start2) {
        room.x = Math.min(room.x, x0 + cw - rw - 1);
        room.y = Math.min(room.y, y0 + ch - rh - 1);
      }
      if (c === qcols - 1 && rng() < 0.25 && !start2) room.w = hw - room.x;
      if (r === qrows - 1 && rng() < 0.25 && !start2) room.h = hh - room.y;
      rooms[r].push(room);
      carve(room);
      x0 += cw;
    }
    y0 += rowH[r];
  }
  const center = (a) => ({ x: a.x + Math.floor(a.w / 2), y: a.y + Math.floor(a.h / 2) });
  const corridor = (a, b, cw) => {
    const ylo = Math.max(a.y, b.y), yhi = Math.min(a.y + a.h, b.y + b.h) - cw;
    const xlo = Math.max(a.x, b.x), xhi = Math.min(a.x + a.w, b.x + b.w) - cw;
    if (yhi >= ylo && (b.x >= a.x + a.w || a.x >= b.x + b.w)) {
      const y = randInt(rng, ylo, yhi);
      const [l, r] = a.x < b.x ? [a, b] : [b, a];
      carve({ x: l.x + l.w, y, w: r.x - (l.x + l.w), h: cw });
    } else if (xhi >= xlo && (b.y >= a.y + a.h || a.y >= b.y + b.h)) {
      const x = randInt(rng, xlo, xhi);
      const [t, u] = a.y < b.y ? [a, b] : [b, a];
      carve({ x, y: t.y + t.h, w: cw, h: u.y - (t.y + t.h) });
    } else {
      const pa = center(a), pb = center(b);
      carve({ x: Math.min(pa.x, pb.x), y: pa.y, w: Math.abs(pa.x - pb.x) + cw, h: cw });
      carve({ x: pb.x, y: Math.min(pa.y, pb.y), w: cw, h: Math.abs(pa.y - pb.y) + cw });
    }
  };
  const key = (r, c) => r * 10 + c;
  const seen = /* @__PURE__ */ new Set([key(0, 0)]);
  const stack = [[0, 0]];
  const edges = /* @__PURE__ */ new Set();
  const startExits = [];
  const link2 = (r1, c1, r2, c2) => {
    const id = [key(r1, c1), key(r2, c2)].sort().join("-");
    if (edges.has(id)) return;
    edges.add(id);
    let cw = WIDTHS[Math.floor(rng() * WIDTHS.length)];
    if (r1 === 0 && c1 === 0 || r2 === 0 && c2 === 0) {
      cw = Math.min(cw, 2);
      startExits.push(cw);
    }
    corridor(rooms[r1][c1], rooms[r2][c2], cw);
  };
  while (stack.length) {
    const [r, c] = stack[stack.length - 1];
    const next = [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]].filter(([a2, b2]) => a2 >= 0 && b2 >= 0 && a2 < qrows && b2 < qcols && !seen.has(key(a2, b2)));
    if (!next.length) {
      stack.pop();
      continue;
    }
    const [a, b] = next[Math.floor(rng() * next.length)];
    seen.add(key(a, b));
    link2(r, c, a, b);
    stack.push([a, b]);
  }
  for (let r = 0; r < qrows; r++) {
    for (let c = 0; c < qcols; c++) {
      if (c + 1 < qcols && rng() < 0.4) link2(r, c, r, c + 1);
      if (r + 1 < qrows && rng() < 0.4) link2(r, c, r + 1, c);
    }
  }
  if (!startExits.some((cw) => cw >= 2)) {
    const [r, c] = qcols > 1 ? [0, 1] : [1, 0];
    corridor(rooms[0][0], rooms[r][c], 2);
  }
  const crossRight = rooms.map((row) => row[qcols - 1]);
  const crossDown = rooms[qrows - 1];
  const cross = (list2, horizontal) => {
    let any = list2.some((a) => horizontal ? a.x + a.w >= hw : a.y + a.h >= hh);
    list2.forEach((a, i) => {
      const touches = horizontal ? a.x + a.w >= hw : a.y + a.h >= hh;
      if (touches || any && rng() < 0.5 && i !== list2.length - 1) return;
      const cw = a === rooms[0][0] ? Math.min(2, WIDTHS[Math.floor(rng() * WIDTHS.length)]) : WIDTHS[Math.floor(rng() * WIDTHS.length)];
      if (horizontal) carve({ x: a.x + a.w, y: randInt(rng, a.y, a.y + a.h - Math.min(cw, a.h)), w: hw - (a.x + a.w), h: cw });
      else carve({ x: randInt(rng, a.x, a.x + a.w - Math.min(cw, a.w)), y: a.y + a.h, w: cw, h: hh - (a.y + a.h) });
      any = true;
    });
  };
  cross(crossRight, true);
  cross(crossDown, false);
  const others = rooms.flat().filter((r) => r !== rooms[0][0]);
  const inside = (a) => ({ x: a.x + randInt(rng, 1, Math.max(1, a.w - 2)), y: a.y + randInt(rng, 1, Math.max(1, a.h - 2)) });
  for (let k = 0; k < 2; k++) {
    const p = inside(others[Math.floor(rng() * others.length)]);
    spawnAll(Math.min(p.x, hw - 1), Math.min(p.y, hh - 1), 1);
  }
  {
    const p = inside(others[Math.floor(rng() * others.length)]);
    spawnAll(Math.min(p.x, hw - 1), Math.min(p.y, hh - 1), 2);
  }
  const starts = startsFrom(rooms[0][0]);
  if (widestExit(terrain, w2, starts[0]) > 2) return null;
  const reach = new Uint8Array(w2 * h);
  const s0 = starts[0];
  const q = [(s0.y + 1) * w2 + s0.x + 1];
  reach[q[0]] = 1;
  while (q.length) {
    const i = q.pop();
    for (const n of [i - 1, i + 1, i - w2, i + w2]) {
      if (n >= 0 && n < w2 * h && !reach[n] && terrain[n] === FLOOR) {
        reach[n] = 1;
        q.push(n);
      }
    }
  }
  for (const s of starts) if (!reach[(s.y + 1) * w2 + s.x + 1]) return null;
  for (const sp2 of spawns) if (!reach[sp2.y * w2 + sp2.x]) return null;
  for (let i = 0; i < w2 * h; i++) if (terrain[i] === FLOOR && !reach[i]) terrain[i] = WALL;
  const listed = /* @__PURE__ */ new Set();
  const allRooms = rooms.flat().flatMap((r) => {
    const hall = { x: r.x, y: r.y, w: r.x + r.w === hw ? 2 * r.w : r.w, h: r.y + r.h === hh ? 2 * r.h : r.h };
    return startsFrom(hall).filter((m) => {
      const k = `${m.x},${m.y},${m.w},${m.h}`;
      return !listed.has(k) && !!listed.add(k);
    });
  });
  return { w: w2, h, terrain, spawns, starts, rooms: allRooms };
}
function makePlate(seed, size, bands, foodSpacing) {
  const w2 = size, h = size, c = (size - 1) / 2, R2 = size / 2 - 1;
  const rng = makeRng(seed ^ 2654435769);
  const terrain = new Uint8Array(w2 * h).fill(WALL);
  const toxin = new Uint8Array(w2 * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w2; x++) {
      const r = Math.hypot(x - c, y - c);
      if (r > R2) continue;
      terrain[y * w2 + x] = FLOOR;
      toxin[y * w2 + x] = Math.max(0, Math.min(bands - 1, Math.floor(r / R2 * (bands + 1)) - 1));
    }
  }
  const spawns = [];
  for (let y = 1; y < h - 1; y += foodSpacing) {
    for (let x = 1; x < w2 - 1; x += foodSpacing) {
      const px = x + randInt(rng, 0, foodSpacing - 1), py = y + randInt(rng, 0, foodSpacing - 1);
      if (px < w2 && py < h && terrain[py * w2 + px] === FLOOR) spawns.push({ x: px, y: py, kind: rng() < 0.2 ? 2 : 1 });
    }
  }
  const s = Math.floor(2 * R2 / (bands + 1));
  const start2 = { x: Math.round(c - s / Math.SQRT2), y: Math.round(c - s / Math.SQRT2), w: Math.floor(s * Math.SQRT2), h: Math.floor(s * Math.SQRT2) };
  return { w: w2, h, terrain, spawns, starts: [start2], rooms: [], toxin };
}
function makeIsland(seed, w2, bands, foodSpacing, shallows = 0.4, calm = 0.25, depth = 0.75) {
  const h = Math.round(w2 * depth);
  const rng = makeRng(seed ^ 5369127);
  const terrain = new Uint8Array(w2 * h).fill(WALL);
  const S = 14;
  const bedMax = h - 2, hill = Math.round((bedMax - S) * 0.12);
  const ph = [rng() * 6.28, rng() * 6.28, rng() * 6.28];
  const bed = (x) => bedMax - Math.round(hill * (0.5 + 0.25 * Math.sin(x / w2 * 6.28 * 1.3 + ph[0]) + 0.17 * Math.sin(x / w2 * 6.28 * 3.7 + ph[1]) + 0.08 * Math.sin(x / w2 * 6.28 * 9.1 + ph[2])));
  for (let x = 1; x < w2 - 1; x++) for (let y = S; y <= bed(x); y++) terrain[y * w2 + x] = FLOOR;
  const depthOf = (y) => (y - S) / (bedMax - S);
  const sharkLine = S + Math.round(shallows * (bedMax - S));
  const bayW = Math.max(18, Math.round(w2 * 0.06)), reefX = bayW + 1;
  const G = 4, gw = Math.ceil(w2 / G), gh = Math.ceil(h / G);
  let cg = new Uint8Array(gw * gh);
  const ok = (gx, gy) => gy * G >= sharkLine + 4 && gx * G > reefX + 2 && gx < gw - 1;
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) if (ok(gx, gy) && rng() < 0.37 + 0.13 * depthOf(gy * G)) cg[gy * gw + gx] = 1;
  for (let pass = 0; pass < 4; pass++) {
    const next = cg.slice();
    for (let gy = 1; gy < gh - 1; gy++) for (let gx = 1; gx < gw - 1; gx++) {
      if (!ok(gx, gy)) continue;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && cg[(gy + dy) * gw + gx + dx]) n++;
      next[gy * gw + gx] = n >= 5 ? 1 : n <= 3 ? 0 : cg[gy * gw + gx];
    }
    cg = next;
  }
  const rock = new Uint8Array(w2 * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w2; x++) if (cg[(y / G | 0) * gw + (x / G | 0)] && terrain[y * w2 + x] === FLOOR) rock[y * w2 + x] = 1;
  for (let i = 0; i < w2 * h; i++) if (rock[i]) terrain[i] = WALL;
  const nIsl = Math.max(3, Math.round(w2 / 100) | 1);
  const isl = Array.from({ length: nIsl }, (_, k) => {
    const f = (k + 0.5) / nIsl, mid = k === (nIsl - 1) / 2;
    return { cx: Math.round(w2 * f), hw: Math.round(w2 * (mid ? 0.08 : 0.045)) };
  });
  const land = new Uint8Array(w2 * h);
  for (const { cx, hw } of isl) {
    for (let x = cx - hw; x <= cx + hw; x++) {
      const k = (x - cx) / hw, top3 = S - Math.round((S - 2) * Math.min(1, 1.8 * (1 - k * k)));
      for (let y = top3; y < S; y++) {
        terrain[y * w2 + x] = FLOOR;
        land[y * w2 + x] = 1;
      }
    }
  }
  const seen = new Uint8Array(w2 * h), q = [];
  for (let x = 1; x < w2 - 1; x++) if (terrain[S * w2 + x] === FLOOR) {
    seen[S * w2 + x] = 1;
    q.push(S * w2 + x);
  }
  for (let k = 0; k < q.length; k++) {
    const i = q[k];
    for (const n of [i - 1, i + 1, i - w2, i + w2]) if (n >= 0 && n < w2 * h && !seen[n] && terrain[n] === FLOOR) {
      seen[n] = 1;
      q.push(n);
    }
  }
  for (let i = 0; i < w2 * h; i++) if (terrain[i] === FLOOR && !seen[i]) terrain[i] = WALL;
  const landP = new Uint8Array(w2 * h), seaP = new Uint8Array(w2 * h);
  const level = (d) => d < calm ? 0 : Math.min(bands - 1, 1 + Math.floor((d - calm) / (1 - calm) * (bands - 1)));
  for (let y = S; y < h; y++) for (let x = 0; x < w2; x++) {
    const i = y * w2 + x;
    if (terrain[i] === FLOOR) landP[i] = level(depthOf(y));
  }
  const spawns = [];
  const has = /* @__PURE__ */ new Set();
  const add = (x, y) => {
    const i = y * w2 + x;
    if (terrain[i] !== FLOOR || land[i] || has.has(i) || x === reefX) return;
    has.add(i);
    spawns.push({ x, y, kind: 1 });
  };
  for (let y = S; y < h - 1; y += foodSpacing) {
    for (let x = 1; x < w2 - 1; x += foodSpacing) {
      const px = x + randInt(rng, 0, foodSpacing - 1), py = y + randInt(rng, 0, foodSpacing - 1);
      if (px >= w2 || py >= h) continue;
      if (rng() < 0.25 + 0.75 * depthOf(py)) add(px, py);
    }
  }
  for (let y = sharkLine; y < h - 1; y++) for (let x = 2; x < w2 - 2; x += 3) {
    if (terrain[y * w2 + x] === FLOOR && terrain[(y + 1) * w2 + x] !== FLOOR && rng() < 0.5) add(x, y);
  }
  const home = isl[nIsl - 1 >> 1], top2 = S - 4;
  const homeRect = { x: home.cx - 7, y: top2, w: 14, h: 4 };
  const reef = [];
  for (let y = sharkLine; y < h; y++) {
    const i = y * w2 + reefX;
    if (terrain[i] === FLOOR) {
      terrain[i] = WALL;
      reef.push(i);
    }
  }
  const bayRect = { x: 1, y: sharkLine, w: bayW, h: bedMax - sharkLine };
  return { w: w2, h, terrain, spawns, starts: [homeRect, bayRect], rooms: [], toxin: landP, toxinBy: [landP, seaP], startRealm: [0, 1], surface: S, land, sharkLine, reef, calmLine: S + Math.round(calm * (bedMax - S)) };
}
function makeRing(seed, width, h, foodSpacing, o) {
  const w2 = Math.max(256, Math.ceil(width / 64) * 64), Q = w2 / 4;
  const rng = makeRng(seed ^ 29289);
  const terrain = new Uint8Array(w2 * h);
  for (let x = 0; x < w2; x++) {
    terrain[x] = WALL;
    terrain[(h - 1) * w2 + x] = WALL;
  }
  const base2 = Math.round(h * 0.05), hill = Math.round(h * 0.1), ph = [rng(), rng(), rng()].map((v) => v * 2 * Math.PI);
  const T = 2 * Math.PI / w2;
  const ground = new Int16Array(w2);
  for (let x = 0; x < w2; x++) {
    const v = 0.5 + 0.3 * Math.sin(2 * T * x + ph[0]) + 0.15 * Math.sin(5 * T * x + ph[1]) + 0.05 * Math.sin(13 * T * x + ph[2]);
    ground[x] = h - 1 - base2 - Math.round(hill * v);
    for (let y = ground[x]; y < h - 1; y++) terrain[y * w2 + x] = WALL;
  }
  const top2 = Math.max(1, h - 1 - base2 - hill - Math.round(h * 0.18)), bottom = h - 1 - base2;
  const gx = 8, gy = 3, gw = w2 / gx, gh = Math.ceil((bottom - top2) / gy);
  let g = new Uint8Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) g[j * gw + i] = rng() < 0.42 - 0.1 * (1 - j / gh) ? 1 : 0;
  for (let pass = 0; pass < 4; pass++) {
    const next = g.slice();
    for (let j = 1; j < gh - 1; j++) for (let i = 0; i < gw; i++) {
      let c = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if ((di || dj) && g[(j + dj) * gw + (i + di + gw) % gw]) c++;
      next[j * gw + i] = c >= 5 ? 1 : c <= 3 ? 0 : g[j * gw + i];
    }
    g = next;
  }
  for (let y = top2; y < bottom; y++) {
    const j = Math.floor((y - top2) / gy);
    for (let x = 0; x < w2; x++) if (g[j * gw + Math.floor(x / gx)]) terrain[y * w2 + x] = WALL;
  }
  const seen = new Uint8Array(w2 * h), q = [];
  for (let x = 0; x < w2; x++) {
    const i = w2 + x;
    if (terrain[i] === FLOOR) {
      seen[i] = 1;
      q.push(i);
    }
  }
  for (let k = 0; k < q.length; k++) {
    const i = q[k], x = i % w2;
    for (const nb of [x ? i - 1 : i - 1 + w2, x < w2 - 1 ? i + 1 : i + 1 - w2, i - w2, i + w2]) if (nb >= 0 && nb < w2 * h && !seen[nb] && terrain[nb] === FLOOR) {
      seen[nb] = 1;
      q.push(nb);
    }
  }
  for (let i = 0; i < w2 * h; i++) if (terrain[i] === FLOOR && !seen[i]) terrain[i] = WALL;
  for (let x = 0; x < w2; x++) {
    let y = h - 1;
    while (y > 0 && terrain[(y - 1) * w2 + x] !== FLOOR) y--;
    ground[x] = y;
  }
  const levels = Math.max(1, o.levels), alt = new Int8Array(h);
  for (let y = 0; y < h; y++) alt[y] = Math.min(levels - 1, Math.floor((h - 1 - y) * levels / h));
  const E = Math.max(2, Math.min(o.edge, Q / 2));
  const ramp = (x, a, b) => {
    let best = 0;
    for (const s of [x - w2, x, x + w2]) best = Math.max(best, Math.min(1, Math.max(0, (s - (a - E / 2)) / E), Math.max(0, (b + E / 2 - s) / E)));
    return best;
  };
  const level = (p, top3) => Math.min(top3, Math.floor(p * (top3 + 1)));
  const cold = new Int8Array(w2), heat = new Int8Array(w2), barren = new Float32Array(w2), run = new Int32Array(w2);
  for (let x = 0; x < w2; x++) {
    cold[x] = level(ramp(x + 0.5, Q, 2 * Q), o.cold);
    barren[x] = ramp(x + 0.5, 2 * Q, 3 * Q);
    heat[x] = level(ramp(x + 0.5, 3 * Q, w2), o.heat);
    run[x] = x && cold[x] === cold[x - 1] && heat[x] === heat[x - 1] ? run[x - 1] : x;
  }
  const mp = Array.from({ length: 3 }, () => rng() * 2 * Math.PI);
  const meadow = (x) => Math.max(0.08, Math.min(1, 0.5 + 0.45 * (Math.sin(3 * T * x + mp[0]) + 0.6 * Math.sin(7 * T * x + mp[1]) + 0.3 * Math.sin(17 * T * x + mp[2]))));
  const spawns = [], ranks = [];
  for (let y = 1; y < h - 1; y += foodSpacing) {
    for (let x = 0; x < w2; x += foodSpacing) {
      const px = x + randInt(rng, 0, foodSpacing - 1), py = y + randInt(rng, 0, foodSpacing - 1);
      if (py >= h - 1 || px >= w2) continue;
      const i = py * w2 + px;
      if (terrain[i] !== FLOOR) continue;
      const ledge = terrain[i + w2] !== FLOOR ? 2 : 1, air = alt[py] > 0 ? 0.5 : 1;
      if (rng() < 0.3 * meadow(px) * ledge * air) {
        spawns.push({ x: px, y: py, kind: 1 });
        ranks.push(rng());
      }
    }
  }
  const sw = Math.min(300, Q - E), sx = Math.round(Q / 2 - sw / 2);
  let g0 = h;
  for (let x = sx; x < sx + sw; x++) g0 = Math.min(g0, ground[x]);
  const start2 = { x: sx, y: Math.max(1, g0 - 50), w: sw, h: Math.min(48, g0 - 2) };
  return {
    w: w2,
    h,
    terrain,
    spawns,
    starts: [start2],
    rooms: [],
    wrap: true,
    ring: { cold, heat, barren, run, alt, rank: Float32Array.from(ranks), ground, edge: E }
  };
}

// src/sim/paged.ts
var KINDS = { Uint8Array, Uint16Array, Int32Array, Float32Array };
var ROUND = { Uint8Array: new Uint8Array(1), Uint16Array: new Uint16Array(1), Int32Array: new Int32Array(1), Float32Array: new Float32Array(1) };
var Paged = class _Paged {
  // (isZero's cache: undefined after a write that may change it)
  /** `bits`: log2 of a page's entries (smaller pages for values scattered thinly). */
  constructor(kind = "Uint8Array", length = 0, fill = 0, bits = 12) {
    this.kind = kind;
    this.length = length;
    this.bits = bits;
    this.P = 1 << bits;
    fill = this.round(fill);
    for (let k = 0; k < Math.ceil(length / this.P); k++) this.pages.push(fill);
  }
  pages = [];
  P;
  zero;
  get byteLength() {
    return this.length * KINDS[this.kind].BYTES_PER_ELEMENT;
  }
  /** v as the array would hold it. */
  round(v) {
    const r = ROUND[this.kind];
    r[0] = v;
    return r[0];
  }
  get(n) {
    if (!(n >= 0 && n < this.length)) return void 0;
    const p = this.pages[n >>> this.bits];
    return typeof p === "number" ? p : p[n & this.P - 1];
  }
  set(n, v) {
    if (!(n >= 0 && n < this.length)) return;
    v = this.round(v);
    if (v !== 0 || this.zero === false) this.zero = void 0;
    const k = n >>> this.bits, P = this.P;
    let p = this.pages[k];
    if (typeof p === "number") {
      if (p === v) return;
      p = this.pages[k] = new KINDS[this.kind](P).fill(p);
    } else if (p[n & P - 1] === v) return;
    p[n & P - 1] = v;
    if ((k + 1) * P <= this.length) {
      for (let j = 0; j < P; j++) if (p[j] !== v) return;
      this.pages[k] = v;
    }
  }
  /** Every entry 0. */
  isZero() {
    if (this.zero === void 0) {
      this.zero = true;
      for (let k = 0; k < this.pages.length && this.zero; k++) {
        const p = this.pages[k];
        if (typeof p === "number") {
          if (p !== 0) this.zero = false;
        } else {
          const n = Math.min(this.P, this.length - k * this.P);
          for (let j = 0; j < n; j++) if (p[j] !== 0) {
            this.zero = false;
            break;
          }
        }
      }
    }
    return this.zero;
  }
  /** The same values in a kind and length of its own (longer: the new tail is 0s). */
  recast(kind, length) {
    const out2 = new _Paged(kind, length, 0, this.bits);
    for (let k = 0; k < this.pages.length; k++) {
      const p = this.pages[k];
      out2.pages[k] = typeof p === "number" ? p : kind === this.kind ? p : KINDS[kind].from(p);
    }
    out2.fold(this.pages.length - 1);
    return out2;
  }
  /** A copy `length` long, these values starting at `at`, `fill` elsewhere (a grid growing rows). */
  grown(length, at, fill) {
    const out2 = new _Paged(this.kind, length, fill, this.bits), P = this.P;
    for (let k = 0; k < this.pages.length; k++) {
      const p = this.pages[k], n = Math.min(P, this.length - k * P), base2 = at + k * P;
      if (typeof p === "number") {
        if (p !== out2.round(fill)) for (let j = 0; j < n; j++) out2.set(base2 + j, p);
      } else for (let j = 0; j < n; j++) out2.set(base2 + j, p[j]);
    }
    return out2;
  }
  fold(k) {
    const p = this.pages[k];
    if (k < 0 || typeof p === "number" || (k + 1) * this.P > this.length) return;
    for (let j = 1; j < p.length; j++) if (p[j] !== p[0]) return;
    this.pages[k] = p[0];
  }
  static from(a, bits = 12) {
    const out2 = new _Paged(a.constructor.name, a.length, 0, bits), P = out2.P;
    for (let k = 0; k < out2.pages.length; k++) {
      const s = a.subarray(k * P, (k + 1) * P), v = s[0];
      let same2 = s.length === P;
      for (let j = 1; same2 && j < s.length; j++) same2 = s[j] === v;
      if (same2) out2.pages[k] = v;
      else {
        const p = new KINDS[out2.kind](P);
        p.set(s);
        out2.pages[k] = p;
      }
    }
    return out2;
  }
  /** The array's bytes, a piece at a time (what saving the plain array would write). */
  *bytes() {
    const C = KINDS[this.kind], B = C.BYTES_PER_ELEMENT, P = this.P;
    const R2 = Math.max(1, (1 << 20) / (P * B));
    let run, rv = 0;
    for (let k = 0; k < this.pages.length; ) {
      const p = this.pages[k];
      if (typeof p === "number") {
        let m = 1;
        while (m < R2 && k + m < this.pages.length && this.pages[k + m] === p) m++;
        if (!run || rv !== p) {
          run = new Uint8Array(new C(R2 * P).fill(p).buffer);
          rv = p;
        }
        const n = Math.min(m * P, this.length - k * P);
        yield run.subarray(0, n * B);
        k += m;
      } else {
        yield new Uint8Array(p.buffer, p.byteOffset, Math.min(P, this.length - k * P) * B);
        k++;
      }
    }
  }
};

// src/sim/world.ts
var NONE = -1;
var ZONES = 64;
var CELLS = Symbol("cells");
var K = CODE["K"];
var INSUL = CODE["I"];
var FLIP = CODE["~"];
var DOUBLE = CODE["x"];
var MASK = CODE["n"];
var FAT = CODE["."];
var MOVE = CODE["M"];
var BITE = CODE["B"];
var COLLECT = CODE["C"];
var NO_SLOT = -3;
var Cells = class {
  constructor(items = []) {
    this.items = items;
  }
  /** The same cells in board order (cellsOf's cache), or null once they change. */
  sorted = null;
  /**
   * The Ring: the body's `traits` still describe these cells. Cleared when a cell joins or
   * leaves, or a code in one changes (a whole-body shift keeps it: the same body one step
   * over), so upkeep recomputes traits only for bodies that changed. Not saved: a loaded
   * world recomputes everyone once.
   */
  fresh = false;
  /** The Ring: Σ burn factor of its codes (upkeep's, before the need's 2^n), NaN unknown. Valid while fresh (freshTraits resets it). */
  burnSum = NaN;
  /**
   * What follows from the body's shape alone, so it holds wherever the body is: kept while
   * `sorted` is the same array (a shift moves it in place), made as needed (see shape).
   * - edges: per direction, the places in `sorted` whose next cell that way isn't the body's
   *   (the edge that leads, or, the other way, trails);
   * - next: advance's answer, the place in `sorted` the IP goes to from place k heading dir
   *   (at 4k + dir; −1 none, −2 not known yet);
   * - dx0, dx1: the leftmost and rightmost column, from the first cell's (NaN not known yet).
   */
  shapeOf = null;
  edges = [void 0, void 0, void 0, void 0];
  next = null;
  dx0 = NaN;
  dx1 = NaN;
  /** The body's slot in `owner` (see Slots) while it has cells, NO_SLOT without. Not saved: set on load (slotOwners). */
  slot = NO_SLOT;
  get size() {
    return this.items.length;
  }
  add(i) {
    this.items.push(i);
    this.sorted = null;
    this.fresh = false;
    return this;
  }
  delete(i) {
    const k = this.items.indexOf(i);
    if (k < 0) return false;
    this.items.splice(k, 1);
    this.sorted = null;
    this.fresh = false;
    return true;
  }
  clear() {
    this.items.length = 0;
    this.sorted = null;
    this.fresh = false;
  }
  [Symbol.iterator]() {
    return this.items[Symbol.iterator]();
  }
};
var SCRATCH = Symbol("scratch");
var Scratch = class {
  off = 0;
  offT = -1;
  // (the Ring's season offset, and the tick it's for)
  spawnAt = null;
  // (cell → its plant spot)
  // Food (a resource or a dead cell) per 8×8 block, so COLLECT can see there's none near
  // without reading the board. Kept by setOwner and setResource while the grids are these.
  food = null;
  foodOwner = void 0;
  foodRes = void 0;
  foodW = 0;
  // What's on each cell, a byte (1 a body or dead cell, 8 a dead cell, 2 a resource, 4 not floor; 0 free), so
  // the hot loops read one byte, not the owner, resource and terrain grids. Kept by setOwner,
  // setResource and shifts while the grids are these.
  busy = null;
  busyOwner = void 0;
  busyRes = void 0;
  busyTer = void 0;
  busyVer = -1;
};
var SLOTS = Symbol("slots");
var Slots = class {
  ids = [];
  // slot → body id
  count = [];
  // slot → its cells on the board
  free = [];
  /** A new slot for body id (no cells yet). */
  take(id) {
    const s = this.free.length ? this.free.pop() : this.ids.length;
    this.ids[s] = id;
    this.count[s] = 0;
    return s;
  }
};
var newCells = (id) => id === DEBRIS ? /* @__PURE__ */ new Set() : new Cells();
var DEBRIS = -2;
var OP_COST = Array.from(GLYPHS, (g) => COST[g] ?? 1);
var OP_ACTS = Uint8Array.from(GLYPHS, (g) => +"MFXGCBWDA".includes(g));
var RIPE_BITS = 6;
var SHIFT_CODES = new Uint8Array(1024);
var SCAN_KEYS = new Float64Array(64 * 64);
var SORT_SCRATCH = new Int32Array(1024);
var SHED_AT = new Int32Array(1024);
var REACH_SEEN = new Uint8Array(1024);
var REACH_QUEUE = new Int32Array(1024);
var NO_CELLS = [];
var RING_DOOMED = [];
function placeIn(a, c) {
  let lo = 0, hi = a.length - 1;
  while (lo <= hi) {
    const m = lo + hi >> 1, v = a[m];
    if (v === c) return m;
    if (v < c) lo = m + 1;
    else hi = m - 1;
  }
  return -1;
}
function boardOrder(items) {
  const out2 = items.slice(), n = out2.length;
  if (n <= 48) {
    for (let k = 1; k < n; k++) {
      const v = out2[k];
      let j = k - 1;
      while (j >= 0 && out2[j] > v) {
        out2[j + 1] = out2[j];
        j--;
      }
      out2[j + 1] = v;
    }
    return out2;
  }
  if (SORT_SCRATCH.length < n) SORT_SCRATCH = new Int32Array(2 * n);
  const a = SORT_SCRATCH;
  for (let k = 0; k < n; k++) a[k] = out2[k];
  a.subarray(0, n).sort();
  for (let k = 0; k < n; k++) out2[k] = a[k];
  return out2;
}
var CONFIG = {
  sight: 14,
  // LoS range from each cell (Chebyshev)
  bombRange: 6,
  // BOMB reach from the cell that sees the target
  writeRange: 2,
  // WRITE reach into foreign cells, from the cell that sees the target
  killPay: 0.25,
  // duels: a kill's corpse holds this fraction of the victim's max size on top of its debris
  creditWindow: 500,
  // a death within this many ticks of being bitten or written into is a kill: its corpse is rich (see die)
  stackMax: 64,
  sizeCap: 64,
  startSize: 40,
  // every warrior starts with this max size (the most cells its body may have)
  startCells: 30,
  // a warrior file holds at most this many cells: the rest of max size is room to GROW
  sizeDecay: 4e-3,
  // per tick at the starting max size; scales with √(max size / startSize), so
  // 40→8 takes ~11000 ticks and 8→starved another ~6000 (~17000 from 40)
  divideMin: 16,
  // DIVIDE needs at least this max size (and 2× its cells)
  sizePickup: 4,
  debrisPickup: 0.5,
  speedStart: 2,
  speedFloor: 1,
  speedCap: 8,
  speedDecay: 1e-3,
  // per tick
  speedPickup: 1,
  spawnInterval: 120,
  // ticks between respawns at an empty spot
  tickCap: 5e3,
  copyError: 0.02,
  // DIVIDE: chance each copied cell becomes a random glyph
  maxWarriors: 64,
  // DIVIDE fails while this many warriors are alive
  reaperCap: 0,
  // petri dish: with this many alive, a birth kills the oldest living warrior (0 = off)
  lifespan: 0,
  // petri dish: typical lifespan in ticks; each warrior's is 50–150% of it (0 = off)
  endless: false,
  // petri dish: don't end when one lineage is left (only the tick cap ends it)
  plate: 0,
  // petri dish: board is a round plate this many cells across (0 = rooms board)
  plateBands: 5,
  // plate: toxin levels, clean middle (0) to rim (bands-1)
  plateFood: 5,
  // plate: about one food spot per this many cells squared
  toxinRate: 1e-3,
  // plate: each tick, a cell one toxin level above my armor (K count) dies with this chance…
  toxinStep: 10,
  // …and each further level multiplies it by this (MEGA-plate bands were 10× steps)
  foodRipen: 0,
  // petri dish: an uneaten size pickup grows by one pickup's worth every this many ticks (0 = off)…
  foodRipeMax: 5,
  // …up to this many pickups' worth
  copyInsert: 0,
  // DIVIDE: chance the child gains a fat cell (.) stuck to its body
  copyDelete: 0,
  // DIVIDE: chance the child loses one cell (never its IP cell; stays connected)
  island: false,
  // island survival: side view, islanders vs sea creatures (board width = plate)
  ring: false,
  // The Ring: a world `plate` columns around that wraps in x, climates in bands that turn with the seasons (see docs/ring.md)
  tall: 1536,
  // ring: rows
  levels: 5,
  // ring: altitude levels (equal bands of rows, bottom up); each adds 1 to the insulation need
  cold: 4,
  // ring: Frozen's insulation need (its interior; graded across its edges)
  heat: 4,
  // ring: Scorched's armor need
  edge: 300,
  // ring: graded edge between climates, in columns (at most a quarter of a climate)
  season: 0,
  // ring: ticks for the climate pattern to turn one column (0: still; the default is tides alone)
  tide: 300,
  // ring: tides, the climate pattern sways this many columns each way (0: none; adds to the season's turn)…
  tidePeriod: 2e5,
  // …and back again every this many ticks
  graze: 0.7,
  // ring: eating a plant multiplies its spot's fertility by this…
  recover: 2e4,
  // …and it recovers toward 1 with this time constant (ticks)
  fertMin: 0.05,
  // ring: a spot's least fertility (a plant regrows every spawnInterval / fertility ticks)
  barrenSpots: 0.1,
  // ring: share of plant spots that grow in Barren's interior…
  barrenCap: 0.3,
  // …and their fertility cap there
  crowd: 24,
  // ring: DIVIDE fails where the parent's tile already holds this many bodies (0 = no limit)
  stomach: 4,
  // ring: each cell adds this much to a body's largest max size (its store)…
  fatStore: 16,
  // …and each fat cell this much: fat is where a body keeps food (and starving sheds it first)
  ringStarve: 1500,
  // ring: ticks a full body of plain cells lasts unfed where nothing is needed (each cell burns stomach / this a tick)
  shellBurn: 1,
  // ring: armor (K) and insulation (I) cells burn this many times a plain cell…
  fatBurn: 0.5,
  // …and fat this many; every cell burns 2^need times more (need: its cell's insulation need + armor need)
  tile: 64,
  // ring: food regrows only in tiles near life (the world's upkeep goes where the action is)
  starve: 600,
  // island: ticks an unfed seal with max size 20 lasts (about a tenth of a lifetime)
  sharkStarve: 6e3,
  // island: the same for a shark (10× a seal's, as is its lifespan: about 10 meals a life for both)
  sharkLife: 10,
  // island: a sea creature's lifespan is this many times CONFIG.lifespan
  paceMass: 11,
  // island: pace = (1 + M cells) / (1 + mass / this); the seal founder's mass is 11
  paceSpeed: 2,
  // island: instructions per tick at pace 1
  armorBites: 3,
  // island: bites an armor (K) cell takes before it breaks
  sharkCap: 128,
  // island: a sea creature's largest max size
  kelpFeed: 8,
  // island: max size a seal gains from a kelp (times its ripeness), a real meal
  depth: 0.75,
  // island: the sea is this many times as deep as it is wide
  calm: 0.25,
  // island: top share of the water with no pressure (seals overlap sharks below `shallows`)
  shallows: 0.4,
  // island: sea creatures can't swim into this top share of the water (blocked, never hurt)
  sharkArrive: 6e4,
  // island: the reef channel opens and the sea founders arrive at this tick (0 = at the start)
  seals: 60,
  // island: each islander founder starts with this many copies spread through the calm water
  sharkFull: 0.75,
  // island: a sea creature at this share of its size cap is full and won't bite
  biteRange: 2,
  // island: a sea creature's BOMB reach (a bite, not a shot)
  seaFeed: 2,
  // island: max size a sea creature gains per dead cell it collects
  sinkEvery: 6,
  // island: dead cells sink one row every this many ticks (marine snow)
  rot: 3e-3,
  // island: per tick, a dead cell that can't sink rots away with this chance
  corpse: 0.33
  // island: share of a dead body's cells left as dead cells (the rest dissolves)
};
function shaped(w2) {
  return {
    id: w2.id,
    lineage: w2.lineage,
    gen: w2.gen,
    zone: w2.zone,
    realm: w2.realm,
    parent: w2.parent,
    born: w2.born,
    diesAt: w2.diesAt,
    aged: w2.aged,
    pace: w2.pace,
    traits: w2.traits,
    dents: w2.dents,
    name: w2.name,
    alive: w2.alive,
    ipX: w2.ipX,
    ipY: w2.ipY,
    ox: w2.ox,
    oy: w2.oy,
    dir: w2.dir,
    stack: w2.stack,
    maxSize: w2.maxSize,
    speed: w2.speed,
    accum: w2.accum,
    lastOk: w2.lastOk,
    lastAct: w2.lastAct,
    cellCount: w2.cellCount,
    executed: w2.executed,
    stats: w2.stats,
    harmedAt: w2.harmedAt,
    home: w2.home,
    leftHomeAt: w2.leftHomeAt,
    roomsSeen: w2.roomsSeen,
    deathReason: w2.deathReason,
    diedAt: w2.diedAt,
    spec: w2.spec,
    [CELLS]: void 0
    // (not copied: a spread child must find its own)
  };
}
var World = class {
  constructor(seed, specs) {
    this.seed = seed;
    this.board = CONFIG.ring ? makeRing(seed, CONFIG.plate || 4096, CONFIG.tall, CONFIG.plateFood, { cold: CONFIG.cold, heat: CONFIG.heat, levels: CONFIG.levels, edge: CONFIG.edge }) : CONFIG.island ? makeIsland(seed, CONFIG.plate || 360, CONFIG.plateBands, CONFIG.plateFood, CONFIG.shallows, CONFIG.calm, CONFIG.depth) : CONFIG.plate ? makePlate(seed, CONFIG.plate, CONFIG.plateBands, CONFIG.plateFood) : makeBoard(seed);
    this.w = this.board.w;
    this.h = this.board.h;
    this.wrap = !!this.board.wrap;
    this.owner = new Int32Array(this.w * this.h).fill(NONE);
    this.code = new Uint8Array(this.w * this.h);
    this.resource = new Uint8Array(this.w * this.h);
    this.ripe = new Paged("Float32Array", this.w * this.h, 1, RIPE_BITS);
    this.rng = makeRng(seed);
    this.spawnTimers = this.board.spawns.map(() => 0);
    for (const s of this.board.spawns) this.resource[s.y * this.w + s.x] = s.kind;
    this.narrow = new Paged("Uint8Array", this.w * this.h);
    this.flesh = new Paged("Uint8Array", this.w * this.h);
    if (CONFIG.ring) {
      this.initTiles();
      this.fert = new Float32Array(this.board.spawns.length).fill(1);
      this.fertAt = new Float64Array(this.board.spawns.length);
    }
    for (let y = 0; y < this.h && !CONFIG.ring; y++) {
      for (let x = 0; x < this.w; x++) {
        if (!this.isFloor(x, y)) continue;
        let a = x, b = x, c = y, d = y;
        while (this.isFloor(a - 1, y)) a--;
        while (this.isFloor(b + 1, y)) b++;
        while (this.isFloor(x, c - 1)) c--;
        while (this.isFloor(x, d + 1)) d++;
        if (b - a < 2 || d - c < 2) this.narrow.set(this.idx(x, y), 1);
      }
    }
    for (const s of specs) {
      if (CONFIG.island && s.realm === "sea" && CONFIG.sharkArrive > 0) this.arriving.push(s);
      else this.place(s);
    }
    if (CONFIG.island || CONFIG.ring) this.settle();
  }
  board;
  w;
  h;
  /** Who owns each cell: a body's slot (see Slots; ownerOf gives its id), NONE or DEBRIS. Saved as ids, Float64 (ids pass 2^31 in a crowded run). */
  owner;
  code;
  resource;
  // 0 none, 1 size, 2 speed
  // (ripe, narrow and flesh matter at a few cells of a big board: in pages, see Paged; saved as plain arrays)
  ripe;
  // size pickups: how many pickups' worth (1 when it appears; grows with foodRipen)
  /** Floor cells in a passage at most 2 wide (the floor run through them, across or down, is ≤ 2). */
  narrow;
  /** Dead cells: what each is worth, in quarters of an ordinary dead cell (0: ordinary). A kill's corpse is rich, see die. */
  flesh;
  /** Bodies by id: the living, the founders, and the dead outside endless dishes. */
  bodies = /* @__PURE__ */ new Map();
  /**
   * An endless dish's dead (founders aside) keep only which lineage they were, as the index
   * of its shared record (see kill): deadAs[zone][n] is 1 + its place in tombList, 0 for no
   * such body. A byte a body while there are fewer than 255 lineages (a long climb has had
   * 36 million births: a slot each ran to 400 MB and most of every save). Paged: runs of one
   * lineage's dead fold to a number a page (s1 at 1 billion births: 944 MB as bytes).
   */
  deadAs = Array.from({ length: ZONES }, () => new Paged());
  tombList = [];
  tombIndex = /* @__PURE__ */ new Map();
  // lineage → its place in tombList
  zoneNext = new Array(ZONES).fill(1);
  // each zone's next n (0 is a founder's)
  /** The living warriors (a long dish has far more dead than alive). Rebuilt lazily after deaths. */
  livingList = [];
  livingDirty = false;
  bornIn = /* @__PURE__ */ new Map();
  // lineage → warriors born so far (for names)
  t = 0;
  rng;
  events = [];
  /** Every bomb hit and poison write so far, kin included (the per-warrior stats count rivals only). */
  attacks = { bombs: 0, poisons: 0 };
  result = { over: false, winner: null, reason: "" };
  spawnTimers;
  /** The Ring: the board wraps in x (see board.wrap). Elsewhere edge columns are wall, and nothing wraps. */
  wrap = false;
  /** The Ring: each plant spot's fertility when last eaten (see fertility), and that tick. */
  fert = new Float32Array(0);
  fertAt = new Float64Array(0);
  /** Glyphs a copy error or WRITE can produce: the chemistry glyphs exist only in the Ring. */
  glyphCount() {
    return CONFIG.ring ? GLYPHS.length : CLASSIC_GLYPHS;
  }
  // ---------- The Ring: upkeep only near life ----------
  /** Tiles (CONFIG.tile square): which spawns each holds, whether it's active, and when it last was. */
  spawnsInTile = [];
  tileActive = new Uint8Array(0);
  tileLast = new Float64Array(0);
  activeTiles = [];
  tileCount = new Uint16Array(0);
  // bodies (by IP) per tile, recounted with the active tiles and on each birth
  tileOf(x, y) {
    return Math.floor(y / CONFIG.tile) * this.tw + Math.floor(x / CONFIG.tile);
  }
  tw = 0;
  initTiles() {
    const T = CONFIG.tile;
    this.tw = Math.ceil(this.w / T);
    const n = this.tw * Math.ceil(this.h / T);
    this.spawnsInTile = Array.from({ length: n }, () => []);
    this.tileActive = new Uint8Array(n);
    this.tileLast = new Float64Array(n);
    this.tileCount = new Uint16Array(n);
    this.board.spawns.forEach((s, k) => this.spawnsInTile[Math.floor(s.y / T) * this.tw + Math.floor(s.x / T)].push(k));
  }
  /** How many tiles the world is spending upkeep on right now (of how many). */
  tileStats() {
    return { active: this.activeTiles.length, total: this.tileActive.length };
  }
  /**
   * Mark the tiles around every living body active (round the ring's seam too). A tile that
   * wakes after a long sleep catches up at once: its plants regrow and ripen as if time had
   * passed there too.
   */
  refreshTiles() {
    const T = CONFIG.tile, tw = this.tw, th = this.tileActive.length / tw;
    const next = new Uint8Array(this.tileActive.length);
    this.tileCount.fill(0);
    for (const wr of this.living()) {
      this.tileCount[this.tileOf(wr.ipX, wr.ipY)]++;
      const tx = Math.floor(wr.ipX / T), ty = Math.floor(wr.ipY / T);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        let x = tx + dx;
        const y = ty + dy;
        if (this.wrap) x = x < 0 ? x + tw : x >= tw ? x - tw : x;
        if (x >= 0 && y >= 0 && x < tw && y < th) next[y * tw + x] = 1;
      }
    }
    this.activeTiles = [];
    for (let k = 0; k < next.length; k++) {
      if (!next[k]) continue;
      this.activeTiles.push(k);
      if (!this.tileActive[k]) {
        const gap = this.t - this.tileLast[k];
        for (const sk of this.spawnsInTile[k]) {
          const s = this.board.spawns[sk], i = this.idx(s.x, s.y);
          if (this.resource[i] === 0 && this.owner[i] === NONE && this.growing(sk) && gap >= this.regrowAt(sk)) {
            this.setResource(i, s.kind);
            this.ripe.set(i, 1);
            this.spawnTimers[sk] = 0;
          }
          if (this.resource[i] === 1 && CONFIG.foodRipen > 0) this.ripe.set(i, Math.min(CONFIG.foodRipeMax, this.ripe.get(i) + gap / CONFIG.foodRipen));
        }
      }
    }
    for (const k of this.activeTiles) this.tileLast[k] = this.t;
    this.tileActive = next;
  }
  // ---------- The Ring: climate, altitude, seasons, fertility ----------
  /** The Ring: how far the climate pattern has turned at tick t (columns; it moves toward +x). */
  seasonOffset(t = this.t) {
    let off = CONFIG.season > 0 ? Math.floor(t / CONFIG.season) : 0;
    if (CONFIG.tide > 0 && CONFIG.tidePeriod > 0) {
      const A = CONFIG.tide, ph = Math.floor(t * 4 * A / CONFIG.tidePeriod) % (4 * A);
      off += ph < 2 * A ? ph - A : 3 * A - ph;
    }
    off %= this.w;
    return off < 0 ? off + this.w : off;
  }
  /** The season's offset this tick (cached: upkeep asks for every body). */
  offNow() {
    const f = this.scratch;
    if (f.offT !== this.t) {
      f.offT = this.t;
      f.off = this.seasonOffset();
    }
    return f.off;
  }
  /** The climate column of column x now (x on the board). */
  climateCol(x) {
    const c = x - this.offNow();
    return c < 0 ? c + this.w : c;
  }
  /** The Ring: cell i's insulation need (its climate's cold + its altitude) and armor need (its climate's heat). */
  needI(i) {
    const R2 = this.board.ring, y = i / this.w | 0;
    return R2.cold[this.climateCol(i - y * this.w)] + R2.alt[y];
  }
  needK(i) {
    const R2 = this.board.ring;
    return R2.heat[this.climateCol(i % this.w)];
  }
  /** The Ring: how Barren plant spot k's ground is now (0 … 1). */
  barrenAt(k) {
    return this.board.ring.barren[this.climateCol(this.board.spawns[k].x)];
  }
  /** The Ring: whether plant spot k grows now (in Barren only a tenth of the spots do; see Ring.rank). */
  growing(k) {
    if (!CONFIG.ring) return true;
    const b = this.barrenAt(k);
    return !b || this.board.ring.rank[k] < 1 - (1 - CONFIG.barrenSpots) * b;
  }
  /**
   * The Ring: plant spot k's fertility now, CONFIG.fertMin … 1. Eating a plant multiplies it
   * by CONFIG.graze; it recovers toward 1 with time constant CONFIG.recover, worked out from
   * when it was last eaten (nothing is kept up to date). Barren caps it (CONFIG.barrenCap).
   */
  fertility(k) {
    const f0 = this.fert[k];
    const f = f0 >= 1 ? 1 : 1 - (1 - f0) * Math.exp(-(this.t - this.fertAt[k]) / CONFIG.recover);
    const b = this.barrenAt(k), cap = b ? 1 - (1 - CONFIG.barrenCap) * b : 1;
    return f < cap ? f : cap;
  }
  /** Ticks for plant spot k to regrow, untouched: spawnInterval / its fertility (the Ring), else spawnInterval. */
  regrowAt(k) {
    return CONFIG.ring ? CONFIG.spawnInterval / this.fertility(k) : CONFIG.spawnInterval;
  }
  /** The Ring: the plant at cell i was eaten: its spot's fertility drops. */
  grazed(i) {
    const k = this.spawnAt(i);
    if (k < 0) return;
    this.fert[k] = Math.max(CONFIG.fertMin, this.fertility(k) * CONFIG.graze);
    this.fertAt[k] = this.t;
  }
  /** The plant spot at cell i, or −1. */
  spawnAt(i) {
    const f = this.scratch;
    if (!f.spawnAt) {
      f.spawnAt = /* @__PURE__ */ new Map();
      this.board.spawns.forEach((s, k) => f.spawnAt.set(s.y * this.w + s.x, k));
    }
    return f.spawnAt.get(i) ?? -1;
  }
  /** The Ring: how much richer food is at this cell: 10^need (its insulation need + armor need). */
  richness(i) {
    return CONFIG.ring ? 10 ** (this.needI(i) + this.needK(i)) : 1;
  }
  // ---------- setup ----------
  arriving = [];
  /** Bumped whenever the terrain changes (the island's channel opening), so a viewer can redraw scenery. */
  terrainVersion = 0;
  place(spec, at) {
    const nth = this.bornIn.size;
    if (nth >= ZONES) throw new Error(`at most ${ZONES} founders`);
    if (spec.cells.length > CONFIG.startCells) {
      throw new Error(`${spec.name} has ${spec.cells.length} cells; the limit is ${CONFIG.startCells}`);
    }
    const realm = this.board.startRealm ? spec.realm === "sea" ? 1 : 0 : 0;
    const room = CONFIG.ring ? this.board.starts[0] : this.board.startRealm ? this.board.starts[this.board.startRealm.indexOf(realm)] : this.board.starts[nth % this.board.starts.length];
    const before = this.board.startRealm ? this.livingList.filter((w2) => w2.realm === realm && w2.gen === 0).length : 0;
    const shift = before ? (before % 2 ? 1 : -1) * Math.ceil(before / 2) * (spec.width + 3) : 0;
    let ox = at ? at[0] : room.x + Math.floor((room.w - spec.width) / 2) + shift;
    let oy = at ? at[1] : room.y + Math.floor((room.h - spec.height) / 2);
    if (!at) {
      const fits = (x, y) => spec.cells.every((c) => this.isFree(x + c.x, y + c.y));
      const near = (n) => Array.from({ length: n + 1 }, (_, k) => (k % 2 ? 1 : -1) * Math.ceil(k / 2));
      search: for (const dy of near(room.h)) for (const dx of near(room.w)) {
        if (fits(ox + dx, oy + dy)) {
          ox += dx;
          oy += dy;
          break search;
        }
      }
    }
    const id = nth, ipx = this.wx(ox + spec.ip.x);
    const wr = shaped({
      id,
      lineage: id,
      gen: 0,
      realm,
      zone: this.zoneOf(ipx),
      born: 0,
      name: spec.name,
      alive: true,
      ipX: ipx,
      ipY: oy + spec.ip.y,
      ox: ipx,
      oy: oy + spec.ip.y,
      dir: spec.dir,
      stack: [],
      maxSize: CONFIG.ring ? spec.cells.reduce((n, c) => n + (c.code === FAT ? CONFIG.fatStore : CONFIG.stomach), 0) : CONFIG.island ? realm ? CONFIG.sharkCap : CONFIG.sizeCap : CONFIG.startSize,
      speed: CONFIG.speedStart,
      // island and ring founders start full
      accum: 0,
      lastOk: true,
      lastAct: "",
      cellCount: 0,
      executed: 0,
      spec,
      stats: { collected: 0, bombHits: 0, poisonWrites: 0, kills: 0, selfWrites: 0, grows: 0, swaps: 0, flows: 0, oozes: 0, squeezed: 0, rooms: 0 },
      home: room,
      roomsSeen: /* @__PURE__ */ new Set()
    });
    if (CONFIG.lifespan > 0) wr.diesAt = Math.floor(this.lifeOf(wr.realm) * (0.5 + this.rng()));
    for (const c of spec.cells) {
      const x = ox + c.x, y = oy + c.y;
      if (!this.isFloor(x, y)) throw new Error(`${spec.name} does not fit in its start room`);
      const i = this.idx(x, y);
      this.setOwner(i, id);
      this.code[i] = c.code;
      this.setResource(i, 0);
      wr.cellCount++;
    }
    this.enroll(wr);
    this.bornIn.set(id, 1);
    return wr;
  }
  /** A body by id (a dead one in an endless dish: its lineage's shared record; undefined for an id no body has). */
  warrior(id) {
    return this.bodies.get(id) ?? this.buried(id);
  }
  buried(id) {
    const k = this.deadAs[id % ZONES]?.get(Math.floor(id / ZONES));
    return k ? this.tombList[k - 1] : void 0;
  }
  /** How many bodies have ever lived. */
  everLived() {
    let n = this.bornIn.size;
    for (const k of this.zoneNext) n += k - 1;
    return n;
  }
  /** Every body on record, in id order: an endless dish's dead once each, as their lineages' shared records (after their founders). */
  allWarriors() {
    return [...this.bodies.values(), ...this.tombList].sort((a, b) => a.id - b.id);
  }
  /** The band of columns x is in (x on the board). */
  zoneOf(x) {
    return Math.min(ZONES - 1, Math.max(0, Math.floor(x * ZONES / this.w)));
  }
  /** The id of a zone's next birth (taken). */
  nextId(zone) {
    return this.zoneNext[zone]++ * ZONES + zone;
  }
  /** A new body joins: under its id, and at the end of the living. */
  enroll(wr) {
    this.bodies.set(wr.id, wr);
    this.livingList.push(wr);
  }
  /** An endless dish's dead body: forgotten but for which lineage's record it now is. */
  bury(id, tomb) {
    let k = this.tombIndex.get(tomb.lineage);
    if (k === void 0) {
      k = this.tombList.push(tomb) - 1;
      this.tombIndex.set(tomb.lineage, k);
    }
    const z = id % ZONES, n = Math.floor(id / ZONES);
    let a = this.deadAs[z];
    const C = k + 1 > 65535 || a.kind === "Int32Array" ? "Int32Array" : k + 1 > 255 || a.kind === "Uint16Array" ? "Uint16Array" : "Uint8Array";
    if (n >= a.length || a.kind !== C) a = this.deadAs[z] = a.recast(C, Math.max(n + 1, a.length * 2, 1024));
    a.set(n, k + 1);
    this.bodies.delete(id);
  }
  /** After a load: the living back in one shape (see shaped). */
  reshape() {
    this.deadAs = this.deadAs.map((a) => a instanceof Paged ? a : Paged.from(a));
    this.livingList = this.living().map((wr) => {
      const s = shaped(wr);
      this.bodies.set(wr.id, s);
      return s;
    });
  }
  /** Living warriors, in id order. */
  living() {
    if (this.livingDirty) {
      this.livingList = this.livingList.filter((w2) => w2.alive);
      this.livingDirty = false;
    }
    return this.livingList;
  }
  // ---------- helpers ----------
  /**
   * Cell index of (x, y). The Ring wraps x onto the board (any x: instruction offsets can be
   * anything); elsewhere x is taken as given (check inBounds first).
   */
  idx(x, y) {
    return y * this.w + (this.wrap && (x < 0 || x >= this.w) ? this.wx(x) : x);
  }
  inBounds(x, y) {
    return y >= 0 && y < this.h && (this.wrap || x >= 0 && x < this.w);
  }
  /** x brought onto the board: the Ring wraps it (0 … w−1); elsewhere it's unchanged. */
  wx(x) {
    if (!this.wrap) return x;
    const w2 = this.w;
    if (x >= 0 && x < w2) return x;
    x %= w2;
    return x < 0 ? x + w2 : x;
  }
  /** a − b across the board: the Ring's shorter way round (−w/2 … w/2 − 1); elsewhere plain a − b. */
  dxw(a, b) {
    let d = a - b;
    if (!this.wrap) return d;
    const w2 = this.w, half = w2 >> 1;
    if (d < -half || d >= half) {
      d %= w2;
      if (d < -half) d += w2;
      else if (d >= half) d -= w2;
    }
    return d;
  }
  /** Cell c's neighbour in direction d (DX/DY), across the Ring's seam. Elsewhere c + the step, edge or not (edge columns are wall). */
  nbr(c, d) {
    const w2 = this.w;
    if (d === 0) return this.wrap && (c + 1) % w2 === 0 ? c + 1 - w2 : c + 1;
    if (d === 2) return this.wrap && c % w2 === 0 ? c - 1 + w2 : c - 1;
    return d === 1 ? c + w2 : c - w2;
  }
  isFloor(x, y) {
    return this.inBounds(x, y) && this.board.terrain[this.idx(x, y)] === FLOOR;
  }
  /** The id of the body owning (x,y), or NONE or DEBRIS. */
  ownerAt(x, y) {
    return this.inBounds(x, y) ? this.ownerOf(this.idx(x, y)) : NONE;
  }
  /** The id of the body owning cell i, or NONE or DEBRIS. */
  ownerOf(i) {
    const s = this.owner[i];
    return s >= 0 ? this.slots.ids[s] : s;
  }
  /** ownerAt's slot (see Slots), for comparing many cells with one body. */
  slotAt(x, y) {
    return this.inBounds(x, y) ? this.owner[this.idx(x, y)] : NONE;
  }
  [SLOTS];
  get slots() {
    return this[SLOTS] ??= new Slots();
  }
  /** A body's slot, NO_SLOT with no cells. */
  slotOf(wr) {
    return this.cells(wr)?.slot ?? NO_SLOT;
  }
  /** After a load (once cellSets are Cells): `owner` comes as ids (as saved); make it slots. */
  slotOwners() {
    const ids = this.owner, n = ids.length, out2 = new Int32Array(n);
    const S = this[SLOTS] = new Slots(), of = /* @__PURE__ */ new Map();
    let last = NaN, ls = 0;
    for (let i = 0; i < n; i++) {
      const v = ids[i];
      if (v < 0) {
        out2[i] = v;
        continue;
      }
      if (v !== last) {
        last = v;
        ls = of.get(v) ?? -1;
        if (ls < 0) {
          of.set(v, ls = S.take(v));
          const set = this.cellSets.get(v);
          if (set instanceof Cells) set.slot = ls;
        }
      }
      S.count[ls]++;
      out2[i] = ls;
    }
    this.owner = out2;
  }
  /** `owner` as a save holds it: ids, as a Float64Array's bytes, a MB at a time. */
  *ownerBytes() {
    const o = this.owner, ids = this.slots.ids, P = 1 << 17;
    for (let a = 0; a < o.length; a += P) {
      const b = Math.min(o.length, a + P), out2 = new Float64Array(b - a);
      for (let i = a; i < b; i++) {
        const s = o[i];
        out2[i - a] = s >= 0 ? ids[s] : s;
      }
      yield new Uint8Array(out2.buffer);
    }
  }
  /** Free for this warrior to move into: free, or (island) vegetation a sea creature swims over (it stays) or a dead cell it eats. */
  passable(wr, x, y) {
    if (this.sharkBlocked(wr, y)) return false;
    if (this.isFree(x, y)) return true;
    if (!CONFIG.island || wr.realm !== 1 || !this.isFloor(x, y)) return false;
    const o = this.owner[this.idx(x, y)];
    return o === NONE || o === DEBRIS;
  }
  /** Island survival: sea creatures can't get into the shallows or onto land (blocked, never hurt). */
  sharkBlocked(wr, y) {
    return CONFIG.island && wr.realm === 1 && y < (this.board.sharkLine ?? 0);
  }
  /** Floor with nothing on it: no cell, no debris, no resource. */
  isFree(x, y) {
    if (!this.isFloor(x, y)) return false;
    const i = this.idx(x, y);
    return this.owner[i] === NONE && this.resource[i] === 0;
  }
  // Cells by owner (warrior id, or DEBRIS), kept in step with `owner` by setOwner, so
  // nothing has to scan the whole board to find a warrior's cells.
  cellSets = /* @__PURE__ */ new Map();
  sortedCells = /* @__PURE__ */ new Map();
  // (the dead cells' cellsOf cache: a body's is on its Cells)
  /** A code in one of a body's cells changed: its traits are stale (see Cells.fresh). */
  changed(id) {
    const s = this.cellSets.get(id);
    if (s instanceof Cells) s.fresh = false;
  }
  /** A body's cells (its Cells, or undefined with none), linked from the body to save a lookup. */
  cells(wr) {
    return wr[CELLS] ??= this.cellSets.get(wr.id);
  }
  /** The way `owner` changes (opShift does a bulk equivalent). */
  setOwner(i, v) {
    const S = this.slots, s = this.owner[i], o = s >= 0 ? S.ids[s] : s;
    if (o === v) return;
    if ((o === DEBRIS || v === DEBRIS) && this.resource[i] === 0) this.fed(i, v === DEBRIS ? 1 : -1);
    const busy = this.keptBusy();
    if (busy) busy[i] = busy[i] & 6 | (v !== NONE ? 1 : 0) | (v === DEBRIS ? 8 : 0);
    if (o !== NONE) {
      const set = this.cellSets.get(o);
      set.delete(i);
      if (o === DEBRIS) {
        this.flesh.set(i, 0);
        this.sortedCells.delete(DEBRIS);
      } else if (--S.count[s] === 0) {
        set.slot = NO_SLOT;
        S.free.push(s);
      }
    }
    let to = v;
    if (v !== NONE) {
      let set = this.cellSets.get(v);
      if (!set) {
        set = newCells(v);
        this.cellSets.set(v, set);
      }
      set.add(i);
      if (v === DEBRIS) this.sortedCells.delete(DEBRIS);
      else {
        const c = set;
        if (c.slot < 0) c.slot = S.take(v);
        S.count[to = c.slot]++;
      }
    }
    this.owner[i] = to;
  }
  /** cellsOf for a body in hand (by its link, no lookup by id). */
  mineOf(wr) {
    const c = this.cells(wr);
    return c ? c.sorted ??= boardOrder(c.items) : [];
  }
  /** A warrior's (or DEBRIS's) cells in board order. Treat the array as read-only. */
  cellsOf(id) {
    const set = this.cellSets.get(id);
    if (!set) return [];
    if (set instanceof Cells) return set.sorted ??= boardOrder(set.items);
    let out2 = this.sortedCells.get(id);
    if (!out2) {
      out2 = Array.from(Int32Array.from(set).sort());
      this.sortedCells.set(id, out2);
    }
    return out2;
  }
  log(kind, text2, who) {
    this.events.push({ t: this.t, kind, text: text2, who });
    if (this.events.length > 2e3) this.events.splice(0, 500);
  }
  // Walls block LoS; cells don't. Bresenham, endpoints excluded. (The Ring: the short way round.)
  clearLine(x0, y0, x1, y1) {
    if (this.wrap) x1 = x0 + this.dxw(x1, x0);
    let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, x = x0, y = y0;
    while (true) {
      if (x === x1 && y === y1) return true;
      if (!(x === x0 && y === y0) && this.board.terrain[this.idx(x, y)] !== FLOOR) return false;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }
  /** Index of one of my cells that sees (x,y) within `range`, or -1. Own cells always count as seen. */
  seer(id, x, y, range = CONFIG.sight, mine) {
    if (this.ownerAt(x, y) === id) return this.idx(x, y);
    for (const c of mine ?? this.cellsOf(id)) {
      const cx = c % this.w, cy = c / this.w | 0;
      if (Math.max(Math.abs(this.dxw(cx, x)), Math.abs(cy - y)) > range) continue;
      if (this.clearLine(cx, cy, x, y)) return c;
    }
    return -1;
  }
  /**
   * 4-connected check of a warrior's cells from its IP (`skip`: as if that cell weren't mine).
   * Returns unreached cells, in board order. Marks go in scratch by each cell's place in the
   * sorted cells (a binary search), not a Set: no allocation unless something is cut off.
   */
  unreached(wr, skip = -1) {
    const mine = this.mineOf(wr), n = mine.length, me = this.slotOf(wr), w2 = this.w, owner = this.owner;
    const start2 = this.idx(wr.ipX, wr.ipY);
    if (owner[start2] !== me || start2 === skip) return skip < 0 ? mine : mine.filter((c) => c !== skip);
    if (REACH_SEEN.length < n) {
      REACH_SEEN = new Uint8Array(2 * n);
      REACH_QUEUE = new Int32Array(2 * n);
    }
    const seen = REACH_SEEN, queue = REACH_QUEUE;
    seen.fill(0, 0, n);
    let q = 0, got = 1;
    const s0 = placeIn(mine, start2);
    if (s0 < 0) return this.unreachedBySet(wr, skip);
    seen[s0] = 1;
    queue[q++] = start2;
    while (q) {
      const c = queue[--q];
      const x = c % w2, y = c / w2 | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        if (this.slotAt(nx, ny) !== me) continue;
        const ni = this.idx(nx, ny);
        if (ni === skip) continue;
        const k = placeIn(mine, ni);
        if (k < 0) return this.unreachedBySet(wr, skip);
        if (!seen[k]) {
          seen[k] = 1;
          got++;
          queue[q++] = ni;
        }
      }
    }
    if (got === n - (skip >= 0 && placeIn(mine, skip) >= 0 ? 1 : 0)) return NO_CELLS;
    const out2 = [];
    for (let k = 0; k < n; k++) if (!seen[k] && mine[k] !== skip) out2.push(mine[k]);
    return out2;
  }
  /** unreached as it was, by a Set (a fallback that never runs while the cell sets match the grid). */
  unreachedBySet(wr, skip) {
    const mine = this.mineOf(wr);
    const seen = /* @__PURE__ */ new Set();
    const start2 = this.idx(wr.ipX, wr.ipY);
    if (this.ownerOf(start2) !== wr.id || start2 === skip) return mine.filter((c) => c !== skip);
    const queue = [start2];
    seen.add(start2);
    while (queue.length) {
      const c = queue.pop();
      const x = c % this.w, y = c / this.w | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        if (this.ownerAt(nx, ny) !== wr.id) continue;
        const n = this.idx(nx, ny);
        if (n !== skip && !seen.has(n)) {
          seen.add(n);
          queue.push(n);
        }
      }
    }
    return mine.filter((c) => !seen.has(c) && c !== skip);
  }
  /** A cell of a body turns to a dead cell, or (island, ring) maybe dissolves. True if it's left as a dead cell. */
  toDebris(i) {
    const o = this.ownerOf(i);
    if (o >= 0) this.warrior(o).cellCount--;
    if ((CONFIG.island || CONFIG.ring) && (CONFIG.island && o >= 0 && this.warrior(o).realm === 1 || this.rng() >= CONFIG.corpse)) {
      this.setOwner(i, NONE);
      this.code[i] = 0;
      return false;
    }
    this.setOwner(i, DEBRIS);
    return true;
  }
  /** What eating the dead cell at i is worth, as a multiple of an ordinary one. */
  worth(i) {
    const f = this.flesh.get(i);
    return f ? f / 4 : 1;
  }
  /** Deaths so far by realm and cause (`0|core frozen`), kept as a tally since dishes forget the dead. */
  deaths = /* @__PURE__ */ new Map();
  tombstones = /* @__PURE__ */ new Map();
  /** A new child's name: its founder's name and its id. (Counts it in its lineage's births.) */
  childName(lineage, id) {
    this.bornIn.set(lineage, (this.bornIn.get(lineage) ?? 1) + 1);
    return `${this.warrior(lineage).name}\xB7${id}`;
  }
  /** Descendants a founder has had (alive or dead). */
  bornCount(lineage) {
    return (this.bornIn.get(lineage) ?? 1) - 1;
  }
  kill(wr, reason) {
    if (!wr.alive) return;
    this.die(wr, reason);
    this.cellSets.delete(wr.id);
    wr[CELLS] = void 0;
    const k = `${wr.realm}|${reason.replace(/ by .*/, "").replace(/ \(.*/, "")}`;
    this.deaths.set(k, (this.deaths.get(k) ?? 0) + 1);
    if (CONFIG.endless && wr.gen > 0) {
      let tomb = this.tombstones.get(wr.lineage);
      if (!tomb) {
        const f = this.warrior(wr.lineage), s = f.spec;
        tomb = {
          id: f.id,
          lineage: f.id,
          gen: 1,
          realm: f.realm,
          zone: f.zone,
          born: 0,
          name: `${f.name} (dead)`,
          alive: false,
          deathReason: "dead",
          ipX: 0,
          ipY: 0,
          ox: 0,
          oy: 0,
          dir: s.dir,
          stack: [],
          maxSize: 0,
          speed: 0,
          accum: 0,
          lastOk: true,
          lastAct: "",
          cellCount: 0,
          executed: 0,
          stats: { collected: 0, bombHits: 0, poisonWrites: 0, kills: 0, selfWrites: 0, grows: 0, swaps: 0, flows: 0, oozes: 0, squeezed: 0, rooms: 0 },
          home: f.home,
          roomsSeen: /* @__PURE__ */ new Set(),
          spec: s
        };
        this.tombstones.set(wr.lineage, tomb);
      }
      this.bury(wr.id, tomb);
    }
  }
  /**
   * A death. Its cells are left as dead cells (island, ring: some of them). A kill (a death
   * within creditWindow ticks of being bitten or written into) leaves a rich corpse: its dead
   * cells share the whole body's worth (duels: a cut of its max size on top), for whoever eats
   * them, the killer or not. Nothing is paid to anyone: a death touches only the dead.
   */
  die(wr, reason) {
    wr.alive = false;
    this.livingDirty = true;
    wr.deathReason = reason;
    wr.diedAt = this.t;
    const cells = this.mineOf(wr).slice(), kept = [];
    for (const c of cells) if (this.toDebris(c)) kept.push(c);
    const kill = wr.harmedAt !== void 0 && this.t - wr.harmedAt <= CONFIG.creditWindow;
    if (kill && kept.length) {
      const m = CONFIG.island || CONFIG.ring ? (cells.length + 1) / kept.length : 1 + CONFIG.killPay * wr.maxSize / (CONFIG.debrisPickup * kept.length);
      const q = Math.min(255, Math.round(4 * m));
      for (const c of kept) this.flesh.set(c, q);
    }
    this.log("death", `${wr.name} died: ${reason}${kill && kept.length ? ", a rich corpse" : ""}`, wr.id);
  }
  /** Destroy a cell outright (bomb). Handles core loss and disconnection. */
  /** Destroy a cell outright: a bomb (`by`), or the plate's toxin (no `by`). */
  destroy(i, by, cause = "core poisoned by the toxin") {
    const o = this.ownerOf(i);
    this.setOwner(i, NONE);
    this.code[i] = 0;
    if (o < 0) return;
    const victim = this.warrior(o);
    victim.cellCount--;
    if (by) victim.harmedAt = this.t;
    if (i === this.idx(victim.ipX, victim.ipY)) {
      if (by && by.lineage !== victim.lineage) by.stats.kills++;
      this.kill(victim, by ? `core bombed by ${by.name}` : cause);
      return;
    }
    const cut = this.unreached(victim);
    if (cut.length) {
      for (const c of cut) this.toDebris(c);
      this.log("cut", `${victim.name} lost ${cut.length} cells cut off`, victim.id);
    }
  }
  // ---------- tick ----------
  /**
   * One tick: the clock, growth and tiles; plants regrow; dead cells sink; every body's turn,
   * in a rotating order so nobody always moves first; upkeep for every body; the end check.
   */
  tick() {
    if (!this.beginTick()) return;
    this.regrow();
    this.drift();
    const living = this.living(), n = living.length;
    for (let k = 0; k < n; k++) {
      const wr = living[(this.t + k) % n];
      if (wr.alive) this.turn(wr);
    }
    const after = this.livingList, m = after.length;
    for (let k = 0; k < m; k++) {
      const wr = after[k];
      if (wr.alive) this.upkeep(wr);
    }
    this.checkOver();
  }
  /** Start a tick: the clock and the Ring's tiles. False once the match is over. */
  beginTick() {
    if (this.result.over) return false;
    this.t++;
    if (CONFIG.ring && (this.t % 20 === 1 || !this.activeTiles.length)) this.refreshTiles();
    return true;
  }
  /** Plants regrow at empty spots (the Ring: only in active tiles). */
  regrow() {
    const spawns = this.board.spawns;
    if (CONFIG.ring) {
      const busy = this.busyGrid();
      for (const t of this.activeTiles) for (const k of this.spawnsInTile[t]) this.regrowSpawn(k, busy);
    } else for (let k = 0; k < spawns.length; k++) this.regrowSpawn(k);
  }
  /** One spawn point's regrowth. */
  regrowSpawn(k, busy) {
    const s = this.board.spawns[k];
    const i = this.idx(s.x, s.y);
    if (CONFIG.foodRipen > 0 && (!busy || busy[i] & 2) && this.resource[i] === 1) this.ripe.set(i, Math.min(CONFIG.foodRipeMax, this.ripe.get(i) + 1 / CONFIG.foodRipen));
    let touched = busy ? (busy[i] & 3) !== 0 : this.resource[i] !== 0 || this.owner[i] !== NONE;
    for (let d = 0; d < 4 && !touched; d++) {
      const x = s.x + DX[d], y = s.y + DY[d];
      touched = busy ? this.inBounds(x, y) && (busy[this.idx(x, y)] & 1) !== 0 : this.ownerAt(x, y) !== NONE;
    }
    if (touched) {
      this.spawnTimers[k] = 0;
      return;
    }
    if (++this.spawnTimers[k] >= CONFIG.spawnInterval && (!CONFIG.ring || this.growing(k) && this.spawnTimers[k] >= this.regrowAt(k))) {
      this.setResource(i, s.kind);
      this.ripe.set(i, 1);
      this.spawnTimers[k] = 0;
    }
  }
  /** Dead cells sink (island, Ring); island sharks arrive. */
  drift() {
    this.stream(-1);
    if (CONFIG.island || CONFIG.ring) this.islandTick();
    if (this.arriving.length && this.t >= CONFIG.sharkArrive) this.arrive();
  }
  /**
   * Point the rng at this tick's stream for `key` (a body's turn 2·id, its upkeep 2·id+1, the
   * drift −1). Whatever happens inside, kills and births included, draws from that stream.
   */
  stream(key) {
    this.rng.state = streamSeed(this.seed, this.t, key);
  }
  /** One body's turn. */
  turn(wr) {
    this.stream(2 * wr.id);
    wr.accum += wr.speed;
    while (wr.accum >= 1 && wr.alive) wr.accum -= this.step(wr);
  }
  /** Upkeep for one living body: whole-body stats, the Ring's climate, pace, hunger, aging; shed or die. */
  upkeep(wr) {
    this.stream(2 * wr.id + 1);
    const cells = this.cells(wr);
    const tox = this.board.toxinBy ? this.board.toxinBy[wr.realm] : this.board.toxin;
    let burn = 0;
    if (cells) {
      const hm = wr.home, w2 = this.w, narrowAt = this.narrow.isZero() ? void 0 : this.narrow;
      let home = 0, narrow = 0, x0 = w2, y0 = this.h, x1 = -1, y1 = -1;
      if (wr.leftHomeAt === void 0 || this.board.rooms.length) {
        for (const c of cells) {
          const y = c / w2 | 0, x = c - y * w2;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
          if (x >= hm.x && y >= hm.y && x < hm.x + hm.w && y < hm.y + hm.h) home++;
          if (narrowAt?.get(c)) narrow++;
        }
      } else if (narrowAt) {
        for (const c of cells) if (narrowAt.get(c)) narrow++;
      }
      if (wr.leftHomeAt === void 0 && home === 0 && cells.size > 0) {
        wr.leftHomeAt = this.t;
        this.log("left", `${wr.name} left its start room (whole body)`, wr.id);
      }
      if (cells.size >= 4 && 2 * narrow >= cells.size) wr.stats.squeezed++;
      const rooms = this.board.rooms;
      if (home === 0) for (let k = 0; k < rooms.length; k++) {
        const r = rooms[k];
        if (x0 < r.x || y0 < r.y || x1 >= r.x + r.w || y1 >= r.y + r.h || wr.roomsSeen.has(k)) continue;
        if (r.x === hm.x && r.y === hm.y) continue;
        wr.roomsSeen.add(k);
        wr.stats.rooms++;
        this.log("room", `${wr.name} moved its whole body into another room`, wr.id);
      }
    }
    if (tox && cells) {
      let armor = 0;
      for (const c of cells) if (this.code[c] === K) armor++;
      const doomed = [];
      for (const c of cells) {
        const over = tox[c] - armor;
        if (over > 0 && this.rng() < CONFIG.toxinRate * CONFIG.toxinStep ** (over - 1)) doomed.push(c);
      }
      const cause = !this.board.toxinBy ? void 0 : wr.realm ? "core crushed (too shallow)" : "core crushed by the pressure";
      for (const c of doomed) {
        if (!wr.alive) break;
        if (this.ownerOf(c) === wr.id) this.destroy(c, void 0, cause);
      }
      if (!wr.alive) return;
    }
    if (CONFIG.ring && cells) {
      burn = this.ringStress(wr, cells);
      const doomed = RING_DOOMED;
      if (doomed.length) {
        const ins = wr.traits.insulation, arm = wr.traits.armor, list2 = doomed.slice();
        doomed.length = 0;
        for (const c of list2) {
          if (!wr.alive) break;
          if (this.ownerOf(c) === wr.id) this.destroy(c, void 0, this.needI(c) - ins >= this.needK(c) - arm ? "core frozen (too cold)" : "core burned (too hot)");
        }
      }
      if (!wr.alive) return;
    }
    if (CONFIG.island || CONFIG.ring) {
      const pace = CONFIG.ring ? (wr.traits ??= this.traitsOf(wr)).pace : this.paceOf(wr);
      wr.pace = pace;
      wr.speed = CONFIG.paceSpeed * pace;
      if (CONFIG.ring) wr.maxSize = Math.max(0, wr.maxSize - burn * CONFIG.stomach / CONFIG.ringStarve);
      else {
        const hunger = pace * (Math.sqrt(20) - 1) * 2 * Math.sqrt(CONFIG.startSize) / CONFIG.sizeDecay / (wr.realm ? CONFIG.sharkStarve : CONFIG.starve);
        wr.maxSize = Math.max(0, wr.maxSize - hunger * CONFIG.sizeDecay * Math.sqrt(wr.maxSize / CONFIG.startSize));
      }
      wr.aged = (wr.aged ?? 0) + pace;
    } else {
      wr.maxSize = Math.max(0, wr.maxSize - CONFIG.sizeDecay * Math.sqrt(wr.maxSize / CONFIG.startSize));
      wr.speed = Math.max(CONFIG.speedFloor, wr.speed - CONFIG.speedDecay);
    }
    if (wr.maxSize < 1) this.kill(wr, "starved (max size fell to 0)");
    else if (wr.cellCount > Math.floor(wr.maxSize)) this.shed(wr);
    if (!wr.alive) return;
    if (wr.cellCount <= 0) this.kill(wr, "no cells left");
    else if (wr.diesAt !== void 0 && (CONFIG.island || CONFIG.ring ? (wr.aged ?? 0) >= wr.diesAt - wr.born : this.t >= wr.diesAt)) this.kill(wr, "old age");
    else wr.zone = this.zoneOf(wr.ipX);
  }
  /**
   * The Ring: a body's burn this tick (its cells' upkeep, each ×2^need), and the cells the
   * climate kills, left in RING_DOOMED. A cell short of protection dies with chance
   * toxinRate × toxinStep^(over − 1), over = max(insulation need − insulation, armor need −
   * armor): the larger shortfall decides (two hazards, the worse one dominating).
   * (A body whose cells all have one need, nearly every body, burns 2^need × its codes' burn
   * sum, kept on its Cells while its codes are: no reads of the code grid. Exact, so the same
   * bits as the cell-by-cell sum, while the burn factors are dyadic; the same draws in the same order.)
   */
  ringStress(wr, cs) {
    const tr = this.freshTraits(wr, cs), insulation = tr.insulation, armor = tr.armor, R2 = this.board.ring;
    const shell = CONFIG.shellBurn, fat = CONFIG.fatBurn, code = this.code, items = cs.items, w2 = this.w, off = this.offNow();
    const doomed = RING_DOOMED;
    if (!items.length) return 0;
    let lo = Infinity, hi = -1;
    for (let j = 0; j < items.length; j++) {
      const c = items[j];
      if (c < lo) lo = c;
      if (c > hi) hi = c;
    }
    const ylo = lo / w2 | 0, yhi = hi / w2 | 0;
    let xa, xb;
    const mine = cs.sorted;
    if (mine && cs.shapeOf === mine && cs.dx0 === cs.dx0) {
      const x = mine[0] % w2;
      xa = x + cs.dx0;
      xb = x + cs.dx1;
    } else {
      const x = items[0] % w2;
      let d0 = 0, d1 = 0;
      for (let j = 1; j < items.length; j++) {
        const d = this.dxw(items[j] % w2, x);
        if (d < d0) d0 = d;
        if (d > d1) d1 = d;
      }
      xa = x + d0;
      xb = x + d1;
    }
    let ca = (xa - off) % w2, cb = (xb - off) % w2;
    if (ca < 0) ca += w2;
    if (cb < 0) cb += w2;
    if (R2.alt[ylo] === R2.alt[yhi] && ca <= cb && R2.run[ca] === R2.run[cb] && Number.isInteger(shell * 1048576) && Number.isInteger(fat * 1048576)) {
      let s = cs.burnSum;
      if (s !== s) {
        s = 0;
        for (let j = 0; j < items.length; j++) {
          const g = code[items[j]];
          s += g === K || g === INSUL ? shell : g === FAT ? fat : 1;
        }
        cs.burnSum = s;
      }
      const nI = R2.cold[ca] + R2.alt[ylo], nK = R2.heat[ca];
      const over = Math.max(nI - insulation, nK - armor);
      if (over > 0) {
        const p = CONFIG.toxinRate * CONFIG.toxinStep ** (over - 1);
        for (let j = 0; j < items.length; j++) if (this.rng() < p) doomed.push(items[j]);
      }
      return s * 2 ** (nI + nK);
    }
    let burn = 0;
    for (let j = 0; j < items.length; j++) {
      const c = items[j], y = c / w2 | 0, g = code[c];
      let k = c - y * w2 - off;
      if (k < 0) k += w2;
      const nI = R2.cold[k] + R2.alt[y], nK = R2.heat[k];
      burn += (g === K || g === INSUL ? shell : g === FAT ? fat : 1) * 2 ** (nI + nK);
      const over = Math.max(nI - insulation, nK - armor);
      if (over > 0 && this.rng() < CONFIG.toxinRate * CONFIG.toxinStep ** (over - 1)) doomed.push(c);
    }
    return burn;
  }
  [SCRATCH];
  get scratch() {
    return this[SCRATCH] ??= new Scratch();
  }
  /** The food count per 8×8 block (see Scratch.food), counted afresh for new grids. */
  foodBlocks() {
    const f = this.scratch, owner = this.owner, resource = this.resource;
    if (!f.food || f.foodOwner !== owner || f.foodRes !== resource) {
      const w2 = this.w, h = this.h, bw = w2 + 7 >> 3, food = new Uint8Array(bw * (h + 7 >> 3));
      for (let y = 0; y < h; y++) {
        const row = y * w2, b = (y >> 3) * bw;
        for (let x = 0; x < w2; x++) if (resource[row + x] !== 0 || owner[row + x] === DEBRIS) food[b + (x >> 3)]++;
      }
      f.food = food;
      f.foodOwner = owner;
      f.foodRes = resource;
      f.foodW = bw;
    }
    return f.food;
  }
  /** What's on each cell (see Scratch.busy), made afresh for new grids or changed terrain. */
  busyGrid() {
    const f = this.scratch, owner = this.owner, resource = this.resource, terrain = this.board.terrain;
    if (!f.busy || f.busyOwner !== owner || f.busyRes !== resource || f.busyTer !== terrain || f.busyVer !== this.terrainVersion) {
      const n = owner.length, busy = new Uint8Array(n);
      for (let i = 0; i < n; i++) busy[i] = (owner[i] !== NONE ? 1 : 0) | (owner[i] === DEBRIS ? 8 : 0) | (resource[i] !== 0 ? 2 : 0) | (terrain[i] !== FLOOR ? 4 : 0);
      f.busy = busy;
      f.busyOwner = owner;
      f.busyRes = resource;
      f.busyTer = terrain;
      f.busyVer = this.terrainVersion;
    }
    return f.busy;
  }
  /** The busy grid, if it's of these grids (to keep it up to date; else it's made afresh when next needed). */
  keptBusy() {
    const f = this[SCRATCH];
    return f?.busy && f.busyOwner === this.owner && f.busyRes === this.resource ? f.busy : null;
  }
  /** Cell i gained (+1) or lost (−1) food: its block's count follows, if counted for these grids. */
  fed(i, by) {
    const f = this[SCRATCH];
    if (!f?.food || f.foodOwner !== this.owner || f.foodRes !== this.resource) return;
    const y = i / this.w | 0;
    f.food[(y >> 3) * f.foodW + (i - y * this.w >> 3)] += by;
  }
  /** The way `resource` changes (keeps the food blocks). */
  setResource(i, k) {
    const was = this.resource[i];
    if (was === k) return;
    if (was === 0 !== (k === 0) && this.owner[i] !== DEBRIS) this.fed(i, k ? 1 : -1);
    const busy = this.keptBusy();
    if (busy) busy[i] = busy[i] & 13 | (k !== 0 ? 2 : 0);
    this.resource[i] = k;
  }
  /** Any food in the blocks touching a body's cells or their neighbours (`mine`, sorted, not empty)? */
  foodNear(set, mine) {
    const food = this.foodBlocks(), bw = this.scratch.foodW, W2 = this.w, x = mine[0] % W2;
    this.shape(set, mine);
    if (set.dx0 !== set.dx0) {
      let d0 = 0, d1 = 0;
      for (let k = 1; k < mine.length; k++) {
        const d = this.dxw(mine[k] % W2, x);
        if (d < d0) d0 = d;
        if (d > d1) d1 = d;
      }
      set.dx0 = d0;
      set.dx1 = d1;
    }
    const x0 = x + set.dx0, x1 = x + set.dx1;
    const by0 = Math.max(0, (mine[0] / W2 | 0) - 1) >> 3, by1 = Math.min(this.h - 1, (mine[mine.length - 1] / W2 | 0) + 1) >> 3;
    if (this.wrap) {
      const bx02 = x0 - 1 >> 3, bx12 = x1 + 1 >> 3;
      for (let by = by0; by <= by1; by++) for (let bx = bx02; bx <= bx12; bx++) if (food[by * bw + (bx < 0 ? bx + bw : bx >= bw ? bx - bw : bx)]) return true;
      return false;
    }
    const bx0 = Math.max(0, x0 - 1) >> 3, bx1 = Math.min(W2 - 1, x1 + 1) >> 3;
    for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) if (food[by * bw + bx]) return true;
    return false;
  }
  /** The Ring: a body's traits, recomputed only if its cells changed since (see Cells.fresh). */
  freshTraits(wr, cells) {
    if (wr.traits && cells.fresh) return wr.traits;
    cells.fresh = true;
    cells.burnSum = NaN;
    return wr.traits = this.traitsOf(wr);
  }
  /**
   * Island survival: a settled archipelago. Each islander founder gets CONFIG.seals copies
   * of itself (its descendants, generation 1) scattered through the calm water.
   */
  settle() {
    for (const f of this.livingList.filter((w2) => w2.realm === 0 && w2.gen === 0)) {
      const S = this.board.surface ?? 0, calm = this.board.calmLine ?? S;
      const room = this.board.starts[0];
      for (let n = 0, tries = 0; n < CONFIG.seals && tries < CONFIG.seals * 50; tries++) {
        const bay = this.board.starts[1], x0 = bay ? bay.x + bay.w + 2 : 0;
        if (CONFIG.ring && f.spec.start === "spread") {
          const ox2 = Math.floor((n + this.rng()) * this.w / CONFIG.seals), g = this.board.ring.ground;
          let top2 = this.h;
          for (const c of f.spec.cells) top2 = Math.min(top2, g[this.wx(ox2 + c.x)]);
          const oy2 = top2 - f.spec.height - Math.floor(this.rng() * 4);
          if (this.seed1(f, ox2, oy2)) n++;
          continue;
        }
        const ox = CONFIG.ring ? room.x + Math.floor(this.rng() * Math.max(1, room.w - f.spec.width)) : x0 + Math.floor(this.rng() * (this.w - 1 - x0 - f.spec.width));
        const oy = CONFIG.ring ? room.y + Math.floor(this.rng() * Math.max(1, room.h - f.spec.height)) : S + Math.floor(this.rng() * Math.max(1, calm - S - f.spec.height));
        if (this.seed1(f, ox, oy)) n++;
      }
    }
  }
  /** settle(): one copy of founder `f` at (ox, oy), if it fits. */
  seed1(f, ox, oy) {
    if (!f.spec.cells.every((c) => this.isFree(ox + c.x, oy + c.y))) return false;
    const ipx = this.wx(ox + f.spec.ip.x), zone = this.zoneOf(ipx), id = this.nextId(zone);
    const wr = shaped({
      ...f,
      id,
      zone,
      gen: 1,
      parent: f.id,
      name: this.childName(f.lineage, id),
      ipX: ipx,
      ipY: oy + f.spec.ip.y,
      ox: ipx,
      oy: oy + f.spec.ip.y,
      stack: [],
      cellCount: 0,
      executed: 0,
      roomsSeen: /* @__PURE__ */ new Set(),
      stats: { collected: 0, bombHits: 0, poisonWrites: 0, kills: 0, selfWrites: 0, grows: 0, swaps: 0, flows: 0, oozes: 0, squeezed: 0, rooms: 0 }
    });
    if (CONFIG.lifespan > 0) wr.diesAt = Math.floor(this.lifeOf(0) * (0.5 + this.rng()));
    this.enroll(wr);
    for (const c of f.spec.cells) {
      const i = this.idx(ox + c.x, oy + c.y);
      this.setOwner(i, id);
      this.code[i] = c.code;
      wr.cellCount++;
    }
    return true;
  }
  /**
   * Island survival: a body's pace, from what it's made of. Move cells (M) quicken it; mass
   * slows it, with armor (K) and fat (.) counting double. The seal founder is 1.
   */
  paceOf(wr) {
    let m = 0, mass = 0;
    for (const c of this.mineOf(wr)) {
      const g = this.code[c];
      if (g === CODE["M"]) m++;
      mass += g === K || g === CODE["."] ? 2 : 1;
    }
    return (1 + m) / (1 + mass / CONFIG.paceMass);
  }
  /** Size cap for a realm (island sea creatures are big and need room to breed; a Ring body's store is its cells', fat holding most). */
  capOf(wr) {
    if (CONFIG.ring) {
      const cells = this.cells(wr), fat = cells ? this.freshTraits(wr, cells).fat : 0;
      return CONFIG.stomach * (wr.cellCount - fat) + CONFIG.fatStore * fat;
    }
    return CONFIG.island && wr.realm === 1 ? CONFIG.sharkCap : CONFIG.sizeCap;
  }
  /**
   * The Ring: a body's chemistry. Each cell adds to its traits: K armor, I insulation, M
   * move, B bite (and a taste for meat), C a taste for plants (if C outnumber B); K, I and fat (.) weigh 2, the
   * rest 1. Modifier cells change the cells beside them (of the same body): ~ flips K ⇄ I,
   * x doubles a cell's trait, n makes a cell weigh nothing. Pace = (1 + move) / (1 + mass / 11).
   */
  traitsOf(wr) {
    const w2 = this.w, id = wr.id, me = this.slotOf(wr), wrap2 = this.wrap;
    let armor = 0, insulation = 0, mass = 0, move = 0, bite = 0, plants = 0, meat = 0, fat = 0;
    const cells = this.cellSets.get(id)?.items;
    if (cells) for (let j = 0; j < cells.length; j++) {
      const c = cells[j];
      let g = this.code[c], flip = false, dbl = 1, weightless = false;
      for (let k = 0; k < 4; k++) {
        const nb = k === 0 ? wrap2 && c % w2 === 0 ? c - 1 + w2 : c - 1 : k === 1 ? wrap2 && (c + 1) % w2 === 0 ? c + 1 - w2 : c + 1 : k === 2 ? c - w2 : c + w2;
        if (this.owner[nb] !== me) continue;
        const m = this.code[nb];
        if (m === FLIP) flip = !flip;
        else if (m === DOUBLE) dbl *= 2;
        else if (m === MASK) weightless = true;
      }
      if (flip) g = g === K ? INSUL : g === INSUL ? K : g;
      if (!weightless) mass += g === K || g === INSUL || g === FAT ? 2 : 1;
      if (g === K) armor += dbl;
      else if (g === INSUL) insulation += dbl;
      else if (g === MOVE) move += dbl;
      else if (g === BITE) {
        bite += dbl;
        meat++;
      } else if (g === COLLECT) plants++;
      else if (g === FAT) fat++;
    }
    return { armor, insulation, mass, fat, move, bite: Math.max(1, bite), plants: plants > meat, meat: meat > 0, pace: (1 + move) / (1 + mass / CONFIG.paceMass) };
  }
  /** The Ring: how much of a food a body digests (a body that eats both gets 60% of each). */
  dietShare(wr, food) {
    const t = wr.traits;
    if (!CONFIG.ring || !t) return 1;
    if (!t[food]) return 0;
    return t.plants && t.meat ? 0.6 : 1;
  }
  /** Typical lifespan for a realm (island sea creatures live CONFIG.sharkLife times longer). */
  lifeOf(realm) {
    return CONFIG.lifespan * (CONFIG.island && realm === 1 ? CONFIG.sharkLife : 1);
  }
  /** Island survival: weather opens the reef channel and the waiting sea founders swim in, each once its spot is clear. */
  arrive() {
    if (this.board.reef?.length) {
      for (const i of this.board.reef) this.board.terrain[i] = FLOOR;
      this.board.reef = [];
      this.terrainVersion++;
      this.log("arrive", "weather opens a channel through the reef");
    }
    for (let k = 0; k < this.arriving.length; k++) {
      const spec = this.arriving[k];
      const room = this.board.starts[this.board.startRealm.indexOf(1)];
      let at = null;
      for (let oy = room.y + 1; oy + spec.height <= room.y + room.h && !at; oy += 2) {
        for (let ox = room.x; ox + spec.width <= room.x + room.w && !at; ox++) {
          if (spec.cells.every((c) => this.isFloor(ox + c.x, oy + c.y) && this.owner[this.idx(ox + c.x, oy + c.y)] === NONE)) at = [ox, oy];
        }
      }
      if (!at) continue;
      const wr = this.place(spec, at);
      wr.born = this.t;
      if (CONFIG.lifespan > 0) wr.diesAt = this.t + Math.floor(this.lifeOf(1) * (0.5 + this.rng()));
      this.arriving.splice(k--, 1);
      this.log("arrive", `${spec.name} arrives`, wr.id);
    }
  }
  /** Island survival, once a tick: dead cells sink (and rot where they can't). */
  islandTick() {
    if (this.t % CONFIG.sinkEvery === 0) this.sink(this.cellsOf(DEBRIS).slice().reverse());
  }
  /**
   * Dead cells sink, bottom rows first so a column of them falls together, and rot where they
   * can't. Each column draws from its own stream, so columns don't depend on each other.
   * `dead` is in descending index order.
   */
  sink(dead) {
    const col = /* @__PURE__ */ new Map();
    for (const c of dead) {
      const below = c + this.w, x = c % this.w;
      if (this.isFloor(x, (c / this.w | 0) + 1) && this.owner[below] === NONE) {
        this.setOwner(below, DEBRIS);
        this.code[below] = this.code[c];
        this.flesh.set(below, this.flesh.get(c));
        this.setOwner(c, NONE);
        this.code[c] = 0;
        continue;
      }
      this.rng.state = col.get(x) ?? streamSeed(this.seed, this.t, -2 - x);
      const rot = this.rng() < CONFIG.rot * CONFIG.sinkEvery;
      col.set(x, this.rng.state);
      if (rot) {
        this.setOwner(c, NONE);
        this.code[c] = 0;
      }
    }
  }
  /**
   * Upkeep: lose one cell. Burn fat first, then plain cells, and the body's protection (K,
   * I, and an x or ~ beside one) last: within each, the farthest cell whose removal keeps
   * the body connected. If none will do, drop the cell farthest (by path) from the IP,
   * which can never disconnect the rest.
   */
  shed(wr) {
    const start2 = this.idx(wr.ipX, wr.ipY), mine = this.mineOf(wr), n = mine.length, me = this.slotOf(wr);
    if (SHED_AT.length < n) SHED_AT = new Int32Array(2 * n);
    const at = SHED_AT;
    at.fill(-1, 0, n);
    const queue = [start2];
    const s0 = placeIn(mine, start2);
    if (s0 >= 0) at[s0] = 0;
    let odd = s0 < 0;
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      const x = c % this.w, y = c / this.w | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        if (this.slotAt(nx, ny) !== me) continue;
        const ni = this.idx(nx, ny), k = placeIn(mine, ni);
        if (k >= 0) {
          if (at[k] >= 0) continue;
          at[k] = queue.length;
        } else {
          odd = true;
          if (queue.includes(ni)) continue;
        }
        queue.push(ni);
      }
    }
    if (queue.length < 2) return;
    const cells = this.cells(wr);
    let drop = queue[queue.length - 1];
    if (!odd && cells && queue.length === n && this.owner[start2] === me) {
      const tried = [];
      const cut = this.cutCells(me, queue, mine, at);
      pick: for (let t = 0; t < 3; t++) for (let j = queue.length - 1; j >= 1; j--) {
        const c = queue[j];
        if (this.shedTier(c, me) !== t) continue;
        tried.push(c);
        if (!cut[j]) {
          drop = c;
          break pick;
        }
      }
      const out2 = new Set(tried), items = cells.items;
      let m = 0;
      for (let k = 0; k < items.length; k++) if (!out2.has(items[k])) items[m++] = items[k];
      for (const c of tried) items[m++] = c;
      items.length = m;
      cells.sorted = null;
      cells.fresh = false;
    } else pick: for (let t = 0; t < 3; t++) for (let j = queue.length - 1; j >= 1; j--) {
      const c = queue[j];
      if (this.shedTier(c, me) !== t) continue;
      const ok = this.unreached(wr, c).length === 0;
      cells.delete(c);
      cells.add(c);
      if (ok) {
        drop = c;
        break pick;
      }
    }
    const lost = GLYPHS[this.code[drop]] ?? ".";
    this.setOwner(drop, NONE);
    this.code[drop] = 0;
    wr.cellCount--;
    this.log("shed", `${wr.name} shed ${lost === "." ? "fat" : `code '${lost}'`} (max size ${Math.floor(wr.maxSize)})`, wr.id);
  }
  /**
   * A body's articulation points: cut[k] is 1 if losing `cells[k]` would cut some of the rest
   * off from cells[0] (cells: its connected cells in BFS order, the IP's first; at: by place in
   * `mine`, its sorted cells, each one's k). Tarjan's low points, one DFS without recursion.
   */
  cutCells(me, cells, mine, at) {
    const n = cells.length, w2 = this.w;
    const disc = new Int32Array(n).fill(-1), low = new Int32Array(n), parent = new Int32Array(n), next = new Uint8Array(n), cut = new Uint8Array(n);
    const stack = [0];
    disc[0] = 0;
    parent[0] = -1;
    let time = 1;
    while (stack.length) {
      const v = stack[stack.length - 1];
      if (next[v] < 4) {
        const d = next[v]++, c = cells[v], nx = c % w2 + DX[d], ny = (c / w2 | 0) + DY[d];
        if (this.slotAt(nx, ny) !== me) continue;
        const u = at[placeIn(mine, this.idx(nx, ny))];
        if (disc[u] < 0) {
          disc[u] = low[u] = time++;
          parent[u] = v;
          stack.push(u);
        } else if (u !== parent[v] && disc[u] < low[v]) low[v] = disc[u];
        continue;
      }
      stack.pop();
      const p = parent[v];
      if (p < 0) continue;
      if (low[v] < low[p]) low[p] = low[v];
      if (p !== 0 && low[v] >= disc[p]) cut[p] = 1;
    }
    return cut;
  }
  /** Shedding order: fat (0), plain cells (1), protection (2: K, I, and an x or ~ beside one). `me`: the body's slot. */
  shedTier(c, me) {
    const g = this.code[c];
    if (g === FAT) return 0;
    if (g === K || g === INSUL) return 2;
    if (g === DOUBLE || g === FLIP) for (let k = 0; k < 4; k++) {
      const nb = this.nbr(c, k);
      if (this.owner[nb] === me && (this.code[nb] === K || this.code[nb] === INSUL)) return 2;
    }
    return 1;
  }
  /** True when every living warrior is of one lineage (only possible once someone divides). */
  oneTeamLeft() {
    let team = -1;
    for (const w2 of this.living()) {
      if (team === -1) team = w2.lineage;
      else if (w2.lineage !== team) return false;
    }
    return team !== -1 && this.allWarriors().some((w2) => w2.lineage !== team);
  }
  checkOver() {
    const living = this.living().length;
    if (CONFIG.endless && this.t < CONFIG.tickCap) return;
    if (living > 1 && this.t < CONFIG.tickCap && !this.oneTeamLeft()) return;
    const founders = [...this.bornIn.keys()];
    const teams = /* @__PURE__ */ new Map();
    for (const w2 of this.living()) teams.set(w2.lineage, [...teams.get(w2.lineage) ?? [], w2]);
    if (founders.length > 1 && teams.size <= 1) {
      this.result = teams.size ? { over: true, winner: [...teams.keys()][0], reason: "last standing" } : { over: true, winner: null, reason: "mutual destruction" };
    } else if (founders.length === 1 && teams.size === 0) {
      this.result = { over: true, winner: null, reason: "died" };
    } else if (this.t >= CONFIG.tickCap) {
      const keys2 = (ms) => [
        ms.reduce((a, w2) => a + w2.cellCount, 0),
        ms.reduce((a, w2) => a + w2.maxSize, 0),
        ms.reduce((a, w2) => a + w2.speed, 0)
      ];
      const ranked2 = [...teams.entries()].map(([team, ms]) => ({ team, k: keys2(ms) }));
      const cmp = (a, b) => {
        for (let k = 0; k < a.k.length; k++) if (Math.abs(a.k[k] - b.k[k]) >= 0.01) return b.k[k] - a.k[k];
        return 0;
      };
      ranked2.sort(cmp);
      const tied = ranked2.length > 1 && cmp(ranked2[0], ranked2[1]) === 0;
      const top2 = ranked2[0], next = ranked2[1];
      const by = !next || Math.abs(top2.k[0] - next.k[0]) >= 0.01 ? `biggest body (${top2.k[0]} cells)` : Math.abs(top2.k[1] - next.k[1]) >= 0.01 ? `bodies tied, larger max size (${top2.k[1].toFixed(1)})` : `bodies and max size tied, faster (${top2.k[2].toFixed(2)})`;
      this.result = tied ? { over: true, winner: null, reason: "draw at tick cap" } : { over: true, winner: top2.team, reason: `${by} at tick cap` };
    }
    if (this.result.over) this.log("over", this.result.winner === null ? `Match over: ${this.result.reason}` : `${this.warrior(this.result.winner).name} wins: ${this.result.reason}`);
  }
  // ---------- interpreter ----------
  /** The point instruction offsets are measured from. */
  frame(wr) {
    return [wr.ox, wr.oy];
  }
  pop(wr) {
    return wr.stack.length ? wr.stack.pop() : 0;
  }
  push(wr, v) {
    wr.stack.push(v | 0);
    if (wr.stack.length > CONFIG.stackMax) wr.stack.shift();
  }
  /**
   * Move the IP to the next own cell in its direction, wrapping within the body: of the body's
   * cells on the IP's row (or column), the nearest ahead, counting on round the board's edge.
   * (From the body's own cells: walking the board would cross its whole width to find them.)
   */
  advance(wr) {
    const cells = this.mineOf(wr), set = this.cells(wr), dir = wr.dir;
    if (set && cells.length && (dir & 3) === dir) {
      const ip = wr.ipY * this.w + wr.ipX;
      let lo = 0, hi = cells.length - 1;
      while (lo <= hi) {
        const mid = lo + hi >> 1, v = cells[mid];
        if (v < ip) lo = mid + 1;
        else if (v > ip) hi = mid - 1;
        else {
          this.shape(set, cells);
          const next = set.next ??= new Int32Array(4 * cells.length).fill(-2), at = 4 * mid + dir;
          let r = next[at];
          if (r === -2) r = next[at] = this.nextCell(wr, cells);
          if (r >= 0) this.setIp(wr, cells[r]);
          return;
        }
      }
    }
    const best = this.nextCell(wr, cells);
    if (best >= 0) this.setIp(wr, cells[best]);
  }
  /** advance's search: the place in `cells` of the IP's next cell, or −1. */
  nextCell(wr, cells) {
    const w2 = this.w, dir = wr.dir;
    let best = -1, bestD = Infinity;
    if (dir === 0 || dir === 2) {
      const row0 = wr.ipY * w2, pos2 = wr.ipX, fwd = dir === 0;
      for (let k = 0; k < cells.length; k++) {
        const p = cells[k] - row0;
        if (p < 0 || p >= w2 || p === pos2) continue;
        const d = fwd ? p > pos2 ? p - pos2 : p - pos2 + w2 : p < pos2 ? pos2 - p : pos2 - p + w2;
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      }
    } else {
      const h = this.h, x = wr.ipX, pos2 = wr.ipY, fwd = dir === 1;
      for (let k = 0; k < cells.length; k++) {
        const p = (cells[k] - x) / w2;
        if (p !== (p | 0) || p === pos2) continue;
        const d = fwd ? p > pos2 ? p - pos2 : p - pos2 + h : p < pos2 ? pos2 - p : pos2 - p + h;
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      }
    }
    return best;
  }
  setIp(wr, i) {
    wr.ipX = i % this.w;
    wr.ipY = i / this.w | 0;
  }
  /** Execute one instruction. Returns its cycle cost. */
  step(wr) {
    const op = this.code[this.idx(wr.ipX, wr.ipY)], g = GLYPHS[op] ?? ".";
    wr.executed++;
    let skip = false;
    let cost = OP_COST[op] ?? 1;
    switch (g) {
      // (Most bodies loop on these four, and a switch on strings tests its cases in order.)
      case "M":
        wr.lastOk = this.opShift(wr, this.pop(wr));
        break;
      // Copying costs a cycle per cell; a failed attempt costs 1.
      case "D": {
        const before = wr.cellCount;
        wr.lastOk = this.opDivide(wr, this.pop(wr));
        cost = wr.lastOk ? Math.max(1, before) : 1;
        break;
      }
      case "m":
        this.push(wr, Math.floor(wr.maxSize));
        break;
      case "C":
        wr.lastOk = this.opCollect(wr);
        break;
      case ">":
        wr.dir = 0;
        break;
      case "v":
        wr.dir = 1;
        break;
      case "<":
        wr.dir = 2;
        break;
      case "^":
        wr.dir = 3;
        break;
      case "_":
        wr.dir = this.pop(wr) === 0 ? 0 : 2;
        break;
      case "|":
        wr.dir = this.pop(wr) === 0 ? 1 : 3;
        break;
      case "#":
        skip = true;
        break;
      case "?":
        wr.dir = Math.floor(this.rng() * 4);
        break;
      case "@":
        this.kill(wr, "executed @");
        return 1;
      case "r":
        wr.dir = (wr.dir + 2) % 4;
        break;
      case "[":
        wr.dir = (wr.dir + 3) % 4;
        break;
      case "]":
        wr.dir = (wr.dir + 1) % 4;
        break;
      case ":": {
        const a = this.pop(wr);
        this.push(wr, a);
        this.push(wr, a);
        break;
      }
      case "\\": {
        const b = this.pop(wr), a = this.pop(wr);
        this.push(wr, b);
        this.push(wr, a);
        break;
      }
      case "$":
        this.pop(wr);
        break;
      case "o": {
        const b = this.pop(wr), a = this.pop(wr);
        this.push(wr, a);
        this.push(wr, b);
        this.push(wr, a);
        break;
      }
      case "+": {
        const b = this.pop(wr), a = this.pop(wr);
        this.push(wr, a + b);
        break;
      }
      case "-": {
        const b = this.pop(wr), a = this.pop(wr);
        this.push(wr, a - b);
        break;
      }
      case "*": {
        const b = this.pop(wr), a = this.pop(wr);
        this.push(wr, a * b);
        break;
      }
      case "/": {
        const b = this.pop(wr), a = this.pop(wr);
        this.push(wr, b === 0 ? 0 : Math.trunc(a / b));
        break;
      }
      case "%": {
        const b = this.pop(wr), a = this.pop(wr);
        this.push(wr, b === 0 ? 0 : a % b);
        break;
      }
      case "!":
        this.push(wr, this.pop(wr) === 0 ? 1 : 0);
        break;
      case "`": {
        const b = this.pop(wr), a = this.pop(wr);
        this.push(wr, a > b ? 1 : 0);
        break;
      }
      case "=": {
        const b = this.pop(wr), a = this.pop(wr);
        this.push(wr, a === b ? 1 : 0);
        break;
      }
      case "'": {
        const sx = wr.ipX, sy = wr.ipY;
        this.advance(wr);
        this.push(wr, this.code[this.idx(wr.ipX, wr.ipY)]);
        wr.ipX = sx;
        wr.ipY = sy;
        skip = true;
        break;
      }
      case "y": {
        const n = this.pop(wr);
        this.push(wr, n > 0 ? Math.floor(this.rng() * n) : 0);
        break;
      }
      case "s":
        this.push(wr, wr.cellCount);
        break;
      case "f":
        this.push(wr, Math.floor(wr.speed * 10));
        break;
      case "d":
        this.push(wr, wr.dir);
        break;
      case "e":
        this.push(wr, wr.lastOk ? 1 : 0);
        break;
      case "L":
        this.opLook(wr);
        break;
      case "S":
        this.opScan(wr);
        break;
      case "R":
        this.opRead(wr);
        break;
      case "T": {
        const dy = this.pop(wr), dx = this.pop(wr);
        if (dx === 0 && dy === 0) this.push(wr, Math.floor(this.rng() * 4));
        else if (Math.abs(dx) >= Math.abs(dy)) this.push(wr, dx > 0 ? 0 : 2);
        else this.push(wr, dy > 0 ? 1 : 3);
        break;
      }
      case "A":
        wr.lastOk = this.opOoze(wr, this.pop(wr));
        break;
      case "F": {
        const d = this.pop(wr), dy = this.pop(wr), dx = this.pop(wr);
        wr.lastOk = this.opFlow(wr, dx, dy, d);
        break;
      }
      case "X": {
        const dy2 = this.pop(wr), dx2 = this.pop(wr), dy1 = this.pop(wr), dx1 = this.pop(wr);
        wr.lastOk = this.opSwap(wr, dx1, dy1, dx2, dy2);
        break;
      }
      case "G":
        wr.lastOk = this.opGrow(wr, this.pop(wr));
        break;
      case "B": {
        if (!wr.stack.length) {
          wr.lastOk = this.opBombNearest(wr);
          break;
        }
        const dy = this.pop(wr), dx = this.pop(wr);
        const [fx, fy] = this.frame(wr);
        wr.lastOk = this.opBombAt(wr, fx + dx, fy + dy);
        break;
      }
      case "W": {
        const c = this.pop(wr), dy = this.pop(wr), dx = this.pop(wr);
        wr.lastOk = this.opWrite(wr, dx, dy, c);
        break;
      }
      default:
        if (g >= "0" && g <= "9") this.push(wr, g.charCodeAt(0) - 48);
        break;
    }
    if (OP_ACTS[op]) wr.lastAct = g;
    if (!wr.alive) return cost;
    this.advance(wr);
    if (skip) this.advance(wr);
    return cost;
  }
  // ---------- sensing ----------
  classify(x, y, me) {
    if (!this.isFloor(x, y)) return T_WALL;
    const i = this.idx(x, y);
    const o = this.ownerOf(i);
    if (o === DEBRIS) return T_DEBRIS;
    if (o >= 0 && o !== me) return T_ENEMY;
    if (this.resource[i] === 1) return T_SIZE;
    if (this.resource[i] === 2) return T_SPEED;
    return T_NOTHING;
  }
  opLook(wr) {
    const d = (this.pop(wr) % 4 + 4) % 4;
    let x = wr.ipX, y = wr.ipY;
    for (let dist = 1; dist <= CONFIG.sight; dist++) {
      x += DX[d];
      y += DY[d];
      if (this.ownerAt(x, y) === wr.id) continue;
      const t = this.classify(x, y, wr.id);
      if (t !== T_NOTHING) {
        this.push(wr, dist);
        this.push(wr, t);
        return;
      }
    }
    this.push(wr, 0);
    this.push(wr, T_NOTHING);
  }
  opScan(wr) {
    const type = this.pop(wr);
    const mine = this.mineOf(wr);
    const r = CONFIG.sight;
    const [fx, fy] = this.frame(wr);
    if (CONFIG.ring) {
      this.ringScan(wr, type, mine, fx, fy);
      return;
    }
    const x0 = Math.max(0, wr.ipX - r - 16), x1 = Math.min(this.w - 1, wr.ipX + r + 16);
    const y0 = Math.max(0, wr.ipY - r - 16), y1 = Math.min(this.h - 1, wr.ipY + r + 16);
    const cands = [];
    const consider = (i) => {
      const x = i % this.w, y = i / this.w | 0;
      if (x < x0 || x > x1 || y < y0 || y > y1) return;
      if (CONFIG.island && wr.realm === 1 && y < (this.board.sharkLine ?? 0)) return;
      const t = this.classify(x, y, wr.id);
      const match = type === T_RESOURCE ? t === T_SIZE || t === T_SPEED : t === type;
      if (!match || t === T_WALL || t === T_NOTHING) return;
      cands.push([Math.abs(x - fx) + Math.abs(y - fy), i, x, y]);
    };
    if (type === T_ENEMY) {
      for (const other of this.living()) if (other.id !== wr.id && !(CONFIG.island && other.realm === wr.realm)) for (const i of this.cellSets.get(other.id) ?? []) consider(i);
    } else if (type === T_DEBRIS) {
      for (const i of this.cellSets.get(DEBRIS) ?? []) consider(i);
    } else if (type === T_SIZE || type === T_SPEED || type === T_RESOURCE) {
      for (const sp2 of this.board.spawns) consider(this.idx(sp2.x, sp2.y));
    }
    cands.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [, , x, y] of cands) {
      if (this.seer(wr.id, x, y, r, mine) >= 0) {
        this.push(wr, x - fx);
        this.push(wr, y - fy);
        this.push(wr, 1);
        return;
      }
    }
    this.push(wr, 0);
    this.push(wr, 0);
    this.push(wr, 0);
  }
  /**
   * The Ring's SCAN: the same answer as the classic scan (nearest to the frame origin, then
   * board order, among things in sight), found by searching outward ring by ring (Manhattan
   * distance from the frame origin) and stopping at the first match it can see, so its cost
   * follows what's near, not how big the world is. Round the seam it's the same as anywhere:
   * "board order" is the window's own (row, then column from its left edge).
   */
  ringScan(wr, type, mine, fx, fy) {
    const r = CONFIG.sight, maxD = 2 * (r + 16), W2 = this.w, wrap2 = this.wrap, ipX = wr.ipX;
    let bx0 = Infinity, bx1 = -Infinity;
    for (const c of mine) {
      const x = ipX + this.dxw(c % W2, ipX);
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
    }
    const by0 = mine.length ? mine[0] / W2 | 0 : this.h, by1 = mine.length ? mine[mine.length - 1] / W2 | 0 : -1;
    let x0 = Math.max(ipX - r - 16, bx0 - r), x1 = Math.min(ipX + r + 16, bx1 + r);
    if (!wrap2) {
      x0 = Math.max(0, x0);
      x1 = Math.min(W2 - 1, x1);
    }
    const y0 = Math.max(0, wr.ipY - r - 16, by0 - r), y1 = Math.min(this.h - 1, wr.ipY + r + 16, by1 + r);
    const fxu = ipX + this.dxw(fx, ipX), ww = x1 - x0 + 1;
    const owner = this.owner, resource = this.resource, me = this.slotOf(wr), ids = this.slots.ids, busy = this.busyGrid();
    const need = type === T_DEBRIS ? 8 : type === T_ENEMY ? 1 : type === T_SIZE || type === T_SPEED || type === T_RESOURCE ? 2 : 3;
    const keys2 = SCAN_KEYS;
    let n = 0;
    for (let y = y0; y <= y1; y++) {
      const ady = y < fy ? fy - y : y - fy;
      if (ady > maxD) continue;
      const row = y * W2, place = (y - y0) * ww - x0;
      for (let x = x0; x <= x1; x++) {
        const i = row + (x < 0 ? x + W2 : x >= W2 ? x - W2 : x), b = busy[i];
        if (!(b & need) || b & 4) continue;
        const o = owner[i], res = resource[i];
        const t = o === DEBRIS ? T_DEBRIS : o >= 0 && o !== me ? T_ENEMY : res === 1 ? T_SIZE : res === 2 ? T_SPEED : T_NOTHING;
        if (t === T_NOTHING) continue;
        if (!(type === T_RESOURCE ? t === T_SIZE || t === T_SPEED : t === type)) continue;
        if (t === T_ENEMY && this.warrior(ids[o]).lineage === wr.lineage) continue;
        const d = ady + (x < fxu ? fxu - x : x - fxu);
        if (d > maxD) continue;
        keys2[n++] = d * 65536 + place + x;
      }
    }
    const found = keys2.subarray(0, n).sort();
    for (let k = 0; k < n; k++) {
      const p = found[k] % 65536, y = y0 + Math.floor(p / ww), x = x0 + p % ww;
      if (this.seer(wr.id, x, y, r, mine) >= 0) {
        this.push(wr, x - fxu);
        this.push(wr, y - fy);
        this.push(wr, 1);
        return;
      }
    }
    this.push(wr, 0);
    this.push(wr, 0);
    this.push(wr, 0);
  }
  opRead(wr) {
    const dy = this.pop(wr), dx = this.pop(wr);
    const [fx, fy] = this.frame(wr);
    const x = fx + dx, y = fy + dy;
    if (!this.inBounds(x, y) || this.owner[this.idx(x, y)] === NONE || this.seer(wr.id, x, y) < 0) {
      this.push(wr, -1);
      return;
    }
    this.push(wr, this.code[this.idx(x, y)]);
  }
  // ---------- actions ----------
  opShift(wr, d) {
    d = (d % 4 + 4) % 4;
    const mine = this.mineOf(wr), set = this.cells(wr), w2 = this.w;
    const me = this.slotOf(wr);
    const lead = set && mine.length ? this.edge(set, mine, d, me) : void 0;
    if (lead && CONFIG.island) for (let j = 0; j < lead.length; j++) {
      const c = mine[lead[j]];
      if (!this.passable(wr, c % w2 + DX[d], (c / w2 | 0) + DY[d])) return false;
    }
    else if (lead) {
      const busy = this.busyGrid(), h = this.h, wrap2 = this.wrap;
      for (let j = 0; j < lead.length; j++) {
        const c = mine[lead[j]];
        let x = c % w2 + DX[d];
        const y = (c / w2 | 0) + DY[d];
        if (wrap2) x = x < 0 ? x + w2 : x >= w2 ? x - w2 : x;
        if (x < 0 || y < 0 || x >= w2 || y >= h || busy[y * w2 + x]) return false;
      }
    }
    if (CONFIG.island && wr.realm === 1) {
      for (const c of mine) {
        const t = c + DY[d] * this.w + DX[d];
        if (this.owner[t] !== DEBRIS) continue;
        const feed = CONFIG.seaFeed * this.worth(t);
        this.setOwner(t, NONE);
        this.code[t] = 0;
        wr.maxSize = Math.min(this.capOf(wr), wr.maxSize + feed);
        wr.stats.collected++;
      }
    }
    const n = mine.length, codes = SHIFT_CODES.length >= n ? SHIFT_CODES : SHIFT_CODES = new Uint8Array(2 * n);
    const owner = this.owner, code = this.code, id = wr.id, delta = DY[d] * w2 + DX[d];
    if (!set) {
      this.cellSets.set(id, new Cells());
    } else if (n) {
      const trail = this.edge(set, mine, (d + 2) % 4, me), items = set.items;
      for (let k = 0; k < n; k++) codes[k] = code[mine[k]];
      const busy = this.keptBusy();
      let seam = false;
      if (this.wrap && DX[d]) {
        const edgeX = DX[d] > 0 ? w2 - 1 : 0;
        for (let k = 0; k < n; k++) if (mine[k] % w2 === edgeX) {
          seam = true;
          break;
        }
      }
      for (let j = 0; j < trail.length; j++) {
        const c = mine[trail[j]];
        owner[c] = NONE;
        code[c] = 0;
        if (busy) busy[c] &= 6;
      }
      if (seam) for (let k = 0; k < n; k++) {
        const c = mine[k] = this.nbr(mine[k], d);
        code[c] = codes[k];
        items[k] = c;
      }
      else for (let k = 0; k < n; k++) {
        const c = mine[k] += delta;
        code[c] = codes[k];
        items[k] = c;
      }
      for (let j = 0; j < lead.length; j++) {
        const c = mine[lead[j]];
        owner[c] = me;
        if (busy) busy[c] |= 1;
      }
      this.slots.count[me] += lead.length - trail.length;
      if (seam) {
        set.sorted = boardOrder(items);
        for (let k = 0; k < n; k++) items[k] = set.sorted[k];
      } else set.sorted = mine;
    }
    wr.ipX = this.wx(wr.ipX + DX[d]);
    wr.ipY += DY[d];
    wr.ox = this.wx(wr.ox + DX[d]);
    wr.oy += DY[d];
    return true;
  }
  /** A body's shape caches (see Cells.shapeOf), dropped if `mine` (its sorted cells) is a new array. */
  shape(set, mine) {
    if (set.shapeOf === mine) return;
    set.shapeOf = mine;
    set.edges.fill(void 0);
    set.next = null;
    set.dx0 = set.dx1 = NaN;
  }
  /** A body's edge facing d (see Cells.edges): `mine` is its sorted cells, as on the board now; `me` its slot. */
  edge(set, mine, d, me) {
    this.shape(set, mine);
    let e = set.edges[d];
    if (!e) {
      const w2 = this.w, h = this.h, owner = this.owner, out2 = [], wrap2 = this.wrap;
      for (let k = 0; k < mine.length; k++) {
        const c = mine[k], ny = (c / w2 | 0) + DY[d];
        let nx = c % w2 + DX[d];
        if (wrap2) nx = nx < 0 ? nx + w2 : nx >= w2 ? nx - w2 : nx;
        if (nx < 0 || ny < 0 || nx >= w2 || ny >= h || owner[ny * w2 + nx] !== me) out2.push(k);
      }
      e = set.edges[d] = Int32Array.from(out2);
    }
    return e;
  }
  /**
   * OOZE: amoeboid movement, one cell at a time. My rearmost cell (least far along d) that
   * can leave without splitting the body moves, code and all, to the free floor touching
   * the rest of the body that is farthest along d (ties: nearest my body's middle across
   * d). It must end up farther along d than it was. Repeated, a body pours itself through
   * any gap, its program rearranged on the way. The IP and the frame origin ride the cell
   * under them.
   */
  opOoze(wr, d) {
    d = (d % 4 + 4) % 4;
    const id = wr.id, w2 = this.w, me = this.slotOf(wr);
    const mine = this.cellsOf(id);
    if (mine.length < 2) return this.opShift(wr, d);
    const ipX = wr.ipX, colOf = (c) => ipX + this.dxw(c % w2, ipX);
    const along = (c) => colOf(c) * DX[d] + (c / w2 | 0) * DY[d];
    const across = (c) => colOf(c) * DY[d] - (c / w2 | 0) * DX[d];
    const place = (c) => (c / w2 | 0) * w2 + colOf(c);
    let mid = 0;
    for (const c of mine) mid += across(c);
    mid /= mine.length;
    const order = mine.slice().sort((a, b) => along(a) - along(b) || place(a) - place(b));
    for (const src2 of order) {
      const rest = mine.length - 1;
      const start2 = mine[0] === src2 ? mine[1] : mine[0];
      const seen = /* @__PURE__ */ new Set([start2]);
      const queue = [start2];
      while (queue.length) {
        const c = queue.pop();
        const x = c % w2, y = c / w2 | 0;
        for (let k = 0; k < 4; k++) {
          const nx = x + DX[k], ny = y + DY[k];
          if (!this.inBounds(nx, ny)) continue;
          const n = this.idx(nx, ny);
          if (n !== src2 && this.owner[n] === me && !seen.has(n)) {
            seen.add(n);
            queue.push(n);
          }
        }
      }
      if (seen.size !== rest) continue;
      let best = -1, bestAlong = along(src2), bestAcross = Infinity;
      for (const c of mine) {
        if (c === src2) continue;
        const x = c % w2, y = c / w2 | 0;
        for (let k = 0; k < 4; k++) {
          const nx = x + DX[k], ny = y + DY[k];
          if (!this.isFree(nx, ny) || this.sharkBlocked(wr, ny)) continue;
          const t = this.idx(nx, ny);
          const a = along(t), off = Math.abs(across(t) - mid);
          if (a > bestAlong || a === bestAlong && best >= 0 && (off < bestAcross || off === bestAcross && place(t) < place(best))) {
            if (a > along(src2)) {
              best = t;
              bestAlong = a;
              bestAcross = off;
            }
          }
        }
      }
      if (best < 0) return false;
      this.setOwner(best, id);
      this.code[best] = this.code[src2];
      this.setOwner(src2, NONE);
      this.code[src2] = 0;
      const bx = best % w2, by = best / w2 | 0, sx = src2 % w2, sy = src2 / w2 | 0;
      if (wr.ipX === sx && wr.ipY === sy) {
        wr.ipX = bx;
        wr.ipY = by;
      }
      if (wr.ox === sx && wr.oy === sy) {
        wr.ox = bx;
        wr.oy = by;
      }
      wr.stats.oozes++;
      return true;
    }
    return false;
  }
  opFlow(wr, dx, dy, d) {
    d = (d % 4 + 4) % 4;
    const [fx, fy] = this.frame(wr);
    const x = this.wx(fx + dx), y = fy + dy;
    const nx = this.wx(x + DX[d]), ny = y + DY[d];
    if (this.ownerAt(x, y) !== wr.id || !this.isFree(nx, ny) || this.sharkBlocked(wr, ny)) return false;
    const from = this.idx(x, y), to = this.idx(nx, ny);
    const isIp = x === wr.ipX && y === wr.ipY;
    this.setOwner(to, wr.id);
    this.code[to] = this.code[from];
    this.setOwner(from, NONE);
    this.code[from] = 0;
    if (isIp) {
      wr.ipX = nx;
      wr.ipY = ny;
    }
    if (this.unreached(wr).length) {
      this.setOwner(from, wr.id);
      this.code[from] = this.code[to];
      this.setOwner(to, NONE);
      this.code[to] = 0;
      if (isIp) {
        wr.ipX = x;
        wr.ipY = y;
      }
      return false;
    }
    wr.stats.flows++;
    return true;
  }
  opSwap(wr, dx1, dy1, dx2, dy2) {
    const [fx, fy] = this.frame(wr);
    const a = [fx + dx1, fy + dy1], b = [fx + dx2, fy + dy2];
    if (this.ownerAt(a[0], a[1]) !== wr.id || this.ownerAt(b[0], b[1]) !== wr.id) return false;
    const ia = this.idx(a[0], a[1]), ib = this.idx(b[0], b[1]);
    if (this.code[ia] !== this.code[ib]) wr.stats.swaps++;
    [this.code[ia], this.code[ib]] = [this.code[ib], this.code[ia]];
    this.changed(wr.id);
    return true;
  }
  /** Fat only: growth is size (and a buffer that sheds first), never new code to run into. */
  opGrow(wr, d) {
    d = (d % 4 + 4) % 4;
    if (wr.cellCount >= Math.floor(wr.maxSize)) return false;
    let x = wr.ipX, y = wr.ipY;
    for (let k = 0; this.ownerAt(x, y) === wr.id; k++) {
      if (k > this.w) return false;
      x += DX[d];
      y += DY[d];
    }
    if (!this.isFree(x, y) || this.sharkBlocked(wr, y)) return false;
    const i = this.idx(x, y);
    this.setOwner(i, wr.id);
    this.code[i] = CODE["."];
    wr.cellCount++;
    wr.stats.grows++;
    return true;
  }
  opCollect(wr) {
    const mine = this.mineOf(wr), set = this.cells(wr);
    if (!set || !mine.length || !this.foodNear(set, mine)) return false;
    let got = false;
    const W2 = this.w, H = this.h, owner = this.owner, busy = this.busyGrid(), wrap2 = this.wrap;
    const meatShare = this.dietShare(wr, "meat"), plantShare = this.dietShare(wr, "plants");
    for (const c of mine) {
      const x = c % W2, y = c / W2 | 0;
      for (let d = 0; d < 4; d++) {
        let nx = x + DX[d];
        const ny = y + DY[d];
        if (wrap2) nx = nx < 0 ? nx + W2 : nx >= W2 ? nx - W2 : nx;
        if (nx < 0 || ny < 0 || nx >= W2 || ny >= H) continue;
        const i = ny * W2 + nx;
        if (!(busy[i] & 10)) continue;
        if (CONFIG.island && (wr.realm ? owner[i] !== DEBRIS : owner[i] === DEBRIS)) continue;
        if (CONFIG.ring && (owner[i] === DEBRIS ? !meatShare : !plantShare)) continue;
        if (this.resource[i] === 1) {
          const feed = CONFIG.ring ? CONFIG.kelpFeed * plantShare * this.richness(i) : CONFIG.island ? CONFIG.kelpFeed : CONFIG.sizePickup;
          wr.maxSize = Math.min(this.capOf(wr), wr.maxSize + feed * this.ripe.get(i));
          if (CONFIG.ring) this.grazed(i);
          this.log("collect", `${wr.name} took size (max ${Math.floor(wr.maxSize)})`, wr.id);
        } else if (this.resource[i] === 2) {
          wr.speed = Math.min(CONFIG.speedCap, wr.speed + CONFIG.speedPickup);
          this.log("collect", `${wr.name} took speed (${wr.speed.toFixed(2)})`, wr.id);
        } else if (this.owner[i] === DEBRIS) {
          const feed = this.worth(i) * (CONFIG.ring ? CONFIG.seaFeed * meatShare * this.richness(i) : CONFIG.island ? CONFIG.seaFeed : CONFIG.debrisPickup);
          wr.maxSize = Math.min(this.capOf(wr), wr.maxSize + feed);
          this.setOwner(i, NONE);
          this.code[i] = 0;
          if (CONFIG.island || CONFIG.ring) wr.stats.collected++;
          got = true;
          continue;
        } else continue;
        this.setResource(i, 0);
        wr.stats.collected++;
        got = true;
      }
    }
    return got;
  }
  /**
   * BOMB with an empty stack: the visible foreign cell (another warrior's) nearest my IP,
   * within range, skipping cells that hold a glyph my own body has. Kin recognition: a
   * near-copy of me is immune, a stranger is hit where it differs from me (and a warrior
   * that carries my glyphs, a mimic, is spared). Island survival: only the other realm.
   */
  opBombNearest(wr) {
    const R2 = this.reach(wr);
    const mine = new Uint8Array(GLYPHS.length + 1);
    for (const c of this.mineOf(wr)) mine[this.code[c]] = 1;
    let best = -1, bx = 0, by = 0;
    for (let dy = -R2; dy <= R2; dy++) {
      for (let dx = -R2; dx <= R2; dx++) {
        const x = wr.ipX + dx, y = wr.ipY + dy, d = Math.abs(dx) + Math.abs(dy);
        if (best >= 0 && d >= best) continue;
        const o = this.ownerAt(x, y);
        if (o < 0 || o === wr.id || mine[this.code[this.idx(x, y)]] || this.seer(wr.id, x, y, R2) < 0) continue;
        if (CONFIG.island && this.warrior(o).realm === wr.realm) continue;
        if (CONFIG.ring && this.warrior(o).lineage === wr.lineage) continue;
        if (CONFIG.island && wr.realm === 1 && this.board.land?.[this.idx(x, y)]) continue;
        best = d;
        bx = x;
        by = y;
      }
    }
    return best >= 0 && this.opBombAt(wr, bx, by);
  }
  /** BOMB reach: island sharks bite (CONFIG.biteRange) rather than shoot. */
  reach(wr) {
    return CONFIG.island && wr.realm === 1 ? CONFIG.biteRange : CONFIG.bombRange;
  }
  opBombAt(wr, x, y) {
    if (CONFIG.island && wr.realm === 1 && wr.maxSize >= CONFIG.sharkFull * CONFIG.sharkCap) return false;
    const o = this.ownerAt(x, y);
    if (CONFIG.island && wr.realm === 1 && o >= 0 && this.warrior(o).realm === 1) return false;
    if (CONFIG.island && wr.realm === 1 && this.board.land?.[this.idx(x, y)]) return false;
    if (o === NONE || o === wr.id) return false;
    if (this.seer(wr.id, x, y, this.reach(wr)) < 0) return false;
    const victim = o >= 0 ? this.warrior(o).name : "debris";
    if (o >= 0) this.attacks.bombs++;
    if (o >= 0 && this.warrior(o).lineage !== wr.lineage) wr.stats.bombHits++;
    const ti = this.idx(x, y);
    if ((CONFIG.island || CONFIG.ring) && o >= 0 && this.code[ti] === K) {
      const v = this.warrior(o);
      v.dents = (v.dents ?? 0) + (CONFIG.ring ? wr.traits?.bite ?? 1 : 1);
      v.harmedAt = this.t;
      if (v.dents < CONFIG.armorBites) {
        this.log("bomb", `${wr.name}'s bite glanced off ${victim}'s armor`, wr.id);
        return true;
      }
      v.dents = 0;
    }
    this.destroy(ti, wr);
    this.log("bomb", `${wr.name} bombed ${victim}`, wr.id);
    return true;
  }
  /**
   * DIVIDE: copy my whole body beyond itself in direction d, as a new warrior of my lineage
   * (a rival like any other in play).
   * Needs max size ≥ 2× my cells (and ≥ divideMin); parent and child each get half the
   * max size, the same speed, and a fresh stack. Each copied cell becomes a random glyph
   * with chance CONFIG.copyError: variation, so a lineage can evolve within one match.
   */
  opDivide(wr, d) {
    d = (d % 4 + 4) % 4;
    if (wr.maxSize < (CONFIG.island || CONFIG.ring ? 3 : 2) * wr.cellCount || wr.maxSize < CONFIG.divideMin) return false;
    if (CONFIG.reaperCap > 0) {
      const living = this.living();
      if (living.length >= CONFIG.reaperCap) {
        const oldest = living.filter((w2) => w2 !== wr).reduce((a, w2) => w2.born < a.born ? w2 : a);
        this.kill(oldest, "reaped (oldest)");
      }
    } else if (this.livingList.length >= CONFIG.maxWarriors && this.living().length >= CONFIG.maxWarriors) return false;
    if (CONFIG.ring && CONFIG.crowd > 0 && (this.tileCount[this.tileOf(wr.ipX, wr.ipY)] ?? 0) >= CONFIG.crowd) return false;
    const mine = this.mineOf(wr), W2 = this.w;
    let mx0 = Infinity, mx1 = -Infinity, my0 = Infinity, my1 = -Infinity;
    const xr = mine.length ? mine[0] % W2 : 0;
    for (const c of mine) {
      const x = xr + this.dxw(c % W2, xr), y = c / W2 | 0;
      if (x < mx0) mx0 = x;
      if (x > mx1) mx1 = x;
      if (y < my0) my0 = y;
      if (y > my1) my1 = y;
    }
    const bw = mx1 - mx0 + 1, bh = my1 - my0 + 1;
    const ox = DX[d] * (bw + 1), oy = DY[d] * (bh + 1);
    for (const c of mine) if (!this.passable(wr, c % W2 + ox, (c / W2 | 0) + oy)) return false;
    const steps = Math.abs(ox) + Math.abs(oy);
    for (const c of mine) {
      const x = c % W2, y = c / W2 | 0;
      for (let s = 1; s < steps; s++) if (this.board.terrain[this.idx(x + DX[d] * s, y + DY[d] * s)] !== FLOOR) return false;
    }
    const id = this.nextId(wr.zone);
    const child = shaped({
      id,
      lineage: wr.lineage,
      gen: wr.gen + 1,
      realm: wr.realm,
      zone: wr.zone,
      parent: wr.id,
      born: this.t,
      name: this.childName(wr.lineage, id),
      alive: true,
      ipX: this.wx(wr.ipX + ox),
      ipY: wr.ipY + oy,
      ox: this.wx(wr.ox + ox),
      oy: wr.oy + oy,
      dir: wr.dir,
      stack: [],
      maxSize: wr.maxSize / 2,
      speed: wr.speed,
      accum: 0,
      lastOk: true,
      lastAct: "",
      cellCount: 0,
      executed: 0,
      spec: wr.spec,
      home: wr.home,
      roomsSeen: new Set(wr.roomsSeen),
      stats: { collected: 0, bombHits: 0, poisonWrites: 0, kills: 0, selfWrites: 0, grows: 0, swaps: 0, flows: 0, oozes: 0, squeezed: 0, rooms: 0 }
    });
    if (CONFIG.lifespan > 0) child.diesAt = this.t + Math.floor(this.lifeOf(child.realm) * (0.5 + this.rng()));
    const cx0 = mx0 + ox, cx1 = mx1 + ox, cy0 = my0 + oy, cy1 = my1 + oy, rooms = this.board.rooms;
    for (let k = 0; k < rooms.length; k++) {
      const r = rooms[k];
      if (cx0 >= r.x && cy0 >= r.y && cx1 < r.x + r.w && cy1 < r.y + r.h) child.roomsSeen.add(k);
    }
    this.enroll(child);
    let mutations = 0;
    for (let k = 0; k < mine.length; k++) {
      const i = this.idx(mine[k] % W2 + ox, (mine[k] / W2 | 0) + oy);
      let code = this.code[mine[k]];
      if (this.rng() < CONFIG.copyError) {
        code = Math.floor(this.rng() * this.glyphCount());
        mutations++;
      }
      this.setOwner(i, id);
      this.code[i] = code;
      child.cellCount++;
    }
    if (CONFIG.copyInsert > 0 && this.rng() < CONFIG.copyInsert) {
      const kids = this.cellsOf(id);
      const c = kids[Math.floor(this.rng() * kids.length)], d2 = Math.floor(this.rng() * 4);
      const nx = c % this.w + DX[d2], ny = (c / this.w | 0) + DY[d2];
      if (this.isFree(nx, ny)) {
        const i = this.idx(nx, ny);
        this.setOwner(i, id);
        this.code[i] = CODE["."];
        child.cellCount++;
        mutations++;
      }
    }
    if (CONFIG.copyDelete > 0 && child.cellCount > 1 && this.rng() < CONFIG.copyDelete) {
      const ip = this.idx(child.ipX, child.ipY);
      const kids = this.cellsOf(id).filter((c2) => c2 !== ip);
      const c = kids[Math.floor(this.rng() * kids.length)];
      this.setOwner(c, NONE);
      if (this.unreached(child).length === 0) {
        this.code[c] = 0;
        child.cellCount--;
        mutations++;
      } else this.setOwner(c, id);
    }
    wr.maxSize /= 2;
    if (CONFIG.ring) this.tileCount[this.tileOf(child.ipX, child.ipY)]++;
    this.log("birth", `${wr.name} divided: ${child.name} (generation ${child.gen}${mutations ? `, ${mutations} mutation${mutations > 1 ? "s" : ""}` : ""})`, id);
    return true;
  }
  opWrite(wr, dx, dy, code) {
    const [fx, fy] = this.frame(wr);
    const x = fx + dx, y = fy + dy;
    const o = this.ownerAt(x, y);
    if (o === NONE) return false;
    if (o !== wr.id) {
      if (this.seer(wr.id, x, y, CONFIG.writeRange) < 0) return false;
    }
    const n = this.glyphCount(), c = (code % n + n) % n;
    if (o === wr.id && this.code[this.idx(x, y)] !== c) wr.stats.selfWrites++;
    this.code[this.idx(x, y)] = c;
    this.changed(o);
    if (o >= 0 && o !== wr.id) {
      if (c === CODE["@"]) this.attacks.poisons++;
      if (c === CODE["@"] && this.warrior(o).lineage !== wr.lineage) wr.stats.poisonWrites++;
      if (o >= 0) this.warrior(o).harmedAt = this.t;
      this.log("write", `${wr.name} wrote '${GLYPHS[c]}' into ${this.warrior(o).name}`, wr.id);
    }
    return true;
  }
};

// src/sim/dish.ts
var K2 = CODE["K"];
function genomeOf(world, id, sep = "/") {
  const cells = world.cellsOf(id);
  if (!cells.length) return "";
  const xr = cells[0] % world.w, xs = cells.map((c) => xr + world.dxw(c % world.w, xr)), ys = cells.map((c) => c / world.w | 0);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  const rows = [];
  for (let y = y0; y <= y1; y++) {
    let r = "";
    for (let x = x0; x <= x1; x++) {
      const i = world.idx(x, y);
      r += world.ownerOf(i) === id ? glyphOf(world.code[i]) : " ";
    }
    rows.push(r.replace(/\s+$/, ""));
  }
  return rows.join(sep);
}
function climateOf(world, x) {
  return CLIMATES[Math.min(3, Math.floor(world.climateCol(x) * 4 / world.w))];
}
function ringSnapshot(world) {
  const R2 = world.board.ring, climates = Object.fromEntries(CLIMATES.map((c) => [c, 0]));
  const levels = new Array(CONFIG.levels).fill(0), need = [], armor = [], insulation = [];
  const diet = { plants: 0, meat: 0, both: 0, none: 0 }, founders = {}, counts = /* @__PURE__ */ new Map();
  const mods = { I: 0, "~": 0, x: 0, n: 0 };
  let biggest = null;
  for (const w2 of world.living()) {
    const i = world.idx(w2.ipX, w2.ipY), c = climateOf(world, w2.ipX), lv = R2.alt[w2.ipY], n = world.needI(i) + world.needK(i);
    climates[c]++;
    levels[lv]++;
    need[n] = (need[n] ?? 0) + 1;
    const t = w2.traits;
    if (t) {
      armor[t.armor] = (armor[t.armor] ?? 0) + 1;
      insulation[t.insulation] = (insulation[t.insulation] ?? 0) + 1;
      if (t.plants && t.meat) diet.both++;
      else if (t.meat) diet.meat++;
      else if (t.plants) diet.plants++;
      else diet.none++;
    }
    const f = world.warrior(w2.lineage).name;
    founders[f] = (founders[f] ?? 0) + 1;
    const g = genomeOf(world, w2.id);
    counts.set(g, (counts.get(g) ?? 0) + 1);
    for (const ch of Object.keys(mods)) if (g.includes(ch)) mods[ch]++;
    if (!biggest || w2.cellCount > biggest.cells) biggest = { genome: g, cells: w2.cellCount, climate: c, level: lv, meat: !!t?.meat };
  }
  for (const a of [armor, insulation, need]) for (let k = 0; k < a.length; k++) a[k] ??= 0;
  const spots = world.board.spawns;
  let standing = 0, fert = 0;
  spots.forEach((s, k) => {
    if (world.resource[world.idx(s.x, s.y)]) standing++;
    fert += world.fertility(k);
  });
  return {
    offset: world.seasonOffset(),
    climates,
    levels,
    need,
    armor,
    insulation,
    diet,
    founders,
    top: [...counts.entries()].sort((a, c) => c[1] - a[1]).slice(0, 12),
    biggest,
    mods,
    tiles: world.tileStats().active,
    plants: { spots: spots.length, standing, fertility: spots.length ? fert / spots.length : 0 }
  };
}
var WEAPON = { B: CODE["B"], W: CODE["W"], poison: CODE["@"] };

// src/sim/save.ts
var TYPED = { Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Float32Array, Float64Array };
var MAGIC = new TextEncoder().encode("andnow save 3\n");
function layout(bytes2) {
  const dv = new DataView(bytes2.buffer, bytes2.byteOffset, bytes2.byteLength), td = new TextDecoder();
  if (MAGIC.every((b, i) => bytes2[i] === b)) {
    const n2 = dv.getUint32(bytes2.length - 4, true);
    const header2 = JSON.parse(td.decode(bytes2.subarray(bytes2.length - 4 - n2, bytes2.length - 4)));
    return { header: header2, tableAt: MAGIC.length, blobAt: Math.ceil((MAGIC.length + header2.tableBytes) / 8) * 8 };
  }
  const n = dv.getUint32(0, true);
  const header = JSON.parse(td.decode(bytes2.subarray(4, 4 + n)));
  return { header, tableAt: 4 + n, blobAt: Math.ceil((4 + n + (header.tableBytes ?? 0)) / 8) * 8 };
}
function readHeader(bytes2) {
  return layout(bytes2).header;
}
function loadWorld(bytes2, share = false) {
  const { header, tableAt, blobAt: start2 } = layout(bytes2);
  if (![1, 2, 3].includes(header.version)) throw new Error(`unknown save version ${header.version}`);
  const table = header.table ?? readTable(bytes2.subarray(tableAt, tableAt + header.tableBytes));
  const rootId = header.root.$r;
  const ownerId = table[rootId].$o.owner?.$r;
  const objs = table.map((e, i) => {
    if ("$o" in e) return e.$o;
    if ("$ta" in e) {
      const C = TYPED[e.$ta];
      const at = bytes2.byteOffset + start2 + e.off;
      if ((share || i === ownerId) && at % C.BYTES_PER_ELEMENT === 0) return new C(bytes2.buffer, at, e.len);
      return new C(bytes2.buffer.slice(at, at + e.len * C.BYTES_PER_ELEMENT));
    }
    if ("$a" in e) return [];
    if ("$m" in e) return /* @__PURE__ */ new Map();
    if ("$s" in e) return /* @__PURE__ */ new Set();
    throw new Error("bad save entry");
  });
  const dec = (v) => {
    if (v === null || typeof v !== "object") return v;
    const o = v;
    if ("$r" in o) return objs[o.$r];
    if ("$u" in o) return void 0;
    if ("$n" in o) return Number(o.$n);
    throw new Error("bad save entry");
  };
  table.forEach((e, i) => {
    const o = objs[i];
    if ("$a" in e) for (const x of e.$a) o.push(dec(x));
    else if ("$m" in e) for (const [k, x] of e.$m) o.set(dec(k), dec(x));
    else if ("$s" in e) for (const x of e.$s) o.add(dec(x));
    else if ("$o" in e) {
      const r = o;
      for (const k in r) r[k] = dec(r[k]);
    }
  });
  Object.assign(CONFIG, dec(header.config));
  const world = Object.setPrototypeOf(objs[rootId], World.prototype);
  world.rng = restoreRng(header.rng);
  const g = world;
  if (!(g.ripe instanceof Paged)) g.ripe = Paged.from(g.ripe, RIPE_BITS);
  if (g.narrow && !(g.narrow instanceof Paged)) g.narrow = Paged.from(g.narrow);
  if (g.flesh && !(g.flesh instanceof Paged)) g.flesh = Paged.from(g.flesh);
  world.reshape();
  const w2 = world;
  for (const [id, set] of w2.cellSets) if (id !== DEBRIS) w2.cellSets.set(id, new Cells([...set]));
  for (const [id, set] of w2.cellSets) if (!set.size && (id < 0 || !world.warrior(id)?.alive)) w2.cellSets.delete(id);
  w2.sortedCells.clear();
  world.slotOwners();
  return world;
}
function readTable(bytes2) {
  const td = new TextDecoder(), table = [];
  for (let i = 0; i < bytes2.length; ) {
    let j = Math.min(i + (1 << 23), bytes2.length);
    while (j < bytes2.length && bytes2[j - 1] !== 10) j++;
    const lines2 = td.decode(bytes2.subarray(i, j)).split("\n");
    for (const l of lines2) if (l) table.push(JSON.parse(l));
    i = j;
  }
  return table;
}
function restoreRng(state) {
  const r = makeRng(0);
  r.state = state;
  return r;
}

// src/ecology.ts
var args = process.argv.slice(2);
var flag = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args.splice(i, 2)[1] : d;
};
var R = Number(flag("--ticks", "200"));
var TOP = Number(flag("--top", "40"));
var EVERY = Number(flag("--every", "5"));
var out = flag("--out", "");
var src = args[0];
if (!src) {
  console.log("usage: node dist/ecology.mjs <checkpoint.andnow.gz> [--ticks 200] [--top 40] [--every 5] [--out report.json]");
  process.exit(1);
}
var t0clock = Date.now();
var bytes = await readSave(src);
var query = readHeader(bytes).query;
var w = loadWorld(bytes, true);
var W = w.w;
var FAT2 = CODE["."];
var K3 = CODE["K"];
var T0 = w.t;
var link = (id) => `http://lilg:8792/?${query}&bake=${dirname(src)}&t=${T0}&pick=${id}`;
var mem = () => {
  const m = process.memoryUsage(), g = (n) => (n / 2 ** 30).toFixed(1);
  return `heap ${g(m.heapUsed)} buffers ${g(m.arrayBuffers)} rss ${g(m.rss)} GB`;
};
var log = (s) => console.error(`[${((Date.now() - t0clock) / 1e3).toFixed(0)}s ${mem()}] ${s}`);
log(`loaded ${src}: t${T0}, ${w.living().length} alive`);
var planOfId = /* @__PURE__ */ new Map();
var planKey = (wr) => {
  const cells = w.cellsOf(wr.id);
  return cells.filter((c) => w.code[c] !== FAT2).map((c) => `${w.dxw(c % W, wr.ox)},${(c / W | 0) - wr.oy},${glyphOf(w.code[c])}`).sort().join(";");
};
var met = /* @__PURE__ */ new Map();
var body = (id) => {
  let b = met.get(id);
  if (!b) {
    b = w.warrior(id);
    if (b.alive) met.set(id, b);
  }
  return b;
};
var plan = (wr) => {
  let k = planOfId.get(wr.id);
  if (k === void 0) {
    k = planKey(wr);
    planOfId.set(wr.id, k);
  }
  return k;
};
var nameOf = (key) => {
  const cells = key ? key.split(";").map((s) => {
    const [x, y, g] = s.split(",");
    return { x: +x, y: +y, g };
  }) : [];
  const row = cells.filter((c) => c.y === 0).sort((a, b) => a.x - b.x).map((c) => c.g).join("");
  const rest = cells.filter((c) => c.y !== 0).map((c) => c.g).sort().join("");
  return rest ? `${row} + ${rest}` : row || "(fat only)";
};
var start = w.living().slice();
var ring = ringSnapshot(w);
var L0x = new Map(start.map((b) => [b.id, b.ipX]));
for (const b of start) met.set(b.id, b);
for (const b of start) plan(b);
var count = /* @__PURE__ */ new Map();
for (const b of start) count.set(plan(b), (count.get(plan(b)) ?? 0) + 1);
var ranked = [...count].sort((a, b) => b[1] - a[1]);
var rank = new Map(ranked.map(([k], i) => [k, i]));
var label = (key) => {
  const r = rank.get(key);
  return r !== void 0 && r < TOP ? `[${r}] ${nameOf(key)}` : nameOf(key);
};
log(`${ranked.length} plans; the top ${TOP} cover ${ranked.slice(0, TOP).reduce((n, [, c]) => n + c, 0)} bodies`);
var board = w.board;
var stepOf = (y) => board.ring.alt[y];
var kin = (a, b) => a.parent === b.id || b.parent === a.id ? "parent-child" : a.parent !== void 0 && a.parent === b.parent ? "siblings" : a.lineage === b.lineage ? "same lineage" : "other lineage";
var bump = (m, k, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
var pct = (a, b) => b ? `${(100 * a / b).toFixed(0)}%` : "-";
var pairKey = (a, b) => `${a}	${b}`;
var bites = /* @__PURE__ */ new Map();
var biteEx = /* @__PURE__ */ new Map();
var writes = /* @__PURE__ */ new Map();
var poisoned = /* @__PURE__ */ new Map();
var writeEx = /* @__PURE__ */ new Map();
var lastHarm = /* @__PURE__ */ new Map();
var scav = /* @__PURE__ */ new Map();
var blocks = /* @__PURE__ */ new Map();
var deaths = /* @__PURE__ */ new Map();
var prov = /* @__PURE__ */ new Map();
var rels = /* @__PURE__ */ new Map();
var relate = (k, a, b) => {
  let t = rels.get(k);
  if (!t) rels.set(k, t = /* @__PURE__ */ new Map());
  bump(t, kin(a, b));
};
var relOf = (k) => {
  const t = rels.get(k);
  if (!t) return "";
  let n = 0;
  for (const [, x] of t) n += x;
  return [...t].sort((a, b) => b[1] - a[1]).map(([r, x]) => `${r} ${pct(x, n)}`).join(", ");
};
var wrap = (name, f) => {
  const orig = w[name].bind(w);
  w[name] = f(orig);
};
wrap("opBombAt", (orig) => (wr, x, y) => {
  const by = wr, o = w.ownerAt(x, y);
  const armored = o >= 0 && w.code[w.idx(x, y)] === K3;
  if (o >= 0) plan(body(o));
  const ok = orig(wr, x, y);
  if (ok && o >= 0 && o !== by.id) {
    const v = body(o), k = pairKey(plan(by), plan(v));
    const e = bites.get(k) ?? { hits: 0, armor: 0, killed: 0 };
    e.hits++;
    if (armored) e.armor++;
    if (!v.alive) e.killed++;
    bites.set(k, e);
    if (!biteEx.has(k)) biteEx.set(k, { by: by.id, on: o, t: w.t });
    relate(k, by, v);
    lastHarm.set(o, { by: by.id, t: w.t });
  }
  return ok;
});
wrap("opWrite", (orig) => (wr, dx, dy, code) => {
  const by = wr, [fx, fy] = w.frame(by);
  const o = w.ownerAt(fx + dx, fy + dy);
  if (o >= 0) plan(body(o));
  const ok = orig(wr, dx, dy, code);
  if (ok && o >= 0 && o !== by.id) {
    const v = body(o), k = pairKey(plan(by), plan(v));
    const e = writes.get(k) ?? { n: 0, glyphs: /* @__PURE__ */ new Map(), victims: /* @__PURE__ */ new Set() };
    const g = glyphOf(w.code[w.idx(fx + dx, fy + dy)]);
    e.n++;
    bump(e.glyphs, g);
    e.victims.add(o);
    if (g === "@") poisoned.set(o, by.id);
    writes.set(k, e);
    if (!writeEx.has(k)) writeEx.set(k, { by: by.id, on: o, t: w.t, glyph: g });
    relate(k, by, v);
    lastHarm.set(o, { by: by.id, t: w.t });
  }
  return ok;
});
wrap("die", (orig) => (wr, reason) => {
  const v = wr;
  plan(v);
  const h = lastHarm.get(v.id);
  deaths.set(v.id, { t: w.t, reason: String(reason).replace(/ by .*/, "").replace(/ \(.*/, ""), by: h && w.t - h.t <= CONFIG.creditWindow ? h.by : void 0 });
  return orig(wr, reason);
});
wrap("destroy", (orig) => (i, by, cause) => {
  const o = w.ownerOf(i);
  if (o >= 0) plan(body(o));
  return orig(i, by, cause);
});
wrap("toDebris", (orig) => (i) => {
  const o = w.ownerOf(i);
  if (o >= 0) plan(body(o));
  const ok = orig(i);
  if (ok && o >= 0) prov.set(i, o);
  return ok;
});
wrap("sink", (orig) => (dead) => {
  const cs = dead;
  const was = cs.map((c) => prov.has(c) && w.ownerOf(c + W) === NONE ? prov.get(c) : -1);
  const r = orig(dead);
  cs.forEach((c, k) => {
    if (w.ownerOf(c) === DEBRIS) return;
    prov.delete(c);
    if (was[k] >= 0 && w.ownerOf(c + W) === DEBRIS) prov.set(c + W, was[k]);
  });
  return r;
});
wrap("opCollect", (orig) => (wr) => {
  const me = wr, near = [];
  for (const c of w.mineOf(me)) for (const d of [1, -1, W, -W]) if (w.ownerOf(c + d) === DEBRIS) near.push(c + d);
  const ok = orig(wr);
  for (const c of near) {
    if (w.ownerOf(c) === DEBRIS) continue;
    const from = prov.get(c);
    prov.delete(c);
    bump(scav, pairKey(plan(me), from === void 0 ? "?" : from === me.id ? "self" : plan(body(from))));
  }
  return ok;
});
wrap("opShift", (orig) => (wr, d) => {
  const ok = orig(wr, d);
  if (!ok) {
    const me = wr, dd = (d % 4 + 4) % 4;
    for (const c of w.mineOf(me)) {
      const o = w.ownerOf(w.nbr(c, dd));
      if (o >= 0 && o !== me.id) {
        const v = body(o);
        const k = pairKey(plan(me), plan(v));
        bump(blocks, k);
        relate(k, me, v);
        break;
      }
    }
  }
  return ok;
});
var life = /* @__PURE__ */ new Map();
var isHusk = /* @__PURE__ */ new Set();
for (const b of start) if (!nameOf(plan(b)).split(" + ")[0].includes("C")) isHusk.add(b.id);
var husksNear = (b) => {
  let n = 0;
  for (let y = Math.max(0, b.ipY - 10); y <= Math.min(w.h - 1, b.ipY + 10); y++) for (let x = Math.max(0, b.ipX - 10); x <= Math.min(W - 1, b.ipX + 10); x++) {
    const o = w.ownerOf(y * W + x);
    if (o >= 0 && isHusk.has(o)) n++;
  }
  return n;
};
var TILE = 64;
var touching = (b) => {
  const s = /* @__PURE__ */ new Set();
  for (const c of w.mineOf(b)) for (let d = 0; d < 4; d++) {
    const o = w.ownerOf(w.nbr(c, d));
    if (o < 0 || o === b.id) continue;
    const v = body(o);
    if (v.parent === b.id || b.parent === o) continue;
    s.add(o);
  }
  return s;
};
for (const b of start) {
  life.set(b.id, {
    step: stepOf(b.ipY),
    moved: 0,
    net: [0, 0],
    still: 0,
    births: 0,
    c0: b.cellCount,
    food0: b.stats.collected,
    touch0: touching(b),
    pace: w.traitsOf(b).pace,
    husks: husksNear(b),
    tile: Math.floor(b.ipY / TILE) * Math.ceil(W / TILE) + Math.floor(b.ipX / TILE)
  });
}
log("contacts at t0 done");
var kidSteps = /* @__PURE__ */ new Map();
var pairs = /* @__PURE__ */ new Map();
var idPair = (a, b) => a < b ? `${a},${b}` : `${b},${a}`;
var pos = new Map(start.map((b) => [b.id, [b.ox, b.oy]]));
var alive = new Set(start.map((b) => b.id));
for (let k = 1; k <= R; k++) {
  w.tick();
  const now = w.living();
  const moved = /* @__PURE__ */ new Map();
  const nextPos = /* @__PURE__ */ new Map();
  for (const b of now) {
    nextPos.set(b.id, [b.ox, b.oy]);
    const p = pos.get(b.id);
    if (!p) {
      met.set(b.id, b);
      if (b.parent !== void 0 && life.has(b.parent)) {
        life.get(b.parent).births++;
        const d = stepOf(b.ipY) - stepOf(body(b.parent).ipY), k2 = kidSteps.get(b.parent) ?? [0, 0];
        if (d > 0) k2[0]++;
        else if (d < 0) k2[1]++;
        kidSteps.set(b.parent, k2);
      }
      continue;
    }
    const dx = w.dxw(b.ox, p[0]), dy = b.oy - p[1];
    const L = life.get(b.id);
    if (dx || dy) {
      moved.set(b.id, dx * 4096 + dy);
      if (L) {
        L.moved += Math.abs(dx) + Math.abs(dy);
        L.net[0] += dx;
        L.net[1] += dy;
      }
    } else if (L) L.still++;
  }
  for (const [id, m] of moved) {
    const b = body(id);
    for (const o of touching(b)) if (o > id && moved.get(o) === m) {
      const key = idPair(id, o), e = pairs.get(key) ?? { a: id, b: o, samples: 0, together: 0 };
      e.together++;
      pairs.set(key, e);
    }
  }
  if (k % EVERY === 0) {
    for (const b of now) for (const o of touching(b)) if (o > b.id) {
      const key = idPair(b.id, o), e = pairs.get(key) ?? { a: b.id, b: o, samples: 0, together: 0 };
      e.samples++;
      pairs.set(key, e);
    }
  }
  pos = nextPos;
  alive = new Set(now.map((b) => b.id));
  if (k % 20 === 0 || k === R) log(`tick ${k}/${R}: ${now.length} alive`);
}
var lines = [];
var say = (s = "") => lines.push(s);
var top = (xs, n) => xs.slice(0, n);
say(`# Ecology of ${src} (t${T0}, ${start.length} bodies, replayed ${R} ticks)`);
say();
say(`Plans by count: ${top(ranked, 10).map(([k, n], i) => `[${i}] ${nameOf(k)} (${n})`).join(", ")}`);
var list = (o) => Object.entries(o).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(", ");
say();
say("## The ring");
say(`Climates turned ${ring.offset} columns. Bodies by climate: ${list(ring.climates)}. By altitude level: ${list(ring.levels)}. By need: ${list(ring.need)}.`);
say(`Insulation: ${list(ring.insulation)}. Armor: ${list(ring.armor)}. Diets: ${list(ring.diet)}. Founders: ${list(ring.founders)}.`);
say(`Plants: ${ring.plants.standing} standing on ${ring.plants.spots} spots, mean fertility ${ring.plants.fertility.toFixed(2)}.${ring.biggest ? ` Biggest: ${ring.biggest.cells} cells in ${ring.biggest.climate}, level ${ring.biggest.level}${ring.biggest.meat ? ", eats meat" : ""}.` : ""}`);
say();
say("## Bites between bodies");
var biteRows = [...bites].sort((a, b) => b[1].hits - a[1].hits);
if (!biteRows.length) say("None.");
for (const [k, e] of top(biteRows, 15)) {
  const [a, b] = k.split("	"), ex = biteEx.get(k);
  const victim = body(ex.on);
  say(`- ${label(a)} bit ${label(b)} ${e.hits}\xD7 (${e.armor} on armor, ${e.killed} kills; ${relOf(k)}). e.g. ${ex.by} \u2192 ${ex.on} at t${ex.t}, victim ${victim.alive ? "survived" : `died: ${deaths.get(ex.on)?.reason}`} \xB7 ${link(ex.by)}`);
}
say();
say("## Code written into other bodies");
var writeRows = [...writes].sort((a, b) => b[1].n - a[1].n);
if (!writeRows.length) say("None.");
for (const [k, e] of top(writeRows, 15)) {
  const [a, b] = k.split("	"), ex = writeEx.get(k);
  const fates = /* @__PURE__ */ new Map();
  for (const v of e.victims) bump(fates, deaths.get(v)?.reason ?? "alive");
  say(`- ${label(a)} wrote into ${label(b)} ${e.n}\xD7 (${relOf(k)}), into ${e.victims.size} bodies (now ${[...fates].map(([r, n]) => `${r} ${n}`).join(", ")}), glyphs ${[...e.glyphs].sort((x, y) => y[1] - x[1]).map(([g, n]) => `'${g}'\xD7${n}`).join(" ")}. e.g. ${ex.by} \u2192 ${ex.on} at t${ex.t} \xB7 ${link(ex.by)}`);
}
say();
say("## Deaths");
var why = /* @__PURE__ */ new Map();
var killed = 0;
for (const d of deaths.values()) {
  bump(why, d.reason);
  if (d.by !== void 0) killed++;
}
var byPoison = 0;
for (const [id, d] of deaths) if (d.reason.startsWith("executed") && poisoned.has(id)) byPoison++;
say(`${deaths.size} deaths: ${[...why].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ${n}`).join(", ")}. ${killed} within ${CONFIG.creditWindow} ticks of being bitten or written into; ${byPoison} ran an @ another body had written into them.`);
say();
say("## Scavenging: whose dead cells were eaten");
var eaten = /* @__PURE__ */ new Map();
var eatenForeign = /* @__PURE__ */ new Map();
for (const [k, n] of scav) {
  const [a, b] = k.split("	");
  bump(eaten, a, n);
  if (b !== "self" && b !== "?" && b !== a) bump(eatenForeign, a, n);
}
var scavRows = [...scav].filter(([k]) => {
  const [a, b] = k.split("	");
  return b !== "self" && b !== "?" && a !== b;
}).sort((a, b) => b[1] - a[1]);
var all = 0;
var own = 0;
var old = 0;
var same = 0;
for (const [k, n] of scav) {
  const [a, b] = k.split("	");
  all += n;
  if (b === "self") own += n;
  else if (b === "?") old += n;
  else if (a === b) same += n;
}
say(`${all} dead cells eaten: ${pct(own, all)} the eater's own, ${pct(same, all)} its own plan's, ${pct(old, all)} older than the replay, ${pct(all - own - old - same, all)} another plan's.`);
for (const [k, n] of top(scavRows, 12)) {
  const [a, b] = k.split("	");
  say(`- ${label(a)} ate ${n} of ${label(b)}'s dead cells`);
}
say();
say("## Blocked moves: one body in another's way");
var blockRows = [...blocks].sort((a, b) => b[1] - a[1]);
var blockAll = 0;
for (const [, n] of blocks) blockAll += n;
say(`${blockAll} moves blocked by another body.`);
for (const [k, n] of top(blockRows, 10)) {
  const [a, b] = k.split("	");
  say(`- ${label(a)} blocked by ${label(b)} ${n}\xD7 (${relOf(k)})`);
}
say();
say("## Moving together");
var conv = [...pairs.values()].filter((p) => p.together >= 3).sort((a, b) => b.together - a.together);
var convRel = /* @__PURE__ */ new Map();
var convPlans = /* @__PURE__ */ new Map();
for (const p of conv) {
  const a = body(p.a), b = body(p.b);
  bump(convRel, kin(a, b));
  const [x, y] = [label(plan(a)), label(plan(b))].sort();
  bump(convPlans, pairKey(x, y));
}
say(`${conv.length} touching pairs moved together 3+ times (by relation: ${[...convRel].map(([r, n]) => `${r} ${n}`).join(", ") || "none"}).`);
for (const [k, n] of top([...convPlans].sort((a, b) => b[1] - a[1]), 8)) say(`- ${k.replace("	", " with ")}: ${n} pairs`);
say("Longest:");
for (const p of top(conv, 8)) {
  const a = body(p.a), b = body(p.b);
  say(`- ${p.a} (${label(plan(a))}) and ${p.b} (${label(plan(b))}), ${kin(a, b)}: ${p.together} moves together, touching in ${p.samples}/${Math.floor(R / EVERY)} samples \xB7 ${link(p.a)}`);
}
var stuck = [...pairs.values()].filter((p) => p.samples >= Math.floor(R / EVERY) * 0.9);
var stuckRel = /* @__PURE__ */ new Map();
for (const p of stuck) bump(stuckRel, kin(body(p.a), body(p.b)));
say(`${stuck.length} pairs touched in 90%+ of samples (${[...stuckRel].map(([r, n]) => `${r} ${n}`).join(", ")}).`);
var bySteps = /* @__PURE__ */ new Map();
for (const b of start) {
  const L = life.get(b.id), s = bySteps.get(L.step) ?? { step: L.step, n: 0, surv: 0, births: 0, up: 0, down: 0, kidsUp: 0, kidsDown: 0, deaths: {} };
  s.n++;
  s.births += L.births;
  const k = kidSteps.get(b.id);
  if (k) {
    s.kidsUp += k[0];
    s.kidsDown += k[1];
  }
  if (b.alive) {
    s.surv++;
    const e = stepOf(b.ipY);
    if (e > L.step) s.up++;
    else if (e < L.step) s.down++;
  } else {
    const r = deaths.get(b.id)?.reason ?? "?";
    s.deaths[r] = (s.deaths[r] ?? 0) + 1;
  }
  bySteps.set(L.step, s);
}
var stepRows = [...bySteps.values()].sort((a, b) => b.step - a.step);
say();
say(`## By altitude level (0 to ${CONFIG.levels - 1})`);
say("| step | bodies | survived | births per body | survivors moved up / down | children born a step up / down | deaths |");
say("|---|---|---|---|---|---|---|");
for (const s of stepRows) {
  const d = Object.entries(s.deaths).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([r, n]) => `${r} ${n}`).join(", ");
  say(`| ${s.step} | ${s.n} | ${(s.surv / s.n).toFixed(3)} | ${(s.births / s.n).toFixed(2)} | ${s.up} / ${s.down} | ${s.kidsUp} / ${s.kidsDown} | ${d} |`);
}
say();
say("## Movement by plan (the top plans, alive at t0)");
var ps = /* @__PURE__ */ new Map();
for (const b of start) {
  const key = plan(b), L = life.get(b.id);
  if ((rank.get(key) ?? Infinity) >= TOP) continue;
  const s = ps.get(key) ?? { key, n: 0, moved: 0, ticks: 0, never: 0, net: 0, surv: 0, births: 0, longN: 0, longNet: 0, longTicks: 0 };
  const lived = (deaths.get(b.id)?.t ?? T0 + R) - T0;
  s.n++;
  s.moved += L.moved;
  s.ticks += lived;
  if (!L.moved) s.never++;
  s.net += Math.hypot(...L.net);
  if (b.alive) s.surv++;
  s.births += L.births;
  if (lived >= 100) {
    s.longN++;
    s.longNet += Math.hypot(...L.net);
    s.longTicks += lived;
  }
  ps.set(key, s);
}
say("| plan | n | cells moved per 100 ticks | never moved | mean net distance | survived | births per body |");
say("|---|---|---|---|---|---|---|");
for (const s of [...ps.values()].sort((a, b) => b.moved / b.ticks - a.moved / a.ticks)) {
  say(`| ${label(s.key)} | ${s.n} | ${(100 * s.moved / s.ticks).toFixed(1)} | ${pct(s.never, s.n)} | ${(s.net / s.n).toFixed(1)} | ${pct(s.surv, s.n)} | ${(s.births / s.n).toFixed(2)} |`);
}
var far = start.filter((b) => life.get(b.id).moved).sort((a, b) => Math.hypot(...life.get(b.id).net) - Math.hypot(...life.get(a.id).net));
say("Farthest travellers:");
for (const b of top(far, 5)) {
  const L = life.get(b.id);
  say(`- ${b.id} (${label(plan(b))}, ${L.c0} cells): ${L.moved} cells moved, net (${L.net[0]}, ${L.net[1]}) \xB7 ${link(b.id)}`);
}
var sp = (b) => nameOf(plan(b)).split(" + ")[0];
var spCount = /* @__PURE__ */ new Map();
for (const b of start) bump(spCount, sp(b));
var spRanked = [...spCount].sort((a, b) => b[1] - a[1]);
var spRank = new Map(spRanked.map(([k], i) => [k, i]));
var rowStats = /* @__PURE__ */ new Map();
for (const b of start) {
  const k = sp(b);
  if ((spCount.get(k) ?? 0) < 20) continue;
  let r = rowStats.get(k);
  if (!r) rowStats.set(k, r = { n: 0, climates: {}, levels: new Array(CONFIG.levels).fill(0), diet: {}, surv: 0, births: 0, moved: 0 });
  const L = life.get(b.id), c = climateOf(w, L0x.get(b.id)), t = b.traits, d = !t ? "none" : t.plants && t.meat ? "both" : t.meat ? "meat" : t.plants ? "plants" : "none";
  r.n++;
  r.climates[c] = (r.climates[c] ?? 0) + 1;
  r.levels[L.step]++;
  r.diet[d] = (r.diet[d] ?? 0) + 1;
  if (b.alive) r.surv++;
  r.births += L.births;
  if (L.moved) r.moved++;
}
say();
say("## Who's good for whom");
say("For each pair of the commonest code rows A, B: how B bodies touching an A at t0 did (survived the replay, plus children), against B bodies touching nobody on the same step, of about the same size and pace, with about as many husk cells near. z is the mean difference over a standard error that treats each 64\xD764 tile as one sample, read as a t with (tiles \u2212 1) degrees of freedom.");
var outcome = (b) => ({ f: (b.alive ? 1 : 0) + life.get(b.id).births, step: life.get(b.id).step });
var inTop = (key) => (spRank.get(key) ?? Infinity) < TOP;
var cuts = (val, nb) => {
  const xs = /* @__PURE__ */ new Map();
  for (const b of start) {
    const k = sp(b);
    if (inTop(k)) {
      let a = xs.get(k);
      if (!a) xs.set(k, a = []);
      a.push(val(life.get(b.id), b));
    }
  }
  const c = /* @__PURE__ */ new Map();
  for (const [k, a] of xs) {
    a.sort((x, y) => x - y);
    c.set(k, Array.from({ length: nb - 1 }, (_, i) => a[Math.floor((i + 1) * a.length / nb)]));
  }
  return (b) => {
    const cs = c.get(sp(b)), x = val(life.get(b.id), b);
    let i = 0;
    while (i < cs.length && x > cs[i]) i++;
    return i;
  };
};
var szBin = cuts((L) => L.c0, 4);
var paceBin = cuts((L) => L.pace, 3);
var strata = (b) => {
  const L = life.get(b.id), s = L.step, z = szBin(b), p = paceBin(b), h = L.husks === 0 ? 0 : L.husks < 20 ? 1 : 2;
  return [`${s}|${z}|${p}|${h}`, `${s}|${z}|${p}`, `${s}|${z}`, `${s}`, "all"];
};
var alone = /* @__PURE__ */ new Map();
for (const b of start) {
  const key = sp(b), L = life.get(b.id);
  if (!inTop(key) || L.touch0.size) continue;
  const f = outcome(b).f;
  strata(b).forEach((st, lv) => {
    const k = `${key}|${lv}|${st}`;
    let e = alone.get(k);
    if (!e) alone.set(k, e = { n: 0, sum: 0, sq: 0, tiles: /* @__PURE__ */ new Map() });
    e.n++;
    e.sum += f;
    e.sq += f * f;
    const t = e.tiles.get(L.tile) ?? [0, 0];
    t[0] += f;
    t[1]++;
    e.tiles.set(L.tile, t);
  });
}
var baseOf = /* @__PURE__ */ new Map();
var base = (b) => {
  const key = sp(b), ss = strata(b);
  for (let lv = 0; lv < ss.length; lv++) {
    const k = `${key}|${lv}|${ss[lv]}`, e = alone.get(k);
    if (!e || e.n < 20) continue;
    let r = baseOf.get(k);
    if (!r) {
      const mean = e.sum / e.n, G = e.tiles.size;
      let v = 0;
      for (const [s, n] of e.tiles.values()) v += (s - n * mean) ** 2;
      const pv = Math.max(0, e.sq / e.n - mean * mean);
      r = { mean, pv, se2: G > 1 ? v / (e.n * e.n) * (G / (G - 1)) : pv / e.n };
      baseOf.set(k, r);
    }
    return r;
  }
  return void 0;
};
var exposed = /* @__PURE__ */ new Map();
for (const b of start) {
  const kb = sp(b);
  if (!inTop(kb)) continue;
  const bs = base(b);
  if (!bs) continue;
  const partners = /* @__PURE__ */ new Set();
  for (const id of life.get(b.id).touch0) {
    const ka = sp(body(id));
    if (inTop(ka)) partners.add(ka);
  }
  const d = outcome(b).f - bs.mean, tile = life.get(b.id).tile;
  for (const ka of partners) {
    const k = pairKey(ka, kb);
    let e = exposed.get(k);
    if (!e) exposed.set(k, e = []);
    e.push({ d, tile, bs });
  }
}
var lgamma = (x) => {
  const c = [76.18009172947146, -86.50532032941678, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -5395239384953e-18];
  let y = x, t = x + 5.5;
  t -= (x + 0.5) * Math.log(t);
  let s = 1.000000000190015;
  for (const v of c) s += v / ++y;
  return -t + Math.log(2.5066282746310007 * s / x);
};
var betacf = (a, b, x) => {
  const tiny = (v) => Math.abs(v) < 1e-300 ? 1e-300 : v;
  let c = 1, d = 1 / tiny(1 - (a + b) * x / (a + 1)), h = d;
  for (let m = 1; m <= 200; m++) {
    let aa = m * (b - m) * x / ((a - 1 + 2 * m) * (a + 2 * m));
    d = 1 / tiny(1 + aa * d);
    c = tiny(1 + aa / c);
    h *= d * c;
    aa = -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 1 + 2 * m));
    d = 1 / tiny(1 + aa * d);
    c = tiny(1 + aa / c);
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-12) break;
  }
  return h;
};
var ibeta = (a, b, x) => {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
};
var zOfP = (p) => {
  const q = Math.min(Math.max(p / 2, 1e-300), 0.5);
  const A = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const B = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const C = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const D = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  if (q < 0.02425) {
    const r2 = Math.sqrt(-2 * Math.log(q));
    return -(((((C[0] * r2 + C[1]) * r2 + C[2]) * r2 + C[3]) * r2 + C[4]) * r2 + C[5]) / ((((D[0] * r2 + D[1]) * r2 + D[2]) * r2 + D[3]) * r2 + 1);
  }
  const r = q - 0.5, s = r * r;
  return -((((((A[0] * s + A[1]) * s + A[2]) * s + A[3]) * s + A[4]) * s + A[5]) * r) / (((((B[0] * s + B[1]) * s + B[2]) * s + B[3]) * s + B[4]) * s + 1);
};
var zOfT = (t, df) => Math.sign(t) * Math.min(Math.abs(t), zOfP(ibeta(df / 2, 0.5, df / (df + t * t))));
var effect = (a, b) => {
  const xs = exposed.get(pairKey(a, b));
  if (!xs || xs.length < 20) return void 0;
  const n = xs.length;
  let s = 0;
  for (const x of xs) s += x.d;
  const mean = s / n;
  const byTile = /* @__PURE__ */ new Map(), byBase = /* @__PURE__ */ new Map();
  let floor = 0;
  for (const x of xs) {
    byTile.set(x.tile, (byTile.get(x.tile) ?? 0) + x.d - mean);
    byBase.set(x.bs, (byBase.get(x.bs) ?? 0) + 1);
    floor += x.bs.pv;
  }
  const G = byTile.size;
  let ve = 0;
  for (const r of byTile.values()) ve += r * r;
  let vb = 0;
  for (const [bs, c] of byBase) vb += (c / n) ** 2 * bs.se2;
  const v = Math.max(G > 1 ? ve / (n * n) * (G / (G - 1)) : 0, floor / (n * n)) + vb;
  return { n, tiles: G, d: mean, z: G > 1 && v > 1e-9 ? zOfT(mean / Math.sqrt(v), G - 1) : 0 };
};
var sign = (x) => !x ? "?" : x.z >= 3 && x.d >= 0.05 ? "+" : x.z <= -3 && x.d <= -0.05 ? "\u2212" : "0";
var KIND = { "++": "mutualism", "+\u2212": "exploitation", "\u2212+": "exploitation", "\u2212\u2212": "competition", "+0": "commensalism", "0+": "commensalism", "\u22120": "amensalism", "0\u2212": "amensalism", "00": "neutral" };
var eco = [];
var keys = spRanked.slice(0, TOP).map(([k]) => k);
for (let i = 0; i < keys.length; i++) for (let j = i; j < keys.length; j++) {
  const a = keys[i], b = keys[j], onB = effect(a, b), onA = effect(b, a);
  if (!onB && !onA) continue;
  const s = sign(onA) + sign(onB);
  eco.push({ a, b, kind: a === b ? `same row: ${sign(onB)}` : KIND[s] ?? `${s} (one side too rare)`, onB, onA });
}
var fmt = (x) => !x ? "too few" : `${x.d >= 0 ? "+" : ""}${x.d.toFixed(2)} (z ${x.z.toFixed(1)}, n ${x.n} in ${x.tiles} tiles)`;
var tally = /* @__PURE__ */ new Map();
for (const e of eco) bump(tally, e.kind.replace(/:.*/, ""));
say(`${eco.length} pairs measured: ${[...tally].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ")}.`);
say("| A | B | kind | B's score beside an A | A's score beside a B |");
say("|---|---|---|---|---|");
var strength = (e) => Math.max(Math.abs(e.onA?.z ?? 0), Math.abs(e.onB?.z ?? 0));
for (const e of eco.filter((x) => !/neutral|same row: 0|same row: \?/.test(x.kind) && strength(x) >= 3).sort((x, y) => strength(y) - strength(x)).slice(0, 30)) {
  say(`| ${e.a} (${spCount.get(e.a)}) | ${e.b} (${spCount.get(e.b)}) | ${e.kind} | ${fmt(e.onB)} | ${e.a === e.b ? "" : fmt(e.onA)} |`);
}
say();
say(`(${((Date.now() - t0clock) / 1e3).toFixed(0)} s)`);
var text = lines.join("\n");
console.log(text);
if (out) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out.replace(/\.json$/, ".md"), text + "\n");
  writeFileSync(out, JSON.stringify({
    src,
    t: T0,
    ticks: R,
    alive: start.length,
    plans: ranked.slice(0, TOP).map(([k, n]) => ({ key: k, name: nameOf(k), n })),
    bites: biteRows.map(([k, e]) => ({ pair: k.split("	"), ...e, rel: relOf(k), ex: biteEx.get(k) })),
    writes: writeRows.map(([k, e]) => ({ pair: k.split("	"), n: e.n, victims: e.victims.size, glyphs: Object.fromEntries(e.glyphs), rel: relOf(k), ex: writeEx.get(k) })),
    deaths: Object.fromEntries(why),
    // the long tails of these two run to 600k pairs; keep the head
    scavenging: scavRows.slice(0, 2e3).map(([k, n]) => ({ pair: k.split("	"), n })),
    blocks: blockRows.slice(0, 2e3).map(([k, n]) => ({ pair: k.split("	"), n, rel: relOf(k) })),
    together: top(conv, 200),
    movement: [...ps.values()],
    eco,
    species: Object.fromEntries(spRanked.filter(([, n]) => n >= 20)),
    // bodies by code row, at the start
    steps: { lo: 0, hi: CONFIG.levels - 1, rows: stepRows },
    ring,
    rows: Object.fromEntries([...rowStats].map(([k, r]) => [k, { ...r, surv: r.surv / r.n, births: r.births / r.n, moved: r.moved / r.n }]))
  }));
  log(`wrote ${out} and ${out.replace(/\.json$/, ".md")}`);
}
//# sourceMappingURL=ecology.mjs.map
