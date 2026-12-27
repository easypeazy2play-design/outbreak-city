// Agent + vehicle simulation: civilians, panic, zombies, responders, traffic, crashes, fires, explosions.
import { initPeople, pidForStreet, pidFromBuilding, pidForResponder, noteEnter, setSlot, pidSlot, ident, P, duty, lifeEv } from './persons.js';
import { C, MAP, RP, N, hwV, hwH, FWY_Z, FWY_Y, FWY_HW, FW_LANES, LANES, RIVER, edgeBox, lotAt, insideBuilding, pedField, roadField, nearestPed, locName, cellOf } from './city.js';
import { W, CFG, addEvent, addNoise, roofY } from './state.js';
import { Grid, R, RI, pick, clamp, angDiff, rnd } from './util.js';
import { RD, fx_blood, fx_bloodPool, fx_spurt, fx_tracer, fx_explosion, fx_fire, fx_smoke, fx_flame, fx_dust, fx_glass, updateBuilding } from './render.js';
import { radio, call911, onCopDown, onRise, onBuildingOverrun, unitOf, UNITS, updateTask } from './response.js';
import { sfx } from './audio.js';
import { looksOf, drain } from './looks.js';
import { comeIn, sendOut, ensure, real, buried, allOutZ } from './indoor.js';
import { winsOf, hitWindow } from './windows.js';
import { fatigueOf, tire, shakeAround, resetFatigueAt } from './fatigue.js';
import { GUNNER } from './humvee.js';
import { CAR } from './cars.js';
import { ACT, toolClip } from './acts.js';
import { REACH, B as BD, initBodies, clearBody, solveBodies, shove, claim, place, kneel, lieSeg, SEG } from './bodies.js';
import { fallOf } from './moves.js';
import { preyNear, addAttacker } from './hunt.js';
import { initAround, forget, wayRound, clearWay, covered, heading } from './around.js';
const WIN = new Int16Array(65536).fill(-1), WINB = new Int32Array(65536).fill(-1);
import { BARS, BTYPE, barsAt, barsNear, local, knockOver, markDirty } from './barriers.js';
import { survey, howFar, wayTo, updatePaths } from './paths.js';

export const MAXA = 7000, MAXV = 900, STREETS = 5400; // with that many infected out there the rest stay inside, so there's room left for everyone else
const F = () => new Float32Array(MAXA), I32 = () => new Int32Array(MAXA).fill(-1), U8 = () => new Uint8Array(MAXA);
export const A = {
  n: 0, x: F(), z: F(), vx: F(), vz: F(), h: F(), hp: F(), panic: F(), bite: F(), tm: F(), cd: F(), stun: F(), rise: F(),
  per: F(), say: F(), stam: F(), fireT: F(), reloadT: F(), hitT: F(), atkT: F(), stagT: F(), deadT: F(), bashT: F(), batT: F(), pound: F(), downT: F(), fallT: F(), upT: F(), tackT: F(), pin: I32(), shoveT: F(), terr: F(), fear: F(), entT: F(), edur: F(), entB: I32(), entIn: U8(), task: I32(), placeT: F(), climbT: F(), cdur: F(), clx: F(), clz: F(), cfx: F(), cfz: F(), bar: I32(), barT: F(), hord: I32(), dorm: F(), pid: I32(), brain: U8(), lock: F(), ovr: F(), ogx: F(), ogz: F(), ammo: U8(), female: U8(),
  blk: new Uint8Array(MAXA), gx: F(), gz: F(), sx: F(), sz: F(), spd: F(), age: F(), anim: F(),
  tgt: I32(), nd: I32(), pv: I32(), unit: I32(), bus: I32(),
  st: U8(), role: U8(), mode: U8(), hid: U8(), fast: U8(), shield: U8(), field: U8(), burn: U8(), seen: U8(), weap: U8(),
  cr: F(), cg: F(), cb: F(), kr: F(), kg: F(), kb: F(), pr: F(), pg: F(), pb: F(), hr: F(), hg: F(), hb: F(),
  sayT: new Array(MAXA).fill(''),
};
export const ST = { FREE: 0, ALIVE: 1, ZOMBIE: 2, CORPSE: 3 };
export const RO = { CIV: 0, COP: 1, SWAT: 2, SOLDIER: 3 };
export const MD = { WALK: 0, IDLE: 1, FLEE: 2, HIDE: 3, EVAC: 4, WATCH: 5, EXIT: 6, BOARD: 7, INJ: 8, HELP: 9,
  ZW: 10, ZC: 11, ZF: 12, ZN: 13, ZD: 14, ZT: 15, ZH: 16, ZG: 17, RM: 20, RE: 21 };
// zombie strength multiplier (1 = the old balance)
let ZK = 1.7;
export const zk = () => ZK;
export const FIELD = { NONE: 0, EXIT: 1, EVAC: 2, CUSTOM: 3 };
// per-agent destination fields for people with somewhere specific to go (home, family, a shop)
export const customField = new Map();

export const grid = new Grid(MAP, 6, MAXA);
export const hgrid = new Grid(MAP, 8, MAXA); // living
export const zgrid = new Grid(MAP, 8, MAXA); // infected
export const vgrid = new Grid(MAP, 12, MAXV);
const SOLID = new Map();
let pedHash = null;
const free = [];
const permDead = [];
export const zlist = [];
export const V = [];
export const S = {
  street: 0, zombies: 0, corpses: 0, responders: 0, bitten: 0, indoor: 0, indoorZ: 0, westLiving: 0, eastZ: 0,
  sheltered: 0, aliveTotal: 0, cars: 0,
};
export const fields = { exit: null, evac: null, exitRoad: null };
export const pending = []; // delayed explosions
let vid = 1;

export function setLooks(i, shirt, pants, hair, skin) {
  A.cr[i] = shirt[0]; A.cg[i] = shirt[1]; A.cb[i] = shirt[2];
  A.pr[i] = pants[0]; A.pg[i] = pants[1]; A.pb[i] = pants[2];
  A.hr[i] = hair[0]; A.hg[i] = hair[1]; A.hb[i] = hair[2];
  A.kr[i] = skin[0]; A.kg[i] = skin[1]; A.kb[i] = skin[2];
}
// ---------------- setup ----------------
export function resetSim() {
  initAround(MAXA); initBodies(MAXA); A.n = 0; free.length = 0; permDead.length = 0; V.length = 0; pending.length = 0;
  A.st.fill(0);
  pedHash = new Grid(MAP, 30, C.ped.length + 10);
  pedHash.clear();
  for (const n of C.nodes) n.lot = lotAt(clamp(n.x + 12, 0, MAP - 1), clamp(n.z + 12, 0, MAP - 1));
  C.ped.forEach((p, i) => pedHash.add(i, p.x, p.z));
  recomputeFields();
  initPeople();
  // spawn civilians along ped edges
  for (let k = 0; k < CFG.pop; k++) {
    const [a, b] = C.pedEdges[(Math.random() * C.pedEdges.length) | 0];
    const pa = C.ped[a], pb = C.ped[b], t = Math.random();
    const i = spawnCiv(pa.x + (pb.x - pa.x) * t + R(-1.2, 1.2), pa.z + (pb.z - pa.z) * t + R(-1.2, 1.2));
    if (i >= 0) { A.nd[i] = b; A.pv[i] = a; if (Math.random() < 0.08) { A.mode[i] = MD.IDLE; A.tm[i] = R(2, 20); } }
  }
  for (let k = 0; k < CFG.cars; k++) spawnCivCar(true);
  for (let k = 0; k < 90; k++) spawnFwCar(true);
}

export function recomputeFields() {
  const exits = C.pedExits.filter((e) => !W.cordon || C.ped[e].side === 'E' || (!C.ped[e].west && C.ped[e].side !== 'W'));
  const allowed = W.sealed ? exits.filter((e) => !C.ped[e].west) : exits;
  fields.exit = pedField(allowed.length ? allowed : C.pedExits);
  fields.exitList = allowed;
  const pk = (W.pickups || []).filter((p) => p.active).map((p) => p.ped);
  fields.evac = pk.length ? pedField(pk) : null;
  const exitNodes = C.nodes.filter((n) => n.exit && (!W.cordon || n.i >= N || n.x > RP(RIVER + 1))).map((n) => n.id);
  fields.exitRoad = roadField(exitNodes.length ? exitNodes : C.nodes.filter((n) => n.exit).map((n) => n.id), (e) => !e.blocked);
}

function alloc() {
  let i;
  if (free.length) i = free.pop();
  else if (A.n < MAXA) i = A.n++;
  else if (permDead.length) { i = permDead.shift(); if (A.st[i] !== ST.CORPSE) return alloc(); }
  else return -1;
  forget(i); DET.delete(i); if (HT) { HT[i] = 0; HC[i] = 0; } clearBody(i); WX[i] = -1; A.st[i] = 0; A.tgt[i] = -1; A.nd[i] = -1; A.pv[i] = -1; A.unit[i] = -1; A.bus[i] = -1;
  A.vx[i] = A.vz[i] = 0; A.panic[i] = 0; A.bite[i] = 0; A.tm[i] = 0; A.cd[i] = 0; A.stun[i] = 0; A.rise[i] = 0;
  A.per[i] = Math.random() * 0.3; A.say[i] = 0; A.sx[i] = A.sz[i] = 0; A.age[i] = 0; A.hid[i] = 0; A.fast[i] = 0;
  A.shield[i] = 0; A.field[i] = 0; A.burn[i] = 0; A.seen[i] = 0; A.weap[i] = 0; A.hp[i] = 100; A.anim[i] = Math.random() * 6; A.stam[i] = R(0.5, 1);
  A.fireT[i] = A.reloadT[i] = A.hitT[i] = A.atkT[i] = A.stagT[i] = A.deadT[i] = A.bashT[i] = A.batT[i] = A.pound[i] = A.downT[i] = A.fallT[i] = A.upT[i] = A.tackT[i] = 0; A.pin[i] = -1; A.task[i] = -1; A.placeT[i] = A.climbT[i] = A.barT[i] = A.shoveT[i] = A.entT[i] = 0; A.entB[i] = -1; A.terr[i] = 0; A.fear[i] = 0; A.bar[i] = -1; A.hord[i] = -1; A.pid[i] = -1; A.dorm[i] = 0; A.brain[i] = 0; A.lock[i] = 0; A.ovr[i] = 0; customField.delete(i); A.ammo[i] = 0; A.female[i] = Math.random() < 0.5 ? 1 : 0;
  return i;
}
// an agent leaving the simulation for good (escaped, evacuated, detained...): tell their story record why
export function leave(i, why) { const p = A.pid[i] >= 0 ? P.get(A.pid[i]) : null; if (p && A.st[i] === ST.ALIVE) { p.gone = why; p.goneT = W.t; p.lastX = A.x[i]; p.lastZ = A.z[i]; } release(i); }
export function release(i) { if (A.st[i] === ST.FREE) return; WINB[i] = -1; if (A.pid[i] >= 0 && pidSlot.get(A.pid[i]) === i) pidSlot.delete(A.pid[i]); A.st[i] = ST.FREE; free.push(i); }
// give an agent slot a person: identity drives body type
export function assignPid(i, pid, role = 0) {
  A.pid[i] = pid; setSlot(i, pid);
  A.female[i] = ident(pid, role).fem ? 1 : 0;
}

export function spawnCiv(x, z, panic = 0, pid = -1) {
  const i = alloc(); if (i < 0) return -1;
  assignPid(i, pid >= 0 ? pid : pidForStreet());
  A.st[i] = ST.ALIVE; A.role[i] = RO.CIV; A.mode[i] = MD.WALK;
  A.x[i] = x; A.z[i] = z; A.h[i] = Math.random() * 6.28;
  { const age = ident(A.pid[i]).age; A.spd[i] = R(1.15, 1.55) * (age > 66 ? 0.7 : age < 12 ? 0.88 : 1); } A.hp[i] = 100;
  { const l = looksOf(A.pid[i]); setLooks(i, l.shirt, l.pants, l.hair, l.skin); }
  A.nd[i] = nearPed(x, z);
  if (panic > 0) { A.panic[i] = panic; startFlee(i, x + R(-5, 5), z + R(-5, 5)); }
  return i;
}
export function spawnResponder(x, z, role, unit, opts = {}) {
  const i = alloc(); if (i < 0) return -1;
  A.st[i] = ST.ALIVE; A.role[i] = role; A.mode[i] = MD.RM; A.unit[i] = unit; resetFatigueAt(i);
  assignPid(i, opts.pid ?? pidForResponder(), role);
  A.x[i] = x; A.z[i] = z; A.h[i] = Math.random() * 6.28; A.gx[i] = x; A.gz[i] = z;
  A.spd[i] = role === RO.SOLDIER ? 2.6 : 2.4; A.hp[i] = 100;
  A.shield[i] = opts.shield ? 1 : 0; A.weap[i] = opts.weap ?? (role === RO.COP ? 1 : 2);
  A.ammo[i] = A.weap[i] === 2 ? 30 : 15;
  const c = role === RO.COP ? [0.1, 0.13, 0.25] : role === RO.SWAT ? [0.12, 0.12, 0.13] : [0.36, 0.38, 0.24];
  const hat = role === RO.COP ? [0.06, 0.07, 0.14] : role === RO.SWAT ? [0.07, 0.07, 0.08] : [0.3, 0.32, 0.2];
  setLooks(i, c, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], hat, looksOf(A.pid[i]).skin);
  return i;
}
export function spawnZombie(x, z, fromIdx = -1, pid = -1) {
  const i = fromIdx >= 0 ? fromIdx : alloc(); if (i < 0) return -1;
  if (fromIdx < 0) {
    assignPid(i, pid >= 0 ? pid : pidForStreet());
    A.role[i] = RO.CIV; A.x[i] = x; A.z[i] = z; A.h[i] = Math.random() * 6.28;
    { const l = looksOf(A.pid[i]); setLooks(i, l.shirt, l.pants, l.hair, l.skin); }
  }
  if (fromIdx >= 0 && A.pid[i] >= 0 && P.has(A.pid[i])) lifeEv(A.pid[i], 'turned', { x: A.x[i], z: A.z[i] });
  A.st[i] = ST.ZOMBIE; A.mode[i] = MD.ZW; A.hp[i] = (A.hp[i] > 0 && fromIdx >= 0 ? 70 : 100) * ZK; A.tgt[i] = -1; A.bite[i] = 0; A.stun[i] = 0.5;
  A.fast[i] = CFG.zspeed === 'runners' ? 1 : CFG.zspeed === 'mixed' ? (Math.random() < 0.3 ? 1 : 0) : 0;
  A.spd[i] = A.fast[i] ? R(4.7, 5.8) : R(0.8, 1.25); A.stam[i] = 1;
  { const l = drain({ shirt: [A.cr[i], A.cg[i], A.cb[i]], pants: [A.pr[i], A.pg[i], A.pb[i]], hair: [A.hr[i], A.hg[i], A.hb[i]] }, A.pid[i]); setLooks(i, l.shirt, l.pants, l.hair, l.skin); }
  A.unit[i] = -1; A.shield[i] = 0; A.weap[i] = 0; clearBody(i);
  return i;
}

function nearPed(x, z) {
  let best = -1, bd = 1e9;
  pedHash.query(x, z, 45, (p) => { const P = C.ped[p]; if (!P.nb.length) return; const d = (P.x - x) ** 2 + (P.z - z) ** 2; if (d < bd) { bd = d; best = p; } });
  return best >= 0 ? best : nearestPed(x, z);
}

// ---------------- helpers ----------------
// something other than the infected hurt this person: remember what, so the story and dossier can say so
export function hurt(i, how) {
  if (A.role[i] !== RO.CIV || A.st[i] !== ST.ALIVE || A.pid[i] < 0) return;
  lifeEv(A.pid[i], 'hurt', { how, x: A.x[i], z: A.z[i] });
}
export function say(i, t, dur = 2.2) { if (A.say[i] > 0) return; A.say[i] = dur; A.sayT[i] = t; }
const COP_HOLD = ['Police! Stop right there!', 'Get on the ground!', 'Stay back!', 'Show me your hands!', 'Back up! Back up!', 'Sir, stop moving!'];
const COP_LETHAL = ['Shots fired!', "He's not going down!", 'Drop him!', 'Keep firing!', 'Took three to the chest!'];
const COP_HEAD = ['Aim for the head!', 'Headshots only!', 'Contact front!', 'Reloading!'];
const DRIVER = ['Move!', 'Clear the road!', 'Get out of the way!', 'Come on, come on!', 'Drive! DRIVE!', 'What are you doing?!', 'Back up!', 'There\'s people in the road!'];
const BULLHORN = ['SAPD! Disperse! Clear the area now!', 'Return to your homes!', 'Get back from the officers!', 'This is an unlawful assembly!', 'Stay inside your vehicles!'];
const MIL = ['Contact!', 'Infected, twelve o\'clock!', 'Hold the line!', 'Target down!'];
const CIV = ['Help!', 'Oh my god!', 'Run!', 'He bit me!', 'Get away from me!', 'Somebody help!'];

// someone who just escaped the infected: terrified, running hard away from it
function scare(i, zx, zz) {
  if (A.role[i] !== RO.CIV || A.st[i] !== ST.ALIVE) return;
  A.terr[i] = R(45, 90); A.panic[i] = 1; A.fear[i] = 1; A.stam[i] = Math.max(A.stam[i], 0.6);
  startFlee(i, zx, zz); A.tm[i] = R(7, 12);
  // some people just lock up: a few seconds where they can't make their legs work
  if (Math.random() < 0.14 && A.stun[i] <= 0) { A.stun[i] = R(1.4, 3.2); say(i, pick(['Oh my God...', 'No no no no...', "I can't— I can't move—", 'What is that?']), 1.8); return; }
  if (Math.random() < 0.5) say(i, pick(['Oh God, oh God!', 'Run! RUN!', 'It tried to bite me!', 'Help!']), 1.5);
}
export function startFlee(i, tx, tz) {
  if (A.role[i] !== RO.CIV) return;
  A.mode[i] = MD.FLEE; A.gx[i] = tx; A.gz[i] = tz; A.tm[i] = R(3, 6);
  if (Math.random() < 0.15) say(i, pick(CIV), 1.6);
}

const startEnterNear = (i, b) => b.dst === 0 && b.inf <= 0 && Math.hypot(A.x[i] - b.door.x, A.z[i] - b.door.z) < 1.4 && startEnter(i, b);
// where everybody last stood: whoever is squeezed past the middle of a wall goes back to the side they came from
let LX = null, LZ = null;
// ---------- getting nowhere ----------
// Anyone who has been walking for a second or so and is still where they were looks for a way round (paths.js). If there
// isn't one they give that way up: another street, another door, or, shut in behind somebody's wall, they ask to stay.
export const DET = new Map(); let HX = null, HZ, HT, HC, NEARLY, looks = 0, trapped = () => false;
export const setTrapped = (fn) => { trapped = fn; };
export const NAV = { looked: 0, round: 0, crowd: 0, none: 0, boxed: 0 };
function headway(i, tx, tz, sp, dt) {
  if (!HX) { const n = A.x.length; HX = new Float32Array(n); HZ = new Float32Array(n); HT = new Float32Array(n); HC = new Float32Array(n); NEARLY = new Float32Array(n); }
  HT[i] += dt * Math.min(sp, 2); if (HT[i] < 2.2) return;
  const net = Math.hypot(A.x[i] - HX[i], A.z[i] - HZ[i]); if (net > 0.75) { HX[i] = A.x[i]; HZ[i] = A.z[i]; HT[i] = 0; return; }
  if (HC[i] > W.t && HC[i] < W.t + 60) { HT[i] = 1.4; return; } if (looks <= 0) return; looks--; HT[i] = 0; HX[i] = A.x[i]; HZ[i] = A.z[i]; HC[i] = W.t + 2.5;
  findWay(i, tx, tz);
}
const NODES = [], HOLD = new Float32Array(7000);
function findWay(i, tx, tz) { const l = W.navLog; if (!l) return seek(i, tx, tz); const n = { ...NAV }; seek(i, tx, tz); l.set(i, [W.t | 0, tx | 0, tz | 0, Object.keys(NAV).filter((k) => NAV[k] !== n[k]).join('+'), howFar(tx, tz, 2) | 0]); }
function seek(i, tx, tz) {
  const x = A.x[i], z = A.z[i], zed = A.st[i] === ST.ZOMBIE, d = Math.hypot(tx - x, tz - z); if (d < 1 || A.climbT[i] > 0 || GUNNER.has(i)) return;
  if (zed) { let at = false; barsNear(x, z, 1.4, (b) => { at = true; }); if (at) return; } // the infected lean on what's in front of them until it gives
  NAV.looked++; if (!survey(x, z, tx, tz, SOLID, MAP, zed || A.role[i] === RO.CIV)) return; const far = howFar(tx, tz, 2);
  if (far >= 0 && far < 1e8 || far < 0) {
    const w = wayTo(tx, tz); if (w && w.length) { if (far >= 0 && w.length === 1 && w.len < d * 1.12) { NAV.crowd++; HC[i] = W.t + 5; NEARLY[i] = W.t + 3; return; } // only people in the way
      if (far >= 0 || Math.hypot(w[w.length - 1][0] - x, w[w.length - 1][1] - z) > 3) { NAV.round++; DET.set(i, { pid: A.pid[i], pts: w, k: 0, tx, tz, until: W.t + 3 + w.len / 0.8 }); return; } }
  }
  NAV.none++; HC[i] = W.t + 4; if (!zed && KEPT.has(i) && trapped(i)) return; if (zed) { if (A.mode[i] === MD.ZH) return; A.mode[i] = MD.ZW; A.tgt[i] = -1; }
  // no way through: the best corner that can be got to from here
  const nd = A.nd[i], toNode = nd >= 0 && nd < C.ped.length && Math.abs(C.ped[nd].x - tx) + Math.abs(C.ped[nd].z - tz) < 0.1, f = fieldOf(i); NODES.length = 0; let best = -1, bd = 1e9;
  pedHash.query(x, z, 34, (p) => { const P = C.ped[p]; if (p === nd && toNode || !P.nb.length) return; const h = howFar(P.x, P.z, 1); if (h < 0 || h > 1e8) return; const c = h + (f ? Math.min(f[p], 5000) : R(0, 12)); if (c < bd) { bd = c; best = p; } });
  if (best < 0 && toNode) { // nothing close by: back the way they came, or on to the next corner that can be walked to
    const l = []; pedHash.query(x, z, 135, (p) => { const P = C.ped[p]; if (p !== nd && P.nb.length && howFar(P.x, P.z, 1) < 0) l.push([Math.hypot(P.x - x, P.z - z), p]); }); l.sort((a, b) => a[0] - b[0]);
    for (const [, p] of l.slice(0, 5)) { const P = C.ped[p], w = wayTo(P.x, P.z); if (!w) break; const e = w[w.length - 1], c = w.len + Math.hypot(P.x - e[0], P.z - e[1]) + (f ? Math.min(f[p], 5000) * 0.3 : 0); if (c < bd) { bd = c; best = p; } }
  }
  if (best < 0) { NAV.boxed++; if (zed || trapped(i)) return; HC[i] = W.t + 8; if (A.role[i] !== RO.CIV || KEPT.has(i) || A.brain[i]) return; // fenced in: any door will do
    let b = null; bd = 1e9; const l = C.lots[lotAt(x, z)]; if (l) for (const q of l.buildings) if (q.door && q.dst === 0 && q.inf <= 0 && !q.strong && !(q.burn > 0)) { const h = howFar(q.door.x, q.door.z, 1); if (h >= 0 && h < bd) { bd = h; b = q; } } if (b && b.id !== A.tgt[i]) { A.mode[i] = MD.HIDE; A.tgt[i] = b.id; A.tm[i] = 0; } return; }
  if (toNode) { A.pv[i] = -1; A.nd[i] = best; WX[i] = -1; } else if (!zed && A.role[i] === RO.CIV && A.mode[i] === MD.HIDE) { A.mode[i] = MD.WALK; A.tgt[i] = -1; A.nd[i] = best; A.pv[i] = -1; }
}
const fieldOf = (i) => A.field[i] === FIELD.EXIT ? fields.exit : A.field[i] === FIELD.EVAC ? fields.evac : A.field[i] === FIELD.CUSTOM ? (customField.get(i) || {}).f || null : null;

function pushOut(i) {
  if (!LX) { LX = new Float32Array(A.x.length); LZ = new Float32Array(A.x.length); }
  let x = A.x[i], z = A.z[i];
  if (x < 0.3) x = 0.3; if (z < 0.3) z = 0.3; if (x > MAP - 0.3) x = MAP - 0.3; if (z > MAP - 0.3) z = MAP - 0.3;
  const lot = C.lots[lotAt(x, z)];
  if (lot) for (const b of lot.buildings) {
    if (!b.solid) continue;
    if (x > b.x0 - 0.3 && x < b.x1 + 0.3 && z > b.z0 - 0.3 && z < b.z1 + 0.3) {
      const dl = x - (b.x0 - 0.3), dr = b.x1 + 0.3 - x, dt = z - (b.z0 - 0.3), db = b.z1 + 0.3 - z;
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) x = b.x0 - 0.3; else if (m === dr) x = b.x1 + 0.3; else if (m === dt) z = b.z0 - 0.3; else z = b.z1 + 0.3;
    }
  }
  // street barriers (not while climbing over one)
  if (A.climbT[i] <= 0) {
    const bl = barsAt(x, z);
    if (bl) for (const b of bl) {
      const dx = x - b.x, dz = z - b.z, al = dx * b.ux + dz * b.uz, ac = dx * b.nx + dz * b.nz;
      const hl = b.len / 2 + 0.2, ht = b.thick / 2 + 0.28;
      if (al > -hl && al < hl && ac > -ht && ac < ht) {
        let side = ac >= 0 ? 1 : -1; const lx = LX[i], lz = LZ[i];
        if (Math.abs(lx - A.x[i]) < 1.6 && Math.abs(lz - A.z[i]) < 1.6) { const was = (lx - b.x) * b.nx + (lz - b.z) * b.nz; if (Math.abs(was) > 0.12) side = was > 0 ? 1 : -1; }
        x += b.nx * (side * ht - ac); z += b.nz * (side * ht - ac);
        A.bar[i] = b.id;
      }
    }
  }
  // stopped, parked and wrecked vehicles are solid: people and the infected have to go around them
  // (this is what makes an armoured truck turned across the street worth hiding behind)
  const sp2 = A.vx[i] * A.vx[i] + A.vz[i] * A.vz[i];
  const cell = SOLID.get(((x / 16) | 0) * 4096 + ((z / 16) | 0));
  if (cell && !W.noSolid && (sp2 > 6 || (i + frameNo) % 4 === 0) && !GUNNER.has(i) && !CAR.has(i) && !ACT.has(i)) for (const v of cell) {
    if (!v.firm || v.flip && v.flip.t < v.flip.dur) continue;
    const sn = Math.sin(v.yaw), cs = Math.cos(v.yaw), dx = x - v.x, dz = z - v.z;
    const f = dx * sn + dz * cs, r = dx * cs - dz * sn, hf = v.L / 2 + 0.28, hr = v.W / 2 + 0.28;
    if (f > -hf && f < hf && r > -hr && r < hr) {
      const pf = hf - Math.abs(f), pr = hr - Math.abs(r), most = 0.25 + Math.sqrt(sp2) * 0.09; // eased out, not popped out
      if (pf < pr) { const m = Math.min(pf, most) * (f >= 0 ? 1 : -1); x += m * sn; z += m * cs; }
      else { const m = Math.min(pr, most) * (r >= 0 ? 1 : -1); x += m * cs; z -= m * sn; }
    }
  }
  if (A.role[i] === RO.CIV || A.st[i] === ST.ZOMBIE) for (const o of W.barriers || []) {
    if (!o.peds) continue;
    if (x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1) {
      const dl = x - o.x0, dr = o.x1 - x, dt = z - o.z0, db = o.z1 - z;
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) x = o.x0; else if (m === dr) x = o.x1; else if (m === dt) z = o.z0; else z = o.z1;
    }
  }
  A.x[i] = LX[i] = x; A.z[i] = LZ[i] = z;
}

// people who belong to something (a stronghold's yard, a supply run): agent -> the function that moves them instead of their own AI
export const KEPT = new Map();
// a sound from inside a building: go to the front of it, not through the wall
const NT = new Float32Array(MAXA), NG = new Float32Array(MAXA), ND = new Float32Array(MAXA);
function outside(i) { const b = insideBuilding(A.gx[i], A.gz[i], 0.6); if (b && b.door) { A.gx[i] = b.door.x + b.door.nx * 1.5 + R(-3, 3); A.gz[i] = b.door.z + b.door.nz * 1.5 + R(-3, 3); } }
export function steerTo(i, tx, tz, sp, dt) { return steer(i, tx, tz, sp, dt, 0.3); }
const inWall = (x, z) => !!insideBuilding(x, z, 0.35);
function steer(i, tx, tz, sp, dt, stopAt = 0.1) {
  let dx = tx - A.x[i], dz = tz - A.z[i]; const d = Math.hypot(dx, dz), gx = tx, gz = tz;
  let dvx = 0, dvz = 0;
  if (d > stopAt) {
    if (DET.size) { const q = DET.get(i); if (q) { // following a way round
      let c = null; if (q.pid === A.pid[i] && W.t < q.until && Math.abs(q.tx - tx) + Math.abs(q.tz - tz) < 4) { c = q.pts[q.k]; while (c && Math.hypot(c[0] - A.x[i], c[1] - A.z[i]) < 0.5) c = q.pts[++q.k]; }
      if (c) { tx = c[0]; tz = c[1]; dx = tx - A.x[i]; dz = tz - A.z[i]; } else DET.delete(i);
    } }
    const d = Math.hypot(dx, dz) || 1; if (sp > 0.4) headway(i, gx, gz, sp, dt);
    if (d > 0.5 && sp > 0 && !W.noSolid && wayRound(i, A.x[i], A.z[i], tx, tz, d, SOLID, inWall, W.t, (i + frameNo) % 5 === 0)) {
      const hx = heading.x - A.x[i], hz = heading.z - A.z[i], l = Math.hypot(hx, hz) || 1; dvx = (hx / l) * sp * heading.k; dvz = (hz / l) * sp * heading.k;
    } else { dvx = (dx / d) * sp; dvz = (dz / d) * sp; }
  }
  const k = Math.min(1, dt * 7);
  A.vx[i] += (dvx + A.sx[i] - A.vx[i]) * k; A.vz[i] += (dvz + A.sz[i] - A.vz[i]) * k;
  return d;
}
export function move(i, dt, face = null) {
  A.x[i] += A.vx[i] * dt; A.z[i] += A.vz[i] * dt;
  const s2 = A.vx[i] * A.vx[i] + A.vz[i] * A.vz[i];
  // engaged responders keep their eyes (and gun) on the target while stepping, strafing or backing up
  if (face !== null) A.h[i] += angDiff(A.h[i], face) * Math.min(1, dt * 12);
  if (s2 > 0.04) { const th = Math.atan2(A.vx[i], A.vz[i]); if (face === null) A.h[i] += angDiff(A.h[i], th) * Math.min(1, dt * 10); A.anim[i] += dt * Math.min(Math.sqrt(s2), 4.5) * 5.2; }
  pushOut(i);
}

// Crossing the road with the lights. From corner nd to corner q: is it a crossing, and is there still time to walk it?
const WX = new Int32Array(8000).fill(-1), WN = new Int32Array(8000); // waiting to cross to / from
function mustWait(nd, q, i) {
  const a = C.ped[nd], b = C.ped[q], n = a.jn; if (!n || n !== b.jn || !n.sig) return false;
  const road = a.sx === b.sx ? 'H' : 'V'; if (sigState(n, road) === 3) return false;
  const t = (W.t + n.sigOff + (road === 'H' ? 0 : 15)) % 30, d = (i % 9) * 0.2; // (not everybody steps off at once)
  return t < 0.3 + d || t > 6;
}
const midRoad = (i) => { const a = C.ped[A.nd[i]], b = C.ped[A.pv[i]]; return !!(a && b && a.jn && a.jn === b.jn); };
const inHurry = (i) => A.panic[i] > 0.3 || (W.phase >= 2 && A.fear[i] > 0.5);
// graph walking; returns false if despawned
export function walkGraph(i, dt, sp) {
  let nd = A.nd[i];
  if (WX[i] >= 0) {
    const q = WX[i]; if (WN[i] !== nd) WX[i] = -1;
    else if (!inHurry(i) && mustWait(nd, q, i)) { steer(i, A.x[i], A.z[i], 0, dt); const Q = C.ped[q]; A.h[i] += angDiff(A.h[i], Math.atan2(Q.x - A.x[i], Q.z - A.z[i])) * Math.min(1, dt * 3); return true; }
    else { WX[i] = -1; A.pv[i] = nd; nd = A.nd[i] = q; }
  }
  if (nd < 0 || !C.ped[nd].nb.length) { nd = A.nd[i] = nearPed(A.x[i], A.z[i]); if (!C.ped[nd].nb.length) return true; }
  const P = C.ped[nd];
  const d = steer(i, P.x, P.z, sp, dt, 0.05);
  if (d < 1.3 || d < 3.8 && (covered(i) || NEARLY && NEARLY[i] > W.t && NEARLY[i] < W.t + 4) || P.jn && d < 1.3 + (i % 8) * 0.22) {
    if (P.exit && (A.field[i] === FIELD.EXIT || A.mode[i] === MD.WALK)) {
      if (A.mode[i] !== MD.WALK) W.stats.escaped++;
      leave(i, A.mode[i] !== MD.WALK ? 'ESCAPED THE CITY' : 'LEFT THE AREA'); return false;
    }
    let next = -1;
    const cf = A.field[i] === FIELD.CUSTOM ? customField.get(i) : null;
    if (cf && cf.f[nd] < 4) {
      // arrived near their destination: final approach to the door
      A.field[i] = FIELD.NONE; customField.delete(i);
      if (cf.b >= 0) { A.mode[i] = MD.HIDE; A.tgt[i] = cf.b; } else { A.mode[i] = MD.IDLE; A.tm[i] = R(2, 5); }
      A.pv[i] = nd; return true;
    }
    const f = A.field[i] === FIELD.EXIT ? fields.exit : A.field[i] === FIELD.EVAC ? fields.evac : cf ? cf.f : null;
    if (f) {
      let bv = f[nd];
      const panicky = A.panic[i] > 0.3;
      for (const q of P.nb) {
        let v = f[q] + Math.random() * 3;
        if (panicky) { const Q = C.ped[q]; const zn = zombiesNear(Q.x, Q.z, 14); if (zn) v += 25 + zn * 18; if (q === A.pv[i]) v += 6; }
        if (v < bv) { bv = v; next = q; }
      }
      if (next < 0 && panicky && zombiesNear(P.x, P.z, 14)) { let bz = 1e9; for (const q of P.nb) { const Q = C.ped[q], zn = zombiesNear(Q.x, Q.z, 14) + Math.random(); if (zn < bz) { bz = zn; next = q; } } }
      if (next < 0) { A.field[i] = FIELD.NONE; if (A.mode[i] === MD.EVAC && fields.evac && fields.evac[nd] < 1) { A.mode[i] = MD.BOARD; A.gx[i] = P.x; A.gz[i] = P.z; A.tm[i] = 0; } }
    }
    if (next < 0) {
      const nb = P.nb;
      if (nb.length === 1) next = nb[0];
      else { for (let t = 0; t < 4; t++) { next = nb[(Math.random() * nb.length) | 0]; if (next !== A.pv[i]) break; } }
      if (A.mode[i] === MD.WALK && C.ped[next].exit && Math.random() < 0.7) next = A.pv[i] >= 0 ? A.pv[i] : next;
    }
    if (!inHurry(i) && mustWait(nd, next, i)) { WX[i] = next; WN[i] = nd; return true; }
    A.pv[i] = nd; A.nd[i] = next;
  }
  return true;
}

// true if no solid building lies on the straight line between two points
export function losClear(x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
  const n = Math.ceil(L / 2.5);
  for (let k = 1; k < n; k++) {
    const t = k / n;
    if (insideBuilding(x0 + dx * t, z0 + dz * t, 0.3)) return false;
  }
  return true;
}
// does the straight line cross a standing quarantine wall section?
function wallCross(x0, z0, x1, z1) {
  let hit = false;
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, r = Math.hypot(x1 - x0, z1 - z0) / 2 + 2;
  barsNear(mx, mz, r, (b) => {
    if (hit || b.type !== 'wall' || b.state !== 'up') return;
    const hl = b.len / 2 + 0.3, ax = b.x - b.ux * hl, az = b.z - b.uz * hl, bx = b.x + b.ux * hl, bz = b.z + b.uz * hl;
    const d = (x1 - x0) * (bz - az) - (z1 - z0) * (bx - ax); if (Math.abs(d) < 1e-9) return;
    const t = ((ax - x0) * (bz - az) - (az - z0) * (bx - ax)) / d, u = ((ax - x0) * (z1 - z0) - (az - z0) * (x1 - x0)) / d;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) hit = true;
  });
  return hit;
}
// re-pick the corner to head for: one we can actually walk to in a straight line, best on the way
function repickNode(i, f) {
  const n0 = A.nd[i], P0 = n0 >= 0 ? C.ped[n0] : null;
  if (P0 && ((P0.x - A.x[i]) ** 2 + (P0.z - A.z[i]) ** 2 <= 36 || (losClear(A.x[i], A.z[i], P0.x, P0.z) && !wallCross(A.x[i], A.z[i], P0.x, P0.z)))) return;
  let best = -1, bv = 1e18;
  pedHash.query(A.x[i], A.z[i], 80, (q) => {
    const Q = C.ped[q], d = Math.hypot(Q.x - A.x[i], Q.z - A.z[i]);
    const v = f[q] + d * 2;
    if (v < bv && losClear(A.x[i], A.z[i], Q.x, Q.z) && !wallCross(A.x[i], A.z[i], Q.x, Q.z)) { bv = v; best = q; }
  });
  if (best >= 0) A.nd[i] = best;
}
// follow a distance field over the sidewalk graph
function navGraph(i, field, sp, dt) {
  let nd = A.nd[i];
  if (nd < 0 || nd >= C.ped.length || !C.ped[nd].nb.length) nd = A.nd[i] = nearPed(A.x[i], A.z[i]);
  const P = C.ped[nd];
  const d = steer(i, P.x, P.z, sp, dt, 0.05);
  if (d < 1.5 || d < 3.8 && covered(i)) {
    let best = -1, bv = field[nd];
    for (const q of P.nb) if (field[q] < bv - 0.01) { bv = field[q]; best = q; }
    if (best >= 0) A.nd[i] = best;
    return best < 0;
  }
  return false;
}

export function nearestDoor(x, z, maxD, who = -1, zed = false) {
  let best = null, bd = maxD * maxD;
  const a = cellOf(x), b = cellOf(z);
  for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) {
    const lot = C.lots[C.lotGrid[(a + da + 1) * (N + 1) + (b + db + 1)]];
    if (!lot) continue;
    for (const bd_ of lot.buildings) {
      if (!bd_.door || bd_.channel || bd_.collapsed || bd_.burn > 0 || bd_.shelter) continue;
      if (!zed && (bd_.dst === 1 || (bd_.inf > 0 && !(bd_.occ === 0 && !(bd_.bang > 0) && who >= 0 && A.panic[who] < 0.9 && (who + bd_.id) % 3 === 0)) || (who >= 0 && bd_.refused === who))) continue;
      const d = (bd_.door.x - x) ** 2 + (bd_.door.z - z) ** 2;
      if (d < bd) { bd = d; best = bd_; }
    }
  }
  return best;
}

// ---------------- combat ----------------
export function kill(i, cause, perm = false) {
  const wasRole = A.role[i], wasSt = A.st[i];
  if (A.pid[i] >= 0 && P.has(A.pid[i])) lifeEv(A.pid[i], wasSt === ST.ZOMBIE ? 'destroyed' : 'died', { cause, x: A.x[i], z: A.z[i] });
  if (wasSt === ST.ZOMBIE) { W.stats.zombiesKilled++; }
  // whatever way they were going, they go on going for a moment
  if (A.downT[i] <= 0 && A.upT[i] <= 0) { BD.lie[i] = fallOf(A.pid[i]); shove(i, A.vx[i] * 0.6, A.vz[i] * 0.6); }
  BD.hold[i] = -1; A.st[i] = ST.CORPSE; A.vx[i] = A.vz[i] = 0; A.tgt[i] = -1; A.deadT[i] = 0; A.downT[i] = A.upT[i] = A.tackT[i] = 0; A.pin[i] = -1;
  if (cause === 'explosion' || cause === 'crush' || (cause === 'headshot' && Math.random() < 0.3)) sfx('gib', A.x[i], A.z[i], 0.7);
  if (wasSt === ST.ZOMBIE) sfx('zdeath', A.x[i], A.z[i], 0.8); else if (wasSt === ST.ALIVE) sfx(A.female[i] ? 'hurtF' : 'hurtM', A.x[i], A.z[i], 0.9);
  fx_bloodPool(A.x[i], A.z[i]);
  if (perm || cause === 'explosion' || cause === 'headshot' || cause === 'crush') { A.rise[i] = -1; permDead.push(i); }
  else if (wasSt === ST.ZOMBIE) { A.rise[i] = R(6, 16); }
  else if (cause === 'zombie' || A.bite[i] > 0 || cause === 'turn') { A.rise[i] = (cause === 'turn' ? R(3, 8) : R(7, 16)) / ZK; }
  else { A.rise[i] = -1; permDead.push(i); }
  if (wasSt === ST.ALIVE) {
    W.stats.killed++;
    if (wasRole === RO.COP || wasRole === RO.SWAT) { W.stats.copsDown++; shakeAround(A.x[i], A.z[i]); onCopDown(i, cause); W.dbgCause = W.dbgCause || {}; W.dbgCause[cause] = (W.dbgCause[cause] || 0) + 1; }
    if (wasRole === RO.SOLDIER) W.stats.soldiersDown++;
    if (cause === 'collateral' && wasRole === RO.CIV) W.stats.collateral++;
  }
  if (cause === 'explosion') { A.burn[i] = 1; }
}

function zombieAttack(z, v) {
  W.stats.hits = (W.stats.hits || 0) + 1;
  A.cd[z] = R(0.9, 1.4) / Math.sqrt(ZK);
  let dmg = R(16, 30) * Math.sqrt(ZK), bite = Math.min(1, CFG.bite * (0.75 + 0.25 * ZK));
  const role = A.role[v];
  if (role === RO.COP) { dmg *= 0.8; bite *= 0.9; }
  if (role === RO.SWAT) { dmg *= 0.55; bite *= 0.45; }
  if (role === RO.SOLDIER) { dmg *= 0.6; bite *= 0.5; }
  const pinned = A.downT[v] > 0, held = BD.hold[v] >= 0;
  if (pinned) bite *= 1.6; else if (held) { bite *= 0.5; dmg *= 0.5; } // fending them off at arm's length
  if (A.shield[v] && !pinned) {
    const fx = Math.sin(A.h[v]), fz = Math.cos(A.h[v]);
    const dx = A.x[z] - A.x[v], dz = A.z[z] - A.z[v], d = Math.hypot(dx, dz) || 1;
    if ((dx * fx + dz * fz) / d > 0.2 && Math.random() < 0.8) {
      // the infected slams into the shield and tries to force its way through
      A.cd[z] += 0.35; A.pound[z] = 1.0; A.atkT[z] = 0;
      A.hitT[v] = 0.45; shove(v, -(dx / d) * 1.7, -(dz / d) * 1.7);
      sfx('clang', A.x[v], A.z[v], 0.8);
      // too many of them pressing on the shield: the line breaks and the officer goes down
      let press = 0;
      zgrid.query(A.x[v], A.z[v], 2.0, (j) => { if (A.st[j] === ST.ZOMBIE && A.pound[j] > 0 && (A.x[j] - A.x[v]) ** 2 + (A.z[j] - A.z[v]) ** 2 < 4) press++; });
      if (press >= 3 && Math.random() < 0.1 * (press - 2)) { knockDown(z, v); shove(v, -(dx / d) * 2, -(dz / d) * 2); if (Math.random() < 0.7) say(v, pick(["They're breaking through!", 'Shield down!', "Can't hold them!"]), 1.6); }
      return;
    }
  }
  A.hp[v] -= dmg; A.atkT[z] = 0.8;
  if (!pinned && !held) { if (role === RO.CIV) A.stun[v] = Math.max(A.stun[v], R(1.1, 2.0)); else A.hitT[v] = 0.45; }
  sfx(Math.random() < 0.5 ? 'claw' : 'bite', A.x[v], A.z[v], 0.7); if (pinned && Math.random() < 0.5) sfx('tear', A.x[v], A.z[v], 0.6);
  if (Math.random() < 0.6) sfx(role === RO.CIV ? (A.female[v] ? 'screamF' : 'screamM') : 'hurtM', A.x[v], A.z[v], 0.85);
  fx_blood(A.x[v], A.z[v], 0.8); fx_spurt(A.x[v], A.z[v]);
  if (A.bite[v] <= 0 && Math.random() < bite) {
    A.bite[v] = R(CFG.incubMin, CFG.incubMax); W.stats.bites = (W.stats.bites || 0) + 1;
    if (A.pid[v] >= 0) lifeEv(A.pid[v], 'bitten', { x: A.x[v], z: A.z[v], by: A.pid[z] });
    if (A.pid[z] >= 0) lifeEv(A.pid[z], 'bit', { x: A.x[v], z: A.z[v], who: A.pid[v] });
    if (role === RO.CIV) A.hid[v] = Math.random() < CFG.hidden ? 1 : 0;
    else { W.stats.copsBitten++; if (Math.random() < 0.5) radio('UNIT', `Officer bitten at ${locName(A.x[v], A.z[v])}! Requesting EMS!`); }
  }
  if (role === RO.CIV) {
    A.panic[v] = 1;
    if (A.hp[v] > 0 && !pinned && !held) { scare(v, A.x[z], A.z[z]); if (Math.random() < 0.4) say(v, pick(CIV), 1.4); }
  }
  addNoise(A.x[v], A.z[v], 30, 1);
  if (role === RO.CIV) call911(A.x[v], A.z[v]);
  if (A.hp[v] <= 0) { kill(v, 'zombie'); A.mode[z] = MD.ZF; A.tm[z] = R(5, 11); A.tgt[z] = v; }
}

// where a missed round goes: just past the target, a hand's width to a metre off the line, and on beyond
export function missPoint(sx, sz, tx, tz) {
  const dx = tx - sx, dz = tz - sz, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
  const side = (Math.random() < 0.5 ? -1 : 1) * R(0.35, 1.0), past = R(3, 9);
  return [tx + ux * past - uz * side * (1 + past / d), tz + uz * past + ux * side * (1 + past / d)];
}
function shoot(i, t) {
  const role = A.role[i];
  const d = Math.hypot(A.x[t] - A.x[i], A.z[t] - A.z[i]);
  // most rounds hit the body; only some find the head; a clean miss still goes right past them
  let acc = (role === RO.COP ? 0.8 : role === RO.SWAT ? 0.88 : 0.92) - d * 0.006 - W.night * 0.1 - (W.fogK || 0) * 0.15 - (W.rainK || 0) * 0.05 - Math.min(0.15, A.seen[i] * 0.04);
  if (A.weap[i] === 1) acc -= 0.04;
  acc -= fatigueOf(i) * 0.22 + (W.slack || 0) * 0.28; tire(i, 0.008);
  const hs = W.headDoc ? (role === RO.COP ? 0.17 : role === RO.SWAT ? 0.28 : 0.42) : (role === RO.COP ? 0.03 : role === RO.SWAT ? 0.05 : 0.08);
  addNoise(A.x[i], A.z[i], 130, 1.2);
  addEvent(A.x[i], A.z[i], 1);
  const hit = Math.random() < acc;
  let tx = A.x[t], tz = A.z[t];
  if (!hit) { const m = missPoint(A.x[i], A.z[i], tx, tz); tx = m[0]; tz = m[1]; }
  // muzzle at the gun, roughly 1.3 m up and 0.9 m ahead of the shooter (model scale)
  fx_tracer(A.x[i] + Math.sin(A.h[i]) * 1.1, A.z[i] + Math.cos(A.h[i]) * 1.1, tx, tz);
  const rifle = A.weap[i] === 2;
  A.fireT[i] = rifle ? 0.16 : 0.24;
  W.shotRate = (W.shotRate || 0) + 1;
  sfx(rifle ? 'rifle' : (role === RO.COP && i % 4 === 0) ? 'shotgun' : 'pistol', A.x[i], A.z[i], 1);
  if (A.ammo[i] > 0) A.ammo[i]--;
  if (A.ammo[i] === 0) { A.reloadT[i] = (rifle ? 2.2 : 1.6) * (1 + fatigueOf(i) * 0.5); A.ammo[i] = rifle ? 30 : 15; sfx(rifle ? 'reloadR' : (role === RO.COP && i % 4 === 0) ? 'shell' : 'reloadP', A.x[i], A.z[i], 0.7); if (Math.random() < 0.35) say(i, 'Reloading!', 1.4); }
  if (hit) {
    fx_spurt(A.x[t], A.z[t]); fx_blood(A.x[t], A.z[t], 0.6);
    { const ux = A.x[t] - A.x[i], uz = A.z[t] - A.z[i], l = Math.hypot(ux, uz) || 1, k = rifle ? 0.7 : 0.5; shove(t, ux / l * k, uz / l * k); }
    if (A.st[t] === ST.ZOMBIE) {
      if (Math.random() < hs * 0.5 / Math.sqrt(ZK)) { W.stats.headshots++; kill(t, 'headshot', true); if (Math.random() < 0.15) say(i, role === RO.SOLDIER ? 'Target down!' : 'Suspect down!'); }
      else { A.hp[t] -= (role === RO.SOLDIER ? 9 : role === RO.SWAT ? 7 : 5) * (A.weap[i] === 2 ? 1.2 : 1); A.stun[t] = Math.max(A.stun[t], 0.15); A.hitT[t] = 0.45; if (A.hp[t] <= 0) kill(t, 'shot'); }
    } else if (A.st[t] === ST.ALIVE) { A.hp[t] -= 35; hurt(t, 'shot'); if (A.hp[t] <= 0) kill(t, 'collateral'); }
  } else if (Math.random() < 0.1) {
    // stray round
    let victim = -1;
    grid.query(tx, tz, 3, (j) => { if (A.st[j] === ST.ALIVE && A.role[j] === RO.CIV) { victim = j; return true; } });
    if (victim >= 0) { A.hp[victim] -= R(30, 70); fx_blood(A.x[victim], A.z[victim]); A.panic[victim] = 1; hurt(victim, 'stray'); if (A.hp[victim] <= 0) kill(victim, 'collateral'); }
  }
}

// ---------------- agent update ----------------
let frameNo = 0;
function rebuildGrid() {
  grid.clear(); hgrid.clear(); zgrid.clear(); zlist.length = 0;
  let street = 0, zs = 0, resp = 0, bit = 0, cor = 0, wl = 0, ez = 0;
  for (let i = 0; i < A.n; i++) {
    const s = A.st[i];
    if (s === ST.FREE) continue;
    grid.add(i, A.x[i], A.z[i]);
    if (s === ST.ALIVE) { if (!CAR.has(i)) hgrid.add(i, A.x[i], A.z[i]); } else if (s === ST.ZOMBIE) zgrid.add(i, A.x[i], A.z[i]);
    if (s === ST.ALIVE) { if (A.role[i] === RO.CIV) { street++; if (A.x[i] < RP(RIVER + 1)) wl++; } else resp++; if (A.bite[i] > 0) bit++; }
    else if (s === ST.ZOMBIE) { zs++; zlist.push(i); if (A.x[i] > RP(RIVER + 1)) ez++; }
    else cor++;
  }
  S.street = street; S.zombies = zs; S.responders = resp; S.bitten = bit; S.corpses = cor; S.westLiving = wl; S.eastZ = ez;
}

// ---------- barriers ----------
const barById = (id) => { for (let k = BARS.length - 1; k >= 0; k--) if (BARS[k].id === id) return BARS[k]; return null; };
// someone is pressed against a standing barrier this frame
function atBarrier(i, dt) {
  const b = barById(A.bar[i]); if (!b || b.state !== 'up') { A.bar[i] = -1; return; }
  const ac = local(b, A.x[i], A.z[i])[1];
  const side = ac >= 0 ? 1 : -1;
  if (A.st[i] === ST.ZOMBIE) {
    // only when it actually wants to get to the other side
    const t = A.tgt[i];
    let want = t >= 0 ? (local(b, A.x[t], A.z[t])[1] * side < 0) : (A.mode[i] === MD.ZN || A.mode[i] === MD.ZC || A.mode[i] === MD.ZH);
    if (t < 0 && A.mode[i] === MD.ZD && A.nd[i] >= 0) { const q = C.buildings[A.nd[i]], w = WINB[i] === q.id && WIN[i] >= 0 && q.win ? q.win[WIN[i]] : q.door; want = !!w && local(b, w.x, w.z)[1] * side < 0; }
    if (!want) return;
    A.barT[i] += dt; b.press += dt; b.pressT = 0.3;
    A.h[i] = Math.atan2(-b.nx * side, -b.nz * side); A.pound[i] = 0.35;
    b.hp -= dt * (A.fast[i] ? 7 : 5) * ZK; b.shake = Math.min(1, b.shake + dt * 3);
    if (Math.random() < dt * 1.0) sfx(b.type === 'jersey' || b.type === 'wall' ? 'concHit' : b.type === 'fence' || b.type === 'gate' || b.type === 'scrap_a' && Math.random() < 0.5 ? 'chain' : 'woodHit', b.x, b.z, 0.55);
    if (b.hp <= 0) { knockOver(b, -side); sfx('crash', b.x, b.z, 0.8); addNoise(b.x, b.z, 50, 2); return; }
    const crowd = b.press > 2.5; // several pressing at once boost each other up
    if (BTYPE[b.type].climb > 0 && A.barT[i] > (A.fast[i] ? 0.6 : 1.4) + (i % 7) * 0.12 && Math.random() < dt * (crowd ? 2.2 : 0.9)) startClimb(i, b, side, BTYPE[b.type].climb * (A.fast[i] ? 0.9 : 1.25));
  } else if (A.role[i] === RO.CIV && A.panic[i] > 0.5 && (A.mode[i] === MD.FLEE || A.mode[i] === MD.EXIT || A.mode[i] === MD.EVAC)) {
    A.barT[i] += dt;
    if (BTYPE[b.type].climb > 0 && A.barT[i] > 0.5 && Math.random() < dt * 1.5) startClimb(i, b, side, BTYPE[b.type].climb * 1.4);
  }
}
function startClimb(i, b, side, dur) {
  A.climbT[i] = dur; A.cdur[i] = dur; A.barT[i] = 0;
  A.cfx[i] = A.x[i]; A.cfz[i] = A.z[i];
  const off = b.thick / 2 + 0.55;
  A.clx[i] = A.x[i] - b.nx * side * (off * 2 + 0.2); A.clz[i] = A.z[i] - b.nz * side * (off * 2 + 0.2);
  A.h[i] = Math.atan2(-b.nx * side, -b.nz * side); A.vx[i] = A.vz[i] = 0;
}
function updateClimb(i, dt) {
  A.climbT[i] -= dt;
  const k = 1 - Math.max(0, A.climbT[i]) / A.cdur[i];
  const m = k < 0.35 ? 0 : k > 0.85 ? 1 : (k - 0.35) / 0.5; // hands on, swing over, drop down
  const e = m * m * (3 - 2 * m);
  A.x[i] = A.cfx[i] + (A.clx[i] - A.cfx[i]) * e; A.z[i] = A.cfz[i] + (A.clz[i] - A.cfz[i]) * e;
  if (A.climbT[i] <= 0) { A.climbT[i] = 0; A.stagT[i] = 0.25; pushOut(i); }
}
export function updateBarriers(dt) {
  for (const b of BARS) {
    if (b.shake > 0) b.shake = Math.max(0, b.shake - dt * 1.5); if (b.rise < 1 && b.state === 'up') b.rise = Math.min(1, b.rise + dt * 1.3);
    if (b.pressT > 0) { b.pressT -= dt; if (b.pressT <= 0) b.press = 0; }
    if (b.state === 'down' && b.tilt < 1) b.tilt = Math.min(1, b.tilt + dt * 2.2);
  }
}

export function breakDoor(b) {
  if (b.dst === 1) return;
  b.dst = 1; b.dhp = 0; b.barr = 0; b.brokeT = W.t; b.scDrops = 0; b.doorPl = 0; b.breachT = W.t;
  sfx('door', b.door.x, b.door.z, 1); sfx('wood', b.door.x, b.door.z, 0.8); if (b.style === 0) sfx('window', b.door.x, b.door.z, 0.8);
  for (let k = 0; k < 6; k++) fx_dust(b.door.x, b.door.z, 0.3);
  addNoise(b.door.x, b.door.z, 60, 2);
  if (b.occ > 0 && Math.random() < 0.5) radio('DISP', `Caller says the infected just broke into ${b.name || 'a building'} at ${locName(b.door.x, b.door.z)}. ${b.occ} people inside.`, true);
}

// ---------- walking through doorways ----------
// in: from the sidewalk spot, open the door, step through and walk a few steps inside, then join the indoor crowd.
// out: start just inside, open the door, step out onto the sidewalk.
function doorPts(b, lat) {
  const d = b.door, tx = d.nz, tz = -d.nx;
  return { ox: d.wx + d.nx * 1.2 + tx * lat, oz: d.wz + d.nz * 1.2 + tz * lat, ix: d.wx - d.nx * 1.8 + tx * lat * 0.6, iz: d.wz - d.nz * 1.8 + tz * lat * 0.6 };
}
export function startEnter(i, b) {
  if (!b.door || b.door.wx === undefined) return false;
  const p = doorPts(b, (Math.random() - 0.5) * 0.5);
  A.cfx[i] = A.x[i]; A.cfz[i] = A.z[i]; A.clx[i] = p.ix; A.clz[i] = p.iz;
  const dur = (b.dst === 0 ? 0.55 : 0) + Math.hypot(p.ix - A.x[i], p.iz - A.z[i]) / (A.st[i] === ST.ZOMBIE && A.fast[i] ? 3 : 1.7);
  A.entT[i] = dur; A.edur[i] = dur; A.entB[i] = b.id; A.entIn[i] = 1; A.vx[i] = A.vz[i] = 0;
  if (b.dst === 0 && A.st[i] === ST.ALIVE) sfx('doorOpen', b.door.x, b.door.z, 0.6);
  return true;
}
function startExit(i, b) {
  const p = doorPts(b, (Math.random() - 0.5) * 1.0);
  A.x[i] = p.ix; A.z[i] = p.iz; A.cfx[i] = p.ix; A.cfz[i] = p.iz; A.clx[i] = p.ox + b.door.nx * Math.random() * 1.5; A.clz[i] = p.oz + b.door.nz * Math.random() * 1.5;
  const dur = (b.dst === 0 ? 0.45 : 0) + 3.2 / (A.st[i] === ST.ZOMBIE ? (A.fast[i] ? 3 : 1.1) : 2.2);
  A.entT[i] = dur; A.edur[i] = dur; A.entB[i] = b.id; A.entIn[i] = 0;
  if (b.dst === 0) sfx('doorOpen', b.door.x, b.door.z, 0.5);
  A.h[i] = Math.atan2(b.door.nx, b.door.nz);
}
// out from wherever they were standing in the hall
export function walkOut(i, b, x, z) {
  startExit(i, b); A.x[i] = A.cfx[i] = x; A.z[i] = A.cfz[i] = z;
  const l = Math.hypot(A.clx[i] - x, A.clz[i] - z), dur = (b.dst === 0 ? 0.45 : 0) + l / (A.st[i] === ST.ZOMBIE ? (A.fast[i] ? 3 : 1.1) : A.panic[i] > 0 ? 2.6 : 1.4); A.entT[i] = A.edur[i] = dur;
}
export function civOut(b, panic = 1, pid = -1) {
  if (pid < 0) pid = pidFromBuilding(b);
  if (!b.door || b.door.wx === undefined) return spawnCiv(b.door.x + R(-1.5, 1.5), b.door.z + R(-1.5, 1.5), panic, pid);
  if (duty.get(pid) === 1) { // an officer comes out of the station armed, and holds the street in front of it
    const i = spawnResponder(b.door.x, b.door.z, RO.COP, -1, { pid }); if (i < 0) return -1;
    startExit(i, b); A.gx[i] = b.door.x + b.door.nx * R(2, 6) + b.door.nz * R(-5, 5); A.gz[i] = b.door.z + b.door.nz * R(2, 6) + b.door.nx * R(-5, 5); return i;
  }
  const i = spawnCiv(b.door.x, b.door.z, 0, pid); if (i < 0) return -1;
  startExit(i, b); A.panic[i] = panic; if (panic > 0) A.mode[i] = MD.FLEE;
  return i;
}
export function zedOut(b) {
  if (!b.door || b.door.wx === undefined) return spawnZombie(b.door.x + R(-2, 2), b.door.z + R(-2, 2));
  const i = spawnZombie(b.door.x, b.door.z); if (i < 0) return -1;
  assignPid(i, pidFromBuilding(b));
  startExit(i, b); return i;
}
function updateDoorway(i, dt) {
  const b = C.buildings[A.entB[i]];
  A.entT[i] -= dt;
  const k = 1 - Math.max(0, A.entT[i]) / A.edur[i];
  // first beat: reach for the handle, door swings; then walk the path
  const wait = b && b.dst === 0 ? 0.55 / A.edur[i] : 0;
  const m = k < wait ? 0 : (k - wait) / (1 - wait);
  if (b && b.dst === 0) b.dopenT = W.t + 0.9;
  const nx = A.cfx[i] + (A.clx[i] - A.cfx[i]) * m, nz = A.cfz[i] + (A.clz[i] - A.cfz[i]) * m;
  if (m > 0) { const ex = nx - A.x[i], ez = nz - A.z[i]; if (ex * ex + ez * ez > 1e-6) A.h[i] = Math.atan2(ex, ez); A.anim[i] += dt * 7; }
  else if (b) A.h[i] = Math.atan2(-b.door.nx * (A.entIn[i] ? 1 : -1), -b.door.nz * (A.entIn[i] ? 1 : -1));
  A.vx[i] = (nx - A.x[i]) / Math.max(dt, 1e-4); A.vz[i] = (nz - A.z[i]) / Math.max(dt, 1e-4);
  A.x[i] = nx; A.z[i] = nz;
  if (A.entT[i] > 0) return true;
  A.entT[i] = 0; A.vx[i] = A.vz[i] = 0;
  if (A.entIn[i] && b) {
    // now inside: hand over to the building's indoor crowd at this exact spot
    if (b.dst === 0) sfx('doorClose', b.door.x, b.door.z, 0.5);
    comeIn(b, i);
    release(i);
    return false;
  }
  pushOut(i);
  return true;
}

// ---------- tackles ----------
// a downed person: knocked flat, possibly pinned by an infected on top of them
function updateDowned(i, dt) {
  A.downT[i] -= dt; A.fallT[i] += dt; A.vx[i] = A.vz[i] = 0;
  const z = A.pin[i];
  const held = z >= 0 && A.st[z] === ST.ZOMBIE && A.mode[z] === MD.ZT && A.tgt[z] === i;
  if (held && A.fallT[i] > 1.0 && Math.random() < dt * (A.role[i] === RO.CIV ? 0.05 + 0.08 * A.stam[i] : A.role[i] === RO.COP ? 0.28 : 0.38)) {
    // fought it off
    A.stun[z] = 1.1; A.stagT[z] = 0.9; A.mode[z] = MD.ZW; A.tgt[z] = -1; { const dx = A.x[z] - A.x[i], dz = A.z[z] - A.z[i], d = Math.hypot(dx, dz) || 1; shove(z, dx / d * 3.4, dz / d * 3.4); }
    A.downT[i] = 0;
    if (A.role[i] !== RO.CIV && Math.random() < 0.5) say(i, pick(['Get off me!', 'Get it off!', "I'm up, I'm up!"]), 1.4);
  }
  if (!held && z >= 0 && A.fallT[i] > 0.9 && A.downT[i] > 0.05) A.downT[i] = 0.05;
  if (A.downT[i] <= 0) { A.downT[i] = 0; A.upT[i] = 1.5; A.fallT[i] = 0; }
  // infection still runs while pinned
  if (A.bite[i] > 0) { A.bite[i] -= dt; if (A.bite[i] <= 0) { A.bite[i] = 0.001; kill(i, 'turn'); } }
  return true;
}
export function zombiesNear(x, z, r) { let n = 0; zgrid.query(x, z, r, (j) => { if (A.st[j] === ST.ZOMBIE && (A.x[j] - x) ** 2 + (A.z[j] - z) ** 2 < r * r) n++; }); return n; }
// an infected launches itself at someone; returns true when it takes them down
function tryTackle(z, v) {
  if (A.downT[v] > 0 || A.upT[v] > 0 || A.st[v] !== ST.ALIVE || BD.hold[v] >= 0 || BD.hi[v] > W.t || A.climbT[v] > 0 || A.entT[v] > 0 || ACT.has(v) || CAR.has(v) || GUNNER.has(v)) return false;
  const role = A.role[v];
  let p;
  if (role === RO.CIV) p = 1;
  else {
    const n = zombiesNear(A.x[v], A.z[v], 2.2);
    const base = role === RO.COP ? 0.13 : role === RO.SWAT ? 0.07 : 0.06;
    p = (A.fast[z] ? base : base * 0.4) + Math.max(0, n - 1) * 0.11;
    if (A.shield[v]) { const fx = Math.sin(A.h[v]), fz = Math.cos(A.h[v]), dx = A.x[z] - A.x[v], dz = A.z[z] - A.z[v], d = Math.hypot(dx, dz) || 1; if ((dx * fx + dz * fz) / d > 0.2) p = n >= 3 ? 0.12 * (n - 2) : 0; }
  }
  p = Math.min(0.92, p * ZK);
  A.cd[z] = R(0.5, 0.9);
  if (Math.random() >= p) { if (A.fast[z] && Math.random() < 0.3) { A.stagT[z] = 0.5; } if (role === RO.CIV && A.terr[v] <= 0) scare(v, A.x[z], A.z[z]); sfx('biteMiss', A.x[v], A.z[v], 0.6); return false; }
  // running flat out: the weight of it takes them both straight to the ground. Walking up: it gets hold of them, and they fight it on their feet
  const dx = A.x[v] - A.x[z], dz = A.z[v] - A.z[z], d = Math.hypot(dx, dz) || 1, run = (A.vx[z] * dx + A.vz[z] * dz) / d;
  if (A.fast[z] && Math.hypot(A.vx[z], A.vz[z]) > RUN && run > 1.2) {
    const behind = Math.abs(angDiff(A.h[v], Math.atan2(-dx, -dz))) > 1.75, k = Math.min(3, 1 + run * 0.32);
    knockDown(z, v, behind ? 4 : 3); A.tackT[z] = 0.6; shove(v, dx / d * k, dz / d * k); shove(z, dx / d * k * 1.25, dz / d * k * 1.25); return true;
  }
  grab(z, v);
  return true;
}
const RUN = 2.5; // m/s: faster than this and there is no standing up to it
// they get hold of someone, who fights to stay up and get loose. From behind if that's where they came from
function grab(z, v) {
  const dx = A.x[z] - A.x[v], dz = A.z[z] - A.z[v], a = Math.atan2(dx, dz), rush = (A.vx[z] - A.vx[v]) * -dx + (A.vz[z] - A.vz[v]) * -dz, hard = rush / (Math.hypot(dx, dz) || 1) > 2.6;
  A.mode[z] = MD.ZG; A.tgt[z] = v; A.cd[z] = R(0.7, 1.2); A.pound[z] = 0; A.atkT[z] = 0;
  BD.hold[v] = z; BD.ht[v] = 0; BD.hm[v] = hard ? 0.5 : 0.6; BD.hk[v] = Math.abs(angDiff(A.h[v], a)) > 1.75 && Math.random() < 0.65 ? 1 : 0; // (the rest spin round to face it)
  BD.ha[v] = a;
  if (hard) { const l = Math.hypot(A.vx[z], A.vz[z]) || 1, k = Math.min(3, l * 0.6); shove(v, A.vx[z] / l * k, A.vz[z] / l * k); } // the weight of someone running into you
  A.vx[v] = A.vz[v] = A.vx[z] = A.vz[z] = 0; A.stun[v] = 0; A.fireT[v] = A.reloadT[v] = A.hitT[v] = A.stagT[v] = 0;
  sfx(A.role[v] === RO.CIV ? (A.female[v] ? 'screamF' : 'screamM') : 'hurtM', A.x[v], A.z[v], 0.8); addNoise(A.x[v], A.z[v], 35, 1);
  if (A.role[v] === RO.CIV) { A.panic[v] = 1; call911(A.x[v], A.z[v]); }
}
const letGo = (v) => { const z = BD.hold[v]; BD.hold[v] = -1; BD.hi[v] = W.t + 1.3; if (z >= 0 && A.mode[z] === MD.ZG && A.tgt[z] === v) { A.mode[z] = MD.ZW; A.tgt[z] = -1; } return z; };
// one step of a struggle on their feet
function updateHeld(i, dt) {
  const z = BD.hold[i], role = A.role[i]; A.vx[i] = A.vz[i] = 0;
  if (A.st[z] !== ST.ZOMBIE || A.mode[z] !== MD.ZG || A.tgt[z] !== i || A.stun[z] > 0.2) { letGo(i); A.stagT[i] = 0.3; if (role === RO.CIV) scare(i, A.x[z], A.z[z]); return; } // somebody dealt with it
  BD.ht[i] += dt; const t = BD.ht[i];
  let help = 0; if ((i + frameNo) % 4 === 0) { zgrid.query(A.x[i], A.z[i], 1.4, (j) => { if (j !== z && A.st[j] === ST.ZOMBIE && A.tgt[j] === i && (A.x[j] - A.x[i]) ** 2 + (A.z[j] - A.z[i]) ** 2 < 1.5) help++; }); BD.help[i] = help; } else help = BD.help[i];
  const id = role === RO.CIV ? ident(A.pid[i]).age : 30, s = role === RO.CIV ? (0.17 + 0.17 * A.stam[i]) * (0.4 + 0.6 * A.hp[i] / 100) * (id < 14 || id > 66 ? 0.65 : 1) : role === RO.COP ? 0.36 : 0.44;
  const p = (A.fast[z] ? 0.235 : 0.17) * (0.6 + 0.4 * ZK) + Math.min(3, help) * 0.14 + Math.max(0, t - 4) * 0.04; // arms tire if (role === RO.CIV) A.stam[i] = Math.max(0.1, A.stam[i] - dt * 0.05);
  BD.hm[i] += (s - p) * dt + (Math.random() - 0.5) * 0.9 * Math.sqrt(dt); if (t < 1.1) BD.hm[i] = Math.max(0.05, BD.hm[i]);
  // the two of them lurch about, whoever's winning driving the other back
  const a = BD.ha[i] += (Math.sin(t * 2.1 + i) * 0.35) * dt, ux = Math.sin(a), uz = Math.cos(a), push = (0.5 - Math.min(1, BD.hm[i])) * 0.9 + Math.sin(t * 3.7 + i) * 0.45;
  A.x[i] -= ux * push * dt; A.z[i] -= uz * push * dt; pushOut(i);
  const k = Math.min(1, dt * 9), r = REACH[BD.hk[i]], gx = A.x[i] + ux * r - A.x[z], gz = A.z[i] + uz * r - A.z[z], gd = Math.hypot(gx, gz), gk = Math.min(k, 3.5 * dt / (gd || 1)); A.x[z] += gx * gk; A.z[z] += gz * gk; A.vx[z] = A.vz[z] = 0;
  A.h[i] += angDiff(A.h[i], BD.hk[i] ? a + Math.PI : a) * k; A.h[z] += angDiff(A.h[z], a + Math.PI) * k;
  if (A.bite[i] > 0) { A.bite[i] -= dt; if (A.bite[i] <= 0) { A.bite[i] = 0.001; letGo(i); kill(i, 'turn'); return; } }
  if (t < 1.1) return;
  if (BD.hm[i] >= 1) { // free: a shove that sends it reeling
    letGo(i); A.stun[z] = R(1, 1.6); A.stagT[z] = 1; shove(z, ux * 4.2, uz * 4.2); A.shoveT[i] = 0.5; A.gx[i] = A.x[z]; A.gz[i] = A.z[z]; sfx('bash', A.x[i], A.z[i], 0.5);
    if (Math.random() < 0.5) say(i, pick(role === RO.CIV ? ['Get off me!', 'No! No!', 'Get away!'] : ['Get off me!', 'Get back!', "I'm clear!"]), 1.3);
  } else if (BD.hm[i] <= 0) { const kind = BD.hk[i]; BD.hold[i] = -1; knockDown(z, i, kind ? 4 : 3); shove(i, -ux * 1.6, -uz * 1.6); }
}
// off their feet without anyone on top of them: hit by a car, thrown by a blast
function floor(i, dx, dz, t) {
  if (A.downT[i] > 0) return; if (BD.hold[i] >= 0) letGo(i);
  A.downT[i] = t; A.fallT[i] = 0; A.upT[i] = 0; A.pin[i] = -1; A.stun[i] = 0; A.stagT[i] = 0; A.shoveT[i] = 0; A.fireT[i] = A.reloadT[i] = A.hitT[i] = 0;
  BD.lie[i] = Math.sin(A.h[i]) * dx + Math.cos(A.h[i]) * dz > 0 ? 4 : 3; // hit in the back: onto their face
}
// taken to the ground. way: 3 on their back, 4 on their face; already: they're down there already
export function knockDown(z, v, way = 3, already = false) {
  const role = A.role[v]; if (BD.hold[v] >= 0 && BD.hold[v] !== z) letGo(v); BD.hold[v] = -1; BD.lie[v] = way;
  A.tackT[z] = 0; A.mode[z] = MD.ZT; A.tgt[z] = v; A.cd[z] = 0.75; A.pound[z] = 0;
  if (way === 3) A.h[v] = Math.atan2(A.x[z] - A.x[v], A.z[z] - A.z[v]); // falls backwards, away from the attacker
  A.downT[v] = role === RO.CIV ? R(5, 9) : R(3, 6); A.fallT[v] = already ? 0.7 : 0; A.pin[v] = z; A.stun[v] = 0; A.vx[v] = A.vz[v] = 0;
  A.fireT[v] = 0; A.reloadT[v] = 0; A.hitT[v] = 0;
  sfx('thud', A.x[v], A.z[v], 0.9);
  sfx(role === RO.CIV ? (A.female[v] ? 'screamF' : 'screamM') : 'hurtM', A.x[v], A.z[v], 0.9);
  addNoise(A.x[v], A.z[v], 40, 1);
  if (role === RO.CIV) { A.panic[v] = 1; call911(A.x[v], A.z[v]); }
  else { if (Math.random() < 0.5) radio('UNIT', `${pick(['Officer down', 'Man down', 'They took him down'])}! ${locName(A.x[v], A.z[v])}!`, true); }
}

const BODY = {
  skip: (i) => A.climbT[i] > 0 || A.entT[i] > 0 || (CAR.size && CAR.has(i)) || (GUNNER.size && GUNNER.has(i)) || (ACT.size && ACT.has(i)),
  // lying on the ground, rather than on the way down or back up?
  flat: (i) => { const s = A.st[i]; if (s === ST.CORPSE) return (A.deadT[i] > 0.6 || BD.lie[i] >= 3) && !(A.rise[i] > 0 && A.rise[i] < 1); if (s !== ST.ALIVE) return false; return A.downT[i] > 0 ? A.fallT[i] > 0.4 : A.upT[i] > 0.9 || (A.mode[i] === MD.INJ && A.role[i] === RO.CIV); },
  fix: pushOut,
  // two people run into each other hard enough to notice
  bump(i, j, dx, dz, vn) {
    const slow = A.vx[i] ** 2 + A.vz[i] ** 2 < A.vx[j] ** 2 + A.vz[j] ** 2 ? i : j, fast = slow === i ? j : i, k = (slow === j ? 1 : -1) * vn * 0.4; shove(slow, dx * k, dz * k);
    if (A.st[slow] === ST.ZOMBIE) A.stagT[slow] = Math.max(A.stagT[slow], 0.35); else if (A.st[slow] === ST.ALIVE && A.vx[slow] ** 2 + A.vz[slow] ** 2 < 1.5) { A.hitT[slow] = 0.45; if (W.phase <= 1 && A.role[slow] === RO.CIV && A.panic[slow] < 0.3 && Math.random() < 0.15) say(slow, pick(['Hey!', 'Watch it!', 'Excuse you!']), 1.3); }
    if (vn > 3.4 && A.st[fast] === ST.ALIVE && A.role[fast] === RO.CIV && Math.random() < 0.3) A.stagT[fast] = 1.1; // loses their footing for a moment
  },
};
// get down beside someone on the ground and stay there. true once they're in place
function beside(i, t, dt) {
  if (!claim(i, t, A, inWall)) { steer(i, A.x[t], A.z[t], 1.5, dt, 1.7); return false; }
  const px = place.x, pz = place.z, ph = place.h, d = Math.hypot(px - A.x[i], pz - A.z[i]);
  if (d > 0.16) { steer(i, px, pz, Math.min(2.8, Math.max(0.7, d * 5)), dt, 0.02); if (d > 0.4) return false; } else A.vx[i] = A.vz[i] = 0;
  A.h[i] += angDiff(A.h[i], ph) * Math.min(1, dt * 9); kneel(i); return true;
}
export function updateAgents(step) {
  ZK = Math.max(1, CFG.brutal || 1);
  frameNo++; looks = 3; if (updatePaths(step)) recomputeFields();
  // people nobody can see (or who are only specks from up here) take every other turn, twice as long: same city, half the work
  const cv = W.camView, half = cv && step < 0.085, far = half && cv.h > 330, vx0 = cv ? cv.x0 - 18 : 0, vx1 = cv ? cv.x1 + 18 : 0, vz0 = cv ? cv.z0 - 18 : 0, vz1 = cv ? cv.z1 + 18 : 0;
  rebuildGrid();
  const sightDay = 14, sightNight = 9; // the dead see poorly: sound (and light at night) does most of the work
  const sight = (sightDay + (sightNight - sightDay) * W.night) * (0.8 + 0.2 * ZK) * (W.sightK ?? 1);
  for (let i = 0; i < A.n; i++) {
    const s = A.st[i];
    if (s === ST.FREE) continue; let dt = step;
    if (half && s !== ST.CORPSE && (far || A.x[i] < vx0 || A.x[i] > vx1 || A.z[i] < vz0 || A.z[i] > vz1)) { if ((i + frameNo) & 1) continue; dt = step * 2; }
    if (A.x[i] !== A.x[i] || A.z[i] !== A.z[i]) { release(i); continue; } // NaN guard
    if (A.say[i] > 0) A.say[i] -= dt;
    if (s === ST.CORPSE) {
      if (A.deadT[i] < 5) A.deadT[i] += dt;
      if (A.rise[i] > 0) {
        A.rise[i] -= dt;
        if (A.rise[i] <= 0) {
          spawnZombie(A.x[i], A.z[i], i);
          W.stats.turned++;
          if (W.outbreakT < 0) { W.outbreakT = W.t; W.outbreakClock = W.clock; }
          onRise(i);
        }
      }
      continue;
    }
    A.age[i] += dt;
    if (A.fireT[i] > 0) A.fireT[i] -= dt; if (A.reloadT[i] > 0) A.reloadT[i] -= dt; if (A.hitT[i] > 0) A.hitT[i] -= dt;
    if (A.atkT[i] > 0) A.atkT[i] -= dt; if (A.bashT[i] > 0) A.bashT[i] -= dt; if (A.batT[i] > 0) A.batT[i] -= dt; if (A.pound[i] > 0) A.pound[i] -= dt;
    if (A.stagT[i] > 0) { A.stagT[i] -= dt; A.vx[i] *= 0.92; A.vz[i] *= 0.92; }
    if (A.tackT[i] > 0) A.tackT[i] -= dt; if (A.terr[i] > 0) A.terr[i] -= dt;
    if (A.shoveT[i] > 0) { A.shoveT[i] -= dt; A.vx[i] = A.vz[i] = 0; if (A.shoveT[i] <= 0) { if (A.role[i] === RO.CIV) scare(i, A.gx[i], A.gz[i]); } else continue; }
    if (A.climbT[i] > 0) { updateClimb(i, dt); continue; }
    if (A.entT[i] > 0) { if (!updateDoorway(i, dt)) continue; continue; }
    A.bar[i] = -1;
    if (s === ST.ALIVE && A.downT[i] > 0) { if (updateDowned(i, dt)) continue; }
    if (A.upT[i] > 0) { A.upT[i] -= dt; A.vx[i] = A.vz[i] = 0; if (A.upT[i] <= 0 && A.role[i] === RO.CIV) { const z = A.pin[i]; scare(i, z >= 0 ? A.x[z] : A.x[i] - Math.sin(A.h[i]), z >= 0 ? A.z[z] : A.z[i] - Math.cos(A.h[i])); A.pin[i] = -1; } continue; }
    if (s === ST.ALIVE && BD.hold[i] >= 0) { updateHeld(i, dt); continue; }
    if (A.stun[i] > 0 && s === ST.ALIVE && A.role[i] === RO.CIV && A.stun[i] > 0.3 && Math.random() < dt * (0.25 + 0.5 * A.stam[i]) * (A.hp[i] / 100)) {
      // fights free: shove whoever has hold of them
      zgrid.query(A.x[i], A.z[i], 1.6, (j) => { if (A.st[j] === ST.ZOMBIE && A.mode[j] !== MD.ZT && A.stun[j] <= 0) { A.stun[j] = 0.8; A.stagT[j] = 0.8; const dx = A.x[j] - A.x[i], dz = A.z[j] - A.z[i], d = Math.hypot(dx, dz) || 1; shove(j, dx / d * 3.2, dz / d * 3.2); } });
      A.stun[i] = 0; A.shoveT[i] = 0.5; sfx('bash', A.x[i], A.z[i], 0.5);
      { let zx = A.x[i], zz = A.z[i], bd = 9; zgrid.query(A.x[i], A.z[i], 2.5, (j) => { const d2 = (A.x[j] - A.x[i]) ** 2 + (A.z[j] - A.z[i]) ** 2; if (A.st[j] === ST.ZOMBIE && d2 < bd) { bd = d2; zx = A.x[j]; zz = A.z[j]; } }); A.gx[i] = zx; A.gz[i] = zz; }
      if (Math.random() < 0.4) say(i, pick(['Get off me!', 'No! No!', 'Get away!']), 1.3);
    }
    if (A.stun[i] > 0) { if (A.stun[i] > 0.4 && (A.mode[i] === MD.ZT || A.mode[i] === MD.ZG)) { A.mode[i] = MD.ZW; A.tgt[i] = -1; } A.stun[i] -= dt; A.vx[i] *= 0.8; A.vz[i] *= 0.8; move(i, dt); continue; }
    A.cd[i] -= dt;
    // perception tick
    A.per[i] -= dt;
    const perceive = A.per[i] <= 0;
    if (perceive) A.per[i] = s === ST.ZOMBIE ? R(0.3, 0.45) : R(0.22, 0.34);
    if (s === ST.ZOMBIE) updateZombie(i, dt, perceive, sight);
    else if (KEPT.size && KEPT.has(i)) { if (!KEPT.get(i)(i, dt, perceive)) continue; }
    else if (A.role[i] === RO.CIV) { if (!updateCiv(i, dt, perceive, sight)) continue; }
    else updateResponder(i, dt, perceive);
    if (A.bar[i] >= 0 && A.st[i] !== ST.FREE) atBarrier(i, dt); else if (A.barT[i] > 0) A.barT[i] = Math.max(0, A.barT[i] - dt * 2);
    // infection countdown
    if (A.st[i] === ST.ALIVE && A.bite[i] > 0) {
      A.bite[i] -= dt;
      if (A.bite[i] <= 0) { A.bite[i] = 0.001; kill(i, 'turn'); }
    }
  }
  BODY.cx = W.camX ?? 0; BODY.cz = W.camZ ?? 0; BODY.view = 60 + (W.camH || 100) * 1.6; solveBodies(A, step, W.t, BODY);
}

function scan(g, i, r, fn) {
  const x = A.x[i], z = A.z[i], r2 = r * r;
  g.query(x, z, r, (j) => {
    if (j === i) return;
    const dx = A.x[j] - x, dz = A.z[j] - z, d2 = dx * dx + dz * dz;
    if (d2 <= r2) fn(j, dx, dz, d2);
  });
}
const noop = () => {};
function perceiveSep(i, r, fn) {
  let sx = 0, sz = 0;
  const x = A.x[i], z = A.z[i];
  grid.query(x, z, r, (j) => {
    if (j === i) return;
    const dx = A.x[j] - x, dz = A.z[j] - z, d2 = dx * dx + dz * dz;
    if (d2 > r * r) return;
    if (d2 < 0.5 && d2 > 1e-6 && A.st[j] !== ST.CORPSE) {
      const d = Math.sqrt(d2); sx -= (dx / d) * (0.7 - d) * 3; sz -= (dz / d) * (0.7 - d) * 3;
    }
    fn(j, dx, dz, d2);
  });
  A.sx[i] = clamp(sx, -3, 3); A.sz[i] = clamp(sz, -3, 3);
}

function updateCiv(i, dt, perceive, sight) {
  if (ACT.has(i)) return true; // in the middle of a scripted move (acts.js)
  if (CAR.has(i)) { A.vx[i] = A.vz[i] = 0; return true; } // locked in a car (cars.js)
  let mode = A.mode[i];
  if (perceive) {
    let nz = -1, nzd = 1e9, attackSeen = false, corpse = false, panN = 0;
    const calm = A.panic[i] < 0.3 && A.fear[i] < 0.3 && W.phase < 3;
    const hx = Math.sin(A.h[i]), hz = Math.cos(A.h[i]);
    let victim = -1;
    perceiveSep(i, 12.5, (j, dx, dz, d2) => {
      const sj = A.st[j];
      if (sj === ST.CORPSE && d2 < 80) corpse = true;
      else if (sj === ST.ALIVE && A.role[j] === RO.CIV && A.panic[j] > 0.6 && d2 < 150) panN++;
    });
    scan(zgrid, i, sight, (j, dx, dz, d2) => {
      const sj = A.st[j];
      if (sj === ST.ZOMBIE) {
        const attacking = A.tgt[j] >= 0 && A.cd[j] > -1.5;
        let aware = !calm || d2 < 9 || (attacking && d2 < 225);
        if (!aware && d2 < (W.phase <= 1 ? 64 : 196)) { const d = Math.sqrt(d2) || 1; aware = (dx * hx + dz * hz) / d > 0.35; }
        if (!aware) return;
        if (d2 < nzd) { nzd = d2; nz = j; }
        if (attacking && d2 < 400) { attackSeen = true; victim = A.tgt[j]; }
      } else if (sj === ST.CORPSE && d2 < 80) corpse = true;
      else if (sj === ST.ALIVE && A.role[j] === RO.CIV && A.panic[j] > 0.6 && d2 < 150) panN++;
    });
    let p = A.panic[i];
    if (nz >= 0) {
      const d = Math.sqrt(nzd);
      if (attackSeen) p += d < 18 ? 0.5 : 0.2;
      else p += W.phase >= 2 ? 0.14 : (d < 3 ? 0.12 : 0.015);
      if (W.phase >= 3) p += 0.4;
    }
    if (corpse) p += 0.12;
    p += Math.min(0.3, panN * 0.05);
    // noises: gunfire, screams, crashes, explosions all leave a lasting fear
    let f = A.fear[i];
    for (const n of W.noises) {
      if (!n.scary) continue;
      const d2 = (n.x - A.x[i]) ** 2 + (n.z - A.z[i]) ** 2;
      if (d2 < n.r * n.r) { const k = (n.r > 150 ? 0.5 : 0.22) * (1 - Math.sqrt(d2) / n.r); p += k; f += k * 0.6; }
    }
    if (nz >= 0) f += Math.sqrt(nzd) < 15 ? 0.25 : 0.1;
    if (attackSeen) f = Math.max(f, 0.85);
    if (corpse) f += 0.05;
    f += Math.min(0.08, panN * 0.015);
    // fear fades only slowly, and once the outbreak is public nobody on the street is at ease
    const floorF = W.ended ? 0 : W.phase >= 4 ? 0.55 : W.phase >= 3 ? 0.4 : W.phase >= 2 ? 0.15 : 0;
    f = clamp(f - 0.0012, floorF, 1);
    A.fear[i] = f;
    p -= 0.012;
    p = Math.max(p, f * 0.9);
    if (A.terr[i] > 0) p = Math.max(p, 1); // just survived an attack: still terrified
    // a running, screaming crowd can be heard down the block; ordinary street life is quieter but never silent
    if (p > 0.85 && mode === MD.FLEE && Math.random() < 0.04) addNoise(A.x[i], A.z[i], 26, 1, 0);
    else if ((mode === MD.WALK || mode === MD.IDLE || mode === MD.WATCH) && Math.random() < 0.012 && W.noises.length < 130) W.noises.push({ x: A.x[i], z: A.z[i], r: mode === MD.WATCH ? 22 : 15, ttl: 1, scary: 0, kind: 'voice' });
    A.panic[i] = clamp(p, 0, 1);
    // decisions (people with a brain only react on instinct when something is right on them)
    if (A.brain[i] && A.lock[i] > 0) {
      if (nz >= 0 && nzd < 9 && mode !== MD.FLEE && mode !== MD.IDLE) { startFlee(i, A.x[nz], A.z[nz]); mode = MD.FLEE; A.lock[i] = 0; W.rethink = W.rethink || []; W.rethink.push(i); }
    } else if (nz >= 0) {
      const d = Math.sqrt(nzd);
      if (A.panic[i] > 0.45 && (mode === MD.WALK || mode === MD.IDLE || mode === MD.WATCH || mode === MD.HIDE || mode === MD.INJ || (mode === MD.HELP && d < 2.5 && Math.random() < 0.3) || ((mode === MD.EVAC || mode === MD.EXIT || mode === MD.BOARD) && d < 9))) {
        startFlee(i, A.x[nz], A.z[nz]); mode = MD.FLEE;
      } else if (mode === MD.FLEE) { A.gx[i] = A.x[nz]; A.gz[i] = A.z[nz]; A.tm[i] = Math.max(A.tm[i], 2); }
      else if (W.phase <= 1 && (mode === MD.WALK || mode === MD.IDLE) && attackSeen && victim >= 0 && A.st[victim] === ST.ALIVE && A.panic[i] < 0.6 && Math.random() < 0.2) {
        A.mode[i] = mode = MD.HELP; A.tgt[i] = victim; A.tm[i] = R(5, 9); if (Math.random() < 0.4) say(i, pick(['Hey! Get off him!', 'Are you okay?', 'Somebody call 911!', 'Stop!']), 1.6);
      }
      else if (W.phase <= 2 && A.fear[i] < 0.6 && (mode === MD.WALK || mode === MD.IDLE) && attackSeen && d > 10 && d < 28 && Math.random() < 0.25) {
        A.mode[i] = mode = MD.WATCH; A.tm[i] = R(4, 12); A.gx[i] = A.x[nz]; A.gz[i] = A.z[nz];
      }
    } else if ((A.panic[i] > 0.5 || (W.phase >= 3 && !W.ended && A.fear[i] >= 0.35)) && (mode === MD.WALK || mode === MD.IDLE || mode === MD.WATCH)) {
      // panic contagion without seeing a threat
      decideAfterFlee(i); mode = A.mode[i];
    }
    if (!(A.brain[i] && A.lock[i] > 0) && W.evacOn && fields.evac && (mode === MD.WALK || mode === MD.IDLE || mode === MD.EXIT) && A.panic[i] > 0.2 && Math.random() < 0.08) { A.mode[i] = mode = MD.EVAC; A.field[i] = FIELD.EVAC; }
  }
  const run = A.spd[i] * (A.hp[i] < 50 ? 1.3 : 1.25 + 1.3 * A.stam[i]);
  const running = mode === MD.FLEE || ((mode === MD.EXIT || mode === MD.EVAC || mode === MD.HIDE) && A.panic[i] > 0.4 && (A.stam[i] > 0.15 || A.panic[i] > 0.85));
  A.stam[i] = clamp(A.stam[i] + (running ? -0.06 : 0.025) * dt, 0, 1);
  switch (mode) {
    case MD.WALK: {
      if (!walkGraph(i, dt, A.panic[i] > 0.3 || A.field[i] === FIELD.CUSTOM && A.fear[i] > 0.4 ? Math.max(A.spd[i] * 1.6, run * 0.85) : A.spd[i] * (A.hp[i] < 45 ? 0.6 : 1))) return false;
      if (A.brain[i] && A.lock[i] > 0) break;
      if (perceive && Math.random() < 0.004 && W.phase < 3) {
        const b = nearestDoor(A.x[i], A.z[i], 25, i);
        if (b) { A.mode[i] = MD.HIDE; A.tgt[i] = b.id; }
      } else if (perceive && Math.random() < 0.003 && !midRoad(i)) { A.mode[i] = MD.IDLE; A.tm[i] = R(3, 15); }
      break;
    }
    case MD.IDLE: case MD.INJ: {
      steer(i, A.x[i], A.z[i], 0, dt);
      A.tm[i] -= dt; if (A.tm[i] <= 0 && mode === MD.IDLE && !(A.brain[i] && A.lock[i] > 0)) A.mode[i] = MD.WALK;
      break;
    }
    case MD.HELP: {
      const t = A.tgt[i];
      if (t < 0 || A.st[t] === ST.FREE) { A.mode[i] = MD.WALK; break; }
      const d = steer(i, A.x[t], A.z[t], A.spd[i] * 2, dt, 1.2);
      A.tm[i] -= dt;
      if (A.tm[i] <= 0) { A.mode[i] = MD.WALK; A.tgt[i] = -1; }
      break;
    }
    case MD.WATCH: {
      if (Math.random() < dt * 0.15) sfx('shutter', A.x[i], A.z[i], 0.6);
      // the ones filming creep closer for a better shot
      const wd = Math.hypot(A.gx[i] - A.x[i], A.gz[i] - A.z[i]);
      if (wd > 13 && (i % 3) === 0) steer(i, A.gx[i], A.gz[i], 0.6, dt, 0.6); else steer(i, A.x[i], A.z[i], 0, dt);
      A.h[i] += angDiff(A.h[i], Math.atan2(A.gx[i] - A.x[i], A.gz[i] - A.z[i])) * Math.min(1, dt * 4);
      A.tm[i] -= dt; if (A.tm[i] <= 0) A.mode[i] = MD.WALK;
      break;
    }
    case MD.FLEE: {
      const dx = A.x[i] - A.gx[i], dz = A.z[i] - A.gz[i], d = Math.hypot(dx, dz) || 1;
      steer(i, A.x[i] + (dx / d) * 10, A.z[i] + (dz / d) * 10, run, dt);
      A.tm[i] -= dt;
      if (perceive && insideBuilding(A.x[i] + (dx / d) * 3, A.z[i] + (dz / d) * 3, 0.3)) A.tm[i] = 0;
      if (perceive && A.stagT[i] <= 0 && A.panic[i] > 0.9 && Math.random() < 0.012) { A.stagT[i] = 1.1; if (Math.random() < 0.3) say(i, 'Ahh!', 0.8); }
      if (A.tm[i] <= 0) decideAfterFlee(i);
      break;
    }
    case MD.HIDE: {
      const b = C.buildings[A.tgt[i]];
      if (!b || b.burn > 0 || b.collapsed) { A.mode[i] = MD.WALK; A.tgt[i] = -1; break; }
      if (b.fort && b.fort.gate && b.fort.gate.state !== 'down') { // walled in: they come round to the gate and somebody lets them through
        const F = b.fort, u = (A.x[i] - F.g[0]) * b.door.nx + (A.z[i] - F.g[1]) * b.door.nz, v = Math.abs((A.x[i] - F.g[0]) * b.door.nz - (A.z[i] - F.g[1]) * b.door.nx);
        const yard = F.isIn && F.isIn(A.x[i], A.z[i]);
        if (!yard && (v > 1 || u > 1.6 || u < -1.2)) { steer(i, F.go[0], F.go[1], A.panic[i] > 0.4 ? run : A.spd[i], dt); break; }
        if (!yard && u > -1.2) {
          F.knock = W.t + 1; if (F.gate.ajar < 0.2 && F.gate.state === 'up') { A.tm[i] += dt; A.pound[i] = 0.3; if (Math.random() < dt * 0.5) say(i, pick(['Let us in!', 'Open the gate!', 'Please! They\'re coming!']), 1.6); if (A.tm[i] > 9) { A.tm[i] = 0; A.mode[i] = MD.FLEE; startFlee(i, F.g[0], F.g[1]); break; } }
          steer(i, F.gi[0], F.gi[1], A.spd[i] * 1.3, dt, 0.05); break; }
        if (startEnterNear(i, b)) return true;
      }
      if (b.arena && A.z[i] > b.door.z + 21) { const o = (i % 7 - 3) * 0.9; if (Math.abs(A.x[i] - b.door.x) > 3.9 || A.z[i] > b.door.z + 29) { steer(i, b.door.x + o, b.door.z + 26, A.panic[i] > 0.4 ? run : Math.max(1.4, A.spd[i]), dt); break; } }
      const d = steer(i, b.door.x, b.door.z, A.panic[i] > 0.4 ? run : A.spd[i], dt);
      if (d < 1.4 && b.dst === 0 && b.barr > 0.4 && b.occ > 0) {
        // barricaded: bang on the door and beg to be let in
        steer(i, A.x[i], A.z[i], 0, dt);
        A.h[i] = Math.atan2(-b.door.nx, -b.door.nz); A.pound[i] = 0.3; b.knock = 0.5;
        A.tm[i] += dt;
        if (Math.random() < dt * 0.6) { say(i, pick(['Let us in!', 'Please, open the door!', "They're coming, open up!", 'Help us!']), 1.6); }
        if (Math.random() < dt * 2.5) sfx('doorHit', b.door.x, b.door.z, 0.35);
        if (A.tm[i] > R(3, 7)) {
          if ((b.letIn > W.t || (Math.random() < 0.4 && !(b.keepShut > W.t))) && !zombiesNear(b.door.x, b.door.z, 12)) { b.barr = Math.max(0, b.barr - 0.35); if (startEnter(i, b)) return true; comeIn(b, i); release(i); return false; }
          b.refused = i; A.tm[i] = 0; A.mode[i] = MD.FLEE; startFlee(i, A.x[i] + b.door.nx * 5, A.z[i] + b.door.nz * 5);
        }
        break;
      }
      if (d < 1.4) {
        if (startEnter(i, b)) return true;
        comeIn(b, i); release(i); return false;
      }
      break;
    }
    case MD.EXIT: case MD.EVAC: {
      if (!walkGraph(i, dt, A.panic[i] > 0.3 ? run * 0.9 : A.spd[i] * 1.3)) return false;
      if (mode === MD.EVAC && !fields.evac) { A.mode[i] = MD.EXIT; A.field[i] = FIELD.EXIT; }
      break;
    }
    case MD.BOARD: {
      // wait at pickup, board a loading bus
      let bus = A.bus[i] >= 0 ? V.find((v) => v.id === A.bus[i]) : null;
      if (!bus || !bus.loading || bus.state === 'gone') {
        A.bus[i] = -1;
        if (perceive) { for (const v of V) if (v.kind === 'bus' && v.loading && (v.x - A.x[i]) ** 2 + (v.z - A.z[i]) ** 2 < 900) { A.bus[i] = v.id; bus = v; break; } }
      }
      if (bus) {
        const d = steer(i, bus.x, bus.z, A.spd[i] * 1.8, dt, 0.5);
        if (d < 4) {
          if (A.bite[i] > 0 && A.hid[i] && W.phase >= 4 && Math.random() < 0.45) { W.stats.detained++; leave(i, 'DETAINED AT CHECKPOINT'); return false; }
          if (bus.load < 44) { bus.load++; if (A.bite[i] > 0) bus.hidden.push(A.bite[i]); leave(i, 'EVACUATED BY BUS'); return false; }
        }
      } else {
        const d = steer(i, A.gx[i] + Math.sin(A.anim[i] * 0.1 + i) * 4, A.gz[i] + Math.cos(A.anim[i] * 0.1 + i) * 4, 0.6, dt, 1.5);
        A.tm[i] += dt;
        if (A.tm[i] > 240 || !fields.evac) { A.mode[i] = MD.EXIT; A.field[i] = FIELD.EXIT; }
      }
      break;
    }
  }
  move(i, dt);
  return true;
}

function decideAfterFlee(i) {
  A.nd[i] = nearPed(A.x[i], A.z[i]); A.pv[i] = -1;
  if (A.brain[i]) { A.mode[i] = MD.IDLE; A.tm[i] = 0.6; A.lock[i] = 0; (W.rethink || (W.rethink = [])).push(i); return; }
  if (A.hp[i] < 40 && Math.random() < 0.5) { A.mode[i] = MD.INJ; A.tm[i] = 1e9; return; }
  if (W.evacOn && fields.evac && Math.random() < 0.7) { A.mode[i] = MD.EVAC; A.field[i] = FIELD.EVAC; return; }
  const r = Math.random();
  if (r < (A.bite[i] > 0 ? 0.7 : 0.4)) {
    const b = nearestDoor(A.x[i], A.z[i], A.bite[i] > 0 ? 80 : 45, i);
    if (b) { A.mode[i] = MD.HIDE; A.tgt[i] = b.id; return; }
  }
  A.mode[i] = MD.EXIT; A.field[i] = FIELD.EXIT;
}

function updateZombie(i, dt, perceive, sight) {
  if (perceive && A.mode[i] !== MD.ZT && A.mode[i] !== MD.ZG) {
    const zs = (A.fast[i] ? sight * 1.25 : sight) * (A.mode[i] === MD.ZH ? 0.6 : 1);
    // short eyes, but movement and screaming catch them from further off; the still and quiet get passed by
    const far = zs * 1.9;
    let best = -1, bd = far * far;
    let alt = -1, ad = 1e9;
    perceiveSep(i, 1.2, noop);
    scan(hgrid, i, far, (j, dx, dz, d2) => {
      if (d2 > zs * zs) { const sp2 = A.vx[j] * A.vx[j] + A.vz[j] * A.vz[j]; if (sp2 < 4.4 && !(A.panic[j] > 0.85) && !(A.fireT[j] > 0)) return; }
      if (d2 < bd) { if (alt < 0 || d2 < ad) { alt = j; ad = d2; } }
    });
    if (alt >= 0) {
      if (ad < 9 || losClear(A.x[i], A.z[i], A.x[alt], A.z[alt])) { best = alt; bd = ad; }
    }
    if ((A.mode[i] !== MD.ZF && A.mode[i] !== MD.ZD) || (best >= 0 && bd < (A.mode[i] === MD.ZD ? 100 : 9))) {
      if (best >= 0) { A.tgt[i] = best; A.mode[i] = MD.ZC; }
      else if (A.mode[i] === MD.ZC) { A.mode[i] = MD.ZN; A.tm[i] = 8; }
    }
    if (A.mode[i] === MD.ZW || A.mode[i] === MD.ZN) {
      // the loudest thing in earshot wins (louder = heard from farther); light pulls too, after dark
      let nb = null, nv = 0;
      for (const n of W.noises) { const hr = n.r * (0.75 + 0.25 * ZK) * (W.hearK ?? 1), d2 = (n.x - A.x[i]) ** 2 + (n.z - A.z[i]) ** 2; if (d2 < hr * hr) { const v = hr * (1 - Math.sqrt(d2) / hr); if (v > nv) { nv = v; nb = n; } } }
      if (nb) { A.mode[i] = MD.ZN; A.gx[i] = nb.x + R(-6, 6); A.gz[i] = nb.z + R(-6, 6); A.tm[i] = R(12, 24); outside(i); A.dorm[i] = 0; if (A.pid[i] >= 0 && P.has(A.pid[i])) { const zp = P.get(A.pid[i]); zp.stim = { kind: nb.kind || (nb.r >= 250 ? 'explosion' : nb.r >= 120 ? 'gunfire' : nb.r >= 80 ? 'siren' : nb.r >= 50 ? 'alarm' : 'noise'), x: nb.x, z: nb.z, t: W.t }; } }
      else if (A.mode[i] === MD.ZW && best < 0) {
        // nothing to hear: follow any of the others that seem to know where they're going
        let lead = -1;
        zgrid.query(A.x[i], A.z[i], 11, (j) => { if (lead < 0 && j !== i && A.st[j] === ST.ZOMBIE && (A.mode[j] === MD.ZN || A.mode[j] === MD.ZC || A.mode[j] === MD.ZH) && A.vx[j] * A.vx[j] + A.vz[j] * A.vz[j] > 0.5) lead = j; });
        if (lead >= 0) { A.mode[i] = MD.ZN; A.gx[i] = A.mode[lead] === MD.ZN ? A.gx[lead] + R(-5, 5) : A.x[lead] + A.vx[lead] * 4; A.gz[i] = A.mode[lead] === MD.ZN ? A.gz[lead] + R(-5, 5) : A.z[lead] + A.vz[lead] * 4; A.tm[i] = R(6, 12); outside(i); A.dorm[i] = 0; }
      }
    }
    if (best >= 0) A.dorm[i] = 0;
    // hear people hiding inside and break in
    if (A.mode[i] === MD.ZW && best < 0 && W.hunt > 0.1 && Math.random() < 0.05 * W.hunt) { // the ones on their own go looking too
      const b = preyNear(A.x[i], A.z[i], 45 + 50 * Math.min(1.4, W.hunt)); if (b && losClear(A.x[i], A.z[i], b.door.x + b.door.nx, b.door.z + b.door.nz)) { A.mode[i] = MD.ZD; A.nd[i] = b.id; A.tgt[i] = -1; A.tm[i] = 45; A.dorm[i] = 0; addAttacker(b.id); }
    } else if ((A.mode[i] === MD.ZW || A.mode[i] === MD.ZN || (A.mode[i] === MD.ZH && Math.random() < 0.3)) && best < 0 && Math.random() < 0.04) {
      const b = nearestDoor(A.x[i], A.z[i], 30, -1, true);
      if (b && b.occ > 0 && (b.bang > 0 || b.knock > 0 || b.occ > 20 || Math.random() < 0.5 + (W.night ? 0.2 : 0))) { A.mode[i] = MD.ZD; A.nd[i] = b.id; A.tgt[i] = -1; A.tm[i] = 40; }
    }
  }
  const slow = A.fast[i] ? 1 : 1;
  switch (A.mode[i]) {
    case MD.ZC: {
      const t = A.tgt[i];
      if (t < 0 || A.st[t] !== ST.ALIVE) { A.mode[i] = MD.ZW; A.tgt[i] = -1; break; }
      if (A.fast[i]) A.stam[i] = Math.max(0.55, A.stam[i] - dt * 0.05);
      const chase = A.fast[i] ? A.spd[i] * (0.7 + 0.3 * A.stam[i]) : A.spd[i] * 2.4;
      const dd = Math.hypot(A.x[t] - A.x[i], A.z[t] - A.z[i]);
      if (A.downT[t] > 0 && A.pin[t] !== i) {
        // someone already has them: pile on and tear at them
        if (dd > 2.6) steer(i, A.x[t], A.z[t], chase, dt, 0.8);
        else if (beside(i, t, dt)) { if (A.cd[i] <= 0) zombieAttack(i, t); }
        else if (perceive && Math.random() < 0.25) { A.mode[i] = MD.ZW; A.tgt[i] = -1; } // no room round this one
        break;
      }
      if (BD.hold[t] >= 0) { // another one has hold of them: crowd in, claw, pull them down
        if (steer(i, A.x[t], A.z[t], chase, dt, 0.7) < 1.05 && A.cd[i] <= 0) zombieAttack(i, t);
        break;
      }
      if (dd < 1.2 && A.cd[i] <= 0 && tryTackle(i, t)) return;
      const d = steer(i, A.x[t], A.z[t], dd < 3 ? Math.max(chase, 3.3) : chase, dt, 0.6);
      if (d < 0.95 && A.cd[i] <= 0) zombieAttack(i, t);
      if (d > 45) { A.mode[i] = MD.ZW; A.tgt[i] = -1; }
      break;
    }
    case MD.ZT: {
      const t = A.tgt[i];
      if (t < 0 || A.st[t] !== ST.ALIVE || A.pin[t] !== i || A.downT[t] <= 0) { A.mode[i] = MD.ZW; A.tgt[i] = -1; break; }
      // down beside them, over their chest
      if (beside(i, t, dt)) { if (A.cd[i] <= 0 && A.fallT[t] > 0.6) zombieAttack(i, t); }
      break;
    }
    case MD.ZG: { // holding on to someone who's still on their feet (updateHeld moves them both)
      const t = A.tgt[i]; if (t < 0 || A.st[t] !== ST.ALIVE || BD.hold[t] !== i) { A.mode[i] = MD.ZW; A.tgt[i] = -1; break; }
      if (A.cd[i] <= 0) { zombieAttack(i, t); A.cd[i] = R(1.2, 2) / Math.sqrt(ZK); } return;
    }
    case MD.ZF: {
      const t = A.tgt[i]; if (!(t >= 0 && A.st[t] === ST.CORPSE && !(A.rise[t] > 0 && A.rise[t] < 2.8) && Math.abs(A.x[t] - A.x[i]) < 4 && Math.abs(A.z[t] - A.z[i]) < 4 && beside(i, t, dt))) steer(i, A.x[i], A.z[i], 0, dt);
      if (Math.random() < dt * 0.5) sfx('tear', A.x[i], A.z[i], 0.45);
      A.tm[i] -= dt; if (A.tm[i] <= 0) { A.mode[i] = MD.ZW; A.tgt[i] = -1; }
      break;
    }
    case MD.ZD: {
      const b = C.buildings[A.nd[i]];
      if (!b) { A.mode[i] = MD.ZW; break; }
      // some go for the windows instead of piling up at the door
      if (WINB[i] !== b.id) {
        WINB[i] = b.id; WIN[i] = -1;
        const ws = b.dst === 0 ? winsOf(b) : [];
        if (ws.length && (Math.random() < 0.4 || zombiesNear(b.door.x, b.door.z, 2.5) >= 3)) {
          let bk = -1, bq = 26 * 26;
          for (const w of ws) { const q = (w.x - A.x[i]) ** 2 + (w.z - A.z[i]) ** 2 + (w.st === 1 ? -30 : 0); if (q < bq) { bq = q; bk = w.k; } }
          WIN[i] = bk;
        }
      }
      if (WIN[i] >= 0 && b.dst === 0) {
        const w = b.win[WIN[i]];
        const tx = w.x + w.nx * 0.55, tz = w.z + w.nz * 0.55;
        const dw = steer(i, tx, tz, A.spd[i] * (A.fast[i] ? 0.7 : 1.2), dt, 0.3);
        A.tm[i] -= dt;
        if (dw < 0.9) {
          A.h[i] = Math.atan2(-w.nx, -w.nz); A.pound[i] = 0.35; A.vx[i] *= 0.5; A.vz[i] *= 0.5;
          if (hitWindow(b, w, dt * (A.fast[i] ? 2.2 : 1.6) * ZK)) {
            // nothing left in the way: haul themselves in over the sill
            if (b.occ > 0) addNoise(w.x, w.z, 30, 2);
            comeIn(b, i, { x: w.x - w.nx * 1.0, z: w.z - w.nz * 1.0, h: Math.atan2(-w.nx, -w.nz) }); release(i); return;
          }
        }
        if (A.tm[i] <= -60 || (b.occ <= 0 && A.tm[i] <= 0)) { A.mode[i] = MD.ZW; WINB[i] = -1; }
        break;
      }
      const d = steer(i, b.door.x, b.door.z, A.spd[i] * (A.fast[i] ? 0.7 : 1.2), dt, 0.4);
      A.tm[i] -= dt;
      if (b.dst === 0 && d < 1.6) {
        // hammering on the door
        A.h[i] = Math.atan2(-b.door.nx, -b.door.nz); A.pound[i] = 0.35; A.vx[i] *= 0.5; A.vz[i] *= 0.5;
        b.dhp -= dt * (A.fast[i] ? 5 : 3.5) * ZK * (1 - (0.8 - 0.38 * (W.slack || 0)) * b.barr); b.bang = 0.4;
        if (Math.random() < dt * 1.6) sfx('doorHit', b.door.x, b.door.z, 0.8);
        if (b.barr > 0.3 && Math.random() < dt * 0.4) sfx('woodHit', b.door.x, b.door.z, 0.5);
        if (b.dhp <= 0) breakDoor(b);
        if (A.tm[i] <= -60 || (b.occ <= 0 && A.tm[i] <= 0)) A.mode[i] = MD.ZW;
        break;
      }
      if (b.dst === 1 && b.occ <= 0 && W.hunt > 0) { A.mode[i] = MD.ZW; break; } // already emptied
      if (b.dst === 1 && d < 2.2) { if (b.occ > 0 && Math.random() < 0.5) addNoise(b.door.x, b.door.z, 40, 2); if (!startEnter(i, b)) { comeIn(b, i); release(i); } return; }
      if (A.tm[i] <= 0) { A.mode[i] = MD.ZW; }
      break;
    }
    case MD.ZH: {
      const h = W.hordeById && W.hordeById.get(A.hord[i]);
      if (!h) { A.mode[i] = MD.ZW; A.hord[i] = -1; break; }
      if (h.dwell > 0 || !h.field) {
        // milling about where the noise was
        A.tm[i] -= dt;
        if (A.tm[i] <= 0) { A.tm[i] = R(2, 5); A.gx[i] = h.x + R(-16, 16); A.gz[i] = h.z + R(-16, 16); if (!losClear(A.x[i], A.z[i], A.gx[i], A.gz[i])) { A.gx[i] = A.x[i] + R(-5, 5); A.gz[i] = A.z[i] + R(-5, 5); if (inWall(A.gx[i], A.gz[i])) { A.gx[i] = A.x[i]; A.gz[i] = A.z[i]; } } } // (not into a wall)
        steer(i, A.gx[i], A.gz[i], A.spd[i] * (A.fast[i] ? 0.2 : 0.55), dt, 1.5);
        break;
      }
      const f = h.field;
      // stuck behind a building on the way to the next corner? pick a corner we can actually see
      A.tm[i] -= dt;
      if (A.tm[i] <= 0) {
        A.tm[i] = R(1.5, 2.5);
        repickNode(i, f);
      }
      const nd = A.nd[i];
      const my = nd >= 0 && nd < f.length ? f[nd] + Math.hypot(C.ped[nd].x - A.x[i], C.ped[nd].z - A.z[i]) : h.cf;
      if (my < 1e8) { h.fs += my; h.fc++; }
      // keep the mass together: front-runners ease off, stragglers hurry
      // on a bridge they use the whole deck, not just the pavement
      if (h.goal && h.goal.x > RP(RIVER + 1) !== A.x[i] > RP(RIVER + 1)) { const bx0 = RP(RIVER) + 8, bx1 = RP(RIVER + 1) - 12; if (A.x[i] > bx0 && A.x[i] < bx1) { const br = C.bridges.find((b) => b.up && Math.abs(RP(b.j) - A.z[i]) < 16); if (br) { const w = ((i * 7919) % 17) - 8; steer(i, A.x[i] + (h.goal.x > A.x[i] ? 9 : -9), RP(br.j) + w, A.fast[i] ? 3.6 : 2.1, dt, 0.5); A.nd[i] = -1; h.fs += Math.abs(h.goal.x - A.x[i]); h.fc++; break; } } }
      const kk = !(h.fm > 0) ? 1 : my < h.fm - 30 ? (h.goal ? 0.88 : 0.6) : my > h.fm + 30 ? 1.35 : 1;
      const sp = h.goal ? Math.min(A.fast[i] ? 4.4 : 2.6, (A.fast[i] ? 3.5 : Math.max(1.95, A.spd[i] * 1.5)) * kk) : Math.min(A.fast[i] ? A.spd[i] : 1.9, (A.fast[i] ? (h.prey ? 2.7 : 1.8) : Math.max(1.25, A.spd[i] * 1.15) * (h.prey ? 1.2 : 1)) * kk); // when they know where they're going they don't dawdle
      if (navGraph(i, f, sp, dt)) { A.gx[i] = A.x[i] + R(-6, 6); A.gz[i] = A.z[i] + R(-6, 6); steer(i, A.gx[i], A.gz[i], 0.5, dt, 1); }
      break;
    }
    case MD.ZN: {
      // no closer than a moment ago? there's something in the way: leave it, look around
      if ((NT[i] -= dt) <= 0) { const q = Math.hypot(A.gx[i] - A.x[i], A.gz[i] - A.z[i]); NT[i] = 2.2; if (NG[i] === A.gx[i] && q > ND[i] - 0.6 && !DET.has(i)) { A.mode[i] = MD.ZW; A.tm[i] = 0; NG[i] = -1; break; } NG[i] = A.gx[i]; ND[i] = q; }
      const d = steer(i, A.gx[i], A.gz[i], A.spd[i] * (A.fast[i] ? 0.6 : 1.1), dt, 1.5);
      A.tm[i] -= dt; if (d < 2 || A.tm[i] <= 0) A.mode[i] = MD.ZW;
      break;
    }
    default: {
      if (A.fast[i]) A.stam[i] = Math.min(1, A.stam[i] + dt * 0.08);
      A.dorm[i] += dt;
      if (A.dorm[i] > 18 + (i % 23)) {
        // dormant: standing still, swaying, waiting for a sound
        steer(i, A.x[i], A.z[i], 0, dt);
        if (Math.random() < dt * 0.02) A.h[i] += R(-0.6, 0.6);
        break;
      }
      A.tm[i] -= dt;
      if (A.tm[i] <= 0) { A.tm[i] = R(2, 6); const a = Math.random() * 6.28; A.gx[i] = A.x[i] + Math.cos(a) * 8; A.gz[i] = A.z[i] + Math.sin(a) * 8; }
      steer(i, A.gx[i], A.gz[i], A.spd[i] * (A.fast[i] ? 0.25 : 0.6), dt, 1);
    }
  }
  move(i, dt);
}

function lethalNow() { return CFG.roe === 'lethal' ? true : CFG.roe === 'hold' ? false : W.lethal; }

function updateResponder(i, dt, perceive) {
  const role = A.role[i];
  // up in a Humvee's hatch: the gun is the job (humvee.js moves and aims them)
  if (GUNNER.has(i) || ACT.has(i)) { A.vx[i] = A.vz[i] = 0; return; }
  // a personal decision overriding orders for a moment (falling back, going to help someone)
  if (A.ovr[i] > 0) {
    A.ovr[i] -= dt;
    const d = steer(i, A.ogx[i], A.ogz[i], A.spd[i] * 1.2, dt, 1.0);
    if (d < 1.5) A.ovr[i] = Math.min(A.ovr[i], 0.5);
    move(i, dt); return true;
  }
  if (A.task[i] < 0) A.placeT[i] = 0; // never stay frozen in the setting-down pose
  // carrying / placing a barrier takes priority unless something is right on top of us
  if (A.task[i] >= 0) {
    let threat = false;
    if (perceive) zgrid.query(A.x[i], A.z[i], 3, (j) => { if (A.st[j] === ST.ZOMBIE && (A.x[j] - A.x[i]) ** 2 + (A.z[j] - A.z[i]) ** 2 < 6) threat = true; });
    else { const t0 = A.tgt[i]; threat = t0 >= 0 && A.st[t0] === ST.ZOMBIE && (A.x[t0] - A.x[i]) ** 2 + (A.z[t0] - A.z[i]) ** 2 < 9; }
    if (!threat && updateTask(i, dt)) { move(i, dt); return; }
  }
  const uf = A.unit[i] >= 0 ? unitOf(i) : null, form = uf && uf.form && uf.state === 'deployed' ? uf.form : null;
  const range = role === RO.COP ? 28 : role === RO.SWAT ? 34 : 60;
  if (perceive) {
    let best = -1, bd = range * range, close = 0;
    const cand = [];
    perceiveSep(i, 1.2, noop);
    scan(zgrid, i, range, (j, dx, dz, d2) => {
      if (d2 < bd * 4) cand.push(j, d2); if (d2 < 12) close++;
    });
    // sort candidates by distance (pairs)
    if (cand.length > 2) { const idx = []; for (let k = 0; k < cand.length; k += 2) idx.push(k); idx.sort((a, b) => cand[a + 1] - cand[b + 1]); const c2 = []; for (const k of idx) c2.push(cand[k], cand[k + 1]); cand.length = 0; cand.push(...c2); }
    // nearest infected actually in line of sight
    for (let k = 0; k < cand.length && k < 24; k += 2) {
      const j = cand[k], d2 = cand[k + 1];
      if (form && d2 > 16 && (A.x[j] - A.x[i]) * form.fx + (A.z[j] - A.z[i]) * form.fz < -1) continue;
      if (d2 < bd && (d2 < 9 || losClear(A.x[i], A.z[i], A.x[j], A.z[j]))) { bd = d2; best = j; }
    }
    A.tgt[i] = best; A.seen[i] = close;
    // drag an infected off a pinned partner
    for (let k = 0; k < cand.length && k < 12; k += 2) {
      const j = cand[k];
      if (cand[k + 1] > 7 || (A.mode[j] !== MD.ZT && A.mode[j] !== MD.ZG) || A.batT[i] > 0) continue;
      const v = A.tgt[j]; if (v < 0 || A.role[v] === RO.CIV && Math.random() < 0.5) continue;
      A.stun[j] = 1.2; A.stagT[j] = 1.0; A.batT[i] = 0.7; A.h[i] = Math.atan2(A.x[j] - A.x[i], A.z[j] - A.z[i]);
      sfx('bash', A.x[j], A.z[j], 0.8);
      if (Math.random() < 0.5) say(i, pick(['Get off him!', 'Officer down, get it off!', 'I got you!']), 1.4);
      break;
    }
    // blocked by a building in the way, or pressed up against a barrier/wall: walk around by the sidewalks
    if (!(HOLD[i] > W.t && HOLD[i] < W.t + 20)) A.blk[i] = losClear(A.x[i], A.z[i], A.gx[i], A.gz[i]) && !(A.bar[i] >= 0 && Math.hypot(A.gx[i] - A.x[i], A.gz[i] - A.z[i]) > 3) ? 0 : 1; A.bar[i] = -1;
    if (A.hp[i] < 35 && close > 0) A.mode[i] = MD.RM;
  }
  const t = A.tgt[i];
  const lethal = lethalNow() && (A.weap[i] > 0);
  const ax = A.gx[i], az = A.gz[i];
  const leash = role === RO.SOLDIER ? 14 : 40;
  let face = null;
  if (t >= 0 && A.st[t] === ST.ZOMBIE) {
    const dx = A.x[t] - A.x[i], dz = A.z[t] - A.z[i], d = Math.hypot(dx, dz);
    face = Math.atan2(dx, dz);
    A.h[i] += angDiff(A.h[i], face) * Math.min(1, dt * 8);
    const facing = Math.abs(angDiff(A.h[i], face)) < 0.6;
    if (lethal) {
      const far = Math.hypot(A.x[i] - ax, A.z[i] - az) > leash;
      if (form) {
        // hold the slot in the line; gunners step back if one gets right up to them
        const sd = Math.hypot(A.x[i] - ax, A.z[i] - az);
        if (!A.shield[i] && d < 2.2) steer(i, A.x[i] - form.fx * 2, A.z[i] - form.fz * 2, A.spd[i] * 0.9, dt);
        else if (sd > 0.6) steer(i, ax, az, A.spd[i] * (sd > 6 ? 1.2 : 0.8), dt, 0.3);
        else steer(i, A.x[i], A.z[i], 0, dt);
      }
      else if (A.seen[i] >= 2 && d < 4) { steer(i, A.x[i] - dx, A.z[i] - dz, A.spd[i], dt); }
      else if (d > range * 0.55 && !far) steer(i, A.x[t], A.z[t], A.spd[i] * 0.8, dt);
      else steer(i, A.x[i], A.z[i], 0, dt);
      if (A.cd[i] <= 0 && d < range && A.reloadT[i] <= 0 && facing) {
        A.h[i] = face; shoot(i, t);
        const rate = role === RO.COP ? 1.0 : A.shield[i] ? 1.1 : role === RO.SWAT ? 0.45 : 0.3;
        A.cd[i] = rate * R(0.8, 1.3) * (1 + fatigueOf(i) * 0.6);
        if (Math.random() < 0.06) say(i, role === RO.SOLDIER ? pick(MIL) : W.headDoc ? pick(COP_HEAD) : pick(COP_LETHAL), 1.6);
      }
    } else {
      if (d < 16 && Math.random() < dt * 0.5) say(i, pick(COP_HOLD));
      // the less-lethal ladder: pepper spray, the taser, beanbag rounds, tear gas. None of it does anything to them.
      if (facing && A.cd[i] <= 0 && !A.shield[i] && A.reloadT[i] <= 0 && W.phase >= 1) {
        const tool = role === RO.SWAT ? (d > 12 && d < 30 ? 'gas' : d < 12 ? 'bean' : null)
          : d < 2.6 ? 'spray' : d < 5.5 ? (i % 2 ? 'taser' : 'spray') : d < 18 && i % 4 === 0 ? 'bean' : null;
        if (tool && Math.random() < dt * 2.5) {
          A.h[i] = face; A.cd[i] = tool === 'gas' ? R(9, 15) : R(1.6, 2.6); A.fireT[i] = 0.24;
          if (tool === 'spray') {
            toolClip(i, 'spray', 0.6);
            fx_smoke(A.x[i] + dx * 0.5, 1.4, A.z[i] + dz * 0.5, 0.25, 0.8); sfx('fire', A.x[i], A.z[i], 0.25);
            if (Math.random() < 0.5) say(i, pick(['Spray! Spray!', "It's not doing anything!", 'Back up!']), 1.4);
          } else if (tool === 'taser') {
            fx_tracer(A.x[i], A.z[i], A.x[t], A.z[t], 0.6, 0.8, 1); sfx('static', A.x[t], A.z[t], 0.8);
            A.stun[t] = Math.max(A.stun[t], 0.35); A.stagT[t] = 0.3;
            if (Math.random() < 0.6) say(i, pick(['Taser! Taser!', "He's not going down!", "Five seconds and he's still coming!"]), 1.6);
          } else if (tool === 'bean') {
            fx_tracer(A.x[i], A.z[i], A.x[t], A.z[t], 1, 0.6, 0.3); sfx('shotgun', A.x[i], A.z[i], 0.75); addNoise(A.x[i], A.z[i], 90, 1.5, 1);
            A.stagT[t] = 0.4; A.hitT[t] = 0.45; shove(t, dx / (d || 1) * 2.4, dz / (d || 1) * 2.4);
            if (Math.random() < 0.5) say(i, pick(['Beanbag out!', 'Less lethal! Less lethal!', "Hit him twice, he's still up!"]), 1.6);
          } else {
            // a canister lobbed into the crowd: the living choke and scatter, the dead walk through it
            toolClip(i, 'lob', 1.0);
            const gx = A.x[t] + R(-3, 3), gz = A.z[t] + R(-3, 3);
            (W.gas || (W.gas = [])).push({ x: gx, z: gz, until: W.t + R(25, 40) });
            fx_tracer(A.x[i], A.z[i], gx, gz, 0.8, 0.8, 0.8); sfx('shotgun', A.x[i], A.z[i], 0.6); addNoise(A.x[i], A.z[i], 70, 1.5, 1);
            say(i, pick(['Gas! Gas! Gas!', 'Deploying CS!', 'Masks on!']), 1.8);
          }
        }
      }
      if (form) { const sd = Math.hypot(A.x[i] - ax, A.z[i] - az); if (sd > 0.6) steer(i, ax, az, A.spd[i] * 0.8, dt, 0.3); else steer(i, A.x[i], A.z[i], 0, dt); }
      else steer(i, A.x[t], A.z[t], A.spd[i] * 0.85, dt, 1.0);
      // shield bearers shove back when the infected press on the shield
      if (A.shield[i] && d < 1.8 && A.cd[i] <= 0 && A.bashT[i] <= 0 && facing && Math.random() < 0.5) {
        A.h[i] = face; A.cd[i] = R(0.9, 1.4); A.bashT[i] = 0.6; tire(i, 0.03);
        A.stun[t] = R(1.2, 2.2); A.hitT[t] = 0.45;
        shove(t, dx / (d || 1) * 5, dz / (d || 1) * 5);
        sfx('bash', A.x[t], A.z[t], 0.8); addNoise(A.x[i], A.z[i], 25, 0.5, 1);
      } else if (d < 1.5 && A.cd[i] <= 0 && facing) {
        A.h[i] = face; A.cd[i] = R(1.0, 1.5);
        if (!A.shield[i]) { A.batT[i] = 0.7; sfx('swing', A.x[i], A.z[i], 0.6); }
        sfx('bash', A.x[t], A.z[t], 0.7);
        A.hitT[t] = 0.45;
        const kb = A.shield[i] ? 5.2 : 3.2;
        A.stun[t] = A.shield[i] ? R(2, 3) : R(1, 2);
        A.hp[t] -= A.shield[i] ? 4 : 6;
        shove(t, dx / (d || 1) * kb, dz / (d || 1) * kb);
        addNoise(A.x[i], A.z[i], 25, 0.5);
        if (A.hp[t] <= 0) kill(t, 'melee');
      }
    }
  } else {
    const d = Math.hypot(A.x[i] - ax, A.z[i] - az);
    const u = A.blk[i] ? unitOf(i) : null;
    if (u && u.field && d > 3) { if (perceive) repickNode(i, u.field); if (navGraph(i, u.field, A.spd[i] * 1.1, dt)) { A.blk[i] = 0; HOLD[i] = W.t + 14; } }
    else if (d > 3) { steer(i, ax, az, A.spd[i] * (d > 20 ? 1.2 : 0.7), dt, 1); A.nd[i] = -1; }
    else { steer(i, A.x[i], A.z[i], 0, dt); if (form) A.h[i] += angDiff(A.h[i], Math.atan2(form.fx, form.fz)) * Math.min(1, dt * 4); }
  }
  move(i, dt, face);
}

// ---------------- vehicles ----------------
// real-world size of each vehicle in metres (H = height) and its top speed
export const VT = {
  sedan: { L: 4.5, W: 1.9, H: 1.4, vmax: 12 },
  taxi: { L: 4.5, W: 1.9, H: 1.6, vmax: 13 },
  hatch: { L: 4.0, W: 1.8, H: 1.45, vmax: 12 },
  suv: { L: 4.9, W: 2.0, H: 1.8, vmax: 12 },
  pickup: { L: 5.4, W: 2.0, H: 1.8, vmax: 12 },
  van: { L: 5.4, W: 2.0, H: 2.3, vmax: 11 },
  police: { L: 4.7, W: 1.95, H: 1.5, vmax: 17, bar: true },
  swat: { L: 6.2, W: 2.4, H: 2.6, vmax: 14, bar: true, heavy: true },
  amb: { L: 6.4, W: 2.3, H: 2.8, vmax: 15, bar: true },
  bus: { L: 12, W: 2.55, H: 3.1, vmax: 10 },
  truck: { L: 7.6, W: 2.5, H: 2.9, vmax: 12 },
  engine: { L: 8.6, W: 2.5, H: 3.0, vmax: 13, bar: true, heavy: true },
  tank: { L: 8.0, W: 3.7, H: 2.5, vmax: 7, heavy: true },
  humvee: { L: 4.9, W: 2.3, H: 1.9, vmax: 15, heavy: true },
  heli: { L: 12, W: 3, H: 3, vmax: 30, air: true },
  cheli: { L: 16, W: 4, H: 5, vmax: 45, air: true },
  jet: { L: 15, W: 10, H: 3, vmax: 140, air: true },
  barrier: { L: 1, W: 1, H: 0.9, vmax: 0 },
  plane: { L: 26, W: 24, H: 4, vmax: 90, air: true },
  planew1: { L: 12, W: 3, H: 3, vmax: 0, heavy: true },
  planew2: { L: 10, W: 3, H: 3, vmax: 0, heavy: true },
  boat: { L: 5.4, W: 1.9, H: 0.7, vmax: 9, air: true },
};
const CIVCARS = ['sedan', 'sedan', 'sedan', 'hatch', 'hatch', 'suv', 'suv', 'pickup', 'van', 'taxi'];
const CARCOL = [[0.76, 0.75, 0.72], [0.12, 0.12, 0.13], [0.55, 0.56, 0.58], [0.47, 0.16, 0.15], [0.2, 0.27, 0.38], [0.8, 0.79, 0.76], [0.32, 0.33, 0.31],
  [0.46, 0.48, 0.34], [0.5, 0.3, 0.24], [0.2, 0.2, 0.22], [0.66, 0.61, 0.52]];

export function makeVehicle(type, kind, x, z, yaw) {
  const T = VT[type];
  const c = type === 'taxi' ? [0.78, 0.6, 0.22] : kind === 'civ' || kind === 'fw' ? pick(CARCOL) : null;
  const v = {
    id: vid++, type, kind, x, z, y: 0, yaw, sp: 0, state: 'road', L: T.L, W: T.W, vmax: T.vmax * R(0.9, 1.1),
    e: -1, dir: 1, lane: 0, s: 0, nxt: null, bz: null, panic: 0, stuck: 0, path: null, pi: 0, unit: -1, siren: false,
    burn: 0, wreck: false, hp: 100, occ: kind === 'civ' ? RI(1, 3) : 0, load: 0, hidden: [], col: c, alarm: 0, ry: 0, tm: 0, per: Math.random(),
    ignoreLights: false, lyaw: yaw, lsp: 0, hit: 0, armored: !!T.heavy,
  };
  V.push(v);
  return v;
}

function laneOff(v) { return LANES[v.lane]; }
export function placeOnEdge(v, eid, dir, s) {
  const e = C.edges[eid];
  v.e = eid; v.dir = dir; v.s = s; v.state = 'road'; v.nxt = null;
  edgePos(v);
}
function edgeFrom(v) { const e = C.edges[v.e]; return v.dir > 0 ? C.nodes[e.a] : C.nodes[e.b]; }
export function edgeTo(v) { const e = C.edges[v.e]; return v.dir > 0 ? C.nodes[e.b] : C.nodes[e.a]; }
function edgePos(v) {
  const e = C.edges[v.e], A0 = edgeFrom(v);
  const dx = e.dx * v.dir, dz = e.dz * v.dir;
  const o = laneOff(v);
  v.x = A0.x + dx * v.s - dz * o; v.z = A0.z + dz * v.s + dx * o;
  v.yaw = Math.atan2(dx, dz);
}

export function spawnCivCar(anywhere = false) {
  const type = pick(CIVCARS);
  let tries = 0;
  while (tries++ < 20) {
    let eid, dir, s;
    if (anywhere) {
      eid = (Math.random() * C.edges.length) | 0;
      const e = C.edges[eid]; if (!e.on) continue;
      dir = Math.random() < 0.5 ? 1 : -1;
      const A0 = dir > 0 ? C.nodes[e.a] : C.nodes[e.b], B0 = dir > 0 ? C.nodes[e.b] : C.nodes[e.a];
      const s0 = edgeBox(A0, e.axis) + 3, s1 = e.len - edgeBox(B0, e.axis) - 8;
      if (s1 <= s0) continue;
      s = R(s0, s1);
    } else {
      if (W.cordon) return null;
      const ex = C.nodes.filter((n) => n.exit);
      const n = pick(ex);
      eid = n.edges[0]; const e = C.edges[eid]; if (!e.on) continue;
      dir = e.a === n.id ? 1 : -1; s = 2;
    }
    const v = makeVehicle(type, 'civ', 0, 0, 0);
    v.lane = Math.random() < 0.5 ? 0 : 1;
    placeOnEdge(v, eid, dir, s);
    // avoid overlap at spawn
    let blocked = false;
    for (const w of V) { if (w !== v && w.state !== 'gone' && (w.x - v.x) ** 2 + (w.z - v.z) ** 2 < 49) { blocked = true; break; } }
    if (blocked) { V.pop(); continue; }
    v.sp = anywhere ? R(4, 10) : 8;
    return v;
  }
  return null;
}
export function spawnFwCar(anywhere = false, dirOverride = 0) {
  const dir = dirOverride || (Math.random() < 0.5 ? 1 : -1);
  const lane = RI(0, 3);
  const x = anywhere ? R(0, MAP) : dir > 0 ? -5 : MAP + 5;
  for (const w of V) if (w.kind === 'fw' && w.lane === lane && w.dir === dir && Math.abs(w.x - x) < 10) return null;
  const v = makeVehicle(pick(CIVCARS), 'fw', x, FWY_Z + dir * FW_LANES[lane], dir > 0 ? Math.PI / 2 : -Math.PI / 2);
  v.state = 'fw'; v.dir = dir; v.lane = lane; v.y = FWY_Y; v.sp = R(18, 26); v.vmax = R(22, 29); v.lz = v.z;
  return v;
}

function sigGreen(node, axis) {
  if (!node.sig) return true;
  if (W.power < 1 && node.lot != null && C.lots[node.lot] && C.lots[node.lot].power < 1) return true;
  const t = (W.t + node.sigOff) % 30;
  return axis === 'V' ? t < 12.5 : (t > 15 && t < 27.5);
}
export function sigState(node, axis) {
  if (W.power < 1 && node.lot != null && C.lots[node.lot] && C.lots[node.lot].power < 1) return 3;
  const t = (W.t + node.sigOff) % 30;
  if (axis === 'V') return t < 12.5 ? 0 : t < 15 ? 1 : 2;
  return t > 15 && t < 27.5 ? 0 : (t >= 27.5 ? 1 : 2);
}

function chooseNext(v) {
  const B = edgeTo(v);
  if (v.path) {
    if (v.pi + 1 < v.path.length) { const st = v.path[v.pi + 1]; return { e: st.e, dir: st.dir }; }
    return null; // arrive
  }
  if (B.exit) return null;
  const opts = [];
  for (const eid of B.edges) {
    const e = C.edges[eid];
    if (!e.on || eid === v.e) continue;
    if (e.blocked && v.kind === 'civ') continue;
    opts.push({ e: eid, dir: e.a === B.id ? 1 : -1 });
  }
  if (!opts.length) return { e: v.e, dir: -v.dir };
  if (v.panic > 0.5 || W.phase >= 3) {
    const f = fields.exitRoad;
    let best = null, bd = 1e18;
    for (const o of opts) { const e = C.edges[o.e]; const to = o.dir > 0 ? e.b : e.a; const d = f[to] + e.len + Math.random() * 60; if (d < bd) { bd = d; best = o; } }
    return best;
  }
  // prefer straight
  const cur = C.edges[v.e];
  const straight = opts.find((o) => C.edges[o.e].axis === cur.axis);
  if (straight && Math.random() < 0.55) return straight;
  return pick(opts);
}

function startTurn(v, nx) {
  const e2 = C.edges[nx.e], B = edgeTo(v);
  const dx2 = e2.dx * nx.dir, dz2 = e2.dz * nx.dir;
  const s2 = edgeBox(B, e2.axis);
  const o = laneOff(v);
  const p2x = B.x + dx2 * s2 - dz2 * o, p2z = B.z + dz2 * s2 + dx2 * o;
  const e = C.edges[v.e], dx = e.dx * v.dir, dz = e.dz * v.dir;
  let p1x, p1z;
  const dot = dx * dx2 + dz * dz2;
  if (Math.abs(dot) < 0.5) { const t = (p2x - v.x) * dx + (p2z - v.z) * dz; p1x = v.x + dx * t; p1z = v.z + dz * t; }
  else if (dot < -0.5) { p1x = B.x + dx * 4; p1z = B.z + dz * 4; }
  else { p1x = (v.x + p2x) / 2; p1z = (v.z + p2z) / 2; }
  const len = Math.hypot(p1x - v.x, p1z - v.z) + Math.hypot(p2x - p1x, p2z - p1z);
  v.bz = { x0: v.x, z0: v.z, x1: p1x, z1: p1z, x2: p2x, z2: p2z, u: 0, len: Math.max(1, len), nx, s2 };
  v.state = 'turn';
}

// forward obstacle gap
function probe(v, maxD) {
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = fz, rz = -fx;
  let gap = maxD;
  if (!(v.ghostT > 0)) vgrid.query(v.x, v.z, maxD + 6, (k) => {
    const w = V[k]; if (!w || w === v || w.state === 'gone' || w.state === 'air' || (w.kind === 'fw') !== (v.kind === 'fw')) return;
    if (w.kind === 'barrier' && (v.kind === 'unit' || v.kind === 'bus' || v.kind === 'amb')) return;
    const dx = w.x - v.x, dz = w.z - v.z;
    const fwd = dx * fx + dz * fz; if (fwd <= 0) return;
    const lat = Math.abs(dx * rx + dz * rz);
    if (lat > (v.W + w.W) / 2 + 0.3) return;
    const moving = w.sp > 1 && !w.wreck;
    if (moving && Math.abs(angDiff(v.yaw, w.yaw)) > 1.1 && fwd > 5) return;
    const g = fwd - (v.L + w.L) / 2;
    if (g < gap) gap = g;
  });
  if (v.state !== 'fw') barsNear(v.x + fx * maxD * 0.5, v.z + fz * maxD * 0.5, maxD * 0.5 + 3, (b) => {
    const dx = b.x - v.x, dz = b.z - v.z, fwd = dx * fx + dz * fz;
    if (fwd <= 0) return;
    const lat = Math.abs(dx * rx + dz * rz), ext = Math.abs(b.ux * rx + b.uz * rz) * b.len / 2 + Math.abs(b.nx * rx + b.nz * rz) * b.thick / 2;
    if (lat > v.W / 2 + ext) return;
    const g = fwd - v.L / 2 - 1.2; if (g < gap) gap = g;
  });
  if (v.panic < 0.5 && v.kind !== 'unit' && v.state !== 'fw' && !((v.kind === 'bus' || v.kind === 'amb') && v.stuck > 2.5)) {
    grid.query(v.x + fx * 5, v.z + fz * 5, 6, (j) => {
      if (A.st[j] !== ST.ALIVE && A.st[j] !== ST.ZOMBIE) return;
      const dx = A.x[j] - v.x, dz = A.z[j] - v.z;
      const fwd = dx * fx + dz * fz; if (fwd <= 0 || fwd > 9) return;
      if (Math.abs(dx * rx + dz * rz) > v.W / 2 + 0.6) return;
      const g = fwd - v.L / 2 - 1; if (g < gap) gap = g;
    });
  }
  return gap;
}

function obb(v, w) {
  // separating axis test for two oriented rectangles in xz
  const axes = [[Math.sin(v.yaw), Math.cos(v.yaw)], [Math.cos(v.yaw), -Math.sin(v.yaw)], [Math.sin(w.yaw), Math.cos(w.yaw)], [Math.cos(w.yaw), -Math.sin(w.yaw)]];
  const dx = w.x - v.x, dz = w.z - v.z;
  for (const [ax, az] of axes) {
    const pv = Math.abs(Math.sin(v.yaw) * ax + Math.cos(v.yaw) * az) * v.L / 2 + Math.abs(Math.cos(v.yaw) * ax - Math.sin(v.yaw) * az) * v.W / 2;
    const pw = Math.abs(Math.sin(w.yaw) * ax + Math.cos(w.yaw) * az) * w.L / 2 + Math.abs(Math.cos(w.yaw) * ax - Math.sin(w.yaw) * az) * w.W / 2;
    if (Math.abs(dx * ax + dz * az) > pv + pw) return false;
  }
  return true;
}

export function wreck(v, burn = false) {
  if (v.wreck) return;
  v.wreck = true; v.state = 'wreck'; v.siren = false; v.alarm = R(20, 60);
  // skid marks behind the wheels, then the hit
  if (v.sp > 3) { const bx = Math.sin(v.yaw), bz = Math.cos(v.yaw); for (const s of [-0.7, 0.7]) skid(v.x - bx * 4 + bz * s, v.z - bz * 4 - bx * s, v.yaw, Math.min(10, v.sp * 0.7)); }
  const sp0 = v.sp;
  v.sp = 0; v.jolt = 1; v.tp = R(-0.04, 0.04); v.tr = R(-0.06, 0.06);
  v.yaw += R(-0.4, 0.4);
  // a fast hit can roll a car: onto its side or all the way onto its roof, sliding as it goes
  const vt = VT[v.type];
  if (sp0 > 11 && !(vt && vt.heavy) && v.kind !== 'barrier' && Math.random() < 0.45) {
    const side = Math.random() < 0.5 ? 1 : -1, ends = Math.random() < 0.55 ? Math.PI : Math.PI / 2;
    v.flip = { t: 0, dur: 0.7 + ends * 0.18, roll: side * ends, vx: Math.cos(v.yaw) * side * R(3, 6), vz: -Math.sin(v.yaw) * side * R(3, 6), H: vt ? vt.H : 1.4, Wd: v.W };
    for (let k = 0; k < 3; k++) fx_dust(v.x + R(-2, 2), v.z + R(-2, 2), 0.6);
  }
  // fuel leaking from a ruptured tank: a slick that can light later
  if (sp0 > 6 && Math.random() < 0.22) { (W.slicks || (W.slicks = [])).push({ x: v.x, z: v.z, t: W.t, v }); RD.scorch.add(v.x + R(-1, 1), v.z + R(-1, 1), R(2.5, 4), 0.05, 0.05, 0.06, 0.053); }
  // a horn jammed on by the impact, blaring for a minute
  if (Math.random() < 0.3) v.hornStuck = W.t + R(30, 70);
  if (burn || Math.random() < 0.12) { v.burn = R(15, 45); v.explodes = Math.random() < 0.3; }
  fx_glass(v.x, v.z);
  addNoise(v.x, v.z, 60, 2);
  addEvent(v.x, v.z, 2);
  const lc = W.lastCrash;
  if (!lc || W.t - lc.t > 4 || (lc.x - v.x) ** 2 + (lc.z - v.z) ** 2 > 900) W.stats.crashes++;
  W.lastCrash = { x: v.x, z: v.z, t: W.t };
  if (v.sp > 7) sfx('screech', v.x, v.z, 0.8);
  sfx('crash', v.x, v.z, 1); if (Math.random() < 0.5) sfx('glass', v.x, v.z, 0.6);
  // occupants climb out
  if (v.kind === 'civ' || v.kind === 'fw') {
    // some climb out; some can't - pinned behind the wheel, calling for help; some crawl out hurt
    let trapped = 0;
    if (v.kind === 'civ') for (let k = 0; k < v.occ; k++) {
      if ((v.flip || sp0 > 9) && Math.random() < 0.35) { trapped++; continue; }
      const i = spawnCiv(v.x + R(-2.5, 2.5), v.z + R(-2.5, 2.5), 1, v.pids && v.pids.length ? v.pids.pop() : -1);
      if (i >= 0) { A.hp[i] = R(20, 90); hurt(i, 'crash'); if (Math.random() < 0.15) kill(i, 'crash', true); else if (A.hp[i] < 45) { A.mode[i] = MD.INJ; A.tm[i] = R(15, 45); } }
    }
    v.trapped = trapped; v.occ = 0;
  }
}
function abandon(v) {
  v.state = 'aband'; v.sp = 0; v.siren = false;
  if (v.kind === 'civ' || v.kind === 'fw') sfx('carDoorOpen', v.x, v.z, 0.6);
  if (v.kind === 'civ') for (let k = 0; k < v.occ; k++) spawnCiv(v.x + R(-2.5, 2.5), v.z + R(-2.5, 2.5), 0.9, v.pids && v.pids.length ? v.pids.pop() : -1);
  v.occ = 0; v.alarm = Math.random() < 0.3 ? R(20, 60) : 0;
}

const CHIT = new Float32Array(8000); // hit by a car a moment ago, until
const minds = (j) => A.st[j] === ST.ALIVE && A.downT[j] <= 0 && !GUNNER.has(j) && !CAR.has(j) && !ACT.has(j);
function hitAgents(v) {
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = fz, rz = -fx;
  grid.query(v.x, v.z, v.L / 2 + 1.5, (j) => {
    const s = A.st[j]; if (s !== ST.ALIVE && s !== ST.ZOMBIE && s !== ST.CORPSE) return;
    const dx = A.x[j] - v.x, dz = A.z[j] - v.z;
    const f = dx * fx + dz * fz, l = dx * rx + dz * rz;
    const by = s === ST.ALIVE ? 0.05 : 0.3; // (a car going past somebody's elbow isn't an accident)
    if (Math.abs(f) > v.L / 2 + by || Math.abs(l) > v.W / 2 + by) return;
    if (v.sp > 1.5) v.gore = Math.max(v.gore || 0, s === ST.CORPSE ? 16 : 34); // metres of bloody tyre tracks still to come
    if (s === ST.CORPSE) { if (v.armored && A.rise[j] > 0 && v.sp > 3) { A.rise[j] = -1; permDead.push(j); fx_blood(A.x[j], A.z[j]); } return; }
    if (CHIT[j] > W.t && s !== ST.CORPSE) return; // already on their way
    if (v.sp < 2.5) { A.x[j] += rx * Math.sign(l || 1) * 0.6; A.z[j] += rz * Math.sign(l || 1) * 0.6; return; }
    // police and military drivers don't run down their own people: shove them aside
    if ((v.kind === 'unit' || v.armored) && s === ST.ALIVE && A.role[j] !== RO.CIV) { shove(j, rx * Math.sign(l || 1) * 4.5, rz * Math.sign(l || 1) * 4.5); CHIT[j] = W.t + 0.5; A.stagT[j] = 0.6; return; }
    const dmg = v.sp * (v.armored ? 14 : 8);
    A.hp[j] -= dmg; CHIT[j] = W.t + 0.9; hurt(j, 'car');
    sfx('thud', A.x[j], A.z[j], 0.8);
    // thrown the way the car was going and off to the side; a slow one only knocks them back
    { const sd = Math.sign(l || 1), a = Math.min(8, v.sp * 0.8), b = 2.2 + v.sp * 0.2; if (v.sp > 4.5 && s === ST.ALIVE && A.hp[j] > 0) floor(j, fx, fz, R(1.4, 3)); else { A.stun[j] = 0.6; A.stagT[j] = 1.4; } A.vx[j] = A.vz[j] = 0; shove(j, fx * a + rx * sd * b, fz * a + rz * sd * b); }
    fx_blood(A.x[j], A.z[j], 1.2); fx_spurt(A.x[j], A.z[j]);
    if (A.hp[j] <= 0) kill(j, v.armored ? 'crush' : 'car', v.armored);
    if (!v.armored) v.sp *= 0.85;
    v.hit++;
    if (s === ST.ALIVE) { addNoise(v.x, v.z, 30, 1); if (A.role[j] === RO.CIV) call911(A.x[j], A.z[j], false); }
  });
}

function vehHitsBuilding(v) {
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = -fz, rz = fx, hl = v.L / 2, hw = v.W / 2;
  const pts = [[hl, 0], [hl, hw], [hl, -hw], [0, hw], [0, -hw], [-hl, hw], [-hl, -hw]];
  for (const [f, l] of pts) { const b = insideBuilding(v.x + fx * f + rx * l, v.z + fz * f + rz * l, 0.1); if (b) return b; }
  return null;
}
export function pushVehicleOut(v) {
  // back the vehicle out of any building it overlaps
  for (let k = 0; k < 16 && vehHitsBuilding(v); k++) {
    const b = vehHitsBuilding(v);
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const dl = v.x - b.x0, dr = b.x1 - v.x, dt = v.z - b.z0, db = b.z1 - v.z;
    const m = Math.min(Math.abs(dl), Math.abs(dr), Math.abs(dt), Math.abs(db));
    if (v.x > b.x0 && v.x < b.x1 && v.z > b.z0 && v.z < b.z1) {
      if (m === Math.abs(dl)) v.x -= 0.6; else if (m === Math.abs(dr)) v.x += 0.6; else if (m === Math.abs(dt)) v.z -= 0.6; else v.z += 0.6;
    } else {
      const ex = v.x - Math.max(b.x0, Math.min(v.x, b.x1)), ez = v.z - Math.max(b.z0, Math.min(v.z, b.z1));
      const e = Math.hypot(ex, ez) || 1; v.x += (ex / e) * 0.5; v.z += (ez / e) * 0.5;
      if (ex === 0 && ez === 0) { v.x -= Math.sin(v.yaw) * 0.5; v.z -= Math.cos(v.yaw) * 0.5; }
    }
  }
}
function crashBuilding(v) {
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  const px = v.x + fx * v.L / 2, pz = v.z + fz * v.L / 2;
  const b = vehHitsBuilding(v);
  if (!b) return false;
  if (b.channel) { wreck(v, false); v.y = -3; return true; }
  damageBuilding(b, v.sp * (v.armored ? 1.2 : 2.6), true);
  fx_glass(px, pz); fx_dust(px, pz, 0.8);
  sfx('glass', px, pz, 1); sfx('crash', px, pz, 0.9);
  pushVehicleOut(v);
  if (v.armored) {
    v.sp = 0; v.lsp = 0;
    if (v.onArrive) { v.state = 'stop'; v.onArrive(v, true); } else v.state = 'aband';
    return true;
  }
  wreck(v, v.sp > 10);
  if (b.gasShop || C.lots[b.lot].gasStation) { const g = C.lots[b.lot].gasStation; if (g && !g.blown) { pending.push({ x: g.cx, z: g.cz, p: 30, t: R(3, 9), cause: 'gas', gas: g }); } }
  return true;
}
function nearPump(v) {
  for (const g of C.pumps) {
    if (g.blown) continue;
    if (v.x > g.x0 && v.x < g.x0 + 26 && v.z > g.z0 && v.z < g.z1 && v.sp > 6) { pending.push({ x: g.cx - 8, z: g.cz, p: 30, t: R(2, 6), cause: 'gas', gas: g }); g.blown = true; radio('DISP', `Vehicle into the fuel pumps at ${locName(g.cx, g.cz)}. Fire is spreading!`); return true; }
  }
  return false;
}

export function snapToRoad(v) {
  let best = null, bd = 100;
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  for (const e of C.edges) {
    if (!e.on) continue;
    const A0 = C.nodes[e.a];
    const t = clamp((v.x - A0.x) * e.dx + (v.z - A0.z) * e.dz, 0, e.len);
    const px = A0.x + e.dx * t, pz = A0.z + e.dz * t;
    const d = (px - v.x) ** 2 + (pz - v.z) ** 2;
    if (d < bd) { bd = d; best = { e, t, dir: e.dx * fx + e.dz * fz >= 0 ? 1 : -1 }; }
  }
  if (!best) return false;
  const e = best.e, s = best.dir > 0 ? best.t : e.len - best.t;
  const A0 = best.dir > 0 ? C.nodes[e.a] : C.nodes[e.b], B0 = best.dir > 0 ? C.nodes[e.b] : C.nodes[e.a];
  if (s < edgeBox(A0, e.axis) || s > e.len - edgeBox(B0, e.axis) - 2) return false;
  v.lane = 1; placeOnEdge(v, e.id, best.dir, s);
  return true;
}

export function updateVehicles(dt) {
  goreTracks(dt);
  vgrid.clear();
  V.forEach((v, k) => { if (v.state !== 'gone' && v.state !== 'air') vgrid.add(k, v.x, v.z); });
  // stopped / parked / wrecked vehicles, filed by 16 m cell (and every neighbouring cell they reach into) for people to bump against
  SOLID.clear();
  for (const v of V) {
    if (v.state === 'gone' || v.state === 'air' || v.kind === 'barrier' || v.sp > 1.5) continue;
    // cars stopped in traffic count too: people walk round them, but aren't pushed about when they pull away
    v.firm = v.state === 'aband' || v.state === 'wreck' || v.state === 'static' || (v.kind === 'unit' && v.state === 'stop') || v.type === 'humvee' || v.sp < 0.15;
    const r = Math.max(v.L, v.W) / 2 + 0.5;
    for (let cx = ((v.x - r) / 16) | 0; cx <= ((v.x + r) / 16) | 0; cx++) for (let cz = ((v.z - r) / 16) | 0; cz <= ((v.z + r) / 16) | 0; cz++) {
      const key = cx * 4096 + cz; let a = SOLID.get(key); if (!a) SOLID.set(key, a = []); a.push(v);
    }
  }
  FW = V.filter((v) => v.kind === 'fw' || v.state === 'fw');
  let civCars = 0, fwCars = 0;
  for (let k = 0; k < V.length; k++) {
    const v = V[k];
    if (v.state === 'gone') continue;
    if (v.kind === 'civ' && !v.wreck && v.state !== 'aband') civCars++;
    if (v.kind === 'fw' && !v.wreck) fwCars++;
    if (v.alarm > 0) { v.alarm -= dt; if (Math.random() < dt * 0.5) addNoise(v.x, v.z, 85, 2, 0); }
    // after dark, headlights and engines draw them too
    if (v.state !== 'air' && !v.wreck && v.state !== 'aband' && Math.random() < dt * 0.25) {
      const sp2 = (v.vx || 0) ** 2 + (v.vz || 0) ** 2;
      if (W.noises.length > 140) W.noises.shift();
      if (W.night > 0.5 && v.state !== 'stop') W.noises.push({ x: v.x, z: v.z, r: 38, ttl: 1.2, scary: 0, light: 1, kind: 'light' });
      else if (sp2 > 4 && Math.random() < 0.4) W.noises.push({ x: v.x, z: v.z, r: 20, ttl: 1, scary: 0, kind: 'engine' });
    }
    if (v.burn > 0) {
      v.burn -= dt;
      if (v.burn <= 0) { if (v.explodes) explode(v.x, v.z, 7, 'vehicle'); v.burned = true; v.explodes = false; }
    }
    if (v.state === 'wreck' || v.state === 'aband' || v.state === 'static') continue;
    if (v.state === 'air') { updateAir(v, dt); continue; }
    if (v.siren && Math.random() < dt * 0.6) addNoise(v.x, v.z, 90, 2, 0);
    // driver panic check
    v.per -= dt;
    if (v.per <= 0 && v.kind === 'civ') {
      v.per = 0.6;
      let z = 0;
      grid.query(v.x, v.z, 20, (j) => { if (A.st[j] === ST.ZOMBIE) z++; });
      let heard = false;
      for (const n of W.noises) if (n.scary && (n.x - v.x) ** 2 + (n.z - v.z) ** 2 < (n.r * 0.6) ** 2 && n.r > 100) heard = true;
      if (z > 0 || heard) v.panic = Math.min(1, v.panic + (z > 0 ? 0.5 : 0.2));
      else v.panic = Math.max(0, v.panic - 0.03);
      if (z > 0 && v.state === 'road' && v.panic > 0.6 && Math.random() < 0.02) goLoose(v);
    }
    if (v.state === 'fw') { updateFw(v, dt); continue; }
    if (v.state === 'loose') { updateLoose(v, dt); continue; }
    if (v.state === 'stop') { v.sp = Math.max(0, v.sp - 8 * dt); if (v.onStop) v.onStop(v, dt); continue; }
    // road / turn
    const panic = v.panic > 0.5;
    const vmax = v.vmax * (panic ? 1.3 : 1) * (v.siren ? 1.1 : 1);
    let target = vmax;
    const gap = probe(v, 22);
    if (gap < 22) target = Math.min(target, Math.max(0, (gap - 1.5) * (panic ? 1.6 : 0.9)));
    if (v.state === 'road') {
      const e = C.edges[v.e], B = edgeTo(v);
      const s1 = e.len - edgeBox(B, e.axis);
      if (!v.nxt) v.nxt = chooseNext(v) || 'end';
      const ignore = panic || v.siren || v.ignoreLights;
      if (!B.exit && v.nxt !== 'end' && !ignore && !sigGreen(B, e.axis)) {
        const dStop = s1 - 5.5 - v.s;
        if (dStop > -1) target = Math.min(target, Math.max(0, dStop * 0.8));
      }
      if (v.nxt === 'end') { const dEnd = s1 - 3 - v.s; target = Math.min(target, Math.max(0, dEnd * 0.8)); }
      if (C.nodes[B.id] && !B.exit && v.nxt !== 'end') {
        const nxE = C.edges[v.nxt.e];
        if (nxE && nxE.axis !== e.axis && s1 - v.s < 14) target = Math.min(target, 7);
      }
      v.sp += clamp(target - v.sp, -9 * dt, (panic ? 4.5 : 3) * dt);
      if (v.sp < 0) v.sp = 0;
      v.s += v.sp * dt;
      if (v.nxt === 'end') {
        if (B.exit && v.s >= e.len - 1) { despawnVehicle(v); continue; }
        if (!B.exit && v.s >= s1 - 3.5 && v.sp < 0.5) { v.state = 'stop'; if (v.onArrive) v.onArrive(v); else if (v.kind === 'civ') { v.path = null; v.nxt = null; v.state = 'road'; } }
      } else if (v.s >= s1) { startTurn(v, v.nxt); }
      if (v.state === 'road') edgePos(v);
    } else if (v.state === 'turn') {
      v.sp += clamp(Math.min(target, 9) - v.sp, -9 * dt, 3 * dt);
      const b = v.bz;
      b.u += (Math.max(v.sp, 0.5) * dt) / b.len;
      if (b.u >= 1) {
        if (v.path) v.pi++;
        placeOnEdge(v, b.nx.e, b.nx.dir, b.s2);
      } else {
        const u = b.u, iu = 1 - u;
        v.x = iu * iu * b.x0 + 2 * iu * u * b.x1 + u * u * b.x2;
        v.z = iu * iu * b.z0 + 2 * iu * u * b.z1 + u * u * b.z2;
        const tx = 2 * iu * (b.x1 - b.x0) + 2 * u * (b.x2 - b.x1), tz = 2 * iu * (b.z1 - b.z0) + 2 * u * (b.z2 - b.z1);
        if (tx * tx + tz * tz > 1e-6) v.yaw = Math.atan2(tx, tz);
      }
    }
    // stuck handling
    if (v.sp < 0.4) v.stuck += dt; else v.stuck = Math.max(0, v.stuck - dt * 2);
    if (v.kind === 'civ' && panic && v.stuck > 1.5 && Math.random() < dt * 0.3) {
      sfx('horn', v.x, v.z, 0.7); addNoise(v.x, v.z, 75, 1.5, 0);
      // a driver leaning out the window, screaming at the car in front
      if (!(v.sayUntil > W.t) && Math.random() < 0.3) { v.sayUntil = W.t + 2.4; v.sayT = pick(DRIVER); }
    }
    // police on scene, still thinking it's a riot: orders over the loudspeaker
    if (v.kind === 'unit' && v.siren && v.state === 'stop' && W.phase >= 1 && W.phase <= 2 && Math.random() < dt * 0.06 && !(v.sayUntil > W.t)) {
      v.sayUntil = W.t + 3; v.sayT = pick(BULLHORN); sfx('bullhorn', v.x, v.z, 0.9); addNoise(v.x, v.z, 60, 1.5, 0);
    }
    if (v.kind === 'civ' && v.stuck > (panic ? 5 : 60)) {
      if (panic && Math.random() < 0.1) goLoose(v); else if (panic || v.stuck > 90) abandon(v);
      v.stuck = 0;
    }
    if ((v.kind === 'bus' || v.kind === 'amb' || v.kind === 'unit') && v.stuck > 4 && v.stuck % 3 < dt * 1.5) nudge(v);
    if (v.kind === 'unit' && v.stuck > 14 && v.onArrive) { v.state = 'stop'; v.onArrive(v, true); }
    if (v.ghostT > 0) v.ghostT -= dt;
    if (v.kind === 'unit' && v.armored && v.stuck > 2.5 && !(v.ghostT > 0)) { v.ghostT = 4; v.stuck = 0; v.sp = Math.max(v.sp, 2); }
    if ((v.kind === 'bus' || v.kind === 'amb' || v.kind === 'unit') && v.stuck > 9 && !(v.ghostT > 0)) { v.ghostT = 7; v.stuck = 0; if (v.kind === 'bus' && v.onStuck && Math.random() < 0.3) v.onStuck(v); }
    if ((v.kind === 'bus' || v.kind === 'amb') && v.ghostT > 0 && v.sp < 3) { v.sp = Math.max(v.sp, 2.2); shovePeople(v); }
    // collisions
    if (v.sp > 2 && (k + frameNo) % 3 === 0) clearWay(v, grid, A, W.t, minds);
    if (v.sp > 2 || v.ghostT > 0) { if (v.sp > 2.5) hitAgents(v); collideVehicles(v); nearPump(v); }
  }
  S.cars = civCars;
  // maintain traffic
  if (W.phase < 4 && civCars < CFG.cars * (W.phase >= 3 ? 0.3 : 1) && Math.random() < dt * 4) spawnCivCar(false);
  if (V.length < MAXV - 60 && fwCars < (W.phase >= 3 ? 140 : 90) && Math.random() < dt * 6) spawnFwCar(false, W.phase >= 3 && Math.random() < 0.75 ? 1 : 0);
  // cleanup gone
  if (frameNo % 120 === 0) {
    // a long game leaves wrecks everywhere: past a point the oldest ones nobody is looking at, and nobody is using, are towed off
    let over = V.length - (MAXV - 80); const c = W.camView;
    for (let k = 0; k < V.length && over > 0; k++) { const v = V[k];
      if (v.state !== 'wreck' && v.state !== 'aband' || v.kind !== 'civ' && v.kind !== 'fw' && !v.ruin || v.burn > 0 || v.trapped || v.grp || v.hide && v.hide.length || c && v.x > c.x0 - 12 && v.x < c.x1 + 12 && v.z > c.z0 - 12 && v.z < c.z1 + 12) continue;
      v.state = 'gone'; over--; }
    for (let k = V.length - 1; k >= 0; k--) if (V[k].state === 'gone') V.splice(k, 1);
  }
}

function shovePeople(v) {
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = fz, rz = -fx;
  grid.query(v.x + fx * v.L * 0.4, v.z + fz * v.L * 0.4, v.L * 0.6 + 2, (j) => {
    if (A.st[j] !== ST.ALIVE && A.st[j] !== ST.ZOMBIE && A.st[j] !== ST.CORPSE) return;
    const dx = A.x[j] - v.x, dz = A.z[j] - v.z, f = dx * fx + dz * fz, l = dx * rx + dz * rz;
    if (f < -v.L / 2 || f > v.L / 2 + 1.5 || Math.abs(l) > v.W / 2 + 0.4) return;
    const side = l >= 0 ? 1 : -1, push = v.W / 2 + 0.5 - Math.abs(l);
    A.x[j] += rx * side * Math.min(push, 0.15); A.z[j] += rz * side * Math.min(push, 0.15); if (Math.hypot(BD.kx[j], BD.kz[j]) < 2) shove(j, rx * side * 2.6, rz * side * 2.6);
    if (A.st[j] === ST.ZOMBIE) { A.stun[j] = Math.max(A.stun[j], 0.6); A.stagT[j] = 1.2; }
  });
}
// service vehicles shove stalled cars out of the lane (driving around them over the curb)
function nudge(v) {
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = fz, rz = -fx;
  vgrid.query(v.x + fx * 6, v.z + fz * 6, 9, (k) => {
    const w = V[k]; if (!w || w === v || w.kind === 'barrier' || w.kind === 'unit' || w.kind === 'bus' || (w.kind === 'fw') !== (v.kind === 'fw')) return;
    if (!(w.wreck || w.state === 'aband' || w.sp < 0.5)) return;
    const dx = w.x - v.x, dz = w.z - v.z, f = dx * fx + dz * fz, l = dx * rx + dz * rz;
    if (f < 0 || f > 14 || Math.abs(l) > 3) return;
    const side = l >= 0 ? 1 : -1;
    w.x += rx * side * 3.5; w.z += rz * side * 3.5; w.yaw += R(-0.5, 0.5); pushVehicleOut(w);
    if (w.state === 'road' || w.state === 'turn') abandon(w);
  });
}

function collideVehicles(v) {
  vgrid.query(v.x, v.z, 8, (k) => {
    const w = V[k]; if (!w || w === v || w.state === 'gone' || w.state === 'air' || (w.kind === 'fw') !== (v.kind === 'fw')) return;
    if ((w.x - v.x) ** 2 + (w.z - v.z) ** 2 > 64) return;
    if (!obb(v, w)) return;
    const rvx = Math.sin(v.yaw) * v.sp - Math.sin(w.yaw) * w.sp, rvz = Math.cos(v.yaw) * v.sp - Math.cos(w.yaw) * w.sp;
    const rel = Math.hypot(rvx, rvz);
    if (v.ghostT > 0 && !w.armored && w.kind !== 'barrier') {
      const dx = w.x - v.x, dz = w.z - v.z, fx = Math.cos(v.yaw), fz = -Math.sin(v.yaw), side = dx * fx + dz * fz >= 0 ? 1 : -1;
      w.x += fx * side * 1.6; w.z += fz * side * 1.6; w.yaw += R(-0.3, 0.3); pushVehicleOut(w);
      if (v.armored) { sfx('crash', w.x, w.z, 0.55); if (Math.random() < 0.5) fx_glass(w.x, w.z); w.tr = R(-0.05, 0.05); w.jolt = 0.6; addNoise(w.x, w.z, 70, 1.5, 0); }
      if (w.state === 'road' || w.state === 'turn') abandon(w);
      return;
    }
    if (v.armored && !w.armored) {
      // ram: shove the other car aside
      const dx = w.x - v.x, dz = w.z - v.z, d = Math.hypot(dx, dz) || 1;
      w.x += (dx / d) * 2.2; w.z += (dz / d) * 2.2; w.yaw += R(-0.6, 0.6); pushVehicleOut(w);
      if (w.state === 'road' || w.state === 'turn' || w.state === 'stop') { if (w.kind === 'civ' || w.kind === 'fw') wreck(w); }
      v.sp *= 0.8; return;
    }
    if (w.kind === 'barrier') { v.sp = 0; return; }
    const reckless = v.panic > 0.5 || w.panic > 0.5 || v.state === 'loose' || v.siren || w.wreck || w.state === 'aband';
    if ((rel > 9 && reckless) || (v.state === 'loose' && rel > 4)) {
      if (v.kind === 'civ' || v.kind === 'fw' || rel > 12) wreck(v, rel > 14);
      if (w.kind === 'civ' || w.kind === 'fw' || rel > 12) wreck(w, rel > 14);
      fx_dust((v.x + w.x) / 2, (v.z + w.z) / 2, 0.5);
      if (rel > 8 && Math.random() < 0.5) radio('DISP', `Multi-vehicle collision, ${locName(v.x, v.z)}.`, true);
    } else { v.sp = 0; }
  });
}

// tyres that went through somebody leave it on the road for a while
function goreTracks(dt) {
  for (const v of V) {
    if (!(v.gore > 0) || v.state === 'gone' || v.air || v.sp < 0.8) continue; v.goreT = (v.goreT || 0) + v.sp * dt; if (v.goreT < 1.7) continue;
    const L = Math.min(5, v.goreT) + 0.35, bx = Math.sin(v.yaw), bz = Math.cos(v.yaw), k = Math.min(1, v.gore / 22); v.gore -= v.goreT; v.goreT = 0;
    for (const s of [-0.8, 0.8]) RD.scorch.add(v.x - bx * 1.4 + bz * s, v.z - bz * 1.4 - bx * s, 0.24, 0.14 + 0.2 * k, 0.02, 0.018, 0.054, v.yaw + Math.PI / 2, L / 0.24);
  }
  // the infected drip where they walk
  if (zlist.length && Math.random() < Math.min(0.5, dt * 14)) { const i = zlist[(Math.random() * zlist.length) | 0]; if (A.st[i] === ST.ZOMBIE && A.entT[i] <= 0) RD.blood.add(A.x[i], A.z[i], R(0.3, 0.8), R(0.24, 0.36), 0.02, 0.02, 0.05); }
}
function skid(x, z, yaw, len) {
  RD.scorch.add(x, z, 0.35, 0.09, 0.09, 0.09, 0.052, yaw + Math.PI / 2, len / 0.35);
}
export function goLoose(v) {
  if (v.state === 'fw') return;
  v.state = 'loose'; v.tm = R(3, 7); v.lsp = v.vmax * R(1.1, 1.5); v.lyaw = v.yaw + R(-0.9, 0.9); v.nxt = null; v.path = v.kind === 'civ' ? null : v.path;
  sfx('horn', v.x, v.z, 0.6); if (Math.random() < 0.6) sfx('screech', v.x, v.z, 0.6);
}
function updateLoose(v, dt) {
  const turn = clamp(angDiff(v.yaw, v.lyaw), -1.4 * dt, 1.4 * dt);
  v.yaw += turn;
  v.skT = (v.skT || 0) + dt;
  if (Math.abs(turn) > 0.6 * dt && v.sp > 6 && v.skT > 0.12) { v.skT = 0; const bx = Math.sin(v.yaw), bz = Math.cos(v.yaw); for (const s of [-0.8, 0.8]) skid(v.x - bx * 1.5 + bz * s, v.z - bz * 1.5 - bx * s, v.yaw, 2.2); }
  v.sp += clamp(v.lsp - v.sp, -6 * dt, 5 * dt);
  v.x += Math.sin(v.yaw) * v.sp * dt; v.z += Math.cos(v.yaw) * v.sp * dt;
  v.tm -= dt;
  if (Math.random() < dt * 0.8) v.lyaw += R(-0.7, 0.7);
  if (v.x < -10 || v.z < -10 || v.x > MAP + 10 || v.z > MAP + 10) { despawnVehicle(v); return; }
  if (v.sp > 2) { hitAgents(v); collideVehicles(v); if (v.state !== 'loose') return; if (crashBuilding(v)) return; nearPump(v); }
  if (v.tm <= 0) { if (v.armored || !snapToRoad(v)) { v.lsp = 0; if (v.sp < 0.5) { if (v.armored && v.onArrive) { v.state = 'stop'; v.onArrive(v, true); } else abandon(v); } } }
}

let FW = []; // everything on the freeway, listed once a step
function updateFw(v, dt) {
  // freeway: lane following + lane changes + random crashes in late phases
  let gap = 60;
  for (const w of FW) {
    if (w === v || w.state !== 'fw' && !(w.kind === 'fw' && w.wreck)) continue;
    if (Math.abs(w.z - v.z) > 2.2) continue;
    const d = (w.x - v.x) * v.dir;
    if (d > 0 && d - (v.L + w.L) / 2 < gap) gap = d - (v.L + w.L) / 2;
  }
  let target = v.vmax * (W.phase >= 3 ? 1.2 : 1);
  if (gap < 60) target = Math.min(target, Math.max(0, (gap - 3) * 0.9));
  v.sp += clamp(target - v.sp, -12 * dt, 3 * dt);
  if (gap < 15 && Math.random() < dt * 0.8) {
    const nl = clamp(v.lane + (Math.random() < 0.5 ? -1 : 1), 0, 3);
    const nz = FWY_Z + v.dir * FW_LANES[nl];
    let ok = true;
    for (const w of FW) if ((w.kind === 'fw') && w !== v && Math.abs(w.z - nz) < 2 && Math.abs(w.x - v.x) < 12) { ok = false; break; }
    if (ok) v.lane = nl;
  }
  v.lz = FWY_Z + v.dir * FW_LANES[v.lane];
  v.z += (v.lz - v.z) * Math.min(1, dt * 2);
  v.x += v.dir * v.sp * dt;
  v.yaw = Math.atan2(v.dir * v.sp, (v.lz - v.z) * 2);
  if (v.sp < 0.5) v.stuck += dt; else v.stuck = 0;
  if (v.x < -15 || v.x > MAP + 15) { despawnVehicle(v); return; }
  if (W.phase >= 3 && v.panic > 0.5 && v.sp > 18 && W.t > (W.fwCrashT || 0) && Math.random() < dt * 0.0006) {
    W.fwCrashT = W.t + R(90, 200);
    // panicked high-speed crash
    wreck(v, Math.random() < 0.5); v.y = FWY_Y;
    radio('DISP', 'Pile-up reported on the Route 6 freeway. Traffic at a standstill.', true);
  }
  if (W.phase >= 3) v.panic = 1;
  if (v.sp > 3) {
    for (const w of FW) {
      if (w === v || w.kind !== 'fw' || w.state === 'gone') continue;
      if (Math.abs(w.z - v.z) < 1.9 && Math.abs(w.x - v.x) < (v.L + w.L) / 2 && v.sp > 8) { if (!w.wreck && Math.random() < 0.6) { v.sp = w.sp * 0.8; break; } wreck(v); wreck(w); v.y = w.y = FWY_Y; break; }
    }
  }
}

function updateAir(v, dt) {
  if (v.upd) { v.upd(v, dt); return; }
  if (v.type === 'heli') {
    v.ry += dt * 25;
    v.tm += dt;
    const gx = v.gx ?? v.x, gz = v.gz ?? v.z;
    const a = v.tm * 0.18 + v.id;
    const tx = gx + Math.cos(a) * 60, tz = gz + Math.sin(a) * 60;
    const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz) || 1;
    const sp = Math.min(25, d * 0.6);
    v.x += (dx / d) * sp * dt; v.z += (dz / d) * sp * dt;
    v.yaw += angDiff(v.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 1.5);
    v.y = W.cap + 14;
    if (Math.random() < dt * 0.5) addNoise(v.x, v.z, 70, 2, 0);
    if (v.life !== undefined) { v.life -= dt; if (v.life <= 0) v.state = 'gone'; }
  } else if (v.type === 'jet') {
    v.x += Math.sin(v.yaw) * 140 * dt; v.z += Math.cos(v.yaw) * 140 * dt;
    v.y = W.cap + 34;
    if (v.drops) {
      for (const d of v.drops) {
        if (!d.done && !v.roar && (v.x - d.x) * Math.sin(v.yaw) + (v.z - d.z) * Math.cos(v.yaw) > -300) { v.roar = true; sfx('jet', d.x, d.z, 1); }
        if (!d.done && (v.x - d.x) * Math.sin(v.yaw) + (v.z - d.z) * Math.cos(v.yaw) > -20) { d.done = true; pending.push({ x: d.x, z: d.z, p: 26, t: 0.9, cause: 'air' }); sfx('whistle', d.x, d.z, 0.7); }
      }
    }
    if (v.x < -400 || v.z < -400 || v.x > MAP + 400 || v.z > MAP + 400) v.state = 'gone';
  }
}

export function despawnVehicle(v) {
  if (v.kind === 'civ' && v.panic > 0.5) W.stats.escaped += v.occ;
  if (v.onDespawn) v.onDespawn(v);
  v.state = 'gone';
}

// ---------------- buildings, fire, explosions ----------------
export function damageBuilding(b, dmg, crash = false) {
  if (b.channel || b.collapsed) return;
  b.hp -= dmg; b.soot = Math.min(1, b.soot + dmg / 200);
  if (crash && b.leak < 0 && b.burn <= 0 && Math.random() < CFG.gas) {
    b.leak = R(15, 45);
    radio('DISP', `Caller reports smell of gas at ${locName(b.door.x, b.door.z)} after a vehicle struck the building.`);
  }
  if (b.hp < 55 && b.burn <= 0) igniteBuilding(b);
  if (b.hp <= 0) collapse(b);
  updateBuilding(b);
}
export function igniteBuilding(b) {
  if (b.burn > 0 || b.channel || !b.draw) return;
  b.burn = 1; b.fireT = 0; sfx('fire', b.door.x, b.door.z, 0.9);
  // occupants flood out
  const out = Math.min(b.occ, RI(4, 14));
  for (let k = 0; k < out; k++) if (!sendOut(b, 0.9)) break;
  if (b.sc) allOutZ(b); else for (let k = 0; k < Math.min(b.inf, 4); k++) { zedOut(b); b.inf--; }
}
function collapse(b) {
  if (b.collapsed) return;
  b.collapsed = true; b.hTarget = Math.max(3, b.h0 * 0.22); b.collapseT = 3.5; b.soot = 1; b.solid = true; b.burn = Math.max(b.burn, 1);
  const who = buried(b);
  if (who) { for (const pid of who.out.slice(0, 10)) { const i = spawnCiv(b.door.x + R(-3, 3), b.door.z + R(-3, 3), 1, pid); if (i >= 0) A.hp[i] = R(30, 70); } for (const pid of who.zs.slice(0, 6)) spawnZombie(b.door.x + R(-3, 3), b.door.z + R(-3, 3), -1, pid); }
  else { W.stats.killed += Math.round(b.occ * 0.7); b.occ = 0; for (let k = 0; k < Math.min(b.inf, 6); k++) spawnZombie(b.door.x + R(-3, 3), b.door.z + R(-3, 3)); b.inf = 0; b.pend.length = 0; }
  W.stats.buildingsLost++;
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  for (let k = 0; k < 30; k++) fx_dust(cx + R(-1, 1) * (b.x1 - b.x0) / 2, cz + R(-1, 1) * (b.z1 - b.z0) / 2, 3);
  addNoise(cx, cz, 300, 3); addEvent(cx, cz, 6);
  sfx('concrete', cx, cz, 1); sfx('boomM', cx, cz, 0.8);
  radio('DISP', `Structure collapse at ${locName(cx, cz)}.`);
  updateBuilding(b);
}

export function explode(x, z, p, cause = 'gas') {
  W.stats.explosions++;
  sfx(p >= 20 ? 'boomL' : p >= 11 ? 'boomM' : 'boomS', x, z, 1);
  if (p >= 14) sfx('glass', x + 6, z, 0.7);
  fx_explosion(x, z, p);
  addNoise(x, z, p * 18, 3); addEvent(x, z, p);
  const r1 = p * 0.55, r2 = p * 1.25;
  grid.query(x, z, r2, (j) => {
    const s = A.st[j]; if (s === ST.FREE) return;
    const d = Math.hypot(A.x[j] - x, A.z[j] - z); if (d > r2) return;
    if (s === ST.CORPSE) { if (d < r1) { A.rise[j] = -1; A.burn[j] = 1; } return; }
    const wasCiv = s === ST.ALIVE && A.role[j] === RO.CIV;
    if (d < r1) { kill(j, 'explosion', true); A.burn[j] = 1; if (wasCiv && (cause === 'air' || cause === 'tank' || cause === 'demo')) W.stats.collateral++; }
    else {
      A.hp[j] -= (1 - d / r2) * 80; A.stun[j] = 0.5; A.stagT[j] = 1.3; hurt(j, 'blast');
      { const ux = (A.x[j] - x) / (d || 1), uz = (A.z[j] - z) / (d || 1), k = (r2 - d) / r2; if (k > 0.45 && s === ST.ALIVE && A.hp[j] > 0) floor(j, ux, uz, R(1.5, 3.5)); shove(j, ux * (2 + k * 8), uz * (2 + k * 8)); }
      if (A.hp[j] <= 0) { kill(j, s === ST.ZOMBIE ? 'shot' : (cause === 'air' || cause === 'tank' ? 'collateral' : 'blast')); }
      else if (s === ST.ALIVE && A.role[j] === RO.CIV) { A.panic[j] = 1; startFlee(j, x, z); }
    }
  });
  for (const v of V) {
    if (v.state === 'gone' || v.state === 'air') continue;
    const d = Math.hypot(v.x - x, v.z - z);
    if (d < r1 * 1.3 && v.kind !== 'barrier') {
      if (!v.wreck) wreck(v, d < r1 * 0.8 && Math.random() < 0.6);
      else if (!v.burned && v.burn <= 0 && d < r1 * 0.6) { v.burn = R(8, 25); v.explodes = p >= 14 && Math.random() < 0.25; }
      if (d < r1 * 0.5) v.burned = true;
    }
    else if (d < r2) { v.yaw += R(-0.3, 0.3); }
  }
  // buildings
  for (const lot of C.lots) {
    if (x < lot.x0 - r2 || x > lot.x1 + r2 || z < lot.z0 - r2 || z > lot.z1 + r2) continue;
    for (const b of lot.buildings) {
      if (b.channel) continue;
      const dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1), d = Math.hypot(dx, dz);
      if (d < r2) damageBuilding(b, p * 2.4 * (1 - d / r2));
    }
    if (lot.gasStation && !lot.gasStation.blown) {
      const g = lot.gasStation; const d = Math.hypot(g.cx - x, g.cz - z);
      if (d < r2 + 10) { g.blown = true; pending.push({ x: g.cx - 8, z: g.cz, p: 32, t: R(0.5, 2), cause: 'gas', gas: g }); }
    }
  }
}

export function updateWorldTick(dt) {
  // delayed explosions
  for (let k = pending.length - 1; k >= 0; k--) {
    const p = pending[k]; p.t -= dt;
    if (p.t <= 0) {
      pending.splice(k, 1);
      if (p.gas) { p.gas.blown = true; radio('DISP', `Explosion at the gas station on ${locName(p.x, p.z)}!`); }
      explode(p.x, p.z, p.p, p.cause);
    }
  }
  // noises
  for (let k = W.noises.length - 1; k >= 0; k--) { W.noises[k].ttl -= dt; if (W.noises[k].ttl <= 0) W.noises.splice(k, 1); }
}

let bTick = 0;
export function updateBuildingsTick(dt) {
  bTick += dt;
  if (bTick < 1) return;
  const step = bTick; bTick = 0;
  let indoor = 0, indoorZ = 0, shelter = 0;
  for (const b of C.buildings) {
    if (b.channel) continue;
    if (b.leak > 0) {
      b.leak -= step;
      fx_smoke(b.door.x, 1, b.door.z, 0.5, 0.7);
      if (b.leak <= 0) {
        b.leak = -2;
        radio('DISP', `Gas explosion at ${locName(b.door.x, b.door.z)}! Multiple casualties!`);
        explode(b.door.x, b.door.z, 16, 'gas');
        damageBuilding(b, 70);
        igniteBuilding(b);
      }
    }
    if (b.burn > 0) {
      if (Math.random() < step * 0.5) W.noises.push({ x: b.door ? b.door.x : (b.x0 + b.x1) / 2, z: b.door ? b.door.z : (b.z0 + b.z1) / 2, r: W.night > 0.5 ? 110 : 50, ttl: 1.5, scary: 0, light: W.night > 0.5 ? 1 : 0, kind: W.night > 0.5 ? 'fire' : 'noise' });
      b.burn += step;
      b.hp -= step * 0.35 * (CFG.wind ? 2 : 1) * (1 + (W.heatK || 0) * 0.6 - (W.rainK || 0) * 0.5) * (b.hoseT ? 0.15 : 1);
      if (b.hoseT) { b.hoseT -= step; if (b.hoseT <= 0) { b.hoseT = 0; b.burn = 0; b.soot = Math.max(b.soot, 0.6); updateBuilding(b); } }
      b.soot = Math.min(1, b.soot + step * 0.01);
      if (b.occ > 0 && Math.random() < 0.3) { const n = Math.min(b.occ, RI(1, 4)); for (let k = 0; k < n; k++) sendOut(b, 1); if (b.sc) allOutZ(b); }
      if (b.hp <= 0) collapse(b);
      if (Math.random() < step * 0.05) sfx('window', (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 0.6);
      if (b.burn > (b.collapsed ? 150 : 240) && Math.random() < 0.01) { b.burn = 0; updateBuilding(b); } // burns out
      // spread
      if (!b.hoseT && Math.random() < step * (CFG.wind ? 0.04 : 0.012) * (1 + (W.heatK || 0) * 1.5) * (1 - (W.rainK || 0) * 0.75) * (W.ended ? 0.3 : 1)) {
        const lot = C.lots[b.lot];
        for (const o of lot.buildings) {
          if (o === b || o.burn > 0 || o.channel) continue;
          const dx = Math.max(o.x0 - b.x1, 0, b.x0 - o.x1), dz = Math.max(o.z0 - b.z1, 0, b.z0 - o.z1);
          if (dx + dz < (CFG.wind ? 14 : 6)) { igniteBuilding(o); updateBuilding(o); break; }
        }
      }
      if (Math.random() < 0.05) updateBuilding(b);
    }
    // bitten people inside turn
    if (!b.sc && b.pend.length) {
      if (real(b)) { for (const q of b.pend) q.t -= step; if (b.pend.some((q) => q.t < 6)) ensure(b); } // give them their bodies in time for it
      else for (let k = b.pend.length - 1; k >= 0; k--) { b.pend[k].t -= step; if (b.pend[k].t <= 0) { b.pend.splice(k, 1); b.inf++; if (b.occ > 0) b.occ--; } }
    }
    if (b.dst === 0 && b.occ > 0 && b.inf === 0 && b.barr < 1 && !(W.t - (b.scT || -99) < 2) && (W.phase >= 3 || zombiesNear(b.door.x, b.door.z, 35) > 0)) b.barr = Math.min(1, b.barr + step * 0.02 * Math.min(1, b.occ / 5));
    if (!(b.occ >= 0)) b.occ = 0; if (!(b.inf >= 0)) b.inf = 0;
    if (b.knock > 0) b.knock -= step; if (b.bang > 0) b.bang -= step;
    if (b.inf >= 6 && b.occ > 0 && !b.overrunMsg && b.sc) { b.overrunMsg = true; onBuildingOverrun(b); }
    if (b.inf > 0 && !b.sc) {
      if (b.occ > 0) {
        const fort = b.strong && !b.strong.fallen; // (people in a stronghold fall back upstairs together instead of running into the street)
        const conv = Math.min(b.occ, Math.random() < Math.min(0.38, 0.04 + b.inf * 0.025) * (fort && b.strong.lostF < b.strong.floors ? 0.55 : 1) ? 1 + Math.floor(b.inf * 0.05 * Math.random()) : 0);
        b.occ -= conv; b.inf += conv; W.stats.turned += conv; W.stats.killed += conv;
        if (!(fort && b.strong.near > 2) && Math.random() < 0.35 && b.occ > 0) { const n = Math.min(b.occ, RI(1, 3)); for (let k = 0; k < n; k++) civOut(b, 1); b.occ -= n; }
        if (!b.overrunMsg && b.inf >= 6) { b.overrunMsg = true; onBuildingOverrun(b); }
      }
      const spill = (b.occ === 0 ? 0.6 : 0.08) * (b.dst === 1 ? 1 : 0.35 * (1 - b.barr * 0.8));
      if (S.zombies < STREETS && Math.random() < spill) {
        if (b.dst === 0) breakDoor(b); const n = Math.min(b.inf, b.occ === 0 ? RI(2, 3 + Math.min(9, b.inf >> 3)) : 1); for (let k = 0; k < n; k++) zedOut(b); b.inf -= n; }
    }
    indoor += b.occ; indoorZ += b.inf;
    if (b.shelter) shelter += b.occ;
  }
  S.indoor = indoor; S.indoorZ = indoorZ; S.sheltered = shelter;
  // pedestrian population upkeep (normal life before panic)
  if (W.phase <= 1) {
    const deficit = CFG.pop - S.street;
    const n = Math.min(40, Math.max(0, deficit));
    for (let k = 0; k < n; k++) {
      if (Math.random() < 0.6) {
        const b = C.buildings[(Math.random() * C.buildings.length) | 0];
        if (b.occ > 2 && b.door && !b.shelter && !b.channel && b.inf === 0) sendOut(b, 0, -1, (i) => { A.mode[i] = MD.WALK; });
      } else {
        const e = pick(C.pedExits); const P = C.ped[e];
        const i = spawnCiv(P.x, P.z); if (i >= 0) { A.nd[i] = P.nb[0]; }
      }
    }
  }
}

// visual per-frame effects for fires, smoke, leaking gas (only near view)
export function updateFireFx(dt, vx0, vz0, vx1, vz1) {
  // collapsing buildings sink into their own dust
  for (const b of C.buildings) {
    if (!(b.collapseT > 0)) continue;
    b.collapseT -= dt;
    const k = Math.max(0, b.collapseT / 3.5);
    b.h = b.hTarget + (b.h0 - b.hTarget) * k * k;
    if (Math.random() < dt * 12) fx_dust(R(b.x0, b.x1), R(b.z0, b.z1), 2.5);
    updateBuilding(b);
  }
  for (const b of C.buildings) {
    if (b.burn <= 0 || b.x1 < vx0 - 60 || b.x0 > vx1 + 60 || b.z1 < vz0 - 60 || b.z0 > vz1 + 60) continue;
    // it takes hold in a few places and grows: through the roof, and out of the windows
    if (!b.hot) { const n = Math.max(4, Math.min(13, Math.round((b.x1 - b.x0) * (b.z1 - b.z0) / 170))); b.hot = []; for (let k = 0; k < n; k++) { const q = R(0, 1), wall = k % 3 === 2, sx = Math.random() < 0.5; b.hot.push(wall ? { x: sx ? (Math.random() < 0.5 ? b.x0 - 0.3 : b.x1 + 0.3) : b.x0 + (b.x1 - b.x0) * q, z: sx ? b.z0 + (b.z1 - b.z0) * q : b.z1 + 0.3, y: R(0.35, 0.8), s: R(0.6, 0.9) } : { x: R(b.x0 + 2, b.x1 - 2), z: R(b.z0 + 2, b.z1 - 2), y: 1, s: R(0.9, 1.7) }); } }
    const hy = roofY(b.h), grow = Math.min(1, 0.25 + b.burn / 35) * (b.hoseT ? 0.45 : 1), lit = Math.ceil(b.hot.length * grow);
    for (let k = 0; k < lit; k++) { const h = b.hot[k]; if (Math.random() < dt * 13) fx_flame(h.x, hy * h.y + 0.2, h.z, h.s * (b.collapsed ? 1.25 : 0.6 + 0.4 * grow)); if (Math.random() < dt * 1.5) fx_smoke(h.x, hy + 3, h.z, 1.9 * h.s, 0.09); }
    if (Math.random() < dt * 3) fx_fire(b.door.x, R(1, 3), b.door.z, 0.8);
  }
  for (const v of V) {
    if (v.burn > 0 || (v.wreck && Math.random() < 0.02)) {
      if (v.x < vx0 - 30 || v.x > vx1 + 30 || v.z < vz0 - 30 || v.z > vz1 + 30) continue;
      if (v.burn > 0) { if (Math.random() < dt * 14) fx_fire(v.x, v.y + 1.5, v.z, 0.6); if (Math.random() < dt * 5) fx_smoke(v.x, v.y + 2, v.z, 0.7, 0.12); }
      else fx_smoke(v.x, v.y + 1, v.z, 0.4, 0.35);
    }
  }
  for (const g of C.pumps) if (g.blown && Math.random() < dt * 6) { fx_fire(g.cx + R(-12, 12), 2, g.cz + R(-12, 12), 1.4); if (Math.random() < 0.4) fx_smoke(g.cx, 6, g.cz, 2, 0.08); }
}
