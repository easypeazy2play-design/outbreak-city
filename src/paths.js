// Finding a way on foot when the straight line doesn't work. Somebody who keeps walking and gets nowhere looks at the
// ground around them (walls, barricades, parked cars), and either finds the way round or learns that there isn't one.
// And once a barricade is up across a pavement, people stop trying to walk down it.
import { C, lotAt } from './city.js';
import { W } from './state.js';
import { barsAt, barsNear, stamp } from './barriers.js';

const N = 84, CS = 0.6, half = N * CS / 2;
const wall = new Uint8Array(N * N), dist = new Int32Array(N * N), from = new Int32Array(N * N), B = Array.from({ length: 8 }, () => []);
let ox = 0, oz = 0;
const cx = (x) => Math.floor((x - ox) / CS), cz = (z) => Math.floor((z - oz) / CS), px = (c) => ox + (c % N + 0.5) * CS, pz = (c) => oz + (((c / N) | 0) + 0.5) * CS;
const inside = (a, b) => a >= 0 && b >= 0 && a < N && b < N;
function box(x0, z0, x1, z1) { for (let b = Math.max(0, Math.ceil((z0 - oz) / CS - 0.5)); b < N && oz + (b + 0.5) * CS < z1; b++) for (let a = Math.max(0, Math.ceil((x0 - ox) / CS - 0.5)); a < N && ox + (a + 0.5) * CS < x1; a++) wall[b * N + a] = 1; }
function turned(x, z, ux, uz, hl, ht) { // a box lying along (ux, uz)
  const r = Math.hypot(hl, ht); for (let b = Math.max(0, cz(z - r)); b <= Math.min(N - 1, cz(z + r)); b++) for (let a = Math.max(0, cx(x - r)); a <= Math.min(N - 1, cx(x + r)); a++) { const dx = ox + (a + 0.5) * CS - x, dz = oz + (b + 0.5) * CS - z; if (Math.abs(dx * ux + dz * uz) < hl && Math.abs(dx * uz - dz * ux) < ht) wall[b * N + a] = 1; }
}
// what is in the way round here, and how far everything is from (x, z). held: somebody the checkpoints would turn back
export function survey(x, z, tx, tz, solid, map, held = true) {
  const d = Math.hypot(tx - x, tz - z) || 1, k = Math.min(half - 9, d / 2) / d; ox = Math.round((x + (tx - x) * k - half) / CS) * CS; oz = Math.round((z + (tz - z) * k - half) / CS) * CS; wall.fill(0);
  const lots = new Set(); for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) lots.add(lotAt(ox + a / 4 * N * CS, oz + b / 4 * N * CS));
  for (const l of lots) { const L = C.lots[l]; if (L) for (const b of L.buildings) if (b.solid) box(b.x0 - 0.34, b.z0 - 0.34, b.x1 + 0.34, b.z1 + 0.34); }
  { barsNear(x + (tx - x) * k, z + (tz - z) * k, half, (b) => turned(b.x, b.z, b.ux, b.uz, b.len / 2 + 0.36, b.thick / 2 + 0.5)); if (held) for (const o of W.barriers || []) if (o.peds) box(o.x0 - 0.1, o.z0 - 0.1, o.x1 + 0.1, o.z1 + 0.1); }
  const seen = new Set(); for (let a = (ox / 16 | 0); a <= ((ox + N * CS) / 16 | 0); a++) for (let b = (oz / 16 | 0); b <= ((oz + N * CS) / 16 | 0); b++) { const c = solid.get(a * 4096 + b); if (c) for (const v of c) if (v.firm && !seen.has(v)) { seen.add(v); turned(v.x, v.z, Math.sin(v.yaw), Math.cos(v.yaw), v.L / 2 + 0.36, v.W / 2 + 0.36); } }
  if (ox < 0) box(ox, oz, 0.3, oz + N * CS); if (oz < 0) box(ox, oz, ox + N * CS, 0.3); if (ox + N * CS > map) box(map - 0.3, oz, ox + N * CS, oz + N * CS); if (oz + N * CS > map) box(ox, map - 0.3, ox + N * CS, oz + N * CS);
  dist.fill(1e9); const s = free(x, z, 3); if (s < 0) return false;
  for (const b of B) b.length = 0; dist[s] = 0; from[s] = -1; B[0].push(s); let left = 1;
  for (let D = 0; left > 0; D++) {
    const q = B[D & 7]; for (let k = 0; k < q.length; k++) {
      const c = q[k]; left--; if (dist[c] !== D) continue; const a = c % N, b = (c / N) | 0;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { if (!u && !v || !inside(a + u, b + v)) continue; const e = (b + v) * N + a + u; if (wall[e] || u && v && (wall[b * N + a + u] || wall[(b + v) * N + a])) continue; const nd = D + (u && v ? 7 : 5); if (nd < dist[e]) { dist[e] = nd; from[e] = c; B[nd & 7].push(e); left++; } }
    } q.length = 0;
  }
  return true;
}
function free(x, z, r) { const a = cx(x), b = cz(z); let best = -1, bd = 1e9; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (inside(a + u, b + v) && !wall[(b + v) * N + a + u]) { const d = u * u + v * v; if (d < bd) { bd = d; best = (b + v) * N + a + u; } } return best; }
// steps to a point on the last survey: metres, 1e9 if there's no way, -1 if it's off the edge of it
export function howFar(x, z, r = 2) { const a = cx(x), b = cz(z); if (!inside(a, b)) return -1; let bd = 1e9; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (inside(a + u, b + v)) bd = Math.min(bd, dist[(b + v) * N + a + u]); return bd > 1e8 ? 1e9 : bd * CS / 5; }
const clear = (a, b) => { const x0 = px(a), z0 = pz(a), x1 = px(b), z1 = pz(b), n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.3); for (let k = 1; k < n; k++) { const t = k / n; if (wall[cz(z0 + (z1 - z0) * t) * N + cx(x0 + (x1 - x0) * t)]) return false; } return true; };
// the way there as a few corners to walk to, or null. Off the edge of the survey: the way to wherever on it gets them closest
export function wayTo(x, z) {
  let e = -1, bd = 1e9; const a = cx(x), b = cz(z);
  if (inside(a, b)) { for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (inside(a + u, b + v)) { const c = (b + v) * N + a + u, q = dist[c] + (u * u + v * v) * 4; if (dist[c] < 1e8 && q < bd) { bd = q; e = c; } } }
  else for (let c = 0; c < N * N; c++) if (dist[c] < 1e8) { const u = c % N, v = (c / N) | 0; if (u > 1 && v > 1 && u < N - 2 && v < N - 2) continue; const q = dist[c] * CS / 5 + Math.hypot(px(c) - x, pz(c) - z) * 1.1; if (q < bd) { bd = q; e = c; } }
  if (e < 0 || from[e] < 0) return null; const l = [e]; let c = e; while (from[c] >= 0) { c = from[c]; l.push(c); } l.reverse();
  const out = []; let k = 0; while (k < l.length - 1) { let j = Math.min(l.length - 1, k + 40); while (j > k + 1 && !clear(l[k], l[j])) j--; out.push([px(l[j]), pz(l[j])]); k = j; }
  out.len = dist[e] * CS / 5; return out;
}

// ---------- pavements with something built across them ----------
let shut = [], mark = -1, t = 0, sweep = 0, found = null;
export function resetPaths() { shut = []; mark = -1; t = 0; sweep = 0; found = null; }
const barred = (x, z) => { const l = barsAt(x, z); if (l) for (const b of l) { const dx = x - b.x, dz = z - b.z; if (Math.abs(dx * b.ux + dz * b.uz) < b.len / 2 + 0.35 && Math.abs(dx * b.nx + dz * b.nz) < b.thick / 2 + 0.3) return true; } return false; };
const built = (x, z) => { const L = C.lots[lotAt(x, z)]; if (L) for (const b of L.buildings) if (b.solid && x > b.x0 - 0.3 && x < b.x1 + 0.3 && z > b.z0 - 0.3 && z < b.z1 + 0.3) return true; return false; };
function blocked(a, b) { // a barricade right across the way from one corner to the next, wall to kerb
  const P = C.ped[a], Q = C.ped[b], L = Math.hypot(Q.x - P.x, Q.z - P.z) || 1, ux = (Q.x - P.x) / L, uz = (Q.z - P.z) / L;
  for (let s = 0.3; s < L; s += 0.45) { if (!barsAt(P.x + ux * s, P.z + uz * s) || !barred(P.x + ux * s, P.z + uz * s)) continue; // follow it out to both sides: is there room to step round it?
    let shutSides = 0; for (const q of [-1, 1]) { let gap = false; for (let o = 0.45; o < 6; o += 0.45) { const x = P.x + ux * s + uz * q * o, z = P.z + uz * s - ux * q * o; if (built(x, z)) break; if (!barred(x, z) && !barred(x + ux * 0.45, z + uz * 0.45) && !barred(x - ux * 0.45, z - uz * 0.45)) { gap = true; break; } } if (!gap) shutSides++; } if (shutSides === 2) return true; }
  return false;
}
// a few links at a time after anything goes up or comes down. True when people's idea of the way has changed
export function updatePaths(dt) {
  t -= dt; if (found === null) { if (t > 0) return false; t = 1.5; const h = stamp(); if (h === mark) return false; mark = h; found = new Set(); sweep = 0; }
  const E = C.pedEdges; for (let k = 0; k < 420 && sweep < E.length; k++, sweep++) if (blocked(E[sweep][0], E[sweep][1])) found.add(sweep); if (sweep < E.length) return false;
  let ch = false; const P = C.ped, was = new Set(shut.map((q) => q[2]));
  shut = shut.filter(([a, b, k]) => { if (found.has(k)) return true; if (!P[a].nb.includes(b)) P[a].nb.push(b); if (!P[b].nb.includes(a)) P[b].nb.push(a); ch = true; return false; });
  for (const k of found) if (!was.has(k)) { const [a, b] = E[k]; if (!P[a].nb.includes(b) && !P[b].nb.includes(a)) continue; P[a].nb = P[a].nb.filter((q) => q !== b); P[b].nb = P[b].nb.filter((q) => q !== a); shut.push([a, b, k]); ch = true; }
  found = null; if (ch) W.pedV = (W.pedV || 0) + 1; return ch;
}
