// St. Vincent Medical Center: where the bitten get taken. Ambulances and families bring them in,
// they're put in beds, the staff work on them - and then they turn, in the beds, in the middle of the ER.
import { C } from './city.js';
import { W } from './state.js';
import { A, ST, MD, spawnCiv, startEnter } from './sim.js';
import { R, RI } from './util.js';
import { radio } from './response.js';
import { makeStronghold } from './strongholds.js';
import { useOf, layout } from './interiors.js';
import { musicSting } from './music.js';

const SCRUBS = [[0.36, 0.62, 0.62], [0.3, 0.5, 0.72], [0.92, 0.92, 0.9], [0.42, 0.66, 0.5]];
export const isMed = (b) => { const u = useOf(b); return u === 'hospital' || u === 'clinic'; };

let walkT = 30, warned = false;
export function resetHospital() { walkT = 30; warned = false; queue.length = 0; }

// patients from an ambulance (or a family car) climbing out and being walked in
export function deliverPatients(h, x, z, bites, extra = 0) {
  if (!h || !h.door || h.dst !== 0) { h.occ += bites.length + extra; for (const t of bites) h.pend.push(t); return; }
  let k = 0;
  for (const t of bites.concat(new Array(extra).fill(0))) {
    const i = spawnCiv(x + R(-1.2, 1.2), z + R(-1.2, 1.2), 0);
    if (i < 0) { h.occ++; if (t) h.pend.push(t); continue; }
    if (t) { A.bite[i] = t; A.hp[i] = Math.min(A.hp[i], 55); }
    A.mode[i] = MD.IDLE; A.tm[i] = 30;
    // a little stagger so they don't all go through the door at once
    queue.push({ i, h, t: k * 0.9 + 0.4 }); k++;
  }
}
const queue = [];

export function updateHospital(dt) {
  const h = C.special.hospitalB; if (!h || h.collapsed) return;
  for (let k = queue.length - 1; k >= 0; k--) {
    const q = queue[k]; q.t -= dt; if (q.t > 0) continue;
    queue.splice(k, 1);
    if (A.st[q.i] === ST.ALIVE && !(A.entT[q.i] > 0)) startEnter(q.i, q.h);
  }
  // walk-ins: families half-carrying someone who got bitten
  if (W.phase >= 1 && W.phase <= 3 && h.dst === 0) {
    walkT -= dt;
    if (walkT <= 0) {
      walkT = R(14, 34) / (W.phase >= 2 ? 1.6 : 1);
      const d = h.door, a = Math.random() * Math.PI - Math.PI / 2;
      const ox = d.x + d.nx * 9 + Math.cos(a) * d.nz * 6, oz = d.z + d.nz * 9 - Math.cos(a) * d.nx * 6;
      deliverPatients(h, ox, oz, [R(40, 160)], RI(0, 2));
    }
  }
  if (!warned && h.inf > 0 && h.occ > 0) { warned = true; musicSting('fall'); radio('DISP', 'St. Vincent Medical: patients are turning in the beds. The ER is overrun. Staff are barricading the wards.'); }
  // the wards that are still holding become a stronghold, and the helipad gets used
  if (W.phase >= 4 && !h.strong && h.dst === 0 && h.inf === 0 && h.occ >= 10) {
    makeStronghold(h);
    radio('CB', 'This is St. Vincent Medical, the wards on the upper floors. We have patients who can\'t be moved by road. We need a medevac to the roof pad.');
  }
}

// give the people in the X-ray scene their places: patients in beds, staff in scrubs, families in the waiting chairs
export function hospitalPrep(b, sc) {
  const L = layout(b); if (!L) return;
  const beds = L.items.filter((it) => (it.t === 'hbed' || it.t === 'gurney') && it.st !== 'gone' && it.st !== 'bar' && it.st !== 'carry' && it.st !== 'top');
  const seats = L.items.filter((it) => (it.t === 'wchairs' || it.t === 'chair') && it.st === 'p');
  let pats = sc.civ.filter((c) => c.pat).length;
  for (const c of sc.civ) {
    if (c.hr) continue; c.hr = 1;
    const wantPat = pats < Math.max(b.pend.length, Math.round(sc.civ.length * 0.3));
    const bed = wantPat ? beds.find((q) => !q.occBy || !sc.civ.includes(q.occBy)) : null;
    if (bed) { c.pat = bed; bed.occBy = c; pats++; c.x = bed.x; c.z = bed.z; c.h = bed.yaw; c.y = bed.t === 'gurney' ? 0.86 : 0.71; continue; }
    if (c.role < 0.35) { c.staff = true; c.sh = SCRUBS[(c.role * 100 | 0) % SCRUBS.length]; continue; }
    const s = seats.find((q) => !q.occBy || !sc.civ.includes(q.occBy));
    if (s && c.role > 0.55) {
      s.used = (s.used || 0); const n = s.t === 'wchairs' ? 4 : 1;
      if (s.used < n) { c.seat = s; c.seatX = s.t === 'wchairs' ? -0.9 + s.used * 0.6 : 0; s.used++; }
    }
  }
}
// pick who turns: someone in a bed first
export function pickTurner(sc) {
  const k = sc.civ.findIndex((c) => c.pat && !c.pid);
  return k;
}
// one person in the hospital scene. Returns true if handled.
export function hospitalCiv(b, sc, c, dt, go, zNear, zd) {
  if (c.pat) {
    const bed = c.pat;
    if (bed.st === 'carry' || bed.st === 'bar' || bed.st === 'gone') { c.pat = null; c.y = 0; return false; }
    // a patient who can still stand gets out of bed and runs when one comes for them
    if (zNear && zd < 3.5 && c.role < 0.45) { c.pat = null; c.y = 0; c.x += Math.sin(bed.yaw) * 0.9; return false; }
    c.x = bed.x; c.z = bed.z; c.h = bed.yaw; c.y = bed.t === 'gurney' ? 0.86 : 0.71;
    c.clip = zNear ? 'bedfear' : (b.pend.length && c.role > 0.7 ? 'bedfever' : 'bedrest');
    return true;
  }
  if (c.staff) {
    // the ones who stay: standing over their patients while it happens
    if (zNear) {
      if (c.role < 0.2) return false; // runs like everyone else
      const p = sc.civ.find((q) => q.pat);
      if (p) { const l = go(c, p.x + Math.cos(p.pat.yaw) * 0.9, p.z - Math.sin(p.pat.yaw) * 0.9, 2.2); c.clip = l > 0.3 ? 'run' : 'shout'; if (l <= 0.3 && zNear) c.h = Math.atan2(zNear.x - c.x, zNear.z - c.z); return true; }
      return false;
    }
    c.t -= dt;
    if (c.t <= 0 || !c.tgt) {
      c.t = R(4, 9);
      const p = sc.civ.filter((q) => q.pat);
      const q = p.length ? p[(Math.random() * p.length) | 0] : null;
      c.tgt = q ? [q.x + Math.cos(q.pat.yaw) * 0.85, q.z - Math.sin(q.pat.yaw) * 0.85] : null; c.look = q;
    }
    if (c.tgt) { const l = go(c, c.tgt[0], c.tgt[1], 1.3); if (l < 0.25) { c.clip = c.role > 0.18 ? 'kneel' : 'idle'; if (c.look) c.h = Math.atan2(c.look.x - c.x, c.look.z - c.z); } else c.clip = 'walk'; }
    else c.clip = 'idle';
    return true;
  }
  if (c.seat && !zNear) {
    const s = c.seat; if (s.st !== 'p') { c.seat = null; return false; }
    const cs = Math.cos(s.yaw), sn = Math.sin(s.yaw), xo = c.seatX || 0, zo = 0.02;
    const sx = s.x + xo * cs + zo * sn, sz = s.z - xo * sn + zo * cs;
    const l = Math.hypot(sx - c.x, sz - c.z) < 1.0 ? 0 : go(c, sx, sz, 1.2);
    if (l < 0.2) { c.x = sx; c.z = sz; c.clip = 'sit'; c.h = s.yaw; } else c.clip = 'walk';
    return true;
  }
  return false;
}
