// Writes sim state into instanced meshes every frame: jointed people, vehicle models, glows, signals.
import { C, LANES } from './city.js';
import { drawWindows } from './windows.js';
import { W, CFG, nearWall, roofY } from './state.js';
import { RD } from './render.js';
import { drawRopes } from './airlift.js';
import { A, ST, RO, MD, V, VT, sigState } from './sim.js';
import { drawPeople, debugClip } from './people.js';
window.__clip = debugClip; window.__lit = (x, z) => { litAt(x, z); return LIT.map((v) => +v.toFixed(2)); };
import { BARS } from './barriers.js';
import { flipLights, room, shine, litAt, litCar, LIT } from './lights.js';
import * as THREE from 'three';

function tr(arr, o, x, y, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  arr[o] = c; arr[o + 1] = 0; arr[o + 2] = -s; arr[o + 3] = 0; arr[o + 4] = 0; arr[o + 5] = 1; arr[o + 6] = 0; arr[o + 7] = 0;
  arr[o + 8] = s; arr[o + 9] = 0; arr[o + 10] = c; arr[o + 11] = 0; arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
}
const setC = (arr, k, r, g, b) => { arr[k * 3] = r; arr[k * 3 + 1] = g; arr[k * 3 + 2] = b; };
// yaw + small pitch/roll (crashes, swerves): R = Ry(yaw) * Rx(pitch) * Rz(roll)
function trT(arr, o, x, y, z, yaw, pitch, roll) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  // columns of Ry*Rx*Rz
  const m00 = cy * cr + sy * sp * sr, m10 = cp * sr, m20 = -sy * cr + cy * sp * sr;
  const m01 = -cy * sr + sy * sp * cr, m11 = cp * cr, m21 = sy * sr + cy * sp * cr;
  const m02 = sy * cp, m12 = -sp, m22 = cy * cp;
  arr[o] = m00; arr[o + 1] = m10; arr[o + 2] = m20; arr[o + 3] = 0;
  arr[o + 4] = m01; arr[o + 5] = m11; arr[o + 6] = m21; arr[o + 7] = 0;
  arr[o + 8] = m02; arr[o + 9] = m12; arr[o + 10] = m22; arr[o + 11] = 0;
  arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
}

function hash(a) { a = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b); a ^= a >>> 13; a = Math.imul(a, 0xc2b2ae35); a ^= a >>> 16; return (a >>> 0) / 4294967296; }

// a little plate that always faces the camera, slid sideways by off
function bar(arr, k, x, y, z, off, w, h, fwd) {
  const e = RD.camera.matrixWorld.elements, o = k * 16;
  arr[o] = e[0] * w; arr[o + 1] = e[1] * w; arr[o + 2] = e[2] * w; arr[o + 3] = 0;
  arr[o + 4] = e[4] * h; arr[o + 5] = e[5] * h; arr[o + 6] = e[6] * h; arr[o + 7] = 0;
  arr[o + 8] = e[8]; arr[o + 9] = e[9]; arr[o + 10] = e[10]; arr[o + 11] = 0;
  arr[o + 12] = x + e[0] * off + e[8] * fwd; arr[o + 13] = y + e[1] * off + e[9] * fwd; arr[o + 14] = z + e[2] * off + e[10] * fwd; arr[o + 15] = 1;
}
let BEAM = null, beamSeen = null, beamFrame = 0, beamLast = 0, beamDt = 0.016;
export function draw(dt, vx0, vz0, vx1, vz1) {
  const dotMode = W.camH > 430;
  const m = 6;
  const bars = RD.bars.instanceMatrix.array, barc = RD.bars.instanceColor.array;
  let nb = 0;
  const showBars = W.camH < 72;
  const dp = RD.dots.geometry.attributes.position.array, dc = RD.dots.geometry.attributes.color.array;
  let nd = 0;
  const lethal = CFG.roe === 'lethal' ? true : CFG.roe === 'hold' ? false : W.lethal;
  for (let i = 0; i < A.n; i++) {
    const s = A.st[i];
    if (s === 0) continue;
    const x = A.x[i], z = A.z[i];
    if (dotMode) {
      if (s === ST.CORPSE) continue;
      dp[nd * 3] = x; dp[nd * 3 + 1] = 20; dp[nd * 3 + 2] = z;
      let r, g, b;
      if (s === ST.ZOMBIE) { r = 0.9; g = 0.26; b = 0.18; }
      else if (A.role[i] === RO.CIV) { if (A.panic[i] > 0.6) { r = 0.92; g = 0.74; b = 0.32; } else { r = 0.62; g = 0.74; b = 0.48; } }
      else if (A.role[i] === RO.SOLDIER) { r = 0.9; g = 0.9; b = 0.85; }
      else { r = 0.5; g = 0.68; b = 0.82; }
      dc[nd * 3] = r; dc[nd * 3 + 1] = g; dc[nd * 3 + 2] = b; nd++;
      continue;
    }
    if (x < vx0 - m || x > vx1 + m || z < vz0 - m || z > vz1 + m) continue;
    const hpMax = s === ST.ZOMBIE ? 100 * Math.max(1, CFG.brutal || 1) : 100;
    if (showBars && s !== ST.CORPSE && (A.hp[i] < hpMax - 1 || (A.bite[i] > 0 && !A.hid[i])) && nb < 398) {
      const hp = Math.max(0, Math.min(1, A.hp[i] / hpMax));
      const bk = Math.min(1.5, Math.max(0.28, (W.camH || 60) / 70));
      const w = 1.1 * bk, h = 0.13 * bk, by = 2.15 + 0.35 * bk;
      const zc = s === ST.ZOMBIE;
      bar(bars, nb, x, by, z, 0, w, h, 0); setC(barc, nb, 0.08, 0.07, 0.08); nb++;
      bar(bars, nb, x, by, z, -(w * (1 - hp)) / 2, w * hp, h * 0.62, 0.03); setC(barc, nb, zc ? 0.72 : 0.85 - hp * 0.25, zc ? 0.33 : 0.4 + hp * 0.3, zc ? 0.25 : 0.32); nb++;
    }
  }
  flipLights();
  drawPeople(dt, vx0, vz0, vx1, vz1, dotMode);
  drawBarriers(vx0, vz0, vx1, vz1, dotMode); drawForts(vx0, vz0, vx1, vz1);
  drawDoors(vx0, vz0, vx1, vz1, dotMode, dt);
  drawWindows(vx0, vz0, vx1, vz1);
  RD.bars.count = showBars && !dotMode ? nb : 0;
  RD.bars.instanceMatrix.needsUpdate = true; RD.bars.instanceColor.needsUpdate = true;

  // ---- vehicles ----
  for (const k in RD.vm) RD.vm[k].n = 0;
  const vl = RD.vl.instanceMatrix.array, cl = RD.vl.instanceColor.array;
  const dm = RD.doors.instanceMatrix.array, dcol = RD.doors.instanceColor.array;
  let nl = 0, ndoor = 0, nrot = 0, nbig = 0, nturret = 0;
  const night = W.night, sum = night > 0.15 && !dotMode;
  // every light goes through here: where many overlap each gives a little less, so a checkpoint never burns out to plain white
  const via = (m, len) => ({ begin: () => m.begin(), end: () => m.end(), add(x, y, z, sx, sz, yaw, r, g, b, a) { if (sum && y < 4) { a *= room(x, z); shine(x, z, (len ? sz * 0.55 : Math.min(sx, sz) * 0.5), r, g, b, a); } m.add(x, y, z, sx, sz, yaw, r, g, b, a); } });
  const glow = via(RD.glow, false), cones = via(RD.cones, true);
  glow.begin(); cones.begin();
  const flick = (id) => ((W.t * 5 + id * 0.37) | 0) % 2;
  for (const v of V) {
    if (v.state === 'gone') continue;
    const air = v.state === 'air'; let vx = v.x, vz = v.z;
    const marg = air ? 40 : 10;
    if (!dotMode && (v.x < vx0 - marg || v.x > vx1 + marg || v.z < vz0 - marg || v.z > vz1 + marg)) continue;
    if (dotMode && (v.kind === 'barrier' || v.kind === 'civ' || v.kind === 'fw')) continue;
    const M = RD.vm[v.type]; if (!M || M.n >= M.cap) continue;
    const Bn = v.burned && RD.burnt[v.type]; if (Bn && Bn.n < 220 && !v.flip) { tr(Bn.instanceMatrix.array, Bn.n * 16, v.x, v.y || 0, v.z, v.yaw); setC(Bn.instanceColor.array, Bn.n++, 1, 1, 1); if (v.burn > 0 && !dotMode) glow.add(v.x, 0.3, v.z, 16, 16, 0, 1, 0.5, 0.15, 0.3 + 0.2 * night); continue; }
    if (v.from) { // pulling out of the station yard into the lane
      const F = v.from; F.t += dt / 1.7; if (F.t >= 1) v.from = null; else { const e = F.t * F.t * (3 - 2 * F.t); vx = F.x + (v.x - F.x) * e; vz = F.z + (v.z - F.z) * e; } }
    const k = M.n++;
    const y0 = v.y || 0, yaw = v.yaw;
    const col = v.col || defaultCol(v.type);
    const dark = v.burned ? 0.12 : v.wreck ? 0.55 : 1;
    let pitch = v.tp || 0, roll = v.tr || 0, yb = y0;
    if (v.flip) {
      // rolling over: up, over, and down onto its side or roof, sliding sideways while it goes
      const F = v.flip;
      if (F.t < F.dur) { F.t = Math.min(F.dur, F.t + dt); const sl = Math.max(0, 1 - F.t / F.dur); v.x += F.vx * dt * sl; v.z += F.vz * dt * sl; }
      const k = F.t / F.dur, e = k < 1 ? 1 - (1 - k) * (1 - k) : 1;
      const r = F.roll * e;
      roll += r;
      yb += Math.abs(Math.sin(r)) * F.Wd / 2 + (1 - Math.cos(r)) / 2 * F.H + Math.sin(k * Math.PI) * 0.9 * (k < 1 ? 1 : 0);
    }
    if (v.jolt > 0) { v.jolt = Math.max(0, v.jolt - dt * 1.6); const j = v.jolt; yb += Math.abs(Math.sin(j * 9)) * 0.25 * j; pitch += Math.sin(j * 11) * 0.08 * j; roll += Math.sin(j * 13) * 0.1 * j; }
    if (v.state === 'loose') roll += Math.max(-0.12, Math.min(0.12, (v.lyaw - v.yaw) * 0.15)) * Math.min(1, v.sp / 8);
    if (v.state === 'road' || v.state === 'turn') { const a = (v.sp - (v.psp ?? v.sp)) / Math.max(dt, 1e-3); v.pitchS = (v.pitchS || 0) * 0.85 + Math.max(-0.04, Math.min(0.04, -a * 0.006)) * 0.15; pitch += v.pitchS; v.psp = v.sp; }
    if (pitch || roll || yb !== y0) {
      trT(M.paint.instanceMatrix.array, k * 16, v.x, yb, v.z, yaw, pitch, roll);
      trT(M.detail.instanceMatrix.array, k * 16, v.x, yb, v.z, yaw, pitch, roll);
    } else {
      tr(M.paint.instanceMatrix.array, k * 16, vx, y0, vz, yaw);
      tr(M.detail.instanceMatrix.array, k * 16, vx, y0, vz, yaw);
    }
    if (air) LIT[0] = LIT[1] = LIT[2] = 1; else litCar(vx, vz);
    setC(M.paint.instanceColor.array, k, col[0] * dark * LIT[0], col[1] * dark * LIT[1], col[2] * dark * LIT[2]);
    const dd = v.burned ? 0.15 : v.wreck ? 0.6 : 1;
    setC(M.detail.instanceColor.array, k, dd * LIT[0], dd * LIT[1], dd * LIT[2]);
    if (v.type === 'humvee' && nturret < 40 && !v.flip) {
      // the gun on the roof turns on its own, wherever the gunner is aiming
      const ty = v.ty ?? yaw, bx = -Math.sin(yaw) * 0.35, bz = -Math.cos(yaw) * 0.35;
      tr(RD.turret.instanceMatrix.array, nturret * 16, v.x + bx, (yb || y0) + 2.02, v.z + bz, ty);
      const dc = v.burned ? 0.15 : v.wreck ? 0.6 : 1; setC(RD.turret.instanceColor.array, nturret, dc, dc, dc); nturret++;
    }
    if (v.type === 'cheli' && nbig < 33) { const c = Math.cos(yaw), s = Math.sin(yaw); for (const [o, y, d] of [[-6, 5.95, 1], [5, 4.55, -1]]) { tr(RD.bigrotor.instanceMatrix.array, nbig * 16, v.x + s * o, y0 + y - 0.15, v.z + c * o, d * (v.ry || 0) * 0.7); setC(RD.bigrotor.instanceColor.array, nbig++, 1, 1, 1); } }
    if (v.type === 'heli' && nrot < 30) { tr(RD.rotor.instanceMatrix.array, nrot * 16, v.x, y0 + 1.35, v.z, v.ry); setC(RD.rotor.instanceColor.array, nrot, 0.15, 0.15, 0.15); nrot++; }
    // open doors on abandoned cars and parked units
    const doorsOpen = (v.state === 'aband' && !v.closed && (v.kind === 'civ' || v.kind === 'unit')) || (v.kind === 'unit' && v.state === 'stop' && v.parked);
    v.doorA = Math.max(0, Math.min(1, (v.doorA || 0) + (doorsOpen ? dt * 1.8 : -dt * 2.5)));
    if (v.doorA > 0.01 && ndoor < 598 && HASDOOR.has(v.type)) {
      const c = Math.cos(yaw), s = Math.sin(yaw), hz = v.L * 0.18;
      const ease = v.doorA * v.doorA * (3 - 2 * v.doorA);
      for (const side of [-1, 1]) {
        if (side > 0 && v.kind === 'civ' && v.occ <= 1 && (v.id & 1)) continue; // sometimes only the driver's door
        const hx = side * (v.W / 2 + 0.02);
        const px = v.x + c * hx + s * hz, pz = v.z - s * hx + c * hz;
        tr(dm, ndoor * 16, px, y0, pz, yaw - side * 1.05 * ease);
        setC(dcol, ndoor, col[0] * dark, col[1] * dark, col[2] * dark); ndoor++;
      }
    }
    const lit = (v.siren || v.lights) && !v.wreck;
    const bar = BAR[v.type];
    if (bar && !v.burned && nl < RD.maxV) {
      const lo = nl * 16, c = Math.cos(yaw), s = Math.sin(yaw);
      const sx = 1.3, sz = 0.32, bx = vx + s * bar[1], bz = vz + c * bar[1];
      vl[lo] = c * sx; vl[lo + 1] = 0; vl[lo + 2] = -s * sx; vl[lo + 3] = 0; vl[lo + 4] = 0; vl[lo + 5] = 0.16; vl[lo + 6] = 0; vl[lo + 7] = 0;
      vl[lo + 8] = s * sz; vl[lo + 9] = 0; vl[lo + 10] = c * sz; vl[lo + 11] = 0; vl[lo + 12] = bx; vl[lo + 13] = y0 + bar[0]; vl[lo + 14] = bz; vl[lo + 15] = 1;
      const f = flick(v.id);
      if (lit) { if (f) setC(cl, nl, 1, 0.1, 0.1); else setC(cl, nl, 0.15, 0.3, 1); } else setC(cl, nl, 0.25, 0.25, 0.28);
      nl++;
      if (lit && !dotMode) {
        const big = 9 + night * 11;
        glow.add(v.x, y0 + 0.2, v.z, big, big, 0, f ? 1 : 0.14, f ? 0.14 : 0.3, f ? 0.1 : 1, 0.2 + night * 0.16);
      }
    }
    if (!dotMode && night > 0.3 && !v.wreck && v.state !== 'aband' && v.kind !== 'barrier' && !air && v.type !== 'tank') {
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      cones.add(v.x + fx * (v.L / 2 + 7), y0 + 0.15, v.z + fz * (v.L / 2 + 7), 7, 14, yaw, 1, 0.92, 0.7, 0.28 * night);
    }
    if (air && v.type === 'heli' && v.heli === 'police' && night > 0.3) {
      glow.add(v.gx + Math.cos(W.t * 0.3) * 10, 0.3, v.gz + Math.sin(W.t * 0.3) * 10, 22, 22, 0, 1, 1, 0.95, 0.5 * night);
    }
    if (v.burn > 0 && !dotMode) glow.add(v.x, 0.3, v.z, 16, 16, 0, 1, 0.5, 0.15, 0.3 + 0.2 * night);
  }
  for (const k in RD.vm) {
    const M = RD.vm[k];
    const lod = M.lo && W.camH > 135 ? M.lo : M.hi; if (lod) { M.paint.geometry = lod[0]; M.detail.geometry = lod[1]; }
    for (const mm of [M.paint, M.detail]) { mm.count = M.n; mm.instanceMatrix.needsUpdate = true; mm.instanceColor.needsUpdate = true; mm.castShadow = W.vehShadows; }
  }
  for (const k in RD.burnt) { const m = RD.burnt[k]; m.count = m.n; m.n = 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  RD.bigrotor.count = nbig; RD.bigrotor.instanceMatrix.needsUpdate = true; RD.bigrotor.instanceColor.needsUpdate = true;
  { let n = 0; const a = RD.ropes.instanceMatrix.array; for (const [x0, y0, z0, x1, y1, z1] of drawRopes()) { if (n >= 160) break; const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, o = n * 16, w = 0.055; a.fill(0, o, o + 16); a[o] = w; a[o + 4] = dx; a[o + 5] = dy; a[o + 6] = dz; a[o + 10] = w; a[o + 12] = x0; a[o + 13] = y0; a[o + 14] = z0; a[o + 15] = 1; setC(RD.ropes.instanceColor.array, n++, 0.12, 0.12, 0.11); } RD.ropes.count = n; RD.ropes.instanceMatrix.needsUpdate = true; RD.ropes.instanceColor.needsUpdate = true; }
  RD.rotor.count = nrot; RD.rotor.instanceMatrix.needsUpdate = true; RD.rotor.instanceColor.needsUpdate = true;
  RD.turret.count = nturret; RD.turret.instanceMatrix.needsUpdate = true; RD.turret.instanceColor.needsUpdate = true;
  RD.doors.count = ndoor; RD.doors.instanceMatrix.needsUpdate = true; RD.doors.instanceColor.needsUpdate = true;
  RD.vl.count = nl; RD.vl.instanceMatrix.needsUpdate = true; RD.vl.instanceColor.needsUpdate = true;
  RD.dots.geometry.setDrawRange(0, nd);
  RD.dots.visible = dotMode;
  RD.dots.material.size = Math.max(2.5, Math.min(5, 1800 / W.camH));
  RD.dots.geometry.attributes.position.needsUpdate = true; RD.dots.geometry.attributes.color.needsUpdate = true;

  // ---- night glows: street lamps, fires ----
  if (night > 0.15 && !dotMode) {
    for (const l of C.lamps) {
      if (l.x < vx0 - 20 || l.x > vx1 + 20 || l.z < vz0 - 20 || l.z > vz1 + 20) continue;
      const p = lampPower(l); if (p <= 0) continue;
      glow.add(l.x, 0.12, l.z, 20, 20, 0, 1, 0.8, 0.5, 0.42 * night * p);
    }
    // weapon lights on every officer and soldier; the odd phone torch among civilians
    if (W.camH < 320) {
      let nc = 0;
      const now = performance.now(); beamDt = Math.min(0.1, (now - beamLast) / 1000); beamLast = now; beamFrame++;
      if (!BEAM || BEAM.length < A.x.length) { BEAM = new Float32Array(A.x.length); beamSeen = new Int32Array(A.x.length).fill(-9); }
      for (let i = 0; i < A.n && nc < 260; i++) {
        if (A.st[i] !== ST.ALIVE) continue;
        const x = A.x[i], z = A.z[i];
        if (x < vx0 - 10 || x > vx1 + 10 || z < vz0 - 10 || z > vz1 + 10) continue;
        const cop = A.role[i] !== RO.CIV;
        if (!cop && !(A.mode[i] === MD.FLEE || A.mode[i] === MD.WATCH) || !cop && (i % 9) !== 0) continue;
        if (A.bar[i] >= 0) continue;
        // the beam follows where they point, smoothed (a trained grip is steady), with only a slow drift
        let d = A.h[i] - BEAM[i]; d = Math.atan2(Math.sin(d), Math.cos(d));
        BEAM[i] = Math.abs(d) > 2.5 || beamSeen[i] !== beamFrame - 1 ? A.h[i] : BEAM[i] + d * Math.min(1, beamDt * (cop ? 3 : 4));
        beamSeen[i] = beamFrame;
        const h = BEAM[i] + Math.sin(W.t * (cop ? 0.35 : 0.9) + i) * (cop ? 0.035 : 0.12);
        const len = cop ? 10 : 5, wid = cop ? 4.2 : 2.6, fx = Math.sin(h), fz = Math.cos(h);
        cones.add(x + fx * (len / 2 + 0.4), 0.14, z + fz * (len / 2 + 0.4), wid, len, h, 0.88, 0.93, 1, (cop ? 0.3 : 0.2) * night);
        glow.add(x + fx * len * 0.9, 0.13, z + fz * len * 0.9, wid * 1.1, wid * 1.1, 0, 0.9, 0.94, 1, (cop ? 0.16 : 0.08) * night);
        nc++;
      }
    }
  }
  for (const b of C.buildings) {
    if (b.burn <= 0) continue;
    if (b.x1 < vx0 - 40 || b.x0 > vx1 + 40 || b.z1 < vz0 - 40 || b.z0 > vz1 + 40) continue;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    glow.add(cx, 0.4, cz, (b.x1 - b.x0) + 30, (b.z1 - b.z0) + 30, 0, 1, 0.45, 0.12, 0.25 + 0.35 * night + Math.sin(W.t * 9 + b.id) * 0.05);
  }
  { // the stadium's floodlights, while there is power for them (their own generators once it's a shelter)
    const s = C.special.stadiumB, S = W.stadium; if (s && night > 0.05 && S && !S.lost && (S.open || C.lots[s.lot].power)) { const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, f = S.dark > W.t ? 0.12 : 1;
      for (const [x, w] of [[-34, 74], [0, 80], [34, 74]]) glow.add(cx + x, 0.35, cz, w, 66, 0, 0.82, 0.93, 0.66, 0.2 * night * f); for (const x of [-60, -20, 20, 60]) glow.add(cx + x, 9, cz - 33, 60, 40, 0, 1, 0.95, 0.85, 0.16 * night * f);
      for (const q of [-1, 1]) for (const r of [-1, 1]) glow.add(cx + q * 67.4, 29, cz + r * 36.9, 13, 13, 0, 1, 0.97, 0.88, 0.8 * night * f); glow.add(s.door.x, 0.4, s.door.z + 8, 18, 30, 0, 1, 0.93, 0.75, 0.4 * night * f); }
  }
  for (const g of C.pumps) if (g.blown) glow.add(g.cx, 0.4, g.cz, 50, 50, 0, 1, 0.45, 0.1, 0.3 + 0.3 * night);
  if (W.strikeWarn) glow.add(W.strikeWarn.x, 0.5, W.strikeWarn.z, 46, 46, 0, 0.9, 0.42, 0.2, 0.1 + 0.05 * Math.sin(W.t * 8));
  glow.end(); cones.end();

  // ---- traffic signals ----
  if (!dotMode && RD.sig) {
    const cs = RD.sig.mesh.instanceColor.array;
    RD.sig.list.forEach((g, k) => {
      const st = sigState(C.nodes[g.n], g.axis);
      let r = 0.1, gg = 0.1, b = 0.1;
      if (st === 0) { r = 0.1; gg = 1; b = 0.35; } else if (st === 1) { r = 1; gg = 0.75; b = 0.1; } else if (st === 2) { r = 1; gg = 0.08; b = 0.05; }
      else if (((W.t * 2) | 0) % 2) { r = 0.6; gg = 0.45; b = 0.05; }
      cs[k * 3] = r; cs[k * 3 + 1] = gg; cs[k * 3 + 2] = b;
      const m = RD.sig.mesh.instanceMatrix.array, o = k * 16 + 12;
      m[o] = g.x + g.dx * 0.2; m[o + 1] = 5.35 + (st === 0 ? -0.42 : st === 2 ? 0.42 : 0); m[o + 2] = g.z + g.dz * 0.2;
    });
    RD.sig.mesh.instanceColor.needsUpdate = true; RD.sig.mesh.instanceMatrix.needsUpdate = true;
  }
}

const HASDOOR = new Set(['sedan', 'taxi', 'hatch', 'suv', 'pickup', 'police']);
const BAR = { police: [1.52, -0.2], swat: [2.62, -0.9], engine: [3.12, 3.4], amb: [2.82, 1.05] };
function lampPower(l) {
  const lot = C.lots[l.lot];
  // a district about to go: the lights stutter for a few seconds first
  if (lot && lot.flickerT > W.t) return Math.sin(W.t * 37 + l.x) > 0.2 && Math.random() > 0.3 ? 1 : 0.05;
  if (W.power >= 1) return 1;
  return lot ? lot.power : 1;
}
function defaultCol(t) {
  switch (t) {
    case 'police': return [0.07, 0.07, 0.08];
    case 'swat': return [0.1, 0.1, 0.11];
    case 'amb': return [0.95, 0.95, 0.95];
    case 'bus': return [0.85, 0.45, 0.15];
    case 'engine': return [0.55, 0.1, 0.08];
    case 'truck': case 'tank': return [0.33, 0.36, 0.22];
    case 'humvee': return [0.4, 0.4, 0.3];
    case 'barrier': return [0.82, 0.82, 0.8];
    case 'heli': return [0.12, 0.16, 0.3];
    default: return [0.6, 0.6, 0.6];
  }
}

// ---------------- street barriers ----------------
const _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _r = new THREE.Matrix4(), _q = new THREE.Quaternion(), _y = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, 1), _x = new THREE.Vector3(1, 0, 0);
// a piece of a stronghold's wall: pushed up into place when it's built, a heap once it's down; the gate swings on one post
function fortPiece(b, cnt, dotMode) {
  if (b.hide) return;
  const heap = b.state === 'down' && b.tilt > 0.55 && b.type !== 'gate', t = heap ? 'scrap_x' : b.type, M = RD.barm[t], k = cnt[t]; if (k >= M.cap) return; cnt[t]++;
  const rise = b.rise === undefined ? 1 : b.rise, sh = b.shake * 0.05 * Math.sin(W.t * 40 + b.id), a = b.ajar || 0;
  if (a > 0) { const y = b.yaw + a * 1.45, h = b.len / 2; _m.makeTranslation(b.x - b.ux * h + Math.sin(y) * h, 0, b.z - b.uz * h + Math.cos(y) * h); _r.makeRotationAxis(_y, y); }
  else { _m.makeTranslation(b.x, 0, b.z); _r.makeRotationAxis(_y, b.yaw + sh + (heap && b.fall < 0 ? Math.PI : 0)); }
  _m.multiply(_r);
  if (b.state === 'down' && !heap || b.state === 'up' && (sh || rise < 1)) { _r.makeRotationAxis(_z, b.state === 'down' ? -b.fall * 1.5 * b.tilt : -Math.abs(sh) * 1.6 + (1 - rise) * 1.4); _m.multiply(_r); }
  _t.makeScale(dotMode ? Math.min(6, W.camH / 150) : 1, 1, b.sc || 1); _m.multiply(_t); _m.toArray(M.instanceMatrix.array, k * 16);
  const g = heap ? 0.8 : 1 - 0.35 * (1 - Math.max(0, b.hp) / b.maxhp); M.instanceColor.array.fill(g, k * 3, k * 3 + 3);
}
// platforms, sandbags, tents, flags, crates coming down under a parachute
export function drawForts(vx0, vz0, vx1, vz1) {
  const n = {}; for (const t in RD.fort) n[t] = 0;
  const put = (t, x, y, z, yaw, s = 1) => { const M = RD.fort[t]; if (!M || n[t] >= M.cap || x < vx0 - 9 || x > vx1 + 9 || z < vz0 - 9 || z > vz1 + 9) return; _m.makeTranslation(x, y, z); _r.makeRotationAxis(_y, yaw); _m.multiply(_r); if (s !== 1) { _t.makeScale(s, s, s); _m.multiply(_t); } _m.toArray(M.instanceMatrix.array, n[t] * 16); M.instanceColor.array.fill(1, n[t] * 3, n[t] * 3 + 3); n[t]++; };
  for (const s of W.strong || []) { if (!s.fort) continue; const b = s.b, ry = roofY(b.h) - 0.6; for (const p of s.fort.props) { if (p.y === 'roof') { if (!(b.open > 0.05) && !b.collapsed) put(p.m, p.x, ry, p.z, p.yaw); } else put(p.m, p.x, p.y, p.z, p.yaw); } }
  for (const c of W.crates || []) { put('dropcrate', c.x, c.y, c.z, c.yaw); if (c.y > c.floor + 0.05) put('chute', c.x, c.y, c.z, c.yaw + Math.sin(W.t) * 0.1); }
  for (const t in RD.fort) { const M = RD.fort[t]; M.count = n[t]; M.instanceMatrix.needsUpdate = true; M.instanceColor.needsUpdate = true; }
}
export function drawBarriers(vx0, vz0, vx1, vz1, dotMode) {
  const cnt = { saw: 0, fence: 0, jersey: 0, wall: 0, scrap_a: 0, scrap_b: 0, scrap_c: 0, scrap_x: 0, gate: 0 };
  for (const b of BARS) {
    if (b.state === 'planned' || b.state === 'gone') continue;
    if (dotMode && b.type !== 'wall' && !b.fort) continue;
    if (b.x < vx0 - 10 || b.x > vx1 + 10 || b.z < vz0 - 10 || b.z > vz1 + 10) continue;
    if (b.fort) { fortPiece(b, cnt, dotMode); continue; }
    const M = RD.barm[b.type]; const k = cnt[b.type]; if (k >= M.cap) continue;
    const sh = b.shake * 0.05 * Math.sin(W.t * 40 + b.id);
    const low = b.state === 'lowering' ? 1 - b.drop * b.drop * (3 - 2 * b.drop) : 0;
    _m.makeTranslation(b.x, b.state === 'carried' ? 0.32 : low * 9, b.z);
    _r.makeRotationAxis(_y, b.yaw + sh + (low ? Math.sin(W.t * 1.7 + b.id) * 0.12 * low : 0)); _m.multiply(_r);
    if (b.state === 'carried') { _r.makeRotationAxis(_z, 0.12); _m.multiply(_r); }
    if (b.state === 'down' || sh !== 0) {
      const s = b.fall >= 0 ? 1 : -1, ang = b.state === 'down' ? -s * 1.45 * b.tilt : -s * Math.abs(sh) * 1.5;
      _t.makeTranslation(s * b.thick / 2, 0, 0); _m.multiply(_t);
      _r.makeRotationAxis(_z, ang); _m.multiply(_r);
      _t.makeTranslation(-s * b.thick / 2, 0, 0); _m.multiply(_t);
    }
    // from far away the wall is drawn thick so the quarantine line reads on the map
    if (dotMode) { _t.makeScale(Math.min(10, W.camH / 120), 1, 1.02); _m.multiply(_t); }
    _m.toArray(M.instanceMatrix.array, k * 16);
    const dmg = 1 - 0.35 * (1 - Math.max(0, b.hp) / b.maxhp);
    M.instanceColor.array[k * 3] = dmg; M.instanceColor.array[k * 3 + 1] = dmg; M.instanceColor.array[k * 3 + 2] = dmg;
    cnt[b.type]++;
    // crane cable above a section being lowered
    if (b.state === 'lowering' && !dotMode && cnt.wall < M.cap) {
      const y0 = low * 9 + 3.6, L = Math.max(0.2, 16 - y0);
      _m.makeTranslation(b.x, y0, b.z); _r.makeRotationAxis(_y, b.yaw); _m.multiply(_r); _t.makeScale(0.12, L / 3.7, 0.012); _m.multiply(_t);
      _m.toArray(M.instanceMatrix.array, cnt.wall * 16);
      M.instanceColor.array[cnt.wall * 3] = M.instanceColor.array[cnt.wall * 3 + 1] = M.instanceColor.array[cnt.wall * 3 + 2] = 0.12;
      cnt.wall++;
    }
  }
  for (const t in cnt) { const M = RD.barm[t]; M.count = cnt[t]; M.instanceMatrix.needsUpdate = true; M.instanceColor.needsUpdate = true; }
}

// ---------------- building doors and barricades ----------------
export function drawDoors(vx0, vz0, vx1, vz1, dotMode, dt = 0.016) {
  const M = RD.bdoor, m = M.instanceMatrix.array, c = M.instanceColor.array, S = RD.slab, K = RD.knob;
  let n = 0, ns = 0;
  const put = (x, y, z, sx, sy, sz, yaw, pitch, r, g, b) => {
    if (n >= M.cap) return;
    _m.makeTranslation(x, y, z); _r.makeRotationAxis(_y, yaw); _m.multiply(_r);
    if (pitch) { _r.makeRotationAxis(_x, pitch); _m.multiply(_r); }
    _t.makeScale(sx, sy, sz); _m.multiply(_t);
    _m.toArray(m, n * 16); c[n * 3] = r; c[n * 3 + 1] = g; c[n * 3 + 2] = b; n++;
  };
  // the door itself: a panelled slab with a handle
  const slab = (x, y, z, yaw, pitch, sy, col) => {
    if (ns >= S.cap) return;
    _m.makeTranslation(x, y, z); _r.makeRotationAxis(_y, yaw); _m.multiply(_r);
    if (pitch) { _r.makeRotationAxis(_x, pitch); _m.multiply(_r); }
    if (sy !== 1) { _t.makeScale(1, sy, 1); _m.multiply(_t); }
    _m.toArray(S.instanceMatrix.array, ns * 16); _m.toArray(K.instanceMatrix.array, ns * 16);
    S.instanceColor.array.set(col, ns * 3); K.instanceColor.array.fill(sy < 0.5 ? 0 : 1, ns * 3, ns * 3 + 3); ns++;
  };
  if (!dotMode && W.camH < 300) for (const bd of C.buildings) {
    const d = bd.door; if (!d || d.wx === undefined || !bd.draw || bd.collapsed) continue;
    if (d.wx < vx0 - 5 || d.wx > vx1 + 5 || d.wz < vz0 - 5 || d.wz > vz1 + 5) continue;
    const yaw = Math.atan2(d.nx, d.nz); // local z = outward normal, x = along the wall
    const col = bd._dc || (bd._dc = bd.style === 0 ? [0.3, 0.38, 0.44] : DOORC[(hash(bd.id * 13 + 5) * DOORC.length) | 0]);
    const low = bd.open > 0.4 && nearWall(d.nx, d.nz) ? 0.2 : 1, op = bd.open > 0.4;
    if (bd.dst === 0) {
      const sh = bd.bang > 0 ? Math.sin(W.t * 45) * 0.03 : 0;
      // swing open on its hinge when someone goes through
      const want = (bd.dopenT || 0) > W.t ? 1 : 0;
      bd.dopen = (bd.dopen || 0) + (want - (bd.dopen || 0)) * Math.min(1, dt * Math.max(1, W.speed || 1) * 7);
      const tx = d.nz, tz = -d.nx;                       // along the wall
      const hx = d.wx + tx * 0.75, hz = d.wz + tz * 0.75;  // hinge
      const ang = -bd.dopen * 1.45;                         // swings inward
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const ox = -tx * 0.75, oz = -tz * 0.75;               // centre of the slab rotated about the hinge
      const rx = ox * ca + oz * sa, rz = -ox * sa + oz * ca;
      slab(hx + rx + d.nx * 0.05 + d.nz * sh, 0, hz + rz + d.nz * 0.05 + d.nx * sh, yaw + ang, 0, low, col);
      if (bd.dopen > 0.05 && !op) put(d.wx + d.nx * 0.02, 0, d.wz + d.nz * 0.02, 1.5 * Math.min(1, bd.dopen * 1.3), 2.3, 0.04, yaw, 0, 0.04, 0.035, 0.03); // dark opening behind it
      // boards nailed across the inside of the door
      const pl = low < 1 ? 0 : bd.doorPl || 0;
      for (let q = 0; q < pl; q++) put(d.wx - d.nx * 0.12, 0.45 + q * 0.62, d.wz - d.nz * 0.12, 1.75, 0.15, 0.05, yaw + (hash(bd.id * 7 + q) - 0.5) * 0.06, 0, 0.62, 0.46, 0.28);
    } else {
      // smashed in: dark doorway, door slab flat on the floor inside, splinters
      if (!op) put(d.wx + d.nx * 0.02, 0, d.wz + d.nz * 0.02, 1.5, 2.3, 0.06, yaw, 0, 0.03, 0.025, 0.02);
      slab(d.wx - d.nx * 0.35, 0.08, d.wz - d.nz * 0.35, yaw + 0.2, -Math.PI / 2, 1, col);
      put(d.wx + d.nx * 0.6, 0.02, d.wz + d.nz * 0.6, 0.3, 0.04, 0.1, yaw + 0.7, 0, 0.5, 0.35, 0.2);
      put(d.wx + d.nx * 0.9 + d.nz * 0.4, 0.02, d.wz + d.nz * 0.9 + d.nx * 0.4, 0.4, 0.04, 0.08, yaw - 0.5, 0, 0.5, 0.35, 0.2);
    }
  }
  M.count = n; M.instanceMatrix.needsUpdate = true; M.instanceColor.needsUpdate = true;
  for (const q of [S, K]) { q.count = ns; q.instanceMatrix.needsUpdate = true; q.instanceColor.needsUpdate = true; }
}
const DOORC = [[0.45, 0.27, 0.16], [0.62, 0.18, 0.15], [0.16, 0.34, 0.3], [0.2, 0.3, 0.46], [0.36, 0.22, 0.14], [0.78, 0.74, 0.66], [0.55, 0.38, 0.2]];
