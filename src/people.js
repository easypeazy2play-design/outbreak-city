// GPU-animated people: picks a clip for every visible agent from its sim state,
// crossfades between clips, and writes instance attributes for body + props.
import { litAt, LIT } from './lights.js';
import { beginFurniture, endFurniture, drawInterior, putFurniture } from './interiors.js';
import { LOOT } from './unrest.js';
import { GUNNER } from './humvee.js';
import { CAR } from './cars.js';
import { ACT, TOOLC, actY } from './acts.js';
import { fatigueOf } from './fatigue.js';
import { ensure } from './indoor.js';
import { sleeves, gore } from './looks.js';
import { own, rateOf, FALLS, fallOf } from './moves.js';
import { B as BD, kneeling } from './bodies.js';
import { drawWorkProps } from './barricade.js';
import * as THREE from 'three';
import { C } from './city.js';
import { W, CFG, roofY } from './state.js';
import { KEPT, A, ST, RO, MD, MAXA } from './sim.js';
import { BARS } from './barriers.js';
import { bakeCharacters, bodyMaterial, bodyDepthMaterial, propMaterial, propDepthMaterial, clipFrames, CLIP, CLIPS, CH, PROPS } from './chars.js';

let SCALE = 1.2; // people are drawn a little larger than life when the camera is far off, so they still read
const IDX = {}; // clip name -> index
// sized at buildPeople(): MAXA isn't available yet while the modules are still loading (import cycle)
let cur, prv, ct, pt, bl, lastSt;
function allocState() {
  if (cur && cur.length >= MAXA) return;
  cur = new Int16Array(MAXA).fill(-1); prv = new Int16Array(MAXA).fill(-1);
  ct = new Float32Array(MAXA); pt = new Float32Array(MAXA); bl = new Float32Array(MAXA); lastSt = new Uint8Array(MAXA);
}
let M = null;

function mkInst(geo, cap, mat, depth) {
  const g = geo.clone();
  const arr = { A: new Float32Array(cap * 4), B: new Float32Array(cap * 4) };
  g.setAttribute('aAnimA', new THREE.InstancedBufferAttribute(arr.A, 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aAnimB', new THREE.InstancedBufferAttribute(arr.B, 4).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.InstancedMesh(g, mat, cap);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.customDepthMaterial = depth; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
  return { m, g, arr, cap, n: 0 };
}

export function buildPeople(grp) {
  allocState();
  if (!CH.tex) bakeCharacters();
  TACKLED_DUR = CLIP.tackled.dur;
  CLIPS.forEach((c, i) => (IDX[c.name] = i));
  M = { body: [], props: {} };
  for (const lod of [0, 1, 2]) {
    const cap = lod === 0 ? 2600 : 7000;
    const b = mkInst(CH.geo[lod], cap, bodyMaterial(lod), bodyDepthMaterial(lod));
    for (const k of ['aCol0', 'aCol1', 'aCol2', 'aCol3']) { b[k] = new Float32Array(cap * 4); b.g.setAttribute(k, new THREE.InstancedBufferAttribute(b[k], 4).setUsage(THREE.DynamicDrawUsage)); }
    grp.add(b.m); M.body.push(b);
  }
  for (const [name, p] of Object.entries(PROPS)) {
    const cap = name === 'shield' ? 900 : 2600;
    const pm = mkInst(CH.propGeo[name], cap, propMaterial(p.slot, name === 'visor' ? { transparent: true, opacity: 0.7 } : {}), propDepthMaterial(p.slot));
    pm.m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    if (name === 'visor') pm.m.castShadow = false;
    grp.add(pm.m); M.props[name] = pm;
  }
  cur.fill(-1); prv.fill(-1);
}

// ---------- per-agent clip choice ----------
const tmp = [0, 0, 0];
let TACKLED_DUR = 0.8;
function choose(i, spd, lethal) {
  const s = A.st[i], role = A.role[i];
  if (globalThis.__fc && globalThis.__fc[i]) return [globalThis.__fc[i], null, 1]; // debug: force a clip
  if (s === ST.ALIVE && ACT.has(i)) { const a = ACT.get(i); return [a.clip, a.t]; }
  if (s === ST.CORPSE) {
    const F = FALLS[BD.lie[i]] || FALLS[0], g = CLIP[F[2]].dur;
    if (A.rise[i] > 0 && A.rise[i] < g) return [F[2], g - A.rise[i]];
    if (F[0] && A.deadT[i] < CLIP[F[0]].dur) return [F[0], A.deadT[i]];
    return [F[1], 0];
  }
  if (A.climbT[i] > 0) return ['climb', (1 - A.climbT[i] / A.cdur[i]) * 1.3];
  if (A.entT[i] > 0 && spd < 0.3 && s === ST.ALIVE) return ['open', A.edur[i] - A.entT[i]];
  if (s === ST.ZOMBIE) {
    if (A.bar[i] >= 0 && A.barT[i] > 0.05) return [(i % 3 === 0) ? 'zpound' : 'zreach', null, 1];
    if (A.mode[i] === MD.ZG) { const v = A.tgt[i]; return [v >= 0 && BD.hk[v] ? 'zgrabB' : 'zgrab', v >= 0 ? BD.ht[v] : 0]; }
    if (A.hitT[i] > 0) return ['hit', 0.45 - A.hitT[i]];
    if (A.stagT[i] > 0) return ['stagger', null, 1];
    if (A.tackT[i] > 0 && A.mode[i] === MD.ZT) return ['zdive', 0.6 - A.tackT[i]];
    if (kneeling(i)) return [A.mode[i] === MD.ZF ? 'zfeed' : 'zmaul', null, 1];
    if (A.pound[i] > 0) return ['zpound', null, 1.3];
    if (A.atkT[i] > 0) return ['zattack', 0.8 - A.atkT[i]];
    if (A.mode[i] === MD.ZF && spd < 0.25) return ['zfeed', null, 1];
    if (A.mode[i] === MD.ZD && spd < 0.6) return ['zpound', null, 1];
    if (spd > 2.2) return ['zrun', null, spd / 3.9];
    if (spd > 0.25) return ['zwalk', null, Math.max(0.6, spd / 1.25)];
    return ['zidle', null, 1];
  }
  if (BD.hold[i] >= 0) return [BD.hk[i] ? 'struggleB' : 'struggle', BD.ht[i]];
  if (A.downT[i] > 0) { const face = BD.lie[i] === 4; return A.fallT[i] < TACKLED_DUR ? [face ? 'fallF' : 'tackled', A.fallT[i]] : [A.pin[i] >= 0 ? (face ? 'pinnedF' : 'pinned') : face ? 'deadF' : 'dead', null, 1]; }
  if (A.upT[i] > 0) return [BD.lie[i] === 4 ? 'getupF' : 'getup', 1.5 - A.upT[i]];
  if (A.shoveT[i] > 0) return ['shoveOff', 0.5 - A.shoveT[i]];
  if (role === RO.CIV) {
    if (A.weap[i] && A.fireT[i] > 0) return ['fireP', 0.24 - A.fireT[i]];
    if (A.weap[i] && A.mode[i] === MD.IDLE && A.tgt[i] >= 0 && A.st[A.tgt[i]] === ST.ZOMBIE) return ['aimP', null, 1];
    if (A.mode[i] === MD.INJ) return ['injured', null, 1];
    if (LOOT.has(i)) return spd > 0.3 ? ['carry', null, Math.max(0.7, spd / 1.3)] : ['carryIdle', null, 1];
    if (A.shoveT[i] > 0) return ['shoveOff', 0.5 - A.shoveT[i]];
    if (A.stun[i] > 0.15) return ['grabbed', null, 1];
    if (A.stagT[i] > 0) return A.stagT[i] > 0.9 && spd > 1.5 && A.mode[i] === MD.FLEE ? ['stumble', 1.1 - (A.stagT[i] - 0.9) * 2.75] : ['stagger', null, 1.1];
    if (A.hitT[i] > 0) return ['hit', 0.45 - A.hitT[i]];
    if (A.pound[i] > 0 && A.mode[i] === MD.HIDE) return ['knock', null, 1];
    if (A.mode[i] === MD.HIDE && A.panic[i] < 0.6 && spd > 0.25 && spd < 1.6) return ['sneak', null, Math.max(0.7, spd / 1.0)];
    if (A.mode[i] === MD.WATCH) return [(i % 4 === 0) ? 'call' : 'phone', null, 1];
    if (A.mode[i] === MD.HELP && spd < 0.6) return ['kneel', null, 1];
    if (spd > 2.3) return [A.panic[i] > 0.75 && (i % 3 === 0) ? 'panic' : 'run', null, spd / 3.8];
    if (spd > 0.25) return ['walk', null, Math.min(1.7, Math.max(0.6, spd / 1.35))];
    if (A.panic[i] > 0.85 && A.mode[i] !== MD.BOARD) return ['cower', null, 1];
    return ['idle', null, 1];
  }
  // responders
  if (A.placeT[i] > 0 && A.task[i] >= 0 && spd < 0.6) return ['place', 1.1 - A.placeT[i]];
  if (A.task[i] >= 0) { const b = BARS.find((q) => q.id === A.task[i]); if (b && b.state === 'carried') return spd > 0.3 ? ['carry', null, Math.max(0.7, spd / 1.3)] : ['carryIdle', null, 1]; }
  const rifle = A.weap[i] === 2, shield = A.shield[i] === 1;
  const t = A.tgt[i], engaged = t >= 0 && A.st[t] === ST.ZOMBIE;
  if (A.stagT[i] > 0) return ['stagger', null, 1];
  if (shield) {
    if (A.hitT[i] > 0) return ['shieldHit', 0.45 - A.hitT[i]];
    if (A.bashT[i] > 0) return ['shieldBash', 0.6 - A.bashT[i]];
    if (lethal && engaged && A.fireT[i] > 0) return ['braceFire', 0.24 - A.fireT[i]];
    if (spd > 0.4) return ['shieldWalk', null, Math.max(0.6, spd / 1.35)];
    if (engaged && lethal) return ['braceAim', null, 1];
    return ['brace', null, 1];
  }
  if (A.hitT[i] > 0) return ['hit', 0.45 - A.hitT[i]];
  if (A.reloadT[i] > 0) return rifle ? ['reloadR', 2.2 - A.reloadT[i]] : ['reloadP', 1.6 - A.reloadT[i]];
  if (A.batT[i] > 0) return ['baton', 0.7 - A.batT[i]];
  if (GUNNER.has(i)) return A.fireT[i] > 0 ? ['fireR', 0.16 - A.fireT[i]] : ['aimR', null, 1];
  { const tc = TOOLC.get(i); if (tc) { if (W.t < tc.until) return [tc.clip, W.t - tc.t0]; TOOLC.delete(i); } }
  // worn out and nothing to shoot at this second: bent over, hands on knees
  if (role !== RO.CIV && s === ST.ALIVE && spd < 0.3 && A.tgt[i] < 0 && fatigueOf(i) > 0.62) return ['winded', null, 1];
  if (A.fireT[i] > 0) return rifle ? ['fireR', 0.16 - A.fireT[i]] : ['fireP', 0.24 - A.fireT[i]];
  const armed = rifle || (lethal && engaged);
  if (spd > 2.6 && !engaged) return [rifle ? 'runR' : 'run', null, spd / 3.8];
  if (spd > 0.3) return [armed ? (rifle ? 'walkR' : 'walkP') : 'walk', null, Math.max(0.6, spd / 1.35)];
  if (armed && engaged) return [rifle ? 'aimR' : 'aimP', null, 1];
  if (rifle) return ['guardR', null, 1];
  if (!lethal && A.say[i] > 0) return ['shout', null, 1];
  return ['idle', null, 1];
}

function hash(a) { a = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b); a ^= a >>> 13; a = Math.imul(a, 0xc2b2ae35); a ^= a >>> 16; return (a >>> 0) / 4294967296; }

// writes an instance; returns false when full
let LODB = null;
function writeBody(k, x, z, yaw, Af, Bf, c0, c1, c2, c3, y = 0) {
  const b = LODB, o = k * 16, c = Math.cos(yaw) * SCALE, s = Math.sin(yaw) * SCALE, m = b.m.instanceMatrix.array;
  m[o] = c; m[o + 1] = 0; m[o + 2] = -s; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = SCALE; m[o + 6] = 0; m[o + 7] = 0;
  m[o + 8] = s; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
  b.arr.A.set(Af, k * 4); b.arr.B.set(Bf, k * 4);
  b.aCol0.set(c0, k * 4); b.aCol1.set(c1, k * 4); b.aCol2.set(c2, k * 4); b.aCol3.set(c3, k * 4);
  if (litAt(x, z)) for (const C4 of [b.aCol0, b.aCol1, b.aCol2, b.aCol3]) { C4[k * 4] *= LIT[0]; C4[k * 4 + 1] *= LIT[1]; C4[k * 4 + 2] *= LIT[2]; } // standing in the light
}
function writeProp(name, bodyK, Af, Bf, r, g, bb) {
  const p = M.props[name]; if (p.n >= p.cap) return;
  const k = p.n++, src = LODB.m.instanceMatrix.array, dst = p.m.instanceMatrix.array;
  for (let j = 0; j < 16; j++) dst[k * 16 + j] = src[bodyK * 16 + j];
  p.arr.A.set(Af, k * 4); p.arr.B.set(Bf, k * 4);
  litAt(src[bodyK * 16 + 12], src[bodyK * 16 + 14]); const ic = p.m.instanceColor.array; ic[k * 3] = r * LIT[0]; ic[k * 3 + 1] = g * LIT[1]; ic[k * 3 + 2] = bb * LIT[2];
}

const Af = new Float32Array(4), Bf = new Float32Array(4), c0 = new Float32Array(4), c1 = new Float32Array(4), c2 = new Float32Array(4), c3 = new Float32Array(4);
const MISSING = {};
function clipName(i) { const c = CLIPS[cur[i]]; if (!c && cur[i] >= 0 && !MISSING['#' + cur[i]]) { MISSING['#' + cur[i]] = 1; console.warn('bad clip index', cur[i], A.role[i], A.mode[i], A.st[i]); } return c ? c.name : ''; }
const STR = { role: 0, hp: 100, bite: 0, fear: 0, out: true };
function street(i) { STR.role = A.st[i] === ST.ZOMBIE ? 0 : A.role[i]; STR.hp = A.hp[i]; STR.bite = A.bite[i] > 0; STR.fear = Math.max(A.panic[i], W.phase >= 2 ? A.fear[i] * 0.6 : 0); return STR; }
function frames(i, want, dt, spd) {
  let [name, tFixed, rate] = want;
  if (!globalThis.__fc) { const n = own(name, A.pid[i], spd, street(i)); if (n !== name) { name = n; rate = rateOf(n, spd); } }
  let ci = IDX[name];
  if (ci === undefined) { if (!MISSING[name]) { MISSING[name] = 1; console.warn('missing clip', name, A.role[i], A.mode[i]); } name = A.st[i] === ST.ZOMBIE ? 'zidle' : 'idle'; tFixed = null; ci = IDX[name]; }
  if (cur[i] !== ci) {
    if (cur[i] < 0) { cur[i] = ci; bl[i] = 1; ct[i] = tFixed ?? hash(i) * CLIP[name].dur; }
    else { prv[i] = cur[i]; pt[i] = ct[i]; cur[i] = ci; bl[i] = 0; ct[i] = tFixed ?? 0; }
  } else if (tFixed != null) ct[i] = tFixed; else ct[i] += dt * (rate || 1);
  if (bl[i] < 1) bl[i] = Math.min(1, bl[i] + dt / 0.2);
  clipFrames(name, ct[i], tmp, 0); Af[0] = tmp[0]; Af[1] = tmp[1]; Af[2] = tmp[2]; Af[3] = bl[i] * bl[i] * (3 - 2 * bl[i]);
  if (bl[i] < 1 && prv[i] >= 0) { const pn = CLIPS[prv[i]].name; clipFrames(pn, pt[i], tmp, 0); Bf[0] = tmp[0]; Bf[1] = tmp[1]; Bf[2] = tmp[2]; }
  else { Bf[0] = Af[0]; Bf[1] = Af[1]; Bf[2] = Af[2]; }
}

export function drawPeople(dt, vx0, vz0, vx1, vz1, dotMode) {
  allocState();
  for (const b of M.body) { b.n = 0; b.m.visible = false; }
  for (const p of Object.values(M.props)) p.n = 0;
  if (!dotMode) {
    SCALE = Math.min(1.45, Math.max(1.16, 1.16 + (W.camH - 170) * 0.0018)); // life size close in, a touch larger once they're specks
    const lod = W.camH < (W.quality > 1 ? 85 : 60) ? 0 : W.camH < (W.quality > 1 ? 185 : 130) ? 1 : 2;
    LODB = M.body[lod]; LODB.m.visible = true;
    const lethal = CFG.roe === 'lethal' ? true : CFG.roe === 'hold' ? false : W.lethal;
    const mg = 4;
    for (let i = 0; i < A.n; i++) {
      const s = A.st[i];
      if (s === 0 || CAR.has(i)) { cur[i] = -1; continue; }
      if (lastSt[i] !== s) { lastSt[i] = s; }
      const x = A.x[i], z = A.z[i];
      if (x < vx0 - mg || x > vx1 + mg || z < vz0 - mg || z > vz1 + mg) { cur[i] = -1; continue; }
      if (LODB.n >= LODB.cap) break;
      const spd = Math.hypot(A.vx[i], A.vz[i]);
      frames(i, choose(i, spd, lethal), dt, spd);
      const role = A.role[i];
      // colours: shirt(+long sleeves), pants(+camo), skin(+boot tone), hair(+blood)
      const zomb = s === ST.ZOMBIE || (s === ST.CORPSE && A.rise[i] > 0 && A.bite[i] >= 0 && role === RO.CIV && A.cr[i] < 0.2);
      c0[0] = A.cr[i]; c0[1] = A.cg[i]; c0[2] = A.cb[i]; c0[3] = role !== RO.CIV ? 1 : sleeves(A.pid[i]);
      c1[0] = A.pr[i]; c1[1] = A.pg[i]; c1[2] = A.pb[i]; c1[3] = role === RO.SOLDIER ? 1 : 0;
      c2[0] = A.kr[i]; c2[1] = A.kg[i]; c2[2] = A.kb[i]; c2[3] = role === RO.SOLDIER ? 1 : 0;
      c3[0] = A.hr[i]; c3[1] = A.hg[i]; c3[2] = A.hb[i];
      let blood = 0;
      if (s === ST.ZOMBIE) blood = gore(A.pid[i]);
      else if (s === ST.CORPSE) blood = A.burn[i] ? 0 : 0.5;
      else if (A.hp[i] < 70) blood = (70 - A.hp[i]) / 100;
      c3[3] = blood;
      if (s === ST.CORPSE && A.burn[i]) { c0[0] = c0[1] = c0[2] = 0.06; c1[0] = c1[1] = c1[2] = 0.05; c2[0] = c2[1] = c2[2] = 0.08; c3[0] = c3[1] = c3[2] = 0.04; }
      const k = LODB.n++;
      writeBody(k, x, z, A.h[i], Af, Bf, c0, c1, c2, c3, GUNNER.has(i) ? 1.25 : ACT.has(i) ? actY(i) : BD.lift[i]);
      // props
      const kf = s === ST.ALIVE && role === RO.CIV ? KEPT.get(i) : null; if (kf && (kf.col || kf.pack)) { const c = kf.col || kf.pack; writeProp('pack', k, Af, Bf, c[0], c[1], c[2]); if (kf.col) writeProp('band', k, Af, Bf, c[0] * 1.25, c[1] * 1.25, c[2] * 1.25); }
      if (role === RO.CIV && s === ST.ALIVE && A.weap[i]) { const clip = clipName(i); if (clip.endsWith('P')) writeProp('pistol', k, Af, Bf, 1, 1, 1); }
      if (role === RO.COP) {
        writeProp('cap', k, Af, Bf, 0.07, 0.08, 0.16);
        const clip = clipName(i);
        if (clip === 'baton') writeProp('baton', k, Af, Bf, 1, 1, 1);
        else if (s === ST.ALIVE && (clip.endsWith('P') || clip === 'reloadP')) writeProp('pistol', k, Af, Bf, 1, 1, 1);
      } else if (role === RO.SWAT || role === RO.SOLDIER) {
        const sw = role === RO.SWAT;
        writeProp('helmet', k, Af, Bf, sw ? 0.09 : 0.3, sw ? 0.09 : 0.32, sw ? 0.1 : 0.2);
        writeProp('vest', k, Af, Bf, sw ? 0.1 : 0.32, sw ? 0.1 : 0.34, sw ? 0.11 : 0.22);
        if (sw) writeProp('visor', k, Af, Bf, 1, 1, 1);
        if (s === ST.ALIVE) {
          if (A.shield[i]) { writeProp('shield', k, Af, Bf, 1, 1, 1); const clip = clipName(i); if (clip === 'braceAim' || clip === 'braceFire') writeProp('pistol', k, Af, Bf, 1, 1, 1); }
          else { const clip = clipName(i); if (!clip.startsWith('carry') && clip !== 'place' && clip !== 'climb') writeProp('rifle', k, Af, Bf, 1, 1, 1); }
        }
      }
      if (s === ST.ALIVE && (role === RO.CIV || role === RO.COP)) { const p = HELD[clipName(i)]; if (p) writeProp(p, k, Af, Bf, 1, 1, 1); }
    }
    // people inside buildings that the X-ray has cut open
    beginFurniture();
    // looters running off with their arms full
    if (!dotMode && W.camH < 260) for (const [j, l] of LOOT) {
      if (A.st[j] !== ST.ALIVE || A.x[j] < vx0 || A.x[j] > vx1 || A.z[j] < vz0 || A.z[j] > vz1) continue;
      const s = l.what === 'tv' ? 0.55 : l.what === 'crate' ? 0.5 : 0.45;
      putFurniture(l.what, A.x[j] + Math.sin(A.h[j]) * 0.42, l.what === 'tv' ? 0.55 : 0.75, A.z[j] + Math.cos(A.h[j]) * 0.42, A.h[j] + (l.what === 'tv' ? 0 : Math.PI / 2), 0, 0, null, s);
    }
    drawFurnitureIn(vx0, vz0, vx1, vz1);
    drawPosted(vx0, vz0, vx1, vz1, dt);
    drawIndoor(vx0, vz0, vx1, vz1, dt);
    endFurniture();
  }
  for (const b of M.body) {
    b.m.count = b.n; b.m.castShadow = W.agentShadows;
    b.m.instanceMatrix.needsUpdate = true;
    for (const at of ['aAnimA', 'aAnimB', 'aCol0', 'aCol1', 'aCol2', 'aCol3']) b.g.attributes[at].needsUpdate = true;
  }
  for (const p of Object.values(M.props)) {
    p.m.count = p.n; p.m.visible = !dotMode; p.m.castShadow = W.agentShadows && p.m !== M.props.visor.m;
    p.m.instanceMatrix.needsUpdate = true; p.m.instanceColor.needsUpdate = true;
    p.g.attributes.aAnimA.needsUpdate = true; p.g.attributes.aAnimB.needsUpdate = true;
  }
}

function drawFurnitureIn(vx0, vz0, vx1, vz1) {
  for (const b of W.openB || []) {
    if (b.open < 0.3) continue;
    if (!b.draw && !b.arena || b.collapsed || !b.door || b.door.wx === undefined || b.channel) continue;
    if (b.x1 < vx0 || b.x0 > vx1 || b.z1 < vz0 || b.z0 > vz1) continue;
    drawInterior(b);
  }
}
// clips that play once from a set moment; everything else loops at the speed they're actually moving
const ONCE = new Set(['zdive', 'pickup', 'place', 'tackled', 'death', 'getup', 'getup2', 'getup3', 'death2', 'death3', 'shoveOff', 'sitdown', 'standup', 'sitdownB', 'standupB', 'climb', 'zattack2', 'fallF', 'getupF', 'struggle', 'struggleB', 'zgrab', 'zgrabB']); // (a struggle runs on the clock the two of them share)
const IND = { role: 0, hp: 100, bite: false, fear: 0, out: false };
function pose(a, dt) { // the same blending the people in the street get
  let name = a.clip === 'pace' ? ((a._v || 0) > 0.25 ? 'walk' : 'idle3') : a.clip; if (IDX[name] === undefined) { if (!MISSING[name]) { MISSING[name] = 1; console.warn('missing clip', name, 'indoors'); } name = a.zom ? 'zidle' : 'idle'; }
  if (a.dead) { // which way they went down
    if (a._f === undefined) a._f = a.lie ?? fallOf(a.pid);
    const F = FALLS[a._f]; name = a.rise > 0 && a.rise < CLIP[F[2]].dur ? F[2] : F[0] && a.ct < CLIP[F[0]].dur ? F[0] : F[1];
  } else { a._f = undefined; IND.hp = a.hp; IND.bite = a.bite > 0; IND.fear = a.zom ? 0 : a.scared ? 0.6 : 0; name = own(name, a.pid, a._v || 0, IND); if (!CLIP[name].loop && !ONCE.has(name) && a._c === name && a._t >= CLIP[name].dur) a._did = name; if (a._did === name) name = 'idle3'; else if (a._did && a.clip !== a._did) a._did = null; }
  if (a._c !== name) { a._p = a._c; a._pt = a._t || 0; a._c = name; a._b = a._p === undefined ? 1 : 0; a._t = ONCE.has(name) ? 0 : a._p === undefined ? a.role * 7 : 0; }
  const v = dt > 0 ? Math.hypot(a.x - (a._x ?? a.x), a.z - (a._z ?? a.z)) / dt : 0; a._v = (a._v ?? v) + (v - (a._v ?? v)) * Math.min(1, dt * 8); a._x = a.x; a._z = a.z;
  if (a.dead && name.startsWith('getup')) a._t = CLIP[name].dur - Math.max(0, a.rise); else if (ONCE.has(name)) a._t = a.ct || 0; else a._t += dt * rateOf(name, a._v);
  if (a._b < 1) a._b = Math.min(1, a._b + dt / 0.22);
  clipFrames(name, a._t, tmp, 0); Af[0] = tmp[0]; Af[1] = tmp[1]; Af[2] = tmp[2]; Af[3] = a._b * a._b * (3 - 2 * a._b);
  if (a._b < 1) { clipFrames(a._p, a._pt, tmp, 0); Bf[0] = tmp[0]; Bf[1] = tmp[1]; Bf[2] = tmp[2]; } else Bf.set(Af);
}
// up in the stands: everybody who isn't down on the pitch has a seat of their own
let SEATS = null;
function seats(b) {
  if (SEATS && SEATS.b === b) return SEATS; SEATS = []; SEATS.b = b; const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, hx = b.x1 - cx, hz = b.z1 - cz;
  for (const [n, d, y, s] of [[11, 1.55, 1.79, 0.44], [9, 14.1, 9.29, 0.6]]) for (let k = 0; k < n; k++) for (const [nx, nz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) for (let t = -(nz ? hx : hz) + 7; t < (nz ? hx : hz) - 7; t += 1.15) { if (nz > 0 && Math.abs(t) < 5.6 || nz < 0 && Math.abs(t) < 2.8) continue; const o = d + k * 0.86; SEATS.push([cx + (nz ? t : nx * (hx + o)), cz + (nz ? nz * (hz + o) : t), y + k * s, Math.atan2(-nx, -nz), (n === 11 ? 0 : 40) + k * 2 + Math.abs(t) * 0.25 + (nz < 0 ? 0 : 8)]); }
  SEATS.sort((p, q) => p[4] - q[4]); return SEATS;
}
function seated(b, sc) {
  const S = seats(b), taken = sc.seat || (sc.seat = new Map());
  for (const a of sc.up.concat(sc.upZ)) { if (a.seat !== undefined && taken.get(a.seat) === a) continue; let k = Math.min(S.length - 1, (a.role * Math.max(240, (sc.up.length + sc.upZ.length) * 2.2)) | 0), n = 0; while (taken.has(k) && n++ < 400) k = (k + 1) % S.length; a.seat = k; taken.set(k, a); }
  if (taken.size > (sc.up.length + sc.upZ.length) * 1.3 + 20) for (const [k, a] of taken) if (!sc.up.includes(a) && !sc.upZ.includes(a)) taken.delete(k);
}
function drawIndoor(vx0, vz0, vx1, vz1, dt) {
  dt = W.paused ? 0 : Math.min(dt || 0.016, 0.1) * Math.max(1, W.speed || 1);
  for (const b of W.openB || []) {
    if (b.open < 0.3 || b.x1 < vx0 || b.x0 > vx1 || b.z1 < vz0 || b.z0 > vz1) continue;
    const sc = ensure(b); if (!sc) continue;
    drawWorkProps(b, sc); if (b.arena) seated(b, sc);
    for (const l of b.arena && W.camH < 230 ? [sc.civ, sc.zom, sc.dead, sc.up, sc.upZ] : [sc.civ, sc.zom, sc.dead]) for (const a of l) {
      if (LODB.n >= LODB.cap) return; if (a.up) continue;
      if (l === sc.up || l === sc.upZ) { const q = SEATS[a.seat]; if (!q || q[0] < vx0 || q[0] > vx1 || q[1] < vz0 || q[1] > vz1) continue; if (!a.sts) { a.x = q[0]; a.z = q[1]; a.y = q[2]; a.h = q[3] + (a.role - 0.5) * 0.5; a.clip = a.zom ? 'zidle' : sc.upZ.length ? 'cower' : a.role < 0.5 ? 'sit' : a.role < 0.65 ? 'sitlean' : a.role < 0.8 ? 'sitphone' : a.role < 0.9 ? 'sitread' : 'siteat'; } }
      const L = a.L; pose(a, dt);
      c0[0] = L.shirt[0]; c0[1] = L.shirt[1]; c0[2] = L.shirt[2]; c0[3] = a.duty ? 1 : sleeves(a.pid);
      c1[0] = L.pants[0]; c1[1] = L.pants[1]; c1[2] = L.pants[2]; c1[3] = 0;
      c2[0] = L.skin[0]; c2[1] = L.skin[1]; c2[2] = L.skin[2]; c2[3] = 0;
      c3[0] = L.hair[0]; c3[1] = L.hair[1]; c3[2] = L.hair[2]; c3[3] = a.zom ? gore(a.pid) : a.dead ? 0.5 : a.hp < 70 ? (70 - a.hp) / 100 : 0;
      const k = LODB.n++; writeBody(k, a.x, a.z, a.h, Af, Bf, c0, c1, c2, c3, (a.y || 0) + (a.lift || 0));
      if (a.duty === 1) { if (a.role < 0.6 || a._c === 'aimP' || a._c === 'fireP') writeProp('cap', k, Af, Bf, 0.07, 0.08, 0.16); if (!a.zom && !a.dead && (a._c === 'aimP' || a._c === 'fireP' || a._c === 'walkP')) writeProp('pistol', k, Af, Bf, 1, 1, 1); }
      const p = HELD[a._c]; if (p) writeProp(p, k, Af, Bf, 1, 1, 1);
    }
  }
}
// a stronghold's armed people, up on its roof and on the platforms behind its walls
function drawPosted(vx0, vz0, vx1, vz1, dt) {
  dt = W.paused ? 0 : Math.min(dt || 0.016, 0.1) * Math.max(1, W.speed || 1);
  for (const s of W.strong || []) for (const a of s.guards || []) {
    if (a.x < vx0 - 4 || a.x > vx1 + 4 || a.z < vz0 - 4 || a.z > vz1 + 4 || LODB.n >= LODB.cap || a.post.roof && (s.b.open > 0.05 || s.b.collapsed)) continue;
    const L = a.L; if (a.clip === 'fireR') a.ct = Math.max(0, 0.16 - a.fire); pose(a, dt); if (a.clip === 'fireR') { clipFrames('fireR', a.ct, tmp, 0); Af[0] = Bf[0] = tmp[0]; Af[1] = Bf[1] = tmp[1]; Af[2] = Bf[2] = tmp[2]; }
    c0[0] = L.shirt[0]; c0[1] = L.shirt[1]; c0[2] = L.shirt[2]; c0[3] = sleeves(a.pid); c1[0] = L.pants[0]; c1[1] = L.pants[1]; c1[2] = L.pants[2]; c1[3] = 0;
    c2[0] = L.skin[0]; c2[1] = L.skin[1]; c2[2] = L.skin[2]; c2[3] = 0; c3[0] = L.hair[0]; c3[1] = L.hair[1]; c3[2] = L.hair[2]; c3[3] = 0;
    const k = LODB.n++; writeBody(k, a.x, a.z, a.h, Af, Bf, c0, c1, c2, c3, a.post.roof ? roofY(s.b.h) - 0.6 : a.post.y); writeProp('rifle', k, Af, Bf, 1, 1, 1);
  }
}
const HELD = { phone: 'phone', sitphone: 'phone', torch: 'torch', read: 'book', sitread: 'book', write: 'book', drink: 'cup', sweep: 'broom', call: 'phone', call2: 'phone' };
export function debugClip(i) { const c = CLIPS[cur[i]]; return c ? c.name + '@' + ct[i].toFixed(2) : String(cur[i]); }
