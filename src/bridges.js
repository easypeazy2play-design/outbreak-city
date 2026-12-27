// The river. Four bridges, and everything west of them is dying. Hordes come down to the water one bridge at a time; the
// soldiers hold while engineers wire the deck. Some go into the river in time. Some don't.
// And while everyone watches the bridges, somebody who was bitten has already walked across.
import { C, RP, RIVER, hwV, locName } from './city.js';
import { W, CFG, addEvent, addNoise } from './state.js';
import { A, S, ST, zlist, spawnCiv, zedOut, say } from './sim.js';
import { radio, UNITS, demolishBridge, sendUnit } from './response.js';
import { allOutZ } from './indoor.js';
import { around } from './hunt.js';
import { muster } from './hordes.js';
import { gatherStreet, doorTo } from './trek.js';
import { stranger } from './persons.js';
import { fx_dust, fx_smoke } from './render.js';
import { sfx } from './audio.js';
import { musicSting } from './music.js';
import { R, RI, pick } from './util.js';

const ORD = (n) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
export const nameOf = (br) => `${ORD(br.j + 1)} Street bridge`;
const X0 = () => RP(RIVER) + hwV[RIVER], X1 = () => RP(RIVER + 1) - hwV[RIVER + 1];
export const isEast = (x) => x > (X0() + X1()) / 2;
let T = 0, B = null;
export function resetBridges() { T = 0; B = W.river = { next: 0, on: false, slipT: 0, slips: 0, east: 0, seen: false, lost: 0 }; const odd = (Math.random() * C.bridges.length) | 0; C.bridges.forEach((br, k) => { br.fight = { st: 'quiet', t: 0, wire: k === odd ? R(45, 60) : R(26, 44), dud: k === odd, left: 0, quiet: 0, wall: 170, n: 0 }; }); }
const later = []; const after = (t, f) => later.push([t, f]);

// everyone who is loose inside an emptied building within r comes out into the street
export function emptyOut(x, z, r, most = 160) {
  let n = 0; around(x, z, r, (b) => { if (n >= most || b.inf <= 0 || b.occ > 0 || b.collapsed) return; if (b.sc) { n += b.inf; allOutZ(b); if (b.dst === 0) b.dhp = 0; } else { const k = Math.min(b.inf, 14); if (b.dst === 0) { b.dst = 1; b.dhp = 0; } for (let q = 0; q < k; q++) zedOut(b); b.inf -= k; n += k; } }); return n;
}
// everything within reach turns towards a place and keeps going until it gets there
// (never all of them: the rest go on working through the streets)
const share = (lo, hi) => Math.min(hi, Math.max(lo, S.zombies * 0.35));
export function herd(x, z, r, secs, b = null, most = 6) {
  const L = (W.hordes || []).filter((h) => !h.into && isEast(h.x) === isEast(x) && Math.hypot(h.x - x, h.z - z) < r).sort((p, q) => Math.hypot(p.x - x, p.z - z) - p.n * 2 - Math.hypot(q.x - x, q.z - z) + q.n * 2).slice(0, most); let n = 0;
  const cap = share(130, 480); for (const h of L) { if (n >= cap) break; h.goal = { x, z, b, until: W.t + secs }; h.dwell = 0; h.retT = 0; h.field = null; n += h.n; }
  if (n < 90) n += muster(x, z, Math.min(r, 620), 220, { x, z, b, until: W.t + secs }, (q) => isEast(q) === isEast(x)); return n;
}
// across the deck: the place they want is on the far side of it
function press(br, r, secs, most = 5) {
  const z = RP(br.j), g = { x: br.fight.st === 'coming' || br.fight.st === 'quiet' ? X0() - 120 : X1() + 70, z, b: null, press: true, until: W.t + secs }; let n = 0; const L = (W.hordes || []).filter((h) => !h.into && !isEast(h.x) && Math.hypot(h.x - X0(), h.z - z) < r && (!h.goal || !h.goal.b)).sort((p, q) => Math.hypot(p.x - X0(), p.z - z) - p.n - Math.hypot(q.x - X0(), q.z - z) + q.n).slice(0, most);
  const cap = share(240, 560); for (const h of L) { if (n >= cap) break; if (!h.goal || h.goal.x !== g.x || h.goal.z !== z) { h.field = null; h.retT = 0; h.dwell = 0; } h.goal = g; n += h.n; } return n < 170 ? n + muster(X0(), z, r * 0.8, 260, g, (q) => !isEast(q)) : n;
}
// they set off for the river; the fight starts once they get there
export function battle(br) {
  const F = br.fight, z = RP(br.j); if (!br.up || F.st !== 'quiet') return false; const n = emptyOut(X0() - 60, z, 420, 170) + press(br, 750, 230); if (n < 60) return false;
  F.st = 'coming'; F.tries = (F.tries || 0) + 1; F.t = 0; F.quiet = 0; F.peak = 0; F.n0 = n; radio('AIR', pick([`Big group on the move, ${n > 150 ? 'hundreds of them' : 'maybe a hundred'}, heading east for the ${nameOf(br)}.`, `They're turning toward the river. All of them. They're going for the ${nameOf(br)}.`])); return true;
}
function begin(br, n) {
  const F = br.fight, z = RP(br.j); F.st = 'battle'; F.t = 0; addNoise(X0() + 20, z, 500, 6); addEvent((X0() + X1()) / 2, z, 16);
  W.banner = { text: `The battle for the ${nameOf(br)}`, sub: `${n > 150 ? 'Hundreds of them are' : 'They are'} coming down to the river.`, t: 6, at: { x: (X0() + X1()) / 2, z } };
  radio('CMD', pick([`${nameOf(br)}, you have a large group inbound, moving on foot, west side. Hold until the charges are set.`, `All stations at the ${nameOf(br)}: here they come. Nobody fires until they reach the deck.`])); W.news = `LIVE: Infected are massing at the ${nameOf(br)}. Troops have orders to hold it.`; W.timeline.push({ clock: W.clock, text: `The battle for the ${nameOf(br)} begins` }); musicSting('horde');
}
function fight(br, step) {
  const F = br.fight, z = RP(br.j), a = X0(), b = X1(), hw = C.edges[br.e].hw + 6; F.t += step; let n = 0, deck = 0, wall = 0, over = 0;
  for (const i of zlist) { const x = A.x[i], q = Math.abs(A.z[i] - z); if (q > 75) continue; if (x > a - 75 && x < a) n++; else if (x >= a && x < b && q < hw) { deck++; if (x > b - 14) wall++; } else if (x >= b + 3 && x < b + 90 && q < 60) over++; }
  F.n = n + deck; if (F.st === 'coming') { // they gather a couple of blocks back, then come down to the water together
    let near = 0; for (const i of zlist) if (A.x[i] > a - 230 && A.x[i] < a && Math.abs(A.z[i] - z) < 130) near++; F.near = near; if (F.t % 30 < step) press(br, 600, 90);
    if (near >= Math.min(90, F.n0 * 0.55) || F.t > 110 && near >= 30) { begin(br, near); press(br, 420, 120); } else if (F.t > 230) { F.st = 'quiet'; F.t = 0; } return; } F.peak = Math.max(F.peak, F.n); const u = UNITS.find((q) => q.id === br.unit), men = u ? u.members.length : 0, bar = W.barriers.find((o) => o.bridge === br.j);
  if (F.t < 170 && F.t % 24 < step) { press(br, 420, 80); addNoise(a + 25, z, 420, 4); }
  if (bar && bar.peds && wall > 3) { F.wall -= wall * step; if (F.wall <= 0) { bar.peds = false; bar.broken = true; const k = W.barriers.indexOf(bar); if (k >= 0) W.barriers.splice(k, 1); sfx('concrete', b, z, 0.9); for (let k = 0; k < 14; k++) fx_dust(b - 4, z + R(-6, 6), 1.5); radio('UNIT', `${nameOf(br)}: the barrier's going! It's going!`); } }
  if (F.st === 'battle' && F.n >= 14 && CFG.bridges) { F.st = 'wiring'; F.left = F.wire; radio('CMD', pick([`Engineers are wiring the ${nameOf(br)}. They need ${Math.round(F.wire / 5) * 5} seconds. Give it to them.`, `Set the charges on the ${nameOf(br)}. Everybody off the deck.`])); }
  if (F.st === 'wiring') { F.left -= step * (men > 5 ? 1.15 : men > 1 ? 0.85 : 0.35); if (Math.random() < 0.3 * step) fx_smoke(R(a, b), 0.5, z + R(-5, 5), 0.3, 0.4);
    if (F.left <= 0 && F.dud) { // the one that doesn't go off
      F.st = 'dud'; F.dt = 0; radio('CMD', `Fire the charges on the ${nameOf(br)}. Fire. ...Fire!`); after(5, () => { radio('UNIT', `Nothing! Nothing happened! The line's cut somewhere under the ${nameOf(br)}!`); if (W.camView) u && u.members.length && say(u.members[0], 'It didn\'t go off!', 3); }); W.timeline.push({ clock: W.clock, text: `The charges fail under the ${nameOf(br)}` }); press(br, 700, 160); return; }
    if (F.left <= 0 && (F.n > 3 || F.t > 60)) { F.st = 'blown'; W.river.blown = (W.river.blown || 0) + 1; demolishBridge(br); const d = deck; after(6, () => { W.banner = { text: `The ${nameOf(br)} is down`, sub: d > 8 ? `Blown in time, with ${d} of them on it.` : 'Blown in time. Nothing crosses there now.', t: 6 }; W.timeline.push({ clock: W.clock, text: `The ${nameOf(br)} is blown up` }); radio('CMD', pick(['Bridge is in the water. Good work. Next one.', `That's the ${nameOf(br)} gone. God help anyone still on the other side.`])); }); return; } }
  if (F.st === 'dud') { F.dt += step; if (F.dt > 14 && (F.n > 9 || F.dt > 60) && !F.open) { F.open = true; const k = W.barriers.indexOf(bar); if (bar) { bar.peds = false; bar.broken = true; } if (k >= 0) W.barriers.splice(k, 1); sfx('concrete', b, z, 0.9); for (let q = 0; q < 14; q++) fx_dust(b - 4, z + R(-6, 6), 1.5); radio('UNIT', `${nameOf(br)}: we're almost dry. The barrier's going. Falling back, falling back!`); if (u) { u.fixed = false; for (const i of u.members) { A.ammo[i] = Math.min(A.ammo[i], RI(0, 14)); if (Math.random() < 0.3) A.panic[i] = 1; } } } if (F.open && F.dt > 75) { lost(br, over); return; } if (F.dt % 20 < step) press(br, 700, 120); }
  if (over >= 7 || (men <= 0 && deck > 4 && F.t > 15)) { lost(br, over); return; }
  if (F.n < 4) F.quiet += step; else F.quiet = 0;
  if (F.quiet > 26 && F.t > 45 && F.st !== 'dud') { F.st = 'quiet'; F.t = 0; if (F.peak > 10) { radio('CMD', pick([`${nameOf(br)} reports the deck is clear. They held it.`, `${nameOf(br)}: that was the last of them. For now.`])); W.timeline.push({ clock: W.clock, text: `The ${nameOf(br)} holds` }); } }
}
function lost(br, n) {
  const F = br.fight, z = RP(br.j); F.st = 'lost'; W.river.lost++; const u = UNITS.find((q) => q.id === br.unit); if (u) u.fixed = false; for (let k = W.barriers.length - 1; k >= 0; k--) if (W.barriers[k].bridge === br.j) W.barriers.splice(k, 1);
  for (const e of C.edges) if (e === C.edges[br.e]) e.blocked = false; br.screen = null;
  W.banner = { text: `The ${nameOf(br)} has fallen`, sub: 'They are across the river.', t: 7 }; W.news = `The ${nameOf(br)} is overrun. Infected are crossing into the east side.`; W.timeline.push({ clock: W.clock, text: `The ${nameOf(br)} is overrun` }); addEvent(X1(), z, 16); musicSting('horde');
  radio('UNIT', pick([`They're through! ${nameOf(br)}, they are through! The charges never went off.`, `${nameOf(br)}: we can't hold them, we're falling back. The detonator's dead. I say again, the bridge is still up.`]));
  after(R(5, 9), () => radio('EAS', 'EMERGENCY ALERT: East San Aurelio is no longer safe. If you were told to shelter east of the river, leave now.')); herd(X1() + 160, z + R(-120, 120), 900, 120, null, 3);
}

// ---------- somebody was bitten ----------
export function slip(kind = pick(['walk', 'walk', 'soldier'])) {
  const up = C.bridges.filter((b) => b.up); if (!up.length && kind !== 'boat') return false; const br = pick(up.length ? up : C.bridges), z = RP(br.j), x = X1() + 24; let to = null, bs = -1;
  around(x, z, 330, (b, d) => { if (!isEast(b.door.x) || b.occ < 10 || b.inf > 0 || b.dst !== 0 || b.station || b.shelter || b.strong || !b.draw || b.door.wx === undefined || d < 70) return; const s = Math.min(40, b.occ) - d * 0.08 + Math.random() * 20; if (s > bs) { bs = s; to = b; } });
  if (kind === 'soldier') { const u = UNITS.find((q) => q.id === br.unit); const i = u && u.members.find((j) => A.st[j] === ST.ALIVE && !(A.bite[j] > 0)); if (i !== undefined && i >= 0) { A.bite[i] = R(35, 60); A.hid[i] = 1; if (P0(i)) say(i, pick(['It\'s nothing. Caught it on the wire.', 'I\'m fine. I said I\'m fine.']), 3); } }
  if (!to) return false; const n = RI(3, 5), L = []; for (let k = 0; k < n; k++) { const i = spawnCiv(x + R(-3, 3), z + (k % 2 ? 9 : -9) + R(-2, 2), 0, stranger()); if (i >= 0) L.push(i); } if (!L.length) return false;
  const bit = L.slice(0, RI(1, 2)); for (const i of bit) { A.bite[i] = Math.hypot(to.door.x - x, to.door.z - z) / 2.2 + R(20, 45); A.hid[i] = 1; } W.river.slips++;
  const g = gatherStreet(x, z, 20, n, 'new', doorTo('new', to), { wait: 0, sp: 2.4 }); if (g) say(L[0], pick(['We made it. We\'re across.', 'Show them your hands. That\'s it. Keep walking.', 'Don\'t say anything about your arm.']), 3.5);
  radio('UNIT', pick([`${nameOf(br)}: ${n} more through screening. They look clean.`, `${nameOf(br)}: passed ${n} on foot. One of them's limping. Says it's an ankle.`]), true); return true;
}
const crowd = (br) => { let n = 0; const z = RP(br.j); for (const h of W.hordes || []) if (!isEast(h.x)) n += h.n * Math.max(0, 1 - Math.hypot(h.x - X0(), h.z - z) / 700); return n - (br.fight.tries || 0) * 30; };
const P0 = (i) => A.st[i] === ST.ALIVE;

export function updateBridges(dt) {
  T += dt; if (T < 0.5) return; const step = T; T = 0; if (!B) return; for (let k = later.length - 1; k >= 0; k--) { later[k][0] -= step; if (later[k][0] <= 0) later.splice(k, 1)[0][1](); }
  for (const br of C.bridges) if (br.fight.st === 'coming' || br.fight.st === 'dud' || br.fight.st === 'battle' || br.fight.st === 'wiring') fight(br, step);
  if (W.phase < 4 || W.standDown) return; const t4 = W.t - W.phaseSimT[4], up = C.bridges.filter((b) => b.up && b.fight.st === 'quiet');
  // one bridge at a time, sooner as the west side empties
  if (!B.next) B.next = W.t + R(55, 85);
  if (W.t > B.next && up.length && !C.bridges.some((b) => b.fight.st === 'coming' || b.fight.st === 'dud' || b.fight.st === 'battle' || b.fight.st === 'wiring')) { if (S.zombies > 60 && battle(up.sort((p, q) => crowd(q) - crowd(p) + R(-40, 40))[0])) B.next = W.t + R(60, 110); else B.next = W.t + 20; }
  // and the one nobody noticed
  let e = 0; if (S.eastZ > 0) e = S.eastZ; else for (const b of C.buildings) if (b.inf > 0 && b.door && isEast(b.door.x)) e += b.inf; B.east = e;
  if (!B.slipT) B.slipT = W.t + R(70, 130); if (W.t > B.slipT && e < 3 && B.slips < 4) { slip(); B.slipT = W.t + R(80, 130); }
  if (e >= 3 && !B.seen) { B.seen = true; const w = where(); W.banner = { text: 'It is on the safe side', sub: `Infected east of the river, ${w ? `on ${w}` : 'and nobody saw them cross'}.`, t: 7 }; W.news = 'CONFIRMED: Infected on the east side of the Arroyo. Officials had called it safe.'; W.timeline.push({ clock: W.clock, text: 'The infection turns up on the east side' }); radio('DISP', `Caller ${w ? `on ${w}` : 'on the east side'} says a man they took in has attacked the family. That's east of the river. Repeat, east of the river.`); musicSting('horde'); for (const b of C.buildings) if (b.door && isEast(b.door.x) && b.inf > 0) { sendUnit('patrol', b.door.x, b.door.z, 6); break; } }
}
function where() { for (const i of zlist) if (isEast(A.x[i])) { addEvent(A.x[i], A.z[i], 14); return locName(A.x[i], A.z[i]); } const b = C.buildings.find((q) => q.inf > 0 && q.door && isEast(q.door.x)); if (b) addEvent(b.door.x, b.door.z, 14); return b ? locName(b.door.x, b.door.z) : ''; }
