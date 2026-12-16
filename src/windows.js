// Ground-floor windows: real frames and glass on every building, lit at night while people are inside.
// Infected smash the glass, then tear at whatever is behind it. People inside board them up (planks, loud,
// strong) or brace them with tall furniture (quiet, weaker) - or leave them and pull back.
import * as THREE from 'three';
import { GB } from './gb.js';
import { C, insideBuilding } from './city.js';
import { W, addNoise } from './state.js';
import { sfx } from './audio.js';
import { useOf } from './interiors.js';
import { zombiesNear, A, ST, RO } from './sim.js';

const hash = (a) => { a = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b); a ^= a >>> 13; a = Math.imul(a, 0xc2b2ae35); a ^= a >>> 16; return (a >>> 0) / 4294967296; };
export const PLANK_HP = 26;

// window size and spacing by building style (0 glass, 1 concrete, 2 brick, 3 warehouse, 4 house, 5, 6 stucco)
function spec(b) {
  const u = useOf(b);
  if (u === 'shop' || u === 'restaurant') return { w: 2.4, h: 1.9, y: 0.45, gap: 7 };
  if (b.style === 3) return { w: 1.4, h: 0.9, y: 1.9, gap: 18 };
  if (b.style === 4) return { w: 1.25, h: 1.15, y: 0.95, gap: 6 };
  if (b.style === 0) return { w: 2.2, h: 1.8, y: 0.5, gap: 8 };
  return { w: 1.4, h: 1.3, y: 0.9, gap: 8 };
}

export function winsOf(b) {
  if (b.win) return b.win;
  b.win = [];
  if (!b.draw || !b.door || b.channel) return b.win;
  const s = spec(b), d = b.door;
  const walls = [
    [b.x0, b.z0, b.x1, b.z0, 0, -1], [b.x1, b.z1, b.x0, b.z1, 0, 1],
    [b.x0, b.z1, b.x0, b.z0, -1, 0], [b.x1, b.z0, b.x1, b.z1, 1, 0],
  ];
  let k = 0;
  for (const [ax, az, bx, bz, nx, nz] of walls) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.floor((L - 1.6) / s.gap);
    if (n < 1) continue;
    const off = (L - (n - 1) * s.gap) / 2;
    for (let q = 0; q < n; q++) {
      const t = (off + q * s.gap) / L, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      if ((x - d.x) ** 2 + (z - d.z) ** 2 < (s.w / 2 + 1.6) ** 2) continue;
      // walls up against another building have no windows
      if (insideBuilding(x + nx * 0.8, z + nz * 0.8, 0)) continue;
      if (hash(b.id * 977 + q * 31 + Math.round(nx * 3 + nz * 7)) < 0.3) continue; // not every bay has one
      const hp = (s.w > 2 ? 9 : 6);
      b.win.push({ k: k++, x, z, nx, nz, w: s.w, h: s.h, y: s.y, st: 0, hp, planks: 0, php: PLANK_HP, maxPl: s.h > 1.5 ? 5 : 3,
        brace: null, bhp: 0, bmax: 1, bang: 0, plan: null, r: hash(b.id * 131 + k) });
    }
  }
  return b.win;
}
export const winOpen = (w) => w.st === 1 && w.planks === 0 && !w.brace;
export const winGuarded = (w) => w.planks > 0 || !!w.brace;

// something hits a window. Returns true once there is nothing left between the infected and the room.
export function hitWindow(b, w, dmg) {
  w.bang = 0.6; b.bang = Math.max(b.bang || 0, 0.4);
  if (w.planks > 0) {
    w.php -= dmg;
    if (Math.random() < dmg * 0.3) sfx('woodHit', w.x, w.z, 0.55);
    if (w.php <= 0) { w.planks--; w.php = PLANK_HP; sfx('wood', w.x, w.z, 0.8); W.dirtyWin = true; }
    return false;
  }
  if (w.st === 0) {
    w.hp -= dmg;
    if (w.hp <= 0) { w.st = 1; w.brokeT = W.t; sfx('glass', w.x, w.z, 0.9); addNoise(w.x, w.z, 40, 2, 1); W.dirtyWin = true; }
    else if (Math.random() < dmg * 0.25) sfx('window', w.x, w.z, 0.4);
    return false;
  }
  if (w.brace) {
    w.bhp -= dmg;
    if (Math.random() < dmg * 0.3) sfx('thud', w.x, w.z, 0.5);
    w.slide = Math.min(0.8, 1 - w.bhp / w.bmax);
    if (w.bhp <= 0) {
      const it = w.brace.item;
      if (it) { it.st = 'top'; it.roll = Math.PI / 2 * (w.r < 0.5 ? 1 : -1); it.y = (it.h || 1) * 0.25; it.x -= w.nx * 0.9; it.z -= w.nz * 0.9; it.bar = null; }
      w.brace = null; w.slide = 0; sfx('crash', w.x, w.z, 0.7); W.dirtyWin = true;
    }
    return false;
  }
  return w.st === 1;
}

export function boardWindow(b, w, n = 1) {
  w.planks = Math.min(w.maxPl, w.planks + n); w.php = PLANK_HP; W.dirtyWin = true;
  addNoise(w.x, w.z, 45, 2, 0); sfx('woodHit', w.x, w.z, 0.7);
}
export function braceWindow(b, w, item, str) {
  w.brace = { item, str }; w.bmax = w.bhp = 40 + str * 260; w.slide = 0; W.dirtyWin = true;
  if (item) item.bar = w;
  sfx('drag', w.x, w.z, 0.5);
}

// people inside deal with windows when nobody is looking (the X-ray scene does it visibly instead)
let acc = 0;
export function updateWindows(dt) {
  acc += dt; if (acc < 0.5) return; const step = acc; acc = 0;
  const night = W.night > 0.5;
  // weapon lights sweeping the dark: the infected see them from a long way off
  if (night) for (let n = 0; n < 24; n++) {
    const i = (Math.random() * A.n) | 0;
    if (A.st[i] !== ST.ALIVE || A.role[i] === RO.CIV || Math.random() > 0.5) continue;
    if (W.noises.length > 140) W.noises.shift();
    W.noises.push({ x: A.x[i] + Math.sin(A.h[i]) * 6, z: A.z[i] + Math.cos(A.h[i]) * 6, r: 26, ttl: 1.2, scary: 0, light: 1, kind: 'light' });
  }
  for (const b of C.buildings) {
    if (!b.win || !b.win.length) { if (b.draw && b.occ > 0 && W.phase >= 2 && !b.win) winsOf(b); if (!b.win) continue; }
    for (const w of b.win) if (w.bang > 0) w.bang -= step;
    // lights: occupied places glow after dark unless they've learned to sit in the dark
    const hasPow = (C.lots[b.lot] ? C.lots[b.lot].power : 1) > 0 || b.strong || b.hospital;
    // a generator running somewhere with the grid down: heard as well as seen
    if (!((C.lots[b.lot] ? C.lots[b.lot].power : 1) > 0) && (b.strong || b.hospital) && b.dst === 0 && Math.random() < step * 0.2) addNoise((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 35, 1.5, 0);
    if (night && hasPow && b.occ > 0 && !b.dark && b.dst === 0 && Math.random() < step * 0.12 && zombiesNear((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 40) > 0) {
      if (W.noises.length > 140) W.noises.shift();
      W.noises.push({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, r: 30, ttl: 1.5, scary: 0, light: 1, kind: 'light' });
    }
    if (b.occ <= 0 || b.dst === 1) continue;
    const near = b.bang > 0 || (W.phase >= 3 && b.barr > 0.3);
    if (!b.dark && W.phase >= 3 && (b.bang > 0 || b.barr > 0.5) && hash(b.id * 7 + 3) < 0.65) b.dark = true;
    if (W.t - (b.scT || -99) < 2) continue; // the visible scene is handling it
    if (b.barr > 0.6 && (b.doorPl || 0) < 2 && W.phase >= 3 && Math.random() < step * 0.05) { b.doorPl = (b.doorPl || 0) + 1; addNoise(b.door.x, b.door.z, 45, 1.5, 0); }
    for (const w of b.win) {
      if (winGuarded(w) && (w.planks >= w.maxPl || w.brace)) continue;
      if (!near && !(w.st === 1)) continue;
      // decide once what to do about this window
      if (!w.plan) w.plan = planFor(b, w);
      if (w.plan === 'leave') continue;
      w.wt = (w.wt || 0) + step * Math.min(2, 0.4 + b.occ / 8);
      if (w.plan === 'board' && w.wt > 5) { w.wt = 0; boardWindow(b, w, 1); }
      else if (w.plan === 'brace' && w.wt > 7) { w.wt = 0; braceWindow(b, w, null, 0.2); }
    }
  }
}
// board (loud, strong, needs wood), brace (quiet, needs something tall), or leave it and pull back
export function planFor(b, w) {
  const r = Math.random();
  const zNear = b.bang > 0;
  const pb = zNear ? 0.35 : 0.6, pr = zNear ? 0.45 : 0.3;
  return r < pb ? 'board' : r < pb + pr ? 'brace' : 'leave';
}

// ---------- drawing ----------
let frameM, glassM, litM, holeM, plankM, braceM, shardM;
const CAP = 3200;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _e = new THREE.Euler();
function frameGeo() {
  // unit window 1.6 x 1.3, frame faces +z, centred on x, bottom at y=0
  const g = new GB(), c = [0.82, 0.82, 0.8], cd = [0.55, 0.55, 0.53], w = 0.8, h = 1.3, t = 0.07;
  g.box(-w - t, -t, 0, w + t, 0, 0.1, cd);               // sill
  g.box(-w - t, -0.03, 0, w + t, 0.02, 0.16, cd);           // sill lip
  g.box(-w - t, h, 0, w + t, h + t, 0.06, c);               // head
  g.box(-w - t, 0, 0, -w, h, 0.06, c); g.box(w, 0, 0, w + t, h, 0.06, c); // jambs
  g.box(-0.025, 0, 0, 0.025, h, 0.04, c);                  // mullion
  g.box(-w, h * 0.62, 0, w, h * 0.62 + 0.04, 0.04, c);       // transom
  return g.geo();
}
function mk(geo, mat, grp) {
  const m = new THREE.InstancedMesh(geo, mat, CAP);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, _c.setRGB(1, 1, 1));
  m.frustumCulled = false; m.count = 0; m.receiveShadow = true; grp.add(m); return m;
}
export function initWindows(grp, furnGeo) {
  const fg = frameGeo();
  frameM = mk(fg, new THREE.MeshLambertMaterial({ vertexColors: true }), grp);
  const pane = new THREE.BoxGeometry(1, 1, 0.03); pane.translate(0, 0.5, 0);
  glassM = mk(pane, new THREE.MeshLambertMaterial({ color: 0xffffff }), grp);
  litM = mk(pane, new THREE.MeshBasicMaterial({ color: 0xffffff }), grp);
  holeM = mk(pane, new THREE.MeshBasicMaterial({ color: 0x0b0b0c }), grp);
  plankM = mk(furnGeo('plank'), new THREE.MeshLambertMaterial({ vertexColors: true }), grp);
  braceM = mk(pane, new THREE.MeshLambertMaterial({ color: 0xffffff }), grp);
  shardM = mk(furnGeo('splinter'), new THREE.MeshLambertMaterial({ color: 0xbfd2dc }), grp);
}
function put(M, x, y, z, yaw, sx, sy, sz, r, g, b, roll = 0) {
  if (M.count >= CAP) return;
  _e.set(0, yaw, roll, 'YXZ'); _q.setFromEuler(_e);
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  M.setMatrixAt(M.count, _m); if (r !== undefined) M.setColorAt(M.count, _c.setRGB(r, g, b)); M.count++;
}
export function drawWindows(vx0, vz0, vx1, vz1, cut) {
  if (!frameM) return;
  for (const M of [frameM, glassM, litM, holeM, plankM, braceM, shardM]) M.count = 0;
  if (W.camH > 420) { for (const M of [frameM, glassM, litM, holeM, plankM, braceM, shardM]) M.instanceMatrix.needsUpdate = true; return; }
  const night = W.night;
  for (const b of C.buildings) {
    if (!b.draw || b.collapsed || b.channel || !b.door) continue;
    if (b.x1 < vx0 - 2 || b.x0 > vx1 + 2 || b.z1 < vz0 - 2 || b.z0 > vz1 + 2) continue;
    const ws = winsOf(b); if (!ws.length) continue;
    const pw = C.lots[b.lot] ? C.lots[b.lot].power : 1, gen = !!(b.strong || b.hospital);
    const lit = night > 0.3 && b.occ > 0 && !b.dark && b.dst === 0 && (pw > 0 || gen);
    const xr = cut && cut.r > 0 && ((b.x0 + b.x1) / 2 - cut.x) ** 2 + ((b.z0 + b.z1) / 2 - cut.z) ** 2 < (cut.r + 6) ** 2;
    for (const w of ws) {
      const yaw = Math.atan2(w.nx, w.nz), ox = w.x + w.nx * 0.02, oz = w.z + w.nz * 0.02;
      const sx = w.w / 1.6, sy = w.h / 1.3;
      put(frameM, ox, w.y, oz, yaw, sx, sy, 1, 1, 1, 1);
      const gx = w.x + w.nx * 0.03, gz = w.z + w.nz * 0.03;
      if (w.st === 0) {
        const v = 0.72 + 0.25 * w.r;
        if (w.brace) put(glassM, gx, w.y, gz, yaw, w.w, w.h, 1, 0.26, 0.2, 0.15);
        else if (lit && w.r > 0.25) put(litM, gx, w.y, gz, yaw, w.w, w.h, 1, (1.0 * v + 0.1) * night, 0.78 * v * night + 0.05, 0.45 * v * night + 0.05);
        else put(glassM, gx, w.y, gz, yaw, w.w, w.h, 1, 0.16 + 0.1 * v, 0.2 + 0.1 * v, 0.24 + 0.12 * v);
      } else {
        put(holeM, w.x + w.nx * 0.025, w.y, w.z + w.nz * 0.025, yaw, w.w, w.h, 1);
        // glass on the pavement under it
        if (!xr) put(shardM, w.x + w.nx * 0.6, 0.01, w.z + w.nz * 0.6, yaw + w.r * 3, w.w * 0.8, 0.5, 1, 0.75, 0.85, 0.9);
      }
      // braced: the back of a wardrobe / shelf / fridge filling the hole, pushed in as it gives
      if (w.brace && w.st === 1) {
        const sl = (w.slide || 0) * 0.5, c = w.brace.item ? 0.45 : 0.4;
        put(braceM, w.x + w.nx * 0.03, w.y + 0.03, w.z + w.nz * 0.03, yaw, w.w * (0.92 - sl * 0.5), w.h * (0.95 - sl * 0.4), 0.5, c, c * 0.72, c * 0.5, (w.slide || 0) * 0.2);
      }
      // planks nailed across, a little crooked, each one cracking off as it's torn away
      for (let p = 0; p < w.planks; p++) {
        const fy = w.y + w.h * ((p + 0.6) / (w.maxPl + 0.2)), tilt = (hash(b.id * 31 + w.k * 7 + p) - 0.5) * 0.35;
        const dmg = p === w.planks - 1 ? (1 - w.php / PLANK_HP) : 0;
        put(plankM, w.x + w.nx * 0.07, fy, w.z + w.nz * 0.07, yaw, (w.w + 0.35) / 1.45, 1.1, 1, 0.85 + 0.15 * w.r, 0.85, 0.85, tilt + dmg * 0.5 * (p % 2 ? 1 : -1));
      }
    }
  }
  for (const M of [frameM, glassM, litM, holeM, plankM, braceM, shardM]) { M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true; }
}
