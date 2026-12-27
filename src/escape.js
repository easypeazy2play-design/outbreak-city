// Getting out, and holding together. Convoys make a run for the edge of the city, boats go down the river, people walk out
// along the back streets. Strongholds that can reach each other trade, send help, and take in whoever is left of a fallen one.
import { C, MAP, RP, RIVER, hwV, locName } from './city.js';
import { W, addEvent, addNoise } from './state.js';
import { A, ST, makeVehicle, placeOnEdge, release, leave, spawnCiv, zombiesNear, KEPT, say, wreck } from './sim.js';
import { radio } from './response.js';
import { around } from './hunt.js';
import { routeFrom } from './stations.js';
import { GROUPS, group, enlist, setOut, gatherStreet, doorTo } from './trek.js';
import { leaveWith, headcount, foodLeft, ammoLeft, noteOn } from './strongholds.js';
import { LOOT } from './unrest.js';
import { startAct, ACT } from './acts.js';
import { isEast } from './bridges.js';
import { sfx } from './audio.js';
import { R, RI, pick, clamp } from './util.js';

let T = 0, E = null;
export function resetEscape() { T = 0; E = W.escape = { convoys: [], boats: [], walks: [], links: [], out: 0 }; }
const cap = (t) => t[0].toUpperCase() + t.slice(1), line = (text) => W.timeline.push({ clock: W.clock, text });
const okForts = () => (W.strong || []).filter((s) => !s.fallen && !s.done && !s.endT && s.b.occ > 3 && s.b.inf <= 0);
const tell = (text, sub, x, z) => { W.banner = { text, sub, t: 6, at: { x, z } }; addEvent(x, z, 14); };

// ---------- a convoy ----------
const CARS = [['truck', [0.34, 0.33, 0.28], 14], ['pickup', [0.42, 0.24, 0.18], 5], ['van', [0.62, 0.61, 0.57], 9], ['suv', [0.2, 0.25, 0.27], 6], ['bus', [0.6, 0.45, 0.16], 26]];
export function convoy(from = null) {
  if (E.convoys.length > 1) return false; const F = okForts().filter((s) => s.b.occ > 12 && s.state === 'calm' && !isEast(s.b.door.x)); let s = null, b = from;
  if (!b && F.length && Math.random() < 0.6) { s = pick(F); b = s.b; }
  if (!b) { const L = C.buildings.filter((q) => q.draw && q.door && q.door.wx !== undefined && !q.shelter && !q.station && !q.strong && !isEast(q.door.x) && q.occ > 16 && q.inf <= 0 && q.dst === 0 && !q.collapsed && !(q.burn > 0) && zombiesNear(q.door.x, q.door.z, 40) < 4); if (!L.length) return false; const v = W.camView; b = L.sort((p, q) => (v ? Math.hypot(p.door.x - v.cx, p.door.z - v.cz) - Math.hypot(q.door.x - v.cx, q.door.z - v.cz) : 0) + R(-160, 160))[0]; }
  s = s || (b.strong && !b.strong.fallen ? b.strong : null); const exits = C.nodes.filter((n) => n.exit && !isEast(n.x)); let r = null; for (const n of exits.sort((p, q) => Math.hypot(p.x - b.door.x, p.z - b.door.z) - Math.hypot(q.x - b.door.x, q.z - b.door.z)).slice(0, 6)) { r = routeFrom(b, n.id); if (r && r.path.length) break; } if (!r) return false;
  const n = Math.min(b.occ - (s ? 3 : 1), RI(12, 30)), K = { id: W.t, s, b, st: 'load', t: 0, cars: [], n, name: s ? cap(s.name) : locName(b.door.x, b.door.z), saved: 0, gone: 0 }, L = [pick([CARS[0], CARS[1]]), pick([CARS[2], CARS[3]]), pick([CARS[2], CARS[4], CARS[3]])].slice(0, n > 18 ? 3 : 2);
  L.forEach(([type, col, room], k) => { const e = C.edges[r.e], v = makeVehicle(type, 'bus', 0, 0, 0); placeOnEdge(v, r.e, r.dir, clamp(r.s - k * 10 + 8, 8, e.len - 8)); v.state = 'stop'; v.sp = 0; v.col = col; v.path = r.path.map((q) => ({ ...q })); v.pi = 0; v.lane = 1; v.vmax = 15; v.ignoreLights = true; v.siren = false; v.convoy = K; v.room = room; v.aboard = []; v.lights = true; v.lead = k; K.cars.push(v); });
  E.convoys.push(K); let q = n; const each = Math.ceil(n / K.cars.length);
  for (const v of K.cars) { const m = Math.min(q, each); q -= m; if (m <= 0) continue; const to = { kind: 'point', x: v.x, z: v.z, r: 7, name: 'the cars' }; if (s) { const g = group('point', to, { from: b, wait: 0, sp: 3, name: 'convoy' }); g.want = m; leaveWith(s, m, false, (i) => { g.want--; if (GROUPS.includes(g)) enlist(g, i, g.armed < 2); }); v.grp = g; } else v.grp = setOut(b, m, 'point', to, { wait: 0, sp: 3, guns: 1, words: false }); }
  tell('A run for the edge', `${n} people from ${s ? K.name : `a building on ${K.name}`} are loading ${K.cars.length === 2 ? 'two' : 'three'} vehicles.`, b.door.x, b.door.z); radio('CB', `This is ${s ? K.name : `the building on ${K.name}`}. We've got fuel and ${K.cars.length} vehicles that start. We're going for the city limits. If you're on our way and you can run, run.`); line(`${n} people from ${K.name} try to drive out`); if (s) noteOn(s, `${n} of us left in ${K.cars.length} vehicles.`); return true;
}
function drive(K, step) {
  K.t += step; if (K.st === 'load') {
    let wait = 0; for (const v of K.cars) { const g = v.grp; if (g) for (const m of g.mem.slice()) { const d = Math.hypot(A.x[m.i] - v.x, A.z[m.i] - v.z); if (d < 4.2 && A.st[m.i] === ST.ALIVE) { v.aboard.push([A.pid[m.i], A.bite[m.i]]); KEPT.delete(m.i); g.mem.splice(g.mem.indexOf(m), 1); release(m.i); sfx('carDoor', v.x, v.z, 0.4); } else wait++; } if (g) wait += Math.max(0, g.want); }
    if (K.t > 9 && (wait <= 0 || K.t > 38 || K.t > 16 && K.cars.some((v) => zombiesNear(v.x, v.z, 9) > 4))) { K.st = 'go'; K.t = 0; K.cars.forEach((v) => { if (v.grp) v.grp.t = 999; if (!v.aboard.length && v !== K.cars[0]) { v.state = 'aband'; return; } v.state = 'road'; v.panic = 0; v.sp = 2; v.onDespawn = () => { v.home = true; K.saved += v.aboard.length; W.stats.escaped += v.aboard.length; }; v.onStuck = () => { v.jam = (v.jam || 0) + 1; }; sfx('engStart', v.x, v.z, 0.8); }); radio('CB', `${K.name}: go, go, go! Don't stop for anything!`, true); addNoise(K.b.door.x, K.b.door.z, 200, 3); } return;
  }
  let left = 0; for (const v of K.cars) { if (v.spilt || v.home) continue; const near = zombiesNear(v.x, v.z, 5); if (v.state === 'gone') { v.home = true; continue; } if (v.sp > 3 && Math.random() < 0.3 * step) addNoise(v.x, v.z, 120, 2, 0);
    v.stop = v.sp < 0.7 ? (v.stop || 0) + step : 0; if (v.state !== 'road' && v.state !== 'turn' || v.stop > 16 || near > 6 && v.sp < 2.5 || (v.jam || 0) > 3) { spill(K, v, near); continue; } left++; }
  if (!left || K.t > 240) { E.convoys.splice(E.convoys.indexOf(K), 1); E.out += K.saved; const x = K.lastX ?? K.b.door.x, z = K.lastZ ?? K.b.door.z; if (K.saved > 0) { W.banner = { text: K.gone ? 'Some of them made it' : 'They made it out', sub: `${K.saved} people from ${K.name} are past the city limits.${K.gone ? ` ${K.gone} did not get that far.` : ''}`, t: 6 }; line(`${K.saved} people from ${K.name} get out by road`); radio('CB', `${K.name}: we're out. We're on the highway. There's nobody here. It's so quiet. Come this way if you can.`); } else { W.banner = { text: 'The convoy is lost', sub: `Nobody from ${K.name} reached the edge of the city.`, t: 6, at: { x, z } }; line(`The convoy from ${K.name} is lost`); } }
}
function spill(K, v, near) { // stopped: whoever is inside gets out and runs
  v.spilt = true; K.lastX = v.x; K.lastZ = v.z; if (near > 3 && Math.random() < 0.6) wreck(v); else if (v.state !== 'wreck') v.state = 'aband'; v.alarm = 30; const n = v.aboard.length; K.gone += n; if (!n) return; for (const [pid, bite] of v.aboard) { const i = spawnCiv(v.x + R(-3, 3), v.z + R(-3, 3), 1, pid); if (i >= 0 && bite > 0) A.bite[i] = bite; } v.aboard = []; radio('CB', pick([`We're blocked! ${locName(v.x, v.z)}, the road's full of cars! Get out, get out, run!`, `They're all over the car. They're on the... oh God. ${locName(v.x, v.z)}. Don't come this way.`])); addEvent(v.x, v.z, 14);
}

// ---------- the river ----------
const water = () => { const l = C.lots.find((q) => q.kind === 'river'); return l ? (l.x0 + l.x1) / 2 : RP(RIVER) + 60; };
export function boats() {
  if (E.boats.length) return false; const x = RP(RIVER) + hwV[RIVER] - 3, L = []; for (const b of C.buildings) if (b.draw && b.door && b.door.wx !== undefined && !b.shelter && !b.station && !(b.strong && b.fort && b.fort.p) && b.occ > 6 && b.inf <= 0 && !b.collapsed && b.door.x > x - 190 && b.door.x < x && b.door.z > 160 && b.door.z < MAP - 160 && zombiesNear(b.door.x, b.door.z, 30) < 4) L.push(b); if (!L.length) return false;
  const b = pick(L), z = clamp(b.door.z + R(-50, 50), 150, MAP - 150), dir = z > MAP / 2 ? 1 : -1, B = { st: 'load', t: 0, z, dir, x, L: [], G: [], saved: 0 }; for (let k = 0; k < 3; k++) { const v = makeVehicle('boat', 'air', water() + (k - 1) * 2.6, z - dir * (170 + k * 14), dir > 0 ? 0 : Math.PI); v.zz = z + k * 4.5 * -dir; v.state = 'air'; v.unit = -1; v.y = -4.95; v.col = pick([[0.55, 0.57, 0.56], [0.3, 0.38, 0.34], [0.5, 0.3, 0.22]]); v.upd = (_, dt) => { if (!v.here) { const d = (v.zz - v.z) * dir; v.z += dir * Math.min(9, 0.6 + d * 0.35) * dt; if (d < 0.6) v.here = true; } v.tr = Math.sin(W.t * 1.7 + k) * 0.05; if (v.go) { v.sp = Math.min(9.5, v.sp + dt * 2.2); v.z += dir * v.sp * dt; v.tp = -0.05; if (v.z < -40 || v.z > MAP + 40) { v.state = 'gone'; for (const m of v.aboard) if (A.st[m.i] === ST.ALIVE && A.pid[m.i] === m.pid) { ACT.delete(m.i); leave(m.i, 'LEFT BY BOAT'); B.saved++; W.stats.escaped++; } v.aboard = []; } }
    v.aboard.forEach((m, q) => { const a = ACT.get(m.i); if (!a || A.pid[m.i] !== m.pid) return; const u = 0.7 - (q >> 1) * 0.95, s = q % 2 ? 0.42 : -0.42, c = Math.cos(v.yaw), n = Math.sin(v.yaw); a.from = a.to = [v.x + n * u + c * s, v.z + c * u - n * s, v.y + 0.12]; a.t = 0; a.h = v.yaw + (q % 3 - 1) * 0.4; }); }; v.sp = 0; v.aboard = []; v.room = 7; B.L.push(v); }
  const near = [b, ...L.filter((q) => q !== b && Math.hypot(q.door.x - b.door.x, q.door.z - b.door.z) < 130)].slice(0, 4); for (const q of near) { const g = setOut(q, RI(3, 7), 'point', { kind: 'point', x, z, r: 12, name: 'the river' }, { wait: 0, sp: 2.8, words: false }); if (g) B.G.push(g); } { const g = gatherStreet(x, z, 90, 9, 'point', { kind: 'point', x, z, r: 12, name: 'the river' }, { wait: 0, sp: 3 }); if (g) B.G.push(g); } if (!B.G.length) { for (const v of B.L) v.state = 'gone'; return false; }
  E.boats.push(B); tell('Boats on the river', `Three boats are coming in to the bank by ${locName(x, z)}. They won't wait long.`, x, z); radio('CB', `There's boats. ${locName(x, z)}, down on the water. We can take twenty. We are not coming back for a second trip.`); line('Boats pick people up from the river bank'); return true;
}
function row(B, step) {
  B.t += step; if (B.st === 'load') { const px = B.x + 9; for (const g of B.G) for (const m of g.mem.slice()) { const i = m.i; if (A.st[i] !== ST.ALIVE || m.st !== 'there' && Math.hypot(A.x[i] - B.x, A.z[i] - B.z) > 9) continue; const v = B.L.find((q) => q.here && q.aboard.length + (q.due || 0) < q.room); if (!v) { if (B.L.every((q) => q.here)) g.t = 999; continue; } v.due = (v.due || 0) + 1; KEPT.delete(i); g.mem.splice(g.mem.indexOf(m), 1); const pid = A.pid[i]; startAct(i, { clip: 'run', dur: 3.2, from: [A.x[i], A.z[i], 0], to: [px + 14, B.z + R(-2, 2), -5], h: Math.PI / 2, onDone: (j) => { startAct(j, { clip: 'run', dur: Math.max(2, (v.x - px - 14) / 4), from: [A.x[j], A.z[j], -5], to: [v.x - 1, v.z, -4.95], h: Math.PI / 2, onDone: (q) => { v.due--; if (A.st[q] === ST.ALIVE && A.pid[q] === pid) { v.aboard.push({ i: q, pid }); startAct(q, { clip: 'sit', dur: 1e6, from: [v.x, v.z, v.y], to: [v.x, v.z, v.y], h: v.yaw }); } } }); } }); }
    const got = B.L.reduce((n, v) => n + v.aboard.length + (v.due || 0), 0), left = B.G.reduce((n, g) => n + g.mem.length + Math.max(0, g.want), 0); if (B.t > 95 || B.t > 20 && (got >= 21 || !left)) { if (B.L.some((v) => v.due > 0) && B.t < 120) return; B.st = 'go'; B.t = 0; for (const g of B.G) g.t = 999; B.L.forEach((v) => { if (v.aboard.length) { v.go = true; sfx('engStart', v.x, v.z, 0.5); } else v.state = 'gone'; }); if (got) radio('CB', `That's it, we're full. Push off. I'm sorry. I'm sorry!`); } return; }
  if (B.L.every((v) => v.state === 'gone') || B.t > 200) { E.boats.splice(E.boats.indexOf(B), 1); E.out += B.saved; if (B.saved) { W.banner = { text: 'Gone down the river', sub: `${B.saved} people got away by boat.`, t: 5 }; line(`${B.saved} people get away by boat`); } }
}

// ---------- on foot ----------
export function walkOut() {
  const L = C.buildings.filter((q) => q.draw && q.door && q.door.wx !== undefined && !q.shelter && !q.station && !q.strong && !isEast(q.door.x) && q.occ > 6 && q.inf <= 0 && !q.collapsed && (q.door.x < 420 || q.door.z < 420 || q.door.z > MAP - 420) && zombiesNear(q.door.x, q.door.z, 35) < 3); if (!L.length) return false; const b = pick(L); let best = null, bd = 1e18; for (const p of C.pedExits || []) { const q = C.ped[p]; if (!q || isEast(q.x)) continue; const d = Math.hypot(q.x - b.door.x, q.z - b.door.z); if (d < bd) { bd = d; best = q; } } if (!best || bd > 700) return false;
  const n = Math.min(b.occ - 1, RI(6, 12)), g = setOut(b, n, 'point', { kind: 'point', x: best.x, z: best.z, r: 12, name: 'the city limits' }, { wait: 5, sp: 2.2, guns: RI(1, 2) }); if (!g) return false; g.name = 'walk'; E.walks.push({ g, n, at: locName(b.door.x, b.door.z), out: 0, t: 0 }); tell('Walking out', `${n} people have left ${locName(b.door.x, b.door.z)} on foot for the edge of the city.`, b.door.x, b.door.z); radio('CB', `There's ${n} of us on ${locName(b.door.x, b.door.z)}. We're done waiting. We're walking out of here tonight.`.replace('tonight', W.night > 0.5 ? 'tonight' : 'today')); return true;
}
function walks(step) { for (let k = E.walks.length - 1; k >= 0; k--) { const w = E.walks[k]; w.t += step; for (const m of w.g.mem.slice()) if (m.st === 'there') { KEPT.delete(m.i); w.g.mem.splice(w.g.mem.indexOf(m), 1); leave(m.i, 'ESCAPED ON FOOT'); W.stats.escaped++; w.out++; } if (!w.g.mem.length && w.t > 12 && !(w.g.want > 0) || w.t > 300) { E.walks.splice(k, 1); E.out += w.out; if (w.out) { line(`${w.out} people walk out of the city`); radio('CB', `We're past the last houses. ${w.out} of us. ${w.out < w.n ? `${w.n - w.out} aren't.` : 'All of us.'}`); } } } }

// ---------- strongholds that know about each other ----------
export function link() {
  const L = okForts(); let best = null, bd = 620; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const p = L[i], q = L[j]; if (isEast(p.b.door.x) !== isEast(q.b.door.x) || E.links.some((l) => l.a === p && l.b === q || l.a === q && l.b === p)) continue; const d = Math.hypot(p.b.door.x - q.b.door.x, p.b.door.z - q.b.door.z); if (d < bd) { bd = d; best = [p, q]; } } if (!best) return false;
  const [a, b] = best; E.links.push({ a, b, t: R(20, 40), help: 0 }); for (const [p, q] of [[a, b], [b, a]]) noteOn(p, `We're in touch with ${q.name}. They have ${headcount(q)} people.`); radio('CB', `${cap(a.name)} to ${b.name}: we can see your light. We've got ${foodLeft(a) > foodLeft(b) ? 'food' : 'bullets'} if you've got ${foodLeft(a) > foodLeft(b) ? 'bullets' : 'food'}.`); line(`${cap(a.name)} and ${b.name} join forces`); tell('Not alone any more', `${cap(a.name)} and ${b.name} are working together.`, a.b.door.x, a.b.door.z); return true;
}
function send(a, b, n, o) { // from one gate to the other
  if (a.b.occ < n + 5) return false; const g = group('fort', { ...doorTo('fort', b.b), r: 16 }, { from: a.b, wait: 3, sp: o.sp || 2.6 }); g.want = n; g.tie = [a, b]; g.say = o.say; let k = 0; leaveWith(a, n, false, (i) => { g.want--; if (!GROUPS.includes(g)) return; if (o.load) LOOT.set(i, { what: o.load, until: W.t + 200 }); else LOOT.delete(i); if (enlist(g, i, k++ < o.guns)) { const f = KEPT.get(i); if (f) { f.col = a.col; f.run = null; f.pack = null; } } }); g.end = () => { if ((g.done || 0) > 0 && o.got) o.got(g.done); else if (o.lost) o.lost(); }; return true;
}
function links(step) {
  for (let k = E.links.length - 1; k >= 0; k--) {
    const l = E.links[k], { a, b } = l, dead = [a, b].filter((s) => s.fallen || s.done || s.endT); if (dead.length) { if (dead.length === 1 && dead[0].fallen) { const w = dead[0] === a ? b : a; radio('CB', `${cap(w.name)}: that's ${dead[0].name} gone. If any of you got out, come to us. We'll open the gate.`); around(dead[0].b.door.x, dead[0].b.door.z, 5, () => {}); for (let i = 0, n = 0; i < A.n && n < 14; i++) if (A.st[i] === ST.ALIVE && A.role[i] === 0 && !KEPT.has(i) && Math.hypot(A.x[i] - dead[0].b.door.x, A.z[i] - dead[0].b.door.z) < 55) { n++; l.g = l.g || group('fort', { ...doorTo('fort', w.b), r: 16 }, { wait: 0, sp: 3 }); enlist(l.g, i); } } E.links.splice(k, 1); continue; }
    l.t -= step; const hot = [a, b].find((s) => s.state !== 'calm' && s.near > 14), cool = hot && (hot === a ? b : a); if (hot && cool.state === 'calm' && W.t - l.help > 75 && cool.b.occ > 12) { l.help = W.t; const n = RI(3, 5); if (send(cool, hot, n, { guns: n, sp: 3.2, got: (q) => { hot.armed = Math.min(12, hot.armed + q); hot.ammo += q * 22; noteOn(hot, `${q} armed people from ${cool.name} got through to us.`); radio('CB', `${cap(hot.name)}: ${cool.name} came. They actually came.`); } })) { radio('CB', `${cap(cool.name)}: hold on, ${hot.name}. We're sending ${n} with guns.`); line(`${cap(cool.name)} sends help to ${hot.name}`); } }
    if (l.t > 0 || a.state !== 'calm' || b.state !== 'calm') continue; l.t = R(70, 120); const f = foodLeft(a) - foodLeft(b), m = ammoLeft(a) - ammoLeft(b), food = Math.abs(f) > Math.abs(m), from = (food ? f : m) > 0 ? a : b, to = from === a ? b : a; if (Math.max(Math.abs(f), Math.abs(m)) < 0.12) continue;
    if (send(from, to, RI(2, 3), { guns: 1, load: food ? 'crate' : 'cans', got: (q) => { if (food) { const w = Math.min(from.food * 0.5, 26 * q); from.food -= w; to.food += w; } else { const w = Math.min(from.ammo * 0.4, 45 * q); from.ammo -= Math.round(w); to.ammo += Math.round(w); } noteOn(to, `${food ? 'Food' : 'Bullets'} came through from ${from.name}.`); } })) noteOn(from, `We sent some ${food ? 'food' : 'bullets'} to ${to.name}.`);
  }
}
export const linkLines = () => (E ? E.links.map((l) => ({ a: l.a, b: l.b })) : []);

export function updateEscape(dt) {
  T += dt; if (T < 0.5) return; const step = T; T = 0; if (!E) return; for (const K of E.convoys.slice()) drive(K, step); for (const B of E.boats.slice()) row(B, step); walks(step); links(step);
}
