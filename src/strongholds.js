// Survivor strongholds. A group closes off the front of one building with scrap and parked cars, puts its armed people on
// the roof and waits. If it lasts, it grows: a wall round the whole plot, with people living inside it. They send small groups
// out for food and bullets, take strangers in, argue, run short, and are sieged by the hordes their own shooting draws.
// The wall gives at one spot, they fall back into the building, and lose it floor by floor. You can drop supplies, send
// soldiers or call a helicopter. fort.js builds the walls; this file is the story.
import { offRoof, callUp, killInfected, sendOut } from './indoor.js';
import { W, addNoise, addEvent, roofY } from './state.js';
import { musicSting, musicHope } from './music.js';
import { nearestPed, C, MAP, locName, insideBuilding } from './city.js';
import { A, ST, RO, MD, FIELD, customField, zgrid, grid, kill, makeVehicle, V, missPoint, KEPT, setTrapped, steerTo, move, walkGraph, startEnter, startFlee, say, zombiesNear } from './sim.js';
import { radio, sendUnit, troubleFrom } from './response.js';
import { fx_tracer, fx_spurt, fx_blood, fx_dust } from './render.js';
import { sfx } from './audio.js';
import { toolClip, TOOLC } from './acts.js';
import { useOf } from './interiors.js';
import { LOOT, RAID } from './unrest.js';
import { places, arm, shootNear, walkToDoor } from './places.js';
import { pidFromBuilding, insideOf } from './persons.js';
import { build, plan, canGrow, grow, place, finish, repairOne, mendWalls, leaveFort, passage, gateTick, homeField, way, within, claimWork, postGuards, fallenBars } from './fort.js';
import { R, RI, pick, angDiff } from './util.js';

const NAMES = {
  tower: ['Meridian Tower', 'Pacific Trust Building', 'Harbor Life Tower', 'the Aurelio Plaza offices'],
  mid: ['Hotel Valencia', 'the Grand Ave Apartments', 'St. Brigid\'s Church', 'the Arroyo Lofts', 'Metro Hardware', 'the Old Courthouse', 'Lincoln High School', 'the Third St Laundry'],
};
let tick = 0, spawnT = 0, total = 0, rescueT = 0, chatT = 0;
export function resetStrongholds() { setTrapped(shutBehind); W.strong = []; W.crates = []; KEPT.clear(); for (const b of C.buildings) { b.strong = null; b.fort = null; } tick = 0; spawnT = 12; total = 0; rescueT = 90; chatT = 0; }

const cx = (b) => (b.x0 + b.x1) / 2, cz = (b) => (b.z0 + b.z1) / 2;
const nameOf = (s) => s.name, Name = (s) => s.name[0].toUpperCase() + s.name.slice(1), live = (s) => !s.fallen && !s.done;
export const headcount = (s) => s.b.occ + s.yard.length + s.runs.reduce((n, r) => n + r.mem.length, 0);
// every stronghold ties its own colour round its people's arms
const HUES = [['#c98f2e', [0.72, 0.44, 0.1]], ['#a8452f', [0.56, 0.13, 0.08]], ['#4d8584', [0.12, 0.36, 0.36]], ['#d8cdb4', [0.8, 0.74, 0.6]], ['#7f8f45', [0.32, 0.4, 0.12]], ['#48678c', [0.1, 0.2, 0.42]]]; let hueN = 0;
const note = (s, text) => { s.log.unshift({ clock: W.clock, text }); if (s.log.length > 7) s.log.pop(); };
const useUp = 0.011; // food one person gets through in a second
export const foodLeft = (s) => Math.min(1, s.food / Math.max(30, headcount(s) * useUp * 340)), ammoLeft = (s) => Math.min(1, s.ammo / 420);

// ---------- where they form ----------
function candidates() {
  const out = [];
  for (const b of C.buildings) {
    const k = b.place && b.place.kind;
    if (!b.draw || !b.door || b.channel || b.shelter || b.collapsed || b.burn > 0 || b.strong || b.style === 4 || b.hospital || b.station || k === 'fire' || b.dst !== 0 || b.inf !== 0 || b.occ < (k ? 8 : 18) || W.strong.some((s) => Math.hypot(cx(s.b) - cx(b), cz(s.b) - cz(b)) < 220)) continue;
    const p = plan(b); if (!p) continue;
    out.push({ b, q: Math.min(60, b.occ) + (k ? 45 : 0) + (p.sides >= 2 ? 30 : 0) + p.sides * 6 - Math.max(0, p.long - 170) * 0.5 - Math.max(0, b.h - 30) * 0.6 - zombiesNear(b.door.x, b.door.z, 40) * 3 - Math.max(0, troubleFrom(b.door.x, b.door.z) - 320) * 0.25 + Math.random() * 25 });
  }
  return out.sort((a, c) => c.q - a.q);
}
export function makeStronghold(b) {
  const used = new Set(W.strong.map((s) => s.name)), pool = (b.h > 40 ? NAMES.tower : NAMES.mid).filter((n) => !used.has(n)), k = b.place && b.place.kind;
  const name = b.hospital || k ? b.name : pool.length ? pick(pool) : `the building on ${locName(b.door.x, b.door.z)}`, ammo0 = RI(200, 340) + (k === 'guns' ? 240 : 0);
  const food0 = Math.max(40, b.occ * useUp * R(230, 330)) + (k === 'market' ? 160 : 0);
  const hue = HUES[(hueN = (hueN || 0) + 1) % HUES.length], s = { b, name, hue: hue[0], col: hue[1], ammo0, armed: Math.max(2, Math.min(k === 'guns' ? 8 : 6, RI(2, 4) + Math.floor(b.occ / 45) + (k === 'guns' ? 2 : 0))), ammo: ammo0, food: food0, food0, born: W.t, fallen: false, saved: 0, heli: null, low: false, out: false, done: false, killed: 0,
    stage: 1, state: 'calm', yard: [], runs: [], guards: [], log: [], runT: R(70, 115), troubleT: R(110, 170), hungry: 0, floors: 0, lostF: 0, holdT: 0, near: 0, calmT: 0, helpT: {} };
  b.strong = s; b.name = name; b.barr = 1; b.dmax = Math.max(b.dmax || 0, 320); b.dhp = b.dmax; s.floors = Math.max(1, Math.min(6, Math.round(b.h / 3.5)));
  W.strong.push(s); total++; build(s); if (s.fort) s.fort.isIn = (x, z) => inYard(s, x, z); postGuards(s, s.armed, () => pidFromBuilding(b));
  note(s, `${b.occ} people shut themselves in and closed off the front door.`);
  radio('CB', pick([
    `This is ${name}, on ${locName(b.door.x, b.door.z)}. We have ${b.occ} people and ${s.armed} guns. We've closed off the front. We're holding.`,
    `Anyone hearing this: ${name} is a safe place. ${b.occ} of us, ${s.armed} on the roof with guns. Come to the gate and keep your hands where we can see them.`,
  ]));
  addEvent(b.door.x, b.door.z, 3); return s;
}

// ---------- the people on the roof ----------
function shoot(s, dt) {
  const b = s.b, ry = roofY(b.h) + 0.7;
  for (const g of s.guards) {
    g.cd -= dt; if (g.fire > 0) g.fire -= dt; const deck = g.post.deck, reach = deck ? 24 : 34;
    if (g.t >= 0 && (A.st[g.t] !== ST.ZOMBIE || (A.x[g.t] - g.x) ** 2 + (A.z[g.t] - g.z) ** 2 > (reach + 6) ** 2)) g.t = -1;
    if (g.t < 0 && s.ammo > 0 && (g.look = (g.look || 0) - dt) <= 0) {
      g.look = R(0.25, 0.6); let bd = reach * reach; // whoever is closest to getting in
      zgrid.query(g.x, g.z, reach, (j) => { if (A.st[j] !== ST.ZOMBIE || A.entT[j] > 0) return; const dx = A.x[j] - g.x, dz = A.z[j] - g.z, d2 = dx * dx + dz * dz; if (d2 > reach * reach || !deck && dx * g.post.nx + dz * g.post.nz < -2) return; const q = d2 * (A.bar[j] >= 0 || A.pound[j] > 0 ? 0.35 : 1) * (0.7 + Math.random() * 0.6); if (q < bd) { bd = q; g.t = j; } });
    }
    if (g.t < 0) { // keeping watch
      const w = Math.sin(W.t * 0.23 + g.role * 40) * 0.8; g.h += angDiff(g.h, g.post.h + w) * Math.min(1, dt * 2); g.clip = s.near > 0 ? 'aimR' : s.ammo > 0 ? 'guardR' : 'aimR'; continue;
    }
    const t = g.t, x = A.x[t], z = A.z[t]; g.h += angDiff(g.h, Math.atan2(x - g.x, z - g.z)) * Math.min(1, dt * 7); g.clip = g.fire > 0 ? 'fireR' : 'aimR';
    if (g.cd > 0 || s.ammo <= 0) continue; g.cd = R(1.1, 2.6); g.fire = 0.16; s.ammo--; W.shotRate = (W.shotRate || 0) + 1;
    const d = Math.hypot(x - g.x, z - g.z), hit = Math.random() < 0.68 - d * 0.009, [tx, tz] = hit ? [x, z] : missPoint(g.x, g.z, x, z);
    fx_tracer(g.x + Math.sin(g.h) * 0.8, g.z + Math.cos(g.h) * 0.8, tx, tz, 1, 0.75, 0.4, deck ? 3.1 : ry); sfx(Math.random() < 0.35 ? 'shotgun' : 'rifle', g.x, g.z, 0.75); addNoise(g.x, g.z, 130, 1.2);
    if (hit) { fx_spurt(x, z); fx_blood(x, z, 0.5); if (Math.random() < 0.42) { W.stats.headshots++; kill(t, 'headshot', true); s.killed++; g.t = -1; } else { A.hp[t] -= 32; A.hitT[t] = 0.45; A.stun[t] = Math.max(A.stun[t], 0.15); if (A.hp[t] <= 0) { kill(t, 'shot'); s.killed++; g.t = -1; } } }
  }
}

// ---------- the people in the yard ----------
const mine = (i, m) => A.pid[i] === m.pid && A.st[i] === ST.ALIVE;
const drop = (l, m) => { const k = l.indexOf(m); if (k >= 0) l.splice(k, 1); };
function comeOut(s) {
  const b = s.b; if (b.occ < 5) return;
  sendOut(b, 0, -1, (j) => { if (!live(s) || A.brain[j]) return; const m = { pid: A.pid[j], i: j, job: null, wait: R(0, 2), t: 0 }; s.yard.push(m); A.mode[j] = MD.IDLE; A.tm[j] = 5; A.panic[j] = 0; KEPT.set(j, (i, dt) => yardStep(s, m, i, dt)); });
}
// somebody who was only walking past when the wall closed round them. Most are glad of it; the rest are let out at the gate
const inYard = (s, x, z) => { const F = s.fort; if (!F || !F.p || !F.gate || F.left) return false; if (F.stage >= 1.5) { const q = F.p.ring; if (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1) return F.stage === 2 || within2(s, x, z); return false; } return within2(s, x, z); };
const within2 = (s, x, z) => { const F = s.fort, d = s.b.door, u = (x - d.wx) * d.nx + (z - d.wz) * d.nz, v = Math.abs((x - d.wx) * d.nz - (z - d.wz) * d.nx); return u > -0.4 && u < F.out && v < F.half * 3 + 1.6; };
function takeIn(s, i) {
  if (A.st[i] !== ST.ALIVE || s.yard.some((m) => m.i === i && m.pid === A.pid[i])) return false; const civ = A.role[i] === RO.CIV && !RAID.has(i) && !A.brain[i];
  if (A.field[i] === FIELD.CUSTOM) { customField.delete(i); A.field[i] = 0; } A.tgt[i] = -1;
  if (civ && !LOOT.has(i) && headcount(s) < 95 && Math.random() < 0.75) {
    const m = { pid: A.pid[i], i, job: null, wait: R(0, 3), t: 0, home: Math.random() < 0.5 }; s.yard.push(m); if (m.home) A.panic[i] = 0; A.mode[i] = MD.IDLE; A.tm[i] = 5; KEPT.set(i, (q, dt) => yardStep(s, m, q, dt));
    if (Math.random() < 0.3) say(i, pick(['So this is home now.', 'Can I stay? Please?', 'Thank God. A wall.', 'I\'ll work. I\'ll do anything.', 'I just wanted to get to my car...']), 2.4); return true;
  }
  const pid = A.pid[i], role = A.role[i], F = s.fort; if (Math.random() < 0.4) say(i, civ ? pick(['Let me out. My family\'s out there.', 'Open the gate, please.']) : 'Open it up. We\'re coming out.', 2.2); let t = 0;
  KEPT.set(i, (q, dt) => { t += dt; if (A.pid[q] !== pid || A.role[q] !== role || !live(s) || F.left || F.gate.state === 'down' || t > 40 || !inYard(s, A.x[q], A.z[q]) && Math.hypot(A.x[q] - F.go[0], A.z[q] - F.go[1]) < 1) { KEPT.delete(q); if (civ) { A.mode[q] = MD.WALK; A.nd[q] = -1; } else { A.mode[q] = MD.IDLE; A.tm[q] = 0.5; } return true; }
    const gd = Math.hypot(A.x[q] - F.gi[0], A.z[q] - F.gi[1]), out = inYard(s, A.x[q], A.z[q]); if (gd < 3) { F.knock = W.t + 1; t = Math.min(t, 30); } A.mode[q] = MD.WALK;
    if (out && gd > 0.9 && !(A.gx[q] === -7)) { const [gx, gz] = way(s, A.x[q], A.z[q], F.gi[0], F.gi[1]); steerTo(q, gx, gz, 1.8, dt); } else { A.gx[q] = -7; steerTo(q, F.go[0], F.go[1], F.gate.state === 'open' || !out ? 1.8 : 0, dt); } move(q, dt); return true; });
  return true;
}
const shutIn = (s) => { const q = s.fort.p.ring; grid.query((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, Math.hypot(q.x1 - q.x0, q.z1 - q.z0) / 2 + 1, (i) => { if (A.st[i] === ST.ALIVE && !(A.downT[i] > 0) && !(A.entT[i] > 0) && inYard(s, A.x[i], A.z[i]) && !insideBuilding(A.x[i], A.z[i], 0)) takeIn(s, i); }); };
const shutBehind = (i) => {
  for (const s of W.strong || []) { // one of their own, cut off from the job or on the wrong side of the wall
    const m = live(s) && s.yard.find((q) => q.i === i && q.pid === A.pid[i]); if (!m) continue;
    if (inYard(s, A.x[i], A.z[i])) { if (m.job && m.job.put) for (const q of m.job.put) q.by = null; if (m.job) { m.job = null; m.wait = R(1, 3); LOOT.delete(i); if (Math.random() < 0.4) m.home = true; } return true; }
    if (m.job && m.job.put) for (const q of m.job.put) q.by = null; KEPT.delete(i); LOOT.delete(i); drop(s.yard, m); A.mode[i] = MD.HIDE; A.tgt[i] = s.b.id; A.tm[i] = 0; return true;
  }
  for (const s of W.strong || []) if (live(s) && inYard(s, A.x[i], A.z[i])) return takeIn(s, i); return false; };
function yardStep(s, m, i, dt) {
  const quit = () => { KEPT.delete(i); drop(s.yard, m); LOOT.delete(i); if (m.job && m.job.put) for (const q of m.job.put) q.by = null; };
  if (!mine(i, m)) { quit(); return true; }
  const b = s.b, F = s.fort; m.t += dt; A.mode[i] = MD.IDLE; A.tm[i] = 2; A.panic[i] = s.state === 'calm' ? 0 : 0.6;
  if (zombiesNear(A.x[i], A.z[i], 3.2) && s.state !== 'calm' && !m.home || !live(s)) { if (b.inf > 0 || !live(s) || b.dst !== 0) { quit(); A.mode[i] = MD.FLEE; let j = -1; zgrid.query(A.x[i], A.z[i], 6, (q) => { j = q; return true; }); startFlee(i, j >= 0 ? A.x[j] : A.x[i] + 1, j >= 0 ? A.z[j] : A.z[i]); return true; } m.home = true; }
  if (s.state !== 'calm' || s.heli && s.heli.phase === 'load') m.home = true; // everybody inside
  if (m.home) {
    if (m.job && m.job.put) for (const q of m.job.put) q.by = null; m.job = null; LOOT.delete(i); TOOLC.delete(i); const d = Math.hypot(A.x[i] - b.door.x, A.z[i] - b.door.z);
    if (d < 1.5 && b.dst === 0) { quit(); startEnter(i, b); return true; }
    if (b.dst !== 0) { quit(); return true; }
    const [gx, gz] = way(s, A.x[i], A.z[i], b.door.x, b.door.z); steerTo(i, gx, gz, s.state === 'calm' ? 1.5 : 3.4, dt); move(i, dt); return true;
  }
  if (!m.job) {
    m.wait -= dt; if (m.wait > 0) { steerTo(i, A.x[i], A.z[i], 0, dt); move(i, dt); return true; }
    const put = claimWork(F, m, A.x[i], A.z[i]); // something to build comes first
    if (put) { const q = put[0]; m.job = { put, x: q.x - q.nx * 1.1, z: q.z - q.nz * 1.1, h: Math.atan2(q.nx, q.nz), t: 0 }; LOOT.set(i, { what: 'plank', until: W.t + 60 }); }
    else if (F.spots.length && Math.random() < 0.85) { const sp = pick(F.spots.filter((q) => !q.by || q.by.job !== q.job)) || pick(F.spots); m.job = { x: sp.x, z: sp.z, h: sp.h, c: sp.c, dur: R(9, 26), t: 0 }; sp.by = m; sp.job = m.job; }
    else { m.home = m.t > 40 && Math.random() < 0.4; m.wait = R(1, 4); return true; }
  }
  if (s.stage < 2 && F.gate && !(s.near > 0) && Math.hypot(A.x[i] - F.g[0], A.z[i] - F.g[1]) < 2.8) F.want = W.t + 0.8; // builders in and out by the gate
  const j = m.job, d = Math.hypot(A.x[i] - j.x, A.z[i] - j.z); j.t += dt;
  if (d > 0.7 && !j.on) {
    if (j.t > 26) { if (j.put) { for (const q of j.put) place(s, q); LOOT.delete(i); } m.job = null; m.wait = 1; return true; } // couldn't get there
    const [gx, gz] = way(s, A.x[i], A.z[i], j.x, j.z); steerTo(i, gx, gz, j.put ? 2.1 : 1.25, dt); move(i, dt); return true;
  }
  if (!j.on) { j.on = true; j.end = W.t + (j.put ? j.put.length * 1.3 + 0.6 : j.dur); LOOT.delete(i); toolClip(i, j.put ? 'hammer' : j.c, j.put ? j.put.length * 1.3 + 0.6 : j.dur); }
  if (j.put && j.put.length && W.t > (j.next || 0)) { j.next = W.t + 1.3; const q = j.put.shift(); place(s, q); fx_dust(q.x, q.z, 0.3); }
  steerTo(i, A.x[i], A.z[i], 0, dt); move(i, dt, j.h); if (j.put && Math.random() < dt * 2) sfx('woodHit', A.x[i], A.z[i], 0.4);
  if (W.t > j.end) { m.job = null; m.wait = R(0.3, 2); if (!j.put && Math.random() < 0.25 && m.t > 60) m.home = true; }
  return true;
}

// ---------- going out for food and bullets ----------
function chooseShop(s) {
  const b = s.b, need = ammoLeft(s) < foodLeft(s) ? 'guns' : 'market'; let best = null, bq = -1e9;
  for (const q of C.buildings) {
    if (q === b || !q.draw || !q.door || q.channel || q.collapsed || q.burn > 0 || q.strong || q.pickedT > W.t) continue; const k = q.place && q.place.kind; if (k === 'fire' || k === 'police' || k === 'hq' || k === 'hospital') continue;
    const u = k === 'guns' || k === 'market' ? k : useOf(q); if (u !== 'guns' && u !== 'market' && u !== 'shop' && u !== 'restaurant') continue;
    const d = Math.hypot(q.door.x - b.door.x, q.door.z - b.door.z); if (d > 310) continue;
    const v = (u === need ? 170 : u === 'guns' || u === 'market' ? 60 : 0) - d * 0.6 - (q.inf > 0 ? 90 + q.inf * 6 : 0) - zombiesNear(q.door.x, q.door.z, 25) * 12 + Math.random() * 40; if (v > bq) { bq = v; best = q; }
  }
  return best;
}
function startRun(s) {
  const b = s.b, to = chooseShop(s); if (!to) return false; const n = Math.min(4, Math.max(2, RI(2, 4)), b.occ - 5); if (n < 2) return false;
  const r = { s, to, kind: to.place ? to.place.kind : useOf(to), mem: [], sent: n, back: 0, lost: 0, st: 'out', t: 0, went: false }; s.runs.push(r); to.pickedT = W.t + 120;
  for (let k = 0; k < n; k++) sendOut(b, 0, -1, (j) => { if (r.over || A.brain[j]) { r.sent--; return; } const m = { pid: A.pid[j], i: j, st: 'out', t: 0 }; r.mem.push(m); r.went = true; if (s.ammo > 30 && r.mem.length < 3) { arm(j, 14); s.ammo -= 12; } KEPT.set(j, worn(r, (i, dt, see) => runStep(r, m, i, dt, see))); });
  const what = r.kind === 'guns' ? 'ammunition' : 'food', at = to.place ? to.name : `the shops on ${locName(to.door.x, to.door.z)}`; r.what = what;
  note(s, `${n} people went out for ${what}, to ${at}.`); radio('CB', `${Name(s)}: we're sending ${n} out for ${what}. If you see people with guns near ${at}, they're ours. Don't shoot.`, true); return true;
}
const worn = (r, f) => { f.col = r.s.col; f.run = r; return f; }; // (people.js puts the colour on them)
function runStep(r, m, i, dt, see) {
  const s = r.s, b = s.b, F = s.fort, gone = (how) => { KEPT.delete(i); drop(r.mem, m); if (how === 'lost') r.lost++; };
  if (!mine(i, m)) { gone('lost'); return true; }
  if (!live(s) || b.inf > 0 && m.st === 'back' && b.dst !== 0) { gone('lost'); A.mode[i] = MD.WALK; A.field[i] = 0; customField.delete(i); return true; } // nothing to go home to
  m.t += dt; A.panic[i] = 0.25; const x = A.x[i], z = A.z[i], out = F.p ? F.go : [b.door.x + b.door.nx * 3, b.door.z + b.door.nz * 3];
  if (see) { const zn = zombiesNear(x, z, 8); m.zn = zn; if (zn >= 4 && Math.random() < 0.22 || zn >= 9) { gone('lost'); A.panic[i] = 1; let j = -1, bd = 1e9; zgrid.query(x, z, 8, (q) => { const d = (A.x[q] - x) ** 2 + (A.z[q] - z) ** 2; if (d < bd) { bd = d; j = q; } }); A.mode[i] = MD.FLEE; startFlee(i, j >= 0 ? A.x[j] : x + 1, j >= 0 ? A.z[j] : z); return true; } } // scattered: they may never find their way back
  if (A.weap[i] && A.ammo[i] > 0 && shootNear(i, 14, 0.55) && m.zn < 3) { A.mode[i] = MD.IDLE; steerTo(i, x, z, 0, dt); move(i, dt, A.h[i]); return true; }
  const sp = (m.zn ? 3.1 : m.st === 'back' && LOOT.has(i) ? 2.0 : 2.5) * (A.hp[i] < 50 ? 0.7 : 1);
  if (m.st === 'out') { // through the gate
    if (F.p) F.want = W.t + 0.2; steerTo(i, out[0], out[1], 1.6, dt, 0.05); move(i, dt); A.mode[i] = MD.WALK;
    if (Math.hypot(x - out[0], z - out[1]) < 1.1 || m.t > 14) { m.st = 'go'; m.t = 0; walkToDoor(i, r.to); } return true;
  }
  const D = m.st === 'go' ? r.to.door : { x: out[0], z: out[1] }, d = Math.hypot(x - D.x, z - D.z);
  if (m.st === 'home') {
    F.want = W.t + 0.2; const u = F.p ? (x - F.g[0]) * b.door.nx + (z - F.g[1]) * b.door.nz : -9, to = u > -1.1 ? F.gi : [b.door.x, b.door.z]; steerTo(i, to[0], to[1], sp, dt, 0.05); move(i, dt); A.mode[i] = MD.WALK;
    if (Math.hypot(A.x[i] - b.door.x, A.z[i] - b.door.z) < 1.4 && b.dst === 0) { const had = LOOT.has(i); LOOT.delete(i); KEPT.delete(i); drop(r.mem, m); if (m.guest) r.guests = (r.guests || 0) + 1; else { r.back++; if (had) { if (r.kind === 'guns') { s.ammo += RI(55, 90); s.armed = Math.min(10, s.armed + (Math.random() < 0.5 ? 1 : 0)); } else { s.food += R(34, 58); s.ammo += RI(0, 14); } } } if (A.bite[i] > 0) r.bitten = true; startEnter(i, b); }
    return true;
  }
  if (d < 9 || m.t > 100) {
    if (m.t > 160) { gone('lost'); A.mode[i] = MD.WALK; return true; }
    steerTo(i, D.x, D.z, sp, dt, 0.05); move(i, dt); A.mode[i] = MD.WALK;
    if (d < 1.5) { if (m.st === 'back') { m.st = 'home'; m.t = 0; } else if (r.to.dst === 0 || r.to.inf === 0) { KEPT.delete(i); customField.delete(i); A.field[i] = 0; m.st = 'in'; m.i = -1; startEnter(i, r.to); r.inT = W.t; } else { m.st = 'back'; m.t = 0; } }
    return true;
  }
  if (A.field[i] !== FIELD.CUSTOM || A.mode[i] !== MD.WALK) { if (m.st === 'go') walkToDoor(i, r.to); else { const f = homeField(F.p ? F : (F.go = out, F)); if (f) { customField.set(i, { f, b: -1 }); A.mode[i] = MD.WALK; A.field[i] = FIELD.CUSTOM; A.nd[i] = -1; A.pv[i] = -1; } } }
  if (m.st === 'back' && see && !m.guest && r.mem.length < r.sent + 4 && Math.random() < 0.06) grid.query(x, z, 9, (j) => { // strangers on the way
    if (A.st[j] !== ST.ALIVE || A.role[j] !== RO.CIV || KEPT.has(j) || RAID.has(j) || A.brain[j] || A.entT[j] > 0 || A.downT[j] > 0 || A.climbT[j] > 0) return; const g = { pid: A.pid[j], i: j, st: 'back', t: 0, guest: true }; r.mem.push(g); KEPT.set(j, worn(r, (q, h, sn) => runStep(r, g, q, h, sn))); say(i, pick(['Come with us. We have a place.', 'This way. Stay close.', 'We\'ve got walls. Come on.']), 1.8); return true;
  });
  if (!walkGraph(i, dt, sp)) { gone('lost'); return false; } move(i, dt); return true;
}
// what the sign over a group says, and the way it is walking
export function runSays(r) {
  const on = r.mem.filter((m) => m.i >= 0), n = r.mem.length, to = r.to.place ? r.to.name : `shops on ${locName(r.to.door.x, r.to.door.z)}`; if (!n) return null; const inside = on.length === 0;
  let x = 0, z = 0, zn = 0, load = 0; for (const m of on) { x += A.x[m.i] / on.length; z += A.z[m.i] / on.length; zn = Math.max(zn, m.zn || 0); if (LOOT.has(m.i)) load++; } if (inside) { x = r.to.door.x; z = r.to.door.z; }
  const back = on.some((m) => m.st === 'back' || m.st === 'home'), who = n === 1 ? 'one of them' : `${n} people`, sub = inside ? `${who} inside ${to}` : zn >= 2 ? `${who}, infected on them` : back ? (load ? `${who}, bringing back ${r.what}` : `${who}, heading home`) : `${who}, going for ${r.what}`;
  if (!(r.rT > W.t)) { r.rT = W.t + 1; const m = on[0], F = m && customField.get(m.i); r.route = []; if (F && F.f && A.field[m.i] === FIELD.CUSTOM) { let q = nearestPed(A.x[m.i], A.z[m.i]); for (let k = 0; q >= 0 && k < 90; k++) { r.route.push([C.ped[q].x, C.ped[q].z]); let b = -1, v = F.f[q]; for (const e of C.ped[q].nb) if (F.f[e] < v) { v = F.f[e]; b = e; } q = b; } if (!back) r.route.push([r.to.door.x, r.to.door.z]); else r.route.push([s_(r).door.x, s_(r).door.z]); } }
  return { x, z, sub, hot: zn >= 2, back, route: r.route, pid: on.length ? A.pid[on[0].i] : -1 };
}
const s_ = (r) => r.s.b;
function updateRun(s, r, step) {
  r.t += step; const to = r.to, ins = r.mem.filter((m) => m.st === 'in');
  if (ins.length && (W.t - r.inT > (r.stay || (r.stay = R(8, 15))) || to.inf > 0)) for (const m of ins) {
    drop(r.mem, m); if (insideOf(m.pid) !== to.id) { r.lost++; continue; }
    if (!sendOut(to, 0.1, m.pid, (j) => { const q = { pid: A.pid[j], i: j, st: 'back', t: 0 }; if (!live(s)) return; r.mem.push(q); arm(j, 8); A.mode[j] = MD.WALK; LOOT.set(j, { what: r.kind === 'guns' ? 'crate' : pick(['crate', 'jugs', 'cans']), until: W.t + 200 }); KEPT.set(j, worn(r, (i, dt, see) => runStep(r, q, i, dt, see))); })) r.lost++; else r.wait = W.t + 8;
  }
  for (const m of r.mem.slice()) if (m.i >= 0 && !mine(m.i, m)) { KEPT.delete(m.i); drop(r.mem, m); r.lost++; }
  if ((r.went && !r.mem.length && !(r.wait > W.t) || r.t > 260) && !r.over) {
    r.over = true; for (const m of r.mem) if (m.i >= 0) { KEPT.delete(m.i); A.mode[m.i] = MD.WALK; } drop(s.runs, r); s.runT = Math.max(s.runT, foodLeft(s) < 0.4 ? R(12, 25) : R(30, 60)); const n = r.sent, g = r.guests || 0; if (n <= 0) return;
    const more = g ? ` They brought ${g} ${g === 1 ? 'stranger' : 'strangers'} in with them.` : '';
    if (r.back <= 0) { note(s, `None of the ${n} who went out came back.`); radio('CB', `${Name(s)}: has anybody seen our people? ${n} of them. They should have been back by now.`); }
    else if (r.back < n) { note(s, `${r.back} of ${n} came back with ${r.what}.${more}`); radio('CB', `${Name(s)}: ${r.back} came back. ${n} went out.${more}`); }
    else { note(s, `Everyone came back with ${r.what}.${more}`); radio('CB', `${Name(s)}: they're back, all ${n}, with ${r.what}.${more}`, true); }
    if (r.bitten && !s.b.sc) s.secret = W.t; else if (Math.random() < 0.13 + g * 0.05) { s.b.pend.push({ pid: -1, t: R(18, 45) }); s.secret = W.t; }
  }
}

// ---------- trouble from inside ----------
function trouble(s, step) {
  const b = s.b, n = headcount(s); s.food = Math.max(0, s.food - n * useUp * step + (s.stage === 2 ? 0.12 * step : 0)); // (the beds in the yard help a little)
  if (s.secret && b.inf > 0 && b.dst === 0) { s.secret = 0; note(s, 'Someone had been bitten and hid it. They turned inside.'); radio('CB', pick([`${Name(s)}: she was bitten. She never told anybody. She's... they're in here with us.`, `${Name(s)}: one of the ones who came back was bitten! It's inside! It's inside the walls!`])); }
  if (s.food <= 0) {
    s.hungry += step; if (s.hungry > 26 && b.occ > 6 && s.state === 'calm') {
      s.hungry = R(-16, 0); const k = Math.min(b.occ - 4, RI(3, 6)); leaveWith(s, k); if (!s.saidFood) { s.saidFood = true; radio('CB', `${Name(s)}: there's nothing left to eat. People are leaving. I can't blame them.`); } note(s, `No food left. ${k} people walked out.`);
    }
  } else if (s.food > 25) { s.hungry = 0; s.saidFood = false; }
  s.troubleT -= step; if (s.troubleT > 0 || s.state !== 'calm' || n < 12) return; s.troubleT = R(80, 140);
  const tense = (foodLeft(s) < 0.3 ? 0.35 : 0) + (ammoLeft(s) < 0.2 ? 0.2 : 0) + 0.12; if (Math.random() > tense) return;
  const k = Math.min(b.occ - 5, RI(4, 9)), gun = s.armed > 3 && Math.random() < 0.5; if (k < 3) return;
  if (gun) { s.armed--; s.ammo = Math.floor(s.ammo * 0.8); } leaveWith(s, k, gun); note(s, `An argument about ${foodLeft(s) < 0.4 ? 'the food' : 'who is in charge'}. ${k} left${gun ? ' and took a gun' : ''}.`);
  radio('CB', pick([`${Name(s)}: there was a fight. ${k} of them took their things and left. ${gun ? 'They took a gun.' : 'We let them go.'}`, `${Name(s)}: some people think they'll do better on their own. ${k} just walked out of the gate.`]));
}
export const noteOn = (s, text) => note(s, text);
export function leaveWith(s, k, gun, then = null) { // out of the gate with their bags, then they're on their own
  for (let q = 0; q < k; q++) sendOut(s.b, 0, -1, (j) => { if (A.brain[j]) return; const m = { pid: A.pid[j] }, F = s.fort, t0 = W.t; LOOT.set(j, { what: pick(['crate', 'jugs', 'cans']), until: W.t + 50 }); if (gun && q === 0) arm(j, 16); A.mode[j] = MD.WALK; if (!F.p) { if (then) then(j); return; } KEPT.set(j, (i, dt) => { if (!mine(i, m) || !live(s) || W.t - t0 > 14 || Math.hypot(A.x[i] - F.go[0], A.z[i] - F.go[1]) < 1.2) { KEPT.delete(i); if (then && mine(i, m)) then(i); return true; } F.want = W.t + 0.2; steerTo(i, F.go[0], F.go[1], 1.5, dt, 0.05); move(i, dt); return true; }); });
}

// rescue helicopter: fly in, hover over the roof, lift people off a few at a time, fly out east
function heliUpd(v, dt) {
  v.ry += dt * 25;
  const s = v.sh, b = s && s.b;
  const leaving = v.phase === 'out' || !b || s.fallen || b.occ <= 0;
  if (leaving && v.phase !== 'out') {
    v.phase = 'out';
    if (s) { s.heli = null; musicHope(); if (!s.fallen && b.occ > 0) radio('AIR', `Dustoff: full load from ${nameOf(s)}, ${v.load} aboard. ${b.occ} still on the roof. We'll be back.`); }
  }
  const tx = v.phase === 'out' ? MAP + 400 : cx(b), tz = v.phase === 'out' ? v.z : cz(b);
  const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz) || 1;
  const sp = Math.min(34, d * 0.7 + 2);
  v.x += (dx / d) * sp * dt; v.z += (dz / d) * sp * dt;
  if (d > 3) v.yaw += angDiff(v.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 1.5);
  v.y = W.cap + 14;
  if (Math.random() < dt * 0.8) addNoise(v.x, v.z, 120, 2, 0);
  if (v.phase === 'out') { if (v.x > MAP + 300) v.state = 'gone'; return; }
  if (d < 6) {
    if (v.phase !== 'load') { v.phase = 'load'; callUp(b, 24); radio('AIR', `Dustoff is over ${nameOf(s)}. Get to the roof, now.`); }
    v.loadT -= dt;
    if (v.loadT <= 0 && b.occ > 0) {
      v.loadT = R(1.6, 2.6);
      const n = offRoof(b, Math.min(RI(1, 3), v.cap - v.load));
      v.load += n; s.saved += n; W.stats.evacuated += n; W.stats.airlifted = (W.stats.airlifted || 0) + n;
      if (s.armed > b.occ) s.armed = b.occ; if (n && !v.told) { v.told = true; note(s, 'The first ones are off the roof.'); }
      if (v.load >= v.cap || b.occ <= 0) {
        v.phase = 'out'; s.heli = null;
        radio('AIR', b.occ <= 0 ? `Dustoff: everyone's off ${nameOf(s)}. ${v.load} aboard, heading east.` : `Dustoff: full load from ${nameOf(s)}, ${v.load} aboard. ${b.occ} still on the roof. We'll be back.`);
        if (b.occ <= 0) { s.done = true; closed(s); radio('CB', `${nameOf(s)}: ...they got us. They actually got us. Thank you. Thank you.`); }
      }
    }
  }
}

export function sendRescue(s, byPlayer = false) {
  if (!s || s.heli || s.fallen || s.done) return false;
  const v = makeVehicle('heli', 'air', MAP + 80, R(300, MAP - 300), -Math.PI / 2);
  v.state = 'air'; v.heli = 'rescue'; v.unit = -1; v.y = 120; v.col = [0.22, 0.27, 0.18];
  v.sh = s; v.upd = heliUpd; v.phase = 'in'; v.load = 0; v.cap = 20; v.loadT = 2;
  s.heli = v;
  radio('AIR', `Dustoff 1${RI(1, 9)}, inbound to ${nameOf(s)} for rooftop pickup. ${byPlayer ? 'Command priority.' : 'ETA two minutes.'}`);
  return true;
}

// ---------- what you can do for them ----------
// player tool: rescue whichever stronghold is closest to the click
export function rescueAt(x, z) {
  let best = null, bd = 260 * 260;
  for (const s of W.strong) { if (!live(s)) continue; const d = (cx(s.b) - x) ** 2 + (cz(s.b) - z) ** 2; if (d < bd) { bd = d; best = s; } }
  if (!best) {
    // no stronghold there: lift people off whatever building with survivors is under the cursor
    let bb = null, bbd = 80 * 80;
    for (const b of C.buildings) { if (!b.door || b.occ <= 0 || b.collapsed || b.channel) continue; const d = (cx(b) - x) ** 2 + (cz(b) - z) ** 2; if (d < bbd) { bbd = d; bb = b; } }
    if (!bb) return false; best = bb.strong || makeStronghold(bb);
  }
  return sendRescue(best, true);
}
export const canHelp = (s, k) => live(s) && (k === 'heli' ? !s.heli : !(s.helpT[k] > W.t));
export function help(s, k) {
  if (!canHelp(s, k)) return false; const b = s.b;
  if (k === 'heli') { note(s, 'A rescue helicopter is on its way.'); return sendRescue(s, true); }
  if (k === 'soldiers') { s.helpT.soldiers = W.t + 90; const g = s.fort.p ? s.fort.go : [b.door.x, b.door.z]; sendUnit('guard', g[0], g[1], 0, { fixed: true, name: s.name }); note(s, 'You sent soldiers. They are flying in.'); radio('CMD', `Guard squad to ${nameOf(s)}. Hold the gate for them.`); return true; }
  s.helpT.supplies = W.t + 60; const v = makeVehicle('heli', 'air', cx(b) - 260, cz(b) + R(-30, 30), Math.PI / 2); v.state = 'air'; v.heli = 'drop'; v.unit = -1; v.y = 34; v.col = [0.22, 0.27, 0.18]; v.sh = s; v.upd = dropUpd; radio('AIR', `Supply bird inbound to ${nameOf(s)}. Watch your heads.`); return true;
}
function dropUpd(v, dt) {
  v.ry += dt * 25; const s = v.sh, b = s.b, tx = v.let ? MAP + 400 : cx(b), tz = v.let ? v.z : cz(b), dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz) || 1, sp = v.let ? 34 : Math.min(34, d * 0.6 + 5);
  v.x += (dx / d) * sp * dt; v.z += (dz / d) * sp * dt; v.yaw += angDiff(v.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 1.6); v.y = 34;
  if (!v.let && d < 5) { v.let = true; W.crates = W.crates || []; for (const o of [-1.6, 1.6]) W.crates.push({ s, x: cx(b) + o + R(-1, 1), z: cz(b) + o * 0.6 + R(-1, 1), y: 32, floor: roofY(b.h) - 0.6, yaw: R(0, 6.28), t: 0 }); }
  if (v.x > MAP + 300) v.state = 'gone';
}
function updateCrates(dt) {
  for (const c of W.crates || []) {
    if (c.y > c.floor) { c.y = Math.max(c.floor, c.y - dt * 4.6); if (c.y <= c.floor) { const s = c.s; if (s && live(s)) { s.food += 70; s.ammo += 110; s.low = s.out = false; if (!(s.toldDrop > W.t - 20)) { s.toldDrop = W.t; note(s, 'Food and ammunition landed on the roof.'); radio('CB', `${Name(s)}: it's on the roof! Food, bullets... whoever sent that, thank you.`); } } } }
    else c.t += dt;
  }
  if (W.crates && W.crates.length) W.crates = W.crates.filter((c) => (c.s ? c.t < 40 : c.keep));
}

// ---------- the clock ----------
const HOLD = 9; // how many infected near the walls make it a siege
export function updateStrongholds(dt) {
  if (!W.strong) resetStrongholds();
  updateCrates(dt); for (const s of W.strong) if (live(s)) { shoot(s, dt); const F = s.fort, own = F.want > W.t; if (F.pass && F.pass.length) passage(F, F.stage === 1.5 && s.state === 'calm' && !(s.near > 0)); if (F.gate) gateTick(F, dt, (own || F.knock > W.t) && zombiesNear(F.g[0], F.g[1], 6) <= (own ? 2 : 0)); } // nobody opens it with the infected right there
  tick += dt; if (tick < 1) return; const step = tick; tick = 0;
  // new strongholds form once people understand what is happening
  if (W.phase >= 3 && !W.ended) {
    // one at a time, as it comes closer: nobody walls themselves in over trouble in a single building across town
    spawnT -= step; const n = W.strong.filter(live).length, room = W.phase >= 5 ? 5 : Math.max(0, Math.min(5, Math.floor((W.spread - 4) / 4), Math.floor((W.hit.size - 4) / 6)));
    if (spawnT <= 0 && n < room && total < 9) { spawnT = R(28, 60); const c = candidates(); if (c.length) makeStronghold(c[Math.min(c.length - 1, RI(0, 1))].b); }
  }
  for (const s of W.strong) if (live(s)) one(s, step);
  chatter(step);
  // command sends rescue flights for the ones that won't last much longer
  if (W.phase >= 4 && !W.ended) {
    rescueT -= step;
    if (rescueT <= 0) {
      rescueT = R(45, 80); const bad = (s) => (s.b.inf > 0 ? 3 : 0) + (s.state === 'breach' ? 2 : 0) + (s.out ? 2 : 0) + (s.food <= 0 ? 1 : 0) + (s.near > 60 ? 1 : 0) + (W.phase >= 6 ? 1 : 0);
      const l = W.strong.filter((s) => live(s) && !s.heli && bad(s) > 0).sort((a, b) => bad(b) - bad(a));
      if (l.length && V.filter((v) => v.heli === 'rescue' && v.state !== 'gone').length < 3) sendRescue(l[0]);
    }
  }
}
function one(s, step) {
  const b = s.b, F = s.fort, age = W.t - s.born;
  if (b.collapsed || b.burn > 0 && b.occ <= 0) { fall(s, `${nameOf(s)}... fire... we can't...`); return; }
  // how close are they, and has anything given way?
  const q = F.p ? F.p.ring : b; let near = 0, inside = 0; const hx = (q.x1 - q.x0) / 2 + 14, hz = (q.z1 - q.z0) / 2 + 14, mx = (q.x0 + q.x1) / 2, mz = (q.z0 + q.z1) / 2;
  zgrid.query(mx, mz, Math.max(hx, hz), (j) => { if (A.st[j] !== ST.ZOMBIE || Math.abs(A.x[j] - mx) > hx || Math.abs(A.z[j] - mz) > hz) return; near++; if (within(s, A.x[j], A.z[j])) inside++; }); s.near = near;
  const down = fallenBars(s), hole = down.length > 0 && F.p, was = s.state;
  s.state = b.inf > 0 && b.dst !== 0 || b.inf > 2 ? 'inside' : inside > 2 || hole && near > 4 ? 'breach' : near >= HOLD ? 'siege' : near >= 3 && was !== 'calm' ? was === 'inside' ? 'siege' : was : 'calm';
  if (s.state !== was) {
    if (s.state === 'siege' && !(s.saidSiege > W.t - 60)) { s.saidSiege = W.t; note(s, `${near} infected at the walls. Everyone inside.`); addEvent(b.door.x, b.door.z, 5); radio('CB', pick([`${Name(s)}: they're at the walls. All of them. Everybody inside!`, `${Name(s)}: the shooting brought them. We can't see the street any more.`])); }
    if (s.state === 'breach' && !(s.saidBreach > W.t - 40)) { s.saidBreach = W.t; const w = down[0]; s.how = w ? 'the wall is broken' : 'they got in at the gate'; note(s, w ? `The wall gave way on ${side(b, w.x, w.z)}.` : 'Some got in through the gate.'); addEvent(w ? w.x : b.door.x, w ? w.z : b.door.z, 8); radio('CB', `${Name(s)}: they're ${w ? 'through the wall' : 'inside the gate'}! ${w ? `${side(b, w.x, w.z)[0].toUpperCase() + side(b, w.x, w.z).slice(1)}! ` : ''}Get to the doors!`); musicSting('fall'); }
    if (s.state === 'inside' && b.dst !== 0 && !s.breachSaid) { s.breachSaid = true; s.holdT = 0; note(s, 'The door broke. They are fighting on the stairs.'); addEvent(b.door.x, b.door.z, 8); radio('CB', `${Name(s)}: they're through the door! Everyone upstairs! Shoot them in the head!`); }
    if (s.state === 'calm' && was !== 'calm') { s.breachSaid = false; if (s.lostF > 0) s.lostF = 0; note(s, `They held. ${headcount(s)} people left.`); radio('CB', `${Name(s)}: it's quiet. We held. ${headcount(s)} of us.`, true); }
  }
  // the ones on the platforms come in when the wall goes
  s.pulled = s.state === 'breach' || s.state === 'inside'; if (s.pulled) for (const g of s.guards.slice()) if (g.post.deck) { g.post.by = null; s.guards.splice(s.guards.indexOf(g), 1); }
  s.armed = Math.max(0, Math.min(s.armed, b.occ)); postGuards(s, Math.min(s.armed, 10), () => pidFromBuilding(b));
  if (!s.low && s.ammo < 60) { s.low = true; note(s, 'Running low on ammunition.'); radio('CB', `${Name(s)}: we're running low on ammo. Maybe ${Math.max(0, s.ammo)} rounds left. Please, somebody.`); } if (s.ammo > 110) s.low = s.out = false;
  if (s.ammo <= 0 && !s.out) { s.out = true; note(s, 'Out of ammunition.'); radio('CB', `${Name(s)}: that's it, we're out. We're out of bullets.`); }
  // the door holds as long as there are hands to hold it
  if (b.dst === 0 && b.occ > 3) { b.barr = Math.min(1, b.barr + step * 0.05); b.dhp = Math.min(b.dmax, (b.dhp || 0) + step * 2.5); }
  if (b.inf > 0) floors(s, step); else { s.holdT = 0; if (b.dst === 1 && s.state === 'calm' && b.occ > 3) { b.dst = 0; b.dhp = b.dmax * 0.6; b.barr = 0.6; note(s, 'They cleared the ground floor and nailed the door shut again.'); } }
  // quiet hours: mending, building, living
  if (s.state === 'calm') {
    s.calmT += step; mendWalls(s, step * 22);
    if (F.p && down.length && s.calmT > 4 && Math.random() < 0.4) { const w = repairOne(s); if (w) sfx('woodHit', w.x, w.z, 0.5); }
    if (F.p && F.stage === 1 && age > 60 && b.occ >= 12 && canGrow(s)) { grow(s); note(s, 'They started building a wall round the whole block.'); radio('CB', `${Name(s)}: we're taking the whole block. Anything that stands up goes in the wall.`); }
    const want = F.stage === 1.5 ? 9 : F.stage === 2 ? Math.min(11, 4 + (b.occ >> 3)) : 2; if (F.p && s.yard.length < want && b.occ > 6 && Math.random() < 0.55) comeOut(s);
    if (F.stage === 1.5 && F.todo.length && W.t - (F.lastPut || 0) > 6) place(s, F.todo[0]);
    if (F.stage === 1.5 && !F.todo.length) { finish(s); shutIn(s); s.stage = 2; s.armed = Math.min(10, s.armed + 2); note(s, 'The wall is closed. People are living in the yard.'); radio('CB', `${Name(s)}: the wall's up. All the way round. ${headcount(s)} of us behind it. Come to the gate if you can.`); addEvent(b.door.x, b.door.z, 4); musicHope(); }
    s.runT -= step; if (s.runT <= 0 && s.runs.length < (b.occ > 34 ? 2 : 1) && b.occ > 9 && !W.ended) s.runT = startRun(s) ? 34 : 25;
  } else s.calmT = 0;
  for (const r of s.runs.slice()) updateRun(s, r, step);
  trouble(s, step);
  if (b.occ <= 0 && b.inf > 0 || b.inf > b.occ * 2 && b.inf > 6 && s.lostF >= s.floors || b.occ <= 0 && !s.yard.length && !s.runs.length) fall(s, `${Name(s)}...`);
}
// they are in the building: the armed ones fight for every floor
function floors(s, step) {
  const b = s.b; if (s.armed > 0 && s.ammo > 0) { const k = Math.min(b.inf, Math.random() < 0.55 ? RI(1, Math.min(3, s.armed)) : 0); if (k) { killInfected(b, k); s.killed += k; s.ammo = Math.max(0, s.ammo - k * 3); sfx(Math.random() < 0.5 ? 'shotgun' : 'pistol', b.door.x, b.door.z, 0.7); addNoise(b.door.x, b.door.z, 90, 1.5); } if (b.inf > 3 && Math.random() < 0.07) s.armed--; }
  if (b.inf < 3 && b.dst === 0) return; s.holdT += step * Math.min(2.4, 0.5 + b.inf / 12);
  if (s.holdT > 13 && s.lostF < s.floors) { s.holdT = 0; s.lostF++; const l = s.floors - s.lostF; note(s, l > 0 ? `Floor ${s.lostF} is gone. ${l === 1 ? 'One floor' : `${l} floors`} left.` : 'Only the roof is left.'); radio('CB', l > 0 ? `${Name(s)}: we've lost floor ${s.lostF}. We're going up.` : `${Name(s)}: we're on the roof. There's nowhere else to go. Please.`, l > 0); }
}
const side = (b, x, z) => (x < b.x0 ? 'the west side' : x > b.x1 ? 'the east side' : z < b.z0 ? 'the north side' : 'the south side');
function fall(s, words) {
  s.fallen = true; s.endT = W.t; s.state = 'fallen'; s.guards = []; musicSting('fall'); if (s.heli) s.heli.phase = 'out';
  for (const l of [s.yard, ...s.runs.map((r) => r.mem)]) for (const m of l.slice()) if (m.i >= 0 && KEPT.has(m.i) && mine(m.i, m)) { KEPT.delete(m.i); A.mode[m.i] = MD.FLEE; startFlee(m.i, cx(s.b), cz(s.b)); }
  s.yard = []; s.runs = []; leaveFort(s); note(s, 'Overrun.'); radio('CB', words); radio('DISP', `Lost contact with the survivor group at ${nameOf(s)}.`); W.timeline.push({ clock: W.clock, text: `${Name(s)} fell` }); W.news = `${Name(s)}, one of the last safe buildings on ${locName(s.b.door.x, s.b.door.z)}, has gone quiet.`; addEvent(cx(s.b), cz(s.b), 7);
}
export function closed(s) { if (s.endT) return; s.endT = W.t; s.state = 'saved'; s.guards = []; for (const m of s.yard) if (m.i >= 0) KEPT.delete(m.i); s.yard = []; s.runs = []; leaveFort(s); note(s, 'Everyone got out.'); }
function chatter(step) {
  chatT -= step; if (chatT > 0) return; chatT = R(45, 90); const l = W.strong.filter(live); if (!l.length || W.phase < 3) return; const s = pick(l), b = s.b, n = headcount(s);
  if (s.heli || b.inf > 0) return;
  radio('CB', s.near > 40 ? pick([`${Name(s)}: there's hundreds of them outside now. The shooting brings more.`, `${Name(s)}: they're piling up against the wall. We can hear it giving.`])
    : pick([`${Name(s)} checking in. ${n} of us. ${s.killed ? `${s.killed} of them down. ` : ''}Still here.`, `${Name(s)}: we can see the helicopters. Can anyone send one here? We have a flat roof.`, foodLeft(s) < 0.35 ? `${Name(s)}: we're down to the last of the food. ${n} people.` : `${Name(s)}: we planted something today. It felt stupid. It felt good.`]));
}
// one line about how it is going, for the sign and the card
export function mood(s) {
  if (s.fallen) return [2, 'overrun']; if (s.done) return [0, `${s.saved} saved, everyone out`]; const b = s.b, l = s.floors - s.lostF;
  if (s.state === 'inside') return [1, l > 0 && s.lostF ? `holding ${l === 1 ? 'the top floor' : `the top ${l} floors`}` : l > 0 ? 'fighting inside' : 'only the roof is left']; if (s.state === 'breach') return [1, s.how || 'the wall is broken']; if (s.state === 'siege') return [1, `${s.near} at the walls`];
  if (s.heli) return [0, 'rescue on the way']; if (s.out) return [1, 'out of ammunition']; if (s.food <= 0) return [1, 'out of food']; if (s.fort.stage === 1.5) return [0, 'building a wall']; return [0, `${s.armed} armed${s.runs.length ? ', some are out' : ''}`];
}
