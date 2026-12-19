// GPU-animated people: picks a clip for every visible agent from its sim state,
// crossfades between clips, and writes instance attributes for body + props.
import { beginFurniture, endFurniture, drawInterior, pushOutFurniture, layout, putFurniture, findPath, clearLine } from './interiors.js';
import { LOOT } from './unrest.js';
import { GUNNER } from './humvee.js';
import { CAR } from './cars.js';
import { ACT, TOOLC, actY } from './acts.js';
import { fatigueOf } from './fatigue.js';
import { isMed, hospitalPrep, hospitalCiv, pickTurner } from './hospital.js';
import { work, lendHand, helpStep, syncBarricade, drawWorkProps, dropJob } from './barricade.js';
import * as THREE from 'three';
import { C } from './city.js';
import { W, CFG } from './state.js';
import { A, ST, RO, MD, MAXA } from './sim.js';
import { BARS } from './barriers.js';
import { bakeCharacters, bodyMaterial, bodyDepthMaterial, propMaterial, propDepthMaterial, clipFrames, CLIP, CLIPS, CH, PROPS } from './chars.js';

const SCALE = 1.35;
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
  TACKLED_DUR = CLIP.tackled.dur; DEATH_DUR = CLIP.death.dur;
  CLIPS.forEach((c, i) => (IDX[c.name] = i));
  M = { body: [], props: {} };
  for (const lod of [0, 1]) {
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
let TACKLED_DUR = 0.8, DEATH_DUR = 1.8;
function choose(i, spd, lethal) {
  const s = A.st[i], role = A.role[i];
  if (globalThis.__fc && globalThis.__fc[i]) return [globalThis.__fc[i], null, 1]; // debug: force a clip
  if (s === ST.ALIVE && ACT.has(i)) { const a = ACT.get(i); return [a.clip, a.t]; }
  if (s === ST.CORPSE) {
    if (A.rise[i] > 0 && A.rise[i] < 1.5) return ['getup', 1.5 - A.rise[i]];
    if (A.deadT[i] < DEATH_DUR) return ['death', A.deadT[i]];
    if (A.deadT[i] < DEATH_DUR) return ['death', A.deadT[i]];
    return ['dead', 0];
  }
  if (A.climbT[i] > 0) return ['climb', (1 - A.climbT[i] / A.cdur[i]) * 1.3];
  if (A.entT[i] > 0 && spd < 0.3 && s === ST.ALIVE) return ['open', A.edur[i] - A.entT[i]];
  if (s === ST.ZOMBIE) {
    if (A.bar[i] >= 0 && A.barT[i] > 0.05) return [(i % 3 === 0) ? 'zpound' : 'zreach', null, 1];
    if (A.tackT[i] > 0) return ['ztackle', 0.6 - A.tackT[i]];
    if (A.mode[i] === MD.ZT) return ['zmaul', null, 1];
    if (A.hitT[i] > 0) return ['hit', 0.45 - A.hitT[i]];
    if (A.stagT[i] > 0) return ['stagger', null, 1];
    if (A.pound[i] > 0) return ['zpound', null, 1.3];
    if (A.atkT[i] > 0) return ['zattack', 0.8 - A.atkT[i]];
    if (A.mode[i] === MD.ZF) return ['zfeed', null, 1];
    if (A.mode[i] === MD.ZD && spd < 0.6) return ['zpound', null, 1];
    if (spd > 2.2) return ['zrun', null, spd / 3.9];
    if (spd > 0.25) return ['zwalk', null, Math.max(0.6, spd / 1.25)];
    return ['zidle', null, 1];
  }
  if (A.downT[i] > 0) return A.fallT[i] < TACKLED_DUR ? ['tackled', A.fallT[i]] : ['pinned', null, 1];
  if (A.upT[i] > 0) return ['getup', 1.5 - A.upT[i]];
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
  if (armed && (engaged || rifle)) return [rifle ? 'aimR' : 'aimP', null, 1];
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
}
function writeProp(name, bodyK, Af, Bf, r, g, bb) {
  const p = M.props[name]; if (p.n >= p.cap) return;
  const k = p.n++, src = LODB.m.instanceMatrix.array, dst = p.m.instanceMatrix.array;
  for (let j = 0; j < 16; j++) dst[k * 16 + j] = src[bodyK * 16 + j];
  p.arr.A.set(Af, k * 4); p.arr.B.set(Bf, k * 4);
  const ic = p.m.instanceColor.array; ic[k * 3] = r; ic[k * 3 + 1] = g; ic[k * 3 + 2] = bb;
}

const Af = new Float32Array(4), Bf = new Float32Array(4), c0 = new Float32Array(4), c1 = new Float32Array(4), c2 = new Float32Array(4), c3 = new Float32Array(4);
const IN_SHIRT = [[0.85, 0.85, 0.85], [0.2, 0.35, 0.65], [0.7, 0.18, 0.18], [0.3, 0.55, 0.35], [0.9, 0.75, 0.3], [0.15, 0.17, 0.2], [0.55, 0.4, 0.6]];
const IN_SKIN = [[0.94, 0.78, 0.65], [0.72, 0.52, 0.38], [0.55, 0.38, 0.27], [0.85, 0.66, 0.5]];

const MISSING = {};
function clipName(i) { const c = CLIPS[cur[i]]; if (!c && !MISSING['#' + cur[i]]) { MISSING['#' + cur[i]] = 1; console.warn('bad clip index', cur[i], A.role[i], A.mode[i], A.st[i]); } return c ? c.name : ''; }
function frames(i, want, dt) {
  let [name, tFixed, rate] = want;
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
    const lod = W.camH < 150 ? 0 : 1;
    LODB = M.body[lod]; LODB.m.visible = true;
    const lethal = CFG.roe === 'lethal' ? true : CFG.roe === 'hold' ? false : W.lethal;
    const mg = 4;
    for (let i = 0; i < A.n; i++) {
      const s = A.st[i];
      if (s === 0 || CAR.has(i)) { cur[i] = -1; continue; }
      if (lastSt[i] !== s) { if (s === ST.ZOMBIE && lastSt[i] === ST.CORPSE) {} lastSt[i] = s; }
      const x = A.x[i], z = A.z[i];
      if (x < vx0 - mg || x > vx1 + mg || z < vz0 - mg || z > vz1 + mg) { cur[i] = -1; continue; }
      if (LODB.n >= LODB.cap) break;
      const spd = Math.hypot(A.vx[i], A.vz[i]);
      frames(i, choose(i, spd, lethal), dt);
      const role = A.role[i];
      // colours: shirt(+long sleeves), pants(+camo), skin(+boot tone), hair(+blood)
      const zomb = s === ST.ZOMBIE || (s === ST.CORPSE && A.rise[i] > 0 && A.bite[i] >= 0 && role === RO.CIV && A.cr[i] < 0.2);
      c0[0] = A.cr[i]; c0[1] = A.cg[i]; c0[2] = A.cb[i]; c0[3] = role !== RO.CIV || hash(i * 7) < 0.4 ? 1 : 0;
      c1[0] = A.pr[i]; c1[1] = A.pg[i]; c1[2] = A.pb[i]; c1[3] = role === RO.SOLDIER ? 1 : 0;
      c2[0] = A.kr[i]; c2[1] = A.kg[i]; c2[2] = A.kb[i]; c2[3] = role === RO.SOLDIER ? 1 : 0;
      c3[0] = A.hr[i]; c3[1] = A.hg[i]; c3[2] = A.hb[i];
      let blood = 0;
      if (s === ST.ZOMBIE) blood = 0.55 + 0.25 * hash(i);
      else if (s === ST.CORPSE) blood = A.burn[i] ? 0 : 0.5;
      else if (A.hp[i] < 70) blood = (70 - A.hp[i]) / 100;
      c3[3] = blood;
      if (s === ST.CORPSE && A.burn[i]) { c0[0] = c0[1] = c0[2] = 0.06; c1[0] = c1[1] = c1[2] = 0.05; c2[0] = c2[1] = c2[2] = 0.08; c3[0] = c3[1] = c3[2] = 0.04; }
      const k = LODB.n++;
      writeBody(k, x, z, A.h[i], Af, Bf, c0, c1, c2, c3, GUNNER.has(i) ? 1.25 : ACT.has(i) ? actY(i) : 0);
      // props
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
          else { const clip = clipName(i); if (clip !== 'carry' && clip !== 'carryIdle' && clip !== 'place' && clip !== 'climb') writeProp('rifle', k, Af, Bf, 1, 1, 1); }
        }
      } else if (s === ST.ALIVE && A.mode[i] === MD.WATCH) writeProp('phone', k, Af, Bf, 1, 1, 1);
    }
    // people inside buildings that the X-ray has cut open
    const cut = W.cutCircle;
    beginFurniture();
    // looters running off with their arms full
    if (!dotMode && W.camH < 260) for (const [j, l] of LOOT) {
      if (A.st[j] !== ST.ALIVE || A.x[j] < vx0 || A.x[j] > vx1 || A.z[j] < vz0 || A.z[j] > vz1) continue;
      const s = l.what === 'tv' ? 0.55 : l.what === 'crate' ? 0.5 : 0.45;
      putFurniture(l.what, A.x[j] + Math.sin(A.h[j]) * 0.42, l.what === 'tv' ? 0.55 : 0.75, A.z[j] + Math.cos(A.h[j]) * 0.42, A.h[j] + (l.what === 'tv' ? 0 : Math.PI / 2), 0, 0, null, s);
    }
    if (cut && cut.r > 0 && W.camH < 340) drawFurnitureIn(cut, vx0, vz0, vx1, vz1);
    if (cut && cut.r > 0) drawIndoor(cut, vx0, vz0, vx1, vz1, dt);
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

// ---------- indoor scenes: persistent people inside buildings that are cut open ----------
// The sim tracks how many people / infected are inside; this gives them bodies and behaviour:
// barricading the door, waiting it out, then panic and the infected pouring in through the doorway.
function sceneActor(b, x, z, zom) {
  const s = (b.scSeed = (b.scSeed || b.id * 7919) + 1);
  return { x, z, h: hash(s) * 6.28, zom, t: hash(s + 3) * 5, sh: IN_SHIRT[(hash(s + 1) * 997 | 0) % IN_SHIRT.length], sk: IN_SKIN[(hash(s + 2) * 991 | 0) % IN_SKIN.length], fem: hash(s + 4) > 0.5, tgt: null, clip: 'idle', ct: 0, role: hash(s + 5), hold: 0 };
}
function stepScene(b, dt) {
  const sc = b.sc || (b.sc = { civ: [], zom: [], init: false });
  const x0 = b.x0 + 0.9, x1 = b.x1 - 0.9, z0 = b.z0 + 0.9, z1 = b.z1 - 0.9;
  const d = b.door, dx = d.wx - d.nx * 1.1, dz = d.wz - d.nz * 1.1;
  const rnd = () => [x0 + Math.random() * (x1 - x0), z0 + Math.random() * (z1 - z0)];
  const big = b.hospital ? 2.2 : 1, tC = Math.max(0, Math.min(b.occ | 0, 30 * big)), tZ = Math.max(0, Math.min(b.inf | 0, 24 * big));
  if (!sc.init) { sc.init = true; b.arrC = []; b.arrZ = []; for (let k = 0; k < tC; k++) { const p = rnd(); sc.civ.push(sceneActor(b, p[0], p[1], false)); } for (let k = 0; k < tZ; k++) { const p = rnd(); sc.zom.push(sceneActor(b, p[0], p[1], true)); } }
  // people turned inside: the one nearest an infected becomes one, where they stand
  let guard = 200;
  while (sc.civ.length > tC && guard-- > 0) {
    let bi = 0;
    const turning = sc.zom.length < tZ && !(b.arrZ && b.arrZ.length), pk = turning && isMed(b) ? pickTurner(sc) : -1;
    if (pk >= 0) bi = pk;
    else if (sc.zom.length) { let bd = 1e9; sc.civ.forEach((c, k) => { for (const z of sc.zom) { const q = (c.x - z.x) ** 2 + (c.z - z.z) ** 2; if (q < bd) { bd = q; bi = k; } } }); }
    else { let bd = 1e9; sc.civ.forEach((c, k) => { const q = (c.x - dx) ** 2 + (c.z - dz) ** 2 + (c.pid !== undefined ? 1e6 : 0); if (q < bd) { bd = q; bi = k; } }); } // whoever is nearest the door is the one who left (not the person being followed)
    const c = sc.civ.splice(bi, 1)[0]; if (!c) break;
    if (sc.zom.length < tZ) { c.zom = true; c.pat = null; c.seat = null; c.staff = false; c.tgt = null; c.t = 0; c.down = false; c.pin = null; c.grabT = 0; sc.zom.push(c); }
  }
  while (sc.civ.length < tC) { const p = b.arrC && b.arrC.length ? b.arrC.shift() : [dx + (Math.random() - 0.5), dz + (Math.random() - 0.5)]; const a = sceneActor(b, p[0], p[1], false); a.h = Math.atan2(-d.nx, -d.nz); a.tgt = rnd(); a.t = 4; sc.civ.push(a); }
  // infected arrive through the doorway
  while (sc.zom.length < tZ) { const p = b.arrZ && b.arrZ.length ? b.arrZ.shift() : [dx + (Math.random() - 0.5) * 0.6, dz + (Math.random() - 0.5) * 0.6]; const a = sceneActor(b, p[0], p[1], true); a.h = Math.atan2(-d.nx, -d.nz); sc.zom.push(a); }
  guard = 200;
  while (sc.zom.length > tZ && guard-- > 0) { let bi = 0, bd = 1e9; sc.zom.forEach((z, k) => { const q = (z.x - dx) ** 2 + (z.z - dz) ** 2 + (z.pid !== undefined ? 1e6 : 0); if (q < bd) { bd = q; bi = k; } }); sc.zom.splice(bi, 1); }
  layout(b);
  const med = isMed(b);
  if (med) hospitalPrep(b, sc);
  const clampIn = (a) => { pushOutFurniture(b, a); a.x = Math.min(x1, Math.max(x0, a.x)); a.z = Math.min(z1, Math.max(z0, a.z)); };
  // walk toward a spot; if furniture or a partition is in the way, route round it
  const go = (a, tx, tz, sp) => {
    let gx = tx, gz = tz;
    const L0 = Math.hypot(tx - a.x, tz - a.z);
    if (L0 > 0.7 && !clearLine(b, a.x, a.z, tx, tz)) {
      if (!a.path || Math.hypot((a.ptx || 0) - tx, (a.ptz || 0) - tz) > 0.6 || W.t - (a.pT || 0) > 1.5) { a.path = findPath(b, a.x, a.z, tx, tz) || []; a.ptx = tx; a.ptz = tz; a.pT = W.t; }
      while (a.path.length > 1 && Math.hypot(a.path[0][0] - a.x, a.path[0][1] - a.z) < 0.3) a.path.shift();
      if (a.path.length) { gx = a.path[0][0]; gz = a.path[0][1]; }
    } else a.path = null;
    const ex = gx - a.x, ez = gz - a.z, l = Math.hypot(ex, ez);
    if (l > 0.05) { const st = Math.min(l, sp * dt); a.x += (ex / l) * st; a.z += (ez / l) * st; a.h = Math.atan2(ex, ez); }
    clampIn(a);
    return Math.hypot(tx - a.x, tz - a.z);
  };
  const threat = b.dst === 0 && (b.bang > 0 || W.phase >= 3);
  if (!sc.zom.length) {
    // nobody infected inside yet: a few of them fortify the place with whatever's in the rooms,
    // the rest keep out of the way
    syncBarricade(b, !sc.synced); sc.synced = true;
    const winWork = b.win && b.win.some((w) => (w.st === 1 || w.bang > 0) && !w.brace && w.planks < w.maxPl && w.plan !== 'leave');
    const want = threat || winWork ? Math.min(sc.civ.length, sc.civ.length > 6 ? 3 : 2) : 0;
    let nw = sc.civ.filter((c) => c.worker).length;
    if (nw < want) {
      const free = sc.civ.filter((c) => !c.worker && !c.pat && !c.seat).sort((a, b2) => ((a.x - dx) ** 2 + (a.z - dz) ** 2) - ((b2.x - dx) ** 2 + (b2.z - dz) ** 2));
      for (const c of free.slice(0, want - nw)) c.worker = true;
    }
    sc.civ.forEach((c, k) => {
      let busy = false;
      if (c.pat && hospitalCiv(b, sc, c, dt, go, null, 1e9)) return;
      if (c.helpOn) busy = helpStep(sc, c, go);
      else if (c.worker || c.job) {
        busy = work(b, sc, c, dt, go, threat);
        if (!busy && c.worker && lendHand(b, sc, c, go)) busy = helpStep(sc, c, go);
        if (!busy && !threat && !winWork) c.worker = false;
      }
      if (busy) {
      } else if (med && hospitalCiv(b, sc, c, dt, go, null, 1e9)) {
      } else if (b.bang > 0 && c.role < 0.5) {
        // something is hammering on the door: back away from it and hide
        const ax = c.x - dx, az = c.z - dz, l = Math.hypot(ax, az) || 1;
        if (l < 6) { go(c, c.x + (ax / l) * 3, c.z + (az / l) * 3, 1.6); c.clip = 'walk'; } else c.clip = 'cower';
      } else {
        c.t -= dt;
        if (c.t <= 0) { c.t = 3 + c.role * 6; c.tgt = c.role < 0.35 ? rnd() : null; }
        if (c.tgt) { const l = go(c, c.tgt[0], c.tgt[1], 1.1); c.clip = l > 0.2 ? 'walk' : 'idle'; if (l <= 0.2) c.tgt = null; }
        else c.clip = W.phase >= 3 ? (c.role > 0.8 ? 'cower' : c.role > 0.6 ? 'call' : 'idle') : (c.role > 0.75 ? 'phone' : 'idle');
      }
    });
  } else {
    // they are inside: people run from the nearest one, the infected run them down
    for (const c of sc.civ) if (c.job || c.helpOn) dropJob(c);
    syncBarricade(b, !sc.synced); sc.synced = true;
    for (const c of sc.civ) {
      let nz = null, nd = 1e9;
      for (const z of sc.zom) { const q = (c.x - z.x) ** 2 + (c.z - z.z) ** 2; if (q < nd) { nd = q; nz = z; } }
      const dd = Math.sqrt(nd);
      // brought down: lie there under the one on top of them
      if (c.down) { c.ft += dt; c.clip = c.pat ? 'bedfear' : c.ft < TACKLED_DUR ? 'tackled' : 'pinned'; c.ct = c.ft; if (!c.pin || !sc.zom.includes(c.pin)) { c.down = false; c.pin = null; c.grabT = 0; } continue; }
      if (dd < 1.0) {
        if (c.pat) c.clip = 'bedfear'; else { c.clip = 'grabbed'; c.h = Math.atan2(nz.x - c.x, nz.z - c.z); }
        c.grabT = (c.grabT || 0) + dt;
        // held long enough: dragged to the floor (falls away from the attacker, like on the street)
        if (c.grabT > 0.9 && !sc.civ.some((o) => o.down && o.pin === nz)) { c.down = true; c.pin = nz; c.ft = 0; nz.vic = c; }
        continue;
      }
      c.grabT = 0;
      if (med && hospitalCiv(b, sc, c, dt, go, nz, dd)) continue;
      if (dd < 15) { const ax = c.x - nz.x, az = c.z - nz.z; const ox = c.x, oz = c.z; go(c, c.x + (ax / dd) * 2, c.z + (az / dd) * 2, 2.6); const mv = Math.hypot(c.x - ox, c.z - oz); c.clip = mv > 0.01 ? 'panic' : 'cower'; if (mv <= 0.01) c.h = Math.atan2(nz.x - c.x, nz.z - c.z); }
      else c.clip = 'cower';
    }
    for (const z of sc.zom) {
      let nc = null, nd = 1e9;
      for (const c of sc.civ) { const q = (c.x - z.x) ** 2 + (c.z - z.z) ** 2; if (q < nd) { nd = q; nc = c; } }
      if (!nc) { z.t -= dt; if (z.t <= 0) { z.t = 2 + Math.random() * 3; z.tgt = rnd(); } if (z.tgt) go(z, z.tgt[0], z.tgt[1], 0.9); z.clip = 'zwalk'; continue; }
      // pinning someone: straddle them from the feet end, face down over their chest
      if (z.vic && z.vic.down && z.vic.pin === z && sc.civ.includes(z.vic) && z.vic.pat) {
        // over the bed, tearing at the one lying in it
        const v = z.vic, yw = v.pat.yaw, k = Math.min(1, dt * 8);
        z.x += (v.x + Math.cos(yw) * 0.75 - z.x) * k; z.z += (v.z - Math.sin(yw) * 0.75 - z.z) * k; z.h = Math.atan2(v.x - z.x, v.z - z.z);
        z.clip = 'zfeed'; continue;
      }
      if (z.vic && z.vic.down && z.vic.pin === z && sc.civ.includes(z.vic)) {
        const v = z.vic, bx = Math.sin(v.h), bz = Math.cos(v.h);
        const k = Math.min(1, dt * 10);
        z.x += (v.x + bx * 0.15 - z.x) * k; z.z += (v.z + bz * 0.15 - z.z) * k; z.h = Math.atan2(-bx, -bz);
        z.clip = 'zmaul'; continue;
      }
      z.vic = null;
      // someone else already has them down: crowd in beside and tear at them; otherwise run them down and grab,
      // stopping at arm's length instead of walking into them
      const ex = nc.x - z.x, ez = nc.z - z.z, l = Math.hypot(ex, ez) || 1;
      const stand = nc.down ? 0.85 : 0.7;
      if (l > stand) go(z, nc.x - (ex / l) * stand, nc.z - (ez / l) * stand, 3.4);
      z.h = Math.atan2(ex, ez);
      z.clip = l < 1.0 ? (nc.down ? 'zfeed' : 'zattack') : 'zrun';
    }
  }
}
function drawFurnitureIn(cut, vx0, vz0, vx1, vz1) {
  for (const b of C.buildings) {
    if (!b.draw || b.collapsed || !b.door || b.door.wx === undefined || b.channel) continue;
    if (b.x1 < vx0 || b.x0 > vx1 || b.z1 < vz0 || b.z0 > vz1) continue;
    if (cut.r < 1e5) { const nx = Math.max(b.x0, Math.min(b.x1, cut.x)), nz = Math.max(b.z0, Math.min(b.z1, cut.z)); if ((nx - cut.x) ** 2 + (nz - cut.z) ** 2 > cut.r * cut.r) continue; }
    drawInterior(b, cut);
  }
}
function drawIndoor(cut, vx0, vz0, vx1, vz1, dt) {
  dt = W.paused ? 0 : Math.min(dt || 0.016, 0.1) * Math.max(1, W.speed || 1);
  const tFrames = (name, t, sp = 1) => { clipFrames(name, t * sp, tmp, 0); Af[0] = tmp[0]; Af[1] = tmp[1]; Af[2] = tmp[2]; Af[3] = 1; Bf.set(Af); };
  for (const b of C.buildings) {
    if (!b.draw || b.collapsed || (b.occ <= 0 && b.inf <= 0) || !b.door || b.door.wx === undefined) { if (b.sc && (b.occ <= 0 && b.inf <= 0)) b.sc = null; continue; }
    if (b.x1 < vx0 || b.x0 > vx1 || b.z1 < vz0 || b.z0 > vz1) continue;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    if (cut.r < 1e5 && (cx - cut.x) ** 2 + (cz - cut.z) ** 2 > (cut.r + 25) ** 2) continue;
    stepScene(b, dt);
    drawWorkProps(b, b.sc);
    for (const a of b.sc.civ.concat(b.sc.zom)) {
      if (LODB.n >= LODB.cap) return;
      if (cut.r < 1e5 && (a.x - cut.x) ** 2 + (a.z - cut.z) ** 2 > cut.r * cut.r) continue;
      c0[0] = a.sh[0]; c0[1] = a.sh[1]; c0[2] = a.sh[2]; c0[3] = a.role > 0.5 ? 1 : 0;
      c1[0] = 0.2; c1[1] = 0.22; c1[2] = 0.3; c1[3] = 0;
      c2[0] = a.sk[0]; c2[1] = a.sk[1]; c2[2] = a.sk[2]; c2[3] = 0;
      c3[0] = 0.12; c3[1] = 0.09; c3[2] = 0.06; c3[3] = 0;
      if (a.zom) { c0[0] = a.sh[0] * 0.5 + 0.15; c0[1] = a.sh[1] * 0.42; c0[2] = a.sh[2] * 0.42; c2[0] = 0.55; c2[1] = 0.64; c2[2] = 0.48; c3[3] = 0.6; }
      if (a.clip === 'pickup' || a.clip === 'place' || a.clip === 'tackled') tFrames(a.clip, a.ct || 0); else tFrames(a.clip, W.t + a.role * 7, a.clip === 'zrun' || a.clip === 'panic' || a.clip === 'carry' ? 1.1 : 1);
      if (a.zom && a.y > 0) a.y = Math.max(0, a.y - dt * 1.2);
      writeBody(LODB.n++, a.x, a.z, a.h, Af, Bf, c0, c1, c2, c3, a.y || 0);
    }
  }
}
export function debugClip(i) { const c = CLIPS[cur[i]]; return c ? c.name + '@' + ct[i].toFixed(2) : String(cur[i]); }
