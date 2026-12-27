// Shared helpers: seeded RNG for city generation, math, spatial hash.
let seed = 1;
export function setSeed(s) { seed = (s >>> 0) || 1; }
export function srand() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
export const SR = (a, b) => a + (b - a) * srand();
export const SRI = (a, b) => Math.floor(SR(a, b + 1));
export const spick = (a) => a[Math.floor(srand() * a.length)];

export const rnd = Math.random;
// seeded replacement for Math.random (sfc32): the same seed gives the same city, people and rolls
const nativeRandom = Math.random;
export function seedRandom(s) {
  let a = 0x9e3779b9 ^ s, b = 0x243f6a88 + s * 7, c = 0xb7e15162 ^ (s * 13), d = s * 31 + 1;
  const f = () => { a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0; let t = (a + b) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); d = (d + 1) | 0; t = (t + d) | 0; c = (c + t) | 0; return (t >>> 0) / 4294967296; };
  for (let k = 0; k < 15; k++) f();
  Math.random = f;
}
export const freshDice = () => (nativeRandom() * 4294967296) >>> 0;
export const R = (a, b) => a + (b - a) * Math.random();
export const RI = (a, b) => Math.floor(R(a, b + 1));
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export function angDiff(a, b) {
  let d = b - a;
  if (!(Math.abs(d) < 1e4)) return 0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}
export const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);

// Uniform-grid spatial hash over [0,size)^2 for integer ids.
export class Grid {
  constructor(size, cell, cap) {
    this.cell = cell;
    this.n = Math.ceil(size / cell) + 1;
    this.head = new Int32Array(this.n * this.n).fill(-1);
    this.next = new Int32Array(cap);
  }
  clear() { this.head.fill(-1); }
  key(x, z) {
    let cx = (x / this.cell) | 0, cz = (z / this.cell) | 0;
    if (cx < 0) cx = 0; else if (cx >= this.n) cx = this.n - 1;
    if (cz < 0) cz = 0; else if (cz >= this.n) cz = this.n - 1;
    return cz * this.n + cx;
  }
  add(i, x, z) {
    if (i >= this.next.length) { const m = new Int32Array(Math.max(i + 1, this.next.length * 2)); m.set(this.next); this.next = m; } // never let it overflow: a lost link means a search that goes round for ever
    const k = this.key(x, z); this.next[i] = this.head[k]; this.head[k] = i;
  }
  // Calls fn(id) for ids in cells overlapping the square of radius r. fn may return true to stop.
  query(x, z, r, fn) {
    const c = this.cell, n = this.n;
    let x0 = ((x - r) / c) | 0, x1 = ((x + r) / c) | 0, z0 = ((z - r) / c) | 0, z1 = ((z + r) / c) | 0;
    if (x0 < 0) x0 = 0; if (z0 < 0) z0 = 0; if (x1 >= n) x1 = n - 1; if (z1 >= n) z1 = n - 1;
    if (x - r < 0 && x0 > 0) x0 = 0;
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        for (let i = this.head[cz * n + cx]; i >= 0; i = this.next[i]) { if (fn(i)) return; }
      }
    }
  }
}

export function fmtClock(sec) {
  sec = ((sec % 86400) + 86400) % 86400;
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}
