// Lists every thing people can be shown doing and the animation behind it, and fails if any has none.
//   node tools/check_moves.mjs
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../src/', import.meta.url), src = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.js') && !f.endsWith('_data.js')).map((f) => [f, readFileSync(new URL(f, dir), 'utf8')]));
const have = new Set(); for (const m of src['chars.js'].matchAll(/\{ name: '(\w+)', dur|(?:rec|one|sat|still|rise)\('(\w+)', '/g)) have.add(m[1] || m[2]);
const asked = new Map(), add = (n, f) => { if (!asked.has(n)) asked.set(n, new Set()); asked.get(n).add(f); };
for (const [f, s] of Object.entries(src)) {
  if (f === 'chars.js' || f === 'lab.js') continue;
  for (const m of s.matchAll(/clip(?::| =) ([^;}\n]+)/g)) for (const q of m[1].matchAll(/(?<![=!]= )'(\w+)'/g)) add(q[1], f);
  for (const m of s.matchAll(/(?:glide|toolClip)\([^;]*?(?<![=!]= )'(\w+)'/g)) add(m[1], f);
  if (f === 'people.js') { const c = s.slice(s.indexOf('function choose('), s.indexOf('function hash(')); for (const m of c.matchAll(/return [^;]+;/g)) for (const q of m[0].matchAll(/'(\w+)'/g)) add(q[1], f); }
  if (f === 'moves.js') { const c = s.slice(s.indexOf('export function own(')); for (const m of c.matchAll(/(?:return|from\(|const w =) ?[^;]+;/g)) for (const q of m[0].matchAll(/'(\w+)'/g)) add(q[1], f); for (const m of s.slice(s.indexOf('FALLS')).matchAll(/'(\w+)'/g)) add(m[1], f); }
  if (f === 'routine.js') for (const m of s.matchAll(/const (STAND|SITS|TENSE) = [^;]+;/g)) for (const q of m[0].matchAll(/\['(\w+)'|, '(\w+)'/g)) add(q[1] || q[2], f);
}
for (const n of ['use', 'lie', 'at']) asked.delete(n); // kinds of place, not moves
const alias = new Set([...src['moves.js'].matchAll(/case '(\w+)':/g)].map((m) => m[1])); // moves.js turns these into one of several others
const missing = [...asked].filter(([n]) => !have.has(n) && !alias.has(n)), unused = [...have].filter((n) => !asked.has(n));
if (process.argv[2] === '-v') for (const [n, f] of [...asked].sort()) console.log(n.padEnd(12), [...f].join(' '));
console.log(`${have.size} animations, ${asked.size} asked for by the game, ${missing.length} missing${missing.length ? ': ' + missing.map(([n, f]) => `${n} (${[...f]})`).join(', ') : ''}`);
if (unused.length) console.log('never used:', unused.join(' '));
process.exit(missing.length ? 1 : 0);
