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
var DIR_NAMES = ["E", "S", "W", "N"];
var COST = { M: 2, G: 2, B: 4, W: 3 };
var T_NOTHING = 0;
var T_WALL = 1;
var T_ENEMY = 2;
var T_DEBRIS = 3;
var T_SIZE = 4;
var T_SPEED = 5;
var T_RESOURCE = 6;
var GLYPH_DOCS = {
  ".": "no-op",
  ">": "go east",
  "<": "go west",
  "^": "go north",
  "v": "go south",
  "_": "pop; 0 \u2192 east, else west",
  "|": "pop; 0 \u2192 south, else north",
  "#": "skip the next cell",
  "?": "go in a random direction",
  "@": "DIE (the poison glyph)",
  "r": "reverse direction",
  "[": "turn left",
  "]": "turn right",
  "0": "push 0..9 (digits)",
  ":": "dup",
  "\\": "swap top two",
  "$": "drop",
  "o": "over (a b \u2192 a b a)",
  "+": "a+b",
  "-": "a-b",
  "*": "a*b",
  "/": "a/b (0 if b=0)",
  "%": "a%b (0 if b=0)",
  "!": "not",
  "`": "a>b",
  "=": "a==b",
  "'": "push the code of the next cell, and skip it",
  "y": "pop n; push random 0..n-1",
  "s": "push my cell count",
  "m": "push my max size",
  "f": "push my speed \xD710",
  "d": "push my direction",
  "e": "push 1 if the last action succeeded, else 0",
  "L": "LOOK: pop dir; push distance, type of the first thing seen that way",
  "S": "SCAN: pop type; push dx, dy, found for the nearest visible thing of that type",
  "R": "READ: pop dx dy; push the code at that cell (-1 if empty/unseen)",
  "T": "TOWARD: pop dx dy; push the direction that heads there (random if 0,0)",
  "M": "SHIFT: pop dir; move my whole body one step (only if all clear)",
  "F": "FLOW: pop dx dy dir; move one of my cells one step (must stay connected)",
  "X": "SWAP: pop dx1 dy1 dx2 dy2; swap the code of two of my cells",
  "G": "GROW: pop dir; add a fat cell (.) at the end of my line that way, if my max size has room",
  "C": "COLLECT: take every resource or debris touching my body",
  "B": "BOMB: pop dx dy; destroy a visible foreign cell within range (empty stack: the foreign cell nearest my IP holding a glyph I don't have)",
  "W": "WRITE: pop dx dy code; overwrite one of my cells, or a foreign cell within 2 of me",
  "A": "OOZE: pop dir; amoeboid move: my rearmost cell (code and all) moves to the free spot touching my body farthest that way, if that is ahead of where it was and I stay connected",
  "K": "no-op; armor: each K in my body lets me live one toxin level deeper (petri dish)",
  "I": "no-op; insulation: lets me live one level colder (The Ring: Frozen, and altitude)",
  "~": "no-op; chemistry (The Ring): flips the cells beside it, armor (K) \u21C4 insulation (I)",
  "x": "no-op; chemistry (The Ring): doubles the trait of the cells beside it (armor, insulation, bite, move)",
  "n": "no-op; chemistry (The Ring): the cells beside it weigh nothing",
  "D": "DIVIDE: pop dir; copy my whole body beyond itself that way as a new warrior (my lineage, but a rival like any other; needs max size \u2265 2\xD7 my cells; each copied cell may mutate)"
};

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
function canvas(w, h) {
  const terrain = new Uint8Array(w * h).fill(WALL);
  const carve = (r) => {
    for (const [mx, my] of [[false, false], [true, false], [false, true], [true, true]]) {
      for (let y = r.y; y < r.y + r.h; y++) {
        for (let x = r.x; x < r.x + r.w; x++) {
          const cx = mx ? w - 1 - x : x;
          const cy = my ? h - 1 - y : y;
          if (cx > 0 && cy > 0 && cx < w - 1 && cy < h - 1) terrain[cy * w + cx] = FLOOR;
        }
      }
    }
  };
  const spawns = [];
  const spawnAll = (x, y, kind) => {
    for (const [px, py] of [[x, y], [w - 1 - x, y], [x, h - 1 - y], [w - 1 - x, h - 1 - y]]) {
      if (!spawns.some((s) => s.x === px && s.y === py)) spawns.push({ x: px, y: py, kind });
    }
  };
  const mirrorRect = (r, mx, my) => ({
    x: mx ? w - r.x - r.w : r.x,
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
function widestExit(terrain, w, r) {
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
      run = terrain[(y0 + k * dy) * w + x0 + k * dx] === FLOOR ? run + 1 : 0;
      if (run > widest) widest = run;
    }
  }
  return widest;
}
function makeRooms(seed, attempt) {
  const w = BOARD_W, h = BOARD_H, hw = w / 2, hh = h / 2;
  const rng = makeRng(seed * 7919 + attempt * 104729 ^ 5369127);
  const { terrain, carve, spawns, spawnAll, startsFrom } = canvas(w, h);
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
      const start = r === 0 && c === 0;
      const rw = start ? randInt(rng, 16, Math.max(16, cw - 2)) : randInt(rng, Math.max(4, Math.floor(cw * 0.4)), Math.max(4, cw - 3));
      const rh = start ? randInt(rng, Math.min(8, ch - 2), ch - 2) : randInt(rng, Math.max(3, Math.floor(ch * 0.4)), Math.max(3, ch - 3));
      const room = { x: x0 + randInt(rng, 0, cw - rw - 1) + (start ? 1 : 0), y: y0 + randInt(rng, 0, ch - rh - 1) + (start ? 1 : 0), w: rw, h: rh };
      if (start) {
        room.x = Math.min(room.x, x0 + cw - rw - 1);
        room.y = Math.min(room.y, y0 + ch - rh - 1);
      }
      if (c === qcols - 1 && rng() < 0.25 && !start) room.w = hw - room.x;
      if (r === qrows - 1 && rng() < 0.25 && !start) room.h = hh - room.y;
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
  const link = (r1, c1, r2, c2) => {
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
    link(r, c, a, b);
    stack.push([a, b]);
  }
  for (let r = 0; r < qrows; r++) {
    for (let c = 0; c < qcols; c++) {
      if (c + 1 < qcols && rng() < 0.4) link(r, c, r, c + 1);
      if (r + 1 < qrows && rng() < 0.4) link(r, c, r + 1, c);
    }
  }
  if (!startExits.some((cw) => cw >= 2)) {
    const [r, c] = qcols > 1 ? [0, 1] : [1, 0];
    corridor(rooms[0][0], rooms[r][c], 2);
  }
  const crossRight = rooms.map((row) => row[qcols - 1]);
  const crossDown = rooms[qrows - 1];
  const cross = (list, horizontal) => {
    let any = list.some((a) => horizontal ? a.x + a.w >= hw : a.y + a.h >= hh);
    list.forEach((a, i) => {
      const touches = horizontal ? a.x + a.w >= hw : a.y + a.h >= hh;
      if (touches || any && rng() < 0.5 && i !== list.length - 1) return;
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
  if (widestExit(terrain, w, starts[0]) > 2) return null;
  const reach = new Uint8Array(w * h);
  const s0 = starts[0];
  const q = [(s0.y + 1) * w + s0.x + 1];
  reach[q[0]] = 1;
  while (q.length) {
    const i = q.pop();
    for (const n of [i - 1, i + 1, i - w, i + w]) {
      if (n >= 0 && n < w * h && !reach[n] && terrain[n] === FLOOR) {
        reach[n] = 1;
        q.push(n);
      }
    }
  }
  for (const s of starts) if (!reach[(s.y + 1) * w + s.x + 1]) return null;
  for (const sp of spawns) if (!reach[sp.y * w + sp.x]) return null;
  for (let i = 0; i < w * h; i++) if (terrain[i] === FLOOR && !reach[i]) terrain[i] = WALL;
  const listed = /* @__PURE__ */ new Set();
  const allRooms = rooms.flat().flatMap((r) => {
    const hall = { x: r.x, y: r.y, w: r.x + r.w === hw ? 2 * r.w : r.w, h: r.y + r.h === hh ? 2 * r.h : r.h };
    return startsFrom(hall).filter((m) => {
      const k = `${m.x},${m.y},${m.w},${m.h}`;
      return !listed.has(k) && !!listed.add(k);
    });
  });
  return { w, h, terrain, spawns, starts, rooms: allRooms };
}
function makePlate(seed, size, bands, foodSpacing) {
  const w = size, h = size, c = (size - 1) / 2, R = size / 2 - 1;
  const rng = makeRng(seed ^ 2654435769);
  const terrain = new Uint8Array(w * h).fill(WALL);
  const toxin = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const r = Math.hypot(x - c, y - c);
      if (r > R) continue;
      terrain[y * w + x] = FLOOR;
      toxin[y * w + x] = Math.max(0, Math.min(bands - 1, Math.floor(r / R * (bands + 1)) - 1));
    }
  }
  const spawns = [];
  for (let y = 1; y < h - 1; y += foodSpacing) {
    for (let x = 1; x < w - 1; x += foodSpacing) {
      const px = x + randInt(rng, 0, foodSpacing - 1), py = y + randInt(rng, 0, foodSpacing - 1);
      if (px < w && py < h && terrain[py * w + px] === FLOOR) spawns.push({ x: px, y: py, kind: rng() < 0.2 ? 2 : 1 });
    }
  }
  const s = Math.floor(2 * R / (bands + 1));
  const start = { x: Math.round(c - s / Math.SQRT2), y: Math.round(c - s / Math.SQRT2), w: Math.floor(s * Math.SQRT2), h: Math.floor(s * Math.SQRT2) };
  return { w, h, terrain, spawns, starts: [start], rooms: [], toxin };
}
function makeIsland(seed, w, bands, foodSpacing, shallows = 0.4, calm = 0.25, depth = 0.75) {
  const h = Math.round(w * depth);
  const rng = makeRng(seed ^ 5369127);
  const terrain = new Uint8Array(w * h).fill(WALL);
  const S = 14;
  const bedMax = h - 2, hill = Math.round((bedMax - S) * 0.12);
  const ph = [rng() * 6.28, rng() * 6.28, rng() * 6.28];
  const bed = (x) => bedMax - Math.round(hill * (0.5 + 0.25 * Math.sin(x / w * 6.28 * 1.3 + ph[0]) + 0.17 * Math.sin(x / w * 6.28 * 3.7 + ph[1]) + 0.08 * Math.sin(x / w * 6.28 * 9.1 + ph[2])));
  for (let x = 1; x < w - 1; x++) for (let y = S; y <= bed(x); y++) terrain[y * w + x] = FLOOR;
  const depthOf = (y) => (y - S) / (bedMax - S);
  const sharkLine = S + Math.round(shallows * (bedMax - S));
  const bayW = Math.max(18, Math.round(w * 0.06)), reefX = bayW + 1;
  const G = 4, gw = Math.ceil(w / G), gh = Math.ceil(h / G);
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
  const rock = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (cg[(y / G | 0) * gw + (x / G | 0)] && terrain[y * w + x] === FLOOR) rock[y * w + x] = 1;
  for (let i = 0; i < w * h; i++) if (rock[i]) terrain[i] = WALL;
  const nIsl = Math.max(3, Math.round(w / 100) | 1);
  const isl = Array.from({ length: nIsl }, (_, k) => {
    const f = (k + 0.5) / nIsl, mid = k === (nIsl - 1) / 2;
    return { cx: Math.round(w * f), hw: Math.round(w * (mid ? 0.08 : 0.045)) };
  });
  const land = new Uint8Array(w * h);
  for (const { cx, hw } of isl) {
    for (let x = cx - hw; x <= cx + hw; x++) {
      const k = (x - cx) / hw, top2 = S - Math.round((S - 2) * Math.min(1, 1.8 * (1 - k * k)));
      for (let y = top2; y < S; y++) {
        terrain[y * w + x] = FLOOR;
        land[y * w + x] = 1;
      }
    }
  }
  const seen = new Uint8Array(w * h), q = [];
  for (let x = 1; x < w - 1; x++) if (terrain[S * w + x] === FLOOR) {
    seen[S * w + x] = 1;
    q.push(S * w + x);
  }
  for (let k = 0; k < q.length; k++) {
    const i = q[k];
    for (const n of [i - 1, i + 1, i - w, i + w]) if (n >= 0 && n < w * h && !seen[n] && terrain[n] === FLOOR) {
      seen[n] = 1;
      q.push(n);
    }
  }
  for (let i = 0; i < w * h; i++) if (terrain[i] === FLOOR && !seen[i]) terrain[i] = WALL;
  const landP = new Uint8Array(w * h), seaP = new Uint8Array(w * h);
  const level = (d) => d < calm ? 0 : Math.min(bands - 1, 1 + Math.floor((d - calm) / (1 - calm) * (bands - 1)));
  for (let y = S; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (terrain[i] === FLOOR) landP[i] = level(depthOf(y));
  }
  const spawns = [];
  const has = /* @__PURE__ */ new Set();
  const add = (x, y) => {
    const i = y * w + x;
    if (terrain[i] !== FLOOR || land[i] || has.has(i) || x === reefX) return;
    has.add(i);
    spawns.push({ x, y, kind: 1 });
  };
  for (let y = S; y < h - 1; y += foodSpacing) {
    for (let x = 1; x < w - 1; x += foodSpacing) {
      const px = x + randInt(rng, 0, foodSpacing - 1), py = y + randInt(rng, 0, foodSpacing - 1);
      if (px >= w || py >= h) continue;
      if (rng() < 0.25 + 0.75 * depthOf(py)) add(px, py);
    }
  }
  for (let y = sharkLine; y < h - 1; y++) for (let x = 2; x < w - 2; x += 3) {
    if (terrain[y * w + x] === FLOOR && terrain[(y + 1) * w + x] !== FLOOR && rng() < 0.5) add(x, y);
  }
  const home = isl[nIsl - 1 >> 1], top = S - 4;
  const homeRect = { x: home.cx - 7, y: top, w: 14, h: 4 };
  const reef = [];
  for (let y = sharkLine; y < h; y++) {
    const i = y * w + reefX;
    if (terrain[i] === FLOOR) {
      terrain[i] = WALL;
      reef.push(i);
    }
  }
  const bayRect = { x: 1, y: sharkLine, w: bayW, h: bedMax - sharkLine };
  return { w, h, terrain, spawns, starts: [homeRect, bayRect], rooms: [], toxin: landP, toxinBy: [landP, seaP], startRealm: [0, 1], surface: S, land, sharkLine, reef, calmLine: S + Math.round(calm * (bedMax - S)) };
}
function makeRing(seed, width, h, foodSpacing, o) {
  const w = Math.max(256, Math.ceil(width / 64) * 64), Q = w / 4;
  const rng = makeRng(seed ^ 29289);
  const terrain = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    terrain[x] = WALL;
    terrain[(h - 1) * w + x] = WALL;
  }
  const base = Math.round(h * 0.05), hill = Math.round(h * 0.1), ph = [rng(), rng(), rng()].map((v) => v * 2 * Math.PI);
  const T = 2 * Math.PI / w;
  const ground = new Int16Array(w);
  for (let x = 0; x < w; x++) {
    const v = 0.5 + 0.3 * Math.sin(2 * T * x + ph[0]) + 0.15 * Math.sin(5 * T * x + ph[1]) + 0.05 * Math.sin(13 * T * x + ph[2]);
    ground[x] = h - 1 - base - Math.round(hill * v);
    for (let y = ground[x]; y < h - 1; y++) terrain[y * w + x] = WALL;
  }
  const top = Math.max(1, h - 1 - base - hill - Math.round(h * 0.18)), bottom = h - 1 - base;
  const gx = 8, gy = 3, gw = w / gx, gh = Math.ceil((bottom - top) / gy);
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
  for (let y = top; y < bottom; y++) {
    const j = Math.floor((y - top) / gy);
    for (let x = 0; x < w; x++) if (g[j * gw + Math.floor(x / gx)]) terrain[y * w + x] = WALL;
  }
  const seen = new Uint8Array(w * h), q = [];
  for (let x = 0; x < w; x++) {
    const i = w + x;
    if (terrain[i] === FLOOR) {
      seen[i] = 1;
      q.push(i);
    }
  }
  for (let k = 0; k < q.length; k++) {
    const i = q[k], x = i % w;
    for (const nb of [x ? i - 1 : i - 1 + w, x < w - 1 ? i + 1 : i + 1 - w, i - w, i + w]) if (nb >= 0 && nb < w * h && !seen[nb] && terrain[nb] === FLOOR) {
      seen[nb] = 1;
      q.push(nb);
    }
  }
  for (let i = 0; i < w * h; i++) if (terrain[i] === FLOOR && !seen[i]) terrain[i] = WALL;
  for (let x = 0; x < w; x++) {
    let y = h - 1;
    while (y > 0 && terrain[(y - 1) * w + x] !== FLOOR) y--;
    ground[x] = y;
  }
  const levels = Math.max(1, o.levels), alt = new Int8Array(h);
  for (let y = 0; y < h; y++) alt[y] = Math.min(levels - 1, Math.floor((h - 1 - y) * levels / h));
  const E = Math.max(2, Math.min(o.edge, Q / 2));
  const ramp = (x, a, b) => {
    let best = 0;
    for (const s of [x - w, x, x + w]) best = Math.max(best, Math.min(1, Math.max(0, (s - (a - E / 2)) / E), Math.max(0, (b + E / 2 - s) / E)));
    return best;
  };
  const level = (p, top2) => Math.min(top2, Math.floor(p * (top2 + 1)));
  const cold = new Int8Array(w), heat = new Int8Array(w), barren = new Float32Array(w), run = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    cold[x] = level(ramp(x + 0.5, Q, 2 * Q), o.cold);
    barren[x] = ramp(x + 0.5, 2 * Q, 3 * Q);
    heat[x] = level(ramp(x + 0.5, 3 * Q, w), o.heat);
    run[x] = x && cold[x] === cold[x - 1] && heat[x] === heat[x - 1] ? run[x - 1] : x;
  }
  const mp = Array.from({ length: 3 }, () => rng() * 2 * Math.PI);
  const meadow = (x) => Math.max(0.08, Math.min(1, 0.5 + 0.45 * (Math.sin(3 * T * x + mp[0]) + 0.6 * Math.sin(7 * T * x + mp[1]) + 0.3 * Math.sin(17 * T * x + mp[2]))));
  const spawns = [], ranks = [];
  for (let y = 1; y < h - 1; y += foodSpacing) {
    for (let x = 0; x < w; x += foodSpacing) {
      const px = x + randInt(rng, 0, foodSpacing - 1), py = y + randInt(rng, 0, foodSpacing - 1);
      if (py >= h - 1 || px >= w) continue;
      const i = py * w + px;
      if (terrain[i] !== FLOOR) continue;
      const ledge = terrain[i + w] !== FLOOR ? 2 : 1, air = alt[py] > 0 ? 0.5 : 1;
      if (rng() < 0.3 * meadow(px) * ledge * air) {
        spawns.push({ x: px, y: py, kind: 1 });
        ranks.push(rng());
      }
    }
  }
  const sw = Math.min(300, Q - E), sx = Math.round(Q / 2 - sw / 2);
  let g0 = h;
  for (let x = sx; x < sx + sw; x++) g0 = Math.min(g0, ground[x]);
  const start = { x: sx, y: Math.max(1, g0 - 50), w: sw, h: Math.min(48, g0 - 2) };
  return {
    w,
    h,
    terrain,
    spawns,
    starts: [start],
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
    const out = new _Paged(kind, length, 0, this.bits);
    for (let k = 0; k < this.pages.length; k++) {
      const p = this.pages[k];
      out.pages[k] = typeof p === "number" ? p : kind === this.kind ? p : KINDS[kind].from(p);
    }
    out.fold(this.pages.length - 1);
    return out;
  }
  /** A copy `length` long, these values starting at `at`, `fill` elsewhere (a grid growing rows). */
  grown(length, at, fill) {
    const out = new _Paged(this.kind, length, fill, this.bits), P = this.P;
    for (let k = 0; k < this.pages.length; k++) {
      const p = this.pages[k], n = Math.min(P, this.length - k * P), base = at + k * P;
      if (typeof p === "number") {
        if (p !== out.round(fill)) for (let j = 0; j < n; j++) out.set(base + j, p);
      } else for (let j = 0; j < n; j++) out.set(base + j, p[j]);
    }
    return out;
  }
  fold(k) {
    const p = this.pages[k];
    if (k < 0 || typeof p === "number" || (k + 1) * this.P > this.length) return;
    for (let j = 1; j < p.length; j++) if (p[j] !== p[0]) return;
    this.pages[k] = p[0];
  }
  static from(a, bits = 12) {
    const out = new _Paged(a.constructor.name, a.length, 0, bits), P = out.P;
    for (let k = 0; k < out.pages.length; k++) {
      const s = a.subarray(k * P, (k + 1) * P), v = s[0];
      let same = s.length === P;
      for (let j = 1; same && j < s.length; j++) same = s[j] === v;
      if (same) out.pages[k] = v;
      else {
        const p = new KINDS[out.kind](P);
        p.set(s);
        out.pages[k] = p;
      }
    }
    return out;
  }
  /** The array's bytes, a piece at a time (what saving the plain array would write). */
  *bytes() {
    const C = KINDS[this.kind], B = C.BYTES_PER_ELEMENT, P = this.P;
    const R = Math.max(1, (1 << 20) / (P * B));
    let run, rv = 0;
    for (let k = 0; k < this.pages.length; ) {
      const p = this.pages[k];
      if (typeof p === "number") {
        let m = 1;
        while (m < R && k + m < this.pages.length && this.pages[k + m] === p) m++;
        if (!run || rv !== p) {
          run = new Uint8Array(new C(R * P).fill(p).buffer);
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
var RULES = 7;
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
  const out = items.slice(), n = out.length;
  if (n <= 48) {
    for (let k = 1; k < n; k++) {
      const v = out[k];
      let j = k - 1;
      while (j >= 0 && out[j] > v) {
        out[j + 1] = out[j];
        j--;
      }
      out[j + 1] = v;
    }
    return out;
  }
  if (SORT_SCRATCH.length < n) SORT_SCRATCH = new Int32Array(2 * n);
  const a = SORT_SCRATCH;
  for (let k = 0; k < n; k++) a[k] = out[k];
  a.subarray(0, n).sort();
  for (let k = 0; k < n; k++) out[k] = a[k];
  return out;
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
function shaped(w) {
  return {
    id: w.id,
    lineage: w.lineage,
    gen: w.gen,
    zone: w.zone,
    realm: w.realm,
    parent: w.parent,
    born: w.born,
    diesAt: w.diesAt,
    aged: w.aged,
    pace: w.pace,
    traits: w.traits,
    dents: w.dents,
    name: w.name,
    alive: w.alive,
    ipX: w.ipX,
    ipY: w.ipY,
    ox: w.ox,
    oy: w.oy,
    dir: w.dir,
    stack: w.stack,
    maxSize: w.maxSize,
    speed: w.speed,
    accum: w.accum,
    lastOk: w.lastOk,
    lastAct: w.lastAct,
    cellCount: w.cellCount,
    executed: w.executed,
    stats: w.stats,
    harmedAt: w.harmedAt,
    home: w.home,
    leftHomeAt: w.leftHomeAt,
    roomsSeen: w.roomsSeen,
    deathReason: w.deathReason,
    diedAt: w.diedAt,
    spec: w.spec,
    [CELLS]: void 0
    // (not copied: a spread child must find its own)
  };
}
var World = class {
  constructor(seed, specs2) {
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
    for (const s of specs2) {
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
    const R = this.board.ring, y = i / this.w | 0;
    return R.cold[this.climateCol(i - y * this.w)] + R.alt[y];
  }
  needK(i) {
    const R = this.board.ring;
    return R.heat[this.climateCol(i % this.w)];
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
    const before = this.board.startRealm ? this.livingList.filter((w) => w.realm === realm && w.gen === 0).length : 0;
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
      this.livingList = this.livingList.filter((w) => w.alive);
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
    const w = this.w;
    if (x >= 0 && x < w) return x;
    x %= w;
    return x < 0 ? x + w : x;
  }
  /** a − b across the board: the Ring's shorter way round (−w/2 … w/2 − 1); elsewhere plain a − b. */
  dxw(a, b) {
    let d = a - b;
    if (!this.wrap) return d;
    const w = this.w, half = w >> 1;
    if (d < -half || d >= half) {
      d %= w;
      if (d < -half) d += w;
      else if (d >= half) d -= w;
    }
    return d;
  }
  /** Cell c's neighbour in direction d (DX/DY), across the Ring's seam. Elsewhere c + the step, edge or not (edge columns are wall). */
  nbr(c, d) {
    const w = this.w;
    if (d === 0) return this.wrap && (c + 1) % w === 0 ? c + 1 - w : c + 1;
    if (d === 2) return this.wrap && c % w === 0 ? c - 1 + w : c - 1;
    return d === 1 ? c + w : c - w;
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
    const ids = this.owner, n = ids.length, out = new Int32Array(n);
    const S = this[SLOTS] = new Slots(), of = /* @__PURE__ */ new Map();
    let last = NaN, ls = 0;
    for (let i = 0; i < n; i++) {
      const v = ids[i];
      if (v < 0) {
        out[i] = v;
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
      out[i] = ls;
    }
    this.owner = out;
  }
  /** `owner` as a save holds it: ids, as a Float64Array's bytes, a MB at a time. */
  *ownerBytes() {
    const o = this.owner, ids = this.slots.ids, P = 1 << 17;
    for (let a = 0; a < o.length; a += P) {
      const b = Math.min(o.length, a + P), out = new Float64Array(b - a);
      for (let i = a; i < b; i++) {
        const s = o[i];
        out[i - a] = s >= 0 ? ids[s] : s;
      }
      yield new Uint8Array(out.buffer);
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
    let out = this.sortedCells.get(id);
    if (!out) {
      out = Array.from(Int32Array.from(set).sort());
      this.sortedCells.set(id, out);
    }
    return out;
  }
  log(kind, text, who) {
    this.events.push({ t: this.t, kind, text, who });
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
    const mine = this.mineOf(wr), n = mine.length, me = this.slotOf(wr), w = this.w, owner = this.owner;
    const start = this.idx(wr.ipX, wr.ipY);
    if (owner[start] !== me || start === skip) return skip < 0 ? mine : mine.filter((c) => c !== skip);
    if (REACH_SEEN.length < n) {
      REACH_SEEN = new Uint8Array(2 * n);
      REACH_QUEUE = new Int32Array(2 * n);
    }
    const seen = REACH_SEEN, queue = REACH_QUEUE;
    seen.fill(0, 0, n);
    let q = 0, got = 1;
    const s0 = placeIn(mine, start);
    if (s0 < 0) return this.unreachedBySet(wr, skip);
    seen[s0] = 1;
    queue[q++] = start;
    while (q) {
      const c = queue[--q];
      const x = c % w, y = c / w | 0;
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
    const out = [];
    for (let k = 0; k < n; k++) if (!seen[k] && mine[k] !== skip) out.push(mine[k]);
    return out;
  }
  /** unreached as it was, by a Set (a fallback that never runs while the cell sets match the grid). */
  unreachedBySet(wr, skip) {
    const mine = this.mineOf(wr);
    const seen = /* @__PURE__ */ new Set();
    const start = this.idx(wr.ipX, wr.ipY);
    if (this.ownerOf(start) !== wr.id || start === skip) return mine.filter((c) => c !== skip);
    const queue = [start];
    seen.add(start);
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
      const hm = wr.home, w = this.w, narrowAt = this.narrow.isZero() ? void 0 : this.narrow;
      let home = 0, narrow = 0, x0 = w, y0 = this.h, x1 = -1, y1 = -1;
      if (wr.leftHomeAt === void 0 || this.board.rooms.length) {
        for (const c of cells) {
          const y = c / w | 0, x = c - y * w;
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
        const ins = wr.traits.insulation, arm = wr.traits.armor, list = doomed.slice();
        doomed.length = 0;
        for (const c of list) {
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
    const tr = this.freshTraits(wr, cs), insulation = tr.insulation, armor = tr.armor, R = this.board.ring;
    const shell = CONFIG.shellBurn, fat = CONFIG.fatBurn, code = this.code, items = cs.items, w = this.w, off = this.offNow();
    const doomed = RING_DOOMED;
    if (!items.length) return 0;
    let lo = Infinity, hi = -1;
    for (let j = 0; j < items.length; j++) {
      const c = items[j];
      if (c < lo) lo = c;
      if (c > hi) hi = c;
    }
    const ylo = lo / w | 0, yhi = hi / w | 0;
    let xa, xb;
    const mine = cs.sorted;
    if (mine && cs.shapeOf === mine && cs.dx0 === cs.dx0) {
      const x = mine[0] % w;
      xa = x + cs.dx0;
      xb = x + cs.dx1;
    } else {
      const x = items[0] % w;
      let d0 = 0, d1 = 0;
      for (let j = 1; j < items.length; j++) {
        const d = this.dxw(items[j] % w, x);
        if (d < d0) d0 = d;
        if (d > d1) d1 = d;
      }
      xa = x + d0;
      xb = x + d1;
    }
    let ca = (xa - off) % w, cb = (xb - off) % w;
    if (ca < 0) ca += w;
    if (cb < 0) cb += w;
    if (R.alt[ylo] === R.alt[yhi] && ca <= cb && R.run[ca] === R.run[cb] && Number.isInteger(shell * 1048576) && Number.isInteger(fat * 1048576)) {
      let s = cs.burnSum;
      if (s !== s) {
        s = 0;
        for (let j = 0; j < items.length; j++) {
          const g = code[items[j]];
          s += g === K || g === INSUL ? shell : g === FAT ? fat : 1;
        }
        cs.burnSum = s;
      }
      const nI = R.cold[ca] + R.alt[ylo], nK = R.heat[ca];
      const over = Math.max(nI - insulation, nK - armor);
      if (over > 0) {
        const p = CONFIG.toxinRate * CONFIG.toxinStep ** (over - 1);
        for (let j = 0; j < items.length; j++) if (this.rng() < p) doomed.push(items[j]);
      }
      return s * 2 ** (nI + nK);
    }
    let burn = 0;
    for (let j = 0; j < items.length; j++) {
      const c = items[j], y = c / w | 0, g = code[c];
      let k = c - y * w - off;
      if (k < 0) k += w;
      const nI = R.cold[k] + R.alt[y], nK = R.heat[k];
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
      const w = this.w, h = this.h, bw = w + 7 >> 3, food = new Uint8Array(bw * (h + 7 >> 3));
      for (let y = 0; y < h; y++) {
        const row = y * w, b = (y >> 3) * bw;
        for (let x = 0; x < w; x++) if (resource[row + x] !== 0 || owner[row + x] === DEBRIS) food[b + (x >> 3)]++;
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
    const food = this.foodBlocks(), bw = this.scratch.foodW, W = this.w, x = mine[0] % W;
    this.shape(set, mine);
    if (set.dx0 !== set.dx0) {
      let d0 = 0, d1 = 0;
      for (let k = 1; k < mine.length; k++) {
        const d = this.dxw(mine[k] % W, x);
        if (d < d0) d0 = d;
        if (d > d1) d1 = d;
      }
      set.dx0 = d0;
      set.dx1 = d1;
    }
    const x0 = x + set.dx0, x1 = x + set.dx1;
    const by0 = Math.max(0, (mine[0] / W | 0) - 1) >> 3, by1 = Math.min(this.h - 1, (mine[mine.length - 1] / W | 0) + 1) >> 3;
    if (this.wrap) {
      const bx02 = x0 - 1 >> 3, bx12 = x1 + 1 >> 3;
      for (let by = by0; by <= by1; by++) for (let bx = bx02; bx <= bx12; bx++) if (food[by * bw + (bx < 0 ? bx + bw : bx >= bw ? bx - bw : bx)]) return true;
      return false;
    }
    const bx0 = Math.max(0, x0 - 1) >> 3, bx1 = Math.min(W - 1, x1 + 1) >> 3;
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
    for (const f of this.livingList.filter((w) => w.realm === 0 && w.gen === 0)) {
      const S = this.board.surface ?? 0, calm = this.board.calmLine ?? S;
      const room = this.board.starts[0];
      for (let n = 0, tries = 0; n < CONFIG.seals && tries < CONFIG.seals * 50; tries++) {
        const bay = this.board.starts[1], x0 = bay ? bay.x + bay.w + 2 : 0;
        if (CONFIG.ring && f.spec.start === "spread") {
          const ox2 = Math.floor((n + this.rng()) * this.w / CONFIG.seals), g = this.board.ring.ground;
          let top = this.h;
          for (const c of f.spec.cells) top = Math.min(top, g[this.wx(ox2 + c.x)]);
          const oy2 = top - f.spec.height - Math.floor(this.rng() * 4);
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
    const w = this.w, id = wr.id, me = this.slotOf(wr), wrap = this.wrap;
    let armor = 0, insulation = 0, mass = 0, move = 0, bite = 0, plants = 0, meat = 0, fat = 0;
    const cells = this.cellSets.get(id)?.items;
    if (cells) for (let j = 0; j < cells.length; j++) {
      const c = cells[j];
      let g = this.code[c], flip = false, dbl = 1, weightless = false;
      for (let k = 0; k < 4; k++) {
        const nb = k === 0 ? wrap && c % w === 0 ? c - 1 + w : c - 1 : k === 1 ? wrap && (c + 1) % w === 0 ? c + 1 - w : c + 1 : k === 2 ? c - w : c + w;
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
    const start = this.idx(wr.ipX, wr.ipY), mine = this.mineOf(wr), n = mine.length, me = this.slotOf(wr);
    if (SHED_AT.length < n) SHED_AT = new Int32Array(2 * n);
    const at = SHED_AT;
    at.fill(-1, 0, n);
    const queue = [start];
    const s0 = placeIn(mine, start);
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
    if (!odd && cells && queue.length === n && this.owner[start] === me) {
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
      const out = new Set(tried), items = cells.items;
      let m = 0;
      for (let k = 0; k < items.length; k++) if (!out.has(items[k])) items[m++] = items[k];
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
    const n = cells.length, w = this.w;
    const disc = new Int32Array(n).fill(-1), low = new Int32Array(n), parent = new Int32Array(n), next = new Uint8Array(n), cut = new Uint8Array(n);
    const stack = [0];
    disc[0] = 0;
    parent[0] = -1;
    let time = 1;
    while (stack.length) {
      const v = stack[stack.length - 1];
      if (next[v] < 4) {
        const d = next[v]++, c = cells[v], nx = c % w + DX[d], ny = (c / w | 0) + DY[d];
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
    for (const w of this.living()) {
      if (team === -1) team = w.lineage;
      else if (w.lineage !== team) return false;
    }
    return team !== -1 && this.allWarriors().some((w) => w.lineage !== team);
  }
  checkOver() {
    const living = this.living().length;
    if (CONFIG.endless && this.t < CONFIG.tickCap) return;
    if (living > 1 && this.t < CONFIG.tickCap && !this.oneTeamLeft()) return;
    const founders = [...this.bornIn.keys()];
    const teams = /* @__PURE__ */ new Map();
    for (const w of this.living()) teams.set(w.lineage, [...teams.get(w.lineage) ?? [], w]);
    if (founders.length > 1 && teams.size <= 1) {
      this.result = teams.size ? { over: true, winner: [...teams.keys()][0], reason: "last standing" } : { over: true, winner: null, reason: "mutual destruction" };
    } else if (founders.length === 1 && teams.size === 0) {
      this.result = { over: true, winner: null, reason: "died" };
    } else if (this.t >= CONFIG.tickCap) {
      const keys = (ms) => [
        ms.reduce((a, w) => a + w.cellCount, 0),
        ms.reduce((a, w) => a + w.maxSize, 0),
        ms.reduce((a, w) => a + w.speed, 0)
      ];
      const ranked = [...teams.entries()].map(([team, ms]) => ({ team, k: keys(ms) }));
      const cmp = (a, b) => {
        for (let k = 0; k < a.k.length; k++) if (Math.abs(a.k[k] - b.k[k]) >= 0.01) return b.k[k] - a.k[k];
        return 0;
      };
      ranked.sort(cmp);
      const tied = ranked.length > 1 && cmp(ranked[0], ranked[1]) === 0;
      const top = ranked[0], next = ranked[1];
      const by = !next || Math.abs(top.k[0] - next.k[0]) >= 0.01 ? `biggest body (${top.k[0]} cells)` : Math.abs(top.k[1] - next.k[1]) >= 0.01 ? `bodies tied, larger max size (${top.k[1].toFixed(1)})` : `bodies and max size tied, faster (${top.k[2].toFixed(2)})`;
      this.result = tied ? { over: true, winner: null, reason: "draw at tick cap" } : { over: true, winner: top.team, reason: `${by} at tick cap` };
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
    const w = this.w, dir = wr.dir;
    let best = -1, bestD = Infinity;
    if (dir === 0 || dir === 2) {
      const row0 = wr.ipY * w, pos = wr.ipX, fwd = dir === 0;
      for (let k = 0; k < cells.length; k++) {
        const p = cells[k] - row0;
        if (p < 0 || p >= w || p === pos) continue;
        const d = fwd ? p > pos ? p - pos : p - pos + w : p < pos ? pos - p : pos - p + w;
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      }
    } else {
      const h = this.h, x = wr.ipX, pos = wr.ipY, fwd = dir === 1;
      for (let k = 0; k < cells.length; k++) {
        const p = (cells[k] - x) / w;
        if (p !== (p | 0) || p === pos) continue;
        const d = fwd ? p > pos ? p - pos : p - pos + h : p < pos ? pos - p : pos - p + h;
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
      for (const sp of this.board.spawns) consider(this.idx(sp.x, sp.y));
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
    const r = CONFIG.sight, maxD = 2 * (r + 16), W = this.w, wrap = this.wrap, ipX = wr.ipX;
    let bx0 = Infinity, bx1 = -Infinity;
    for (const c of mine) {
      const x = ipX + this.dxw(c % W, ipX);
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
    }
    const by0 = mine.length ? mine[0] / W | 0 : this.h, by1 = mine.length ? mine[mine.length - 1] / W | 0 : -1;
    let x0 = Math.max(ipX - r - 16, bx0 - r), x1 = Math.min(ipX + r + 16, bx1 + r);
    if (!wrap) {
      x0 = Math.max(0, x0);
      x1 = Math.min(W - 1, x1);
    }
    const y0 = Math.max(0, wr.ipY - r - 16, by0 - r), y1 = Math.min(this.h - 1, wr.ipY + r + 16, by1 + r);
    const fxu = ipX + this.dxw(fx, ipX), ww = x1 - x0 + 1;
    const owner = this.owner, resource = this.resource, me = this.slotOf(wr), ids = this.slots.ids, busy = this.busyGrid();
    const need = type === T_DEBRIS ? 8 : type === T_ENEMY ? 1 : type === T_SIZE || type === T_SPEED || type === T_RESOURCE ? 2 : 3;
    const keys = SCAN_KEYS;
    let n = 0;
    for (let y = y0; y <= y1; y++) {
      const ady = y < fy ? fy - y : y - fy;
      if (ady > maxD) continue;
      const row = y * W, place = (y - y0) * ww - x0;
      for (let x = x0; x <= x1; x++) {
        const i = row + (x < 0 ? x + W : x >= W ? x - W : x), b = busy[i];
        if (!(b & need) || b & 4) continue;
        const o = owner[i], res = resource[i];
        const t = o === DEBRIS ? T_DEBRIS : o >= 0 && o !== me ? T_ENEMY : res === 1 ? T_SIZE : res === 2 ? T_SPEED : T_NOTHING;
        if (t === T_NOTHING) continue;
        if (!(type === T_RESOURCE ? t === T_SIZE || t === T_SPEED : t === type)) continue;
        if (t === T_ENEMY && this.warrior(ids[o]).lineage === wr.lineage) continue;
        const d = ady + (x < fxu ? fxu - x : x - fxu);
        if (d > maxD) continue;
        keys[n++] = d * 65536 + place + x;
      }
    }
    const found = keys.subarray(0, n).sort();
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
    const mine = this.mineOf(wr), set = this.cells(wr), w = this.w;
    const me = this.slotOf(wr);
    const lead = set && mine.length ? this.edge(set, mine, d, me) : void 0;
    if (lead && CONFIG.island) for (let j = 0; j < lead.length; j++) {
      const c = mine[lead[j]];
      if (!this.passable(wr, c % w + DX[d], (c / w | 0) + DY[d])) return false;
    }
    else if (lead) {
      const busy = this.busyGrid(), h = this.h, wrap = this.wrap;
      for (let j = 0; j < lead.length; j++) {
        const c = mine[lead[j]];
        let x = c % w + DX[d];
        const y = (c / w | 0) + DY[d];
        if (wrap) x = x < 0 ? x + w : x >= w ? x - w : x;
        if (x < 0 || y < 0 || x >= w || y >= h || busy[y * w + x]) return false;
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
    const owner = this.owner, code = this.code, id = wr.id, delta = DY[d] * w + DX[d];
    if (!set) {
      this.cellSets.set(id, new Cells());
    } else if (n) {
      const trail = this.edge(set, mine, (d + 2) % 4, me), items = set.items;
      for (let k = 0; k < n; k++) codes[k] = code[mine[k]];
      const busy = this.keptBusy();
      let seam = false;
      if (this.wrap && DX[d]) {
        const edgeX = DX[d] > 0 ? w - 1 : 0;
        for (let k = 0; k < n; k++) if (mine[k] % w === edgeX) {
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
      const w = this.w, h = this.h, owner = this.owner, out = [], wrap = this.wrap;
      for (let k = 0; k < mine.length; k++) {
        const c = mine[k], ny = (c / w | 0) + DY[d];
        let nx = c % w + DX[d];
        if (wrap) nx = nx < 0 ? nx + w : nx >= w ? nx - w : nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || owner[ny * w + nx] !== me) out.push(k);
      }
      e = set.edges[d] = Int32Array.from(out);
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
    const id = wr.id, w = this.w, me = this.slotOf(wr);
    const mine = this.cellsOf(id);
    if (mine.length < 2) return this.opShift(wr, d);
    const ipX = wr.ipX, colOf = (c) => ipX + this.dxw(c % w, ipX);
    const along = (c) => colOf(c) * DX[d] + (c / w | 0) * DY[d];
    const across = (c) => colOf(c) * DY[d] - (c / w | 0) * DX[d];
    const place = (c) => (c / w | 0) * w + colOf(c);
    let mid = 0;
    for (const c of mine) mid += across(c);
    mid /= mine.length;
    const order = mine.slice().sort((a, b) => along(a) - along(b) || place(a) - place(b));
    for (const src of order) {
      const rest = mine.length - 1;
      const start = mine[0] === src ? mine[1] : mine[0];
      const seen = /* @__PURE__ */ new Set([start]);
      const queue = [start];
      while (queue.length) {
        const c = queue.pop();
        const x = c % w, y = c / w | 0;
        for (let k = 0; k < 4; k++) {
          const nx = x + DX[k], ny = y + DY[k];
          if (!this.inBounds(nx, ny)) continue;
          const n = this.idx(nx, ny);
          if (n !== src && this.owner[n] === me && !seen.has(n)) {
            seen.add(n);
            queue.push(n);
          }
        }
      }
      if (seen.size !== rest) continue;
      let best = -1, bestAlong = along(src), bestAcross = Infinity;
      for (const c of mine) {
        if (c === src) continue;
        const x = c % w, y = c / w | 0;
        for (let k = 0; k < 4; k++) {
          const nx = x + DX[k], ny = y + DY[k];
          if (!this.isFree(nx, ny) || this.sharkBlocked(wr, ny)) continue;
          const t = this.idx(nx, ny);
          const a = along(t), off = Math.abs(across(t) - mid);
          if (a > bestAlong || a === bestAlong && best >= 0 && (off < bestAcross || off === bestAcross && place(t) < place(best))) {
            if (a > along(src)) {
              best = t;
              bestAlong = a;
              bestAcross = off;
            }
          }
        }
      }
      if (best < 0) return false;
      this.setOwner(best, id);
      this.code[best] = this.code[src];
      this.setOwner(src, NONE);
      this.code[src] = 0;
      const bx = best % w, by = best / w | 0, sx = src % w, sy = src / w | 0;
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
    const W = this.w, H = this.h, owner = this.owner, busy = this.busyGrid(), wrap = this.wrap;
    const meatShare = this.dietShare(wr, "meat"), plantShare = this.dietShare(wr, "plants");
    for (const c of mine) {
      const x = c % W, y = c / W | 0;
      for (let d = 0; d < 4; d++) {
        let nx = x + DX[d];
        const ny = y + DY[d];
        if (wrap) nx = nx < 0 ? nx + W : nx >= W ? nx - W : nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const i = ny * W + nx;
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
    const R = this.reach(wr);
    const mine = new Uint8Array(GLYPHS.length + 1);
    for (const c of this.mineOf(wr)) mine[this.code[c]] = 1;
    let best = -1, bx = 0, by = 0;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const x = wr.ipX + dx, y = wr.ipY + dy, d = Math.abs(dx) + Math.abs(dy);
        if (best >= 0 && d >= best) continue;
        const o = this.ownerAt(x, y);
        if (o < 0 || o === wr.id || mine[this.code[this.idx(x, y)]] || this.seer(wr.id, x, y, R) < 0) continue;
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
        const oldest = living.filter((w) => w !== wr).reduce((a, w) => w.born < a.born ? w : a);
        this.kill(oldest, "reaped (oldest)");
      }
    } else if (this.livingList.length >= CONFIG.maxWarriors && this.living().length >= CONFIG.maxWarriors) return false;
    if (CONFIG.ring && CONFIG.crowd > 0 && (this.tileCount[this.tileOf(wr.ipX, wr.ipY)] ?? 0) >= CONFIG.crowd) return false;
    const mine = this.mineOf(wr), W = this.w;
    let mx0 = Infinity, mx1 = -Infinity, my0 = Infinity, my1 = -Infinity;
    const xr = mine.length ? mine[0] % W : 0;
    for (const c of mine) {
      const x = xr + this.dxw(c % W, xr), y = c / W | 0;
      if (x < mx0) mx0 = x;
      if (x > mx1) mx1 = x;
      if (y < my0) my0 = y;
      if (y > my1) my1 = y;
    }
    const bw = mx1 - mx0 + 1, bh = my1 - my0 + 1;
    const ox = DX[d] * (bw + 1), oy = DY[d] * (bh + 1);
    for (const c of mine) if (!this.passable(wr, c % W + ox, (c / W | 0) + oy)) return false;
    const steps = Math.abs(ox) + Math.abs(oy);
    for (const c of mine) {
      const x = c % W, y = c / W | 0;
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
      const i = this.idx(mine[k] % W + ox, (mine[k] / W | 0) + oy);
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

// src/sim/ascii.ts
var LETTERS = "ABCDEFGH";
function asciiMap(world2, opts = {}) {
  const rows = [];
  const ips = new Set(world2.allWarriors().filter((w) => w.alive).map((w) => world2.idx(w.ipX, w.ipY)));
  for (let y = 0; y < world2.h; y++) {
    let row = "";
    for (let x = 0; x < world2.w; x++) {
      const i = world2.idx(x, y);
      const o = world2.ownerOf(i);
      if (!world2.isFloor(x, y)) row += "#";
      else if (o >= 0) {
        if (opts.glyphs) row += glyphOf(world2.code[i]);
        else {
          const L = LETTERS[world2.warrior(o).lineage] ?? "?";
          row += ips.has(i) ? L.toLowerCase() : L;
        }
      } else if (o === DEBRIS) row += "%";
      else if (world2.resource[i] === 1) row += "+";
      else if (world2.resource[i] === 2) row += "*";
      else row += o === NONE ? " " : "?";
    }
    rows.push(row);
  }
  return rows.join("\n");
}
function asciiBody(world2, id) {
  const cells = world2.cellsOf(id);
  if (!cells.length) return "(no cells)";
  const ax = cells[0] % world2.w;
  const xs = cells.map((c) => ax + world2.dxw(c % world2.w, ax)), ys = cells.map((c) => c / world2.w | 0);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const wr = world2.warrior(id);
  const rows = [`ip at ${ax + world2.dxw(wr.ipX, ax) - x0},${wr.ipY - y0} dir ${"ESWN"[wr.dir]}`];
  for (let y = y0; y <= y1; y++) {
    let row = "";
    for (let x = x0; x <= x1; x++) {
      const i = world2.idx(x, y);
      row += world2.ownerOf(i) === id ? glyphOf(world2.code[i]) : " ";
    }
    rows.push(row.replace(/\s+$/, ""));
  }
  return rows.join("\n");
}
function statusLine(world2) {
  return world2.allWarriors().filter((w) => w.gen === 0 || w.alive).map(
    (w) => `${LETTERS[w.lineage]}${w.gen ? `(g${w.gen})` : ""}:${w.name} ${w.alive ? `cells=${w.cellCount}/${Math.floor(w.maxSize)} spd=${w.speed.toFixed(2)}` : `dead@${w.diedAt} (${w.deathReason})`}`
  ).join(" | ");
}

// src/sim/match.ts
function summarize(world2) {
  return {
    seed: world2.seed,
    ticks: world2.t,
    winner: world2.result.winner === null ? null : world2.warrior(world2.result.winner).name,
    reason: world2.result.reason,
    warriors: world2.allWarriors().map((w) => ({
      name: w.name,
      alive: w.alive,
      cells: w.cellCount,
      executed: w.executed,
      death: w.deathReason
    }))
  };
}

// src/sim/warrior-file.ts
function parseWarrior(text, fallbackName = "warrior") {
  const lines = text.replace(/\r/g, "").split("\n");
  const sep = lines.findIndex((l) => l.trim() === "---");
  if (sep < 0) throw new Error(`${fallbackName}: missing '---' line between header and body`);
  const header = {};
  for (const l of lines.slice(0, sep)) {
    if (!l.trim() || l.trim().startsWith("#")) continue;
    const m = l.match(/^\s*(\w+)\s*:\s*(.*)$/);
    if (m) header[m[1].toLowerCase()] = m[2].trim();
  }
  const grid = lines.slice(sep + 1);
  while (grid.length && !grid[grid.length - 1].trim()) grid.pop();
  const cells = [];
  let width = 0;
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === " ") continue;
      if (!(ch in CODE)) throw new Error(`${fallbackName}: unknown glyph '${ch}' at ${x},${y}`);
      cells.push({ x, y, code: CODE[ch] });
      width = Math.max(width, x + 1);
    }
  });
  if (!cells.length) throw new Error(`${fallbackName}: empty body`);
  let ip = { x: cells[0].x, y: cells[0].y };
  if (header.ip) {
    const [x, y] = header.ip.split(/[\s,]+/).map(Number);
    ip = { x, y };
    if (!cells.some((c) => c.x === x && c.y === y)) throw new Error(`${fallbackName}: ip ${x},${y} is not a cell`);
  }
  const dir = header.dir ? DIR_NAMES.indexOf(header.dir.toUpperCase()) : 0;
  if (dir < 0) throw new Error(`${fallbackName}: bad dir '${header.dir}'`);
  return { name: header.name || fallbackName, dir, ip, cells, width, height: grid.length, source: text, realm: header.realm, start: header.start };
}

// src/sim/dish.ts
var DISH_DEFAULTS = {
  size: 160,
  // plate diameter (cells)
  bands: 5,
  // toxin levels 0 (middle) … 4 (rim)
  food: 5,
  // about one food spot per food² cells
  spawn: 40,
  // ticks a food spot needs untouched to regrow
  ripen: 300,
  // an uneaten pickup grows one pickup's worth every this many ticks…
  ripemax: 5,
  // …up to this many (so fresh territory is rich, picked-over ground poor)
  toxin: 1e-3,
  // per tick, a cell's chance of dying one toxin level above its warrior's armor…
  step: 10,
  // …times this for each further level
  error: 0.02,
  // DIVIDE: chance each copied cell becomes a random glyph
  insert: 0.02,
  // DIVIDE: chance the child gains a fat cell
  delete: 0.02,
  // DIVIDE: chance the child loses a cell
  life: 6e3,
  // typical lifespan (each warrior's is 50–150% of it)
  cap: 0,
  // most warriors alive at once (DIVIDE fails at the cap); 0 = no cap: food and space decide
  island: 0,
  // 1 = island survival (side view: islanders and sea creatures; size = width)
  ring: 0,
  // 1 = The Ring (a wrapping world of climates that turn with the seasons; size = columns round, rounded up to 64s)
  tall: 1536,
  // ring: rows
  levels: 5,
  // ring: altitude levels (equal bands of rows from the bottom; each adds 1 to the insulation need)
  cold: 4,
  // ring: Frozen's insulation need
  heat: 4,
  // ring: Scorched's armor need
  edge: 300,
  // ring: the graded edge between climates, in columns
  season: 0,
  // ring: ticks for the climates to turn one column (0 = still; the default is tides alone)
  tide: 300,
  // ring: the climates sway this many columns each way (0 = no tides)…
  tideperiod: 2e5,
  // …and back every this many ticks
  graze: 0.7,
  // ring: eating a plant multiplies its spot's fertility by this…
  recover: 2e4,
  // …and it recovers toward 1 with this time constant (ticks)
  barren: 0.1,
  // ring: share of plant spots that grow in Barren…
  barrencap: 0.3,
  // …and their fertility cap
  crowd: 24,
  // ring: DIVIDE fails where the parent's tile (64×64) already holds this many bodies (local crowding, not a global cap)
  stomach: 4,
  // ring: each cell adds this much to the body's largest max size (its store)…
  fatstore: 16,
  // …and each fat cell this much
  hunger: 1500,
  // ring: ticks a full body of plain cells lasts unfed where nothing is needed (all cells burn 2^need×)
  shell: 1,
  // ring: armor (K) and insulation (I) cells burn this many times a plain cell
  fat: 0.5,
  // ring: fat cells burn this many times a plain cell
  starve: 600,
  // island: ticks an unfed seal with max size 20 lasts
  sharkstarve: 6e3,
  // island: the same for a shark (10×, like its lifespan)
  sharklife: 10,
  // island: shark lifespan, times a seal's
  kelp: 8,
  // island: max size a seal gains per kelp (times ripeness)
  seafeed: 3,
  // island: max size a sea creature gains per dead cell (and per cell of a seal it kills)
  bite: 2,
  // island: a shark's BOMB reach
  full: 0.75,
  // island: a shark at this share of its size cap is full and won't bite
  shallows: 0.4,
  // island: top share of the water sharks can't enter
  calm: 0.25,
  // island: top share of the water with no pressure
  depth: 0.75,
  // island: sea depth as a share of its width
  arrive: 6e4,
  // island: tick the reef channel opens and the sharks swim in
  seals: 60
  // island: seals already spread through the calm water at the start
};
function applyDish(get) {
  const o = {};
  for (const [k, d] of Object.entries(DISH_DEFAULTS)) {
    const v = get(k);
    o[k] = v !== null && v !== "" ? Number(v) : d;
  }
  if (o.ring > 0) {
    const unset = (k) => (get(k) ?? "") === "";
    if (unset("size")) o.size = 4096;
    if (unset("ripen")) o.ripen = 250;
    if (unset("ripemax")) o.ripemax = 8;
    if (unset("toxin")) o.toxin = 5e-3;
    if (unset("seals")) o.seals = 40;
  }
  if (o.island > 0) {
    const unset = (k) => (get(k) ?? "") === "";
    if (unset("size")) o.size = 360;
    if (unset("ripen")) o.ripen = 250;
    if (unset("ripemax")) o.ripemax = 8;
    if (unset("toxin")) o.toxin = 5e-3;
  }
  CONFIG.plate = o.size;
  CONFIG.plateBands = o.bands;
  CONFIG.plateFood = o.food;
  CONFIG.spawnInterval = o.spawn;
  CONFIG.foodRipen = o.ripen;
  CONFIG.foodRipeMax = o.ripemax;
  CONFIG.toxinRate = o.toxin;
  CONFIG.toxinStep = o.step;
  CONFIG.copyError = o.error;
  CONFIG.copyInsert = o.insert;
  CONFIG.copyDelete = o.delete;
  CONFIG.lifespan = o.life;
  CONFIG.maxWarriors = o.cap > 0 ? o.cap : Infinity;
  CONFIG.island = o.island > 0;
  CONFIG.ring = o.ring > 0;
  CONFIG.tall = o.tall;
  CONFIG.levels = o.levels;
  CONFIG.cold = o.cold;
  CONFIG.heat = o.heat;
  CONFIG.edge = o.edge;
  CONFIG.season = o.season;
  CONFIG.tide = o.tide;
  CONFIG.tidePeriod = o.tideperiod;
  CONFIG.graze = o.graze;
  CONFIG.recover = o.recover;
  CONFIG.barrenSpots = o.barren;
  CONFIG.barrenCap = o.barrencap;
  CONFIG.starve = o.starve;
  CONFIG.sharkStarve = o.sharkstarve;
  CONFIG.sharkLife = o.sharklife;
  CONFIG.kelpFeed = o.kelp;
  CONFIG.seaFeed = o.seafeed;
  CONFIG.biteRange = o.bite;
  CONFIG.sharkFull = o.full;
  CONFIG.shallows = o.shallows;
  CONFIG.calm = o.calm;
  CONFIG.depth = o.depth;
  CONFIG.sharkArrive = o.arrive;
  CONFIG.seals = o.seals;
  CONFIG.reaperCap = 0;
  CONFIG.crowd = o.crowd;
  CONFIG.stomach = o.stomach;
  CONFIG.fatStore = o.fatstore;
  CONFIG.ringStarve = o.hunger;
  CONFIG.shellBurn = o.shell;
  CONFIG.fatBurn = o.fat;
  CONFIG.tickCap = 1e12;
  CONFIG.endless = true;
  return o;
}
var K2 = CODE["K"];
function armorOf(world2, id) {
  let n = 0;
  for (const c of world2.cellsOf(id)) if (world2.code[c] === K2) n++;
  return n;
}
function bandOf(world2, id) {
  const w = world2.warrior(id);
  return world2.board.toxin?.[world2.idx(w.ipX, w.ipY)] ?? 0;
}
function genomeOf(world2, id, sep = "/") {
  const cells = world2.cellsOf(id);
  if (!cells.length) return "";
  const xr = cells[0] % world2.w, xs = cells.map((c) => xr + world2.dxw(c % world2.w, xr)), ys = cells.map((c) => c / world2.w | 0);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  const rows = [];
  for (let y = y0; y <= y1; y++) {
    let r = "";
    for (let x = x0; x <= x1; x++) {
      const i = world2.idx(x, y);
      r += world2.ownerOf(i) === id ? glyphOf(world2.code[i]) : " ";
    }
    rows.push(r.replace(/\s+$/, ""));
  }
  return rows.join(sep);
}
function climateOf(world2, x) {
  return CLIMATES[Math.min(3, Math.floor(world2.climateCol(x) * 4 / world2.w))];
}
var WEAPON = { B: CODE["B"], W: CODE["W"], poison: CODE["@"] };

// src/sim/save.ts
var TYPED = { Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Float32Array, Float64Array };
var MAGIC = new TextEncoder().encode("andnow save 3\n");
function layout(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), td = new TextDecoder();
  if (MAGIC.every((b, i) => bytes[i] === b)) {
    const n2 = dv.getUint32(bytes.length - 4, true);
    const header2 = JSON.parse(td.decode(bytes.subarray(bytes.length - 4 - n2, bytes.length - 4)));
    return { header: header2, tableAt: MAGIC.length, blobAt: Math.ceil((MAGIC.length + header2.tableBytes) / 8) * 8 };
  }
  const n = dv.getUint32(0, true);
  const header = JSON.parse(td.decode(bytes.subarray(4, 4 + n)));
  return { header, tableAt: 4 + n, blobAt: Math.ceil((4 + n + (header.tableBytes ?? 0)) / 8) * 8 };
}
function loadWorld(bytes, share = false) {
  const { header, tableAt, blobAt: start } = layout(bytes);
  if (![1, 2, 3].includes(header.version)) throw new Error(`unknown save version ${header.version}`);
  const table = header.table ?? readTable(bytes.subarray(tableAt, tableAt + header.tableBytes));
  const rootId = header.root.$r;
  const ownerId = table[rootId].$o.owner?.$r;
  const objs = table.map((e, i) => {
    if ("$o" in e) return e.$o;
    if ("$ta" in e) {
      const C = TYPED[e.$ta];
      const at = bytes.byteOffset + start + e.off;
      if ((share || i === ownerId) && at % C.BYTES_PER_ELEMENT === 0) return new C(bytes.buffer, at, e.len);
      return new C(bytes.buffer.slice(at, at + e.len * C.BYTES_PER_ELEMENT));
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
  const world2 = Object.setPrototypeOf(objs[rootId], World.prototype);
  world2.rng = restoreRng(header.rng);
  const g = world2;
  if (!(g.ripe instanceof Paged)) g.ripe = Paged.from(g.ripe, RIPE_BITS);
  if (g.narrow && !(g.narrow instanceof Paged)) g.narrow = Paged.from(g.narrow);
  if (g.flesh && !(g.flesh instanceof Paged)) g.flesh = Paged.from(g.flesh);
  world2.reshape();
  const w = world2;
  for (const [id, set] of w.cellSets) if (id !== DEBRIS) w.cellSets.set(id, new Cells([...set]));
  for (const [id, set] of w.cellSets) if (!set.size && (id < 0 || !world2.warrior(id)?.alive)) w.cellSets.delete(id);
  w.sortedCells.clear();
  world2.slotOwners();
  return world2;
}
function readTable(bytes) {
  const td = new TextDecoder(), table = [];
  for (let i = 0; i < bytes.length; ) {
    let j = Math.min(i + (1 << 23), bytes.length);
    while (j < bytes.length && bytes[j - 1] !== 10) j++;
    const lines = td.decode(bytes.subarray(i, j)).split("\n");
    for (const l of lines) if (l) table.push(JSON.parse(l));
    i = j;
  }
  return table;
}
function restoreRng(state) {
  const r = makeRng(0);
  r.state = state;
  return r;
}

// warriors/amoeba.warrior
var amoeba_default = "name: Amoeba\n# The petri dish founder: a Gatherer (collect, head for the nearest resource) that DIVIDEs\n# every loop (D pops an empty stack = east): copies itself beside itself as a new\n# warrior. Its descendants are rivals like anyone else. The two fat cells under it are\n# spare: copy errors can turn them into armor (K) without breaking the program.\n---\nC6S$TMD\n..\n";

// warriors/bomber.warrior
var bomber_default = "name: Bomber\n# Like the Stalker, but bombs at range instead of poisoning by touch.\n# Found an enemy (top row): bomb it (fails quietly if out of range), step toward it.\n# Nothing in sight (bottom row): keep wandering; turn right when blocked.\nip: 0 1\n---\nv   >ooBT\\$:M\n>C2S|\n^   >$$:Me!+\n";

// warriors/climber.warrior
var climber_default = "name: Climber\nstart: spread\n# The cold grazer: the petri founder (collect, head for the nearest plant, move, divide)\n# with an insulation cell (I) off its code row, so it can live one level of cold up (the\n# Climb's step +1, the Ring's first level of Frozen or altitude), and copy errors on the fat can add more.\n---\nC6S$TMD\n .I.\n";

// warriors/diver.warrior
var diver_default = "name: Diver\nstart: spread\n# The armored grazer: the petri founder with an armor cell (K) off its code row, so it can\n# live one level of armor need in (the Climb's step -1, the Ring's first level of Scorched),\n# and copy errors on the fat can add more.\n---\nC6S$TMD\n .K.\n";

// warriors/gatherer.warrior
var gatherer_default = "name: Gatherer\n# One row, so the IP just loops along it forever (the row wraps within the body).\n# Collect anything touching me; find the nearest visible resource; head toward it\n# (TOWARD of 0,0 is a random direction, so with nothing in sight it wanders).\n---\nC6S$TM\n";

// warriors/hunter.warrior
var hunter_default = "name: Hunter\nstart: spread\n# The hunter, kraken stock: big and slow (a row of fat), one armor (K) (the Climb's step -1,\n# the Ring's first level of Scorched). On the Ring its copies start spread round the whole ring. B gives it a taste for\n# meat (its single C collects dead cells, not plants). Head for the nearest warrior (2 S),\n# bite the nearest foreign cell (B), head for the nearest dead cell (3 S), divide.\n---\nC2S$TMB3S$TMD\n......K......\n";

// warriors/roamer.warrior
var roamer_default = "name: Roamer\n# A gatherer with a memory: the wander direction lives at the bottom of the stack.\n# Found a resource (top row): head toward it, and adopt that as the wander direction.\n# Nothing in sight (bottom row): keep going the same way; turn right when blocked.\nip: 0 1\n---\nv   >T\\$:M\n>C6S|\n^   >$$:Me!+\n";

// warriors/shark.warrior
var shark_default = "name: Shark\nrealm: sea\n# Island survival's hunter: big and slow by design (a row of fat makes it heavy, so its\n# pace is about 2/3 of a seal's). Eats only dead cells, so it kills to eat: head for the\n# nearest seal it can see (2 S: never sharks, and not into the shallows), bite the nearest\n# one in reach (B, empty stack), then head for the nearest dead cell (3 S), collect, divide.\n---\nC2S$TMB3S$TMD\n.............\n";

// warriors/stalker.warrior
var stalker_default = "name: Stalker\n# Hunt the nearest enemy cell; when touching it, write the poison glyph @ into it.\n# The wander direction lives at the bottom of the stack (like the Roamer).\n# Middle row decides: SCAN for an enemy, `|` sends the IP north if found, south if not.\n# Found (top row): copy dx,dy (`oo`), write @ there (`'@` pushes the code of @ and\n# skips it), then step toward it and adopt that as the wander direction.\n# Not found (bottom row): drop dx,dy, keep wandering; turn right when blocked.\n# Both rows wrap back to their first cell, which points the IP back into the middle row.\n# (Without the branch, a failed SCAN gives 0,0 = my own IP cell, and I poison myself.)\nip: 0 1\n---\nv   >oo'@WT\\$:M\n>C2S|\n^   >$$:Me!+\n";

// warriors/turtle.warrior
var turtle_default = "name: Turtle\n# Stays put. Bombs the nearest enemy in range, grows armor in a random direction,\n# collects whatever touches it. The rings of `.` are armor and do nothing.\nip: 1 1\n---\n.........\n.2S$B4y0GC\n.........\n";

// warriors/viper.warrior
var viper_default = "name: Viper\n# Poison at range 2. Like the Bomber, but the found row writes `@` (code 9) into the\n# nearest enemy cell instead of bombing. WRITE fails quietly beyond range 2.\n# 9 is pushed as a number, so the Viper carries no `@` of its own to run into.\nip: 0 1\n---\nv   >oo9WT\\$:M\n>C2S|\n^   >$$:Me!+\n";

// src/warriors.ts
var BUNDLED = { amoeba: amoeba_default, bomber: bomber_default, climber: climber_default, diver: diver_default, gatherer: gatherer_default, hunter: hunter_default, roamer: roamer_default, shark: shark_default, stalker: stalker_default, turtle: turtle_default, viper: viper_default };

// src/sim/describe.ts
var DIR = ["east", "south", "west", "north"];
var THING = ["nothing", "a wall", "another body", "a dead cell", "a plant", "a plant", "a plant"];
function describeBody(world2, id) {
  const wr = world2.warrior(id);
  if (!wr?.alive) return null;
  const cells = world2.cellsOf(id), W = world2.w;
  if (!cells.length) return null;
  const mine = (x2, y2) => y2 >= 0 && y2 < world2.h && world2.ownerOf(world2.idx(x2, y2)) === id;
  const at = (x2, y2) => glyphOf(world2.code[world2.idx(x2, y2)]);
  const next = (x2, y2, d2) => {
    const span = d2 % 2 === 0 ? W : world2.h;
    for (let k = 1; k <= span; k++) {
      const nx = world2.wx(x2 + DX[d2] * k), ny = y2 + DY[d2] * k;
      const yy = (ny % world2.h + world2.h) % world2.h;
      if (mine(nx, yy)) return [nx, yy];
    }
    return [x2, y2];
  };
  const path = [], seen = /* @__PURE__ */ new Map();
  let x = wr.ipX, y = wr.ipY, d = wr.dir & 3, branchy = false, start = 0;
  for (let k = 0; k < 200; k++) {
    const key2 = `${x},${y},${d}`;
    if (seen.has(key2)) {
      start = seen.get(key2);
      break;
    }
    seen.set(key2, path.length);
    const g = at(x, y);
    path.push({ x, y, g, d });
    if (g === ">") d = 0;
    else if (g === "v") d = 1;
    else if (g === "<") d = 2;
    else if (g === "^") d = 3;
    else if (g === "r") d = (d + 2) % 4;
    else if (g === "[") d = (d + 3) % 4;
    else if (g === "]") d = (d + 1) % 4;
    else if (g === "_") {
      d = 0;
      branchy = true;
    } else if (g === "|") {
      d = 1;
      branchy = true;
    } else if (g === "?") branchy = true;
    [x, y] = next(x, y, d);
    if (g === "#" || g === "'") [x, y] = next(x, y, d);
  }
  let loop = path.slice(start);
  const xr0 = cells[0] % W, relx = (s) => xr0 + world2.dxw(s.x, xr0);
  const first = loop.reduce((b, s, k) => s.g !== "." && s.y === wr.oy && (b < 0 || relx(s) < relx(loop[b])) ? k : b, -1);
  if (first > 0) loop = loop.slice(first).concat(loop.slice(0, first));
  let stack = [];
  const pop = () => stack.pop() ?? { say: "0", n: 0 };
  const push = (v) => {
    stack.push(v);
    if (stack.length > CONFIG.stackMax) stack.shift();
  };
  const num = (v) => v.n;
  let keyed = /* @__PURE__ */ new Set();
  const key = (k, text) => keyed.has(k) ? "" : (keyed.add(k), ` (${text})`);
  const dirOf = (v) => {
    if (v.n !== void 0) return DIR[(v.n % 4 + 4) % 4];
    if (v.kind === "dir") return v.say;
    if (v.kind === "type") return `a way set by ${v.say}${key("type", "nothing \u2192 east, wall \u2192 south, a body \u2192 west, a dead cell \u2192 north, a plant \u2192 east or south")}`;
    if (v.kind === "found") return `east if it found nothing, south if it did`;
    return `a way set by ${v.say}${key("mod", "counted round: 0 east, 1 south, 2 west, 3 north")}`;
  };
  const t = wr.traits ?? world2.traitsOf(wr);
  const diet = t.plants && t.meat ? "plants and meat (60% of each)" : t.meat ? "meat only: dead cells" : t.plants ? "plants only" : "nothing it can digest";
  let steps = [];
  for (let pass = 0; pass < 2; pass++) {
    steps = [];
    keyed = /* @__PURE__ */ new Set();
    const sayIt = (g, s) => steps.push(`<b>${g}</b> ${s}`);
    for (let k = 0; k < loop.length; k++) {
      const { g } = loop[k];
      if (g >= "0" && g <= "9") {
        push({ say: g, n: +g });
        continue;
      }
      switch (g) {
        case "C":
          sayIt(g, `eats every plant or dead cell touching its body (it digests ${diet})`);
          break;
        case "L": {
          const v = pop();
          sayIt(g, `looks ${dirOf(v)}, up to ${CONFIG.sight} cells`);
          push({ say: "how far off the thing it saw is", kind: "dist" });
          push({ say: "what it saw", kind: "type" });
          break;
        }
        case "S": {
          const v = pop();
          const what = v.n !== void 0 ? THING[v.n] ?? `type ${v.n}` : "thing";
          sayIt(g, `scans for the nearest ${what === "another body" ? "body not of its own line" : what.replace(/^an? /, "")}${v.n === void 0 ? ` of a kind set by ${v.say}` : ""} it can see`);
          push({ say: `the way to that ${what.replace(/^an? /, "")} (east\u2013west)` });
          push({ say: `the way to it (north\u2013south)` });
          push({ say: "whether it found one", kind: "found" });
          break;
        }
        case "R": {
          pop();
          pop();
          push({ say: "the code of a cell it read" });
          sayIt(g, "reads the code of a cell near it");
          break;
        }
        case "T": {
          const dy = pop(), dx = pop();
          if (dx.n !== void 0 && dy.n !== void 0) {
            const way = dx.n === 0 && dy.n === 0 ? "a random way" : Math.abs(dx.n) >= Math.abs(dy.n) ? DIR[dx.n > 0 ? 0 : 2] : DIR[dy.n > 0 ? 1 : 3];
            push({ say: way, kind: "dir" });
            sayIt(g, way === "a random way" ? `turns that into a direction: a random one each time, since both values it aims by are 0` : `turns that into a direction: ${way}`);
            break;
          }
          const toward = /way to (that|it)/.test(dx.say + dy.say) ? `the ${dx.say.replace(/^the way to (that )?/, "").replace(/ \(.*/, "")}` : `the spot set by ${dx.say} and ${dy.say}`;
          push({ say: `toward ${toward}`, kind: "dir" });
          sayIt(g, `turns that into a direction: toward ${toward}`);
          break;
        }
        case "M": {
          const v = pop();
          sayIt(g, `moves its whole body one step ${dirOf(v)}, if the way is clear`);
          break;
        }
        case "A": {
          const v = pop();
          sayIt(g, `oozes: its rearmost cell flows round to its front, ${dirOf(v)}`);
          break;
        }
        case "F": {
          pop();
          pop();
          const v = pop();
          sayIt(g, `flows one of its cells a step ${dirOf(v)}`);
          break;
        }
        case "X":
          pop();
          pop();
          pop();
          pop();
          sayIt(g, "swaps the code of two of its own cells");
          break;
        case "G": {
          const v = pop();
          sayIt(g, `grows a fat cell ${dirOf(v)}, if it has room to (max size ${Math.floor(wr.maxSize)})`);
          break;
        }
        case "D": {
          const v = pop();
          sayIt(g, `divides: copies itself ${dirOf(v)}, once its max size is 3\xD7 its cells (copies can mutate)`);
          break;
        }
        case "B":
          if (!stack.length) sayIt(g, "bites the nearest foreign cell holding a glyph it lacks");
          else {
            pop();
            pop();
            sayIt(g, "bites a foreign cell at a spot off its stack");
          }
          break;
        case "W": {
          const c = pop();
          pop();
          pop();
          sayIt(g, `writes ${c.n !== void 0 ? `'${glyphOf(c.n)}'` : c.say} into a cell within 2 of it (its own or another body's)`);
          break;
        }
        case "s":
          push({ say: "its cell count" });
          break;
        case "m":
          push({ say: "its max size" });
          break;
        case "f":
          push({ say: "its speed" });
          break;
        case "d":
          push({ say: "the way it faces", kind: "dir" });
          break;
        case "e":
          push({ say: "whether its last action worked" });
          break;
        case "y": {
          const v = pop();
          push({ say: `a random number below ${v.n ?? v.say}` });
          break;
        }
        case ":": {
          const v = pop();
          push(v);
          push(v);
          break;
        }
        case "\\": {
          const b = pop(), a = pop();
          push(b);
          push(a);
          break;
        }
        case "$":
          pop();
          break;
        case "o": {
          const b = pop(), a = pop();
          push(a);
          push(b);
          push(a);
          break;
        }
        case "+":
        case "-":
        case "*":
        case "/":
        case "%":
        case "`":
        case "=": {
          const b = pop(), a = pop(), p = num(a), q = num(b);
          const n = p === void 0 || q === void 0 ? void 0 : g === "+" ? p + q : g === "-" ? p - q : g === "*" ? p * q : g === "/" ? q ? Math.trunc(p / q) : 0 : g === "%" ? q ? p % q : 0 : g === "`" ? +(p > q) : +(p === q);
          push(n !== void 0 ? { say: String(n), n } : { say: `${a.say} ${g === "`" ? ">" : g === "=" ? "==" : g} ${b.say}` });
          break;
        }
        case "!": {
          const v = pop();
          push(v.n !== void 0 ? { say: String(+!v.n), n: +!v.n } : { say: `not ${v.say}` });
          break;
        }
        case "'":
          push({ say: "a glyph code" });
          break;
        case "_": {
          const v = pop();
          sayIt(g, `turns east if ${v.say} is 0, else west (read here as east)`);
          break;
        }
        case "|": {
          const v = pop();
          sayIt(g, `turns south if ${v.say} is 0, else north (read here as south)`);
          break;
        }
        case "?":
          sayIt(g, "turns a random way (read here as straight on)");
          break;
        case "@":
          sayIt(g, "dies (the poison glyph)");
          break;
        case ">":
        case "<":
        case "^":
        case "v":
        case "r":
        case "[":
        case "]":
          sayIt(g, `turns its IP ${g === "r" ? "round" : g === "[" ? "left" : g === "]" ? "right" : DIR[">v<^".indexOf(g)]}`);
          break;
        default:
          break;
      }
    }
  }
  const row = codeRow(world2, id);
  const ran = new Set(loop.map((s) => world2.idx(s.x, s.y)));
  const idle = /* @__PURE__ */ new Map();
  for (const c of cells) if (!ran.has(c)) {
    const g = glyphOf(world2.code[c]);
    idle.set(g, (idle.get(g) ?? 0) + 1);
  }
  const NAMES = { ".": "fat", I: "insulation", K: "armor", x: "doublers", "~": "flippers", n: "weightless-makers", M: "feet", B: "jaws" };
  const idleList = [...idle].sort((a, b) => b[1] - a[1]), shown = idleList.slice(0, 6);
  const idleText = shown.map(([g, n]) => `${n} ${g === "." ? "" : `'${g}' `}${NAMES[g] ?? ""}`.trim()).join(", ") + (idleList.length > shown.length ? `, and ${idleList.slice(6).reduce((a, [, n]) => a + n, 0)} other cells` : "");
  const has = (g) => loop.some((s) => s.g === g);
  const gist = [];
  const senses = [has("L") && "looks", has("S") && "scans", has("R") && "reads cells"].filter(Boolean);
  gist.push(senses.length ? `senses: ${senses.join(", ")}` : "senses nothing: it runs blind");
  gist.push(has("M") || has("A") ? `moves (pace ${t.pace.toFixed(2)})` : "never moves on its own");
  gist.push(`eats ${diet}${has("C") ? "" : has("B") ? ", by biting" : ": but its loop has no C, so it never collects"}`);
  if (t.meat && !has("B")) gist.push("its B is off the loop: it never bites, it just has the taste for meat, so it lives on the dead");
  gist.push(has("D") ? "breeds by dividing" : has("G") ? "grows but never divides" : "never divides");
  const maxCold = Math.max(...world2.board.ring.cold), maxHeat = Math.max(...world2.board.ring.heat), top = CONFIG.levels - 1;
  const lvl = (need) => Math.min(top, t.insulation - need);
  const where = [`Temperate and Barren up to level ${lvl(0)}`];
  if (t.insulation >= maxCold) where.push(`Frozen's heart up to level ${lvl(maxCold)}`);
  else where.push(`Frozen's edge only (its heart needs ${maxCold} insulation)`);
  where.push(t.armor >= maxHeat ? `Scorched's heart up to level ${lvl(0)}` : `${t.armor ? "Scorched's edge only" : "no Scorched"} (its heart needs ${maxHeat} armor)`);
  gist.push(`armor ${t.armor}, insulation ${t.insulation}${lvl(0) < 0 ? "" : `: safe in ${where.join("; ")}`}`);
  if (branchy) gist.push("its loop branches, so this reads one way through it");
  const fat = loop.filter((s) => s.g === ".").length;
  return { row: row || "(none)", loop: loop.map((s) => s.g).filter((g) => g !== ".").join(" "), heading: DIR[loop[0]?.d ?? 0], fat, steps, gist, idle: idleText };
}
function codeRow(world2, id) {
  const cells = world2.cellsOf(id), W = world2.w, oy = world2.warrior(id).oy;
  if (!cells.length) return "";
  const xr = cells[0] % W, rel = (c) => xr + world2.dxw(c % W, xr);
  return cells.filter((c) => (c / W | 0) === oy && world2.code[c] !== 0).sort((a, b) => rel(a) - rel(b)).map((c) => glyphOf(world2.code[c])).join("");
}

// src/ring-view.ts
var mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
var mod = (a, n) => {
  a %= n;
  return a < 0 ? a + n : a;
};
var css = (c) => `rgb(${c.map((v) => v | 0).join(",")})`;
var MAX_ZOOM = 24;
var GLYPH_ZOOM = 10;
function bodyColor(world2, id) {
  const t = world2.warrior(id).traits;
  if (!t) return [235, 235, 235];
  if (t.meat && !t.plants) return mix([225, 30, 40], [255, 90, 110], Math.min(1, (t.bite - 1) / 3));
  if (t.meat) return [230, 60, 210];
  if (t.insulation > t.armor) return mix([60, 150, 255], [150, 60, 255], Math.min(1, (t.insulation - 1) / 4));
  if (t.armor > t.insulation) return mix([255, 150, 30], [165, 85, 20], Math.min(1, (t.armor - 1) / 4));
  if (t.armor) return [40, 225, 225];
  return [242, 242, 232];
}
var CLIMATE_TINT = [[70, 100, 68], [150, 168, 192], [150, 128, 90], [124, 66, 48]];
var ALT = [190, 204, 222];
var ROCK = [50, 47, 45];
function skyInto(d, p4, tint, k, p) {
  d[p4] = tint[k] + (ALT[0] - tint[k]) * p;
  d[p4 + 1] = tint[k + 1] + (ALT[1] - tint[k + 1]) * p;
  d[p4 + 2] = tint[k + 2] + (ALT[2] - tint[k + 2]) * p;
}
var RingView = class {
  constructor(canvas3, strip, world2, redraw, cam) {
    this.canvas = canvas3;
    this.strip = strip;
    this.world = world2;
    this.redraw = redraw;
    const w = world2();
    this.cam = cam ?? { x: 0, y: 0, zoom: 3 };
    if (!cam) this.centerOn(w.board.starts[0].x + w.board.starts[0].w / 2, w.board.starts[0].y + w.board.starts[0].h / 2);
    else this.clamp();
    canvas3.style.touchAction = "none";
    const pts = /* @__PURE__ */ new Map();
    let pinch = null;
    let tap = null;
    const spread = () => {
      const [a, b] = [...pts.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    canvas3.addEventListener("pointerdown", (e) => {
      canvas3.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        this.drag = { x: e.clientX, y: e.clientY, cx: this.cam.x, cy: this.cam.y };
        tap = { x: e.clientX, y: e.clientY };
      } else if (pts.size === 2) {
        const r = canvas3.getBoundingClientRect(), [a, b] = [...pts.values()];
        const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
        pinch = { d: spread(), zoom: this.cam.zoom, wx: this.cam.x + mx / this.cam.zoom, wy: this.cam.y + my / this.cam.zoom };
        this.drag = null;
        tap = null;
      }
    });
    canvas3.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) {
        const r = canvas3.getBoundingClientRect(), [a, b] = [...pts.values()];
        const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
        this.cam.zoom = Math.max(this.minZoom, Math.min(MAX_ZOOM, pinch.zoom * spread() / Math.max(1, pinch.d)));
        this.cam.x = pinch.wx - mx / this.cam.zoom;
        this.cam.y = pinch.wy - my / this.cam.zoom;
      } else if (this.drag) {
        if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 5) return;
        tap = null;
        this.follow = null;
        this.cam.x = this.drag.cx - (e.clientX - this.drag.x) / this.cam.zoom;
        this.cam.y = this.drag.cy - (e.clientY - this.drag.y) / this.cam.zoom;
      } else return;
      this.clamp();
      this.redraw();
    });
    const up = (e) => {
      pts.delete(e.pointerId);
      if (tap && e.type === "pointerup" && !pts.size) {
        const r = canvas3.getBoundingClientRect();
        this.select(...this.cellAt(e.clientX - r.left, e.clientY - r.top));
      }
      tap = null;
      pinch = null;
      const rest = [...pts.values()][0];
      this.drag = rest ? { x: rest.x, y: rest.y, cx: this.cam.x, cy: this.cam.y } : null;
    };
    canvas3.addEventListener("pointerup", up);
    canvas3.addEventListener("pointercancel", up);
    canvas3.addEventListener("wheel", (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = canvas3.getBoundingClientRect();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      this.zoomBy(Math.exp(-Math.max(-10, Math.min(10, dy)) * 0.01), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    window.addEventListener("keydown", (e) => {
      if (e.target?.tagName === "INPUT") return;
      const s = 40 / this.cam.zoom * 4;
      const k = e.key.toLowerCase();
      if (k === "arrowleft" || k === "a") this.cam.x -= s;
      else if (k === "arrowright" || k === "d") this.cam.x += s;
      else if (k === "arrowup" || k === "w") this.cam.y -= s;
      else if (k === "arrowdown" || k === "s") this.cam.y += s;
      else if (k === "+" || k === "=") {
        e.preventDefault();
        this.zoomBy(1.25);
        return;
      } else if (k === "-") {
        e.preventDefault();
        this.zoomBy(0.8);
        return;
      } else return;
      this.follow = null;
      e.preventDefault();
      this.clamp();
      this.redraw();
    });
    strip.style.touchAction = "none";
    let scrubbing = false;
    const jump = (e) => {
      const r = strip.getBoundingClientRect(), L = this.stripLayout();
      const px = (e.clientX - r.left) * (strip.width / r.width), py = (e.clientY - r.top) * (strip.height / r.height);
      const x = px / strip.width * this.world().w;
      const y = py >= L.top && py < L.top + L.h ? (py - L.top) / L.h * this.world().h : this.cam.y + this.viewH / 2;
      this.follow = null;
      this.centerOn(x, y);
      this.redraw();
    };
    strip.addEventListener("pointerdown", (e) => {
      strip.setPointerCapture(e.pointerId);
      scrubbing = true;
      jump(e);
    });
    strip.addEventListener("pointermove", (e) => {
      if (scrubbing) jump(e);
    });
    strip.addEventListener("pointerup", () => {
      scrubbing = false;
    });
    strip.addEventListener("pointercancel", () => {
      scrubbing = false;
    });
  }
  cam;
  pix = document.createElement("canvas");
  pctx = this.pix.getContext("2d");
  drag = null;
  /** A body the camera follows and outlines (dragging the view lets go of it). */
  follow = null;
  /** A body picked by tapping it: outlined cell by cell, everything else dimmed (no camera move). */
  selected = null;
  /** Draw each body cell's glyph when zoomed in close (the page's "glyphs" box). */
  glyphs = true;
  /** Darken each body's IP cell (the page's "show IPs" box). */
  ips = true;
  tables = null;
  /** Farthest out: the whole ring once across the view. */
  get minZoom() {
    return Math.min(MAX_ZOOM, this.canvas.width / this.world().w);
  }
  /** Zoom by a factor around a point on the view (default its middle), so what's there stays put. */
  zoomBy(f, mx = this.canvas.width / 2, my = this.canvas.height / 2) {
    const wx = this.cam.x + mx / this.cam.zoom, wy = this.cam.y + my / this.cam.zoom;
    this.cam.zoom = Math.max(this.minZoom, Math.min(MAX_ZOOM, this.cam.zoom * f));
    this.cam.x = wx - mx / this.cam.zoom;
    this.cam.y = wy - my / this.cam.zoom;
    this.clamp();
    this.redraw();
  }
  /** Viewport size in cells. */
  get viewW() {
    return this.canvas.width / this.cam.zoom;
  }
  get viewH() {
    return this.canvas.height / this.cam.zoom;
  }
  /** Put the camera at board column x (any: it wraps), row y, and optionally a zoom. */
  look(x, y, zoom) {
    if (zoom) this.cam.zoom = Math.max(this.minZoom, Math.min(MAX_ZOOM, zoom));
    this.follow = null;
    this.centerOn(x, y ?? this.cam.y + this.viewH / 2);
    this.redraw();
  }
  /** Follow a body: zoom so it fits comfortably, centre on it, outline it. */
  focus(id) {
    const box = this.boxOf(id);
    if (!box) return;
    this.cam.zoom = Math.max(1, Math.min(8, Math.min(this.canvas.width / (box.w + 30), this.canvas.height / (box.h + 30))));
    this.follow = id;
    this.selected = id;
    this.snap = true;
    this.goal = null;
    this.redraw();
  }
  /** A body's extent, measured the short way round from one of its cells (x0 may be off the board: it's unwrapped). */
  boxOf(id) {
    const world2 = this.world(), cells = world2.cellsOf(id);
    if (!cells.length) return null;
    const xr = cells[0] % world2.w;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, sx = 0, sy = 0;
    for (const c of cells) {
      const x = xr + world2.dxw(c % world2.w, xr), y = c / world2.w | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      sx += x;
      sy += y;
    }
    return { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, mx: sx / cells.length + 0.5, my: sy / cells.length + 0.5 };
  }
  /** Keep a followed body in view; let go once it's dead. */
  track() {
    if (this.follow === null) return;
    const wr = this.world().warrior(this.follow);
    if (!wr?.alive) {
      this.follow = null;
      return;
    }
    const W = this.world().w, box = this.boxOf(this.follow);
    if (!box) return;
    const short = (d) => mod(d + W / 2, W) - W / 2;
    const slack = Math.max(3, Math.min(this.viewW, this.viewH) * 0.12);
    if (this.snap || !this.goal || Math.abs(short(box.mx - this.goal.x)) > slack || Math.abs(box.my - this.goal.y) > slack) this.goal = { x: mod(box.mx, W), y: box.my };
    const z = this.cam.zoom, dx = short(this.goal.x - this.viewW / 2 - this.cam.x), dy = this.goal.y - this.viewH / 2 - this.cam.y;
    const now = performance.now(), k = this.snap ? 1 : 1 - Math.exp(-(now - this.lastTrack) / 250);
    this.snap = false;
    this.lastTrack = now;
    const step = (d) => {
      const m = d * k;
      return Math.abs(m * z) >= 1 ? m : Math.sign(d) * Math.min(Math.abs(d), 1 / z);
    };
    const cx = this.cam.x, cy = this.cam.y;
    this.cam.x = Math.round((cx + step(dx)) * z) / z;
    this.cam.y = Math.round((cy + step(dy)) * z) / z;
    this.clamp();
    this.gliding = this.cam.x !== cx || this.cam.y !== cy;
  }
  snap = false;
  // (the first look at a newly followed body jumps there)
  lastTrack = 0;
  goal = null;
  /** The camera is still easing toward a followed body: worth another frame even when paused. */
  gliding = false;
  /** Tap: pick the body at (or within a cell of) this cell; tapping nothing, or it again, lets go. */
  select(x, y) {
    const world2 = this.world();
    let id = null;
    for (let d = 0; d <= 1 && id === null; d++) for (let dy = -d; dy <= d && id === null; dy++) for (let dx = -d; dx <= d; dx++) {
      if (y + dy < 0 || y + dy >= world2.h) continue;
      const o = world2.ownerOf(world2.idx(x + dx, y + dy));
      if (o >= 0 && world2.warrior(o)?.alive) {
        id = o;
        break;
      }
    }
    this.selected = id === this.selected ? null : id;
    this.redraw();
  }
  /** Screen x (in cells from the view's left edge) of board column x: whichever copy of it is nearest the view. */
  sx(x) {
    const W = this.world().w, pad = (W - this.viewW) / 2;
    return mod(x - this.cam.x + pad, W) - pad;
  }
  /**
   * The picked body: dim everything else and trace its true edge (the sides of its cells
   * that don't touch another of its cells), so a body pressed against another stands apart.
   */
  renderSelected() {
    if (this.selected !== null && !this.world().warrior(this.selected)?.alive) this.selected = null;
    if (this.selected === null) return;
    const world2 = this.world(), id = this.selected, cells = world2.cellsOf(id), z = this.cam.zoom, W = world2.w;
    if (!cells.length) return;
    const ctx2 = this.canvas.getContext("2d"), Y = (y) => Math.round((y - this.cam.y) * z);
    const shade = new Path2D(), edge = new Path2D();
    shade.rect(0, 0, this.canvas.width, this.canvas.height);
    const mine = (x, y) => y >= 0 && y < world2.h && world2.ownerOf(world2.idx(x, y)) === id;
    for (const c of cells) {
      const x = c % W, y = c / W | 0, s = this.sx(x), x0 = Math.round(s * z), x1 = Math.round((s + 1) * z), y0 = Y(y), y1 = Y(y + 1);
      shade.rect(x0, y0, x1 - x0, y1 - y0);
      if (!mine(x, y - 1)) {
        edge.moveTo(x0, y0);
        edge.lineTo(x1, y0);
      }
      if (!mine(x, y + 1)) {
        edge.moveTo(x0, y1);
        edge.lineTo(x1, y1);
      }
      if (!mine(x - 1, y)) {
        edge.moveTo(x0, y0);
        edge.lineTo(x0, y1);
      }
      if (!mine(x + 1, y)) {
        edge.moveTo(x1, y0);
        edge.lineTo(x1, y1);
      }
    }
    ctx2.save();
    ctx2.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx2.fill(shade, "evenodd");
    ctx2.strokeStyle = "#fff";
    ctx2.lineWidth = z >= 4 ? 2 : 1;
    ctx2.stroke(edge);
    ctx2.restore();
  }
  /** The followed body's outline. */
  renderMark() {
    this.renderSelected();
    if (this.follow === null) return;
    const box = this.boxOf(this.follow);
    if (!box) return;
    const z = this.cam.zoom, x0 = this.sx(box.x0) * z, y0 = (box.y0 - this.cam.y) * z;
    const ctx2 = this.canvas.getContext("2d"), pad = 4;
    ctx2.save();
    ctx2.setLineDash([5, 4]);
    ctx2.strokeStyle = "#fff";
    ctx2.lineWidth = 1.5;
    ctx2.strokeRect(x0 - pad, y0 - pad, box.w * z + 2 * pad, box.h * z + 2 * pad);
    ctx2.restore();
  }
  centerOn(x, y) {
    this.cam.x = x - this.viewW / 2;
    this.cam.y = y - this.viewH / 2;
    this.clamp();
  }
  /** x wraps (kept on 0 … w); y stays on the world (a view taller than it is centred). */
  clamp() {
    const w = this.world();
    if (this.cam.zoom < this.minZoom) this.cam.zoom = this.minZoom;
    this.cam.x = mod(this.cam.x, w.w);
    this.cam.y = this.viewH >= w.h ? (w.h - this.viewH) / 2 : Math.max(0, Math.min(w.h - this.viewH, this.cam.y));
  }
  /** Board cell under a canvas pixel (x on the board). */
  cellAt(px, py) {
    return [mod(Math.floor(this.cam.x + px / this.cam.zoom), this.world().w), Math.floor(this.cam.y + py / this.cam.zoom)];
  }
  // ---------- colours ----------
  tab() {
    const world2 = this.world();
    if (this.tables?.board === world2.board) return this.tables;
    const R = world2.board.ring, W = world2.w, H = world2.h, L = Math.max(1, CONFIG.levels - 1);
    const tint = new Float32Array(W * 3);
    for (let k = 0; k < W; k++) {
      const c = R.cold[k] / Math.max(1, CONFIG.cold), h = R.heat[k] / Math.max(1, CONFIG.heat), f = R.barren[k];
      const wt = [Math.max(0, 1 - c - h - f), c, f, h], s = wt.reduce((a, b) => a + b, 0) || 1;
      for (let j = 0; j < 3; j++) tint[k * 3 + j] = wt.reduce((a, v, q) => a + v * CLIMATE_TINT[q][j], 0) / s;
    }
    const pale = new Float32Array(H);
    for (let y = 0; y < H; y++) pale[y] = 0.55 * (R.alt[y] / L) + 0.1 * (1 - y / H);
    const spot = /* @__PURE__ */ new Map();
    world2.board.spawns.forEach((s, k) => spot.set(s.y * W + s.x, k));
    this.tables = { board: world2.board, tint, pale, spot };
    return this.tables;
  }
  /** The scenery colour at board column x (under today's climate), row y. */
  sky(x, y) {
    const t = this.tab(), k = this.world().climateCol(x) * 3, p = t.pale[y];
    return [t.tint[k] + (ALT[0] - t.tint[k]) * p, t.tint[k + 1] + (ALT[1] - t.tint[k + 1]) * p, t.tint[k + 2] + (ALT[2] - t.tint[k + 2]) * p];
  }
  rock(x, y, sky) {
    const n = (Math.imul(x * 73856093 ^ y * 19349663, 2654435761) >>> 0) % 100 / 100;
    return mix(mix(ROCK, [36, 34, 33], n), sky, 0.18);
  }
  /** A plant: green when fresh, ripening to gold, fading into the scenery as its spot wears out. */
  plant(c, sky) {
    const world2 = this.world(), r = Math.min(1, (world2.ripe.get(c) - 1) / Math.max(1, CONFIG.foodRipeMax - 1));
    const col = r < 0.5 ? mix([85, 165, 80], [145, 215, 110], r * 2) : mix([145, 215, 110], [220, 200, 115], (r - 0.5) * 2);
    const k = this.tab().spot.get(c);
    return k === void 0 ? col : mix(sky, col, 0.3 + 0.7 * world2.fertility(k));
  }
  // ---------- drawing ----------
  /**
   * Zoomed out below 1 px per cell: one sample per screen pixel for the scenery (rock, sky,
   * plants), then every body drawn on top as a dot at its IP, so none vanish.
   */
  renderFar() {
    const world2 = this.world(), b = world2.board, z = this.cam.zoom, Wd = world2.w;
    const W = this.canvas.width, H = this.canvas.height;
    const ctx2 = this.canvas.getContext("2d");
    const img = ctx2.createImageData(W, H), d = img.data;
    const xs = new Int32Array(W);
    const t = this.tab(), ks = new Int32Array(W);
    for (let px = 0; px < W; px++) {
      xs[px] = mod(Math.floor(this.cam.x + px / z), Wd);
      ks[px] = world2.climateCol(xs[px]) * 3;
    }
    for (let py = 0; py < H; py++) {
      const y = Math.floor(this.cam.y + py / z);
      if (y < 0 || y >= world2.h) {
        for (let px = 0; px < W; px++) d[(py * W + px) * 4 + 3] = 255;
        continue;
      }
      const pl = t.pale[y];
      for (let px = 0; px < W; px++) {
        const p = (py * W + px) * 4, x = xs[px], c = y * Wd + x;
        skyInto(d, p, t.tint, ks[px], pl);
        d[p + 3] = 255;
        if (b.terrain[c] !== 0 || world2.resource[c]) {
          const sky = [d[p], d[p + 1], d[p + 2]], col = b.terrain[c] !== 0 ? this.rock(x, y, sky) : this.plant(c, sky);
          d[p] = col[0];
          d[p + 1] = col[1];
          d[p + 2] = col[2];
        }
      }
    }
    const dot = Math.max(2, Math.round(z * 4));
    for (const wr of world2.living()) {
      const px = Math.floor(this.sx(wr.ipX) * z), py = Math.floor((wr.ipY - this.cam.y) * z);
      if (px < 0 || py < 0 || px >= W || py >= H) continue;
      const col = bodyColor(world2, wr.id);
      for (let dy = 0; dy < dot && py + dy < H; dy++) for (let dx = 0; dx < dot && px + dx < W; dx++) {
        const p = ((py + dy) * W + px + dx) * 4;
        d[p] = col[0];
        d[p + 1] = col[1];
        d[p + 2] = col[2];
      }
    }
    ctx2.putImageData(img, 0, 0);
  }
  render() {
    this.track();
    if (this.cam.zoom < 1) {
      this.renderFar();
      this.renderOverlays();
      return;
    }
    const world2 = this.world(), b = world2.board, Wd = world2.w;
    const vw = Math.ceil(this.viewW) + 1, vh = Math.ceil(this.viewH) + 1, x0 = Math.floor(this.cam.x), y0 = Math.floor(this.cam.y);
    if (this.pix.width !== vw || this.pix.height !== vh) {
      this.pix.width = vw;
      this.pix.height = vh;
    }
    const img = this.pctx.createImageData(vw, vh), d = img.data;
    const colors = /* @__PURE__ */ new Map(), t = this.tab(), ks = new Int32Array(vw), xs = new Int32Array(vw);
    for (let i = 0; i < vw; i++) {
      xs[i] = mod(x0 + i, Wd);
      ks[i] = world2.climateCol(xs[i]) * 3;
    }
    for (let j = 0; j < vh; j++) {
      const y = y0 + j;
      if (y < 0 || y >= world2.h) continue;
      const pl = t.pale[y];
      for (let i = 0; i < vw; i++) {
        const x = xs[i], c = y * Wd + x, o = world2.ownerOf(c), p = (j * vw + i) * 4;
        d[p + 3] = 255;
        if (o >= 0) {
          let cc = colors.get(o);
          if (!cc) {
            cc = bodyColor(world2, o);
            colors.set(o, cc);
          }
          const wo = world2.warrior(o), col2 = this.ips && c === wo.ipY * Wd + wo.ipX ? mix(cc, [0, 0, 0], 0.45) : cc;
          d[p] = col2[0];
          d[p + 1] = col2[1];
          d[p + 2] = col2[2];
          continue;
        }
        skyInto(d, p, t.tint, ks[i], pl);
        if (b.terrain[c] === 0 && o !== DEBRIS && !world2.resource[c]) continue;
        const sky = [d[p], d[p + 1], d[p + 2]];
        const col = b.terrain[c] !== 0 ? this.rock(x, y, sky) : o === DEBRIS ? mix(sky, [175, 165, 155], 0.45) : this.plant(c, sky);
        d[p] = col[0];
        d[p + 1] = col[1];
        d[p + 2] = col[2];
      }
    }
    this.pctx.putImageData(img, 0, 0);
    const ctx2 = this.canvas.getContext("2d");
    ctx2.imageSmoothingEnabled = false;
    ctx2.fillStyle = "#000";
    ctx2.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const z = this.cam.zoom;
    ctx2.drawImage(this.pix, (x0 - this.cam.x) * z, (y0 - this.cam.y) * z, vw * z, vh * z);
    if (this.glyphs && z >= GLYPH_ZOOM) this.renderGlyphs(x0, y0, vw, vh, colors);
    this.renderOverlays();
  }
  renderOverlays() {
    this.renderMark();
    this.renderLabels();
    this.renderStrip();
  }
  /** Each body cell's instruction, in a dark shade of the body's colour. */
  renderGlyphs(x0, y0, vw, vh, colors) {
    const world2 = this.world(), z = this.cam.zoom, ctx2 = this.canvas.getContext("2d");
    ctx2.font = `bold ${Math.round(z * 0.8)}px ui-monospace, Menlo, monospace`;
    ctx2.textAlign = "center";
    ctx2.textBaseline = "middle";
    for (let j = 0; j < vh; j++) {
      const y = y0 + j;
      if (y < 0 || y >= world2.h) continue;
      for (let i = 0; i < vw; i++) {
        const c = y * world2.w + mod(x0 + i, world2.w), o = world2.ownerOf(c);
        if (o < 0) continue;
        const k = mix(colors.get(o) ?? [230, 230, 230], [0, 0, 0], 0.7);
        ctx2.fillStyle = css(k);
        ctx2.fillText(glyphOf(world2.code[c]), (x0 + i + 0.5 - this.cam.x) * z, (y + 0.55 - this.cam.y) * z);
      }
    }
    ctx2.textAlign = "left";
  }
  /** What each climate needs at the ground, in words. */
  needText(k) {
    const R = this.world().board.ring, n = [];
    if (R.cold[k]) n.push(`${R.cold[k]} I`);
    if (R.heat[k]) n.push(`${R.heat[k]} K`);
    return n.length ? `needs ${n.join(" + ")}` : R.barren[k] > 0.5 ? "few plants" : "needs nothing";
  }
  /** Altitude lines (each labelled with the level above it and what it adds), and each climate's name over its middle. */
  renderLabels() {
    const world2 = this.world(), R = world2.board.ring, z = this.cam.zoom, ctx2 = this.canvas.getContext("2d");
    ctx2.font = "11px ui-monospace, Menlo, monospace";
    ctx2.textBaseline = "bottom";
    ctx2.textAlign = "left";
    for (let y = 1; y < world2.h; y++) {
      if (R.alt[y] === R.alt[y - 1]) continue;
      const sy = (y - this.cam.y) * z;
      if (sy < 12 || sy > this.canvas.height + 12) continue;
      ctx2.fillStyle = "rgba(255,255,255,0.3)";
      ctx2.fillRect(0, sy, this.canvas.width, 1);
      const t = `\u25B2 level ${R.alt[y - 1]} \xB7 +${R.alt[y - 1]} insulation`, tw = ctx2.measureText(t).width, x = this.canvas.width - tw - 14;
      ctx2.fillStyle = "rgba(0,0,0,0.4)";
      ctx2.fillRect(x - 3, sy - 13, tw + 6, 13);
      ctx2.fillStyle = "#dbeeff";
      ctx2.fillText(t, x, sy - 1);
    }
    const W = world2.w, Q = W / 4, off = world2.seasonOffset();
    ctx2.font = "bold 12px ui-monospace, Menlo, monospace";
    ctx2.textAlign = "center";
    ctx2.textBaseline = "top";
    let named = false;
    const ty = Math.max(4, Math.round(-this.cam.y * z) + 4);
    for (let q = 0; q < 4; q++) {
      const s = this.sx(mod(q * Q + Q / 2 + off, W)) * z;
      if (s < 40 || s > this.canvas.width - 40) continue;
      named = true;
      const t = `${CLIMATES[q]} \xB7 ${this.needText(q * Q + Q / 2)}`, tw = ctx2.measureText(t).width;
      ctx2.fillStyle = "rgba(0,0,0,0.45)";
      ctx2.fillRect(s - tw / 2 - 5, ty, tw + 10, 17);
      ctx2.fillStyle = css(mix(CLIMATE_TINT[q], [255, 255, 255], 0.55));
      ctx2.fillText(t, s, ty + 2);
    }
    if (!named) {
      const xm = mod(Math.floor(this.cam.x + this.viewW / 2), W), k = world2.climateCol(xm), name = climateOf(world2, xm);
      const edge = R.cold[k] && R.cold[k] < CONFIG.cold || R.heat[k] && R.heat[k] < CONFIG.heat || R.barren[k] > 0 && R.barren[k] < 1 || !R.cold[k] && !R.heat[k] && R.barren[k] === 0 && this.nearEdge(k);
      const t = `${name}${edge ? " (edge)" : ""} \xB7 ${this.needText(k)}`, tw = ctx2.measureText(t).width, s = this.canvas.width / 2;
      ctx2.fillStyle = "rgba(0,0,0,0.45)";
      ctx2.fillRect(s - tw / 2 - 5, ty, tw + 10, 17);
      ctx2.fillStyle = css(mix(CLIMATE_TINT[CLIMATES.indexOf(name)], [255, 255, 255], 0.55));
      ctx2.fillText(t, s, ty + 2);
    }
    ctx2.textAlign = "left";
  }
  /** Within half an edge of a climate border (Temperate's side of one: it needs nothing yet). */
  nearEdge(k) {
    const W = this.world().w, Q = W / 4, e = this.world().board.ring.edge / 2, r = mod(k, Q);
    return r < e || Q - r < e;
  }
  // ---------- the overview strip: the whole ring, unrolled ----------
  /** The strip's rows: climate band, the world squashed, then population density. */
  stripLayout() {
    const H = this.strip.height;
    return { band: 16, top: 16, h: H - 16 - 18, dens: H - 18 };
  }
  stripBg = null;
  renderStrip() {
    const world2 = this.world(), m = this.strip, ctx2 = m.getContext("2d"), W = m.width, H = m.height, L = this.stripLayout();
    const Wd = world2.w, off = world2.seasonOffset(), t = this.tab();
    const key = `${off}|${W}|${H}`;
    if (this.stripBg?.key !== key || this.stripBg.board !== world2.board) {
      const img = ctx2.createImageData(W, H), d = img.data, b = world2.board;
      for (let px = 0; px < W; px++) {
        const x0 = Math.floor(px / W * Wd), x1 = Math.max(x0 + 1, Math.floor((px + 1) / W * Wd));
        const k = world2.climateCol(x0) * 3, band = [t.tint[k], t.tint[k + 1], t.tint[k + 2]];
        for (let py = 0; py < H; py++) {
          let col;
          if (py < L.band) col = mix(band, [255, 255, 255], 0.12);
          else if (py < L.dens) {
            const ya = Math.floor((py - L.top) / L.h * world2.h), yb = Math.max(ya + 1, Math.floor((py - L.top + 1) / L.h * world2.h));
            let rock = 0, n = 0;
            for (let y = ya; y < yb; y += 2) for (let x = x0; x < x1; x++) {
              n++;
              if (b.terrain[y * Wd + x]) rock++;
            }
            const sky = this.sky(x0, ya);
            col = rock * 2 > n ? this.rock(x0, ya, sky) : sky;
            col = mix(col, [0, 0, 0], 0.25);
          } else col = [14, 17, 23];
          const p = (py * W + px) * 4;
          d[p] = col[0];
          d[p + 1] = col[1];
          d[p + 2] = col[2];
          d[p + 3] = 255;
        }
      }
      this.stripBg = { key, img, board: world2.board };
    }
    ctx2.putImageData(this.stripBg.img, 0, 0);
    ctx2.font = "10px ui-monospace, Menlo, monospace";
    ctx2.textBaseline = "middle";
    ctx2.textAlign = "center";
    for (let q = 0; q < 4; q++) {
      const px = mod(q * Wd / 4 + Wd / 8 + off, Wd) / Wd * W;
      ctx2.fillStyle = "rgba(0,0,0,0.8)";
      ctx2.fillText(W < 500 ? CLIMATES[q].slice(0, 4) : CLIMATES[q], px, L.band / 2 + 1);
    }
    const bins = new Float32Array(Math.ceil(W / 3));
    for (const wr of world2.living()) {
      const px = wr.ipX / Wd * W;
      bins[Math.min(bins.length - 1, Math.floor(px / 3))]++;
      ctx2.fillStyle = css(bodyColor(world2, wr.id));
      ctx2.fillRect(Math.floor(px), L.top + Math.floor(wr.ipY / world2.h * L.h), 2, 2);
    }
    const max = Math.max(1, ...bins), dh = H - L.dens - 2;
    ctx2.fillStyle = "#8b949e";
    bins.forEach((n, k) => {
      if (n) {
        const bh2 = Math.max(1, Math.round(Math.sqrt(n / max) * dh));
        ctx2.fillRect(k * 3, H - bh2, 3, bh2);
      }
    });
    const sx = off / Wd * W;
    ctx2.fillStyle = "#fff";
    ctx2.beginPath();
    ctx2.moveTo(sx - 5, 0);
    ctx2.lineTo(sx + 5, 0);
    ctx2.lineTo(sx, 7);
    ctx2.fill();
    ctx2.fillRect(Math.round(sx), 0, 1, L.band);
    ctx2.textAlign = sx > W - 120 ? "right" : "left";
    ctx2.textBaseline = "top";
    ctx2.font = "10px ui-monospace, Menlo, monospace";
    const label = `turned ${off}`, lx = sx + (ctx2.textAlign === "right" ? -7 : 7), lw = ctx2.measureText(label).width;
    ctx2.fillStyle = "rgba(0,0,0,0.55)";
    ctx2.fillRect(ctx2.textAlign === "right" ? lx - lw - 2 : lx - 2, L.dens + 1, lw + 4, 12);
    ctx2.fillStyle = "#fff";
    ctx2.fillText(label, lx, L.dens + 2);
    ctx2.textAlign = "left";
    const bx = this.cam.x / Wd * W, bw = Math.max(2, this.viewW / Wd * W);
    const by = L.top + Math.max(0, this.cam.y / world2.h) * L.h, bh = Math.max(2, Math.min(world2.h, this.viewH) / world2.h * L.h);
    ctx2.strokeStyle = "#fff";
    ctx2.lineWidth = 1;
    ctx2.strokeRect(Math.round(bx) + 0.5, Math.round(by) + 0.5, bw, bh);
    if (bx + bw > W) ctx2.strokeRect(Math.round(bx - W) + 0.5, Math.round(by) + 0.5, bw, bh);
  }
  // ---------- reading ----------
  /** Hover text for board cell (x, y): the body or plant there, then the place: climate, altitude, needs. */
  describe(x, y) {
    const world2 = this.world(), R = world2.board.ring, i = world2.idx(x, y), o = world2.ownerOf(i), lines = [];
    if (o >= 0) {
      const wr = world2.warrior(o), t = wr.traits, g = glyphOf(world2.code[i]);
      lines.push(`${wr.name}  '${g}'`);
      if (t) lines.push(`armor ${t.armor} \xB7 insulation ${t.insulation} \xB7 bite ${t.bite} \xB7 pace ${t.pace.toFixed(2)} \xB7 eats ${t.plants && t.meat ? "both" : t.meat ? "meat" : t.plants ? "plants" : "nothing"}`);
      lines.push(`${wr.cellCount} cells, max ${Math.floor(wr.maxSize)} \xB7 ${genomeOf(world2, o, " / ")}`);
    } else if (o === DEBRIS) lines.push(`dead cell '${glyphOf(world2.code[i])}' (meat \xD7${world2.richness(i).toLocaleString()})`);
    const k = this.tab().spot.get(i);
    if (world2.resource[i]) lines.push(`plant: ${(world2.richness(i) * world2.ripe.get(i)).toLocaleString(void 0, { maximumFractionDigits: 0 })} food (ripeness ${world2.ripe.get(i).toFixed(1)})`);
    if (k !== void 0) {
      const f = world2.fertility(k), b = R.barren[world2.climateCol(x)], grows = !b || R.rank[k] < 1 - (1 - CONFIG.barrenSpots) * b;
      lines.push(`plant spot: fertility ${f.toFixed(2)}${grows ? `, regrows in ~${Math.round(CONFIG.spawnInterval / f)} ticks once empty` : ", dormant (Barren)"}`);
    }
    const nI = world2.needI(i), nK = world2.needK(i);
    lines.push(`${climateOf(world2, x)}, altitude ${R.alt[y]} \xB7 needs ${nI} insulation, ${nK} armor \xB7 food \xD7${(10 ** (nI + nK)).toLocaleString()}${world2.board.terrain[i] ? " \xB7 rock" : ""}`);
    return lines.join("\n");
  }
  /** Species notes from the watch rounds (the bake's species.json, by code row), once fetched. */
  cards = null;
  /** The picked body, in words: its loop, what each step does, the gist, and its kind (code row) now and in the last watch. */
  bodyCard(esc2, living) {
    if (this.selected === null) return "";
    const world2 = this.world(), story = describeBody(world2, this.selected);
    if (!story) return "";
    const R = world2.board.ring, by = /* @__PURE__ */ new Map(), lv = new Array(CONFIG.levels).fill(0);
    let n = 0;
    for (const w of living) if (codeRow(world2, w.id) === story.row) {
      n++;
      const c = climateOf(world2, w.ipX);
      by.set(c, (by.get(c) ?? 0) + 1);
      lv[R.alt[w.ipY]]++;
    }
    const card = this.cards?.[story.row];
    const kind = `${n.toLocaleString()} alive now (${(100 * n / Math.max(1, living.length)).toFixed(1)}%): ${CLIMATES.filter((c) => by.get(c)).map((c) => `${c} ${by.get(c)}`).join(", ")} \xB7 levels ${lv.map((k, l) => k ? `${l}: ${k}` : "").filter(Boolean).join(", ")}`;
    const about = card?.note ? `<div class="name"><code>${esc2(story.row)}</code> <span class="stats" style="font-weight:normal">what this kind does, from the watch at tick ${card.t.toLocaleString()}</span></div>
      <div style="font-size:13px;line-height:1.45;margin:2px 0 8px;white-space:pre-line">${esc2(card.note)}</div>` : "";
    return `<div class="about" style="border:1px solid #30363d;border-radius:6px;padding:6px 8px;margin-bottom:8px">
      ${about}<div class="name">how it works <span class="stats" style="font-weight:normal">${esc2(world2.warrior(this.selected).name)}</span></div>
      <div class="stats">its loop, running ${story.heading}: <code>${esc2(story.loop)}</code>${story.fat ? ` <span style="color:#6e7681">(plus ${story.fat} fat cells, a tick each)</span>` : ""}</div>
      <ol style="margin:4px 0 4px 18px;padding:0;font-size:12px;line-height:1.35">${story.steps.map((s) => `<li>${s.replace(/<b>(.*?)<\/b>/, (_, g) => `<code>${esc2(g)}</code>`)}</li>`).join("")}</ol>
      <div class="stats">${story.gist.map(esc2).join(" \xB7 ")}</div>
      <div class="stats" style="color:#6e7681">off the loop: ${esc2(story.idle || "nothing")}</div>
      <div class="name" style="margin-top:6px">its kind <span class="stats" style="font-weight:normal">code row <code>${esc2(story.row)}</code></span></div>
      <div class="stats">${esc2(kind)}</div>
      ${card ? speciesHtml(card, esc2) : `<div class="stats" style="color:#6e7681">${this.cards ? "not in the last watch round (too rare, or new since)" : "no watch notes for this run"}</div>`}
    </div>`;
  }
  /** Living bodies by climate (under their IP, now) and altitude level, plus the plants. */
  stats() {
    const world2 = this.world(), R = world2.board.ring, L = CONFIG.levels;
    const grid = CLIMATES.map(() => new Array(L).fill(0));
    for (const w of world2.living()) grid[CLIMATES.indexOf(climateOf(world2, w.ipX))][R.alt[w.ipY]]++;
    let standing = 0, fert = 0;
    const sp = world2.board.spawns;
    for (let k = 0; k < sp.length; k++) {
      fert += world2.fertility(k);
      if (world2.resource[sp[k].y * world2.w + sp[k].x]) standing++;
    }
    return {
      tick: world2.t,
      alive: world2.living().length,
      offset: world2.seasonOffset(),
      width: world2.w,
      byClimate: Object.fromEntries(CLIMATES.map((c, q) => [c, grid[q]])),
      plants: { spots: sp.length, standing, fertility: sp.length ? +(fert / sp.length).toFixed(3) : 0 },
      view: { x: Math.round(this.cam.x), y: Math.round(this.cam.y), zoom: +this.cam.zoom.toFixed(3), w: Math.round(this.viewW), h: Math.round(this.viewH) }
    };
  }
  panelTimer = 0;
  panelCache = null;
  /** Side panel: who lives where (climate × altitude), the season, plants, chemistry, body plans per climate, deaths. */
  panel(esc2) {
    const world2 = this.world(), now = performance.now(), pc = this.panelCache;
    if (pc && pc.world === world2 && pc.t === world2.t && pc.sel === this.selected) return pc.html;
    const wait = pc && pc.world === world2 && pc.sel === this.selected ? Math.max(500, pc.cost * 20) - (now - pc.at) : 0;
    if (pc && wait > 0) {
      if (!this.panelTimer) this.panelTimer = setTimeout(() => {
        this.panelTimer = 0;
        this.redraw();
      }, wait);
      return pc.html;
    }
    const start = performance.now();
    const R = world2.board.ring, living = world2.living(), s = this.stats(), Lv = CONFIG.levels;
    const arm = /* @__PURE__ */ new Map(), ins = /* @__PURE__ */ new Map();
    let plants = 0, meat = 0, both = 0, none = 0, paceSum = 0;
    const plans = CLIMATES.map(() => /* @__PURE__ */ new Map());
    for (const w of living) {
      const t = w.traits;
      if (t) {
        arm.set(t.armor, (arm.get(t.armor) ?? 0) + 1);
        ins.set(t.insulation, (ins.get(t.insulation) ?? 0) + 1);
        if (t.plants && t.meat) both++;
        else if (t.meat) meat++;
        else if (t.plants) plants++;
        else none++;
        paceSum += t.pace;
      }
      const m = plans[CLIMATES.indexOf(climateOf(world2, w.ipX))], g = genomeOf(world2, w.id, " / ");
      const c = m.get(g) ?? { n: 0, id: w.id };
      c.n++;
      m.set(g, c);
    }
    const max = Math.max(1, ...CLIMATES.flatMap((c) => s.byClimate[c]));
    const tints = CLIMATES.map((_, q) => CLIMATE_TINT[q]);
    const td = 'style="padding:1px 4px;text-align:right"';
    let grid = `<table style="border-collapse:collapse;margin-top:2px;font-size:12px"><tr><th></th>${CLIMATES.map((c, q) => `<th style="padding:1px 4px;color:${css(mix(tints[q], [255, 255, 255], 0.5))};font-weight:normal">${c.slice(0, 4)}</th>`).join("")}<th style="padding:1px 4px;color:#6e7681;font-weight:normal">all</th></tr>`;
    for (let l = Lv - 1; l >= 0; l--) {
      const row = CLIMATES.map((c) => s.byClimate[c][l]);
      grid += `<tr><td style="color:#6e7681;padding:1px 4px">lv ${l}</td>${row.map((n, q) => {
        const bg = mix([13, 17, 23], mix(tints[q], ALT, 0.55 * l / Math.max(1, Lv - 1)), n ? 0.25 + 0.75 * Math.sqrt(n / max) : 0.08);
        return `<td ${td.slice(0, -1)};background:${css(bg)};color:${n ? "#fff" : "#6e7681"}">${n}</td>`;
      }).join("")}<td ${td}>${row.reduce((a, n) => a + n, 0)}</td></tr>`;
    }
    grid += `<tr><td style="color:#6e7681;padding:1px 4px">all</td>${CLIMATES.map((c) => `<td ${td}>${s.byClimate[c].reduce((a, n) => a + n, 0)}</td>`).join("")}<td ${td}>${living.length}</td></tr></table>`;
    const hist = (m) => [...m.entries()].sort((a, c) => a[0] - c[0]).map(([k, n]) => `${k}: ${n}`).join(" \xB7 ");
    const deaths = /* @__PURE__ */ new Map();
    for (const [rk, n] of world2.deaths) {
      const k = rk.slice(rk.indexOf("|") + 1).replace("core ", "");
      deaths.set(k, (deaths.get(k) ?? 0) + n);
    }
    const tiles = world2.tileStats();
    const turn = CONFIG.season > 0 ? CONFIG.season * world2.w : 0;
    const planHtml = CLIMATES.map((c, q) => {
      const top = [...plans[q].entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 2);
      if (!top.length) return "";
      return `<div class="stats" style="color:${css(mix(tints[q], [255, 255, 255], 0.5))}">${c}</div>` + top.map(([g, v]) => `<div class="genome"><span style="color:${css(bodyColor(world2, v.id))}">${String(v.n).padStart(4)} \xD7</span> <code>${esc2(g)}</code></div>`).join("");
    }).join("");
    const html = `${this.bodyCard(esc2, living)}<div class="name">The Ring</div>
      <div class="stats">tick ${world2.t} \xB7 ${living.length} alive \xB7 ${world2.everLived()} ever lived \xB7 pace ${living.length ? (paceSum / living.length).toFixed(2) : "-"} avg</div>
      <div class="stats" title="${CONFIG.tide > 0 ? `tides: the climates sway ${CONFIG.tide} columns each way and back every ${CONFIG.tidePeriod} ticks` : ""}${CONFIG.tide > 0 && CONFIG.season > 0 ? "; " : ""}${CONFIG.season > 0 ? `the climates turn toward +x, one column every ${CONFIG.season} ticks` : ""}">${CONFIG.tide > 0 && !turn ? `tide: ${s.offset > world2.w / 2 ? s.offset - world2.w : s.offset} columns (of \xB1${CONFIG.tide}), ${(world2.t % CONFIG.tidePeriod / CONFIG.tidePeriod * 100).toFixed(0)}% through a ${CONFIG.tidePeriod.toLocaleString()}-tick cycle` : `season: turned ${s.offset} of ${world2.w} columns${turn ? ` (${(world2.t % turn / turn * 100).toFixed(1)}% of a turn)` : " (still)"}`}</div>
      <div class="stats">plants: ${s.plants.standing} standing of ${s.plants.spots} spots \xB7 fertility ${s.plants.fertility.toFixed(2)} avg</div>
      <div class="stats">upkeep in ${tiles.active} of ${tiles.total} tiles (only near life)</div>
      <div class="name" style="margin-top:6px">where they live <span class="stats" style="font-weight:normal">(climate \xD7 altitude, by IP)</span></div>${grid}
      <div class="stats" style="margin-top:6px"><span style="color:#ff9a30">armor</span> ${hist(arm)}</div>
      <div class="stats"><span style="color:#6a9cff">insulation</span> ${hist(ins)}</div>
      <div class="stats">diet: plants ${plants} \xB7 <span style="color:#ff5060">meat ${meat}</span> \xB7 <span style="color:#e63cd2">both ${both}</span>${none ? ` \xB7 none ${none}` : ""}</div>
      <div class="stats" title="a body's colour says what it eats and what it's made of">colours: <span style="color:#ff3c48">\u25A0 meat</span> <span style="color:#e63cd2">\u25A0 both</span> \xB7 grazers: <span style="color:#3c96ff">\u25A0 I</span><span style="color:#963cff">\u25A0 more I</span> <span style="color:#ff961e">\u25A0 K</span><span style="color:#a55514">\u25A0 more K</span> <span style="color:#28e1e1">\u25A0 I = K</span> <span style="color:#f2f2e8">\u25A0 plain</span></div>
      <div class="name" style="margin-top:6px">top body plans by climate</div>${planHtml}
      <div class="stats" style="margin-top:6px">deaths: ${[...deaths.entries()].sort((a, c) => c[1] - a[1]).slice(0, 6).map(([k, n]) => `${esc2(k)} ${n}`).join(" \xB7 ")}</div>
      <div class="stats" style="margin-top:6px;color:#6e7681">tap a body to pick it \xB7 drag to pan (it wraps) \xB7 pinch or +/- to zoom \xB7 WASD/arrows \xB7 tap or drag the strip to jump</div>`;
    this.panelCache = { html, at: now, t: world2.t, cost: performance.now() - start, world: world2, sel: this.selected };
    return html;
  }
};
function speciesHtml(c, esc2) {
  const list = (o) => o ? Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k} ${v.toLocaleString()}`).join(", ") : "";
  const lines = [
    `in the watch at tick ${c.t.toLocaleString()}: ${c.n.toLocaleString()} bodies (${(100 * c.share).toFixed(1)}%)${c.climates ? ` \xB7 ${list(c.climates)}` : ""}`,
    c.surv !== void 0 ? `over a 200-tick replay: ${(100 * c.surv).toFixed(0)}% survived, ${c.births?.toFixed(2)} children a body${c.moved !== void 0 ? `, ${(100 * c.moved).toFixed(0)}% moved` : ""}` : "",
    c.diet ? `diets: ${list(c.diet)}` : "",
    c.bites?.length ? `bites: ${c.bites.join("; ")}` : "",
    c.writes?.length ? `writes: ${c.writes.join("; ")}` : "",
    c.good?.length ? `does better beside: ${c.good.join(", ")}` : "",
    c.bad?.length ? `does worse beside: ${c.bad.join(", ")}` : ""
  ].filter(Boolean);
  return `${lines.map((l) => `<div class="stats" style="color:#8b949e">${esc2(l)}</div>`).join("")}`;
}

// src/main.ts
var SOURCES = { ...BUNDLED };
var CELL = 14;
var HUES = [205, 25, 130, 290, 55, 330, 170, 0];
var SPEEDS = [1, 2, 4, 8, 16, 32, 64, 256, Infinity];
var $ = (id) => document.getElementById(id);
var canvas2 = $("board");
var ctx = canvas2.getContext("2d");
var banner = $("banner");
var tip = $("tip");
var cardsEl = $("cards");
var logEl = $("log");
var tickEl = $("tick");
var seedEl = $("seed");
var speedEl = $("speed");
var showIpEl = $("showIp");
var showGlyphsEl = $("showGlyphs");
var playBtn = $("play");
var dishEl = $("dish");
var world;
var specs = [];
var matchNames = null;
var playing = false;
var tickBudget = 0;
var lastFrame = performance.now();
var params = new URLSearchParams(location.search);
var ISLAND = params.get("island") === "1";
var RING = params.get("ring") === "1";
var PETRI = params.has("petri") || ISLAND || RING;
if (PETRI) applyDish((k) => params.get(k));
CONFIG.tickCap = Number(params.get("ticks")) || Infinity;
var initial = (params.get("w") ?? (RING ? "climber,diver,hunter" : ISLAND ? "amoeba,shark,shark" : PETRI ? "amoeba" : "evo:morph4-twitch,evo:amoeba-g")).split(",");
seedEl.value = params.get("seed") ?? "1";
var pickersEl = $("pickers");
var pickers = [];
for (let i = 0; i < 4; i++) {
  const sel = document.createElement("select");
  sel.dataset.want = initial[i] ?? "";
  sel.style.borderLeft = `4px solid hsl(${HUES[i]} 70% 55%)`;
  pickersEl.appendChild(sel);
  pickers.push(sel);
}
function fillPickers() {
  for (const sel of pickers) {
    const want = sel.value || sel.dataset.want || "";
    const names = Object.keys(SOURCES).filter((k) => k.startsWith("evo:") || k === want);
    sel.innerHTML = `<option value="">\u2014</option>` + names.map((k) => `<option>${k}</option>`).join("");
    sel.value = want in SOURCES ? want : "";
  }
}
async function loadEvolved() {
  try {
    const files = await (await fetch("warriors/evolved/manifest.json", { cache: "no-store" })).json();
    await Promise.all(files.map(async (f) => {
      SOURCES[`evo:${f.replace(/\.warrior$/, "")}`] = await (await fetch(`warriors/evolved/${f}`, { cache: "no-store" })).text();
    }));
  } catch {
  }
}
function newMatch(sources, seed) {
  matchNames = sources ? null : pickers.map((p) => p.value).filter(Boolean);
  const srcs = sources ?? pickers.map((p) => p.value).filter(Boolean).map((k) => SOURCES[k]);
  specs = srcs.map((s, i) => parseWarrior(s, `warrior${i + 1}`));
  world = new World(seed ?? (Number(seedEl.value) || 1), specs);
  seedEl.value = String(world.seed);
  if (RING) {
    const strip = $("minimap");
    const narrow = window.innerWidth < 900;
    const stripH = narrow ? 84 : 110;
    const sideW = $("side").getBoundingClientRect().width;
    canvas2.width = narrow ? document.documentElement.clientWidth - 26 : Math.max(400, window.innerWidth - sideW - 16 - 32 - 2 - 20);
    canvas2.height = narrow ? Math.round(window.innerHeight * 0.55) : Math.max(300, window.innerHeight - 40 - stripH - 8 - (bake ? 60 : 0));
    strip.width = canvas2.width;
    strip.height = stripH;
    strip.style.cssText = "display:block;margin-bottom:6px;cursor:pointer";
    if (strip.nextElementSibling !== canvas2) canvas2.before(strip);
    sizeTimeline();
    if (!ringView) {
      const cam = (params.get("cam") ?? "").split(",").map(Number);
      ringView = new RingView(canvas2, strip, () => world, () => render(), cam.length === 3 && cam.every(Number.isFinite) ? { x: cam[0], y: cam[1], zoom: cam[2] } : void 0);
      ringView.glyphs = showGlyphsEl.checked;
      if (BAKE) {
        const rv = ringView;
        void fetch(`${BAKE}/species.json`, { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((c) => {
          if (c) {
            rv.cards = c.rows;
            render();
          }
        }).catch(() => {
        });
      }
      ringView.ips = showIpEl.checked;
      $("zoom").style.display = "flex";
      $("zoomIn").onclick = () => ringView?.zoomBy(1.25);
      $("zoomOut").onclick = () => ringView?.zoomBy(0.8);
    }
    render();
    return;
  }
  CELL = PETRI ? Math.max(3, Math.min(10, Math.floor((Math.min(window.innerWidth - 380, ISLAND ? 1300 : 1e3) - 24) / world.w))) : 14;
  islandBg = null;
  canvas2.width = world.w * CELL;
  canvas2.height = world.h * CELL;
  sizeTimeline();
  render();
}
$("reset").onclick = () => newMatch();
$("petri").textContent = PETRI ? "Back to matches" : "Petri dish";
$("island").onclick = () => {
  location.search = "?island=1";
};
$("ring").onclick = () => {
  location.search = "?ring=1";
};
$("petri").onclick = () => {
  location.search = PETRI ? "" : "?petri=1&w=amoeba";
};
dishEl.style.display = PETRI ? "block" : "none";
playBtn.onclick = () => {
  seekTo = null;
  setPlaying(!playing);
};
function shareUrl() {
  const q = new URLSearchParams(location.search);
  if (matchNames) q.set("w", matchNames.join(","));
  q.set("seed", String(world.seed));
  q.set("t", String(world.t));
  if (RING && ringView) q.set("cam", `${Math.round(ringView.cam.x)},${Math.round(ringView.cam.y)},${+ringView.cam.zoom.toFixed(2)}`);
  const pick = RING ? ringView?.selected ?? null : null;
  if (pick !== null) q.set("pick", String(pick));
  else q.delete("pick");
  return `${location.origin}${location.pathname}?${q.toString().replace(/%3A/g, ":").replace(/%2C/g, ",").replace(/%2F/g, "/")}`;
}
function shareText() {
  const url = shareUrl(), pick = RING ? ringView?.selected ?? null : null;
  const living = world.living();
  const alive = PETRI ? `${living.length} warriors` : living.map((w) => `${w.name} ${w.cellCount}c`).join(", ");
  const end = world.result.over ? ` \u2014 over: ${world.result.reason}` : "";
  const picked = pick !== null ? `; picked: ${world.warrior(pick).name} (${world.warrior(pick).cellCount} cells)` : "";
  if (RING) return `andnow ring ${url}
tick ${world.t}; ${living.length} alive${picked}`;
  return `andnow match ${url}
tick ${world.t}; alive: ${alive || "none"}${end}${matchNames ? "" : " (warriors loaded from source: link has the seed only)"}`;
}
function copyText(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
  }
  ta.remove();
  return ok;
}
async function copyShare(el, label, done = "Copied!") {
  const text = shareUrl();
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    ok = copyText(text);
  }
  if (!ok) {
    window.prompt("Copy this:", text);
    return;
  }
  el.textContent = done;
  setTimeout(() => {
    el.textContent = label;
  }, 1500);
}
$("share").onclick = () => copyShare($("share"), "Copy link");
$("step").onclick = () => {
  setPlaying(false);
  world.tick();
  render();
};
showIpEl.onchange = showGlyphsEl.onchange = () => {
  if (ringView) {
    ringView.glyphs = showGlyphsEl.checked;
    ringView.ips = showIpEl.checked;
  }
  render();
};
function setPlaying(p) {
  playing = p;
  playBtn.textContent = p ? "Pause" : "Play";
}
var lastRender = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1e3);
  lastFrame = now;
  if (seekTo !== null) {
    const until = performance.now() + 60;
    while (world.t < seekTo && !world.result.over && performance.now() < until) world.tick();
    if (world.t >= seekTo || world.result.over) {
      seekTo = null;
      rateTick = Infinity;
      render();
      const then = afterSeek;
      afterSeek = null;
      then?.();
    } else if (now - lastRender > 300) {
      render();
      lastRender = now;
      tickEl.textContent = `seeking: tick ${world.t} of ${seekTo}\u2026`;
    }
  }
  if (playing && !world.result.over) {
    const speed = SPEEDS[Number(speedEl.value)];
    if (speed === Infinity) {
      const until = performance.now() + 50;
      while (!world.result.over && performance.now() < until) world.tick();
      tickBudget = 0;
      if (now - lastRender > 250 || world.result.over) {
        render();
        lastRender = now;
      }
    } else {
      tickBudget += dt * speed;
      let n = 0;
      const until = performance.now() + 40;
      while (tickBudget >= 1 && n < 500 && !world.result.over && performance.now() < until) {
        world.tick();
        tickBudget--;
        n++;
      }
      if (tickBudget > 1) tickBudget = 1;
      render();
      lastRender = now;
    }
    if (world.result.over) setPlaying(false);
  } else if (seekTo === null && ringView?.gliding) render();
  requestAnimationFrame(frame);
}
function color(id, l, a = 1) {
  return `hsl(${HUES[id % HUES.length]} 60% ${l}% / ${a})`;
}
var TOXIN_TINT = ["#0e1117", "#1b1220", "#281427", "#36162c", "#451831", "#541a35"];
var ARMOR_COLORS = ["#3b82f6", "#22c55e", "#eab308", "#f97316", "#ef4444", "#d946ef"];
var ringView = null;
function render() {
  renderTimeline();
  if (RING && ringView) {
    ringView.render();
    renderSide();
    renderFinder();
    return;
  }
  if (ISLAND) {
    renderIsland();
    renderSide();
    return;
  }
  const { w, h } = world;
  const glyphs = showGlyphsEl.checked && CELL >= 9;
  const tox = world.board.toxin;
  const armor = /* @__PURE__ */ new Map();
  if (tox) for (const wr of world.living()) armor.set(wr.id, armorOf(world, wr.id));
  ctx.font = `bold ${CELL - 3}px ui-monospace, Menlo, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = world.idx(x, y), px = x * CELL, py = y * CELL;
      const o = world.ownerOf(i);
      if (!world.isFloor(x, y)) {
        ctx.fillStyle = "#1a1f29";
        ctx.fillRect(px, py, CELL, CELL);
        continue;
      }
      ctx.fillStyle = tox ? TOXIN_TINT[Math.min(TOXIN_TINT.length - 1, tox[i])] : "#0e1117";
      ctx.fillRect(px, py, CELL, CELL);
      if (o >= 0) {
        const wo = world.warrior(o);
        ctx.fillStyle = tox ? ARMOR_COLORS[Math.min(ARMOR_COLORS.length - 1, armor.get(o) ?? 0)] : color(wo.lineage, 28 + Math.min(wo.gen, 5) * 4);
        ctx.fillRect(px + 0.5, py + 0.5, CELL - 1, CELL - 1);
        if (glyphs) {
          ctx.fillStyle = color(wo.lineage, 82);
          ctx.fillText(glyphOf(world.code[i]), px + CELL / 2, py + CELL / 2 + 1);
        }
      } else if (o === DEBRIS) {
        ctx.fillStyle = "#2a2d33";
        ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2);
        if (glyphs) {
          ctx.fillStyle = "#555b66";
          ctx.fillText(glyphOf(world.code[i]), px + CELL / 2, py + CELL / 2 + 1);
        }
      } else if (world.resource[i]) {
        const size = world.resource[i] === 1;
        ctx.fillStyle = size ? "#3fb950" : "#e3b341";
        ctx.beginPath();
        if (size) {
          ctx.arc(px + CELL / 2, py + CELL / 2, CELL / 3 * Math.min(1.6, Math.sqrt(world.ripe.get(i))), 0, Math.PI * 2);
        } else {
          ctx.moveTo(px + CELL / 2, py + 2);
          ctx.lineTo(px + CELL - 2, py + CELL / 2);
          ctx.lineTo(px + CELL / 2, py + CELL - 2);
          ctx.lineTo(px + 2, py + CELL / 2);
        }
        ctx.fill();
      }
    }
  }
  if (showIpEl.checked && CELL >= 6) {
    for (const wr of world.living()) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.strokeRect(wr.ipX * CELL + 1, wr.ipY * CELL + 1, CELL - 2, CELL - 2);
    }
  }
  renderSide();
}
var pix = document.createElement("canvas");
var pctx = pix.getContext("2d");
var islandBg = null;
var bgVersion = -1;
var mix2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
var SEAL_COLORS = [[244, 238, 226], [255, 214, 120], [255, 160, 70], [255, 100, 100], [232, 67, 147], [190, 60, 255]];
var SHARK_COLORS = [[214, 64, 52], [236, 96, 40], [250, 140, 30], [255, 190, 40], [200, 255, 60], [80, 255, 160]];
function islandBackground() {
  const { w, h } = world, b = world.board, S = b.surface ?? 0;
  const out = new Uint8ClampedArray(w * h * 4);
  let bottom = S;
  for (let i = 0; i < w * h; i++) if (b.terrain[i] === 0) bottom = Math.max(bottom, i / w | 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, t = b.terrain[i];
    let c;
    const n = (Math.imul(x * 73856093 ^ y * 19349663, 2654435761) >>> 0) % 100 / 100;
    if (t !== 0 && y < S) c = mix2([110, 190, 240], [200, 235, 255], y / Math.max(1, S));
    else if (t !== 0) c = mix2([70, 55, 45], [40, 32, 28], n * 0.6);
    else if (y < S) {
      const above = y > 0 && b.terrain[i - w] === 0;
      c = above ? mix2([226, 204, 140], [205, 180, 120], n) : mix2([110, 190, 80], [80, 160, 60], n);
    } else {
      const d = (y - S) / Math.max(1, bottom - S);
      c = mix2([60, 165, 220], [8, 22, 58], Math.pow(d, 0.8));
      if ((b.toxin?.[i] ?? 0) % 2) c = mix2(c, [0, 0, 0], 0.06);
      if (y < (b.sharkLine ?? 0)) c = mix2(c, [150, 230, 240], 0.14);
      if (y === (b.sharkLine ?? -1) - 1 && x % 4 < 2) c = mix2(c, [255, 255, 255], 0.25);
      c = mix2(c, [255, 255, 255], (n - 0.5) * 0.03);
    }
    out.set([c[0], c[1], c[2], 255], i * 4);
  }
  return out;
}
function renderIsland() {
  const { w, h } = world;
  if (!islandBg || bgVersion !== world.terrainVersion) {
    islandBg = islandBackground();
    bgVersion = world.terrainVersion;
    pix.width = w;
    pix.height = h;
  }
  const img = pctx.createImageData(w, h), d = img.data;
  d.set(islandBg);
  const armor = /* @__PURE__ */ new Map();
  for (const wr of world.living()) armor.set(wr.id, armorOf(world, wr.id));
  const put = (i, c) => {
    d[i * 4] = c[0];
    d[i * 4 + 1] = c[1];
    d[i * 4 + 2] = c[2];
  };
  for (let i = 0; i < w * h; i++) {
    const o = world.ownerOf(i);
    if (o >= 0) {
      const wo = world.warrior(o), a = Math.min(5, armor.get(o) ?? 0);
      let c = (wo.realm ? SHARK_COLORS : SEAL_COLORS)[a];
      if (i === world.idx(wo.ipX, wo.ipY) && showIpEl.checked) c = mix2(c, [0, 0, 0], 0.45);
      put(i, c);
    } else if (o === DEBRIS) put(i, mix2([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], [150, 140, 130], 0.3));
    else if (world.resource[i] === 1) {
      const r = Math.min(1, (world.ripe.get(i) - 1) / Math.max(1, CONFIG.foodRipeMax - 1));
      put(i, r < 0.5 ? mix2([25, 120, 55], [80, 210, 90], r * 2) : mix2([80, 210, 90], [250, 210, 60], (r - 0.5) * 2));
      if (r > 0.6 && i >= w && world.ownerOf(i - w) === -1 && !world.resource[i - w] && world.isFloor((i - w) % w, (i - w) / w | 0)) put(i - w, mix2([d[(i - w) * 4], d[(i - w) * 4 + 1], d[(i - w) * 4 + 2]], [200, 190, 70], 0.5));
    } else if (world.resource[i] === 2) put(i, [240, 210, 70]);
  }
  pctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(pix, 0, 0, w * CELL, h * CELL);
}
var rateTick = 0;
var rateAt = performance.now();
var tps = 0;
function renderSide() {
  const now = performance.now();
  if (world.t < rateTick) {
    rateTick = world.t;
    rateAt = now;
    tps = 0;
  } else if (now - rateAt >= 1e3) {
    const inst = (world.t - rateTick) * 1e3 / (now - rateAt);
    tps = tps ? tps * 0.5 + inst * 0.5 : inst;
    rateTick = world.t;
    rateAt = now;
  }
  tickEl.textContent = `tick ${world.t} \xB7 ${tps < 10 ? tps.toFixed(1) : Math.round(tps)} ticks/s`;
  cardsEl.innerHTML = world.allWarriors().filter((wr) => wr.gen === 0).map((wr) => {
    const g = wr.alive ? glyphOf(world.code[world.idx(wr.ipX, wr.ipY)]) : "";
    const kin = world.living().filter((k) => k.lineage === wr.id && k.gen > 0), born = world.bornCount(wr.id);
    const kinLine = born ? `<div class="stats">lineage: ${kin.length} of ${born} descendants alive${kin.length ? `, up to generation ${Math.max(...kin.map((k) => k.gen))}` : ""}</div>` : "";
    return `<div class="card ${wr.alive || kin.length ? "" : "dead"}" style="border-left-color:${color(wr.id, 55)}">
      <div class="name">${LETTERS[wr.id]} \xB7 ${esc(wr.name)}</div>${kinLine}
      <div class="stats">${wr.alive ? `cells ${wr.cellCount}/${Math.floor(wr.maxSize)} \xB7 speed ${wr.speed.toFixed(2)} \xB7 ran ${wr.executed}<br>at '${esc(g)}' heading ${DIR_NAMES[wr.dir]} \xB7 last action ${wr.lastAct ? `${wr.lastAct} ` : ""}${wr.lastOk ? "ok" : "failed"}` : `died at tick ${wr.diedAt}: ${esc(wr.deathReason ?? "")}`}</div>
      <div class="stack">stack [${wr.stack.slice(-12).join(" ")}]</div>
    </div>`;
  }).join("");
  if (RING && ringView) dishEl.innerHTML = ringView.panel(esc);
  else if (ISLAND) renderIslandPanel();
  else if (PETRI) renderDish();
  logEl.innerHTML = world.events.slice(-40).filter((e) => e.kind !== "shed").map((e) => `<div style="color:${e.who !== void 0 ? color(world.warrior(e.who)?.lineage ?? e.who, 65) : "#e6edf3"}">t${e.t} ${esc(e.text)}</div>`).join("");
  logEl.scrollTop = logEl.scrollHeight;
  if (world.result.over) {
    banner.style.display = "block";
    banner.textContent = world.result.winner === null ? `No winner: ${world.result.reason}` : `${world.warrior(world.result.winner).name} wins (${world.result.reason})`;
  } else banner.style.display = "none";
}
function genomeOf2(id) {
  const cells = world.cellsOf(id);
  if (!cells.length) return "";
  const xs = cells.map((c) => c % world.w), ys = cells.map((c) => c / world.w | 0);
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
  return rows.join(" / ");
}
function renderDish() {
  const living = world.living();
  const bands = new Array(CONFIG.plateBands).fill(0), armors = /* @__PURE__ */ new Map();
  for (const w of living) {
    bands[bandOf(world, w.id)]++;
    const a = armorOf(world, w.id);
    armors.set(a, (armors.get(a) ?? 0) + 1);
  }
  const counts = /* @__PURE__ */ new Map();
  for (const w of living) {
    const g = genomeOf2(w.id);
    const c = counts.get(g) ?? { n: 0, lineage: w.lineage };
    c.n++;
    counts.set(g, c);
  }
  const founders = world.allWarriors().filter((w) => w.gen === 0).map((w) => genomeOf2(w.id) || w.spec.source.split("---")[1]?.trim().split("\n").join(" / "));
  const died = [...world.deaths.values()].reduce((a, n) => a + n, 0);
  const top = [...counts.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  dishEl.innerHTML = `<div class="name">Petri dish</div>
    <div class="stats">${living.length} alive \xB7 ${world.everLived() - world.allWarriors().filter((w) => w.gen === 0).length} born \xB7 ${died} died \xB7 deepest generation ${Math.max(0, ...living.map((w) => w.gen))} \xB7 ${counts.size} genomes alive</div>
    <div class="stats">by toxin level (0 = clean middle): ${bands.map((n, b) => `<span style="background:${TOXIN_TINT[b]};padding:0 4px">${b}: ${n}</span>`).join(" ")}</div>
    <div class="stats">by armor (K cells): ${[...armors.entries()].sort((a, b) => a[0] - b[0]).map(([a, n]) => `<span style="color:${ARMOR_COLORS[Math.min(ARMOR_COLORS.length - 1, a)]}">${a}K: ${n}</span>`).join(" \xB7 ")}</div>
    ${top.map(([g, c]) => `<div class="genome"><span style="color:${color(c.lineage, 65)}">${String(c.n).padStart(3)} \xD7</span> <code>${esc(g)}</code>${founders.includes(g) ? ' <span class="stats">(founder)</span>' : ""}</div>`).join("")}`;
}
function renderIslandPanel() {
  const living = world.living();
  const realm = (r) => living.filter((w) => w.realm === r);
  const css2 = (c) => `rgb(${c.join(",")})`;
  const part = (r, title, colors) => {
    const ws = realm(r), bands = new Array(CONFIG.plateBands).fill(0), arm = /* @__PURE__ */ new Map(), counts = /* @__PURE__ */ new Map();
    for (const w of ws) {
      bands[bandOf(world, w.id)]++;
      const a = armorOf(world, w.id);
      arm.set(a, (arm.get(a) ?? 0) + 1);
      const g = genomeOf2(w.id);
      counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    return `<div class="name" style="margin-top:6px">${title}: ${ws.length}</div>
      <div class="stats">pace ${ws.length ? (ws.reduce((t, w) => t + (w.pace ?? 0), 0) / ws.length).toFixed(2) : "-"} on average (speed, hunger and aging)</div>
      <div class="stats">by depth (0 = shallows): ${bands.map((n, b) => `${b}: ${n}`).join(" \xB7 ")}</div>
      <div class="stats">by armor: ${[...arm.entries()].sort((a, b) => a[0] - b[0]).map(([a, n]) => `<span style="color:${css2(colors[Math.min(5, a)])}">${a}K: ${n}</span>`).join(" \xB7 ")}</div>
      ${top.map(([g, n]) => `<div class="genome"><span class="stats">${String(n).padStart(3)} \xD7</span> <code>${esc(g)}</code></div>`).join("")}`;
  };
  const deaths = /* @__PURE__ */ new Map();
  for (const [rk, n] of world.deaths) {
    const [realm2, why] = rk.split("|");
    deaths.set(`${realm2 === "1" ? "shark" : "seal"} ${why.replace("core ", "")}`, n);
  }
  dishEl.innerHTML = `<div class="name">Island survival</div>
    <div class="stats">${world.everLived()} ever lived</div>
    ${part(0, "Seals (islanders, eat kelp)", SEAL_COLORS)}
    ${part(1, "Sharks (eat the dead)", SHARK_COLORS)}
    <div class="stats" style="margin-top:6px">deaths: ${[...deaths.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${esc(k)} ${n}`).join(" \xB7 ")}</div>`;
}
function esc(s) {
  return s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}
canvas2.onmousemove = (ev) => {
  const r = canvas2.getBoundingClientRect();
  const [x, y] = RING && ringView ? ringView.cellAt(ev.clientX - r.left, ev.clientY - r.top) : [Math.floor((ev.clientX - r.left) / CELL), Math.floor((ev.clientY - r.top) / CELL)];
  if (!world.inBounds(x, y)) {
    tip.style.display = "none";
    return;
  }
  const i = world.idx(x, y), o = world.ownerOf(i);
  let text = "";
  if (o >= 0 || o === DEBRIS) {
    const g = glyphOf(world.code[i]);
    text = `${o >= 0 ? world.warrior(o).name : "debris"}  '${g}'  ${GLYPH_DOCS[g] ?? (g >= "0" && g <= "9" ? `push ${g}` : "")}`;
  } else if (world.resource[i]) text = ISLAND ? world.resource[i] === 1 ? "kelp (seals eat it)" : "plankton (speed)" : world.resource[i] === 1 ? "size pickup" : "speed pickup";
  if (o >= 0 && ISLAND) text = `${world.warrior(o).realm ? "shark" : "seal"} ${text}`;
  if (RING && ringView) text = ringView.describe(x, y);
  if (!text) {
    tip.style.display = "none";
    return;
  }
  tip.textContent = text;
  tip.style.display = "block";
  tip.style.left = `${RING ? ev.clientX - r.left + 14 : x * CELL + CELL + 4}px`;
  tip.style.top = `${RING ? ev.clientY - r.top + canvas2.offsetTop + 14 : y * CELL + CELL + 4}px`;
};
canvas2.onmouseleave = () => {
  tip.style.display = "none";
};
var BAKE = params.get("bake");
var bake = null;
var seekTo = null;
var afterSeek = null;
var scrub = null;
var timeline = $("timeline");
var gotoEl = $("goto");
var finderEl = $("finder");
var liveEl = $("live");
var liveLoading = false;
async function loadBake() {
  if (!BAKE) return true;
  bake = await (await fetch(`${BAKE}/index.json`, { cache: "no-store" })).json();
  const want = new URLSearchParams(bake.query);
  if ([...want].some(([k, v]) => params.get(k) !== v)) {
    for (const [k, v] of params) if (!want.has(k)) want.set(k, v);
    location.replace(`?${want.toString().replace(/%2C/g, ",").replace(/%2F/g, "/")}`);
    return false;
  }
  let polls = 0;
  const poll = setInterval(async () => {
    if (!liveEl.checked && polls++ % 3) return;
    try {
      bake = await (await fetch(`${BAKE}/index.json`, { cache: "no-store" })).json();
    } catch {
    }
    if (bake?.done) clearInterval(poll);
    renderTimeline();
    void keepUp();
  }, 1e4);
  timeline.style.display = "block";
  $("liveLabel").style.display = "";
  liveEl.checked = !params.has("t");
  liveEl.onchange = () => void keepUp();
  return true;
}
async function keepUp() {
  if (!bake || !liveEl.checked || liveLoading) return;
  const m = bake.marks[bake.marks.length - 1];
  if (!m || m.t <= world.t) return;
  liveLoading = true;
  const wasPlaying = playing;
  try {
    await seek(m.t);
  } finally {
    liveLoading = false;
  }
  if (wasPlaying) setPlaying(true);
}
async function readMark(m) {
  const buf = new Uint8Array(await (await fetch(`${BAKE}/${m.file}`)).arrayBuffer());
  const gz = buf[0] === 31 && buf[1] === 139;
  const raw = gz ? new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()) : buf;
  return loadWorld(raw);
}
async function seek(target, then) {
  setPlaying(false);
  target = Math.max(0, Math.floor(target));
  if (bake && !liveLoading && target < bake.marks[bake.marks.length - 1].t) liveEl.checked = false;
  const follow = ringView?.follow ?? null;
  if (bake) {
    let m;
    for (const k of bake.marks) if (k.t <= target && k.file) m = k;
    if (m && (world.t > target || m.t > world.t)) {
      seekTo = null;
      tickEl.textContent = `loading tick ${m.t}\u2026`;
      world = await readMark(m);
      CONFIG.tickCap = Number(params.get("ticks")) || Infinity;
    }
  } else if (world.t > target) newMatch();
  if (ringView) ringView.follow = follow;
  seekTo = target;
  afterSeek = then ?? null;
  rateTick = Infinity;
  render();
}
gotoEl.onkeydown = (e) => {
  if (e.key === "Enter") $("go").click();
};
$("go").onclick = () => {
  if (gotoEl.value !== "") void seek(Number(gotoEl.value));
};
function sizeTimeline() {
  timeline.width = canvas2.width;
  timeline.height = 52;
}
var kfmt = (t) => t >= 1e3 ? `${+(t / 1e3).toFixed(t % 1e3 ? 1 : 0)}k` : String(t);
function renderTimeline() {
  if (!bake || timeline.style.display === "none") return;
  const g = timeline.getContext("2d"), W = timeline.width, H = timeline.height, marks = bake.marks;
  const T = Math.max(marks[marks.length - 1].t, world.t, 1), X = (t) => t / T * (W - 1);
  const maxAlive = Math.max(1, ...marks.map((m) => m.alive)), maxBig = Math.max(1, ...marks.map((m) => m.biggest?.cells ?? 0));
  g.fillStyle = "#0d1117";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#161b22";
  g.fillRect(0, 0, X(marks[marks.length - 1].t), H);
  const top = 14, h = H - top - 2;
  g.beginPath();
  g.moveTo(X(marks[0].t), H - 2);
  for (const m of marks) g.lineTo(X(m.t), H - 2 - (m.biggest?.cells ?? 0) / maxBig * h);
  g.lineTo(X(marks[marks.length - 1].t), H - 2);
  g.fillStyle = "#30363d";
  g.fill();
  g.beginPath();
  marks.forEach((m, k) => {
    const y = H - 2 - m.alive / maxAlive * h;
    if (k) g.lineTo(X(m.t), y);
    else g.moveTo(X(m.t), y);
  });
  g.strokeStyle = "#ff6b8b";
  g.lineWidth = 1.5;
  g.stroke();
  const line = (t, c) => {
    g.fillStyle = c;
    g.fillRect(Math.round(X(t)) - 1, 0, 2, H);
  };
  if (seekTo !== null) line(seekTo, "#e3b341");
  line(world.t, "#fff");
  g.font = "11px ui-monospace, Menlo, monospace";
  g.textBaseline = "top";
  g.fillStyle = "#8b949e";
  g.fillText(`biggest \u2264${maxBig}`, 4, 2);
  g.fillStyle = "#ff6b8b";
  g.fillText(`alive \u2264${maxAlive}`, 4 + g.measureText(`biggest \u2264${maxBig}  `).width, 2);
  g.fillStyle = "#8b949e";
  g.textAlign = "right";
  g.fillText(kfmt(T), W - 4, 2);
  g.textAlign = "left";
  if (scrub !== null) {
    line(scrub, "#58a6ff");
    const label = `tick ${kfmt(scrub)}`, lw = g.measureText(label).width + 8, lx = Math.min(W - lw, Math.max(0, X(scrub) - lw / 2));
    g.fillStyle = "#161b22";
    g.fillRect(lx, top, lw, 15);
    g.fillStyle = "#e6edf3";
    g.fillText(label, lx + 4, top + 2);
  }
}
{
  const tickAt = (e) => {
    const r = timeline.getBoundingClientRect(), T = Math.max(bake?.marks[bake.marks.length - 1].t ?? 0, world.t, 1);
    const t = Math.round((e.clientX - r.left) / r.width * T);
    let best = Math.max(0, Math.min(T, t));
    if (bake) {
      let d = Infinity;
      for (const m of bake.marks) if (m.file && Math.abs(m.t - t) < d) {
        d = Math.abs(m.t - t);
        best = m.t;
      }
    }
    return best;
  };
  timeline.addEventListener("pointerdown", (e) => {
    timeline.setPointerCapture(e.pointerId);
    scrub = tickAt(e);
    renderTimeline();
  });
  timeline.addEventListener("pointermove", (e) => {
    if (scrub !== null) {
      scrub = tickAt(e);
      renderTimeline();
    }
  });
  timeline.addEventListener("pointerup", () => {
    if (scrub !== null) {
      const t = scrub;
      scrub = null;
      void seek(t);
    }
  });
  timeline.addEventListener("pointercancel", () => {
    scrub = null;
    renderTimeline();
  });
}
function renderFinder() {
  finderEl.style.display = "block";
  let big = null;
  for (const w of world.living()) if (!big || w.cellCount > big.cells) big = { id: w.id, cells: w.cellCount };
  let ever = null;
  for (const m of bake?.marks ?? []) if (m.biggest && (!ever || m.biggest.cells > ever.biggest.cells)) ever = m;
  const following = ringView?.follow ?? null;
  const html = [
    big ? `<div>biggest now: ${big.cells} cells, ${esc(world.warrior(big.id).name)} \xB7 ${following === big.id ? 'following \xB7 <a data-unfollow="1">stop</a>' : `<a data-follow="${big.id}">follow it</a>`} <span style="color:#6e7681">(key B)</span></div>` : "",
    ever ? `<div>biggest in this run: ${ever.biggest.cells} cells at tick ${ever.t} \xB7 <a data-ever="${ever.t}">go see it</a></div>` : "",
    ringView?.selected != null ? `<div>picked: ${world.warrior(ringView.selected).cellCount} cells, ${esc(world.warrior(ringView.selected).name)} \xB7 ${ringView.selected === following ? 'following \xB7 <a data-unfollow="1">stop</a> \xB7 ' : `<a data-follow="${ringView.selected}">follow it</a> \xB7 `}<a data-copy="1">copy link</a> \xB7 <a data-unpick="1">let go</a></div>` : "",
    following !== null && following !== big?.id && following !== ringView?.selected ? `<div>following ${esc(world.warrior(following)?.name ?? "")} \xB7 <a data-unfollow="1">stop</a></div>` : ""
  ].join("");
  if (finderEl.innerHTML !== html) finderEl.innerHTML = html;
}
function followBiggest() {
  let big = null;
  for (const w of world.living()) if (!big || w.cellCount > big.cells) big = { id: w.id, cells: w.cellCount };
  if (big && ringView) ringView.focus(big.id);
}
finderEl.onclick = (e) => {
  const a = e.target.closest("a");
  if (!a || !ringView) return;
  if (a.dataset.follow) ringView.focus(Number(a.dataset.follow));
  else if (a.dataset.unfollow) {
    ringView.follow = null;
    render();
  } else if (a.dataset.unpick) {
    ringView.selected = null;
    render();
  } else if (a.dataset.copy) void copyShare(a, "copy link", "copied!");
  else if (a.dataset.ever) {
    const m = bake.marks.find((k) => k.t === Number(a.dataset.ever));
    void seek(m.t, () => ringView.focus(m.biggest.id));
  }
};
window.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.key === "b" || e.key === "B") followBiggest();
});
var bakesEl = $("bakes");
async function renderBakes() {
  let rows;
  try {
    rows = await (await fetch("bakes.json", { cache: "no-store" })).json();
  } catch {
    return;
  }
  if (!Array.isArray(rows)) return;
  rows = rows.filter((r) => r.rules === RULES);
  if (!rows.length) return;
  bakesEl.style.display = "block";
  bakesEl.innerHTML = '<div class="stats" style="margin-bottom:2px">runs <span style="color:#6e7681">(tick \xB7 alive \xB7 biggest now \xB7 biggest ever \xB7 ticks a second)</span></div>' + rows.map((r) => `<a class="${r.path === BAKE ? "here" : ""}" href="?bake=${encodeURI(r.path)}" title="biggest ever at tick ${r.best.t}${r.rate ? ` \xB7 ${r.rate} ticks/s (${(1e3 / r.rate).toFixed(1)} ms a tick, checkpoints included)` : ""}"><span class="nm">${esc(r.name)}</span><span>${kfmt(r.t)}</span><span>${r.alive}</span><span>${r.biggest}</span><span class="big">${r.best.cells}</span><span class="${r.state === "live" ? "live" : ""}">${r.state === "live" ? `\u25CF ${r.rate ? `${Math.round(r.rate)}/s` : "live"}` : r.state}</span></a>`).join("");
}
void renderBakes();
setInterval(renderBakes, 3e4);
var explorer = {
  help: () => [
    "await explorer.ready                    resolves once evolved warriors are loaded",
    "explorer.warriors()                     names of bundled + evolved (evo:...) warriors",
    "explorer.share()                        the Copy link text: URL (warriors, seed, settings, &t=tick) + status",
    'explorer.load(["bomber","stalker"], 3)  new match from bundled names and a seed',
    "explorer.loadSource([text, ...], seed)  new match from warrior-file text",
    "explorer.step(n)                        advance n ticks, returns state()",
    "explorer.runUntilOver(maxTicks)         run to the end (or max), returns summary",
    "explorer.play() / pause() / setSpeed(0..7)",
    "explorer.state()                        tick, result, warriors (incl. stack, IP)",
    "explorer.ascii({glyphs})                board as text; explorer.body(id) a warrior's grid",
    "explorer.events(n)                      last n events",
    "explorer.screenshot()                   canvas as a PNG data URL (the Ring: the strip on top)",
    "Ring: explorer.ring()                   tick, season offset, alive by climate x altitude, plants, view",
    "Ring: explorer.look(x, y?, zoom?)       centre the view on board column x (wraps), row y; zoom px/cell",
    "Ring: explorer.follow(id) / pick(id)    follow (and pick) a body; explorer.hover(x, y) the tooltip text"
  ].join("\n"),
  warriors: () => Object.keys(SOURCES),
  source: (name) => SOURCES[name],
  load(names, seed) {
    const unknown = names.filter((n) => !(n in SOURCES));
    if (unknown.length) throw new Error(`unknown warrior(s): ${unknown.join(", ")} (try explorer.warriors(), or await explorer.ready)`);
    names.forEach((n, i) => {
      if (pickers[i]) pickers[i].value = n;
    });
    for (let i = names.length; i < pickers.length; i++) pickers[i].value = "";
    newMatch(names.map((n) => SOURCES[n]), seed);
    return this.state();
  },
  loadSource(sources, seed) {
    newMatch(sources, seed);
    return this.state();
  },
  step(n = 1) {
    for (let i = 0; i < n && !world.result.over; i++) world.tick();
    render();
    return this.state();
  },
  runUntilOver(maxTicks = Math.min(CONFIG.tickCap, 2e4)) {
    for (let i = 0; i < maxTicks && !world.result.over; i++) world.tick();
    render();
    return summarize(world);
  },
  share: () => shareText(),
  play() {
    setPlaying(true);
  },
  pause() {
    setPlaying(false);
  },
  setSpeed(s) {
    speedEl.value = String(s);
  },
  state: () => ({
    tick: world.t,
    seed: world.seed,
    result: world.result,
    status: statusLine(world),
    warriors: world.allWarriors().map((w) => ({
      id: w.id,
      name: w.name,
      alive: w.alive,
      cells: w.cellCount,
      maxSize: +w.maxSize.toFixed(2),
      speed: +w.speed.toFixed(2),
      ip: { x: w.ipX, y: w.ipY },
      dir: DIR_NAMES[w.dir],
      glyph: w.alive ? glyphOf(world.code[world.idx(w.ipX, w.ipY)]) : null,
      stack: w.stack.slice(-16),
      lastAct: w.lastAct,
      lastOk: w.lastOk,
      executed: w.executed,
      death: w.deathReason
    }))
  }),
  ascii: (opts = {}) => asciiMap(world, opts),
  body: (id) => asciiBody(world, id),
  events: (n = 30) => world.events.slice(-n).map((e) => `t${e.t} ${e.text}`),
  screenshot() {
    if (!(RING && ringView)) return canvas2.toDataURL("image/png");
    const strip = $("minimap"), out = document.createElement("canvas");
    out.width = canvas2.width;
    out.height = strip.height + 6 + canvas2.height;
    const g = out.getContext("2d");
    g.fillStyle = "#0b0d12";
    g.fillRect(0, 0, out.width, out.height);
    g.drawImage(strip, 0, 0);
    g.drawImage(canvas2, 0, strip.height + 6);
    return out.toDataURL("image/png");
  },
  ring: () => ringView?.stats() ?? null,
  look(x, y, zoom) {
    ringView?.look(x, y, zoom);
    return this.view;
  },
  follow(id) {
    ringView?.focus(id);
    return this.view;
  },
  pick(id) {
    if (ringView) {
      ringView.selected = id;
      render();
    }
    return this.view;
  },
  hover: (x, y) => ringView?.describe(x, y) ?? null,
  config: CONFIG,
  ready: Promise.resolve(),
  get world() {
    return world;
  },
  /** The Ring: the camera (cell coords of the view's top-left, x on the board; zoom px per cell) and who it follows. */
  get view() {
    return ringView ? { ...ringView.cam, follow: ringView.follow, selected: ringView.selected } : null;
  }
};
window.explorer = explorer;
fillPickers();
explorer.ready = loadEvolved().then(async () => {
  if (!await loadBake()) return;
  fillPickers();
  newMatch();
  render();
  requestAnimationFrame(frame);
  const t = params.has("t") ? Number(params.get("t")) || 0 : bake ? bake.marks[bake.marks.length - 1].t : 0;
  const pickBody = () => {
    const id = Number(params.get("pick"));
    if (params.has("pick") && ringView && world.warrior(id)?.alive) ringView.focus(id);
  };
  if (t) await seek(t, pickBody);
  else pickBody();
});
//# sourceMappingURL=main.js.map
