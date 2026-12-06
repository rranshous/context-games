// The Ring's viewer: a camera over a world that wraps in x (drag to pan endlessly left or
// right, pinch or +/- to zoom, keys), the whole ring unrolled as an overview strip above it,
// and a side panel. The scenery is tinted by each cell's climate now (the seasons turn it)
// and paler the higher it is; bodies are the only saturated colour; plants show ripeness and
// how fertile their spot still is. Pixel art: one pixel per cell, scaled up crisp.
import { CLIMATES } from './sim/board';
import { climateOf, genomeOf } from './sim/dish';
import { codeRow, describeBody } from './sim/describe';
import { glyphOf } from './sim/glyphs';
import { CONFIG, DEBRIS, Warrior, World } from './sim/world';

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mod = (a: number, n: number) => { a %= n; return a < 0 ? a + n : a; };
const css = (c: number[]) => `rgb(${c.map((v) => v | 0).join(',')})`;

/** Closest: a cell's instruction is readable (glyphs show from GLYPH_ZOOM px per cell). */
const MAX_ZOOM = 24, GLYPH_ZOOM = 10;

export interface Camera { x: number; y: number; zoom: number } // top-left cell (x on the board, 0 … w), px per cell

/**
 * A body's colour, the only saturated colour on screen: meat-eaters red (brighter the harder
 * they bite), both diets magenta; grazers by protection: insulated blue → violet with more I,
 * armored orange → brown with more K, both equally cyan, neither near-white.
 */
export function bodyColor(world: World, id: number): RGB {
  const t = world.warrior(id).traits;
  if (!t) return [235, 235, 235];
  if (t.meat && !t.plants) return mix([225, 30, 40], [255, 90, 110], Math.min(1, (t.bite - 1) / 3));
  if (t.meat) return [230, 60, 210];
  if (t.insulation > t.armor) return mix([60, 150, 255], [150, 60, 255], Math.min(1, (t.insulation - 1) / 4));
  if (t.armor > t.insulation) return mix([255, 150, 30], [165, 85, 20], Math.min(1, (t.armor - 1) / 4));
  if (t.armor) return [40, 225, 225];
  return [242, 242, 232];
}

/** Each climate's ground colour, muted (Temperate, Frozen, Barren, Scorched); altitude pales it toward ALT. */
const CLIMATE_TINT: RGB[] = [[70, 100, 68], [150, 168, 192], [150, 128, 90], [124, 66, 48]];
const ALT: RGB = [190, 204, 222];
const ROCK: RGB = [50, 47, 45];
/** Write the scenery colour (climate tint at x′·3 = k, paled by p) into pixel data at p4. */
function skyInto(d: Uint8ClampedArray, p4: number, tint: Float32Array, k: number, p: number) {
  d[p4] = tint[k] + (ALT[0] - tint[k]) * p;
  d[p4 + 1] = tint[k + 1] + (ALT[1] - tint[k + 1]) * p;
  d[p4 + 2] = tint[k + 2] + (ALT[2] - tint[k + 2]) * p;
}

/** What doesn't change while a world lasts: colours by climate column and row, plant spots by cell. */
interface Tables {
  board: object;
  tint: Float32Array;  // by climate column x′: r, g, b at the ground (blended across the graded edges)
  pale: Float32Array;  // by row: how far toward ALT (altitude)
  spot: Map<number, number>; // cell → plant spot
}

export class RingView {
  cam: Camera;
  private pix = document.createElement('canvas');
  private pctx = this.pix.getContext('2d')!;
  private drag: { x: number; y: number; cx: number; cy: number } | null = null;
  /** A body the camera follows and outlines (dragging the view lets go of it). */
  follow: number | null = null;
  /** A body picked by tapping it: outlined cell by cell, everything else dimmed (no camera move). */
  selected: number | null = null;
  /** Draw each body cell's glyph when zoomed in close (the page's "glyphs" box). */
  glyphs = true;
  /** Darken each body's IP cell (the page's "show IPs" box). */
  ips = true;
  private tables: Tables | null = null;

  constructor(private canvas: HTMLCanvasElement, private strip: HTMLCanvasElement, private world: () => World, private redraw: () => void, cam?: Camera) {
    const w = world();
    this.cam = cam ?? { x: 0, y: 0, zoom: 3 };
    if (!cam) this.centerOn(w.board.starts[0].x + w.board.starts[0].w / 2, w.board.starts[0].y + w.board.starts[0].h / 2); else this.clamp();
    // Pointer events cover mouse and touch: one pointer drags, two pinch to zoom.
    canvas.style.touchAction = 'none';
    const pts = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; zoom: number; wx: number; wy: number } | null = null;
    let tap: { x: number; y: number } | null = null; // where a press began, until it moves enough to be a drag
    const spread = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) { this.drag = { x: e.clientX, y: e.clientY, cx: this.cam.x, cy: this.cam.y }; tap = { x: e.clientX, y: e.clientY }; }
      else if (pts.size === 2) {
        const r = canvas.getBoundingClientRect(), [a, b] = [...pts.values()];
        const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
        pinch = { d: spread(), zoom: this.cam.zoom, wx: this.cam.x + mx / this.cam.zoom, wy: this.cam.y + my / this.cam.zoom };
        this.drag = null;
        tap = null;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) {
        const r = canvas.getBoundingClientRect(), [a, b] = [...pts.values()];
        const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
        this.cam.zoom = Math.max(this.minZoom, Math.min(MAX_ZOOM, pinch.zoom * spread() / Math.max(1, pinch.d)));
        this.cam.x = pinch.wx - mx / this.cam.zoom; this.cam.y = pinch.wy - my / this.cam.zoom;
      } else if (this.drag) {
        if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 5) return; // (a tap's jitter isn't a drag)
        tap = null;
        this.follow = null;
        this.cam.x = this.drag.cx - (e.clientX - this.drag.x) / this.cam.zoom;
        this.cam.y = this.drag.cy - (e.clientY - this.drag.y) / this.cam.zoom;
      } else return;
      this.clamp(); this.redraw();
    });
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (tap && e.type === 'pointerup' && !pts.size) {
        const r = canvas.getBoundingClientRect();
        this.select(...this.cellAt(e.clientX - r.left, e.clientY - r.top));
      }
      tap = null;
      pinch = null;
      const rest = [...pts.values()][0];
      this.drag = rest ? { x: rest.x, y: rest.y, cx: this.cam.x, cy: this.cam.y } : null;
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    // Trackpad pinch arrives as a wheel event with ctrlKey set: zoom around the pointer, and
    // keep the browser from zooming the page. A plain wheel or two-finger scroll doesn't zoom
    // (it was too touchy); the +/- buttons and keys do.
    canvas.addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      this.zoomBy(Math.exp(-Math.max(-10, Math.min(10, dy)) * 0.01), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const s = 40 / this.cam.zoom * 4;
      const k = e.key.toLowerCase();
      if (k === 'arrowleft' || k === 'a') this.cam.x -= s;
      else if (k === 'arrowright' || k === 'd') this.cam.x += s;
      else if (k === 'arrowup' || k === 'w') this.cam.y -= s;
      else if (k === 'arrowdown' || k === 's') this.cam.y += s;
      else if (k === '+' || k === '=') { e.preventDefault(); this.zoomBy(1.25); return; }
      else if (k === '-') { e.preventDefault(); this.zoomBy(0.8); return; }
      else return;
      this.follow = null;
      e.preventDefault(); this.clamp(); this.redraw();
    });
    // The strip: tap or drag along it to put the view there.
    strip.style.touchAction = 'none';
    let scrubbing = false;
    const jump = (e: PointerEvent) => {
      const r = strip.getBoundingClientRect(), L = this.stripLayout();
      const px = (e.clientX - r.left) * (strip.width / r.width), py = (e.clientY - r.top) * (strip.height / r.height);
      const x = (px / strip.width) * this.world().w;
      const y = py >= L.top && py < L.top + L.h ? ((py - L.top) / L.h) * this.world().h : this.cam.y + this.viewH / 2;
      this.follow = null;
      this.centerOn(x, y); this.redraw();
    };
    strip.addEventListener('pointerdown', (e) => { strip.setPointerCapture(e.pointerId); scrubbing = true; jump(e); });
    strip.addEventListener('pointermove', (e) => { if (scrubbing) jump(e); });
    strip.addEventListener('pointerup', () => { scrubbing = false; });
    strip.addEventListener('pointercancel', () => { scrubbing = false; });
  }

  /** Farthest out: the whole ring once across the view. */
  get minZoom() { return Math.min(MAX_ZOOM, this.canvas.width / this.world().w); }

  /** Zoom by a factor around a point on the view (default its middle), so what's there stays put. */
  zoomBy(f: number, mx = this.canvas.width / 2, my = this.canvas.height / 2) {
    const wx = this.cam.x + mx / this.cam.zoom, wy = this.cam.y + my / this.cam.zoom;
    this.cam.zoom = Math.max(this.minZoom, Math.min(MAX_ZOOM, this.cam.zoom * f));
    this.cam.x = wx - mx / this.cam.zoom; this.cam.y = wy - my / this.cam.zoom;
    this.clamp(); this.redraw();
  }

  /** Viewport size in cells. */
  get viewW() { return this.canvas.width / this.cam.zoom; }
  get viewH() { return this.canvas.height / this.cam.zoom; }

  /** Put the camera at board column x (any: it wraps), row y, and optionally a zoom. */
  look(x: number, y?: number, zoom?: number) {
    if (zoom) this.cam.zoom = Math.max(this.minZoom, Math.min(MAX_ZOOM, zoom));
    this.follow = null;
    this.centerOn(x, y ?? this.cam.y + this.viewH / 2);
    this.redraw();
  }

  /** Follow a body: zoom so it fits comfortably, centre on it, outline it. */
  focus(id: number) {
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
  private boxOf(id: number) {
    const world = this.world(), cells = world.cellsOf(id);
    if (!cells.length) return null;
    const xr = cells[0] % world.w;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, sx = 0, sy = 0;
    for (const c of cells) {
      const x = xr + world.dxw(c % world.w, xr), y = (c / world.w) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      sx += x; sy += y;
    }
    return { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, mx: sx / cells.length + 0.5, my: sy / cells.length + 0.5 };
  }

  /** Keep a followed body in view; let go once it's dead. */
  private track() {
    if (this.follow === null) return;
    const wr = this.world().warrior(this.follow);
    if (!wr?.alive) { this.follow = null; return; }
    // The body's middle, not its IP (which runs all over it). A body's middle wobbles as it
    // grows and loses cells at its ends, so the camera only picks a new spot once the middle
    // has wandered a way off (hysteresis), then glides there (the short way round) and stops on a whole pixel.
    const W = this.world().w, box = this.boxOf(this.follow);
    if (!box) return;
    const short = (d: number) => mod(d + W / 2, W) - W / 2;
    const slack = Math.max(3, Math.min(this.viewW, this.viewH) * 0.12);
    if (this.snap || !this.goal || Math.abs(short(box.mx - this.goal.x)) > slack || Math.abs(box.my - this.goal.y) > slack) this.goal = { x: mod(box.mx, W), y: box.my };
    const z = this.cam.zoom, dx = short(this.goal.x - this.viewW / 2 - this.cam.x), dy = this.goal.y - this.viewH / 2 - this.cam.y;
    const now = performance.now(), k = this.snap ? 1 : 1 - Math.exp(-(now - this.lastTrack) / 250);
    this.snap = false;
    this.lastTrack = now;
    // (each step at least a pixel, so whole-pixel rounding can't stall it short of the goal)
    const step = (d: number) => { const m = d * k; return Math.abs(m * z) >= 1 ? m : Math.sign(d) * Math.min(Math.abs(d), 1 / z); };
    const cx = this.cam.x, cy = this.cam.y;
    this.cam.x = Math.round((cx + step(dx)) * z) / z; // (whole screen pixels: no shimmer)
    this.cam.y = Math.round((cy + step(dy)) * z) / z;
    this.clamp();
    this.gliding = this.cam.x !== cx || this.cam.y !== cy;
  }
  private snap = false; // (the first look at a newly followed body jumps there)
  private lastTrack = 0;
  private goal: { x: number; y: number } | null = null;
  /** The camera is still easing toward a followed body: worth another frame even when paused. */
  gliding = false;

  /** Tap: pick the body at (or within a cell of) this cell; tapping nothing, or it again, lets go. */
  select(x: number, y: number) {
    const world = this.world();
    let id: number | null = null;
    for (let d = 0; d <= 1 && id === null; d++) for (let dy = -d; dy <= d && id === null; dy++) for (let dx = -d; dx <= d; dx++) {
      if (y + dy < 0 || y + dy >= world.h) continue;
      const o = world.ownerOf(world.idx(x + dx, y + dy));
      if (o >= 0 && world.warrior(o)?.alive) { id = o; break; }
    }
    this.selected = id === this.selected ? null : id;
    this.redraw();
  }

  /** Screen x (in cells from the view's left edge) of board column x: whichever copy of it is nearest the view. */
  private sx(x: number) { const W = this.world().w, pad = (W - this.viewW) / 2; return mod(x - this.cam.x + pad, W) - pad; }

  /**
   * The picked body: dim everything else and trace its true edge (the sides of its cells
   * that don't touch another of its cells), so a body pressed against another stands apart.
   */
  private renderSelected() {
    if (this.selected !== null && !this.world().warrior(this.selected)?.alive) this.selected = null;
    if (this.selected === null) return;
    const world = this.world(), id = this.selected, cells = world.cellsOf(id), z = this.cam.zoom, W = world.w;
    if (!cells.length) return;
    const ctx = this.canvas.getContext('2d')!, Y = (y: number) => Math.round((y - this.cam.y) * z);
    const shade = new Path2D(), edge = new Path2D();
    shade.rect(0, 0, this.canvas.width, this.canvas.height);
    const mine = (x: number, y: number) => y >= 0 && y < world.h && world.ownerOf(world.idx(x, y)) === id;
    for (const c of cells) {
      const x = c % W, y = (c / W) | 0, s = this.sx(x), x0 = Math.round(s * z), x1 = Math.round((s + 1) * z), y0 = Y(y), y1 = Y(y + 1);
      shade.rect(x0, y0, x1 - x0, y1 - y0);
      if (!mine(x, y - 1)) { edge.moveTo(x0, y0); edge.lineTo(x1, y0); }
      if (!mine(x, y + 1)) { edge.moveTo(x0, y1); edge.lineTo(x1, y1); }
      if (!mine(x - 1, y)) { edge.moveTo(x0, y0); edge.lineTo(x0, y1); }
      if (!mine(x + 1, y)) { edge.moveTo(x1, y0); edge.lineTo(x1, y1); }
    }
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fill(shade, 'evenodd');
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = z >= 4 ? 2 : 1;
    ctx.stroke(edge);
    ctx.restore();
  }

  /** The followed body's outline. */
  private renderMark() {
    this.renderSelected();
    if (this.follow === null) return;
    const box = this.boxOf(this.follow);
    if (!box) return;
    const z = this.cam.zoom, x0 = this.sx(box.x0) * z, y0 = (box.y0 - this.cam.y) * z;
    const ctx = this.canvas.getContext('2d')!, pad = 4;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x0 - pad, y0 - pad, box.w * z + 2 * pad, box.h * z + 2 * pad);
    ctx.restore();
  }

  centerOn(x: number, y: number) { this.cam.x = x - this.viewW / 2; this.cam.y = y - this.viewH / 2; this.clamp(); }

  /** x wraps (kept on 0 … w); y stays on the world (a view taller than it is centred). */
  private clamp() {
    const w = this.world();
    if (this.cam.zoom < this.minZoom) this.cam.zoom = this.minZoom;
    this.cam.x = mod(this.cam.x, w.w);
    this.cam.y = this.viewH >= w.h ? (w.h - this.viewH) / 2 : Math.max(0, Math.min(w.h - this.viewH, this.cam.y));
  }

  /** Board cell under a canvas pixel (x on the board). */
  cellAt(px: number, py: number): [number, number] { return [mod(Math.floor(this.cam.x + px / this.cam.zoom), this.world().w), Math.floor(this.cam.y + py / this.cam.zoom)]; }

  // ---------- colours ----------

  private tab(): Tables {
    const world = this.world();
    if (this.tables?.board === world.board) return this.tables;
    const R = world.board.ring!, W = world.w, H = world.h, L = Math.max(1, CONFIG.levels - 1);
    // Climate column x′ → ground colour: each climate weighted by how much of it is there (the
    // need levels across the graded edges show as steps; Barren's weight is smooth).
    const tint = new Float32Array(W * 3);
    for (let k = 0; k < W; k++) {
      const c = R.cold[k] / Math.max(1, CONFIG.cold), h = R.heat[k] / Math.max(1, CONFIG.heat), f = R.barren[k];
      const wt = [Math.max(0, 1 - c - h - f), c, f, h], s = wt.reduce((a, b) => a + b, 0) || 1;
      for (let j = 0; j < 3; j++) tint[k * 3 + j] = wt.reduce((a, v, q) => a + v * CLIMATE_TINT[q][j], 0) / s;
    }
    // Row → paleness: a step per altitude level (each adds an insulation need), plus a little within it.
    const pale = new Float32Array(H);
    for (let y = 0; y < H; y++) pale[y] = 0.55 * (R.alt[y] / L) + 0.1 * (1 - y / H);
    const spot = new Map<number, number>();
    world.board.spawns.forEach((s, k) => spot.set(s.y * W + s.x, k));
    this.tables = { board: world.board, tint, pale, spot };
    return this.tables;
  }

  /** The scenery colour at board column x (under today's climate), row y. */
  private sky(x: number, y: number): RGB {
    const t = this.tab(), k = this.world().climateCol(x) * 3, p = t.pale[y];
    return [t.tint[k] + (ALT[0] - t.tint[k]) * p, t.tint[k + 1] + (ALT[1] - t.tint[k + 1]) * p, t.tint[k + 2] + (ALT[2] - t.tint[k + 2]) * p];
  }
  private rock(x: number, y: number, sky: RGB): RGB {
    const n = ((Math.imul(x * 73856093 ^ y * 19349663, 2654435761) >>> 0) % 100) / 100;
    return mix(mix(ROCK, [36, 34, 33], n), sky, 0.18);
  }
  /** A plant: green when fresh, ripening to gold, fading into the scenery as its spot wears out. */
  private plant(c: number, sky: RGB): RGB {
    const world = this.world(), r = Math.min(1, (world.ripe.get(c) - 1) / Math.max(1, CONFIG.foodRipeMax - 1));
    const col: RGB = r < 0.5 ? mix([85, 165, 80], [145, 215, 110], r * 2) : mix([145, 215, 110], [220, 200, 115], (r - 0.5) * 2); // (softer than any body)
    const k = this.tab().spot.get(c);
    return k === undefined ? col : mix(sky, col, 0.3 + 0.7 * world.fertility(k));
  }

  // ---------- drawing ----------

  /**
   * Zoomed out below 1 px per cell: one sample per screen pixel for the scenery (rock, sky,
   * plants), then every body drawn on top as a dot at its IP, so none vanish.
   */
  private renderFar() {
    const world = this.world(), b = world.board, z = this.cam.zoom, Wd = world.w;
    const W = this.canvas.width, H = this.canvas.height;
    const ctx = this.canvas.getContext('2d')!;
    const img = ctx.createImageData(W, H), d = img.data;
    const xs = new Int32Array(W);
    const t = this.tab(), ks = new Int32Array(W);
    for (let px = 0; px < W; px++) { xs[px] = mod(Math.floor(this.cam.x + px / z), Wd); ks[px] = world.climateCol(xs[px]) * 3; }
    for (let py = 0; py < H; py++) {
      const y = Math.floor(this.cam.y + py / z);
      if (y < 0 || y >= world.h) { for (let px = 0; px < W; px++) d[(py * W + px) * 4 + 3] = 255; continue; }
      const pl = t.pale[y];
      for (let px = 0; px < W; px++) {
        const p = (py * W + px) * 4, x = xs[px], c = y * Wd + x;
        skyInto(d, p, t.tint, ks[px], pl);
        d[p + 3] = 255;
        if (b.terrain[c] !== 0 || world.resource[c]) {
          const sky: RGB = [d[p], d[p + 1], d[p + 2]], col = b.terrain[c] !== 0 ? this.rock(x, y, sky) : this.plant(c, sky);
          d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2];
        }
      }
    }
    const dot = Math.max(2, Math.round(z * 4));
    for (const wr of world.living()) {
      const px = Math.floor(this.sx(wr.ipX) * z), py = Math.floor((wr.ipY - this.cam.y) * z);
      if (px < 0 || py < 0 || px >= W || py >= H) continue;
      const col = bodyColor(world, wr.id);
      for (let dy = 0; dy < dot && py + dy < H; dy++) for (let dx = 0; dx < dot && px + dx < W; dx++) {
        const p = ((py + dy) * W + px + dx) * 4;
        d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2];
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  render() {
    this.track();
    if (this.cam.zoom < 1) { this.renderFar(); this.renderOverlays(); return; }
    const world = this.world(), b = world.board, Wd = world.w;
    const vw = Math.ceil(this.viewW) + 1, vh = Math.ceil(this.viewH) + 1, x0 = Math.floor(this.cam.x), y0 = Math.floor(this.cam.y);
    if (this.pix.width !== vw || this.pix.height !== vh) { this.pix.width = vw; this.pix.height = vh; }
    const img = this.pctx.createImageData(vw, vh), d = img.data;
    const colors = new Map<number, RGB>(), t = this.tab(), ks = new Int32Array(vw), xs = new Int32Array(vw);
    for (let i = 0; i < vw; i++) { xs[i] = mod(x0 + i, Wd); ks[i] = world.climateCol(xs[i]) * 3; } // (across the seam: the ring carries on)
    for (let j = 0; j < vh; j++) {
      const y = y0 + j;
      if (y < 0 || y >= world.h) continue;
      const pl = t.pale[y];
      for (let i = 0; i < vw; i++) {
        const x = xs[i], c = y * Wd + x, o = world.ownerOf(c), p = (j * vw + i) * 4;
        d[p + 3] = 255;
        if (o >= 0) {
          let cc = colors.get(o);
          if (!cc) { cc = bodyColor(world, o); colors.set(o, cc); }
          const wo = world.warrior(o), col = this.ips && c === wo.ipY * Wd + wo.ipX ? mix(cc, [0, 0, 0], 0.45) : cc;
          d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2];
          continue;
        }
        skyInto(d, p, t.tint, ks[i], pl);
        if (b.terrain[c] === 0 && o !== DEBRIS && !world.resource[c]) continue;
        const sky: RGB = [d[p], d[p + 1], d[p + 2]];
        const col = b.terrain[c] !== 0 ? this.rock(x, y, sky) : o === DEBRIS ? mix(sky, [175, 165, 155], 0.45) : this.plant(c, sky);
        d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2];
      }
    }
    this.pctx.putImageData(img, 0, 0);
    const ctx = this.canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const z = this.cam.zoom;
    ctx.drawImage(this.pix, (x0 - this.cam.x) * z, (y0 - this.cam.y) * z, vw * z, vh * z);
    if (this.glyphs && z >= GLYPH_ZOOM) this.renderGlyphs(x0, y0, vw, vh, colors);
    this.renderOverlays();
  }

  private renderOverlays() {
    this.renderMark();
    this.renderLabels();
    this.renderStrip();
  }

  /** Each body cell's instruction, in a dark shade of the body's colour. */
  private renderGlyphs(x0: number, y0: number, vw: number, vh: number, colors: Map<number, RGB>) {
    const world = this.world(), z = this.cam.zoom, ctx = this.canvas.getContext('2d')!;
    ctx.font = `bold ${Math.round(z * 0.8)}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let j = 0; j < vh; j++) {
      const y = y0 + j;
      if (y < 0 || y >= world.h) continue;
      for (let i = 0; i < vw; i++) {
        const c = y * world.w + mod(x0 + i, world.w), o = world.ownerOf(c);
        if (o < 0) continue;
        const k = mix(colors.get(o) ?? [230, 230, 230], [0, 0, 0], 0.7);
        ctx.fillStyle = css(k);
        ctx.fillText(glyphOf(world.code[c]), (x0 + i + 0.5 - this.cam.x) * z, (y + 0.55 - this.cam.y) * z);
      }
    }
    ctx.textAlign = 'left';
  }

  /** What each climate needs at the ground, in words. */
  private needText(k: number) {
    const R = this.world().board.ring!, n: string[] = [];
    if (R.cold[k]) n.push(`${R.cold[k]} I`);
    if (R.heat[k]) n.push(`${R.heat[k]} K`);
    return n.length ? `needs ${n.join(' + ')}` : R.barren[k] > 0.5 ? 'few plants' : 'needs nothing';
  }

  /** Altitude lines (each labelled with the level above it and what it adds), and each climate's name over its middle. */
  private renderLabels() {
    const world = this.world(), R = world.board.ring!, z = this.cam.zoom, ctx = this.canvas.getContext('2d')!;
    ctx.font = '11px ui-monospace, Menlo, monospace';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    for (let y = 1; y < world.h; y++) {
      if (R.alt[y] === R.alt[y - 1]) continue;
      const sy = (y - this.cam.y) * z;
      if (sy < 12 || sy > this.canvas.height + 12) continue;
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(0, sy, this.canvas.width, 1);
      const t = `▲ level ${R.alt[y - 1]} · +${R.alt[y - 1]} insulation`, tw = ctx.measureText(t).width, x = this.canvas.width - tw - 14;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(x - 3, sy - 13, tw + 6, 13);
      ctx.fillStyle = '#dbeeff';
      ctx.fillText(t, x, sy - 1);
    }
    // Climate names over the middle of each (where it is now: the seasons move them).
    const W = world.w, Q = W / 4, off = world.seasonOffset();
    ctx.font = 'bold 12px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let named = false;
    const ty = Math.max(4, Math.round(-this.cam.y * z) + 4); // (on the world's top edge when there's black above it)
    for (let q = 0; q < 4; q++) {
      const s = this.sx(mod(q * Q + Q / 2 + off, W)) * z;
      if (s < 40 || s > this.canvas.width - 40) continue;
      named = true;
      const t = `${CLIMATES[q]} · ${this.needText(q * Q + Q / 2)}`, tw = ctx.measureText(t).width;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(s - tw / 2 - 5, ty, tw + 10, 17);
      ctx.fillStyle = css(mix(CLIMATE_TINT[q], [255, 255, 255], 0.55));
      ctx.fillText(t, s, ty + 2);
    }
    // Close in, no middle on screen: say where the view's middle is.
    if (!named) {
      const xm = mod(Math.floor(this.cam.x + this.viewW / 2), W), k = world.climateCol(xm), name = climateOf(world, xm);
      const edge = (R.cold[k] && R.cold[k] < CONFIG.cold) || (R.heat[k] && R.heat[k] < CONFIG.heat) || (R.barren[k] > 0 && R.barren[k] < 1) || (!R.cold[k] && !R.heat[k] && R.barren[k] === 0 && this.nearEdge(k));
      const t = `${name}${edge ? ' (edge)' : ''} · ${this.needText(k)}`, tw = ctx.measureText(t).width, s = this.canvas.width / 2;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(s - tw / 2 - 5, ty, tw + 10, 17);
      ctx.fillStyle = css(mix(CLIMATE_TINT[CLIMATES.indexOf(name as typeof CLIMATES[number])], [255, 255, 255], 0.55));
      ctx.fillText(t, s, ty + 2);
    }
    ctx.textAlign = 'left';
  }
  /** Within half an edge of a climate border (Temperate's side of one: it needs nothing yet). */
  private nearEdge(k: number) {
    const W = this.world().w, Q = W / 4, e = this.world().board.ring!.edge / 2, r = mod(k, Q);
    return r < e || Q - r < e;
  }

  // ---------- the overview strip: the whole ring, unrolled ----------

  /** The strip's rows: climate band, the world squashed, then population density. */
  private stripLayout() { const H = this.strip.height; return { band: 16, top: 16, h: H - 16 - 18, dens: H - 18 }; }
  private stripBg: { key: string; img: ImageData; board: object } | null = null;

  private renderStrip() {
    const world = this.world(), m = this.strip, ctx = m.getContext('2d')!, W = m.width, H = m.height, L = this.stripLayout();
    const Wd = world.w, off = world.seasonOffset(), t = this.tab();
    // The scenery (redrawn when the climates turn a column, or the strip changes size).
    const key = `${off}|${W}|${H}`;
    if (this.stripBg?.key !== key || this.stripBg.board !== world.board) {
      const img = ctx.createImageData(W, H), d = img.data, b = world.board;
      for (let px = 0; px < W; px++) {
        const x0 = Math.floor((px / W) * Wd), x1 = Math.max(x0 + 1, Math.floor(((px + 1) / W) * Wd));
        const k = world.climateCol(x0) * 3, band: RGB = [t.tint[k], t.tint[k + 1], t.tint[k + 2]];
        for (let py = 0; py < H; py++) {
          let col: RGB;
          if (py < L.band) col = mix(band, [255, 255, 255], 0.12);
          else if (py < L.dens) {
            const ya = Math.floor(((py - L.top) / L.h) * world.h), yb = Math.max(ya + 1, Math.floor(((py - L.top + 1) / L.h) * world.h));
            // (rock if most of the block is rock: ledges stay visible squashed)
            let rock = 0, n = 0;
            for (let y = ya; y < yb; y += 2) for (let x = x0; x < x1; x++) { n++; if (b.terrain[y * Wd + x]) rock++; }
            const sky = this.sky(x0, ya);
            col = rock * 2 > n ? this.rock(x0, ya, sky) : sky;
            col = mix(col, [0, 0, 0], 0.25);
          } else col = [14, 17, 23];
          const p = (py * W + px) * 4;
          d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = 255;
        }
      }
      this.stripBg = { key, img, board: world.board };
    }
    ctx.putImageData(this.stripBg.img, 0, 0);
    // Climate names over each quarter's middle.
    ctx.font = '10px ui-monospace, Menlo, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    for (let q = 0; q < 4; q++) {
      const px = (mod(q * Wd / 4 + Wd / 8 + off, Wd) / Wd) * W;
      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      ctx.fillText(W < 500 ? CLIMATES[q].slice(0, 4) : CLIMATES[q], px, L.band / 2 + 1);
    }
    // Bodies at their IPs, and how many per stretch of the ring.
    const bins = new Float32Array(Math.ceil(W / 3));
    for (const wr of world.living()) {
      const px = (wr.ipX / Wd) * W;
      bins[Math.min(bins.length - 1, Math.floor(px / 3))]++;
      ctx.fillStyle = css(bodyColor(world, wr.id));
      ctx.fillRect(Math.floor(px), L.top + Math.floor((wr.ipY / world.h) * L.h), 2, 2);
    }
    const max = Math.max(1, ...bins), dh = H - L.dens - 2;
    ctx.fillStyle = '#8b949e';
    bins.forEach((n, k) => { if (n) { const bh = Math.max(1, Math.round(Math.sqrt(n / max) * dh)); ctx.fillRect(k * 3, H - bh, 3, bh); } });
    // The season: where climate column 0 (Scorched's edge into Temperate) has turned to.
    const sx = (off / Wd) * W;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(sx - 5, 0); ctx.lineTo(sx + 5, 0); ctx.lineTo(sx, 7); ctx.fill();
    ctx.fillRect(Math.round(sx), 0, 1, L.band);
    ctx.textAlign = sx > W - 120 ? 'right' : 'left';
    ctx.textBaseline = 'top';
    ctx.font = '10px ui-monospace, Menlo, monospace';
    const label = `turned ${off}`, lx = sx + (ctx.textAlign === 'right' ? -7 : 7), lw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(ctx.textAlign === 'right' ? lx - lw - 2 : lx - 2, L.dens + 1, lw + 4, 12);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, lx, L.dens + 2);
    ctx.textAlign = 'left';
    // The view's box (two pieces when it spans the seam).
    const bx = (this.cam.x / Wd) * W, bw = Math.max(2, (this.viewW / Wd) * W);
    const by = L.top + Math.max(0, this.cam.y / world.h) * L.h, bh = Math.max(2, (Math.min(world.h, this.viewH) / world.h) * L.h);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(bx) + 0.5, Math.round(by) + 0.5, bw, bh);
    if (bx + bw > W) ctx.strokeRect(Math.round(bx - W) + 0.5, Math.round(by) + 0.5, bw, bh);
  }

  // ---------- reading ----------

  /** Hover text for board cell (x, y): the body or plant there, then the place: climate, altitude, needs. */
  describe(x: number, y: number): string {
    const world = this.world(), R = world.board.ring!, i = world.idx(x, y), o = world.ownerOf(i), lines: string[] = [];
    if (o >= 0) {
      const wr = world.warrior(o), t = wr.traits, g = glyphOf(world.code[i]);
      lines.push(`${wr.name}  '${g}'`);
      if (t) lines.push(`armor ${t.armor} · insulation ${t.insulation} · bite ${t.bite} · pace ${t.pace.toFixed(2)} · eats ${t.plants && t.meat ? 'both' : t.meat ? 'meat' : t.plants ? 'plants' : 'nothing'}`);
      lines.push(`${wr.cellCount} cells, max ${Math.floor(wr.maxSize)} · ${genomeOf(world, o, ' / ')}`);
    } else if (o === DEBRIS) lines.push(`dead cell '${glyphOf(world.code[i])}' (meat ×${(world.richness(i)).toLocaleString()})`);
    const k = this.tab().spot.get(i);
    if (world.resource[i]) lines.push(`plant: ${(world.richness(i) * world.ripe.get(i)).toLocaleString(undefined, { maximumFractionDigits: 0 })} food (ripeness ${world.ripe.get(i).toFixed(1)})`);
    if (k !== undefined) {
      const f = world.fertility(k), b = R.barren[world.climateCol(x)], grows = !b || R.rank[k] < 1 - (1 - CONFIG.barrenSpots) * b;
      lines.push(`plant spot: fertility ${f.toFixed(2)}${grows ? `, regrows in ~${Math.round(CONFIG.spawnInterval / f)} ticks once empty` : ', dormant (Barren)'}`);
    }
    const nI = world.needI(i), nK = world.needK(i);
    lines.push(`${climateOf(world, x)}, altitude ${R.alt[y]} · needs ${nI} insulation, ${nK} armor · food ×${(10 ** (nI + nK)).toLocaleString()}${world.board.terrain[i] ? ' · rock' : ''}`);
    return lines.join('\n');
  }

  /** Species notes from the watch rounds (the bake's species.json, by code row), once fetched. */
  cards: Record<string, SpeciesCard> | null = null;

  /** The picked body, in words: its loop, what each step does, the gist, and its kind (code row) now and in the last watch. */
  private bodyCard(esc: (s: string) => string, living: Warrior[]): string {
    if (this.selected === null) return '';
    const world = this.world(), story = describeBody(world, this.selected);
    if (!story) return '';
    const R = world.board.ring!, by = new Map<string, number>(), lv = new Array(CONFIG.levels).fill(0);
    let n = 0;
    for (const w of living) if (codeRow(world, w.id) === story.row) { n++; const c = climateOf(world, w.ipX); by.set(c, (by.get(c) ?? 0) + 1); lv[R.alt[w.ipY]]++; }
    const card = this.cards?.[story.row];
    const kind = `${n.toLocaleString()} alive now (${(100 * n / Math.max(1, living.length)).toFixed(1)}%): ${CLIMATES.filter((c) => by.get(c)).map((c) => `${c} ${by.get(c)}`).join(', ')} · levels ${lv.map((k, l) => (k ? `${l}: ${k}` : '')).filter(Boolean).join(', ')}`;
    // The watch's own description of the kind leads, when it has written one.
    const about = card?.note ? `<div class="name"><code>${esc(story.row)}</code> <span class="stats" style="font-weight:normal">what this kind does, from the watch at tick ${card.t.toLocaleString()}</span></div>
      <div style="font-size:13px;line-height:1.45;margin:2px 0 8px;white-space:pre-line">${esc(card.note)}</div>` : '';
    return `<div class="about" style="border:1px solid #30363d;border-radius:6px;padding:6px 8px;margin-bottom:8px">
      ${about}<div class="name">how it works <span class="stats" style="font-weight:normal">${esc(world.warrior(this.selected).name)}</span></div>
      <div class="stats">its loop, running ${story.heading}: <code>${esc(story.loop)}</code>${story.fat ? ` <span style="color:#6e7681">(plus ${story.fat} fat cells, a tick each)</span>` : ''}</div>
      <ol style="margin:4px 0 4px 18px;padding:0;font-size:12px;line-height:1.35">${story.steps.map((s) => `<li>${s.replace(/<b>(.*?)<\/b>/, (_, g) => `<code>${esc(g)}</code>`)}</li>`).join('')}</ol>
      <div class="stats">${story.gist.map(esc).join(' · ')}</div>
      <div class="stats" style="color:#6e7681">off the loop: ${esc(story.idle || 'nothing')}</div>
      <div class="name" style="margin-top:6px">its kind <span class="stats" style="font-weight:normal">code row <code>${esc(story.row)}</code></span></div>
      <div class="stats">${esc(kind)}</div>
      ${card ? speciesHtml(card, esc) : `<div class="stats" style="color:#6e7681">${this.cards ? 'not in the last watch round (too rare, or new since)' : 'no watch notes for this run'}</div>`}
    </div>`;
  }

  /** Living bodies by climate (under their IP, now) and altitude level, plus the plants. */
  stats() {
    const world = this.world(), R = world.board.ring!, L = CONFIG.levels;
    const grid = CLIMATES.map(() => new Array(L).fill(0) as number[]);
    for (const w of world.living()) grid[CLIMATES.indexOf(climateOf(world, w.ipX) as typeof CLIMATES[number])][R.alt[w.ipY]]++;
    let standing = 0, fert = 0;
    const sp = world.board.spawns;
    for (let k = 0; k < sp.length; k++) { fert += world.fertility(k); if (world.resource[sp[k].y * world.w + sp[k].x]) standing++; }
    return {
      tick: world.t, alive: world.living().length, offset: world.seasonOffset(), width: world.w,
      byClimate: Object.fromEntries(CLIMATES.map((c, q) => [c, grid[q]])) as Record<string, number[]>,
      plants: { spots: sp.length, standing, fertility: sp.length ? +(fert / sp.length).toFixed(3) : 0 },
      view: { x: Math.round(this.cam.x), y: Math.round(this.cam.y), zoom: +this.cam.zoom.toFixed(3), w: Math.round(this.viewW), h: Math.round(this.viewH) },
    };
  }

  private panelTimer: ReturnType<typeof setTimeout> | 0 = 0;
  private panelCache: { html: string; at: number; t: number; cost: number; world: World; sel: number | null } | null = null;

  /** Side panel: who lives where (climate × altitude), the season, plants, chemistry, body plans per climate, deaths. */
  panel(esc: (s: string) => string): string {
    const world = this.world(), now = performance.now(), pc = this.panelCache;
    // (It reads every body's genome: at most a couple of times a second, less when that's slow.)
    if (pc && pc.world === world && pc.t === world.t && pc.sel === this.selected) return pc.html;
    const wait = pc && pc.world === world && pc.sel === this.selected ? Math.max(500, pc.cost * 20) - (now - pc.at) : 0;
    if (pc && wait > 0) {
      // (Too soon: show the last one, and come back once it's time, in case nothing else redraws by then.)
      if (!this.panelTimer) this.panelTimer = setTimeout(() => { this.panelTimer = 0; this.redraw(); }, wait);
      return pc.html;
    }
    const start = performance.now();
    const R = world.board.ring!, living = world.living(), s = this.stats(), Lv = CONFIG.levels;
    const arm = new Map<number, number>(), ins = new Map<number, number>();
    let plants = 0, meat = 0, both = 0, none = 0, paceSum = 0;
    const plans = CLIMATES.map(() => new Map<string, { n: number; id: number }>());
    for (const w of living) {
      const t = w.traits;
      if (t) {
        arm.set(t.armor, (arm.get(t.armor) ?? 0) + 1);
        ins.set(t.insulation, (ins.get(t.insulation) ?? 0) + 1);
        if (t.plants && t.meat) both++; else if (t.meat) meat++; else if (t.plants) plants++; else none++;
        paceSum += t.pace;
      }
      const m = plans[CLIMATES.indexOf(climateOf(world, w.ipX) as typeof CLIMATES[number])], g = genomeOf(world, w.id, ' / ');
      const c = m.get(g) ?? { n: 0, id: w.id };
      c.n++;
      m.set(g, c);
    }
    // The grid: rows are altitude levels (top level first), columns climates; each cell shaded by its count.
    const max = Math.max(1, ...CLIMATES.flatMap((c) => s.byClimate[c]));
    const tints = CLIMATES.map((_, q) => CLIMATE_TINT[q]);
    const td = 'style="padding:1px 4px;text-align:right"';
    let grid = `<table style="border-collapse:collapse;margin-top:2px;font-size:12px"><tr><th></th>${CLIMATES.map((c, q) => `<th style="padding:1px 4px;color:${css(mix(tints[q], [255, 255, 255], 0.5))};font-weight:normal">${c.slice(0, 4)}</th>`).join('')}<th style="padding:1px 4px;color:#6e7681;font-weight:normal">all</th></tr>`;
    for (let l = Lv - 1; l >= 0; l--) {
      const row = CLIMATES.map((c) => s.byClimate[c][l]);
      grid += `<tr><td style="color:#6e7681;padding:1px 4px">lv ${l}</td>${row.map((n, q) => {
        const bg = mix([13, 17, 23], mix(tints[q], ALT, 0.55 * l / Math.max(1, Lv - 1)), n ? 0.25 + 0.75 * Math.sqrt(n / max) : 0.08);
        return `<td ${td.slice(0, -1)};background:${css(bg)};color:${n ? '#fff' : '#6e7681'}">${n}</td>`;
      }).join('')}<td ${td}>${row.reduce((a, n) => a + n, 0)}</td></tr>`;
    }
    grid += `<tr><td style="color:#6e7681;padding:1px 4px">all</td>${CLIMATES.map((c) => `<td ${td}>${s.byClimate[c].reduce((a, n) => a + n, 0)}</td>`).join('')}<td ${td}>${living.length}</td></tr></table>`;
    const hist = (m: Map<number, number>) => [...m.entries()].sort((a, c) => a[0] - c[0]).map(([k, n]) => `${k}: ${n}`).join(' · ');
    const deaths = new Map<string, number>();
    for (const [rk, n] of world.deaths) { const k = rk.slice(rk.indexOf('|') + 1).replace('core ', ''); deaths.set(k, (deaths.get(k) ?? 0) + n); }
    const tiles = world.tileStats();
    const turn = CONFIG.season > 0 ? CONFIG.season * world.w : 0;
    const planHtml = CLIMATES.map((c, q) => {
      const top = [...plans[q].entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 2);
      if (!top.length) return '';
      return `<div class="stats" style="color:${css(mix(tints[q], [255, 255, 255], 0.5))}">${c}</div>` +
        top.map(([g, v]) => `<div class="genome"><span style="color:${css(bodyColor(world, v.id))}">${String(v.n).padStart(4)} ×</span> <code>${esc(g)}</code></div>`).join('');
    }).join('');
    const html = `${this.bodyCard(esc, living)}<div class="name">The Ring</div>
      <div class="stats">tick ${world.t} · ${living.length} alive · ${world.everLived()} ever lived · pace ${living.length ? (paceSum / living.length).toFixed(2) : '-'} avg</div>
      <div class="stats" title="${CONFIG.tide > 0 ? `tides: the climates sway ${CONFIG.tide} columns each way and back every ${CONFIG.tidePeriod} ticks` : ''}${CONFIG.tide > 0 && CONFIG.season > 0 ? '; ' : ''}${CONFIG.season > 0 ? `the climates turn toward +x, one column every ${CONFIG.season} ticks` : ''}">${CONFIG.tide > 0 && !turn
        ? `tide: ${s.offset > world.w / 2 ? s.offset - world.w : s.offset} columns (of ±${CONFIG.tide}), ${((world.t % CONFIG.tidePeriod) / CONFIG.tidePeriod * 100).toFixed(0)}% through a ${CONFIG.tidePeriod.toLocaleString()}-tick cycle`
        : `season: turned ${s.offset} of ${world.w} columns${turn ? ` (${((world.t % turn) / turn * 100).toFixed(1)}% of a turn)` : ' (still)'}`}</div>
      <div class="stats">plants: ${s.plants.standing} standing of ${s.plants.spots} spots · fertility ${s.plants.fertility.toFixed(2)} avg</div>
      <div class="stats">upkeep in ${tiles.active} of ${tiles.total} tiles (only near life)</div>
      <div class="name" style="margin-top:6px">where they live <span class="stats" style="font-weight:normal">(climate × altitude, by IP)</span></div>${grid}
      <div class="stats" style="margin-top:6px"><span style="color:#ff9a30">armor</span> ${hist(arm)}</div>
      <div class="stats"><span style="color:#6a9cff">insulation</span> ${hist(ins)}</div>
      <div class="stats">diet: plants ${plants} · <span style="color:#ff5060">meat ${meat}</span> · <span style="color:#e63cd2">both ${both}</span>${none ? ` · none ${none}` : ''}</div>
      <div class="stats" title="a body's colour says what it eats and what it's made of">colours: <span style="color:#ff3c48">■ meat</span> <span style="color:#e63cd2">■ both</span> · grazers: <span style="color:#3c96ff">■ I</span><span style="color:#963cff">■ more I</span> <span style="color:#ff961e">■ K</span><span style="color:#a55514">■ more K</span> <span style="color:#28e1e1">■ I = K</span> <span style="color:#f2f2e8">■ plain</span></div>
      <div class="name" style="margin-top:6px">top body plans by climate</div>${planHtml}
      <div class="stats" style="margin-top:6px">deaths: ${[...deaths.entries()].sort((a, c) => c[1] - a[1]).slice(0, 6).map(([k, n]) => `${esc(k)} ${n}`).join(' · ')}</div>
      <div class="stats" style="margin-top:6px;color:#6e7681">tap a body to pick it · drag to pan (it wraps) · pinch or +/- to zoom · WASD/arrows · tap or drag the strip to jump</div>`;
    this.panelCache = { html, at: now, t: world.t, cost: performance.now() - start, world, sel: this.selected };
    return html;
  }
}

/** One code row as the last watch round saw it (see novelty's species cards). */
export interface SpeciesCard {
  t: number; n: number; share: number;
  climates?: Record<string, number>; levels?: number[]; diet?: Record<string, number>;
  surv?: number; births?: number; moved?: number;
  bites?: string[]; writes?: string[]; good?: string[]; bad?: string[];
  note?: string; // the watch's description of the kind: its habits, and its place in this run
}

function speciesHtml(c: SpeciesCard, esc: (s: string) => string): string {
  const list = (o?: Record<string, number> | number[]) => (o ? Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k} ${v.toLocaleString()}`).join(', ') : '');
  const lines = [
    `in the watch at tick ${c.t.toLocaleString()}: ${c.n.toLocaleString()} bodies (${(100 * c.share).toFixed(1)}%)${c.climates ? ` · ${list(c.climates)}` : ''}`,
    c.surv !== undefined ? `over a 200-tick replay: ${(100 * c.surv).toFixed(0)}% survived, ${c.births?.toFixed(2)} children a body${c.moved !== undefined ? `, ${(100 * c.moved).toFixed(0)}% moved` : ''}` : '',
    c.diet ? `diets: ${list(c.diet)}` : '',
    c.bites?.length ? `bites: ${c.bites.join('; ')}` : '',
    c.writes?.length ? `writes: ${c.writes.join('; ')}` : '',
    c.good?.length ? `does better beside: ${c.good.join(', ')}` : '',
    c.bad?.length ? `does worse beside: ${c.bad.join(', ')}` : '',
  ].filter(Boolean);
  return `${lines.map((l) => `<div class="stats" style="color:#8b949e">${esc(l)}</div>`).join('')}`;
}
