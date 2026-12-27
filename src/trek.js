// Hiding can't last. Cupboards go empty, taps run dry, and people have to go outside: a few at a time, keeping together and
// keeping quiet, to a shop and home again, to a stronghold, to where the buses leave from, or to anywhere that isn't here.
// This file runs every group on the move. Others (strongholds.js, escape.js) send their own groups through it too.
import { C, locName, nearestPed, pedField } from './city.js';
import { W } from './state.js';
import { KEPT, steerTo, move, walkGraph, startFlee, A, S, ST, RO, MD, customField, FIELD, startEnter, losClear, zombiesNear, say, zgrid, grid, release } from './sim.js';
import { radio } from './response.js';
import { LOOT, RAID } from './unrest.js';
import { sendOut, comeIn } from './indoor.js';
import { useOf } from './interiors.js';
import { arm, shootNear, places } from './places.js';
import { around } from './hunt.js';
import { taking } from './stadium.js';
import { R, RI, pick } from './util.js';

export const GROUPS = [];
const PACKS = [[0.2, 0.17, 0.13], [0.16, 0.18, 0.2], [0.24, 0.24, 0.17], [0.27, 0.16, 0.12]]; // what they could carry
let tick = 0, outT = 0, gid = 1, fv = 0, saidT = 0; const fields = new Map();
export function resetTrek() { GROUPS.length = 0; tick = 0; outT = 20; gid = 1; saidT = 0; fields.clear(); for (const b of places()) b.place.stock = 1; }
export const walkers = () => GROUPS.reduce((n, g) => n + g.mem.length, 0);

export function fieldTo(x, z) { // walking distances to a point, remembered while the streets stay the same
  if (fv !== W.pedV) { fv = W.pedV; fields.clear(); } const n = nearestPed(x, z); if (n < 0) return null; let f = fields.get(n);
  if (!f) { f = pedField([n]); if (fields.size > 70) fields.delete(fields.keys().next().value); fields.set(n, f); } return f;
}
function aim(g, i) { if (!g.f || g.fvs !== W.pedV) { g.f = fieldTo(g.to.x, g.to.z); g.fvs = W.pedV; } if (!g.f) return false; customField.set(i, { f: g.f, b: -1 }); A.mode[i] = MD.WALK; A.field[i] = FIELD.CUSTOM; A.nd[i] = -1; A.pv[i] = -1; return true; }
const cutOut = (g, m) => { const k = g.mem.indexOf(m); if (k >= 0) g.mem.splice(k, 1); };
function letGo(g, m, i) { KEPT.delete(i); cutOut(g, m); if (A.field[i] === FIELD.CUSTOM) { customField.delete(i); A.field[i] = 0; } }
// to: { kind, b?, x, z, name } where kind is food | home | fort | safe | bus | new | point
export const doorTo = (kind, b, name) => ({ kind, b, x: b.door.x, z: b.door.z, name: name || b.name || locName(b.door.x, b.door.z) });
export function group(kind, to, o = {}) { const g = { id: gid++, kind, to, from: o.from || null, mem: [], want: 0, st: 'go', t: 0, sp: o.sp || R(2.2, 2.9), run: 0, fm: 0, armed: 0, lost: 0, x: 0, z: 0, born: W.t, wait: o.wait ?? 4, end: o.end || null, foe: 0, name: o.name || '', ...o.more }; GROUPS.push(g); return g; }
export function enlist(g, i, gun = false) {
  if (A.st[i] !== ST.ALIVE || A.role[i] !== RO.CIV || A.brain[i] || RAID.has(i) || KEPT.has(i)) return false;
  const m = { i, pid: A.pid[i], st: 'go' }; g.mem.push(m); if (gun) { arm(i, RI(10, 18)); g.armed++; } g.x = A.x[i]; g.z = A.z[i];
  const f = (q, dt, see) => stepOne(g, m, q, dt, see); if (A.pid[i] % 5 < 3) f.pack = PACKS[A.pid[i] % PACKS.length]; KEPT.set(i, f); return true;
}
// n people leave a building together
export function setOut(b, n, kind, to, o = {}) {
  const g = group(kind, to, { from: b, ...o }); g.want = n; let k = 0;
  for (let q = 0; q < n; q++) if (sendOut(b, 0.12, -1, (j) => { g.want--; A.panic[j] = 0.2; A.mode[j] = MD.WALK; if (!GROUPS.includes(g) || !enlist(g, j, (o.guns || 0) > g.armed)) return; if (g.mem.length === 1 && o.words !== false) say(j, pick(WORDS[kind] || WORDS.new), 2.4); })) k++; else g.want--;
  if (!k) { GROUPS.splice(GROUPS.indexOf(g), 1); return null; } return g;
}
const WORDS = {
  food: ['We\'re out of water. We have to go.', 'Stay close. Stay quiet.', 'Ten minutes. In and out.', 'There\'s nothing left in the cupboards.', 'Don\'t run unless I run.'],
  fort: ['They\'re letting people in. I heard it on the radio.', 'There\'s a place with walls. Come on.', 'It\'s not far. Keep your heads down.'],
  safe: ['The stadium. They have soldiers there.', 'They said it\'s safe there.'], bus: ['The buses are still running. Go, go.', 'We\'re getting on a bus. All of us.'],
  new: ['We can\'t stay here.', 'Anywhere but here.', 'That door won\'t hold another night.'], home: ['Nearly home.', 'Got enough for a week.'],
};
function stepOne(g, m, i, dt, see) {
  if (A.pid[i] !== m.pid || A.brain[i]) { letGo(g, m, i); return true; }
  const x = A.x[i], z = A.z[i], T = g.to; A.panic[i] = 0.31; // (enough not to wait at a red light, and to go round a street with infected in it)
  if (see) {
    const zn = zombiesNear(x, z, 9); m.zn = zn;
    if (zn) { g.foe = W.t; if (!g.armed || zn > 3) g.run = W.t + 4; }
    if (zn >= 5 && Math.random() < 0.3 || zn && zombiesNear(x, z, 3.2) >= (g.armed ? 2 : 1)) { // scattered
      let j = -1, bd = 1e9; zgrid.query(x, z, 9, (q) => { const d = (A.x[q] - x) ** 2 + (A.z[q] - z) ** 2; if (A.st[q] === ST.ZOMBIE && d < bd) { bd = d; j = q; } });
      letGo(g, m, i); g.lost++; A.panic[i] = 1; A.mode[i] = MD.FLEE; startFlee(i, j >= 0 ? A.x[j] : x + 1, j >= 0 ? A.z[j] : z); return true;
    }
  }
  if (A.weap[i] && A.ammo[i] > 0 && (g.st === 'fight' || W.t - g.foe < 2) && shootNear(i, g.st === 'fight' ? 26 : 15, 0.55) && (m.zn || 0) < 3) { A.mode[i] = MD.IDLE; steerTo(i, x, z, 0, dt); move(i, dt, A.h[i]); return true; }
  const d = Math.hypot(x - T.x, z - T.z); let sp = (g.run > W.t ? 3.5 : g.sp) * (LOOT.has(i) ? 0.88 : 1) * (A.hp[i] < 50 ? 0.7 : 1);
  if (g.st === 'gather') { const u = m.off || (m.off = [R(-1.6, 1.6), R(-1.6, 1.6)]); steerTo(i, g.x0 + u[0], g.z0 + u[1], 1.2, dt); move(i, dt); return true; }
  if (g.st === 'fight') { const u = m.off || (m.off = [R(-5, 5), R(-5, 5)]); steerTo(i, g.x0 + u[0], g.z0 + u[1], 2, dt); move(i, dt); return true; }
  if (T.kind === 'point' && !m.near && see && d < 48 && losClear(x, z, T.x, T.z)) m.near = true; // straight across the road, not round by the corner
  if (d < (T.r || 8) || m.near && d < 120) { // the last few steps
    if (T.kind === 'point') { m.near = true; steerTo(i, T.x + (m.ox ?? (m.ox = R(-2.5, 2.5))), T.z + (m.oz ?? (m.oz = R(-2.5, 2.5))), sp, dt); move(i, dt); if (d < 4) m.st = 'there'; return true; }
    if (T.kind === 'bus') { letGo(g, m, i); A.mode[i] = MD.BOARD; A.gx[i] = T.x; A.gz[i] = T.z; A.tm[i] = 0; g.done = (g.done || 0) + 1; return true; }
    if (T.kind === 'fort' || T.kind === 'safe') { letGo(g, m, i); A.mode[i] = MD.HIDE; A.tgt[i] = T.b.id; A.tm[i] = 0; A.panic[i] = 0.3; g.done = (g.done || 0) + 1; return true; }
    steerTo(i, T.x, T.z, sp, dt, 0.05); move(i, dt); A.mode[i] = MD.WALK;
    if (d < 1.6) {
      g.done = (g.done || 0) + 1; letGo(g, m, i); LOOT.delete(i); if (T.kind === 'food') { (g.ins = g.ins || []).push(A.pid[i]); g.inT = W.t; }
      if (T.b.door.wx === undefined) { comeIn(T.b, i); release(i); return false; }
      if (T.b.dst !== 0 && T.b.inf > 0 || !startEnter(i, T.b)) { A.mode[i] = MD.HIDE; A.tgt[i] = T.b.id; }
    }
    return true;
  }
  if (A.field[i] !== FIELD.CUSTOM || A.mode[i] !== MD.WALK) { if (m.wasC && (m.near = d < 120)) { move(i, dt); return true; } if (m.wasC || !aim(g, i)) { letGo(g, m, i); return true; } m.wasC = true; }
  // nobody gets left behind: the front eases off, the back hurries
  const nd = A.nd[i]; if (g.f && nd >= 0) { const my = g.f[nd] + Math.hypot(C.ped[nd].x - x, C.ped[nd].z - z); if (my < 1e8) { m.my = my; if (g.fm) sp *= my < g.fm - 5 ? 0.5 : my > g.fm + 5 ? 1.25 : 1; } }
  if (!walkGraph(i, dt, Math.min(sp, 4))) { letGo(g, m, i); return false; } move(i, dt); return true;
}

// ---------- who goes where ----------
const okShop = (b) => b.dst !== 2 && !b.collapsed && !(b.burn > 0) && b.inf <= 0 && !b.strong;
const nearest = (x, z, l) => l.reduce((a, b) => { const d = Math.hypot(b.door.x - x, b.door.z - z) * R(0.8, 1.25); return !a || d < a[0] ? [d, b] : a; }, null);
const sameSide = (b, q) => !W.sealed || (b.door.x > 1386) === (q.door.x > 1386);
function chooseGoal(b) {
  const x = b.door.x, z = b.door.z, r = Math.random();
  if (r < 0.52) {
    let n = r < 0.2 ? null : nearest(x, z, places().filter((q) => (q.place.kind === 'market' || q.place.kind === 'guns') && !q.place.lost && okShop(q) && (q.place.stock ?? 1) > 0 && sameSide(b, q)));
    if (!n || n[0] > 420) { const l = []; around(x, z, 180, (q) => { if (q !== b && q.draw && okShop(q) && !(q.pickedT > W.t) && !q.place) { const u = useOf(q); if (u === 'shop' || u === 'restaurant') l.push(q); } }); n = nearest(x, z, l) || n; if (n) n[1].pickedT = W.t + 90; }
    if (n && n[0] < 620) return ['food', doorTo('food', n[1])];
  }
  if (r < 0.72) { const n = nearest(x, z, (W.strong || []).filter((s) => !s.fallen && !s.done && !s.endT && s.state === 'calm' && s.b.occ < 90 && sameSide(b, s.b)).map((s) => s.b)); if (n && n[0] < 800) return ['fort', { ...doorTo('fort', n[1]), r: 16 }]; }
  if (r < 0.86 && W.evacOn) {
    const l = (W.pickups || []).filter((p) => p.active).map((p) => ({ door: p, p })), n = nearest(x, z, l); if (n && n[0] < 700) return ['bus', { kind: 'bus', x: n[1].p.x, z: n[1].p.z, name: n[1].p.name, r: 14 }];
    const st = C.special.stadiumB; if (st && taking() && !st.overrunMsg && st.inf <= 0 && Math.hypot(st.door.x - x, st.door.z - z) < 800 && sameSide(b, st)) return ['safe', { ...doorTo('safe', st), z: 178, r: 14 }];
  }
  const l = []; around(x, z, 170, (q, d) => { if (q !== b && d > 50 && q.draw && q.dst === 0 && q.inf <= 0 && !q.collapsed && !(q.burn > 0) && !q.strong && !q.station) l.push(q); }); return l.length ? ['new', doorTo('new', pick(l))] : null;
}
function chooseHome() {
  const v = W.camView, T = C.buildings; let l = null;
  if (v && Math.random() < 0.45 && v.x1 - v.x0 < 700) { l = []; around(v.cx, v.cz, Math.max(110, Math.min(260, (v.x1 - v.x0) * 0.6)), (b) => l.push(b)); }
  for (let k = 0; k < 24; k++) { const b = l && l.length ? pick(l) : pick(T); if (!b.door || b.door.wx === undefined || !b.draw || b.occ < 2 || b.inf > 0 || b.dst !== 0 || b.strong || b.station || b.shelter || b.hospital || b.place || b.burn > 0 || b.wentT > W.t || zombiesNear(b.door.x, b.door.z, 26)) continue; return b; }
  return null;
}
export function updateTrek(dt) {
  tick += dt; if (tick < 0.5) return; const step = tick; tick = 0;
  for (let k = GROUPS.length - 1; k >= 0; k--) one(GROUPS[k], step, k);
  if (W.phase < 3 || W.outbreakT < 0) return;
  outT -= step; if (outT > 0) return; const since = (W.t - W.phaseSimT[3]) / 60; outT = R(0.8, 1.6) * (since < 2 ? 3.5 : since < 5 ? 1.8 : 1.15) * (1 - 0.4 * (W.slack || 0)) * Math.max(1, Math.min(4, 14 / Math.max(1, W.spread))); // (few of them while it's still far away)
  if (walkers() > 230 || S.street > 1500) return;
  const b = chooseHome(); if (!b) return; const c = chooseGoal(b); if (!c) return; b.wentT = W.t + R(80, 170);
  const n = c[0] === 'food' ? Math.min(b.occ, RI(2, 4)) : Math.min(b.occ, RI(2, 7)); setOut(b, n, c[0], c[1], { guns: Math.random() < 0.3 ? RI(1, 2) : 0 });
  if (W.t - saidT > 75 && Math.random() < 0.2) { saidT = W.t; radio('CB', pick([`Anyone on ${locName(b.door.x, b.door.z)}? We're out of food. We're going to try for ${c[1].name}.`, 'The water stopped this morning. We can\'t stay in here.', `There's ${n} of us and we're walking to ${c[1].name}. If anybody's listening, wish us luck.`]), true); }
}
function one(g, step, k) {
  g.t += step; if (g.tick && g.tick(g, step) === false) return;
  for (const m of g.mem.slice()) if (A.pid[m.i] !== m.pid || A.st[m.i] !== ST.ALIVE) { cutOut(g, m); g.lost++; if (KEPT.has(m.i) && A.pid[m.i] === m.pid) KEPT.delete(m.i); }
  let sx = 0, sz = 0, sf = 0, nf = 0; for (const m of g.mem) { sx += A.x[m.i]; sz += A.z[m.i]; if (m.my) { sf += m.my; nf++; } } if (g.mem.length) { g.x = sx / g.mem.length; g.z = sz / g.mem.length; } g.fm = nf ? sf / nf : 0;
  if (g.want > 0 && g.t < 8) { if (g.st === 'go' && g.wait > 0 && g.from && !g.x0) { g.st = 'gather'; g.x0 = g.from.door.x + g.from.door.nx * 3; g.z0 = g.from.door.z + g.from.door.nz * 3; } }
  else if (g.st === 'gather') g.st = 'go';
  // the ones who went in for food come out with it and head home
  if (g.ins && g.ins.length && W.t - g.inT > (g.stay || (g.stay = R(7, 15)))) {
    const T = g.to.b, home = g.from, ids = g.ins; g.ins = null; g.stay = 0; if (T.place && T.place.stock !== undefined) { T.place.stock -= ids.length * 0.0045; if (T.place.stock <= 0 && !T.place.saidEmpty) { T.place.saidEmpty = true; radio('CB', `Don't bother with ${T.name}. The shelves are empty. All of it, gone.`); } }
    g.kind = 'home'; g.to = home && home.dst === 0 && home.inf <= 0 && !home.collapsed ? doorTo('home', home) : (chooseGoal(T) || [0, null])[1] || g.to; g.f = null; g.st = 'go'; g.t = 0; g.want = 0;
    if (T.inf <= 0) for (const pid of ids) { g.want++; if (!sendOut(T, 0.1, pid, (j) => { g.want--; A.panic[j] = 0.2; A.mode[j] = MD.WALK; if (GROUPS.includes(g) && enlist(g, j)) { LOOT.set(j, { what: T.place && T.place.kind === 'guns' ? 'crate' : pick(['crate', 'jugs', 'cans', 'cans']), until: W.t + 200 }); if (T.place && T.place.kind === 'guns') { arm(j, 16); g.armed++; } } })) g.want--; }
  }
  if (!g.mem.length && !(g.want > 0 && g.t < 25) && !(g.ins && g.ins.length)) { if (g.end) g.end(g); GROUPS.splice(k, 1); return; }
  if (g.t > 260) { for (const m of g.mem.slice()) { letGo(g, m, m.i); A.mode[m.i] = MD.WALK; } }
}
// loose people on the street near here fall in together
export function gatherStreet(x, z, r, n, kind, to, o = {}) {
  const g = group(kind, to, o); grid.query(x, z, r, (j) => { if (g.mem.length < n && A.st[j] === ST.ALIVE && A.role[j] === RO.CIV && !(A.downT[j] > 0) && !(A.entT[j] > 0) && !(A.climbT[j] > 0) && Math.hypot(A.x[j] - x, A.z[j] - z) < r) enlist(g, j, (o.guns || 0) > g.armed); });
  if (!g.mem.length) { GROUPS.splice(GROUPS.indexOf(g), 1); return null; } return g;
}
