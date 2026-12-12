// Quarantine wall: once the Guard takes over, engineers ring the infected zone with concrete T-walls
// across every street, leaving a few guarded gates where civilians are screened on the way out.
// Hordes pile up against the wall and can push sections over. When the military abandons the
// west side, the gates are closed with people still behind them.
import { W } from './state.js';
import { pressAt } from './unrest.js';
import { C, RIVER, N, SIDEWALK, RP, node, locName, cellOf } from './city.js';
import { A, ST, RO, zlist, grid, recomputeFields, release, leave } from './sim.js';
import { radio, sendUnit, repostUnit, setPhase, UNITS } from './response.js';
import { addBarrier, BARS, markDirty } from './barriers.js';
import { fx_dust } from './render.js';
import { sfx } from './audio.js';
import { R, RI, clamp, pick } from './util.js';

const Q = () => W.q;
export function resetQuarantine() {
  W.q = { stage: 'none', startT: 0, queue: [], walls: [], gates: [], sites: [], crews: [], checkT: 0, downCount: 0, breached: new Set(), closed: false, lost: 0, budget: 3, pedT: 0, built: 0 };
  C.pedBlock = null;
}

// does segment p0-p1 cross segment q0-q1
function cross(ax, az, bx, bz, cx, cz, dx, dz) {
  const d = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / d;
  const u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

// which sidewalk links the standing wall cuts (pedestrian routing goes around them, through the gates)
function rebuildPedBlock() {
  const q = Q(), blk = new Set();
  const up = q.walls.filter((b) => b.state === 'up');
  if (up.length) for (const [a, b] of C.pedEdges) {
    const P = C.ped[a], Pb = C.ped[b];
    const mx = (P.x + Pb.x) / 2, mz = (P.z + Pb.z) / 2, rr = Math.hypot(P.x - Pb.x, P.z - Pb.z) / 2 + 3;
    for (const w of up) {
      if ((w.x - mx) ** 2 + (w.z - mz) ** 2 > rr * rr) continue;
      const hl = w.len / 2;
      if (cross(P.x, P.z, Pb.x, Pb.z, w.x - w.ux * hl, w.z - w.uz * hl, w.x + w.ux * hl, w.z + w.uz * hl)) { blk.add(a < b ? a * 65536 + b : b * 65536 + a); break; }
    }
  }
  C.pedBlock = blk.size ? blk : null;
  recomputeFields();
}


const CREWS = 6, SEG_T = 0.9, DEADLINE = 420;

function plan() {
  const q = Q();
  // the zone: every block with infected in it (street or indoors), plus a block of margin
  let a0 = 99, a1 = -99, b0 = 99, b1 = -99, n = 0;
  const add = (x, z) => { const a = cellOf(x), b = cellOf(z); if (a < 0 || a >= RIVER) return; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); n++; };
  for (const i of zlist) if (A.st[i] === ST.ZOMBIE) add(A.x[i], A.z[i]);
  for (const b of C.buildings) if (b.inf > 0 && b.door) add(b.door.x, b.door.z);
  if (!n) return false;
  const i0 = clamp(a0 - 1, 0, RIVER - 2), i1 = clamp(a1 + 2, i0 + 2, RIVER - 1);
  const j0 = clamp(b0 - 1, 0, N - 1), j1 = clamp(b1 + 2, j0 + 2, N - 1);
  q.box = { i0, i1, j0, j1 };
  const inside = (nd) => !nd.exit && nd.i >= i0 && nd.i <= i1 && nd.j >= j0 && nd.j <= j1;
  const bnd = [];
  for (const e of C.edges) {
    if (!e.on || e.bridge >= 0) continue;
    const A0 = C.nodes[e.a], B0 = C.nodes[e.b];
    const ia = inside(A0), ib = inside(B0);
    if (ia === ib) continue;
    const In = ia ? A0 : B0, Out = ia ? B0 : A0;
    const dx = (Out.x - In.x) / e.len, dz = (Out.z - In.z) / e.len;
    const d = Math.min(34, e.len * 0.4);
    bnd.push({ e, x: In.x + dx * d, z: In.z + dz * d, dx, dz, east: Out.i > i1 && !Out.exit, segs: [], gap: [], built: 0 });
  }
  if (!bnd.length) return false;
  let gc = bnd.filter((b) => b.east).sort((p, r) => p.z - r.z);
  if (!gc.length) gc = bnd.slice().sort((p, r) => r.x - p.x).slice(0, 3);
  const ng = Math.min(3, gc.length), gates = [];
  for (let k = 0; k < ng; k++) gates.push(gc[Math.floor(((k + 0.5) * gc.length) / ng)]);
  const cx = bnd.reduce((s, b) => s + b.x, 0) / bnd.length, cz = bnd.reduce((s, b) => s + b.z, 0) / bnd.length;
  bnd.sort((p, r) => Math.atan2(p.z - cz, p.x - cx) - Math.atan2(r.z - cz, r.x - cx));
  const len = 3.0;
  for (const b of bnd) {
    b.gate = gates.includes(b);
    const rx = b.dz, rz = -b.dx, span = (b.e.hw + SIDEWALK) * 2 - 0.2;
    const cnt = Math.ceil(span / (len - 0.08)), yaw = Math.atan2(rx, rz);
    for (let k = 0; k < cnt; k++) {
      const off = -span / 2 + len / 2 + ((span - len) * k) / Math.max(1, cnt - 1);
      const seg = { x: b.x + rx * off, z: b.z + rz * off, yaw, gate: b.gate, edge: b };
      if (b.gate && off > -1.2) b.gap.push(seg); else b.segs.push(seg);
    }
    // the crew stands just outside the line, facing in
    b.post = { x: b.x + b.dx * 12, z: b.z + b.dz * 12, fx: -b.dx, fz: -b.dz };
  }
  q.sites = bnd; q.gateSites = gates;
  // engineer crews: each takes an arc of the ring and works its way along it
  const per = Math.ceil(bnd.length / CREWS);
  for (let c = 0; c < CREWS && c * per < bnd.length; c++) {
    const arc = bnd.slice(c * per, (c + 1) * per);
    const crew = { arc, cur: 0, t: 2, u: null, lost: false, done: false, blockSaid: 0 };
    sendCrew(crew, R(0, 5) + c * 2);
    q.crews.push(crew);
  }
  for (const g of gates) {
    const gx = g.x + g.dx * 14, gz = g.z + g.dz * 14;
    const u = sendUnit('guard', gx, gz, R(10, 20), { fixed: true, name: 'gate', post: { x: gx, z: gz, fx: -g.dx, fz: -g.dz } });
    u.stock = 0;
    q.gates.push({ b: g, x: g.x, z: g.z, ox: gx, oz: gz, unit: u, name: locName(g.x, g.z), seen: 0, detained: 0 });
  }
  return true;
}

function sendCrew(crew, delay) {
  const site = crew.arc[crew.cur];
  const u = sendUnit('guard', site.post.x, site.post.z, delay, { fixed: true, name: 'engineers', post: site.post, nearEdge: true, ghost: true });
  u.stock = 0; u.eng = true; u.call = 'Engineers ' + u.call.replace(/^Guard\s*/, '');
  crew.u = u; crew.t = 3;
}

// a section swung in by the crane truck: hangs, then is lowered onto its footing
function lower(seg) {
  const w = addBarrier('wall', seg.x, seg.z, seg.yaw, 'lowering', -1);
  w.drop = 0; w.qgate = seg.gate; w.edge = seg.edge;
  Q().walls.push(w);
  sfx('chain', seg.x, seg.z, 0.5);
  return w;
}
function land(w) {
  w.state = 'up'; markDirty();
  // anyone under the slab is shoved clear: the infected into the zone, everyone else out of it
  const e = w.edge;
  grid.query(w.x, w.z, 2.6, (j) => {
    if (A.st[j] !== ST.ALIVE && A.st[j] !== ST.ZOMBIE) return;
    const across = (A.x[j] - w.x) * e.dx + (A.z[j] - w.z) * e.dz;
    if (Math.abs(across) > w.thick / 2 + 0.6) return;
    const sgn = A.st[j] === ST.ZOMBIE ? -1 : 1, push = sgn * (w.thick / 2 + 0.7) - across;
    A.x[j] += e.dx * push; A.z[j] += e.dz * push;
  });
  fx_dust(w.x, w.z, 0.9);
  sfx(Math.random() < 0.5 ? 'concrete' : 'concHit', w.x, w.z, 0.8);
  Q().built++;
}

function crewAlive(u) { return u.members.filter((i) => A.st[i] === ST.ALIVE && A.unit[i] === u.id); }

function fail(why) {
  const q = Q();
  if (q.stage === 'failed') return;
  q.stage = 'failed';
  for (const c of q.crews) if (c.u && !c.u.dead) { c.u.fixed = false; c.u.post = null; }
  radio('CMD', `Joint Command: the quarantine has failed. ${why} We cannot hold this line.`);
  W.news = 'CONTAINMENT FAILED: The quarantine wall did not hold. The military is pulling back.';
  W.banner = { text: 'CONTAINMENT FAILED', sub: why, t: 6 };
  W.timeline.push({ clock: W.clock, text: 'Quarantine wall failed' });
  if (W.phase < 5) setPhase(5, 'quarantine failed');
}

function updateCrews(dt) {
  const q = Q();
  for (const crew of q.crews) {
    if (crew.lost || crew.done) continue;
    const u = crew.u, site = crew.arc[crew.cur];
    if (u.dead) {
      q.lost++;
      radio('CMD', `${u.call} is down at ${locName(site.x, site.z)}. Wall section unfinished!`);
      if (q.lost <= q.budget) { radio('CMD', `Sending another engineer team to ${locName(site.x, site.z)}.`); sendCrew(crew, R(4, 10)); }
      else { crew.lost = true; continue; }
      continue;
    }
    if (u.state !== 'deployed') continue;
    const live = crewAlive(u);
    if (live.length < 2) continue;
    let mx = 0, mz = 0; for (const i of live) { mx += A.x[i]; mz += A.z[i]; } mx /= live.length; mz /= live.length;
    if (Math.hypot(mx - site.post.x, mz - site.post.z) > 24) {
      // still walking there; if they're hopelessly stuck, the truck picks them up and drops them off
      crew.walkT = (crew.walkT || 0) + dt;
      if (crew.walkT > 70) { crew.walkT = 0; for (const i of live) { A.x[i] = site.post.x + R(-4, 4); A.z[i] = site.post.z + R(-4, 4); A.vx[i] = A.vz[i] = 0; } }
      continue;
    }
    crew.walkT = 0;
    // finish any section still being lowered first
    crew.t -= dt;
    if (crew.t > 0) continue;
    const seg = site.segs[site.built];
    if (!seg) {
      // this street is closed off: on to the next one
      crew.cur++;
      if (crew.cur >= crew.arc.length) {
        crew.done = true; u.fixed = false; u.post = null;
        radio('UNIT', `${u.call}: our part of the wall is up.`, true);
      } else { repostUnit(u, crew.arc[crew.cur].post); crew.t = 2; if (Math.random() < 0.4) radio('UNIT', `${u.call}: ${locName(site.x, site.z)} is closed. Moving to ${locName(crew.arc[crew.cur].x, crew.arc[crew.cur].z)}.`, true); }
      continue;
    }
    // can't set a slab down on top of the infected
    let zb = 0; for (const i of zlist) { if ((A.x[i] - seg.x) ** 2 + (A.z[i] - seg.z) ** 2 < 9) { zb++; if (zb > 0) break; } }
    if (zb) { crew.t = 1; if (W.t - crew.blockSaid > 30) { crew.blockSaid = W.t; radio('UNIT', `${u.call}: they're right in the gap at ${locName(seg.x, seg.z)}, we can't set the section down!`, true); } continue; }
    lower(seg); site.built++; crew.t = SEG_T;
  }
}

export function updateQuarantine(dt) {
  if (!W.q) resetQuarantine();
  const q = Q();
  // sections hanging from the crane come down over a couple of seconds
  for (const w of q.walls) if (w.state === 'lowering') { w.drop = Math.min(1, w.drop + dt * 0.8); if (w.drop >= 1) land(w); }
  if (W.ended) return;
  if (q.stage === 'none') {
    if (W.phase === 4) {
      if (!q.startT) q.startT = W.t + 20;
      if (W.t > q.startT) {
        if (plan()) {
          q.stage = 'building'; q.buildStart = W.t;
          radio('CMD', `Engineer teams are moving in. Quarantine wall going up around the infected zone. Gates at ${q.gates.map((g) => g.name).join('; ')}.`);
          W.news = 'QUARANTINE: The military is walling off the infected zone. Residents inside must use the marked gates.';
        } else q.startT = W.t + 20;
      }
    }
    return;
  }
  if (q.stage === 'building') {
    updateCrews(dt);
    q.pedT -= dt; if (q.pedT <= 0) { q.pedT = 6; rebuildPedBlock(); }
    const left = q.sites.reduce((s, b) => s + b.segs.length - b.built, 0);
    const working = q.crews.some((c) => !c.lost && !c.done);
    if (!left && !q.walls.some((w) => w.state === 'lowering')) {
      q.stage = 'done'; rebuildPedBlock();
      radio('CMD', `Quarantine wall is complete. ${q.gates.length} gates open for screening. Anyone showing symptoms does not pass.`);
      W.news = 'The quarantine wall is complete. Families are queueing at the gates for screening.';
    } else if (!working && left) fail(`Every engineer team was lost with ${left} sections still missing.`);
    else if (W.t - q.buildStart > DEADLINE && left) fail(`The wall is still open in ${q.sites.filter((b) => b.built < b.segs.length).length} streets.`);
    else if (W.phase >= 5 && left) { fail(`The zone was lost before the wall was finished: ${left} sections never went up.`); radio('CMD', 'Engineers, stop work and fall back east. Leave the wall.'); rebuildPedBlock(); }
  }
  // gates: screen everyone coming through; the bitten are held back
  if (q.stage === 'done' || q.stage === 'building') for (const g of q.gates) {
    if (q.closed) break;
    grid.query(g.x, g.z, 9, (j) => {
      if (A.st[j] !== ST.ALIVE || A.role[j] !== RO.CIV || A.seen[j] === 8) return;
      A.seen[j] = 8; g.seen++;
      if (A.bite[j] > 0 && Math.random() < 0.7 && !(g.brokenT > W.t)) {
        pressAt(g.x, g.z, 0.07); g.detained++; W.stats.detained++; leave(j, 'DETAINED AT THE GATE');
        if (g.detained % 5 === 1) radio('UNIT', `Gate at ${g.name}: symptomatic civilian detained. Line is getting angry.`, true);
      }
    });
  }
  // walls pushed over: breaches; too many and the quarantine has failed
  q.checkT -= dt;
  if (q.checkT <= 0) {
    q.checkT = 1;
    // how many infected are loose outside the ring (a finished wall only matters if it is keeping them in)
    if (q.box) {
      const x0 = RP(q.box.i0) - 40, x1 = RP(q.box.i1) + 40, z0 = RP(q.box.j0) - 40, z1 = RP(q.box.j1) + 40;
      let n = 0; for (const i of zlist) if (A.st[i] === ST.ZOMBIE && (A.x[i] < x0 || A.x[i] > x1 || A.z[i] < z0 || A.z[i] > z1)) n++;
      q.zOut = n;
    }
    const down = q.walls.reduce((s, w) => s + (w.state === 'down' ? 1 : 0), 0);
    if (down !== q.downCount) {
      for (const w of q.walls) if (w.state === 'down' && !q.breached.has(w.edge)) {
        q.breached.add(w.edge);
        radio('CMD', `Breach in the quarantine wall at ${locName(w.x, w.z)}! They pushed a section over!`);
        if (q.breached.size === 1) W.news = 'BREAKING: The infected have broken through the quarantine wall.';
      }
      q.downCount = down; rebuildPedBlock();
      if (q.breached.size >= 4 && (q.stage === 'done' || q.stage === 'building')) fail(`The wall is breached in ${q.breached.size} places.`);
    }
  }
  // the west is abandoned: close the gates on whoever is still queueing
  if (W.sealed && !q.closed && q.stage === 'done') {
    q.closed = true;
    for (const g of q.gates) for (const s of g.b.gap) lower(s);
    for (const g of q.gates) g.b.e.blocked = true;
    radio('CMD', 'All gates: close the gates. Nobody else comes through. That is an order.');
    const g = q.gates[0];
    if (g) radio('UNIT', `Gate at ${g.name}: there are still people out there, sir... ...copy. Closing.`);
    W.news = 'The quarantine gates have been closed. Thousands remain inside the zone.';
  }
}
