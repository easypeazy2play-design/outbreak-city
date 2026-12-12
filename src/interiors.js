// Interiors: what each building is used for and the furniture inside it, laid out room by room.
// Layouts are generated lazily (only when someone looks inside or needs the furniture), from the building's seed.
// Each piece is a real object: people pick it up, drag it to a door or window, and the room empties.
import * as THREE from 'three';
import { W } from './state.js';
import { C } from './city.js';
import { FT, TYPES, furnGeo } from './furniture.js';

const hash = (a) => { a = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b); a ^= a >>> 13; a = Math.imul(a, 0xc2b2ae35); a ^= a >>> 16; return (a >>> 0) / 4294967296; };

// ---------- what the building is ----------
export function useOf(b) {
  if (b.use) return b.use;
  const S = C.special, kind = (C.lots[b.lot] || {}).kind, r = hash(b.id * 31 + 7);
  const w = b.x1 - b.x0, d = b.z1 - b.z0, area = w * d;
  let u;
  if (b === S.hospitalB) u = 'hospital';
  else if (b === S.hqB) u = 'office';
  else if (b.shelter) u = 'hall';
  else if (kind === 'tower') u = r < 0.8 ? 'office' : 'apartment';
  else if (kind === 'midrise') u = r < 0.5 ? 'apartment' : r < 0.75 ? 'office' : r < 0.88 ? 'shop' : r < 0.95 ? 'restaurant' : 'clinic';
  else if (kind === 'lowrise') u = r < 0.3 ? 'shop' : r < 0.5 ? 'restaurant' : r < 0.75 ? 'apartment' : r < 0.85 ? 'office' : r < 0.93 ? 'church' : 'clinic';
  else if (kind === 'houses') u = b.style === 4 ? 'house' : 'apartment';
  else if (kind === 'warehouse') u = r < 0.85 ? 'warehouse' : 'shop';
  else u = 'office';
  if (u === 'church' && area > 1600) u = 'shop';
  b.use = u;
  return u;
}
export const USE_NAME = { apartment: 'apartments', house: 'house', office: 'offices', shop: 'store', restaurant: 'restaurant', warehouse: 'warehouse', church: 'church', hospital: 'hospital', clinic: 'clinic', hall: 'shelter' };

// ---------- layout in the building's own frame ----------
// u runs along the wall with the door (0..Wd), v runs inward from that wall (0..D).
function frame(b) {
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
  // local directions to world yaw: +v (inward) and +u
  const [ax, az] = toW(0, 0), [vx, vz] = toW(0, 1), [ux, uz] = toW(1, 0);
  const yawIn = Math.atan2(vx - ax, vz - az), yawU = Math.atan2(ux - ax, uz - az);
  const [dwx, dwz] = [d.wx, d.wz];
  // door position along u
  let du = 0, best = 1e9;
  for (let u = 0; u <= Wd; u += 0.25) { const [x, z] = toW(u, 0); const q = (x - dwx) ** 2 + (z - dwz) ** 2; if (q < best) { best = q; du = u; } }
  return { Wd, D, toW, yawIn, yawU, du };
}

const CELL = 0.5;
class Plan {
  constructor(b) {
    this.b = b; this.F = frame(b); this.items = []; this.walls = [];
    this.nu = Math.max(1, Math.ceil(this.F.Wd / CELL)); this.nv = Math.max(1, Math.ceil(this.F.D / CELL));
    this.occ = new Uint8Array(this.nu * this.nv);
    this.seed = b.id * 977 + 13; this.k = 0;
    // keep a clear walkway in from the door
    this.block(this.F.du - 1.3, 0, this.F.du + 1.3, Math.min(this.F.D, 3.2));
  }
  r() { return hash(this.seed + this.k++); }
  block(u0, v0, u1, v1) {
    const a0 = Math.max(0, Math.floor(u0 / CELL)), a1 = Math.min(this.nu - 1, Math.ceil(u1 / CELL) - 1);
    const b0 = Math.max(0, Math.floor(v0 / CELL)), b1 = Math.min(this.nv - 1, Math.ceil(v1 / CELL) - 1);
    for (let i = a0; i <= a1; i++) for (let j = b0; j <= b1; j++) this.occ[j * this.nu + i] = 1;
  }
  free(u0, v0, u1, v1) {
    if (u0 < 0 || v0 < 0 || u1 > this.F.Wd || v1 > this.F.D) return false;
    const a0 = Math.floor(u0 / CELL), a1 = Math.ceil(u1 / CELL) - 1, b0 = Math.floor(v0 / CELL), b1 = Math.ceil(v1 / CELL) - 1;
    for (let i = a0; i <= a1; i++) for (let j = b0; j <= b1; j++) if (this.occ[j * this.nu + i]) return false;
    return true;
  }
  // facing: 0 = toward the door wall (-v), 1 = away (+v), 2 = +u, 3 = -u.  cu/cv = centre
  put(t, cu, cv, facing = 0, opts = {}) {
    const f = FT[t]; if (!f) return null;
    const rot = facing >= 2; // w runs along v when rotated
    const hu = (rot ? f.d : f.w) / 2, hv = (rot ? f.w : f.d) / 2;
    const pad = opts.pad ?? 0.05;
    if (!opts.force && !this.free(cu - hu - pad, cv - hv - pad, cu + hu + pad, cv + hv + pad)) return null;
    if (t !== 'rug') this.block(cu - hu, cv - hv, cu + hu, cv + hv);
    const [x, z] = this.F.toW(cu, cv);
    const yaw = (facing === 0 ? this.F.yawIn + Math.PI : facing === 1 ? this.F.yawIn : facing === 2 ? this.F.yawU : this.F.yawU + Math.PI) + (opts.jit || 0);
    const it = { t, x, z, yaw, hx: 0, hz: 0, st: 'p', mov: f.mass < 9, home: null, tint: opts.tint || null, tag: opts.tag || null };
    // world-space half extents (yaws are multiples of 90 degrees)
    const sy = Math.abs(Math.sin(yaw)) > 0.5;
    it.hx = sy ? f.d / 2 : f.w / 2; it.hz = sy ? f.w / 2 : f.d / 2;
    it.home = { x, z, yaw };
    this.items.push(it);
    return it;
  }
  wall(u0, v0, u1, v1, h = 2.4) { // thin partition in local coords
    const [x0, z0] = this.F.toW(u0, v0), [x1, z1] = this.F.toW(u1, v1);
    this.walls.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), h });
    this.block(Math.min(u0, u1) - 0.1, Math.min(v0, v1) - 0.1, Math.max(u0, u1) + 0.1, Math.max(v0, v1) + 0.1);
  }
  // fill a strip along a wall with pieces
  along(t, side, from, to, facing, gap = 0.2, chance = 1) {
    const f = FT[t], len = facing >= 2 ? f.w : f.w;
    for (let p = from + len / 2; p + len / 2 <= to; p += len + gap) {
      if (this.r() > chance) continue;
      const depth = (facing >= 2 ? f.w : f.d) / 2 + 0.05;
      if (side === 'back') this.put(t, p, this.F.D - f.d / 2 - 0.05, 0);
      else if (side === 'left') this.put(t, f.d / 2 + 0.05, p, 2);
      else if (side === 'right') this.put(t, this.F.Wd - f.d / 2 - 0.05, p, 3);
      else if (side === 'front') this.put(t, p, f.d / 2 + 0.05, 1);
    }
  }
}

// ---------- the room plans ----------
function apartmentUnit(P, u0, u1) {
  const D = P.F.D, w = u1 - u0, mid = (u0 + u1) / 2;
  // living room toward the street, kitchen in the middle, bedroom at the back
  const lv = Math.min(D * 0.42, 6.5), kv = Math.min(D * 0.72, lv + 4.5);
  P.put('rug', mid, lv * 0.55, 0, { force: true });
  P.put('sofa', mid, lv * 0.55 + 1.0, 0);
  P.put('coffee', mid, lv * 0.55, 0);
  P.put('tv', mid, Math.max(1.4, lv * 0.55 - 1.4), 1);
  if (P.r() < 0.7) P.put('armchair', mid + 1.7, lv * 0.55, 3);
  if (P.r() < 0.6) P.put('plant', u0 + 0.5, 0.6, 0);
  if (P.r() < 0.6) P.put('bookshelf', u0 + 0.25, lv * 0.5, 2);
  // kitchen
  P.put('counter', u0 + 1.35, lv + 1.0, 2);
  P.put('fridge', u0 + 0.45, lv + 2.9, 2);
  P.put('stove', u0 + 0.4, lv + 3.6, 2);
  if (P.put('dtable', mid + 0.6, (lv + kv) / 2, 0)) for (const [du, dv, f] of [[-0.45, -0.72, 1], [0.45, -0.72, 1], [-0.45, 0.72, 0], [0.45, 0.72, 0]]) P.put('chair', mid + 0.6 + du, (lv + kv) / 2 + dv, f, { force: true });
  // bedroom
  if (D - kv > 2.6) {
    P.wall(u0 + 0.3, kv + 0.2, u1 - 1.4, kv + 0.2);
    P.put(w > 5 ? 'bed' : 'bedS', mid, D - 1.15, 0);
    P.put(P.r() < 0.5 ? 'wardrobe' : 'dresser', u0 + 0.6, D - 1.2, 2);
    if (P.r() < 0.5) P.put('dresser', u1 - 0.6, D - 1.4, 3);
  }
}
function layApartment(P) {
  const Wd = P.F.Wd, n = Math.max(1, Math.round(Wd / 8.5)), uw = Wd / n;
  for (let k = 0; k < n; k++) {
    const u0 = k * uw, u1 = (k + 1) * uw;
    if (k > 0) P.wall(u0, 3.4, u0, P.F.D);
    apartmentUnit(P, u0 + 0.2, u1 - 0.2);
  }
}
function layOffice(P) {
  const { Wd, D } = P.F;
  // conference room in a back corner
  if (Wd > 14 && D > 12) {
    P.wall(Wd - 8, D - 6, Wd - 8, D); P.wall(Wd - 8, D - 6, Wd - 1.5, D - 6);
    P.put('ctable', Wd - 4, D - 3, 2);
    for (let k = 0; k < 3; k++) { P.put('ochair', Wd - 5.2 + k * 1.1 * 0 + 0, D - 4.4 + k * 1.1, 2, { pad: 0 }); P.put('ochair', Wd - 2.8, D - 4.4 + k * 1.1, 3, { pad: 0 }); }
  }
  // desk pods
  for (let v = 4.0; v < D - 2.5; v += 4.2) for (let u = 2.2; u < Wd - 2.2; u += 4.2) {
    if (P.r() < 0.12) continue;
    if (!P.free(u - 1.6, v - 1.4, u + 1.6, v + 1.4)) continue;
    for (const [du, dv, f] of [[-0.76, -0.38, 0], [0.76, -0.38, 0], [-0.76, 0.38, 1], [0.76, 0.38, 1]]) {
      P.put('desk', u + du, v + dv, f, { force: true });
      P.put('ochair', u + du, v + dv + (f === 0 ? -0.75 : 0.75), f, { force: true });
    }
    P.put('cubicle', u, v, 0, { pad: 0, force: true });
  }
  P.along('filing', 'left', 3.5, D - 1, 2, 0.3, 0.55);
  P.along('filing', 'right', 3.5, D - 7, 3, 0.3, 0.4);
  P.put('copier', 1.2, 2.2, 2); P.put('cooler', Wd - 0.5, 1.5, 3); P.put('plant', 0.5, 0.6, 0); P.put('plant', Wd - 0.5, 0.6, 0);
}
function layShop(P) {
  const { Wd, D } = P.F;
  const stock = D > 12 ? 4 : 0;
  P.put('checkout', P.F.du + 2.6, 2.2, 1); if (Wd > 12) P.put('checkout', P.F.du - 2.6, 2.2, 1);
  for (let v = 4.2; v < D - stock - 1.5; v += 2.4) for (let u = 2.2; u + 1.8 < Wd - 1; u += 4.4) P.put('aisle', u + 1.8, v, 0, { pad: 0 });
  P.along('dcooler', 'back', 0.6, Wd - 0.6, 0, 0.1, 0.85);
  if (stock) {
    P.wall(0, D - stock, Wd - 2, D - stock);
    for (let u = 0.8; u < Wd - 2; u += 1.2) if (P.r() < 0.55) P.put(P.r() < 0.5 ? 'crate' : 'pallet', u, D - stock + 1.0 + P.r() * 2, 0);
  }
  P.put('plant', 0.5, 0.5, 0);
}
function layRestaurant(P) {
  const { Wd, D } = P.F, kitchen = Math.min(5, D * 0.3);
  P.along('booth', 'left', 1.5, D - kitchen - 1, 2, 0.15, 0.9);
  P.put('bar', Wd - 0.6, Math.min(D - kitchen - 2, 4.5), 3);
  for (let k = 0; k < 4; k++) P.put('stool', Wd - 1.4, Math.min(D - kitchen - 2, 4.5) - 1.2 + k * 0.8, 2, { pad: 0 });
  for (let v = 3.2; v < D - kitchen - 1.2; v += 2.4) for (let u = 3.4; u < Wd - 3; u += 2.4) {
    if (!P.free(u - 1.0, v - 1.0, u + 1.0, v + 1.0) || !P.put('rtable', u, v, 0)) continue;
    P.put('chair', u, v - 0.62, 1, { force: true }); P.put('chair', u, v + 0.62, 0, { force: true });
    if (P.r() < 0.5) { P.put('chair', u - 0.62, v, 2, { force: true }); P.put('chair', u + 0.62, v, 3, { force: true }); }
  }
  P.wall(0, D - kitchen, Wd - 1.6, D - kitchen);
  P.along('counter', 'back', 0.5, Wd - 3.5, 0, 0.1);
  P.put('stove', 1.0, D - kitchen + 1.2, 1); P.put('stove', 1.9, D - kitchen + 1.2, 1); P.put('fridge', Wd - 1.5, D - 0.5, 0);
  P.put('counter', Wd / 2, D - kitchen + 2.2, 0);
}
function layWarehouse(P) {
  const { Wd, D } = P.F;
  for (let u = 2.5; u < Wd - 2; u += 4.4) for (let v = 4.5; v < D - 2; v += 3.2) P.put('rack', u, v, 2, { pad: 0.1 });
  for (let k = 0; k < Math.floor(Wd * D / 120); k++) P.put(P.r() < 0.5 ? 'pallet' : 'crate', 1 + P.r() * (Wd - 2), 3 + P.r() * (D - 4), P.r() < 0.5 ? 0 : 2);
  P.put('forklift', P.F.du + 4, 4.2, 0);
}
function layChurch(P) {
  const { Wd, D } = P.F;
  P.put('altar', Wd / 2, D - 1.6, 0);
  for (let v = 3.5; v < D - 4; v += 1.3) { P.put('pew', Wd / 2 - 2.6, v, 1, { pad: 0 }); P.put('pew', Wd / 2 + 2.6, v, 1, { pad: 0 }); }
  P.put('plant', Wd / 2 - 1.8, D - 1.2, 0); P.put('plant', Wd / 2 + 1.8, D - 1.2, 0);
}
// big hospital: reception and waiting room up front, a corridor, then wards of beds behind curtains
function layHospitalBig(P) {
  const { Wd, D } = P.F, du = P.F.du;
  P.put('nstation', du + 6, 5, 0);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) P.put('wchairs', du - 5 - k * 2.6, 2.2 + r * 1.6, 1, { pad: 0 });
  P.put('wchair', du + 3, 2.5, 1); P.put('wchair', du + 3.8, 2.5, 1); P.put('plant', 0.6, 0.6, 0); P.put('plant', Wd - 0.6, 0.6, 0);
  // emergency bays across the front corridor
  for (let u = 2; u < Wd - 4; u += 2.6) { if (Math.abs(u - du) < 9) continue; const bd = P.put('hbed', u + 1.2, 9.0, 1, { pad: 0 }); if (!bd) continue; bd.tag = 'bay';
    P.put('curtain', u, 9.0, 2, { force: true }); P.put('monitor', u + 0.45, 7.9, 1, { pad: 0 }); P.put('iv', u + 2.1, 8.2, 1, { pad: 0 }); }
  // wards: rooms 9 m wide, two rows of beds facing each other
  const wardW = 9, wardD = 8;
  for (let v = 12.5; v + wardD < D - 0.5; v += wardD + 2.2) {
    P.wall(0.2, v - 0.1, Wd - 0.2, v - 0.1);
    for (let u = 0; u + wardW <= Wd; u += wardW) {
      if (u > 0) P.wall(u, v, u, v + wardD);
      for (const [vv, f] of [[v + 1.25, 1], [v + wardD - 1.25, 0]]) for (let k = 0; k < 3; k++) {
        const bu = u + 1.6 + k * 2.9; const bd = P.put('hbed', bu, vv, f, { pad: 0 }); if (!bd) continue; bd.tag = 'bay';
        P.put('iv', bu + 0.75, vv + (f === 1 ? -0.7 : 0.7), f, { pad: 0, force: true });
        if (k < 2) P.put('curtain', bu + 1.45, vv, 2, { force: true });
      }
      P.put(P.r() < 0.5 ? 'gurney' : 'wchair', u + wardW / 2, v + wardD / 2, 2);
      P.put('medcab', u + wardW - 0.5, v + wardD / 2, 3);
    }
  }
  for (let k = 0; k < 8; k++) P.put(P.r() < 0.6 ? 'gurney' : 'wchair', 2 + P.r() * (Wd - 4), 11.2, 2, { pad: 0 });
}
function layHospital(P, small) {
  if (!small && P.F.Wd > 30 && P.F.D > 25) return layHospitalBig(P);
  const { Wd, D } = P.F;
  // waiting room and the nurses' station by the entrance
  P.put('nstation', P.F.du + (small ? 3 : 5), 4.2, 0);
  for (let k = 0; k < (small ? 2 : 5); k++) P.put('wchairs', P.F.du - 4 - (k % 2) * 0, 1.6 + k * 1.3, 1, { pad: 0 });
  // ER bays down both sides: bed against the wall, curtain between bays, monitor and IV stand
  const bayW = 2.6;
  for (const side of ['left', 'right']) {
    for (let v = small ? 4 : 7; v < D - 2; v += bayW) {
      const u = side === 'left' ? 1.1 : Wd - 1.1, f = side === 'left' ? 2 : 3;
      const bed = P.put('hbed', u, v + bayW / 2, f, { pad: 0 });
      if (!bed) continue;
      bed.tag = 'bay';
      P.put('curtain', side === 'left' ? 1.25 : Wd - 1.25, v, f, { pad: 0, force: true });
      P.put('monitor', side === 'left' ? 0.35 : Wd - 0.35, v + 0.5, f, { pad: 0 });
      P.put('iv', side === 'left' ? 1.95 : Wd - 1.95, v + bayW - 0.5, f, { pad: 0 });
    }
  }
  // corridor clutter: gurneys and wheelchairs
  for (let k = 0; k < (small ? 2 : 6); k++) P.put(P.r() < 0.6 ? 'gurney' : 'wchair', Wd / 2 + (P.r() - 0.5) * 3, 6 + P.r() * (D - 9), 1);
  P.along('medcab', 'back', 3, Wd - 3, 0, 0.6, 0.8);
  P.put('plant', 0.5, 0.5, 0);
}
function layHall(P) { // emergency shelter: cots in rows
  const { Wd, D } = P.F;
  for (let v = 3.5; v < D - 1.5; v += 2.4) for (let u = 1.2; u < Wd - 1; u += 1.2) P.put('cot', u, v, 0, { pad: 0.1 });
}
function layHouse(P) { apartmentUnit(P, 0.3, P.F.Wd - 0.3); }

// survivor stronghold: supplies stacked against walls, cots, the radio, ammo
function dressStronghold(P) {
  const { Wd, D } = P.F;
  // clear the lighter clutter to make room
  P.items = P.items.filter((it) => !['plant', 'coffee', 'rug', 'stool', 'cooler', 'iv', 'monitor'].includes(it.t) || P.r() < 0.3);
  P.occ.fill(0);
  P.block(P.F.du - 1.3, 0, P.F.du + 1.3, 3.2);
  for (const it of P.items) { /* re-reserve their space */ const f = FT[it.t]; const [u, v] = toLocal(P, it.x, it.z); P.block(u - f.w / 2, v - f.w / 2, u + f.w / 2, v + f.w / 2); }
  for (const w of P.walls) { /* walls stay */ }
  // a store room of supplies along the back wall
  for (let u = 1; u < Wd - 1; u += 1.05) P.put(P.r() < 0.6 ? 'cans' : 'jugs', u, D - 0.45, 0, { tag: 'sup', pad: 0, force: P.r() < 0.4 });
  P.put('radio', Wd - 1.2, D - 2.0, 3, { tag: 'radio' });
  P.put('firstaid', 1.2, D - 2.2, 2, { tag: 'aid' });
  for (let k = 0; k < 6; k++) P.put('ammo', Wd - 0.5, D - 3.5 - k * 0.45, 3, { tag: 'ammo', pad: 0 });
  for (let v = 4; v < D - 3; v += 2.3) for (let u = 1.2; u < Wd - 1.2; u += 1.1) if (P.r() < 0.5) P.put(P.r() < 0.7 ? 'cot' : 'sbag', u, v, 0, { pad: 0.1, tag: 'cot' });
}
function toLocal(P, x, z) {
  // inverse of toW by search on the basis vectors
  const [ax, az] = P.F.toW(0, 0), [ux, uz] = P.F.toW(1, 0), [vx, vz] = P.F.toW(0, 1);
  const eu = [ux - ax, uz - az], ev = [vx - ax, vz - az];
  const dx = x - ax, dz = z - az;
  return [dx * eu[0] + dz * eu[1], dx * ev[0] + dz * ev[1]];
}

export function layout(b) {
  if (b.lay && (!!b.strong === !!b.lay.strong)) return b.lay;
  if (!b.door || b.channel) return null;
  const P = new Plan(b);
  const u = useOf(b);
  ({ apartment: layApartment, house: layHouse, office: layOffice, shop: layShop, restaurant: layRestaurant, warehouse: layWarehouse, church: layChurch,
    hospital: (p) => layHospital(p, false), clinic: (p) => layHospital(p, true), hall: layHall }[u] || layOffice)(P);
  if (b.strong) dressStronghold(P);
  // keep the furniture already used in barricades if the layout is being redone
  const old = b.lay;
  b.lay = { items: P.items, walls: P.walls, F: P.F, strong: !!b.strong, use: u };
  if (old) for (const it of old.items) if (it.st !== 'p') b.lay.items.push(it);
  return b.lay;
}
export function furnitureOf(b) { const L = layout(b); return L ? L.items : []; }

// people indoors shouldn't walk through the furniture: push a point out of anything solid
export function pushOutFurniture(b, a, r = 0.28) {
  const L = b.lay; if (!L) return;
  for (const it of L.items) {
    if (it.st === 'carry' || it.st === 'gone' || it.t === 'rug' || it.t === 'sbag' || it.t === 'plank') continue;
    const dx = a.x - it.x, dz = a.z - it.z;
    const ox = it.hx + r - Math.abs(dx), oz = it.hz + r - Math.abs(dz);
    if (ox > 0 && oz > 0) { if (ox < oz) a.x += Math.sign(dx || 1) * ox; else a.z += Math.sign(dz || 1) * oz; }
  }
  for (const w of L.walls) {
    const cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2, hx = (w.x1 - w.x0) / 2 + 0.06, hz = (w.z1 - w.z0) / 2 + 0.06;
    const dx = a.x - cx, dz = a.z - cz, ox = hx + r - Math.abs(dx), oz = hz + r - Math.abs(dz);
    if (ox > 0 && oz > 0) { if (ox < oz) a.x += Math.sign(dx || 1) * ox; else a.z += Math.sign(dz || 1) * oz; }
  }
}

// ---------- drawing ----------
const IM = {}; let wallM = null; let grp = null;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
function mesh(t) {
  let m = IM[t];
  if (!m) {
    const cap = ['chair', 'desk', 'ochair', 'cot', 'hbed', 'plank', 'curtain', 'pew', 'aisle', 'filing', 'cans', 'rtable'].includes(t) ? 900 : 300;
    m = new THREE.InstancedMesh(furnGeo(t), new THREE.MeshLambertMaterial({ vertexColors: true }), cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, _c.setRGB(1, 1, 1));
    m.castShadow = false; m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
    grp.add(m); IM[t] = m;
  }
  return m;
}
export function initInteriors(group) {
  grp = group; for (const k in IM) delete IM[k];
  const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0);
  wallM = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0xd8d4cc }), 1500);
  wallM.frustumCulled = false; wallM.count = 0; group.add(wallM);
  for (const t of TYPES) mesh(t);
}
const cnt = {};
export function beginFurniture() { for (const t in IM) cnt[t] = 0; wallM.count = 0; }
export function putFurniture(t, x, y, z, yaw, roll = 0, pitch = 0, tint = null, sc = 1) {
  const m = mesh(t); const k = cnt[t] || 0;
  if (k >= m.count && k >= m.instanceMatrix.count) return;
  _e.set(pitch, yaw, roll, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z);
  _s.set(sc, sc, sc); _m.compose(_p, _q, _s); m.setMatrixAt(k, _m); _s.set(1, 1, 1);
  if (tint) m.setColorAt(k, _c.setRGB(tint[0], tint[1], tint[2])); else m.setColorAt(k, _c.setRGB(1, 1, 1));
  cnt[t] = k + 1;
}
export function endFurniture() {
  for (const t in IM) { const m = IM[t]; m.count = cnt[t] || 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  wallM.instanceMatrix.needsUpdate = true;
}
function putWall(w) {
  if (wallM.count >= 1500) return;
  _q.identity(); _p.set((w.x0 + w.x1) / 2, 0, (w.z0 + w.z1) / 2); _s.set(Math.max(0.12, w.x1 - w.x0), w.h, Math.max(0.12, w.z1 - w.z0));
  _m.compose(_p, _q, _s); wallM.setMatrixAt(wallM.count++, _m); _s.set(1, 1, 1);
}
// draw the inside of a building (only called for buildings the X-ray has opened)
export function drawInterior(b, cut) {
  const L = layout(b); if (!L) return;
  const r2 = cut.r * cut.r;
  if (b.occ === 0 && b.inf > 0 && !L.wrecked) wreck(b);
  // a stronghold's stockpile visibly runs down
  let supF = 1, ammoF = 1;
  if (b.strong) { const s = b.strong; ammoF = Math.max(0, Math.min(1, s.ammo / (s.ammo0 || 400))); supF = Math.max(0.1, 1 - (W.t - s.born) / 1200); }
  let ks = 0, ka = 0;
  const nS = L.items.filter((it) => it.tag === 'sup').length, nA = L.items.filter((it) => it.tag === 'ammo').length;
  for (const w of L.walls) { const cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2; if ((cx - cut.x) ** 2 + (cz - cut.z) ** 2 < r2 + 40) putWall(w); }
  for (const it of L.items) {
    if (it.st === 'gone' || it.st === 'board') continue;
    if (it.tag === 'sup' && ks++ >= Math.ceil(nS * supF)) continue;
    if (it.tag === 'ammo' && ka++ >= Math.ceil(nA * ammoF)) continue;
    if ((it.x - cut.x) ** 2 + (it.z - cut.z) ** 2 > r2 + 4) continue;
    const y = it.y || 0;
    if (it.st === 'top') putFurniture(it.t, it.x, y, it.z, it.yaw, it.roll || Math.PI / 2 * 0.98, it.pitch || 0, it.tint);
    else putFurniture(it.t, it.x, y, it.z, it.yaw, it.roll || 0, it.pitch || 0, it.tint);
  }
}
// knock things about when a building is overrun
export function wreck(b) {
  const L = b.lay; if (!L || L.wrecked) return;
  L.wrecked = true;
  for (const it of L.items) {
    if (!it.mov || it.st !== 'p') continue;
    const r = hash(b.id * 13 + L.items.indexOf(it));
    if (r < 0.35) { it.st = 'top'; it.roll = (r < 0.17 ? 1 : -1) * Math.PI / 2; it.yaw += (r - 0.17) * 3; it.y = FT[it.t].w / 2 * 0.95; }
    else if (r < 0.6) { it.yaw += (r - 0.5) * 1.4; it.x += (r - 0.5) * 1.2; it.z += (0.55 - r) * 1.2; }
  }
}

// ---------- getting around inside: a coarse grid of what's blocked, and A* across it ----------
const NC = 0.4;
function navOf(b) {
  const L = b.lay; if (!L) return null;
  if (L.nav && W.t - L.nav.t < 1.2) return L.nav;
  const x0 = b.x0 + 0.6, z0 = b.z0 + 0.6, nx = Math.max(2, Math.ceil((b.x1 - b.x0 - 1.2) / NC)), nz = Math.max(2, Math.ceil((b.z1 - b.z0 - 1.2) / NC));
  const g = new Uint8Array(nx * nz), pad = 0.24;
  const mark = (ax0, az0, ax1, az1) => {
    const i0 = Math.max(0, Math.floor((ax0 - pad - x0) / NC)), i1 = Math.min(nx - 1, Math.floor((ax1 + pad - x0) / NC));
    const j0 = Math.max(0, Math.floor((az0 - pad - z0) / NC)), j1 = Math.min(nz - 1, Math.floor((az1 + pad - z0) / NC));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) g[j * nx + i] = 1;
  };
  for (const it of L.items) {
    if (it.st === 'carry' || it.st === 'gone' || it.t === 'rug' || it.t === 'sbag' || it.t === 'plank' || it.t === 'splinter') continue;
    mark(it.x - it.hx, it.z - it.hz, it.x + it.hx, it.z + it.hz);
  }
  for (const w of L.walls) mark(Math.min(w.x0, w.x1) - 0.06, Math.min(w.z0, w.z1) - 0.06, Math.max(w.x0, w.x1) + 0.06, Math.max(w.z0, w.z1) + 0.06);
  L.nav = { t: W.t, x0, z0, nx, nz, g };
  return L.nav;
}
function freeCell(N, i, j) {
  if (i >= 0 && j >= 0 && i < N.nx && j < N.nz && !N.g[j * N.nx + i]) return [i, j];
  for (let r = 1; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
    const a = i + di, c = j + dj;
    if (a >= 0 && c >= 0 && a < N.nx && c < N.nz && !N.g[c * N.nx + a]) return [a, c];
  }
  return null;
}
function lineFree(N, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (NC * 0.5));
  for (let k = 1; k < n; k++) {
    const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
    const i = Math.floor((x - N.x0) / NC), j = Math.floor((z - N.z0) / NC);
    if (i >= 0 && j >= 0 && i < N.nx && j < N.nz && N.g[j * N.nx + i]) return false;
  }
  return true;
}
export function clearLine(b, ax, az, bx, bz) { const N = navOf(b); return !N || lineFree(N, ax, az, bx, bz); }
let heapF, heapI, gs, came, seen, stamp = 0;
export function findPath(b, ax, az, bx, bz) {
  const N = navOf(b); if (!N) return null;
  const toC = (x, z) => [Math.floor((x - N.x0) / NC), Math.floor((z - N.z0) / NC)];
  const s0 = freeCell(N, ...toC(ax, az)), g0 = freeCell(N, ...toC(bx, bz));
  if (!s0 || !g0) return null;
  const n = N.nx * N.nz;
  if (!gs || gs.length < n) { gs = new Float32Array(n); came = new Int32Array(n); seen = new Uint32Array(n); heapF = new Float32Array(n * 4); heapI = new Int32Array(n * 4); }
  stamp++;
  const S = s0[1] * N.nx + s0[0], G = g0[1] * N.nx + g0[0];
  let hn = 0;
  const push = (i, f) => { let k = hn++; while (k > 0) { const p = (k - 1) >> 1; if (heapF[p] <= f) break; heapF[k] = heapF[p]; heapI[k] = heapI[p]; k = p; } heapF[k] = f; heapI[k] = i; };
  const pop = () => { const r = heapI[0]; const lf = heapF[--hn], li = heapI[hn]; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= hn) break; if (c + 1 < hn && heapF[c + 1] < heapF[c]) c++; if (heapF[c] >= lf) break; heapF[k] = heapF[c]; heapI[k] = heapI[c]; k = c; } heapF[k] = lf; heapI[k] = li; return r; };
  const h = (i) => { const x = i % N.nx, z = (i / N.nx) | 0; const dx = Math.abs(x - g0[0]), dz = Math.abs(z - g0[1]); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
  seen[S] = stamp; gs[S] = 0; came[S] = -1; push(S, h(S));
  let found = false, iter = 0;
  while (hn > 0 && iter++ < 20000) {
    const cI = pop(); if (cI === G) { found = true; break; }
    const cx = cI % N.nx, cz = (cI / N.nx) | 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const x = cx + dx, z = cz + dz; if (x < 0 || z < 0 || x >= N.nx || z >= N.nz) continue;
      const q = z * N.nx + x; if (N.g[q]) continue;
      if (dx && dz && (N.g[cz * N.nx + x] || N.g[z * N.nx + cx])) continue; // no cutting corners
      const ng = gs[cI] + (dx && dz ? 1.414 : 1);
      if (seen[q] === stamp && ng >= gs[q]) continue;
      seen[q] = stamp; gs[q] = ng; came[q] = cI; push(q, ng + h(q));
    }
  }
  if (!found) return null;
  const pts = [];
  for (let c = G; c >= 0 && c !== S; c = came[c]) pts.push([N.x0 + (c % N.nx + 0.5) * NC, N.z0 + (((c / N.nx) | 0) + 0.5) * NC]);
  pts.reverse(); pts.push([bx, bz]);
  // drop waypoints we can see past
  const out = []; let px = ax, pz = az;
  for (let k = 0; k < pts.length; k++) {
    if (k + 1 < pts.length && lineFree(N, px, pz, pts[k + 1][0], pts[k + 1][1])) continue;
    out.push(pts[k]); px = pts[k][0]; pz = pts[k][1];
  }
  return out;
}
