// What people do with themselves indoors when nothing is wrong: they sit on the sofa, cook, look for a book,
// lie down, stand at the window, talk to each other. Everything happens at a real piece of furniture.
import { W } from './state.js';
import { R } from './util.js';
import { FT } from './furniture.js';
import { layout, navOf, standNear, cellAt, standSpot, crossesWall, exitField, cellOf, FAR } from './interiors.js';
import { winsOf } from './windows.js';
import { glide } from './indoor.js';

// seats: places along the piece (metres from its middle); y: how high they end up
const SEAT = { sofa: [-0.55, 0, 0.55], armchair: [0], chair: [0], ochair: [0], wchairs: [-0.9, -0.3, 0.3, 0.9], pew: [-1, -0.35, 0.35, 1] };
const LIE = { bed: { at: [-0.38, 0.38], y: 0.5 }, bedS: { at: [0], y: 0.5 }, cot: { at: [0], y: 0.42 }, sbag: { at: [0], y: 0.06 } };
const STAND = { stove: ['cook'], counter: ['cook', 'wash'], island: ['cook'], basin: ['wash'], shelf: ['browse', 'reachup'], bookshelf: ['read', 'browse'], fridge: ['browse', 'drink', 'eat'], dcooler: ['browse'], aisle: ['browse', 'reachup'], rack: ['browse', 'reachup'], washer: ['tidy'], medcab: ['browse'], filing: ['browse'], arcade: ['play'], piano: ['piano'], cooler: ['drink'], display: ['browse'], rail: ['browse'], checkout: ['tidy'], wardrobe: ['coat', 'browse'], dresser: ['tidy'], nstation: ['write'], altar: ['pray'], pool: ['browse'] };
const busy = (c) => c.act && c.act.ph === 'use';

function spot(b, it, k) { // where that seat (or that side of the counter) is
  const cs = Math.cos(it.yaw), sn = Math.sin(it.yaw), at = (xo, zo) => [it.x + xo * cs + zo * sn, it.z - xo * sn + zo * cs];
  if (SEAT[it.t]) { const [x, z] = at(SEAT[it.t][k], 0.02); return { x, z, h: it.yaw, y: 0, kind: 'sit' }; }
  if (LIE[it.t]) { const [x, z] = at(LIE[it.t].at[k], 0); return { x, z, h: it.yaw, y: LIE[it.t].y, kind: 'lie' }; }
  const f = FT[it.t], [x, z] = at(f.w > 1.2 ? (k - 0.5) * 0.9 : 0, f.d / 2 + 0.34); return { x, z, h: it.yaw + Math.PI, y: 0, kind: 'at' };
}
const slots = (it) => (SEAT[it.t] ? SEAT[it.t].length : LIE[it.t] ? LIE[it.t].at.length : STAND[it.t] ? (FT[it.t].w > 1.2 ? 2 : 1) : 0);
const taken = (it, k) => { const c = it.use && it.use[k]; return c && c.act && c.act.it === it && c.act.k === k; };

function furnitureAct(b, c, far) {
  const L = b.lay, N = navOf(b), X = exitField(b), night = W.night > 0.6; let best = null, bs = 1e9;
  for (let n = 0; n < 14; n++) {
    const it = L.items[(Math.random() * L.items.length) | 0]; if (!it || it.st !== 'p' || it.tag === 'bay' || it.claim) continue; const m = slots(it); if (!m) continue;
    const k = (Math.random() * m) | 0; if (taken(it, k)) continue;
    let s = Math.hypot(it.x - c.x, it.z - c.z) * (far ? 0 : 1) + Math.random() * 10; if (LIE[it.t]) s += night ? -4 : 14; if (SEAT[it.t]) s -= 2; if (s >= bs) continue;
    const q = spot(b, it, k), a = q.kind === 'at' ? cellOf(N, q.x, q.z) : standNear(b, q.x, q.z); if (a < 0) continue;
    if (q.kind === 'at') { if (N.g[a] === 1 && crossesWall(L, it.x + (q.x - it.x) * 0.8, it.z + (q.z - it.z) * 0.8, q.x, q.z)) continue; const w = N.g[a] ? standNear(b, q.x, q.z) : a; if (w < 0 || X[w] === FAR) continue; const [ax, az] = cellAt(N, w); if (Math.hypot(ax - q.x, az - q.z) > 0.5) continue; q.x = N.g[a] ? ax : q.x; q.z = N.g[a] ? az : q.z; q.ax = q.x; q.az = q.z; }
    else { if (X[a] === FAR) continue; const [ax, az] = cellAt(N, a); if (Math.hypot(ax - q.x, az - q.z) > 1.7) continue; q.ax = ax; q.az = az; }
    bs = s; best = Object.assign(q, { it, k });
  }
  if (!best) return null; const it = best.it, L2 = STAND[it.t];
  best.clip = best.kind === 'sit' ? (it.t === 'ochair' && deskBy(L, it) ? 'type' : pickW(SITS, c)) : best.kind === 'lie' ? 'sleep' : L2[(Math.random() * L2.length) | 0];
  best.T = best.kind === 'lie' ? R(40, 120) : best.kind === 'sit' ? R(14, 50) : R(6, 18); return best;
}
const deskBy = (L, it) => L.items.some((q) => (q.t === 'desk' || q.t === 'cubicle') && Math.abs(q.x - it.x) < 1.3 && Math.abs(q.z - it.z) < 1.3);
const SITS = [['sit', 3], ['sitread', 1], ['sitphone', 1.4], ['sitlean', 1.2], ['siteat', 0.8]], STANDS = [['idle', 3], ['phone', 1.2], ['armsX', 1.5], ['stretch', 0.5], ['call', 0.6], ['drink', 0.5], ['eat', 0.4], ['sweep', 0.35]];
const TENSE = [['idle', 1.5], ['call', 1], ['cower', 1.2], ['armsX', 1], ['pace', 1.5], ['pray', 0.5], ['sitfloor', 1.5], ['cry', 0.8]];
function pickW(l) { let t = 0; for (const q of l) t += q[1]; let r = Math.random() * t; for (const q of l) { r -= q[1]; if (r <= 0) return q[0]; } return l[0][0]; }

export function pickAct(b, sc, c, far = false) {
  const r = Math.random(), tense = W.phase >= 3 || b.bang > 0;
  if (r < (tense ? 0.35 : 0.62)) { const a = furnitureAct(b, c, far); if (a) return a; }
  if (r < 0.78 && !far) { // someone to talk to
    const o = sc.civ.find((q) => q !== c && !q.act?.it && !q.job && !q.leave && !q.pat && !q.sts && !q.mv && !q.talk && Math.hypot(q.x - c.x, q.z - c.z) < 9 && !crossesWall(b.lay, c.x, c.z, q.x, q.z));
    if (o) { const l = Math.hypot(c.x - o.x, c.z - o.z) || 1, x = o.x + ((c.x - o.x) / l) * 0.95, z = o.z + ((c.z - o.z) / l) * 0.95, q = standNear(b, x, z); if (q >= 0) { const [ax, az] = cellAt(navOf(b), q), T = R(8, 24); if (Math.hypot(ax - o.x, az - o.z) > 0.6) { o.act = { kind: 'talk', x: o.x, z: o.z, ax: o.x, az: o.z, h: Math.atan2(ax - o.x, az - o.z), y: 0, T: T + 4, clip: 'talkB', ph: 'use' }; return { kind: 'talk', x: ax, z: az, ax, az, h: Math.atan2(o.x - ax, o.z - az), y: 0, T, clip: 'talkA' }; } } }
  }
  if (r < 0.86) { // a look out of the window
    const ws = winsOf(b); if (ws.length) { const w = ws[(Math.random() * ws.length) | 0], q = standNear(b, w.x - w.nx * 0.9, w.z - w.nz * 0.9); if (q >= 0) { const [x, z] = cellAt(navOf(b), q); if (Math.hypot(x - w.x, z - w.z) < 1.5) return { kind: 'window', x, z, ax: x, az: z, h: Math.atan2(w.nx, w.nz), y: 0, T: R(6, 16), clip: tense ? 'peek' : Math.random() < 0.25 ? 'wipe' : 'armsX' }; } }
  }
  const [x, z] = standSpot(b); return { kind: 'stand', x, z, ax: x, az: z, h: Math.random() * 6.28, y: 0, T: R(4, 14), clip: pickW(tense ? TENSE : STANDS) };
}
const hold = (c, a) => { c.act = a; if (a.it) { (a.it.use || (a.it.use = {}))[a.k] = c; } };
// straight into it (they were already doing it when we looked)
export function settleIn(b, sc, c) {
  for (let n = 0; n < 4; n++) {
    const a = pickAct(b, sc, c, true); if (!a.it && sc.civ.some((o) => o !== c && Math.hypot(o.x - a.x, o.z - a.z) < 0.7)) continue;
    a.ph = 'use'; hold(c, a); c.x = a.x; c.z = a.z; c.y = a.y; c.h = a.h; c.clip = a.clip; c.path = null; return;
  }
  const [x, z] = standSpot(b); c.x = x; c.z = z; c.y = 0; c.act = null;
}
export function leaveAct(c, now = false) { const a = c.act; if (!a) return; if (a.it && a.it.use && a.it.use[a.k] === c) a.it.use[a.k] = null; c.act = null; c.rest = now ? 0 : R(0.5, 3); }
export function actStep(b, sc, c, dt, go) {
  const a = c.act;
  if (!a) { c.rest = (c.rest ?? 0) - dt; if (c.y > 0.05) { c.y = 0; } if (c.rest > 0) { c.clip = 'idle'; return; } const n = pickAct(b, sc, c); n.ph = 'go'; n.t = 0; hold(c, n); return; }
  if (a.it && a.it.st !== 'p') { if (a.ph === 'use') glide(c, a.ax, a.az, 0, c.h, 0.6, 'walk'); leaveAct(c); return; }
  if (a.ph === 'go') {
    a.t += dt; const l = go(c, a.ax, a.az, a.clip === 'pace' ? 1.5 : 1.15); c.clip = 'walk';
    if (l < 0.12) { a.ph = 'use'; if (a.kind === 'sit' || a.kind === 'lie') glide(c, a.x, a.z, a.y, a.h, a.kind === 'lie' ? 1.3 : 0.9, 'sitdown'); else glide(c, a.x, a.z, 0, a.h, 0.35, 'idle'); }
    else if (a.t > 25 || (c.path && !c.path.length && l > 0.5)) leaveAct(c);
    return;
  }
  a.T -= dt; c.h = a.h; c.clip = a.clip; c.y = a.y;
  if (a.T <= 0) { const w = a.kind === 'sit' || a.kind === 'lie'; leaveAct(c); if (w) { c.rest = 0.2; glide(c, a.ax, a.az, 0, Math.atan2(a.ax - a.x, a.az - a.z), a.kind === 'lie' ? 1.3 : 0.8, 'standup'); } }
}
void busy; void layout;
