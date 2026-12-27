// The angled camera and the see-inside view.
// Close in, the camera looks down at an angle and can be turned; pulled right back it swings up to a flat map.
// Buildings open like a doll's house when you point at them or follow someone inside, and any building standing
// between the camera and the person you follow ducks out of the way.
import { C } from './city.js';
import { W, CFG, roofY } from './state.js';
import { RD, U, setCamera, setOpen } from './render.js';
import { clamp } from './util.js';

const HALF = Math.PI / 2, lerp = (a, b, k) => a + (b - a) * k, ease = (k) => k * k * (3 - 2 * k);
export const view = { x0: 0, z0: 0, x1: 1, z1: 1, cx: 0, cz: 0, half: 1 };

export function initCam(cam) { cam.yaw = 0.52; cam.pitch = 0.94; cam.flat = 0; cam.flatTo = 0; cam.yawTo = null; }

// work out where the camera really goes this frame
export function placeCamera(cam, w, h) {
  const far = ease(clamp((cam.h - 250) / 190, 0, 1)), t = (1 - far) * (1 - ease(cam.flat));
  W.tilt = t;
  const north = Math.round(cam.yaw / HALF) * HALF; // the map view lines up with the street grid
  const yaw = lerp(north, cam.yaw, 1 - far), pitch = lerp(HALF - 0.0005, cam.pitch, t);
  cam.vyaw = yaw; cam.vpitch = pitch;
  W.cdx = Math.sin(yaw); W.cdz = Math.cos(yaw);
  W.cap = 12; W.capK = 4; W.capS = 40; // the same at every zoom: a building is as tall from far away as from close up
  U.uCap.value = W.cap; U.uK.value = W.capK; U.uS.value = W.capS;
  setCamera(cam.x, cam.z, cam.h, w, h, yaw, pitch);
}
// the patch of ground on screen, as a box around the four corners
export function footprint(cam) {
  const c = RD.camera, tv = Math.tan((c.fov * Math.PI) / 360), th = tv * c.aspect, e = c.matrixWorld.elements, p = c.position;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const dx = e[0] * a * th + e[4] * b * tv - e[8], dy = e[1] * a * th + e[5] * b * tv - e[9], dz = e[2] * a * th + e[6] * b * tv - e[10];
    const s = Math.min(dy < -0.02 ? -p.y / dy : 1e9, cam.h * 6), x = p.x + dx * s, z = p.z + dz * s;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  const m = 3 + 7 * W.tilt;
  view.x0 = x0 - m; view.x1 = x1 + m; view.z0 = z0 - m; view.z1 = z1 + m;
  view.cx = (x0 + x1) / 2; view.cz = (z0 + z1) / 2; view.half = Math.max(x1 - x0, z1 - z0) / 2;
  return view;
}

// ---------- opening buildings ----------
// first building a line from the camera hits, using the full drawn height so an open one stays picked
function pickBuilding(ray) {
  const o = ray.origin, d = ray.direction; let best = null, bt = 1e9;
  for (const b of C.buildings) {
    if (!b.draw && !b.arena || b.collapsed || b.channel) continue;
    const H = roofY(b.h);
    let t0 = 0, t1 = 1e9;
    for (const [q, v, a, c] of [[o.x, d.x, b.x0, b.x1], [o.y, d.y, 0, H], [o.z, d.z, b.z0, b.z1]]) {
      if (Math.abs(v) < 1e-7) { if (q < a || q > c) { t0 = 1e9; break; } continue; }
      let s = (a - q) / v, u = (c - q) / v; if (s > u) [s, u] = [u, s];
      t0 = Math.max(t0, s); t1 = Math.min(t1, u); if (t0 > t1) break;
    }
    if (t0 <= t1 && t0 < bt) { bt = t0; best = b; }
  }
  return best;
}
const active = new Set();
let hoverB = null, hoverT = 0;
export function resetOpen() { active.clear(); hoverB = null; hoverT = 0; W.openB = []; }
// opts: { ray: line under the mouse or null, follow: {x,z,b} person being followed, h }
export function updateOpen(dt, { ray, follow, h }) {
  const want = new Map();
  if (W.xray !== 'off') {
    const hb = W.xray === 'auto' && ray && h < 300 ? pickBuilding(ray) : null;
    if (hb !== hoverB) { hoverB = hb; hoverT = 0; } else hoverT += dt;
    if (hb && (hoverT > 0.22 || hb.open > 0.05)) want.set(hb, 1);
  }
  if (W.xray === 'all' && h < 420) {
    const L = C.buildings.filter((b) => b.draw && !b.collapsed && !b.channel && b.x1 > view.x0 && b.x0 < view.x1 && b.z1 > view.z0 && b.z0 < view.z1);
    L.sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - view.cx, (a.z0 + a.z1) / 2 - view.cz) - Math.hypot((b.x0 + b.x1) / 2 - view.cx, (b.z0 + b.z1) / 2 - view.cz));
    for (const b of L.slice(0, 36)) want.set(b, 1);
  }
  if (follow && h < 420) {
    if (follow.b) want.set(follow.b, 1);
    if (W.tilt > 0.3) { // anything standing in the way of the person ducks
      const tp = Math.tan(RD.camPitch || 0.94);
      for (const b of C.buildings) {
        if (!b.draw || b.collapsed || b.channel || want.has(b)) continue;
        const reach = (roofY(b.h) - 1) / tp + 2; if (reach <= 0) continue;
        for (let s = 1; s <= reach; s += 1.5) { const x = follow.x + W.cdx * s, z = follow.z + W.cdz * s; if (x > b.x0 - 1.2 && x < b.x1 + 1.2 && z > b.z0 - 1.2 && z < b.z1 + 1.2) { want.set(b, 0.8); break; } }
      }
    }
  }
  { const s = C.special.stadiumB; if (s && s.arena && h < 420 && s.x1 + 30 > view.x0 && s.x0 - 30 < view.x1 && s.z1 + 30 > view.z0 && s.z0 - 30 < view.z1) want.set(s, 1); } // (it has no roof)
  if (W.focusB && W.xray !== 'off') want.set(W.focusB, 1);
  for (const b of want.keys()) active.add(b);
  const list = [];
  for (const b of active) {
    const t = want.get(b) || 0, o = b.open || 0;
    if (b.collapsed) { if (o) setOpen(b, 0); active.delete(b); continue; }
    if (o !== t) { const st = dt * (t > o ? 3.4 : 2.6); setOpen(b, Math.abs(t - o) <= st ? t : o + Math.sign(t - o) * st); }
    if (b.open > 0.02) list.push(b); else if (!t) active.delete(b);
  }
  W.openB = list; // buildings you can see into right now
}
export const seeInside = (b) => (b.open || 0) > 0.3;
