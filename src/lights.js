// Where the light falls at night, on a coarse grid: lamps, headlights, sirens, torches and fires leave it here as they are drawn,
// and people, vehicles and things standing in it are lit by it on the next frame. Overlapping lights share their brightness.
import { MAP } from './city.js';
const CELL = 4, NC = Math.ceil(MAP / CELL) + 1;
const side = () => ({ c: new Float32Array(NC * NC * 3), used: [] });
let F = side(), B = side(); // F is being filled, B is last frame's
export const LIT = [0, 0, 0];
export function flipLights() { const t = B; B = F; F = t; for (const k of F.used) F.c[k * 3] = F.c[k * 3 + 1] = F.c[k * 3 + 2] = 0; F.used.length = 0; }
const at = (x, z) => { const i = (x / CELL) | 0, j = (z / CELL) | 0; return i < 0 || j < 0 || i >= NC || j >= NC ? -1 : j * NC + i; };
// how much of a new light's strength is left where others already shine
export function room(x, z) { const k = at(x, z); if (k < 0) return 1; const c = F.c, l = (c[k * 3] + c[k * 3 + 1] + c[k * 3 + 2]) / 3; return 1 / (1 + 4 * l * l + 1.2 * l); }
export function shine(x, z, rad, r, g, b, a) {
  if (a < 0.02) return;
  const i0 = Math.max(0, ((x - rad) / CELL) | 0), i1 = Math.min(NC - 1, ((x + rad) / CELL) | 0), j0 = Math.max(0, ((z - rad) / CELL) | 0), j1 = Math.min(NC - 1, ((z + rad) / CELL) | 0), c = F.c;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const d = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) / rad; if (d >= 1) continue;
    const k = j * NC + i, o = k * 3, f = a * (1 - d); if (c[o] + c[o + 1] + c[o + 2] === 0) F.used.push(k);
    c[o] += r * f; c[o + 1] += g * f; c[o + 2] += b * f;
  }
}
// how much brighter something at x, z looks for the light on it (1 = no light there)
export function litAt(x, z) {
  const k = at(x, z), c = B.c, o = k * 3; if (k < 0 || c[o] + c[o + 1] + c[o + 2] === 0) { LIT[0] = LIT[1] = LIT[2] = 1; return false; }
  for (let q = 0; q < 3; q++) LIT[q] = 1 + 7 * Math.min(0.5, c[o + q]);
  return true;
}
// big painted things take less of it, and less of its colour, or a police car turns pink in its own siren
export function litCar(x, z) { if (!litAt(x, z)) return; const m = (LIT[0] + LIT[1] + LIT[2]) / 3; for (let q = 0; q < 3; q++) LIT[q] = 1 + 0.6 * (m * 0.75 + LIT[q] * 0.25 - 1); }
