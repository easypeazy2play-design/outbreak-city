// Rigged characters: Mixamo-rig mannequin (three.js examples "Xbot") with runtime-authored clips,
// baked into vertex-animation textures so thousands of instances can animate on the GPU.
import * as THREE from 'three';
import CD from './char_data.js';
import UD from './ual_data.js';
import MD from './cmu_data.js';
import { GB } from './gb.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, M4 = THREE.Matrix4;
const b64 = (s, T) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };

export const BONES = CD.bones;
const NB = BONES.length;
const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));
const PARENT = CD.parent;
const REST_T = CD.rest.map((r) => new V3().fromArray(r.t));
const REST_Q = CD.rest.map((r) => new Q4().fromArray(r.q));
const REST_S = CD.rest.map((r) => r.s[0]);
const ROOT = new M4().fromArray(CD.rootMatrix);
const rootP = new V3(), rootQ = new Q4(), rootSv = new V3();
ROOT.decompose(rootP, rootQ, rootSv);
const rootS = rootSv.x;
const rootQi = rootQ.clone().invert();

// base clips sampled at 30 fps from the source rig
const BASE = {};
for (const [k, c] of [...Object.entries(CD.clips), ...Object.entries(UD)]) BASE[k] = { fps: c.fps, nf: c.nf, q: Float32Array.from(c.q), hp: Float32Array.from(c.hp), dur: c.nf / c.fps };

for (const [k, c] of Object.entries(MD)) { const i = b64(c.q, Int16Array), q = new Float32Array(i.length); for (let n = 0; n < i.length; n++) q[n] = i[n] / 32767; BASE[k] = { fps: c.fps, nf: c.nf, q, hp: Float32Array.from(c.hp), dur: c.nf / c.fps, v: c.v, off: true }; }

// character frame: forward +Z, up +Y, the character's left is +X
export const F = new V3(0, 0, 1), U = new V3(0, 1, 0), L = new V3(1, 0, 0);
const v = (x, y, z) => new V3(x, y, z).normalize();
const _q = new Q4(), _q2 = new Q4(), _v = new V3(), _v2 = new V3();

class Pose {
  constructor() {
    this.q = BONES.map(() => new Q4()); this.hp = new V3();
    this.wq = BONES.map(() => new Q4()); this.wp = BONES.map(() => new V3()); this.ws = new Float32Array(NB);
    this.dirty = true; this.rest();
  }
  rest() { for (let i = 0; i < NB; i++) this.q[i].copy(REST_Q[i]); this.hp.copy(REST_T[0]); this.dirty = true; return this; }
  _sample(name, t, outQ, outHp, once = false) {
    const c = BASE[name];
    let f = once ? Math.min(c.nf - 1.001, Math.max(0, t * c.fps)) : ((t * c.fps) % c.nf + c.nf) % c.nf;
    const f0 = Math.floor(f), f1 = once ? Math.min(c.nf - 1, f0 + 1) : (f0 + 1) % c.nf, a = f - f0;
    for (let i = 0; i < NB; i++) {
      _q.fromArray(c.q, (f0 * NB + i) * 4); _q2.fromArray(c.q, (f1 * NB + i) * 4);
      outQ[i].slerpQuaternions(_q, _q2, a);
    }
    if (!c.off) { outHp.set(REST_T[0].x, c.hp[f0 * 3 + 1] * (1 - a) + c.hp[f1 * 3 + 1] * a, REST_T[0].z); return; }
    // recorded motion: height, and how far the hips lean off the spot (metres)
    _v2.set(c.hp[f0 * 3 + 1] * (1 - a) + c.hp[f1 * 3 + 1] * a, 0, c.hp[f0 * 3 + 2] * (1 - a) + c.hp[f1 * 3 + 2] * a).divideScalar(rootS).applyQuaternion(rootQi);
    outHp.set(REST_T[0].x + _v2.x, c.hp[f0 * 3] * (1 - a) + c.hp[f1 * 3] * a, REST_T[0].z + _v2.z);
  }
  base(name, t) { this._sample(name, t, this.q, this.hp); this.dirty = true; return this; }
  once(name, t) { this._sample(name, t, this.q, this.hp, true); this.dirty = true; return this; }
  // blend toward a one-shot clip (clamped at its last frame)
  blendOnce(name, t, w, bones = null) {
    const tq = BONES.map(() => new Q4()), th = new V3();
    this._sample(name, t, tq, th, true);
    for (let i = 0; i < NB; i++) if (!bones || bones.includes(BONES[i])) this.q[i].slerp(tq[i], w);
    if (!bones || bones.includes('Hips')) this.hp.lerp(th, w);
    this.dirty = true; return this;
  }
  // blend toward another base clip (optionally only some bones)
  blend(name, t, w, bones = null) {
    const tq = BONES.map(() => new Q4()), th = new V3();
    this._sample(name, t, tq, th);
    for (let i = 0; i < NB; i++) if (!bones || bones.includes(BONES[i])) this.q[i].slerp(tq[i], w);
    if (!bones || bones.includes('Hips')) this.hp.lerp(th, w);
    this.dirty = true; return this;
  }
  update() {
    if (!this.dirty) return;
    for (let i = 0; i < NB; i++) {
      const p = PARENT[i];
      const pq = p < 0 ? rootQ : this.wq[p], pp = p < 0 ? rootP : this.wp[p], ps = p < 0 ? rootS : this.ws[p];
      const lp = i === 0 ? this.hp : REST_T[i];
      this.wq[i].multiplyQuaternions(pq, this.q[i]);
      this.wp[i].copy(lp).multiplyScalar(ps).applyQuaternion(pq).add(pp);
      this.ws[i] = ps * REST_S[i];
    }
    this.dirty = false;
  }
  _applyWorld(b, dq) {
    this.update();
    const i = BI[b], p = PARENT[i];
    const pq = p < 0 ? rootQ : this.wq[p];
    _q.multiplyQuaternions(dq, this.wq[i]);
    this.q[i].copy(pq).invert().multiply(_q);
    this.dirty = true;
  }
  // rotate a bone about a character-space axis
  rot(b, axis, ang) { if (Math.abs(ang) < 1e-5) return this; this._applyWorld(b, new Q4().setFromAxisAngle(axis, ang)); return this; }
  // point bone -> child along a character-space direction (weight w)
  aim(b, child, dir, w = 1) {
    this.update();
    const i = BI[b], c = BI[child];
    _v.subVectors(this.wp[c], this.wp[i]).normalize();
    const dq = new Q4().setFromUnitVectors(_v, _v2.copy(dir).normalize());
    if (w < 1) dq.slerp(new Q4(), 1 - w);
    this._applyWorld(b, dq);
    return this;
  }
  arm(side, upper, fore, w = 1) { // side 'Left'|'Right'
    this.aim(side + 'Arm', side + 'ForeArm', upper, w);
    if (fore) this.aim(side + 'ForeArm', side + 'Hand', fore, w);
    return this;
  }
  leg(side, thigh, shin, w = 1) {
    this.aim(side + 'UpLeg', side + 'Leg', thigh, w);
    if (shin) this.aim(side + 'Leg', side + 'Foot', shin, w);
    return this;
  }
  // move hips in character-space meters
  hips(dx, dy, dz) { _v.set(dx, dy, dz).divideScalar(rootS).applyQuaternion(rootQi); this.hp.add(_v); this.dirty = true; return this; }
  hipsY() { this.update(); return this.wp[0].y; }
}

// --------------------------------------------------------------------------------------
// Authored clips. Directions are in character space (forward +Z, up +Y, left +X).
// --------------------------------------------------------------------------------------
const W = (t, d) => BASE.walk.dur * ((t / d) % 1);
const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;
const S = Math.sin, Cs = Math.cos;

function aimPistolArms(P, w = 1) {
  P.arm('Right', v(-0.08, 0.02, 1), v(-0.02, 0.02, 1), w);
  P.arm('Left', v(-0.3, -0.1, 0.95), v(-0.62, 0.0, 0.8), w);
}
function aimRifleArms(P, w = 1) {
  P.arm('Right', v(-0.75, -0.55, 0.35), v(0.35, 0.05, 0.95), w);
  P.arm('Left', v(-0.35, -0.55, 0.75), v(-0.4, 0.2, 0.9), w);
}
// rifle at low ready while moving fast: muzzle down and forward, both hands on it
function lowRifleArms(P, w = 1) {
  P.arm('Right', v(-0.7, -0.68, 0.2), v(0.32, -0.28, 0.9), w);
  P.arm('Left', v(-0.3, -0.82, 0.45), v(-0.42, -0.1, 0.9), w);
}
function braceArms(P, w = 1) {
  P.arm('Left', v(0.25, -0.25, 0.95), v(-0.15, 0.95, 0.25), w);
  P.arm('Right', v(-0.35, -0.75, 0.5), v(-0.05, -0.25, 1), w);
}
function kneelLegs(P, deep = 0.5) {
  P.hips(0, -deep, -0.05);
  P.leg('Left', v(0.08, -1, 0.15), v(0, -0.15, -1));
  P.leg('Right', v(-0.12, -0.15, 1), v(0, -1, 0.05));
}
function lyingBack(P, k = 1) {
  P.rot('Hips', L, -1.48 * k);
  P.hips(0, -0.88 * k, -0.15 * k);
}
function zombieArms(P, t, reach = 1) {
  P.arm('Left', v(0.28, -0.12 + 0.06 * S(t * 3), 1), v(0.12, -0.05 + 0.05 * S(t * 2.3), 1), reach);
  P.arm('Right', v(-0.28, -0.18 + 0.06 * S(t * 2.6 + 1), 1), v(-0.1, -0.1, 1), reach);
}

const ARMS_UP = ['Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand'];
// a recorded clip used as it is; one that plays through (over d seconds); the same from the waist up on somebody sitting;
// and getting up from where that fall left them
const rec = (name, b, fps = 15) => ({ name, dur: BASE[b].dur, fps: Math.min(fps, BASE[b].fps), loop: true, v: BASE[b].v || 0, fn: (P, t) => P.base(b, t) });
const one = (name, b, d = 0, fps = 15) => ({ name, dur: d || BASE[b].dur, fps, loop: false, fn: (P, t) => P.once(b, d ? (t / d) * BASE[b].dur : t) });
const sat = (name, b) => ({ name, dur: BASE[b].dur, fps: 10, loop: true, fn: (P, t) => { P.base('u_sitIdle', 0); P.blend(b, t, 1, ARMS_UP); } });
const limpArms = (P, w) => { P.arm('Left', v(0.7, -0.12, -0.5), v(0.75, -0.05, -0.2), w); P.arm('Right', v(-0.85, -0.1, 0.2), v(-0.35, -0.05, 0.9), w); };
const rise = (name, b, from, d, turn) => ({ name, dur: d, fps: 12, loop: false, fn: (P, t) => { const u = Math.min(1, t / d), c = BASE[from].hp, e = BASE[b].hp, n = c.length, m = e.length, w = 1 - u; P.once(b, u * BASE[b].dur); P.rot('Hips', U, turn * (1 - sm(0.05, 0.75, u))); P.hips((c[n - 2] - e[1]) * w - e[m - 2] * u, 0, (c[n - 1] - e[2]) * w - e[m - 1] * u); } });
// w of the way to lying face down, head the way they were facing
const prone = (P, w) => { P.blend('c_getup2', 0, w); P.rot('Hips', U, 1.08 * w); P.hips(-BASE.c_getup2.hp[1] * w, 0, -BASE.c_getup2.hp[2] * w); };
export const CLIPS = [
  // --- motion-captured base motion (Quaternius Universal Animation Library, CC0, retargeted) ---
  { name: 'idle', dur: BASE.u_idle.dur, fps: 12, loop: true, fn: (P, t) => P.base('u_idle', t) },
  { name: 'walk', dur: BASE.u_walk.dur, fps: 24, loop: true, fn: (P, t) => P.base('u_walk', t) },
  { name: 'run', dur: BASE.u_jog.dur, fps: 24, loop: true, fn: (P, t) => P.base('u_jog', t) },
  { name: 'panic', dur: BASE.u_sprint.dur, fps: 24, loop: true, fn: (P, t) => {
    P.base('u_sprint', t); const k = t / BASE.u_sprint.dur * Math.PI * 2;
    P.rot('Head', U, 0.5 * S(k * 0.5)); P.rot('Spine2', U, 0.15 * S(k * 0.5));
  } },
  { name: 'zwalk', dur: BASE.u_zWalk.dur, fps: 20, loop: true, fn: (P, t) => {
    P.base('u_zWalk', t); const k = t / BASE.u_zWalk.dur * Math.PI * 2;
    P.rot('Head', F, 0.2 * S(k)); P.rot('Spine1', F, 0.05 * S(k));
  } },
  { name: 'zidle', dur: BASE.u_zIdle.dur, fps: 12, loop: true, fn: (P, t) => P.base('u_zIdle', t) },
  { name: 'zrun', dur: BASE.u_sprint.dur, fps: 24, loop: true, fn: (P, t) => {
    // sprinting infected: real sprint, pitched forward, arms half thrown out ahead, head lolling
    P.base('u_sprint', t); const k = t / BASE.u_sprint.dur * Math.PI * 2;
    P.rot('Spine', L, 0.32); P.rot('Spine2', F, 0.1 * S(k));
    P.arm('Left', v(0.3, 0.05 + 0.2 * S(k), 1), v(0.1, 0.15 + 0.15 * S(k + 1), 1), 0.55);
    P.arm('Right', v(-0.3, 0.05 - 0.2 * S(k), 1), v(-0.1, 0.15 - 0.15 * S(k + 1), 1), 0.55);
    P.rot('Head', L, -0.3); P.rot('Head', F, 0.25 * S(k * 0.5));
  } },
  { name: 'zattack', dur: 0.9, fps: 24, loop: false, fn: (P, t) => P.once('u_zScratch', 0.25 + t * (BASE.u_zScratch.dur - 0.25) / 0.9) },

  { name: 'zfeed', dur: 2.2, fps: 12, loop: true, fn: (P, t) => {
    P.base('u_crouch', t); const k = t / 2.2 * Math.PI * 2;
    P.rot('Spine', L, 0.55); P.rot('Spine1', L, 0.2);
    P.arm('Left', v(0.3, -0.85, 0.4), v(0.1 + 0.2 * S(k * 2), -0.9, 0.2));
    P.arm('Right', v(-0.3, -0.85, 0.4), v(-0.1 - 0.2 * S(k * 2 + 1), -0.9, 0.2));
    P.rot('Head', L, 0.45 + 0.3 * Math.max(0, S(k * 3))); P.rot('Head', U, 0.25 * S(k * 1.5));
  } },
  { name: 'zpound', dur: BASE.u_push.dur * 0.6, fps: 18, loop: true, fn: (P, t) => {
    // shoving and clawing at a riot shield, trying to force through
    P.base('u_push', t / 0.6); const k = t / (BASE.u_push.dur * 0.6) * Math.PI * 4;
    const a = 0.5 + 0.5 * S(k), b = 0.5 + 0.5 * S(k + Math.PI);
    P.arm('Left', v(0.2, lerp(0.0, 0.7, a), lerp(1, 0.6, a)), v(0.05, lerp(-0.1, 0.6, a), 1), 0.55);
    P.arm('Right', v(-0.2, lerp(0.0, 0.7, b), lerp(1, 0.6, b)), v(-0.05, lerp(-0.1, 0.6, b), 1), 0.55);
    P.rot('Head', L, 0.25); P.rot('Head', F, 0.2 * S(k * 0.5));
  } },
  // the tackle: a sprinting infected launches itself at the victim, arms out, and lands on top
  { name: 'zdive', dur: 0.62, fps: 26, loop: false, fn: (P, t) => { const x = t / 0.62, g = sm(0, 0.32, x) * (1 - sm(0.62, 1, x)), land = sm(0.5, 1, x);
    P.base('u_sprint', 0.12); P.blend('u_crouch', 0.3, land); prone(P, g * 0.66); P.hips(0, 0.22 * Math.sin(Math.PI * Math.min(1, x / 0.6)) * (1 - land), 0); P.rot('Spine', L, 0.35 * (1 - g) + 0.35 * land);
    P.arm('Left', v(0.28, 0.35 - 0.7 * land, 1), v(-0.05, 0.1 - 0.75 * land, 1)); P.arm('Right', v(-0.28, 0.3 - 0.7 * land, 1), v(0.05, 0.05 - 0.75 * land, 1)); P.rot('Head', L, -0.55 * g + 0.2 * land); } },
  // down beside a victim, over their chest, clawing and biting
  { name: 'zmaul', dur: 0.9, fps: 16, loop: true, fn: (P, t) => {
    P.base('u_crouch', 0.3); const k = t / 0.9 * Math.PI * 2;
    P.rot('Spine', L, 0.72 + 0.12 * S(k * 2)); P.rot('Spine1', L, 0.25); P.rot('Spine1', F, 0.15 * S(k));
    P.arm('Left', v(0.32, -0.55 + 0.25 * S(k), 0.85), v(-0.1, -0.75 - 0.2 * S(k), 0.6 + 0.2 * S(k)));
    P.arm('Right', v(-0.32, -0.55 - 0.25 * S(k), 0.85), v(0.1, -0.75 + 0.2 * S(k), 0.6 - 0.2 * S(k)));
    P.rot('Head', L, 0.15 + 0.35 * Math.max(0, S(k * 2))); P.rot('Head', F, 0.25 * S(k));
  } },
  // a struggle on their feet. The four of these run on the same clock so hands and bodies meet.
  // face to face: holding it off by the shoulders, giving ground, head turned away from the teeth
  { name: 'struggle', dur: 1.7, fps: 15, loop: true, fn: (P, t) => { const k = t / 1.7 * Math.PI * 2, a = S(k), b = S(k * 2);
    P.base('u_push', (t / 1.7) * BASE.u_push.dur); P.rot('Spine', L, -0.38 - 0.1 * b); P.rot('Spine', U, 0.3 * a); P.rot('Spine1', F, 0.12 * a);
    P.arm('Left', v(0.32, -0.3 + 0.1 * a, 0.9), v(-0.05, 0.42 + 0.12 * b, 0.9)); P.arm('Right', v(-0.32, -0.3 - 0.1 * a, 0.9), v(0.05, 0.42 - 0.12 * b, 0.9));
    P.rot('Head', U, 0.45 + 0.35 * a); P.rot('Head', L, -0.25); } },
  { name: 'zgrab', dur: 1.7, fps: 15, loop: true, fn: (P, t) => { const k = t / 1.7 * Math.PI * 2, a = S(k), b = S(k * 2), lunge = Math.max(0, b);
    P.base('u_push', (t / 1.7) * BASE.u_push.dur + 0.4); P.rot('Spine', L, -0.05 + 0.16 * lunge); P.rot('Spine', U, 0.3 * a); P.rot('Spine1', F, -0.12 * a);
    P.arm('Left', v(0.42, 0.18 - 0.1 * a, 1), v(-0.3, 0.12, 1)); P.arm('Right', v(-0.42, 0.18 + 0.1 * a, 1), v(0.3, 0.12, 1));
    P.rot('Head', L, -0.15 + 0.5 * lunge); P.rot('Head', F, 0.35 * a); } },
  // grabbed from behind: bent forward, elbows going, trying to throw it off
  { name: 'struggleB', dur: 1.3, fps: 16, loop: true, fn: (P, t) => { const k = t / 1.3 * Math.PI * 2, a = S(k), b = S(k * 2);
    P.base('u_push', (t / 1.3) * BASE.u_push.dur); P.rot('Spine', L, 0.1 + 0.1 * b); P.rot('Spine', U, 0.5 * a); P.rot('Spine1', F, 0.18 * a);
    P.arm('Left', v(0.6, -0.35 + 0.25 * a, 0.3 - 0.5 * a), v(-0.15, 0.55, 0.7 - 0.4 * a)); P.arm('Right', v(-0.6, -0.35 - 0.25 * a, 0.3 + 0.5 * a), v(0.15, 0.55, 0.7 + 0.4 * a));
    P.rot('Head', L, -0.2); P.rot('Head', U, 0.4 * a); } },
  { name: 'zgrabB', dur: 1.3, fps: 16, loop: true, fn: (P, t) => { const k = t / 1.3 * Math.PI * 2, a = S(k), b = Math.max(0, S(k * 2));
    P.base('u_push', (t / 1.3) * BASE.u_push.dur + 0.3); P.rot('Spine', L, -0.1 + 0.1 * b); P.rot('Spine', U, 0.35 * a);
    P.arm('Left', v(0.36, 0.25, 1), v(-0.55, -0.1, 0.8)); P.arm('Right', v(-0.36, 0.25, 1), v(0.55, -0.1, 0.8)); P.rot('Head', L, 0.05 + 0.45 * b); P.rot('Head', F, 0.3); } },
  // pulled down from behind or knocked flat from the back: hands out, knees, then face down; held there; still; and up again
  { name: 'fallF', dur: 0.83, fps: 22, loop: false, fn: (P, t) => { const x = t / 0.83; P.base('u_idle', 0); P.blend('u_crouch', 0.3, sm(0, 0.45, x)); const g = sm(0.3, 0.95, x), r = 1 - sm(0.55, 1, x); prone(P, g);
    P.arm('Left', v(0.35, -0.2, 1), v(0.1, -0.1, 1), Math.max(r * sm(0, 0.3, x), 0)); P.arm('Right', v(-0.35, -0.3, 1), v(-0.1, -0.2, 1), Math.max(r * sm(0, 0.3, x), 0)); } },
  { name: 'pinnedF', dur: 1.1, fps: 14, loop: true, fn: (P, t) => { const k = t / 1.1 * Math.PI * 2; P.base('u_idle', 0); prone(P, 1); P.rot('Spine', U, 0.18 * S(k)); P.rot('Spine1', L, -0.18 - 0.1 * S(k * 2));
    P.arm('Left', v(0.45, 0.05, 0.9), v(0.0, -0.12 + 0.25 * Math.max(0, S(k)), 1)); P.arm('Right', v(-0.45, 0.05, 0.9 - 0.4 * S(k)), v(0.1, -0.12 + 0.25 * Math.max(0, -S(k)), 1));
    P.leg('Left', v(0.12, 0.0, -1), v(0.08, 0.35 + 0.35 * S(k), -0.9), 0.8); P.leg('Right', v(-0.14, 0.0, -1), v(-0.08, 0.35 - 0.35 * S(k), -0.9), 0.8); P.rot('Head', L, -0.45); P.rot('Head', U, 0.5 * S(k)); } },
  { name: 'deadF', dur: 1, fps: 1, loop: true, fn: (P) => { P.base('u_idle', 0); prone(P, 1); } },
  { name: 'getupF', dur: 1.5, fps: 16, loop: false, fn: (P, t) => { const x = t / 1.5; P.once('c_getup2', x * BASE.c_getup2.dur); const e = BASE.c_getup2.hp, m = e.length, u = 1 - x; P.rot('Hips', U, 1.08 * (1 - sm(0.1, 0.8, x))); P.hips(-e[1] * u - e[m - 2] * x, 0, -e[2] * u - e[m - 1] * x); } },
  { name: 'tackled', dur: BASE.u_knock.dur, fps: 24, loop: false, fn: (P, t) => P.once('u_knock', t) },
  { name: 'pinned', dur: 0.9, fps: 18, loop: true, fn: (P, t) => {
    P.once('u_knock', BASE.u_knock.dur); const k = t / 0.9 * Math.PI * 2;
    P.arm('Left', v(0.25, 0.75, 0.55), v(-0.35 + 0.15 * S(k), 0.9, 0.2 + 0.2 * S(k)), 0.9);
    P.arm('Right', v(-0.25, 0.75, 0.55), v(0.35 - 0.15 * S(k + 2), 0.9, 0.2 + 0.2 * S(k + 2)), 0.9);
    P.leg('Left', v(0.12, 0.45 + 0.25 * S(k * 1.5), 0.85), v(0.1, -0.6, 0.75), 0.7);
    P.leg('Right', v(-0.12, 0.3 - 0.25 * S(k * 1.5), 0.9), v(-0.1, -0.5, 0.8), 0.7);
    P.rot('Head', U, 0.6 * S(k * 0.75)); P.rot('Spine', U, 0.2 * S(k * 0.75));
  } },
  { name: 'death', dur: BASE.u_death.dur * 0.75, fps: 24, loop: false, fn: (P, t) => P.once('u_death', t / 0.75) },
  { name: 'dead', dur: 0.1, fps: 10, loop: true, fn: (P) => P.once('u_death', BASE.u_death.dur) },

  { name: 'getup', dur: BASE.u_layToIdle.dur, fps: 20, loop: false, fn: (P, t) => {
    P.once('u_layToIdle', t);
    // reanimating: jerky head and twitching arms
    const x = t / BASE.u_layToIdle.dur; P.rot('Head', F, 0.5 * S(x * 25) * (1 - x)); P.rot('Spine2', U, 0.2 * S(x * 13) * (1 - x));
  } },

  { name: 'stagger', dur: 1.3, fps: 18, loop: true, fn: (P, t) => {
    // lurching, off balance: real walk, torso pitching and twisting, arms grabbing for balance low and forward
    P.base('u_walk', (t / 1.3 % 1) * BASE.u_walk.dur); const k = t / 1.3 * Math.PI * 2;
    P.rot('Spine', F, 0.22 * S(k)); P.rot('Spine', L, 0.32 + 0.12 * S(k * 2)); P.rot('Spine1', U, 0.25 * S(k));
    // one arm reaching forward-down to catch a fall, the other swung back
    P.arm('Left', v(0.45, -0.65, 0.45 + 0.25 * S(k)), v(0.3, -0.55, 0.6), 0.85);
    P.arm('Right', v(-0.4, -0.8, -0.25 - 0.2 * S(k)), v(-0.25, -0.75, -0.1), 0.85);
    P.rot('Head', F, -0.2 * S(k)); P.rot('Head', L, -0.2);
  } },
  { name: 'stumble', dur: 1.1, fps: 20, loop: false, fn: (P, t) => {
    // trip while running: pitch forward, catch balance with arms out, recover
    const x = t / 1.1, trip = sm(0, 0.3, x) * (1 - sm(0.55, 1, x));
    P.base('u_jog', t * 0.8);
    P.rot('Spine', L, 0.75 * trip); P.hips(0, -0.35 * trip, 0.15 * trip);
    P.arm('Left', v(0.6, -0.2, 0.8), v(0.4, -0.4, 0.8), trip); P.arm('Right', v(-0.6, -0.2, 0.8), v(-0.4, -0.4, 0.8), trip);
    P.leg('Left', v(0.1, -0.5, 0.85), v(0.05, -1, 0.2), trip * 0.9);
    P.rot('Head', L, -0.4 * trip);
  } },
  { name: 'hit', dur: 0.45, fps: 24, loop: false, fn: (P, t) => P.once('u_hitChest', t * BASE.u_hitChest.dur / 0.45) },
  // two-handed pistol grip (the source clips are one-handed)
  { name: 'aimP', dur: BASE.u_pIdle.dur, fps: 10, loop: true, fn: (P, t) => { P.base('u_pIdle', t); P.blend('u_pAim', 0, 1, ARMS_UP); aimPistolArms(P); } },
  { name: 'fireP', dur: 0.3, fps: 25, loop: false, fn: (P, t) => {
    P.base('u_pIdle', 0); P.blend('u_pAim', 0, 1, ARMS_UP); aimPistolArms(P);
    const k = Math.pow(1 - Math.min(1, t / 0.3), 2); P.rot('RightForeArm', L, -0.35 * k); P.rot('LeftForeArm', L, -0.3 * k); P.rot('Spine2', L, -0.05 * k);
  } },
  { name: 'reloadP', dur: BASE.u_pReload.dur, fps: 20, loop: false, fn: (P, t) => { P.base('u_pIdle', t); P.blendOnce('u_pReload', t, 1, ARMS_UP); } },

  { name: 'aimR', dur: 2, fps: 8, loop: true, fn: (P, t) => { P.base('u_pIdle', t); P.rot('Spine', U, -0.12); aimRifleArms(P); P.rot('Head', L, 0.12); P.rot('Head', U, 0.12); } },
  { name: 'fireR', dur: 0.16, fps: 25, loop: false, fn: (P, t) => {
    P.base('u_pIdle', 0); P.rot('Spine', U, -0.12); aimRifleArms(P); P.rot('Head', L, 0.12); P.rot('Head', U, 0.12);
    const k = Math.pow(1 - Math.min(1, t / 0.16), 2);
    P.rot('Spine2', L, -0.09 * k); P.rot('RightShoulder', L, -0.15 * k); P.rot('LeftForeArm', L, -0.12 * k);
  } },
  { name: 'reloadR', dur: 2.2, fps: 16, loop: false, fn: (P, t) => {
    P.base('u_pIdle', t); P.rot('Spine', U, -0.12); const x = t / 2.2;
    const low = sm(0, 0.12, x) * (1 - sm(0.88, 1, x));
    aimRifleArms(P, 1 - low);
    P.arm('Right', v(-0.5, -0.75, 0.3), v(0.4, -0.35, 0.85), low);
    const pouch = sm(0.12, 0.25, x) * (1 - sm(0.38, 0.5, x)), mag = sm(0.45, 0.6, x) * (1 - sm(0.7, 0.8, x)), rack = sm(0.72, 0.8, x) * (1 - sm(0.88, 0.95, x));
    P.arm('Left', v(-0.05, -0.55, 0.85), v(-0.25, -0.3, 0.9), low * (1 - pouch - mag - rack));
    if (pouch > 0) P.arm('Left', v(0.15, -0.95, 0.25), v(-0.55, 0.2, 0.6), pouch);
    if (mag > 0) P.arm('Left', v(-0.1, -0.7, 0.7), v(-0.4, -0.45, 0.8), mag);
    if (rack > 0) P.arm('Left', v(-0.35, -0.5, 0.5), v(-0.8, 0.0, 0.4 - 0.4 * S(rack * 3)), rack);
    P.rot('Head', L, 0.45 * low);
  } },
  { name: 'walkP', dur: BASE.u_walk.dur, fps: 24, loop: true, fn: (P, t) => { P.base('u_walk', t); P.blend('u_pAim', 0, 1, ARMS_UP); aimPistolArms(P); } },
  { name: 'runR', dur: BASE.u_jog.dur, fps: 24, loop: true, fn: (P, t) => { P.base('u_jog', t); P.rot('Spine', U, -0.1); lowRifleArms(P); } },

  { name: 'walkR', dur: BASE.walk.dur, fps: 22, loop: true, fn: (P, t) => { P.base('u_walk', t * BASE.walk.dur / BASE.u_walk.dur); P.rot('Spine', U, -0.12); aimRifleArms(P); } },
  { name: 'brace', dur: BASE.u_shieldIdle.dur, fps: 10, loop: true, fn: (P, t) => {
    P.base('u_shieldIdle', t); P.hips(0, -0.05, 0); P.rot('Spine', L, 0.1); braceArms(P); P.rot('Head', L, 0.08);
  } },
  { name: 'braceAim', dur: BASE.u_shieldIdle.dur, fps: 10, loop: true, fn: (P, t) => {
    P.base('u_shieldIdle', t); P.hips(0, -0.05, 0); P.rot('Spine', L, 0.1); braceArms(P); P.arm('Right', v(-0.15, 0.08, 1), v(-0.05, 0.05, 1)); P.rot('Head', L, 0.04);
  } },
  { name: 'braceFire', dur: 0.24, fps: 25, loop: false, fn: (P, t) => {
    P.base('u_shieldIdle', 0); P.hips(0, -0.05, 0); P.rot('Spine', L, 0.1); braceArms(P); P.arm('Right', v(-0.15, 0.08, 1), v(-0.05, 0.05, 1));
    const k = Math.pow(1 - Math.min(1, t / 0.24), 2); P.rot('RightForeArm', L, -0.5 * k); P.rot('Spine2', L, -0.05 * k);
  } },
  { name: 'shieldWalk', dur: BASE.u_walk.dur, fps: 22, loop: true, fn: (P, t) => { P.base('u_walk', t); P.rot('Spine', L, 0.12); braceArms(P); P.rot('Head', L, 0.06); } },
  { name: 'shieldHit', dur: 0.5, fps: 24, loop: false, fn: (P, t) => {
    // the blow lands on the shield: real stagger-back body, arm keeps the shield up
    P.base('u_shieldIdle', 0); P.blendOnce('u_shieldBreak', t * 0.9, 0.75, ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot']);
    braceArms(P); const k = Math.sin(Math.min(1, t / 0.5) * Math.PI);
    P.rot('LeftForeArm', L, -0.3 * k); P.rot('Head', L, -0.25 * k);
  } },
  { name: 'shieldBash', dur: 0.6, fps: 24, loop: false, fn: (P, t) => {
    // shove: real lunge, shield arm drives forward
    P.once('u_shieldDash', t * BASE.u_shieldDash.dur / 0.6); const k = Math.sin(Math.min(1, t / 0.6) * Math.PI);
    braceArms(P); P.arm('Left', v(0.2, 0, 1), v(-0.1, 0.95, 0.3), k);
  } },
  { name: 'baton', dur: 0.7, fps: 24, loop: false, fn: (P, t) => {
    const x = t / 0.7;
    P.once('u_hook', x * BASE.u_hook.dur);
    const up = sm(0, 0.3, x) * (1 - sm(0.3, 0.45, x)), down = sm(0.3, 0.45, x) * (1 - sm(0.75, 1, x));
    P.arm('Right', v(-0.3, 0.85, 0.35), v(0.1, 0.95, -0.3), up);
    P.arm('Right', v(-0.1, 0.05, 1), v(0, -0.65, 0.75), down);
  } },
  { name: 'shout', dur: BASE.u_talk.dur, fps: 12, loop: true, fn: (P, t) => {
    P.base('u_talk', t); const k = t / 1.2 * Math.PI * 2;
    P.arm('Right', v(-0.12, 0.12 + 0.08 * S(k * 2), 1), v(-0.05, 0.15 + 0.1 * S(k * 2), 1), 0.85);
    P.rot('Head', L, -0.1);
  } },
  { name: 'phone', dur: 2.5, fps: 8, loop: true, fn: (P, t) => {
    P.base('u_idle', t); const k = t / 2.5 * Math.PI * 2;
    P.arm('Right', v(-0.25, -0.35 + 0.05 * S(k), 0.9), v(0.25 + 0.1 * S(k * 0.5), 0.85, 0.35)); P.rot('Head', L, 0.15); P.rot('Spine2', U, 0.15 * S(k * 0.5));
  } },
  { name: 'call', dur: BASE.u_phone.dur, fps: 10, loop: true, fn: (P, t) => P.base('u_phone', t) },
  { name: 'kneel', dur: BASE.u_kneelFix.dur, fps: 10, loop: true, fn: (P, t) => P.base('u_kneelFix', t) },

  { name: 'injured', dur: 2.4, fps: 8, loop: true, fn: (P, t) => {
    P.once('u_layToIdle', 0.05); const k = t / 2.4 * Math.PI * 2;
    P.leg('Left', v(0.1, 0.65, 0.75), v(0.05, -0.75, 0.65), 0.8); P.leg('Right', v(-0.15, 0.35 + 0.1 * S(k), 0.95), v(-0.1, -0.5, 0.8), 0.6);
    P.arm('Left', v(0.45, 0.6, 0.1), v(-0.6, 0.5, 0.35), 0.8); P.arm('Right', v(-1, 0.15 + 0.15 * S(k), -0.2), v(-0.6, 0.6, 0.3), 0.7);
    P.rot('Head', F, 0.3 * S(k)); P.rot('Spine', L, 0.1 + 0.05 * S(k * 2));
  } },
  { name: 'cower', dur: BASE.u_crouch.dur, fps: 10, loop: true, fn: (P, t) => {
    P.base('u_crouch', t); P.rot('Spine', L, 0.35); const j = 0.04 * S(t * 40);
    P.arm('Left', v(0.35, 0.55, 0.55), v(-0.75, 0.35 + j, 0.2)); P.arm('Right', v(-0.35, 0.55, 0.55), v(0.75, 0.35 - j, 0.2));
    P.rot('Head', L, 0.6);
  } },

  { name: 'grabbed', dur: 1, fps: 18, loop: true, fn: (P, t) => {
    // pulling away from hands that have hold of them
    P.base('u_push', t * 1.3); const k = t * Math.PI * 2;
    P.rot('Spine', L, -0.45); P.rot('Spine', U, 0.35 * S(k * 1.5));
    P.arm('Left', v(0.2, 0.1, 1), v(-0.1, 0.35 + 0.2 * S(k * 3), 1)); P.arm('Right', v(-0.2, 0.1, 1), v(0.1, 0.35 - 0.2 * S(k * 3), 1));
    P.rot('Head', U, -0.6 * S(k * 1.5)); P.rot('Head', L, -0.3);
  } },
  // vaulting a barrier: real climb-up, then a real landing on the far side
  { name: 'climb', dur: 1.3, fps: 24, loop: false, fn: (P, t) => {
    const x = t / 1.3, c = BASE.u_climb.dur, j = BASE.u_jumpLand.dur;
    if (x < 0.6) P.once('u_climb', (x / 0.6) * c * 0.82);
    else { P.once('u_climb', c * 0.82); P.blendOnce('u_jumpLand', ((x - 0.6) / 0.4) * j * 0.7, sm(0.6, 0.78, x)); P.hips(0, -0.25 * (1 - sm(0.6, 0.9, x)) * 0, 0); }
  } },
  { name: 'carry', dur: BASE.u_carry.dur, fps: 22, loop: true, fn: (P, t) => P.base('u_carry', t) },
  { name: 'carryIdle', dur: 1, fps: 4, loop: true, fn: (P) => { P.base('u_idle', 0); P.blend('u_carry', 0, 1, ARMS_UP); } },
  { name: 'place', dur: 1.1, fps: 20, loop: false, fn: (P, t) => P.once('u_pickup', BASE.u_pickup.dur * (1 - t / 1.1)) },
  // infected hanging over a barrier, clawing at the people behind it
  { name: 'zreach', dur: BASE.u_rail.dur * 0.5, fps: 14, loop: true, fn: (P, t) => {
    P.base('u_rail', t * 2); const k = t / (BASE.u_rail.dur * 0.5) * Math.PI * 4;
    P.rot('Spine', L, 0.25);
    P.arm('Left', v(0.25, -0.1 + 0.3 * S(k), 1), v(0.1, -0.3 + 0.3 * S(k + 1), 1), 0.8);
    P.arm('Right', v(-0.25, -0.1 + 0.3 * S(k + 2), 1), v(-0.1, -0.3 + 0.3 * S(k + 3), 1), 0.8);
    P.rot('Head', F, 0.3 * S(k * 0.5)); P.rot('Head', L, -0.2);
  } },
  { name: 'sneak', dur: BASE.u_crouchFwd.dur, fps: 20, loop: true, fn: (P, t) => P.base('u_crouchFwd', t) },
  // banging on a door with both fists
  { name: 'knock', dur: 0.7, fps: 18, loop: true, fn: (P, t) => {
    P.base('u_idle', 0); const k = t / 0.7 * Math.PI * 2;
    P.rot('Spine', L, 0.12);
    P.arm('Right', v(-0.15, 0.35 + 0.25 * Math.max(0, S(k)), 0.9), v(0, 0.55 + 0.3 * Math.max(0, S(k)), 0.8));
    P.arm('Left', v(0.15, 0.3 + 0.25 * Math.max(0, S(k + Math.PI)), 0.9), v(0, 0.5 + 0.3 * Math.max(0, S(k + Math.PI)), 0.8));
    P.rot('Head', L, -0.1);
  } },
  // pushing something heavy across the floor: slow short steps, leaning in, both palms flat on it
  { name: 'pushF', dur: BASE.u_walk.dur * 1.7, fps: 20, loop: true, fn: (P, t) => {
    P.base('u_walk', t / 1.7); const k = t / (BASE.u_walk.dur * 1.7) * Math.PI * 4;
    P.rot('Spine', L, 0.38 + 0.03 * S(k)); P.rot('Spine1', L, 0.1);
    P.arm('Left', v(0.16, 0.02, 1), v(0.04, 0.2, 1)); P.arm('Right', v(-0.16, 0.02, 1), v(-0.04, 0.2, 1));
    P.rot('Head', L, -0.38); P.hips(0, -0.07, -0.04);
  } },
  // dragging something backwards: walking backwards, leaning back, hands gripping low
  { name: 'dragB', dur: BASE.u_walk.dur * 1.9, fps: 20, loop: true, fn: (P, t) => {
    P.base('u_walk', -t / 1.9); const k = t / (BASE.u_walk.dur * 1.9) * Math.PI * 4;
    P.rot('Spine', L, 0.28 - 0.04 * S(k)); P.rot('Spine1', L, 0.15);
    P.arm('Left', v(0.14, -0.6, 0.8), v(0.04, -0.45, 0.9)); P.arm('Right', v(-0.14, -0.6, 0.8), v(-0.04, -0.45, 0.9));
    P.rot('Head', L, -0.15); P.hips(0, -0.14, -0.06);
  } },
  // nailing a board across a window or door: left hand holds the plank, right hand swings the hammer
  { name: 'hammer', dur: 0.6, fps: 22, loop: true, fn: (P, t) => {
    P.base('u_idle', 0.4); const x = t / 0.6;
    const up = x < 0.62 ? sm(0, 0.62, x) : 1 - sm(0.62, 0.74, x);
    P.rot('Spine', L, 0.08 - 0.06 * up); P.rot('Spine1', U, -0.12);
    P.arm('Left', v(0.12, 0.2, 1), v(-0.12, 0.35, 0.9));
    P.arm('Right', v(-0.3, 0.1 + 0.75 * up, 0.75 - 0.45 * up), v(-0.05, 0.25 + 0.75 * up, 0.9 - 1.1 * up));
    P.rot('Head', L, 0.05); P.leg('Left', v(0.12, -1, 0.18), null, 0.6);
  } },
  // nailing low (bottom boards): crouched, same swing
  { name: 'hammerLow', dur: 0.6, fps: 22, loop: true, fn: (P, t) => {
    P.base('u_crouch', 0.3); const x = t / 0.6;
    const up = x < 0.62 ? sm(0, 0.62, x) : 1 - sm(0.62, 0.74, x);
    P.rot('Spine', L, 0.15);
    P.arm('Left', v(0.12, -0.1, 1), v(-0.12, 0.1, 0.9));
    P.arm('Right', v(-0.3, -0.05 + 0.75 * up, 0.75 - 0.45 * up), v(-0.05, 0.1 + 0.75 * up, 0.9 - 1.1 * up));
  } },
  // leaning a shoulder into furniture jammed against a window or door, feet dug in; it shudders when hit
  { name: 'brace', dur: 1.1, fps: 14, loop: true, fn: (P, t) => {
    P.base('u_idle', 0); const k = t / 1.1 * Math.PI * 2, j = 0.06 * Math.max(0, S(k * 2));
    P.rot('Spine', L, 0.52 - j); P.rot('Spine', U, 0.3);
    P.leg('Left', v(0.14, -0.82, 0.48), v(0.06, -0.98, 0.12)); P.leg('Right', v(-0.14, -0.8, -0.55), v(-0.05, -0.85, -0.5));
    P.arm('Left', v(0.22, 0.05, 1), v(0.06, 0.3, 1)); P.arm('Right', v(-0.18, -0.05, 1), v(0, 0.3, 1));
    P.hips(0, -0.12, -0.18 + j); P.rot('Head', L, -0.3); P.rot('Head', U, -0.3);
  } },
  // breaking furniture up for boards: stamping down on it
  { name: 'stomp', dur: 0.8, fps: 20, loop: true, fn: (P, t) => {
    P.base('u_idle', 0.2); const x = t / 0.8, up = x < 0.55 ? sm(0, 0.55, x) : 1 - sm(0.55, 0.68, x);
    P.leg('Right', v(-0.12, -0.55 + 0.6 * up, 0.35 + 0.45 * up), v(-0.05, -1, 0.1 - 0.4 * up));
    P.rot('Spine', L, 0.2 - 0.12 * up); P.arm('Left', v(0.5, -0.6, 0.3), null, 0.7); P.arm('Right', v(-0.5, -0.6, 0.3), null, 0.7);
    P.rot('Head', L, 0.35);
  } },
  // shoving furniture against a door
  { name: 'shove', dur: BASE.u_push.dur, fps: 14, loop: true, fn: (P, t) => P.base('u_push', t) },
  // shoving an attacker away (real hook-punch body, both arms driving out)
  { name: 'shoveOff', dur: 0.5, fps: 24, loop: false, fn: (P, t) => {
    const x = t / 0.5, k = Math.sin(Math.min(1, x) * Math.PI);
    P.once('u_hook', x * BASE.u_hook.dur);
    P.arm('Left', v(0.15, 0.1, 1), v(0, 0.2, 1), k); P.arm('Right', v(-0.15, 0.1, 1), v(0, 0.2, 1), k);
  } },
  // reaching out and pushing a door open (real interact motion)
  { name: 'open', dur: 0.6, fps: 20, loop: false, fn: (P, t) => P.once('u_interact', 0.25 + t * 1.2) },
  // bending down and lifting something heavy (real pick-up motion)
  // climbing up the side of a Humvee into the roof hatch (ClimbUp_1m, slowed and finished standing)
  { name: 'ropeSlide', dur: 0.8, fps: 12, loop: true, fn: (P, t) => { P.once('u_climb', BASE.u_climb.dur * 0.36 + Math.sin(t * 7.85) * 0.03); } },
  { name: 'hatchClimb', dur: 1.3, fps: 22, loop: false, fn: (P, t) => { const c = BASE.u_climb.dur; P.once('u_climb', Math.min(c * 0.95, (t / 1.3) * c)); } },
  // dragged off a roof or out through a car window: knocked back and falling
  { name: 'dragDown', dur: 0.9, fps: 22, loop: false, fn: (P, t) => { P.once('u_knock', (t / 0.9) * BASE.u_knock.dur * 0.85); P.rot('Spine', L, -0.25 * (t / 0.9)); P.arm('Left', v(0.4, 0.8, 0.3), null, 0.6); P.arm('Right', v(-0.4, 0.8, 0.3), null, 0.6); } },
  // getting into a car: back to the seat, sit down into it
  { name: 'carEnter', dur: BASE.u_sitEnter.dur, fps: 22, loop: false, fn: (P, t) => P.once('u_sitEnter', t) },
  // and climbing back out
  { name: 'carExit', dur: BASE.u_sitExit.dur, fps: 22, loop: false, fn: (P, t) => P.once('u_sitExit', t) },
  // winded: bent over, hands on the knees, shoulders heaving
  { name: 'winded', dur: 1.6, fps: 12, loop: true, fn: (P, t) => {
    P.base('u_idle', 0.2); const k = t / 1.6 * Math.PI * 2, b = 0.06 * S(k * 2);
    P.rot('Spine', L, 0.55 + b); P.rot('Spine1', L, 0.18 + b * 0.5); P.rot('Head', L, -0.45);
    P.leg('Left', v(0.12, -0.96, 0.12), v(0.06, -0.9, -0.22)); P.leg('Right', v(-0.12, -0.96, 0.12), v(-0.06, -0.9, -0.22));
    P.arm('Left', v(0.2, -0.75, 0.5), v(0.02, -0.8, 0.4)); P.arm('Right', v(-0.2, -0.75, 0.5), v(-0.02, -0.8, 0.4));
    P.hips(0, -0.1, -0.12);
  } },
  // pepper spray: arm thrust out (Spell_Simple_Shoot), the other arm up over the face
  { name: 'spray', dur: BASE.u_spell.dur, fps: 22, loop: false, fn: (P, t) => { P.once('u_spell', t); P.arm('Left', v(0.35, 0.55, 0.6), v(-0.5, 0.75, 0.2), 0.8); } },
  // lobbing a gas canister overhand
  { name: 'lob', dur: BASE.u_throw.dur, fps: 22, loop: false, fn: (P, t) => P.once('u_throw', t) },
  // a patient on their back in a hospital bed, breathing
  { name: 'bedrest', dur: 3, fps: 6, loop: true, fn: (P, t) => {
    P.base('u_idle', 0); lyingBack(P); const k = t / 3 * Math.PI * 2;
    P.arm('Left', v(0.22, -0.25, 1), v(0.1, -0.1, 1)); P.arm('Right', v(-0.22, -0.25, 1), v(-0.1, -0.1, 1));
    P.leg('Left', v(0.08, 0, 1), v(0.06, 0, 1)); P.leg('Right', v(-0.08, 0, 1), v(-0.06, 0, 1));
    P.rot('Spine1', L, -0.03 * S(k)); P.rot('Head', U, 0.3);
  } },
  // fevered: turning in the sheets, head rolling, hands clawing at nothing
  { name: 'bedfever', dur: 1.6, fps: 14, loop: true, fn: (P, t) => {
    P.base('u_idle', 0); lyingBack(P); const k = t / 1.6 * Math.PI * 2;
    P.arm('Left', v(0.4, 0.5 + 0.25 * S(k), 0.6), v(0.05, 0.85, -0.2 + 0.3 * S(k * 2))); P.arm('Right', v(-0.35, -0.2, 1), v(-0.1, 0.4 + 0.3 * S(k + 1), 0.8));
    P.leg('Left', v(0.1, 0.15 + 0.15 * S(k), 1), v(0.06, -0.1, 1)); P.leg('Right', v(-0.08, 0, 1), v(-0.06, 0, 1));
    P.rot('Head', U, 0.7 * S(k * 0.5)); P.rot('Spine1', U, 0.12 * S(k));
  } },
  // can't get up, and one of them is in the room
  { name: 'bedfear', dur: 0.8, fps: 16, loop: true, fn: (P, t) => {
    P.base('u_idle', 0); lyingBack(P, 0.8); const j = 0.05 * S(t * 30);
    P.arm('Left', v(0.3, 0.85, 0.3), v(-0.3, 0.8 + j, -0.3)); P.arm('Right', v(-0.3, 0.85, 0.3), v(0.3, 0.8 - j, -0.3));
    P.leg('Left', v(0.1, 0.3, 1), v(0.06, -0.3, 1)); P.leg('Right', v(-0.1, 0.35, 1), v(-0.06, -0.35, 1));
    P.rot('Head', L, -0.3);
  } },
  { name: 'sit', dur: BASE.u_sitIdle.dur, fps: 8, loop: true, fn: (P, t) => P.base('u_sitIdle', t) },
  { name: 'pickup', dur: 0.85, fps: 20, loop: false, fn: (P, t) => P.once('u_pickup', BASE.u_pickup.dur * Math.min(1, t / 0.85)) },

  // --- recorded from real people (CMU Graphics Lab Motion Capture Database), retargeted by tools/retarget_cmu.mjs ---
  // ways of walking and running
  rec('walk2', 'c_walk2'), rec('walk3', 'c_walk3'), rec('walk4', 'c_walk4'), rec('walksad', 'c_walksad'), rec('walkold', 'c_walkold'), rec('brisk', 'c_brisk'), rec('limp', 'c_limp'), rec('scaredwalk', 'c_scaredwalk'), rec('hurtwalk', 'c_hurt'),
  rec('run2', 'c_run2', 20), rec('run3', 'c_run3', 20), rec('careful', 'c_careful', 12), rec('sneak2', 'c_sneak2'), rec('carry2', 'c_carry2'), rec('stairs', 'c_stairs'),
  // the infected: no two shuffle alike
  rec('zwalk2', 'z_walk2'), rec('zwalk3', 'z_walk3', 12), rec('zdrag', 'z_drag'), rec('zdrunk', 'z_drunk'), rec('zfrank', 'z_frank', 12), rec('zsway', 'z_sway', 10),
  // standing about
  rec('idle2', 'c_idle2', 10), rec('idle3', 'c_idle3', 10), rec('idle4', 'c_idle4', 10), rec('idleold', 'c_idleold', 10), rec('idlef', 'c_idlef', 10), rec('lookabout', 'c_look2', 10), rec('armsX', 'u_foldArms', 8),
  // sitting
  rec('sitchin', 'c_sitchin', 8), rec('sitlean', 'c_sitlean', 10), rec('sithead', 'c_sithead', 8), rec('sitwait', 'c_sitwait', 8), rec('sitfloor', 'c_sitfloor', 8), one('sitdown', 'c_sitdown2', 1.1), one('standup', 'c_standup2', 1), one('sitdownB', 'c_sitdown', 1.2), one('standupB', 'c_standup', 1.1),
  sat('type', 'c_type'), sat('siteat', 'c_dinner'), rec('piano', 'c_piano', 10),
  { name: 'sitphone', dur: 3, fps: 8, loop: true, fn: (P, t) => { P.base('u_sitIdle', t); const k = t / 3 * Math.PI * 2; P.rot('Spine1', L, 0.12); P.arm('Right', v(-0.2, -0.75, 0.45), v(0.3 + 0.06 * S(k * 2), 0.5, 0.75)); P.arm('Left', v(0.2, -0.85, 0.3), v(-0.35, 0.15, 0.85)); P.rot('Head', L, 0.38); } },
  { name: 'sitread', dur: 4, fps: 6, loop: true, fn: (P, t) => { P.base('u_sitIdle', t * 0.5); const x = t / 4, flip = Math.max(0, S(x * Math.PI * 2) - 0.8) * 5; P.arm('Left', v(0.2, -0.7, 0.55), v(-0.2, 0.35, 0.85)); P.arm('Right', v(-0.2, -0.7, 0.55), v(0.2 + 0.4 * flip, 0.35 + 0.1 * flip, 0.85)); P.rot('Head', L, 0.4); P.rot('Head', U, 0.12 * S(x * Math.PI * 4)); } },
  // around the house, the shop and the office
  rec('cook', 'c_mix'), rec('chop', 'c_chop'), rec('washface', 'c_wash'), rec('sweep', 'c_sweep'), rec('wipe', 'c_wipe'), rec('drink', 'c_drink', 10), rec('eat', 'c_eat', 10), rec('reachup', 'c_reach2'), rec('reachhigh', 'c_reach', 10),
  rec('teeth', 'c_teeth'), rec('comb', 'c_comb', 10), one('coat', 'c_coat', 0, 10), rec('smoke', 'c_smoke', 10), one('stretch', 'c_stretch', 0, 10), rec('call2', 'c_call2', 10),
  // with each other
  rec('talkA', 'c_talkA', 10), rec('talkB', 'c_talkB', 10), rec('argueA', 'c_argueA'), rec('argueB', 'c_argueB'), rec('cry', 'c_cry', 10), rec('cry2', 'c_cry2', 10), rec('laugh', 'c_laugh'), rec('scared', 'c_scared'), rec('cold', 'c_cold'), rec('tend', 'c_comfort', 10),
  // police and soldiers
  rec('traffic', 'c_traffic'), rec('torch', 'c_torch', 10),
  // hard work
  rec('push2', 'c_push2'), rec('drag2', 'c_drag2'), one('startle', 'c_duck', 0.9),
  // other ways to go down, and to get up again. They end where they started: standing on the spot
  { name: 'death2', dur: 1.6, fps: 15, loop: false, fn: (P, t) => { P.once('c_fall2', t / 1.6 * BASE.c_fall2.dur); P.rot('Hips', U, 1.1 * sm(0.1, 0.6, t / 1.6)); } }, { name: 'dead2', dur: 1, fps: 1, loop: true, fn: (P) => { P.once('c_fall2', 99); P.rot('Hips', U, 1.1); } },
  { name: 'death3', dur: 1.2, fps: 15, loop: false, fn: (P, t) => { P.once('c_fall3', t / 1.05 * BASE.c_fall3.dur); limpArms(P, sm(0.7, 1, t / 1.2)); } }, { name: 'dead3', dur: 1, fps: 1, loop: true, fn: (P) => { P.once('c_fall3', 99); limpArms(P, 1); } },
  rise('getup2', 'c_getup2', 'c_fall2', 2.6, -1.07), rise('getup3', 'c_getup3', 'c_fall3', 2.8, -1.5),

  // --- made for this game ---
  // showing somebody the way; both arms over the head to be seen; making notes on a clipboard
  { name: 'point', dur: 2.4, fps: 10, loop: true, fn: (P, t) => { P.base('u_idle', t); const x = t / 2.4, k = x * Math.PI * 2, j = sm(0, 0.12, x) - sm(0.86, 1, x); P.rot('Spine2', U, -0.2 * j); P.arm('Right', v(-0.25, 0.12 + 0.06 * S(k * 3), 1), v(-0.12, 0.14 + 0.08 * S(k * 3), 1), j); P.arm('Left', v(0.45, -0.75, 0.2), v(-0.2, -0.3, 0.9), 0.6); P.rot('Head', U, 0.25 * S(k)); } },
  { name: 'wave', dur: 1.1, fps: 14, loop: true, fn: (P, t) => { P.base('u_idle', t); const k = t / 1.1 * Math.PI * 2; P.arm('Left', v(0.55 + 0.25 * S(k), 0.8, 0.1), v(0.1 + 0.45 * S(k), 1, 0.1)); P.arm('Right', v(-0.55 - 0.25 * S(k), 0.8, 0.1), v(-0.1 - 0.45 * S(k), 1, 0.1)); P.rot('Head', L, -0.1); } },
  { name: 'write', dur: 2.2, fps: 10, loop: true, fn: (P, t) => { P.base('u_idle', t); const x = t / 2.2, k = x * Math.PI * 2; P.arm('Left', v(0.15, -0.8, 0.4), v(-0.2, 0.3, 0.9)); P.arm('Right', v(-0.3, -0.75, 0.5), v(0.42 - 0.22 * x + 0.03 * S(k * 6), 0.32 + 0.04 * S(k * 7), 0.85)); P.rot('Head', L, 0.38); } },
  // hands under a tap
  { name: 'wash', dur: 1, fps: 10, loop: true, fn: (P, t) => { P.base('u_idle', 0.3); const k = t * Math.PI * 2; P.rot('Spine', L, 0.28); P.arm('Left', v(0.25, -0.75, 0.55), v(-0.35, -0.1 + 0.06 * S(k), 0.95 + 0.1 * S(k))); P.arm('Right', v(-0.25, -0.75, 0.55), v(0.35, -0.1 - 0.06 * S(k), 0.95 - 0.1 * S(k))); P.rot('Head', L, 0.3); } },
  // a soldier between fights: rifle across the body, muzzle down, looking around
  { name: 'guardR', dur: 5, fps: 6, loop: true, fn: (P, t) => { P.base('u_idle', t); const k = t / 5 * Math.PI * 2; P.rot('Spine2', U, 0.16 * S(k)); lowRifleArms(P); P.rot('Head', U, 0.45 * S(k + 0.4)); } },
  // curled right down, hands locked over the back of the neck, rocking
  { name: 'cower2', dur: 1.8, fps: 10, loop: true, fn: (P, t) => { const k = t / 1.8 * Math.PI * 2; P.base('u_crouch', 0.3); P.rot('Spine', L, 0.6 + 0.08 * S(k)); P.rot('Spine1', L, 0.2); P.arm('Left', v(0.6, 0.05, 0.8), v(-0.8, 0.45, 0.05)); P.arm('Right', v(-0.6, 0.05, 0.8), v(0.8, 0.45, 0.05)); P.rot('Head', L, 0.5); } },
  // knocked the other way: twisting from the shoulder
  { name: 'hit2', dur: 0.45, fps: 24, loop: false, fn: (P, t) => { P.base('u_idle', 0); const k = Math.sin(Math.min(1, t / 0.45) * Math.PI); P.rot('Spine', U, 0.55 * k); P.rot('Spine1', F, -0.25 * k); P.rot('Spine', L, 0.2 * k); P.rot('Head', U, 0.35 * k); P.arm('Left', v(0.8, -0.35, -0.4), null, 0.7 * k); P.arm('Right', v(-0.3, -0.5, 0.8), v(0.3, 0.3, 0.8), 0.7 * k); P.leg('Right', v(-0.2, -0.95, -0.35), v(-0.1, -0.9, -0.4), 0.6 * k); } },
  // the infected throwing both arms over somebody and going for the neck
  { name: 'zattack2', dur: 0.8, fps: 22, loop: false, fn: (P, t) => { P.base('u_idle', 0.3); const x = t / 0.8, w = sm(0, 0.3, x) * (1 - sm(0.32, 0.5, x)), g = sm(0.32, 0.5, x) * (1 - sm(0.8, 1, x)); P.rot('Spine', L, -0.2 * w + 0.5 * g); P.rot('Spine1', L, 0.2 * g); P.arm('Left', v(0.45, 0.35 + 0.4 * w - 0.3 * g, 1), v(-0.25 * g + 0.1, 0.5 * w - 0.35 * g, 1), 0.95); P.arm('Right', v(-0.45, 0.35 + 0.4 * w - 0.3 * g, 1), v(0.25 * g - 0.1, 0.5 * w - 0.35 * g, 1), 0.95); P.rot('Head', L, -0.35 * w + 0.3 * g); P.rot('Head', F, 0.45 * g); P.leg('Left', v(0.12, -0.85, 0.45 * (w + g)), v(0.06, -1, 0.05), 0.8); } },
  // running at you with its arms trailing and its head down
  { name: 'zrun2', dur: BASE.c_run3.dur, fps: 20, loop: true, fn: (P, t) => { P.base('c_run3', t); const k = t / BASE.c_run3.dur * Math.PI * 2; P.rot('Spine', L, 0.42); P.arm('Left', v(0.3, -0.75, -0.45 + 0.15 * S(k)), v(0.15, -0.7, -0.5), 0.75); P.arm('Right', v(-0.35, -0.6, -0.5 - 0.15 * S(k)), v(-0.15, -0.6, -0.6), 0.75); P.rot('Head', L, -0.5); P.rot('Head', F, 0.35); } },
  // chest compressions on somebody lying in a bed
  { name: 'cprBed', dur: 0.55, fps: 18, loop: true, fn: (P, t) => { P.base('u_idle', 0.2); const d = 0.5 + 0.5 * Math.cos(t / 0.55 * Math.PI * 2); P.rot('Spine', L, 0.55 + 0.1 * d); P.arm('Left', v(0.1, -0.75, 0.75), v(-0.2, -0.8, 0.6)); P.arm('Right', v(-0.1, -0.75, 0.75), v(0.2, -0.8, 0.6)); P.rot('Head', L, -0.1); } },
  // looking along a shelf: a hand out to one thing, then another
  { name: 'browse', dur: 4, fps: 8, loop: true, fn: (P, t) => { P.base('u_idle', t); const k = t / 4 * Math.PI * 2, a = sm(0.1, 0.35, t / 4) - sm(0.45, 0.6, t / 4), b = sm(0.6, 0.75, t / 4) - sm(0.85, 1, t / 4); P.rot('Spine2', U, 0.22 * S(k)); P.arm('Right', v(-0.3, 0.1, 1), v(0.05, 0.25, 1), a * 0.95); P.arm('Left', v(0.35, -0.25, 1), v(0, -0.05, 1), b * 0.95); P.rot('Head', U, 0.3 * S(k)); P.rot('Head', L, 0.15 - 0.3 * a); } },
  { name: 'read', dur: 4, fps: 6, loop: true, fn: (P, t) => { P.base('u_idle', t); const x = t / 4, flip = Math.max(0, S(x * Math.PI * 2) - 0.8) * 5; P.arm('Left', v(0.15, -0.8, 0.4), v(-0.2, 0.3, 0.9)); P.arm('Right', v(-0.15, -0.8, 0.4), v(0.2 + 0.4 * flip, 0.3 + 0.1 * flip, 0.9)); P.rot('Head', L, 0.4); P.rot('Head', U, 0.12 * S(x * Math.PI * 4)); } },
  { name: 'tidy', dur: 2.6, fps: 10, loop: true, fn: (P, t) => { P.base('u_idle', t); const k = t / 2.6 * Math.PI * 2; P.rot('Spine', L, 0.24); P.rot('Spine2', U, 0.2 * S(k)); P.arm('Left', v(0.25, -0.6, 0.7), v(-0.1 + 0.3 * S(k), -0.15, 0.95)); P.arm('Right', v(-0.25, -0.6, 0.7), v(0.1 + 0.3 * S(k + 1), -0.15, 0.95)); P.rot('Head', L, 0.25); } },
  { name: 'play', dur: 1.4, fps: 12, loop: true, fn: (P, t) => { P.base('u_idle', t); const k = t / 1.4 * Math.PI * 2; P.rot('Spine', L, 0.16); P.arm('Left', v(0.25, -0.6, 0.7), v(-0.1 + 0.12 * S(k), 0.0, 1)); P.arm('Right', v(-0.25, -0.6, 0.7), v(0.05, 0.02 + 0.12 * S(k * 3), 1)); P.rot('Head', L, 0.2); P.rot('Spine1', F, 0.06 * S(k)); } },
  // back to the wall beside a window, leaning over to see out
  { name: 'peek', dur: 3.6, fps: 8, loop: true, fn: (P, t) => { P.base('u_crouch', t); const x = t / 3.6, o = sm(0.15, 0.35, x) - sm(0.75, 0.95, x); P.hips(0, 0.2, 0); P.rot('Spine', F, -0.25 * o); P.rot('Spine', L, 0.1); P.arm('Left', v(0.25, 0.1, 1), v(-0.05, 0.6, 0.8), 0.8); P.rot('Head', U, 0.45 * o * S(x * Math.PI * 6)); } },
  { name: 'pray', dur: 4, fps: 6, loop: true, fn: (P, t) => { P.once('c_comfort', 2); const k = t / 4 * Math.PI * 2; P.arm('Left', v(0.25, -0.8, 0.45), v(-0.42, 0.7, 0.55)); P.arm('Right', v(-0.25, -0.8, 0.45), v(0.42, 0.7, 0.55)); P.rot('Spine1', L, 0.05 * S(k)); P.rot('Head', L, 0.3 + 0.06 * S(k)); } },
  // chest compressions
  { name: 'cpr', dur: 0.55, fps: 18, loop: true, fn: (P, t) => { P.once('c_comfort', 2); const d = 0.5 + 0.5 * Math.cos(t / 0.55 * Math.PI * 2); P.rot('Spine', L, 0.45 + 0.12 * d); P.arm('Left', v(0.12, -0.85, 0.6), v(-0.22, -0.92, 0.35)); P.arm('Right', v(-0.12, -0.85, 0.6), v(0.22, -0.92, 0.35)); P.rot('Head', L, 0.1); } },
  // asleep: on their back, or curled on one side
  { name: 'sleep', dur: 4, fps: 4, loop: true, fn: (P, t) => { P.base('u_idle', 0); lyingBack(P); const k = t / 4 * Math.PI * 2; P.arm('Left', v(0.3, -0.2, 1), v(-0.75, 0.35, 0.4)); P.arm('Right', v(-0.3, -0.25, 1), v(-0.1, -0.05, 1)); P.leg('Left', v(0.1, 0, 1), v(0.06, 0, 1)); P.leg('Right', v(-0.12, 0.1, 1), v(-0.02, -0.12, 1)); P.rot('Spine1', L, -0.03 * S(k)); P.rot('Head', U, 0.45); } },
  { name: 'sleep2', dur: 4, fps: 4, loop: true, fn: (P, t) => { P.base('u_idle', 0); lyingBack(P); const k = t / 4 * Math.PI * 2; P.arm('Left', v(0.2, 0.75, 0.4), v(-0.3, 0.5, -0.7)); P.arm('Right', v(-0.1, 0.75, 0.5), v(0.1, 0.4, -0.8)); P.leg('Left', v(0.1, 0.8, 0.75), v(0.02, -0.5, 0.9)); P.leg('Right', v(-0.05, 0.7, 0.8), v(0, -0.45, 0.9)); P.rot('Hips', F, -1.35); P.hips(0, 0.05, 0); P.rot('Spine1', L, 0.03 * S(k)); } },
];
export const CLIP = {};

// --------------------------------------------------------------------------------------
// Props, authored in a "design pose" in character space, rigidly bound to one bone.
// --------------------------------------------------------------------------------------
export const SLOTS = ['Head', 'RightHand', 'LeftForeArm', 'Spine2', 'LeftHand'];
const box = (g, x0, y0, z0, x1, y1, z1, c) => g.box(x0, y0, z0, x1, y1, z1, c);
export const PROPS = {
  cap: { slot: 0, design: null, build(g, a) { // peaked patrol cap: crown, dark band, glossy visor, badge
    const h = a.Head, y = h.y + 0.13, z = h.z - 0.005;
    const M = (x, yy, zz, sx = 1, sy = 1, sz = 1, rx = 0) => new M4().compose(new V3(x, yy, zz), new Q4().setFromAxisAngle(new V3(1, 0, 0), rx), new V3(sx, sy, sz));
    g.addGeo(new THREE.CylinderGeometry(0.118, 0.106, 0.07, 18), M(h.x, y + 0.035, z, 1, 1, 1.12), [1, 1, 1]);
    g.addGeo(new THREE.CylinderGeometry(0.135, 0.118, 0.035, 18), M(h.x, y + 0.085, z - 0.005, 1, 1, 1.12), [1, 1, 1]);
    g.addGeo(new THREE.CylinderGeometry(0.108, 0.108, 0.03, 18), M(h.x, y + 0.008, z, 1, 1, 1.12), [0.25, 0.25, 0.25]);
    g.addGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.008, 18, 1, false, -Math.PI / 2, Math.PI), M(h.x, y - 0.005, z + 0.06, 1, 1, 0.75, 0.32), [0.12, 0.12, 0.12]);
    g.addGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.006, 8), M(h.x, y + 0.05, z + 0.122, 1, 1, 1, Math.PI / 2), [1.6, 1.35, 0.5]);
  } },
  helmet: { slot: 0, design: null, build(g, a) { // ballistic helmet: rounded shell, rim, ear cut
    const h = a.Head, y = h.y + 0.06, z = h.z - 0.01;
    const M = (x, yy, zz, sx = 1, sy = 1, sz = 1) => new M4().compose(new V3(x, yy, zz), new Q4(), new V3(sx, sy, sz));
    g.addGeo(new THREE.SphereGeometry(0.145, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), M(h.x, y, z, 1.0, 0.95, 1.12), [1, 1, 1]);
    g.addGeo(new THREE.TorusGeometry(0.146, 0.012, 6, 24), new M4().compose(new V3(h.x, y - 0.012, z), new Q4().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2), new V3(1.0, 1.12, 1)), [0.75, 0.75, 0.75]);
    g.addGeo(new THREE.BoxGeometry(0.05, 0.03, 0.02), M(h.x, y + 0.07, z + 0.15), [0.5, 0.5, 0.5]);
  } },
  visor: { slot: 0, design: null, build(g, a) { // curved polycarbonate face shield
    const h = a.Head, y = h.y + 0.03, z = h.z - 0.01;
    g.addGeo(new THREE.CylinderGeometry(0.165, 0.165, 0.15, 16, 1, true, -1.15, 2.3), new M4().compose(new V3(h.x, y, z), new Q4(), new V3(1, 1, 1.12)), [0.55, 0.65, 0.75]);
  } },
  vest: { slot: 3, design: null, build(g, a) {
    const s = a.Spine2; const y = s.y - 0.05;
    box(g, s.x - 0.19, y - 0.22, s.z - 0.13, s.x + 0.19, y + 0.16, s.z + 0.15, [1, 1, 1]);
    box(g, s.x - 0.15, y - 0.2, s.z + 0.15, s.x + 0.15, y - 0.05, s.z + 0.2, [0.8, 0.8, 0.8]);
  } },
  pack: { slot: 3, design: null, build(g, a) { // a rucksack with a bedroll on top
    const s = a.Spine2, y = s.y - 0.06, z = s.z - 0.1;
    box(g, s.x - 0.165, y - 0.27, z - 0.2, s.x + 0.165, y + 0.16, z, [1, 1, 1]); box(g, s.x - 0.12, y - 0.24, z - 0.27, s.x + 0.12, y - 0.04, z - 0.2, [0.82, 0.82, 0.82]); box(g, s.x - 0.17, y + 0.12, z - 0.21, s.x + 0.17, y + 0.19, z + 0.01, [0.72, 0.72, 0.72]);
    g.addGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 10), new M4().compose(new V3(s.x, y + 0.25, z - 0.1), new Q4().setFromAxisAngle(new V3(0, 0, 1), Math.PI / 2), new V3(1, 1, 1)), [0.55, 0.52, 0.45]);
    for (const q of [-1, 1]) box(g, s.x + q * 0.11 - 0.022, y - 0.14, z + 0.2, s.x + q * 0.11 + 0.022, y + 0.16, z + 0.245, [0.5, 0.5, 0.5]);
  } },
  band: { slot: 2, design: null, build(g, a) { // a strip of cloth tied round the arm: whose people they are
    const e = a.LeftForeArm, h = a.LeftHand, d = new V3(h.x - e.x, h.y - e.y, h.z - e.z).normalize(), q = new Q4().setFromUnitVectors(new V3(0, 1, 0), d);
    g.addGeo(new THREE.CylinderGeometry(0.062, 0.066, 0.1, 12), new M4().compose(new V3(e.x + d.x * 0.075, e.y + d.y * 0.075, e.z + d.z * 0.075), q, new V3(1, 1, 1)), [1, 1, 1]);
  } },
  pistol: { slot: 1, design: 'aimP', build(g, a) {
    const h = a.RightHand; const x = h.x, y = h.y, z = h.z + 0.03;
    box(g, x - 0.018, y + 0.0, z, x + 0.018, y + 0.05, z + 0.2, [0.13, 0.13, 0.14]);
    box(g, x - 0.016, y - 0.09, z + 0.0, x + 0.016, y + 0.0, z + 0.05, [0.1, 0.1, 0.1]);
  } },
  rifle: { slot: 1, design: 'aimR', build(g, a) {
    const h = a.RightHand, l = a.LeftHand;
    const dx = l.x - h.x, dz = l.z - h.z, len = Math.hypot(dx, dz), fx = 0, fz = 1;
    const x = h.x, y = h.y + 0.03, z = h.z;
    box(g, x - 0.03, y - 0.02, z - 0.28, x + 0.03, y + 0.07, z + 0.42, [0.12, 0.12, 0.12]);
    box(g, x - 0.012, y + 0.01, z + 0.42, x + 0.012, y + 0.04, z + 0.72, [0.1, 0.1, 0.1]);
    box(g, x - 0.025, y - 0.14, z + 0.08, x + 0.025, y - 0.02, z + 0.16, [0.15, 0.15, 0.15]);
    box(g, x - 0.02, y + 0.07, z - 0.02, x + 0.02, y + 0.11, z + 0.12, [0.2, 0.2, 0.2]);
  } },
  shield: { slot: 2, design: 'brace', build(g, a) {
    const e = a.LeftForeArm, hnd = a.LeftHand; const cx = (e.x + hnd.x) / 2 - 0.08, cy = (e.y + hnd.y) / 2 - 0.15, cz = Math.max(e.z, hnd.z) + 0.09;
    box(g, cx - 0.12, cy - 0.62, cz + 0.04, cx + 0.12, cy + 0.5, cz + 0.08, [0.82, 0.9, 0.98]);
    box(g, cx - 0.3, cy - 0.62, cz, cx - 0.1, cy + 0.5, cz + 0.05, [0.78, 0.86, 0.95]);
    box(g, cx + 0.1, cy - 0.62, cz, cx + 0.3, cy + 0.5, cz + 0.05, [0.78, 0.86, 0.95]);
    box(g, cx - 0.33, cy - 0.63, cz - 0.01, cx + 0.33, cy - 0.58, cz + 0.045, [0.25, 0.25, 0.27]);
    box(g, cx - 0.33, cy + 0.46, cz - 0.01, cx + 0.33, cy + 0.51, cz + 0.045, [0.25, 0.25, 0.27]);
    box(g, cx - 0.2, cy + 0.12, cz + 0.035, cx + 0.2, cy + 0.22, cz + 0.04, [0.95, 0.95, 0.95]);
  } },
  baton: { slot: 1, design: 'idle', build(g, a) {
    const h = a.RightHand; box(g, h.x - 0.017, h.y - 0.55, h.z - 0.017, h.x + 0.017, h.y + 0.05, h.z + 0.017, [0.1, 0.1, 0.1]);
  } },
  phone: { slot: 1, design: 'phone', build(g, a) {
    const h = a.RightHand; box(g, h.x - 0.04, h.y + 0.02, h.z + 0.02, h.x + 0.04, h.y + 0.16, h.z + 0.035, [0.08, 0.08, 0.1]);
    box(g, h.x - 0.035, h.y + 0.03, h.z + 0.036, h.x + 0.035, h.y + 0.15, h.z + 0.038, [0.5, 0.75, 1.0]);
  } },
  torch: { slot: 1, design: 'torch', build(g, a) { // along the forearm, bright end out
    const h = a.RightHand, e = a.RightForeArm, d = new V3().subVectors(h, e).normalize(), q = new Q4().setFromUnitVectors(new V3(0, 1, 0), d), at = (k) => h.clone().addScaledVector(d, k);
    g.addGeo(new THREE.CylinderGeometry(0.02, 0.018, 0.2, 8), new M4().compose(at(0.12), q, new V3(1, 1, 1)), [0.1, 0.1, 0.11]); g.addGeo(new THREE.CylinderGeometry(0.034, 0.024, 0.05, 10), new M4().compose(at(0.24), q, new V3(1, 1, 1)), [1.5, 1.5, 1.3]);
  } },
  book: { slot: 4, design: 'read', build(g, a) { const h = a.LeftHand; box(g, h.x - 0.16, h.y + 0.05, h.z - 0.03, h.x + 0.05, h.y + 0.08, h.z + 0.2, [0.93, 0.9, 0.82]); box(g, h.x - 0.17, h.y + 0.035, h.z - 0.04, h.x + 0.06, h.y + 0.05, h.z + 0.21, [0.45, 0.16, 0.13]); } },
  cup: { slot: 1, design: 'drink', build(g, a) { const h = a.RightHand; g.addGeo(new THREE.CylinderGeometry(0.036, 0.03, 0.1, 10), new M4().makeTranslation(h.x, h.y + 0.05, h.z + 0.06), [0.9, 0.88, 0.84]); } },
  broom: { slot: 1, design: 'sweep', build(g, a) { // through both hands, down to the floor
    const h = a.RightHand, l = a.LeftHand, up = h.y > l.y ? h : l, lo = up === h ? l : h, d = new V3().subVectors(lo, up).normalize(); if (d.y > -0.5) { d.y = -0.8; d.normalize(); }
    const n = (up.y - 0.06) / -d.y, q = new Q4().setFromUnitVectors(new V3(0, 1, 0), d), at = (k) => up.clone().addScaledVector(d, k);
    g.addGeo(new THREE.CylinderGeometry(0.014, 0.014, n + 0.2, 6), new M4().compose(at(n / 2 - 0.1), q, new V3(1, 1, 1)), [0.62, 0.47, 0.3]); g.addGeo(new THREE.BoxGeometry(0.32, 0.12, 0.06), new M4().makeTranslation(at(n).x, 0.07, at(n).z), [0.75, 0.62, 0.35]);
  } },
};

// --------------------------------------------------------------------------------------
// Bake
// --------------------------------------------------------------------------------------
function decodeMesh(m) {
  return { nv: m.nv, pos: b64(m.pos, Float32Array), nor: b64(m.nor, Int8Array), jj: b64(m.jj, Uint8Array), ww: b64(m.ww, Uint8Array), rr: b64(m.rr, Uint8Array), ind: b64(m.ind, Uint16Array) };
}
// every point in a small box of the body becomes the one nearest that box's middle; triangles that shrink to nothing are dropped
function fold(m) {
  const box = new Map(), key = (i) => m.rr[i] + ':' + Math.round(m.pos[i * 3] / 0.1) + ':' + Math.round(m.pos[i * 3 + 1] / 0.13) + ':' + Math.round(m.pos[i * 3 + 2] / 0.1);
  for (let i = 0; i < m.nv; i++) { const k = key(i); let b = box.get(k); if (!b) box.set(k, b = { x: 0, y: 0, z: 0, l: [] }); b.x += m.pos[i * 3]; b.y += m.pos[i * 3 + 1]; b.z += m.pos[i * 3 + 2]; b.l.push(i); }
  const to = new Uint16Array(m.nv); for (const b of box.values()) { const n = b.l.length; let best = b.l[0], bd = 1e9; for (const i of b.l) { const d = (m.pos[i * 3] - b.x / n) ** 2 + (m.pos[i * 3 + 1] - b.y / n) ** 2 + (m.pos[i * 3 + 2] - b.z / n) ** 2; if (d < bd) { bd = d; best = i; } } for (const i of b.l) to[i] = best; }
  const out = [], had = new Set(); for (let k = 0; k < m.ind.length; k += 3) { const a = to[m.ind[k]], b = to[m.ind[k + 1]], c = to[m.ind[k + 2]]; if (a === b || b === c || a === c) continue; const q = a < b && a < c ? [a, b, c] : b < c ? [b, c, a] : [c, a, b], h = q.join(); if (had.has(h)) continue; had.add(h); out.push(a, b, c); }
  return Uint16Array.from(out);
}
const TEXW = 4096;
export const CH = {};

export const BASE_INFO = BASE;
export function bakeCharacters(extra = null) {
  if (extra) for (const c of extra) if (!CLIPS.some((q) => q.name === c.name)) CLIPS.push(c);
  const t0 = performance.now();
  const P = new Pose();
  // rest world matrices -> inverse
  P.rest(); P.update();
  const restInv = BONES.map((_, i) => new M4().compose(P.wp[i], P.wq[i], new V3(P.ws[i], P.ws[i], P.ws[i])).invert());
  // frames
  let total = 0;
  for (const c of CLIPS) { c.nf = Math.max(1, Math.round(c.dur * c.fps)); c.start = total; total += c.nf; CLIP[c.name] = c; }
  const meshes = [decodeMesh(CD.lod0), decodeMesh(CD.lod1)];
  // positions to an eighth of a millimetre and directions in two bytes: 8 bytes a vertex a frame
  const texData = meshes.map((m) => new Int16Array(TEXW * Math.ceil((m.nv * total) / TEXW) * 4));
  for (const m of meshes) { // only the bones that actually pull on each vertex
    const st = new Uint32Array(m.nv + 1), bi = [], bw = []; for (let i = 0; i < m.nv; i++) { st[i] = bi.length; for (let k = 0; k < 4; k++) { const w = m.ww[i * 4 + k] / 255; if (w > 0) { bi.push(m.jj[i * 4 + k] * 12); bw.push(w); } } } st[m.nv] = bi.length; m.st = st; m.bi = Uint16Array.from(bi); m.bw = Float32Array.from(bw);
  }
  const flat = new Float32Array(NB * 12);
  const propData = new Float32Array(TEXW * Math.ceil((total * SLOTS.length * 3) / TEXW) * 4);
  const skin = BONES.map(() => new Float32Array(12));
  const mtx = new M4();
  const designFrames = {};
  let frame = 0;
  for (const c of CLIPS) {
    for (let f = 0; f < c.nf; f++, frame++) {
      const t = c.loop ? (f / c.nf) * c.dur : (c.nf > 1 ? (f / (c.nf - 1)) * c.dur : 0);
      P.rest(); c.fn(P, t); P.update();
      for (let i = 0; i < NB; i++) {
        mtx.compose(P.wp[i], P.wq[i], new V3(P.ws[i], P.ws[i], P.ws[i])).multiply(restInv[i]);
        const e = mtx.elements, s = skin[i];
        s[0] = e[0]; s[1] = e[4]; s[2] = e[8]; s[3] = e[12]; s[4] = e[1]; s[5] = e[5]; s[6] = e[9]; s[7] = e[13]; s[8] = e[2]; s[9] = e[6]; s[10] = e[10]; s[11] = e[14];
      }
      if (f === 0) designFrames[c.name] = { skin: skin.map((s) => s.slice()), pos: Object.fromEntries(BONES.map((b, i) => [b, P.wp[i].clone()])) };
      // props
      for (let k = 0; k < SLOTS.length; k++) {
        const s = skin[BI[SLOTS[k]]], o = ((frame * SLOTS.length + k) * 3) * 4;
        propData.set(s, o);
      }
      // vertices
      for (let i = 0; i < NB; i++) flat.set(skin[i], i * 12);
      for (let li = 0; li < meshes.length; li++) {
        const m = meshes[li], out = texData[li], nv = m.nv, pos = m.pos, nor = m.nor, st = m.st, bi = m.bi, bw = m.bw; let o = frame * nv * 4;
        for (let vi = 0, v3 = 0; vi < nv; vi++, v3 += 3, o += 4) {
          const px = pos[v3], py = pos[v3 + 1], pz = pos[v3 + 2], nx = nor[v3], ny = nor[v3 + 1], nz = nor[v3 + 2];
          let X = 0, Y = 0, Z = 0, NX = 0, NY = 0, NZ = 0;
          for (let k = st[vi], e = st[vi + 1]; k < e; k++) {
            const w = bw[k], s = bi[k], a0 = flat[s], a1 = flat[s + 1], a2 = flat[s + 2], b0 = flat[s + 4], b1 = flat[s + 5], b2 = flat[s + 6], c0 = flat[s + 8], c1 = flat[s + 9], c2 = flat[s + 10];
            X += w * (a0 * px + a1 * py + a2 * pz + flat[s + 3]); Y += w * (b0 * px + b1 * py + b2 * pz + flat[s + 7]); Z += w * (c0 * px + c1 * py + c2 * pz + flat[s + 11]);
            NX += w * (a0 * nx + a1 * ny + a2 * nz); NY += w * (b0 * nx + b1 * ny + b2 * nz); NZ += w * (c0 * nx + c1 * ny + c2 * nz);
          }
          const l = 1 / ((NX < 0 ? -NX : NX) + (NY < 0 ? -NY : NY) + (NZ < 0 ? -NZ : NZ) || 1); let ex = NX * l, ey = NY * l; // the direction, folded flat
          if (NZ < 0) { const fx = (1 - (ey < 0 ? -ey : ey)) * (ex < 0 ? -1 : 1), fy = (1 - (ex < 0 ? -ex : ex)) * (ey < 0 ? -1 : 1); ex = fx; ey = fy; }
          out[o] = X * 8192; out[o + 1] = Y * 8192; out[o + 2] = Z * 8192; out[o + 3] = (((ex * 0.5 + 0.5) * 255 + 0.5) | 0) * 256 + (((ey * 0.5 + 0.5) * 255 + 0.5) | 0) - 32768;
        }
      }
    }
  }
  const mkTex = (data) => {
    const h = data.length / 4 / TEXW;
    const t = data instanceof Int16Array ? new THREE.DataTexture(data, TEXW, h, THREE.RGBAIntegerFormat, THREE.ShortType) : new THREE.DataTexture(data, TEXW, h, THREE.RGBAFormat, THREE.FloatType);
    if (data instanceof Int16Array) t.internalFormat = 'RGBA16I';
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    return t;
  };
  CH.tex = texData.map(mkTex); CH.propTex = mkTex(propData);
  CH.total = total;
  CH.geo = meshes.map((m) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    const n = new Float32Array(m.nv * 3); for (let i = 0; i < n.length; i++) n[i] = m.nor[i] / 127;
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    const vid = new Float32Array(m.nv); for (let i = 0; i < m.nv; i++) vid[i] = i;
    g.setAttribute('vid', new THREE.BufferAttribute(vid, 1));
    g.setAttribute('region', new THREE.BufferAttribute(Float32Array.from(m.rr), 1));
    g.setIndex(new THREE.BufferAttribute(m.ind, 1));
    g.boundingSphere = new THREE.Sphere(new V3(0, 1, 0), 2.5);
    return g;
  });
  CH.nv = meshes.map((m) => m.nv);
  // from high up a person is a dozen dots tall: the same figure with its small triangles folded away (same points, same moves)
  { const far = CH.geo[1].clone(); far.setIndex(new THREE.BufferAttribute(fold(meshes[1]), 1)); CH.geo.push(far); CH.tex.push(CH.tex[1]); CH.nv.push(CH.nv[1]); }
  // prop geometry: build in design pose, then map back into rest space with the inverse skin matrix
  CH.propGeo = {};
  for (const [name, p] of Object.entries(PROPS)) {
    const g = new GB();
    const d = p.design ? designFrames[p.design] : null;
    const anchors = d ? d.pos : (() => { P.rest(); P.update(); return Object.fromEntries(BONES.map((b, i) => [b, P.wp[i].clone()])); })();
    p.build(g, anchors);
    const geo = g.geo();
    if (d) {
      const s = d.skin[BI[SLOTS[p.slot]]];
      const m = new M4().set(s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9], s[10], s[11], 0, 0, 0, 1).invert();
      geo.applyMatrix4(m);
    }
    geo.boundingSphere = new THREE.Sphere(new V3(0, 1, 0), 2.5);
    CH.propGeo[name] = geo;
  }
  CH.bakeMs = performance.now() - t0;
  return CH;
}

// --------------------------------------------------------------------------------------
// Materials
// --------------------------------------------------------------------------------------
const VAT_HEAD = `
uniform highp isampler2D uVat; uniform float uNV;
attribute float vid; attribute float region;
attribute vec4 aAnimA; attribute vec4 aAnimB;
vec4 vatF(float frame) { float idx = frame * uNV + vid; ivec4 q = texelFetch(uVat, ivec2(int(mod(idx, 4096.0)), int(floor(idx / 4096.0))), 0); return vec4(vec3(q.xyz) / 8192.0, float(q.w) + 32768.0); }
vec3 decN(float w) { float a = floor(w / 256.0); vec2 e = vec2(a, w - a * 256.0) / 255.0 * 2.0 - 1.0; vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); float t = max(-n.z, 0.0); n.x += n.x >= 0.0 ? -t : t; n.y += n.y >= 0.0 ? -t : t; return normalize(n); }
`;
const VAT_POS = `
vec4 qa0 = vatF(aAnimA.x), qa1 = vatF(aAnimA.y), qb0 = vatF(aAnimB.x), qb1 = vatF(aAnimB.y);
vec3 vatP = mix(mix(qb0.xyz, qb1.xyz, aAnimB.z), mix(qa0.xyz, qa1.xyz, aAnimA.z), aAnimA.w);
`;
const BODY_V = `
attribute vec4 aCol0; attribute vec4 aCol1; attribute vec4 aCol2; attribute vec4 aCol3;
flat varying float vRegion; varying vec4 vC0; varying vec4 vC1; varying vec4 vC2; varying vec4 vC3; varying vec3 vRest;
`;
const BODY_F = `
flat varying float vRegion; varying vec4 vC0; varying vec4 vC1; varying vec4 vC2; varying vec4 vC3; varying vec3 vRest;
float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
`;
const BODY_COLOR = `
{
  float r = vRegion + 0.5; vec3 c;
  if (r < 1.0) c = vC2.rgb;
  else if (r < 2.0) c = vC0.rgb;
  else if (r < 3.0) c = vC0.a > 0.5 ? vC0.rgb : vC2.rgb;
  else if (r < 4.0) c = vC1.rgb;
  else if (r < 5.0) c = vec3(0.08, 0.075, 0.07) + vec3(0.12, 0.09, 0.05) * vC2.a;
  else c = vC3.rgb;
  if (vC1.a > 0.5 && r > 0.9 && r < 4.0) { float n = n3(vRest * 7.0) + 0.5 * n3(vRest * 17.0); c *= n > 0.85 ? 0.62 : (n > 0.6 ? 1.18 : 0.9); }
  if (r > 0.9 && r < 4.0) c *= 0.93 + 0.14 * n3(vRest * 40.0);
  float bl = vC3.a;
  if (bl > 0.01) { float n = n3(vRest * 9.0 + vec3(vC0.r * 13.0)); float m = step(1.0 - bl * 0.55, n); c = mix(c, vec3(0.34, 0.045, 0.04), m); if (r < 1.0) c = mix(c, vec3(0.55, 0.62, 0.48), 0.0); }
  diffuseColor.rgb = c * 1.18 + 0.035; // lifted a touch so people read against the road
}
`;

export function bodyMaterial(lod) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uVat = { value: CH.tex[lod] }; sh.uniforms.uNV = { value: CH.nv[lod] };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VAT_HEAD + BODY_V)
      .replace('#include <beginnormal_vertex>', VAT_POS + `vec3 objectNormal = normalize(mix(mix(decN(qb0.w), decN(qb1.w), aAnimB.z), mix(decN(qa0.w), decN(qa1.w), aAnimA.z), aAnimA.w));
vRegion = region; vC0 = aCol0; vC1 = aCol1; vC2 = aCol2; vC3 = aCol3; vRest = position;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vatP;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + BODY_F)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + BODY_COLOR);
  };
  return mat;
}
export function bodyDepthMaterial(lod) {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uVat = { value: CH.tex[lod] }; sh.uniforms.uNV = { value: CH.nv[lod] };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VAT_HEAD)
      .replace('#include <begin_vertex>', VAT_POS + 'vec3 transformed = vatP;');
  };
  return mat;
}
const PROP_HEAD = `
uniform highp sampler2D uProp; uniform float uSlot;
attribute vec4 aAnimA; attribute vec4 aAnimB;
vec3 pX(float frame, vec3 p) {
  float idx = (frame * ${SLOTS.length}.0 + uSlot) * 3.0;
  vec4 r0 = texelFetch(uProp, ivec2(int(mod(idx, 4096.0)), int(floor(idx / 4096.0))), 0);
  vec4 r1 = texelFetch(uProp, ivec2(int(mod(idx + 1.0, 4096.0)), int(floor((idx + 1.0) / 4096.0))), 0);
  vec4 r2 = texelFetch(uProp, ivec2(int(mod(idx + 2.0, 4096.0)), int(floor((idx + 2.0) / 4096.0))), 0);
  vec4 q = vec4(p, 1.0); return vec3(dot(r0, q), dot(r1, q), dot(r2, q));
}
vec3 pXn(float frame, vec3 n) {
  float idx = (frame * ${SLOTS.length}.0 + uSlot) * 3.0;
  vec4 r0 = texelFetch(uProp, ivec2(int(mod(idx, 4096.0)), int(floor(idx / 4096.0))), 0);
  vec4 r1 = texelFetch(uProp, ivec2(int(mod(idx + 1.0, 4096.0)), int(floor((idx + 1.0) / 4096.0))), 0);
  vec4 r2 = texelFetch(uProp, ivec2(int(mod(idx + 2.0, 4096.0)), int(floor((idx + 2.0) / 4096.0))), 0);
  return normalize(vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n)));
}
`;
const PROP_POS = `
vec3 propP = mix(mix(pX(aAnimB.x, position), pX(aAnimB.y, position), aAnimB.z), mix(pX(aAnimA.x, position), pX(aAnimA.y, position), aAnimA.z), aAnimA.w);
`;
export function propMaterial(slot, opts = {}) {
  const mat = new THREE.MeshLambertMaterial(Object.assign({ vertexColors: true }, opts));
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uProp = { value: CH.propTex }; sh.uniforms.uSlot = { value: slot };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + PROP_HEAD)
      .replace('#include <beginnormal_vertex>', PROP_POS + 'vec3 objectNormal = pXn(aAnimA.x, normal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = propP;');
  };
  return mat;
}
export function propDepthMaterial(slot) {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uProp = { value: CH.propTex }; sh.uniforms.uSlot = { value: slot };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + PROP_HEAD)
      .replace('#include <begin_vertex>', PROP_POS + 'vec3 transformed = propP;');
  };
  return mat;
}

// frame lookup for a clip at time t -> [f0, f1, frac]
export function clipFrames(name, t, out, o) {
  const c = CLIP[name];
  let f;
  if (c.loop) { f = ((t * c.fps) % c.nf + c.nf) % c.nf; const f0 = Math.floor(f); out[o] = c.start + f0; out[o + 1] = c.start + (f0 + 1) % c.nf; out[o + 2] = f - f0; }
  else { f = Math.min(c.nf - 1, Math.max(0, (t / c.dur) * (c.nf - 1))); const f0 = Math.floor(f); out[o] = c.start + f0; out[o + 1] = c.start + Math.min(c.nf - 1, f0 + 1); out[o + 2] = f - f0; }
}
export { Pose };
