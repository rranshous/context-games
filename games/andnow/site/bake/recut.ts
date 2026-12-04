// Recut a baked clip without the sim: crop it, keep every k-th frame, trim its ends. A clip that
// came out too big for a page is cheaper to cut down than to bake again (that's a load and a
// replay of a checkpoint, minutes and GBs).
//
//   node dist/site-recut.mjs in.bin out.bin [--crop x,y,w,h] [--keep K] [--from F] [--to F] [--colour shell]
//
// Crop is in the clip's own cells (0,0 its top-left). Bodies are renumbered to the ones left.
// --colour shell recolours bodies by protection alone (blue insulation, orange armour, deeper
// the more), for high steps where chemistry colours are all diet (pink and red).
import { encodeFrame, readClip, writeClip } from './clipfile';

const args = process.argv.slice(2), [src, dst] = args;
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args[i + 1]; };
if (!src || !dst) { console.error('usage: site-recut in.bin out.bin [--crop x,y,w,h] [--keep K] [--from F] [--to F]'); process.exit(1); }
const { head, cells } = readClip(src), n = head.w * head.h;
const [cx, cy, cw, ch] = opt('crop') ? opt('crop')!.split(',').map(Number) : [0, 0, head.w, head.h];
const keep = Number(opt('keep') ?? 1), from = Number(opt('from') ?? 0), to = Number(opt('to') ?? head.frames - 1);
const fs: number[] = [];
for (let f = from; f <= to; f += keep) fs.push(f);
const ix = new Map<number, number>(), bodies: any[] = [], out: number[] = [];
let prev: Uint32Array | null = null, po: number[] = [];
const origin: [number, number][] = [];
for (const f of fs) {
  const cur = new Uint32Array(cw * ch);
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    let v = cells[f * n + (cy + j) * head.w + cx + i];
    if (v >= 16) { // (renumber the body: kept ones only, in order of first sight)
      const k = (v - 16) >> 7;
      let k2 = ix.get(k);
      if (k2 === undefined) { k2 = bodies.length; ix.set(k, k2); bodies.push({ ...head.bodies[k] }); }
      v = 16 + k2 * 128 + ((v - 16) & 127);
    }
    cur[j * cw + i] = v;
  }
  const o = [head.origin[f][0] + cx, head.origin[f][1] + cy];
  encodeFrame(out, cur, prev, prev ? o[0] - po[0] : 0, prev ? o[1] - po[1] : 0, cw, ch);
  origin.push(o as [number, number]);
  prev = cur; po = o;
}
type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.min(1, t)));
if (opt('colour') === 'shell') for (const b of bodies) b.rgb = b.insulation > b.armor ? mix([140, 220, 255], [30, 80, 255], (b.insulation - 1) / 7)
  : b.armor > b.insulation ? mix([255, 210, 110], [255, 110, 40], (b.armor - 1) / 7) : [235, 235, 225];
const ys = origin.map((o) => o[1]), lo = Math.min(...ys), hi = Math.max(...ys) + ch;
const nh = { ...head, colour: opt('colour') ?? head.colour, t0: head.t0 + from * head.every, every: head.every * keep, frames: fs.length, w: cw, h: ch, origin, bodies, steps: head.steps.filter((s: any) => s.top < hi && s.top + s.h > lo) };
const gz = writeClip(dst, nh, out);
console.log(`${dst}: ${fs.length} frames ${cw}×${ch}, ${bodies.length} bodies, ${(out.length / 1024).toFixed(0)} KB raw → ${(gz / 1024).toFixed(0)} KB gz`);
