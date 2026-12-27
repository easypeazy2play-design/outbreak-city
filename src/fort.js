// The built part of a stronghold: scrap walls with a gate, parked cars, look-out platforms, sandbags on the roof,
// a yard with fires and vegetable beds, and the people posted with guns. strongholds.js decides what happens there.
//   stage 1: the front of one building is closed off   stage 2: a wall round the whole plot, with people living inside it
import { C, insideBuilding, nearestPed, pedField } from './city.js';
import { W } from './state.js';
import { addBarrier, knockOver, markDirty, BTYPE } from './barriers.js';
import { makeVehicle, recomputeFields } from './sim.js';
import { winsOf } from './windows.js';
import { looksOf } from './looks.js';
import { hf } from './persons.js';
import { R, pick, clamp } from './util.js';

const KINDS = ['scrap_a', 'scrap_b', 'scrap_c'];
const yawOut = (nx, nz) => Math.atan2(-nz, nx); // barriers face +x locally
const CARCOL = [[0.55, 0.56, 0.58], [0.47, 0.16, 0.15], [0.2, 0.27, 0.38], [0.32, 0.33, 0.31], [0.66, 0.61, 0.52], [0.76, 0.75, 0.72]];

// how much open ground there is on one side of the building
function room(b, nx, nz, most) {
  const lot = C.lots[b.lot]; if (!lot) return 0; let m = 0;
  const a = nx ? b.z0 : b.x0, z = nx ? b.z1 : b.x1, face = nx > 0 ? b.x1 : nx < 0 ? b.x0 : nz > 0 ? b.z1 : b.z0, edge = nx > 0 ? lot.x1 - b.x1 : nx < 0 ? b.x0 - lot.x0 : nz > 0 ? lot.z1 - b.z1 : b.z0 - lot.z0;
  for (let d = 0.5; d <= Math.min(most, edge - 0.8); d += 0.5) {
    for (let t = a; ; t += 2) { t = Math.min(t, z); if (insideBuilding(nx ? face + nx * d : t, nz ? face + nz * d : t, 0.4)) return m; if (t >= z) break; }
    m = d;
  }
  return m;
}
export function plan(b) {
  const d = b.door; if (!d || d.wx === undefined || !(d.nx || d.nz)) return null;
  const m = { e: room(b, 1, 0, 13), w: room(b, -1, 0, 13), s: room(b, 0, 1, 13), n: room(b, 0, -1, 13) }, f = d.nx > 0 ? 'e' : d.nx < 0 ? 'w' : d.nz > 0 ? 's' : 'n';
  if (m[f] < 3.5) return null; m[f] = Math.min(m[f], 9);
  for (const k in m) if (m[k] < 2) m[k] = 0;
  // only ground you can walk to from the front door
  const nb = { e: 'sn', w: 'sn', s: 'ew', n: 'ew' }, ok = new Set([f]); for (let r = 0; r < 3; r++) for (const k of [...ok]) for (const q of nb[k]) if (m[q]) ok.add(q);
  for (const k in m) if (!ok.has(k)) m[k] = 0;
  const ring = { x0: b.x0 - m.w, x1: b.x1 + m.e, z0: b.z0 - m.n, z1: b.z1 + m.s };
  return { m, f, ring, long: 2 * (ring.x1 - ring.x0 + ring.z1 - ring.z0), sides: ok.size };
}
const along = (d) => [d.nz ? 1 : 0, d.nx ? 1 : 0]; // the direction the front wall runs
export function build(s) {
  const b = s.b, p = plan(b), F = { p, stage: 0, bars: [], todo: [], cars: [], cut: [], props: [], posts: [], spots: [], gate: null, gateT: 0, rects: [] }; s.fort = F;
  b.fort = F; const d = b.door, [tx, tz] = along(d);
  // the windows are boarded over
  for (const w of winsOf(b)) if (!w.brace) { w.planks = Math.max(w.planks, w.maxPl); w.st = 0; } W.dirtyWin = true; b.doorPl = Math.max(b.doorPl || 0, 3);
  roofPosts(s);
  if (!p) return;
  // the front: a line of scrap with a gate opposite the door, closed back to the wall on both sides
  const h = p.m[p.f], at = (t, o) => [d.wx + tx * t + d.nx * o, d.wz + tz * t + d.nz * o], c0 = tx ? b.x0 - d.wx : b.z0 - d.wz, c1 = tx ? b.x1 - d.wx : b.z1 - d.wz;
  F.out = h; F.g = at(0, h); F.go = at(0, h + 2.4); F.gi = at(0, h - 1.3);
  const yo = yawOut(d.nx, d.nz), half = Math.min(2, Math.floor((Math.min(-c0, c1) - 0.5) / 3 - 0.5 + 1e-6)); F.half = Math.max(1, half);
  F.gate = addBarrier('gate', F.g[0], F.g[1], yo, 'up'); F.gate.fort = s; F.gate.ajar = 0; F.bars.push(F.gate);
  for (let k = 1; k <= F.half; k++) for (const q of [-1, 1]) piece(s, ...at(q * 3 * k, h), yo, true);
  F.side = []; F.pass = [];
  for (const q of [-1, 1]) { const t = clamp(q * (F.half * 3 + 1.5), c0 + 0.4, c1 - 0.4), n = Math.ceil((h - 0.3) / 3), st = (h - 0.2) / n; for (let k = 0; k < n; k++) F.side.push(piece(s, ...at(t, st * (k + 0.5)), yawOut(tx * q, tz * q), true, st)); F.pass.push(F.side[F.side.length - n]); }
  // two cars pushed up against the sides
  for (const q of [-1, 1]) { const t = q * (F.half * 3 + 1.5 + 1.7), [x, z] = h > 5.6 ? at(t, h / 2) : at(q * (F.half * 3 + 4.8), 1.7); if (!insideBuilding(x, z, 1)) car(s, x, z, h > 5.6 ? Math.atan2(d.nx, d.nz) : Math.atan2(tx, tz)); }
  const w = F.half * 3 + 1.9; cut(F, Math.min(at(-w, 0)[0], at(w, h)[0]), Math.min(at(-w, 0)[1], at(w, h)[1]), Math.max(at(-w, 0)[0], at(w, h)[0]), Math.max(at(-w, 0)[1], at(w, h)[1]));
  F.stage = 1; F.box = w; F.props.push({ m: 'firebarrel', x: at(2.6, h * 0.55)[0], y: 0, z: at(2.6, h * 0.55)[1], yaw: 0 }); F.spots.push({ x: at(2.6, h * 0.55 + 0.9)[0], z: at(2.6, h * 0.55 + 0.9)[1], h: Math.atan2(-d.nx, -d.nz), c: 'cold' });
}
function piece(s, x, z, yaw, now, len = 3) { const F = s.fort, b = addBarrier(pick(KINDS), x, z, yaw, now ? 'up' : 'planned'); b.fort = s; b.len = len + 0.1; b.sc = len / 3; b.rise = now ? 1 : 0; F.bars.push(b); return b; }
function car(s, x, z, yaw, long) { const v = makeVehicle(pick(long ? ['pickup', 'van'] : ['sedan', 'suv', 'pickup', 'van', 'hatch']), 'prop', x, z, yaw + (Math.random() < 0.5 ? Math.PI : 0) + (long ? 0 : R(-0.05, 0.05))); v.col = pick(CARCOL); v.state = 'static'; v.occ = 0; s.fort.cars.push(v); return v; }
// people out walking find another way round
function cut(F, x0, z0, x1, z1) {
  F.rects.push([x0, z0, x1, z1]); const P = C.ped, hit = (a, b) => { let t0 = 0, t1 = 1; for (const [p, d, lo, hi] of [[a.x, b.x - a.x, x0 - 0.5, x1 + 0.5], [a.z, b.z - a.z, z0 - 0.5, z1 + 0.5]]) { if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) return false; } else { let u = (lo - p) / d, v = (hi - p) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false; } } return true; };
  for (let a = 0; a < P.length; a++) { if (P[a].x < x0 - 90 || P[a].x > x1 + 90 || P[a].z < z0 - 90 || P[a].z > z1 + 90) continue; for (const q of P[a].nb.slice()) if (q > a && hit(P[a], P[q])) { P[a].nb = P[a].nb.filter((k) => k !== q); P[q].nb = P[q].nb.filter((k) => k !== a); F.cut.push([a, q]); } }
  W.pedV = (W.pedV || 0) + 1; recomputeFields();
}
function mend(F) { for (const [a, q] of F.cut) { if (!C.ped[a].nb.includes(q)) C.ped[a].nb.push(q); if (!C.ped[q].nb.includes(a)) C.ped[q].nb.push(a); } F.cut = []; W.pedV = (W.pedV || 0) + 1; recomputeFields(); }

// ---------- the walled block ----------
export const canGrow = (s) => { const p = s.fort && s.fort.p; return !!p && p.sides >= 2 && p.long < 235; };
export function grow(s) {
  const F = s.fort, { ring: q, m } = F.p, b = s.b, d = b.door; F.stage = 1.5; cut(F, q.x0, q.z0, q.x1, q.z1); // (people out walking stop using this side of the street as soon as work starts)
  const line = (ax, az, bx, bz, nx, nz) => {
    const L = Math.hypot(bx - ax, bz - az); if (L < 0.3 || (bx - ax) + (bz - az) < 0) return; const n = Math.max(1, Math.ceil(L / 3 - 0.12)), st = L / n, front = nx === d.nx && nz === d.nz, carAt = !front && n > 6 ? 2 + ((Math.random() * (n - 5)) | 0) : -9;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; const ex = (bx - ax) / L * st / 2, ez = (bz - az) / L * st / 2; if (insideBuilding(x - ex, z - ez, 0.1) && insideBuilding(x + ex, z + ez, 0.1)) continue; // a neighbour's wall does the job
      if (k === carAt && !insideBuilding(x + ex, z + ez, 2.5)) { F.todo.push({ car: [ax + (bx - ax) * (k + 1) / n, az + (bz - az) * (k + 1) / n, Math.atan2(bx - ax, bz - az)], x, z, nx, nz }); continue; } if (k === carAt + 1 && F.todo.length && F.todo[F.todo.length - 1].car) continue;
      const w = piece(s, x, z, yawOut(nx, nz), false, st); F.todo.push({ w, x, z, nx, nz });
    }
  };
  for (const [k, ax, az, bx, bz, nx, nz] of [['n', q.x0, q.z0, q.x1, q.z0, 0, -1], ['s', q.x0, q.z1, q.x1, q.z1, 0, 1], ['w', q.x0, q.z0, q.x0, q.z1, -1, 0], ['e', q.x1, q.z0, q.x1, q.z1, 1, 0]]) {
    if (!m[k]) { if (nx) { line(ax, az, ax, b.z0, nx, nz); line(ax, b.z1, ax, bz, nx, nz); } else { line(ax, az, b.x0, az, nx, nz); line(b.x1, az, bx, az, nx, nz); } continue; } // the building is the wall there: close the ends
    if (k !== F.p.f) { line(ax, az, bx, bz, nx, nz); continue; }
    const e = F.half * 3 + 1.45; if (nx) { line(ax, az, ax, F.g[1] - e, nx, nz); line(ax, F.g[1] + e, ax, bz, nx, nz); } else { line(ax, az, F.g[0] - e, az, nx, nz); line(F.g[0] + e, az, bx, az, nx, nz); } // the middle of the front is up already
  }
  // out from the gate, both ways round
  F.todo.sort((a, c) => (a.x - F.g[0]) ** 2 + (a.z - F.g[1]) ** 2 - (c.x - F.g[0]) ** 2 - (c.z - F.g[1]) ** 2); F.total = F.todo.length;
}
// the next few pieces for one person: something nobody has started, and what stands beside it
export function claimWork(F, by, x, z) {
  const free = F.todo.filter((q) => !q.by); if (!free.length) return null; let a = null, bd = 1e9; for (const q of free.slice(0, 14)) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; a = q; } }
  const l = [a, ...free.filter((q) => q !== a && q.nx === a.nx && q.nz === a.nz && Math.hypot(q.x - a.x, q.z - a.z) < 6.5).slice(0, 2)]; for (const q of l) q.by = by; return l;
}
// (a car in the wall is weighed down: a crowd can't squeeze past it or shove it aside)
export function place(s, t) { const F = s.fort; F.todo = F.todo.filter((q) => q !== t); if (t.car) { car(s, ...t.car, true); const w = piece(s, t.car[0], t.car[1], yawOut(t.nx, t.nz), true, 6); w.hide = true; w.hp = w.maxhp = 9e5; } else { t.w.state = 'up'; t.w.rise = 0; markDirty(); } F.lastPut = W.t; }
export function finish(s) { // the ring is closed: the yard gets lived in
  const F = s.fort, { ring: q, m } = F.p, b = s.b, d = b.door; F.stage = 2;
  F.pass = []; for (const w of F.side) w.state = 'gone'; F.bars = F.bars.filter((w) => w.state !== 'gone'); markDirty();
  // platforms behind the corners of the wall
  for (const [x, z, a, c] of [[q.x0, q.z0, 'w', 'n'], [q.x1, q.z0, 'e', 'n'], [q.x0, q.z1, 'w', 's'], [q.x1, q.z1, 'e', 's']]) {
    if (m[a] < 3 || m[c] < 3) continue; const ix = x < (b.x0 + b.x1) / 2 ? 1 : -1, iz = z < (b.z0 + b.z1) / 2 ? 1 : -1, px = x + ix * 1.7, pz = z + iz * 1.7, yaw = Math.atan2(-ix, -iz);
    F.props.push({ m: 'lookout', x: px, y: 0, z: pz, yaw }); F.posts.push({ x: px, z: pz, y: 1.7, h: yaw, deck: true });
  }
  const gyaw = Math.atan2(d.nx, d.nz), used = F.props.map((p) => [p.x, p.z, 1.6]).concat(F.cars.map((v) => [v.x, v.z, 2.8]));
  const put = (name, r, spot) => {
    for (let t = 0; t < 40; t++) {
      const x = R(q.x0 + r + 0.6, q.x1 - r - 0.6), z = R(q.z0 + r + 0.6, q.z1 - r - 0.6); if (insideBuilding(x, z, r + 0.5) || used.some((u) => (u[0] - x) ** 2 + (u[1] - z) ** 2 < (u[2] + r + 0.5) ** 2)) continue;
      const u = (x - d.wx) * d.nx + (z - d.wz) * d.nz, v = Math.abs((x - d.wx) * d.nz - (z - d.wz) * d.nx); if (u > 0 && v < 1.6 + r) continue; // keep the way to the gate clear
      const yaw = R(0, 6.28); used.push([x, z, r]); F.props.push({ m: name, x, y: 0, z, yaw });
      if (spot) for (const c of spot) { const a = R(0, 6.28); F.spots.push({ x: x + Math.sin(a) * (r + 0.4), z: z + Math.cos(a) * (r + 0.4), h: a + Math.PI, c }); } return;
    }
  };
  put('tentcamp', 1.7, ['sitfloor']); put('tentcamp', 1.7, ['sitfloor', 'read']); put('growbed', 1.2, ['tend', 'tend']); put('growbed', 1.2, ['tend']); put('firebarrel', 0.5, ['cold', 'talkA', 'cold']); put('rainbarrel', 0.5, ['washface']); put('picnic', 1.2, ['eat', 'talkB']); put('dropcrate', 0.8, ['tidy']); put('growbed', 1.2, ['tend']); put('rainbarrel', 0.5, null);
}
export const fallenBars = (s) => s.fort.bars.filter((w) => w.state === 'down');
export function repairOne(s) { const l = fallenBars(s); if (!l.length) return null; const w = l[0]; w.state = 'up'; w.tilt = 0; w.rise = 0; w.hp = w.maxhp * 0.7; if (w.type === 'gate') w.ajar = 0; markDirty(); return w; }
export function mendWalls(s, hp) { for (const w of s.fort.bars) if (w.state === 'up' && w.hp < w.maxhp && !(w.pressT > 0)) w.hp = Math.min(w.maxhp, w.hp + hp); }
export function leaveFort(s) { // nobody is keeping it up any more: gaps open where the pavement runs
  const F = s.fort; if (!F || F.left) return; F.left = true; for (const t of F.todo) if (t.w) t.w.state = 'gone'; F.todo = [];
  const near = (w) => F.cut.some(([a, q]) => { const A = C.ped[a], B = C.ped[q], dx = B.x - A.x, dz = B.z - A.z, l = dx * dx + dz * dz || 1, t = clamp(((w.x - A.x) * dx + (w.z - A.z) * dz) / l, 0, 1); return (A.x + dx * t - w.x) ** 2 + (A.z + dz * t - w.z) ** 2 < 9; });
  for (const w of F.bars) if (w.state === 'up' || w.state === 'open') { if (w.type === 'gate') { w.state = 'open'; w.ajar = 1; } else if (w.hide) w.state = 'gone'; else if (near(w) || Math.random() < 0.16) { w.state = 'up'; knockOver(w, Math.random() < 0.5 ? 1 : -1); } } markDirty();
  mend(F); if (s.b.fort === F) s.b.fort = null;
}
// on the inside of what is standing?
export function within(s, x, z) {
  const F = s.fort, d = s.b.door; if (!F.p) return false;
  if (F.stage === 2) { const q = F.p.ring; return x > q.x0 + 0.7 && x < q.x1 - 0.7 && z > q.z0 + 0.7 && z < q.z1 - 0.7; }
  const u = (x - d.wx) * d.nx + (z - d.wz) * d.nz, v = Math.abs((x - d.wx) * d.nz - (z - d.wz) * d.nx); return u > -0.2 && u < F.out - 0.7 && v < F.half * 3 + 0.9;
}
// while they build outwards, a piece of each side is lifted out so the builders can get by, and dropped back if anything comes
export function passage(F, open) { let ch = false; for (const w of F.pass || []) { const st = open ? 'gone' : 'up'; if (w.state !== st && w.state !== 'down') { w.state = st; ch = true; } } if (ch) markDirty(); }
// opened by whoever is on it for people coming and going
export function gateTick(F, dt, wanted) {
  const g = F.gate; if (!g || g.state === 'down' || g.state === 'gone' || F.left) return;
  if (wanted) F.gateT = 0.9; else F.gateT -= dt;
  const open = F.gateT > 0; g.ajar = clamp(g.ajar + (open ? dt * 2.2 : -dt * 1.8), 0, 1); const st = g.ajar > 0.35 ? 'open' : 'up'; if (st !== g.state) { g.state = st; markDirty(); }
}
// the pavement just outside the gate, to come home to
export function homeField(F) { if (F.fv !== W.pedV) { F.fv = W.pedV; const n = nearestPed(F.go[0], F.go[1]); F.f = n >= 0 ? pedField([n]) : null; F.fn = n; } return F.f; }

// walking about inside the walls: straight there, or by way of a corner of the building
export function way(s, x, z, gx, gz) {
  const b = s.b, F = s.fort, m = F.p.m, blocked = (ax, az, bx, bz) => { let t0 = 0, t1 = 1; for (const [p, d, lo, hi] of [[ax, bx - ax, b.x0 - 0.3, b.x1 + 0.3], [az, bz - az, b.z0 - 0.3, b.z1 + 0.3]]) { if (Math.abs(d) < 1e-6) { if (p <= lo || p >= hi) return false; } else { let u = (lo - p) / d, v = (hi - p) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); } } return t1 - t0 > 0.004; };
  if (!blocked(x, z, gx, gz)) return [gx, gz];
  let best = null, bd = 1e9;
  for (const [cx, cz, a, c] of [[b.x0, b.z0, 'w', 'n'], [b.x1, b.z0, 'e', 'n'], [b.x0, b.z1, 'w', 's'], [b.x1, b.z1, 'e', 's']]) {
    if (!m[a] || !m[c]) continue; const px = cx + (a === 'w' ? -1 : 1) * Math.min(1.6, m[a] / 2), pz = cz + (c === 'n' ? -1 : 1) * Math.min(1.6, m[c] / 2), dd = Math.hypot(px - x, pz - z);
    if (dd < 0.9 || blocked(x, z, px, pz)) continue; const q = dd + Math.hypot(gx - px, gz - pz) + (blocked(px, pz, gx, gz) ? 50 : 0); if (q < bd) { bd = q; best = [px, pz]; }
  }
  return best || [gx, gz];
}

// ---------- the people on watch ----------
function roofPosts(s) {
  if (s.b.style === 4) return; // nobody can stand on a pitched roof
  const b = s.b, d = b.door, F = s.fort, i = 1.0, X0 = b.x0 + i, X1 = b.x1 - i, Z0 = b.z0 + i, Z1 = b.z1 - i, mx = (X0 + X1) / 2, mz = (Z0 + Z1) / 2;
  const P = [[mx, Z0, 0, -1], [mx, Z1, 0, 1], [X0, mz, -1, 0], [X1, mz, 1, 0], [X0, Z0, -1, -1], [X1, Z1, 1, 1], [X1, Z0, 1, -1], [X0, Z1, -1, 1]].map(([x, z, nx, nz]) => ({ x, z, nx, nz, roof: true, h: Math.atan2(nx, nz), k: nx * d.nx + nz * d.nz }));
  P.sort((a, c) => c.k - a.k); const f = P[0], [tx, tz] = along(d); f.x += tx * 2.6; f.z += tz * 2.6; P.splice(1, 0, { ...f, x: f.x - tx * 5.2, z: f.z - tz * 5.2 }); // two over the door
  F.posts = P; F.props.push({ m: 'fortflag', x: mx + (d.nx * (X1 - X0)) / 2 * 0.7, z: mz + (d.nz * (Z1 - Z0)) / 2 * 0.7, y: 'roof', yaw: Math.atan2(d.nx, d.nz) });
}
export function postGuards(s, n, pids) {
  s.guards = s.guards || []; const F = s.fort;
  while (s.guards.length > n) { const g = s.guards.pop(); g.post.by = null; }
  while (s.guards.length < n) {
    const roof = F.posts.filter((p) => p.roof && !p.by), deck = F.posts.filter((p) => p.deck && !p.by && !s.pulled), nr = s.guards.filter((g) => g.post.roof).length, p = deck.length && nr >= 3 ? deck[0] : roof[0] || deck[0]; if (!p) return;
    const pid = pids(); if (pid < 0) return; const g = { pid, L: looksOf(pid), role: hf(pid, 77), x: p.x, z: p.z, h: p.h, post: p, clip: 'aimR', ct: 0, hp: 100, bite: 0, cd: R(0, 2), t: -1, since: W.t }; p.by = g; s.guards.push(g);
    if (p.roof && !p.bags) { p.bags = true; const l = Math.hypot(p.nx, p.nz); F.props.push({ m: 'sbring', x: p.x + (p.nx / l) * 0.45, z: p.z + (p.nz / l) * 0.45, y: 'roof', yaw: p.h }); }
  }
}
export { BTYPE };
