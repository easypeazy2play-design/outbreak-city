// Draws up the ground floor of a building: real rooms with walls, doorways and corridors, then furniture that suits
// each room, set against the walls and never on top of anything else. Everything here is worked out from the
// building's own seed, so the same building always has the same rooms.
//
// All of it is done in the building's own frame: u runs along the wall with the front door (0..Wd), v runs inward (0..D).
import { FT } from './furniture.js';

const hash = (a) => { a = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b); a ^= a >>> 13; a = Math.imul(a, 0xc2b2ae35); a ^= a >>> 16; return (a >>> 0) / 4294967296; };
export const GAP = 1.5;   // width of an inside doorway
const E = -0.16;          // furniture may stand this far into the skirting

export function frame(b) {
  const d = b.door, inset = 0.55;
  const bx0 = b.x0 + inset, bx1 = b.x1 - inset, bz0 = b.z0 + inset, bz1 = b.z1 - inset;
  let Wd, D, toW;
  if (Math.abs(d.nz) > Math.abs(d.nx)) {
    Wd = bx1 - bx0; D = bz1 - bz0;
    toW = d.nz < 0 ? (u, v) => [bx0 + u, bz0 + v] : (u, v) => [bx1 - u, bz1 - v];
  } else {
    Wd = bz1 - bz0; D = bx1 - bx0;
    toW = d.nx < 0 ? (u, v) => [bx0 + v, bz1 - u] : (u, v) => [bx1 - v, bz0 + u];
  }
  const [ax, az] = toW(0, 0), [vx, vz] = toW(0, 1), [ux, uz] = toW(1, 0);
  const yawIn = Math.atan2(vx - ax, vz - az), yawU = Math.atan2(ux - ax, uz - az);
  const du = (d.wx - ax) * (ux - ax) + (d.wz - az) * (uz - az);
  return { Wd, D, toW, yawIn, yawU, du };
}

const CLOTH = new Set(['sofa', 'armchair', 'bed', 'bedS', 'rug', 'booth', 'crib', 'arcade']);
const FAB = [[0.52, 0.56, 0.6], [0.62, 0.47, 0.4], [0.5, 0.54, 0.42], [0.66, 0.6, 0.48], [0.42, 0.45, 0.52], [0.58, 0.42, 0.42], [0.72, 0.68, 0.6], [0.44, 0.52, 0.52], [0.56, 0.48, 0.38], [0.5, 0.44, 0.52]];
const WOODS = ['wood', 'woodD', 'woodL', 'woodG'], SOFT = ['carpet', 'carpetB', 'carpetT', 'carpetG', 'wood', 'woodL'], WET = ['tileB', 'tileM', 'tile', 'tileD'], COOK = ['tile', 'tileD', 'lino', 'linoG'];
export class Plan {
  constructor(b) {
    this.b = b; this.F = frame(b); this.items = []; this.walls = []; this.rooms = []; this.gaps = [];
    this.solid = []; this.keep = [];               // rectangles that are taken, rectangles that must stay clear
    this.seed = b.id * 977 + 13; this.k = 0;
    this.keepClear(this.F.du - 1.25, -1, this.F.du + 1.25, 2.3);
  }
  r() { return hash(this.seed + this.k++); }
  pick(a) { return a[(this.r() * a.length) | 0]; }
  mood() { this.set = { sofa: this.pick(FAB), bed: this.pick(FAB), rug: this.pick(FAB), wood: this.pick(WOODS), soft: this.pick(SOFT), wet: this.pick(WET), cook: this.pick(COOK) }; } // a new household
  cloth(t) { if (!this.set) this.mood(); return t === 'rug' ? this.set.rug : t === 'sofa' || t === 'armchair' || t === 'booth' ? this.set.sofa : t === 'bed' ? this.set.bed : this.pick(FAB); }
  keepClear(u0, v0, u1, v1) { this.keep.push([Math.min(u0, u1), Math.min(v0, v1), Math.max(u0, u1), Math.max(v0, v1)]); }
  hits(L, u0, v0, u1, v1, skip) { for (const q of L) if (q !== skip && u0 < q[2] - 1e-3 && u1 > q[0] + 1e-3 && v0 < q[3] - 1e-3 && v1 > q[1] + 1e-3) return true; return false; }
  // put one piece down if it fits. facing: 0 = toward the front (-v), 1 = away (+v), 2 = +u, 3 = -u
  put(t, cu, cv, facing = 0, o = {}) {
    const f = FT[t]; if (!f) return null;
    const rot = facing >= 2, hu = (rot ? f.d : f.w) / 2, hv = (rot ? f.w : f.d) / 2, pad = o.pad ?? 0.03;
    if (cu - hu < E - 0.02 || cv - hv < E - 0.02 || cu + hu > this.F.Wd - E + 0.02 || cv + hv > this.F.D - E + 0.02) return null;
    if (t !== 'rug') {
      if (this.hits(this.solid, cu - hu - pad, cv - hv - pad, cu + hu + pad, cv + hv + pad, o.under && o.under.rc)) return null;
      if (this.hits(this.keep, cu - hu, cv - hv, cu + hu, cv + hv)) return null;
    }
    const [x, z] = this.F.toW(cu, cv), F = this.F;
    const yaw = facing === 0 ? F.yawIn + Math.PI : facing === 1 ? F.yawIn : facing === 2 ? F.yawU : F.yawU + Math.PI;
    const it = { pl: this.plan, t, x, z, yaw, hx: 0, hz: 0, st: 'p', mov: f.mass < 9, tint: o.tint || (CLOTH.has(t) ? this.cloth(t) : null), tag: o.tag || null };
    const sy = Math.abs(Math.sin(yaw)) > 0.5; it.hx = sy ? f.d / 2 : f.w / 2; it.hz = sy ? f.w / 2 : f.d / 2;
    it.home = { x, z, yaw };
    if (t !== 'rug') this.solid.push(it.rc = [cu - hu, cv - hv, cu + hu, cv + hv]);
    this.items.push(it); return it;
  }
  // a wall from (u0,v0) to (u1,v1), square to the building, with doorways centred at the given distances along it
  wall(u0, v0, u1, v1, gaps = [], w = GAP) {
    const H = Math.abs(v1 - v0) < 1e-6, a0 = H ? Math.min(u0, u1) : Math.min(v0, v1), a1 = H ? Math.max(u0, u1) : Math.max(v0, v1), c = H ? v0 : u0, T = 0.07;
    let s = a0;
    const seg = (a, b) => {
      if (b - a < 0.12) return;
      const r = H ? [a, c - T, b, c + T] : [c - T, a, c + T, b]; this.solid.push(r);
      const [x0, z0] = this.F.toW(r[0], r[1]), [x1, z1] = this.F.toW(r[2], r[3]);
      this.walls.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), h: 2.4 });
    };
    for (const g of gaps.map((q) => (typeof q === 'number' ? [q, w] : q)).sort((p, q) => p[0] - q[0])) {
      const m = Math.min(a1 - g[1] / 2 - 0.1, Math.max(a0 + g[1] / 2 + 0.1, g[0])), g0 = m - g[1] / 2, g1 = m + g[1] / 2;
      if (g0 < s) continue;
      seg(s, g0); s = g1; this.gaps.push(H ? [m, c, true, g[1]] : [c, m, false, g[1]]);
      if (H) this.keepClear(g0 + 0.1, c - 1.0, g1 - 0.1, c + 1.0); else this.keepClear(c - 1.0, g0 + 0.1, c + 1.0, g1 - 0.1);
    }
    seg(s, a1);
  }
  room(u0, v0, u1, v1, floor, name) { const q = { u0, v0, u1, v1, floor, name, pl: this.plan }; this.rooms.push(q); return q; }
}

// a rectangle of the building seen from its own doorway side: a runs along that side, b goes away from it
class Zone {
  constructor(P, u0, v0, u1, v1, flip = false) { this.P = P; this.u0 = u0; this.v0 = v0; this.u1 = u1; this.v1 = v1; this.flip = flip; this.w = u1 - u0; this.d = v1 - v0; }
  at(a, b) { return this.flip ? [this.u1 - a, this.v1 - b] : [this.u0 + a, this.v0 + b]; }
  a(u) { return this.flip ? this.u1 - u : u - this.u0; }
  r() { return this.P.r(); }
  put(t, a, b, f = 0, o) { const q = FT[t]; if (!q) return null; const ha = (f >= 2 ? q.d : q.w) / 2, hb = (f >= 2 ? q.w : q.d) / 2, e = this.edge(); if (a - ha < e.L - 0.02 || a + ha > this.w - e.R + 0.02 || b - hb < e.F - 0.02 || b + hb > this.d - e.B + 0.02) return null; const [u, v] = this.at(a, b); return this.P.put(t, u, v, this.flip ? [1, 0, 3, 2][f] : f, o); }
  wallA(b, a0, a1, gaps = [], w) { const [u0, v] = this.at(a0, b), [u1] = this.at(a1, b); this.P.wall(u0, v, u1, v, gaps.map((g) => this.at(g, 0)[0]), w); }
  wallB(a, b0, b1, gaps = [], w) { const [u, v0] = this.at(a, b0), [, v1] = this.at(a, b1); this.P.wall(u, v0, u, v1, gaps.map((g) => this.at(0, g)[1]), w); }
  sub(a0, b0, a1, b1, floor, name) { const [u0, v0] = this.at(a0, b0), [u1, v1] = this.at(a1, b1); const z = new Zone(this.P, Math.min(u0, u1), Math.min(v0, v1), Math.max(u0, u1), Math.max(v0, v1), this.flip); if (floor) this.P.room(z.u0, z.v0, z.u1, z.v1, floor, name); return z; }
  // against a wall of this zone: side L, R, F (doorway side), B (far side), p = position along it
  against(t, side, p, o) {
    const f = FT[t]; if (!f) return null; const g = f.d / 2 + (o && o.off || 0.0) + 0.02, e = this.edge();
    if (side === 'L') return this.put(t, g + e.L, p, 2, o); if (side === 'R') return this.put(t, this.w - g - e.R, p, 3, o);
    if (side === 'B') return this.put(t, p, this.d - g - e.B, 0, o); return this.put(t, p, g + e.F, 1, o);
  }
  sides() { const L = ['L', 'R', 'B', 'F'], k = (this.r() * 24) | 0, o = []; let q = k; while (L.length) { o.push(L.splice(q % L.length, 1)[0]); q = (q / (L.length + 1)) | 0; } return o; }
  span(s) { return s === 'L' || s === 'R' ? this.d : this.w; }
  spots(s) { const n = this.span(s), m = n * (0.35 + 0.3 * this.r()); return [m, n / 2, m - 0.7, m + 0.7, n / 2 - 1.3, n / 2 + 1.3]; }
  // something standing out from a wall, facing it (or turned away)
  off(t, side, p, dist, away = false, shift = 0, o) {
    const q = p + shift, f = { L: [dist, q, 3, 2], R: [this.w - dist, q, 2, 3], B: [q, this.d - dist, 1, 0], F: [q, dist, 0, 1] }[side]; return this.put(t, f[0], f[1], away ? f[3] : f[2], o);
  }
  any(t, o) { for (const s of this.sides()) { const it = this.try(t, s, this.spots(s), o); if (it) return it; } return null; }
  // how far furniture has to stay off each side: snug to outer walls, clear of partitions
  edge() { const o = E + 0.02, n = 0.08, F = this.P.F, L = this.u0 < 0.05, R = this.u1 > F.Wd - 0.05, T = this.v0 < 0.05, B = this.v1 > F.D - 0.05; return this.flip ? { L: R ? o : n, R: L ? o : n, F: B ? o : n, B: T ? o : n } : { L: L ? o : n, R: R ? o : n, F: T ? o : n, B: B ? o : n }; }
  row(t, side, from, to, gap = 0.1, chance = 1, o) { const w = FT[t].w; let n = 0; for (let p = from + w / 2; p + w / 2 <= to + 1e-6; p += w + gap) if (this.r() <= chance && this.against(t, side, p, o)) n++; return n; }
  try(t, side, list, o) { for (const p of list) { const it = this.against(t, side, p, o); if (it) return it; } return null; }
  corner(t, o) { const f = FT[t], e = 0.35; for (const [a, b] of [[e, this.d - e], [this.w - e, this.d - e], [e, e], [this.w - e, e]]) { const it = this.put(t, a + (a === e ? f.w / 2 - 0.2 : 0.2 - f.w / 2), b + (b === e ? f.d / 2 - 0.2 : 0.2 - f.d / 2), 0, o); if (it) return it; } return null; }
  table(t, a, b, seats, chair = 'chair') { const m = this.put(t, a, b, 0); if (!m) return null; for (const [da, db, f] of seats) this.put(chair, a + da, b + db, f, { under: m, pad: 0 }); return m; }
}

// ---------- single rooms ----------
const F4 = [[-0.42, -0.66, 1], [0.42, -0.66, 1], [-0.42, 0.66, 0], [0.42, 0.66, 0]], F2 = [[0, -0.62, 1], [0, 0.62, 0]], F22 = [[0, -0.62, 1], [0, 0.62, 0], [-0.62, 0, 2], [0.62, 0, 3]];
function living(z) {
  const room = Math.min(z.w, z.d), q = z.r();
  if (room < 2.7) { z.any('sofa') || z.any('armchair'); z.corner('plant'); return; }
  let done = false;
  for (const s of z.sides()) { // a wall to put the television on, and the seats round it
    const across = s === 'L' || s === 'R' ? z.w : z.d, reach = Math.min(across - 0.55, 2.7 + z.r() * 0.7); if (reach < 1.9) continue;
    for (const p of z.spots(s)) {
      if (!z.against(q < 0.88 ? 'tv' : 'piano', s, p)) continue;
      z.off('rug', s, p, reach * 0.56); z.off('sofa', s, p, reach); z.off('coffee', s, p, reach * 0.56, false, 0);
      if (z.r() < 0.7) { const e = s === 'L' ? [reach * 0.55, 1] : s === 'R' ? [z.w - reach * 0.55, 1] : [0, 0]; for (const k of z.r() < 0.5 ? [1.65, -1.65] : [-1.65, 1.65]) { const it = e[1] ? z.put('armchair', e[0], p + k, k > 0 ? 0 : 1) : z.put('armchair', p + k, s === 'F' ? reach * 0.55 : z.d - reach * 0.55, k > 0 ? 3 : 2); if (it && z.r() < 0.6) break; } }
      done = true; break;
    }
    if (done) break;
  }
  if (!done) { z.any('sofa'); z.any('tv'); }
  if (z.r() < 0.75) z.any('bookshelf'); if (z.r() < 0.4) z.any('dresser'); if (z.w * z.d > 26 && z.r() < 0.35) z.any('piano');
  if (z.w * z.d > 34) { const a = z.w * (z.r() < 0.5 ? 0.24 : 0.76), b = z.d * (z.r() < 0.5 ? 0.24 : 0.76); z.table(z.r() < 0.5 ? 'dtable' : 'rtable', a, b, z.r() < 0.5 ? F4 : F2) || z.any('desk'); }
  z.corner('lamp'); z.corner('plant');
}
function kitchen(z) {
  const S = z.sides().filter((s) => z.span(s) > 2.4), k = z.r();
  const run = (s) => { let p = 0.45; const L = z.span(s); if (z.against('fridge', s, p)) p += 0.45; else p = 0.1; if (z.against('stove', s, p + 0.42)) p += 0.86; let n = 0; while (p + 2.4 <= L + 0.02 && n < 2) { if (z.against('counter', s, p + 1.22)) n++; p += 2.46; } return n; };
  let n = 0; for (const s of S) { n += run(s); if (n && k < 0.6) break; if (n > 1) break; }
  if (!n) { z.any('fridge'); z.any('stove'); z.any('counter'); }
  if (Math.min(z.w, z.d) > 3.6 && k > 0.62) { z.put('island', z.w / 2, z.d / 2, z.w > z.d ? 0 : 2) && [-0.5, 0.5].forEach((q) => z.w > z.d ? z.put('stool', z.w / 2 + q, z.d / 2 - 0.85, 1, { pad: 0 }) : z.put('stool', z.w / 2 - 0.85, z.d / 2 + q, 2, { pad: 0 })); }
  else if (Math.min(z.w, z.d) > 3.7) z.table(k < 0.35 ? 'dtable' : 'rtable', z.w * (0.42 + 0.16 * z.r()), z.d * (0.4 + 0.16 * z.r()), k < 0.35 ? F4 : F22) || z.table('rtable', z.w / 2, z.d * 0.4, F2);
  else if (z.w * z.d > 11) z.table('rtable', z.w / 2, z.d * 0.4, []);
  if (z.w * z.d > 24) { const l = z.w > z.d; for (const q of [0.76, 0.24]) if (z.table(k > 0.8 ? 'rtable' : 'dtable', l ? z.w * q : z.w * 0.5, l ? z.d * 0.5 : z.d * q, k > 0.8 ? F22 : F4)) break; z.any('shelf'); if (z.w * z.d > 34) z.any('sofa'); } // a kitchen big enough to eat in
  z.corner('bin'); if (z.w * z.d > 16) z.corner('plant');
}
function bedroom(z, small) {
  const area = z.w * z.d, k = z.r();
  if (!small && area > 9 && k < 0.16) { z.any('desk'); z.any('bookshelf'); z.any('bookshelf'); z.any('armchair'); z.corner('lamp'); z.put('rug', z.w / 2, z.d / 2, z.w > z.d ? 0 : 2); return; } // a study
  if (!small && area > 11 && k < 0.24) { z.any('tread'); z.any('tread'); z.any('tv'); z.any('shelf'); return; }                                                           // somewhere to exercise
  const kid = k > 0.74 || small, t = kid ? 'bedS' : 'bed', hw = FT[t].w / 2; let bed = null, side = 'B', c = 0;
  for (const s of z.sides()) { const L = z.span(s); for (const p of [L / 2, hw + 0.65, L - hw - 0.65, hw + 0.08, L - hw - 0.08]) if ((bed = z.against(t, s, p))) { side = s; c = p; break; } if (bed) break; }
  if (!bed) z.any('bedS');
  else { if (kid && area > 10 && z.r() < 0.5) z.try('bedS', side, [c + 1.9, c - 1.9]); z.against('nightst', side, c - hw - 0.3); if (z.r() < 0.7) z.against('nightst', side, c + hw + 0.3); if (z.r() < 0.7) z.off('rug', side, c, 2.7); }
  z.any('wardrobe'); if (z.r() < 0.75) z.any(kid ? 'desk' : 'dresser'); if (area > 13) z.r() < 0.3 ? z.any('crib') : z.any('armchair'); if (z.r() < 0.5) z.corner('lamp');
}
function bath(z) {
  if (z.r() < 0.8) z.any('bath'); z.any('toilet'); z.any('basin'); if (z.w * z.d > 7 && z.r() < 0.5) z.any('washer'); z.corner('bin');
}
function wcs(z) { // public toilets
  for (let p = 0.6; p < z.w - 0.4; p += 1.2) z.against('toilet', 'B', p);
  z.row('basin', z.d > 2.6 ? 'L' : 'R', 0.3, z.d - 1.2, 0.2); z.corner('bin');
}
function privateOffice(z) {
  const m = z.w / 2, d = z.put('desk', m, z.d - 1.55, 1); if (d) { z.put('ochair', m, z.d - 0.75, 0, { under: d, pad: 0 }); z.put('chair', m - 0.4, z.d - 2.5, 1, { pad: 0 }); z.put('chair', m + 0.4, z.d - 2.5, 1, { pad: 0 }); }
  z.try('bookshelf', 'L', [z.d * 0.4, z.d - 0.7]); z.try('filing', 'R', [z.d - 0.4, z.d * 0.4]); z.corner('plant');
}
function meeting(z) {
  const rot = z.d > z.w, m = z.put('ctable', z.w / 2, z.d / 2, rot ? 2 : 0) || z.put('dtable', z.w / 2, z.d / 2, rot ? 2 : 0); if (!m) return privateOffice(z);
  const L = FT[m.t].w / 2, H = FT[m.t].d / 2 + 0.18;
  for (let p = -L + 0.55; p <= L - 0.4; p += 0.95) for (const s of [-1, 1]) rot ? z.put('ochair', z.w / 2 + s * H, z.d / 2 + p, s < 0 ? 2 : 3, { under: m, pad: 0 }) : z.put('ochair', z.w / 2 + p, z.d / 2 + s * H, s < 0 ? 1 : 0, { under: m, pad: 0 });
  z.corner('plant'); z.corner('cooler');
}
function desks(z) { // an open floor of desks in fours, with clear aisles between
  const loose = z.r() * 0.7, pw = 3.1 + loose, pd = 3.5 + loose * 0.6, nu = Math.floor((z.w - 0.6) / (pw + 1.2)), nv = Math.floor((z.d - 0.4) / (pd + 0.9));
  if (nu < 1 || nv < 1) { privateOffice(z); return; }
  const su = z.w / nu, sv = z.d / nv;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    { const q = z.r(), cu = (i + 0.5) * su, cv = (j + 0.5) * sv; if (q < 0.07) { z.put('copier', cu, cv, 0); z.put('filing', cu + 1.2, cv, 0); continue; } if (q < 0.14) { z.put('sofa', cu, cv - 0.9, 1); z.put('coffee', cu, cv + 0.2, 0); z.put('armchair', cu, cv + 1.3, 0); z.put('plant', cu + 1.4, cv, 0); continue; } if (q < 0.2) { z.table('rtable', cu, cv, F22, 'ochair'); continue; } }
    const cu = (i + 0.5) * su, cv = (j + 0.5) * sv, c = z.put('cubicle', cu - 0.76, cv, 0, { pad: 0 }); z.put('cubicle', cu + 0.95, cv, 0, { pad: 0 });
    for (const [a, b, f] of [[-0.76, -0.43, 0], [0.78, -0.43, 0], [-0.76, 0.43, 1], [0.78, 0.43, 1]]) { const d = z.put('desk', cu + a, cv + b, f, { pad: 0, under: c }); if (d) z.put('ochair', cu + a, cv + b * 2.55, f === 0 ? 1 : 0, { under: d, pad: 0 }); }
  }
  z.row('filing', 'L', 1.5, z.d - 1.5, 0.05, 0.4); z.row('filing', 'R', 1.5, z.d - 1.5, 0.05, 0.4); z.corner('plant'); z.corner('cooler');
}
function breakroom(z) {
  z.try('fridge', 'B', [0.5, z.w - 0.5]); z.row('counter', 'B', 1, z.w - 0.1, 0.02);
  for (let a = 1.4; a < z.w - 1; a += 2.3) for (let b = 1.4; b < z.d - 1.8; b += 2.3) z.table('rtable', a, b, F22);
  z.corner('cooler'); z.corner('plant');
}
function waiting(z) {
  for (let b = 1.0; b < z.d - 0.6; b += 1.7) for (let a = 1.5; a < z.w - 1.2; a += 2.7) z.put('wchairs', a, b, 1, { pad: 0 });
  z.corner('plant'); z.corner('cooler');
}
function ward(z) { // beds down both sides, curtains between, the middle kept clear
  const bw = 2.7;
  const bay = (side, p) => {
    const L = side === 'L', bed = z.against('hbed', side, p, { pad: 0 }); if (!bed) return; bed.tag = 'bay';
    z.put('monitor', L ? 0.42 : z.w - 0.42, p + 0.85, L ? 2 : 3, { pad: 0 }); z.put('iv', L ? 0.42 : z.w - 0.42, p - 0.8, L ? 2 : 3, { pad: 0 });
    if (p + bw / 2 + 1 < z.d) z.put('curtain', L ? 1.3 : z.w - 1.3, p + bw / 2, 0, { pad: 0 });
  };
  // hbed lies head to the wall: its long side sticks out into the ward
  for (let p = bw / 2; p + bw / 2 <= z.d + 0.05; p += bw) { bay('L', p); if (z.w > 6.6) bay('R', p); }
  if (z.w > 6.6) z.put(z.r() < 0.5 ? 'gurney' : 'wchair', z.w / 2, z.d * (0.3 + 0.4 * z.r()), 0);
}
function exam(z) {
  const bed = z.try('hbed', 'L', [z.d - 0.8, z.d / 2]) || z.try('hbed', 'B', [z.w / 2]); if (bed) bed.tag = 'bay';
  z.try('medcab', 'B', [z.w - 0.6, z.w / 2]); z.try('basin', 'R', [z.d - 1.6, z.d / 2, 0.7]); z.put('monitor', 0.4, z.d - 1.7, 2, { pad: 0 }); z.try('chair', 'R', [0.9, z.d - 0.5]);
}
function store(z, n = 0.6) { // a stock room: shelving round the walls, crates in the corners
  z.row('shelf', 'B', 0.1, z.w - 0.1, 0.05, 0.9); z.row('shelf', 'L', 0.3, z.d - 0.7, 0.05, 0.7);
  for (let k = 0; k < Math.floor(z.w * z.d * 0.07 * n) + 1; k++) z.put(z.r() < 0.55 ? 'crate' : 'pallet', 0.8 + z.r() * Math.max(0, z.w - 1.6), 0.8 + z.r() * Math.max(0, z.d - 1.6), z.r() < 0.5 ? 0 : 2, { pad: 0.45 });
}

// ---------- homes: several quite different ways of dividing one up, none of them always the same size ----------
function studio(z) { const c = z.sub(0, 0, z.w, z.d, z.P.set.wood, 'studio'); bedroom(c, true); c.any('counter'); c.any('fridge'); c.table('rtable', z.w * 0.6, z.d * 0.35, F2); c.any('sofa'); c.corner('plant'); }
function rooms(z, b0, cells, gapAt) { // a row of rooms behind a wall at b0, each with its own door
  z.wallA(b0, 0, z.w, cells.map((c) => gapAt(c))); cells.forEach((c, k) => { if (k) z.wallB(c.a0, b0, z.d); fit(z.sub(c.a0, b0, c.a1, z.d, floorOf(z.P, c.t), NAME[c.t]), c.t); });
}
const NAME = { bed: 'bedroom', bed2: 'bedroom', bath: 'bathroom', living: 'living room', kitchen: 'kitchen', store: 'store room' };
const floorOf = (P, t) => (t === 'bath' ? P.set.wet : t === 'kitchen' ? P.set.cook : t === 'living' ? P.set.wood : t === 'store' ? 'conc' : P.set.soft);
const fit = (z, t) => (t === 'bath' ? bath(z) : t === 'kitchen' ? kitchen(z) : t === 'living' ? living(z) : t === 'store' ? store(z) : bedroom(z, t === 'bed2' && z.w * z.d < 9));
const split = (z, list, total) => { const w = list.map(([, k]) => k * (0.82 + 0.36 * z.r())), s = w.reduce((a, b) => a + b, 0), L = w.map((q) => (q / s) * total), min = Math.min(2.3, total / list.length); for (let n = 0; n < 6; n++) L.forEach((q, k) => { if (q < min) { const m = L.indexOf(Math.max(...L)); L[m] -= min - q; L[k] = min; } }); let a = 0; return list.map(([t], k) => ({ t, a0: a, a1: (a += L[k]) })); };
function home(z, doorA) {
  const { w, d } = z, P = z.P; P.mood();
  if (w < 4.6 || d < 5) return studio(z);
  const clearOf = (list) => (c) => { let g = c.a0 + (c.a1 - c.a0) * (0.38 + 0.24 * z.r()); for (const q of list) if (Math.abs(g - q) < 1) g = g < q ? q - 1 : q + 1; return Math.max(c.a0 + 0.86, Math.min(c.a1 - 0.86, g)); };
  const ok = [0]; if (w > 7 && d > 7) ok.push(1, 1); if (w > 8.6 && d > 7.4 && doorA > 3.2 && doorA < w - 3.2) ok.push(2, 2); if (w > 6 && d > 6.4) ok.push(3, 3);
  const plan = P.pick(ok);
  P.plan = plan;
  if (plan === 1) { // bedrooms down one side, the living space running the whole depth of the other
    const left = doorA < w / 2, s = left ? Math.max(doorA + 1.4, w * (0.52 + 0.1 * z.r())) : Math.min(doorA - 1.4, w * (0.38 + 0.1 * z.r())), a0 = left ? s : 0, a1 = left ? w : s;
    if (a1 - a0 > 2.5 && (left ? s : w - s) > 3.4) {
      const cells = split(z, d > 11 ? [['bed', 1.2], ['bath', 0.75], ['bed2', 1]] : z.r() < 0.5 ? [['bed', 1.5], ['bath', 0.8]] : [['bath', 0.8], ['bed', 1.5]], d), open = z.r() < 0.5, kb = d * (0.56 + 0.1 * z.r()), g = cells.map((c) => Math.max(c.a0 + 0.86, Math.min(c.a1 - 0.86, (c.a0 + c.a1) / 2)));
      z.wallB(s, 0, d, g.map((q) => (!open && Math.abs(q - kb) < 1 ? q : q)));
      cells.forEach((c, k) => { if (k) z.wallA(c.a0, a0, a1); fit(z.sub(a0, c.a0, a1, c.a1, floorOf(P, c.t), NAME[c.t]), c.t); });
      const l0 = left ? 0 : s, l1 = left ? s : w; if (!open && g.every((q) => Math.abs(q - kb) > 1.05)) z.wallA(kb, l0, l1, [(l0 + l1) / 2], 2);
      living(z.sub(l0, 0, l1, kb, P.set.wood, NAME.living)); kitchen(z.sub(l0, kb, l1, d, P.set.cook, NAME.kitchen)); return;
    }
  }
  if (plan === 2) { // a hall down the middle with rooms off both sides
    const h0 = doorA - 0.85, h1 = doorA + 0.85, hd = d * (0.6 + 0.12 * z.r()); z.sub(h0, 0, h1, hd, P.set.wood, 'hall'); { const [u0, v0] = z.at(h0 + 0.15, 0), [u1, v1] = z.at(h1 - 0.15, hd); P.keepClear(u0, v0, u1, v1); }
    const later = [], big = z.r() < 0.5, side = (a0, a1, wall, list) => { const cells = split(z, list, hd); z.wallB(wall, 0, hd, cells.map((c) => (c.a0 + c.a1) / 2)); cells.forEach((c, k) => { if (k) z.wallA(c.a0, a0, a1); later.push(() => fit(z.sub(a0, c.a0, a1, c.a1, floorOf(P, c.t), NAME[c.t]), c.t)); }); };
    side(0, h0, h0, big ? [['living', 1]] : hd > 6 ? [['bed', 1], ['bath', 0.7]] : [['bed', 1]]); side(h1, w, h1, big ? (hd > 6 ? [['bed', 1], ['bath', 0.75]] : [['bath', 1]]) : [['living', 1]]);
    const cells = split(z, w > 10 ? [['kitchen', 1.1], ['bed', 1]] : [['kitchen', 1]], w); if (cells.length > 1) { const m = Math.abs(cells[0].a1 - doorA) < 1.2 ? (cells[0].a1 < doorA ? doorA - 1.2 : doorA + 1.2) : cells[0].a1; cells[0].a1 = cells[1].a0 = m; }
    const into = cells.findIndex((c) => doorA > c.a0 && doorA < c.a1); z.wallA(hd, 0, w, [doorA]); if (cells.length > 1) z.wallB(cells[0].a1, hd, d, [(hd + d) / 2]); void into; later.forEach((q) => q());
    cells.forEach((c) => fit(z.sub(c.a0, hd, c.a1, d, floorOf(P, c.t), NAME[c.t]), c.t)); return;
  }
  if (plan === 3) { // one big open room with a bedroom and bathroom boxed into a back corner
    const left = z.r() < 0.5, bw = w * (0.46 + 0.12 * z.r()), bd = Math.max(3, d * (0.42 + 0.1 * z.r())), a0 = left ? 0 : w - bw, a1 = left ? bw : w, b0 = d - bd, cells = split(z, bw > 5.4 ? [['bath', 0.6], ['bed', 1.1]] : [['bed', 1]], bw); if (!left) cells.reverse().reduce((a, c) => { const q = c.a1 - c.a0; c.a0 = a; c.a1 = a + q; return a + q; }, 0);
    P.plan = 3; z.sub(0, 0, w, d, P.set.wood, NAME.living); z.wallA(b0, a0, a1, cells.map((c) => a0 + Math.max(c.a0 + 0.86, Math.min(c.a1 - 0.86, (c.a0 + c.a1) / 2)))); z.wallB(left ? a1 : a0, b0, d);
    cells.forEach((c, k) => { if (k) z.wallB(a0 + c.a0, b0, d); fit(z.sub(a0 + c.a0, b0, a0 + c.a1, d, floorOf(P, c.t), NAME[c.t]), c.t); });
    kitchen(z.sub(left ? a1 : 0, b0 + 0.3, left ? w : a0, d, P.set.cook, NAME.kitchen)); living(new Zone(P, ...box(z, 0, 0, w, b0), z.flip)); if (bw < 5.4) z.any('basin'); return;
  }
  // living room and kitchen by the way in, bedrooms and bathroom behind
  const fv = Math.max(3.3, Math.min(d - 2.9, d * (0.42 + 0.2 * z.r()))); let list = [];
  if (w > 7.4) {
    let s = w * (0.4 + 0.22 * z.r()); if (Math.abs(doorA - s) < 1.4) s = doorA < w / 2 ? doorA + 1.5 : doorA - 1.5; s = Math.max(2.4, Math.min(w - 2.4, s)); if (Math.abs(doorA - s) < 1.3) s = w - s;
    z.wallB(s, 0, fv, [fv * (0.4 + 0.2 * z.r())], z.r() < 0.5 ? 2 : 1.5); list = [s]; const L = doorA < s;
    living(L ? z.sub(0, 0, s, fv, P.set.wood, NAME.living) : z.sub(s, 0, w, fv, P.set.wood, NAME.living)); kitchen(L ? z.sub(s, 0, w, fv, P.set.cook, NAME.kitchen) : z.sub(0, 0, s, fv, P.set.cook, NAME.kitchen));
  } else { const q = z.sub(0, 0, w, fv, P.set.wood, NAME.living); q.any('counter'); q.any('fridge'); q.any('stove'); living(q); }
  const L3 = [[['bed', 1.2], ['bath', 0.7], ['bed2', 1]], [['bath', 0.7], ['bed', 1.3], ['bed2', 1]], [['bed2', 1], ['bed', 1.3], ['bath', 0.7]]], L2 = [[['bed', 1.4], ['bath', 0.8]], [['bath', 0.8], ['bed', 1.4]]];
  rooms(z, fv, split(z, P.pick(w > 8.2 ? L3 : L2), w), clearOf(list));
}
const box = (z, a0, b0, a1, b1) => { const [u0, v0] = z.at(a0, b0), [u1, v1] = z.at(a1, b1); return [Math.min(u0, u1), Math.min(v0, v1), Math.max(u0, u1), Math.max(v0, v1)]; };

// ---------- a whole floor of rooms either side of corridors ----------
// calls fill(zone, kind) for every block of rooms; the first corridor runs in from the front door
function corridors(P, depth, cw, floor, fill, lobby = 0) {
  const { Wd, D, du } = P.F;
  if (D < depth + cw + 2.5) { // shallow building: a hallway along the front, rooms behind it
    const h = Math.min(2.4, D * 0.35); P.room(0, 0, Wd, h, floor, 'hallway');
    fill(new Zone(P, 0, h, Wd, D), h); return;
  }
  const n = Math.max(1, Math.round((D - lobby) / (2 * depth + cw))), per = (D - lobby) / n, hw = cw / 2 + 0.1;
  const c0 = Math.max(hw, Math.min(Wd - hw, du)), last = lobby + (n - 1) * per + per / 2;
  if (lobby) P.room(0, 0, Wd, lobby, floor, 'lobby');
  P.room(c0 - hw, lobby, c0 + hw, last + cw / 2, floor, 'corridor');
  P.keepClear(c0 - hw + 0.15, lobby, c0 + hw - 0.15, last + cw / 2);
  for (let k = 0; k < n; k++) {
    const m = lobby + (k + 0.5) * per, a = m - cw / 2, b = m + cw / 2, v0 = lobby + k * per, v1 = v0 + per;
    P.room(0, a, Wd, b, floor, 'corridor'); P.keepClear(0.2, a + 0.2, Wd - 0.2, b - 0.2);
    for (const [u0, u1] of [[0, c0 - hw], [c0 + hw, Wd]]) if (u1 - u0 > 1.8) {
      fill(new Zone(P, u0, v0, u1, a, true), k * 2); // these open onto the corridor behind them
      if (k < n - 1) fill(new Zone(P, u0, b, u1, v1), k * 2 + 1);
      P.wall(u0 === 0 ? c0 - hw : c0 + hw, v0, u0 === 0 ? c0 - hw : c0 + hw, a); if (k < n - 1) P.wall(u0 === 0 ? c0 - hw : c0 + hw, b, u0 === 0 ? c0 - hw : c0 + hw, v1);
    }
    if (k > 0 || lobby) for (const [u0, u1] of [[0, c0 - hw], [c0 + hw, Wd]]) if (u1 - u0 > 1.8) P.wall(u0, v0, u1, v0); // back to back with the row before
  }
  fill(new Zone(P, 0, last + cw / 2, Wd, D), (n - 1) * 2 + 1);
}
// cut a block into rooms about `size` wide, each with a doorway onto the corridor
function slice(z, size, each) {
  const n = Math.max(1, Math.round(z.w / size)), ws = [], at = [0], gaps = []; let t = 0;
  for (let k = 0; k < n; k++) { ws.push(0.78 + 0.44 * z.r()); t += ws[k]; } for (let k = 0; k < n; k++) at.push(at[k] + (ws[k] / t) * z.w); // no two the same width
  for (let k = 0; k < n; k++) gaps.push(at[k] + (at[k + 1] - at[k]) * (0.3 + 0.4 * z.r()));
  z.wallA(0, 0, z.w, gaps);
  for (let k = 0; k < n; k++) { if (k) z.wallB(at[k], 0, z.d); each(z, at[k], at[k + 1], k, n, gaps[k] - at[k]); }
}

// ---------- building types ----------
function apartment(P) {
  const { Wd, D } = P.F, deep = 6.6 + 2.2 * P.r(), hall = P.pick(['lino', 'carpetT', 'carpetR', 'linoG', 'stone']);
  if (Wd < 11 && D < 13) return home(new Zone(P, 0, 0, Wd, D), P.F.du);
  corridors(P, deep, 1.9 + 0.5 * P.r(), hall, (z) => slice(z, 7.6 + 2 * P.r(), (q, a0, a1, k, n, g) => {
    const u = q.sub(a0, 0, a1, q.d), r = P.r();
    if (!P.stairHall && a1 - a0 > 3.2) { P.stairHall = true; P.room(u.u0, u.v0, u.u1, u.v1, hall, 'stair hall'); u.keepS = true; u.row('washer', 'R', u.d * 0.5, u.d - 0.5, 0.05); u.row('shelf', 'B', u.w * 0.45, u.w - 1, 0.1); u.corner('bin'); u.corner('plant'); return; }
    if (n > 2 && r < 0.05) { P.room(u.u0, u.v0, u.u1, u.v1, 'linoG', 'laundry'); u.row('washer', 'B', 0.3, u.w - 0.3, 0.05); u.row('washer', 'L', 0.6, u.d - 1, 0.05); u.table('dtable', u.w / 2, u.d * 0.45, []); u.corner('bin'); } else if (n > 2 && r < 0.09) { P.room(u.u0, u.v0, u.u1, u.v1, 'conc', 'store room'); store(u); } else home(u, g);
  }), D > 20 ? 3.2 : 0);
  const lob = new Zone(P, 0, 0, Wd, 3.2); if (D > 20) { lob.row('shelf', 'F', P.F.du + 2, P.F.du + 5, 0.05); lob.try('sofa', 'F', [P.F.du - 3.4, P.F.du - 5]); lob.corner('plant'); lob.corner('bin'); }
}
function office(P) {
  const { Wd, D, du } = P.F, z = new Zone(P, 0, 0, Wd, D);
  const lob = Math.min(5, D * 0.3);
  if (D < 10 || Wd < 9) { P.room(0, 0, Wd, D, 'carpet', 'office'); if (Wd > 8 && D > 7) { const s = du < Wd / 2 ? Wd - 3.6 : 3.6; z.wallB(s, D - 4, D); z.wallA(D - 4, s < du ? 0 : s, s < du ? s : Wd, [s < du ? s / 2 : (s + Wd) / 2]); const q = s < du ? z.sub(0, D - 4, s, D, 'carpetB', 'office') : z.sub(s, D - 4, Wd, D, 'carpetB', 'office'); privateOffice(q); } desks(z.sub(0, 2.4, Wd, D)); return; }
  // reception, then an open floor in the middle with offices and meeting rooms down the sides and across the back
  P.room(0, 0, Wd, lob, 'stone', 'reception');
  z.put('nstation', Math.min(Wd - 2, du + 3.6), lob - 1.6, 0); const rz = z.sub(0, 0, Math.max(0.5, du - 2), lob); if (rz.w > 3) waiting(rz); z.corner('plant');
  const back = (D > 16 ? 4.6 : 3.8) + P.r() * 1.4, which = (P.r() * 3) | 0, side = Wd > 26 ? 4 + P.r() * 1.2 : 0, mid0 = lob, mid1 = D - back, kinds = [0, 1, 2, 3].map((k) => (k + ((P.r() * 4) | 0)) % 4), soft = P.pick(['carpet', 'carpetB', 'carpetT', 'carpetG']), open = P.pick(['carpet', 'carpetG', 'carpetB', 'linoG']); kinds[0] = P.r() < 0.5 ? 0 : 3; kinds[1] = kinds[0] === 3 ? 0 : 3; void which;
  z.wallA(lob, 0, Wd, [du], 3);
  if (side) for (const s of [0, 1]) {
    const a0 = s ? Wd - side : 0, a1 = s ? Wd : side, L = mid1 - mid0, n = Math.max(1, Math.round(L / 4.4)), h = L / n, gaps = [];
    for (let k = 0; k < n; k++) gaps.push(mid0 + (k + 0.5) * h);
    z.wallB(s ? a0 : a1, mid0, mid1, gaps);
    for (let k = 0; k < n; k++) { if (k) z.wallA(mid0 + k * h, a0, a1); const q = z.sub(a0, mid0 + k * h, a1, mid0 + (k + 1) * h, soft, 'office'); if (h > 4 && z.r() < 0.35) meeting(q); else privateOffice(q); }
  }
  const op = z.sub(side, mid0, Wd - side, mid1, open, 'open office'); P.keepClear(side + 0.1, mid1 - 1.1, Wd - side - 0.1, mid1 - 0.1); desks(new Zone(P, op.u0 + 0.3, op.v0 + 0.9, op.u1 - 0.3, op.v1 - 1.1));
  const bk = new Zone(P, 0, mid1, Wd, D);
  const n = Math.max(1, Math.round(Wd / 6)), w = Wd / n, gaps = []; for (let k = 0; k < n; k++) { let g = (k + 0.5) * w; if (side && g < side + 0.9) g = side + 0.9; if (side && g > Wd - side - 0.9) g = Wd - side - 0.9; if (g > k * w + 0.8 && g < (k + 1) * w - 0.8) gaps.push(g); else gaps.push((k + 0.5) * w); }
  // corner rooms whose doorway would land behind a side office are joined to their neighbour instead
  bk.wallA(0, 0, Wd, gaps.filter((g) => !side || (g > side + 0.8 && g < Wd - side - 0.8)));
  for (let k = 0; k < n; k++) {
    if (k) { const shut = (g) => side && (g <= side + 0.8 || g >= Wd - side - 0.8), cut = shut(gaps[k - 1]) || shut(gaps[k]); bk.wallB(k * w, 0, bk.d, cut ? [bk.d / 2] : []); }
    const q = bk.sub(k * w, 0, (k + 1) * w, bk.d, kinds[k % 4] === 3 ? 'tileB' : kinds[k % 4] === 2 ? 'lino' : soft, ['meeting room', 'office', 'break room', 'toilets'][kinds[k % 4]]); [meeting, privateOffice, breakroom, wcs][kinds[k % 4]](q);
  }
}
function shop(P) {
  const { Wd, D, du } = P.F, z = new Zone(P, 0, 0, Wd, D), back = D > 11 ? D * (0.18 + 0.12 * P.r()) : 0, bk = back ? Math.max(3.2, Math.min(5, back)) : 0, kind = P.pick(Wd * D > 420 ? ['food', 'food', 'hard', 'home', 'cloth'] : ['food', 'cloth', 'books', 'hard', 'home', 'wash', 'chem']);
  const f = z.sub(0, 0, Wd, D - bk, { food: 'tile', cloth: 'woodL', books: 'woodD', hard: 'conc', home: 'carpetT', wash: 'linoG', chem: 'tileM' }[kind], 'shop floor'), s = du < Wd / 2 ? 1 : -1, tills = kind === 'food' || kind === 'hard' ? (Wd > 16 ? 3 : 1) : 1;
  for (let k = 0; k < tills; k++) f.put(tills > 1 || kind === 'food' ? 'checkout' : 'display', du + s * (2.5 + k * 2.6), tills > 1 || kind === 'food' ? 1.7 : 1.9, 1);
  if (bk) {
    const right = P.r() < 0.5, tw = 2.6 + P.r(), two = Wd > 9, m = right ? Wd - tw : tw; z.wallA(D - bk, 0, Wd, two ? (right ? [m * (0.55 + 0.2 * P.r()), m + tw / 2] : [tw / 2, m + (Wd - m) * (0.25 + 0.2 * P.r())]) : [Wd / 2]); if (two) z.wallB(m, D - bk, D);
    let s0 = two && !right ? m : 0, s1 = two && right ? m : Wd; if (s1 - s0 > 9) { const w = 3.6 + P.r(), c = right ? s0 + w : s1 - w; z.wallB(c, D - bk, D, [D - bk / 2]); privateOffice(z.sub(right ? s0 : c, D - bk, right ? c : s1, D, 'carpetG', 'manager')); if (right) s0 = c; else s1 = c; }
    store(z.sub(s0, D - bk, s1, D, 'conc', 'stock room')); if (two) wcs(z.sub(right ? m : 0, D - bk, right ? Wd : m, D, 'tileB', 'toilet'));
  }
  const rows = (t, along, v0, gv, u0 = 2.3, u1 = Wd - 1.9, brk = 0) => { // rows of one thing, running across or away from the door
    const L = FT[t].w, S = FT[t].d; if (along) { for (let u = u0 + S / 2; u < u1; u += S + gv) for (let v = v0 + L / 2; v + L / 2 < f.d - 1.2; v += L + 0.06) if (!brk || Math.floor((v - v0) / L) % brk !== brk - 1) f.put(t, u, v, 2, { pad: 0.02 }); } else { const n = Math.max(1, Math.floor((u1 - u0 + 1.3) / (L + 1.4))), su = (u1 - u0) / n; for (let v = v0; v < f.d - 1.4; v += S + gv) for (let i = 0; i < n; i++) f.put(t, u0 + (i + 0.5) * su, v, 0, { pad: 0.08 }) || (t === 'aisle' && f.put('shelf', u0 + (i + 0.5) * su, v, 0, { pad: 0.08 })); }
  };
  const turn = P.r() < 0.5 && f.d > 9, cold = P.r() < 0.5 ? 'L' : 'R', dry = cold === 'L' ? 'R' : 'L';
  if (kind === 'food' || kind === 'chem') { f.row(kind === 'food' ? 'dcooler' : 'medcab', cold, 2.6, f.d - 1.4, 0.05); f.row('shelf', dry, 2.6, f.d - 1.4, 0.05, 0.9); if (turn) rows('aisle', true, 4.2, 1.35, 2.6, Wd - 1.6, 4); else rows('aisle', false, 4.4, 1.35 + 0.4 * P.r()); }
  else if (kind === 'cloth') { f.row('shelf', dry, 2.6, f.d - 1.4, 0.4, 0.7); f.row('rail', cold, 2.6, f.d - 1.4, 0.3); for (let v = 3.6; v < f.d - 1.6; v += 2.5) for (let u = 2.6; u < Wd - 2; u += 2.7) { const q = P.r(); if (q < 0.62) f.put('rail', u + (P.r() - 0.5) * 0.7, v + (P.r() - 0.5) * 0.6, q < 0.3 ? 0 : 2, { pad: 0.25 }); else if (q < 0.8) f.put('display', u, v, 0, { pad: 0.25 }); } f.any('sofa'); }
  else if (kind === 'books') { f.row('bookshelf', 'L', 2.4, f.d - 0.8, 0.02); f.row('bookshelf', 'R', 2.4, f.d - 0.8, 0.02); rows('bookshelf', true, 5.2, 1.6, 2.4, Wd * 0.62, 5); const u = Wd * 0.8; f.put('rug', u, 5, 0); f.put('sofa', u, 6.2, 0); f.put('coffee', u, 5, 0); f.put('armchair', u - 1.2, 3.8, 1); f.put('armchair', u + 0.6, 3.8, 1); f.put('display', Wd * 0.45, 3.8, 0); }
  else if (kind === 'hard') { f.row('shelf', 'L', 2.6, f.d - 1.2, 0.05); rows('rack', true, 4.6, 1.9, 2.2, Wd - 2, 4); for (let k = 0; k < 6; k++) f.put(P.r() < 0.5 ? 'pallet' : 'crate', 1.4 + P.r() * (Wd - 2.8), 3 + P.r() * (f.d - 4.4), P.r() < 0.5 ? 0 : 2, { pad: 0.6 }); }
  else if (kind === 'home') { for (let v = 3.4; v < f.d - 2.6; v += 4.4) for (let u = 2.6; u < Wd - 2.2; u += 4.6) { P.mood(); const q = P.r(); if (q < 0.4) { f.put('rug', u, v + 0.6, 0); f.put('sofa', u, v + 1.8, 0); f.put('coffee', u, v + 0.7, 0); f.put('armchair', u - 0.8, v - 0.5, 1); f.put('lamp', u + 1.5, v + 1.8, 0); } else if (q < 0.7) { f.put('bed', u, v + 0.9, 0); f.put('nightst', u - 1.2, v + 1.7, 0); f.put('dresser', u + 1.7, v + 1.2, 3); } else { f.table('dtable', u, v + 0.8, F4); f.put('plant', u + 1.5, v + 1.6, 0); } } f.row('wardrobe', cold, 3, f.d - 1, 0.25, 0.6); }
  else { f.row('washer', 'L', 2.4, f.d - 0.6, 0.04); f.row('washer', 'R', 2.4, f.d - 0.6, 0.04); for (let v = 4; v < f.d - 1.4; v += 2.4) { if (Wd > 7) { f.put('washer', Wd / 2 - 0.36, v, 3, { pad: 0 }); f.put('washer', Wd / 2 + 0.36, v, 2, { pad: 0 }); f.put('washer', Wd / 2 - 0.36, v + 0.68, 3, { pad: 0 }); f.put('washer', Wd / 2 + 0.36, v + 0.68, 2, { pad: 0 }); } } f.any('wchairs'); f.any('wchairs'); }
  if (!bk) f.row('shelf', 'B', 1.2, Wd - 1.2, 0.05, 0.8); f.corner('plant');
}
function restaurant(P) {
  const { Wd, D, du } = P.F, z = new Zone(P, 0, 0, Wd, D), k = D > 8 ? Math.max(3.2, Math.min(5, D * (0.22 + 0.12 * P.r()))) : 0, kind = P.pick(['diner', 'cafe', 'bar', 'canteen']), f = z.sub(0, 0, Wd, D - k, { diner: 'tileD', cafe: 'woodL', bar: 'woodD', canteen: 'lino' }[kind], 'dining room'); P.mood();
  if (k) {
    const right = P.r() < 0.5, tw = 2.4 + 0.8 * P.r(), two = Wd > 8, m = right ? Wd - tw : tw, a0 = two && !right ? m : 0, a1 = two && right ? m : Wd; z.wallA(D - k, 0, Wd, two ? [a0 + (a1 - a0) * (right ? 0.55 + 0.2 * P.r() : 0.25 + 0.2 * P.r()), right ? m + tw / 2 : tw / 2] : [Wd / 2]); if (two) z.wallB(m, D - k, D);
    let k0 = a0, k1 = a1; if (a1 - a0 > 8.5) { const w = 2.8 + P.r(), c = right ? a0 + w : a1 - w; z.wallB(c, D - k, D, [D - k / 2]); store(z.sub(right ? a0 : c, D - k, right ? c : a1, D, 'conc', 'cold store'), 0.8); if (right) k0 = c; else k1 = c; }
    const q = z.sub(k0, D - k, k1, D, 'tile', 'kitchen'); q.try('fridge', 'B', [0.5]); q.row('stove', 'B', 1.1, 2.8, 0.02); q.row('counter', 'B', 2.9, q.w, 0.02); if (q.d > 3.4) q.put('island', q.w * (0.3 + 0.4 * P.r()), q.d * 0.42, 0); q.any('shelf'); if (two) wcs(z.sub(right ? m : 0, D - k, right ? Wd : m, D, 'tileB', 'toilet'));
  }
  const bs = du < Wd / 2 ? 'R' : 'L', bo = bs === 'R' ? 'L' : 'R', at = (s, o) => (s === 'L' ? o : Wd - o), bars = kind === 'bar' ? Math.max(1, Math.floor((f.d - 3) / 3.1)) : kind === 'canteen' ? 0 : 1;
  for (let i = 0; i < bars; i++) { const p = 3.6 + i * 3.05; if (f.against('bar', bs, p, { off: 0.9, pad: 0 })) for (let q = -1; q <= 1; q++) f.put('stool', at(bs, 2.0), p + q * 0.9, bs === 'R' ? 2 : 3, { pad: 0 }); } if (bars) f.row('shelf', bs, 2.6, 2.6 + bars * 3, 0.05);
  const spot = (u, v) => { const q = P.r(); if (q < 0.1) return; f.table('rtable', u + (P.r() - 0.5) * 0.5, v + (P.r() - 0.5) * 0.4, q < 0.5 ? F2 : F22); };
  if (kind === 'diner') { for (const s of Wd > 9 ? [bo, 'M'] : [bo]) for (let p = 1.6; p < f.d - 0.9; p += 1.85) f.put('booth', s === 'M' ? Wd / 2 : at(s, 0.75), p, 2, { pad: 0 }); for (let v = 3.3; v < f.d - 1.1; v += 2.6) if (Wd > 12) spot(at(bo, 3.6), v); }
  else if (kind === 'cafe') { for (let v = 3; v < f.d - 1; v += 2.6) for (let u = 1.4; u < Wd - 2.6; u += 2.7) { if (P.r() < 0.3) { f.put('armchair', u - 0.7, v, 2); f.put('coffee', u + 0.35, v, 2); f.put('armchair', u + 1.3, v, 3); } else spot(u, v); } f.any('sofa'); f.any('bookshelf'); f.any('piano'); }
  else if (kind === 'bar') { f.put('pool', at(bo, 2.3), f.d - 2.4, 0, { pad: 0.7 }) || f.put('pool', at(bo, 2.3), f.d - 2.4, 2, { pad: 0.7 }); f.row('arcade', bo, 3, Math.min(6, f.d - 2), 0.1); for (let p = f.d - 5; p > 3; p -= 1.85) f.put('booth', at(bo, 0.75), p, 2, { pad: 0 }); for (let v = 3.2; v < f.d - 3.6; v += 2.5) for (let u = 3.4; u < Wd - 3.2; u += 2.5) spot(u, v); }
  else { for (let u = 1.5; u < Wd - 1.2; u += 3) for (let v = 3.6; v < f.d - 1; v += 1.95) { const m = f.put('dtable', u, v, 2, { pad: 0 }); if (m) for (const s of [-1, 1]) for (const q of [-0.42, 0.42]) f.put('chair', u + s * 0.66, v + q, s < 0 ? 2 : 3, { under: m, pad: 0 }); } f.row('counter', 'B', 0.4, Wd - 0.4, 0.02, 0.8); f.row('dcooler', bs, 2.4, 6.4, 0.05); }
  f.corner('plant');
}
// a police station: front desk, squad room, cells, armoury
function station(P) {
  const { Wd, D, du } = P.F, z = new Zone(P, 0, 0, Wd, D), lob = Math.min(5, D * 0.3), s = du < Wd / 2 ? 1 : -1; P.room(0, 0, Wd, lob, 'linoG', 'front desk');
  z.put('nstation', du + s * 3.2, lob - 1.5, 0); waiting(s > 0 ? z.sub(0, 0.4, Math.max(0.5, du - 1.6), lob) : z.sub(Math.min(Wd - 0.5, du + 1.6), 0.4, Wd, lob)); z.wallA(lob, 0, Wd, [du]);
  const back = Math.min(4.2, (D - lob) * 0.42), v1 = D - back, sq = z.sub(0, lob, Wd, v1, 'carpetB', 'squad room'); P.keepClear(0.2, v1 - 1.1, Wd - 0.2, v1 - 0.1); const right = du < Wd / 2, wing = Wd > 15 ? 4.4 : 0, w0 = right ? Wd - wing : 0, w1 = right ? Wd : wing;
  if (wing) { // the rooms down the side: the captain, the lockers, a break room, briefings
    const m = Math.max(1, Math.round((v1 - lob) / 4.3)), h = (v1 - lob) / m; z.wallB(right ? w0 : w1, lob, v1, Array.from({ length: m }, (_, k) => lob + (k + 0.5) * h));
    for (let k = 0; k < m; k++) { if (k) z.wallA(lob + k * h, w0, w1); const q = z.sub(w0, lob + k * h, w1, lob + (k + 1) * h, ['carpetT', 'linoG', 'tileB', 'lino'][k % 4], ['captain', 'lockers', 'toilets', 'break room'][k % 4]); if (k % 4 === 0) privateOffice(q); else if (k % 4 === 1) { q.row('filing', 'F', 0.3, q.w - 0.3, 0.02); q.row('filing', 'B', 0.3, q.w - 0.3, 0.02); q.any('wchairs'); } else if (k % 4 === 2) wcs(q); else breakroom(q); }
  }
  desks(new Zone(P, (right ? 0 : wing) + 0.4, lob + 0.9, (right ? Wd - wing : Wd) - 0.4, v1 - 1.1)); if (!wing) sq.row('filing', 'L', 1.4, sq.d - 1.4, 0.05, 0.7);
  const n = Math.max(2, Math.round(Wd / 4)), w = Wd / n, gaps = []; for (let k = 0; k < n; k++) gaps.push((k + 0.5) * w); z.wallA(v1, 0, Wd, gaps);
  for (let k = 0; k < n; k++) { if (k) z.wallB(k * w, v1, D); const cell = k < n - 2, q = z.sub(k * w, v1, (k + 1) * w, D, cell ? 'conc' : 'lino', cell ? 'cell' : k === n - 1 ? 'armoury' : 'interview room'); if (cell) { q.try('cot', 'L', [q.d - 1.1, q.d / 2]); q.try('toilet', 'B', [q.w - 0.5, q.w / 2]); } else if (k === n - 1) { q.row('shelf', 'B', 0.1, q.w, 0.05); for (let p = 0.6; p < q.d - 0.6; p += 0.75) q.against('ammo', 'R', p, { pad: 0 }); q.any('medcab'); } else meeting(q); }
}
function warehouse(P) {
  const { Wd, D: D0, du } = P.F, z = new Zone(P, 0, 0, Wd, D0), back = D0 > 17 && Wd > 12 ? 4.4 : 0, D = D0 - back; P.room(0, 0, Wd, D, 'conc', 'warehouse');
  if (back) { // staff rooms across the back wall
    const n = Math.min(4, Math.max(2, Math.round(Wd / 7))), w = Math.min(7, Wd / n), k0 = P.r() < 0.5 ? 0 : Wd - n * w, o = (P.r() * 4) | 0; z.wallA(D, k0, k0 + n * w, Array.from({ length: n }, (_, k) => k0 + (k + 0.5) * w)); if (k0 > 1) z.wallB(k0, D, D0); else if (n * w < Wd - 1) z.wallB(n * w, D, D0);
    for (let k = 0; k < n; k++) { if (k) z.wallB(k0 + k * w, D, D0); const t = (k + o) % 4, q = z.sub(k0 + k * w, D, k0 + (k + 1) * w, D0, ['lino', 'tileB', 'conc', 'carpetG'][t], ['break room', 'toilets', 'tool store', 'dispatch office'][t]); [breakroom, wcs, store, privateOffice][t](q); }
  }
  if (Wd > 12 && D > 12) { // a site office and a toilet boxed off in a front corner
    const left = du > Wd / 2, a0 = left ? 0 : Wd - 4.6, a1 = left ? 4.6 : Wd; z.wallA(4, a0, a1); z.wallB(left ? a1 : a0, 0, 4, [2]);
    privateOffice(z.sub(a0, 0, a1, 4, 'lino', 'site office'));
  }
  const kind = P.pick(['racks', 'cross', 'blocks', 'works', 'racks']), gap = 1.5 + 0.9 * P.r(), brk = 4 + ((P.r() * 4) | 0), lane = du;
  if (kind === 'racks' || kind === 'works') { // racking running away from the door, with fork-lift lanes between
    const from = kind === 'works' ? D * 0.48 : 6.2; for (let u = 2.4; u < Wd - 1.6; u += 2.8 + gap) { if (Math.abs(u - lane) < 1.7) continue; for (let v = from; v < D - 1.6; v += 2.85) if (Math.floor((v - from) / 2.85) % brk !== brk - 1) P.put('rack', u, v, 2, { pad: 0.02 }); }
    if (kind === 'works') for (let v = 6; v < from - 1.4; v += 3.4) for (let u = 2.4; u < Wd - 2; u += 3.6) { const q = P.r(); if (q < 0.4) { P.put('dtable', u, v, 0, { pad: 0.4 }); P.put('stool', u, v + 0.8, 0, { pad: 0 }); } else if (q < 0.6) P.put('crate', u, v, 0, { pad: 0.6 }); else if (q < 0.75) P.put('shelf', u, v, 0, { pad: 0.6 }); }
  } else if (kind === 'cross') { for (let v = 6.4; v < D - 1.6; v += 2.8 + gap) for (let u = 2.2; u < Wd - 1.6; u += 2.85) if (Math.abs(u - lane) > 2.2 && Math.floor(u / 2.85) % brk !== brk - 1) P.put('rack', u, v, 0, { pad: 0.02 }); }
  else for (let v = 6.6; v < D - 2.4; v += 6.2) for (let u = 3; u < Wd - 2.6; u += 6.4) { if (Math.abs(u - lane) < 2.4) continue; const t = P.r() < 0.65 ? 'pallet' : 'crate', n = 2 + ((P.r() * 2) | 0), st = Math.max(FT[t].w, FT[t].d) + 0.08; for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) if (P.r() > 0.14) P.put(t, u + (i - (n - 1) / 2) * st, v + (k - (n - 1) / 2) * st, 0, { pad: 0.02 }); } // goods stacked in blocks on the open floor
  if (kind !== 'racks') { for (const s of ['L', 'R']) if (P.r() < 0.6) z.row('shelf', s, 6.4, D - 1.6, 0.05, 0.8); }
  for (let k = 0; k < Math.min(22, Math.floor(Wd * D / 110)); k++) P.put(P.r() < 0.6 ? 'pallet' : 'crate', 1 + P.r() * (Wd - 2), 2.6 + P.r() * (D - 3.6), P.r() < 0.5 ? 0 : 2, { pad: 0.75 });
  P.put('forklift', du + (du < Wd / 2 ? 2.6 : -2.6), 4.2, 0);
}
function church(P) {
  const { Wd, D } = P.F, m = Wd / 2, z = new Zone(P, 0, 0, Wd, D), v1 = D - Math.min(4.5, D * 0.3); z.sub(0, 0, Wd, v1, 'wood', 'nave'); z.sub(0, v1, Wd, D, 'stone', 'altar');
  if (Wd > 11 && D - v1 > 2.8) for (const q of [0, 1]) { const w = Math.min(4, (Wd - 5) / 2), a0 = q ? Wd - w : 0, a1 = q ? Wd : w; z.wallB(q ? a0 : a1, v1, D, [(v1 + D) / 2]); z.wallA(v1, a0, a1); (q ? privateOffice : store)(z.sub(a0, v1, a1, D, q ? 'carpetR' : 'woodD', q ? 'office' : 'vestry')); }
  z.put('altar', m, D - 1.5, 0); P.room(m - 0.9, 1, m + 0.9, v1, 'carpetR', 'aisle'); P.keepClear(m - 0.8, 0, m + 0.8, v1 + 1);
  const w = m - 1.1, n = Math.max(1, Math.floor(w / 3.1)); for (let v = 3.0; v < v1 - 0.6; v += 1.25) for (let k = 0; k < n; k++) for (const s of [-1, 1]) z.put('pew', m + s * (1.1 + 1.55 + k * 3.1), v, 1, { pad: 0 });
  z.put('plant', m - 1.9, D - 1.2, 0); z.put('plant', m + 1.9, D - 1.2, 0); z.try('bookshelf', 'L', [D - 1]); z.corner('lamp');
}
function clinic(P) {
  const { Wd, D, du } = P.F, z = new Zone(P, 0, 0, Wd, D), f = Math.min(4.6, D * 0.4), s = du < Wd / 2 ? 1 : -1;
  if (D < 9 || Wd < 7) { P.room(0, 0, Wd, D, 'lino', 'clinic'); z.put('nstation', du + s * 3.2, 1.8, 1); ward(z.sub(0, Math.min(3.6, D * 0.45), Wd, D)); return; }
  P.room(0, 0, Wd, f, 'lino', 'waiting room'); z.put('nstation', du + s * 3.4, 2.2, 0); waiting(s > 0 ? z.sub(0, 0, Math.max(0.5, du - 1.5), f) : z.sub(Math.min(Wd - 0.5, du + 1.5), 0, Wd, f));
  const cw = 2 + 0.5 * P.r(), rest = new Zone(P, 0, f, Wd, D);
  if (rest.d > 9 && Wd > 10) { // a corridor back from the waiting room with treatment rooms either side
    const c = Wd * (0.42 + 0.16 * P.r()); rest.wallA(0, 0, Wd, [c]); rest.sub(c - cw / 2, 0, c + cw / 2, rest.d, 'lino', 'corridor'); P.keepClear(c - cw / 2 + 0.2, f, c + cw / 2 - 0.2, D - 0.3);
    const n = Math.max(1, Math.round(rest.d / 4.2)), h = rest.d / n, gaps = []; for (let k = 0; k < n; k++) gaps.push((k + 0.5) * h);
    for (const q of [[0, c - cw / 2], [c + cw / 2, Wd]]) { rest.wallB(q[0] ? q[0] : q[1], 0, rest.d, gaps); for (let k = 0; k < n; k++) { if (k) rest.wallA(k * h, q[0], q[1]); const r = rest.sub(q[0], k * h, q[1], (k + 1) * h, 'tileM', k === n - 1 && !q[0] ? 'toilets' : 'treatment room'); if (k === n - 1 && !q[0]) wcs(r); else if (r.w > 6) ward(r); else exam(r); } }
  } else slice(rest, 4.4, (q, a0, a1, k, n) => { const r = q.sub(a0, 0, a1, q.d, 'tileM', 'treatment room'); if (k === n - 1 && n > 2) wcs(r); else exam(r); });
}
function hospital(P) {
  const { Wd, D, du } = P.F; if (Wd < 26 || D < 22) return clinic(P);
  const z = new Zone(P, 0, 0, Wd, D), lob = 8.5; P.room(0, 0, Wd, lob, 'lino', 'reception');
  z.put('nstation', du - 1.7, 6.2, 0); z.put('nstation', du + 1.7, 6.2, 0);
  waiting(z.sub(Math.max(8, du - 15), 0.4, du - 3, 6)); waiting(z.sub(du + 3, 0.4, Math.min(Wd - 8, du + 15), 6)); z.corner('plant');
  // the emergency room opens straight off reception on both sides
  for (const [a0, a1] of [[0, Math.max(0, du - 16)], [Math.min(Wd, du + 16), Wd]]) if (a1 - a0 > 6) { z.wallB(a0 ? a0 : a1, 0, lob, [lob / 2], 2.4); const e = z.sub(a0, 0, a1, lob, 'tileM', 'emergency room'); for (let p = 1.4; p < e.w - 1; p += 2.7) { const bd = e.against('hbed', 'F', p, { pad: 0 }); if (bd) { bd.tag = 'bay'; e.put('monitor', p + 0.85, 0.42, 1, { pad: 0 }); e.put('curtain', p + 1.35, 1.25, 2, { pad: 0 }); } const b2 = e.against('hbed', 'B', p, { pad: 0 }); if (b2) { b2.tag = 'bay'; e.put('iv', p + 0.8, e.d - 0.42, 0, { pad: 0 }); } } }
  // rows of wards and rooms beyond, the lines of corridors between them
  let i = 0;
  corridors(P, 8.2, 3, 'lino', (q) => slice(q, 8.8, (y, a0, a1) => {
    const k = (i++ * 3 + ((P.r() * 3) | 0)) % 7, r = y.sub(a0, 0, a1, y.d, k === 3 ? 'tileB' : k === 5 ? 'lino' : 'tileM', ['ward', 'ward', 'treatment room', 'toilets', 'ward', 'store room', 'ward'][k]);
    if (k === 3) wcs(r); else if (k === 5) { store(r); r.try('medcab', 'R', [1, 2.2, 3.4]); } else if (k === 2) { exam(r); r.try('gurney', 'R', [r.d / 2]); } else ward(r);
  }), lob);
}
// the stadium's pitch, laid out as a camp: tents in streets, beds in the open between them, food, water and a medical tent
function camp(P) {
  const { Wd, D, du } = P.F; if (!P.b.camp) return; P.keepClear(du - 3.2, -1, du + 3.2, D - 2.5); P.keepClear(du - 4, D - 5, du + 4, D);
  const st = (u, v) => { const [x, z] = P.F.toW(u, v); return [x, z]; };
  for (const q of [-1, 1]) { // each half
    const U = (a) => du + q * a;
    P.put('servingline', U(6.6), 4.4, 0); P.put('servingline', U(10.8), 4.4, 0); P.put('watertank', U(15.2), 4.2, 2); P.put('dcooler', U(19), 3.4, 1);
    for (const a of [6.4, 9.6, 12.8]) for (const v of [8.2, 10.6]) { const m = P.put('ctable', U(a), v, 0); if (m) for (const c of [-1.1, 0, 1.1]) { P.put('chair', U(a) + c, v - 0.85, 1, { under: m, pad: 0 }); P.put('chair', U(a) + c, v + 0.85, 0, { under: m, pad: 0 }); } }
    for (let k = 0; k < 7; k++) P.put('toiletbox', U(47 - k * 1.45), 1.5, 1); P.put('genset', U(33.5), 2.4, 2);
    for (const [a, v] of [[4.8, D - 7], [28, 7.5], [50.6, D - 3], [28, D - 3]]) P.put('floodlight', U(a), v, 0);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) { // tent streets
      const u = U(20.5 + c * 5.7), v = 11.2 + r * 8.1; if (v > D - 4) continue; const med = q > 0 && c === 0 && r < 2, open = !med && P.r() < 0.4;
      if (!open) { const t = P.put(med ? 'medtent' : 'armytent', u, v, 0, { pad: 0.02 }); if (!t) continue; for (const s of [-1.55, 1.55]) for (const w of [-1.9, 0.5]) P.put(med ? 'gurney' : 'cot', u + s, v + w, 0, { under: t, pad: 0, tag: med ? 'med' : null }); if (med) P.put('medcab', u, v + 2.2, 0, { under: t, pad: 0 }); continue; }
      for (const s of [-1.9, -0.65, 0.65, 1.9]) for (const w of [-1.7, 1.2]) if (P.r() < 0.86) P.put(P.r() < 0.7 ? 'cot' : 'sbag', u + s, v + w, 0, { pad: 0.05 });
      if (P.r() < 0.5) P.put(P.pick(['crate', 'jugs', 'cans']), u + 2.4, v + 3, 0);
    }
    for (let k = 0; k < 6; k++) P.put(P.r() < 0.5 ? 'crate' : 'cans', U(22 + k * 1.5), D - 1.2, 0);
    for (let c = 0; c < 5; c++) for (let r = 0; r < 3; r++) if (P.r() < 0.7) P.put(P.r() < 0.75 ? 'cot' : 'chair', U(6.5 + c * 2.4), 15 + r * 4 + P.r(), P.r() < 0.5 ? 0 : 2);
  }
  for (let k = 0; k < 3; k++) for (const q of [-1, 1]) { const [x, z] = st(du + q * (1.9 + 1.25 + k * 2.5 - (k ? 0 : 0)), -0.55); if (k < 1) P.items.push({ pl: P.plan, t: 'crowdfence', x, z, yaw: P.F.yawU, hx: 1.25, hz: 0.1, st: 'p', mov: false, home: { x, z, yaw: 0 } }); }
  // along the way in: blast walls, a line for people to keep to, somebody's table
  const away = (t, u, v, yaw) => { const [x, z] = st(u, v); P.items.push({ pl: P.plan, t, x, z, yaw, hx: 0.05, hz: 0.05, st: 'p', mov: false, tag: 'bay', home: { x, z, yaw } }); };
  for (const q of [-1, 1]) { for (let k = 0; k < 4; k++) away('blastwall', du + q * 3.95, -14.6 - k * 1.52, P.F.yawU + Math.PI / 2); for (let k = 0; k < 3; k++) away('crowdfence', du + q * 1.7, -3.4 - k * 2.55, P.F.yawU + Math.PI / 2); }
  away('desk', du - 3.3, -5, P.F.yawU + Math.PI / 2); away('firstaid', du - 3.5, -7, P.F.yawU + Math.PI / 2); away('floodlight', du + 3.4, -8, 0);
  const a = st(du, D - 3.4), b = st(du, D - 2.6), c = st(du, D + 10.5); P.stairs = { fx: a[0], fz: a[1], x0: b[0], z0: b[1], x1: c[0], z1: c[1], h: 6.2 };
}
function hall(P) { const { Wd, D } = P.F; P.room(0, 0, Wd, D, 'lino', 'shelter'); for (let v = 3.5; v < D - 1.5; v += 2.5) for (let u = 1; u < Wd - 1; u += 1.25) P.put('cot', u, v, 0, { pad: 0.1 }); }

// a stronghold keeps its rooms; the lighter clutter goes and supplies, bedding, ammunition and a radio come in
function stronghold(P) {
  const { Wd, D } = P.F, drop = (it) => { const k = P.solid.indexOf(it.rc); if (k >= 0) P.solid.splice(k, 1); };
  P.items = P.items.filter((it) => { const go = ['plant', 'coffee', 'stool', 'cooler', 'bin', 'lamp', 'rtable', 'chair', 'nightst', 'cubicle'].includes(it.t) && P.r() < 0.75; if (go) drop(it); return !go; });
  const rooms = P.rooms.filter((q) => q.name !== 'corridor' && q.name !== 'aisle' && q.name !== 'hallway' && (q.u1 - q.u0) * (q.v1 - q.v0) > 6).map((q) => new Zone(P, Math.max(0, q.u0), Math.max(0, q.v0), Math.min(Wd, q.u1), Math.min(D, q.v1)));
  rooms.sort((a, b) => b.v0 - a.v0 || a.u0 - b.u0); // the safest rooms are furthest from the door
  let sup = 0, am = 0, bed = 0, radio = false, aid = false;
  for (const z of rooms) {
    if (!radio) radio = !!(z.try('radio', 'B', [z.w / 2, 1, z.w - 1], { tag: 'radio' }) || z.try('radio', 'L', [z.d / 2, 1], { tag: 'radio' }) || z.try('radio', 'R', [z.d / 2, 1], { tag: 'radio' }));
    if (!aid) aid = !!(z.try('firstaid', 'R', [z.d / 2, 1], { tag: 'aid' }) || z.try('firstaid', 'L', [z.d / 2, 1], { tag: 'aid' }));
    for (const s of ['B', 'L', 'R', 'F']) for (let p = 0.6; p < (s === 'B' || s === 'F' ? z.w : z.d) - 0.5 && sup < 22; p += 1.05) if (z.against(P.r() < 0.6 ? 'cans' : 'jugs', s, p, { tag: 'sup', pad: 0 })) sup++;
    for (let p = 0.5; p < z.d && am < 7; p += 0.7) if (z.against('ammo', 'R', p, { tag: 'ammo', pad: 0 })) am++;
    for (let a = 0.7; a < z.w - 0.4; a += 1.2) for (let b = 1.2; b < z.d - 1 && bed < 26; b += 2.4) if (P.r() < 0.55 && z.put(P.r() < 0.65 ? 'cot' : 'sbag', a, b, 0, { tag: 'cot', pad: 0.15 })) bed++;
  }
}

export const MAKE = { station, apartment, house: (P) => home(new Zone(P, 0, 0, P.F.Wd, P.F.D), P.F.du), office, shop, restaurant, warehouse, church, hospital, clinic, hall, camp };
// how many storeys people use, and the stairs up to the rest of them
export const storeys = (b, use) => (use === 'camp' ? 9 : ['warehouse', 'church', 'hall'].includes(use) ? 1 : use === 'house' ? (b.h > 5.4 ? 2 : 1) : Math.max(1, Math.round(b.h / 3.6)));
const RANK = { 'stair hall': 0, lobby: 1, reception: 1, 'front desk': 1, 'waiting room': 1, clinic: 1, hallway: 2, 'living room': 3, office: 3, 'squad room': 3, 'stock room': 4, 'shop floor': 5, 'dining room': 5, 'open office': 5, kitchen: 7, 'store room': 7 };
// can every spot that could be walked to before still be walked to with something new put down?
const FC = 0.4;
function walkable(P, solid, extra) {
  const { Wd, D, du } = P.F, nx = Math.max(2, Math.ceil(Wd / FC)), nz = Math.max(2, Math.ceil(D / FC)), g = new Uint8Array(nx * nz), pad = 0.24;
  const mark = (s, p) => { for (let j = Math.max(0, Math.floor((s[1] - p) / FC)); j <= Math.min(nz - 1, Math.floor((s[3] + p) / FC)); j++) for (let i = Math.max(0, Math.floor((s[0] - p) / FC)); i <= Math.min(nx - 1, Math.floor((s[2] + p) / FC)); i++) g[j * nx + i] = 1; };
  for (const s of solid) mark(s, pad); let under = 0; const before = extra ? g.slice() : null; if (extra) { mark(extra, 0.12); }
  const seen = new Uint8Array(nx * nz), Q = []; for (let j = 1; j < 6 && !Q.length; j++) { const q = j * nx + Math.max(0, Math.min(nx - 1, Math.floor(du / FC))); if (!g[q]) { seen[q] = 1; Q.push(q); } }
  let n = Q.length; while (Q.length) { const c = Q.pop(), i = c % nx, j = (c / nx) | 0; for (const [a, e] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { const q = e * nx + a; if (a < 0 || e < 0 || a >= nx || e >= nz || seen[q] || g[q]) continue; seen[q] = 1; n++; Q.push(q); } }
  if (before) for (let q = 0; q < g.length; q++) if (g[q] && !before[q]) under++;
  return { n, under, seen, nx };
}
function addStairs(P) {
  const f = FT.stairs, S = P.solid, { Wd, D, du } = P.F, foot = 1.15;
  const rooms = P.rooms.filter((q) => q.name !== 'corridor' && q.name !== 'aisle').map((q) => ({ q, r: (RANK[q.name] ?? 8) * 100 + Math.hypot((q.u0 + q.u1) / 2 - du, (q.v0 + q.v1) / 2) })).sort((a, b) => a.r - b.r).map((x) => x.q);
  const pieces = new Map(); for (const it of P.items) if (it.rc) pieces.set(it.rc, it);
  let tries = 0; const W0 = walkable(P, S, null).n;
  for (const clear of [false, true]) for (const q of rooms) {
    const u0 = Math.max(0, q.u0), u1 = Math.min(Wd, q.u1), v0 = Math.max(0, q.v0), v1 = Math.min(D, q.v1), L = [];
    const add = (cu, cv, k) => L.push([cu, cv, k]), g = f.w / 2 + 0.1, h = f.d / 2 + 0.1;
    for (let v = v0 + h; v <= v1 - h + 1e-6; v += 0.35) for (const k of [0, 1]) { add(u0 + g, v, k); add(u1 - g, v, k); } // running along a side wall
    for (let u = u0 + h; u <= u1 - h + 1e-6; u += 0.35) for (const k of [2, 3]) { add(u, v0 + g, k); add(u, v1 - g, k); } // or along the front or back one
    L.sort((a, b) => Math.hypot(a[0] - du, a[1]) - Math.hypot(b[0] - du, b[1]));
    for (const [cu, cv, k] of L) {
      const hu = (k >= 2 ? f.d : f.w) / 2, hv = (k >= 2 ? f.w : f.d) / 2, dv = k === 0 ? -1 : k === 1 ? 1 : 0, dd = k === 2 ? 1 : k === 3 ? -1 : 0;
      const R = [cu - hu, cv - hv, cu + hu, cv + hv], fu = cu + dd * (hu + foot / 2), fv = cv + dv * (hv + foot / 2), T = [fu - (dd ? foot / 2 : 0.6), fv - (dv ? foot / 2 : 0.6), fu + (dd ? foot / 2 : 0.6), fv + (dv ? foot / 2 : 0.6)];
      if (T[0] < u0 - 0.05 || T[1] < v0 - 0.05 || T[2] > u1 + 0.05 || T[3] > v1 + 0.05 || P.hits(P.keep, ...R)) continue;
      const inWay = S.filter((s) => (R[0] < s[2] && R[2] > s[0] && R[1] < s[3] && R[3] > s[1]) || (T[0] < s[2] && T[2] > s[0] && T[1] < s[3] && T[3] > s[1]));
      if (inWay.length && (!clear || inWay.some((s) => !pieces.has(s)))) continue;
      if (tries++ > (P.F.Wd * P.F.D > 3000 ? 400 : 60)) return;
      const rest = inWay.length ? S.filter((s) => !inWay.includes(s)) : S, now = walkable(P, rest, R), fc = Math.floor(fv / FC) * now.nx + Math.floor(fu / FC);
      if (!now.seen[fc] || now.n + now.under < W0 - 2) continue; // it would shut something off, or can't be reached itself
      const go = new Set(inWay.map((s) => pieces.get(s))); if (go.size) { P.items = P.items.filter((it) => !go.has(it)); P.solid = S.filter((s) => !inWay.includes(s)); }
      const it = P.put('stairs', cu, cv, k, { pad: 0 }); if (!it) continue;
      P.keepClear(...T); const at = (n) => P.F.toW(cu + dd * n, cv + dv * n), a = at(f.d / 2 + 0.6), b = at(f.d / 2 - 0.05), c = at(-f.d / 2 + 0.2);
      P.stairs = { fx: a[0], fz: a[1], x0: b[0], z0: b[1], x1: c[0], z1: c[1], h: 2.6 }; return;
    }
  }
}
export function drawUp(b, use) {
  const P = new Plan(b); (MAKE[use] || office)(P);
  if (storeys(b, use) > 1 && use !== 'camp') addStairs(P);
  if (b.strong) stronghold(P);
  return P;
}
