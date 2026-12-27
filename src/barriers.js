// Street barriers: police sawhorses, steel crowd fences, concrete jersey barriers.
// Real obstacles: they block people and cars, the infected press on them, climb over the low ones,
// and push them over. A pushed-over barrier stays where it fell.
export const BTYPE = {
  saw: { len: 2.4, thick: 0.55, h: 1.05, hp: 70, climb: 1.2, carry: true, col: [0.95, 0.95, 0.92] },
  fence: { len: 2.5, thick: 0.6, h: 1.15, hp: 120, climb: 1.4, carry: true, col: [0.62, 0.64, 0.66] },
  jersey: { len: 3.0, thick: 0.75, h: 0.95, hp: 520, climb: 1.3, carry: false, col: [0.8, 0.79, 0.76] },
  // what survivors nail together out of whatever is lying about
  scrap_a: { len: 3.1, thick: 0.7, h: 2.4, hp: 2100, climb: 0, carry: false }, scrap_b: { len: 3.1, thick: 0.7, h: 2.4, hp: 1900, climb: 0, carry: false }, scrap_c: { len: 3.1, thick: 0.7, h: 2.2, hp: 2300, climb: 0, carry: false }, gate: { len: 3.1, thick: 0.5, h: 2.4, hp: 1700, climb: 0, carry: false },
  wall: { len: 3.0, thick: 0.9, h: 3.6, hp: 1600, climb: 0, carry: false, col: [0.72, 0.71, 0.68] },
};
export const BARS = [];
let nid = 0;
const CELL = 8, idx = new Map();
let dirty = true;
const key = (cx, cz) => cx * 4096 + cz;

export function resetBarriers() { BARS.length = 0; idx.clear(); dirty = true; nid = 0; }
export function addBarrier(type, x, z, yaw, state = 'up', owner = -1) {
  const T = BTYPE[type];
  const b = {
    id: nid++, type, x, z, yaw, len: T.len, thick: T.thick, h: T.h, hp: T.hp, maxhp: T.hp, state, owner,
    ux: Math.sin(yaw), uz: Math.cos(yaw), nx: Math.cos(yaw), nz: -Math.sin(yaw), // u = along the barrier, n = its facing
    tilt: 0, fall: 1, press: 0, pressT: 0, shake: 0, carrier: -1, sx: x, sz: z,
  };
  BARS.push(b); dirty = true;
  return b;
}
export function setYaw(b, yaw) { b.yaw = yaw; b.ux = Math.sin(yaw); b.uz = Math.cos(yaw); b.nx = Math.cos(yaw); b.nz = -Math.sin(yaw); dirty = true; }
export function markDirty() { dirty = true; }
function rebuild() {
  idx.clear();
  for (const b of BARS) {
    if (b.state !== 'up') continue;
    const r = b.len / 2 + 1;
    for (let cx = Math.floor((b.x - r) / CELL); cx <= Math.floor((b.x + r) / CELL); cx++)
      for (let cz = Math.floor((b.z - r) / CELL); cz <= Math.floor((b.z + r) / CELL); cz++) {
        const k = key(cx, cz); let a = idx.get(k); if (!a) idx.set(k, a = []); a.push(b);
      }
  }
  dirty = false;
}
// standing barriers near a point (cell lookup)
export function barsAt(x, z) {
  if (dirty) rebuild();
  return idx.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || null;
}
export function barsNear(x, z, r, fn) {
  if (dirty) rebuild();
  const seen = new Set();
  for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
    for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      const a = idx.get(key(cx, cz)); if (!a) continue;
      for (const b of a) { if (seen.has(b)) continue; seen.add(b); fn(b); }
    }
}
// local coords of a point: along (-len/2..len/2) and across (signed, + = facing side)
export function local(b, x, z) {
  const dx = x - b.x, dz = z - b.z;
  return [dx * b.ux + dz * b.uz, dx * b.nx + dz * b.nz];
}
export function knockOver(b, side) {
  if (b.state !== 'up') return;
  b.state = 'down'; b.fall = side >= 0 ? 1 : -1; dirty = true;
}
// changes whenever something goes up or comes down (gates opening and shutting don't count)
export function stamp() { let h = 0; for (const b of BARS) if (b.state === 'up' && b.type !== 'gate') h = (h * 31 + b.id + 1) | 0; return h; }
