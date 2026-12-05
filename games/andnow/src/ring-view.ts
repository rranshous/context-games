// The Ring's viewer (a first cut, adapted from the Climb's; the real one is still to come): a
// camera over the ring unrolled as a strip (drag to pan, pinch or +/- to zoom, keys), a
// minimap of the whole strip, altitude lines with what each level needs, the sky tinted by
// climate (Temperate green, Frozen blue-white, Barren sand, Scorched rust), and bodies
// coloured by their chemistry. Pixel art: one pixel per cell, scaled up crisp.
import { CLIMATES } from './sim/board';
import { climateOf, genomeOf } from './sim/dish';
import { glyphOf } from './sim/glyphs';
import { CONFIG, DEBRIS, World } from './sim/world';

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Far enough out to see the whole world at once (below 1 px per cell the view samples). */
const MIN_ZOOM = 0.05;
/** Close enough to read each cell's instruction (glyphs show from GLYPH_ZOOM px per cell). */
const MAX_ZOOM = 24, GLYPH_ZOOM = 10;

export interface Camera { x: number; y: number; zoom: number } // top-left cell, px per cell

/** Colour for a body: hunters (meat) red, insulated cool, armored warm, plain grazers pale. */
export function bodyColor(world: World, id: number): RGB {
  const t = world.warrior(id).traits;
  if (!t) return [230, 230, 230];
  if (t.meat && !t.plants) return mix([200, 40, 60], [255, 120, 160], Math.min(1, (t.bite - 1) / 3));
  if (t.meat) return [230, 90, 200]; // eats both
  if (t.insulation > t.armor) return mix([140, 220, 255], [40, 110, 255], Math.min(1, (t.insulation - 1) / 3));
  if (t.armor > t.insulation) return mix([255, 210, 110], [255, 110, 40], Math.min(1, (t.armor - 1) / 3));
  return [235, 235, 225];
}

/** Each climate's sky at the ground (it darkens with altitude). */
const CLIMATE_SKY: RGB[] = [[150, 205, 150], [215, 230, 245], [225, 205, 160], [200, 120, 80]];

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

  constructor(private canvas: HTMLCanvasElement, private mini: HTMLCanvasElement, private world: () => World, private redraw: () => void, cam?: Camera) {
    const w = world();
    this.cam = cam ?? { x: 0, y: 0, zoom: 3 };
    if (!cam) this.centerOn(w.board.starts[0].x + w.board.starts[0].w / 2, w.board.starts[0].y); else this.clamp();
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
        this.cam.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, pinch.zoom * spread() / Math.max(1, pinch.d)));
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
      e.preventDefault(); this.clamp(); this.redraw();
    });
    mini.addEventListener('click', (e) => {
      const r = mini.getBoundingClientRect();
      const y = this.miniToRow(e.clientY - r.top), x = ((e.clientX - r.left) / mini.width) * this.world().w;
      this.centerOn(x, y); this.redraw();
    });
  }

  /** Zoom by a factor around a point on the board (default its middle), so what's there stays put. */
  zoomBy(f: number, mx = this.canvas.width / 2, my = this.canvas.height / 2) {
    const wx = this.cam.x + mx / this.cam.zoom, wy = this.cam.y + my / this.cam.zoom;
    this.cam.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.cam.zoom * f));
    this.cam.x = wx - mx / this.cam.zoom; this.cam.y = wy - my / this.cam.zoom;
    this.clamp(); this.redraw();
  }

  /** Viewport size in cells. */
  get viewW() { return this.canvas.width / this.cam.zoom; }
  get viewH() { return this.canvas.height / this.cam.zoom; }

  /** Follow a body: zoom so it fits comfortably, centre on it, outline it. */
  focus(id: number) {
    const world = this.world(), cells = world.cellsOf(id);
    if (!cells.length) return;
    const xs = cells.map((c) => c % world.w), ys = cells.map((c) => (c / world.w) | 0);
    const bw = Math.max(...xs) - Math.min(...xs) + 1, bh = Math.max(...ys) - Math.min(...ys) + 1;
    this.cam.zoom = Math.max(1, Math.min(8, Math.min(this.canvas.width / (bw + 30), this.canvas.height / (bh + 30))));
    this.follow = id;
    this.selected = id;
    this.snap = true;
    this.goal = null;
    this.redraw();
  }

  /** Keep a followed body in view; let go once it's dead. */
  private track() {
    if (this.follow === null) return;
    const wr = this.world().warrior(this.follow);
    if (!wr?.alive) { this.follow = null; return; }
    // The body's middle, not its IP (which runs all over it). A body's middle wobbles as it
    // grows and loses cells at its ends, so the camera only picks a new spot once the middle
    // has wandered a way off (hysteresis), then glides there and stops on a whole pixel.
    const world = this.world(), cells = world.cellsOf(this.follow);
    if (!cells.length) return;
    let sx = 0, sy = 0;
    for (const c of cells) { sx += c % world.w; sy += (c / world.w) | 0; }
    const mx = sx / cells.length + 0.5, my = sy / cells.length + 0.5;
    const slack = Math.max(3, Math.min(this.viewW, this.viewH) * 0.12);
    if (this.snap || !this.goal || Math.abs(mx - this.goal.x) > slack || Math.abs(my - this.goal.y) > slack) this.goal = { x: mx, y: my };
    const z = this.cam.zoom, x = this.goal.x - this.viewW / 2, y = this.goal.y - this.viewH / 2;
    const now = performance.now(), k = this.snap ? 1 : 1 - Math.exp(-(now - this.lastTrack) / 250);
    this.snap = false;
    this.lastTrack = now;
    // (each step at least a pixel, so whole-pixel rounding can't stall it short of the goal)
    const step = (d: number) => { const m = d * k; return Math.abs(m * z) >= 1 ? m : Math.sign(d) * Math.min(Math.abs(d), 1 / z); };
    const cx = this.cam.x, cy = this.cam.y;
    this.cam.x = Math.round((cx + step(x - cx)) * z) / z; // (whole screen pixels: no shimmer)
    this.cam.y = Math.round((cy + step(y - cy)) * z) / z;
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
      if (x + dx < 0 || y + dy < 0 || x + dx >= world.w || y + dy >= world.h) continue;
      const o = world.ownerOf(world.idx(x + dx, y + dy));
      if (o >= 0 && world.warrior(o)?.alive) { id = o; break; }
    }
    this.selected = id === this.selected ? null : id;
    this.redraw();
  }

  /**
   * The picked body: dim everything else and trace its true edge (the sides of its cells
   * that don't touch another of its cells), so a body pressed against another stands apart.
   */
  private renderSelected() {
    if (this.selected !== null && !this.world().warrior(this.selected)?.alive) this.selected = null;
    if (this.selected === null) return;
    const world = this.world(), id = this.selected, cells = world.cellsOf(id), z = this.cam.zoom, W = world.w;
    if (!cells.length) return;
    const ctx = this.canvas.getContext('2d')!, X = (x: number) => Math.round((x - this.cam.x) * z), Y = (y: number) => Math.round((y - this.cam.y) * z);
    const shade = new Path2D(), edge = new Path2D();
    shade.rect(0, 0, this.canvas.width, this.canvas.height);
    const mine = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < world.h && world.ownerOf(y * W + x) === id;
    for (const c of cells) {
      const x = c % W, y = (c / W) | 0, x0 = X(x), y0 = Y(y), x1 = X(x + 1), y1 = Y(y + 1);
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
    const world = this.world(), cells = world.cellsOf(this.follow);
    if (!cells.length) return;
    const xs = cells.map((c) => c % world.w), ys = cells.map((c) => (c / world.w) | 0), z = this.cam.zoom;
    const x0 = (Math.min(...xs) - this.cam.x) * z, y0 = (Math.min(...ys) - this.cam.y) * z;
    const x1 = (Math.max(...xs) + 1 - this.cam.x) * z, y1 = (Math.max(...ys) + 1 - this.cam.y) * z;
    const ctx = this.canvas.getContext('2d')!, pad = 4;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad);
    ctx.restore();
  }

  centerOn(x: number, y: number) { this.cam.x = x - this.viewW / 2; this.cam.y = y - this.viewH / 2; this.clamp(); }

  private clamp() {
    const w = this.world();
    // (A view bigger than the world is centred on it.)
    this.cam.x = this.viewW >= w.w ? (w.w - this.viewW) / 2 : Math.max(0, Math.min(w.w - this.viewW, this.cam.x));
    this.cam.y = this.viewH >= w.h ? (w.h - this.viewH) / 2 : Math.max(0, Math.min(w.h - this.viewH, this.cam.y));
  }

  /** Board cell under a canvas pixel. */
  cellAt(px: number, py: number): [number, number] { return [Math.floor(this.cam.x + px / this.cam.zoom), Math.floor(this.cam.y + py / this.cam.zoom)]; }

  // ---------- the minimap: the whole strip ----------

  private rowToMini(row: number) { return (row / this.world().h) * this.mini.height; }
  private miniToRow(y: number) { return (y / this.mini.height) * this.world().h; }

  // ---------- drawing ----------

  /** Background colour of an empty floor cell: its climate's tint (blended across the graded edges), darker the higher. */
  private sky(x: number, row: number): RGB {
    const world = this.world(), R = world.board.ring!, k = world.climateCol(x);
    const f = R.barren[k], c = R.cold[k] / Math.max(1, CONFIG.cold), h = R.heat[k] / Math.max(1, CONFIG.heat);
    let col = CLIMATE_SKY[0];
    if (c) col = mix(col, CLIMATE_SKY[1], c); else if (h) col = mix(col, CLIMATE_SKY[3], h); else if (f) col = mix(col, CLIMATE_SKY[2], f);
    return mix(col, [20, 20, 45], Math.min(1, (world.h - row) / world.h) * 0.7);
  }

  /**
   * Zoomed out below 1 px per cell: one sample per screen pixel for the scenery (rock, sky,
   * water, plants), then every body drawn on top as a dot at its IP, so none vanish.
   */
  private renderFar() {
    const world = this.world(), b = world.board, z = this.cam.zoom;
    const W = this.canvas.width, H = this.canvas.height;
    const ctx = this.canvas.getContext('2d')!;
    const img = ctx.createImageData(W, H), d = img.data;
    for (let py = 0; py < H; py++) {
      const y = Math.floor(this.cam.y + py / z);
      for (let px = 0; px < W; px++) {
        const x = Math.floor(this.cam.x + px / z), p = (py * W + px) * 4;
        if (x < 0 || y < 0 || x >= world.w || y >= world.h) { d[p + 3] = 255; continue; }
        const c = y * world.w + x;
        const col: RGB = b.terrain[c] !== 0 ? [90, 80, 70] : world.resource[c] ? [40, 150, 70] : this.sky(x, y);
        d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = 255;
      }
    }
    const dot = Math.max(1, Math.round(z * 4));
    for (const wr of world.living()) {
      const px = Math.floor((wr.ipX - this.cam.x) * z), py = Math.floor((wr.ipY - this.cam.y) * z);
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
    if (this.cam.zoom < 1) { this.renderFar(); this.renderMark(); this.renderLabels(); this.renderMini(); return; }
    const world = this.world(), b = world.board;
    const vw = Math.ceil(this.viewW) + 1, vh = Math.ceil(this.viewH) + 1, x0 = Math.floor(this.cam.x), y0 = Math.floor(this.cam.y);
    if (this.pix.width !== vw || this.pix.height !== vh) { this.pix.width = vw; this.pix.height = vh; }
    const img = this.pctx.createImageData(vw, vh), d = img.data;
    const colors = new Map<number, RGB>();
    for (let j = 0; j < vh; j++) {
      const y = y0 + j;
      if (y >= world.h) break;
      for (let i = 0; i < vw; i++) {
        const x = x0 + i;
        if (x >= world.w) break;
        const c = y * world.w + x, o = world.ownerOf(c);
        let col: RGB;
        if (b.terrain[c] !== 0) {
          const n = ((Math.imul(x * 73856093 ^ y * 19349663, 2654435761) >>> 0) % 100) / 100;
          col = mix([100, 90, 80], [75, 66, 58], n);
        } else if (o >= 0) {
          let cc = colors.get(o);
          if (!cc) { cc = bodyColor(world, o); colors.set(o, cc); }
          const wo = world.warrior(o);
          col = this.ips && c === wo.ipY * world.w + wo.ipX ? mix(cc, [0, 0, 0], 0.45) : cc;
        } else {
          col = this.sky(x, y);
          if (o === DEBRIS) col = mix(col, [170, 160, 150], 0.4);
          else if (world.resource[c]) {
            const r = Math.min(1, (world.ripe.get(c) - 1) / Math.max(1, CONFIG.foodRipeMax - 1));
            const fresh: RGB = [40, 150, 70];
            col = r < 0.5 ? mix(fresh, [110, 230, 100], r * 2) : mix([110, 230, 100], [255, 210, 60], (r - 0.5) * 2);
          }
        }
        const p = (j * vw + i) * 4;
        d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = 255;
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
    this.renderMark();
    this.renderLabels();
    this.renderMini();
  }

  /** Each body cell's instruction, in a dark shade of the body's colour. */
  private renderGlyphs(x0: number, y0: number, vw: number, vh: number, colors: Map<number, RGB>) {
    const world = this.world(), z = this.cam.zoom, ctx = this.canvas.getContext('2d')!;
    ctx.font = `bold ${Math.round(z * 0.8)}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let j = 0; j < vh && y0 + j < world.h; j++) {
      for (let i = 0; i < vw && x0 + i < world.w; i++) {
        const c = (y0 + j) * world.w + x0 + i, o = world.ownerOf(c);
        if (o < 0) continue;
        const k = mix(colors.get(o) ?? [230, 230, 230], [0, 0, 0], 0.7);
        ctx.fillStyle = `rgb(${k[0] | 0},${k[1] | 0},${k[2] | 0})`;
        ctx.fillText(glyphOf(world.code[c]), (x0 + i + 0.5 - this.cam.x) * z, (y0 + j + 0.55 - this.cam.y) * z);
      }
    }
  }

  /** Altitude lines, each labelled with the level above it and what it adds. */
  private renderLabels() {
    const world = this.world(), R = world.board.ring!, z = this.cam.zoom, ctx = this.canvas.getContext('2d')!;
    ctx.font = '11px ui-monospace, Menlo, monospace';
    ctx.textBaseline = 'bottom';
    for (let y = 1; y < world.h; y++) {
      if (R.alt[y] === R.alt[y - 1]) continue;
      const sy = (y - this.cam.y) * z;
      if (sy < 12 || sy > this.canvas.height + 12) continue;
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(0, sy, this.canvas.width, 1);
      const t = `▲ level ${R.alt[y - 1]} · +${R.alt[y - 1]} insulation`, tw = ctx.measureText(t).width, x = this.canvas.width - tw - 14;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(x - 3, sy - 13, tw + 6, 13);
      ctx.fillStyle = '#bfe6ff';
      ctx.fillText(t, x, sy - 1);
    }
  }

  /** The minimap: life density per bin over the step-normalized strip, plus the camera's box. */
  private renderMini() {
    const world = this.world(), m = this.mini, ctx = m.getContext('2d')!, W = m.width, H = m.height;
    for (let px = 0; px < W; px++) {
      const c = this.sky(Math.floor((px / W) * world.w), world.h - 1);
      ctx.fillStyle = `rgb(${c.map((v) => v * 0.55).join(',')})`;
      ctx.fillRect(px, 0, 1, H);
    }
    // Bodies: a dot per body at its IP, coloured by chemistry.
    for (const wr of world.living()) {
      const c = bodyColor(world, wr.id);
      ctx.fillStyle = `rgb(${c.join(',')})`;
      ctx.fillRect((wr.ipX / world.w) * W, this.rowToMini(wr.ipY), 2, 2);
    }
    // The camera's view.
    const y0 = this.rowToMini(this.cam.y), y1 = this.rowToMini(Math.min(world.h - 1, this.cam.y + this.viewH));
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.strokeRect((this.cam.x / world.w) * W + 0.5, y0 + 0.5, Math.max(2, (this.viewW / world.w) * W), Math.max(2, y1 - y0));
  }

  /** Side panel: population by climate and altitude, chemistry, diets, top genomes, deaths, active tiles. */
  panel(esc: (s: string) => string): string {
    const world = this.world(), R = world.board.ring!;
    const living = world.living();
    const byC = new Map<string, number>(CLIMATES.map((c) => [c, 0])), byL = new Array(CONFIG.levels).fill(0), arm = new Map<number, number>(), ins = new Map<number, number>();
    let plants = 0, meat = 0, both = 0, paceSum = 0;
    const counts = new Map<string, { n: number; id: number }>();
    for (const w of living) {
      byC.set(climateOf(world, w.ipX), byC.get(climateOf(world, w.ipX))! + 1);
      byL[R.alt[w.ipY]]++;
      const t = w.traits;
      if (t) {
        arm.set(t.armor, (arm.get(t.armor) ?? 0) + 1);
        ins.set(t.insulation, (ins.get(t.insulation) ?? 0) + 1);
        if (t.plants && t.meat) both++; else if (t.meat) meat++; else if (t.plants) plants++;
        paceSum += t.pace;
      }
      const g = genomeOf(world, w.id, ' / ');
      const c = counts.get(g) ?? { n: 0, id: w.id };
      c.n++;
      counts.set(g, c);
    }
    const max = Math.max(1, ...byC.values());
    const bars = CLIMATES.map((name, k) => {
      const n = byC.get(name)!, c = CLIMATE_SKY[k];
      return `<div class="stats" style="display:flex;gap:6px;align-items:center"><span style="width:72px">${name}</span><span style="display:inline-block;height:9px;width:${Math.round((n / max) * 140)}px;background:rgb(${c.join(',')})"></span>${n}</div>`;
    }).join('');
    const hist = (m: Map<number, number>) => [...m.entries()].sort((a, c) => a[0] - c[0]).map(([k, n]) => `${k}: ${n}`).join(' · ');
    const deaths = new Map<string, number>();
    for (const [rk, n] of world.deaths) { const k = rk.slice(rk.indexOf('|') + 1).replace('core ', ''); deaths.set(k, (deaths.get(k) ?? 0) + n); }
    const tiles = world.tileStats();
    const top = [...counts.entries()].sort((a, c) => c[1].n - a[1].n).slice(0, 6);
    const css = (c: number[]) => `rgb(${c.join(',')})`;
    return `<div class="name">The Ring</div>
      <div class="stats">seasons: the climates have turned ${world.seasonOffset()} of ${world.w} columns</div>
      <div class="stats">${living.length} alive · ${world.everLived()} ever lived · pace ${living.length ? (paceSum / living.length).toFixed(2) : '-'} avg</div>
      <div class="stats">upkeep in ${tiles.active} of ${tiles.total} tiles (only near life)</div>
      <div class="name" style="margin-top:6px">by climate</div>${bars}
      <div class="stats">by altitude: ${byL.map((n, k) => `${k}: ${n}`).join(' · ')}</div>
      <div class="stats" style="margin-top:6px"><span style="color:#ffb46e">armor</span> ${hist(arm)}</div>
      <div class="stats"><span style="color:#8cd2ff">insulation</span> ${hist(ins)}</div>
      <div class="stats">diet: plants ${plants} · <span style="color:#ff6b8b">meat ${meat}</span> · <span style="color:#e65ac8">both ${both}</span></div>
      <div class="stats" title="a body's colour says what it eats and what it's made of">colours: <span style="color:#ff6b8b">■ meat</span> <span style="color:#e65ac8">■ both</span> · plants: <span style="color:#5aa8ff">■ insulated</span> <span style="color:#ff9a4a">■ armored</span> <span style="color:#ebebe1">■ plain</span></div>
      <div class="name" style="margin-top:6px">top genomes</div>
      ${top.map(([g, c]) => `<div class="genome"><span style="color:${css(bodyColor(world, c.id))}">${String(c.n).padStart(3)} ×</span> <code>${esc(g)}</code></div>`).join('')}
      <div class="stats" style="margin-top:6px">deaths: ${[...deaths.entries()].sort((a, c) => c[1] - a[1]).slice(0, 6).map(([k, n]) => `${esc(k)} ${n}`).join(' · ')}</div>
      <div class="stats" style="margin-top:6px;color:#6e7681">tap a body to pick it · drag to pan · pinch or +/- to zoom · WASD/arrows · tap the strip to jump</div>`;
  }
}
