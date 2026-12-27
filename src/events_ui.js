// The Events panel: what is going on right now (click to go there), and a list of things to set off yourself.
// Everything on it is something that can also happen on its own.
import { W, CFG } from './state.js';
import { C, RP, locName, insideBuilding } from './city.js';
import { ensure } from './indoor.js';
import { hordeAt, infectAt } from './response.js';
import { cause } from './moments.js';
import { battle, slip, nameOf } from './bridges.js';
import { addEvent } from './state.js';

const P = (d) => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const I = {
  horde: P('M7 3.500a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600zM17 3.500a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600zM12 7a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5zM2.500 18c0-5 1.500-8.500 4.500-8.500.8 0 1.500.2 2 .7C7.300 12 6.500 14.500 6.500 18zM21.500 18c0-5-1.500-8.500-4.500-8.500-.8 0-1.500.2-2 .7 1.700 1.800 2.500 4.300 2.500 7.800zM7.500 21c0-5 1.500-8 4.500-8s4.500 3 4.500 8z'),
  bite: P('M12 2.500 20.500 9l-1.700.300V21h-5.300v-5.500h-3V21H5.200V9.300L3.500 9zM12 7.200c-1.500 0-2.600 1-2.600 2.500 0 .9.400 1.500 1 1.900v1.200h3.200v-1.200c.6-.4 1-1 1-1.900 0-1.500-1.100-2.500-2.600-2.500z'),
  siege: P('M3.500 4h3.300v2.500H10V4h4v2.500h3.200V4h3.300v7l-1.700 1.300V21h-4.600v-4.500c0-1.500-.7-2.300-2.200-2.300s-2.200.8-2.200 2.300V21H5.200v-8.700L3.500 11z'),
  bridge: P('M2 8.500h20v2.700h-1.600V19h-3.200v-3.600c0-3-2-4.700-5.200-4.700s-5.200 1.700-5.200 4.700V19H3.600v-7.800H2zM3.500 5h1.800v3H3.500zM18.700 5h1.800v3h-1.800z'),
  cross: P('M9 3a2.200 2.200 0 1 1 0 4.400A2.200 2.200 0 0 1 9 3zM6 21l1.400-6.400L6 13V9.800C6.300 8.500 7.500 8 9 8c1.800 0 2.500.8 3.200 2.200l2.300 1.300-.8 1.600-2.700-1.200-.4 2 2.200 2.300.7 4.800h-2.300l-.9-3.900-1.700-1.500L8.300 21zM15.500 15.500l1.200 2.200 2.300.300-1.700 1.600.4 2.400-2.200-1.200-2.200 1.200z'),
  fire: P('M12.600 2.300c.6 3.100 5.900 5.800 5.900 11.500 0 4.200-2.900 7.200-6.500 7.200s-6.500-2.800-6.500-6.700c0-2.700 1.500-4.500 2.600-6.300.4 1.300 1 2 1.800 2.400-.2-3.200.7-6.200 2.700-8.100z'),
  blast: P('M12 1.500l2 5.300 5-2.800-1.800 5.300 5.300 1.700-5 2.700 3 4.800-5.600-1L13.600 23l-2.300-5-4.600 3 .5-5.500L1.500 15l4.300-3.300L2.500 7l5.600.7z'),
  heli: P('M2 4.500h20v1.700h-9v1.900c3.700.4 6 2.700 6 6 0 1.700-1 2.700-3 2.700H9.700C7.500 16.800 6 15 5.500 12.500L2 11V8.500l5 .8c1-.8 2.300-1.200 3.800-1.300V6.200H2zM7 19h13v1.700H7z'),
  plane: P('M12 1.500c1 0 1.600 1.300 1.600 3V9l8.400 5v2.400l-8.400-2.400v4.700l2.600 2V22L12 20.800 7.800 22v-1.300l2.600-2V14L2 16.400V14l8.400-5V4.500c0-1.700.6-3 1.600-3z'),
  dark: P('M12 2.500c3.700 0 6.300 2.500 6.300 6 0 2.400-1.200 3.800-2.200 5.200-.6.800-.9 1.500-1 2.600H8.900c-.1-1.100-.4-1.800-1-2.600-1-1.400-2.200-2.800-2.200-5.200 0-3.500 2.600-6 6.300-6zM9 17.700h6v3.600H9zM3 21 20 3l1.200 1.200L4.200 22.200z'),
  inside: P('M4 21V6.500l8-4 8 4V21h-5v-6.500H9V21zM12 6.500l-2 3.300h1.300L10.600 13l3.400-4.200h-1.500l1-2.300z'),
  air: P('M10.500 2h3v3.500h3L15 8v7.500L12 22l-3-6.500V8L7.500 5.500h3z'),
  drop: P('M12 2c5 0 8.500 3 9 7h-4.200L13 14.500h4V22H7v-7.500h4L7.200 9H3c.5-4 4-7 9-7z'),
  army: P('M12 2.500c4.200 0 7 2.700 7.500 6.700l1.500.8v1.800h-3.500v3c0 3.300-2.300 6-5.500 6.700-3.200-.7-5.500-3.400-5.500-6.700v-3H3V10l1.500-.8C5 5.200 7.800 2.500 12 2.500z'),
  cop: P('M12 2.500 20 5.300v5.900c0 5-3.300 8.700-8 10.500-4.700-1.800-8-5.500-8-10.500V5.300z'),
  car: P('M5 10.500 7 5.500h10l2 5 2 1.500v6h-2.500v2H16v-2H8v2H5.500v-2H3v-6zM8.300 7.300 7.200 10.500h9.600l-1.100-3.200zM6.500 13a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600zm11 0a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600z'),
  boat: P('M2.500 13.500h19L19 18.500c1 .2 1.800.6 3 .6v1.800c-2.500 0-3-1-5-1s-2.500 1-5 1-3-1-5-1-2.500 1-5 1v-1.800c1.200 0 2-.4 3-.6zM11 3l7 8.500h-7zM9.500 6v5.500H5.500z'),
  walk: P('M13 2.500a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400zM8 8.500 12 7.500c1.500 0 2.200.7 2.700 2l1 1.800 2.800.8-.5 1.900-3.700-1.200-.9-1.300-.6 3.300 2.400 2.300 1.300 4.900h-2.300l-1.300-4-2.700-2.300-1.200 3L6 22l-1.700-1.300 3-3.500L9 10.300l-1 .5-.7 3H5.400z'),
  noise: P('M3 9h4l6-5v16l-6-5H3zM15.500 8.500c1.300 1 2 2.100 2 3.500s-.7 2.500-2 3.500zM17.500 5c2.400 1.700 3.700 4 3.700 7s-1.300 5.300-3.700 7l-1-1.400c1.900-1.400 2.900-3.300 2.900-5.600s-1-4.200-2.900-5.600z'),
  bar: P('M2 6h20v5h-2v9h-2.500v-3h-11v3H4v-9H2zM4.500 7.500 3.500 9.500h3l1-2zM10 7.500l-1 2h3l1-2zM15.500 7.500l-1 2h3l1-2zM6.500 11v4h11v-4z'),
};
// place: you choose where. hint: what the line at the top says while you do
const LIST = [
  ['The infected'],
  ['outbreak', 'bite', 'Outbreak in a building', 'Three people in there have been bitten', 'Click a building. Three people inside have been hiding a bite.'],
  ['big', 'horde', 'Great horde', 'Everything nearby gathers and marches', 'Click where the horde should go.'],
  ['outside', 'horde', 'A horde from outside', 'Walks in along the road from the next town', 'Click the streets they should head for.'],
  ['siege', 'siege', 'Siege of a stronghold', 'They all turn on one wall'],
  ['bridge', 'bridge', 'Battle for a bridge', 'They come down to the river'],
  ['slip', 'cross', 'Someone bitten crosses the river', 'Nobody will notice'],
  ['infect', 'cross', 'Infect one person', '', 1], ['horde', 'horde', 'Twelve infected', '', 1], ['lure', 'noise', 'Car alarm', 'Hordes come to the noise', 1],
  ['Disasters'],
  ['fire', 'fire', 'Fire that spreads', 'Roof to roof, block to block', 'Click where the fire should start.'],
  ['gasmain', 'blast', 'Gas main explosion', 'A row of buildings goes up', 'Click a street to blow up the gas main under it.'],
  ['heli', 'heli', 'Helicopter crash', 'Spins in and burns', 'Click where the helicopter should come down.'],
  ['plane', 'plane', 'Plane crash', 'A passenger jet comes down along a street', 'Click a street. A plane will come down along it.'],
  ['dark', 'dark', 'City-wide blackout', 'Every light in the city'],
  ['shelter', 'inside', 'A safe place falls from inside', 'The fullest shelter there is'],
  ['air', 'air', 'Airstrike', 'Collateral is likely', 1],
  ['Help'],
  ['push', 'army', 'The army comes back', 'They try to take a few streets and hold them', 'Click the streets the army should take back.'],
  ['drop', 'drop', 'Supply drop', 'Everyone nearby will want it', 'Click a street. A helicopter will drop food and water there.'],
  ['rescue', 'heli', 'Rooftop rescue', 'Lifts survivors off a roof', 1],
  ['patrol', 'cop', 'Police patrol', '', 1], ['swat', 'cop', 'SWAT team', '', 1], ['heavy', 'cop', 'Heavy SWAT', '', 1], ['guard', 'army', 'National Guard squad', '', 1], ['mech', 'army', 'Humvee with a gun', '', 1],
  ['Survivors'],
  ['convoy', 'car', 'Convoy out of the city', 'Three vehicles and a full tank'],
  ['boats', 'boat', 'Boats on the river', 'Twenty places, no second trip'],
  ['walk', 'walk', 'A group walks out', 'Along the back streets'],
  ['Block a street'],
  ['saw', 'bar', 'Police barricades', '', 1], ['fence', 'bar', 'Steel fence', '', 1], ['jersey', 'bar', 'Concrete barriers', '', 1],
];
export const EVENT_TOOLS = Object.fromEntries(LIST.filter((l) => typeof l[4] === 'string').map(([k, , label, , hint]) => [k, { label, hint }]));
const NOT = {
  siege: 'There is no stronghold left to attack, or not enough infected near one.', bridge: 'There is no bridge left, or not enough infected near the river.', slip: 'There is no bridge left to cross.', dark: 'The power is already out everywhere.', shelter: 'There is no full shelter left.',
  convoy: 'Nobody is in a state to drive out right now.', boats: 'There is nobody left near the river, or the boats are already there.', walk: 'Nobody near the edge of the city is ready to go.', push: 'The army is already fighting somewhere.', drop: 'There is no street there.', fire: 'There is nothing there to burn.', gasmain: 'There is nothing there.', outbreak: 'Nobody is in there.', outside: 'There is no way in from there. Try another street.', big: 'It takes more infected than that.',
};
function outbreak(x, z) {
  const b = insideBuilding(x, z) || near(x, z); if (!b || b.occ < 1) return false; W.p0 = true; if (W.outbreakT < 0) { W.outbreakT = W.t; W.outbreakClock = W.clock; }
  let n = Math.min(3, b.occ); if (!b.draw || b.door.wx === undefined) { for (let k = 0; k < n; k++) b.pend.push({ pid: -1, t: 2 + k * 3 }); } else { ensure(b); const L = b.sc ? b.sc.civ : []; for (const c of L) if (n > 0 && !(c.bite > 0)) { c.bite = 3 + n * 3; n--; } for (; n > 0; n--) b.pend.push({ pid: -1, t: 2 + n * 3 }); }
  addEvent(b.door.x, b.door.z, 10); W.banner = { text: 'It starts again', sub: `Inside ${b.name || `a building on ${locName(b.door.x, b.door.z)}`}.`, t: 4, at: { x: b.door.x, z: b.door.z } }; W.timeline.push({ clock: W.clock, text: `An outbreak begins inside ${b.name || `a building on ${locName(b.door.x, b.door.z)}`}` }); return true;
}
const near = (x, z) => { let r = null, bd = 45 * 45; for (const b of C.buildings) { if (!b.door || b.collapsed) continue; const d = (b.door.x - x) ** 2 + (b.door.z - z) ** 2; if (d < bd) { bd = d; r = b; } } return r; };
export function runEvent(k, x, z) { // true if it happened
  if (k === 'outbreak') return outbreak(x, z) || infectAt(x, z, true); if (k === 'big') { if (cause.big(x, z)) return true; hordeAt(x, z, 90); W.banner = { text: 'They are gathering', sub: `Nearly a hundred of them on ${locName(x, z)}.`, t: 5, at: { x, z } }; return true; }
  if (k === 'bridge') { const L = C.bridges.filter((b) => b.up && b.fight.st === 'quiet'); const v = W.camView; L.sort((p, q) => (v ? Math.abs(RP(p.j) - v.cz) - Math.abs(RP(q.j) - v.cz) : 0)); return L.some((b) => battle(b)); } if (k === 'slip') return slip();
  return !!(cause[k] && cause[k](x, z));
}

// ---------- the panel ----------
let root = null, on = {}, sig = '';
export function initEvents(o) { // { root, pick(tool), go(x, z), flash(text) }
  on = o; root = o.root; root.innerHTML = '<div class="eh"><b>Events</b><button class="ex" title="Close">Close</button></div><div class="enow"></div><label class="eauto"><input type="checkbox"> Let big events happen on their own</label><div class="el"></div>';
  root.querySelector('.ex').onclick = () => toggleEvents(false); const box = root.querySelector('input'); box.checked = CFG.moments !== false; box.onchange = () => { CFG.moments = box.checked; o.save && o.save(); };
  const el = root.querySelector('.el'); let g = null; for (const l of LIST) {
    if (l.length === 1) { const h = document.createElement('h4'); h.textContent = l[0]; el.appendChild(h); g = document.createElement('div'); g.className = 'eg'; el.appendChild(g); continue; }
    const [k, ic, label, sub, place] = l, b = document.createElement('button'); b.dataset.t = k; b.innerHTML = `<i>${I[ic]}</i><span>${label}${sub ? `<small>${sub}</small>` : ''}</span>${place ? '<em>pick a spot</em>' : ''}`;
    b.onclick = () => { if (place) { o.pick(k); return; } const old = W.banner; if (!runEvent(k)) { o.flash(NOT[k] || 'That cannot happen right now.'); return; } if (W.banner && W.banner !== old && W.banner.at) o.go(W.banner.at.x, W.banner.at.z); }; g.appendChild(b);
  }
  root.querySelector('.enow').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) o.go(+b.dataset.x, +b.dataset.z); });
}
export const failText = (k) => NOT[k] || 'That cannot happen there.';
export function toggleEvents(v) { if (!root) return; const s = v === undefined ? root.style.display !== 'block' : v; root.style.display = s ? 'block' : 'none'; sig = ''; if (on.shown) on.shown(s); }
const cap = (s) => s[0].toUpperCase() + s.slice(1);
export function goingOn() { // everything worth a look at this moment
  const L = []; for (const b of C.bridges || []) { const f = b.fight; if (f && (f.st === 'battle' || f.st === 'wiring' || f.st === 'dud')) { const e = C.edges[b.e], a = C.nodes[e.a]; L.push([`Battle for the ${nameOf(b)}`, f.st === 'wiring' ? `charges ready in ${Math.max(1, Math.round(f.left))} s` : f.st === 'dud' ? 'the charges failed' : `${f.n} infected on it`, a.x + e.dx * e.len / 2, a.z + e.dz * e.len / 2]); } }
  for (const p of W.pushes || []) if (p.st !== 'gone') L.push([p.st === 'held' ? `The army holds ${p.at}` : `Operation ${p.name}`, p.st === 'in' ? 'flying in' : p.st === 'fight' ? `fighting on ${p.at}, ${p.cleared} buildings cleared` : 'people are being flown out', p.x, p.z]);
  for (const s of W.strong || []) if (!s.fallen && !s.done && !s.endT && s.state !== 'calm' && s.near > 12) L.push([`${cap(s.name)} is under siege`, `about ${Math.round(s.near / 5) * 5} at the wall`, s.b.door.x, s.b.door.z]);
  const E = W.escape; if (E) { for (const K of E.convoys) { const v = K.cars.find((q) => q.state !== 'gone' && !q.spilt); if (v) L.push([`Convoy from ${K.name}`, K.st === 'load' ? 'loading' : 'driving for the city limits', v.x, v.z]); } for (const B of E.boats) L.push(['Boats on the river', B.st === 'load' ? 'waiting at the bank' : 'heading out', B.L[0].x, B.L[0].z]); for (const w of E.walks) if (w.g.mem.length) L.push(['Walking out of the city', `${w.g.mem.length} people`, w.g.x, w.g.z]); }
  for (const s of (W.moments && W.moments.storm) || []) { const b = s.list[s.list.length - 1]; L.push(['A fire is spreading', `${s.n} building${s.n > 1 ? 's' : ''} so far`, b.door.x, b.door.z]); }
  const h = (W.hordes || []).filter((q) => !q.into && q.n >= (q.goal ? 50 : 120)).sort((p, q) => q.n - p.n)[0]; if (h) L.push(['The biggest horde', `about ${Math.round(h.n / 10) * 10}, near ${locName(h.x, h.z)}`, h.x, h.z]); return L.slice(0, 7);
}
export function updateEvents() {
  if (!root || root.style.display !== 'block') return; const L = goingOn(), s = L.map((l) => l[0] + l[1]).join('|') + W.tool; if (s === sig) return; sig = s;
  root.querySelector('.enow').innerHTML = '<h4>Going on now</h4>' + (L.length ? L.map(([a, b, x, z]) => `<button data-x="${x.toFixed(1)}" data-z="${z.toFixed(1)}"><span>${a}<small>${b}</small></span><em>go</em></button>`).join('') : '<p>Nothing out of the ordinary.</p>');
  root.querySelectorAll('.eg button').forEach((b) => b.classList.toggle('on', b.dataset.t === W.tool));
}
