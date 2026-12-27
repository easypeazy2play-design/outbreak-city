// The big moments: something new every couple of minutes. Fires that jump from block to block, aircraft coming down, gas,
// the lights going out, a shelter failing from inside, the nights, and the mornings after them.
// Every one of them can also be set off by hand from the Events panel.
import { C, MAP, locName } from './city.js';
import { W, CFG, addEvent, addNoise, addRate } from './state.js';
import { A, S, makeVehicle, igniteBuilding, explode, damageBuilding, spawnCiv, spawnZombie, zombiesNear, say } from './sim.js';
import { radio } from './response.js';
import { ensure } from './indoor.js';
import { around } from './hunt.js';
import { D, minutes, alive } from './director.js';
import { emptyOut, herd, isEast } from './bridges.js';
import { muster } from './hordes.js';
import { startPush, pushOn } from './push.js';
import { convoy, boats, walkOut, link } from './escape.js';
import { setOut, gatherStreet } from './trek.js';
import { stranger } from './persons.js';
import { headcount } from './strongholds.js';
import { LOOT } from './unrest.js';
import { refreshPower, fx_smoke, fx_fire, updateBuilding } from './render.js';
import { sfx } from './audio.js';
import { musicSting } from './music.js';
import { R, RI, pick, clamp, angDiff } from './util.js';

let T = 0, M = null, timers = [];
const after = (t, f) => timers.push([t, f]);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
export function resetMoments() { T = 0; timers = []; M = W.moments = { next: 0, last: '', done: {}, night: false, nights: 0, atDusk: 0, storm: [], drops: [], morning: 0, dark: false, over: false }; W.over = null; }
const banner = (text, sub, x, z, t = 6) => { W.banner = { text, sub, t, at: x === undefined ? null : { x, z } }; if (x !== undefined) addEvent(x, z, 16); };
const line = (text) => W.timeline.push({ clock: W.clock, text });
const okB = (b) => b.draw && b.door && !b.channel && !b.collapsed && !b.shelter;
// somewhere worth it: people inside, trouble close by, and more often than not where the camera is
function somewhere(ok = () => true, w = (b) => Math.min(60, b.occ)) {
  const v = W.camView; let best = null, bs = 0; for (const b of C.buildings) { if (!okB(b) || !ok(b)) continue; let s = (4 + w(b)) * (0.3 + Math.random()); if (v) s *= 1 + 1.6 * Math.max(0, 1 - Math.hypot(b.door.x - v.cx, b.door.z - v.cz) / 420); if (s > bs) { bs = s; best = b; } } return best;
}

// ---------- fire, gas ----------
export function fireStorm(x, z) {
  let b = null; if (x !== undefined) { let bd = 70 * 70; for (const q of C.buildings) { if (!okB(q) || q.burn > 0) continue; const d = (q.door.x - x) ** 2 + (q.door.z - z) ** 2; if (d < bd) { bd = d; b = q; } } } else b = somewhere((q) => q.burn <= 0 && !q.place && !q.strong && C.lots[q.lot].buildings.length > 3); if (!b) return false;
  igniteBuilding(b); updateBuilding(b); M.storm.push({ list: [b], left: RI(11, 19), t: 6, n: 1 }); const at = locName(b.door.x, b.door.z);
  banner(`Fire on ${at}`, pick(['There is nobody left to put it out.', 'The wind has it. It is jumping from roof to roof.']), b.door.x, b.door.z); radio('DISP', `Working fire at ${at}, spreading to the exposures. I have no engines to give you.`); W.news = `Fire is spreading block to block from ${at}. Residents are being told to get out by any means.`; line(`Fire breaks out on ${at}`); return true;
}
function burnOn(step) {
  for (let k = M.storm.length - 1; k >= 0; k--) { const s = M.storm[k]; s.t -= step; if (s.t > 0) continue; s.t = R(3.5, 8) * (1 + 1.5 * (W.rainK || 0)); const from = pick(s.list.filter((b) => b.burn > 0)); if (!from || s.left <= 0) { if (s.n > 5) radio('AIR', `From up here it's ${s.n} buildings, give or take. It's burning itself out.`, true); M.storm.splice(k, 1); continue; }
    let best = null, bd = 34; around((from.x0 + from.x1) / 2, (from.z0 + from.z1) / 2, 90, (q) => { if (q.burn > 0 || !okB(q)) return; const d = Math.hypot(Math.max(q.x0 - from.x1, 0, from.x0 - q.x1), Math.max(q.z0 - from.z1, 0, from.z0 - q.z1)) * R(0.7, 1.4); if (d < bd) { bd = d; best = q; } });
    if (best) { igniteBuilding(best); updateBuilding(best); s.list.push(best); s.left--; s.n++; for (let q = 0; q < 5; q++) fx_fire(R(best.x0, best.x1), 4, R(best.z0, best.z1), 1.2); } else s.left -= 2; }
}
export function gasBlast(x, z) {
  let b = null; if (x !== undefined) { let bd = 60 * 60; for (const q of C.buildings) { if (!okB(q)) continue; const d = (q.door.x - x) ** 2 + (q.door.z - z) ** 2; if (d < bd) { bd = d; b = q; } } } else b = somewhere((q) => !q.place && q.occ > 8); if (!b) return false;
  const X = b.door.x, Z = b.door.z, at = locName(X, Z), L = []; around(X, Z, 120, (q, d) => { if (q !== b && okB(q)) L.push([d, q]); }); L.sort((p, q) => p[0] - q[0]);
  radio('DISP', `Strong smell of gas along ${at}. Several callers. Get people away from there.`, true); banner('Gas main', `A leak under ${at}.`, X, Z, 5);
  const go = (q, t) => after(t, () => { if (q.collapsed) return; explode(q.door.x, q.door.z, R(17, 24), 'gas'); damageBuilding(q, R(55, 95)); igniteBuilding(q); updateBuilding(q); });
  go(b, 7); L.slice(0, 3).forEach(([, q], k) => go(q, 8.2 + k * 1.3 + Math.random())); after(8, () => { W.news = `Gas main explosion on ${at}. Several buildings are down.`; line(`A gas main blows up on ${at}`); radio('DISP', `Explosions on ${at}, multiple buildings. They're all going up.`); }); return true;
}

// ---------- things falling out of the sky ----------
function streetSpot(x, z) { // the middle of a block, on the road, near here
  let best = null, bd = 1e18; for (const e of C.edges) { if (!e.on || e.bridge >= 0) continue; const a = C.nodes[e.a], X = a.x + e.dx * e.len / 2, Z = a.z + e.dz * e.len / 2, d = (X - x) ** 2 + (Z - z) ** 2; if (d < bd) { bd = d; best = { x: X, z: Z, dx: e.dx, dz: e.dz, e }; } } return best;
}
const inCity = (x, z) => [clamp(x, 130, MAP - 130), clamp(z, 130, MAP - 130)];
export function heliDown(x, z) {
  if (x === undefined) { const b = somewhere(); if (!b) return false; x = b.door.x; z = b.door.z; } const s = streetSpot(...inCity(x, z)); if (!s) return false; const army = W.phase >= 4, a = R(0, 6.28), v = makeVehicle('heli', 'air', s.x + Math.sin(a) * 260, s.z + Math.cos(a) * 260, a + Math.PI);
  v.state = 'air'; v.unit = -1; v.y = 46; v.sp = 30; v.col = army ? [0.29, 0.31, 0.22] : [0.86, 0.86, 0.88]; let st = 0, t = 0, spin = 0; const call = army ? 'Dustoff 2-6' : 'News 7';
  radio('AIR', pick([`Mayday, mayday, mayday. ${call}. We've lost the tail. We're going down.`, `${call}, somebody on board was bitten, he's got the pilot, he's got the... mayday, mayday.`])); addEvent(s.x, s.z, 12);
  v.upd = (_, dt) => {
    t += dt; v.ry = (v.ry || 0) + dt * 22; const dx = s.x - v.x, dz = s.z - v.z, d = Math.hypot(dx, dz); if (Math.random() < dt * 14) fx_smoke(v.x, v.y, v.z, 2.2, 0.09);
    if (st === 0) { v.x += dx / d * 32 * dt; v.z += dz / d * 32 * dt; v.yaw = Math.atan2(dx, dz) + Math.sin(t * 3) * 0.2; v.tr = Math.sin(t * 2.3) * 0.2; v.y += (40 - v.y) * dt; if (d < 34) { st = 1; t = 0; sfx('engStart', s.x, s.z, 0.8); } }
    else { spin = Math.min(7, spin + dt * 4); v.yaw += spin * dt; v.x += dx * Math.min(1, dt * 1.2); v.z += dz * Math.min(1, dt * 1.2); v.y -= (5 + t * 6) * dt; v.tp = 0.25; v.tr = Math.sin(t * 5) * 0.35;
      if (v.y <= 0.6) { v.upd = null; v.y = 0.6; v.tp = 0.12; v.tr = 0.42; v.state = 'wreck'; v.wreck = true; v.burn = 70; v.parked = true; explode(v.x, v.z, 18, 'crash'); fallout(v.x, v.z, 2, 420); const at = locName(v.x, v.z); banner('Helicopter down', `It came down on ${at}.`, v.x, v.z); W.news = `A helicopter has crashed on ${at}.`; line(`A helicopter crashes on ${at}`); if (!army || Math.random() < 0.5) for (let k = 0; k < 2; k++) { const i = spawnCiv(v.x + R(-3, 3), v.z + R(-3, 3), 0.8, stranger()); if (i >= 0) A.hp[i] = R(25, 50); } } }
  }; return true;
}
function fallout(x, z, burn, loud) { let n = 0; around(x, z, 60, (b) => { if (n < burn && okB(b) && b.burn <= 0 && Math.random() < 0.6) { n++; igniteBuilding(b); updateBuilding(b); } }); addNoise(x, z, loud, 6); herd(x, z, 700, 90, null, 3); emptyOut(x, z, 220, 60); }
export function planeDown(x, z) {
  if (x === undefined) { const b = somewhere(); if (!b) return false; x = b.door.x; z = b.door.z; } [x, z] = inCity(x, z); const s = streetSpot(x, z); if (!s) return false; const dir = Math.random() < 0.5 ? 1 : -1, dx = s.dx * dir, dz = s.dz * dir, x0 = s.x - dx * 62, z0 = s.z - dz * 62, yaw = Math.atan2(dx, dz), v = makeVehicle('plane', 'air', x0 - dx * 860, z0 - dz * 860, yaw);
  v.state = 'air'; v.unit = -1; v.col = [0.84, 0.84, 0.81]; v.y = 105; let st = 0, t = 0, sp = 78, run = 0, next = 0, broke = false; const no = RI(112, 988), at = locName(s.x, s.z);
  banner('A plane is coming down', `Flight ${no}. Nobody is answering in the cockpit.`, s.x, s.z, 8); radio('AIR', `San Aurelio approach, Flight ${no} is off its heading and descending through a thousand feet. No contact with the crew. No contact.`);
  v.upd = (_, dt) => {
    t += dt; const go = sp * dt; v.x += dx * go; v.z += dz * go; if (Math.random() < dt * 26) fx_smoke(v.x - dx * 6 + dz * 4, v.y, v.z - dz * 6 - dx * 4, 3, 0.09);
    if (st === 0) { const left = (x0 - v.x) * dx + (z0 - v.z) * dz; if (!v.roar && left < 420) { v.roar = true; sfx('jet', s.x, s.z, 1); } v.y = Math.max(1.6, 1.6 + 104 * Math.pow(clamp(left / 860, 0, 1), 1.25)); v.tp = 0.1; v.tr = Math.sin(t * 1.4) * 0.12 * clamp(left / 300, 0.2, 1); v.yaw = yaw + Math.sin(t * 0.9) * 0.04; if (left <= 0) { st = 1; t = 0; hit(0); } }
    else { run += go; sp = Math.max(0, sp - (34 + run * 0.12) * dt); v.y = 1.35; v.tp = 0; v.tr += (0.16 - v.tr) * dt * 3; v.yaw += dt * 0.16; if (run > next) { next += 13; hit(run); } if (!broke && run > 42) { broke = true; v.type = 'planew1'; const w = makeVehicle('planew2', 'air', v.x, v.z, v.yaw); w.col = [0.62, 0.62, 0.59]; w.y = 1.35; w.state = 'air'; let u = sp * 0.62; w.upd = (q, h) => { u = Math.max(0, u - 30 * h); w.x += dx * u * h; w.z += dz * u * h; w.yaw += u * h * 0.02; w.tr = Math.min(0.35, (w.tr || 0) + h * 0.4); if (u <= 0) rest(w); }; v.col = [0.62, 0.62, 0.59]; } if (sp <= 0.5) { rest(v); fallout(v.x, v.z, 5, 700); done(); } }
  };
  const hit = (r) => { explode(v.x, v.z, r ? R(9, 14) : 20, 'crash'); around(v.x, v.z, 24, (b) => { if (okB(b)) damageBuilding(b, R(20, 50)); }); for (let k = 0; k < 3; k++) fx_fire(v.x + R(-6, 6), 1, v.z + R(-6, 6), 1.2); };
  const rest = (q) => { q.upd = null; q.state = 'wreck'; q.wreck = true; q.burn = 130; q.parked = true; q.sp = 0; q.L = 12; q.W = 3; };
  const done = () => { s.e.blocked = true; W.news = `A passenger jet has come down on ${at}. There is no rescue service left to send.`; line(`Flight ${no} crashes on ${at}`); radio('AIR', `It's down. It's down on ${at}, it took half the street with it. I can see people climbing out.`); after(2, () => { for (let k = 0; k < 9; k++) { const i = spawnCiv(v.x - dx * R(6, 26) + R(-5, 5), v.z - dz * R(6, 26) + R(-5, 5), 0.9, stranger()); if (i >= 0) { A.hp[i] = R(25, 80); if (k < 2) { A.bite[i] = R(15, 40); A.hid[i] = 1; } } } }); };
  return true;
}

// ---------- the lights ----------
export function blackout() {
  if (M.dark) return false; M.dark = true; for (const l of C.lots) if (l.power > 0) l.flickerT = W.t + R(4, 8); radio('DISP', 'We are getting surges across the whole grid. Substations are dropping one after another.', true);
  after(8, () => { for (const l of C.lots) l.power = 0; W.power = 0; refreshPower(); banner('The lights go out', 'All of San Aurelio is dark.'); W.news = 'City-wide power failure. This station is on a generator.'; line('The power fails across the whole city'); radio('EAS', 'EMERGENCY ALERT: Power is out across San Aurelio. Do not use candles. Do not go outside. Do not make a sound.'); }); return true;
}

// ---------- safe places failing ----------
export function shelterFalls(force = null) {
  const L = [C.special.stadiumB, C.special.hospitalB, ...(C.special.places || []).filter((b) => b.place.kind === 'shelter')].filter((b, k, a) => b && a.indexOf(b) === k && !b.collapsed && b.inf <= 0 && b.occ > 40 && (!b.arena || W.stadium.open && !W.stadium.lost)); const b = force || L.sort((p, q) => q.occ - p.occ)[0]; if (!b) return false;
  const n = b.occ > 300 ? 4 : 2; for (let k = 0; k < n; k++) b.pend.push({ pid: -1, t: R(4, 16) }); if (b.sc) { let q = n; for (const c of b.sc.civ) if (q > 0 && !(c.bite > 0) && !c.duty) { c.bite = R(4, 14); q--; } b.pend.length = 0; } else ensure(b);
  const name = b.name || 'the shelter'; radio('CB', pick([`${name}: a man in here won't wake up. His wife says he was scratched yesterday. She didn't tell anyone.`, `${name}: somebody's screaming in the toilets. We've sent two people to look.`])); herd(b.door.x, b.door.z, 700, 150, null, 3); addEvent(b.door.x, b.door.z, 14); line(`Somebody in ${name} was hiding a bite`);
  after(20, () => { if (b.inf > 0) { banner(b.arena ? 'The stadium is falling' : `${name} is falling`, 'From the inside.', b.door.x, b.door.z); W.news = `Infection inside ${name}. The doors are jammed with people trying to get out.`; } }); return true;
}
export function siege() {
  const L = (W.strong || []).filter((s) => !s.fallen && !s.done && !s.endT && s.b.occ > 5 && isEast(s.b.door.x) === false).sort((p, q) => headcount(q) - headcount(p)); const s = L[(Math.random() * Math.min(2, L.length)) | 0]; if (!s) return false; const b = s.b, n = herd(b.door.x, b.door.z, 1100, 200, b, 4) + emptyOut(b.door.x, b.door.z, 300, 120); if (n < 25) return false;
  const nm = s.name[0].toUpperCase() + s.name.slice(1); banner(`${nm} is under siege`, `${n > 150 ? 'Hundreds of them are' : `About ${Math.round(n / 10) * 10} of them are`} heading for the wall.`, b.door.x, b.door.z); radio('CB', `${nm}: the whole street is moving. They're all coming this way. Everybody to the wall!`); line(`${nm} is besieged`); musicSting('horde'); return true;
}
export function bigHorde(x, z) {
  let b = null; if (x === undefined) { b = somewhere((q) => q.occ > 20 && !q.strong); if (!b) return false; x = b.door.x; z = b.door.z; } const n = emptyOut(x, z, 420, 260) + herd(x, z, 1300, 200, null, 6); if (n < 40) return false;
  banner('They are gathering', `${n > 350 ? 'Many hundreds' : n > 180 ? 'Hundreds' : 'Over a hundred'} of them, moving together toward ${locName(x, z)}.`, x, z); radio('AIR', `I have never seen this many in one place. They fill the street kerb to kerb. Heading for ${locName(x, z)}.`); line(`A great horde gathers near ${locName(x, z)}`); musicSting('horde'); return true;
}

// ---------- it was never only this city: they come walking in along the road ----------
export function fromOutside(x, z, size = 0) {
  if (x === undefined) { const b = somewhere((q) => q.occ > 15 && !q.strong && !isEast(q.door.x)); if (!b) return false; x = b.door.x; z = b.door.z; } const v = W.camView; let ex = null, bd = 1e9;
  for (const e of C.pedExits) { const P = C.ped[e]; if (isEast(P.x) !== isEast(x) || v && Math.hypot(P.x - v.cx, P.z - v.cz) < 210) continue; const d = Math.hypot(P.x - x, P.z - z) * R(0.85, 1.2); if (d < bd) { bd = d; ex = P; } } if (!ex) return false;
  const n = Math.min(size || Math.round(clamp(presence(minutes()) - S.zombies, v && x !== undefined ? 140 : 130, 270)), 6300 - S.zombies - S.street); if (n < 40) return false; W.p0 = true; if (W.outbreakT < 0) { W.outbreakT = W.t; W.outbreakClock = W.clock; } const H = ex.side === 'N' || ex.side === 'S', ix = ex.x < 1 ? 1 : ex.x > MAP - 1 ? -1 : 0, iz = ex.z < 1 ? 1 : ex.z > MAP - 1 ? -1 : 0, at = locName(ex.x + ix * 40, ex.z + iz * 40);
  for (let k = 0; k < 6; k++) after(k * 2.6, () => { for (let q = 0; q < n / 6; q++) { const a = R(-9, 9), b = R(0.5, 9); spawnZombie(ex.x + (H ? a : ix * b), ex.z + (H ? iz * b : a)); } }); // a column, not a crowd out of nowhere
  after(17, () => { const g = { x, z, b: null, until: W.t + 210 }; for (const h of W.hordes || []) if (!h.into && Math.hypot(h.x - ex.x, h.z - ex.z) < 170) { h.goal = g; h.field = null; h.retT = 0; h.dwell = 0; } muster(ex.x + ix * 30, ex.z + iz * 30, 190, n + 40, g, (q) => isEast(q) === isEast(x)); });
  after(9, () => { banner('They are coming in from outside', `About ${Math.round(n / 10) * 10} of them, walking in along ${at}.`, ex.x + ix * 45, ex.z + iz * 45); radio('AIR', pick([`They're coming in off the highway. This isn't ours. This is from the next town over. Around ${Math.round(n / 10) * 10}, on ${at}.`, `Edge of the city, ${at}: a column on foot, all of them infected. I can't see the end of it.`])); W.news = 'Contact has been lost with several neighbouring towns. Infected are entering San Aurelio on foot.'; line(`A horde walks in from outside along ${at}`); musicSting('horde'); });
  return true;
}
// how many should be out on the streets by now, at the least
const presence = (m) => (m < 7 ? 0 : m < 12 ? 260 + (m - 7) * 110 : m < 20 ? 810 + (m - 12) * 130 : 1850);

// ---------- a drop on the street: everybody nearby wants it, living or not ----------
export function supplyDrop(x, z) {
  if (x === undefined) { const b = somewhere((q) => q.occ > 8 && !zombiesNear(q.door.x, q.door.z, 30)); if (!b) return false; x = b.door.x; z = b.door.z; } const s = streetSpot(x, z), v = makeVehicle('heli', 'air', s.x + 300, s.z + R(-60, 60), -Math.PI / 2); v.state = 'air'; v.unit = -1; v.y = 36; v.col = [0.22, 0.27, 0.18]; let let_ = false; radio('AIR', `Supplies going down on ${locName(s.x, s.z)}. That's all we have. Share it.`);
  v.upd = (_, dt) => { v.ry = (v.ry || 0) + dt * 25; const tx = let_ ? MAP + 400 : s.x, tz = let_ ? v.z : s.z, dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz) || 1, sp = let_ ? 34 : Math.min(34, d * 0.6 + 5); v.x += dx / d * sp * dt; v.z += dz / d * sp * dt; v.yaw += angDiff(v.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 1.6);
    if (!let_ && d < 5) { let_ = true; const P = { x: s.x, z: s.z, n: 18, t: 0, c: [] }; W.crates = W.crates || []; for (const o of [-2.2, 0, 2.2]) { const c = { s: null, x: s.x + o * s.dz * 0.6 + o * s.dx, z: s.z + o * s.dx * 0.6 + o * s.dz, y: 34, floor: 0.02, yaw: R(0, 6.28), t: 0, keep: true }; W.crates.push(c); P.c.push(c); } M.drops.push(P); addEvent(s.x, s.z, 12); } if (v.x > MAP + 300) v.state = 'gone'; };
  banner('Supply drop', `Food and water coming down on ${locName(s.x, s.z)}.`, s.x, s.z); return true;
}
function drops(step) {
  for (let k = M.drops.length - 1; k >= 0; k--) { const P = M.drops[k]; P.t += step; if (P.t < 8) continue; addNoise(P.x, P.z, 160, 2);
    if (!P.called) { P.called = true; let n = 0; const to = { kind: 'point', x: P.x, z: P.z, r: 9, name: 'the drop' }; around(P.x, P.z, 190, (b) => { if (n < 7 && b.occ > 3 && b.inf <= 0 && !b.strong && !b.station && !b.shelter && Math.random() < 0.75) { n++; P.g = P.g || []; const g = setOut(b, RI(1, 3), 'point', to, { wait: 0, sp: R(2.6, 3.3), words: false }); if (g) P.g.push([g, b]); } }); const g = gatherStreet(P.x, P.z, 70, 8, 'point', to, { wait: 0, sp: 3 }); if (g) P.g = (P.g || []).concat([[g, null]]); }
    for (const [g, b] of P.g || []) for (const m of g.mem) if (m.st === 'there' && !m.got && P.n > 0) { m.got = true; P.n--; LOOT.set(m.i, { what: pick(['crate', 'jugs', 'cans']), until: W.t + 120 }); if (Math.random() < 0.3) say(m.i, pick(['Grab what you can carry!', 'Leave some for the others!', 'Go, go, go!']), 2); if (b && b.dst === 0 && b.inf <= 0) { g.kind = 'home'; g.to = { kind: 'home', b, x: b.door.x, z: b.door.z, name: 'home' }; g.f = null; for (const q of g.mem) { q.st = 'go'; q.near = false; q.wasC = false; } } }
    P.c.forEach((c, q) => { if (P.n <= q * 6) c.keep = false; }); if (P.t > 110 || P.n <= 0) { for (const c of P.c) c.keep = false; for (const [g] of P.g || []) if (g.to.kind === 'point') g.t = 999; M.drops.splice(k, 1); } }
}

// ---------- nights ----------
function clockRate() { // the first hour minute by minute; after that a night takes about seven minutes and a day about six
  const r = CFG.tod !== 'dynamic' || W.phase < 4 ? 12 : W.night > 0.5 ? 108 : M.nights === 0 ? 30 : 118; if (Math.abs(r - W.clockRate) > 0.5) { W.clockRate += (r - W.clockRate) * 0.12; if (Math.abs(r - W.clockRate) < 1) W.clockRate = r; addRate(); }
}
function nights() {
  const n = alive(); if (!M.night && W.night > 0.55 && W.outbreakT >= 0) {
    M.night = true; if (W.phase >= 3) { M.nights++; M.atDusk = n; for (const h of W.hordes || []) { h.dwell = Math.min(h.dwell, 1); h.retT = Math.min(h.retT, 2); } banner(M.nights === 1 ? 'The first night' : M.nights === 2 ? 'The second night' : 'Another night', 'They are bolder in the dark. Stay in. Stay quiet.'); line(M.nights === 1 ? 'The first night falls' : 'Night falls again'); W.news = pick(['Sunset in San Aurelio. Officials: bar your doors, put out every light, and wait for morning.', 'Night has fallen. Do not open the door, whoever it sounds like.']); musicSting('horde'); after(20, () => bigHorde()); }
  } else if (M.night && W.night < 0.45) {
    M.night = false; if (M.nights > 0 && M.atDusk) { const lost = Math.max(0, M.atDusk - n); banner(`Morning, day ${M.nights + 1}`, `${fmt(n)} people made it through the night. ${fmt(lost)} did not.`); line(`Morning. ${fmt(lost)} people were lost in the night`); W.news = `Sunrise. ${fmt(n)} people are thought to be alive in the city.`; M.morning = W.t; W.lull = W.t + 55; after(28, () => { if (!pushOn() && W.phase >= 4 && n > 1500) startPush(); }); }
  }
}

// ---------- which one next ----------
const POOL = [ // name, from minute, weight, what, can it happen again
  ['fire', 5, 2, fireStorm, 3], ['gas', 6, 1.6, gasBlast, 2], ['heli', 7, 1.8, heliDown, 2], ['plane', 8.5, 1.7, planeDown, 1], ['dark', 11, 1.5, blackout, 1], ['horde', 8, 1.4, bigHorde, 4], ['siege', 9, 2, siege, 6], ['outside', 12, 1.1, fromOutside, 2], ['convoy', 10, 1.6, () => convoy(), 3], ['boats', 12, 1.4, () => boats(), 3], ['drop', 9, 0.9, supplyDrop, 3], ['walk', 13, 0.8, () => walkOut(), 3], ['shelter', 14, 2.2, shelterFalls, 3], ['link', 11, 1, () => link(), 4],
];
function next(m) {
  if (CFG.moments === false) return; const L = POOL.filter(([k, from, , , max]) => m >= from && k !== M.last && (M.done[k] || 0) < max); let sum = 0; for (const p of L) sum += p[2] / (1 + (M.done[p[0]] || 0) * 1.5);
  for (let k = 0; k < 6 && L.length; k++) { let r = Math.random() * sum, p = L[0]; for (const q of L) { r -= q[2] / (1 + (M.done[q[0]] || 0) * 1.5); if (r <= 0) { p = q; break; } } if (p[3]()) { M.done[p[0]] = (M.done[p[0]] || 0) + 1; M.last = p[0]; return true; } } return false;
}
export const cause = { fire: fireStorm, gasmain: gasBlast, heli: heliDown, plane: planeDown, dark: blackout, shelter: shelterFalls, siege, big: bigHorde, outside: fromOutside, drop: supplyDrop, push: startPush, convoy, boats, walk: walkOut, link };

// ---------- how it ends (and then goes on) ----------
function ends(m) {
  if (M.over || W.ended || W.outbreakT < 0 || m < 4) return; const n = alive(), f = n / Math.max(1, D.pop), z = S.zombies + S.indoorZ, X = W.stats, out = (X.escaped || 0) + (X.evacuated || 0);
  if (f < 0.13 || m > 33 && f < 0.34 || m > 24 && f < 0.18) over('San Aurelio has fallen', `${fmt(n)} people are still alive somewhere in the city. ${fmt(out)} got out. There is nobody left to come for the rest.`);
  else if (m > 31 && f >= 0.34 && !M.night && M.morning && W.t - M.morning > 20 || m > 38) over('San Aurelio is still standing', `${fmt(n)} people held on. ${fmt(z)} infected are still out there, and the city has not given up.`);
}
function over(title, sub) { M.over = true; W.over = { title, sub, clock: W.clock, t: W.t + 7 }; line(title); W.banner = { text: title, sub, t: 7 }; W.news = title.includes('fallen') ? 'SAN AURELIO HAS FALLEN. This station will stay on the air as long as there is power.' : 'SAN AURELIO IS STILL STANDING. Relief columns are being organised outside the city.'; }

export function updateMoments(dt) {
  T += dt; if (T < 0.5) return; const step = T; T = 0; if (!M) return;
  for (let k = timers.length - 1; k >= 0; k--) { timers[k][0] -= step; if (timers[k][0] <= 0) timers.splice(k, 1)[0][1](); }
  burnOn(step); drops(step); clockRate(); nights(); if (W.outbreakT < 0 || W.ended) return; const m = minutes(); ends(m);
  if (W.phase < 3) return; // gone quiet? then it's somebody else's turn
  if (CFG.moments !== false && !M.over && W.t > (W.lull || 0) && S.zombies < presence(m)) { M.thin = (M.thin || 0) + step; if (M.thin > 35 && W.t > (M.outT || 0) && (M.out || 0) < 4 && fromOutside()) { M.out = (M.out || 0) + 1; M.outT = W.t + 130; M.thin = 0; M.next = Math.max(M.next || 0, W.t + 50); } } else M.thin = 0;
  if (!M.next) M.next = W.t + R(60, 95); if (W.t > M.next) { M.next = W.t + (next(m) ? R(80, 125) : 20) * (M.over ? 2 : 1); }
}
