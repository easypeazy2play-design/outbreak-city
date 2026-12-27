// The city's own response: belief phases, 911 dispatch, police/SWAT/Guard/military,
// EMS, evacuation buses, checkpoints, power failures, bridge demolition, airstrikes, endings.
import { findIn, ensure, crewOut } from './indoor.js';
import { C, MAP, RP, N, hwV, hwH, RIVER, BRIDGES, SIDEWALK, roadPath, nearestNode, locName, edgeBox, unlinkPed, lotAt, insideBuilding, nearestPed, pedField } from './city.js';
import { placeHumvee, setupHumvee, mount, climbUp } from './humvee.js';
import { W, CFG, PHASES, addEvent, addNoise } from './state.js';
import { R, RI, pick, clamp, fmtClock } from './util.js';
const say = (i, t, d) => { if (i >= 0) { A.say[i] = d || 1.5; A.sayT[i] = t; } };
import { resetPaths } from './paths.js';
import { taking, busIn } from './stadium.js';
import { A, ST, RO, MD, V, S, zlist, grid, makeVehicle, placeOnEdge, edgeTo, spawnResponder, spawnZombie, spawnCiv, kill, explode, release, leave, pushVehicleOut, pending, recomputeFields, goLoose, wreck, despawnVehicle, snapToRoad, steerTo, zgrid, zombiesNear } from './sim.js';
import { RD, fx_explosion, fx_tracer, refreshPower, fx_smoke } from './render.js';
import { sfx } from './audio.js';
import { deliverPatients } from './hospital.js';
import { pressAt } from './unrest.js';
import { nearestStation, routeFrom, checkStations, liveStations, stations, resetStations } from './stations.js';
import { airlift, resetAirlift } from './airlift.js';
import { engineRoute, fireLost } from './places.js';
import { startAct } from './acts.js';
import { updateBroadcast, resetBroadcast } from './broadcast.js';
import { BARS, BTYPE, addBarrier, markDirty, resetBarriers, setYaw } from './barriers.js';

export const UNITS = [];
let uidN = 1;
const CELL = 147, NC = 12;
const cw = new Float32Array(NC * NC);
const lastSay = new Map();

const POLICE = new Set(['patrol', 'swat', 'heavy']);
// nobody left in a station: it stops answering, and nothing more leaves from it
function stationTick() {
  for (const b of checkStations()) {
    const S_ = b.station, left = liveStations().length;
    radio('DISP', S_.hq ? 'Headquarters is not responding. Repeat, headquarters is not responding. All units, you are on your own channel.' : `${S_.name} has stopped answering. Last call said they were inside the building. No more units from ${S_.name}.`);
    W.timeline.push({ clock: W.clock, text: `${S_.name} overrun${left ? `, ${left} left` : ''}` });
    W.banner = { text: S_.hq ? 'Police headquarters lost' : 'Police station lost', sub: `${S_.name}. ${left ? `${left} police ${left === 1 ? 'station' : 'stations'} still answering.` : 'No police are coming any more.'}`, t: 5 };
    W.news = left ? `Police station overrun: ${S_.name} is no longer answering calls.` : 'No police stations are answering. Callers are told that no help is coming.';
    addEvent(b.door.x, b.door.z, 8);
  }
}
// the army arrives from the air: troops down ropes, Humvees under a cargo helicopter
function flyIn(u, tx, tz, k, delay) {
  const p = streetAt(tx, tz), H = p.e.axis === 'H', along = (k - 0.5) * 17, x = p.px + (H ? along : 0), z = p.pz + (H ? 0 : along), yaw = H ? Math.PI / 2 : 0;
  setTimeoutSim(() => {
    if (u.dead) return;
    if (k === 1) airlift({ x, z, yaw, cargo: 'humvee', unit: u.id, landed: (v) => { setupHumvee(v); v.armored = true; v.crewRole = 1; u.veh.push(v); deploy(v, false); } });
    else airlift({ x, z, yaw, n: 10, drop: (dx, dz, y) => {
      const i = spawnResponder(dx, dz, RO.SOLDIER, u.id, { weap: 2 }); if (i < 0) return; u.members.push(i);
      if (u.state === 'enroute') { u.state = 'deployed'; setAnchor(u, u.ax, u.az); radio('AIR', `Troops on the ground at ${locName(dx, dz)}.`, true); }
      startAct(i, { clip: 'ropeSlide', dur: 1.5, from: [dx, dz, Math.max(2, y - 1.4)], to: [dx, dz, 0], h: yaw, onDone: () => { if (A.st[i] === ST.ALIVE) spreadTo(i, u); } });
    } });
  }, delay);
}

export function resetResponse() {
  resetStations(); resetAirlift();
  resetBarriers(); resetPaths(); resetBroadcast();
  UNITS.length = 0; uidN = 1; cw.fill(0); lastSay.clear();
  W.radio = []; W.banner = null; W.p0 = false; W.lethalAnnounced = false;
  W.pickups = C.special.pickups.map((p) => ({ ...p, active: false, bus: 0 }));
  W.barriers = []; W.cordon = false; W.sealed = false; W.evacOn = false;
  W.nextStrike = 0; W.nextPower = 0; W.nextBus = 0; W.nextEms = 0; W.emsCount = 0;
  W.demo = []; W.strikeWarn = null;
  for (const lot of C.lots) lot.power = 1;
  W.power = 1;
  radio('DISP', 'San Aurelio dispatch, all units: routine traffic, nothing pending.');
}

export function radio(ch, text, throttle = false) {
  if (throttle) {
    const k = text.slice(0, 24), t = lastSay.get(k);
    if (t !== undefined && W.t - t < 25) return;
    lastSay.set(k, W.t);
  }
  W.radio.push({ clock: W.clock, ch, text });
  sfx(ch === 'EAS' ? 'static' : 'radio', null, null, ch === 'EAS' ? 1.5 : 1);
  if (W.radio.length > 120) W.radio.shift();
  W.lastMsg = text;
}
const cellIdx = (x, z) => !(x >= 0 && z >= 0) ? -1 : clamp((z / CELL) | 0, 0, NC - 1) * NC + clamp((x / CELL) | 0, 0, NC - 1);

export function call911(x, z, zombie = true) {
  if (Math.random() > 0.35) return;
  if (!zombie && W.phase === 0) return;
  W.calls++;
  { const c = cellIdx(x, z); if (c >= 0) cw[c] += 1; }
  if (W.phase === 0) { W.firstCall = { x, z }; setPhase(1); }
  else if (W.phase <= 2 && Math.random() < 0.08) {
    radio('DISP', pick([`Additional 911 calls, ${locName(x, z)}: subjects assaulting pedestrians.`, `Caller reports a man biting people near ${locName(x, z)}.`,
      `Multiple callers, ${locName(x, z)}: fight in progress, several injured.`, `Report of a 245, assault with injuries at ${locName(x, z)}. Suspect may be on PCP.`]), true);
  }
}

export function onCopDown(i, cause) {
  const u = unitOf(i);
  radio('UNIT', `${u ? u.call : 'Unit'}: Officer down! Officer down at ${locName(A.x[i], A.z[i])}!`, true);
  { const c = cellIdx(A.x[i], A.z[i]); if (c >= 0) cw[c] += 4; }
}
export function onRise(i) {
  if (W.phase >= 1 && W.phase <= 2 && !W.witnessed) {
    let seen = -1;
    grid.query(A.x[i], A.z[i], 40, (j) => { if (A.st[j] === ST.ALIVE && A.role[j] !== RO.CIV) { seen = j; return true; } });
    if (seen >= 0) {
      W.witnessed = true;
      const u = unitOf(seen);
      radio('UNIT', `${u ? u.call : 'Unit'}: Dispatch... the DOA at ${locName(A.x[i], A.z[i])}, he's — he's getting back up. He was dead. I checked him myself.`);
      addEvent(A.x[i], A.z[i], 8);
    }
  }
}
export function onBuildingOverrun(b) {
  if (b.hospital) radio('DISP', 'St. Vincent Medical reporting violent patients in the ER. Staff are being attacked. All units, the hospital is compromised.');
  else if (b.shelter) radio('CMD', 'Arroyo Stadium shelter reporting a disturbance inside. Infection is inside the shelter. Gates are being sealed.');
  else if (Math.random() < 0.3) radio('DISP', `Calls from inside a building at ${locName(b.door.x, b.door.z)}: people trapped, attackers inside.`, true);
  if (b.hospital || b.shelter) addEvent(b.door.x, b.door.z, 9);
}
export function unitOf(i) { const id = A.unit[i]; return id >= 0 ? UNITS.find((u) => u.id === id) : null; }

// ---------------- phases ----------------
// how many city blocks it has got to (a full hospital is still one block). The city reacts to this, not only to the number of infected
const BLK = 126;
function measureSpread() {
  const c = new Map(), add = (x, z, n) => { const k = ((x / BLK) | 0) * 64 + ((z / BLK) | 0); c.set(k, (c.get(k) || 0) + n); };
  for (const i of zlist) add(A.x[i], A.z[i], 1); for (const b of C.buildings) if (b.inf > 0 && b.door) { W.hit.add(b.id); add(b.door.x, b.door.z, b.inf); }
  W.trouble = []; for (const [k, n] of c) if (n >= 3) W.trouble.push([(((k / 64) | 0) + 0.5) * BLK, ((k & 63) + 0.5) * BLK]); W.spread = W.trouble.length;
}
export const troubleFrom = (x, z) => { let d = 1e9; for (const q of W.trouble || []) d = Math.min(d, Math.hypot(q[0] - x, q[1] - z)); return d; };
export const sealable = () => { const Z = S.zombies + S.indoorZ; return W.spread >= 13 && ((W.hit.size >= 16 && Z > 300) || Z > 900); }; // bad enough to close off downtown
export function setPhase(p, reason = '') {
  if (p <= W.phase) return;
  for (let q = W.phase + 1; q <= p; q++) enterPhase(q, reason);
}
function enterPhase(p, reason) {
  W.phase = p; W.phaseT[p] = W.clock; W.phaseSimT[p] = W.t;
  W.banner = { text: PHASES[p].name, sub: PHASES[p].sub, t: 5 };
  W.timeline.push({ clock: W.clock, text: PHASES[p].name + (reason ? ' — ' + reason : '') });
  const loc = W.firstCall ? locName(W.firstCall.x, W.firstCall.z) : 'downtown';
  const hot = hottest();
  if (p === 1) {
    radio('DISP', `All units, 415 assault in progress at ${loc}. Man biting a pedestrian, possible 5150. Respond Code 2.`);
    W.news = `BREAKING: Reports of a violent disturbance downtown near ${loc}.`;
    const ux = W.firstCall ? W.firstCall.x : hot.x, uz = W.firstCall ? W.firstCall.z : hot.z;
    sendUnit('patrol', ux, uz); sendUnit('patrol', ux, uz, 3);
    radio('DISP', 'First responders dispatched: 2 police cars are rushing to the outbreak.');
  }
  if (p === 2) {
    radio('DISP', 'All units, citywide tactical alert. Multiple assaults in progress downtown. This is a riot situation.');
    radio('CMD', 'Metro SWAT is rolling. Riot formation. Hold fire unless authorized.');
    W.news = 'LIVE: Police declare a tactical alert as rioting spreads through downtown San Aurelio.';
    sendUnit('swat', hot.x, hot.z, 4);
    sendHeli('police', hot.x, hot.z);
    sendHeli('news', hot.x + 100, hot.z);
  }
  if (p === 3) {
    W.lethal = true; W.headDoc = true;
    radio('CMD', 'All units: the suspects are not responding to center mass. Target the head. Repeat, target the head.');
    radio('EAS', 'EMERGENCY ALERT: Shelter in place. Lock doors. Avoid contact with anyone who appears injured or violent.');
    W.news = 'CONFIRMED: Officials say the attackers are infected and the dead are reanimating. Stay indoors.';
    sendUnit('heavy', hot.x, hot.z, 2);
  }
  if (p === 4) {
    W.cordon = true; W.evacOn = true;
    radio('CMD', 'National Guard is assuming the cordon. Checkpoints at all river crossings. Nobody crosses without screening.');
    radio('EAS', 'EMERGENCY ALERT: Evacuation ordered for downtown. Go to the nearest pickup: Convention Center, Lafayette Park, Civic Plaza.');
    W.news = 'EVACUATION: National Guard seals downtown; buses running from designated pickup points.';
    for (const pk of W.pickups) pk.active = true;
    recomputeFields();
    for (const br of C.bridges) if (br.up) setupCheckpoint(br);
    if (!W.stadium.unit || W.stadium.unit.dead || !W.stadium.unit.members.length) W.stadium.unit = sendUnit('guard', C.special.stadiumB.door.x, 181, 0, { fixed: true, name: 'stadium', post: { x: C.special.stadiumB.door.x, z: 178, fx: 0, fz: 1 } });
    sendUnit('guard', hot.x, hot.z, 5);
    for (const e of C.edges) if (e.bridge >= 0) e.blocked = true;
    W.nextBus = W.t + 2; W.nextPower = W.t + 40;
  }
  if (p === 5) {
    W.sealed = true;
    radio('CMD', 'This is Joint Command. West sector is lost. All units fall back across the Arroyo. The river line is the new perimeter.');
    radio('CMD', 'Air support is authorized for sector clearance west of the river. Bridge demolition charges are cleared.');
    W.news = 'MILITARY TAKES CONTROL: West San Aurelio abandoned. Airstrikes reported over downtown.';
    for (const b of W.barriers) b.peds = true;
    for (const pk of W.pickups) if (pk.x < RP(RIVER + 1)) pk.active = false;
    recomputeFields();
    for (const u of UNITS) {
      if (u.dead || u.fixed) continue;
      if (u.ax < RP(RIVER + 1)) { const br = nearestBridge(u.ax, u.az); if (br) { u.ax = RP(RIVER + 1) + 26; u.az = RP(br.j) + R(-6, 6); u.retreat = true; } }
    }
    for (const br of C.bridges) if (br.up) placeTank(br);
    W.nextStrike = W.t + 20;
  }
}

function nearestBridge(x, z) {
  let best = null, bd = 1e9;
  for (const br of C.bridges) { if (!br.up) continue; const d = Math.abs(RP(br.j) - z); if (d < bd) { bd = d; best = br; } }
  return best;
}

function hottest() {
  let k = 0, bw = -1;
  for (let i = 0; i < cw.length; i++) if (cw[i] > bw) { bw = cw[i]; k = i; }
  if (bw <= 0.2) {
    if (zlist.length) { const z = zlist[(Math.random() * zlist.length) | 0]; return { x: A.x[z], z: A.z[z], w: 0 }; }
    // nothing reported yet: any infected at all, else the first call, else downtown
    for (let i = 0; i < A.n; i++) if (A.st[i] === ST.ZOMBIE) return { x: A.x[i], z: A.z[i], w: 0 };
    if (W.firstCall) return { x: W.firstCall.x, z: W.firstCall.z, w: 0 };
    return { x: RP(5) + 40, z: RP(5) + 40, w: 0 };
  }
  return { x: (k % NC + 0.5) * CELL, z: (((k / NC) | 0) + 0.5) * CELL, w: bw };
}

// ---------------- units ----------------
const CALLS = { mech: () => `Gunner ${RI(1, 4)}-${RI(10, 40)}`, patrol: () => `${RI(1, 13)}-Adam-${RI(10, 99)}`, swat: () => `SWAT ${RI(1, 6)}`, heavy: () => `SWAT Heavy ${RI(1, 3)}`, guard: () => `Guard ${RI(1, 4)}-${RI(140, 185)}` };

function spawnNodeFor(type, tx, tz) {
  const S_ = C.special;
  const exits = C.nodes.filter((n) => n.exit);
  let cand;
  if (type === 'guard' || type === 'mech' || type === 'bus') cand = exits.filter((n) => n.x >= MAP - 1 || (n.x > RP(RIVER + 1) && (n.z <= 1 || n.z >= MAP - 1)));
  else if (W.sealed) cand = exits.filter((n) => n.x > RP(RIVER + 1));
  else cand = exits.concat(type === 'patrol' || type === 'swat' || type === 'heavy' ? [C.nodes[S_.hqNode]] : []);
  let best = null, bd = 1e18;
  for (const n of cand) { const d = (n.x - tx) ** 2 + (n.z - tz) ** 2 + Math.random() * 40000; if (d < bd) { bd = d; best = n; } }
  return best;
}

function startVehicleOnPath(v, from, path) {
  const st = path[0];
  const e = C.edges[st.e];
  const A0 = st.dir > 0 ? C.nodes[e.a] : C.nodes[e.b];
  v.path = path; v.pi = 0; v.lane = 1;
  placeOnEdge(v, st.e, st.dir, edgeBox(A0, e.axis) + 1);
}

export function sendUnit(type, tx, tz, delay = 0, opts = {}) {
  const u = { id: uidN++, type, call: CALLS[type] ? CALLS[type]() : type, ax: tx, az: tz, members: [], veh: [], state: 'enroute', t: W.t, fixed: !!opts.fixed, lastContact: W.t, dead: false, name: opts.name || '', post: opts.post || null, form: null };
  const air = (type === 'guard' || type === 'mech') && !opts.here && !opts.ghost, st = POLICE.has(type) && !opts.here ? nearestStation(tx, tz) : null;
  if (POLICE.has(type) && !opts.here && !st) { radio('DISP', 'No units available. No police stations are answering.', true); u.dead = true; return u; }
  UNITS.push(u);
  if (air) { const d = (delay + R(2, 6)) * CFG.resp; if (type === 'guard') flyIn(u, tx, tz, 0, d); flyIn(u, tx, tz, 1, d + (type === 'guard' ? R(3, 8) : 0)); return u; }
  const S0 = opts.nearEdge ? C.nodes.filter((n) => n.exit).reduce((b, n) => (!b || (n.x - tx) ** 2 + (n.z - tz) ** 2 < (b.x - tx) ** 2 + (b.z - tz) ** 2 ? n : b), null) : spawnNodeFor(type, tx, tz);
  const target = nearestNode(tx, tz);
  const vcount = type === 'heavy' ? 2 : type === 'swat' ? 1 : 1;
  const vtype = type === 'patrol' ? 'police' : type === 'swat' || type === 'heavy' ? 'swat' : type === 'guard' ? 'truck' : type === 'mech' ? 'humvee' : 'police';
  const go = () => {
    // the Guard rolls with a gun truck behind the troop truck
    for (let k = 0; k < vcount + (type === 'swat' || type === 'guard' ? 1 : 0); k++) {
      const vt = type === 'swat' && k === 1 ? 'police' : type === 'guard' && k === 1 ? 'humvee' : vtype;
      setTimeoutSim(() => {
        const route = st && !st.station.lost && target >= 0 ? routeFrom(st, target) : null, path = route ? route.path : !opts.here && !st && S0 && target >= 0 ? roadPath(S0.id, target) : null;
        if (st && !route) return;
        const v = makeVehicle(vt, 'unit', S0 ? S0.x : tx, S0 ? S0.z : tz, 0);
        v.unit = u.id; v.siren = vt !== 'humvee'; v.armored = vt === 'swat' || vt === 'humvee';
        if (vt === 'humvee') setupHumvee(v);
        if (st) crewOut(st, vt === 'police' ? 2 : 4); v.crewRole = k; if (opts.ghost) v.ghostT = 1e6;
        u.veh.push(v);
        if (route) { v.path = route.path; v.pi = 0; v.lane = 1; placeOnEdge(v, route.e, route.dir, route.s); v.from = { x: st.door.x + st.door.nx * 2.5, z: st.door.z + st.door.nz * 2.5, t: 0 }; sfx('carDoor', st.door.x, st.door.z, 0.7); }
        else if (path && path.length) startVehicleOnPath(v, S0, path);
        else { v.x = tx + R(-10, 10); v.z = tz + R(-10, 10); v.state = 'stop'; deploy(v, false); return; }
        v.onArrive = (vv, stuck) => deploy(vv, stuck);
      }, k * 2.5);
    }
  };
  if (opts.here) go(); else setTimeoutSim(go, (delay + R(2, 6)) * CFG.resp);
  return u;
}

const timers = [];
function setTimeoutSim(fn, t) { timers.push({ fn, t }); }
export function resetTimers() { timers.length = 0; }

function deploy(v, stuck) {
  const u = UNITS.find((q) => q.id === v.unit);
  if (v.type === 'swat' && !v.parked && W.phase >= 1) {
    // the armoured truck swings across the street, side-on to the threat, to make a wall to fight from
    const u0 = UNITS.find((q) => q.id === v.unit);
    const tx = u0 ? u0.ax - v.x : Math.sin(v.yaw), tz = u0 ? u0.az - v.z : Math.cos(v.yaw);
    // swing it round over a second and a half, rolling forward as it turns, tyres squealing
    const to = v.yaw + ((tx * Math.cos(v.yaw) - tz * Math.sin(v.yaw)) >= 0 ? Math.PI / 2 : -Math.PI / 2) + R(-0.25, 0.25);
    v.turn = { from: v.yaw, to, t: 0, dur: 1.5 };
    v.parked = true; v.cover = true;
    sfx('screech', v.x, v.z, 0.6);
    if (u0) u0.cover = v;
  }
  if (v.state !== 'stop' || !v.parked) {
    // pull over onto the curb so the lane stays open
    const rx = -Math.cos(v.yaw), rz = Math.sin(v.yaw);
    v.x += rx * 3.3; v.z += rz * 3.3; v.parked = true; pushVehicleOut(v);
  }
  v.state = 'stop'; v.siren = false; v.lights = true; v.sp = 0;
  sfx('carDoorOpen', v.x, v.z, 0.7); sfx('carDoor', v.x + 1, v.z, 0.6);
  if (!u) return;
  if (u.state === 'enroute') { u.state = 'deployed'; if (stuck) { radio('UNIT', `${u.call}: Streets are blocked, we're going in on foot from ${locName(v.x, v.z)}.`, true); } else if (u.type !== 'guard') radio('UNIT', `${u.call}: On scene at ${locName(v.x, v.z)}.`, true); }
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = fz, rz = -fx;
  const crew = [];
  if (u.type === 'patrol') crew.push([RO.COP, {}], [RO.COP, {}]);
  else if (u.type === 'swat') { if (v.type === 'police') crew.push([RO.COP, {}], [RO.COP, {}]); else { crew.push([RO.SWAT, { shield: Math.random() < 0.5, weap: 1 }]); for (let k = 0; k < 5; k++) crew.push([RO.SWAT, { weap: 2 }]); } }
  else if (u.type === 'heavy') { for (let k = 0; k < 2; k++) crew.push([RO.SWAT, { shield: true, weap: 1 }]); for (let k = 0; k < 5; k++) crew.push([RO.SWAT, { weap: 2 }]); }
  else if (v.type === 'humvee') { for (let k = 0; k < 4; k++) crew.push([RO.SOLDIER, { weap: 2 }]); }
  else if (u.type === 'guard') { for (let k = 0; k < 10; k++) crew.push([RO.SOLDIER, { weap: 2 }]); }
  setAnchor(u, u.ax, u.az);
  crew.forEach(([role, o], k) => {
    const side = k % 2 ? 1 : -1;
    const x = v.x + rx * side * (v.W / 2 + 0.8) + fx * R(-v.L / 2, v.L / 2), z = v.z + rz * side * (v.W / 2 + 0.8) + fz * R(-v.L / 2, v.L / 2);
    const i = spawnResponder(x, z, role, u.id, o);
    if (i < 0) return;
    u.members.push(i);
    // first one out of a Humvee climbs straight back up into the hatch
    if (v.type === 'humvee' && k === 0) { climbUp(v, i, () => { if (A.st[i] === ST.ALIVE) mount(v, i); }); return; }
    spreadTo(i, u);
  });
  if (u.type === 'heavy') v.ram = true;
}

function sendHeli(kind, x, z) {
  const v = makeVehicle('heli', 'air', MAP + 50, R(200, MAP - 200), -Math.PI / 2);
  v.state = 'air'; v.gx = x; v.gz = z; v.heli = kind; v.unit = -1; v.y = 120;
  v.col = kind === 'news' ? [0.9, 0.9, 0.92] : [0.12, 0.16, 0.3];
  return v;
}

function setupCheckpoint(br) {
  const e = C.edges[br.e];
  const z = RP(br.j), x = RP(RIVER + 1) + hwV[RIVER + 1] + 14;
  const u = sendUnit('guard', x + 10, z, R(0, 8), { fixed: true, name: 'checkpoint' });
  u.bridge = br; br.unit = u.id;
  // jersey barriers across road + sidewalks (east end of bridge)
  const bx = RP(RIVER + 1) - hwV[RIVER + 1] - 4;
  const hw = e.hw + SIDEWALK;
  const bar = { x0: bx - 0.6, x1: bx + 0.6, z0: z - hw, z1: z + hw, peds: false, bridge: br.j };
  W.barriers.push(bar);
  const K = Math.floor((hw - 1.2) / 2.4); // across the sidewalks too, so the line people queue at is visible
  for (let k = -K; k <= K; k++) {
    if (k === 0) continue; // gap for buses / military in the median
    const v = makeVehicle('barrier', 'barrier', bx, z + k * 2.4 + (k > 0 ? -0.6 : 0.6), 0);
    v.state = 'static'; v.L = 0.8; v.W = 2.4; v.col = [0.82, 0.82, 0.8];
  }
  // checkpoint screening zone
  br.screen = { x0: bx - 25, x1: bx + 2, z0: z - hw, z1: z + hw };
}

function placeTank(br) {
  // a Humvee with a gunner on the roof covering the bridge
  const z = RP(br.j), x = RP(RIVER + 1) + hwV[RIVER + 1] + 22;
  const v = placeHumvee(x, z - (C.edges[br.e].hw + 3), -Math.PI / 2);
  v.bridge = br;
  radio('CMD', `Gun truck in position at the ${br.j + 1}${['st', 'nd', 'rd'][br.j] || 'th'} Street bridge.`, true);
}

// ---------------- buses / EMS ----------------
function sendBus(pk) {
  const S0 = spawnNodeFor('bus', pk.x, pk.z);
  if (!S0) return;
  const path = roadPath(S0.id, pk.node);
  if (!path || !path.length) return;
  const v = makeVehicle('bus', 'bus', S0.x, S0.z, 0);
  v.col = [0.85, 0.45, 0.15]; v.siren = false; v.vmax = 13; v.pk = pk; v.ignoreLights = true;
  startVehicleOnPath(v, S0, path);
  pk.bus++;
  v.onArrive = (vv) => {
    vv.state = 'stop'; vv.loading = true; vv.loadT = 40; vv.lights = true;
    radio('DISP', `Evac bus loading at ${pk.name}.`, true);
    vv.onStop = (b, dt) => {
      b.loadT -= dt;
      if (b.load >= 44 || b.loadT <= 0) {
        b.loading = false; b.onStop = null; pk.bus--;
        const stad = C.special.stadiumB;
        const toStadium = W.phase < 5 && pk.x < RP(RIVER + 1) && taking() && Math.random() < 0.65 && !stad.overrunMsg;
        const from = edgeTo(b).id;
        const dest = toStadium ? C.special.stadiumNode : C.nodes.filter((n) => n.exit && n.x >= MAP - 1)[(Math.random() * 6) | 0].id;
        const p2 = roadPath(from, dest);
        if (!p2) { b.state = 'aband'; return; }
        b.path = [{ e: b.e, dir: b.dir }, ...p2]; b.pi = 0; b.nxt = null; b.state = 'road';
        b.onArrive = (bb) => {
          if (toStadium) {
            bb.state = 'stop'; busIn(bb);
            const out = C.nodes.filter((n) => n.exit && n.x >= MAP - 1)[0].id;
            const p3 = roadPath(edgeTo(bb).id, out);
            if (p3) { bb.path = [{ e: bb.e, dir: bb.dir }, ...p3]; bb.pi = 0; bb.nxt = null; bb.state = 'road'; bb.onArrive = null; }
            else bb.state = 'aband';
          } else bb.state = 'aband';
        };
        b.onDespawn = (bb) => { W.stats.evacuated += bb.load; };
      }
    };
  };
  v.onStuck = (vv) => { radio('DISP', `Evac bus stuck in traffic near ${locName(vv.x, vv.z)}.`, true); };
}

function sendEms() {
  // find injured or openly bitten civilians
  let best = -1;
  for (let k = 0; k < 40; k++) {
    const i = (Math.random() * A.n) | 0;
    if (A.st[i] === ST.ALIVE && A.role[i] === RO.CIV && (A.mode[i] === MD.INJ || (A.bite[i] > 0 && !A.hid[i]))) { best = i; break; }
  }
  if (best < 0) return;
  const x = A.x[best], z = A.z[best];
  const S0 = spawnNodeFor('patrol', x, z), tgt = nearestNode(x, z);
  if (!S0) return;
  const path = roadPath(S0.id, tgt); if (!path || !path.length) return;
  const v = makeVehicle('amb', 'amb', S0.x, S0.z, 0); v.siren = true; v.col = [0.95, 0.95, 0.95];
  startVehicleOnPath(v, S0, path);
  W.emsCount++;
  v.onArrive = (vv) => {
    vv.state = 'stop'; vv.lights = true; vv.loadT = 12;
    vv.onStop = (b, dt) => {
      b.loadT -= dt;
      if (Math.random() < dt * 2) {
        grid.query(b.x, b.z, 22, (j) => {
          if (b.load >= 4) return true;
          if (A.st[j] === ST.ALIVE && A.role[j] === RO.CIV && (A.mode[j] === MD.INJ || A.hp[j] < 60 || (A.bite[j] > 0 && !A.hid[j]))) {
            b.load++; if (A.bite[j] > 0) b.hidden.push(A.bite[j]); leave(j, 'TAKEN BY AMBULANCE');
            return true;
          }
        });
      }
      if (b.loadT <= 0) {
        b.onStop = null;
        const p2 = roadPath(edgeTo(b).id, C.special.hospitalNode);
        if (!p2) { b.state = 'aband'; return; }
        b.path = [{ e: b.e, dir: b.dir }, ...p2]; b.pi = 0; b.nxt = null; b.state = 'road';
        b.onArrive = (bb) => {
          const h = C.special.hospitalB; deliverPatients(h, bb.x, bb.z, bb.hidden.slice(), Math.max(0, bb.load - bb.hidden.length));
          if (bb.hidden.length) radio('DISP', 'EMS transporting bite victims to St. Vincent Medical.', true);
          bb.hidden = []; bb.load = 0; bb.state = 'aband'; bb.lights = false;
        };
      }
    };
  };
}

// ---------------- fire department ----------------
function sendFire(b) {
  const tgt = nearestNode(b.door.x, b.door.z); if (tgt < 0) return false;
  const from = engineRoute(b.door.x, b.door.z, tgt); if (!from) return false;
  const st = from.b, r = from.r, v = makeVehicle('engine', 'amb', st.door.x, st.door.z, 0); v.siren = true; v.col = [0.55, 0.1, 0.08]; v.fire = true; v.home = st;
  v.path = r.path; v.pi = 0; v.lane = 1; placeOnEdge(v, r.e, r.dir, r.s); v.from = { x: st.door.x + st.door.nx * 2.5 + st.door.nz * 6, z: st.door.z + st.door.nz * 2.5 - st.door.nx * 6, t: 0 };
  b.engine = v;
  radio('DISP', `${st.name} responding to a structure fire at ${locName(b.door.x, b.door.z)}.`, true);
  v.onArrive = (vv) => {
    vv.state = 'stop'; vv.lights = true; vv.hoseT = 0;
    if (b.burn > 0 && !b.hoseT) b.hoseT = b.collapsed ? 18 : 32;
    vv.onStop = (t, dt) => {
      t.hoseT += dt;
      if (b.burn > 0 && Math.random() < dt * 6) {
        const k = Math.random();
        fx_smoke(t.x + (b.door.x - t.x) * k, 1.5 + k * 4, t.z + (b.door.z - t.z) * k, 0.35, 0.85);
      }
      if ((b.burn <= 0 && t.hoseT > 6) || t.hoseT > 60) { t.onStop = null; b.engine = null; driveOff(t); }
    };
  };
  return true;
}
function driveOff(v) {
  v.lights = false; v.siren = false; v.onArrive = null; v.onStop = null;
  sfx('carDoor', v.x, v.z, 0.6); sfx('engStart', v.x, v.z, 0.6);
  if (v.wreck || v.state === 'gone') return;
  if (!snapToRoad(v)) { v.state = 'aband'; return; }
  const exits = C.nodes.filter((n) => n.exit);
  let best = null, bd = 1e18;
  for (const n of exits) { const d = (n.x - v.x) ** 2 + (n.z - v.z) ** 2; if (d < bd) { bd = d; best = n; } }
  // an engine goes back to its own station while there is one
  const home = v.home && !v.home.place.lost ? nearestNode(v.home.door.x, v.home.door.z) : -1; if (home >= 0) { best = C.nodes[home]; v.onArrive = (vv) => { vv.state = 'gone'; }; }
  const p = best ? roadPath(edgeTo(v).id, best.id) : null;
  if (!p) { v.state = 'aband'; return; }
  v.path = [{ e: v.e, dir: v.dir }, ...p]; v.pi = 0; v.nxt = null; v.state = 'road'; v.stuck = 0;
}
function fireTick() {
  let engines = 0;
  for (const v of V) if (v.fire && v.state !== 'gone' && v.state !== 'aband' && !v.wreck) engines++;
  for (const b of C.buildings) {
    if (engines >= 4) break;
    if (b.burn <= 0 || b.burn < 8 || !b.draw || b.channel || b.hoseT || (b.engine && b.engine.state !== 'gone' && !b.engine.wreck)) continue;
    // crews only go in where the infected are not on the street
    let zn = 0;
    for (const i of zlist) if ((A.x[i] - b.door.x) ** 2 + (A.z[i] - b.door.z) ** 2 < 70 * 70) { zn++; if (zn > 2) break; }
    if (zn > 2 || (W.phase >= 4 && !W.ended)) continue;
    if (sendFire(b)) engines++; else if (fireLost()) { if (W.t - (W.noFireT || -999) > 120) { W.noFireT = W.t; radio('DISP', `Structure fire at ${locName(b.door.x, b.door.z)}. There is nobody left to send.`, true); } break; }
  }
}
function nearFire(x, z) {
  for (const b of C.buildings) {
    if (b.burn <= 0) continue;
    const dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1);
    if (dx * dx + dz * dz < 18 * 18) return b;
  }
  return null;
}

// ---------------- strikes / demolition ----------------
export function airstrike(x, z, warn = true) {
  W.stats.airstrikes++;
  const a = Math.random() * Math.PI * 2;
  const dx = Math.sin(a), dz = Math.cos(a);
  const v = makeVehicle('jet', 'air', x - dx * 1400, z - dz * 1400, a);
  v.state = 'air'; v.col = [0.5, 0.52, 0.55];
  v.drops = []; for (let k = -2; k <= 2; k++) v.drops.push({ x: x + dx * k * 16, z: z + dz * k * 16, done: false });
  if (warn) radio('CMD', `Danger close. Air strike inbound on ${locName(x, z)}. All friendlies clear the area.`);
  addEvent(x, z, 10);
}

export function demolishBridge(br) {
  if (!br.up) return;
  br.up = false; W.stats.bridgesDown++;
  const e = C.edges[br.e];
  const z = RP(br.j), x0 = RP(RIVER) + hwV[RIVER], x1 = RP(RIVER + 1) - hwV[RIVER + 1];
  radio('CMD', `Charges set on the ${HN(br.j)} bridge. Firing in the hole.`);
  for (let k = 0; k < 4; k++) pending.push({ x: x0 + ((k + 0.5) / 4) * (x1 - x0), z: z + R(-4, 4), p: 22, t: 4 + k * 0.25, cause: 'demo' });
  setTimeoutSim(() => {
    e.on = false;
    if (RD.bridgeMeshes[br.e === undefined ? 0 : C.bridges.indexOf(br)]) RD.bridgeMeshes[C.bridges.indexOf(br)].visible = false;
    // everything on the deck falls
    for (let i = 0; i < A.n; i++) {
      if (A.st[i] === ST.FREE) continue;
      if (A.x[i] > x0 && A.x[i] < x1 && Math.abs(A.z[i] - z) < e.hw + SIDEWALK + 0.5) { if (A.st[i] !== ST.CORPSE) kill(i, 'explosion', true); release(i); }
    }
    for (const v of V) if (v.x > x0 && v.x < x1 && Math.abs(v.z - z) < e.hw + 2 && v.state !== 'air') { v.state = 'gone'; }
    if (e.pedLinks) for (const [a, b] of e.pedLinks) unlinkPed(a, b);
    recomputeFields();
    W.news = `${HN(br.j)} bridge destroyed by military engineers.`;
  }, 4.6);
}
const HN = (j) => { const n = j + 1; return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th') + ' Street'; };

// ---------------- per tick ----------------
let tick = 0, histT = 0, endT = 0;
export function updateResponse(dt) {
  for (let k = timers.length - 1; k >= 0; k--) { timers[k].t -= dt; if (timers[k].t <= 0) { const f = timers[k].fn; timers.splice(k, 1); f(); } }
  if (W.banner) { W.banner.t -= dt / Math.max(1, W.speed); if (W.banner.t <= 0) W.banner = null; }
  // auto patient zero
  if (!W.p0 && CFG.autoP0 && W.t > 2) patientZero();
  // checkpoint screening (continuous)
  if (W.phase === 4) {
    for (const br of C.bridges) {
      const s = br.screen; if (!s || !br.up) continue;
      grid.query((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 28, (j) => {
        if (A.st[j] !== ST.ALIVE || A.role[j] !== RO.CIV || A.seen[j] === 9) return;
        if (A.x[j] < s.x0 || A.x[j] > s.x1 || A.z[j] < s.z0 || A.z[j] > s.z1) return;
        A.seen[j] = 9;
        if (A.bite[j] > 0 && (!A.hid[j] || Math.random() < 0.5)) { W.stats.detained++; pressAt(A.x[j], A.z[j], 0.06); leave(j, 'DETAINED AT CHECKPOINT'); }
      });
    }
  }
  // sealed bridges: the soldiers still wave people through one at a time after a look at them;
  // the bitten are pulled out of the line. Nobody just stands frozen against the barrier.
  if (W.sealed) {
    for (const o of W.barriers) {
      if (!o.peds || o.bridge === undefined) continue;
      o.passT = (o.passT || 0) - dt;
      if (o.passT > 0) continue;
      o.passT = R(0.9, 1.6);
      let best = -1, bd = 1e9;
      grid.query(o.x0 - 3, (o.z0 + o.z1) / 2, (o.z1 - o.z0) / 2 + 6, (j) => {
        if (A.st[j] !== ST.ALIVE || A.role[j] !== RO.CIV) return;
        if (A.x[j] > o.x0 + 0.2 || A.x[j] < o.x0 - 6 || A.z[j] < o.z0 - 1 || A.z[j] > o.z1 + 1) return;
        const d = o.x0 - A.x[j]; if (d < bd) { bd = d; best = j; }
      });
      if (best < 0) continue;
      if (A.bite[best] > 0 && Math.random() < 0.6) { W.stats.detained++; pressAt(A.x[best], A.z[best], 0.07); leave(best, 'DETAINED AT CHECKPOINT'); if (Math.random() < 0.2) radio('UNIT', `Checkpoint ${locName(o.x0, (o.z0 + o.z1) / 2)}: pulled a bitten one out of the line.`, true); continue; }
      A.x[best] = o.x1 + 1.2; A.vx[best] = 2; A.vz[best] = 0; A.panic[best] = Math.min(A.panic[best], 0.4);
    }
  }
  // units per frame: armoured trucks swinging across the street, and backing up with their line
  for (const v of V) {
    if (v.turn && v.state !== 'gone') {
      const T = v.turn; T.t += dt; const k = Math.min(1, T.t / T.dur), e = k * k * (3 - 2 * k);
      v.yaw = T.from + (T.to - T.from) * e;
      const sp = 4.5 * (1 - k); v.x += Math.sin(v.yaw) * sp * dt; v.z += Math.cos(v.yaw) * sp * dt;
      if (k >= 1) { v.turn = null; pushVehicleOut(v); v.jolt = 0.4; }
    }
    if (!v.revTo || v.state === 'gone' || v.wreck) { if (v.revTo) v.revTo = null; continue; }
    const dx = v.revTo.x - v.x, dz = v.revTo.z - v.z, d = Math.hypot(dx, dz);
    // surrounded: they leave it, doors open
    if (zombiesNear(v.x, v.z, v.L / 2 + 1) >= 4) { v.revTo = null; v.state = 'aband'; v.lights = true; continue; }
    if (d < 0.5) { v.revTo = null; continue; }
    const st = Math.min(d, 3.2 * dt); v.x += (dx / d) * st; v.z += (dz / d) * st;
  }
  tick += dt;
  if (tick < 1) return;
  const step = tick; tick = 0;
  for (let k = 0; k < cw.length; k++) cw[k] *= Math.pow(0.985, step);
  // lethal force auto
  if (W.phase >= 2 && !W.lethal && (W.stats.copsDown + W.stats.copsBitten >= 2 || W.t - W.phaseSimT[2] > 120)) W.lethal = true;
  if (W.lethal && !W.lethalAnnounced && CFG.roe === 'auto') { W.lethalAnnounced = true; radio('CMD', 'Command authorizes lethal force. Weapons free.'); }
  // escalation
  const Z = S.zombies + S.indoorZ; if (W.phase < 6) measureSpread(); const B = W.spread;
  const inP = W.t - W.phaseSimT[W.phase];
  if (W.phase === 1 && inP > 45 && (W.calls >= 14 || W.stats.copsDown >= 1 || Z >= 22) && (B >= 2 || Z >= 30)) setPhase(2, W.stats.copsDown ? 'officer down' : 'call volume');
  else if (W.phase === 2 && B >= 5 && (W.hit.size >= 4 || Z > 250) && ((W.witnessed && Z > 40 && inP > 60) || (inP > 200 && Z > 60) || Z > 250)) setPhase(3, W.witnessed ? 'officer witnessed reanimation' : 'casualty reports');
  else if (W.phase === 3 && sealable() && (inP > 75 * CFG.resp || Z > 700)) setPhase(4, 'infection spreading');
  else if (W.phase === 4) {
    // a finished, intact quarantine wall holds the line: only infected loose outside it count
    const held = W.q && W.q.stage === 'done';
    const Zc = held ? (W.q.zOut || 0) * 3 : Z;
    if ((inP > 210 && (Zc > S.westLiving + S.indoor * 0.05 || Zc > 1000)) || Zc > 2000) setPhase(5, held ? 'infected spreading outside the wall' : 'containment failing');
  }
  updateBroadcast(step); stationTick();
  // dispatch
  dispatchTick();
  if (W.t > (W.nextFire || 0)) { W.nextFire = W.t + 6; fireTick(); }
  // units think
  for (const u of UNITS) unitThink(u, step);
  // evac buses
  if (W.evacOn && !W.ended && W.t > W.nextBus) {
    W.nextBus = W.t + R(10, 18) * CFG.resp;
    const act = W.pickups.filter((p) => p.active && p.bus < 2);
    if (act.length && V.filter((v) => v.kind === 'bus' && v.state !== 'gone' && v.state !== 'aband').length < 8) sendBus(pick(act));
  }
  // 911 is drowning: calls stack up faster than anyone can take them
  if (W.phase >= 1 && W.phase <= 4 && W.t > (W.nextQueue || 0)) {
    const recent = W.events.filter((e) => W.t - e.t < 30).length;
    if (recent > 14) {
      W.nextQueue = W.t + R(45, 80);
      const q = Math.round(recent * R(3, 6));
      radio('DISP', pick([`All units are committed. ${q} calls holding. Callers are being told to shelter in place.`, `911 lines are jammed. ${q} calls in queue, average wait over ${Math.round(R(8, 25))} minutes.`, `We have no units to send. Priority one calls only. ${q} holding.`]), true);
      W.news = pick(['911 overwhelmed: callers report waiting on hold as attacks spread.', 'City urges residents not to call 911 unless life is in danger.']);
    }
  }
  // EMS (before infection is understood)
  if (W.phase >= 1 && W.phase <= 3 && W.t > W.nextEms && W.emsCount < 16) { W.nextEms = W.t + R(15, 30); sendEms(); }
  // power failures
  // the grid goes district by district: first a few substations hit by fires and crashes, then everything as crews stop showing up
  if (W.phase >= 3 && W.t > W.nextPower) {
    W.nextPower = W.t + (W.phase >= 4 ? R(35, 70) : R(110, 200));
    const lot = pick(C.lots);
    const d = lot.district;
    const lots = C.lots.filter((l) => l.district === d && l.power > 0 && !(l.flickerT > W.t));
    if (lots.length) {
      // the lights stutter for a few seconds, then the whole district goes black
      for (const l of lots) l.flickerT = W.t + R(4, 7);
      setTimeoutSim(() => {
        let n = 0; for (const l of lots) if (l.power > 0) { l.power = 0; n++; }
        if (n) { W.power = 0.5; refreshPower(); radio('DISP', `Power grid failure. ${n} blocks dark around ${locName(lot.cx, lot.cz)}.`, true); }
      }, 7);
    }
  }
  // phase 5: strikes + bridges
  if (W.phase >= 5 && !W.ended) {
    if (CFG.airstrikes && W.t > W.nextStrike) {
      W.nextStrike = W.t + R(40, 70) * (1 + Math.max(0, (W.t - W.outbreakT) / 60 - 10) * 0.13); // (fewer and fewer planes to send)
      const c = densestWest();
      if (c && c.n >= 12) { W.strikeWarn = { x: c.x, z: c.z }; radio('CMD', `Sector clearance requested on ${locName(c.x, c.z)}. Cleared hot.`, true); setTimeoutSim(() => airstrike(c.x, c.z, true), 6); }
    }
  }
  // stats history
  histT += step;
  if (histT >= 4) {
    histT = 0;
    W.history.push({ clock: W.clock, alive: S.street + S.indoor + S.responders + S.sheltered * 0, z: Z, resp: S.responders });
    if (W.history.length > 600) W.history.shift();
  }
  // endings
  endT += step;
  if (endT >= 2 && !W.ended && W.outbreakT >= 0) {
    endT = 0;
    let risers = 0, pend = 0;
    for (let i = 0; i < A.n; i++) if (A.st[i] === ST.CORPSE && A.rise[i] > 0) risers++;
    for (const b of C.buildings) pend += b.pend.length;
    for (const v of V) pend += v.hidden ? v.hidden.length : 0;
    W.zeroChecks = Z === 0 && S.bitten === 0 && risers === 0 && pend === 0 ? (W.zeroChecks || 0) + 1 : 0;
    if (W.zeroChecks >= 10) endGame('OUTBREAK CONTAINED', 'The city held. Every infected has been put down.');
  }
}

function densestWest() {
  const G = 70, n = Math.ceil(MAP / G);
  const cnt = new Map();
  for (const i of zlist) { if (A.x[i] > RP(RIVER) - 20) continue; const k = ((A.z[i] / G) | 0) * n + ((A.x[i] / G) | 0); cnt.set(k, (cnt.get(k) || 0) + 1); }
  let best = null, bn = 0;
  for (const [k, c] of cnt) if (c > bn) { bn = c; best = k; }
  if (best === null) return null;
  let sx = 0, sz = 0, m = 0;
  const cx = best % n, cz = (best / n) | 0;
  for (const i of zlist) if (((A.x[i] / G) | 0) === cx && ((A.z[i] / G) | 0) === cz) { sx += A.x[i]; sz += A.z[i]; m++; }
  return { x: sx / m, z: sz / m, n: bn };
}

function dispatchTick() {
  if (W.phase === 0 || W.phase >= 5 || W.standDown) return;
  const live = UNITS.filter((u) => !u.dead);
  const pol = live.filter((u) => u.type === 'patrol').length;
  const swat = live.filter((u) => u.type === 'swat').length;
  const heavy = live.filter((u) => u.type === 'heavy').length;
  const guard = live.filter((u) => u.type === 'guard' && !u.fixed).length;
  const capP = W.phase === 1 ? 4 : W.phase === 2 ? 8 : W.phase === 3 ? 12 : 8;
  // hottest cells without nearby units
  const order = [...cw.keys()].sort((a, b) => cw[b] - cw[a]).slice(0, 4);
  for (const k of order) {
    if (cw[k] < 1.2) break;
    const x = (k % NC + 0.5) * CELL, z = (((k / NC) | 0) + 0.5) * CELL;
    const near = live.some((u) => (u.ax - x) ** 2 + (u.az - z) ** 2 < 180 * 180);
    if (near) continue;
    if (W.phase <= 3 && pol < capP && Math.random() < 0.35) { sendUnit('patrol', x, z, R(3, 10)); cw[k] *= 0.5; radio('DISP', `Unit responding to ${locName(x, z)}.`, true); return; }
  }
  if (W.phase === 4) cordonTick(live);
  if (W.phase >= 2 && W.phase <= 4 && swat < 3 && Math.random() < 0.04) { const h = hottest(); sendUnit('swat', h.x, h.z, R(5, 20)); radio('DISP', `SWAT unit en route to ${locName(h.x, h.z)}.`, true); }
  if (W.phase >= 2 && heavy < (W.stats.copsDown >= 3 ? 2 : 0) && Math.random() < 0.05) { const h = hottest(); sendUnit('heavy', h.x, h.z, R(5, 20)); radio('CMD', 'Heavy SWAT rolling. Armored vehicles cleared to ram.', true); }
}

function spreadTo(i, u) {
  // spot near the anchor that is not inside a building
  for (let t = 0; t < 6; t++) {
    const x = u.ax + R(-6, 6), z = u.az + R(-6, 6);
    if (!insideBuilding(x, z, 0.8)) { A.gx[i] = x; A.gz[i] = z; return; }
  }
  A.gx[i] = u.ax; A.gz[i] = u.az;
}
function setAnchor(u, x, z) {
  if (insideBuilding(x, z, 1.5)) { const p = nearestPed(x, z); if (p >= 0) { x = C.ped[p].x; z = C.ped[p].z; } }
  u.ax = x; u.az = z;
  const node = nearestPed(x, z);
  if (node !== u.fieldNode) { u.fieldNode = node; u.field = pedField([node]); }
}
function unitThink(u, step) {
  if (u.dead) return;
  if (u.state === 'deployed' && u.fieldNode === undefined) setAnchor(u, u.ax, u.az);
  u.members = u.members.filter((i) => A.st[i] === ST.ALIVE && A.unit[i] === u.id);
  if (W.standDown && (u.state === 'deployed' || u.state === 'home')) {
    if (u.state === 'deployed') {
      u.state = 'home'; u.sdT = W.t;
      const v = u.veh.find((q) => !q.wreck && q.state !== 'gone' && q.state !== 'air');
      if (v) setAnchor(u, v.x, v.z);
      for (const i of u.members) spreadTo(i, u);
    }
    for (const i of u.members) if ((A.x[i] - u.ax) ** 2 + (A.z[i] - u.az) ** 2 < 100 || W.t - u.sdT > 75 + (i % 7) * 4) leave(i, 'STOOD DOWN');
    if (u.members.every((i) => A.st[i] !== ST.ALIVE || A.unit[i] !== u.id)) { u.state = 'gone'; u.dead = true; for (const v of u.veh) driveOff(v); }
    return;
  }
  if (u.state === 'deployed' && u.members.length === 0) {
    u.dead = true;
    for (const v of u.veh) { v.lights = false; }
    if (u.type !== 'guard' || !u.fixed) radio('DISP', `${u.call}, ${u.call}, respond... We've lost contact with ${u.call}.`, true);
    else radio('CMD', `Checkpoint ${u.name === 'stadium' ? 'at the stadium' : 'at the river'} has gone silent.`, true);
    return;
  }
  if (u.state !== 'deployed') return;
  // heavy SWAT rams into crowds of infected
  if (u.type === 'heavy') for (const v of u.veh) {
    if (v.state !== 'stop' || !v.ram || v.wreck) continue;
    let tx = 0, tz = 0, n = 0;
    for (const i of zlist) { const d = (A.x[i] - v.x) ** 2 + (A.z[i] - v.z) ** 2; if (d < 60 * 60 && d > 25) { tx += A.x[i]; tz += A.z[i]; n++; } }
    if (n >= 4 && Math.random() < 0.3) {
      tx /= n; tz /= n;
      v.state = 'loose'; v.lyaw = Math.atan2(tx - v.x, tz - v.z); v.lsp = 11; v.tm = 3.5; v.yaw = v.lyaw;
      v.onArrive = (vv) => { vv.state = 'stop'; };
    }
  }
  // never hold a position next to a burning building
  if (!u.fixed) {
    const fb = nearFire(u.ax, u.az);
    if (fb) {
      const cx = (fb.x0 + fb.x1) / 2, cz = (fb.z0 + fb.z1) / 2, dx = u.ax - cx, dz = u.az - cz, d = Math.hypot(dx, dz) || 1;
      const nx = u.ax + (dx / d) * 30, nz = u.az + (dz / d) * 30;
      planForm(u, nx, nz, u.form ? u.form.fx : dx / d, u.form ? u.form.fz : dz / d);
      return;
    }
  }
  tactics(u, step);
}

// ---------------- military cordon: split up and hold the streets around the outbreak ----------------
function cordonTick(live) {
  if (W.t < (W.nextCordon || 0)) return;
  W.nextCordon = W.t + 45;
  // outbreak centre and extent (street infected only)
  let sx = 0, sz = 0, n = 0;
  for (const i of zlist) { if (W.sealed && A.x[i] > RP(RIVER + 1)) continue; sx += A.x[i]; sz += A.z[i]; n++; }
  if (n < 5) return;
  sx /= n; sz /= n;
  const ds = []; for (const i of zlist) ds.push(Math.hypot(A.x[i] - sx, A.z[i] - sz)); ds.sort((a, b) => a - b);
  const R0 = clamp(ds[Math.floor(ds.length * 0.8)] || 100, 70, 520);
  // candidate posts: intersections just outside the ring, holding the street that leads inward
  const sectors = new Array(8).fill(null);
  for (const nd of C.nodes) {
    if (nd.exit) continue;
    const d = Math.hypot(nd.x - sx, nd.z - sz);
    if (d < R0 + 20 || d > R0 + 140) continue;
    if (W.sealed && nd.x < RP(RIVER + 1)) continue;
    for (const eid of nd.edges) {
      const e = C.edges[eid]; if (!e.on || e.bridge >= 0) continue;
      const o = C.nodes[e.a === nd.id ? e.b : e.a];
      if (Math.hypot(o.x - sx, o.z - sz) > d - 20) continue;
      const fx = (o.x - nd.x) / e.len, fz = (o.z - nd.z) / e.len, box = edgeBox(nd, e.axis);
      const px = nd.x + fx * (box + 9), pz = nd.z + fz * (box + 9);
      const ang = Math.atan2(px - sx, pz - sz), sec = ((Math.floor((ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8;
      const score = Math.abs(d - (R0 + 55));
      if (!sectors[sec] || score < sectors[sec].score) sectors[sec] = { x: px, z: pz, fx, fz, score };
    }
  }
  const guards = live.filter((u) => u.type === 'guard' && !u.fixed);
  const posts = sectors.filter(Boolean);
  // move existing units to the nearest open post, send new ones for the rest
  const taken = new Set();
  for (const u of guards) {
    let bi = -1, bd2 = 1e18;
    posts.forEach((p, k) => { if (taken.has(k)) return; const d = (p.x - u.ax) ** 2 + (p.z - u.az) ** 2; if (d < bd2) { bd2 = d; bi = k; } });
    if (bi < 0) continue;
    taken.add(bi);
    const p = posts[bi];
    if (!u.post || Math.hypot(u.post.x - p.x, u.post.z - p.z) > 30) { u.post = p; if (u.state === 'deployed') planForm(u, p.x, p.z, p.fx, p.fz); }
  }
  let sent = 0;
  posts.forEach((p, k) => {
    if (taken.has(k) || guards.length + sent >= 8) return;
    const u = sendUnit('guard', p.x, p.z, R(3, 12) + sent * 4, { post: p }); u.post = p; sent++;
  });
  if (sent) radio('CMD', `Guard units, establish a cordon: ${posts.length} posts around ${locName(sx, sz)}. Hold your streets.`, true);
}

// ---------------- tactics: formations across streets ----------------
// nearest street to a point: the edge, its axis and the point projected onto its centre line
function streetAt(x, z) {
  let best = null, bd = 1e18;
  for (const e of C.edges) {
    if (!e.on) continue;
    const a = C.nodes[e.a];
    const t = clamp((x - a.x) * e.dx + (z - a.z) * e.dz, 0, e.len);
    const px = a.x + e.dx * t, pz = a.z + e.dz * t, d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) { bd = d; best = { e, px, pz, t, d: Math.sqrt(d) }; }
  }
  // never in the middle of a junction: slide into the street itself
  if (best) {
    const e = best.e, a = C.nodes[e.a], b = C.nodes[e.b];
    const lo = edgeBox(a, e.axis) + 4, hi = e.len - edgeBox(b, e.axis) - 4;
    if (hi > lo) { const t = clamp(best.t, lo, hi); best.px = a.x + e.dx * t; best.pz = a.z + e.dz * t; }
  }
  return best;
}
// lay a unit out as a line across the street facing (fx, fz); shields in front, guns behind them
// move a posted unit to a new spot (engineer crews walking the wall line)
export function repostUnit(u, p) { u.post = p; u.ax = p.x; u.az = p.z; if (u.state === 'deployed') planForm(u, p.x, p.z, p.fx, p.fz); }
export function planForm(u, x, z, fx, fz) {
  const s = streetAt(x, z);
  let cx = x, cz = z, HW = 7;
  if (s && s.d < s.e.hw + SIDEWALK + 3) {
    const e = s.e, dot = fx * e.dx + fz * e.dz, sg = dot >= 0 ? 1 : -1;
    fx = e.dx * sg; fz = e.dz * sg; cx = s.px; cz = s.pz;
    HW = e.hw + SIDEWALK - 0.9;
  } else { const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; }
  const rx = fz, rz = -fx;
  const prev = u.form;
  // a big move abandons barrier work in progress (carried ones get dropped where they are)
  const moved = prev && Math.hypot(prev.x - cx, prev.z - cz) >= 3;
  u.form = { x: cx, z: cz, fx, fz, rx, rz, W: HW, t: W.t, bars: prev && Math.hypot(prev.x - cx, prev.z - cz) < 3 ? prev.bars : null };
  setAnchor(u, cx, cz);
  const mem = u.members.filter((i) => A.task[i] < 0);
  const front = mem.filter((i) => A.shield[i]), rest = mem.filter((i) => !A.shield[i]);
  // small teams in one row; big ones in two staggered rows
  const n = mem.length;
  const rows = n > 7 ? 2 : 1;
  const row0 = front.concat(rest.slice(0, Math.max(0, Math.ceil(n / rows) - front.length)));
  const row1 = rest.slice(row0.length - front.length);
  const lay = (list, back, stagger) => {
    const m = list.length; if (!m) return;
    const span = Math.min(HW * 2, Math.max(2.2, (m - 1) * 2.6));
    // shields in the middle of the line
    const order = list.slice().sort((a, b) => (A.shield[b] - A.shield[a]));
    const pos = []; for (let k = 0; k < m; k++) pos.push(m === 1 ? 0 : -span / 2 + (span * k) / (m - 1) + stagger);
    pos.sort((a, b) => Math.abs(a) - Math.abs(b));
    order.forEach((i, k) => { A.gx[i] = cx + rx * pos[k] - fx * back; A.gz[i] = cz + rz * pos[k] - fz * back; });
  };
  lay(row0, 0, 0); lay(row1, 1.8, 1.2);
  for (const i of mem) { A.gx[i] = clamp(A.gx[i], 2.5, MAP - 2.5); A.gz[i] = clamp(A.gz[i], 2.5, MAP - 2.5); if (insideBuilding(A.gx[i], A.gz[i], 0.5)) { A.gx[i] = cx + R(-2.5, 2.5); A.gz[i] = cz + R(-2.5, 2.5); } } // nobody's place is off the map or in a wall
  if (moved) {
    const pend = BARS.filter((b) => b.owner === u.id && (b.state === 'planned' || b.state === 'carried') && A.task[b.carrier] === b.id);
    if (pend.length) {
      const span = HW * 2 + 0.6, yaw = Math.atan2(rx, rz), L0 = pend[0].len;
      pend.forEach((b, k) => { const off = pend.length === 1 ? 0 : -span / 2 + L0 / 2 + ((span - L0) * k) / (pend.length - 1); b.sx = cx + rx * off + fx * 3.4; b.sz = cz + rz * off + fz * 3.4; setYaw(b, yaw); b.t0 = W.t; });
      u.form.bars = pend;
    }
  }
}
// score a spot for a line: the threat should be coming straight down this street at a good standoff,
// the street should be narrow enough to close, and no infected should already be on our side
function scoreSpot(px, pz, fx, fz, hw, tx, tz, want, cx, cz) {
  const vx = tx - px, vz = tz - pz, along = vx * fx + vz * fz, lat = Math.abs(vx * fz - vz * fx);
  if (along < want * 0.45) return 1e9;
  let behind = 0;
  zgrid.query(px, pz, 26, (j) => { if (A.st[j] !== ST.ZOMBIE) return; const dx = A.x[j] - px, dz = A.z[j] - pz; if (dx * dx + dz * dz < 676 && dx * fx + dz * fz < -1.5) behind++; });
  return Math.abs(Math.hypot(vx, vz) - want) + lat * 1.3 + hw * 0.9 + Math.hypot(px - cx, pz - cz) * 0.3 + behind * 25;
}
function chooseSpot(u, tx, tz, want, org = null) {
  const cx = u.form ? u.form.x : u.ax, cz = u.form ? u.form.z : u.az;
  const ox = org ? org[0] : u.post ? u.post.x : cx, oz = org ? org[1] : u.post ? u.post.z : cz, reach = u.post ? 45 : 110;
  let best = null;
  for (const e of C.edges) {
    if (!e.on || e.bridge >= 0) continue;
    const a = C.nodes[e.a], b = C.nodes[e.b];
    // quick reject: segment far from the area we may use
    const t0 = clamp((ox - a.x) * e.dx + (oz - a.z) * e.dz, 0, e.len);
    if (Math.hypot(a.x + e.dx * t0 - ox, a.z + e.dz * t0 - oz) > reach) continue;
    const lo = edgeBox(a, e.axis) + 5, hi = e.len - edgeBox(b, e.axis) - 5;
    for (let t = lo; t <= hi; t += 7) {
      const px = a.x + e.dx * t, pz = a.z + e.dz * t;
      if (Math.hypot(px - ox, pz - oz) > reach) continue;
      const sg = (tx - px) * e.dx + (tz - pz) * e.dz >= 0 ? 1 : -1, fx = e.dx * sg, fz = e.dz * sg;
      let sc = scoreSpot(px, pz, fx, fz, e.hw, tx, tz, want, cx, cz);
      // don't stack two units on the same spot: spread out to cover other streets
      for (const o of UNITS) if (o !== u && o.form && !o.dead && o.state === 'deployed' && Math.hypot(o.form.x - px, o.form.z - pz) < 24) sc += 45;
      if (!best || sc < best.sc) best = { x: px, z: pz, fx, fz, sc };
    }
  }
  return best;
}
const STOCK = { patrol: 2, swat: 4, heavy: 5, guard: 8 };
function tactics(u, step) {
  if (u.retreat) { u.retreat = false; u.post = null; planForm(u, u.ax, u.az, -1, 0); return; }
  // threat picture around the line
  const f = u.form;
  const cx = f ? f.x : u.ax, cz = f ? f.z : u.az;
  let best = -1, bd = 1e18, front = 0, close = 0, behind = 0;
  for (const i of zlist) {
    const dx = A.x[i] - cx, dz = A.z[i] - cz, d2 = dx * dx + dz * dz;
    if (d2 < bd) { bd = d2; best = i; }
    if (f && d2 < 40 * 40) { const along = dx * f.fx + dz * f.fz; if (along > 0) front++; else if (d2 < 15 * 15) behind++; if (along > -2 && along < 5 && Math.abs(dx * f.rx + dz * f.rz) < f.W + 2) close++; }
  }
  const dz = Math.sqrt(bd);
  if (best < 0) { if (!f) planForm(u, u.ax, u.az, 1, 0); return; }
  // far from the action (dropped off in the wrong place, or the infected moved): march toward it in formation
  let mcx = 0, mcz = 0; for (const i of u.members) { mcx += A.x[i]; mcz += A.z[i]; } if (u.members.length) { mcx /= u.members.length; mcz /= u.members.length; } else { mcx = cx; mcz = cz; }
  const arrived = !f || Math.hypot(mcx - cx, mcz - cz) < 25;
  const dm = Math.hypot(A.x[best] - mcx, A.z[best] - mcz);
  if (dm > 140 && !u.fixed && !u.post && arrived && W.t - (u.marchT || -99) > 8) {
    u.marchT = W.t;
    const k = Math.min(110, dm - 70) / dm, mx = mcx + (A.x[best] - mcx) * k, mz = mcz + (A.z[best] - mcz) * k;
    const sp = chooseSpot(u, A.x[best], A.z[best], 40, [mx, mz]);
    if (sp && sp.sc < 1e8) planForm(u, sp.x, sp.z, sp.fx, sp.fz);
    else { const s2 = streetAt(mx, mz); planForm(u, s2 ? s2.px : mx, s2 ? s2.pz : mz, A.x[best] - mx, A.z[best] - mz); }
    if (Math.random() < 0.3) radio('UNIT', `${u.call}: Moving up on foot toward ${locName(A.x[best], A.z[best])}.`, true);
    return;
  }
  if (dm > 140 && !u.fixed && !u.post) return;
  if (W.sealed && !u.fixed && A.x[best] < RP(RIVER + 1) && u.ax > RP(RIVER + 1)) return;
  let tx = A.x[best] - cx, tz = A.z[best] - cz; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
  const lethal0 = CFG.roe === 'lethal' ? true : CFG.roe === 'hold' ? false : W.lethal;
  if (!f && u.cover && !u.cover.wreck && u.cover.state !== 'gone' && Math.hypot(u.cover.x - u.ax, u.cover.z - u.az) < 120) {
    // line up behind the truck, facing past it at the threat
    const c = u.cover; let fx = A.x[best] - c.x, fz = A.z[best] - c.z; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    planForm(u, c.x - fx * 2.8, c.z - fz * 2.8, fx, fz); u.evalT = W.t + 20; u.coverT = W.t;
    say(u.members[0], pick(['Behind the truck!', 'Use the vehicle! Get behind it!', 'Stack up on the truck!']), 1.6);
    return;
  }
  if (!f) {
    const sp = u.post ? null : chooseSpot(u, A.x[best], A.z[best], lethal0 ? 34 : 10);
    if (sp && sp.sc < 1e8) planForm(u, sp.x, sp.z, sp.fx, sp.fz);
    else planForm(u, u.post ? u.post.x : u.ax, u.post ? u.post.z : u.az, u.post ? u.post.fx : tx, u.post ? u.post.fz : tz);
    u.evalT = W.t; return;
  }
  const lethal = CFG.roe === 'lethal' ? true : CFG.roe === 'hold' ? false : W.lethal;
  const n = u.members.length;
  // turn to face a threat coming from behind
  if (tx * f.fx + tz * f.fz < -0.3 && dz < 40 && behind >= Math.max(3, front * 2) && W.t - (u.turnT || -99) > 20) { u.turnT = W.t; planForm(u, cx, cz, tx, tz); if (Math.random() < 0.3) radio('UNIT', `${u.call}: They're behind us! Turning the line!`, true); return; }
  // pressed too hard: fall back as a group
  if (close >= Math.max(3, Math.ceil(n * 0.6)) && W.t - (u.fallT || -99) > 9 && lethal) {
    u.fallT = W.t; u.falls = (u.falls || 0) + 1;
    const back = 16;
    planForm(u, cx - f.fx * back, cz - f.fz * back, f.fx, f.fz);
    if (u.cover && !u.cover.wreck && u.cover.state !== 'gone') { const c = u.cover; c.revTo = { x: c.x - f.fx * back, z: c.z - f.fz * back }; sfx('engStart', c.x, c.z, 0.6); }
    for (const i of u.members) if (A.task[i] >= 0) dropTask(i);
    say(u.members[0], pick(['Fall back! Fall back!', 'Back up, reform the line!', 'Move back, move back!']), 1.6);
    if (Math.random() < 0.5) radio('UNIT', `${u.call}: Line's breaking at ${locName(cx, cz)}, falling back!`, true);
    return;
  }
  // riot control: while they still think these are rioters, the shield line pushes forward a step at a time,
  // beating on the shields, until it's right on top of them
  if (!lethal && !u.fixed && !u.post && dz > 5 && dz < 35 && close === 0 && behind === 0 && n >= 3 && W.t - (u.stepT || 0) > 3.2 && !busy(u)) {
    u.stepT = W.t;
    planForm(u, f.x + f.fx * 2.4, f.z + f.fz * 2.4, f.fx, f.fz);
    for (const i of u.members) if (A.shield[i] && Math.random() < 0.7) { sfx('clang', A.x[i], A.z[i], 0.45); A.bashT[i] = 0.3; }
    if (Math.random() < 0.5) say(u.members[0], pick(['Step!', 'Line, forward!', 'Move back! Move back!', 'Push! Push!', 'Hold the line... step!']), 1.2);
    addNoise(cx, cz, 50, 1.2, 1);
    return;
  }
  // every few seconds: is there a clearly better spot to hold? (advance, shift streets, re-aim)
  if (!u.fixed && W.t - (u.evalT || 0) > 6 && !busy(u) && W.t - (u.fallT || -99) > 15) {
    u.evalT = W.t;
    const want = lethal ? 34 : 8;
    const cur = scoreSpot(f.x, f.z, f.fx, f.fz, f.W - SIDEWALK + 0.9, A.x[best], A.z[best], want, f.x, f.z);
    const sp = chooseSpot(u, A.x[best], A.z[best], want);
    if (sp && sp.sc + 14 < cur) { planForm(u, sp.x, sp.z, sp.fx, sp.fz); return; }
  }
  // set up barriers in front of the line while there is time
  if (u.stock === undefined) u.stock = STOCK[u.type] || 0;
  if (u.stock > 0 && !f.bars && dz > 20 && (lethal || u.type === 'guard') && n >= 2) planBarriers(u);
}
// observer tool: drop a line of barriers across the street at a point
export function barrierLineAt(type, x, z) {
  let best = -1, bd = 1e18;
  for (const i of zlist) { const d = (A.x[i] - x) ** 2 + (A.z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
  const s = streetAt(x, z); if (!s || s.d > s.e.hw + SIDEWALK + 6) return false;
  const e = s.e; let fx = e.dx, fz = e.dz;
  if (best >= 0 && (A.x[best] - s.px) * fx + (A.z[best] - s.pz) * fz < 0) { fx = -fx; fz = -fz; }
  const rx = fz, rz = -fx, T = BTYPE[type], span = (e.hw + SIDEWALK) * 2 - 0.4;
  const cnt = Math.ceil(span / (T.len - 0.05));
  // project the click onto the street (keep the clicked position along it)
  const t = clamp((x - C.nodes[e.a].x) * e.dx + (z - C.nodes[e.a].z) * e.dz, 0, e.len);
  const cx = C.nodes[e.a].x + e.dx * t, cz = C.nodes[e.a].z + e.dz * t;
  for (let k = 0; k < cnt; k++) {
    const off = -span / 2 + T.len / 2 + ((span - T.len) * k) / Math.max(1, cnt - 1);
    addBarrier(type, cx + rx * off, cz + rz * off, Math.atan2(rx, rz), 'up', -1);
  }
  sfx('clang', cx, cz, 0.6);
  return true;
}
function busy(u) { return u.members.some((i) => A.task[i] >= 0); }
function planBarriers(u) {
  const f = u.form, type = u.type === 'guard' ? 'fence' : 'saw';
  const T = BTYPE[type], span = f.W * 2 + 0.6;
  const cnt = Math.min(u.stock, Math.ceil(span / (T.len - 0.1)));
  f.bars = [];
  const yaw = Math.atan2(f.rx, f.rz), lead = 3.4;
  const carriers = u.members.filter((i) => !A.shield[i] && A.task[i] < 0 && A.downT[i] <= 0);
  if (!carriers.length) return;
  for (let k = 0; k < cnt; k++) {
    const off = cnt === 1 ? 0 : -span / 2 + T.len / 2 + ((span - T.len) * k) / (cnt - 1);
    const b = addBarrier(type, f.x + f.rx * off + f.fx * lead, f.z + f.rz * off + f.fz * lead, yaw, 'planned', u.id);
    b.sx = b.x; b.sz = b.z;
    f.bars.push(b);
    const c = carriers[k % carriers.length];
    if (A.task[c] < 0) { A.task[c] = b.id; b.carrier = c; b.phase = 'fetch'; }
    else { b.queue = c; }
  }
  u.stock -= cnt;
  if (Math.random() < 0.6) radio('UNIT', `${u.call}: Setting up barricades at ${locName(f.x, f.z)}.`, true);
}
function dropTask(i) {
  const b = BARS.find((q) => q.id === A.task[i]);
  A.task[i] = -1; A.placeT[i] = 0;
  if (!b) return;
  if (b.state === 'carried') { b.x = A.x[i] + Math.sin(A.h[i]) * 0.6; b.z = A.z[i] + Math.cos(A.h[i]) * 0.6; b.state = 'down'; b.tilt = 1; markDirty(); }
  else if (b.state === 'planned') b.state = 'gone';
}
// carrying a barrier from the vehicle to its spot, then setting it down
export function updateTask(i, dt) {
  const b = BARS.find((q) => q.id === A.task[i]);
  if (!b || b.state === 'gone' || ((b.state === 'up' || b.state === 'down') && !(A.placeT[i] > 0))) { A.task[i] = -1; A.placeT[i] = 0; return false; }
  const u = unitOf(i);
  if (A.placeT[i] > 0) {
    A.placeT[i] -= dt; A.vx[i] = A.vz[i] = 0;
    if (A.placeT[i] <= 0.35 && b.state !== 'up') {
      b.x = b.sx; b.z = b.sz; b.state = 'up'; b.tilt = 0; markDirty(); sfx(b.type === 'saw' ? 'woodHit' : 'chain', b.x, b.z, 0.6);
    }
    if (A.placeT[i] <= 0) {
      A.task[i] = -1;
      // next barrier queued for this carrier
      const nxt = BARS.find((q) => q.queue === i && q.state === 'planned');
      if (nxt) { nxt.queue = undefined; nxt.carrier = i; nxt.phase = 'fetch'; A.task[i] = nxt.id; }
    }
    return true;
  }
  if (!b.t0) b.t0 = W.t;
  if (W.t - b.t0 > 40) { dropTask(i); return false; }
  if (b.state === 'planned' && b.phase === 'fetch') {
    const v = u && u.veh.find((q) => !q.wreck && q.state !== 'gone' && (q.x - A.x[i]) ** 2 + (q.z - A.z[i]) ** 2 < 70 * 70);
    if (!v) { b.state = 'carried'; b.phase = 'carry'; return true; }
    const rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    const px = v.x - Math.sin(v.yaw) * (v.L / 2 + 0.8), pz = v.z - Math.cos(v.yaw) * (v.L / 2 + 0.8);
    const d = Math.hypot(px - A.x[i], pz - A.z[i]);
    if (d < 1.6) { b.state = 'carried'; b.phase = 'carry'; sfx('door', px, pz, 0.4); }
    else steerTo(i, px, pz, A.spd[i] * 1.15, dt);
    return true;
  }
  if (b.state === 'carried') {
    const sx = b.sx - b.nx * 0, sz = b.sz;
    // stand on our side of the spot
    const f = u && u.form; const bx = f ? sx - f.fx * 0.9 : sx, bz = f ? sz - f.fz * 0.9 : sz;
    const d = Math.hypot(bx - A.x[i], bz - A.z[i]);
    b.x = A.x[i] + Math.sin(A.h[i]) * 0.55; b.z = A.z[i] + Math.cos(A.h[i]) * 0.55;
    if (d < 0.7) { A.placeT[i] = 1.1; A.h[i] = f ? Math.atan2(f.fx, f.fz) : A.h[i]; }
    else steerTo(i, bx, bz, A.spd[i] * 0.85, dt);
    return true;
  }
  return false;
}

function tankFire(v, dt) {
  v.gun -= dt;
  if (v.gun > 0) return;
  v.gun = R(3.5, 6);
  let best = null, bn = 0;
  // pick the biggest cluster within range
  for (let t = 0; t < 12 && zlist.length; t++) {
    const i = zlist[(Math.random() * zlist.length) | 0];
    const d = Math.hypot(A.x[i] - v.x, A.z[i] - v.z); if (d > 220 || d < 25) continue;
    let n = 0, friends = 0; grid.query(A.x[i], A.z[i], 16, (j) => { const d2 = (A.x[j] - A.x[i]) ** 2 + (A.z[j] - A.z[i]) ** 2; if (A.st[j] === ST.ZOMBIE && d2 < 100) n++; else if (A.st[j] === ST.ALIVE && A.role[j] !== RO.CIV) friends++; });
    if (friends === 0 && n > bn) { bn = n; best = i; }
  }
  if (best === null || bn < 3) return;
  v.yaw = Math.atan2(A.x[best] - v.x, A.z[best] - v.z);
  fx_tracer(v.x + Math.sin(v.yaw) * 6, v.z + Math.cos(v.yaw) * 6, A.x[best], A.z[best], 1, 0.6, 0.2);
  pending.push({ x: A.x[best], z: A.z[best], p: 12, t: 0.15, cause: 'tank' });
  sfx('boomM', v.x, v.z, 0.9);
  addNoise(v.x, v.z, 300, 2, 1);
}

function patientZero() {
  W.p0 = true;
  const plan = W.p0plan;
  if (plan && plan.b && !plan.b.collapsed) { // the person we met at the start
    const b = plan.b; if (b.sc) { const c = findIn(b, plan.pid); if (c) c.bite = plan.left; else b.pend.push({ pid: plan.pid, t: plan.left }); } else b.pend.push({ pid: plan.pid, t: plan.left }); plan.end = W.t + plan.left; W.p0pos = { x: b.door.x, z: b.door.z };
    W.timeline.push({ clock: W.clock, text: `${plan.me.name}, ${plan.me.age}, falls ill near ${locName(b.door.x, b.door.z)}` }); addEvent(b.door.x, b.door.z, 5); return;
  }
  if (Math.random() < 0.6) {
    // index case at home: an apartment block downtown goes dark first
    const cands = C.buildings.filter((b) => b.draw && !b.channel && !b.shelter && b.occ >= 25 && b.occ <= 90 && b.door.x > RP(2) && b.door.x < RP(9) && b.door.z > RP(2) && b.door.z < RP(9));
    if (cands.length) {
      const b = pick(cands);
      ensure(b); if (b.sc && b.sc.civ.length) b.sc.civ[0].bite = R(2, 6); else b.pend.push({ pid: -1, t: R(2, 6) });
      W.p0pos = { x: b.door.x, z: b.door.z };
      addEvent(b.door.x, b.door.z, 5);
      return;
    }
  }
  // a civilian in the core who is out on the street
  let i = -1;
  for (let k = 0; k < 400; k++) {
    const j = (Math.random() * A.n) | 0;
    if (A.st[j] === ST.ALIVE && A.role[j] === RO.CIV && A.x[j] > RP(3) && A.x[j] < RP(8) && A.z[j] > RP(2) && A.z[j] < RP(8)) { i = j; break; }
  }
  if (i < 0) return;
  A.bite[i] = 0.5; A.hid[i] = 1;
  W.p0pos = { x: A.x[i], z: A.z[i] };
  addEvent(A.x[i], A.z[i], 5);
}

export function infectAt(x, z, immediate = true) {
  let best = -1, bd = 25 * 25;
  grid.query(x, z, 25, (j) => { if (A.st[j] !== ST.ALIVE) return; const d = (A.x[j] - x) ** 2 + (A.z[j] - z) ** 2; if (d < bd) { bd = d; best = j; } });
  if (best < 0) return false;
  W.p0 = true;
  if (immediate) { spawnZombie(0, 0, best); if (W.outbreakT < 0) { W.outbreakT = W.t; W.outbreakClock = W.clock; } }
  else { A.bite[best] = 0.5; }
  addEvent(A.x[best], A.z[best], 4);
  return true;
}
export function hordeAt(x, z, n = 12) {
  for (let k = 0; k < n; k++) spawnZombie(x + R(-6, 6), z + R(-6, 6));
  W.p0 = true; if (W.outbreakT < 0) { W.outbreakT = W.t; W.outbreakClock = W.clock; }
}
export function gasAt(x, z) {
  let best = null, bd = 50 * 50;
  for (const b of C.buildings) { if (!b.draw || b.collapsed) continue; const d = (b.door.x - x) ** 2 + (b.door.z - z) ** 2; if (d < bd) { bd = d; best = b; } }
  if (best) { best.leak = 5; radio('DISP', `Gas leak reported at ${locName(best.door.x, best.door.z)}.`); return true; }
  return false;
}
export function skipTo(p) {
  if (W.outbreakT < 0) { const h = { x: RP(5) + 40, z: RP(5) + 40 }; hordeAt(h.x, h.z, 8); W.firstCall = h; }
  if (p >= 3 && !W.skipped) { // the city as it would be by then: a good many streets already have it
    W.skipped = true; const at = W.firstCall || { x: RP(5), z: RP(5) }, L = C.nodes.filter((n) => !n.exit && n.x < RP(RIVER)).map((n) => [Math.hypot(n.x - at.x, n.z - at.z) * R(0.75, 1.25), n]).sort((a, b) => a[0] - b[0]).slice(0, p === 3 ? 6 : p === 4 ? 13 : 22); measureSpread();
    if (W.spread < L.length) for (const [, n] of L) hordeAt(n.x, n.z, p === 3 ? 9 : p === 4 ? 16 : 26);
  }
  setPhase(p, 'skipped by observer');
}

function endGame(title, sub) {
  W.ended = { title, sub, clock: W.clock };
  W.timeline.push({ clock: W.clock, text: title });
  radio('CMD', sub);
  W.banner = { text: title, sub, t: 6 };
  if (title === 'OUTBREAK CONTAINED') {
    W.standDown = true; W.lethal = false;
    W.news = 'ALL CLEAR: Officials say the outbreak in San Aurelio is contained. Cleanup and investigations begin.';
    radio('CMD', 'All units, code 4. Stand down, clear the scene and return to service.');
  }
}
