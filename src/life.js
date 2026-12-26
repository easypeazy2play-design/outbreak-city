// Click anyone in the city to see who they are, follow them, and watch their story.
// Selection is screen-space (the characters are instanced, so this is cheaper and works for indoor actors too).
import * as THREE from 'three';
import { CAR } from './cars.js';
import { musicLoss } from './music.js';
import { W } from './state.js';
import { C, locName, insideBuilding } from './city.js';
import { A, ST, MD, RO, S } from './sim.js';
import { RD } from './render.js';
import { P, track, ident, slotOf, insideOf, household, contacts, where } from './persons.js';
import { fmtClock } from './util.js';
import { mind, LABEL } from './brain.js';
import { AI, aiActive } from './ai.js';
import { thought, bonds as storyBonds, relWord, bondTruth, clockStr } from './story.js';
import { zgrid } from './sim.js';

const $ = (id) => document.getElementById(id);
const pv = new THREE.Vector3();
let canvas, cam, ring, ringMat, tag, doss, lastDossT = 0;
export const L = { sel: -1, follow: false };

const ROLE_ID = (role) => (role === RO.COP ? 1 : role === RO.SWAT ? 2 : role === RO.SOLDIER ? 3 : 0);

export function initLife(cv, camera) {
  canvas = cv; cam = camera;
  ringMat = new THREE.MeshBasicMaterial({ color: 0x7fd6ff, transparent: true, opacity: 0.85, depthWrite: false });
  ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.78, 40), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.visible = false; ring.renderOrder = 5;
  RD.scene.add(ring);
  tag = document.createElement('div'); tag.id = 'ftag'; $('bubbles').appendChild(tag);
  doss = $('dossier');
  doss.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'follow') { L.follow = !L.follow; W.director = false; if (L.follow) L.zoomTo = Math.min(cam.h, 110); }
    else if (act === 'close') deselect();
    else if (act === 'jump') { const pid = +t.dataset.pid; select(pid, track(pid).role || 0); }
    else if (act === 'fold') doss.classList.toggle('folded');
    else if (act === 'newdice') { if (L.onNewDice) L.onNewDice(); return; }
    renderDossier(true);
  });
}

// ---------- picking ----------
export function pickAt(px, py) {
  const r = canvas.getBoundingClientRect();
  const W2 = r.width, H2 = r.height;
  // how many pixels one metre is at the ground near the cursor (characters are ~1.8 m)
  const mpx = H2 / (2 * cam.h * Math.tan((RD.camera.fov * Math.PI) / 360));
  const rad = Math.max(12, mpx * 0.9);
  let best = null, bd = rad * rad;
  const test = (x, y, z, obj) => {
    pv.set(x, y, z).project(RD.camera);
    if (pv.z > 1) return;
    const sx = ((pv.x + 1) / 2) * W2 + r.left, sy = ((1 - pv.y) / 2) * H2 + r.top;
    const d = (sx - px) ** 2 + (sy - py) ** 2;
    if (d < bd) { bd = d; best = obj; }
  };
  for (let i = 0; i < A.n; i++) {
    const s = A.st[i]; if (s === ST.FREE) continue;
    test(A.x[i], 0.9, A.z[i], { i });
  }
  // people seen through the X-ray cut
  for (const b of W.openB || []) {
    if (!b.sc || b.open < 0.5) continue;
    for (const a of b.sc.civ.concat(b.sc.zom)) {
      test(a.x, 0.9, a.z, { b, a });
    }
  }
  return best;
}
export function clickSelect(px, py) {
  const hit = pickAt(px, py);
  if (!hit) return false;
  if (hit.i !== undefined) {
    const i = hit.i;
    if (A.pid[i] < 0) return false;
    select(A.pid[i], ROLE_ID(A.role[i]));
  } else {
    const { b, a } = hit;
    if (a.pid === undefined) a.pid = claimInside(b);
    const p = track(a.pid, 0); p.inB = b.id;
    if (a.zom && !p.turnedAt) p.preZombie = true;
    select(a.pid, 0);
  }
  return true;
}
// someone inside building b, made into a real person on the spot
function claimInside(b) {
  if (b.pid0 >= 0) for (let k = 0; k < 12; k++) {
    const pid = b.pid0 + Math.floor(Math.random() * Math.max(1, b.occ));
    if (P.has(pid)) continue;
    const w = where.get(pid);
    if (!w || (w.b === b.id && w.in)) { where.set(pid, { b: b.id, in: true }); return pid; }
  }
  if (b.vis && b.vis.length) { const pid = b.vis[b.vis.length - 1]; if (!P.has(pid)) return pid; }
  const pid = 3500000 + Math.floor(Math.random() * 400000);
  where.set(pid, { b: b.id, in: true });
  return pid;
}

export function select(pid, role = 0) {
  const p = track(pid, role);
  L.sel = pid; L.follow = true; W.director = false; L.zoomTo = Math.min(cam.h, 110); L.inZoom = false;
  const dz = document.getElementById('dirBtn'); if (dz) dz.classList.remove('on');
  document.body.classList.add('dossier-open');
  doss.classList.remove('folded');
  renderDossier(true);
  return p;
}
export function deselect() {
  W.followAt = null;
  L.sel = -1; L.follow = false; ring.visible = false; tag.style.display = 'none';
  document.body.classList.remove('dossier-open');
}
export function unfollow() { W.followAt = null; if (L.follow) { L.follow = false; renderDossier(true); } }

// ---------- where is this person right now ----------
function locate(p) {
  const i = slotOf(p.pid, A);
  if (i >= 0) {
    if (p.inB >= 0) { const b = C.buildings[p.inB]; unbind(b, p.pid); }
    p.inB = -1; p.slot = i; p.lx = A.x[i]; p.lz = A.z[i];
    if (A.st[i] === ST.ZOMBIE && !p.turnedAt && !p.preZombie) { p.turnedAt = W.t; }
    return { x: A.x[i], z: A.z[i], i, inside: A.entT[i] > 0 };
  }
  p.slot = -1;
  if (p.gone || p.diedAt && !p.turnedAt) return null;
  const bi = insideOf(p.pid);
  if (bi >= 0) {
    const b = C.buildings[bi]; p.inB = bi;
    const a = bindActor(b, p);
    if (a) {
      if (a.zom && !p.turnedAt && !p.preZombie) { p.turnedAt = W.t; p.turnedIn = bi; }
      p.lx = a.x; p.lz = a.z;
      return { x: a.x, z: a.z, b, a, inside: true };
    }
    p.lx = (b.x0 + b.x1) / 2; p.lz = (b.z0 + b.z1) / 2;
    return { x: p.lx, z: p.lz, b, inside: true };
  }
  return null;
}
function unbind(b, pid) { if (!b || !b.sc) return; for (const a of b.sc.civ.concat(b.sc.zom)) if (a.pid === pid) a.pid = undefined; }
function bindActor(b, p) {
  if (!b.sc) return null;
  for (const a of b.sc.civ) if (a.pid === p.pid) return a;
  for (const a of b.sc.zom) if (a.pid === p.pid) return a;
  // pick a stand-in: whoever is nearest the door if they only just came in, anyone otherwise
  const list = (p.turnedAt || p.preZombie) ? b.sc.zom : b.sc.civ;
  const free = list.filter((a) => a.pid === undefined);
  if (!free.length) return null;
  const d = b.door;
  free.sort((u, v) => ((u.x - d.x) ** 2 + (u.z - d.z) ** 2) - ((v.x - d.x) ** 2 + (v.z - d.z) ** 2));
  free[0].pid = p.pid;
  return free[0];
}

// ---------- status ----------
const BADGE = { LIVING: 'ok', 'ON DUTY': 'ok', SHELTERING: 'ok', HIDING: 'hide', BARRICADED: 'hide', TRAPPED: 'bad', PANICKING: 'warn', INJURED: 'warn', 'GOING INSIDE': 'ok', EVACUATING: 'ok', BITTEN: 'bad', ZOMBIE: 'zom', DECEASED: 'dead', EVACUATED: 'evac', ESCAPED: 'evac', DETAINED: 'warn', GONE: 'dead' };
export function statusOf(p, loc) {
  if (p.gone) {
    const g = p.gone;
    return { code: /EVAC|AMBUL/.test(g) ? 'EVACUATED' : /ESCAPED/.test(g) ? 'ESCAPED' : /DETAIN/.test(g) ? 'DETAINED' : 'GONE', detail: g.toLowerCase() };
  }
  if (!loc) return { code: p.turnedAt || p.diedAt ? 'DECEASED' : 'GONE', detail: p.zdiedAt ? 'put down' : p.diedAt ? causeText(p.cause) : 'lost track' };
  if (loc.i !== undefined) {
    const i = loc.i;
    if (A.st[i] === ST.ZOMBIE) return { code: 'ZOMBIE' };
    if (A.st[i] === ST.CORPSE) return { code: 'DECEASED', detail: causeText(p.cause) };
    if (A.bite[i] > 0) return { code: 'BITTEN', timer: A.bite[i], hidden: !!A.hid[i] };
    if (A.entT[i] > 0) return { code: 'GOING INSIDE' };
    if (A.role[i] !== RO.CIV) return { code: 'ON DUTY' };
    const m = A.mode[i];
    if (m === MD.INJ) return { code: 'INJURED', detail: { stray: 'stray bullet', shot: 'gunshot', car: 'hit by a car', blast: 'explosion', crash: 'car crash', heat: 'heatstroke', robbed: 'robbed' }[p.hurtHow] || (A.hp[i] < 40 ? 'hurt fleeing' : undefined) };
    if (CAR.has(i)) return { code: 'HIDING', detail: 'locked in a car' };
    if (m === MD.HIDE) return { code: 'HIDING' };
    if (m === MD.EVAC || m === MD.BOARD) return { code: 'EVACUATING' };
    if (m === MD.FLEE || A.panic[i] > 0.6) return { code: 'PANICKING' };
    return { code: 'LIVING' };
  }
  const b = loc.b;
  if ((loc.a && loc.a.zom) || (p.turnedAt && !p.zdiedAt)) return { code: 'ZOMBIE' };
  if (p.biteEnd > W.t) return { code: 'BITTEN', timer: p.biteEnd - W.t, hidden: true };
  if (b.inf > 0) return { code: 'TRAPPED', detail: `${b.inf} infected inside` };
  if (b.barr > 0.3 || b.bang > 0) return { code: 'BARRICADED' };
  if (W.phase >= 2) return { code: 'HIDING' };
  return { code: 'SHELTERING' };
}
const causeText = (c) => ({ zombie: 'killed by the infected', headshot: 'shot', shot: 'shot', explosion: 'killed in an explosion', crush: 'hit by a vehicle', fire: 'died in a fire', collateral: 'caught in the crossfire', turn: 'turned' }[c] || 'died');

// ---------- per frame ----------
export function updateLife(rdt) {
  if (L.sel < 0) return;
  const p = P.get(L.sel); if (!p) { deselect(); return; }
  const loc = locate(p);
  const st = statusOf(p, loc);
  if (st.code !== p.stCode) {
    // the one you're watching just died or turned: the music stops
    if (p.stCode && (st.code === 'DECEASED' || st.code === 'ZOMBIE') && p.stCode !== 'DECEASED' && p.stCode !== 'ZOMBIE') musicLoss();
    p.stCode = st.code; p.stSince = W.t;
  }
  p.st_ = st;
  // camera follows
  if (L.follow && loc) {
    // zoom in once when following starts and once when they go indoors; after that the wheel is yours
    if (loc.inside && !L.inZoom) { L.inZoom = true; L.zoomTo = Math.min(cam.h, 70); }
    if (!loc.inside) L.inZoom = false;
    const h = L.zoomTo ? L.zoomTo : cam.h;
    if (L.zoomTo && Math.abs(cam.h - L.zoomTo) < 3) L.zoomTo = 0;
    cam.tx = { x: loc.x, z: loc.z, h: Math.max(h, 18) };
    W.director = false;
  }
  W.followAt = L.follow && loc ? { x: loc.x, z: loc.z, b: loc.inside ? loc.b || insideBuilding(loc.x, loc.z, 0) : null } : null;
  // ring + tag
  const x = loc ? loc.x : p.lx, z = loc ? loc.z : p.lz;
  if (x !== undefined) {
    ring.visible = !!loc; ring.position.set(x, 0.06, z);
    const pulse = 1 + Math.sin(W.t * 4) * 0.06; ring.scale.set(pulse, pulse, pulse);
    ringMat.color.setHex(st.code === 'ZOMBIE' ? 0xd2604a : st.code === 'BITTEN' ? 0xd3a650 : 0xeadfc8);
    pv.set(x, 2.3, z).project(RD.camera);
    if (pv.z < 1) {
      tag.style.display = 'block';
      tag.style.left = ((pv.x + 1) / 2) * canvas.clientWidth + 'px'; tag.style.top = ((1 - pv.y) / 2) * canvas.clientHeight + 'px';
      tag.className = 'ftag ' + (BADGE[st.code] || 'ok');
      tag.innerHTML = tagText(p, st);
    } else tag.style.display = 'none';
  }
  if (performance.now() - lastDossT > 250) renderDossier(false);
}
const mmss = (s) => { s = Math.max(0, s | 0); return `${String((s / 60) | 0).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
function tagText(p, st) {
  const nm = p.id.first;
  if (st.code === 'ZOMBIE') return `Was a ${p.id.job}`.replace(/^Was a (?=[aeiou])/i, 'Was an ');
  // game time spent in this state: sim seconds × clock rate
  const t = mmss((W.t - (p.stSince || W.t)) * W.clockRate);
  const bite = st.code === 'BITTEN' ? ` <b class="bt">${mmss(st.timer)} left</b>` : '';
  return `${nm}, ${st.code.toLowerCase()}${bite || (t === '00:00' ? '' : ` ${t}`)}`;
}

// what the AI model is thinking for this person (only when AI characters are on)
function aiBox(p, st) {
  if (!aiActive() || st.code === 'ZOMBIE' || st.code === 'DEAD') return '';
  const isResp = p.id.role > 0;
  if (!(L.sel === p.pid ? AI.follow : isResp ? AI.cops : AI.civs)) return '';
  const m = p.mind; if (!m) return '';
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  let body;
  if (m.aiAt !== undefined) {
    const ago = Math.max(0, Math.round(W.t - m.aiAt));
    body = `${m.aiThought ? `<div class="aith">“${esc(m.aiThought)}”</div>` : ''}${m.aiSay ? `<div class="aisay">Says: “${esc(m.aiSay)}”</div>` : ''}<div class="aich">Chose: <b>${LABEL[m.aiChoice] || m.aiChoice}</b> · ${ago}s ago</div>`;
  } else body = '<div class="aich">Waiting for the first answer…</div>';
  const status = m.aiPending ? '<span class="aiw">thinking…</span>' : m.aiNote ? `<span class="aiw">${m.aiNote}</span>` : '';
  return `<div class="daibox"><div class="aihd">AI MIND ${status}</div>${body}</div>`;
}

// ---------- dossier ----------
function bar(label, v0, v) {
  const d = v - v0, ds = d > 0 ? `<i class="up">+${d}</i>` : d < 0 ? `<i class="dn">${d}</i>` : '';
  return `<div class="dbar"><span>${label}</span><div class="trk"><div class="v0" style="width:${v0 * 10}%"></div><div class="v" style="width:${v * 10}%"></div></div><b>${v}</b>${ds}</div>`;
}
function bname(bi) { if (bi < 0) return '—'; const b = C.buildings[bi]; if (!b || !b.door) return '—'; return b.name ? `${b.name}` : locName(b.door.x, b.door.z); }
function startingGoal(p) {
  const id = p.id;
  if (id.role === 1) return 'On patrol when the calls started.';
  if (id.role === 2) return 'Called in with the tactical team.';
  if (id.role === 3) return 'Deployed with the National Guard.';
  const hh = household(p.pid);
  if (id.age < 15) return hh.length ? 'Wants to be home with family.' : 'Waiting to be picked up.';
  if (id.work >= 0 && (p.pid % 3)) return `On the way to work at ${bname(id.work)}.`;
  if (hh.length) return 'Trying to get home to family.';
  return 'Running errands downtown.';
}
function thoughtOf(p, st) {
  const id = p.id, f = id.first;
  const pool = {
    LIVING: W.phase === 0 ? ['Just another day.', 'Need to grab lunch before the shift.', 'Traffic is a mess again.'] : ['What are all the sirens about?', 'Something is wrong downtown.', 'Should I call home?'],
    SHELTERING: W.phase === 0 ? ['Five minutes inside, then back out.', 'Nice and cool in here.', 'Should text home.'] : W.phase <= 2 ? ['Is this a riot? The radio keeps saying riot.', 'Keep the TV on. Wait for news.', 'Stay away from the windows.'] : ['Stay inside. Lock the door.', 'They said the dead are walking. That can\'t be right.', 'How long until help comes?'],
    HIDING: ['Don\'t make a sound.', 'They\'ll pass. They have to pass.', 'Breathe slower.'],
    BARRICADED: ['Hold the door. Just hold it.', 'How long can we last in here?', 'Is the furniture going to be enough?'],
    TRAPPED: ['They\'re inside. They\'re inside.', 'Find another way out.', 'Please, not like this.'],
    PANICKING: ['Run. Just run.', 'Don\'t look back.', 'Where is everyone going?'],
    INJURED: ['It hurts. Keep moving.', 'I need help.', 'Can\'t put weight on it.'],
    BITTEN: ['It\'s just a scratch. It\'s just a scratch.', 'Nobody can know.', 'I feel cold.'],
    'ON DUTY': W.lethal ? ['Aim for the head.', 'Hold the line.', 'There\'s too many.'] : ['Rioters, probably on something.', 'Keep them back.', 'Where is the backup?'],
    EVACUATING: ['Get on the bus. Don\'t stop.', 'Almost there.'],
    'GOING INSIDE': ['Get inside. Lock it.', 'Is anyone in there?'],
    ZOMBIE: ['…', '(the noise…)', '(hungry)'],
    DECEASED: [''], EVACUATED: ['Made it out.'], ESCAPED: ['Made it out of the city.'], DETAINED: ['They saw the bite.'], GONE: [''],
  };
  const L2 = pool[st.code] || [''];
  const k = Math.floor((W.t / 14 + (p.pid % 7))) % L2.length;
  return L2[k];
}
// ---------- the dead ----------
const BACKSTORY = [
  'Nobody knows who they were. Found wandering near the freight yards before noon.',
  'One of the first. Came out of the hospital annex in a paper gown.',
  'Was sleeping rough under the Route 6 overpass. Nobody reported them missing.',
  'A delivery driver, by the uniform. The van is still running on 4th Street.',
  'Wearing a lanyard from the convention center. The badge is unreadable.',
];
function stimulusOf(p) {
  const i = p.slot;
  if (i === undefined || i < 0) {
    if (p.inB >= 0) { const b = C.buildings[p.inB]; return [`INSIDE ${bname(p.inB).toUpperCase()}`, b.occ > 0 ? `${b.occ} people still hiding in there` : 'Nothing left alive in there']; }
    return ['—', ''];
  }
  const m = A.mode[i];
  if (m === MD.ZT) return ['FEEDING ON SOMEONE', 'Pinned them down'];
  if (m === MD.ZC) { const t = A.tgt[i]; const d = t >= 0 ? Math.round(Math.hypot(A.x[t] - A.x[i], A.z[t] - A.z[i])) : 0; const who = t >= 0 && A.pid[t] >= 0 ? ident(A.pid[t]) : null; return ['PURSUING', who ? `${who.first}, ${who.age}, ${d} m ahead` : `${d} m`]; }
  if (m === MD.ZF) return ['FEEDING', ''];
  if (m === MD.ZD) { const b = C.buildings[A.nd[i]]; return ['BREAKING IN', b ? `${b.occ} people behind the door at ${locName(b.door.x, b.door.z)}` : '']; }
  if (m === MD.ZH) { const h = W.hordeById && W.hordeById.get(A.hord[i]); return ['DRIFTING WITH HORDE', h ? `${h.n} of them${h.field ? ' heading for ' + locName(h.tx, h.tz) : ''}` : '']; }
  if (m === MD.ZN) {
    const s = p.stim, d = Math.round(Math.hypot(A.gx[i] - A.x[i], A.gz[i] - A.z[i]));
    if (p.pull && (!s || W.t - s.t > 8)) return [`PULLED TOWARD ${p.pull.toUpperCase()}`, `${d} m`];
    const k = s && W.t - s.t < 25 ? s.kind : 'noise';
    const word = { gunfire: 'GUNFIRE', explosion: 'AN EXPLOSION', siren: 'SIRENS', alarm: 'A CAR ALARM', light: 'HEADLIGHTS', fire: 'FIRELIGHT', engine: 'AN ENGINE', thrown: 'BREAKING GLASS', voice: 'VOICES', noise: 'A SOUND' }[k] || 'A SOUND';
    return [`DRAWN TO ${word} (${d}m)`, ''];
  }
  if (A.dorm[i] > 18) return ['DORMANT — WAITING FOR SOUND', `Still for ${Math.round((A.dorm[i] - 18) * W.clockRate / 60)} min`];
  return ['WANDERING', ''];
}
function zombieHtml(p, st) {
  if (st.code !== 'ZOMBIE' && !(p.turnedAt && st.code === 'DECEASED')) return '';
  const id = p.id;
  const [stim, sub2] = st.code === 'ZOMBIE' ? stimulusOf(p) : ['', ''];
  const origin = p.turnedAt ? '' : `<div class="dim">${BACKSTORY[p.pid % BACKSTORY.length]}</div>`;
  const reach = storyBonds(p).filter((b) => b.rel === 'family').map((b) => ident(b.pid).first);
  return `${st.code === 'ZOMBIE' ? `<div class="dsec">Current stimulus</div><div class="stim">${stim}</div>${sub2 ? `<div class="dim">${sub2}</div>` : ''}` : ''}
    <div class="dsec">Former life</div>
    <div class="dkv"><span>Was</span><b>${id.name}, ${id.age}, ${id.job}</b></div>
    ${p.bitClock ? `<div class="dkv"><span>Bitten</span><b>${p.bitClock} · ${p.bitWhere}</b></div>` : ''}
    ${p.turnClock ? `<div class="dkv"><span>Turned</span><b>${p.turnClock} · ${p.turnWhere}</b></div>` : p.turnedIn >= 0 ? `<div class="dkv"><span>Turned</span><b>inside ${bname(p.turnedIn)}</b></div>` : ''}
    <div class="dkv"><span>Chased</span><b>${p.zChase || 0}</b></div>
    <div class="dkv"><span>Bitten since</span><b>${p.zBit || 0}</b></div>
    <div class="dkv"><span>Walked</span><b>${((p.zDist || 0) / 1000).toFixed(2)} km</b></div>
    ${reach.length ? `<div class="dkv"><span>Was trying to reach</span><b>${reach.join(', ')}</b></div>` : ''}
    ${origin}`;
}
// ---------- end card ----------
function endCard(p, st) {
  const over = ['DECEASED', 'EVACUATED', 'ESCAPED', 'DETAINED', 'GONE'].includes(st.code);
  if (!over) return '';
  if (!p.endClock) { p.endClock = clockStr(); p.endT = W.t; }
  const id = p.id;
  const start = W.outbreakClock !== undefined && W.outbreakClock >= 0 ? W.outbreakClock : 13.25 * 3600;
  const endC = W.clock - (W.t - p.endT) * W.clockRate;
  const mins = Math.max(0, Math.round((endC - start) / 60));
  const lasted = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins} min`;
  const big = (p.big || []).filter((l) => /Chose|Found|Bitten|Turned|Put one|Close call|Left|hid/.test(l.text)).slice(-4);
  const reach = storyBonds(p).filter((b) => b.rel === 'family' && !(p.mind && p.mind.met && p.mind.met[b.pid]));
  const ch = ['nerve', 'fitness', 'skill', 'empathy'].filter((k) => p.st[k] !== p.st0[k]).map((k) => `${k[0].toUpperCase() + k.slice(1)} ${p.st0[k]} → ${p.st[k]}`);
  const head = st.code === 'DECEASED' ? (p.turnedAt ? 'Put down' : 'Died') : st.code === 'EVACUATED' ? 'Made it out' : st.code === 'ESCAPED' ? 'Escaped the city' : st.code === 'DETAINED' ? 'Detained' : 'Lost track';
  return `<div class="endcard"><div class="eh">${head} · ${p.endClock}</div>
    <div class="eb">${id.first} lasted <b>${lasted}</b> into the outbreak.</div>
    ${big.length ? `<div class="el">${big.map((l) => `<div><i>${l.clock}</i> ${l.text}</div>`).join('')}</div>` : ''}
    ${reach.length ? `<div class="eb">Was trying to reach ${reach.map((b) => `<a data-act="jump" data-pid="${b.pid}">${ident(b.pid).first}</a>`).join(', ')}.</div>` : ''}
    ${ch.length ? `<div class="eb dim">${ch.join(' · ')}</div>` : ''}
    <div class="eb dim">Follow someone they knew below, or <a data-act="newdice">run the day again with new dice</a>.</div></div>`;
}
function nbar(label, v, cls) {
  v = Math.max(0, Math.min(1, v));
  return `<div class="nbar ${cls || ''}"><span>${label}</span><div class="trk"><div class="v" style="width:${Math.round(v * 100)}%"></div></div><b>${Math.round(v * 100)}</b></div>`;
}
function needsHtml(p, st) {
  if (['ZOMBIE', 'DECEASED', 'GONE', 'EVACUATED', 'ESCAPED', 'DETAINED'].includes(st.code)) return '';
  const m = mind(p), i = p.slot;
  const hp = i >= 0 ? A.hp[i] / 100 : 1, sta = i >= 0 ? A.stam[i] : 1;
  const fear = i >= 0 ? Math.max(A.fear[i], A.panic[i] * 0.8) : m.scared;
  return `<div class="dsec">Needs</div><div class="needs">${nbar('Health', hp, hp < 0.5 ? 'bad' : '')}${nbar('Stamina', sta)}${nbar('Fear', fear, 'fear')}${nbar('Supplies', m.sup, m.sup < 0.3 ? 'bad' : '')}${nbar('Worry', m.worry, 'worry')}${nbar('Noise', m.noise, 'noise')}</div>`;
}
function optionsHtml(p, st) {
  if (['ZOMBIE', 'DECEASED', 'GONE', 'EVACUATED', 'ESCAPED', 'DETAINED'].includes(st.code)) return '';
  const m = mind(p);
  if (!m.opts) return '<div class="dsec">Options</div><div class="dim">Thinking…</div>';
  const ago = Math.round((W.t - m.decidedT) * W.clockRate / 60);
  const rows = m.opts.map((o) => `<div class="opt ${o === m.pick ? 'pick' : ''}"><i>${o === m.pick ? '▶' : ''}</i><span>${o.label}</span><div class="trk"><div class="v" style="width:${o.pct}%"></div></div><b>${o.pct}%</b></div>`).join('');
  const narrowed = m.opts.length < 3 && (p.st.nerve <= 5) ? '<div class="dim">Too scared to think it through.</div>' : '';
  return `<div class="dsec">Options <i>rolled ${m.roll.toFixed(2)} · ${ago < 1 ? 'just now' : ago + ' min ago'}</i></div><div class="opts">${rows}</div>${narrowed}`;
}
function logHtml(p) {
  if (!p.log.length) return '';
  const rows = p.log.slice(-60).reverse().map((l) => `<div class="lg ${l.big ? 'big' : ''}"><i>${l.clock}</i> ${l.text}</div>`).join('');
  return `<div class="dsec">Story</div><div class="dlog">${rows}</div>`;
}
function bondsOf(p) {
  if (!p.bonds) {
    const hh = household(p.pid).slice(0, 4).map((pid) => ({ pid, rel: 'family' }));
    p.bonds = hh.concat(contacts(p.pid).slice(0, 2));
  }
  return p.bonds;
}
function bondStatus(pid) {
  const q = P.get(pid);
  const i = slotOf(pid, A);
  if (i >= 0) return A.st[i] === ST.ZOMBIE ? ['turned', 'zom'] : A.st[i] === ST.CORPSE ? ['dead', 'dead'] : ['out on the streets', 'ok'];
  if (q && q.gone) return [q.gone.toLowerCase(), 'evac'];
  if (q && (q.diedAt || q.turnedAt)) return [q.turnedAt ? 'turned' : 'dead', q.turnedAt ? 'zom' : 'dead'];
  const bi = insideOf(pid);
  if (bi >= 0) { const b = C.buildings[bi]; return [b.inf > 0 && b.occ === 0 ? `last known: ${bname(bi)}` : `inside ${bname(bi)}`, b.inf > 0 ? 'warn' : 'ok']; }
  return ['out of contact', 'gry'];
}

export function renderDossier(force) {
  lastDossT = performance.now();
  if (L.sel < 0) return;
  const p = P.get(L.sel); if (!p) return;
  const id = p.id, st = p.st_ || { code: 'LIVING' };
  const role = id.role ? '' : '';
  const badge = `<span class="badge ${BADGE[st.code] || 'ok'}">${st.code}${st.code === 'BITTEN' ? ' ' + mmss(st.timer) : ''}</span>`;
  const strip = `Living <b>${((S.street || 0) + (S.indoor || 0) + (S.responders || 0)).toLocaleString()}</b>, infected <b class="r">${((S.zombies || 0) + (S.indoorZ || 0)).toLocaleString()}</b>, dead <b>${(W.stats.killed || 0).toLocaleString()}</b>`;
  const s = p.st, s0 = p.st0;
  const bonds = storyBonds(p).map((bd) => {
    const q = ident(bd.pid); const [txt, cls] = bondStatus(bd.pid);
    const rel = bd.rel === 'family' ? relWord(p.pid, bd.pid).toLowerCase() : bd.rel;
    const tr = Math.round(bd.trust);
    return `<div class="bond" data-act="jump" data-pid="${bd.pid}"><span>${q.first} ${q.last}<i>${rel} · ${q.age}</i><em class="tr" title="Trust ${tr}/10">${'●'.repeat(Math.ceil(tr / 2))}${'○'.repeat(5 - Math.ceil(tr / 2))}</em></span><b class="${cls}">${txt}</b></div>`;
  }).join('') || '<div class="dim">Lives alone. Nobody to look for.</div>';
  const zombie = st.code === 'ZOMBIE';
  const where2 = p.inB >= 0 ? `Inside ${bname(p.inB)}` : p.lx !== undefined ? `Near ${locName(p.lx, p.lz)}` : '';
  const prevBody = doss.querySelector('.dbody'), keepScroll = prevBody ? prevBody.scrollTop : 0;
  doss.innerHTML = `
    <div class="dstrip">${strip}</div>
    <div class="dhead">
      <div><div class="dname">${id.name}</div><div class="dsub">${id.age} · ${zombie ? 'formerly ' : ''}${id.job}</div></div>
      <div class="dbtns"><button data-act="follow" class="${L.follow ? 'on' : ''}">${L.follow ? 'Following' : 'Follow'}</button><button data-act="fold" title="Collapse">▾</button><button data-act="close" title="Close (Esc)">✕</button></div>
    </div>
    <div class="drow">${badge}<span class="dwhere">${where2}</span></div>
    ${st.code === 'BITTEN' && st.hidden ? '<div class="dwarn">Hiding the bite. Nobody else knows.</div>' : ''}
    ${(() => { const th = thought(p, st); return th ? `<div class="dthought">“${th}”</div>` : ''; })()}
    ${aiBox(p, st)}
    <div class="dbody">
      <div class="dsec">Profile</div>
      <div class="dkv"><span>Home</span><b>${id.home >= 0 ? bname(id.home) : 'out of town'}</b></div>
      ${id.work >= 0 ? `<div class="dkv"><span>Work</span><b>${bname(id.work)}</b></div>` : ''}
      <div class="dkv"><span>Started the day</span><b>${startingGoal(p)}</b></div>
      <div class="dkv"><span>Good at</span><b>${id.skill}</b></div>
      <div class="dtraits">${id.traits.map((t) => `<span>${t}</span>`).join('')}</div>
      <div class="dsec">Stats <i>(start ▏now)</i></div>
      ${bar('Nerve', s0.nerve, s.nerve)}${bar('Fitness', s0.fitness, s.fitness)}${bar(`Skill`, s0.skill, s.skill)}${bar('Empathy', s0.empathy, s.empathy)}
      ${endCard(p, st)}
      ${zombieHtml(p, st)}
      ${needsHtml(p, st)}
      ${optionsHtml(p, st)}
      <div class="dsec">People they care about</div>
      ${bonds}
      ${logHtml(p)}
    </div>`;
  const nb = doss.querySelector('.dbody'); if (nb) nb.scrollTop = keepScroll;
}

// ---------- featured people: who's worth watching right now ----------
let featT = 0;
export function updateFeatured(force) {
  if (!force && performance.now() - featT < 4000) return;
  featT = performance.now();
  const prev = new Set((L.feat || []).map((f) => f.pid));
  const surv = [], zom = [];
  for (let i = 0; i < A.n; i++) {
    const s = A.st[i], pid = A.pid[i];
    if (pid < 0 || (s !== ST.ALIVE && s !== ST.ZOMBIE)) continue;
    if (A.entT[i] > 0) continue;
    const p = P.get(pid);
    let sc = 0, why = '';
    const bump = (v, w) => { if (v > sc) why = w; sc += v; };
    if (s === ST.ALIVE) {
      if (A.bite[i] > 0) bump(A.hid[i] ? 6 : 4, A.hid[i] ? 'Secretly bitten' : 'Bitten');
      let zn = 0; zgrid.query(A.x[i], A.z[i], 14, (j) => { if (A.st[j] === ST.ZOMBIE) zn++; });
      if (zn) bump(2.5 + Math.min(3, zn * 0.4), zn > 4 ? 'Surrounded' : 'In danger');
      if (A.weap[i] && A.role[i] === RO.CIV) bump(3, 'Armed civilian');
      if (p && p.deserted) bump(4, 'Deserted their post');
      if (p && p.mind && p.mind.opts && p.mind.opts[0].pct < 60 && (p.mind.lastFear || 0) > 0.55) bump(2, 'Torn about what to do');
      if (p && p.mind && p.mind.with >= 0) bump(2.5, 'Reunited with family');
      if (p && p.mind && p.mind.choice === 'FAMILY') bump(3, 'Looking for family');
      if (A.downT[i] > 0) bump(3, 'Pinned down');
      if (A.role[i] !== RO.CIV && zn > 3) bump(1, 'Holding the line');
      if (sc < 2.5) continue;
      if (prev.has(pid)) sc += 2;
      surv.push({ pid, i, sc, why, kind: 'survivor' });
    } else {
      if (p && p.turnedAt && W.t - p.turnedAt < 90) bump(6, 'Just turned');
      if (p && p.turnedAt) bump(2, 'You knew them');
      if (A.mode[i] === MD.ZC) bump(2, 'Hunting');
      if (A.mode[i] === MD.ZH) bump(1.5, 'Drifting with a horde');
      if (A.mode[i] === MD.ZD) bump(2, 'Breaking in');
      if (sc < 1.5 || Math.random() < 0.6 && !prev.has(pid) && !(p && p.turnedAt)) continue;
      if (prev.has(pid)) sc += 2;
      zom.push({ pid, i, sc, why, kind: 'zombie' });
    }
  }
  // spread them out: no two featured people standing in the same spot
  const pickSpread = (arr, n) => {
    arr.sort((a, b) => b.sc - a.sc);
    const out = [];
    for (const c of arr) { if (out.length >= n) break; if (out.some((o) => (A.x[o.i] - A.x[c.i]) ** 2 + (A.z[o.i] - A.z[c.i]) ** 2 < 900)) continue; out.push(c); }
    return out;
  };
  // people followed earlier who are still alive indoors stay on the list
  const indoor = [];
  for (const p of P.values()) if (p.keep && !p.turnedAt && !p.diedAt && !p.gone && slotOf(p.pid, A) < 0 && insideOf(p.pid) >= 0) {
    const b = C.buildings[insideOf(p.pid)];
    if (b.inf > 0 || b.bang > 0) indoor.push({ pid: p.pid, i: -1, sc: 4, why: b.inf > 0 ? 'Trapped inside' : 'They\'re at the door', kind: 'survivor' });
  }
  const s4 = pickSpread(surv, 5 - Math.min(2, indoor.length)).concat(indoor.slice(0, 2));
  const z2 = pickSpread(zom, 2);
  L.feat = s4.concat(z2);
  W.featured = L.feat.map((f) => f.pid);
  for (const f of L.feat) { const p = track(f.pid, f.i >= 0 ? ROLE_ID(A.role[f.i]) : 0); p.keep = true; p.verbose = true; f.p = p; }
  renderFeatured();
}
export function featuredStep(dir) {
  updateFeatured(!L.feat || !L.feat.length);
  const F = L.feat || []; if (!F.length) return;
  let k = F.findIndex((f) => f.pid === L.sel);
  k = k < 0 ? (dir > 0 ? 0 : F.length - 1) : (k + dir + F.length) % F.length;
  select(F[k].pid, F[k].p ? F[k].p.role : 0);
}
export function findInteresting() { updateFeatured(true); const F = (L.feat || []).filter((f) => f.kind === 'survivor'); if (F.length) select(F[0].pid, F[0].p.role); else if (L.feat && L.feat.length) select(L.feat[0].pid, 0); }
function renderFeatured() {
  const el = document.getElementById('storyList'); if (!el) return;
  const row = (f) => { const id = f.p.id; return `<div class="frow ${f.pid === L.sel ? 'on' : ''}" data-pid="${f.pid}"><b>${f.kind === 'zombie' ? 'ex-' + id.job : id.first + ' ' + id.last}</b><span>${f.kind === 'zombie' ? id.first + ' · ' : id.age + ' · '}${f.why}</span></div>`; };
  const S2 = (L.feat || []).filter((f) => f.kind === 'survivor'), Z = (L.feat || []).filter((f) => f.kind === 'zombie');
  let alive = 0; for (const p of P.values()) if (p.keep && !p.turnedAt && !p.diedAt && !p.gone) alive++;
  el.innerHTML = `<div class="fh">Survivors worth following</div>${S2.map(row).join('') || '<div class="dim">Nobody stands out yet. Try again when things get going.</div>'}
    <div class="fh">Watch one of the infected</div>${Z.map(row).join('') || '<div class="dim">No infected yet.</div>'}
    <div class="dim" style="margin-top:8px">${alive} of the people you've watched are still alive</div>`;
}
