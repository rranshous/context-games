// <climb-clip src="clip.bin" caption="..."> — plays a moment baked from an andnow run (see
// site/bake/clip.ts for the format). No dependencies: fetch, gunzip with DecompressionStream,
// decode every frame up front (a 200×150 clip of 121 frames is ~15 MB of cells), draw each
// cell as one pixel scaled up crisp. Plays like a muted video once scrolled into view.

const V_BODY = 16, PLANT = 4;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const GLYPHS = ".><^v_|#?@r[]0123456789:\\$o+-*/%!`='ysmfdeLSRTMFXGCBWDAKI~xn";
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

async function load(src) {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`${src}: ${res.status}`);
  let buf = new Uint8Array(await res.arrayBuffer());
  // (a host that already sent it Content-Encoding: gzip hands us the plain bytes)
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const hl = buf[0] | (buf[1] << 8) | (buf[2] << 16) | (buf[3] << 24);
  const head = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + hl)));
  const n = head.w * head.h, cells = new Uint32Array(n * head.frames);
  let p = 4 + hl;
  const vi = () => { let v = 0, m = 1, b; do { b = buf[p++]; v += (b & 127) * m; m *= 128; } while (b & 128); return v; };
  for (let f = 0; f < head.frames; f++) {
    const cur = cells.subarray(f * n, (f + 1) * n);
    if (f) { // the last frame moved to this one's origin
      const prev = cells.subarray((f - 1) * n, f * n), dx = head.origin[f][0] - head.origin[f - 1][0], dy = head.origin[f][1] - head.origin[f - 1][1];
      if (!dx && !dy) cur.set(prev);
      else for (let j = 0; j < head.h; j++) for (let i = 0; i < head.w; i++) {
        const pi = i + dx, pj = j + dy;
        if (pi >= 0 && pj >= 0 && pi < head.w && pj < head.h) cur[j * head.w + i] = prev[pj * head.w + pi];
      }
    }
    let at = 0;
    for (let r = vi(); r > 0; r--) { at += vi(); for (let k = vi(); k > 0; k--) cur[at++] = vi(); }
  }
  return { head, cells };
}

const css = `
:host { display: block; --fg: var(--clip-fg, #1d2127); --dim: var(--clip-dim, #5d6670); --frame: var(--clip-frame, #d9dde2); --bar: var(--clip-bar, #f4f5f7); --accent: var(--clip-accent, #2f6fdf); }
@media (prefers-color-scheme: dark) { :host { --fg: var(--clip-fg, #e6e9ec); --dim: var(--clip-dim, #98a1ab); --frame: var(--clip-frame, #2c3238); --bar: var(--clip-bar, #171b20); --accent: var(--clip-accent, #7aa7ff); } }
figure { margin: 0; border: 1px solid var(--frame); border-radius: var(--clip-radius, 8px); overflow: hidden; background: var(--bar); color: var(--fg); font: 13px/1.4 system-ui, sans-serif; }
.label { font: 500 11px ui-monospace, Menlo, monospace; letter-spacing: .08em; text-transform: uppercase; color: var(--clip-label, var(--accent)); margin-right: .6em; }
.label:empty { display: none; }
.stage { position: relative; background: #000; aspect-ratio: var(--ar, 4 / 3); touch-action: manipulation; }
canvas { display: block; width: 100%; height: 100%; image-rendering: pixelated; cursor: crosshair; }
.tip { position: absolute; pointer-events: none; background: rgba(10,12,16,.85); color: #fff; padding: 3px 7px; border-radius: 4px; font: 12px ui-monospace, Menlo, monospace; white-space: nowrap; transform: translate(-50%, calc(-100% - 10px)); display: none; }
.tip b { font-weight: 600; }
.msg { position: absolute; inset: 0; display: grid; place-items: center; color: #aaa; font-size: 12px; }
.bar { display: flex; align-items: center; gap: 8px; padding: 6px 10px; }
button { all: unset; cursor: pointer; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 6px; color: var(--fg); }
button:hover { background: color-mix(in srgb, var(--fg) 10%, transparent); }
button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
button[aria-pressed="false"] { opacity: .4; }
input[type=range] { flex: 1; min-width: 60px; accent-color: var(--accent); }
.t { font: 12px ui-monospace, Menlo, monospace; color: var(--dim); min-width: 9ch; text-align: right; font-variant-numeric: tabular-nums; }
figcaption { padding: 0 10px 8px; color: var(--dim); font: var(--clip-caption-font, inherit); }
figcaption:has(.text:empty):has(.label:empty) { display: none; }
svg { width: 16px; height: 16px; fill: currentColor; }
`;
const ICON = {
  play: '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z"/></svg>',
  pause: '<svg viewBox="0 0 16 16"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/></svg>',
  loop: '<svg viewBox="0 0 16 16"><path d="M4 5h7V3l3 3-3 3V7H4a1 1 0 0 0-1 1v1H1V8a3 3 0 0 1 3-3zm8 6H5v2l-3-3 3-3v2h7a1 1 0 0 0 1-1V8h2v1a3 3 0 0 1-3 3z"/></svg>',
};

class ClimbClip extends HTMLElement {
  static observedAttributes = ['src', 'caption', 'label'];
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${css}</style><figure>
      <div class="stage"><canvas></canvas><div class="msg">loading…</div><div class="tip"></div></div>
      <div class="bar"><button class="pp" aria-label="Play">${ICON.play}</button>
        <input type="range" min="0" max="0" value="0" aria-label="Frame">
        <span class="t"></span><button class="lp" aria-label="Loop" aria-pressed="true" title="loop">${ICON.loop}</button></div>
      <figcaption><span class="label"></span><span class="text"></span></figcaption></figure>`;
    const $ = (s) => root.querySelector(s);
    this.canvas = $('canvas'); this.stage = $('.stage'); this.tip = $('.tip'); this.msg = $('.msg');
    this.pp = $('.pp'); this.range = $('input'); this.tEl = $('.t'); this.lp = $('.lp'); this.cap = $('figcaption .text'); this.lab = $('figcaption .label');
    this.f = 0; this.playing = false; this.userPaused = false; this.loop = true; this.visible = false; this.hover = -1; this.pinned = false;
    this.pp.onclick = () => { if (this.playing) { this.userPaused = true; this.pause(); } else { this.userPaused = false; this.play(); } };
    this.lp.onclick = () => { this.loop = !this.loop; this.lp.setAttribute('aria-pressed', String(this.loop)); };
    this.range.oninput = () => { this.pause(); this.userPaused = true; this.show(+this.range.value); };
    this.canvas.tabIndex = 0;
    this.canvas.addEventListener('keydown', (e) => {
      if (e.key === ' ') { e.preventDefault(); this.pp.click(); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); this.pause(); this.userPaused = true; this.show(this.f + (e.key === 'ArrowRight' ? 1 : -1)); }
    });
    // Hover names the body under the pointer; a tap pins it (tap empty ground to let go).
    this.canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !this.pinned) this.pick(e); });
    this.canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !this.pinned) this.setHover(-1); });
    this.canvas.addEventListener('pointerdown', (e) => { const k = this.bodyAt(e); this.pinned = k >= 0 && !(this.pinned && k === this.hover); this.pick(e, this.pinned ? k : -1); });
    this.ro = new ResizeObserver(() => this.fit());
    this.io = new IntersectionObserver((es) => {
      for (const e of es) {
        if (e.isIntersecting && !this.data && !this.loading) this.fetch();
        this.visible = e.intersectionRatio >= 0.4;
      }
      if (this.visible && !this.userPaused && !reduced()) this.play(); else if (!this.visible) this.pause();
    }, { rootMargin: '300px 0px', threshold: [0, 0.4] });
  }
  connectedCallback() { this.ro.observe(this.stage); this.io.observe(this); }
  disconnectedCallback() { this.ro.disconnect(); this.io.disconnect(); this.pause(); }
  attributeChangedCallback(k, _o, v) {
    if (k === 'caption') this.cap.textContent = v ?? '';
    if (k === 'label') this.lab.textContent = v ?? '';
    if (k === 'src' && this.data) { this.data = null; this.fetch(); }
  }
  get fps() { return Number(this.getAttribute('fps')) || 10; }

  async fetch() {
    this.loading = true;
    try { this.data = await load(this.getAttribute('src')); }
    catch (e) { this.msg.textContent = `couldn't load this clip (${e.message})`; this.loading = false; return; }
    this.loading = false; this.msg.remove();
    const { head } = this.data;
    this.stage.style.setProperty('--ar', `${head.w} / ${head.h}`);
    this.range.max = String(head.frames - 1);
    this.pix = new OffscreenCanvas(head.w, head.h); this.pctx = this.pix.getContext('2d'); this.img = this.pctx.createImageData(head.w, head.h);
    this.rows = new Map();
    this.fit(); this.show(0);
    if (this.visible && !this.userPaused && !reduced()) this.play();
  }

  /** Canvas backing store: a whole number of device pixels per cell, so every cell is crisp. */
  fit() {
    if (!this.data) return;
    const { w, h } = this.data.head, dpr = devicePixelRatio || 1, cw = this.stage.clientWidth * dpr;
    this.scale = Math.max(1, Math.round(cw / w));
    if (this.canvas.width !== w * this.scale) { this.canvas.width = w * this.scale; this.canvas.height = h * this.scale; this.draw(); }
  }

  play() {
    if (this.playing || !this.data) return;
    if (this.f >= this.data.head.frames - 1) this.f = -1;
    this.playing = true; this.pp.innerHTML = ICON.pause; this.pp.setAttribute('aria-label', 'Pause');
    let last = performance.now(), hold = 0;
    const step = (now) => {
      if (!this.playing) return;
      if (now - last >= 1000 / this.fps) {
        last = now;
        const end = this.data.head.frames - 1;
        if (this.f < end) this.show(this.f + 1);
        else if (!this.loop) { this.pause(); return; }
        else if (++hold > this.fps) { hold = 0; this.show(0); } // (rest a second on the last frame)
      }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  pause() { this.playing = false; cancelAnimationFrame(this.raf); this.pp.innerHTML = ICON.play; this.pp.setAttribute('aria-label', 'Play'); }

  show(f) {
    const { head } = this.data;
    this.f = Math.max(0, Math.min(head.frames - 1, f));
    this.range.value = String(this.f);
    this.tEl.textContent = `t ${(head.t0 + this.f * head.every).toLocaleString('en-US')}`;
    this.draw();
    if (this.hover >= 0) this.setHover(this.hover);
  }

  /** Empty floor: air bluer then violet the higher, water darker the deeper (as the Climb's viewer). */
  sky(y) {
    let c = this.rows.get(y);
    if (c) return c;
    const h = this.data.head, s = h.steps.find((s) => y >= s.top && y < s.top + s.h);
    const n = s ? s.n : 0, fr = s ? (n > 0 ? 1 - (y - s.top) / s.h : (y - s.top) / s.h) : 0;
    c = n > 0 ? mix([150, 200, 240], [40, 20, 80], Math.min(1, (n - 1 + fr) / Math.max(2, h.stepHi)))
      : n < 0 ? mix([30, 110, 160], [4, 8, 30], Math.min(1, (-n - 1 + fr) / Math.max(2, -h.stepLo)))
      : y < h.sea ? [170, 215, 245] : [50, 140, 190];
    if (y === h.sea) c = mix(c, [255, 255, 255], 0.35);
    c = { sky: c, n };
    this.rows.set(y, c);
    return c;
  }

  draw() {
    if (!this.data || !this.scale) return;
    const { head, cells } = this.data, W = head.w, H = head.h, n = W * H, base = this.f * n, d = this.img.data;
    const [ox, oy] = head.origin[this.f], hov = this.hover;
    for (let j = 0; j < H; j++) {
      const y = oy + j, { sky, n: step } = this.sky(y);
      for (let i = 0; i < W; i++) {
        const v = cells[base + j * W + i], p = (j * W + i) * 4;
        let c;
        if (v >= V_BODY) {
          const k = (v - V_BODY) >> 7;
          c = head.bodies[k].rgb;
          if (v & 1) c = mix(c, [0, 0, 0], 0.45); // (its IP)
          else if (((v - V_BODY) >> 1 & 63) === 0) c = mix(c, [255, 255, 255], 0.25); // (a fat cell)
          if (hov >= 0 && k !== hov) c = mix(c, [0, 0, 0], 0.55);
        } else {
          if (v === 1) {
            const x = ox + i, r = ((Math.imul(x * 73856093 ^ y * 19349663, 2654435761) >>> 0) % 100) / 100;
            c = step > 0 ? mix([120, 110, 120], [90, 80, 95], r) : step < 0 ? mix([60, 50, 45], [38, 32, 30], r) : [90, 80, 70];
          } else if (v === 2 || v === 3) c = mix(sky, v === 3 ? [200, 120, 120] : [170, 160, 150], 0.4);
          else if (v >= PLANT) {
            const r = (v - PLANT) / 4, fresh = step > 0 ? [150, 220, 90] : [40, 150, 70];
            c = r < 0.5 ? mix(fresh, [110, 230, 100], r * 2) : mix([110, 230, 100], [255, 210, 60], (r - 0.5) * 2);
          } else c = sky;
          if (hov >= 0) c = mix(c, [0, 0, 0], 0.55);
        }
        d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = 255;
      }
    }
    this.pctx.putImageData(this.img, 0, 0);
    const ctx = this.canvas.getContext('2d'), s = this.scale;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.pix, 0, 0, W * s, H * s);
    // Step edges crossing the window, labelled at the right.
    ctx.font = `${Math.round(11 * this.canvas.width / Math.max(1, this.canvas.clientWidth))}px ui-monospace, Menlo, monospace`; // (11 css px whatever the scale)
    ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    for (const st of head.steps) {
      const sy = (st.top + st.h - oy) * s; // (the line below step st.n)
      if (sy <= 0 || sy >= H * s) continue;
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(0, sy, W * s, Math.max(1, s / 3));
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillText(`▲ step ${st.n > 0 ? '+' : ''}${st.n}`, W * s - 6, sy - 3);
    }
    if (s >= 8) { // close enough to read each cell's instruction
      ctx.font = `bold ${Math.round(s * 0.8)}px ui-monospace, Menlo, monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let p = 0; p < n; p++) {
        const v = cells[base + p];
        if (v < V_BODY) continue;
        const k = (v - V_BODY) >> 7, c = mix(head.bodies[k].rgb, [0, 0, 0], 0.7);
        ctx.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
        ctx.fillText(GLYPHS[(v - V_BODY) >> 1 & 63], (p % W + 0.5) * s, (((p / W) | 0) + 0.55) * s);
      }
    }
    if (hov >= 0) this.outline(hov);
  }

  /** The hovered body's true edge: the sides of its cells not touching another of its cells. */
  outline(k) {
    const { head, cells } = this.data, W = head.w, H = head.h, base = this.f * W * H, s = this.scale, ctx = this.canvas.getContext('2d');
    const mine = (i, j) => i >= 0 && j >= 0 && i < W && j < H && cells[base + j * W + i] >= V_BODY && (cells[base + j * W + i] - V_BODY) >> 7 === k;
    ctx.beginPath();
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (!mine(i, j)) continue;
      const x0 = i * s, y0 = j * s, x1 = x0 + s, y1 = y0 + s;
      if (!mine(i, j - 1)) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
      if (!mine(i, j + 1)) { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
      if (!mine(i - 1, j)) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
      if (!mine(i + 1, j)) { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
    }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, Math.round(s / 3)); ctx.stroke();
  }

  /** The body under a pointer (or within a cell of it: bodies are thin), or −1. */
  bodyAt(e) {
    if (!this.data) return -1;
    const { head, cells } = this.data, r = this.canvas.getBoundingClientRect();
    const i = Math.floor((e.clientX - r.left) / r.width * head.w), j = Math.floor((e.clientY - r.top) / r.height * head.h), base = this.f * head.w * head.h;
    for (let d = 0; d <= 1; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
      const x = i + dx, y = j + dy;
      if (x < 0 || y < 0 || x >= head.w || y >= head.h) continue;
      const v = cells[base + y * head.w + x];
      if (v >= V_BODY) return (v - V_BODY) >> 7;
    }
    return -1;
  }
  pick(e, k = this.bodyAt(e)) {
    const r = this.canvas.getBoundingClientRect();
    this.tipAt = [e.clientX - r.left, e.clientY - r.top];
    this.setHover(k);
  }
  setHover(k) {
    const changed = k !== this.hover;
    this.hover = k;
    if (k < 0) { this.tip.style.display = 'none'; if (changed) this.draw(); return; }
    const b = this.data.head.bodies[k], esc = (s) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
    const shell = [b.armor ? `armor ${b.armor}` : '', b.insulation ? `insulation ${b.insulation}` : ''].filter(Boolean).join(' · ');
    this.tip.innerHTML = `<b>${esc(b.name)}</b>${b.line ? ` · ${esc(b.line)}` : ''} · ${b.diet}${shell ? ' · ' + shell : ''}`;
    this.tip.style.display = 'block';
    const [x, y] = this.tipAt ?? [0, 0], wd = this.stage.clientWidth, tw = this.tip.offsetWidth;
    this.tip.style.left = `${Math.max(tw / 2 + 4, Math.min(wd - tw / 2 - 4, x))}px`;
    this.tip.style.top = `${Math.max(this.tip.offsetHeight + 14, y)}px`;
    if (changed) this.draw();
  }
}
customElements.define('climb-clip', ClimbClip);
