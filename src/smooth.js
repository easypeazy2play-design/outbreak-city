// The city thinks about thirty times a second; pictures come faster than that. Between two thoughts everybody is shown on the
// way from where they were to where they are, so walking stays smooth at half the work. The real places go back before the next thought.
import { A, V, MAXA } from './sim.js';
import { W } from './state.js';
const N3 = () => [new Float32Array(MAXA), new Float32Array(MAXA), new Float32Array(MAXA)];
let was, real, shown, mixed = false, n = 0; const moved = [], MAX = 1.8; // further than this in one go: they were put there, not walking
const turn = (d) => (d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d);
const indoors = (f) => { for (const b of W.openB || []) if (b.sc) { for (const c of b.sc.civ) f(c); for (const c of b.sc.zom) f(c); } };
export function forgetPlaces() { mixed = false; n = 0; moved.length = 0; }
// put the real places back (unless something else has moved them since)
export function settle() {
  if (!mixed) return; mixed = false; const F = [A.x, A.z, A.h];
  for (let q = 0; q < 3; q++) { const a = F[q], r = real[q], s = shown[q]; for (let i = 0; i < n; i++) if (a[i] === s[i]) a[i] = r[i]; }
  for (const o of moved) { const m = o._m; if (o.x === m[8]) o.x = m[4]; if (o.z === m[9]) o.z = m[5]; if (o[m[12]] === m[10]) o[m[12]] = m[6]; if (o.y === m[11]) o.y = m[7]; } moved.length = 0;
}
const keep = (o, k) => { const m = o._m || (o._m = new Array(13).fill(0)); m[0] = o.x; m[1] = o.z; m[2] = o[k]; m[3] = o.y || 0; m[12] = k; };
const keepC = (c) => keep(c, 'h');
export function remember() { // just before a thought
  settle(); if (!was) { was = N3(); real = N3(); shown = N3(); }
  was[0].set(A.x); was[1].set(A.z); was[2].set(A.h); n = A.n; for (const v of V) keep(v, 'yaw'); indoors(keepC);
}
const mixO = (o, k) => {
  const m = o._m; if (!m) return; const key = m[12], dx = o.x - m[0], dz = o.z - m[1], dh = o[key] - m[2], dy = (o.y || 0) - m[3];
  if (!dx && !dz && !dh && !dy || Math.abs(dx) > 4 || Math.abs(dz) > 4) return;
  m[4] = o.x; m[5] = o.z; m[6] = o[key]; m[7] = o.y; m[8] = o.x = m[0] + dx * k; m[9] = o.z = m[1] + dz * k; m[10] = o[key] = m[2] + (Math.abs(dh) < 7 ? turn(dh) : 0) * k; if (o.y !== undefined) o.y = m[3] + dy * k; m[11] = o.y; moved.push(o);
};
export function between(k) { // k: 0 where they were, 1 where they are
  if (!was || mixed || !n) return; mixed = true; const X = A.x, Z = A.z, H = A.h, [wx, wz, wh] = was, [rx, rz, rh] = real, [sx, sz, sh] = shown; n = Math.min(n, A.n);
  for (let i = 0; i < n; i++) {
    const x = rx[i] = X[i], z = rz[i] = Z[i], h = rh[i] = H[i], dx = x - wx[i], dz = z - wz[i];
    if (dx > MAX || dx < -MAX || dz > MAX || dz < -MAX) { sx[i] = x; sz[i] = z; sh[i] = h; continue; }
    const dh = h - wh[i]; X[i] = wx[i] + dx * k; Z[i] = wz[i] + dz * k; H[i] = dh < 7 && dh > -7 ? wh[i] + turn(dh) * k : h; sx[i] = X[i]; sz[i] = Z[i]; sh[i] = H[i];
  }
  for (const v of V) if (v.state !== 'gone') mixO(v, k); indoors((c) => mixO(c, k));
}
