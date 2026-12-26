// Bodies take up room. Every step, everyone in the street is kept out of everyone else: standing people are round,
// people on the ground are long. Crowds can squeeze (shoulders give a little), a hard bump knocks someone off balance,
// and anything that throws a person (a car, a blast, a shove) gives them speed that friction then takes away.
const HARD = 0.5, SOFT = 0.74, CELL = 0.8, LIER = 0.46, BUCKETS = 1 << 15;
let HN, KX, KZ, LIFT, WANT, LIE, HOLD, HT, HM, HK, HA, HI, OCC, OCP, SLOT, SLOTV, KN, BT, next, cx, cz, seg; const head = new Int32Array(BUCKETS), up = [], down = [];
export let B = {}; let tick = 0;
export function initBodies(n) {
  const F = () => new Float32Array(n), I = () => new Int32Array(n).fill(-1), U = () => new Uint8Array(n);
  KX = F(); KZ = F(); LIFT = F(); WANT = F(); LIE = U(); HOLD = I(); HT = F(); HM = F(); HK = U(); HA = F(); HI = F(); HN = U(); OCC = U(); OCP = U(); SLOT = I(); SLOTV = I(); KN = I(); BT = F(); next = new Int32Array(n); cx = new Int32Array(n); cz = new Int32Array(n); seg = new Float32Array(n * 4);
  // lift: stepping over a body · lie: how they're lying · hold: who has hold of them, ht how long, hm how it's going (0 lost .. 1 free), hk from behind, ha which side, hi can't be grabbed again until
  B = { kx: KX, kz: KZ, lift: LIFT, lie: LIE, hold: HOLD, ht: HT, hm: HM, hk: HK, ha: HA, hi: HI, help: HN };
}
export function clearBody(i) { KX[i] = KZ[i] = LIFT[i] = 0; LIE[i] = 0; HOLD[i] = -1; HT[i] = 0; HI[i] = 0; SLOT[i] = SLOTV[i] = -1; KN[i] = -9; BT[i] = 0; }
export function shove(i, vx, vz) { KX[i] += vx; KZ[i] += vz; const v = Math.hypot(KX[i], KZ[i]); if (v > 11) { KX[i] *= 11 / v; KZ[i] *= 11 / v; } }

// ---------- lying down ----------
// where the head and the feet are, from the hips, for each way of lying (metres; + is the way they face / their left)
const WAYS = [[0, -0.7, 0, 1.02], [-0.68, -0.05, 0.72, 0.8], [0.08, -0.7, -0.06, 1.0], [0, -0.7, 0, 1.02], [0, 0.68, 0, -1.02]];
export const SEG = [0, 0, 0, 0];
export function lieSeg(x, z, h, way, out = SEG, o = 0) { const w = WAYS[way] || WAYS[0], s = Math.sin(h), c = Math.cos(h); out[o] = x + c * w[0] + s * w[1]; out[o + 1] = z - s * w[0] + c * w[1]; out[o + 2] = x + c * w[2] + s * w[3]; out[o + 3] = z - s * w[2] + c * w[3]; return out; }
// places to kneel round somebody on the ground: how far down from the head, which side; the last two at the head and the feet
const PLACES = [[0.2, 1], [0.2, -1], [0.7, 1], [0.7, -1], [-0.36, 0], [1.32, 0]];
export const REACH = [0.92, 0.74]; // how far apart two people struggling stand: face to face, from behind
export const place = { x: 0, z: 0, h: 0 };
export function placeAt(s, k) { // s: a segment
  const [t, side] = PLACES[k], ax = s[2] - s[0], az = s[3] - s[1], l = Math.hypot(ax, az) || 1, ux = ax / l, uz = az / l;
  place.x = s[0] + ax * t + uz * side * 0.7; place.z = s[1] + az * t - ux * side * 0.7;
  place.h = side ? Math.atan2(-uz * side, ux * side) : t < 0 ? Math.atan2(ux, uz) : Math.atan2(-ux, -uz); return place;
}
export const PLACE_N = PLACES.length;
// zombie z wants a place beside v: keeps the one it has, or takes the nearest free one. false: no room
export function claim(z, v, A, wall) {
  const taken = OCC[v] | OCP[v]; lieSeg(A.x[v], A.z[v], A.h[v], LIE[v]);
  if (SLOTV[z] === v && SLOT[z] >= 0 && !(OCC[v] & (1 << SLOT[z]))) { OCC[v] |= 1 << SLOT[z]; placeAt(SEG, SLOT[z]); return true; }
  let b = -1, bd = 1e9; for (let k = 0; k < PLACE_N; k++) { if (taken & (1 << k)) continue; placeAt(SEG, k); const d = Math.hypot(place.x - A.x[z], place.z - A.z[z]) + (k < 2 ? -0.5 : 0) + (k > 3 ? 0.4 : 0); if (d < bd && !wall(place.x, place.z)) { bd = d; b = k; } }
  if (b < 0) { SLOTV[z] = -1; return false; }
  SLOT[z] = b; SLOTV[z] = v; OCC[v] |= 1 << b; placeAt(SEG, b); return true;
}
export const kneel = (z) => { KN[z] = tick; };
export const kneeling = (z) => tick - KN[z] < 2;

// ---------- every step ----------
// o: { skip(i), flat(i), wall fix(i), bump(i, j, v) }
export function solveBodies(A, dt, now, o) {
  tick++; { const t = OCP; OCP = OCC; OCC = t; OCC.fill(0); }
  const rest = tick & 1; head.fill(-1); up.length = down.length = 0;
  for (let i = 0; i < A.n; i++) {
    const s = A.st[i]; if (s === 0 || o.skip(i)) { if (s && KX && (KX[i] || KZ[i])) KX[i] = KZ[i] = 0; continue; }
    const kx = KX[i], kz = KZ[i];
    if (kx || kz) { // thrown: slide, slow down
      const v = Math.hypot(kx, kz), f = Math.max(0, v - (s === 3 || A.downT[i] > 0 ? 9 : 7) * dt); A.x[i] += kx * dt; A.z[i] += kz * dt; if (f < 0.05) KX[i] = KZ[i] = 0; else { KX[i] = kx * f / v; KZ[i] = kz * f / v; } o.fix(i);
    }
    WANT[i] = 0;
    if (o.flat(i)) { down.push(i); lieSeg(A.x[i], A.z[i], A.h[i], LIE[i], seg, i * 4); continue; }
    if (s === 3) continue;
    if (rest && (Math.abs(A.x[i] - o.cx) > o.view || Math.abs(A.z[i] - o.cz) > o.view)) { LIFT[i] = 0; continue; } // out of sight: every other step will do
    const a = cx[i] = Math.floor(A.x[i] / CELL), b = cz[i] = Math.floor(A.z[i] / CELL), k = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) & (BUCKETS - 1); next[i] = head[k]; head[k] = i; up.push(i);
  }
  for (const i of up) {
    for (let j = next[i]; j >= 0; j = next[j]) if (cx[j] === cx[i] && cz[j] === cz[i]) pair(A, i, j, dt, now, o);
    for (let q = 0; q < 4; q++) { const a = cx[i] + (q === 1 ? 0 : q === 3 ? -1 : 1), b = cz[i] + (q === 0 ? 0 : 1); for (let j = head[(Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) & (BUCKETS - 1)]; j >= 0; j = next[j]) if (cx[j] === a && cz[j] === b) pair(A, i, j, dt, now, o); }
  }
  for (const b of down) {
    const q = b * 4, hx = seg[q], hz = seg[q + 1], fx = seg[q + 2], fz = seg[q + 3], ax = fx - hx, az = fz - hz, l2 = ax * ax + az * az, alive = A.st[b] === 1;
    const x0 = Math.floor((Math.min(hx, fx) - LIER) / CELL), x1 = Math.floor((Math.max(hx, fx) + LIER) / CELL), z0 = Math.floor((Math.min(hz, fz) - LIER) / CELL), z1 = Math.floor((Math.max(hz, fz) + LIER) / CELL);
    for (let a = x0; a <= x1; a++) for (let c = z0; c <= z1; c++) for (let j = head[(Math.imul(a, 73856093) ^ Math.imul(c, 19349663)) & (BUCKETS - 1)]; j >= 0; j = next[j]) {
      if (cx[j] !== a || cz[j] !== c) continue;
      const t = Math.max(0, Math.min(1, ((A.x[j] - hx) * ax + (A.z[j] - hz) * az) / l2)); let dx = A.x[j] - hx - ax * t, dz = A.z[j] - hz - az * t, d = Math.hypot(dx, dz); if (d >= LIER) continue;
      if (d < 1e-3) { dx = az; dz = -ax; d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; d = 0; } else { dx /= d; dz /= d; }
      const m = Math.min(LIER - d, alive ? 0.12 : 1.5 * dt); A.x[j] += dx * m; A.z[j] += dz * m;
      const vn = A.vx[j] * dx + A.vz[j] * dz, l = Math.sqrt(l2);
      if (alive) { if (vn < 0) { A.vx[j] -= dx * vn; A.vz[j] -= dz * vn; const along = (A.vx[j] * ax + A.vz[j] * az) / l, s = Math.abs(along) > 0.05 ? Math.sign(along) : t < 0.5 ? -1 : 1; A.vx[j] += ax / l * s * 9 * dt; A.vz[j] += az / l * s * 9 * dt; } } // round them
      else { WANT[j] = 0.17; if (vn < 0) { A.vx[j] -= dx * vn * 0.12; A.vz[j] -= dz * vn * 0.12; } } // the dead can be stepped over
    }
  }
  for (const i of up) if (LIFT[i] || WANT[i]) { LIFT[i] += (WANT[i] - LIFT[i]) * Math.min(1, dt * 9); if (LIFT[i] < 0.004 && !WANT[i]) LIFT[i] = 0; }
  settle(A, dt, o);
}
const linked = (A, i, j) => (HOLD[i] === j || HOLD[j] === i);
function weight(A, i) { // how easily they're moved
  if (HOLD[i] >= 0 || A.mode[i] === 17) return 0.35; if (kneeling(i)) return 0.12; if (A.shield[i]) return 0.2;
  return A.vx[i] * A.vx[i] + A.vz[i] * A.vz[i] < 0.05 ? 0.6 : 1;
}
function pair(A, i, j, dt, now, o) {
  let dx = A.x[j] - A.x[i], dz = A.z[j] - A.z[i]; const d2 = dx * dx + dz * dz; if (d2 >= SOFT * SOFT || linked(A, i, j)) return;
  let d = Math.sqrt(d2); if (d < 1e-3) { const a = (i * 2.4) % 6.28; dx = Math.sin(a); dz = Math.cos(a); d = 0; } else { dx /= d; dz /= d; }
  const wi = weight(A, i), wj = weight(A, j), w = wi + wj, a = wi / w, b = wj / w;
  if (d < HARD) { const m = Math.min(HARD - d, 0.1); A.x[i] -= dx * m * a; A.z[i] -= dz * m * a; A.x[j] += dx * m * b; A.z[j] += dz * m * b; }
  const vn = (A.vx[i] - A.vx[j]) * dx + (A.vz[i] - A.vz[j]) * dz;
  if (vn > 0) {
    if (d < HARD + 0.1) { const p = vn * 0.85; A.vx[i] -= dx * p * a; A.vz[i] -= dz * p * a; A.vx[j] += dx * p * b; A.vz[j] += dz * p * b; if (vn > 2.3 && now - BT[i] > 0.8 && now - BT[j] > 0.8) { BT[i] = BT[j] = now; o.bump(i, j, dx, dz, vn); } }
    const t = Math.min(vn, 2) * 5 * dt; A.vx[i] -= dz * t * a; A.vz[i] += dx * t * a; A.vx[j] += dz * t * b; A.vz[j] -= dx * t * b; // both give way to the same hand
  }
  const p = (SOFT - d) * 7 * dt; A.vx[i] -= dx * p * a; A.vz[i] -= dz * p * a; A.vx[j] += dx * p * b; A.vz[j] += dz * p * b;
}
// people who have just gone down come to rest beside each other rather than in the same place
function settle(A, dt, o) {
  const G = 1.6; let any = false; for (const i of down) if (A.st[i] === 3 ? A.deadT[i] < 3 : A.fallT[i] < 3) { any = true; break; } if (!any) return;
  head.fill(-1); for (const i of down) { const q = i * 4, mx = (seg[q] + seg[q + 2]) / 2, mz = (seg[q + 1] + seg[q + 3]) / 2; cx[i] = Math.floor(mx / G); cz[i] = Math.floor(mz / G); const k = (Math.imul(cx[i], 73856093) ^ Math.imul(cz[i], 19349663)) & (BUCKETS - 1); next[i] = head[k]; head[k] = i; }
  for (const i of down) {
    if (!(A.st[i] === 3 ? A.deadT[i] < 3 : A.fallT[i] < 3)) continue; const q = i * 4; let px = 0, pz = 0;
    for (let a = cx[i] - 1; a <= cx[i] + 1; a++) for (let c = cz[i] - 1; c <= cz[i] + 1; c++) for (let j = head[(Math.imul(a, 73856093) ^ Math.imul(c, 19349663)) & (BUCKETS - 1)]; j >= 0; j = next[j]) {
      if (j === i || cx[j] !== a || cz[j] !== c) continue; const r = j * 4;
      for (const t of [0.15, 0.5, 0.85]) { const x = seg[q] + (seg[q + 2] - seg[q]) * t, z = seg[q + 1] + (seg[q + 3] - seg[q + 1]) * t, ax = seg[r + 2] - seg[r], az = seg[r + 3] - seg[r + 1], u = Math.max(0, Math.min(1, ((x - seg[r]) * ax + (z - seg[r + 1]) * az) / (ax * ax + az * az))), dx = x - seg[r] - ax * u, dz = z - seg[r + 1] - az * u, d = Math.hypot(dx, dz); if (d < 0.46) { const k = (0.46 - d) / (d || 1); px += d ? dx * k : az * 0.2; pz += d ? dz * k : -ax * 0.2; } }
    }
    const l = Math.hypot(px, pz); if (l > 0.02) { const m = Math.min(l, 0.9 * dt); A.x[i] += px / l * m; A.z[i] += pz / l * m; o.fix(i); }
  }
}
