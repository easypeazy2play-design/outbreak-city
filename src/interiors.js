// Interiors: what each building is used for and the furniture inside it, laid out room by room.
// Layouts are generated lazily (only when someone looks inside or needs the furniture), from the building's seed.
// Each piece is a real object: people pick it up, drag it to a door or window, and the room empties.
import { litAt, LIT } from './lights.js';
import * as THREE from 'three';
import { W, nearWall } from './state.js';
import { C } from './city.js';
import { makeDoors, drawDoors, doorBetween, shut } from './doors.js';
import { FT, TYPES, furnGeo } from './furniture.js';
import { drawUp, storeys } from './floorplan.js';
import { winsOf } from './windows.js';

const hash = (a) => { a = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b); a ^= a >>> 13; a = Math.imul(a, 0xc2b2ae35); a ^= a >>> 16; return (a >>> 0) / 4294967296; };

// ---------- what the building is ----------
export function useOf(b) {
  if (b.use) return b.use;
  const S = C.special, kind = (C.lots[b.lot] || {}).kind, r = hash(b.id * 31 + 7);
  const w = b.x1 - b.x0, d = b.z1 - b.z0, area = w * d;
  let u;
  if (b === S.hospitalB) u = 'hospital';
  else if (b === S.hqB) u = 'office';
  else if (b.shelter) u = 'camp';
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
export const USE_NAME = { station: 'police station', apartment: 'apartments', house: 'house', office: 'offices', shop: 'store', restaurant: 'restaurant', warehouse: 'warehouse', church: 'church', hospital: 'hospital', clinic: 'clinic', hall: 'shelter', camp: 'shelter' };

// ---------- the rooms and what's in them ----------
export function layout(b) {
  if (b.lay && (!!b.strong === !!b.lay.strong)) return b.lay;
  if (!b.door || b.door.wx === undefined || b.channel) return null;
  const use = useOf(b), P = drawUp(b, use), old = b.lay;
  const wd = (r) => { const [x0, z0] = P.F.toW(r.u0, r.v0), [x1, z1] = P.F.toW(r.u1, r.v1); return { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), floor: r.floor, name: r.name, pl: r.pl }; };
  b.lay = { items: P.items, walls: P.walls, rooms: P.rooms.map(wd), gaps: P.gaps.map(([u, v]) => P.F.toW(u, v)), doors: makeDoors(b, use, P.gaps, P.F, P.rooms), F: P.F, strong: !!b.strong, use, stairs: P.stairs || null, floors: P.stairs ? storeys(b, use) : 1 };
  settle(b);
  // furniture already carried off or used in a barricade stays where it was put if the plan is being redone
  if (old) for (const it of old.items) if (it.st !== 'p') b.lay.items.push(it);
  return b.lay;
}
// walk the plan from the front door: anything shutting off part of a room is taken out again
function settle(b) {
  const L = b.lay, d = b.door;
  for (let pass = 0; pass < 14; pass++) {
    L.nav = null; const N = navOf(b), seen = flood(N, d.wx - d.nx * 1.1, d.wz - d.nz * 1.1), cut = new Set();
    let left = 0; for (let k = 0; k < seen.length; k++) if (!seen[k] && !N.g[k]) left++;
    L.open = seen;
    if (left < 4) break;
    // pockets nobody can reach: take out what borders both the pocket and somewhere you can walk
    for (const it of L.items) {
      if (it.t === 'rug' || it.t === 'stairs') continue;
      let a = false, c = false;
      const i0 = Math.floor((it.x - it.hx - 0.7 - N.x0) / NC), i1 = Math.floor((it.x + it.hx + 0.7 - N.x0) / NC), j0 = Math.floor((it.z - it.hz - 0.7 - N.z0) / NC), j1 = Math.floor((it.z + it.hz + 0.7 - N.z0) / NC);
      for (let j = Math.max(0, j0); j <= Math.min(N.nz - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N.nx - 1, i1); i++) { const q = j * N.nx + i; if (N.g[q]) continue; if (seen[q]) a = true; else c = true; }
      if (c && (a || pass > 5)) cut.add(it);
    }
    if (!cut.size) break;
    // the least of them first
    const L2 = [...cut].sort((p, q) => FT[p.t].mass - FT[q.t].mass || FT[p.t].w * FT[p.t].d - FT[q.t].w * FT[q.t].d), n = Math.max(1, Math.ceil(L2.length * 0.5)), go = new Set(L2.slice(0, n));
    L.items = L.items.filter((it) => !go.has(it));
  }
  // a room that still can't be walked into: clear it out, and if that isn't it, knock through the wall in the way
  let seen = null; const inside = (r) => { if (!seen || !L.nav) seen = flood(navOf(b), d.wx - d.nx * 1.1, d.wz - d.nz * 1.1); const N = navOf(b); L.open = seen; for (let k = 0; k < seen.length; k++) if (seen[k]) { const x = N.x0 + (k % N.nx + 0.5) * NC, z = N.z0 + (((k / N.nx) | 0) + 0.5) * NC; if (x > r.x0 + 0.1 && x < r.x1 - 0.1 && z > r.z0 + 0.1 && z < r.z1 - 0.1) return true; } return false; };
  L.nav = null;
  for (const r of L.rooms) {
    if (inside(r)) continue;
    L.items = L.items.filter((it) => it.x < r.x0 || it.x > r.x1 || it.z < r.z0 || it.z > r.z1 || it.t === 'stairs' || it.hx * it.hz < 0.12); L.nav = null; if (inside(r)) continue;
    const near = L.walls.filter((w) => w.x0 < r.x1 + 0.1 && w.x1 > r.x0 - 0.1 && w.z0 < r.z1 + 0.1 && w.z1 > r.z0 - 0.1).sort((p, q) => (p.x1 - p.x0 + p.z1 - p.z0) - (q.x1 - q.x0 + q.z1 - q.z0));
    for (const w of near) { const k = L.walls.indexOf(w); L.walls.splice(k, 1); L.nav = null; if (inside(r)) break; L.walls.splice(k, 0, w); L.nav = null; }
  }
  L.nav = null;
  if (L.stairs) { const N = navOf(b), X = exitField(b), c = cellOf(N, L.stairs.fx, L.stairs.fz); if (X[c] === FAR) { L.stairs = null; L.floors = 1; L.items = L.items.filter((it) => it.t !== 'stairs'); L.nav = null; } }
}
function flood(N, x, z) {
  const seen = new Uint8Array(N.nx * N.nz), s = freeCell(N, Math.floor((x - N.x0) / NC), Math.floor((z - N.z0) / NC)); if (!s) return seen;
  const Q = [s[1] * N.nx + s[0]]; seen[Q[0]] = 1;
  while (Q.length) { const c = Q.pop(), i = c % N.nx, j = (c / N.nx) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, e = j + dj, q = e * N.nx + a; if (a < 0 || e < 0 || a >= N.nx || e >= N.nz || seen[q] || N.g[q]) continue; seen[q] = 1; Q.push(q); } }
  return seen;
}
// a random spot inside where someone could be standing
export function standSpot(b) {
  const L = layout(b), x = b.x0 + 1, z = b.z0 + 1, w = b.x1 - b.x0 - 2, d = b.z1 - b.z0 - 2; if (!L) return [x + Math.random() * w, z + Math.random() * d];
  const N = navOf(b);
  for (let k = 0; k < 24; k++) { const i = (Math.random() * N.nx) | 0, j = (Math.random() * N.nz) | 0; if (N.g[j * N.nx + i] || (L.open && L.open.length === N.g.length && !L.open[j * N.nx + i])) continue; return [N.x0 + (i + 0.5) * NC, N.z0 + (j + 0.5) * NC]; }
  return [b.door.wx - b.door.nx * 1.6, b.door.wz - b.door.nz * 1.6];
}
export function furnitureOf(b) { const L = layout(b); return L ? L.items : []; }

// people indoors shouldn't walk through the furniture: push a point out of anything solid
export function pushOutFurniture(b, a, r = 0.28) {
  const L = b.lay; if (!L) return;
  for (const it of L.items) {
    if (it.st === 'carry' || it.st === 'gone' || it.t === 'rug' || it.t === 'sbag' || it.t === 'plank') continue;
    const dx = a.x - it.x, dz = a.z - it.z;
    if (FT[it.t].open) continue;
    const ox = it.hx + r - Math.abs(dx), oz = it.hz + r - Math.abs(dz);
    if (ox > 0 && oz > 0) { if (ox < oz) a.x += Math.sign(dx || 1) * ox; else a.z += Math.sign(dz || 1) * oz; }
  }
  for (const w of L.walls) {
    const cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2, hx = (w.x1 - w.x0) / 2, hz = (w.z1 - w.z0) / 2;
    const dx = a.x - cx, dz = a.z - cz, ox = hx + r - Math.abs(dx), oz = hz + r - Math.abs(dz);
    if (ox > 0 && oz > 0) { if (ox < oz) a.x += Math.sign(dx || 1) * ox; else a.z += Math.sign(dz || 1) * oz; }
  }
}

// ---------- drawing ----------
const IM = {}; let wallM = null, floorM = null, grp = null;
const WCAP = 6000, FCAP = 1600;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
// the instance colour only dyes the parts of a model that are cloth
function clothMat() { const m = new THREE.MeshLambertMaterial({ vertexColors: true }); m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aP;').replace('#include <color_vertex>', 'vColor = color * mix(vec3(1.0), instanceColor.xyz, aP);'); }; return m; }
function mesh(t) {
  let m = IM[t];
  if (!m) {
    const cap = ['chair', 'desk', 'ochair', 'cot', 'hbed', 'plank', 'curtain', 'pew', 'aisle', 'filing', 'cans', 'rtable', 'monitor', 'iv', 'cubicle', 'rack', 'shelf', 'toilet', 'basin', 'wchairs', 'counter'].includes(t) ? 1400 : 500;
    m = new THREE.InstancedMesh(furnGeo(t), clothMat(), cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, _c.setRGB(1, 1, 1));
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
    grp.add(m); IM[t] = m;
  }
  return m;
}
// floors: boards, tiles, carpet and concrete, drawn from the position on the ground so they never stretch
const FLOORS = { wood: [0, 0.52, 0.41, 0.3], woodD: [0, 0.37, 0.28, 0.21], woodL: [0, 0.64, 0.54, 0.41], woodG: [0, 0.48, 0.44, 0.39], tile: [1, 0.72, 0.69, 0.62], tileB: [1, 0.58, 0.65, 0.66], tileM: [1, 0.63, 0.69, 0.64], tileD: [1, 0.44, 0.42, 0.4], stone: [1, 0.6, 0.57, 0.51], lino: [2, 0.65, 0.62, 0.55], linoG: [2, 0.54, 0.58, 0.55], carpet: [2, 0.42, 0.45, 0.47], carpetB: [2, 0.39, 0.4, 0.46], carpetT: [2, 0.56, 0.5, 0.41], carpetG: [2, 0.42, 0.45, 0.38], carpetR: [2, 0.42, 0.24, 0.22], conc: [3, 0.52, 0.51, 0.48] };
function floorMat() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aT; varying float vT; varying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = aT; vG = (instanceMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying float vT; varying vec3 vG;
      float fh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float ln(float x, float w, float fw){ float d = abs(fract(x) - 0.5); return smoothstep(0.5 - w - fw, 0.5 - w * 0.4, d); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 g = vG.xz; float fw = fwidth(g.x) + fwidth(g.y); vec3 c = diffuseColor.rgb; float k = clamp(1.3 - fw * 4.0, 0.0, 1.0);
        if (vT < 0.5) { float r = floor(g.y / 0.24), n = fh(vec2(floor(g.x / 2.1 + fh(vec2(r, 3.0)) * 5.0), r)); c *= mix(1.0, (0.86 + 0.26 * n) * (1.0 - 0.30 * ln(g.y / 0.24, 0.05, fw * 2.0)), k); }
        else if (vT < 1.5) { vec2 t = g / 0.62; float ch = mod(floor(t.x) + floor(t.y), 2.0); c *= mix(1.0, (0.93 + 0.09 * ch + 0.04 * fh(floor(t))) * (1.0 - 0.20 * max(ln(t.x, 0.03, fw), ln(t.y, 0.03, fw))), k); }
        else if (vT < 2.5) c *= 0.95 + 0.08 * fh(floor(g * 9.0)) * k;
        else c *= (0.94 + 0.08 * fh(floor(g * 2.0))) * (1.0 - 0.12 * k * max(ln(g.x / 5.0, 0.004, fw * 0.2), ln(g.y / 5.0, 0.004, fw * 0.2)));
        diffuseColor.rgb = c; }`);
  };
  return m;
}
export function initInteriors(group) {
  grp = group; for (const k in IM) delete IM[k];
  // walls: pale sides and a dark cut edge on top, like a plan
  const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0);
  const n = g.attributes.normal, col = new Float32Array(n.count * 3); for (let k = 0; k < n.count; k++) col.fill(n.getY(k) > 0.5 ? 0.3 : 1, k * 3, k * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  wallM = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), WCAP);
  wallM.setColorAt(0, _c.setRGB(1, 1, 1)); wallM.frustumCulled = false; wallM.count = 0; wallM.castShadow = true; wallM.receiveShadow = true; group.add(wallM);
  const f = new THREE.PlaneGeometry(1, 1); f.rotateX(-Math.PI / 2); f.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(FCAP), 1).setUsage(THREE.DynamicDrawUsage));
  floorM = new THREE.InstancedMesh(f, floorMat(), FCAP); floorM.setColorAt(0, _c); floorM.frustumCulled = false; floorM.count = 0; floorM.receiveShadow = true; group.add(floorM);
  for (const t of TYPES) mesh(t);
}
const cnt = {};
export function beginFurniture() { for (const t in IM) cnt[t] = 0; wallM.count = 0; floorM.count = 0; }
let openAir = false; // on the stadium's field: the floodlights reach the furniture too
export function putFurniture(t, x, y, z, yaw, roll = 0, pitch = 0, tint = null, sc = 1) {
  const m = mesh(t); const k = cnt[t] || 0;
  if (k >= m.instanceMatrix.count) return;
  _e.set(pitch, yaw, roll, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z);
  _s.set(sc, sc, sc); _m.compose(_p, _q, _s); m.setMatrixAt(k, _m); _s.set(1, 1, 1);
  if (tint) _c.setRGB(tint[0], tint[1], tint[2]); else _c.setRGB(1, 1, 1);
  if (openAir && litAt(x, z)) { _c.r *= LIT[0]; _c.g *= LIT[1]; _c.b *= LIT[2]; } m.setColorAt(k, _c);
  cnt[t] = k + 1;
}
export function endFurniture() {
  for (const t in IM) { const m = IM[t]; m.count = cnt[t] || 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  for (const m of [wallM, floorM]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  floorM.geometry.attributes.aT.needsUpdate = true;
}
function putBox(x0, y0, z0, x1, y1, z1, r, g, b) {
  if (wallM.count >= WCAP || x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
  _q.identity(); _p.set((x0 + x1) / 2, y0, (z0 + z1) / 2); _s.set(x1 - x0, y1 - y0, z1 - z0);
  _m.compose(_p, _q, _s); wallM.setMatrixAt(wallM.count, _m); wallM.setColorAt(wallM.count++, _c.setRGB(r, g, b)); _s.set(1, 1, 1);
}
function putFloor(x0, z0, x1, z1, y, kind) {
  if (floorM.count >= FCAP) return; const f = FLOORS[kind] || FLOORS.lino, k = floorM.count++;
  _q.identity(); _p.set((x0 + x1) / 2, y, (z0 + z1) / 2); _s.set(x1 - x0, 1, z1 - z0); _m.compose(_p, _q, _s); floorM.setMatrixAt(k, _m); floorM.setColorAt(k, _c.setRGB(f[1], f[2], f[3])); floorM.geometry.attributes.aT.array[k] = f[0]; _s.set(1, 1, 1);
}
const HIGH = 2.75, LOW = 0.34, PART = 1.25;
// the outer walls of an opened building: the far ones stand full height with their windows and door in them, the near ones are cut low
function shell(b) {
  const T = 0.3, c = b.wall, d = b.door, s = 1 - (b.soot || 0) * 0.7, top = Math.min(HIGH, b.h - 0.3);
  const sides = [[0, -1, b.x0, b.x1, b.z0], [0, 1, b.x0, b.x1, b.z1], [-1, 0, b.z0, b.z1, b.x0], [1, 0, b.z0, b.z1, b.x1]];
  for (const [nx, nz, a0, a1, at] of sides) {
    const low = nearWall(nx, nz), h = low ? LOW : W.tilt > 0.35 ? top : 1.5, X = nx !== 0;
    const box = (p, q, y0, y1) => { if (q - p < 0.02 || y1 - y0 < 0.02) return; const i = at - (X ? nx : nz) * T; X ? putBox(Math.min(at, i), y0, p, Math.max(at, i), y1, q, c[0] * s, c[1] * s, c[2] * s) : putBox(p, y0, Math.min(at, i), q, y1, Math.max(at, i), c[0] * s, c[1] * s, c[2] * s); };
    const holes = []; if (d.nx === nx && d.nz === nz) holes.push([(X ? d.wz : d.wx) - 0.78, (X ? d.wz : d.wx) + 0.78, 0, 2.3]);
    if (!low) for (const w of winsOf(b)) if (w.nx === nx && w.nz === nz) { const m = X ? w.z : w.x; holes.push([m - w.w / 2, m + w.w / 2, w.y, w.y + w.h]); }
    holes.sort((p, q) => p[0] - q[0]);
    const lo = X ? a0 + T : a0, hi = X ? a1 - T : a1; let p = lo;
    for (const [q0, q1, y0, y1] of holes) { box(p, q0, 0, h); box(q0, q1, 0, Math.min(h, y0)); if (y1 < h) box(q0, q1, y1, h); p = q1; }
    box(p, hi, 0, h);
  }
}
// draw the inside of a building (only called for buildings that have opened up)
export function drawInterior(b) {
  const L = layout(b); if (!L) return;
  if (b.occ === 0 && b.inf > 0 && !L.wrecked) wreck(b);
  // a stronghold's stockpile visibly runs down
  let supF = 1, ammoF = 1;
  if (b.strong) { const s = b.strong; ammoF = Math.max(0, Math.min(1, s.ammo / (s.ammo0 || 400))); supF = Math.max(0.08, Math.min(1, s.food / (s.food0 || 100))); }
  let ks = 0, ka = 0;
  const nS = L.items.filter((it) => it.tag === 'sup').length, nA = L.items.filter((it) => it.tag === 'ammo').length;
  if (!b.arena) {
  putFloor(b.x0 + 0.05, b.z0 + 0.05, b.x1 - 0.05, b.z1 - 0.05, 0.05, 'lino');
  L.rooms.forEach((r, k) => putFloor(Math.max(b.x0 + 0.1, r.x0), Math.max(b.z0 + 0.1, r.z0), Math.min(b.x1 - 0.1, r.x1), Math.min(b.z1 - 0.1, r.z1), 0.06 + (k % 24) * 0.0012 + (r.name === 'aisle' ? 0.02 : 0), r.floor));
  shell(b);
  }
  const pc = PARTC[L.use] || PARTC.office;
  for (const w of L.walls) putBox(w.x0, 0, w.z0, w.x1, PART, w.z1, pc[0], pc[1], pc[2]);
  drawDoors(b, putFurniture); openAir = !!b.arena;
  for (const it of L.items) {
    if (it.st === 'gone' || it.st === 'board') continue;
    if (it.tag === 'sup' && ks++ >= Math.ceil(nS * supF)) continue;
    if (it.tag === 'ammo' && ka++ >= Math.ceil(nA * ammoF)) continue;
    const y = (it.y || 0) + (it.t === 'rug' ? 0.1 : 0.05);
    if (it.st === 'top') putFurniture(it.t, it.x, y, it.z, it.yaw, it.roll || Math.PI / 2 * 0.98, it.pitch || 0, it.tint);
    else putFurniture(it.t, it.x, y, it.z, it.yaw, it.roll || 0, it.pitch || 0, it.tint);
  }
  openAir = false;
}
const PARTC = { station: [0.72, 0.74, 0.76], hospital: [0.84, 0.9, 0.86], clinic: [0.84, 0.9, 0.86], office: [0.84, 0.82, 0.76], apartment: [0.9, 0.82, 0.68], house: [0.92, 0.84, 0.7], shop: [0.88, 0.84, 0.76], restaurant: [0.78, 0.55, 0.42], warehouse: [0.7, 0.72, 0.72], church: [0.88, 0.82, 0.7], hall: [0.8, 0.8, 0.76] };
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
export function navOf(b) {
  const L = b.lay; if (!L) return null;
  if (L.nav && Math.abs(W.t - L.nav.t) < 0.8) return L.nav;
  let sum = L.items.length * 7 + L.walls.length; for (const it of L.items) sum = (sum * 31 + it.x * 16 + it.z * 67 + it.hx * 5 + (it.st === 'p' ? 1 : it.st === 'carry' ? 2 : it.st === 'gone' ? 3 : 4)) % 1e9;
  if (L.nav && L.nav.sum === sum) { L.nav.t = W.t; return L.nav; } // nothing has been moved
  const x0 = b.x0 + 0.6, z0 = b.z0 + 0.6, nx = Math.max(2, Math.ceil((b.x1 - b.x0 - 1.2) / NC)), nz = Math.max(2, Math.ceil((b.z1 - b.z0 - 1.2) / NC));
  const g = new Uint8Array(nx * nz), pad = 0.24;
  const mark = (ax0, az0, ax1, az1, as = 1) => {
    const i0 = Math.max(0, Math.floor((ax0 - pad - x0) / NC)), i1 = Math.min(nx - 1, Math.floor((ax1 + pad - x0) / NC));
    const j0 = Math.max(0, Math.floor((az0 - pad - z0) / NC)), j1 = Math.min(nz - 1, Math.floor((az1 + pad - z0) / NC));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (g[j * nx + i] !== 1) g[j * nx + i] = as;
  };
  for (const it of L.items) {
    if (it.st === 'carry' || it.st === 'gone' || it.t === 'rug' || it.t === 'sbag' || it.t === 'plank' || it.t === 'splinter') continue;
    if (FT[it.t].open) { const s = Math.abs(Math.sin(it.yaw)) > 0.5; for (const q of [-1, 1]) if (s) mark(it.x - it.hx, it.z + q * it.hz - 0.08, it.x + it.hx, it.z + q * it.hz + 0.08); else mark(it.x + q * it.hx - 0.08, it.z - it.hz, it.x + q * it.hx + 0.08, it.z + it.hz); continue; } // a tent: only its sides are in the way
    if (it.t === 'stairs') { const k = 0.1; mark(it.x - it.hx + k, it.z - it.hz + k, it.x + it.hx - k, it.z + it.hz - k); continue; }
    mark(it.x - it.hx, it.z - it.hz, it.x + it.hx, it.z + it.hz, it.st === 'bar' && it.door ? 2 : 1); // 2: a barricade, which can be pulled down again
  }
  for (const w of L.walls) mark(w.x0, w.z0, w.x1, w.z1);
  let dr = null; if (L.doors && L.doors.length) { // which spots are in a doorway
    dr = new Uint8Array(nx * nz); L.doors.forEach((D, k) => { if (k > 254) return; const hx = D.H ? 0.75 : 0.21, hz = D.H ? 0.21 : 0.75, i0 = Math.ceil((D.x - hx - x0) / NC - 0.5), i1 = Math.floor((D.x + hx - x0) / NC - 0.5), j0 = Math.ceil((D.z - hz - z0) / NC - 0.5), j1 = Math.floor((D.z + hz - z0) / NC - 0.5); for (let j = Math.max(0, j0); j <= Math.min(nz - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) dr[j * nx + i] = k + 1; });
  }
  L.nav = { t: W.t, sum, x0, z0, nx, nz, g, dr, ex: null, st: null };
  return L.nav;
}
// ---------- distance maps: how many steps every spot in the building is from the door, the stairs, or a set of people ----------
export const FAR = 65535;
export const cellOf = (N, x, z) => Math.max(0, Math.min(N.nz - 1, Math.floor((z - N.z0) / NC))) * N.nx + Math.max(0, Math.min(N.nx - 1, Math.floor((x - N.x0) / NC)));
export const cellAt = (N, q) => [N.x0 + (q % N.nx + 0.5) * NC, N.z0 + (((q / N.nx) | 0) + 0.5) * NC];
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
let Q = new Int32Array(4096);
// doors: when given, a shut one counts as this many extra steps (what is behind it is harder to hear, and to get at)
export function spread(N, seeds, out, soft = false, max = FAR, doors = null, cost = 0) {
  const n = N.nx * N.nz, F = out && out.length === n ? out : new Uint16Array(n), g = N.g, nx = N.nx, nz = N.nz, dr = doors && N.dr; F.fill(FAR); if (Q.length < n * 2) Q = new Int32Array(n * 2);
  let h = 0, e = 0, late = null, lk = 0; for (const q of seeds) if (F[q] === FAR) { F[q] = 0; Q[e++] = q; }
  for (;;) {
    let c; if (late && lk < late.length && (h >= e || F[Q[h]] >= late[lk][0])) { const [v, q] = late[lk++]; if (F[q] !== FAR) continue; F[q] = v; c = q; } else if (h < e) c = Q[h++]; else break;
    const v = F[c] + 1, i = c % nx, j = (c / nx) | 0; if (v > max) break; const W0 = i > 0, E0 = i < nx - 1, N0 = j > 0, S0 = j < nz - 1;
    for (let k = 0; k < 8; k++) { // the four sides, then the corners (only round them if both sides are clear)
      let q; switch (k) {
        case 0: if (!E0) continue; q = c + 1; break; case 1: if (!W0) continue; q = c - 1; break; case 2: if (!S0) continue; q = c + nx; break; case 3: if (!N0) continue; q = c - nx; break;
        case 4: if (!E0 || !S0 || g[c + 1] || g[c + nx]) continue; q = c + nx + 1; break; case 5: if (!E0 || !N0 || g[c + 1] || g[c - nx]) continue; q = c - nx + 1; break;
        case 6: if (!W0 || !S0 || g[c - 1] || g[c + nx]) continue; q = c + nx - 1; break; default: if (!W0 || !N0 || g[c - 1] || g[c - nx]) continue; q = c - nx - 1;
      }
      if (F[q] !== FAR || g[q] === 1 || (g[q] === 2 && !soft)) continue;
      if (dr && dr[q] && !dr[c] && shut(doors[dr[q] - 1])) { (late = late || []).push([v + cost, q]); continue; }
      F[q] = v; Q[e++] = q;
    }
  }
  return F;
}
export function exitField(b) {
  const N = navOf(b); if (N.ex) return N.ex; const d = b.door, seeds = [];
  for (let k = 0.7; k < 2; k += 0.4) for (const s of [-0.35, 0, 0.35]) seeds.push(cellOf(N, d.wx - d.nx * k + d.nz * s, d.wz - d.nz * k - d.nx * s)); // the doormat
  return (N.ex = spread(N, seeds, null, true));
}
export function stairField(b) { const N = navOf(b), s = b.lay.stairs; if (!s) return null; return N.st || (N.st = spread(N, [cellOf(N, s.fx, s.fz)])); }
export function crossesWall(L, ax, az, bx, bz) {
  if (doorBetween(L, ax, az, bx, bz)) return true;
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.08);
  for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; for (const w of L.walls) if (x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1) return true; }
  return false;
}
// the closest place to stand on this side of the wall
export function standNear(b, x, z) {
  const N = navOf(b), L = b.lay, i = Math.floor((x - N.x0) / NC), j = Math.floor((z - N.z0) / NC), X = exitField(b);
  let alt = -1; for (let r = 0; r < 9; r++) { let best = -1, bd = 1e9; for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const a = i + di, c = j + dj; if (a < 0 || c < 0 || a >= N.nx || c >= N.nz) continue; const q = c * N.nx + a; if (N.g[q] || X[q] === FAR) continue;
    const [px, pz] = cellAt(N, q), d = (px - x) ** 2 + (pz - z) ** 2; if (d >= bd) continue; if (crossesWall(L, x, z, px, pz)) { if (alt < 0) alt = q; continue; } bd = d; best = q;
  } if (best >= 0) return best; }
  return alt;
}
// follow a distance map downhill (or uphill, to get away): real steps across open floor, never through anything
export function followField(b, a, F, dist, up = false) {
  const N = navOf(b); let left = dist, guard = 12, moved = 0;
  while (left > 1e-4 && guard-- > 0) {
    let q = cellOf(N, a.x, a.z); if (N.g[q]) { const s = standNear(b, a.x, a.z); if (s < 0) return moved; const [x, z] = cellAt(N, s); const d = walkTo(a, x, z, left); left -= d; moved += d; if (d < 1e-4) return moved; continue; }
    let tx = 0, tz = 0, ok = false;
    for (let k = 0; k < 6; k++) {
      const i = q % N.nx, j = (q / N.nx) | 0; let bq = -1, bv = F[q];
      for (let m = 0; m < 8; m++) { const c = i + NB[m][0], e = j + NB[m][1]; if (c < 0 || e < 0 || c >= N.nx || e >= N.nz) continue; const p = e * N.nx + c; if (N.g[p] || F[p] === FAR) continue; if (m > 3 && (N.g[j * N.nx + c] || N.g[e * N.nx + i])) continue; if (up ? F[p] > bv : F[p] < bv) { bv = F[p]; bq = p; } }
      if (bq < 0) break; const [x, z] = cellAt(N, bq); if (ok && !lineFree(N, a.x, a.z, x, z)) break; tx = x; tz = z; ok = true; q = bq;
    }
    if (!ok) break; const d = walkTo(a, tx, tz, left); left -= d; moved += d; if (d < 1e-4) break;
  }
  return moved;
}
export function walkTo(a, x, z, dist) { const ex = x - a.x, ez = z - a.z, l = Math.hypot(ex, ez); if (l < 1e-5) return 0; const s = Math.min(l, dist); a.x += (ex / l) * s; a.z += (ez / l) * s; a.h = Math.atan2(ex, ez); return s; }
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
  const near = (x, z) => { const c = toC(x, z); if (c[0] >= 0 && c[1] >= 0 && c[0] < N.nx && c[1] < N.nz && !N.g[c[1] * N.nx + c[0]]) return c; const q = standNear(b, x, z); return q < 0 ? freeCell(N, ...c) : [q % N.nx, (q / N.nx) | 0]; };
  const s0 = near(ax, az), g0 = near(bx, bz);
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
  pts.reverse(); { const [px, pz] = pts.length ? pts[pts.length - 1] : [ax, az]; if (Math.hypot(px - bx, pz - bz) < 1.3 && !crossesWall(b.lay, px, pz, bx, bz)) pts.push([bx, bz]); }
  // drop waypoints we can see past
  const out = []; let px = ax, pz = az;
  for (let k = 0; k < pts.length; k++) {
    if (k + 1 < pts.length && lineFree(N, px, pz, pts[k + 1][0], pts[k + 1][1])) continue;
    out.push(pts[k]); px = pts[k][0]; pz = pts[k][1];
  }
  return out;
}
