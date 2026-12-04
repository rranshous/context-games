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
    .replace('{{body}}', marked.parse(body))
    .replace('{{bodyclass}}', meta.class ?? '');
  const dir = join(out, path); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
}
cpSync(join(here, 'assets'), join(out, 'assets'), { recursive: true });
cpSync(join(here, 'web', 'climb-clip.js'), join(out, 'assets', 'climb-clip.js'));
// Clips are baked into runs/site/clips (untracked); the site carries the ones its pages use.
const clips = join(here, '..', 'runs', 'site', 'clips');
if (existsSync(clips)) cpSync(clips, join(out, 'clips'), { recursive: true });
// Survey images the pages reuse.
cpSync(join(here, '..', 'docs', 'img'), join(out, 'img'), { recursive: true });
console.log(`built ${pages.length} pages into ${out}`);
