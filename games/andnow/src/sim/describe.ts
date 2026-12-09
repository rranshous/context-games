// How a body works, in words: follow its IP round the loop it runs (from where the IP is now, the
// way it's heading), keep a stack of what each value means rather than what it is, and say what
// each instruction does with them. Static: a branch (`_ | ?`) is followed one way and said so, and
// the loop is read on its second time round, since what one pass leaves on the stack feeds the next.
import { CONFIG, World } from './world';
import { DX, DY, glyphOf } from './glyphs';

/** A value on the stack: what it means, and its number when that's known. */
type V = { say: string; n?: number; kind?: 'type' | 'found' | 'dir' | 'dist' };
const DIR = ['east', 'south', 'west', 'north'];
// What LOOK reports (T_NOTHING … T_SPEED), and SCAN's targets (T_RESOURCE is either plant).
const THING = ['nothing', 'a wall', 'another body', 'a dead cell', 'a plant', 'a plant', 'a plant'];

export interface BodyStory {
  row: string;          // the code row (frame row 0, fat left out): the species name the reports use
  loop: string;         // the working glyphs the IP runs, in order
  heading: string;      // the way the IP runs at the loop's start
  fat: number;          // no-op cells on the loop (each costs a tick)
  steps: string[];      // what each working instruction of the loop does
  gist: string[];       // senses, moves, eats, breeds, protection: the short version
  idle: string;         // cells the IP never reaches, by kind
}

export function describeBody(world: World, id: number): BodyStory | null {
  const wr = world.warrior(id);
  if (!wr?.alive) return null;
  const cells = world.cellsOf(id), W = world.w;
  if (!cells.length) return null;
  const mine = (x: number, y: number) => y >= 0 && y < world.h && world.ownerOf(world.idx(x, y)) === id;
  const at = (x: number, y: number) => glyphOf(world.code[world.idx(x, y)]);
  // The IP's next cell: the next of my cells along its row or column, round to the far end if need be (as World.advance).
  const next = (x: number, y: number, d: number): [number, number] => {
    const span = d % 2 === 0 ? W : world.h;
    for (let k = 1; k <= span; k++) {
      const nx = world.wx(x + DX[d] * k), ny = y + DY[d] * k;
      const yy = ((ny % world.h) + world.h) % world.h;
      if (mine(nx, yy)) return [nx, yy];
    }
    return [x, y];
  };

  // Walk the loop: from the IP until a (cell, direction) repeats. Branches take their 0 way.
  type Step = { x: number; y: number; g: string; d: number };
  const path: Step[] = [], seen = new Map<string, number>();
  let x = wr.ipX, y = wr.ipY, d = wr.dir & 3, branchy = false, start = 0;
  for (let k = 0; k < 200; k++) {
    const key = `${x},${y},${d}`;
    if (seen.has(key)) { start = seen.get(key)!; break; }
    seen.set(key, path.length);
    const g = at(x, y);
    path.push({ x, y, g, d });
    if (g === '>') d = 0; else if (g === 'v') d = 1; else if (g === '<') d = 2; else if (g === '^') d = 3;
    else if (g === 'r') d = (d + 2) % 4; else if (g === '[') d = (d + 3) % 4; else if (g === ']') d = (d + 1) % 4;
    else if (g === '_') { d = 0; branchy = true; } else if (g === '|') { d = 1; branchy = true; } else if (g === '?') branchy = true;
    [x, y] = next(x, y, d);
    if (g === '#' || g === "'") [x, y] = next(x, y, d); // (skip the next cell)
  }
  // (Start the loop at its westmost working cell on the code row, where a reader would: the
  // second pass below reads it in its steady state, so where it starts is only how it's told.)
  let loop = path.slice(start);
  const xr0 = cells[0] % W, relx = (s: Step) => xr0 + world.dxw(s.x, xr0);
  const first = loop.reduce((b, s, k) => (s.g !== '.' && s.y === wr.oy && (b < 0 || relx(s) < relx(loop[b])) ? k : b), -1);
  if (first > 0) loop = loop.slice(first).concat(loop.slice(0, first));

  // Read it twice over with a symbolic stack; keep the words from the second pass.
  let stack: V[] = [];
  const pop = (): V => stack.pop() ?? { say: '0', n: 0 };
  const push = (v: V) => { stack.push(v); if (stack.length > CONFIG.stackMax) stack.shift(); };
  const num = (v: V) => v.n;
  // (Each key is spelled out the first time it's needed in a pass.)
  let keyed = new Set<string>();
  const key = (k: string, text: string) => (keyed.has(k) ? '' : (keyed.add(k), ` (${text})`));
  const dirOf = (v: V): string => {
    if (v.n !== undefined) return DIR[((v.n % 4) + 4) % 4];
    if (v.kind === 'dir') return v.say;
    if (v.kind === 'type') return `a way set by ${v.say}${key('type', 'nothing → east, wall → south, a body → west, a dead cell → north, a plant → east or south')}`;
    if (v.kind === 'found') return `east if it found nothing, south if it did`;
    return `a way set by ${v.say}${key('mod', 'counted round: 0 east, 1 south, 2 west, 3 north')}`;
  };
  const t = wr.traits ?? world.traitsOf(wr);
  const diet = t.plants && t.meat ? 'plants and meat (60% of each)' : t.meat ? 'meat only: dead cells' : t.plants ? 'plants only' : 'nothing it can digest';
  let steps: string[] = [];
  for (let pass = 0; pass < 2; pass++) {
    steps = []; keyed = new Set();
    const sayIt = (g: string, s: string) => steps.push(`<b>${g}</b> ${s}`);
    for (let k = 0; k < loop.length; k++) {
      const { g } = loop[k];
      if (g >= '0' && g <= '9') { push({ say: g, n: +g }); continue; }
      switch (g) {
        case 'C': sayIt(g, `eats every plant or dead cell touching its body (it digests ${diet})`); break;
        case 'L': { const v = pop(); sayIt(g, `looks ${dirOf(v)}, up to ${CONFIG.sight} cells`); push({ say: 'how far off the thing it saw is', kind: 'dist' }); push({ say: 'what it saw', kind: 'type' }); break; }
        case 'S': { const v = pop(); const what = v.n !== undefined ? THING[v.n] ?? `type ${v.n}` : 'thing'; sayIt(g, `scans for the nearest ${what === 'another body' ? 'body not of its own line' : what.replace(/^an? /, '')}${v.n === undefined ? ` of a kind set by ${v.say}` : ''} it can see`); push({ say: `the way to that ${what.replace(/^an? /, '')} (east–west)` }); push({ say: `the way to it (north–south)` }); push({ say: 'whether it found one', kind: 'found' }); break; }
        case 'R': { pop(); pop(); push({ say: 'the code of a cell it read' }); sayIt(g, 'reads the code of a cell near it'); break; }
        case 'T': { const dy = pop(), dx = pop();
          // (A spot of 0, 0 gives a random way each time; other known numbers give a fixed way.)
          if (dx.n !== undefined && dy.n !== undefined) {
            const way = dx.n === 0 && dy.n === 0 ? 'a random way' : Math.abs(dx.n) >= Math.abs(dy.n) ? DIR[dx.n > 0 ? 0 : 2] : DIR[dy.n > 0 ? 1 : 3];
            push({ say: way, kind: 'dir' }); sayIt(g, way === 'a random way' ? `turns that into a direction: a random one each time, since both values it aims by are 0` : `turns that into a direction: ${way}`); break;
          }
          const toward = /way to (that|it)/.test(dx.say + dy.say) ? `the ${dx.say.replace(/^the way to (that )?/, '').replace(/ \(.*/, '')}` : `the spot set by ${dx.say} and ${dy.say}`; push({ say: `toward ${toward}`, kind: 'dir' }); sayIt(g, `turns that into a direction: toward ${toward}`); break; }
        case 'M': { const v = pop(); sayIt(g, `moves its whole body one step ${dirOf(v)}, if the way is clear`); break; }
        case 'A': { const v = pop(); sayIt(g, `oozes: its rearmost cell flows round to its front, ${dirOf(v)}`); break; }
        case 'F': { pop(); pop(); const v = pop(); sayIt(g, `flows one of its cells a step ${dirOf(v)}`); break; }
        case 'X': pop(); pop(); pop(); pop(); sayIt(g, 'swaps the code of two of its own cells'); break;
        case 'G': { const v = pop(); sayIt(g, `grows a fat cell ${dirOf(v)}, if it has room to (max size ${Math.floor(wr.maxSize)})`); break; }
        case 'D': { const v = pop(); sayIt(g, `divides: copies itself ${dirOf(v)}, once its max size is 3× its cells (copies can mutate)`); break; }
        case 'B': if (!stack.length) sayIt(g, 'bites the nearest foreign cell holding a glyph it lacks'); else { pop(); pop(); sayIt(g, 'bites a foreign cell at a spot off its stack'); } break;
        case 'W': { const c = pop(); pop(); pop(); sayIt(g, `writes ${c.n !== undefined ? `'${glyphOf(c.n)}'` : c.say} into a cell within 2 of it (its own or another body's)`); break; }
        case 's': push({ say: 'its cell count' }); break;
        case 'm': push({ say: 'its max size' }); break;
        case 'f': push({ say: 'its speed' }); break;
        case 'd': push({ say: 'the way it faces', kind: 'dir' }); break;
        case 'e': push({ say: 'whether its last action worked' }); break;
        case 'y': { const v = pop(); push({ say: `a random number below ${v.n ?? v.say}` }); break; }
        case ':': { const v = pop(); push(v); push(v); break; }
        case '\\': { const b = pop(), a = pop(); push(b); push(a); break; }
        case '$': pop(); break;
        case 'o': { const b = pop(), a = pop(); push(a); push(b); push(a); break; }
        case '+': case '-': case '*': case '/': case '%': case '`': case '=': {
          const b = pop(), a = pop(), p = num(a), q = num(b);
          const n = p === undefined || q === undefined ? undefined
            : g === '+' ? p + q : g === '-' ? p - q : g === '*' ? p * q : g === '/' ? (q ? Math.trunc(p / q) : 0) : g === '%' ? (q ? p % q : 0) : g === '`' ? +(p > q) : +(p === q);
          push(n !== undefined ? { say: String(n), n } : { say: `${a.say} ${g === '`' ? '>' : g === '=' ? '==' : g} ${b.say}` });
          break;
        }
        case '!': { const v = pop(); push(v.n !== undefined ? { say: String(+!v.n), n: +!v.n } : { say: `not ${v.say}` }); break; }
        case "'": push({ say: 'a glyph code' }); break;
        case '_': { const v = pop(); sayIt(g, `turns east if ${v.say} is 0, else west (read here as east)`); break; }
        case '|': { const v = pop(); sayIt(g, `turns south if ${v.say} is 0, else north (read here as south)`); break; }
        case '?': sayIt(g, 'turns a random way (read here as straight on)'); break;
        case '@': sayIt(g, 'dies (the poison glyph)'); break;
        case '>': case '<': case '^': case 'v': case 'r': case '[': case ']': sayIt(g, `turns its IP ${g === 'r' ? 'round' : g === '[' ? 'left' : g === ']' ? 'right' : DIR['>v<^'.indexOf(g)]}`); break;
        default: break; // (no-ops: fat, K, I and the chemistry glyphs; # skips)
      }
    }
  }

  // The code row the reports use, and what the IP never runs.
  const row = codeRow(world, id);
  const ran = new Set(loop.map((s) => world.idx(s.x, s.y)));
  const idle = new Map<string, number>();
  for (const c of cells) if (!ran.has(c)) { const g = glyphOf(world.code[c]); idle.set(g, (idle.get(g) ?? 0) + 1); }
  const NAMES: Record<string, string> = { '.': 'fat', I: 'insulation', K: 'armor', x: 'doublers', '~': 'flippers', n: 'weightless-makers', M: 'feet', B: 'jaws' };
  const idleList = [...idle].sort((a, b) => b[1] - a[1]), shown = idleList.slice(0, 6);
  const idleText = shown.map(([g, n]) => `${n} ${g === '.' ? '' : `'${g}' `}${NAMES[g] ?? ''}`.trim()).join(', ')
    + (idleList.length > shown.length ? `, and ${idleList.slice(6).reduce((a, [, n]) => a + n, 0)} other cells` : '');

  // The gist.
  const has = (g: string) => loop.some((s) => s.g === g);
  const gist: string[] = [];
  const senses = [has('L') && 'looks', has('S') && 'scans', has('R') && 'reads cells'].filter(Boolean);
  gist.push(senses.length ? `senses: ${senses.join(', ')}` : 'senses nothing: it runs blind');
  gist.push(has('M') || has('A') ? `moves (pace ${t.pace.toFixed(2)})` : 'never moves on its own');
  gist.push(`eats ${diet}${has('C') ? '' : has('B') ? ', by biting' : ': but its loop has no C, so it never collects'}`);
  if (t.meat && !has('B')) gist.push('its B is off the loop: it never bites, it just has the taste for meat, so it lives on the dead');
  gist.push(has('D') ? 'breeds by dividing' : has('G') ? 'grows but never divides' : 'never divides');
  // Where it can live: insulation covers Frozen's cold plus a level per altitude step; armor covers Scorched's heat.
  const maxCold = Math.max(...world.board.ring!.cold), maxHeat = Math.max(...world.board.ring!.heat), top = CONFIG.levels - 1;
  const lvl = (need: number) => Math.min(top, t.insulation - need);
  const where = [`Temperate and Barren up to level ${lvl(0)}`];
  if (t.insulation >= maxCold) where.push(`Frozen's heart up to level ${lvl(maxCold)}`); else where.push(`Frozen's edge only (its heart needs ${maxCold} insulation)`);
  where.push(t.armor >= maxHeat ? `Scorched's heart up to level ${lvl(0)}` : `${t.armor ? "Scorched's edge only" : 'no Scorched'} (its heart needs ${maxHeat} armor)`);
  gist.push(`armor ${t.armor}, insulation ${t.insulation}${lvl(0) < 0 ? '' : `: safe in ${where.join('; ')}`}`);
  if (branchy) gist.push('its loop branches, so this reads one way through it');
  const fat = loop.filter((s) => s.g === '.').length;
  return { row: row || '(none)', loop: loop.map((s) => s.g).filter((g) => g !== '.').join(' '), heading: DIR[loop[0]?.d ?? 0], fat, steps, gist, idle: idleText };
}

/** A body's code row: its frame's row 0, fat left out, west to east (the species name the ecology reports use). */
export function codeRow(world: World, id: number): string {
  const cells = world.cellsOf(id), W = world.w, oy = world.warrior(id).oy;
  if (!cells.length) return '';
  const xr = cells[0] % W, rel = (c: number) => xr + world.dxw(c % W, xr);
  return cells.filter((c) => ((c / W) | 0) === oy && world.code[c] !== 0).sort((a, b) => rel(a) - rel(b)).map((c) => glyphOf(world.code[c])).join('');
}
