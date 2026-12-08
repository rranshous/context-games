// Raw material for the watch's species descriptions: for each common code row in a checkpoint, the
// loops its bodies run (describeBody on a sample), grouped by loop and gist, with how many share each.
//   node dist/stories.mjs <checkpoint.andnow.gz> [--top 10] [--sample 60] [--random N]
// --random N also decodes N bodies picked evenly through the living, for runs whose rows are mostly unique.
import { readSave } from './readsave';
import { codeRow, describeBody } from './sim/describe';
import { loadWorld } from './sim/save';
import type { World } from './sim/world';

const args = process.argv.slice(2);
const flag = (k: string, d: string) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const TOP = Number(flag('--top', '10')), SAMPLE = Number(flag('--sample', '60')), RANDOM = Number(flag('--random', '0'));
const src = args[0];
if (!src) { console.log('usage: node dist/stories.mjs <checkpoint.andnow.gz> [--top 10] [--sample 60] [--random N]'); process.exit(1); }

const world = loadWorld(await readSave(src), true) as World;
const living = world.living(), rows = new Map<string, number[]>();
for (const w of living) { const r = codeRow(world, w.id); (rows.get(r) ?? rows.set(r, []).get(r)!).push(w.id); }
console.log(`# ${src}: t${world.t}, ${living.length} alive\n`);
for (const [row, ids] of [...rows].sort((a, b) => b[1].length - a[1].length).slice(0, TOP)) {
  console.log(`## ${row}: ${ids.length} (${(100 * ids.length / living.length).toFixed(1)}%)`);
  // An even sample through the row, grouped by what its bodies do.
  const groups = new Map<string, { n: number; text: string }>(), step = Math.max(1, Math.floor(ids.length / SAMPLE));
  let seen = 0;
  for (let k = 0; k < ids.length; k += step) {
    const s = describeBody(world, ids[k]);
    if (!s) continue;
    seen++;
    const key = `${s.loop} | ${s.gist.filter((g) => !g.startsWith('armor')).join(' · ')}`;
    const g = groups.get(key) ?? groups.set(key, { n: 0, text: `loop (${s.heading}) ${s.loop}\n${s.steps.map((t, i) => `  ${i + 1}. ${t.replace(/<\/?b>/g, '`')}`).join('\n')}\n  gist: ${s.gist.join(' · ')}\n  off the loop: ${s.idle}` }).get(key)!;
    g.n++;
  }
  for (const g of [...groups.values()].sort((a, b) => b.n - a.n).slice(0, 3)) console.log(`- ${g.n} of ${seen} sampled:\n${g.text}`);
  console.log();
}
if (RANDOM) {
  console.log(`## ${RANDOM} bodies picked evenly through the living`);
  for (let k = 0; k < RANDOM; k++) {
    const id = living[Math.floor((k + 0.5) * living.length / RANDOM)].id, s = describeBody(world, id);
    if (!s) continue;
    console.log(`- ${id}, row ${s.row}, ${world.cellsOf(id).length} cells: loop (${s.heading}) ${s.loop}\n${s.steps.map((t, i) => `  ${i + 1}. ${t.replace(/<\/?b>/g, '`')}`).join('\n')}\n  gist: ${s.gist.join(' · ')}\n  off the loop: ${s.idle}`);
  }
}
