// Getting around vehicles on foot. A person looks along the way they want to go; if a stopped, parked or wrecked
// vehicle is in it they pick a corner to walk round, and stick with it until they're past. For moving ones, the
// vehicle tells the people in front of it (`clearWay`): someone about to step out waits, someone in its way gets out of it.
const CELL = 16, PAD = 0.42, OUT = 0.3;
let SUNK, OX, OZ, ON, WHO, YT, YX, YZ; // a corner being walked to, round which vehicle; waiting for / dodging a moving one
export function initAround(n) { OX = new Float32Array(n); OZ = new Float32Array(n); ON = new Uint8Array(n); SUNK = new Uint8Array(n); WHO = new Int32Array(n).fill(-1); YT = new Float32Array(n); YX = new Float32Array(n); YZ = new Float32Array(n); }
export function forget(i) { if (ON) { ON[i] = 0; WHO[i] = -1; YT[i] = 0; SUNK[i] = 0; } }
// the spot they're walking to is underneath a vehicle: near enough will have to do
export const covered = (i) => SUNK[i] === 1;
export const heading = { x: 0, z: 0, k: 1 };

const near = [], corner = [[0, 0], [0, 0], [0, 0], [0, 0]];
// does the line from (f0, r0) to (f1, r1), in the vehicle's own directions, cross a box this big? Returns where along it, or 2
function crosses(f0, r0, f1, r1, hf, hr) {
  let a = 0, b = 1; const df = f1 - f0, dr = r1 - r0;
  if (Math.abs(df) < 1e-6) { if (f0 <= -hf || f0 >= hf) return 2; } else { let p = (-hf - f0) / df, q = (hf - f0) / df; if (p > q) { const t = p; p = q; q = t; } if (p > a) a = p; if (q < b) b = q; if (a >= b) return 2; }
  if (Math.abs(dr) < 1e-6) { if (r0 <= -hr || r0 >= hr) return 2; } else { let p = (-hr - r0) / dr, q = (hr - r0) / dr; if (p > q) { const t = p; p = q; q = t; } if (p > a) a = p; if (q < b) b = q; if (a >= b) return 2; }
  return a;
}
function gather(solid, x, z) {
  const cx = (x / CELL) | 0, cz = (z / CELL) | 0, c = solid.get(cx * 4096 + cz); if (c) for (const v of c) if (!near.includes(v)) near.push(v);
}
const blockedBy = (v, x0, z0, x1, z1, pad) => { const s = Math.sin(v.yaw), c = Math.cos(v.yaw), ax = x0 - v.x, az = z0 - v.z, bx = x1 - v.x, bz = z1 - v.z; return crosses(ax * s + az * c, ax * c - az * s, bx * s + bz * c, bx * c - bz * s, v.L / 2 + pad, v.W / 2 + pad); };

// which way to walk this moment to get from (x, z) to (tx, tz), d apart. Answer in `heading` (k: 0 = stand still). look: time to look again
export function wayRound(i, x, z, tx, tz, d, solid, wall, now, look) {
  heading.k = 1;
  if (YT[i] > now) { if (YX[i] === 0 && YZ[i] === 0) { heading.k = 0; heading.x = tx; heading.z = tz; } else { heading.x = x + YX[i] * 4; heading.z = z + YZ[i] * 4; heading.k = 1.3; } return true; }
  if (ON[i]) { const l = (OX[i] - x) ** 2 + (OZ[i] - z) ** 2; if (l < 0.1) look = true; }
  if (!look) { if (!ON[i]) return false; heading.x = OX[i]; heading.z = OZ[i]; return true; }
  ON[i] = 0; SUNK[i] = 0; const L = Math.min(d, 9), ux = (tx - x) / d, uz = (tz - z) / d, ex = x + ux * L, ez = z + uz * L;
  near.length = 0; gather(solid, x, z); gather(solid, ex, ez); if (!near.length) { WHO[i] = -1; return false; }
  if (L > 5) gather(solid, x + ux * L * 0.5, z + uz * L * 0.5);
  let hit = null, ht = 2;
  for (const v of near) {
    const t = blockedBy(v, x, z, ex, ez, PAD - 0.08); if (t >= ht) continue;
    if (blockedBy(v, tx, tz, tx, tz + 1e-3, PAD + 0.1) < 2) { SUNK[i] = 1; continue; } // it's where they're heading
    ht = t; hit = v;
  }
  if (!hit) { WHO[i] = -1; return false; }
  // the four corners: walk to one we can see, then on (round another corner if need be)
  const v = hit, s = Math.sin(v.yaw), c = Math.cos(v.yaw), hf = v.L / 2 + PAD + OUT, hr = v.W / 2 + PAD + OUT, bf = v.L / 2 + PAD * 0.6, br = v.W / 2 + PAD * 0.6;
  const f0 = (x - v.x) * s + (z - v.z) * c, r0 = (x - v.x) * c - (z - v.z) * s, f1 = (tx - v.x) * s + (tz - v.z) * c, r1 = (tx - v.x) * c - (tz - v.z) * s;
  let best = -1, bc = 1e9; const inside = Math.abs(f0) < bf && Math.abs(r0) < br;
  corner[0][0] = hf; corner[0][1] = hr; corner[1][0] = hf; corner[1][1] = -hr; corner[2][0] = -hf; corner[2][1] = -hr; corner[3][0] = -hf; corner[3][1] = hr;
  for (let q = 0; q < 4; q++) {
    const [cf, cr] = corner[q], l = Math.hypot(cf - f0, cr - r0); if (l < 0.3 || !inside && crosses(f0, r0, cf, cr, bf, br) < 2) continue;
    let on = 1e9; if (crosses(cf, cr, f1, r1, bf, br) >= 2) on = Math.hypot(f1 - cf, r1 - cr); else for (const w of [(q + 1) & 3, (q + 3) & 3]) { const [wf, wr] = corner[w]; on = Math.min(on, Math.hypot(wf - cf, wr - cr) + Math.hypot(f1 - wf, r1 - wr) + (crosses(wf, wr, f1, r1, bf, br) < 2 ? 3 : 0)); }
    let cost = l + on; if (WHO[i] === v.id * 4 + q) cost -= 1.5; // no dithering
    const px = v.x + cf * s + cr * c, pz = v.z + cf * c - cr * s; if (wall(px, pz)) cost += 25;
    for (const o of near) if (o !== v) { if (blockedBy(o, px, pz, px, pz + 1e-3, PAD * 0.5) < 2) cost += 12; else if (blockedBy(o, x, z, px, pz, PAD * 0.5) < 2) cost += 5; }
    if (cost < bc) { bc = cost; best = q; }
  }
  if (best < 0) { WHO[i] = -1; return false; }
  const [cf, cr] = corner[best]; OX[i] = v.x + cf * s + cr * c; OZ[i] = v.z + cf * c - cr * s; ON[i] = 1; WHO[i] = v.id * 4 + best;
  heading.x = OX[i]; heading.z = OZ[i]; return true;
}

// a moving vehicle warns the living in front of it. ask(j): is that somebody who would mind?
export function clearWay(v, grid, A, now, ask) {
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = fz, rz = -fx, reach = Math.min(16, v.sp * 1.1 + 1.5), hw = v.W / 2 + 0.35, mid = reach / 2;
  grid.query(v.x + fx * mid, v.z + fz * mid, (reach + v.L) / 2 + 2, (j) => {
    if (!ask(j)) return; const dx = A.x[j] - v.x, dz = A.z[j] - v.z, f = dx * fx + dz * fz - v.L / 2, r = dx * rx + dz * rz; if (f < -v.L - 0.6 || f > reach) return;
    const a = Math.abs(r), side = r >= 0 ? 1 : -1;
    if (a < hw && f > -0.5) { YT[j] = now + 0.3; YX[j] = rx * side; YZ[j] = rz * side; } // in its way: out to the nearer side
    else if (a < hw + 1.5 && (A.vx[j] * rx + A.vz[j] * rz) * side < -0.2) { YT[j] = now + 0.35; YX[j] = YZ[j] = 0; } // about to step out in front of it
  });
}
