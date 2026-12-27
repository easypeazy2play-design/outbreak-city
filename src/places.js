// The places people think of first when things go wrong: fire stations, gun shops, supermarkets, and the ones the city
// already had (hospital, police, shelters). Each is a real building with a state: open, in trouble, or lost.
// Fire engines leave from the fire stations. People run to the shops for food and guns, which soon makes them bad places to be.
import { C, locName, nearestPed, pedField } from './city.js';
import { W, addNoise } from './state.js';
import { KEPT, steerTo, move, walkGraph, startFlee, A, ST, RO, MD, customField, FIELD, startEnter, zombiesNear, say, zgrid, kill, missPoint } from './sim.js';
import { radio } from './response.js';
import { routeFrom } from './stations.js';
import { RAID, LOOT } from './unrest.js';
import { sendOut } from './indoor.js';
import { fx_tracer, fx_blood, fx_spurt } from './render.js';
import { winsOf, hitWindow } from './windows.js';
import { sfx } from './audio.js';
import { R, pick } from './util.js';

export const places = () => C.special.places || [];
const of = (kind) => places().filter((b) => b.place.kind === kind);
export function resetPlaces() { for (const b of places()) Object.assign(b.place, { lost: false, hot: false, said: 0, seen: 0 }); ERR.clear(); tick = 0; ARMED.clear(); }

// where a fire engine sets off from: the nearest fire station that still answers
export function engineRoute(x, z, target) {
  const l = of('fire').filter((b) => !b.place.lost).sort((a, b) => (a.door.x - x) ** 2 + (a.door.z - z) ** 2 - (b.door.x - x) ** 2 - (b.door.z - z) ** 2);
  for (const b of l) { const r = routeFrom(b, target); if (r) return { b, r }; }
  return null;
}
export const fireLost = () => !of('fire').some((b) => !b.place.lost);

// ---------- running for food and guns ----------
const ERR = new Map(), fields = new Map(); let fv = 0; // who is on their way to a shop
export const onErrand = (i) => ERR.has(i);
export function walkToDoor(i, b) {
  if (fv !== W.pedV) { fv = W.pedV; fields.clear(); } let f = fields.get(b.id);
  if (!f) { const n = nearestPed(b.door.x, b.door.z); if (n < 0) return false; f = pedField([n]); fields.set(b.id, f); if (fields.size > 40) fields.delete(fields.keys().next().value); }
  customField.set(i, { f, b: -1 }); A.mode[i] = MD.WALK; A.field[i] = FIELD.CUSTOM; A.nd[i] = -1; A.pv[i] = -1; return true;
}
const free = (i) => A.st[i] === ST.ALIVE && A.role[i] === RO.CIV && !RAID.has(i) && !A.brain[i] && !(A.entT[i] > 0) && !(A.climbT[i] > 0) && !(A.downT[i] > 0);
// people carrying a gun who aren't in uniform: they stand and shoot when something gets close
export const ARMED = new Set();
export function arm(i, n = 12) { A.weap[i] = 1; A.ammo[i] = n; ARMED.add(i); }
export function shootNear(i, reach = 16, aim = 0.5) { // one trigger pull at the closest infected; false if there is nothing to shoot at
  let t = -1, bd = reach * reach; const x = A.x[i], z = A.z[i];
  zgrid.query(x, z, reach, (j) => { if (A.st[j] !== ST.ZOMBIE || A.entT[j] > 0) return; const d = (A.x[j] - x) ** 2 + (A.z[j] - z) ** 2; if (d < bd) { bd = d; t = j; } });
  A.tgt[i] = t; if (t < 0) return false;
  A.h[i] = Math.atan2(A.x[t] - x, A.z[t] - z);
  if (A.cd[i] > 0) return true;
  A.cd[i] = R(0.7, 1.5); A.fireT[i] = 0.24; if (A.ammo[i] > 0) A.ammo[i]--;
  const hit = Math.random() < aim - Math.sqrt(bd) * 0.012, [tx, tz] = hit ? [A.x[t], A.z[t]] : missPoint(x, z, A.x[t], A.z[t]);
  fx_tracer(x + Math.sin(A.h[i]) * 0.9, z + Math.cos(A.h[i]) * 0.9, tx, tz, 1, 0.8, 0.45); sfx(i % 3 ? 'pistol' : 'shotgun', x, z, 0.8); addNoise(x, z, 105, 1.4);
  if (hit) { fx_spurt(tx, tz); fx_blood(tx, tz, 0.5); if (Math.random() < 0.3) kill(t, 'headshot', true); else { A.hp[t] -= 34; A.hitT[t] = 0.45; A.stun[t] = Math.max(A.stun[t], 0.2); if (A.hp[t] <= 0) kill(t, 'shot'); } }
  return true;
}
function drop(i) { ERR.delete(i); KEPT.delete(i); if (A.field[i] === FIELD.CUSTOM) { customField.delete(i); A.field[i] = 0; } }
function errand(i, b) { // set on getting to a shop: keeps going unless the infected are close
  if (!walkToDoor(i, b)) return false;
  const e = { b, t: 0, age: 0, pid: A.pid[i], near: false, sp: R(2.2, 3.1) }; ERR.set(i, e);
  KEPT.set(i, (q, dt, see) => {
    if (A.pid[q] !== e.pid || A.brain[q]) { drop(q); return true; }
    e.t += dt; A.panic[q] = 0.3; const x = A.x[q], z = A.z[q], D = b.door, d = Math.hypot(x - D.x, z - D.z);
    if (see) {
      if (b.strong) { drop(q); A.mode[q] = b.strong.fallen ? MD.WALK : MD.HIDE; A.tgt[q] = b.strong.fallen ? -1 : b.id; A.tm[q] = 0; return true; } // people have walled it off: ask at the gate
      if (b.place.lost || b.inf > 0 || e.t > 170) { drop(q); A.mode[q] = MD.WALK; return true; }
      const zn = zombiesNear(x, z, 9); if (zn > 1 || zn && Math.random() < 0.4) { let j = -1, bd = 1e9; zgrid.query(x, z, 9, (k) => { const v = (A.x[k] - x) ** 2 + (A.z[k] - z) ** 2; if (v < bd) { bd = v; j = k; } }); drop(q); A.panic[q] = 0.9; A.mode[q] = MD.FLEE; startFlee(q, j >= 0 ? A.x[j] : x + 1, j >= 0 ? A.z[j] : z); return true; }
    }
    const sp = e.sp * (A.hp[q] < 50 ? 0.7 : 1);
    if (d < 8 || e.near && d < 120) { steerTo(q, D.x, D.z, sp, dt, 0.05); move(q, dt); A.mode[q] = MD.WALK; if (d < 1.5) { drop(q); if (b.dst !== 0 || !startEnter(q, b)) { A.mode[q] = MD.HIDE; A.tgt[q] = b.id; } } return true; }
    if (A.field[q] !== FIELD.CUSTOM || A.mode[q] !== MD.WALK) walkToDoor(q, b);
    if (!walkGraph(q, dt, sp)) { drop(q); return false; } if (A.field[q] !== FIELD.CUSTOM) { if (d > 120) { drop(q); A.mode[q] = MD.WALK; A.nd[q] = -1; return true; } e.near = true; } move(q, dt); return true;
  });
  return true;
}
let tick = 0;
export function updatePlaces(dt) {
  for (const i of ARMED) { // stop, aim, fire, and go on when it's quiet
    if (A.st[i] !== ST.ALIVE || A.role[i] !== RO.CIV || A.ammo[i] <= 0) { ARMED.delete(i); continue; }
    if (A.entT[i] > 0 || A.downT[i] > 0 || A.stun[i] > 0.1) continue;
    const near = shootNear(i, 13, 0.55); if (near && zombiesNear(A.x[i], A.z[i], 5) < 2) { A.mode[i] = MD.IDLE; A.tm[i] = 0.8; A.panic[i] = Math.min(A.panic[i], 0.4); }
  }
  tick += dt; if (tick < 1) return; const step = tick; tick = 0;
  for (const b of places()) {
    const p = b.place, D = b.door; if (!D) continue;
    const gone = b.station ? b.station.lost : (b.inf > 0 && b.occ <= 0) || b.collapsed || b.dst === 2;
    if (gone && !p.lost) { p.lost = true; if (['fire', 'guns', 'market'].includes(p.kind)) lose(b); }
    else if (!gone && p.lost && p.kind !== 'fire' && b.inf <= 0 && b.dst !== 2 && !b.collapsed && b.occ > 0) p.lost = false;
    p.hot = !p.lost && (b.inf > 0 || b.burn > 0 || zombiesNear(D.x, D.z, 26) >= 3);
  }
  if (W.ended) return;
  // word gets round once people understand what this is
  if (W.phase >= 2 && W.phase <= 5) for (const b of places()) {
    const p = b.place; if ((p.kind !== 'market' && p.kind !== 'guns') || p.lost || b.strong || b.occ > (p.kind === 'market' ? 90 : 26)) continue;
    let n = 0; for (const e of ERR.values()) if (e.b === b) n++;
    const most = p.kind === 'market' ? 24 : 9;
    if (n < most) { // from the homes and offices around it
      p.around = p.around || C.buildings.filter((o) => o !== b && o.draw && o.door && !o.place && !o.shelter && !o.channel && Math.abs(o.door.x - b.door.x) + Math.abs(o.door.z - b.door.z) < 170);
      for (let t = 0; t < 3 && p.around.length; t++) { const o = pick(p.around); if (o.occ < 3 || o.inf > 0 || o.dst !== 0 || o.strong || o.burn > 0 || o.collapsed) continue; sendOut(o, 0.2, -1, (j) => { if (!p.lost && !A.brain[j] && !KEPT.has(j)) errand(j, b); }); n++; break; }
    }
    for (let t = 0; t < 50 && n < most; t++) {
      const i = (Math.random() * A.n) | 0; if (!free(i) || ERR.has(i) || LOOT.has(i) || A.mode[i] !== MD.WALK && A.mode[i] !== MD.IDLE || Math.abs(A.x[i] - b.door.x) + Math.abs(A.z[i] - b.door.z) > 200) continue;
      if (KEPT.has(i) || !errand(i, b)) continue; n++; A.panic[i] = Math.max(A.panic[i], 0.25);
      if (Math.random() < 0.25) say(i, p.kind === 'market' ? pick(['We need food. Now.', 'Before it\'s all gone.', 'Get water. Get anything.']) : pick(['I need a gun.', 'They\'ll sell out.', 'Come on, before they close.']), 1.8);
    }
    // and out again with their arms full, or armed
    if (b.occ > (p.kind === 'market' ? 14 : 3) && Math.random() < step * b.occ * (p.kind === 'market' ? 0.005 : 0.016)) sendOut(b, 0.15, -1, (j) => { if (p.kind === 'guns') { arm(j, 10 + ((Math.random() * 14) | 0)); A.mode[j] = MD.WALK; } else { LOOT.set(j, { what: pick(['crate', 'jugs', 'cans', 'cans']), until: W.t + R(40, 80) }); A.mode[j] = MD.WALK; } });
    if (b.occ > 30 && Math.random() < step * 0.012) {
      const ws = winsOf(b).filter((w) => w.st === 0); if (ws.length) hitWindow(b, pick(ws), 99);
      if (W.t - (p.said || -999) > 90) { p.said = W.t; radio('DISP', p.kind === 'market' ? `Fighting over food at ${b.name}. No units to send.` : `Crowd trouble at ${b.name}. People are taking what they can carry.`, true); }
    }
  }
  for (const [i, e] of ERR) if (A.pid[i] !== e.pid || A.st[i] !== ST.ALIVE || (e.age += step) > 240) drop(i);
}
function lose(b) {
  const k = b.place.kind, at = locName(b.door.x, b.door.z), left = of(k).filter((q) => !q.place.lost).length;
  if (k === 'fire') { radio('DISP', left ? `${b.name} has stopped answering. ${left} engine ${left === 1 ? 'company' : 'companies'} left.` : 'No engine companies are answering. If it burns now, it burns.'); W.news = left ? `Fire station overrun on ${at}.` : 'No fire crews are left to answer calls.'; W.timeline.push({ clock: W.clock, text: `${b.name} overrun` }); }
  else { radio('CB', k === 'guns' ? `Don't go to ${b.name}. It's full of them.` : `${b.name} is gone. Everybody who went in there for food... don't go.`); W.news = `${b.name[0].toUpperCase() + b.name.slice(1)} on ${at} overrun.`; }
}
