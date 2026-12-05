// Builds theclimb.site into site/dist: each pages/*.md (a small header of `key: value` lines, then
// markdown) goes through the one template; assets/, the clip player and the clips are copied beside.
// Raw HTML passes through, so a page can place <climb-clip> boxes and figures where it likes.
//   node site/build.mjs            (then: cd site/dist && python3 -m http.server 8791)
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const here = dirname(fileURLToPath(import.meta.url)), out = join(here, 'dist');
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });

// The site's sections, in the order the header shows them.
const nav = [['/world/', 'The world'], ['/creatures/', 'Reading a creature'], ['/guide/', 'Field guide'], ['/chronicles/', 'Chronicles'], ['/studies/', 'Field studies'], ['/explore/', 'Explore'], ['/methods/', 'Methods'], ['/about/', 'About']];
const template = readFileSync(join(here, 'template.html'), 'utf8');

// Every page is a numbered report: sections take whole numbers, their pages a decimal after.
const order = ['index', 'world', 'creatures', 'guide', 'chronicles', 'studies', 'explore', 'methods', 'about'];
const sub = { guide: ['founders', 'sprinters', 'lookers', 'crawlers', 'giants', 'husks', 'mutants', 'hunters'], chronicle: ['s4', 's2'],
  study: ['cold', 'high-sink', 'up-and-down', 'doubled-foot', 'two-feet', 'kin', 'pace', 'no-hunters'] };
const parent = { guide: 'guide', chronicle: 'chronicles', study: 'studies' };
function reportNo(name) {
  const i = order.indexOf(name);
  if (i >= 0) return String(i).padStart(2, '0');
  const [, kind, rest] = name.match(/^(guide|chronicle|study)-(.*)$/) ?? [];
  if (!kind) return '';
  const j = sub[kind].indexOf(rest);
  return `${String(order.indexOf(parent[kind])).padStart(2, '0')}.${j >= 0 ? j + 1 : sub[kind].length + 1}`;
}
// The kicker line ("Field study · seed 4 · 1.8 to 2.32 million ticks") becomes the report's slip,
// stamped open when the page leaves a question open, filed otherwise.
function slip(html, no) {
  return html.replace(/<p class="kicker">([\s\S]*?)<\/p>/, (_, k) => {
    const open = /class="note open"/.test(html);
    const fields = k.split(' · ').map((x) => `<span>${x}</span>`).join('');
    return `<div class="slip">${no ? `<span class="no">Report ${no}</span>` : ''}${fields}<span class="stamp${open ? ' open' : ''}">${open ? 'Open questions' : 'Filed'}</span></div>`;
  });
}
// Lone images become plates, and every plate and recording is numbered in page order.
function plates(html) {
  let plate = 0, rec = 0;
  html = html.replace(/<p>(<img [^>]*>)<\/p>/g, '<figure>$1</figure>');
  return html.replace(/<figure>|<climb-clip /g, (m) => m === '<figure>' ? `<figure class="plate" data-plate="Plate ${++plate}">` : `<climb-clip label="Recording ${++rec}" `);
}

const pages = readdirSync(join(here, 'pages')).filter((f) => f.endsWith('.md'));
for (const f of pages) {
  const src = readFileSync(join(here, 'pages', f), 'utf8');
  const [, head, body] = src.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [null, '', src];
  const meta = Object.fromEntries(head.split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  const path = meta.path ?? `/${f.replace(/\.md$/, '')}/`;
  const html = template
    .replaceAll('{{title}}', meta.title ? `${meta.title} · The Climb` : 'The Climb')
    .replaceAll('{{description}}', meta.description ?? '')
    .replace('{{nav}}', nav.map(([h, t]) => `<a href="${h}"${path.startsWith(h) ? ' aria-current="page"' : ''}>${t}</a>`).join(''))
    .replace('{{body}}', plates(slip(marked.parse(body), reportNo(f.replace(/\.md$/, '')))))
    .replace('{{bodyclass}}', meta.class ?? '');
  const dir = join(out, path); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
}
cpSync(join(here, 'assets'), join(out, 'assets'), { recursive: true });
cpSync(join(here, 'web', 'climb-clip.js'), join(out, 'assets', 'climb-clip.js'));
// Clips are baked into runs/site/clips (untracked); the site carries the ones its pages use.
const clips = join(here, '..', 'runs', 'site', 'clips');
if (existsSync(clips)) cpSync(clips, join(out, 'clips'), { recursive: true });
// The Explore page's atlas (site/bake/atlas.ts bakes it into runs/site/atlas, untracked): the
// frames and manifests, not the baker's own peek and plan files.
const atlas = join(here, '..', 'runs', 'site', 'atlas');
if (existsSync(atlas)) cpSync(atlas, join(out, 'atlas'), { recursive: true, filter: (p) => !/(peek|plan)\.json$/.test(p) });
// Survey images the pages reuse.
cpSync(join(here, '..', 'docs', 'img'), join(out, 'img'), { recursive: true });
// Workers assets serve /404.html for any path that isn't there.
if (existsSync(join(out, '404', 'index.html'))) cpSync(join(out, '404', 'index.html'), join(out, '404.html'));
console.log(`built ${pages.length} pages into ${out}`);
