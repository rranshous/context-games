// The clip file (see clip.ts for the layout): coding frames, writing and reading whole clips.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';

export const varint = (out: number[], v: number) => { while (v >= 128) { out.push((v & 127) | 128); v = Math.floor(v / 128); } out.push(v); };

/** The last frame moved by (dx, dy) to this one's origin: what the player starts each frame from. */
export function shifted(prev: Uint32Array | null, dx: number, dy: number, w: number, h: number) {
  const pred = new Uint32Array(w * h);
  if (prev) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const pi = i + dx, pj = j + dy;
    if (pi >= 0 && pj >= 0 && pi < w && pj < h) pred[j * w + i] = prev[pj * w + pi];
  }
  return pred;
}

/** Append one frame: the runs of cells that differ from the last frame moved to this origin (none for the first). */
export function encodeFrame(out: number[], cur: Uint32Array, prev: Uint32Array | null, dx: number, dy: number, w: number, h: number) {
  const pred = shifted(prev, dx, dy, w, h), runs: number[] = [];
  let n = 0, last = 0;
  for (let p = 0; p < cur.length;) {
    if (cur[p] === pred[p]) { p++; continue; }
    let q = p;
    // (a lone matching cell inside a run costs less than starting a new run)
    while (q < cur.length && (cur[q] !== pred[q] || (q + 1 < cur.length && cur[q + 1] !== pred[q + 1]))) q++;
    varint(runs, p - last); varint(runs, q - p);
    for (let s = p; s < q; s++) varint(runs, cur[s]);
    n++; last = q; p = q;
  }
  varint(out, n);
  for (const x of runs) out.push(x);
}

/** Header length, header, frames; gzipped. Returns the gzipped size. */
export function writeClip(path: string, head: object, frames: number[]) {
  const hj = Buffer.from(JSON.stringify(head)), len = Buffer.alloc(4);
  len.writeUInt32LE(hj.length);
  const gz = gzipSync(Buffer.concat([len, hj, Buffer.from(frames)]), { level: 9 });
  writeFileSync(path, gz);
  return gz.length;
}

/** Every frame's cells, decoded (as the player does). */
export function readClip(path: string): { head: any; cells: Uint32Array } {
  const buf = gunzipSync(readFileSync(path)), hl = buf.readUInt32LE(0);
  const head = JSON.parse(buf.subarray(4, 4 + hl).toString()), n = head.w * head.h, cells = new Uint32Array(n * head.frames);
  let p = 4 + hl;
  const vi = () => { let v = 0, m = 1, b; do { b = buf[p++]; v += (b & 127) * m; m *= 128; } while (b & 128); return v; };
  for (let f = 0; f < head.frames; f++) {
    const cur = cells.subarray(f * n, (f + 1) * n);
    if (f) cur.set(shifted(cells.subarray((f - 1) * n, f * n), head.origin[f][0] - head.origin[f - 1][0], head.origin[f][1] - head.origin[f - 1][1], head.w, head.h));
    let at = 0;
    for (let r = vi(); r > 0; r--) { at += vi(); for (let k = vi(); k > 0; k--) cur[at++] = vi(); }
  }
  return { head, cells };
}
