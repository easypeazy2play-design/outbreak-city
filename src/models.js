// Low-poly instanced models: jointed people and shaped vehicles (paint + detail meshes per type).
import * as THREE from 'three';
import { GB } from './gb.js';

const WHITE = [1, 1, 1];
const GLASS = [0.07, 0.09, 0.12];
const TIRE = [0.06, 0.06, 0.065];
const HEAD = [0.98, 0.93, 0.78];
const TAIL = [0.75, 0.06, 0.06];
const BUMP = [0.16, 0.16, 0.17];

// quad with outward-facing normal computed from geometry and a reference interior point
function q(gb, pts, col, cx = 0, cy = 0.8, cz = 0) {
  const [a, b, c] = pts;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
  const mx = (pts[0][0] + pts[2][0]) / 2 - cx, my = (pts[0][1] + pts[2][1]) / 2 - cy, mz = (pts[0][2] + pts[2][2]) / 2 - cz;
  if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; }
  gb.quad(pts, [nx, ny, nz], col);
}
const box = (gb, x0, y0, z0, x1, y1, z1, col) => gb.box(x0, y0, z0, x1, y1, z1, col);

// sloped greenhouse: windshield, rear glass, side glass (detail) + roof (paint or override)
function cabin(P, D, o) {
  const { z0, z1, zr0, zr1, yb, yr, wb, wr } = o;
  const cy = (yb + yr) / 2, cz = (z0 + z1) / 2;
  q(D, [[-wb, yb, z1], [wb, yb, z1], [wr, yr, zr1], [-wr, yr, zr1]], GLASS, 0, cy, cz);
  q(D, [[-wb, yb, z0], [wb, yb, z0], [wr, yr, zr0], [-wr, yr, zr0]], GLASS, 0, cy, cz);
  q(D, [[-wb, yb, z0], [-wb, yb, z1], [-wr, yr, zr1], [-wr, yr, zr0]], GLASS, 0, cy, cz);
  q(D, [[wb, yb, z0], [wb, yb, z1], [wr, yr, zr1], [wr, yr, zr0]], GLASS, 0, cy, cz);
  const roof = o.roofCol ? D : P;
  roof.rect(-wr, zr0, wr, zr1, yr, o.roofCol || WHITE);
  // pillars (paint) so the cabin reads as a car body
  if (!o.noPillars) {
    box(P, -wr - 0.02, yr - 0.04, zr1 - 0.08, -wr + 0.06, yr, zr1 + 0.02, WHITE);
    box(P, wr - 0.06, yr - 0.04, zr1 - 0.08, wr + 0.02, yr, zr1 + 0.02, WHITE);
  }
}
function wheels(D, W, zs, r = 0.33, w = 0.24) {
  for (const z of zs) for (const s of [-1, 1]) box(D, s * W / 2 - (s > 0 ? w : 0) + (s > 0 ? 0.04 : -0.04), 0, z - r, s * W / 2 + (s > 0 ? 0.04 : w - 0.04), r * 2, z + r, TIRE);
}
function lights(D, W, L, y, front = true, rear = true) {
  if (front) for (const s of [-1, 1]) box(D, s * W * 0.32 - 0.16, y - 0.07, L / 2 - 0.02, s * W * 0.32 + 0.16, y + 0.07, L / 2 + 0.03, HEAD);
  if (rear) for (const s of [-1, 1]) box(D, s * W * 0.34 - 0.15, y - 0.06, -L / 2 - 0.03, s * W * 0.34 + 0.15, y + 0.07, -L / 2 + 0.02, TAIL);
}
function mirrors(D, W, z, y) { for (const s of [-1, 1]) box(D, s * (W / 2 + 0.02) - 0.08, y, z - 0.07, s * (W / 2 + 0.02) + 0.08 + (s > 0 ? 0.12 : -0.12) * 0, y + 0.12, z + 0.07, BUMP); }

function sedanLike(P, D, o) {
  const { L, W, belt, cab } = o;
  box(P, -W / 2, 0.3, -L / 2, W / 2, belt, L / 2, WHITE);
  // slightly lower hood & trunk lips for shape
  box(D, -W / 2 - 0.01, 0.22, L / 2 - 0.12, W / 2 + 0.01, 0.5, L / 2 + 0.06, BUMP);
  box(D, -W / 2 - 0.01, 0.22, -L / 2 - 0.06, W / 2 + 0.01, 0.5, -L / 2 + 0.12, BUMP);
  cabin(P, D, cab);
  wheels(D, W, [L * 0.31, -L * 0.3]);
  lights(D, W, L, belt - 0.15);
  mirrors(D, W, cab.z1 - 0.1, belt);
}

export const VMODELS = {};
function model(name, build, cap) {
  const P = new GB(), D = new GB();
  build(P, D);
  VMODELS[name] = { P: P.geo(), D: D.geo(), cap };
}

model('sedan', (P, D) => sedanLike(P, D, { L: 4.5, W: 1.86, belt: 0.82, cab: { z0: -1.25, z1: 0.95, zr0: -0.7, zr1: 0.3, yb: 0.82, yr: 1.42, wb: 0.88, wr: 0.74 } }), 700);
model('suv', (P, D) => sedanLike(P, D, { L: 4.9, W: 2.0, belt: 1.05, cab: { z0: -2.25, z1: 1.05, zr0: -2.1, zr1: 0.45, yb: 1.05, yr: 1.85, wb: 0.96, wr: 0.86 } }), 450);
model('pickup', (P, D) => {
  const L = 5.4, W = 2.0;
  box(P, -W / 2, 0.3, -L / 2, W / 2, 0.98, L / 2, WHITE);
  box(D, -W / 2 + 0.12, 0.99, -L / 2 + 0.12, W / 2 - 0.12, 1.0, -0.45, [0.2, 0.2, 0.21]);
  box(D, -W / 2 - 0.01, 0.22, L / 2 - 0.12, W / 2 + 0.01, 0.5, L / 2 + 0.06, BUMP);
  cabin(P, D, { z0: -0.35, z1: 1.15, zr0: -0.3, zr1: 0.6, yb: 0.98, yr: 1.78, wb: 0.96, wr: 0.86 });
  wheels(D, W, [1.7, -1.7], 0.38, 0.28);
  lights(D, W, L, 0.8); mirrors(D, W, 1.0, 1.0);
}, 450);
model('police', (P, D) => {
  const L = 4.8, W = 1.95, belt = 0.84;
  sedanLike(P, D, { L, W, belt, cab: { z0: -1.3, z1: 0.95, zr0: -0.72, zr1: 0.32, yb: belt, yr: 1.45, wb: 0.92, wr: 0.78, roofCol: [0.96, 0.96, 0.96] } });
  // white doors
  for (const s of [-1, 1]) box(D, s * (W / 2 + 0.005) - 0.015, 0.36, -1.05, s * (W / 2 + 0.005) + 0.015, belt - 0.02, 0.95, [0.95, 0.95, 0.95]);
  box(D, -0.55, 0.2, L / 2 + 0.02, 0.55, 0.75, L / 2 + 0.22, BUMP); // push bar
}, 260);
model('swat', (P, D) => {
  const L = 6.3, W = 2.4;
  box(P, -W / 2, 0.45, -L / 2, W / 2, 1.45, L / 2, WHITE);
  box(P, -W / 2 + 0.06, 1.45, -L / 2 + 0.1, W / 2 - 0.06, 2.45, 0.7, WHITE);
  q(D, [[-1.05, 1.45, 1.6], [1.05, 1.45, 1.6], [1.0, 2.3, 0.75], [-1.0, 2.3, 0.75]], GLASS, 0, 1.6, 0);
  box(D, -1.1, 1.7, -2.6, -1.13, 2.1, 0.3, GLASS); box(D, 1.1, 1.7, -2.6, 1.13, 2.1, 0.3, GLASS);
  box(D, -0.5, 2.45, -1.4, 0.5, 2.6, -0.4, [0.08, 0.08, 0.09]); // hatch
  box(D, -1.0, 0.3, L / 2, 1.0, 1.0, L / 2 + 0.35, BUMP); // ram bar
  wheels(D, W, [1.9, -1.9], 0.48, 0.34);
  lights(D, W, L, 1.15);
}, 80);
model('amb', (P, D) => {
  const L = 6.4, W = 2.3;
  box(P, -W / 2 + 0.08, 0.4, 1.4, W / 2 - 0.08, 1.25, L / 2, WHITE);
  cabin(P, D, { z0: 1.35, z1: 2.4, zr0: 1.35, zr1: 1.9, yb: 1.25, yr: 2.0, wb: 1.05, wr: 1.0, noPillars: true });
  box(P, -W / 2, 0.4, -L / 2, W / 2, 2.75, 1.4, WHITE);
  for (const s of [-1, 1]) box(D, s * (W / 2 + 0.005) - 0.015, 1.3, -L / 2 + 0.2, s * (W / 2 + 0.005) + 0.015, 1.6, 1.3, [0.85, 0.12, 0.12]);
  box(D, -0.18, 2.76, -2.3, 0.18, 2.8, -0.9, [0.85, 0.12, 0.12]); box(D, -0.7, 2.76, -1.78, 0.7, 2.8, -1.42, [0.85, 0.12, 0.12]);
  wheels(D, W, [2.1, -2.0], 0.38, 0.28); lights(D, W, L, 0.9);
}, 60);
model('bus', (P, D) => {
  const L = 12, W = 2.55;
  box(P, -W / 2, 0.35, -L / 2, W / 2, 3.0, L / 2, WHITE);
  for (const s of [-1, 1]) box(D, s * (W / 2 + 0.005) - 0.015, 1.65, -L / 2 + 0.4, s * (W / 2 + 0.005) + 0.015, 2.6, L / 2 - 1.2, GLASS);
  box(D, -W / 2 + 0.1, 1.2, L / 2 - 0.01, W / 2 - 0.1, 2.7, L / 2 + 0.02, GLASS);
  box(D, -W / 2 + 0.05, 3.0, -L / 2 + 0.1, W / 2 - 0.05, 3.02, L / 2 - 0.1, [0.92, 0.92, 0.9]);
  box(D, -0.8, 3.02, -3, 0.8, 3.35, 0.5, [0.75, 0.75, 0.75]);
  wheels(D, W, [4.2, -3.6], 0.5, 0.3); lights(D, W, L, 0.8);
}, 60);
model('truck', (P, D) => {
  const L = 7.6, W = 2.5;
  box(P, -W / 2, 0.55, 1.8, W / 2, 2.45, L / 2, WHITE);
  box(D, -W / 2 + 0.1, 1.6, L / 2 - 0.01, W / 2 - 0.1, 2.3, L / 2 + 0.02, GLASS);
  box(P, -W / 2, 0.55, -L / 2, W / 2, 1.1, 1.8, WHITE);
  box(D, -W / 2 - 0.02, 1.1, -L / 2, W / 2 + 0.02, 2.95, 1.7, [0.42, 0.43, 0.3]);
  for (let z = -L / 2 + 0.6; z < 1.6; z += 1.1) box(D, -W / 2 - 0.04, 2.95, z, W / 2 + 0.04, 3.0, z + 0.12, [0.33, 0.34, 0.24]);
  wheels(D, W, [2.6, -1.2, -2.6], 0.5, 0.32); lights(D, W, L, 1.0);
}, 80);
model('tank', (P, D) => {
  const L = 8, W = 3.7;
  box(P, -W / 2 + 0.5, 0.5, -L / 2, W / 2 - 0.5, 1.6, L / 2, WHITE);
  q(P, [[-W / 2 + 0.5, 1.6, L / 2], [W / 2 - 0.5, 1.6, L / 2], [W / 2 - 0.5, 1.0, L / 2 + 0.8], [-W / 2 + 0.5, 1.0, L / 2 + 0.8]], WHITE, 0, 0.8, 0);
  for (const s of [-1, 1]) box(D, s * W / 2 - (s > 0 ? 0.62 : 0), 0, -L / 2 - 0.2, s * W / 2 + (s > 0 ? 0 : 0.62), 1.15, L / 2 + 0.5, [0.17, 0.17, 0.15]);
  box(P, -1.4, 1.6, -2.2, 1.4, 2.5, 1.2, WHITE);
  box(P, -0.18, 1.95, 1.2, 0.18, 2.3, 6.2, WHITE);
  box(D, -0.45, 2.5, -1.4, 0.15, 2.65, -0.7, [0.2, 0.21, 0.15]);
}, 16);
model('humvee', (P, D) => {
  // wide, low, boxy: flat hood sloping down at the front, upright windshield, flat roof with a turret ring
  const L = 4.9, W = 2.3, G = [0.2, 0.21, 0.16];
  box(P, -W / 2, 0.45, -L / 2, W / 2, 1.15, L / 2 - 0.1, WHITE);
  q(P, [[-W / 2 + 0.05, 1.15, 0.7], [W / 2 - 0.05, 1.15, 0.7], [W / 2 - 0.05, 0.95, L / 2], [-W / 2 + 0.05, 0.95, L / 2]], WHITE, 0, 0.5, 0);
  box(P, -W / 2 + 0.08, 1.15, -L / 2 + 0.15, W / 2 - 0.08, 1.9, 0.7, WHITE);
  box(D, -W / 2 + 0.16, 1.25, 0.69, W / 2 - 0.16, 1.82, 0.73, GLASS);
  for (const s of [-1, 1]) for (const z of [-1.2, 0.1]) box(D, s * (W / 2 - 0.08) - 0.02, 1.3, z, s * (W / 2 - 0.08) + 0.02, 1.75, z + 0.95, GLASS);
  box(D, -0.62, 1.9, -0.95, 0.62, 2.02, 0.25, G); // turret ring
  box(D, -W / 2 - 0.03, 0.35, L / 2 - 0.25, W / 2 + 0.03, 0.75, L / 2 + 0.08, BUMP); // bumper / brush guard
  for (const s of [-1, 1]) box(D, s * W / 2 - (s > 0 ? 0.22 : 0) , 0.6, -L / 2 + 0.3, s * W / 2 + (s > 0 ? 0 : 0.22), 0.65, L / 2 - 0.35, G);
  wheels(D, W, [1.55, -1.55], 0.46, 0.34); lights(D, W, L - 0.1, 0.95);
}, 40);
model('heli', (P, D) => {
  box(P, -1.1, -0.9, -2.2, 1.1, 1.0, 2.0, WHITE);
  q(D, [[-1.05, 0.2, 2.0], [1.05, 0.2, 2.0], [0.9, 1.0, 1.0], [-0.9, 1.0, 1.0]], GLASS, 0, 0, 0);
  box(P, -0.25, 0.0, -7, 0.25, 0.5, -2.2, WHITE);
  box(P, -1.4, 0.1, -6.9, 1.4, 0.2, -6.4, WHITE);
  box(D, -1.2, -1.3, -1.8, -1.05, -1.15, 1.8, TIRE); box(D, 1.05, -1.3, -1.8, 1.2, -1.15, 1.8, TIRE);
  box(D, -0.3, 1.0, -0.3, 0.3, 1.3, 0.3, BUMP);
}, 8);
model('jet', (P, D) => {
  box(P, -0.8, -0.6, -7.5, 0.8, 0.6, 7.5, WHITE);
  q(P, [[-6.5, 0, -3.5], [6.5, 0, -3.5], [0.8, 0, 2.5], [-0.8, 0, 2.5]], WHITE, 0, -1, 0);
  q(P, [[-6.5, 0, -3.5], [6.5, 0, -3.5], [0.8, 0, 2.5], [-0.8, 0, 2.5]], WHITE, 0, 1, 0);
  box(P, -2.6, -0.05, -7.4, 2.6, 0.05, -5.8, WHITE); box(P, -0.06, 0, -7.4, 0.06, 2.2, -5.8, WHITE);
  box(D, -0.45, 0.6, 2.5, 0.45, 0.95, 5.2, GLASS);
}, 8);
model('barrier', (P, D) => {
  box(P, -0.3, 0, -1.2, 0.3, 0.85, 1.2, WHITE);
  box(D, -0.32, 0.55, -1.1, 0.32, 0.7, 1.1, [0.9, 0.45, 0.1]);
}, 80);

// Humvee turret: gun shield and machine gun, pivot at the ring centre, barrel along +z
export function turretGeo() {
  const g = new GB(), M = [0.13, 0.13, 0.12], S = [0.3, 0.32, 0.24];
  g.box(-0.55, 0, 0.35, 0.55, 0.55, 0.42, S); // front shield
  for (const s of [-1, 1]) g.box(s * 0.55 - 0.03, 0, -0.1, s * 0.55 + 0.03, 0.45, 0.4, S);
  g.box(-0.08, 0.38, -0.2, 0.08, 0.52, 0.5, M); // receiver
  g.box(-0.035, 0.42, 0.5, 0.035, 0.48, 1.45, M); // barrel
  g.box(-0.12, 0.3, -0.05, -0.04, 0.42, 0.1, [0.2, 0.25, 0.15]); // ammo can
  return g.geo();
}
// rotor + doors + lightbar
export function rotorGeo() { const g = new GB(); box(g, -6, 0, -0.18, 6, 0.06, 0.18, WHITE); box(g, -0.18, 0, -6, 0.18, 0.06, 6, WHITE); return g.geo(); }
export function doorGeo() { const g = new GB(); box(g, -0.05, 0.38, -1.0, 0.05, 0.95, 0, WHITE); return g.geo(); }

// ---------- people (meters; facing +z; parts hang from joints) ----------
export const PJ = { hipX: 0.1, hipY: 0.88, shX: 0.31, shY: 1.42 };
export function personGeos() {
  const leg = new GB(); box(leg, -0.085, -0.86, -0.1, 0.085, 0, 0.1, WHITE); box(leg, -0.085, -0.88, -0.1, 0.085, -0.8, 0.16, [0.35, 0.35, 0.35]);
  const torso = new GB(); box(torso, -0.22, 0.84, -0.13, 0.22, 1.36, 0.13, WHITE); box(torso, -0.28, 1.3, -0.15, 0.28, 1.47, 0.15, WHITE);
  const arm = new GB(); box(arm, -0.06, -0.5, -0.07, 0.06, 0.04, 0.07, WHITE); box(arm, -0.055, -0.64, -0.06, 0.055, -0.5, 0.06, [1.0, 0.82, 0.68]);
  const head = new GB(); box(head, -0.12, 1.47, -0.13, 0.12, 1.73, 0.13, WHITE);
  const hair = new GB(); box(hair, -0.135, 1.68, -0.15, 0.135, 1.78, 0.12, WHITE); box(hair, -0.135, 1.52, -0.15, 0.135, 1.7, -0.1, WHITE);
  const cap = new GB(); box(cap, -0.145, 1.68, -0.15, 0.145, 1.8, 0.14, WHITE); box(cap, -0.12, 1.69, 0.14, 0.12, 1.72, 0.27, WHITE);
  const gun = new GB(); box(gun, -0.035, -0.82, -0.05, 0.035, -0.5, 0.05, [0.12, 0.12, 0.13]); box(gun, -0.03, -0.62, 0.05, 0.03, -0.54, 0.12, [0.12, 0.12, 0.13]);
  const shield = new GB(); box(shield, -0.45, 0.35, 0.36, 0.45, 1.55, 0.42, WHITE);
  return { leg: leg.geo(), torso: torso.geo(), arm: arm.geo(), head: head.geo(), hair: hair.geo(), cap: cap.geo(), gun: gun.geo(), shield: shield.geo() };
}

// ---------------- street barriers (length along +Z, facing ±X, sitting on y=0) ----------------
export function barrierGeo(type) {
  const g = new GB();
  const B = (x0, y0, z0, x1, y1, z1, c) => g.box(x0, y0, z0, x1, y1, z1, c);
  if (type === 'saw') {
    const L = 1.2, wht = [0.95, 0.95, 0.93], blu = [0.12, 0.25, 0.62], leg = [0.55, 0.55, 0.55];
    // two striped boards
    for (const [y0, y1] of [[0.74, 1.02], [0.36, 0.56]]) {
      const n = 8;
      for (let k = 0; k < n; k++) { const z0 = -L + (2 * L * k) / n, z1 = -L + (2 * L * (k + 1)) / n; B(-0.025, y0, z0, 0.025, y1, z1, k % 2 ? blu : wht); }
    }
    // top rail, visible from above
    for (let k = 0; k < 8; k++) { const z0 = -L + (2 * L * k) / 8, z1 = -L + (2 * L * (k + 1)) / 8; B(-0.1, 1.02, z0, 0.1, 1.07, z1, k % 2 ? blu : wht); }
    // folding A-frame legs near each end
    for (const z of [-L + 0.22, L - 0.22]) {
      g.addGeo(new THREE.BoxGeometry(0.05, 1.08, 0.06), new THREE.Matrix4().compose(new THREE.Vector3(0.17, 0.52, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.33), new THREE.Vector3(1, 1, 1)), leg);
      g.addGeo(new THREE.BoxGeometry(0.05, 1.08, 0.06), new THREE.Matrix4().compose(new THREE.Vector3(-0.17, 0.52, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.33), new THREE.Vector3(1, 1, 1)), leg);
    }
  } else if (type === 'fence') {
    const L = 1.25, st = [0.62, 0.64, 0.66], dk = [0.42, 0.43, 0.45];
    B(-0.06, 1.04, -L, 0.06, 1.1, L, st); B(-0.03, 0.12, -L, 0.03, 0.18, L, st);
    B(-0.035, 0.0, -L, 0.035, 1.1, -L + 0.06, st); B(-0.035, 0.0, L - 0.06, 0.035, 1.1, L, st);
    for (let z = -L + 0.16; z < L - 0.1; z += 0.13) B(-0.012, 0.18, z - 0.012, 0.012, 1.04, z + 0.012, st);
    for (const z of [-L + 0.03, L - 0.03]) B(-0.3, 0.0, z - 0.04, 0.3, 0.05, z + 0.04, dk); // flat feet
  } else if (type === 'wall') {
    // concrete T-wall: wide footing, tall slab, painted quarantine band
    const c = [0.72, 0.71, 0.68], d = [0.6, 0.59, 0.56], red = [0.72, 0.14, 0.1], ylw = [0.9, 0.72, 0.12];
    B(-0.75, 0, -1.48, 0.75, 0.32, 1.48, d);
    B(-0.17, 0.32, -1.48, 0.17, 3.6, 1.48, c);
    B(-0.19, 2.55, -1.49, 0.19, 2.95, 1.49, red);
    for (let k = 0; k < 6; k++) { const z0 = -1.48 + k * 0.5; B(-0.19, 1.0, z0, 0.19, 1.2, z0 + 0.25, ylw); }
    B(-0.3, 3.58, -1.48, 0.3, 3.7, 1.48, red); // painted top edge, the part you see from above
  } else {
    // concrete jersey barrier: extruded profile
    const s = new THREE.Shape();
    s.moveTo(-0.32, 0); s.lineTo(0.32, 0); s.lineTo(0.32, 0.08); s.lineTo(0.17, 0.3); s.lineTo(0.1, 0.95); s.lineTo(-0.1, 0.95); s.lineTo(-0.17, 0.3); s.lineTo(-0.32, 0.08); s.closePath();
    const eg = new THREE.ExtrudeGeometry(s, { depth: 3.0, bevelEnabled: false });
    g.addGeo(eg, new THREE.Matrix4().makeTranslation(0, 0, -1.5), [0.8, 0.79, 0.76]);
    B(-0.11, 0.6, -1.45, 0.11, 0.7, 1.45, [0.85, 0.55, 0.15]); // reflective stripe
  }
  return g.geo();
}

// unit cube on the ground (y 0..1), vertex-coloured white, for doors and furniture
export function unitBox() { const g = new GB(); g.box(-0.5, 0, -0.5, 0.5, 1, 0.5, [1, 1, 1]); return g.geo(); }
