// People inside a building fortifying it, with the real furniture from the rooms:
// light things are picked up and carried, heavier ones dragged backwards, the heaviest pushed (by two if they can),
// tall pieces jammed against windows, and furniture broken up for boards that get nailed across windows and doors.
import { FT } from './furniture.js';
import { W, addNoise } from './state.js';
import { sfx } from './audio.js';
import { layout, putFurniture } from './interiors.js';
import { winsOf, boardWindow, braceWindow, winGuarded, planFor } from './windows.js';

const SLOT_LAT = [0, -0.95, 0.95];

function loc(F) {
  const [ox, oz] = F.toW(0, 0), [ux, uz] = F.toW(1, 0), [vx, vz] = F.toW(0, 1);
  return { ox, oz, ux: ux - ox, uz: uz - oz, vx: vx - ox, vz: vz - oz };
}
export function setYaw(it, yaw) {
  const f = FT[it.t], c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
  it.yaw = yaw; it.hx = (f.w * c + f.d * s) / 2; it.hz = (f.w * s + f.d * c) / 2;
}
const angTo = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * Math.min(1, k); };
// heavy pieces sit where they're meant to; anything that's already part of a barricade, or stock, stays put
const usable = (it) => it.mov !== false && it.st === 'p' && !it.claim && FT[it.t] && FT[it.t].mass < 9 && FT[it.t].str > 0 && it.tag !== 'sup' && it.tag !== 'ammo' && it.tag !== 'bay';

// furniture goes right up against the door: the centre column first and deepest, then the sides
const COLX = { '-1': -0.88, 0: 0, 1: 0.88 };
function cols(L) {
  if (!L.colD) {
    L.colD = { '-1': -0.45, 0: -0.45, 1: -0.45 };
    const lc = loc(L.F);
    for (const q of L.items) if (q.st === 'bar' && q.door && q.col !== undefined) {
      const v = (q.x - lc.ox) * lc.vx + (q.z - lc.oz) * lc.vz;
      L.colD[q.col] = Math.max(L.colD[q.col], v + FT[q.t].d / 2 + 0.02);
    }
  }
  return L.colD;
}
function doorSlot(b, L, it) {
  const F = L.F, D = cols(L), f = FT[it.t];
  let col = 0, best = 1e9;
  for (const c of ['0', '-1', '1']) { const sc = D[c] + (c === '0' ? 0 : 0.5); if (sc < best) { best = sc; col = c; } }
  const v = D[col] + f.d / 2; D[col] += f.d + 0.02;
  const [x, z] = F.toW(F.du + COLX[col], v);
  return { x, z, yaw: F.yawIn, col };
}
function windowSpot(w, it) {
  const f = FT[it.t];
  return { x: w.x - w.nx * (f.d / 2 + 0.1), z: w.z - w.nz * (f.d / 2 + 0.1), yaw: Math.atan2(-w.nx, -w.nz) };
}
const barStr = (L) => L.items.reduce((s, q) => s + (q.st === 'bar' && q.door ? FT[q.t].str : 0), 0);

// make the room match what's already happened while nobody was watching
export function syncBarricade(b, first = false) {
  const L = layout(b); if (!L) return;
  if (b.dst === 1) {
    if (!L.breached) {
      L.breached = true;
      for (const it of L.items) if (it.st === 'bar' && it.door) {
        it.st = 'top'; it.roll = (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2; it.y = FT[it.t].w * 0.2;
        const [ix, iz] = L.F.toW(L.F.du + (Math.random() - 0.5) * 3, 1.5 + Math.random() * 2); it.x = ix; it.z = iz; it.door = false;
      }
      b.doorPl = 0; L.colD = null;
    }
    return;
  }
  L.breached = false;
  let s = barStr(L), guard = 12;
  while (first && s + 0.12 < b.barr && guard-- > 0) {
    const cand = L.items.filter(usable).sort((a, c) => FT[c.t].str - FT[a.t].str);
    if (!cand.length) break;
    const it = cand[0], sl = doorSlot(b, L, it);
    it.x = sl.x; it.z = sl.z; setYaw(it, sl.yaw); it.st = 'bar'; it.door = true; it.y = 0; it.col = sl.col;
    s += FT[it.t].str;
  }
  // they opened up to let someone in: furniture dragged back out of the way
  guard = 12;
  while (s > b.barr + 0.3 && guard-- > 0) {
    const bars = L.items.filter((q) => q.st === 'bar' && q.door); if (!bars.length) break;
    const it = bars[bars.length - 1];
    aside(L, it);
    s -= FT[it.t].str; L.colD = null;
  }
  // windows braced off-screen get a real piece of furniture behind them
  if (b.win) for (const w of b.win) if (w.brace && !w.brace.item) {
    const it = L.items.filter((q) => usable(q) && FT[q.t].tall)[0] || L.items.filter(usable)[0];
    if (!it) continue;
    const p = windowSpot(w, it); it.x = p.x; it.z = p.z; setYaw(it, p.yaw); it.st = 'bar'; it.bar = w; w.brace.item = it;
  }
}

// somebody inside wants out: everything comes away from the door
export function clearDoor(b) { const L = b.lay; if (!L) return; for (const it of L.items) if (it.st === 'bar' && it.door) aside(L, it); L.colD = null; }
// dragged clear of the doorway (it slides there, it doesn't jump)
function aside(L, it) { it.st = 'p'; it.door = false; const s = it.x === undefined ? 1 : Math.random() < 0.5 ? -1 : 1, [x, z] = L.F.toW(Math.max(0.9, Math.min(L.F.Wd - 0.9, L.F.du + s * 1.9)), 1.2 + Math.random()); (L.slide || (L.slide = [])).push({ it, x, z }); }
export function slideAside(b, dt) { const L = b.lay; if (!L || !L.slide || !L.slide.length) return; for (let k = L.slide.length - 1; k >= 0; k--) { const s = L.slide[k], dx = s.x - s.it.x, dz = s.z - s.it.z, l = Math.hypot(dx, dz), m = dt * 1.3; if (l <= m || s.it.st !== 'p') { if (s.it.st === 'p') { s.it.x = s.x; s.it.z = s.z; } L.slide.splice(k, 1); } else { s.it.x += dx / l * m; s.it.z += dz / l * m; } } }

function pickJob(b, L, sc, c, threat) {
  const ws = winsOf(b);
  const free = (w) => !w.claim || !sc.civ.includes(w.claim) || w.claim === c;
  // 1. a window being smashed or already open
  let best = null, bq = 1e9;
  for (const w of ws) {
    if (!free(w)) continue;
    if (!(w.bang > 0 || w.st === 1 || (threat && W.phase >= 3))) continue;
    if (w.brace || w.planks >= w.maxPl) continue;
    if (!w.plan) w.plan = planFor(b, w);
    if (w.plan === 'leave') continue;
    const q = (w.x - c.x) ** 2 + (w.z - c.z) ** 2 - (w.bang > 0 ? 400 : 0) - (w.st === 1 ? 200 : 0);
    if (q < bq) { bq = q; best = w; }
  }
  if (best && (best.bang > 0 || best.st === 1 || Math.random() < 0.5)) {
    const w = best;
    if (w.plan === 'brace' && !w.planks) {
      const it = L.items.filter((q) => usable(q) && FT[q.t].tall && !q.claim).sort((a, q) => ((a.x - w.x) ** 2 + (a.z - w.z) ** 2) - ((q.x - w.x) ** 2 + (q.z - w.z) ** 2))[0];
      if (it) { w.claim = c; it.claim = c; return { k: 'move', it, win: w, ph: 'to' }; }
      w.plan = 'board';
    }
    w.claim = c;
    return (b.planks || 0) > 0 ? { k: 'board', win: w, ph: 'to', n: 0 } : breakJob(L, c, { k: 'board', win: w, ph: 'to', n: 0 });
  }
  // 2. stack furniture against the door
  if (barStr(L) < Math.min(1, b.barr + 0.5) && threat) {
    const cand = L.items.filter(usable);
    if (cand.length) {
      const [dx, dz] = L.F.toW(L.F.du, 0.5);
      // the strongest thing that's not miles away; the fastest things first if they're already at the door
      const urgent = b.bang > 0;
      cand.sort((a, q) => score(q, dx, dz, urgent) - score(a, dx, dz, urgent));
      const it = cand[0]; it.claim = c;
      return { k: 'move', it, door: true, ph: 'to' };
    }
  }
  // 3. nail boards across the door once there's something stacked behind it
  if (threat && (b.doorPl || 0) < 3 && L.items.some((q) => q.st === 'bar' && q.door) && !sc.civ.some((o) => o !== c && o.job && o.job.k === 'board' && o.job.door)) {
    const j = { k: 'board', door: true, ph: 'to', n: 0 };
    return (b.planks || 0) > 0 ? j : breakJob(L, c, j);
  }
  // 4. hold the door while they hammer on it
  if (b.bang > 0 && L.items.some((q) => q.st === 'bar' && q.door) && !sc.civ.some((o) => o !== c && o.job && o.job.k === 'hold')) return { k: 'hold', ph: 'to' };
  // 5. hold a braced window that's being pushed in
  for (const w of ws) if (w.brace && w.bang > 0 && free(w)) { w.claim = c; return { k: 'holdW', win: w, ph: 'to' }; }
  return null;
}
function score(it, dx, dz, urgent) {
  const f = FT[it.t], d = Math.hypot(it.x - dx, it.z - dz);
  return f.str * 4 - d * 0.08 - (urgent ? f.mass * 0.25 : 0);
}
function breakJob(L, c, after) {
  const it = L.items.filter((q) => usable(q) && FT[q.t].planks && FT[q.t].mass <= 2 && !q.claim)
    .sort((a, q) => ((a.x - c.x) ** 2 + (a.z - c.z) ** 2) - ((q.x - c.x) ** 2 + (q.z - c.z) ** 2))[0];
  if (!it) { if (after.win) { after.win.plan = 'brace'; after.win.claim = null; } return null; }
  it.claim = c;
  return { k: 'break', it, ph: 'to', after };
}
function release(job, c) {
  if (!job) return;
  if (job.it && job.it.claim === c) { job.it.claim = null; if (job.it.st === 'carry') { job.it.st = 'p'; job.it.y = 0; } }
  if (job.win && job.win.claim === c) job.win.claim = null;
}

// one step of a worker's job. go(a, x, z, speed) moves them (and keeps them out of furniture) and returns the distance left.
export function work(b, sc, c, dt, go, threat) {
  const L = layout(b); if (!L) return false;
  b.scT = W.t;
  if (c.job && c.job.k !== 'hold' && c.job.k !== 'holdW' && c.job.it && c.job.it.st === 'gone' && c.job.k !== 'break') { release(c.job, c); c.job = null; }
  if (!c.job) { c.job = pickJob(b, L, sc, c, threat); c.jt = 0; if (!c.job) return false; }
  const j = c.job; j.t = (j.t || 0) + dt;
  if (j.t > 60) { release(j, c); c.job = null; return false; } // give up on anything that's gone wrong
  const done = () => { release(j, c); c.job = null; c.jt = 0; };
  switch (j.k) {
    case 'move': return moveJob(b, L, sc, c, j, dt, go, done);
    case 'break': {
      const it = j.it;
      if (j.ph === 'to') { const l = go(c, it.x + (c.x > it.x ? 1 : -1) * (it.hx + 0.35), it.z, 1.9); c.clip = 'run'; if (l < 0.3 || j.t > 12) { j.ph = 'do'; j.d = 0; c.h = Math.atan2(it.x - c.x, it.z - c.z); } return true; }
      j.d += dt; c.clip = 'stomp'; c.h = Math.atan2(it.x - c.x, it.z - c.z);
      if (Math.floor(j.d / 0.8) !== Math.floor((j.d - dt) / 0.8)) { sfx('wood', it.x, it.z, 0.5); addNoise(it.x, it.z, 25, 1.2, 0); it.yaw += 0.08; it.roll = (it.roll || 0) + 0.12; }
      if (j.d > 2.6) {
        b.planks = (b.planks || 0) + (FT[it.t].planks || 1) * 2;
        it.st = 'gone'; it.claim = null;
        L.items.push({ t: 'splinter', x: it.x, z: it.z, yaw: it.yaw, hx: 0, hz: 0, st: 'p', mov: false });
        const nxt = j.after; c.job = nxt; if (nxt) { nxt.t = 0; if (nxt.win) nxt.win.claim = c; }
      }
      return true;
    }
    case 'board': {
      // stand at the window (or door), hold a board up and nail it
      let sx, sz, hh, wx, wz;
      if (j.door) { const F = L.F; [sx, sz] = F.toW(F.du + 0.2, 0.75); [wx, wz] = F.toW(F.du, 0); hh = Math.atan2(wx - sx, wz - sz); }
      else { const w = j.win; sx = w.x - w.nx * 0.95; sz = w.z - w.nz * 0.95; wx = w.x; wz = w.z; hh = Math.atan2(w.nx, w.nz); }
      if (j.ph === 'to') { const l = go(c, sx, sz, threat ? 2.0 : 1.4); c.clip = threat ? 'run' : 'walk'; if (l < 0.35 || j.t > 14) { j.ph = 'do'; j.d = 0; } return true; }
      c.h = angTo(c.h, hh, dt * 8);
      if ((b.planks || 0) <= 0) { const nb = breakJob(L, c, { k: 'board', door: j.door, win: j.win, ph: 'to', n: 0 }); release(j, c); c.job = nb; if (nb && nb.after.win) nb.after.win.claim = c; return true; }
      const full = j.door ? (b.doorPl || 0) >= 3 : (j.win.planks >= j.win.maxPl || j.win.brace);
      if (full || b.inf > 0) { done(); return true; }
      const row = j.door ? (b.doorPl || 0) : j.win.planks;
      const low = j.door ? row === 0 : (j.win.y + j.win.h * ((row + 0.6) / (j.win.maxPl + 0.2)) < 0.9);
      j.d += dt; c.clip = low ? 'hammerLow' : 'hammer';
      j.prop = { wx, wz, row, door: !!j.door, hh };
      if (Math.floor(j.d / 0.6) !== Math.floor((j.d - dt) / 0.6)) { sfx('woodHit', wx, wz, 0.55); if (Math.random() < 0.5) addNoise(wx, wz, 45, 1.5, 0); }
      if (j.d > 2.4) {
        j.d = 0; b.planks--;
        if (j.door) b.doorPl = (b.doorPl || 0) + 1; else boardWindow(b, j.win, 1);
      }
      return true;
    }
    case 'hold': {
      const F = L.F, bars = L.items.filter((q) => q.st === 'bar' && q.door);
      if (!bars.length || b.bang <= 0) { if ((j.idle = (j.idle || 0) + dt) > 3) done(); }
      else j.idle = 0;
      const lc = loc(F); let deep = 0.6;
      for (const q of bars) { const v = (q.x - lc.ox) * lc.vx + (q.z - lc.oz) * lc.vz; deep = Math.max(deep, v + FT[q.t].d / 2 + 0.55); }
      const [sx, sz] = F.toW(F.du + 0.3, deep), [dx, dz] = F.toW(F.du, 0);
      const l = go(c, sx, sz, 2.2);
      if (l > 0.3) { c.clip = 'run'; return true; }
      c.h = Math.atan2(dx - c.x, dz - c.z); c.clip = b.bang > 0 ? 'brace' : 'idle';
      return true;
    }
    case 'holdW': {
      const w = j.win; if (!w.brace) { done(); return true; }
      const f = FT[(w.brace.item || { t: 'wardrobe' }).t];
      const sx = w.x - w.nx * (f.d + 0.65 + (w.slide || 0) * 0.5), sz = w.z - w.nz * (f.d + 0.65 + (w.slide || 0) * 0.5);
      const l = go(c, sx, sz, 2.2);
      if (l > 0.3) { c.clip = 'run'; return true; }
      c.h = Math.atan2(w.nx, w.nz); c.clip = w.bang > 0 ? 'brace' : 'idle';
      if (w.bang <= 0 && (j.idle = (j.idle || 0) + dt) > 3) done();
      // someone leaning on it buys it time
      if (w.bang > 0) w.bhp = Math.min(w.bmax, w.bhp + dt * 0.8);
      return true;
    }
  }
  return false;
}

function moveJob(b, L, sc, c, j, dt, go, done) {
  const it = j.it, f = FT[it.t];
  // where it's going
  if (!j.dest || j.ph === 'to') {
    if (j.win) j.dest = windowSpot(j.win, it);
    else {
      if (!j.slot) j.slot = doorSlot(b, L, it);
      j.dest = j.slot;
    }
    if (j.win && (j.win.brace || j.win.planks >= j.win.maxPl)) { done(); return true; }
  }
  const dest = j.dest;
  let ex = dest.x - it.x, ez = dest.z - it.z; const dl = Math.hypot(ex, ez) || 1; ex /= dl; ez /= dl;
  const hd = Math.max(f.w, f.d) / 2;
  const m = f.mass;
  if (j.ph === 'to') {
    // walk to the right side of it: beside it to lift, on the door side to drag, behind it to push
    const off = m === 1 ? 0.5 : hd + 0.42, sgn = m === 2 ? 1 : -1;
    const gx = it.x + ex * off * sgn, gz = it.z + ez * off * sgn;
    const l = go(c, gx, gz, b.bang > 0 ? 2.1 : 1.6); c.clip = b.bang > 0 ? 'run' : 'walk';
    if (l < 0.35 || j.t > 15) {
      it.st = 'carry'; j.ph = m === 1 ? 'lift' : 'haul'; j.d = 0; j.lx = c.x; j.lz = c.z; j.stall = 0;
      c.h = Math.atan2(it.x - c.x, it.z - c.z);
      if (m > 1) sfx('drag', it.x, it.z, 0.5);
    }
    return true;
  }
  if (j.ph === 'lift') {
    j.d += dt; c.clip = 'pickup'; c.ct = j.d; it.y = Math.min(1, j.d / 0.85) * 0.32;
    c.h = Math.atan2(it.x - c.x, it.z - c.z);
    if (j.d >= 0.85) { j.ph = 'haul'; j.d = 0; }
    return true;
  }
  if (j.ph === 'haul') {
    // a second pair of hands on the really heavy things
    let helper = null;
    if (m === 3) for (const o of sc.civ) if (o !== c && o.helpOn === it) helper = o;
    const sp = m === 1 ? 1.25 : m === 2 ? 0.7 : helper && helper.pushing ? 0.75 : 0.42;
    const ox = c.x, oz = c.z;
    if (m === 1) {
      go(c, dest.x - ex * 0.55, dest.z - ez * 0.55, sp); c.clip = 'carry';
      it.x = c.x + Math.sin(c.h) * 0.48; it.z = c.z + Math.cos(c.h) * 0.48; it.y = 0.32;
      it.yaw = angTo(it.yaw, c.h, dt * 4);
    } else if (m === 2) {
      // walk backwards, pulling it along behind
      const tx = c.x + ex * sp * dt * 4, tz = c.z + ez * sp * dt * 4;
      go(c, tx, tz, sp); c.clip = 'dragB';
      c.h = Math.atan2(-ex, -ez);
      it.x = c.x - ex * (hd + 0.42); it.z = c.z - ez * (hd + 0.42);
      it.yaw = angTo(it.yaw, dest.yaw, dt * 1.2);
    } else {
      // lean in and shove it across the floor
      const tx = c.x + ex * sp * dt * 4, tz = c.z + ez * sp * dt * 4;
      go(c, tx, tz, sp); c.clip = 'pushF';
      c.h = Math.atan2(ex, ez);
      it.x = c.x + ex * (hd + 0.42); it.z = c.z + ez * (hd + 0.42);
      it.yaw = angTo(it.yaw, dest.yaw, dt * 0.9);
      it.helpPt = [c.x + ez * 0.6, c.z - ex * 0.6, c.h];
      if (helper && Math.hypot(helper.x - it.helpPt[0], helper.z - it.helpPt[1]) < 0.7) { helper.x = it.helpPt[0]; helper.z = it.helpPt[1]; helper.h = c.h; helper.clip = 'pushF'; helper.pushing = true; }
    }
    setYaw(it, it.yaw);
    if (Math.random() < dt * (m > 1 ? 1.2 : 0.2)) sfx('drag', it.x, it.z, 0.35);
    const moved = Math.hypot(c.x - ox, c.z - oz);
    j.stall = moved < sp * dt * 0.25 ? j.stall + dt : 0;
    const left = Math.hypot(dest.x - it.x, dest.z - it.z);
    if (left < (m === 1 ? 0.75 : m === 2 ? hd + 0.7 : 0.9) || j.stall > 2.5 || j.t > 40) { j.ph = 'set'; j.d = 0; j.sx = it.x; j.sz = it.z; j.sy = it.y || 0; j.syaw = it.yaw; for (const o of sc.civ) if (o.helpOn === it) { o.helpOn = null; o.pushing = false; } }
    return true;
  }
  if (j.ph === 'set') {
    // set it down / give it the last shove into place
    const T = m === 1 ? 1.05 : 0.9; j.d += dt; const k = Math.min(1, j.d / T), e = k * k * (3 - 2 * k);
    it.x = j.sx + (dest.x - j.sx) * e; it.z = j.sz + (dest.z - j.sz) * e; it.y = j.sy * (1 - e);
    setYaw(it, j.syaw + (((dest.yaw - j.syaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * e);
    c.clip = m === 1 ? 'place' : 'shove'; c.ct = j.d;
    c.h = Math.atan2(it.x - c.x, it.z - c.z);
    if (j.d >= T) {
      it.x = dest.x; it.z = dest.z; it.y = 0; setYaw(it, dest.yaw);
      it.st = 'bar'; it.claim = null;
      sfx('thud', it.x, it.z, 0.55); addNoise(it.x, it.z, 14, 1, 0);
      if (j.win) { it.door = false; braceWindow(b, j.win, it, f.str); }
      else { it.door = true; it.col = dest.col; b.barr = Math.max(b.barr, Math.min(1, barStr(L))); b.scDrops = (b.scDrops || 0) + 1; }
      done();
    }
    return true;
  }
  return true;
}

export function dropJob(c) { if (c.job) { release(c.job, c); c.job = null; } c.helpOn = null; c.pushing = false; c.worker = false; }

// idle hands help push the heaviest thing someone's already moving
export function lendHand(b, sc, c, go) {
  for (const o of sc.civ) {
    if (o === c || !o.job || o.job.k !== 'move' || o.job.ph !== 'haul') continue;
    const it = o.job.it; if (FT[it.t].mass !== 3) continue;
    if (sc.civ.some((q) => q !== c && q.helpOn === it)) continue;
    c.helpOn = it; return true;
  }
  return false;
}

// someone helping push: get to their side of it, then the leader moves them along
export function helpStep(sc, c, go) {
  const it = c.helpOn;
  const lead = sc.civ.find((o) => o.job && o.job.it === it && o.job.ph === 'haul');
  if (!lead || !it.helpPt) { c.helpOn = null; c.pushing = false; return false; }
  if (c.pushing && Math.hypot(c.x - it.helpPt[0], c.z - it.helpPt[1]) > 0.9) c.pushing = false;
  if (!c.pushing) { const l = go(c, it.helpPt[0], it.helpPt[1], 2.0); c.clip = 'run'; if (l < 0.6) c.pushing = true; }
  return true;
}

// tools in hand: a board held up against the window and a hammer swinging
export function drawWorkProps(b, sc) {
  for (const c of sc.civ) {
    const j = c.job; if (!j || j.k !== 'board' || j.ph !== 'do' || !j.prop) continue;
    const p = j.prop, fx = Math.sin(c.h), fz = Math.cos(c.h);
    const ph = ((j.d || 0) % 0.6) / 0.6, up = ph < 0.62 ? ph / 0.62 : 1 - Math.min(1, (ph - 0.62) / 0.12);
    const low = c.clip === 'hammerLow';
    const py = low ? 0.55 : 1.25;
    putFurniture('plank', c.x + fx * 0.62, py, c.z + fz * 0.62, c.h, 0.05, 0);
    putFurniture('hammer', c.x + fx * (0.5 - 0.15 * up) - fz * 0.22, py + 0.05 + up * 0.45, c.z + fz * (0.5 - 0.15 * up) + fx * 0.22, c.h, 0, -0.6 + up * 1.8);
  }
}
