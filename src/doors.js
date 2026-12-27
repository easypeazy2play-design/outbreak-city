// Doors between the rooms of a building. The living open them, pull them shut behind them and put their weight against them;
// the infected can't work a handle, so they beat on a shut one until it gives. A shut door also hides whoever is behind it.
import { W } from './state.js';
import { sfx } from './audio.js';
import { hf } from './persons.js';

const HP = { h: 34, w: 46, c: 300 }; // a panelled door at home, a swing door with a push plate, a barred cell
const LOOK = { h: [[0.86, 0.68, 0.48], [0.95, 0.92, 0.84], [0.7, 0.5, 0.34], [0.8, 0.84, 0.76]], w: [[0.86, 0.66, 0.46], [0.66, 0.78, 0.78], [0.9, 0.86, 0.76], [0.6, 0.7, 0.6]], c: [[0.3, 0.3, 0.3]] };
const OPEN = { house: 0.5, apartment: 0.4, office: 0.3, hospital: 0.45, clinic: 0.35, shop: 0.3, restaurant: 0.35, station: 0.3, church: 0.2, warehouse: 0.35 };
export function makeDoors(b, use, gaps, F, rooms) {
  const cells = rooms.filter((r) => r.name === 'cell'), t = LOOK[use === 'house' || use === 'apartment' ? 'h' : 'w'], tint = t[Math.floor(hf(b.id, 31) * t.length)];
  return gaps.map(([u, v, H, w], k) => {
    const [x, z] = F.toW(u, v), [x1] = F.toW(u + (H ? 1 : 0), v + (H ? 0 : 1)), wx = Math.abs(x1 - x) > 0.5; if (w !== 1.5) return null;
    const cell = cells.some((r) => u > r.u0 && u < r.u1 && (Math.abs(v - r.v0) < 0.1 || Math.abs(v - r.v1) < 0.1)), kind = cell ? 'c' : use === 'house' || use === 'apartment' ? 'h' : 'w';
    const keep = !cell && (b.strong || hf(b.id * 31 + k, 32) < (OPEN[use] ?? 0.4));
    return { x, z, H: wx, kind, tint: cell ? LOOK.c[0] : tint, hinge: hf(b.id * 31 + k, 33) < 0.5 ? 1 : -1, side: hf(b.id * 31 + k, 34) < 0.5 ? 1 : -1, keep, want: keep ? 1 : 0, a: keep ? 1 : 0, hp: HP[kind], hold: -9, bang: -9, by: 0, tm: -9, broke: 0, shake: 0 };
  }).filter(Boolean);
}
export const shut = (D) => !D.broke && D.a < 0.4;
const along = (D, x, z) => (D.H ? x - D.x : z - D.z), off = (D, x, z) => (D.H ? z - D.z : x - D.x);
// a shut door stands between two points that are close together
export function doorBetween(L, ax, az, bx, bz) {
  if (!L.doors) return null;
  for (const D of L.doors) { if (!shut(D)) continue; const p = off(D, ax, az), q = off(D, bx, bz); if (p * q > 0) continue; const t = p === q ? 0 : p / (p - q); if (Math.abs(along(D, ax, az) + (along(D, bx, bz) - along(D, ax, az)) * t) < 0.85) return D; }
  return null;
}
export const spot = (D, s, o = 0) => [D.x + (D.H ? o : s * 0.5), D.z + (D.H ? s * 0.5 : o)];
export const sideOf = (D, x, z) => (off(D, x, z) >= 0 ? 1 : -1);
// somebody living moved from (ox, oz): the door in front of them opens
export function opens(b, sc, c, ox, oz) {
  const L = b.lay; if (!L.doors) return;
  for (const D of L.doors) {
    if (D.broke || c.hd === D) continue; const q = off(D, c.x, c.z); if (Math.abs(q) > 0.95 || Math.abs(along(D, c.x, c.z)) > 0.8) continue; const p = off(D, ox, oz);
    if (Math.abs(q) < Math.abs(p) - 1e-4 || p * q <= 0 || Math.abs(q) < 0.3) {
      D.tm = W.t; if (D.want < 1) { D.want = 1; D.side = p >= 0 ? -1 : 1; D.hold = -9; D.slam = !!c.scared; if (sc.vis) sfx('doorOpen', D.x, D.z, c.scared ? 0.5 : 0.16); }
    }
  }
}
// an infected moved from (ox, oz): a shut door stops it, and it goes at the door. Returns the door it is beating on
export function beats(b, sc, z, ox, oz, dt) {
  const L = b.lay; if (!L.doors) return null;
  for (const D of L.doors) {
    if (!shut(D)) continue; const q = off(D, z.x, z.z), p = off(D, ox, oz); if (Math.abs(q) > 0.4 && p * q > 0) continue; { const t = p * q < 0 ? p / (p - q) : 1, a0 = along(D, ox, oz); if (Math.abs(a0 + (along(D, z.x, z.z) - a0) * t) > 0.85) continue; } if (p * q > 0 && Math.abs(q) > Math.abs(p) - 1e-4) continue;
    const s = p >= 0 ? 1 : -1, at = Math.min(Math.max(Math.abs(p), 0.4), 0.6); if (D.H) z.z = D.z + s * at; else z.x = D.x + s * at; z.h = D.H ? (s > 0 ? Math.PI : 0) : s > 0 ? -Math.PI / 2 : Math.PI / 2;
    const held = W.t - D.hold < 0.8; D.hp -= dt * (z.fast ? 15 : 10) * (held ? 0.32 : 1); D.bang = W.t; D.shake = 1; D.from = s; if (sc.vis && Math.random() < dt * 1.5) sfx('doorHit', D.x, D.z, 0.5);
    if (D.hp <= 0) { D.broke = W.t || 0.01; D.side = -s; D.a = 0; if (sc.vis) { sfx('crash', D.x, D.z, 0.5); sfx('wood', D.x, D.z, 0.9); }; for (const c of sc.civ) if (Math.hypot(c.x - D.x, c.z - D.z) < 1.1 && sideOf(D, c.x, c.z) !== s && !c.pin) { c.stun = 0.7; c.clip = 'stagger'; c.plan = null; c.hd = null; } }
    return D;
  }
  return null;
}
// swinging to and fro, once per step of the building
export function updateDoors(b, sc, dt) {
  const L = b.lay; if (!L.doors) return; const trouble = sc.zom.length > 0;
  for (const D of L.doors) {
    if (D.shake > 0) D.shake = Math.max(0, D.shake - dt * 2.5); if (D.broke) { D.a = Math.min(1, D.a + dt * 2.2); continue; }
    if (D.want > 0 && (!D.keep || trouble && D.slam) && W.t - D.tm > (trouble ? 0.35 : 1.1)) { let busy = false; for (const l of [sc.civ, sc.zom, sc.dead]) for (const a of l) if (Math.abs(off(D, a.x, a.z)) < (a.dead ? 0.9 : 0.75) && Math.abs(along(D, a.x, a.z)) < 0.8) { busy = true; break; } if (!busy) { D.want = 0; if (sc.vis) sfx('doorClose', D.x, D.z, trouble ? 0.6 : 0.14); } }
    if (D.a !== D.want) { const v = dt * (D.want ? 5 : trouble ? 6 : 2.4); D.a = D.want > D.a ? Math.min(D.want, D.a + v) : Math.max(D.want, D.a - v); }
  }
}
// draws them: put(type, x, y, z, yaw, roll, pitch, tint)
export function drawDoors(b, put, h = 0.05) {
  const L = b.lay; if (!L.doors) return;
  for (const D of L.doors) {
    const base = D.H ? 0 : Math.PI / 2, K = D.kind; put(K === 'h' ? 'dframeh' : K === 'c' ? 'dframec' : 'dframe', D.x, h, D.z, base, 0, 0, null);
    const e = D.a * D.a * (3 - 2 * D.a), jolt = D.shake > 0 && shut(D) ? Math.sin(W.t * 38) * 0.035 * D.shake : 0, leaf = K === 'h' ? 'dleafh' : K === 'c' ? 'dleafc' : 'dleaf', r = K === 'w' ? 0.655 : 0.47;
    for (const s of K === 'w' ? [-1, 1] : [D.hinge]) {
      // the leaf runs from its hinge towards the middle: +x in its own space
      const hx = D.x + (D.H ? s * r : 0), hz = D.z + (D.H ? 0 : s * r);
      const cl = D.H ? (s > 0 ? Math.PI : 0) : s * Math.PI / 2, sw = (D.H ? s : -s) * D.side;
      if (D.broke) { // off its hinges and flat on the floor of the room it was keeping them out of
        const out = D.side * (0.1 + 0.25 * e), px = D.x + (D.H ? s * r : out), pz = D.z + (D.H ? out : s * r); // it tips over about its foot
        put(leaf, px, h + 0.05 * e, pz, cl + s * D.side * 0.12 * e, 0, (D.H ? -s : s) * D.side * e * 1.53, D.tint); continue;
      }
      put(leaf, hx, h, hz, cl + sw * (e * 1.48 + jolt), 0, 0, D.tint);
    }
  }
}
