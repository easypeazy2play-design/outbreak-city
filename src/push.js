// The army comes back. They fly in at first light, take a few streets, clear the buildings one by one, and hold what they
// have won for as long as they can. It can work. It can also go very wrong.
import { C, locName } from './city.js';
import { W, addEvent, addNoise } from './state.js';
import { A, ST, RO, zlist, grid, zombiesNear, say, leave } from './sim.js';
import { radio, sendUnit, airstrike, planForm } from './response.js';
import { killInfected } from './indoor.js';
import { around } from './hunt.js';
import { airlift } from './airlift.js';
import { isEast } from './bridges.js';
import { setOut } from './trek.js';
import { fx_smoke } from './render.js';
import { sfx } from './audio.js';
import { musicSting } from './music.js';
import { R, RI, pick, clamp } from './util.js';

const OPS = ['Daybreak', 'Iron Gate', 'Long Reach', 'Second Street', 'Homecoming', 'Red Lantern']; let T = 0, list = [], op = 0;
export function resetPush() { T = 0; list = W.pushes = []; op = (Math.random() * OPS.length) | 0; }
export const pushOn = () => list.some((p) => p.st === 'in' || p.st === 'fight');
const street = (x, z) => { let best = null, bd = 1e18; for (const e of C.edges) { if (!e.on || e.bridge >= 0) continue; const a = C.nodes[e.a], X = a.x + e.dx * e.len / 2, Z = a.z + e.dz * e.len / 2, d = (X - x) ** 2 + (Z - z) ** 2; if (d < bd) { bd = d; best = [X, Z]; } } return best; };
const men = (p) => p.units.reduce((n, u) => n + u.members.filter((i) => A.st[i] === ST.ALIVE).length, 0);

// where: enough people left to be worth it, not already the worst place in the city
function chooseGround() {
  let best = null, bs = -1e9; for (const n of C.nodes) { if (n.exit || isEast(n.x) || n.x < 160 || n.z < 160 || n.z > 1450) continue; let occ = 0, inf = 0; around(n.x, n.z, 170, (b) => { occ += b.occ; inf += b.inf; }); const z = zombiesNear(n.x, n.z, 130), hot = z + inf, s = Math.min(420, occ) + Math.min(130, hot) * 2.6 - Math.max(0, hot - 170) * 1.5 - (hot < 25 ? 260 : 0) + n.x * 0.05 + (W.strong || []).filter((q) => !q.fallen && !q.done && Math.hypot(q.b.door.x - n.x, q.b.door.z - n.z) < 200).length * 60 + R(0, 90); if (s > bs) { bs = s; best = n; } } return best && [best.x, best.z];
}
export function startPush(x, z) {
  if (pushOn() || list.length > 8) return false; if (x === undefined) { const g = chooseGround(); if (!g) return false; [x, z] = g; } [x, z] = street(x, z);
  const name = OPS[op++ % OPS.length], p = { x, z, r: 130, st: 'in', t: 0, name, units: [], n0: 0, killed: 0, cleared: 0, calm: 0, at: locName(x, z), T: 0, shot: 0 }; list.push(p); if (list.length > 8) list.shift();
  W.standDown = false; W.lethal = true; W.banner = { text: 'The army is coming back', sub: `Operation ${name}: they mean to take back ${p.at}.`, t: 7, at: { x, z } }; addEvent(x, z, 16); W.timeline.push({ clock: W.clock, text: `Operation ${name}: the army goes for ${p.at}` }); musicSting('horde');
  radio('CMD', `All elements, this is Joint Command. Operation ${name} is a go. Objective is ${p.at}. We take it, we hold it, we get people out.`); W.news = `The army is moving back into the city. Residents near ${p.at}: stay inside until you hear English.`.replace('until you hear English', 'until a soldier knocks');
  const a = R(0, 6.28); for (let k = 0; k < 3; k++) { const q = street(x + Math.cos(a + k * 2.1) * 62, z + Math.sin(a + k * 2.1) * 62); p.units.push(sendUnit('guard', q[0], q[1], k * 5, { fixed: true, name: 'push', post: { x: q[0], z: q[1], fx: clamp(q[0] - x, -1, 1), fz: clamp(q[1] - z, -1, 1) } })); } p.units.push(sendUnit('mech', x, z, 9, { fixed: true, name: 'push' })); for (const u of p.units) u.stock = 0; // they came to move, not to build fences
  const c = [0, 0, 0]; for (const i of zlist) if (Math.hypot(A.x[i] - x, A.z[i] - z) < 260 && Math.hypot(A.x[i] - x, A.z[i] - z) > 110) { c[0] += A.x[i]; c[1] += A.z[i]; c[2]++; } if (c[2] > 30) airstrike(c[0] / c[2], c[1] / c[2], true); return true;
}
// house to house: each squad takes the nearest building that still has infected in it, or goes to meet the ones in the street
function advance(p) {
  for (const u of p.units) {
    if (u.type !== 'guard' || u.state !== 'deployed' || !u.members.length || W.t < (u.opT || 0)) continue; let mx = 0, mz = 0; for (const i of u.members) { mx += A.x[i]; mz += A.z[i]; } mx /= u.members.length; mz /= u.members.length;
    if (zombiesNear(mx, mz, 17) > 3) { u.opT = W.t + 3; continue; } // busy
    const o = u.op; if (o && !o.collapsed && o.inf > 0 && W.t - u.opS < 45) { u.opT = W.t + 2; continue; }
    let best = null, bd = 1e9; around(p.x, p.z, p.r + 15, (b) => { if (b.inf <= 0 || b.collapsed || p.units.some((q) => q !== u && q.op === b)) return; const d = Math.hypot(b.door.x - mx, b.door.z - mz) + (b === o ? 60 : 0) - Math.min(25, b.occ); if (d < bd) { bd = d; best = b; } });
    u.opT = W.t + 5; u.opS = W.t; u.op = best; if (best) { u.post = null; planForm(u, best.door.x + (best.door.nx || 0) * 9, best.door.z + (best.door.nz || 0) * 9, best.door.x - mx, best.door.z - mz); if (Math.random() < 0.5) say(u.members[(Math.random() * u.members.length) | 0], pick(['Next one! On the door!', 'Moving! Cover left!', 'Stack up, stack up!', 'That building. Go!']), 2.2); continue; }
    let zx = 0, zz = 0, n = 0; for (const i of zlist) if (Math.hypot(A.x[i] - p.x, A.z[i] - p.z) < p.r && Math.hypot(A.x[i] - mx, A.z[i] - mz) < 90) { zx += A.x[i]; zz += A.z[i]; n++; } if (n > 4) { zx /= n; zz /= n; const d = Math.hypot(zx - mx, zz - mz) || 1, k = Math.max(0, d - 26) / d; planForm(u, mx + (zx - mx) * k, mz + (zz - mz) * k, zx - mx, zz - mz); }
    else if (p.st === 'held' && !u.home) { u.home = true; const q = p.units.indexOf(u), a = q * 2.1, s = street(p.x + Math.cos(a) * 46, p.z + Math.sin(a) * 46); planForm(u, s[0], s[1], s[0] - p.x, s[1] - p.z); }
  }
}
function think(p, step) {
  p.t += step; const n = men(p); p.n0 = Math.max(p.n0, n);
  if (p.st === 'in') { if (n > 8) { p.st = 'fight'; p.t = 0; radio('CMD', `Boots on the ground at ${p.at}. Clear it house by house.`); } else if (p.t > 90) p.st = 'gone'; return; }
  advance(p); const z = zombiesNear(p.x, p.z, p.r); let inside = 0; around(p.x, p.z, p.r + 15, (b) => {
    if (b.inf <= 0 || b.collapsed) return; inside += b.inf; let m = -1; grid.query(b.door.x, b.door.z, 26, (j) => { if (A.st[j] === ST.ALIVE && A.role[j] === RO.SOLDIER) { m = j; return true; } }); if (m < 0) return; // a squad at the door: they go through it room by room
    if (Math.random() < 0.6) { const k = killInfected(b, RI(1, 3)); p.killed += k; for (let q = 0; q < k + 1; q++) sfx('rifle', b.door.x, b.door.z, 0.55); addNoise(b.door.x, b.door.z, 120, 2); if (b.inf <= 0) { p.cleared++; if (m >= 0 && Math.random() < 0.4) say(m, pick(['Clear!', 'Building clear, moving!', 'Anyone alive in here? Come out slow!']), 2); } }
  });
  if (p.st === 'fight') {
    if (p.n0 > 12 && n < p.n0 * 0.36) { bad(p, n); return; } p.calm = z < 7 && inside < 6 ? p.calm + step : Math.max(0, p.calm - step * 0.5); if (Math.random() < 0.02) radio('UNIT', pick([`${p.at}: two more buildings done. ${p.cleared} so far.`, `Be advised, they're coming out of every doorway on ${p.at}.`, `We've got civilians in here. Kids. Get a bird ready.`]), true);
    if (p.calm > 16 && p.t > 40 || p.t > 170 && n > p.n0 * 0.5) won(p, n); return;
  }
  if (p.st === 'held') { // hold it, and get people out
    if (Math.random() < step * 0.4) fx_smoke(p.x, 0.4, p.z, 0.8, 0.5); if (n < 5) { p.st = 'gone'; radio('CMD', `We've lost contact with everyone on ${p.at}. That ground is gone again.`); W.banner = { text: `${p.at} is lost again`, sub: 'The soldiers who took it are dead.', t: 6, at: { x: p.x, z: p.z } }; W.timeline.push({ clock: W.clock, text: `The soldiers holding ${p.at} are overrun` }); return; }
    p.T -= step; if (p.T <= 0) { p.T = R(9, 16); const L = []; around(p.x, p.z, 260, (b, d) => { if (b.occ > 1 && b.inf <= 0 && !b.strong && !b.station && !b.shelter) L.push([d, b]); }); L.sort((q, w) => q[0] - w[0]); for (const [, b] of L.slice(0, 2)) setOut(b, RI(3, 7), 'point', { kind: 'point', x: p.x, z: p.z, r: 14, name: 'the soldiers' }, { wait: 1, sp: 2.6 }); }
    let wait = []; grid.query(p.x, p.z, 17, (j) => { if (A.st[j] === ST.ALIVE && A.role[j] === RO.CIV && !(A.bite[j] > 0)) wait.push(j); }); if (wait.length > 7 && !p.bird) { p.bird = true; const q = { n: 0 }; airlift({ x: p.x, z: p.z, yaw: R(0, 6), n: 11, drop: () => { let j = -1; grid.query(p.x, p.z, 19, (i) => { if (A.st[i] === ST.ALIVE && A.role[i] === RO.CIV) { j = i; return true; } }); if (j >= 0) { leave(j, 'FLOWN OUT'); W.stats.evacuated++; q.n++; } } }); p.birdT = W.t + 45; }
    if (p.bird && W.t > p.birdT) p.bird = false;
  }
}
function won(p, n) {
  p.st = 'held'; W.taken = (W.taken || 0) + 1; W.banner = { text: `${p.at} is ours again`, sub: `${p.cleared} buildings cleared. Helicopters are taking people out.`, t: 7, at: { x: p.x, z: p.z } }; radio('CMD', `Objective secure. ${n} effective. Start bringing people out, women and children first. No. Everyone. Everyone first.`.replace(', women and children first. No. Everyone. Everyone first.', '. Anyone who can walk.')); W.news = `The army says it has taken back ${p.at}. Survivors nearby are being flown out.`; W.timeline.push({ clock: W.clock, text: `The army takes back ${p.at}` });
}
function bad(p, n) {
  p.st = 'gone'; W.banner = { text: `Operation ${p.name} has failed`, sub: `${p.n0 - n} of ${p.n0} soldiers are gone.`, t: 7, at: { x: p.x, z: p.z } }; radio('UNIT', pick(['Command, we are overrun. There were too many, they came out of the ground floor of everything. Tell my... just tell them.', 'Fall back! Fall back to the truck! There is no truck!'])); radio('CMD', `Operation ${p.name} is called off. Anyone who can still hear this, find a roof.`); W.news = `The army has pulled out of ${p.at}. There is no word on another attempt.`; W.timeline.push({ clock: W.clock, text: `Operation ${p.name} fails` }); musicSting('fall');
  for (const u of p.units) { u.fixed = false; for (const i of u.members) if (A.st[i] === ST.ALIVE && !(A.bite[i] > 0) && Math.random() < 0.25) { A.bite[i] = R(15, 40); A.hid[i] = 1; } }
}
export function updatePush(dt) { T += dt; if (T < 1) return; const step = T; T = 0; for (const p of list) if (p.st !== 'gone') think(p, step); }
