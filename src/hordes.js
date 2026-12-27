// Hordes: big groups of infected that move as one, soak up stragglers as they pass,
// and drift toward whatever has been loudest lately (gunfire, sirens, blasts, people trapped inside).
import { W, CFG, addNoise, setNoiseHook } from './state.js';
import { C, MAP, pedField, nearestPed, locName } from './city.js';
import { A, ST, MD, zgrid, V, losClear } from './sim.js';
import { radio } from './response.js';
import { R, clamp } from './util.js';
import { isPrey, bestPrey, assaultList, crowdFor, attackers, addAttacker, clearAttackers, resetHunt, wayside } from './hunt.js';

export const NM = 28, NCELL = MAP / NM; // noise memory cells (63 m)
const HC = 70, HN = Math.ceil(MAP / HC);   // clustering cells for spotting new hordes
const cnt = new Int32Array(HN * HN), csx = new Float32Array(HN * HN), csz = new Float32Array(HN * HN);
const MIN_NEW = 14, MIN_KEEP = 7;
// later on they run together into something much bigger
const capN = () => Math.max(MIN_KEEP + 5, (CFG.hordeSize || 400) * (W.phase >= 5 ? 1.75 : 1)), capH = () => Math.max(0, CFG.hordeMax ?? 9);
let tick = 0, nid = 1, trapT = 0, lureT = 0;

export function resetHordes() {
  W.hordes = []; W.hordeById = new Map(); W.nmap = new Float32Array(NM * NM); W.lures = [];
  W.maxHorde = 0; nid = 1; tick = 0; resetHunt();
}

// remember a noise (called from addNoise via W.noiseHook)
export function rememberNoise(x, z, r, ttl) {
  if (!W.nmap || !(x >= 0 && z >= 0)) return;
  const c = clamp((z / NCELL) | 0, 0, NM - 1) * NM + clamp((x / NCELL) | 0, 0, NM - 1);
  W.nmap[c] = Math.min(3000, W.nmap[c] + r * ttl * 0.1);
}

setNoiseHook(rememberNoise);

export function addLure(x, z) {
  W.lures.push({ x, z, t: 75 });
  let best = null, bd = 40 * 40;
  for (const v of V) { if (v.state === 'gone' || v.type === 'heli' || v.air) continue; const d = (v.x - x) ** 2 + (v.z - z) ** 2; if (d < bd) { bd = d; best = v; } }
  if (best) best.alarm = 75;
  for (const h of W.hordes || []) if (Math.hypot(x - h.x, z - h.z) < 650) h.retT = 0;
  radio('DISP', `Car alarm going off at ${locName(x, z)}. It is drawing them in.`, true);
}

// one of the horde picks a door
function storm(i, h) {
  let best = null, bd = h.dwell > 0 ? 95 * 95 : 52 * 52; const siege = h.goal && h.goal.b;
  for (const b of h.hl) { if (!isPrey(b) || attackers(b) >= crowdFor(b)) continue; const d = (b.door.x - A.x[i]) ** 2 + (b.door.z - A.z[i]) ** 2; if (d < bd) { bd = d; best = b; } }
  if (!best || !losClear(A.x[i], A.z[i], best.door.x + best.door.nx, best.door.z + best.door.nz)) return; h.work = W.t; A.mode[i] = MD.ZD; A.nd[i] = best.id; A.tgt[i] = -1; A.tm[i] = siege ? 90 : R(30, 50); addAttacker(best.id);
}

function join(i, h) {
  A.hord[i] = h.id; A.mode[i] = MD.ZH; A.nd[i] = -1; A.tgt[i] = -1; A.tm[i] = 0;
}

function louder(h) {
  let bs = 0;
  for (let c = 0; c < W.nmap.length; c++) {
    if (W.nmap[c] < 5) continue;
    const d = Math.hypot(((c % NM) + 0.5) * NCELL - h.x, (((c / NM) | 0) + 0.5) * NCELL - h.z);
    if (d < 900) bs = Math.max(bs, W.nmap[c] / (1 + d / 220));
  }
  return bs;
}
function pickTarget(h) {
  const nm = W.nmap;
  let best = -1, bs = 0;
  for (let c = 0; c < nm.length; c++) {
    if (nm[c] < 5) continue;
    const cx = ((c % NM) + 0.5) * NCELL, cz = (((c / NM) | 0) + 0.5) * NCELL;
    const d = Math.hypot(cx - h.x, cz - h.z);
    if (d > 900) continue;
    const s = nm[c] / (1 + d / 220);
    if (s > bs) { bs = s; best = c; }
  }
  // once they are after somebody they see it through
  const was = h.prey && h.field && isPrey(h.prey) && (h.kept = (h.kept || 0) + 1) < 5 ? h.prey : null; let tx, tz, loud = false, prey = null; h.prey = null; if (!was) h.kept = 0;
  if (h.goal && (h.goal.until < W.t || h.goal.b && !isPrey(h.goal.b))) h.goal = null;
  const lure = (W.lures || []).find((L) => Math.hypot(L.x - h.x, L.z - h.z) < 650);
  if (h.goal) { tx = h.goal.x; tz = h.goal.z; loud = true; }
  else if (lure) { tx = lure.x + R(-8, 8); tz = lure.z + R(-8, 8); loud = true; }
  else if (was && bs < 120) { prey = h.prey = was; tx = prey.door.x; tz = prey.door.z; }
  else if (best >= 0 && bs > 14 && (W.hunt < 0.2 || Math.random() < Math.min(0.75, 0.2 + bs / 160) * (1 - 0.28 * Math.min(2.5, W.hunt)))) { // (the hungrier, the less they care about a noise far off)
    tx = ((best % NM) + 0.5) * NCELL + R(-20, 20); tz = (((best / NM) | 0) + 0.5) * NCELL + R(-20, 20); loud = true;
  } else if (W.hunt > 0.12 && (prey = bestPrey(h))) { h.prey = prey; tx = prey.door.x; tz = prey.door.z; } // quiet: go where the living are hiding
  else {
    // nothing to hear: keep shambling roughly the way it was going
    const a = h.head + R(-0.8, 0.8);
    tx = clamp(h.x + Math.sin(a) * 260, 60, MAP - 60); tz = clamp(h.z + Math.cos(a) * 260, 60, MAP - 60);
  }
  if (Math.hypot(tx - h.x, tz - h.z) < (h.prey ? 12 : 45)) { h.arrT = W.t; h.dwell = h.prey || h.goal ? R(45, 75) : R(12, 30); h.field = null; h.retT = h.dwell; return; }
  const tp = nearestPed(tx, tz);
  const sp = nearestPed(h.x, h.z);
  const f = pedField([tp]);
  if (sp < 0 || f[sp] >= 1e9) { h.dwell = R(8, 16); h.field = null; h.retT = h.dwell; return; }
  h.field = f; h.tx = C.ped[tp].x; h.tz = C.ped[tp].z; h.dwell = 0; h.retT = R(70, 110); h.loud = loud;
  h.head = Math.atan2(h.tx - h.x, h.tz - h.z);
  if (h.n >= 60 && (W.t - h.saidT > 70 || !h.said)) {
    h.saidT = W.t; h.said = 1;
    const size = h.n >= 400 ? 'several hundred' : h.n >= 180 ? `about ${Math.round(h.n / 50) * 50}` : `about ${Math.round(h.n / 10) * 10}`;
    const where = locName(h.x, h.z), to = locName(h.tx, h.tz);
    const ch = W.phase >= 4 ? 'CMD' : 'AIR';
    radio(ch, loud
      ? `Air unit: large group of infected, ${size}, moving from ${where} toward ${to}. They are following the noise.`
      : `Air unit: ${size} infected moving together near ${where}.`, true);
  }
}

export function updateHordes(dt) {
  if (!W.nmap) resetHordes();
  // noise memory fades over a couple of minutes
  const k = Math.exp(-dt / 120), nm = W.nmap;
  for (let c = 0; c < nm.length; c++) nm[c] *= k;
  // lures (car alarms dropped by the player)
  lureT -= dt;
  if (lureT <= 0) {
    lureT = 1;
    for (let q = W.lures.length - 1; q >= 0; q--) {
      const L = W.lures[q]; L.t -= 1;
      addNoise(L.x, L.z, 170, 2, 0);
      if (L.t <= 0) W.lures.splice(q, 1);
    }
  }
  // people trapped indoors bang and scream; the infected outside hear it
  trapT -= dt;
  if (trapT <= 0) {
    trapT = 3;
    for (const b of C.buildings) if (b.occ > 5 && b.door && !b.collapsed && (b.bang > 0 || b.inf > 0)) rememberNoise(b.door.x, b.door.z, Math.min(45, b.occ), 2);
  }
  for (const h of W.hordes) { if (h.dwell > 0) h.dwell -= dt; h.retT -= dt; }

  tick -= dt; if (tick > 0) return; tick = 1.5;
  const byId = W.hordeById;
  for (const h of W.hordes) { h.n = 0; h.m = 0; h.sx = 0; h.sz = 0; h.ax = 0; h.az = 0; }
  cnt.fill(0); csx.fill(0); csz.fill(0); clearAttackers();
  for (let i = 0; i < A.n; i++) if (A.st[i] === ST.ZOMBIE && A.mode[i] === MD.ZD) addAttacker(A.nd[i]);
  for (let i = 0; i < A.n; i++) {
    if (A.st[i] !== ST.ZOMBIE || A.entT[i] > 0) continue;
    let id = A.hord[i];
    if (id >= 0) {
      let h = byId.get(id);
      while (h && h.into) h = byId.get(h.into);
      if (!h) { A.hord[i] = -1; if (A.mode[i] === MD.ZH) A.mode[i] = MD.ZW; }
      else {
        if (h.id !== id) A.hord[i] = h.id;
        if (h.n >= capN()) { A.hord[i] = -1; if (A.mode[i] === MD.ZH) A.mode[i] = MD.ZW; continue; }
        h.n++; h.ax += A.x[i]; h.az += A.z[i];
        if (A.mode[i] === MD.ZH) { h.m++; h.sx += A.x[i]; h.sz += A.z[i]; }
        if (A.mode[i] === MD.ZW || A.mode[i] === MD.ZN) { A.mode[i] = MD.ZH; A.nd[i] = -1; }
        else if (h.hl && h.hl.length && A.mode[i] === MD.ZH && (h.dwell > 0 ? Math.random() < 0.5 : h.off < h.n * (h.goal ? 0.3 : 0.55) && Math.random() < 0.3)) { storm(i, h); if (A.mode[i] === MD.ZD) h.off++; }
        continue;
      }
    }
    if (A.mode[i] !== MD.ZW && A.mode[i] !== MD.ZN) continue;
    const c = clamp((A.z[i] / HC) | 0, 0, HN - 1) * HN + clamp((A.x[i] / HC) | 0, 0, HN - 1);
    cnt[c]++; csx[c] += A.x[i]; csz[c] += A.z[i];
  }
  // drop merged/dead hordes
  for (let q = W.hordes.length - 1; q >= 0; q--) {
    const h = W.hordes[q];
    if (h.into || h.n < MIN_KEEP) {
      if (!h.into && h.n > 0) for (let i = 0; i < A.n; i++) if (A.hord[i] === h.id) { A.hord[i] = -1; if (A.mode[i] === MD.ZH) A.mode[i] = MD.ZW; }
      byId.delete(h.id);
      W.hordes.splice(q, 1); continue;
    }
    // the label follows the part that is on the move, not the ones busy feeding or at doors
    const nx = h.m >= Math.max(5, h.n * 0.3) ? h.sx / h.m : h.ax / h.n, nz = h.m >= Math.max(5, h.n * 0.3) ? h.sz / h.m : h.az / h.n;
    const mv = Math.hypot(nx - h.x, nz - h.z);
    if (mv > 0.5) h.head = Math.atan2(nx - h.x, nz - h.z);
    h.x = nx; h.z = nz;
    h.fm = h.fc > 0 ? h.fs / h.fc : 0; h.fs = 0; h.fc = 0;
    if (h.field) { const sp = nearestPed(h.x, h.z); h.cf = sp >= 0 ? h.field[sp] : 0; if (h.cf < (h.prey ? 14 : 30) || (h.fm > 0 && h.fm < (h.prey ? 20 : 35))) { h.field = null; h.dwell = h.prey || h.goal ? R(55, 85) : R(10, 25); h.retT = h.dwell; h.arrT = W.t; } }
    // there: spread out over the buildings. When nobody is left in them, on to the next
    h.hl = W.hunt > 0.12 ? (h.dwell > 0 ? assaultList(h) : h.n >= 16 && !(h.goal && (h.goal.b || h.goal.press)) ? wayside(h) : null) : null; h.off = h.n - h.m; // (they peel off on the way, too)
    if (h.hl && h.dwell > 4 && !h.goal && (!h.hl.length || W.t - Math.max(h.work || 0, h.arrT || 0) > 7)) { h.dwell = 2; h.retT = 2; } // nothing here they can see a way into
    W.maxHorde = Math.max(W.maxHorde, h.n);
  }
  if (W.hordes.length > capH()) {
    const drop = new Set(W.hordes.slice().sort((a, b) => (a.goal ? 1e4 : 0) + a.n - (b.goal ? 1e4 : 0) - b.n).slice(0, W.hordes.length - capH()).map((h) => h.id));
    for (let i = 0; i < A.n; i++) if (drop.has(A.hord[i])) { A.hord[i] = -1; if (A.mode[i] === MD.ZH) A.mode[i] = MD.ZW; }
    for (const id of drop) byId.delete(id);
    W.hordes = W.hordes.filter((h) => !drop.has(h.id));
  }
  // merge hordes that run into each other (only if the result stays under the size cap) (merging takes effect next pass)
  for (let a = 0; a < W.hordes.length; a++) for (let b = a + 1; b < W.hordes.length; b++) {
    const ha = W.hordes[a], hb = W.hordes[b];
    if (ha.into || hb.into || ha.n + hb.n > capN()) continue;
    const r = 18 + Math.sqrt(ha.n + hb.n) * 1.2;
    if ((ha.x - hb.x) ** 2 + (ha.z - hb.z) ** 2 < r * r) { if (ha.n >= hb.n) hb.into = ha.id; else ha.into = hb.id; }
  }
  // soak up stragglers along the way
  for (const h of W.hordes) {
    if (h.into || h.n >= capN()) continue;
    const r = 22 + Math.sqrt(h.n) * 1.6;
    zgrid.query(h.x, h.z, r, (j) => {
      if (h.n < capN() && A.st[j] === ST.ZOMBIE && A.hord[j] < 0 && A.entT[j] <= 0 && (A.mode[j] === MD.ZW || A.mode[j] === MD.ZN)) { join(j, h); h.n++; }
    });
  }
  // new hordes where loose infected have bunched up
  if (W.hordes.length < capH()) for (let c = 0; c < cnt.length; c++) {
    if (cnt[c] < MIN_NEW) continue;
    const x = csx[c] / cnt[c], z = csz[c] / cnt[c];
    if (W.hordes.some((h) => (h.x - x) ** 2 + (h.z - z) ** 2 < 120 * 120)) continue;
    const h = { id: nid++, x, z, n: 0, sx: 0, sz: 0, head: Math.random() * 6.28, field: null, tx: x, tz: z, cf: 0, dwell: 0, fs: 0, fc: 0, fm: 0, retT: 0, saidT: -999, said: 0, born: W.t, loud: false, into: 0 };
    zgrid.query(x, z, 60, (j) => { if (h.n < capN() && A.st[j] === ST.ZOMBIE && A.hord[j] < 0 && A.entT[j] <= 0 && (A.mode[j] === MD.ZW || A.mode[j] === MD.ZN)) { join(j, h); h.n++; } });
    if (h.n < MIN_KEEP) { for (let i = 0; i < A.n; i++) if (A.hord[i] === h.id) { A.hord[i] = -1; A.mode[i] = MD.ZW; } continue; }
    W.hordes.push(h); byId.set(h.id, h);
    if (W.hordes.length >= capH()) break;
  }
  for (const h of W.hordes) {
    if (h.into) continue;
    if (h.retT <= 0) pickTarget(h);
    else if (h.field && W.t - (h.peekT || 0) > 12) {
      // something much louder elsewhere pulls them off course
      h.peekT = W.t;
      const c = clamp((h.tz / NCELL) | 0, 0, NM - 1) * NM + clamp((h.tx / NCELL) | 0, 0, NM - 1);
      const cur = W.nmap[c] / (1 + Math.hypot(h.tx - h.x, h.tz - h.z) / 220);
      if (louder(h) > cur * 2.5 + 20) pickTarget(h);
    }
  }
}

// call them together: the loose infected and small packs nearest to (x,z) become one horde that walks to the goal
export function muster(x, z, r, most, goal, ok = null) {
  const L = [], small = new Set((W.hordes || []).filter((h) => !h.goal && h.n < 45).map((h) => h.id));
  for (let i = 0; i < A.n; i++) { if (A.st[i] !== ST.ZOMBIE || A.entT[i] > 0 || A.tgt[i] >= 0) continue; const m = A.mode[i]; if (m !== MD.ZW && m !== MD.ZN && m !== MD.ZH && m !== MD.ZD || A.hord[i] >= 0 && !small.has(A.hord[i])) continue; const d = Math.hypot(A.x[i] - x, A.z[i] - z); if (d > r || ok && !ok(A.x[i])) continue; L.push([d, i]); }
  if (L.length < MIN_KEEP) return 0; L.sort((p, q) => p[0] - q[0]); L.length = Math.min(L.length, most); let sx = 0, sz = 0; for (const [, i] of L) { sx += A.x[i]; sz += A.z[i]; } const n = L.length;
  const h = { id: nid++, x: sx / n, z: sz / n, n, sx: 0, sz: 0, head: 0, field: null, tx: x, tz: z, cf: 0, dwell: 0, fs: 0, fc: 0, fm: 0, retT: 0, saidT: W.t, said: 1, born: W.t, loud: true, into: 0, goal };
  for (const [, i] of L) join(i, h); if (W.hordes.length >= capH()) { const k = W.hordes.reduce((a, q, j) => (!q.goal && (a < 0 || q.n < W.hordes[a].n) ? j : a), -1); if (k >= 0) { const o = W.hordes[k]; for (let i = 0; i < A.n; i++) if (A.hord[i] === o.id) join(i, h); W.hordeById.delete(o.id); W.hordes.splice(k, 1); } }
  W.hordes.push(h); W.hordeById.set(h.id, h); pickTarget(h); return n;
}
