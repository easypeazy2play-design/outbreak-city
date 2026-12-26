// Offline: turns recordings from the CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu; may be used in products, the recordings themselves may not be resold)
// into clips for the game's people. Each source bone's turn away from its T-pose is applied to our rig's T-pose.
// For every clip it looks for the stretch that repeats most cleanly, straightens walks so they head forward,
// and closes the loop. usage: node tools/retarget_cmu.mjs <folder of the BVH conversion> -> src/cmu_data.js
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as THREE from 'three';
import CD from '../src/char_data.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SRC = process.argv[2], ONLY = process.argv[3] ? process.argv[3].split(',') : null;
const MAP = { Hips: 'Hips', Spine: 'LowerBack', Spine1: 'Spine', Spine2: 'Spine1', Neck: 'Neck1', Head: 'Head', LeftShoulder: 'LeftShoulder', LeftArm: 'LeftArm', LeftForeArm: 'LeftForeArm', LeftHand: 'LeftHand',
  RightShoulder: 'RightShoulder', RightArm: 'RightArm', RightForeArm: 'RightForeArm', RightHand: 'RightHand', LeftUpLeg: 'LeftUpLeg', LeftLeg: 'LeftLeg', LeftFoot: 'LeftFoot', LeftToeBase: 'LeftToeBase', RightUpLeg: 'RightUpLeg', RightLeg: 'RightLeg', RightFoot: 'RightFoot', RightToeBase: 'RightToeBase' };
// name: [recording, kind, shortest, longest (s), from, to (s, optional), extra]
//   go = moving along, stay = on the spot, once = plays through from..to
const WANT = {
  // walking and running
  c_walk2: ['137_29', 'go', 0.9, 1.5], c_walk3: ['137_24', 'go', 0.9, 1.6], c_walk4: ['82_11', 'go', 0.9, 1.4], c_walksad: ['91_13', 'go', 1, 1.8], c_walkold: ['137_33', 'go', 1, 2], c_brisk: ['91_17', 'go', 0.8, 1.3],
  c_limp: ['91_24', 'go', 1, 2], c_scaredwalk: ['142_16', 'go', 1, 2.2], c_hurt: ['91_26', 'go', 1, 2], c_run2: ['141_01', 'go', 0.55, 0.9], c_run3: ['143_01', 'go', 0.55, 0.9], c_careful: ['91_18', 'go', 1.2, 2.8], c_sneak2: ['139_29', 'go', 1, 2.4], c_carry2: ['111_36', 'go', 0.9, 1.6],
  c_stairs: ['143_17', 'up', 0.9, 1.8],
  // the infected
  z_walk2: ['104_41', 'go', 1, 2.4], z_walk3: ['120_22', 'go', 1, 2.6], z_drag: ['91_25', 'go', 1, 2.4], z_drunk: ['137_16', 'go', 1.4, 3.4], z_frank: ['104_03', 'go', 1, 2.2], z_sway: ['137_15', 'stay', 2.5, 4.5],
  // standing about
  c_idle2: ['137_28', 'stay', 3, 5], c_idle3: ['139_02', 'stay', 3, 5], c_idle4: ['40_10', 'stay', 3, 5], c_idleold: ['137_32', 'stay', 3, 5], c_idlef: ['137_23', 'stay', 3, 5], c_look2: ['139_03', 'stay', 3, 5.5],
  // sitting
  c_sitdown: ['113_15', 'raw'], c_standup: ['113_15', 'raw'], c_sitdown2: ['143_18', 'raw'], c_standup2: ['143_18', 'raw'], c_sitchin: ['13_04', 'stay', 2.5, 4.5], c_sitlean: ['14_30', 'stay', 2.5, 4.5], c_sithead: ['22_03', 'stay', 2.5, 4.5], c_sitwait: ['114_05', 'stay', 2.5, 4.5], c_sitfloor: ['82_05', 'stay', 2.5, 4.5],
  // things people do
  c_mix: ['79_13', 'stay', 1.2, 3], c_chop: ['79_10', 'stay', 1.2, 3], c_wash: ['79_90', 'stay', 1.5, 3.5], c_sweep: ['13_23', 'stay', 1.5, 3.5], c_wipe: ['13_20', 'stay', 1.2, 3], c_drink: ['79_38', 'stay', 2.5, 5], c_eat: ['79_15', 'stay', 2, 4.5], c_dinner: ['79_12', 'stay', 2, 4.5],
  c_reach: ['13_10', 'stay', 1.8, 4], c_reach2: ['15_07', 'stay', 2, 4.5], c_type: ['79_85', 'stay', 1.5, 3.5], c_piano: ['79_19', 'stay', 1.5, 3.5], c_teeth: ['79_81', 'stay', 1, 2.5], c_comb: ['79_84', 'stay', 1.5, 3.5], c_coat: ['79_23', 'raw'], c_smoke: ['80_28', 'stay', 3, 5.5],
  c_talkA: ['18_08', 'stay', 3, 6], c_talkB: ['19_08', 'stay', 3, 6], c_argueA: ['18_10', 'stay', 2.5, 5], c_argueB: ['19_10', 'stay', 2.5, 5], c_cry: ['79_72', 'stay', 2, 4.5], c_cry2: ['80_45', 'stay', 2, 4.5], c_laugh: ['79_70', 'stay', 1.5, 4], c_scared: ['79_73', 'stay', 1.5, 4], c_stretch: ['111_32', 'raw'], c_call2: ['79_36', 'stay', 2.5, 5], c_cold: ['79_68', 'stay', 2, 4], c_comfort: ['23_03', 'stay', 2.5, 5],
  c_traffic: ['13_26', 'stay', 2.5, 5], c_torch: ['77_05', 'stay', 2.5, 5], c_duck: ['139_09', 'raw'], c_push2: ['81_06', 'go', 1, 2.5], c_drag2: ['81_08', 'back', 1, 2.5],
  // going down and getting up
  c_fall2: ['90_16', 'raw'], c_fall3: ['90_18', 'raw'], c_getup2: ['140_01', 'raw'], c_getup3: ['140_08', 'raw'],
};
// trims for the ones that play through (seconds in the recording), filled in after watching them
const TRIM = JSON.parse(fs.existsSync(path.join(ROOT, 'tools/cmu_trims.json')) ? fs.readFileSync(path.join(ROOT, 'tools/cmu_trims.json')) : '{}');

const D = Math.PI / 180, Q = THREE.Quaternion, V = THREE.Vector3, UNIT = 0.0564;
function readBVH(file) {
  const tx = fs.readFileSync(file, 'utf8'), k = tx.indexOf('MOTION'), tok = tx.slice(0, k).split(/\s+/).filter(Boolean), J = []; const st = []; let cur = null, end = false;
  for (let i = 0; i < tok.length; i++) {
    const t = tok[i];
    if (t === 'ROOT' || t === 'JOINT') { cur = { name: tok[++i], p: st.length ? st[st.length - 1] : -1, off: null, ch: [] }; J.push(cur); }
    else if (t === 'End') { end = true; i++; } else if (t === '{') { if (!end) st.push(J.indexOf(cur)); else st.push(-9); } else if (t === '}') { if (st.pop() === -9) end = false; }
    else if (t === 'OFFSET') { if (!end) cur.off = [+tok[i + 1], +tok[i + 2], +tok[i + 3]]; i += 3; } else if (t === 'CHANNELS') { const n = +tok[++i]; cur.ch = tok.slice(i + 1, i + 1 + n); i += n; }
  }
  const lines = tx.slice(k).split('\n').slice(3).filter((l) => l.trim().length > 4), fr = lines.map((l) => l.trim().split(/\s+/).map(Number)); return { J, fr, dt: 1 / 120 };
}
const NB = CD.bones.length, rootM = new THREE.Matrix4().fromArray(CD.rootMatrix), rootQ = new Q(), rootS = new V(); rootM.decompose(new V(), rootQ, rootS);
const tW = [], restT = CD.rest.map((r) => new V().fromArray(r.t)); for (let i = 0; i < NB; i++) { const q = new Q().fromArray(CD.rest[i].q), p = CD.parent[i]; tW[i] = (p < 0 ? rootQ.clone() : tW[p].clone()).multiply(q); }
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1);
function pose(B, f) { // world turns of every source joint, and where the hips are
  const v = B.fr[f], W = []; let c = 0, hip = null;
  B.J.forEach((j, i) => { const q = new Q(); let pos = null; for (const ch of j.ch) { const a = v[c++]; if (ch[1] === 'p') { pos = pos || [0, 0, 0]; pos['XYZ'.indexOf(ch[0])] = a; } else q.multiply(new Q().setFromAxisAngle(ch[0] === 'X' ? X : ch[0] === 'Y' ? Y : Z, a * D)); } if (pos) hip = new V(...pos).multiplyScalar(UNIT); W[i] = (j.p < 0 ? new Q() : W[j.p].clone()).multiply(q); });
  return { W, hip };
}
function fk(loc, hy) { // our rig's joint positions for these local turns (metres)
  const w = [], p = []; for (let i = 0; i < NB; i++) { const a = CD.parent[i], pq = a < 0 ? rootQ : w[a]; w[i] = pq.clone().multiply(loc[i]); const l = i === 0 ? new V(0, hy, 0) : restT[i]; p[i] = l.clone().multiplyScalar(rootS.x).applyQuaternion(pq); if (a >= 0) p[i].add(p[a]); } return p;
}
const restHipY = CD.rest[0].t[1], toe = CD.bones.indexOf('LeftToeBase'), restToe = fk(CD.rest.map((r) => new Q().fromArray(r.q)), restHipY)[toe].y;
const yawOf = (q) => { const v = new V(0, 0, 1).applyQuaternion(q); return Math.atan2(v.x, v.z); }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const out = {}, info = {};
for (const [name, w] of Object.entries(WANT)) {
  if (ONLY && !ONLY.includes(name)) continue;
  const [rec, kind, lo, hi] = w, file = path.join(SRC, 'data', rec.split('_')[0].padStart(3, '0'), rec + '.bvh'); if (!fs.existsSync(file)) { console.log('no recording', name, rec); continue; }
  const B = readBVH(file), sb = CD.bones.map((b) => B.J.findIndex((j) => j.name === MAP[b])), ref = pose(B, 0), step = 4 /* 30 a second */, F = [];
  for (let f = 1; f < B.fr.length; f += step) {
    const P = pose(B, f), dW = CD.bones.map((_, i) => P.W[sb[i]].clone().multiply(ref.W[sb[i]].clone().invert())); F.push({ d: dW, hip: P.hip });
  }
  const n = F.length, refY = ref.hip.y > 0.5 ? ref.hip.y : 18.2 * UNIT; // a few recordings start with an empty frame
  // features for comparing poses: which way every limb points, seen from the body's own heading
  const feat = F.map((q) => { const y = yawOf(q.d[0]), R = new Q().setFromAxisAngle(Y, -y), o = [q.hip.y * 3]; q.y = y; for (const [b, ax] of [[0, Y], [3, Y], [5, Z], [7, X], [8, X], [11, X], [12, X], [14, Y], [15, Y], [18, Y], [19, Y]]) { const v = ax.clone().applyQuaternion(q.d[b]).applyQuaternion(R); o.push(v.x, v.y, v.z); } return o; });
  const dist = (a, b) => { let s = 0; const p = feat[a], q = feat[b]; for (let k = 0; k < p.length; k++) s += (p[k] - q[k]) ** 2; return s; };
  let a = 0, b = n - 1, speed = 0; const T = TRIM[name];
  if (kind === 'raw' || kind === 'once') { if (T) { a = Math.round(T[0] * 30); b = Math.min(n - 1, Math.round(T[1] * 30)); } }
  else {
    const s0 = T ? Math.round(T[0] * 30) : Math.min(Math.round(n * 0.06), 30), s1 = T ? Math.min(n - 1, Math.round(T[1] * 30)) : n - 1 - Math.min(Math.round(n * 0.06), 30); let best = 1e9;
    // how much goes on, on average: the loop should be the activity, not the pause before it
    const act = []; for (let k = 0; k < n; k++) act[k] = k ? Math.sqrt(dist(k, k - 1)) : 0; const cum = [0]; for (let k = 0; k < n; k++) cum.push(cum[k] + act[k]); const mean = cum[n] / n;
    const move = kind === 'go' || kind === 'up' || kind === 'back', travel = (i, j) => Math.hypot(F[j].hip.x - F[i].hip.x, F[j].hip.z - F[i].hip.z); let vmed = 0; if (move) { const l = []; for (let k = s0; k + 15 < s1; k += 5) l.push(travel(k, k + 15) * 2); l.sort((p, q) => p - q); vmed = l[Math.floor(l.length * 0.7)]; }
    for (let i = s0; i < s1; i++) for (let j = i + Math.round(lo * 30); j <= Math.min(s1, i + Math.round(hi * 30)); j++) {
      if (i + 2 >= n || j + 2 >= n) continue; let s = dist(i, j) + dist(i + 2, j + 2) * 0.8; const len = j - i, m = (cum[j] - cum[i]) / len;
      if (move) { const v = travel(i, j) / (len / 30), dy = Math.abs(wrap(F[j].y - F[i].y)); if (kind === 'up') { const up = (F[j].hip.y - F[i].hip.y); if (up < 0.12) continue; s = s - 0 + dy * 2; s -= up * 0.8; } else { if (v < vmed * 0.75) continue; s += dy * 1.5 + Math.abs(v - vmed) * 0.3; } s *= 1 + 0.12 * (len / 30); }
      else { const need = kind === 'busy' ? 1.25 : 0.8; if (m < mean * need) s += (mean * need - m) * (kind === 'busy' ? 60 : 14); s += Math.abs(wrap(F[j].y - F[i].y)) * 0.8; s *= 1.25 - 0.25 * (len / 30 - lo) / Math.max(0.1, hi - lo); }
      if (s < best) { best = s; a = i; b = j; }
    }
    info[name] = best;
  }
  const len = b - a, move = kind === 'go' || kind === 'up' || kind === 'back'; let yaw;
  if (move) { const dx = F[b].hip.x - F[a].hip.x, dz = F[b].hip.z - F[a].hip.z; yaw = Math.atan2(dx, dz) + (kind === 'back' ? Math.PI : 0); speed = Math.hypot(dx, dz) / (len / 30); } else { let sx = 0, sz = 0; const e = kind === 'raw' ? Math.min(b, a + 10) : b; for (let k = a; k <= e; k++) { sx += Math.sin(F[k].y); sz += Math.cos(F[k].y); } yaw = Math.atan2(sx, sz); }
  const loop = kind !== 'raw' && kind !== 'once', fps = move ? (len < 45 ? 20 : 15) : loop ? 12 : 15, nf = Math.max(2, Math.round((len / 30) * fps)), q16 = new Int16Array(nf * NB * 4), hp = [];
  const drift = wrap(F[b].y - F[a].y), y0 = F[a].hip.y, y1 = F[b].hip.y; let mx = 0, mz = 0; for (let k = a; k <= b; k++) { mx += F[k].hip.x; mz += F[k].hip.z; } mx /= len + 1; mz /= len + 1; if (!loop) { mx = F[a].hip.x; mz = F[a].hip.z; }
  const at = (t, i) => { const f = Math.min(n - 1.001, Math.max(0, t)), k = Math.floor(f), o = F[k].d[i].clone(); return o.slerp(F[Math.min(n - 1, k + 1)].d[i], f - k); }, hipAt = (t) => { const f = Math.min(n - 1.001, Math.max(0, t)), k = Math.floor(f); return F[k].hip.clone().lerp(F[Math.min(n - 1, k + 1)].hip, f - k); };
  const frames = [];
  for (let f = 0; f < nf; f++) {
    const u = loop ? f / nf : f / (nf - 1), t = a + u * len, bl = loop ? Math.max(0, (u - 0.72) / 0.28) : 0, e = bl * bl * (3 - 2 * bl), Ry = new Q().setFromAxisAngle(Y, -yaw - (loop ? drift * u : 0)), dW = []; let h = hipAt(t);
    for (let i = 0; i < NB; i++) { let d = at(t, i); d = Ry.clone().multiply(d).multiply(new Q()); if (e > 0) { const p = at(t - len, i), R2 = new Q().setFromAxisAngle(Y, -yaw - drift * (u - 1)); d.slerp(R2.multiply(p), e); } dW[i] = d.multiply(tW[i]); }
    let hy = h.y - (loop && kind === 'up' ? (y1 - y0) * u : 0), hx = h.x - mx, hz = h.z - mz; if (e > 0) { const p = hipAt(t - len); hy = hy * (1 - e) + (p.y + (kind === 'up' ? -(y1 - y0) * (u - 1) : 0)) * e; hx = hx * (1 - e) + (p.x - mx) * e; hz = hz * (1 - e) + (p.z - mz) * e; }
    const loc = []; for (let i = 0; i < NB; i++) { const p = CD.parent[i], pw = p < 0 ? rootQ : dW[p]; loc[i] = pw.clone().invert().multiply(dW[i]).normalize(); if (loc[i].w < 0) loc[i].set(-loc[i].x, -loc[i].y, -loc[i].z, -loc[i].w); }
    const c = Math.cos(-yaw), s = Math.sin(-yaw); frames.push({ loc, y: restHipY * hy / refY, x: move ? 0 : (hx * c + hz * s), z: move ? 0 : (-hx * s + hz * c) });
  }
  // feet on the floor: nothing goes below where the toes are when standing still
  const lows = frames.map((g) => { const p = fk(g.loc, g.y); let m = 1e9; for (const q of p) m = Math.min(m, q.y); return m; }), srt = lows.slice().sort((p, q) => p - q), lift = restToe - srt[Math.floor(srt.length * 0.12)];
  // on the spot, something is always touching the floor; follow it smoothly rather than trust the recording's floor
  const touch = move ? null : lows.map((_, f) => { let m = 0, t = 0; for (let k = -4; k <= 4; k++) { let i = f + k; if (loop) i = (i + nf) % nf; else i = Math.max(0, Math.min(nf - 1, i)); const w = 5 - Math.abs(k); m += lows[i] * w; t += w; } return restToe * 0.9 - m / t; });
  frames.forEach((g, f) => { const base = touch ? touch[f] : lift, own = restToe * 0.7 - (lows[f] + base), up = base + Math.max(0, own); hp.push(+(g.y + up / rootS.x).toFixed(1), +g.x.toFixed(3), +g.z.toFixed(3)); for (let i = 0; i < NB; i++) { const L = g.loc[i]; q16.set([L.x, L.y, L.z, L.w].map((x) => Math.round(x * 32767)), (f * NB + i) * 4); } });
  out[name] = { fps, nf, v: +speed.toFixed(2), hp, q: Buffer.from(q16.buffer).toString('base64') };
  console.log(name.padEnd(13), rec.padEnd(7), kind.padEnd(5), `${(a / 30).toFixed(1)}-${(b / 30).toFixed(1)} of ${(n / 30).toFixed(1)}s`, nf, 'fr', speed ? speed.toFixed(2) + ' m/s' : '', info[name] ? 'seam ' + info[name].toFixed(3) : '');
}
const dst = process.env.OUT || path.join(ROOT, 'src/cmu_data.js');
fs.writeFileSync(dst, '// Generated by tools/retarget_cmu.mjs from the CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu; created with funding from NSF EIA-0196217)\nexport default ' + JSON.stringify(out) + ';\n');
console.log('wrote', (fs.statSync(dst).size / 1024).toFixed(0), 'KB', Object.values(out).reduce((s, c) => s + c.nf, 0), 'frames');
