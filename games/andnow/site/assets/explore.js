// The Explore page: a run's atlas (site/bake/atlas.ts → /atlas/<seed>/) as a scrubbable tower of steps,
// with a population chart for time, a close-up and census of the chosen step, and the moments the
// reports describe pinned on the timeline.
const root = document.getElementById('explore');
const $ = (s) => root.querySelector(s);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const ticks = (t) => t >= 1e6 ? `${(t / 1e6).toFixed(t % 1e6 ? 2 : 0).replace(/\.?0+$/, '')} million` : fmt(t);
const stepName = (n) => n === 0 ? 'sea level' : n > 0 ? `step +${n}` : `step −${-n}`;
const stepShort = (n) => n === 0 ? '0' : n > 0 ? `+${n}` : `−${-n}`;

const RUNS = [
  { seed: 's4', name: 'Seed 4', note: 'divers who went to the sky' },
  { seed: 's2', name: 'Seed 2', note: 'the run that learned to look' },
  { seed: 's1', name: 'Seed 1', note: 'the long quiet, then sprinters' },
  { seed: 's3', name: 'Seed 3', note: 'sprinters and a deep colony' },
];
// What the reports describe, by run and tick.
const MOMENTS = {
  s4: [
    { t: 0, text: 'The founders on the thin band at sea level', href: '/guide/founders/' },
    { t: 100000, text: 'Hunters at step −1, already grazing', href: '/guide/hunters/' },
    { t: 500000, text: 'The breakout: sprinters reach the upper steps', href: '/chronicles/seed-4/' },
    { t: 2200000, text: 'Step +6 fills with the dying', href: '/studies/the-high-sink/' },
    { t: 2319000, text: 'Step +7, settled by lookers with seven points of insulation', href: '/world/' },
  ],
  s2: [
    { t: 800000, text: 'The breakout', href: '/chronicles/seed-2/' },
    { t: 2200000, text: 'Crawlers at step +2, as the doubled foot spread', href: '/studies/doubled-foot/' },
    { t: 2300000, text: 'A young line with two feet takes step +3', href: '/studies/two-feet/' },
  ],
  s1: [
    { t: 4700000, text: 'The breakout after 4.5 million quiet ticks', href: '/chronicles/' },
    { t: 7280000, text: 'Step −2 fills and step −3 gets its first visitors', href: '/studies/up-and-down/' },
  ],
  s3: [
    { t: 5700000, text: 'The breakout', href: '/chronicles/' },
  ],
};

let run = null, man = null, cur = 0, sel = null, playing = 0, showing = 0;
const frameCache = new Map();
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

// ---- runs
const seedsEl = $('.ex-seeds');
for (const r of RUNS) {
  const b = document.createElement('button');
  b.type = 'button'; b.role = 'tab'; b.dataset.seed = r.seed;
  b.innerHTML = `<b>${r.name}</b><span>${r.note}</span>`;
  b.onclick = () => load(r.seed);
  seedsEl.append(b);
}

async function frame(i) {
  const f = man.frames[i];
  if (!frameCache.has(f.json)) frameCache.set(f.json, fetch(`/atlas/${run}/${f.json}`).then((r) => r.json()));
  return frameCache.get(f.json);
}
function preload(i) {
  for (const k of [i + 1, i + 2]) if (man.frames[k]) frame(k).then((d) => { new Image().src = `/atlas/${run}/${d.map.file}`; new Image().src = `/atlas/${run}/${d.true.file}`; });
}

async function load(seed, t) {
  stop();
  run = seed;
  for (const b of seedsEl.children) b.setAttribute('aria-selected', b.dataset.seed === seed);
  try { man = await (await fetch(`/atlas/${seed}/manifest.json`)).json(); }
  catch { $('.ex-readout').textContent = 'This run is not in the atlas yet.'; return; }
  frameCache.clear();
  const nSteps = man.steps.from - man.steps.to + 1;
  const labels = $('.ex-labels'); labels.innerHTML = '';
  for (let n = man.steps.from; n >= man.steps.to; n--) {
    const d = document.createElement('button'); d.type = 'button'; d.textContent = stepShort(n); d.dataset.n = n;
    d.style.height = `${100 / nSteps}%`; d.onclick = () => pick(n);
    labels.append(d);
  }
  legend();
  moments();
  sel = null;
  await show(t == null ? man.frames.length - 1 : nearest(t));
}
const nearest = (t) => man.frames.reduce((b, f, i) => Math.abs(f.t - t) < Math.abs(man.frames[b].t - t) ? i : b, 0);

// ---- one moment
async function show(i) {
  cur = Math.max(0, Math.min(man.frames.length - 1, i));
  const me = ++showing, d = await frame(cur);
  if (me !== showing) return; // a later show() overtook this one
  $('.ex-map').src = `/atlas/${run}/${d.map.file}`;
  $('.ex-true').src = `/atlas/${run}/${d.true.file}`;
  const lo = d.board.stepLo, hi = d.board.stepHi;
  $('.ex-readout').innerHTML = `<b>Tick ${fmt(d.t)}</b><span>${fmt(d.alive)} alive</span><span>steps ${stepShort(lo)} to ${stepShort(hi)} open</span>` +
    (man.frames[cur].why ? `<span class="why">${man.frames[cur].why}</span>` : '');
  if (sel == null || sel < lo || sel > hi) sel = busiest(d);
  for (const b of $('.ex-labels').children) { const n = +b.dataset.n; b.classList.toggle('on', n === sel); b.disabled = n < lo || n > hi; }
  side(d);
  draw();
  preload(cur);
}
const busiest = (d) => d.steps.filter((s) => s.open).reduce((b, s) => (s.bodies > (b?.bodies ?? -1) ? s : b), null)?.n ?? 0;
function pick(n) { sel = n; show(cur); }
$('.ex-map').onclick = (e) => {
  const r = e.currentTarget.getBoundingClientRect(), nSteps = man.steps.from - man.steps.to + 1;
  pick(man.steps.from - Math.min(nSteps - 1, Math.floor((e.clientY - r.top) / r.height * nSteps)));
};

function side(d) {
  const s = d.steps.find((x) => x.n === sel);
  const need = sel > 0 ? `${sel} point${sel > 1 ? 's' : ''} of insulation` : sel < 0 ? `${-sel} point${sel < -1 ? 's' : ''} of armor` : 'no protection';
  $('.ex-steptitle').textContent = `${stepName(sel)[0].toUpperCase()}${stepName(sel).slice(1)}`;
  const crop = $('.ex-crop img'), cap = $('.ex-crop figcaption'), tb = $('.ex-stats tbody');
  if (!s || !s.open) { crop.hidden = true; cap.textContent = 'Not open yet.'; tb.innerHTML = ''; return; }
  if (s.crop) {
    crop.hidden = false; crop.src = `/atlas/${run}/${s.crop.file}`;
    crop.alt = `A ${s.crop.w} by ${s.crop.h} cell close-up of ${stepName(sel)}`;
    cap.textContent = `${s.crop.w} × ${s.crop.h} cells from its busiest part, one cell per pixel: ${fmt(s.crop.bodies)} bodies.`;
  } else { crop.hidden = true; cap.textContent = 'Nobody lives here yet.'; }
  const rows = [
    ['Needs', need],
    ['Bodies', s.bodies ? `${fmt(s.bodies)}${s.protected != null ? `, ${Math.round(s.protected * 100)}% protected enough` : ''}` : 'none'],
  ];
  if (s.bodies) {
    rows.push(['Programs', s.codeRows.filter((c) => c.share >= 0.01).map((c) => `<code>${esc(c.row)}</code> ${Math.round(c.share * 100)}%`).join(' · ')]);
    const m = s.median;
    rows.push(['Typical body', `${m.cells} cells, ${sel >= 0 ? `insulation ${m.insulation}` : `armor ${m.armor}`}, pace ${+m.pace.toFixed(1)}, ${fmt(m.age)} ticks old`]);
    const dt = s.diet, all = dt.plants + dt.meat + dt.both + dt.neither;
    if (all) rows.push(['Eats', `plants only ${pc(dt.plants, all)} · both ${pc(dt.both, all)} · the dead only ${pc(dt.meat, all)}`]);
  }
  rows.push(['Plants', `${Math.round(s.plantsStanding * 100)}% of spots standing`]);
  tb.innerHTML = rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('');
}
const pc = (a, b) => `${Math.round(100 * a / b)}%`;
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

function legend() {
  const L = man.legend, M = L.map ?? L, one = (c) => (Array.isArray(c?.[0]) ? c[0] : c);
  const sw = (c, t) => (c ? `<span><i style="background:rgb(${one(c).join(',')})"></i>${t}</span>` : '');
  $('.ex-legend').innerHTML = sw(L.insulated[0], 'insulation 1') + sw(L.insulated.at(-1), 'insulation 7') + sw(L.armored[0], 'armor 1') + sw(L.armored.at(-1), 'armor 7') +
    sw(L.meat, 'eats only the dead') + sw(M.air?.[0], 'air') + sw(M.water?.[0], 'water') + sw(M.plants, 'plants') + sw(M.dead, 'dead cells') + sw(M.rock, 'rock') + `<span><i class="hatch"></i>not open yet</span>`;
}

function moments() {
  const list = $('.ex-moments'); list.innerHTML = '';
  const pins = [...(MOMENTS[run] ?? []).map((m) => ({ ...m, kind: 'report' })),
    ...man.stepOpens.map((o, i, a) => ({ t: o.t, kind: 'open', text: openText(o, i ? a[i - 1] : man.frames[0]) }))].sort((a, b) => a.t - b.t);
  man.pins = pins;
  for (const p of pins) {
    const li = document.createElement('li');
    const go = document.createElement('button'); go.type = 'button'; go.className = 'mono'; go.textContent = `t ${fmt(p.t)}`;
    go.onclick = () => { stop(); show(nearest(p.t)); root.scrollIntoView({ behavior: 'smooth' }); };
    li.append(go, ` ${p.text}`);
    if (p.href) { const a = document.createElement('a'); a.href = p.href; a.textContent = 'read the report'; li.append(' · ', a); }
    li.dataset.kind = p.kind;
    list.append(li);
  }
}
function openText(o, before) {
  const lo = before.stepLo, hi = before.stepHi;
  return o.stepHi > hi ? `The world opens ${stepName(o.stepHi)}` : o.stepLo < lo ? `The world opens ${stepName(o.stepLo)}` : 'The world grows';
}

// ---- the population chart is the timeline
const canvas = $('.ex-chart canvas'), tip = $('.ex-tip');
function draw() {
  if (!man) return;
  const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
  const S = man.series, T = S.t[S.t.length - 1] || 1, A = Math.max(...S.alive) || 1, pad = 18;
  const x = (t) => (t / T) * (w - 2), y = (a) => h - pad - (a / A) * (h - pad - 8);
  g.font = '11px "IBM Plex Mono", monospace'; g.textBaseline = 'alphabetic';
  // grid: a few round ticks of time
  g.strokeStyle = css('--rule'); g.fillStyle = css('--ink-3'); g.lineWidth = 1;
  const step = T > 5e6 ? 1e6 : T > 2e6 ? 5e5 : 2.5e5;
  for (let t = 0; t <= T; t += step) { g.beginPath(); g.moveTo(x(t) + 0.5, 4); g.lineTo(x(t) + 0.5, h - pad); g.stroke(); g.fillText(t ? `${t / 1e6}M` : '0', Math.min(x(t) + 3, w - 24), h - 5); }
  // moments
  for (const p of man.pins ?? []) {
    g.strokeStyle = p.kind === 'open' ? css('--ink-3') : css('--stamp'); g.setLineDash(p.kind === 'open' ? [2, 3] : []);
    g.beginPath(); g.moveTo(x(p.t) + 0.5, 4); g.lineTo(x(p.t) + 0.5, h - pad); g.stroke();
  }
  g.setLineDash([]);
  // the line: bodies alive
  g.strokeStyle = css('--accent'); g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
  S.t.forEach((t, i) => (i ? g.lineTo(x(t), y(S.alive[i])) : g.moveTo(x(t), y(S.alive[i]))));
  g.stroke();
  g.fillStyle = css('--ink-3'); g.fillText(`${fmt(A)} alive`, 4, 14);
  // where we are
  const f = man.frames[cur];
  g.strokeStyle = css('--ink'); g.lineWidth = 2; g.beginPath(); g.moveTo(x(f.t), 2); g.lineTo(x(f.t), h - pad); g.stroke();
  g.fillStyle = css('--ink'); g.beginPath(); g.arc(x(f.t), y(f.alive), 4, 0, 7); g.fill();
}
function tAt(e) { const r = canvas.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * man.series.t.at(-1); }
let dragging = false;
canvas.addEventListener('pointerdown', (e) => { if (!man) return; dragging = true; canvas.setPointerCapture(e.pointerId); stop(); show(nearest(tAt(e))); });
canvas.addEventListener('pointermove', (e) => {
  if (!man) return;
  const t = tAt(e), S = man.series, k = Math.min(S.t.length - 1, Math.round(t / (S.t.at(-1) / (S.t.length - 1))));
  const pin = (man.pins ?? []).find((p) => Math.abs(p.t - t) < S.t.at(-1) / 120);
  tip.innerHTML = `t ${fmt(S.t[k])} · ${fmt(S.alive[k])} alive${pin ? `<br>${pin.text}` : ''}`;
  const r = canvas.getBoundingClientRect(); tip.style.left = `${e.clientX - r.left}px`; tip.hidden = false;
  if (dragging) { const n = nearest(t); if (n !== cur) show(n); }
});
canvas.addEventListener('pointerup', () => { dragging = false; });
canvas.addEventListener('pointerleave', () => { tip.hidden = true; });
tip.hidden = true;

// ---- play
const playBtn = $('.ex-play');
function stop() { if (playing) { clearTimeout(playing); playing = 0; } playBtn.textContent = '▶'; playBtn.setAttribute('aria-label', 'Play'); }
playBtn.onclick = () => {
  if (playing) return stop();
  if (cur >= man.frames.length - 1) show(0);
  playBtn.textContent = '❚❚'; playBtn.setAttribute('aria-label', 'Pause');
  const tick = async () => { if (cur >= man.frames.length - 1) return stop(); await show(cur + 1); playing = setTimeout(tick, 550); };
  playing = setTimeout(tick, 200);
};
document.addEventListener('keydown', (e) => {
  if (!man || e.target.closest('input, textarea')) return;
  if (e.key === 'ArrowRight') { stop(); show(cur + 1); } else if (e.key === 'ArrowLeft') { stop(); show(cur - 1); } else return;
  e.preventDefault();
});
new ResizeObserver(draw).observe(canvas);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);

const q = new URLSearchParams(location.search);
load(RUNS.some((r) => r.seed === q.get('run')) ? q.get('run') : 's4', q.has('t') ? +q.get('t') : null);
