// People of San Aurelio: every resident has a permanent person ID from the moment the city is built.
// Identity (name, age, job, stats, traits, home, workplace) is derived from the seed and the ID on demand,
// so 25,000 people cost nothing until someone looks at them. Agent slots are recycled; person IDs are not.
import { W, CFG } from './state.js';
import { C } from './city.js';

// ---------- hashing (seeded, order independent) ----------
function h32(a, b = 0) {
  let x = (a ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d); x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
export const hf = (pid, salt) => h32(h32(pid, W.pseed || 1), salt) / 4294967296;
const hp = (pid, salt, arr) => arr[Math.floor(hf(pid, salt) * arr.length)];

// ---------- name and job tables ----------
const FIRST_M = ['Marcus', 'Daniel', 'Luis', 'Kevin', 'Andre', 'Tomás', 'Hiro', 'Jamal', 'Eric', 'Raymond', 'Vince', 'Aram', 'Diego', 'Samuel', 'Kenji', 'Tyrell', 'Oscar', 'Nathan', 'Javier', 'Paul', 'Malik', 'Victor', 'Wesley', 'Hector', 'Dmitri', 'Caleb', 'Rafael', 'Terrence', 'Min-jun', 'Abel', 'Gus', 'Dale', 'Arturo', 'Isaac', 'Leon', 'Frank', 'Omar', 'Felix', 'Duc', 'Ruben', 'Calvin', 'Ernesto', 'Sean', 'Tobias', 'Ike', 'Manny', 'Walt', 'Eli'];
const FIRST_F = ['Elena', 'Maya', 'Rosa', 'Keisha', 'Priya', 'Lucía', 'Grace', 'Tanya', 'Mei', 'Brenda', 'Ana', 'Destiny', 'Sofia', 'Lori', 'Nadia', 'Yolanda', 'Hannah', 'Gabriela', 'Aisha', 'Jenna', 'Marisol', 'Ruth', 'Kim', 'Talia', 'Imani', 'Carmen', 'Linh', 'Dana', 'Veronica', 'Ji-woo', 'Paula', 'Shirley', 'Ximena', 'Becca', 'Olivia', 'Tamar', 'Wendy', 'Lupe', 'Monique', 'Erin', 'Ivy', 'Noor', 'Gloria', 'Sasha', 'Bea', 'Celeste', 'June', 'Rita'];
const LAST = ['Reyes', 'Okafor', 'Nguyen', 'Hollis', 'Vasquez', 'Kim', 'Petrosyan', 'Bennett', 'Moreno', 'Tanaka', 'Washington', 'Delgado', 'Ruiz', 'Chen', 'Alvarez', 'Brooks', 'Sato', 'Morales', 'Price', 'Hakobyan', 'Ortega', 'Jackson', 'Castillo', 'Park', 'Flores', 'Greene', 'Romero', 'Lee', 'Navarro', 'Coleman', 'Ito', 'Mendoza', 'Sullivan', 'Torres', 'Huang', 'Guzman', 'Fisher', 'Rivera', 'Abernathy', 'Patel', 'Salazar', 'Owens', 'Gutierrez', 'Murphy', 'Cruz', 'Yamamoto', 'Banks', 'Herrera', 'Kowalski', 'Ramos', 'Tran', 'Dixon', 'Avila', 'Hughes', 'Sandoval', 'Mercer', 'Pham', 'Lopez', 'Carter', 'Ibarra', 'Novak', 'Wade', 'Aguilar', 'Haddad'];

// job: [title, skill, weight, minAge, maxAge, workplace kind]
const SK = { DRV: 'driving', MED: 'medicine', SHT: 'shooting', FIX: 'fixing', STL: 'stealth' };
const JOBS = [
  ['ER nurse', SK.MED, 4, 23, 62, 'clinic'], ['paramedic', SK.MED, 2, 22, 55, 'clinic'], ['pharmacist', SK.MED, 1, 26, 68, 'shop'],
  ['delivery driver', SK.DRV, 5, 19, 58, 'depot'], ['bus driver', SK.DRV, 2, 26, 64, 'depot'], ['rideshare driver', SK.DRV, 3, 21, 66, 'car'],
  ['hardware clerk', SK.FIX, 3, 18, 70, 'shop'], ['electrician', SK.FIX, 2, 21, 63, 'site'], ['line cook', SK.FIX, 3, 18, 55, 'restaurant'],
  ['security guard', SK.SHT, 2, 21, 64, 'office'], ['hunting-store clerk', SK.SHT, 1, 22, 66, 'shop'], ['army veteran', SK.SHT, 1, 28, 75, 'home'],
  ['night-shift janitor', SK.STL, 2, 20, 66, 'office'], ['barista', SK.STL, 3, 18, 34, 'cafe'], ['graphic designer', SK.STL, 2, 22, 48, 'office'],
  ['accountant', SK.STL, 2, 25, 65, 'office'], ['teacher', SK.MED, 3, 24, 64, 'school'], ['student', SK.STL, 6, 15, 24, 'school'],
  ['retail cashier', SK.STL, 4, 17, 60, 'shop'], ['construction worker', SK.FIX, 3, 19, 60, 'site'], ['retired mechanic', SK.FIX, 2, 62, 84, 'home'],
  ['retired schoolteacher', SK.MED, 1, 63, 86, 'home'], ['software developer', SK.STL, 2, 23, 50, 'office'], ['paralegal', SK.STL, 2, 24, 58, 'office'],
  ['line worker at the cannery', SK.FIX, 2, 19, 62, 'depot'], ['real-estate agent', SK.DRV, 2, 27, 66, 'office'], ['home-care aide', SK.MED, 2, 21, 64, 'home'],
];
const JOB_W = JOBS.reduce((s, j) => s + j[2], 0);
const RESP_JOBS = { 1: ['patrol officer', SK.SHT], 2: ['SWAT officer', SK.SHT], 3: ['National Guard specialist', SK.SHT], 4: ['firefighter', SK.FIX] };
const TRAITS = [
  ['selfish', 'Puts themselves first.'], ['reckless', 'Acts before thinking.'], ['has a dog', 'Won\'t leave the dog.'], ['ex-military', 'Has been shot at before.'],
  ['bad heart', 'Can\'t run for long.'], ['quiet', 'Moves without a sound.'], ['loud', 'Talks, bangs, stomps.'], ['devout', 'Prays when afraid.'],
  ['caretaker', 'Always checks on others first.'], ['claustrophobic', 'Hates being shut in.'], ['night owl', 'Sharp after dark.'], ['asthmatic', 'Short of breath under stress.'],
  ['stubborn', 'Will not leave home.'], ['optimist', 'Thinks help is coming.'], ['loner', 'Prefers to go it alone.'], ['handy', 'Can fix almost anything.'],
];

// ---------- population ranges ----------
// Each building owns a contiguous block of person IDs: the people who live/stay there, some of whom are out
// on the street when the day starts. Responders and strangers get IDs from separate ranges.
let homeStarts = [], homeIds = [], cum = [], total = 0, nextStranger = 0, nextResp = 0;
export const RESP_BASE = 4000000, STRANGER_BASE = 3000000;
export const P = new Map();      // tracked people (full records), created lazily
export const where = new Map();  // pid -> { b: buildingId, in: true } for people who moved from their default place
export const pidSlot = new Map();// pid -> agent slot (if they are an agent right now)

// who is at work in a uniform: pid -> 1 police, 4 fire crew. (The stations are full of the people who work there)
export const duty = new Map();
function rota(b) { const s = b.station, fire = b.place && b.place.kind === 'fire'; if (!s && !fire || b.pid0 < 0) return; for (let k = 0; k < b.home0; k++) if (fire || (s.hq ? k % 14 : k % 8) > 0) duty.set(b.pid0 + k, fire ? 4 : 1); }
export function initPeople() {
  P.clear(); duty.clear(); where.clear(); pidSlot.clear();
  W.pseed = h32(CFG.seed * 7919 + 101, 77);
  const totalOcc = C.buildings.reduce((s, b) => s + (b.door && !b.shelter && !b.noOcc ? b.occ : 0), 0) || 1;
  const ratio = CFG.pop / totalOcc;
  homeStarts = []; homeIds = []; cum = []; total = 0;
  for (const b of C.buildings) {
    b.pid0 = -1; b.res = 0; b.away = 0; b.awayUsed = 0; b.vis = [];
    if (!b.door || b.shelter || b.noOcc || b.occ <= 0) continue;
    b.away = Math.max(0, Math.round(b.occ * ratio * (0.8 + hf(b.id, 9) * 0.4)));
    b.home0 = b.occ; b.res = b.occ + b.away; b.pid0 = total; total += b.res; rota(b);
    homeStarts.push(b.pid0); homeIds.push(b.id); cum.push(total);
  }
  nextStranger = STRANGER_BASE; nextResp = RESP_BASE;
}
function homeOf(pid) {
  if (pid >= STRANGER_BASE || pid < 0) return -1;
  let lo = 0, hi = cum.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] > pid) hi = m; else lo = m + 1; }
  return homeIds[lo] ?? -1;
}
// someone out and about when the day begins (or a passer-by later): a resident of somewhere, currently away
export function pidForStreet() {
  for (let k = 0; k < 8 && total > 0; k++) {
    const r = Math.random() * total;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] > r) hi = m; else lo = m + 1; }
    const b = C.buildings[homeIds[lo]];
    if (b.awayUsed < b.away) { const pid = b.pid0 + b.home0 + b.awayUsed++; where.set(pid, { b: -1 }); return pid; }
  }
  return nextStranger++;
}
// somebody steps out of building b: a visitor who came in earlier, or one of the people who live there
// a known person who turned or died can't walk out of a door alive
const usable = (pid) => { if (W.p0plan && pid === W.p0plan.pid) return false; const p = P.get(pid); return !p || (!p.turnedAt && !p.diedAt && !p.gone && !(p.biteEnd > 0)); };
export function pidFromBuilding(b) {
  const popVis = () => { for (let k = b.vis.length - 1; k >= 0; k--) if (usable(b.vis[k])) { const pid = b.vis.splice(k, 1)[0]; where.set(pid, { b: -1 }); return pid; } return -1; };
  if (b.vis && b.vis.length && Math.random() < b.vis.length / Math.max(1, b.occ + 1)) { const pid = popVis(); if (pid >= 0) return pid; }
  if (b.pid0 >= 0) for (let k = 0; k < 10; k++) {
    const pid = b.pid0 + Math.floor(Math.random() * Math.max(1, b.home0));
    const w = where.get(pid);
    if ((!w || (w.b === b.id && w.in)) && usable(pid)) { where.set(pid, { b: -1 }); return pid; }
  }
  if (b.vis && b.vis.length) { const pid = popVis(); if (pid >= 0) return pid; }
  return nextStranger++;
}
export const stranger = () => nextStranger++;
// the names of everyone inside a building right now, exactly b.occ of them
export function insidersOf(b) {
  const out = [], have = new Set(), add = (pid) => { if (have.has(pid)) return; const p = P.get(pid); if (p && (p.gone || (p.diedAt && !p.turnedAt) || p.turnedAt)) return; have.add(pid); out.push(pid); };
  if (b.pid0 >= 0) for (let k = 0; k < b.res; k++) { const pid = b.pid0 + k, w = where.get(pid); if (w ? w.in && w.b === b.id : k < b.home0) add(pid); }
  for (const pid of b.vis || []) { const w = where.get(pid); if (w && w.in && w.b === b.id) add(pid); }
  const keep = (pid) => P.has(pid) || (W.p0plan && W.p0plan.pid === pid);
  while (out.length > b.occ) { let k = (Math.random() * out.length) | 0; for (let n = 0; n < 8 && keep(out[k]); n++) k = (Math.random() * out.length) | 0; where.set(out[k], { b: -1 }); out.splice(k, 1); }
  while (out.length < b.occ) { const pid = nextStranger++; where.set(pid, { b: b.id, in: true }); (b.vis || (b.vis = [])).push(pid); out.push(pid); }
  return out;
}
export function pidForResponder() { return nextResp++; }
export function noteEnter(pid, b) {
  if (pid < 0) return;
  if (b.pid0 >= 0 && pid >= b.pid0 && pid < b.pid0 + b.res && homeOf(pid) === b.id) where.set(pid, { b: b.id, in: true });
  else { where.set(pid, { b: b.id, in: true }); (b.vis || (b.vis = [])).push(pid); }
  const p = P.get(pid); if (p) { p.inB = b.id; p.inSince = W.t; }
}
// the building a person is inside right now (or -1)
export function insideOf(pid) {
  const w = where.get(pid);
  if (w) return w.in ? w.b : -1;
  const h = homeOf(pid);
  if (h < 0) return -1;
  const b = C.buildings[h];
  return pid - b.pid0 < b.home0 ? h : -1; // untouched residents are home, the "away" ones are out
}

// ---------- identity ----------
const IDC = new Map();
export function ident(pid, role = 0) {
  role = role || duty.get(pid) || 0;
  const key = pid * 8 + role;
  let id = IDC.get(key); if (id) return id;
  const fem = hf(pid, 1) < 0.5;
  const first = hp(pid, 2, fem ? FIRST_F : FIRST_M), last = hp(pid, 3, LAST);
  let job, skill, work = -1, age;
  if (role >= 1 && RESP_JOBS[role]) {
    [job, skill] = RESP_JOBS[role]; age = 22 + Math.floor(hf(pid, 4) * 26);
  } else {
    age = 8 + Math.floor(Math.pow(hf(pid, 4), 0.9) * 80);
    if (age < 15) { job = age < 11 ? 'grade-school kid' : 'middle-schooler'; skill = SK.STL; }
    else {
      let r = hf(pid, 5) * JOB_W, j = JOBS[0];
      for (const q of JOBS) { r -= q[2]; if (r <= 0) { j = q; break; } }
      for (let k = 0; k < 6 && (age < j[3] || age > j[4]); k++) j = JOBS[Math.floor(hf(pid, 50 + k) * JOBS.length)];
      if (age < j[3] || age > j[4]) j = age > 64 ? JOBS[20] : age < 24 ? JOBS[17] : JOBS[18];
      job = j[0]; skill = j[1];
      if (j[5] !== 'home' && C.buildings.length) work = workplaceFor(pid, j[5]);
    }
  }
  const home = duty.has(pid) && homeIds.length ? homeIds[Math.floor(hf(pid, 61) * homeIds.length)] : homeOf(pid);
  // stats 1..10, shaped by age, job and a bit of luck
  const st = (salt, base) => Math.max(1, Math.min(10, Math.round(base + (hf(pid, salt) - 0.5) * 6)));
  const young = age < 15, old = age > 64;
  const nerve = st(10, (role ? 6.5 : 4.5) + (skill === SK.SHT ? 1.5 : 0) + (young ? -1.5 : 0));
  const fitness = st(11, (role ? 7 : 5) + (old ? -2.5 : 0) + (age < 35 && !young ? 1 : 0) + (young ? 0.5 : 0));
  const skillLv = st(12, (role ? 7 : 5.5) + (age > 30 ? 0.5 : -0.5));
  const empathy = st(13, 5.5 + (skill === SK.MED ? 1.5 : 0));
  const traits = [];
  const nt = hf(pid, 14) < 0.55 ? 1 : 2;
  for (let k = 0; k < nt; k++) { const t = TRAITS[Math.floor(hf(pid, 15 + k) * TRAITS.length)]; if (!traits.includes(t[0])) traits.push(t[0]); }
  if (old && hf(pid, 17) < 0.25 && !traits.includes('bad heart')) traits.push('bad heart');
  if (traits.includes('selfish')) { /* selfish folk care less about strangers */ }
  const st0 = { nerve, fitness, skill: skillLv, empathy: traits.includes('selfish') ? Math.max(1, empathy - 3) : traits.includes('caretaker') ? Math.min(10, empathy + 2) : empathy };
  if (traits.includes('ex-military')) st0.nerve = Math.min(10, st0.nerve + 2);
  if (traits.includes('reckless')) st0.nerve = Math.min(10, st0.nerve + 1);
  if (traits.includes('bad heart') || traits.includes('asthmatic')) st0.fitness = Math.max(1, st0.fitness - 2);
  id = { pid, fem, first, last, name: `${first} ${last}`, age, job, skill, role, home, work, stats: st0, traits };
  if (IDC.size > 4000) IDC.clear();
  IDC.set(key, id);
  return id;
}
const WORK_KIND = { clinic: ['tower', 'midrise'], shop: ['lowrise', 'midrise'], depot: ['warehouse'], office: ['tower', 'midrise'], site: ['lowrise', 'warehouse'], restaurant: ['lowrise'], cafe: ['lowrise', 'midrise'], school: ['midrise', 'lowrise'], car: ['lowrise'] };
function workplaceFor(pid, kind) {
  const ok = WORK_KIND[kind] || ['midrise'];
  for (let k = 0; k < 8; k++) {
    const b = C.buildings[Math.floor(hf(pid, 30 + k) * C.buildings.length)];
    if (b && b.door && !b.channel && (ok.includes(kindOf(b)) || k > 5)) return b.id;
  }
  return -1;
}

const kindOf = (b) => (C.lots[b.lot] || {}).kind;
// household: the people who live under the same roof (consecutive IDs in the building's block, split into homes)
export function household(pid) {
  const hb = homeOf(pid);
  if (hb < 0) return [];
  const b = C.buildings[hb];
  const off = pid - b.pid0;
  // homes of 1..5 people laid out along the block, boundaries decided by the seed
  let start = 0;
  while (start < b.res) {
    const sz = 1 + Math.floor(hf(b.pid0 + start, 40) * (kindOf(b) === 'houses' ? 5 : 4));
    if (off < start + sz) { const out = []; for (let q = start; q < Math.min(b.res, start + sz); q++) if (q !== off) out.push(b.pid0 + q); return out; }
    start += sz;
  }
  return [];
}
// a friend or coworker somewhere else in the city
export function contacts(pid) {
  const out = [];
  const id = ident(pid);
  if (id.work >= 0) {
    const wb = C.buildings[id.work];
    if (wb && wb.pid0 >= 0 && wb.res > 0) out.push({ pid: wb.pid0 + Math.floor(hf(pid, 60) * wb.res), rel: 'coworker' });
  }
  if (total > 0 && hf(pid, 61) < 0.7) out.push({ pid: Math.floor(hf(pid, 62) * total), rel: 'friend' });
  return out.filter((c) => c.pid !== pid);
}

// ---------- tracked (full) records ----------
export function track(pid, role = 0) {
  let p = P.get(pid);
  if (p) return p;
  const id = ident(pid, role);
  p = { pid, id, role, st: { ...id.stats }, st0: { ...id.stats }, status: 'LIVING', log: [], since: W.t, inB: insideOf(pid), bonds: null, zombie: null, turnedAt: null, bittenAt: null, diedAt: null, ended: false };
  P.set(pid, p);
  return p;
}
// life events from the simulation, kept only for people someone is watching (or featured)
export function lifeEv(pid, type, data = {}) {
  const p = P.get(pid); if (!p) return;
  data.t = W.t; data.clock = W.clock; data.type = type;
  (p.ev || (p.ev = [])).push(data);
  if (type === 'bitten') p.bittenAt = W.t;
  else if (type === 'turned') { p.turnedAt = W.t; p.status = 'ZOMBIE'; }
  else if (type === 'died') { p.diedAt = W.t; p.cause = data.cause; }
  else if (type === 'destroyed') { p.zdiedAt = W.t; }
}
export function setSlot(i, pid) { pidSlot.set(pid, i); }
export function slotOf(pid, A) { const i = pidSlot.get(pid); return i !== undefined && A.pid[i] === pid && A.st[i] !== 0 ? i : -1; }
