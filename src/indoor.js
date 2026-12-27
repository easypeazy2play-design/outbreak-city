// Everyone indoors. The people in a building are real: each has a name, clothes, a place in a room and
// somewhere to be. Whoever walks out of a door is the person who was standing in the hall a moment ago,
// whoever walks in keeps going to a chair, and nobody turns unless something actually got to them.
//
// A building nobody has looked at or touched is only a list of names (b.occ of them). The first time it matters
// (someone opens it up, or something gets in) those names are given bodies, and from then on b.occ and b.inf
// are simply how many of them there are.
import { C } from './city.js';
import { W, CFG, addNoise } from './state.js';
import { R, RI, clamp } from './util.js';
import { A, S, STREETS, ST, RO, MD, spawnCiv, spawnResponder, spawnZombie, civOut, walkOut, breakDoor, setLooks, zk } from './sim.js';
import { P, duty, ident, insidersOf, noteEnter, lifeEv, hf, where, stranger } from './persons.js';
import { looksOf, drain } from './looks.js';
import { layout, standSpot, clearLine, findPath, navOf, exitField, stairField, spread, cellOf, cellAt, followField, walkTo, standNear, crossesWall, FAR } from './interiors.js';
import { work, lendHand, helpStep, syncBarricade, dropJob, clearDoor, slideAside } from './barricade.js';
import { isMed, hospitalPrep, hospitalCiv } from './hospital.js';
import { pickAct, actStep, leaveAct, settleIn } from './routine.js';
import { fx_blood, fx_tracer } from './render.js';
import { sfx } from './audio.js';
import { knewThem } from './brain.js';
import { lieSeg, SEG, placeAt, place, PLACE_N, REACH } from './bodies.js';
import { fallOf } from './moves.js';
import { opens, beats, updateDoors, doorBetween, shut, spot, sideOf } from './doors.js';

let live = [];
export function resetIndoor() { live = []; }
export const real = (b) => !!(b && (b.draw || b.arena) && !b.collapsed && !b.channel && b.door && b.door.wx !== undefined);

function body(pid, x, z) {
  const id = ident(pid);
  return { pid, x, z, h: hf(pid, 78) * 6.28, y: 0, zom: false, fem: id.fem, role: hf(pid, 77), nerve: id.stats.nerve, fit: id.stats.fitness, L: looksOf(pid), hp: 100, bite: 0, duty: duty.get(pid) || 0, ammo: 45, clip: 'idle', ct: 0, t: hf(pid, 79) * 5, act: null, plan: null, stun: 0 };
}
function infect(a) { // from here on they're one of them
  const f = CFG.zspeed === 'runners' ? 1 : CFG.zspeed === 'mixed' ? (Math.random() < 0.3 ? 1 : 0) : 0;
  Object.assign(a, { zom: true, bite: 0, hp: 70, fast: f, spd: f ? R(2.9, 3.6) : R(0.85, 1.3), L: a.L.drained ? a.L : Object.assign(drain(a.L, a.pid), { drained: 1 }), act: null, pat: null, staff: false, leave: null, plan: null, vic: null, feed: 0, lv: 0, go: false, pin: null, down: false, path: null, worker: false });
}

// ---------- giving the people in a building their bodies ----------
export function ensure(b) {
  if (b.sc) return b.sc;
  if (!real(b)) return null;
  const L = layout(b); if (!L) return null;
  const sc = b.sc = { civ: [], zom: [], up: [], upZ: [], dead: [], lag: Math.random() * 0.4, seen: -99, doorT: 0, stT: 0, alarm: -99, t: 0, fT: 0, Fc: null, Fz: null };
  const ids = insidersOf(b), area = (b.x1 - b.x0) * (b.z1 - b.z0), cap = b.arena ? 150 : b.hospital ? 60 : 36;
  const down = L.stairs ? Math.min(ids.length, cap, Math.max(Math.ceil(ids.length / L.floors), Math.round(area / 24))) : ids.length;
  // anyone we know, or who's hiding a bite, is on the floor you can see
  const bites = new Map(); let loose = []; for (const q of b.pend) { if (q.pid >= 0 && ids.includes(q.pid)) bites.set(q.pid, q.t); else loose.push(q.t); }
  ids.sort((p, q) => (bites.has(q) ? 2 : 0) + (P.has(q) ? 1 : 0) - (bites.has(p) ? 2 : 0) - (P.has(p) ? 1 : 0) || hf(p, 80) - hf(q, 80));
  ids.forEach((pid, k) => {
    const c = body(pid, 0, 0); if (bites.has(pid)) c.bite = Math.max(0.5, bites.get(pid)); else if (loose.length) c.bite = Math.max(0.5, loose.pop());
    if (k < down) sc.civ.push(c); else sc.up.push(c);
  });
  if (isMed(b)) hospitalPrep(b, sc, true);
  for (const c of sc.civ) if (!c.pat) settleIn(b, sc, c);
  live.push(b); count(b, sc);
  return sc;
}
function count(b, sc) {
  b.occ = sc.civ.length + sc.up.length; b.inf = sc.zom.length + sc.upZ.length;
  b.pend.length = 0; for (const l of [sc.civ, sc.up]) for (const c of l) if (c.bite > 0) b.pend.push(c); for (const d of sc.dead) if (d.rise > 0) b.pend.push(d);
}
const cut = (l, a) => { const k = l.indexOf(a); if (k >= 0) l.splice(k, 1); return k >= 0; };
const gone = (b, sc, c) => { dropJob(c); if (c.act) leaveAct(c, true); if (c.pat) { c.pat.occBy = null; c.pat = null; } cut(sc.civ, c) || cut(sc.up, c) || cut(sc.zom, c) || cut(sc.upZ, c) || cut(sc.dead, c); };
export function findIn(b, pid) { const sc = b.sc; if (!sc) return null; for (const l of [sc.civ, sc.zom, sc.dead, sc.up, sc.upZ]) for (const a of l) if (a.pid === pid) return a; return null; }
export const upstairs = (b, a) => b.sc.up.includes(a) || b.sc.upZ.includes(a) || !!a.up;

// ---------- coming in ----------
// the agent in slot i has stepped through the door (or over a window sill); from here they carry on as themselves
export function comeIn(b, i, via = null) {
  const pid = A.pid[i], z = A.st[i] === ST.ZOMBIE;
  if (!real(b)) { noteEnter(pid, b); if (z) b.inf++; else { b.occ++; if (A.bite[i] > 0) b.pend.push({ pid, t: Math.max(1, A.bite[i]) }); } return; }
  const sc = z || A.bite[i] > 0 || A.role[i] !== RO.CIV || b.sc ? ensure(b) : null; noteEnter(pid, b);
  if (!sc) { b.occ++; return; }
  const c = body(pid, A.x[i], A.z[i]); c.h = A.h[i]; c.hp = Math.max(5, A.hp[i]); c.bite = z ? 0 : A.bite[i];
  c.L = { shirt: [A.cr[i], A.cg[i], A.cb[i]], pants: [A.pr[i], A.pg[i], A.pb[i]], hair: [A.hr[i], A.hg[i], A.hb[i]], skin: [A.kr[i], A.kg[i], A.kb[i]] };
  if (z) { c.L.drained = 1; infect(c); c.hp = A.hp[i]; c.fast = A.fast[i]; c.spd = c.fast ? R(2.9, 3.6) : A.spd[i]; sc.zom.push(c); }
  else { const p = P.get(pid); if (p && c.bite > 0) p.biteEnd = W.t + c.bite; sc.civ.push(c); c.clip = 'walk'; }
  if (via) { c.mv = { x0: c.x, z0: c.z, y0: 0.5, h0: via.h, x1: via.x, z1: via.z, y1: 0, h1: via.h, t: 0, d: 1.2, clip: 'climb' }; }
  count(b, sc);
}
// people brought in who never had a body outside (the street was too full)
export function arrive(b, n, bites = []) {
  if (!real(b) || !b.sc) { b.occ += n; for (const t of bites) b.pend.push({ pid: -1, t }); return; }
  for (let k = 0; k < n; k++) { const pid = stranger(); noteEnter(pid, b); const d = b.door, c = body(pid, d.wx - d.nx * 0.9, d.wz - d.nz * 0.9); c.bite = bites[k] || 0; b.sc.civ.push(c); }
  count(b, b.sc);
}

// ---------- going out ----------
function toStreet(b, sc, c, panic) {
  const cop = !c.zom && c.duty === 1, j = c.zom ? spawnZombie(c.x, c.z, -1, c.pid) : cop ? spawnResponder(c.x, c.z, RO.COP, -1, { pid: c.pid }) : spawnCiv(c.x, c.z, 0, c.pid); if (j < 0) return -1;
  gone(b, sc, c); where.set(c.pid, { b: -1 }); if (b.vis) { const k = b.vis.indexOf(c.pid); if (k >= 0) b.vis.splice(k, 1); } if (b.firstZ === c.pid) b.firstZ = -1;
  if (!cop) setLooks(j, c.L.shirt, c.L.pants, c.L.hair, c.L.skin); A.hp[j] = c.hp; A.h[j] = c.h;
  if (cop) { A.ammo[j] = Math.max(6, c.ammo); A.bite[j] = Math.max(0, c.bite); A.gx[j] = b.door.x + b.door.nx * R(1, 5) + b.door.nz * R(-4, 4); A.gz[j] = b.door.z + b.door.nz * R(1, 5) + b.door.nx * R(-4, 4); } else
  if (c.zom) { A.fast[j] = c.fast; if (!c.fast) A.spd[j] = c.spd; }
  else { A.bite[j] = Math.max(0, c.bite); if (c.bite > 0) A.hid[j] = Math.random() < CFG.hidden ? 1 : 0; A.panic[j] = panic; if (panic > 0) A.mode[j] = MD.FLEE; }
  walkOut(j, b, c.x, c.z); count(b, sc);
  return j;
}
// ask someone to leave. They walk to the door first; `then` is told which agent they became once they're out
export function sendOut(b, panic = 0, pid = -1, then = null) {
  if (!b.sc) { if (b.occ <= 0) return false; const j = civOut(b, panic, pid); if (j < 0) return false; b.occ--; if (then) then(j); return true; }
  const sc = b.sc; let c = null;
  if (pid >= 0) c = sc.civ.find((q) => q.pid === pid) || sc.up.find((q) => q.pid === pid);
  else { let bd = 1e9; const X = exitField(b), N = navOf(b); for (const q of sc.civ) { if (q.leave || q.pat || q.staff || q.job || q.down || q.pin || q.sts || (P.has(q.pid) && panic < 0.5) || q.duty && panic < 1) continue; const d = X[cellOf(N, q.x, q.z)] + Math.random() * 60; if (d < bd) { bd = d; c = q; } } if (!c) c = sc.up.find((q) => !q.leave && !(q.duty && panic < 1)); }
  if (!c || c.down) return false;
  c.leave = { panic, then, t: 0 }; if (c.job || c.helpOn) dropJob(c); return true;
}
function out(b, sc, c) { // at the door
  if (sc.doorT > 0) return false;
  const l = c.leave || { panic: 1 }, j = toStreet(b, sc, c, l.panic); if (j < 0) { sc.doorT = 2; return false; }
  // whatever was after them goes out after them
  if (!c.zom && l.panic > 0 && sc.zom.length) { const N = navOf(b), X = exitField(b); let k = 2; for (const z of sc.zom) if (k > 0 && !z.go && !z.vic && !(z.feed > 0) && X[cellOf(N, z.x, z.z)] < 34 && Math.random() < 0.55) { z.go = true; k--; } }
  sc.doorT = l.panic > 0 || c.zom ? 0.32 : 0.7; if (l.then) l.then(j); return true;
}
// a crew goes out to a car. Whoever is out of sight goes first
export function crewOut(b, n) { if (!b.sc) { b.occ = Math.max(Math.min(b.occ, 7), b.occ - n); return; } const sc = b.sc; for (const l of [sc.up, sc.civ]) for (const c of l.slice()) if (n > 0 && b.occ > 7 && c.duty === 1 && !c.leave && !c.pin && (l === sc.up || !sc.vis)) { gone(b, sc, c); where.set(c.pid, { b: -1 }); count(b, sc); n--; } }
// lifted off the roof: whoever is upstairs goes first, the rest start climbing
export function offRoof(b, n) {
  const sc = b.sc; if (!sc) { n = Math.min(n, b.occ); b.occ -= n; return n; }
  let k = 0; while (k < n && sc.up.length) { const c = sc.up.shift(); where.set(c.pid, { b: -1 }); lifeEv(c.pid, 'lifted'); const p = P.get(c.pid); if (p) { p.gone = 'AIRLIFTED OUT'; p.goneT = W.t; } k++; }
  callUp(b, 24); count(b, sc); return k;
}
export function callUp(b, n) { const sc = b.sc; if (!sc) return; for (const c of sc.civ) if (n > 0 && !c.goUp && !c.pin && !c.down) { c.goUp = true; if (c.job || c.helpOn) dropJob(c); n--; } }

// ---------- dying in there ----------
function fall(b, sc, c, cause, rise) {
  const wasDown = c.down || c.y > 0.3, wasZ = c.zom, inUp = sc.up.includes(c) || sc.upZ.includes(c), hb = c.pat ? c.y : 0;
  gone(b, sc, c); Object.assign(c, { up: inUp, dead: true, ct: wasDown ? 9 : 0, clip: wasDown ? 'dead' : 'death', lie: c.down ? c.lie : c.y > 0.3 ? 3 : undefined, pl: null, kx: 0, kz: 0, rise, pin: null, down: false, sts: null, mv: null, leave: null, y: hb, wasZ, bite: 0 });
  sc.dead.push(c); lifeEv(c.pid, wasZ ? 'destroyed' : 'died', { cause, x: c.x, z: c.z });
  if (wasZ) W.stats.zombiesKilled++; else W.stats.killed++;
  if (!wasZ) { sc.alarm = W.t; const p = P.get(c.pid); if (p) p.biteEnd = 0; }
  if (sc.vis && !inUp) { sfx(wasZ ? 'zdeath' : c.fem ? 'hurtF' : 'hurtM', c.x, c.z, 0.8); }
  const old = sc.dead.filter((d) => !(d.rise > 0)); if (old.length > 14 && !sc.vis) cut(sc.dead, old[0]);
}
export function killLiving(b, n, cause = 'shot') {
  const sc = b.sc; if (!sc) { n = Math.min(n, b.occ); b.occ -= n; W.stats.killed += n; return n; }
  const d = b.door; let k = 0;
  while (k < n && b.occ > 0) { const l = sc.civ.filter((c) => !c.sts).sort((p, q) => (p.x - d.wx) ** 2 + (p.z - d.wz) ** 2 - (q.x - d.wx) ** 2 - (q.z - d.wz) ** 2), c = l[0] || sc.up[0]; if (!c) break; fall(b, sc, c, cause, c.bite > 0 ? R(7, 16) : -1); count(b, sc); k++; }
  return k;
}
export function killInfected(b, n) {
  const sc = b.sc; if (!sc) { n = Math.min(n, b.inf); b.inf -= n; return n; }
  let k = 0; while (k < n) { const z = sc.zom.find((q) => q.vic) || sc.zom[0] || sc.upZ[0]; if (!z) break; free(z); fall(b, sc, z, 'headshot', -1); k++; }
  count(b, sc); return k;
}
// the building comes down on them
export function buried(b) {
  const sc = b.sc; if (!sc) return null; const out = [];
  for (const c of sc.civ.concat(sc.up)) { if (Math.random() < 0.7) { W.stats.killed++; lifeEv(c.pid, 'died', { cause: 'crush' }); } else out.push(c.pid); where.set(c.pid, { b: -1 }); }
  const zs = sc.zom.concat(sc.upZ, sc.dead.filter((d) => d.rise > 0)).map((z) => z.pid);
  b.sc = null; b.occ = b.inf = 0; b.pend.length = 0; return { out, zs };
}
export function allOutZ(b) { if (b.sc) for (const z of b.sc.zom.concat(b.sc.upZ)) z.lv = 0.01; }

// ---------- moving ----------
const mover = (b, dt) => (a, tx, tz, sp) => {
  let left = sp * dt;
  if (Math.hypot(tx - a.x, tz - a.z) < 0.7 && !crossesWall(b.lay, a.x, a.z, tx, tz) || clearLine(b, a.x, a.z, tx, tz)) { a.path = null; walkTo(a, tx, tz, left); }
  else {
    if (!a.path || Math.hypot((a.ptx || 0) - tx, (a.ptz || 0) - tz) > 0.5 || W.t - (a.pT || 0) > 4) { a.path = findPath(b, a.x, a.z, tx, tz) || []; a.ptx = tx; a.ptz = tz; a.pT = W.t; }
    while (left > 1e-4 && a.path.length) { const [px, pz] = a.path[0]; left -= walkTo(a, px, pz, left); if (Math.hypot(px - a.x, pz - a.z) < 0.04) a.path.shift(); else break; }
  }
  return Math.hypot(tx - a.x, tz - a.z);
};
// a short move that isn't walking: sitting down, getting out of bed, over a sill. It takes time and goes where it says
export function glide(a, x, z, y, h, d, clip) { a.mv = { x0: a.x, z0: a.z, y0: a.y || 0, h0: a.h, x1: x, z1: z, y1: y, h1: h, t: 0, d, clip }; }
function gliding(a, dt) {
  const m = a.mv; m.t += dt; const k = Math.min(1, m.t / m.d), e = k * k * (3 - 2 * k); let dh = m.h1 - m.h0; while (dh > Math.PI) dh -= 6.2832; while (dh < -Math.PI) dh += 6.2832;
  a.x = m.x0 + (m.x1 - m.x0) * e; a.z = m.z0 + (m.z1 - m.z0) * e; a.y = m.y0 + (m.y1 - m.y0) * e; a.h = m.h0 + dh * e; a.clip = m.clip; a.ct = m.t; if (k >= 1) a.mv = null;
}
// out of a seat or a bed and onto the floor beside it
function standUp(b, c, d = 0.4) {
  const q = standNear(b, c.x, c.z); if (q < 0) { c.y = 0; return; }
  const [x, z] = cellAt(navOf(b), q); if (Math.hypot(x - c.x, z - c.z) < 0.12 && c.y < 0.05) return;
  glide(c, x, z, 0, Math.atan2(x - c.x, z - c.z), d, c.zom ? 'zwalk' : 'walk');
}
function startStairs(b, sc, c, up) { const s = b.lay.stairs; sc.stT = b.arena ? 0.22 : 0.75; c.sts = { up, k: up ? 0 : 1, d: c.zom ? 4.5 : c.leave && c.leave.panic > 0 || c.plan === 'up' ? 1.5 : 3 }; if (up) glide(c, s.x0, s.z0, 0, Math.atan2(s.x1 - s.x0, s.z1 - s.z0), 0.4, c.zom ? 'zwalk' : 'walk'); else { c.x = s.x1; c.z = s.z1; c.y = s.h; } }
function onStairs(b, sc, c, dt) {
  const s = b.lay.stairs, t = c.sts; t.k += (t.up ? 1 : -1) * dt / t.d; const k = clamp(t.k, 0, 1), sx = t.up ? 1 : -1;
  c.x = s.x0 + (s.x1 - s.x0) * k; c.z = s.z0 + (s.z1 - s.z0) * k; c.y = s.h * k; c.h = Math.atan2((s.x1 - s.x0) * sx, (s.z1 - s.z0) * sx);
  c.clip = c.zom ? 'zwalk' : t.d < 2 ? 'run' : 'stairs';
  if (t.up && t.k >= 1) { c.sts = null; c.y = 0; c.plan = null; c.goUp = false; if (c.zom) { cut(sc.zom, c); sc.upZ.push(c); c.at = R(1.5, 5); } else { cut(sc.civ, c); sc.up.push(c); } }
  else if (!t.up && t.k <= 0) { c.sts = null; c.y = 0; }
}

// ---------- being caught ----------
const turn = (h, to, k) => h + Math.atan2(Math.sin(to - h), Math.cos(to - h)) * k;
// a small move that never goes through a wall or into the furniture
function budge(b, a, dx, dz) { const N = navOf(b), x = a.x + dx, z = a.z + dz; if (N.g[cellOf(N, x, z)] && !N.g[cellOf(N, a.x, a.z)] || crossesWall(b.lay, a.x, a.z, x, z)) return false; a.x = x; a.z = z; return true; }
// an infected gets down beside somebody on the floor, each in a place of its own. true once it's there
function beside(b, sc, z, v, dt, go) {
  const N = navOf(b), pl = v.pl || (v.pl = []), s = lieSeg(v.x, v.z, v.h, v.lie ?? (v.dead ? fallOf(v.pid) : 3), [0, 0, 0, 0]), mx = (s[0] + s[2]) / 2, mz = (s[1] + s[3]) / 2;
  let k = z.plV === v && pl[z.plK] && pl[z.plK].z === z ? z.plK : -1;
  if (k < 0) { let bd = 1e9; for (let q = 0; q < PLACE_N; q++) { if (pl[q] && sc.t - pl[q].t < 0.4 && pl[q].z !== z) continue; placeAt(s, q); if (N.g[cellOf(N, place.x, place.z)] || crossesWall(b.lay, mx, mz, place.x, place.z)) continue; const d = Math.hypot(place.x - z.x, place.z - z.z) + (q < 2 ? -0.5 : q > 3 ? 0.4 : 0); if (d < bd) { bd = d; k = q; } } }
  if (k < 0) return false; z.plV = v; z.plK = k; pl[k] = { z, t: sc.t }; placeAt(s, k); const px = place.x, pz = place.z, ph = place.h, d = Math.hypot(px - z.x, pz - z.z);
  if (d > 0.12) { if (d < 1.6) { const m = Math.min(d, 2.6 * dt); if (!budge(b, z, (px - z.x) / d * m, (pz - z.z) / d * m)) go(z, px, pz, 2.2); } else go(z, px, pz, 2.2); }
  if (d > 0.4) { z.h = turn(z.h, Math.atan2(px - z.x, pz - z.z), Math.min(1, dt * 9)); z.clip = z.fast ? 'zrun' : 'zreach'; return false; }
  z.h = turn(z.h, ph, Math.min(1, dt * 9)); z.kn = 0.2; z.clip = v.dead ? 'zfeed' : 'zmaul'; return true;
}
const free = (z) => { if (z.vic) { if (z.vic.pin === z) { z.vic.pin = null; } z.vic = null; } };
function bitten(b, c, z) {
  if (c.bite > 0) return; c.bite = R(CFG.incubMin, CFG.incubMax); W.stats.bites = (W.stats.bites || 0) + 1;
  lifeEv(c.pid, 'bitten', { x: c.x, z: c.z, by: z ? z.pid : -1 }); const p = P.get(c.pid); if (p) p.biteEnd = W.t + c.bite;
}
function claw(b, sc, c, z) {
  const K = zk(), pinned = c.down; c.hp -= R(16, 30) * Math.sqrt(K) * (pinned || c.pat ? 1 : 0.5); if (Math.random() < Math.min(1, CFG.bite * (0.75 + 0.25 * K)) * (pinned ? 1.6 : c.pat ? 1 : 0.5)) bitten(b, c, z);
  if (sc.vis) { sfx(Math.random() < 0.5 ? 'claw' : 'bite', c.x, c.z, 0.7); if (Math.random() < 0.5) sfx(c.fem ? 'screamF' : 'screamM', c.x, c.z, 0.8); fx_blood(c.x, c.z, 0.5); }
  if (Math.random() < 0.3) addNoise(b.door.x, b.door.z, 35, 2); sc.alarm = Math.max(sc.alarm, W.t - 1);
}
function held(b, sc, c, dt) {
  const z = c.pin; if (!z || z.vic !== c || !sc.zom.includes(z)) { c.pin = null; if (c.down) { c.down = false; c.stun = 1.4; c.clip = c.lie === 4 ? 'getupF' : 'getup'; c.ct = 0; c.act = null; } return false; }
  c.gr += dt; c.hit = (c.hit ?? 0.5) - dt * (1 + 0.6 * (c.crowd || 0)); if (c.hit <= 0) { c.hit = R(0.9, 1.4) / Math.sqrt(zk()); claw(b, sc, c, z); }
  if (c.hp <= 0) { const y = c.y; free(z); z.feed = R(2.5, 6); z.fx = c; fall(b, sc, c, 'zombie', R(7, 16) / zk()); c.y = y; return true; }
  if (c.pat) { c.clip = 'bedfear'; return true; }
  const by = Math.min(2, c.crowd || 0);
  if (!c.down) { // on their feet: the same contest as in the street
    if (c.gm === undefined || c.gr <= dt * 1.01) { c.gm = z.fast ? 0.5 : 0.6; c.ga = Math.atan2(z.x - c.x, z.z - c.z); c.gk = Math.abs(Math.atan2(Math.sin(c.h - c.ga), Math.cos(c.h - c.ga))) > 1.75 && Math.random() < 0.65 ? 1 : 0; }
    const t = c.gr, s = (0.2 + c.fit * 0.022) * (0.4 + 0.6 * Math.max(0, c.hp) / 100), p = (z.fast ? 0.235 : 0.17) * (0.6 + 0.4 * zk()) + by * 0.14 + Math.max(0, t - 4) * 0.04;
    c.gm += (s - p) * dt + (Math.random() - 0.5) * 0.9 * Math.sqrt(dt); if (t < 1.1) c.gm = Math.max(0.05, c.gm); c.ga += Math.sin(t * 2.1 + c.role * 9) * 0.35 * dt;
    const ux = Math.sin(c.ga), uz = Math.cos(c.ga), push = ((0.5 - Math.min(1, c.gm)) * 0.9 + Math.sin(t * 3.7 + c.role * 9) * 0.45) * dt, r = REACH[c.gk], k = Math.min(1, dt * 9);
    budge(b, c, -ux * push, -uz * push); budge(b, z, (c.x + ux * r - z.x) * k, (c.z + uz * r - z.z) * k); c.h = turn(c.h, c.gk ? c.ga + Math.PI : c.ga, k); z.h = turn(z.h, c.ga + Math.PI, k);
    c.clip = c.gk ? 'struggleB' : 'struggle'; z.clip = c.gk ? 'zgrabB' : 'zgrab'; c.ct = z.ct = t;
    if (t > 1.1 && c.gm >= 1) { loose(c, z); z.kx = ux * 4; z.kz = uz * 4; } else if (t > 1.1 && c.gm <= 0) { c.down = true; c.ft = 0; c.y = 0; c.lie = c.gk ? 4 : 3; }
    return true;
  }
  const F = c.lie === 4; c.ft += dt; c.clip = c.ft < 0.8 ? (F ? 'fallF' : 'tackled') : F ? 'pinnedF' : 'pinned'; c.ct = c.ft;
  if (c.ft > 1 && Math.random() < dt * (0.03 + 0.012 * c.fit)) { loose(c, z); z.kx = (z.x - c.x) * 3; z.kz = (z.z - c.z) * 3; c.stun = 1.4; c.clip = F ? 'getupF' : 'getup'; c.ct = 0; }
  return true;
}
function loose(c, z) { free(z); z.stun = R(1, 1.8); c.pin = null; c.down = false; c.stun = 0.5; c.clip = 'shoveOff'; c.ct = 0; c.plan = null; }

// ---------- the living ----------
function doorway(b, sc, c, dt) { // at the door: pull whatever's piled up out of the way first
  if (b.dst === 0 && (b.barr > 0.02 || b.doorPl > 0)) { c.clip = 'pushF'; b.barr = Math.max(0, b.barr - dt * 0.16); if (b.barr <= 0.02) { b.doorPl = 0; clearDoor(b); } else syncBarricade(b); return; }
  if (!out(b, sc, c)) c.clip = c.leave && c.leave.panic > 0 ? 'pushF' : 'idle';
}
function toDoor(b, sc, c, sp, dt) {
  const N = navOf(b), X = exitField(b), d = b.door, dx = d.wx - d.nx * 0.95 - c.x, dz = d.wz - d.nz * 0.95 - c.z, v = X[cellOf(N, c.x, c.z)];
  if (v === 0 || dx * dx + dz * dz < 0.8 || (v < 6 && b.dst === 0 && b.barr > 0.02)) { c.h = Math.atan2(d.nx, d.nz); doorway(b, sc, c, dt); return; }
  const m = followField(b, c, X, sp * dt); c.clip = sp > 2 ? 'run' : 'walk'; if (m < sp * dt * 0.2) c.clip = 'idle';
}
function toStairs(b, sc, c, sp, dt) {
  const s = b.lay.stairs; if (Math.hypot(s.fx - c.x, s.fz - c.z) < 0.5) { if (sc.stT <= 0 && (b.arena || !sc.civ.concat(sc.zom).some((o) => o.sts && !o.sts.up))) startStairs(b, sc, c, true); else c.clip = 'idle'; return; }
  const F = stairField(b), v = F[cellOf(navOf(b), c.x, c.z)]; if (v <= 2) walkTo(c, s.fx, s.fz, sp * dt); else followField(b, c, F, sp * dt); c.clip = sp > 2 ? 'run' : 'walk';
}
// police inside their own station stand and shoot. true while they're at it
function defend(b, sc, c, dt, fz) {
  if (c.ammo <= 0 || c.hp < 25) return false; let z = null, bd = 15; for (const q of sc.zom) { if (q.sts) continue; const d = Math.hypot(q.x - c.x, q.z - c.z); if (d < bd && !crossesWall(b.lay, c.x, c.z, q.x, q.z)) { bd = d; z = q; } }
  if (c.act || c.y > 0.05) { leaveAct(c, true); standUp(b, c); if (c.mv) return true; } if (c.job || c.helpOn) dropJob(c);
  c.fireT = (c.fireT || 0) - dt; c.cd = (c.cd ?? c.role) - dt;
  if (!z) { if (fz > 70) return false; if (c.role < 0.5 && fz > 9) { followField(b, c, sc.Fz, 1.2 * dt); c.clip = 'walkP'; } else { face(c, near(sc.zom, c)); c.clip = 'aimP'; } return true; } // going to look, or covering the way in
  const n = sc.zom.filter((q) => Math.hypot(q.x - c.x, q.z - c.z) < 2.6).length; if (n > 2) return false;
  if (bd < 4) followField(b, c, sc.Fz, 1.3 * dt, true); c.h = turn(c.h, Math.atan2(z.x - c.x, z.z - c.z), Math.min(1, dt * 12));
  if (c.cd <= 0) {
    c.cd = R(0.55, 1.2); c.fireT = 0.2; c.ammo--; if (sc.vis) { sfx('pistol', c.x, c.z, 0.8); fx_tracer(c.x + Math.sin(c.h) * 0.8, c.z + Math.cos(c.h) * 0.8, z.x, z.z, 1, 0.85, 0.5); } addNoise(b.door.x, b.door.z, 80, 1.2);
    if (Math.random() < 0.7 - bd * 0.025) { if (sc.vis) fx_blood(z.x, z.z, 0.4); z.hp -= 34; z.stun = Math.max(z.stun || 0, 0.25); if (z.hp <= 0 || Math.random() < 0.28) { free(z); fall(b, sc, z, 'headshot', -1); } }
  }
  c.clip = c.fireT > 0 ? 'fireP' : 'aimP'; c.scared = W.t; return true;
}
// the door between somebody and what's coming, if they can get to it first and there's still room to lean on it
const NX = [1, -1, 0, 0, 1, 1, -1, -1], NZ = [0, 0, 1, -1, 1, -1, 1, -1];
function wayIn(b, sc, c, q0) {
  const L = b.lay, N = navOf(b), F = sc.Fz; if (!N.dr) return null; let q = q0;
  for (let n = 0; n < 24; n++) {
    const i = q % N.nx, j = (q / N.nx) | 0; let bq = -1, bv = F[q]; for (let m = 0; m < 8; m++) { const x = i + NX[m], z = j + NZ[m]; if (x < 0 || z < 0 || x >= N.nx || z >= N.nz) continue; const p = z * N.nx + x; if (!N.g[p] && F[p] < bv) { bv = F[p]; bq = p; } }
    if (bq < 0) return null; const k = N.dr[bq]; q = bq; if (!k) continue; const D = L.doors[k - 1]; if (D.broke) continue;
    if (!shut(D) && bv < n * 0.8 + 3) return null; let held = 0; for (const o of sc.civ) if (o !== c && o.hd === D) held++; return held < (D.kind === 'w' ? 3 : 2) ? D : null;
  }
  return null;
}
function holdDoor(b, sc, c, dt) { // a shoulder against it
  const D = c.hd; if (!D || D.broke || W.t - Math.max(D.bang, c.hT) > 22) { c.hd = null; return false; }
  const [x, z] = spot(D, c.hs, c.ho), d = Math.hypot(x - c.x, z - c.z); if (d > 0.25 && !shut(D) && sc.zom.some((q) => Math.hypot(q.x - D.x, q.z - D.z) < Math.max(0.8, d * 0.6) && sideOf(D, q.x, q.z) !== c.hs)) { c.hd = null; return false; }
  if (d > 0.16) { if (d < 0.7) walkTo(c, x, z, 1.6 * dt); else mover(b, dt)(c, x, z, 2.6); c.clip = 'run'; if (d < 1.1) { D.want = 0; D.slam = true; } return true; }
  c.h = turn(c.h, D.H ? (c.hs > 0 ? Math.PI : 0) : c.hs > 0 ? -Math.PI / 2 : Math.PI / 2, Math.min(1, dt * 10)); D.want = 0; D.hold = W.t; const q = W.t - D.bang; c.clip = q < 3 ? 'pushF' : q < 9 ? 'scared' : 'cower'; return true;
}
function escape(b, sc, c, dt) {
  const N = navOf(b), q = cellOf(N, c.x, c.z), fz = sc.Fz[q];
  const aware = c.scared || fz < 30 || W.t - sc.alarm < 40 && W.t - sc.alarm > c.role * 3.5; if (!aware) return false;
  if (c.duty === 1 && defend(b, sc, c, dt, fz)) return true;
  if (!c.scared) { c.scared = W.t; c.react = c.role * 0.9; if (c.job || c.helpOn) dropJob(c); if (sc.vis && Math.random() < 0.3) sfx(c.fem ? 'screamF' : 'screamM', c.x, c.z, 0.6); }
  if (c.react > 0 && fz > 5) { c.react -= dt; if (!c.act && !c.pat) c.clip = 'startle'; return true; }
  if (c.act || c.y > 0.05) { if (c.pat && (c.role > 0.45 || c.bite > 0)) { c.clip = 'bedfear'; return true; } if (c.pat) { c.pat.occBy = null; c.pat = null; } leaveAct(c, true); standUp(b, c); if (c.mv) return true; }
  if (c.staff && c.role > 0.2 && hospitalCiv(b, sc, c, dt, mover(b, dt), sc.zom[0], fz * 0.4)) return true;
  if (c.hd && holdDoor(b, sc, c, dt)) return true;
  c.pt = (c.pt ?? 0) - dt;
  if (!c.plan || c.pt <= 0) {
    c.pt = R(1.2, 2.2); const X = exitField(b), S = stairField(b); let zx = FAR, zs = FAR;
    for (const z of sc.zom) { const k = cellOf(N, z.x, z.z); zx = Math.min(zx, X[k]); if (S) zs = Math.min(zs, S[k]); }
    const okX = X[q] < FAR && (X[q] < zx * 0.95 || X[q] < 8 && fz > 3), okS = S && S[q] < FAR && S[q] < zs * 0.95 && !b.burn, w = c.leave ? 1 : c.role;
    const hold = b.strong && !b.strong.fallen && b.strong.near > 2; // nothing but the horde out there: they go up, not out
    if (!c.leave && (w < 0.5 || !okX && !okS)) { const D = wayIn(b, sc, c, q); if (D) { let n = 0; for (const o of sc.civ) if (o.hd === D) n++; c.hd = D; c.hT = W.t; c.hs = sideOf(D, c.x, c.z); c.ho = [0, 0.42, -0.42][n]; c.pt = 0; if (sc.vis && Math.random() < 0.4) sfx(c.fem ? 'screamF' : 'screamM', c.x, c.z, 0.4); if (holdDoor(b, sc, c, dt)) return true; } }
    c.plan = okX && !hold && (w > 0.42 || !okS) ? 'out' : okS ? 'up' : fz > 26 && w < 0.7 ? 'hide' : 'away';
  }
  const sp = 2.3 + c.fit * 0.09;
  if (c.plan === 'out') { if (!c.leave) c.leave = { panic: 1, t: 0 }; c.leave.panic = 1; toDoor(b, sc, c, sp, dt); if (c.clip === 'run' && c.role > 0.6) c.clip = 'panic'; }
  else if (c.plan === 'up') toStairs(b, sc, c, sp, dt);
  else if (c.plan === 'away') { const m = followField(b, c, sc.Fz, sp * dt, true); if (m > sp * dt * 0.3) c.clip = 'panic'; else { c.clip = 'cower'; if (fz < 8) face(c, near(sc.zom, c)); } }
  else c.clip = 'cower';
  return true;
}
const near = (l, a) => { let n = null, d = 1e9; for (const o of l) { const q = (o.x - a.x) ** 2 + (o.z - a.z) ** 2; if (q < d) { d = q; n = o; } } return n; };
const face = (a, o) => { if (o) a.h = Math.atan2(o.x - a.x, o.z - a.z); };

function civStep(b, sc, c, dt, go, q) {
  if (c.mv) { gliding(c, dt); return; }
  if (c.sts) { onStairs(b, sc, c, dt); return; }
  if (c.pin || c.down) { if (held(b, sc, c, dt)) return; }
  if (c.stun > 0) { c.stun -= dt; c.ct += dt; return; }
  if (sc.zom.length && sc.Fz) { if (escape(b, sc, c, dt)) return; } else if (c.scared && W.t - sc.alarm > 25) { c.scared = 0; c.plan = null; }
  if (c.leave) {
    if (c.act || c.y > 0.05) { leaveAct(c, true); standUp(b, c, 0.8); if (c.mv) return; }
    if (c.pat) { c.pat.occBy = null; c.pat = null; }
    c.leave.t += dt; toDoor(b, sc, c, c.leave.panic > 0 ? 2.6 : 1.25, dt); return;
  }
  if (c.goUp && b.lay.stairs) { if (c.act || c.y > 0.05) { leaveAct(c, true); standUp(b, c); if (c.mv) return; } if (c.pat) { c.pat.occBy = null; c.pat = null; } toStairs(b, sc, c, 1.8, dt); return; }
  if (c.goUp) { c.goUp = false; }
  if (!sc.vis) return; // nobody watching and nothing wrong: they get on with it
  let busy = false;
  if (c.pat && hospitalCiv(b, sc, c, dt, go, null, 1e9)) return;
  if (c.helpOn) busy = helpStep(sc, c, go);
  else if (c.worker || c.job) {
    if (c.act) { leaveAct(c, true); standUp(b, c); if (c.mv) return; }
    busy = work(b, sc, c, dt, go, q.threat);
    if (!busy && c.worker && lendHand(b, sc, c, go)) busy = helpStep(sc, c, go);
    if (!busy && !q.threat && !q.winWork) c.worker = false;
  }
  if (busy) return;
  if (q.med && hospitalCiv(b, sc, c, dt, go, null, 1e9)) return;
  if (b.bang > 0 && c.role < 0.5) { // something is hammering on the door: away from it, and down
    if (c.act) { leaveAct(c, true); standUp(b, c); if (c.mv) return; }
    const X = exitField(b), v = X[cellOf(navOf(b), c.x, c.z)]; if (v < 16) { const m = followField(b, c, X, 1.7 * dt, true); c.clip = m > 0.3 * dt ? 'walk' : 'cower'; } else c.clip = 'cower'; return;
  }
  actStep(b, sc, c, dt, go);
}

// ---------- the infected ----------
function zomStep(b, sc, z, dt, go) {
  if (z.mv) { gliding(z, dt); return; }
  if (z.sts) { onStairs(b, sc, z, dt); return; }
  if (z.y > 0.05) { standUp(b, z, 0.9); if (z.mv) return; }
  if (z.stun > 0) { z.stun -= dt; z.clip = 'stagger'; return; }
  const v = z.vic;
  if (v) {
    if (v.pin !== z || !sc.civ.includes(v)) z.vic = null;
    else {
      if (v.pat || v.y > 0.05) { z.h = Math.atan2(v.x - z.x, v.z - z.z); z.clip = 'zfeed'; }
      else if (v.down && z.dv > 0) { z.dv -= dt; z.clip = 'zdive'; z.ct = 0.6 - z.dv; const l = Math.hypot(v.x - z.x, v.z - z.z); if (l > 0.55) budge(b, z, (v.x - z.x) / l * dt * 2.2, (v.z - z.z) / l * dt * 2.2); }
      else if (v.down) { if (!beside(b, sc, z, v, dt, go) && z.plV !== v) { z.kn = 0.2; face(z, v); z.clip = 'zfeed'; } }
      return;
    }
  }
  if (z.feed > 0) { z.feed -= dt; if (z.fx && z.fx.dead && !z.fx.up && !(z.fx.rise > 0 && z.fx.rise < 2.8) && z.fx.y < 0.1) { if (!beside(b, sc, z, z.fx, dt, go) && z.plV !== z.fx) { z.clip = 'zidle'; face(z, z.fx); } } else { z.clip = 'zfeed'; if (z.fx) face(z, z.fx); } return; }
  const N = navOf(b), q = cellOf(N, z.x, z.z), F = sc.Fc ? sc.Fc[q] : FAR;
  if (!z.go && F > 24 && sc.civ.length && Math.random() < dt * 0.012) z.go = true; // drawn by the noise outside
  if (F < FAR && !(z.go && F > 5) && !(F >= 28 && sc.vis && (z.deaf = (z.deaf ?? R(2, 12)) - dt) > 0)) { // (somebody quiet behind a shut door isn't found at once)
    // close enough to touch?
    let nc = null, nd = 1e9; for (const c of sc.civ) { if (c.sts || c.mv && c.y > 1) continue; const d = Math.hypot(c.x - z.x, c.z - z.z); if (d < nd) { nd = d; nc = c; } }
    const reach = nc && (nc.act || nc.pat || N.g[cellOf(N, nc.x, nc.z)]) ? 1.45 : 0.95;
    if (nc && nd < reach && !crossesWall(b.lay, z.x, z.z, nc.x, nc.z)) {
      face(z, nc);
      if (!nc.pin) { nc.pin = z; nc.gr = 0; nc.gm = undefined; nc.hit = 0.35; nc.crowd = 0; nc.mv = null; z.vic = nc; z.clip = 'zattack'; if (z.rs > 2.3 && !nc.pat) { z.dv = 0.6; z.ct = 0; const a = Math.atan2(z.x - nc.x, z.z - nc.z); nc.lie = Math.abs(Math.atan2(Math.sin(nc.h - a), Math.cos(nc.h - a))) > 1.75 ? 4 : 3; nc.h = nc.lie === 4 ? a + Math.PI : a; nc.gk = nc.lie === 4 ? 1 : 0; nc.gm = 0; nc.down = true; nc.ft = 0; nc.y = 0; nc.kx = -Math.sin(a) * 2.6; nc.kz = -Math.cos(a) * 2.6; if (sc.vis) sfx('thud', nc.x, nc.z, 0.9); } z.rs = 0; if (nc.job || nc.helpOn) dropJob(nc); sc.alarm = Math.min(W.t, Math.max(sc.alarm, W.t - 2)); if (nc.act && nc.y <= 0.05) leaveAct(nc, true); }
      else { nc.crowdN = (nc.crowdN || 0) + 1; if (nc.down) { if (!beside(b, sc, z, nc, dt, go) && z.plV !== nc) z.clip = 'zidle'; } else z.clip = nc.pat ? 'zfeed' : 'zattack'; }
      return;
    }
    const hunt = F < 14 ? 1.45 : 1, sp = z.fast ? z.spd : z.spd * hunt, m = nd < 1.6 && nc && !nc.act && clearLine(b, z.x, z.z, nc.x, nc.z) ? walkTo(z, nc.x, nc.z, Math.min(sp * dt, nd - 0.6)) : followField(b, z, sc.Fc, sp * dt);
    z.rs = z.fast ? m / Math.max(dt, 1e-3) : 0; // (how fast they're coming: a running one takes people off their feet)
    z.clip = m < sp * dt * 0.15 ? 'zidle' : z.fast ? 'zrun' : F < 14 && z.role > 0.4 ? 'zreach' : 'zwalk'; return;
  }
  if (sc.up.length && b.lay.stairs && !z.go) { toStairs(b, sc, z, z.fast ? 2 : z.spd, dt); z.clip = z.clip === 'idle' ? 'zidle' : z.fast ? 'zrun' : 'zwalk'; return; }
  // nobody left to reach: they mill about, then find their way out
  if (!z.lv) z.lv = b.occ > 0 ? R(20, 60) : R(2, 22) + sc.zom.length * 0.2;
  if (z.lv > 0 && (z.lv -= dt) <= 0 && S.zombies > STREETS) z.lv = R(6, 14);
  if (z.lv <= 0 || z.go) {
    z.lv = -1; const X = exitField(b), d = b.door, far = Math.hypot(d.wx - d.nx - z.x, d.wz - d.nz - z.z);
    if (X[q] === 0 || far < 0.95) {
      z.h = Math.atan2(d.nx, d.nz);
      if (b.dst === 0) { z.clip = 'zpound'; b.dhp -= dt * 14; b.bang = 0.4; if (sc.vis && Math.random() < dt * 1.6) sfx('doorHit', d.x, d.z, 0.8); if (b.dhp <= 0) breakDoor(b); return; }
      if (!out(b, sc, z)) z.clip = 'zidle'; return;
    }
    const sp = z.fast ? 2 : z.spd; if (followField(b, z, X, sp * dt) < sp * dt * 0.1) { z.clip = 'zidle'; } else z.clip = z.fast ? 'zrun' : 'zwalk'; return;
  }
  if (!sc.vis) return;
  if (!z.tgt && Math.random() < dt * 0.3) z.tgt = standSpot(b);
  if (z.tgt) { const l = go(z, z.tgt[0], z.tgt[1], z.fast ? 1.4 : z.spd * 0.8); z.clip = 'zwalk'; if (l < 0.3 || z.path && !z.path.length && l > 0.7) z.tgt = null; } else z.clip = 'zidle';
}

// what happens on the floors above, one person at a time
function upperFloors(b, sc, dt) {
  if (sc.upZ.length) {
    if (sc.up.length) {
      for (const z of sc.upZ.slice()) {
        z.at = (z.at ?? R(3, 8)) - dt; if (z.at > 0 || !sc.up.length) continue; z.at = R(6, 12) / (z.fast ? 1.6 : 1);
        const c = sc.up[(Math.random() * sc.up.length) | 0]; sc.alarm = W.t;
        if (Math.random() < 0.12 + c.fit * 0.035) { if (Math.random() < CFG.bite * 0.4) bitten(b, c, z); if (!(b.strong && b.strong.near > 2)) c.leave = { panic: 1, t: 0 }; c.scared = W.t; }
        else { bitten(b, c, z); fall(b, sc, c, 'zombie', R(7, 16) / zk()); if (Math.random() < 0.3) addNoise(b.door.x, b.door.z, 35, 2); }
      }
      if (!(b.strong && b.strong.near > 2)) for (const c of sc.up) if (!c.leave && Math.random() < dt * 0.05 * Math.min(4, sc.upZ.length)) { c.leave = { panic: 1, t: 0 }; c.scared = W.t; }
    } else for (const z of sc.upZ) if (sc.stT <= 0 && Math.random() < dt * 0.4) { cut(sc.upZ, z); sc.zom.push(z); startStairs(b, sc, z, false); break; }
  }
  if (!b.lay.stairs) { for (const c of sc.up.splice(0)) sc.civ.push(c); return; }
  if (sc.stT > 0) sc.stT -= dt;
  else if (b.arena || !sc.civ.some((o) => o.sts && o.sts.up)) { const c = sc.up.find((q) => q.leave && !(sc.zom.length > 2 && !sc.upZ.length)); if (c) { cut(sc.up, c); sc.civ.push(c); startStairs(b, sc, c, false); } }
  // life goes on: someone comes down, someone goes up
  if (sc.vis && !b.inf && W.phase < 3 && Math.random() < dt * 0.06) { if (Math.random() < 0.5 && sc.up.length && sc.stT <= 0) { const c = sc.up.find((q) => !q.leave); if (c) { cut(sc.up, c); sc.civ.push(c); startStairs(b, sc, c, false); } } else { const c = sc.civ.find((q) => !q.act && !q.job && !q.leave && !q.pat && !q.staff && !q.sts && !q.mv && !P.has(q.pid)); if (c && sc.civ.length > 3) c.goUp = true; } }
}

// ---------- a building, one step ----------
function stepBuilding(b, sc, dt) {
  const L = b.lay; sc.t += dt; if (sc.doorT > 0) sc.doorT -= dt;
  // the ones who died in here get up again
  for (const d of sc.dead.slice()) {
    d.ct += dt; if (!(d.rise > 0)) continue; d.rise -= dt; if (d.rise > 0) continue;
    cut(sc.dead, d); d.dead = false; d.lie = undefined; d.pl = null; d.y = d.y || 0; if (!d.wasZ) W.stats.turned++; infect(d); d.stun = 0.3; lifeEv(d.pid, 'turned', { x: d.x, z: d.z, inside: b.id }); if (P.has(d.pid)) { P.get(d.pid).turnedIn = b.id; knewThem(P.get(d.pid), b.id); }
    if (W.outbreakT < 0) { W.outbreakT = W.t; W.outbreakClock = W.clock; }
    if (d.up) { d.up = false; sc.upZ.push(d); } else sc.zom.push(d);
  }
  for (const l of [sc.civ, sc.up]) for (const c of l.slice()) if (c.bite > 0) {
    c.bite -= dt; if (c.bite > 0) continue; if (c.pin) free(c.pin); fall(b, sc, c, 'turn', R(3, 8) / zk());
  }
  if (b.arena && sc.civ.length > 165 && !sc.zom.length) { let n = sc.civ.length - 165; for (const c of sc.civ.slice()) if (n > 0 && !c.goUp && !c.pin && !c.down && !c.mv && !c.sts && !c.leave && !c.pat) { n--; if (sc.vis) { c.goUp = true; if (c.job || c.helpOn) dropJob(c); } else { if (c.act) leaveAct(c, true); c.y = 0; cut(sc.civ, c); sc.up.push(c); } } } // no room left on the grass: into the seats
  upperFloors(b, sc, dt);
  const N = navOf(b);
  if (sc.zom.length && sc.civ.length) {
    sc.fT -= dt; if (sc.fT <= 0 || !sc.Fz || sc.Fz.length !== N.g.length) {
      sc.fT = sc.vis ? 0.35 : 0.8; const seed = (l) => { const o = []; for (const a of l) { if (a.sts || a.dead) continue; let q = cellOf(N, a.x, a.z); if (N.g[q]) { const s = standNear(b, a.x, a.z); if (s >= 0) q = s; } o.push(q); } return o; };
      sc.Fz = spread(N, seed(sc.zom), sc.Fz, false, FAR, L.doors, 28); sc.Fc = spread(N, seed(sc.civ), sc.Fc, false, FAR, L.doors, 28);
    }
  } else { sc.Fc = sc.Fz = null; sc.fT = 0; }
  const med = isMed(b), go = mover(b, dt), q = { med, threat: !b.arena && b.dst === 0 && (b.bang > 0 || W.phase >= 3), winWork: false };
  if (sc.vis) {
    if (med && sc.civ.some((c) => !c.hr)) hospitalPrep(b, sc, false);
    syncBarricade(b, !sc.synced); sc.synced = true;
    if (!sc.zom.length) {
      q.winWork = !!(b.win && b.win.some((w) => (w.st === 1 || w.bang > 0) && !w.brace && w.planks < w.maxPl && w.plan !== 'leave'));
      const want = q.threat || q.winWork ? Math.min(sc.civ.length, sc.civ.length > 6 ? 3 : 2) : 0; let nw = 0; for (const c of sc.civ) if (c.worker) nw++;
      if (nw < want) { const d = b.door; sc.civ.filter((c) => !c.worker && !c.pat && !c.sts && !c.leave && !c.goUp).sort((p, r) => (p.x - d.wx) ** 2 + (p.z - d.wz) ** 2 - (r.x - d.wx) ** 2 - (r.z - d.wz) ** 2).slice(0, want - nw).forEach((c) => { c.worker = true; }); }
    }
  }
  for (const c of sc.civ) { c.crowd = c.crowdN || 0; c.crowdN = 0; }
  for (const c of sc.civ.slice()) { const x = c.x, z = c.z; civStep(b, sc, c, dt, go, q); if (L.doors && (x !== c.x || z !== c.z) && !c.sts && !c.pin) opens(b, sc, c, x, z); }
  for (const z of sc.zom.slice()) if (b.sc === sc) { const ox = z.x, oz = z.z; zomStep(b, sc, z, dt, go); if (L.doors && !z.sts && !z.mv && !z.vic && beats(b, sc, z, ox, oz, dt)) z.clip = 'zpound'; }
  updateDoors(b, sc, dt);
  if (sc.vis) apart(b, sc, dt);
  slideAside(b, dt);
  count(b, sc);
}
// nobody stands inside anybody else
// Nobody stands in anybody else, or in somebody lying on the floor. A jam can be squeezed through, slowly.
function apart(b, sc, dt) {
  const all = sc.civ.concat(sc.zom), l = []; for (const a of all) if (!a.sts && !(a.mv && a.y > 0.3) && !a.down) { a.fix = !!(a.mv || a.pin || a.vic || a.pat || a.kn > 0 || a.job || a.helpOn || (a.act && a.act.ph === 'use')); l.push(a); }
  const m = 1.7 * dt;
  for (const a of all) { if (a.kn > 0) a.kn -= dt; if (a.kx || a.kz) { const v = Math.hypot(a.kx, a.kz), f = Math.max(0, v - 7 * dt); budge(b, a, a.kx * dt, a.kz * dt); a.kx *= f / v; a.kz *= f / v; if (f < 0.05) a.kx = a.kz = 0; } }
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const p = l[i], q = l[j]; if (p.fix && q.fix || p.vic === q || q.vic === p) continue; let dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d > 0.5) continue; if (d < 1e-3) { dx = Math.sin(i * 2.4); dz = Math.cos(i * 2.4); d = 1; }
    const k = Math.min(0.5 - Math.min(d, 0.5), m) / d, n = m * 0.35 / d; if (!p.fix) budge(b, p, -(dx * k + dz * n) * (q.fix ? 1 : 0.5), -(dz * k - dx * n) * (q.fix ? 1 : 0.5)); if (!q.fix) budge(b, q, (dx * k + dz * n) * (p.fix ? 1 : 0.5), (dz * k - dx * n) * (p.fix ? 1 : 0.5));
  }
  for (const a of l) a.over = 0;
  for (const c of sc.civ.concat(sc.dead)) {
    if (c.up || c.y > 0.1 || !(c.dead ? c.ct > 0.6 && !(c.rise > 0 && c.rise < 1) : c.down && c.ft > 0.4)) continue; lieSeg(c.x, c.z, c.h, c.lie ?? fallOf(c.pid));
    const [hx, hz, fx, fz] = SEG, ax = fx - hx, az = fz - hz, l2 = ax * ax + az * az;
    for (const a of l) { if (a.fix && !(a.kn > 0)) continue; const t = clamp(((a.x - hx) * ax + (a.z - hz) * az) / l2, 0, 1), dx = a.x - hx - ax * t, dz = a.z - hz - az * t, d = Math.hypot(dx, dz) || 0.01; if (d > 0.46) continue; if (c.dead) a.over = 0.17; const k = Math.min(0.46 - d, c.dead ? m * 0.6 : m * 1.5) / d; budge(b, a, dx * k, dz * k); }
  }
  for (const a of l) if (a.over || a.lift) { a.lift = (a.lift || 0) + (a.over - (a.lift || 0)) * Math.min(1, dt * 9); if (a.lift < 0.004) a.lift = 0; }
}

// ---------- every building ----------
export const INS = { ms: 0, n: 0 };
export function updateIndoor(dt) {
  const t0 = performance.now(); indoorStep(dt); INS.ms += performance.now() - t0;
}
function indoorStep(dt) {
  for (const b of W.openB || []) if (b.open > 0.02 && real(b)) { const sc = ensure(b); if (!sc) continue; if (W.t - sc.seen > 9 && sc.seen > 0 && !sc.zom.length) tidy(b, sc); sc.seen = W.t; }
  INS.n = live.length;
  for (let k = live.length - 1; k >= 0; k--) {
    const b = live[k], sc = b.sc; if (!sc || b.collapsed) { live.splice(k, 1); continue; }
    sc.vis = W.t - sc.seen < 0.25; sc.lag += dt;
    let iv = 0;
    if (!sc.vis) {
      const fight = sc.civ.length && sc.zom.length;
      iv = fight ? 0.3 : sc.upZ.length && sc.up.length || sc.civ.some((c) => c.leave || c.sts || c.goUp) || sc.up.some((c) => c.leave) || b.pend.length ? 0.5 : sc.zom.length ? 0.7 : 3;
    }
    if (sc.lag < iv) continue;
    if (!sc.vis && sc.zom.length) sc.lag *= 1.7; // (nobody's watching: it's over sooner)
    const n = Math.max(1, Math.min(4, Math.ceil(sc.lag / 0.5))), s = Math.min(sc.lag, 3) / n; sc.lag = 0;
    if (iv === 3) { count(b, sc); continue; }
    for (let i = 0; i < n && b.sc === sc; i++) stepBuilding(b, sc, s);
  }
}
// they've been getting on with things while nobody looked: put each of them where they'd have got to
function tidy(b, sc) {
  sc.synced = false;
  for (const c of sc.civ) { if (c.mv || c.sts || c.leave || c.pat || c.job || c.pin || c.goUp || c.scared) continue; if (c.act) leaveAct(c, true); c.y = 0; settleIn(b, sc, c); }
}
