// site/bake/clipfile.ts
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
var varint = (out2, v) => {
  while (v >= 128) {
    out2.push(v & 127 | 128);
    v = Math.floor(v / 128);
  }
  out2.push(v);
};
function shifted(prev2, dx, dy, w, h) {
  const pred = new Uint32Array(w * h);
  if (prev2) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const pi = i + dx, pj = j + dy;
    if (pi >= 0 && pj >= 0 && pi < w && pj < h) pred[j * w + i] = prev2[pj * w + pi];
  }
  return pred;
}
function encodeFrame(out2, cur, prev2, dx, dy, w, h) {
  const pred = shifted(prev2, dx, dy, w, h), runs = [];
  let n2 = 0, last = 0;
  for (let p = 0; p < cur.length; ) {
    if (cur[p] === pred[p]) {
      p++;
      continue;
    }
    let q = p;
    while (q < cur.length && (cur[q] !== pred[q] || q + 1 < cur.length && cur[q + 1] !== pred[q + 1])) q++;
    varint(runs, p - last);
    varint(runs, q - p);
    for (let s = p; s < q; s++) varint(runs, cur[s]);
    n2++;
    last = q;
    p = q;
  }
  varint(out2, n2);
  for (const x of runs) out2.push(x);
}
function writeClip(path, head2, frames) {
  const hj = Buffer.from(JSON.stringify(head2)), len = Buffer.alloc(4);
  len.writeUInt32LE(hj.length);
  const gz2 = gzipSync(Buffer.concat([len, hj, Buffer.from(frames)]), { level: 9 });
  writeFileSync(path, gz2);
  return gz2.length;
}
function readClip(path) {
  const buf = gunzipSync(readFileSync(path)), hl = buf.readUInt32LE(0);
  const head2 = JSON.parse(buf.subarray(4, 4 + hl).toString()), n2 = head2.w * head2.h, cells2 = new Uint32Array(n2 * head2.frames);
  let p = 4 + hl;
  const vi = () => {
    let v = 0, m = 1, b;
    do {
      b = buf[p++];
      v += (b & 127) * m;
      m *= 128;
    } while (b & 128);
    return v;
  };
  for (let f = 0; f < head2.frames; f++) {
    const cur = cells2.subarray(f * n2, (f + 1) * n2);
    if (f) cur.set(shifted(cells2.subarray((f - 1) * n2, f * n2), head2.origin[f][0] - head2.origin[f - 1][0], head2.origin[f][1] - head2.origin[f - 1][1], head2.w, head2.h));
    let at = 0;
    for (let r = vi(); r > 0; r--) {
      at += vi();
      for (let k = vi(); k > 0; k--) cur[at++] = vi();
    }
  }
  return { head: head2, cells: cells2 };
}

// site/bake/recut.ts
var args = process.argv.slice(2);
var [src, dst] = args;
var opt = (k) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? void 0 : args[i + 1];
};
if (!src || !dst) {
  console.error("usage: site-recut in.bin out.bin [--crop x,y,w,h] [--keep K] [--from F] [--to F]");
  process.exit(1);
}
var { head, cells } = readClip(src);
var n = head.w * head.h;
var [cx, cy, cw, ch] = opt("crop") ? opt("crop").split(",").map(Number) : [0, 0, head.w, head.h];
var keep = Number(opt("keep") ?? 1);
var from = Number(opt("from") ?? 0);
var to = Number(opt("to") ?? head.frames - 1);
var fs = [];
for (let f = from; f <= to; f += keep) fs.push(f);
var ix = /* @__PURE__ */ new Map();
var bodies = [];
var out = [];
var prev = null;
var po = [];
var origin = [];
for (const f of fs) {
  const cur = new Uint32Array(cw * ch);
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    let v = cells[f * n + (cy + j) * head.w + cx + i];
    if (v >= 16) {
      const k = v - 16 >> 7;
      let k2 = ix.get(k);
      if (k2 === void 0) {
        k2 = bodies.length;
        ix.set(k, k2);
        bodies.push({ ...head.bodies[k] });
      }
      v = 16 + k2 * 128 + (v - 16 & 127);
    }
    cur[j * cw + i] = v;
  }
  const o = [head.origin[f][0] + cx, head.origin[f][1] + cy];
  encodeFrame(out, cur, prev, prev ? o[0] - po[0] : 0, prev ? o[1] - po[1] : 0, cw, ch);
  origin.push(o);
  prev = cur;
  po = o;
}
var mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.min(1, t)));
if (opt("colour") === "shell") for (const b of bodies) b.rgb = b.insulation > b.armor ? mix([140, 220, 255], [30, 80, 255], (b.insulation - 1) / 7) : b.armor > b.insulation ? mix([255, 210, 110], [255, 110, 40], (b.armor - 1) / 7) : [235, 235, 225];
var ys = origin.map((o) => o[1]);
var lo = Math.min(...ys);
var hi = Math.max(...ys) + ch;
var nh = { ...head, colour: opt("colour") ?? head.colour, t0: head.t0 + from * head.every, every: head.every * keep, frames: fs.length, w: cw, h: ch, origin, bodies, steps: head.steps.filter((s) => s.top < hi && s.top + s.h > lo) };
var gz = writeClip(dst, nh, out);
console.log(`${dst}: ${fs.length} frames ${cw}\xD7${ch}, ${bodies.length} bodies, ${(out.length / 1024).toFixed(0)} KB raw \u2192 ${(gz / 1024).toFixed(0)} KB gz`);
//# sourceMappingURL=site-recut.mjs.map
