// St. Vincent Medical Center: where the bitten get taken. Ambulances and families bring them in,
// they're put in beds, the staff work on them - and then they turn, in the beds, in the middle of the ER.
import { C } from './city.js';
import { W } from './state.js';
import { A, ST, MD, spawnCiv, startEnter } from './sim.js';
import { R, RI } from './util.js';
import { radio } from './response.js';
import { makeStronghold } from './strongholds.js';
import { useOf, layout, standNear, cellAt, navOf } from './interiors.js';
import { arrive, glide } from './indoor.js';
import { musicSting } from './music.js';

const SCRUBS = [[0.36, 0.62, 0.62], [0.3, 0.5, 0.72], [0.92, 0.92, 0.9], [0.42, 0.66, 0.5]];
export const isMed = (b) => { const u = useOf(b); return u === 'hospital' || u === 'clinic'; };

let walkT = 30, warned = false;
export function resetHospital() { walkT = 30; warned = false; queue.length = 0; }

// patients from an ambulance (or a family car) climbing out and being walked in
export function deliverPatients(h, x, z, bites, extra = 0) {
  if (!h || !h.door || h.dst !== 0) { if (h && h.door) arrive(h, bites.length + extra, bites); return; }
  let k = 0;
  for (const t of bites.concat(new Array(extra).fill(0))) {
    const i = spawnCiv(x + R(-1.2, 1.2), z + R(-1.2, 1.2), 0);
    if (i < 0) { arrive(h, 1, t ? [t] : []); continue; }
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

const bedY = (it) => (it.t === 'gurney' ? 0.86 : 0.71);
// give the people inside their places: patients in beds, staff in scrubs (everyone else sits where they like)
export function hospitalPrep(b, sc, first) {
  const L = layout(b); if (!L) return;
  const beds = L.items.filter((it) => (it.t === 'hbed' || it.t === 'gurney') && it.st === 'p' && !(it.occBy && it.occBy.pat === it));
  let pats = sc.civ.filter((c) => c.pat).length;
  for (const c of sc.civ) {
    if (c.hr) continue; c.hr = 1;
    if (beds.length && (c.bite > 0 || pats < Math.round(sc.civ.length * 0.3) && c.role > 0.4)) {
      let k = 0; if (!first) beds.forEach((q, i) => { if (Math.hypot(q.x - c.x, q.z - c.z) < Math.hypot(beds[k].x - c.x, beds[k].z - c.z)) k = i; }); else k = (Math.random() * beds.length) | 0;
      const bed = beds.splice(k, 1)[0]; c.pat = bed; bed.occBy = c; pats++;
      if (first) { c.x = bed.x; c.z = bed.z; c.h = bed.yaw; c.y = bedY(bed); c.inBed = true; } else c.inBed = false;
      continue;
    }
    if (c.role < 0.35 && first) { c.staff = true; c.L = { shirt: SCRUBS[(c.role * 100 | 0) % SCRUBS.length], pants: SCRUBS[(c.role * 100 | 0) % SCRUBS.length], hair: c.L.hair, skin: c.L.skin }; }
  }
}
const side = (b, bed, s = 1) => { const x = bed.x + Math.cos(bed.yaw) * 0.85 * s, z = bed.z - Math.sin(bed.yaw) * 0.85 * s, q = standNear(b, x, z); return q < 0 ? [x, z] : cellAt(navOf(b), q); };
// one person in the hospital. Returns true if handled.
export function hospitalCiv(b, sc, c, dt, go, zNear, zd) {
  if (c.pat) {
    const bed = c.pat;
    if (bed.st !== 'p') { bed.occBy = null; c.pat = null; return false; }
    if (!c.inBed) { // walk to it, sit down on the edge, lie back
      const [x, z] = side(b, bed), l = go(c, x, z, 0.9); c.clip = 'limp'; c.bt = (c.bt || 0) + dt;
      if (l < 0.2) { c.inBed = true; glide(c, bed.x, bed.z, bedY(bed), bed.yaw, 1.4, 'sitdown'); } else if (c.bt > 40) { bed.occBy = null; c.pat = null; } return true;
    }
    c.x = bed.x; c.z = bed.z; c.h = bed.yaw; c.y = bedY(bed);
    c.clip = zNear ? 'bedfear' : c.bite > 0 && c.bite < 60 ? 'bedfever' : 'bedrest';
    return true;
  }
  if (c.staff) {
    // the ones who stay: standing over their patients while it happens
    if (zNear) {
      const p = sc.civ.find((q) => q.pat && q.inBed); if (!p) return false;
      const [x, z] = side(b, p.pat), l = go(c, x, z, 2.2); c.clip = l > 0.3 ? 'run' : 'shout'; if (l <= 0.3) c.h = Math.atan2(zNear.x - c.x, zNear.z - c.z); return true;
    }
    c.t -= dt;
    if (c.t <= 0) {
      c.t = R(9, 20); const p = sc.civ.filter((q) => q.pat && q.inBed), q = p.length ? p[(Math.random() * p.length) | 0] : null;
      c.tgt = q ? side(b, q.pat, Math.random() < 0.5 ? 1 : -1) : null; c.look = q; c.does = Math.random() < 0.4 ? 'cpr' : Math.random() < 0.5 ? 'write' : 'tend';
      if (c.does === 'cpr' && !(q && q.bite > 0 && q.bite < 30)) c.does = 'tend';
    }
    if (c.tgt) { const l = go(c, c.tgt[0], c.tgt[1], 1.3); if (l < 0.25) { c.clip = c.does === 'cpr' ? 'cprBed' : c.does === 'tend' ? 'tidy' : c.does; if (c.look && c.look.pat) c.h = Math.atan2(c.look.x - c.x, c.look.z - c.z); } else c.clip = 'walk'; return true; }
    return false;
  }
  return false;
}
