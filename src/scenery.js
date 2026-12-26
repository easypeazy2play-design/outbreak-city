// Everything that dresses the city and never moves: trees, street furniture, parked cars, yards, awnings, shop
// signs, house roofs and whatever stands on the rooftops. Models come from Blender; only what the camera can see
// is sent to the graphics card, and it is refreshed when the view moves or a building opens up.
import * as THREE from 'three';
import { C, insideBuilding } from './city.js';
import { W } from './state.js';
import { GB } from './gb.js';
import { meshGeo, hasModel } from './meshes.js';
import { useOf } from './interiors.js';
import { decayAt, ver as decayVer } from './decay.js';
import { winsOf } from './windows.js';

const hs = (a, b = 0) => { a = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x51ed27, 0xc2b2ae35); a ^= a >>> 13; a = Math.imul(a, 0xc2b2ae35); a ^= a >>> 16; return (a >>> 0) / 4294967296; };
const fr = (v) => v - Math.floor(v);
const hp = (x, z, k = 0) => hs(Math.round(x * 13), Math.round(z * 17) + k * 7919);

export const COMP_GLSL = `
uniform float uCap; uniform float uK; uniform float uS;
float cmpY(float y){ return y <= uK ? y : uK + (uCap - uK) * (1.0 - exp(-(y - uK) / uS)); }
`;
let U = null;
// props that stand on a roof: they ride on the drawn roof height and sink with the building when it opens up
function roofMat(mat, shingles) {
  mat.onBeforeCompile = (sh) => {
    for (const k of ['uCap', 'uK', 'uS']) sh.uniforms[k] = U[k];
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${COMP_GLSL}\nattribute vec2 aR;${shingles ? 'attribute vec3 aW; varying vec3 vWl; varying vec3 vLp;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${shingles ? 'vWl = aW; vLp = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));' : ''}`)
      .replace('#include <project_vertex>', `
        vec4 wpC = instanceMatrix * vec4(transformed, 1.0);
        wpC.y += cmpY(aR.x) * (1.0 - aR.y); if (aR.y > 0.6) wpC.y = min(wpC.y, 0.0) - 30.0;
        vec4 mvPosition = viewMatrix * wpC; gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = wpC;');
    if (shingles) sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWl; varying vec3 vLp;
        float hh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`)
      .replace('#include <color_fragment>', `
        if (vColor.g < 0.5) diffuseColor.rgb = vWl * (0.9 + 0.1 * step(0.12, fract(vLp.y * 2.6)));
        else {
          vec3 fn = abs(cross(dFdx(vLp), dFdy(vLp))); float end = step(fn.z, fn.x), al = mix(vLp.x, vLp.z, end); // the short ends of a hipped roof run the other way
          float s = mix(length(vec2(vLp.z, vLp.y)) * 2.1, vLp.y * 3.0, end), r = floor(s), fw = fwidth(s) + fwidth(al * 1.8);
          float n = hh(vec2(floor(al * 1.8 + 0.5 * mod(r, 2.0)), r));
          float row = smoothstep(0.0, 0.18, fract(s)), keep = clamp(1.4 - fw * 1.6, 0.0, 1.0);
          diffuseColor.rgb = vColorI * mix(0.94, (0.84 + 0.22 * n) * (0.72 + 0.28 * row), keep);
        }`)
      .replace('varying vec3 vWl;', 'varying vec3 vWl; varying vec3 vColorI;');
    if (shingles) sh.vertexShader = sh.vertexShader.replace('varying vec3 vWl;', 'varying vec3 vWl; varying vec3 vColorI;').replace('#include <color_vertex>', '#include <color_vertex>\nvColor = color; vColorI = instanceColor.xyz;');
  };
  return mat;
}
const lam = () => new THREE.MeshLambertMaterial({ vertexColors: true });
function depthMat(roof) { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); return roof ? roofMat(d) : d; }

class Scatter {
  // parts: [{ g, gl, paint }]  items: [{ m, x, z, c, b, y, w }]
  constructor(grp, items, parts, o = {}) {
    const n = (this.n = items.length); this.items = items; this.o = o; this.shown = 0;
    this.M = new Float32Array(n * 16); items.forEach((it, k) => it.m.toArray(this.M, k * 16));
    this.im = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16).setUsage(THREE.DynamicDrawUsage);
    this.ic = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
    if (o.roof) this.aR = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage);
    if (o.shingles) this.aW = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.meshes = parts.map((p) => {
      const mat = p.mat || (o.roof ? roofMat(lam(), o.shingles) : lam());
      const dress = (g) => { if (!g) return null; if (!o.roof) return g; const q = g.clone(); q.setAttribute('aR', this.aR); if (this.aW) q.setAttribute('aW', this.aW); return q; };
      const hi = dress(p.g), lo = dress(p.gl) || hi, me = new THREE.InstancedMesh(hi, mat, n);
      me.instanceMatrix = this.im; if (p.paint) me.instanceColor = this.ic;
      me.frustumCulled = false; me.count = 0; me.castShadow = o.shadow !== false; me.receiveShadow = true; me.userData = { hi, lo };
      if (o.roof) me.customDepthMaterial = depthMat(true);
      grp.add(me); return me;
    });
  }
  fill(v, h) {
    const o = this.o, on = h < (o.maxH || 430);
    let w = 0;
    if (on) {
      const a = this.im.array, c = this.ic.array, R = this.aR && this.aR.array, Wl = this.aW && this.aW.array, mg = o.mg || 7;
      for (let k = 0; k < this.n; k++) {
        const it = this.items[k];
        if (it.x < v.x0 - mg || it.x > v.x1 + mg || it.z < v.z0 - mg || it.z > v.z1 + mg) continue;
        if (o.stage !== undefined && it.st !== o.stage) continue;
        if (it.from !== undefined && (it.lv < it.from || it.lv >= it.to || (it.win && it.win.planks > 0))) continue;
        const b = it.b;
        if (b && (b.collapsed || b.h < b.h0 * 0.9)) continue;
        if (b && !o.roof && b.open > 0.05) continue;
        for (let j = 0; j < 16; j++) a[w * 16 + j] = this.M[k * 16 + j];
        if (it.c) { const s = b && b.soot > 0 ? 1 - b.soot * 0.8 : 1; c[w * 3] = it.c[0] * s; c[w * 3 + 1] = it.c[1] * s; c[w * 3 + 2] = it.c[2] * s; }
        if (R) { R[w * 2] = it.y; R[w * 2 + 1] = b ? b.open || 0 : 0; }
        if (Wl) { Wl[w * 3] = it.w[0]; Wl[w * 3 + 1] = it.w[1]; Wl[w * 3 + 2] = it.w[2]; }
        w++;
      }
      for (const at of [this.im, this.ic, this.aR, this.aW]) if (at) { at.clearUpdateRanges(); at.addUpdateRange(0, w * at.itemSize); at.needsUpdate = true; }
    }
    this.shown = w;
    const lo = h > (o.loH || 1e9);
    for (const m of this.meshes) { m.count = w; m.visible = w > 0; m.geometry = lo ? m.userData.lo : m.userData.hi; m.castShadow = o.shadow !== false && (W.quality > 0 ? h < 420 : h < 200); }
  }
}

let sets = [], far = null, lastV = null, dirty = true, staged = [], farT = [], seen = -1;
// every object picks its own moment: the state of the street where it stands, plus its own luck
const stageOf = (it) => { const l = decayAt(it.x, it.z) + (it.j - 0.5) * 1.1; return l < 0.85 ? 0 : l < 1.7 ? 1 : l < 2.6 ? 2 : 3; };
export function resetStages() { for (const it of staged) { it.st = 0; it.lv = 0; } seen = -1; dirty = true; }
export function updateStages() {
  if (seen === decayVer) return; seen = decayVer; let ch = false, chF = false;
  for (const it of staged) {
    if (it.from !== undefined) { const l = decayAt(it.x, it.z), was = it.lv >= it.from && it.lv < it.to; it.lv = l; if (was !== (l >= it.from && l < it.to)) ch = true; } else { const s = Math.max(it.st, stageOf(it)); if (s !== it.st) { it.st = s; ch = true; if (it.far !== undefined) chF = true; } }
  }
  if (ch) dirty = true; if (chF) paintFar();
}
const _fc = new THREE.Color(), FARC = [null, [0.45, 0.37, 0.2], [0.33, 0.28, 0.22], [0.15, 0.14, 0.13]];
function paintFar() { if (!far) return; farT.forEach((t, i) => { const s = FARC[t.it.st]; far.setColorAt(i, s ? _fc.setRGB(s[0], s[1], s[2]) : _fc.setRGB(0.33 + t.k * 0.1, 0.42 + t.k * 0.08, 0.22)); }); far.instanceColor.needsUpdate = true; }
export const sceneryDirty = () => { dirty = true; };
export function updateScenery(v, h) {
  if (!sets.length) return;
  updateStages();
  if (far) far.visible = h >= 430;
  const mg = Math.max(4, h * 0.06);
  if (!dirty && lastV && Math.abs(v.x0 - lastV.x0) < mg * 0.8 && Math.abs(v.z0 - lastV.z0) < mg * 0.8 && Math.abs(v.x1 - lastV.x1) < mg * 0.8 && Math.abs(v.z1 - lastV.z1) < mg * 0.8 && Math.abs(h - lastV.h) < h * 0.04) return;
  dirty = false; lastV = { ...v, h };
  const V = { x0: v.x0 - mg, x1: v.x1 + mg, z0: v.z0 - mg, z1: v.z1 + mg };
  for (const s of sets) s.fill(V, h);
}

const _q = new THREE.Quaternion(), _y = new THREE.Vector3(0, 1, 0), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const mat4 = (x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromAxisAngle(_y, yaw), _s.set(sx, sy, sz));
const item = (x, y, z, yaw, s = 1, extra) => ({ x, z, m: mat4(x, y, z, yaw, s), ...extra });

// a pitched roof: ridge along x, eaves at y = 0, ridge at y = 1; red channel marks the gable-end walls
function gableGeo(hip) {
  const g = new GB(), R = [1, 1, 1], E = [1, 0, 0], i = hip ? 0.22 : 0;
  const nq = (pts, col) => { const [a, b, c] = pts, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (n[1] < 0 || (n[1] === 0 && n[0] * a[0] < 0)) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; } const L = Math.hypot(...n) || 1; g.quad(pts, n.map((q) => q / L), col); };
  nq([[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5 - i, 1, 0], [-0.5 + i, 1, 0]], R); nq([[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5 - i, 1, 0], [-0.5 + i, 1, 0]], R);
  for (const s of [-1, 1]) {
    if (hip) nq([[s * 0.5, 0, -0.5], [s * 0.5, 0, 0.5], [s * (0.5 - i), 1, 0], [s * (0.5 - i), 1, 0]], R);
    else g.quad([[s * 0.47, 0, -0.47], [s * 0.47, 0, 0.47], [s * 0.47, 0.96, 0.01], [s * 0.47, 0.96, -0.01]], [s, 0, 0], E);
  }
  g.box(-0.5, -0.09, -0.5, 0.5, 0, -0.485, R, false); g.box(-0.5, -0.09, 0.485, 0.5, 0, 0.5, R, false); // eaves
  if (hip) { g.box(-0.5, -0.09, -0.5, -0.49, 0, 0.5, R, false); g.box(0.49, -0.09, -0.5, 0.5, 0, 0.5, R, false); }
  return g.geo();
}

const SHOP = ['MARKET', 'PHARMACY', 'HARDWARE', 'BOOKS', 'LAUNDRY', 'RECORDS', 'SHOES', 'FLOWERS', 'PET SHOP', 'TOYS'], FOOD = ['DINER', 'TACOS', 'COFFEE', 'PIZZA', 'NOODLES', 'BAKERY'];
const SIGNC = ['#7d3a32', '#2f4d63', '#3d5c48', '#8f6a38', '#4a4056', '#2b3138', '#77482f', '#36585a'];
function signTex() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d');
  [...SHOP, ...FOOD].forEach((t, k) => {
    const x = (k % 2) * 512, y = Math.floor(k / 2) * 128;
    g.fillStyle = SIGNC[k % SIGNC.length]; g.fillRect(x, y, 512, 128); g.strokeStyle = 'rgba(255,244,214,.85)'; g.lineWidth = 6; g.strokeRect(x + 9, y + 9, 494, 110);
    g.fillStyle = '#fff6df'; g.font = '800 78px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 256, y + 68, 460);
  });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

// fire stations, gun shops and supermarkets look the part from the street and from the air
function placeFront(b, put, f, clear) {
  const D = b.door, k = b.place.kind; if (!D || D.wx === undefined || !['fire', 'guns', 'market'].includes(k)) return;
  const tx = D.nz, tz = -D.nx, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, half = (Math.abs(D.nx) ? b.z1 - b.z0 : b.x1 - b.x0) / 2, lot = C.lots[b.lot], c0 = Math.abs(D.nx) ? cz : cx, d0 = (Math.abs(D.nx) ? D.wz : D.wx) - c0;
  const at = (s, o, y = 0) => [D.wx + tx * s + D.nx * o, y, D.wz + tz * s + D.nz * o], fits = (s, r) => Math.abs((Math.abs(D.nx) ? tz : tx) * s + d0) < half - r, open = (x, z, r) => x > lot.x0 + 1 && x < lot.x1 - 1 && z > lot.z0 + 1 && z < lot.z1 - 1 && !insideBuilding(x, z, r);
  const add = (name, s, o, y, yaw, sc, extra) => { const [x, yy, z] = at(s, o, y); put(name, item(x, yy, z, yaw, sc, extra)); };
  if (k === 'fire') {
    add('firesign', 0, 0.02, 3.05, f, 1, { b }); b.bays = [];
    for (const s of [-10.4, -5.6, 5.6, 10.4]) if (fits(s, 2.3)) { b.bays.push(s); add('firebay', s, 0.02, 0, f, 1, { b }); }
    const out = b.bays.length ? b.bays[b.bays.length - 1] : 7, [x, , z] = at(out, 5.4); if (open(x, z, 1) && open(x + D.nx * 4.5, z + D.nz * 4.5, 0)) put('car:engine', item(x, 0, z, f, 1, { c: [0.55, 0.1, 0.08] }));
    put('flagpole', item(...at(-2.9, 2.2), f)); put('fireroof', item(cx, 0.02, cz, f, Math.min(1.5, half / 6), { b, y: b.h - 0.55 }));
  } else {
    put(k === 'guns' ? 'gunsign' : 'marketsign', item(D.wx - D.nx * 0.5, -0.05, D.wz - D.nz * 0.5, f, k === 'guns' ? 1.15 : 1.5, { b, y: b.h }));
    if (k === 'market') { for (const s of [-4.6, 4.6]) if (fits(s, 1)) add(s < 0 ? 'cartrow' : 'fruitstand', s, 1.3, 0, s < 0 ? f + Math.PI / 2 : f, 1); if (fits(8.5, 1.6)) add('fruitstand', 8.5, 1.2, 0, f, 1); for (let q = 0; q < 3; q++) { const s = -9 - q * 3.2, [x, , z] = at(s, 4.6); if (open(x, z, 1.2) && open(x + D.nx * 2.7, z + D.nz * 2.7, 0)) put('car:' + ['sedan', 'suv', 'hatch'][q], item(x, 0, z, f + (q % 2 ? Math.PI : 0), 1, { c: [[0.5, 0.51, 0.52], [0.34, 0.38, 0.32], [0.46, 0.18, 0.15]][q] })); } }
  }
}
export function buildScenery(grp, uniforms) {
  U = uniforms; sets = []; lastV = null; dirty = true; staged = []; farT = []; seen = -1;
  const G = {}; // model name -> items
  const put = (name, it) => (G[name] = G[name] || []).push(it);
  const clear = (x, z, r, list) => { for (const p of list) if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r) return false; return true; };

  // ---- trees ----
  const palmLot = (id) => hs(id, 77) < 0.42;
  for (const t of C.trees) {
    const lot = C.lots[lotOf(t.x, t.z)], street = !lot || t.x < lot.ix0 || t.x > lot.ix1 || t.z < lot.iz0 || t.z > lot.iz1, r = hp(t.x, t.z);
    const yaw = t.c * 6.28; let name, s = t.r / 2.55;
    if (street && lot && palmLot(lot.id)) { name = 'palm'; s = 0.82 + t.c * 0.3; }
    else if (lot && lot.ground === 'yards' && r < 0.16) { name = 'cypress'; s = 0.9 + t.c * 0.4; }
    else name = r < 0.34 ? 'tree_a' : r < 0.6 ? 'tree_b' : r < 0.86 ? 'tree_c' : r < 0.94 ? 'tree_d' : 'tree_e';
    const it = item(t.x, 0, t.z, yaw, s, { far: 1 }); put(name, it); farT.push({ x: t.x, z: t.z, r: t.r * (name === 'palm' ? 0.75 : 0.95), k: t.c, it });
  }
  // ---- lamps: the arm reaches over the road ----
  for (const l of C.lamps) {
    const lot = C.lots[l.lot], e = [[l.x - lot.x0, Math.PI], [lot.x1 - l.x, 0], [l.z - lot.z0, Math.PI / 2], [lot.z1 - l.z, -Math.PI / 2]].sort((a, b) => a[0] - b[0])[0];
    put('streetlamp', item(l.x, 0, l.z, e[1], 0.92));
  }
  // ---- street furniture along the kerb ----
  const taken = C.trees.concat(C.lamps), doors = C.buildings.filter((b) => b.door && b.draw).map((b) => b.door);
  const KERB = [['hydrant', 0.12], ['trashcan', 0.3], ['bench', 0.5], ['mailbox', 0.58], ['newsbox', 0.7], ['planter', 0.84], ['busstop', 0.9], ['cone', 0.93]];
  for (const lot of C.lots) {
    if (lot.kind === 'river') continue;
    const near = taken.filter((t) => t.x > lot.x0 - 3 && t.x < lot.x1 + 3 && t.z > lot.z0 - 3 && t.z < lot.z1 + 3);
    const nd = doors.filter((d) => d.x > lot.x0 && d.x < lot.x1 && d.z > lot.z0 && d.z < lot.z1);
    const sides = [[lot.x0, lot.z0, 0, 1, -1, 0], [lot.x1, lot.z0, 0, 1, 1, 0], [lot.x0, lot.z0, 1, 0, 0, -1], [lot.x0, lot.z1, 1, 0, 0, 1]];
    sides.forEach(([ax, az, dx, dz, nx, nz], q) => {
      const L = dx ? lot.x1 - lot.x0 : lot.z1 - lot.z0; let bus = 0;
      for (let s = 17; s < L - 17; s += 8.5) {
        const j = hs(lot.id * 31 + q, Math.round(s)); if (j > 0.62) continue;
        const x = ax + dx * s - nx * 1.5, z = az + dz * s - nz * 1.5;
        if (!clear(x, z, 2.2, near) || !clear(x, z, 3.2, nd)) continue;
        const pick = hs(lot.id * 57 + q, Math.round(s) + 9); let name = 'trashcan';
        for (const [n, p] of KERB) if (pick < p) { name = n; break; }
        if (name === 'busstop') { if (bus++ || (lot.kind === 'houses' && pick > 0.87)) name = 'bench'; else { put(name, item(x - nx * 0.7, 0, z - nz * 0.7, Math.atan2(nx, nz), 1)); continue; } }
        const yaw = name === 'bench' ? Math.atan2(-nx, -nz) : Math.atan2(nx, nz);
        put(name, item(x, 0, z, yaw, name === 'planter' ? 1.05 : 1));
      }
    });
    // plazas and parks: benches, planters, cafe tables, flower beds
    if (lot.ground === 'plaza' || lot.ground === 'grass') for (let k = 0; k < (lot.kind === 'park' ? 46 : 14); k++) {
      const x = lot.ix0 + 4 + hs(lot.id, k * 3) * (lot.ix1 - lot.ix0 - 8), z = lot.iz0 + 4 + hs(lot.id, k * 3 + 1) * (lot.iz1 - lot.iz0 - 8), r = hs(lot.id, k * 3 + 2);
      if (insideBuilding(x, z, 3.5) || !clear(x, z, 3, near) || (lot.kind === 'park' && (Math.abs(x - lot.cx) < 4 || Math.abs(z - lot.cz) < 4))) continue;
      const yaw = Math.floor(r * 40) % 4 * Math.PI / 2;
      if (lot.kind === 'park') put(r < 0.25 ? 'picnic' : r < 0.45 ? 'flowers' : r < 0.85 ? 'bush' : 'bench', item(x, 0, z, yaw + r, r > 0.45 && r < 0.85 ? 1 + r : 1.15));
      else put(r < 0.3 ? 'planter' : r < 0.55 ? 'umbrella' : r < 0.8 ? 'bench' : 'flowers', item(x, 0, z, yaw, r < 0.3 ? 1.3 : 1.1));
    }
    if (lot.kind === 'park') for (const [sx, sz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) for (let k = 1; k < 5; k++) {
      const x = lot.cx + sx * k * 11 + sz * 3.6, z = lot.cz + sz * k * 11 + sx * 3.6;
      if (x > lot.ix0 + 2 && x < lot.ix1 - 2 && z > lot.iz0 + 2 && z < lot.iz1 - 2 && clear(x, z, 2, near)) put('bench', item(x, 0, z, sz ? -Math.PI / 2 : Math.PI, 1.05));
    }
  }

  // ---- buildings ----
  const gables = [], hips = [], signs = [];
  const AWN = [[0.52, 0.24, 0.2], [0.26, 0.38, 0.31], [0.26, 0.32, 0.42], [0.62, 0.46, 0.28], [0.42, 0.27, 0.31], [0.32, 0.42, 0.44]];
  const TRIM = [[0.93, 0.91, 0.86], [0.34, 0.24, 0.17], [0.24, 0.28, 0.32], [0.8, 0.77, 0.7]];
  for (const b of C.buildings) {
    b.open = 0; if (!b.draw || b.channel) continue;
    const w = b.x1 - b.x0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, use = useOf(b), D = b.door, r = (k) => hs(b.id * 101 + 3, k), lot = C.lots[b.lot];
    const face = D && D.wx !== undefined ? Math.atan2(D.nx, D.nz) : 0;
    if (D && D.wx !== undefined) put('doorframe', item(D.wx, 0, D.wz, face, 1, { b, c: b.style === 0 ? [0.3, 0.33, 0.37] : b.style === 4 ? TRIM[0] : TRIM[(r(1) * 4) | 0] }));
    if (b.style === 4) {
      const along = w >= d, L = (along ? w : d) + 1.1, S = (along ? d : w) + 1.1, rh = S * (0.26 + 0.1 * r(2));
      const it = { x: cx, z: cz, m: mat4(cx, 0, cz, along ? 0 : Math.PI / 2, L, rh, S), c: b.roof, w: b.wall.map((q) => q * 0.96), b, y: b.h };
      (r(3) < 0.35 ? hips : gables).push(it);
      const ox = (along ? L * 0.26 : S * 0.2) * (r(4) < 0.5 ? -1 : 1), oz = (along ? S * 0.2 : L * 0.26) * (r(5) < 0.5 ? -1 : 1);
      if (r(6) < 0.7) put('chimney', item(cx + ox, rh * 0.62, cz + oz, along ? 0 : Math.PI / 2, 0.95, { b, y: b.h }));
      if (r(7) < 0.35) put('dish', item(cx - ox, rh * 0.62 + 0.9, cz - oz, r(8) * 6, 0.7, { b, y: b.h }));
      // the yard: porch over the door, mailbox by the path, things out the back
      if (D && b.h > 3.4) put('porch', item(D.wx, 0, D.wz, face, 1, { b, c: b.roof.map((q) => q * 0.95) }));
      const bw = Math.abs(D.nx) ? w : d, bx = cx - D.nx * (bw / 2 + 4), bz = cz - D.nz * (bw / 2 + 4), inLot = (x, z, m) => x > lot.ix0 + m && x < lot.ix1 - m && z > lot.iz0 + m && z < lot.iz1 - m;
      const q = r(9);
      if (inLot(bx, bz, 2.2) && !insideBuilding(bx, bz, 3)) put(q < 0.3 ? 'pool' : q < 0.55 ? 'shed' : q < 0.75 ? 'swing' : 'picnic', item(bx, 0, bz, face, q < 0.3 ? 1.1 : 1));
      const tx = D.nz, tz = -D.nx, px = cx - D.nx * (bw / 2 + 1.4) + tx * 3, pz = cz - D.nz * (bw / 2 + 1.4) + tz * 3;
      if (r(10) < 0.4 && inLot(px, pz, 0.6)) put('bbq', item(px, 0, pz, face, 1));
      for (const sgn of [-1, 1]) for (let k = 0; k < 3; k++) { // bushes and flowers under the front windows
        const o = 2.7 + k * 1.9, x = D.wx + tx * sgn * o + D.nx * 0.8, z = D.wz + tz * sgn * o + D.nz * 0.8;
        if (o < (Math.abs(D.nx) ? d : w) / 2 - 0.6 && r(20 + k + sgn * 5) < 0.6) put(r(30 + k + sgn) < 0.5 ? 'bush' : 'flowers', item(x, 0, z, face, 0.85));
      }
      if (r(11) < 0.55) { // a low fence or hedge across the front, open at the path
        const fd = 3.3, kind = r(12) < 0.6 ? 'picket' : 'hedge', len = kind === 'picket' ? 2.5 : 3;
        for (const sgn of [-1, 1]) for (let o = 2.2 + len / 2; o < (Math.abs(D.nx) ? d : w) / 2 + 2; o += len) {
          const x = D.wx + tx * sgn * o + D.nx * fd, z = D.wz + tz * sgn * o + D.nz * fd;
          if (inLot(x, z, 0.4) && !insideBuilding(x, z, 1)) put(kind, item(x, 0, z, face, 1));
        }
        if (inLot(D.wx + D.nx * fd, D.wz + D.nz * fd, 0.4)) put('mailpost', item(D.wx + tx * 1.7 + D.nx * fd, 0, D.wz + tz * 1.7 + D.nz * fd, face, 1));
      }
    } else {
      // rooftops
      const inX = w / 2 - 2.2, inZ = d / 2 - 2.2, used = [];
      const roofPut = (name, x, z, yaw, s, rad) => { if (Math.abs(x - cx) > inX || Math.abs(z - cz) > inZ || !clear(x, z, rad, used)) return; used.push({ x, z }); put(name, item(x, -0.61, z, yaw, s, { b, y: b.h })); };
      if (inX > 1.5 && inZ > 1.5 && !b.hospital && b !== C.special.hqB) {
        const n = Math.min(9, Math.round((w * d) / 130) + 1), brick = b.style === 2 || b.style === 6;
        if (b.style !== 3 && !b.station && r(13) < 0.13 && w > 12 && d > 12) { const ex = D.nx ? D.nx * (w / 2 - 2.4) : 0, ez = D.nz ? D.nz * (d / 2 - 2.4) : 0; used.push({ x: cx + ex, z: cz + ez }); put('billboard', item(cx + ex, -0.61, cz + ez, face, 1, { b, y: b.h })); }
        if (brick && b.h > 9 && r(14) < 0.4) roofPut('watertower', cx + (r(15) - 0.5) * inX * 1.5, cz + (r(16) - 0.5) * inZ * 1.5, r(17) * 1.5, 0.95, 5);
        if (b.style !== 3) roofPut('stairhut', cx + (r(18) - 0.5) * inX * 1.6, cz + (r(19) - 0.5) * inZ * 1.6, ((r(40) * 4) | 0) * Math.PI / 2, 1, 4.5);
        for (let k = 0; k < n; k++) {
          const x = cx + (r(50 + k * 4) - 0.5) * 2 * inX, z = cz + (r(51 + k * 4) - 0.5) * 2 * inZ, q = r(52 + k * 4), yaw = ((r(53 + k * 4) * 4) | 0) * Math.PI / 2;
          const name = b.style === 3 ? (q < 0.5 ? 'skylight' : q < 0.8 ? 'turbine' : 'ac') : q < 0.38 ? 'ac' : q < 0.55 ? 'vent' : q < 0.68 ? 'skylight' : q < 0.78 ? 'turbine' : q < 0.88 ? 'solar' : q < 0.95 ? 'dish' : 'antenna';
          roofPut(name, x, z, yaw, name === 'dish' ? 0.9 : name === 'ac' ? 1.15 : 1, name === 'vent' || name === 'turbine' ? 1.8 : 3.4);
        }
      }
      if (b.place) placeFront(b, put, face, clear);
      // shopfronts: awnings over the windows and door, a sign above
      if ((use === 'shop' || use === 'restaurant') && D && D.wx !== undefined) {
        const col = AWN[(r(60) * AWN.length) | 0];
        const aw = (x, z, nx, nz, wd) => put('awning', { x, z, m: mat4(x + nx * 0.02, 2.62, z + nz * 0.02, Math.atan2(nx, nz), wd, 1, 1), b, c: col });
        aw(D.wx, D.wz, D.nx, D.nz, 2.3);
        for (const q of winsOf(b)) if (q.w > 2) aw(q.x, q.z, q.nx, q.nz, q.w + 0.5);
        if (b.h > 4.4 && !b.place) { const L = use === 'shop' ? 0 : SHOP.length, k = L + ((r(61) * (use === 'shop' ? SHOP.length : FOOD.length)) | 0); signs.push({ x: D.wx, z: D.wz, m: mat4(D.wx + D.nx * 0.06, 4.0, D.wz + D.nz * 0.06, face, 3.6, 0.9, 1), b, k }); }
      }
      if (use === 'warehouse' && r(62) < 0.8) { const x = D.x + D.nz * 6, z = D.z - D.nx * 6; if (!insideBuilding(x, z, 1.4)) put('dumpster', item(x, 0, z, face, 1)); }
    }
  }
  // ---- parked cars ----
  const PAL = [[0.74, 0.73, 0.69], [0.16, 0.16, 0.18], [0.5, 0.51, 0.52], [0.46, 0.18, 0.15], [0.22, 0.29, 0.4], [0.8, 0.79, 0.76], [0.34, 0.38, 0.32], [0.56, 0.44, 0.28], [0.36, 0.45, 0.46]];
  C.parked.forEach((c, i) => {
    const q = hs(i, 5), type = q < 0.36 ? 'sedan' : q < 0.6 ? 'hatch' : q < 0.8 ? 'suv' : q < 0.92 ? 'pickup' : 'van';
    put('car:' + type, item(c.x, 0, c.z, c.yaw, 1, { c: PAL[(hs(i, 6) * PAL.length) | 0] }));
  });

  // ---- the police stations: the sign, the lamps, the flag, the mast, and cars waiting outside ----
  for (const b of C.special.stations || []) {
    const D = b.door; if (!D || D.wx === undefined) continue; const f = Math.atan2(D.nx, D.nz), tx = D.nz, tz = -D.nx, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    put('pdsign', item(D.wx + D.nx * 0.02, 3.0, D.wz + D.nz * 0.02, f, b.station.hq ? 1.5 : 1, { b }));
    for (const s of [-1, 1]) put('pdlamp', item(D.wx + D.nx * 1.1 + tx * s * 1.9, 0, D.wz + D.nz * 1.1 + tz * s * 1.9, f));
    put('flagpole', item(D.wx + D.nx * 1.6 + tx * 5, 0, D.wz + D.nz * 1.6 + tz * 5, f)); put('policeroof', item(cx, 0.02, cz, f, Math.min(1.5, (Math.abs(D.nx) > 0.5 ? b.z1 - b.z0 : b.x1 - b.x0) / 15), { b, y: b.h - 0.55 })); put('radiomast', item(cx - D.nx * 3 + tx * 3, -0.61, cz - D.nz * 3 + tz * 3, f, 0.9, { b, y: b.h }));
    for (const s of [-13, -8.4, 9.4, 14]) { const x = D.wx + D.nx * 3.6 + tx * s, z = D.wz + D.nz * 3.6 + tz * s, lot = C.lots[b.lot]; if (x > lot.x0 + 1 && x < lot.x1 - 1 && z > lot.z0 + 1 && z < lot.z1 - 1 && !insideBuilding(x, z, 1.2)) put('car:police', item(x, 0, z, f + Math.PI / 2, 1, { c: [0.8, 0.8, 0.78] })); }
  }
  // ---- what turns up as it all comes apart: each piece has its own moment, and some are cleared or wrecked later ----
  const ap = (name, x, z, yaw, s, from, to = 99, extra) => put(name, item(x, 0, z, yaw, s, { from, to, lv: 0, ...extra }));
  for (const lot of C.lots) {
    if (lot.kind === 'river') continue; const h = (k) => hs(lot.id * 211 + 5, k), free = (x, z, r) => !insideBuilding(x, z, r) && clear(x, z, r, doors), W_ = lot.x1 - lot.x0, H_ = lot.z1 - lot.z0;
    for (let k = 0; k < 26; k++) { // along the pavements
      const q = (h(k * 5) * 4) | 0, t = 12 + h(k * 5 + 1) * ((q < 2 ? W_ : H_) - 24), o = 3.4 + h(k * 5 + 2) * 2.2, x = q < 2 ? lot.x0 + t : q === 2 ? lot.x0 + o : lot.x1 - o, z = q < 2 ? (q ? lot.z1 - o : lot.z0 + o) : lot.z0 + t, r = h(k * 5 + 3), u = h(k * 5 + 4), yaw = Math.floor(u * 4) * Math.PI / 2 + (u - 0.5);
      if (!free(x, z, 1.7)) continue;
      if (r < 0.2) ap('luggage', x, z, yaw, 1, 1.0 + u, 2.9); else if (r < 0.3) ap('trashcan_s2', x, z, yaw, 1, 0.8 + u, 99); else if (r < 0.46) ap('sheets', x, z, yaw, 1, 1.2 + u * 0.8, 3.0); else if (r < 0.56) ap('bodybags', x, z, yaw, 1, 1.4 + u * 0.8);
      else if (r < 0.78) ap('bodies_a', x, z, yaw, 1, 1.7 + u * 1.3); else if (r < 0.88) ap('bodies_b', x, z, yaw, 1, 2.1 + u * 1.2); else if (r < 0.94) ap('rubble', x, z, yaw, 1, 2.2 + u); else ap('firebarrel', x, z, yaw, 1, 1.3 + u * 0.6, 3.1);
    }
    for (let k = 0; k < 9; k++) { // out in the road, clear of the crossings
      const q = (h(200 + k * 4) * 4) | 0, t = 20 + h(201 + k * 4) * ((q < 2 ? W_ : H_) - 40), o = -(1.5 + h(202 + k * 4) * 6), x = q < 2 ? lot.x0 + t : q === 2 ? lot.x0 + o : lot.x1 - o, z = q < 2 ? (q ? lot.z1 - o : lot.z0 + o) : lot.z0 + t, u = h(203 + k * 4);
      if (k < 6) ap(u < 0.6 ? 'bodies_a' : 'bodies_b', x, z, u * 6.28, 1, 2.0 + u * 1.4);
    }
    for (let k = 0; k < 40; k++) { // rubbish nobody collects: thick along the kerb, some of it blown into the road
      const q = (h(400 + k * 5) * 4) | 0, t = 9 + h(401 + k * 5) * ((q < 2 ? W_ : H_) - 18), road = h(402 + k * 5) < 0.42, o = road ? -(0.6 + h(403 + k * 5) * 5.4) : 0.7 + h(403 + k * 5) * 4.4, x = q < 2 ? lot.x0 + t : q === 2 ? lot.x0 + o : lot.x1 - o, z = q < 2 ? (q ? lot.z1 - o : lot.z0 + o) : lot.z0 + t, u = h(404 + k * 5), r = fr(u * 9.7), from = 0.8 + fr(u * 31.3) * 1.5;
      if (!road && !free(x, z, 1.6)) continue;
      ap(road ? (r < 0.42 ? 'trash_b' : r < 0.72 ? 'carparts' : r < 0.82 ? 'carttip' : r < 0.92 ? 'luggage' : 'doorfall') : r < 0.36 ? 'trash_a' : r < 0.66 ? 'trash_b' : r < 0.76 ? 'bikes' : r < 0.84 ? 'carttip' : r < 0.93 ? 'smashfront' : 'rubble', x, z, u * 6.28, 0.9 + u * 0.3, from);
    }
    const sd = (h(300) * 4) | 0, bx = sd < 2 ? lot.cx + (h(301) - 0.5) * W_ * 0.4 : sd === 2 ? lot.x0 + 2.6 : lot.x1 - 2.6, bz = sd < 2 ? (sd ? lot.z1 - 2.6 : lot.z0 + 2.6) : lot.cz + (h(301) - 0.5) * H_ * 0.4, byaw = sd < 2 ? Math.PI / 2 : 0;
    if (h(302) < 0.6 && free(bx, bz, 2.4)) { const f0 = 0.9 + h(303) * 0.5, f1 = 2.0 + h(304) * 0.8; ap('blockade', bx, bz, byaw, 1, f0, f1); ap('blockade_x', bx, bz, byaw, 1, f1); }
    for (let k = 0; k < 4; k++) { const x = lot.ix0 + 5 + h(320 + k * 3) * (lot.ix1 - lot.ix0 - 10), z = lot.iz0 + 5 + h(321 + k * 3) * (lot.iz1 - lot.iz0 - 10), r = h(322 + k * 3); if (!free(x, z, 4.2)) continue; if (lot.ground === 'plaza' || lot.ground === 'grass') ap(r < 0.35 ? 'triage' : 'tentcamp', x, z, r * 6.28, r < 0.35 ? 1.2 : 1, 1.0 + r * 0.6, 2.7 + r); else ap(r < 0.5 ? 'tapeline' : 'qsign', x, z, r * 6.28, 1, 0.6 + r * 0.7, 2.9); }
  }
  for (const b of C.buildings) { // what comes out of a broken front
    if (!b.draw || b.channel || !b.door || b.door.wx === undefined) continue; const r = (k) => hs(b.id * 59 + 3, k), D = b.door, f = Math.atan2(D.nx, D.nz);
    if (r(1) < 0.6) ap(r(2) < 0.5 ? 'doorfall' : 'trash_b', D.wx + D.nx * 2.3 + D.nz * (r(3) - 0.5) * 2, D.wz + D.nz * 2.3 - D.nx * (r(3) - 0.5) * 2, f + (r(4) - 0.5), 1, 1.9 + r(5) * 0.8);
    winsOf(b).forEach((w, k) => { if (r(k + 10) < (w.w > 2 ? 0.75 : 0.3)) ap('smashfront', w.x + w.nx * 0.35, w.z + w.nz * 0.35, Math.atan2(w.nx, w.nz), w.w > 2 ? 1 : 0.7, 1.35 + r(k + 40) * 1.1); });
  }
  for (const b of C.buildings) { // boards over the windows, and a call for help from the roof
    if (!b.draw || b.channel) continue; const r = (k) => hs(b.id * 77 + 9, k);
    winsOf(b).forEach((w, k) => { if (r(k) < 0.62) put('boards', { x: w.x, z: w.z, m: mat4(w.x + w.nx * 0.06, w.y + w.h / 2, w.z + w.nz * 0.06, Math.atan2(w.nx, w.nz), w.w / 1.45, w.h / 1.15, 1), b, win: w, from: 0.75 + r(k + 90) * 1.0, to: 2.3 + r(k + 60) * 1.8, lv: 0 }); });
    if (b.style !== 4 && b.style !== 3 && b.h > 5 && b.x1 - b.x0 > 11 && b.z1 - b.z0 > 11 && r(200) < 0.3) put('helpsheet', item((b.x0 + b.x1) / 2 + (r(201) - 0.5) * 4, -0.58, (b.z0 + b.z1) / 2 + (r(202) - 0.5) * 4, Math.floor(r(203) * 4) * Math.PI / 2, 1, { b, y: b.h, from: 1.5 + r(204), to: 99, lv: 0 }));
  }

  // ---- hand it all to the renderer ----
  const ROOF = new Set(['ac', 'vent', 'turbine', 'watertower', 'stairhut', 'skylight', 'dish', 'antenna', 'solar', 'billboard', 'chimney', 'radiomast', 'helpsheet', 'policeroof', 'fireroof', 'gunsign', 'marketsign']);
  const FARH = { tree_a: 430, tree_b: 430, tree_c: 430, tree_d: 430, tree_e: 430, palm: 430, cypress: 430, streetlamp: 430, watertower: 430, billboard: 430, stairhut: 430, ac: 430, pool: 430, shed: 430, busstop: 430, porch: 430, dumpster: 400, helpsheet: 600, pdsign: 430, radiomast: 430, blockade: 430, blockade_x: 430, triage: 430, trash_a: 330, trash_b: 330, firesign: 430, firebay: 430, gunsign: 430, marketsign: 430, fireroof: 600, policeroof: 600 };
  for (const name in G) {
    for (const it of G[name]) { it.j = hp(it.x + 3.3, it.z - 1.7); it.st = 0; if (it.from !== undefined) staged.push(it); }
    const car = name.startsWith('car:'), base = car ? name.slice(4) : name;
    if (hasModel(base + '_s1') || (car && hasModel(base + '_s2'))) { // four versions of the same thing, one shown at a time
      for (const it of G[name]) if (it.from === undefined) staged.push(it);
      for (let n = 0; n < 4; n++) {
        const m = n === 0 ? base : hasModel(base + '_s' + n) ? base + '_s' + n : n === 3 ? base + '_s2' : base, parts = [];
        const lo = car && n === 0 && hasModel(base + '_lo', 'D'); if (hasModel(m, 'P')) parts.push({ g: meshGeo(m, 'P'), gl: lo ? meshGeo(base + '_lo', 'P') : null, paint: true }); if (hasModel(m, 'D')) parts.push({ g: meshGeo(m, 'D'), gl: lo ? meshGeo(base + '_lo', 'D') : null });
        sets.push(new Scatter(grp, G[name], parts, { stage: n, maxH: car ? 430 : FARH[name] || 260, loH: car ? 130 : undefined }));
      }
      continue;
    }
    if (name.startsWith('car:')) {
      const t = name.slice(4);
      sets.push(new Scatter(grp, G[name], [{ g: meshGeo(t, 'P'), gl: meshGeo(t + '_lo', 'P'), paint: true }, { g: meshGeo(t, 'D'), gl: meshGeo(t + '_lo', 'D') }], { loH: 130 }));
      continue;
    }
    const parts = []; if (hasModel(name, 'P')) parts.push({ g: meshGeo(name, 'P'), paint: true }); if (hasModel(name, 'D')) parts.push({ g: meshGeo(name, 'D') });
    if (!parts.length) { console.warn('no model', name); continue; }
    sets.push(new Scatter(grp, G[name], parts, { roof: ROOF.has(name), maxH: FARH[name] || 260 }));
  }
  if (gables.length) sets.push(new Scatter(grp, gables, [{ g: gableGeo(false), paint: true }], { roof: true, shingles: true, maxH: 1e9, mg: 14 }));
  if (hips.length) sets.push(new Scatter(grp, hips, [{ g: gableGeo(true), paint: true }], { roof: true, shingles: true, maxH: 1e9, mg: 14 }));
  if (signs.length) {
    const pg = new THREE.PlaneGeometry(1, 1), uvo = new Float32Array(signs.length * 2), mat = new THREE.MeshLambertMaterial({ map: signTex(), emissive: 0xffffff, emissiveIntensity: 0.12 });
    mat.emissiveMap = mat.map; RD_sign = mat;
    // one little mesh: signs are few, so they are merged with their own texture corner each
    const g = new THREE.BufferGeometry(), P = [], N = [], T = [], I = [], v = new THREE.Vector3(); signOf = [];
    signs.forEach((s, i) => { const u0 = (s.k % 2) / 2, v1 = 1 - Math.floor(s.k / 2) / 8; for (let k = 0; k < 4; k++) { v.fromBufferAttribute(pg.attributes.position, k).applyMatrix4(s.m); P.push(v.x, v.y, v.z); N.push(s.b.door.nx, 0, s.b.door.nz); T.push(u0 + pg.attributes.uv.getX(k) / 2, v1 - (1 - pg.attributes.uv.getY(k)) / 8); } const o = i * 4; I.push(o, o + 2, o + 1, o + 2, o + 3, o + 1); signOf.push(s.b); });
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I);
    signMesh = new THREE.Mesh(g, mat); signY = P.slice(); grp.add(signMesh);
  } else signMesh = null;
  // seen from high up every tree is just a soft green dot
  {
    const g = new THREE.IcosahedronGeometry(1, 0), m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), farT.length), c = new THREE.Color();
    farT.forEach(({ x, z, r, k }, i) => { m.setMatrixAt(i, mat4(x, 3.6, z, k * 6, r, r * 0.7, r)); m.setColorAt(i, c.setRGB(0.33 + k * 0.1, 0.42 + k * 0.08, 0.22)); });
    m.frustumCulled = false; m.visible = false; far = m; grp.add(m);
  }
}
let signMesh = null, signOf = [], signY = null, RD_sign = null;
// signs come down with their building
export function updateSigns(night) {
  if (!signMesh) return;
  RD_sign.emissiveIntensity = 0.1 + 0.75 * night;
  const a = signMesh.geometry.attributes.position; let ch = false;
  signOf.forEach((b, i) => { const off = b.open > 0.05 || b.collapsed || b.dst === 2; if (b._sg === off) return; b._sg = off; ch = true; for (let k = 0; k < 4; k++) a.array[(i * 4 + k) * 3 + 1] = off ? -50 : signY[(i * 4 + k) * 3 + 1]; });
  if (ch) a.needsUpdate = true;
}
function lotOf(x, z) { for (const l of C.lots) if (x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1) return l.id; return -1; }
