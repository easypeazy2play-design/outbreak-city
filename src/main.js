// Entry: camera controls, main loop, HUD.
import { seedRandom, freshDice } from './util.js';
import { initInteriors, useOf, layout, navOf, exitField } from './interiors.js';
import { updateHospital, resetHospital } from './hospital.js';
import { updateIndoor, resetIndoor, INS, arrive, ensure, comeIn, real } from './indoor.js';
import { breakDoor, igniteBuilding , KEPT } from './sim.js';
import { NAV, DET } from './sim.js';
import { B as BODIES } from './bodies.js';
import { GUNNER } from './humvee.js';
import { ACT } from './acts.js';
import { CH, CLIPS } from './chars.js';
import { debugClip } from './people.js';
import { updateUnrest, resetUnrest, formCrew, LOOT } from './unrest.js';
import { updateHumvees, resetHumvees } from './humvee.js';
import { updateCars, resetCars, CAR as CAR_ } from './cars.js';
import { updateActs, resetActs } from './acts.js';
import { updateFatigue } from './fatigue.js';
import { pumpAI } from './ai.js';
import { updateAICmd, resetAICmd } from './ai_cmd.js';
import { initAIUI } from './ai_ui.js';
import { resetWeather, updateWeather, initWeatherFx, drawWeatherFx, weatherLight, weatherLabel, calmNews } from './weather.js';
import { initWindows, updateWindows, winsOf, hitWindow } from './windows.js';
import { furnGeo } from './furniture.js';
import * as THREE from 'three';
import { buildCity, C, MAP, RP, locName } from './city.js';
import { W, CFG, PHASES, roofY, resetRates, daylight } from './state.js';
import { clamp, fmtClock, R } from './util.js';
import { initRender, buildStatic, buildDynamic, updateLighting, updateFlashes, updateScenery, updateSigns, renderPost, RD, U } from './render.js';
import { view, initCam, placeCamera, footprint, updateOpen, resetOpen } from './view.js';
import { makeVehicle, wreck as wreckV, kill, startEnter, knockDown, spawnResponder, spawnZombie, spawnCiv, resetSim, updateAgents, updateVehicles, updateWorldTick, updateBuildingsTick, updateFireFx, updateBarriers, A, ST, RO, S, V, MAXA, MAXV, explode } from './sim.js';
import { resetResponse, resetTimers, updateResponse, sendUnit, airstrike, infectAt, hordeAt, gasAt, skipTo, UNITS, barrierLineAt } from './response.js';
import { draw } from './draw.js';
import { initAudio, setListener, updateAudio, toggleMute, setVolume, audioState, SOUND_CREDITS } from './audio.js';
import { updateMusic, setMusicOn, setMusicVolume, musicState, MUSIC_CREDITS } from './music.js';
CFG.music = musicState().on; CFG.musicVol = musicState().vol;
import { BARS, addBarrier } from './barriers.js';
import { wornUI } from './worn.js';
import { castPatientZero, showOpening, closeOpening, updateP0Chip } from './opening.js';
import { updateDecay, resetDecay, pokeDecay, D as DECAY, decayAt } from './decay.js';
import { resetStages } from './scenery.js';
import { stations, liveStations } from './stations.js';
import { updateDirector, resetDirector, D as DIR } from './director.js';
import { updateStadium, resetStadium, openStadium } from './stadium.js';
import { updateTrek, resetTrek, GROUPS } from './trek.js';
import { updateBridges, resetBridges } from './bridges.js';
import { updateMoments, resetMoments, cause } from './moments.js';
import { updatePush, resetPush } from './push.js';
import { initEvents, toggleEvents, updateEvents, goingOn, runEvent, failText, EVENT_TOOLS } from './events_ui.js';
import { updateEscape, resetEscape, linkLines } from './escape.js';
import { updateHordes, resetHordes, addLure } from './hordes.js';
import { resetPlaces, updatePlaces, places } from './places.js';
import { resetRuin, updateRuin } from './ruin.js';
import { initFortCard, openFort, closeFort, updateFortCard, fortMarks } from './fortcard.js';
import { initMarks, updateMarks, signed } from './marks.js';
import { updateStrongholds, resetStrongholds, rescueAt, makeStronghold, help as helpFort } from './strongholds.js';
import * as FORT from './fort.js';
import { updateQuarantine, resetQuarantine } from './quarantine.js';
import { remember, settle, between, forgetPlaces } from './smooth.js';
import { initLife, updateLife, clickSelect, deselect, unfollow, select as selectPerson, updateFeatured, featuredStep, findInteresting, L as LIFE } from './life.js';
import { updateBrains, resetBrains } from './brain.js';
import { P as Pmap, ident } from './persons.js';

const $ = (id) => document.getElementById(id);
const canvas = $('c');
initRender(canvas);
const cam = { x: RP(5) + 40, z: RP(5) + 60, h: 190, tx: null };
initCam(cam);
const keys = {};
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();

function freshWorld() {
  forgetPlaces(); planned = 0;
  if (typeof deselect === 'function' && LIFE.sel >= 0) deselect();
  Object.assign(W, {
    t: 0, clock: 13.25 * 3600, phase: 0, phaseT: [null, null, null, null, null, null], phaseSimT: [0, 0, 0, 0, 0, 0],
    outbreakT: -1, lethal: false, headDoc: false, witnessed: false, calls: 0, events: [], noises: [], history: [], timeline: [],
    ended: null, lastCrash: null, fwCrashT: 0, standDown: false, spread: 0, hit: new Set(), trouble: [], skipped: false, tool: null, news: '', lastMsg: '', firstCall: null, endShown: false,
  });
  for (const k in W.stats) W.stats[k] = 0;
  if (CFG.tod === 'night') W.clock = 22 * 3600;
  W.clockRate = 12; resetRates();
  // same city seed = same city and the same people out on the street; the dice seed decides everything after
  if (!W.dice) W.dice = freshDice();
  seedRandom(CFG.seed * 104729 + 7);
  resetOpen();
  buildCity();
  buildStatic();
  buildDynamic(MAXA, MAXV);
  initInteriors(RD.dynGroup); initWindows(RD.dynGroup, furnGeo);
  resetTimers();
  resetResponse();
  resetQuarantine();
  seedRandom(CFG.seed * 104729 + 7); // the people of the city: same seed, same people, same places
  resetSim();
  resetHordes(); resetDirector(); resetDecay(); resetStages();
  resetStrongholds(); resetPlaces(); resetTrek(); resetBridges(); resetPush(); resetEscape(); resetMoments(); resetStadium(); resetRuin(); resetHospital(); resetIndoor(); resetWeather(); resetUnrest(); resetHumvees(); resetCars(); resetActs(); resetAICmd();
  resetBrains();
  W.featured = []; LIFE.feat = [];
  seedRandom(W.dice);
  { const sv = document.getElementById('seedV'), dv = document.getElementById('diceV'); if (sv) sv.textContent = CFG.seed; if (dv) dv.textContent = W.dice.toString(16).toUpperCase().padStart(8, '0'); }
  W.timeline.push({ clock: W.clock, text: 'An ordinary day in San Aurelio' });
  W.news = calmNews();
  if (castPatientZero()) { const b = W.p0plan.b; W.focusB = b; cam.x = (b.x0 + b.x1) / 2 - 9; cam.z = (b.z0 + b.z1) / 2; cam.h = clamp(Math.max(b.x1 - b.x0, b.z1 - b.z0) * 1.9, 46, 80); cam.tx = null; cam.yawTo = null; cam.flatTo = 0; W.paused = false; }
  showOpening();
}
function begin() {
  if (!W.hold) return; closeOpening(); startAudio(); W.p0T = W.t; const b = W.focusB; if (b) cam.tx = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, h: 92 };
}
wornUI();
initWeatherFx();
freshWorld();
initLife(canvas, cam);

// ---------------- sound ----------------
function startAudio() { initAudio().then(() => updSnd()); }
$('start').onclick = () => begin(); $('startBtn').onclick = (e) => { e.stopPropagation(); begin(); };
$('p0chip').onclick = () => { if (W.p0plan) selectPerson(W.p0plan.pid, 0); };
window.addEventListener('pointerdown', () => { if (!audioState().ready) startAudio(); }, { once: true });
function updSnd() { const s = audioState(); $('sndBtn').textContent = s.muted || !s.ready ? 'Sound off' : 'Sound on'; $('sndBtn').classList.toggle('on', s.ready && !s.muted); }
function updMus() { const m = musicState(); $('musBtn').textContent = m.on ? 'Music on' : 'Music off'; $('musBtn').classList.toggle('on', m.on); }
$('musBtn').onclick = (e) => { e.stopPropagation(); if (!audioState().ready) startAudio(); setMusicOn(!musicState().on); CFG.music = musicState().on; updMus(); };
updMus();
$('sndBtn').onclick = (e) => { e.stopPropagation(); if (!audioState().ready) { startAudio(); return; } toggleMute(); updSnd(); };
$('credits').innerHTML = ['Character animations: Universal Animation Library 1 & 2 by Quaternius (CC0), retargeted', 'More animations: obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. BVH conversion by Bruce Hahne (cgspeed)', 'Character mesh: three.js examples X Bot (Mixamo rig)', ...SOUND_CREDITS, ...MUSIC_CREDITS, 'Lettering: Barlow by Jeremy Tribby (SIL Open Font License)'].map((c) => `<div>${c}</div>`).join('');
let shotDecayT = performance.now();
function audioWorld(vx0, vz0, vx1, vz1) {
  let carsNear = 0, zn = null, zc = 0, fn = null, pc = 0, rc = 0, px = 0, pz = 0, rx = 0, rz = 0, ba = null, shotsIn = 0;
  for (const v of V) if ((v.kind === 'civ' || v.kind === 'fw') && v.sp > 2 && v.x > vx0 && v.x < vx1 && v.z > vz0 && v.z < vz1) carsNear++;
  const N = 160;
  for (let k = 0; k < N; k++) {
    const i = (Math.random() * A.n) | 0;
    if (A.x[i] < vx0 || A.x[i] > vx1 || A.z[i] < vz0 || A.z[i] > vz1) continue;
    if (A.st[i] === ST.ZOMBIE) { zc++; if (!zn) zn = { x: A.x[i], z: A.z[i] }; }
    else if (A.st[i] === ST.ALIVE && A.role[i] === RO.CIV) {
      const sp2 = A.vx[i] * A.vx[i] + A.vz[i] * A.vz[i];
      if (A.panic[i] > 0.7) { pc++; px += A.x[i]; pz += A.z[i]; if (!fn) fn = { x: A.x[i], z: A.z[i] }; }
      if (sp2 > 6) { rc++; rx += A.x[i]; rz += A.z[i]; }
      if (A.terr[i] > 0 && !ba) ba = { x: A.x[i], z: A.z[i] };
    } else if (A.st[i] === ST.ALIVE && A.fireT[i] > 0) shotsIn++;
  }
  const scale = A.n / N;
  // gunfire anywhere in the city, decaying over a few seconds
  const now = performance.now(), dtr = (now - shotDecayT) / 1000; shotDecayT = now;
  W.shotRate = (W.shotRate || 0) * Math.exp(-dtr / Math.max(0.5, 2.5 / Math.max(1, W.speed || 1)));
  const burning = [];
  for (const b of C.buildings) if (b.burn > 0 && b.x1 > vx0 - 50 && b.x0 < vx1 + 50 && b.z1 > vz0 - 50 && b.z0 < vz1 + 50) burning.push({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, m: 1 });
  for (const v of V) if (v.burn > 0 && v.x > vx0 - 30 && v.x < vx1 + 30 && v.z > vz0 - 30 && v.z < vz1 + 30) burning.push({ x: v.x, z: v.z, m: 0.6 });
  let alarmAt = null;
  for (const b of C.buildings) if ((b.inf > 0 && b.occ > 0 || b.burn > 0) && b.x1 > vx0 && b.x0 < vx1 && b.z1 > vz0 && b.z0 < vz1) { alarmAt = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 }; break; }
  return {
    vehicles: V, lures: W.lures, night: W.night, carsNear, zombieNear: zn, zombieCount: zc * scale, fleeNear: fn, burning, alarmAt, dots: cam.h > 430,
    panicCount: pc * scale, panicAt: pc ? { x: px / pc, z: pz / pc } : null, runCount: rc * scale, runAt: rc ? { x: rx / rc, z: rz / rc } : null,
    breathAt: ba, shotRate: W.shotRate, shotsInView: shotsIn, airRaid: W.phase >= 4 && !W.ended,
    sirensAll: V.reduce((n, v) => n + (v.siren && !v.wreck && v.state !== 'gone' ? 1 : 0), 0), phase: W.phase,
  };
}

// ---------------- input ----------------
function screenToWorld(px, py) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, RD.camera);
  return ray.ray.intersectPlane(ground, hit) ? { x: hit.x, z: hit.z } : null;
}
const place = () => placeCamera(cam, canvas.clientWidth, canvas.clientHeight);
const zoomBy = (f, px, py) => { // keep whatever is under the pointer under the pointer
  const a = screenToWorld(px, py); cam.h = clamp(cam.h * f, 14, 2300); place();
  const b = screenToWorld(px, py); if (a && b) { cam.x += a.x - b.x; cam.z += a.z - b.z; }
  cam.tx = null;
};
const turn = (a, p = 0) => { cam.yawTo = null; cam.yaw += a; cam.pitch = clamp(cam.pitch + p, 0.72, 1.35); };
let drag = null, pinch = null; const touches = new Map();
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  touches.set(e.pointerId, e);
  if (e.pointerType === 'touch' && touches.size === 2) { const [a, b] = [...touches.values()]; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), a: Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX) }; drag = null; return; }
  if (W.tool && e.button === 0) { const p = screenToWorld(e.clientX, e.clientY); if (p) useTool(W.tool, p.x, p.z); return; }
  drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, g: screenToWorld(e.clientX, e.clientY), turn: e.button === 2 || e.button === 1 || e.shiftKey, moved: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
  if (pinch && touches.size === 2) { // two fingers: zoom and turn
    const [a, b] = [...touches.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), an = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX);
    zoomBy(pinch.d / Math.max(20, d), (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    let q = an - pinch.a; q = Math.atan2(Math.sin(q), Math.cos(q)); turn(q); pinch = { d: Math.max(20, d), a: an }; return;
  }
  if (!drag) return;
  if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) { if (!drag.moved && !drag.turn) { W.director = false; updDirBtn(); unfollow(); } drag.moved = true; }
  if (!drag.moved) return;
  if (drag.turn) turn(-(e.clientX - drag.lx) * 0.006, (e.clientY - drag.ly) * 0.004);
  else {
    place(); const p = screenToWorld(e.clientX, e.clientY);
    if (p && drag.g) { cam.x += drag.g.x - p.x; cam.z += drag.g.z - p.z; place(); }
    cam.tx = null;
  }
  drag.lx = e.clientX; drag.ly = e.clientY;
});
const lift = (e) => {
  touches.delete(e.pointerId);
  if (pinch) { if (touches.size < 2) pinch = null; drag = null; return; }
  // a click (not a drag) on a person selects them
  if (e.type === 'pointerup' && drag && !drag.moved && e.button === 0 && !W.tool && !clickSelect(e.clientX, e.clientY)) { // or a stronghold: its card
    const p = screenToWorld(e.clientX, e.clientY), s = p && (W.strong || []).find((q) => !q.fallen && !q.done && p.x > q.b.x0 - 1 && p.x < q.b.x1 + 1 && p.z > q.b.z0 - 1 && p.z < q.b.z1 + 1); if (s) openFort(s);
  }
  drag = null;
};
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(Math.exp(clamp(e.deltaY, -240, 240) * 0.0012), e.clientX, e.clientY); }, { passive: false });
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (W.hold) { if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !['Shift', 'Tab', 'Control', 'Alt', 'Meta'].includes(e.key) && $('setPanel').style.display !== 'block') { begin(); e.preventDefault(); } return; }
  keys[e.key.toLowerCase()] = true;
  if (e.key === ' ') { W.paused = !W.paused; updSpeed(); e.preventDefault(); }
  if (e.key === '1') setSpeed(1); if (e.key === '2') setSpeed(2); if (e.key === '3') setSpeed(4); if (e.key === '4') setSpeed(8);
  if (e.key === 'Escape') { if (LIFE.sel >= 0 && !W.tool) { if (LIFE.follow) unfollow(); else deselect(); } setTool(null); closePanels(); }
  if (e.key.toLowerCase() === 'f') { W.director = !W.director; updDirBtn(); }
  if (e.key.toLowerCase() === 'o') overview(); if (e.key.toLowerCase() === 'b') toggleEvents();
  if (e.key.toLowerCase() === 'x') cycleXray();
  if (e.key.toLowerCase() === 'i') toggleUI('info'); if (e.key.toLowerCase() === 'h') document.body.classList.toggle('clean');
  if (e.key.toLowerCase() === 'z') turnTo(1); if (e.key.toLowerCase() === 'c') turnTo(-1);
  if (e.key.toLowerCase() === 'v') cam.flatTo = cam.flatTo ? 0 : 1;
  if (e.key === '[') featuredStep(-1); if (e.key === ']') featuredStep(1);
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

function turnTo(s) { cam.yawTo = (cam.yawTo ?? cam.yaw) + s * Math.PI / 4; }
function overview() {
  if (cam.h > 900) { cam.tx = { x: cam.x, z: cam.z, h: 190 }; }
  else cam.tx = { x: MAP / 2, z: MAP / 2, h: 2050 };
}

// ---------------- tools ----------------
const TOOLS = {
  infect: { label: 'Infect a person', hint: 'Click near a person to turn them.' },
  horde: { label: 'Drop a horde (12)', hint: 'Click to drop 12 infected.' },
  rescue: { label: 'Rooftop rescue (helicopter)', hint: 'Click a building with survivors to send a helicopter to lift them off the roof.' },
  lure: { label: 'Noise lure (car alarm)', hint: 'Click to set off a loud car alarm. Hordes come to the noise.' },
  patrol: { label: 'Police patrol', hint: 'Click where police should respond.' },
  swat: { label: 'SWAT team', hint: 'Click where SWAT should respond.' },
  heavy: { label: 'Heavy SWAT (armored)', hint: 'Click where Heavy SWAT should respond.' },
  guard: { label: 'National Guard squad', hint: 'Click where the Guard should deploy.' },
  mech: { label: 'Military Humvee (MG)', hint: 'Click where a Humvee with a roof gunner should deploy.' },
  air: { label: 'Airstrike', hint: 'Click a target. Collateral is likely.' },
  gas: { label: 'Gas leak', hint: 'Click near a building to start a gas leak.' },
  saw: { label: 'Police barricade line', hint: 'Click a street to block it with police sawhorses.' },
  fence: { label: 'Steel crowd fence', hint: 'Click a street to block it with steel crowd-control fences.' },
  jersey: { label: 'Concrete barriers', hint: 'Click a street to block it with concrete jersey barriers.' },
  ...EVENT_TOOLS,
};
function useTool(t, x, z) {
  if (EVENT_TOOLS[t]) { if (!runEvent(t, x, z)) { flashHint(failText(t)); return; } }
  else if (t === 'infect') infectAt(x, z, true);
  else if (t === 'horde') hordeAt(x, z, 12);
  else if (t === 'lure') addLure(x, z);
  else if (t === 'rescue') { if (!rescueAt(x, z)) flashHint('No survivors to lift off there.'); }
  else if (t === 'air') airstrike(x, z, true);
  else if (t === 'gas') gasAt(x, z);
  else if (t === 'saw' || t === 'fence' || t === 'jersey') barrierLineAt(t, x, z);
  else { sendUnit(t, x, z, 0); }
  if (!keys.shift) setTool(null);
}
function setTool(t) {
  W.tool = t;
  $('toolhint').style.display = t ? 'block' : 'none';
  if (t) $('toolhint').textContent = TOOLS[t].hint + '  (Esc to cancel, Shift-click to repeat)';
  canvas.style.cursor = t ? 'crosshair' : 'grab';
  updateEvents();
}

// ---------------- HUD wiring ----------------
function setSpeed(s) { W.speed = s; W.paused = false; updSpeed(); }
function updSpeed() {
  document.querySelectorAll('.spd').forEach((b) => b.classList.toggle('on', !W.paused && +b.dataset.s === W.speed));
  $('pause').classList.toggle('on', W.paused); $('play').classList.toggle('on', !W.paused);
}
$('pause').onclick = () => { W.paused = true; updSpeed(); };
$('play').onclick = () => { W.paused = false; updSpeed(); };
document.querySelectorAll('.spd').forEach((b) => (b.onclick = () => setSpeed(+b.dataset.s)));
function updDirBtn() { $('dirBtn').classList.toggle('on', W.director); }
$('dirBtn').onclick = () => { W.director = !W.director; updDirBtn(); };
$('globe').onclick = overview;
// numbers and extra buttons: hidden until asked for, and the choice is remembered
const ui = (() => { try { return JSON.parse(localStorage.getItem('sa-ui') || '{}'); } catch { return {}; } })();
function applyUI() { for (const k of ['info', 'more']) document.body.classList.toggle(k, !!ui[k]); $('infoBtn').classList.toggle('on', !!ui.info); $('moreBtn').classList.toggle('on', !!ui.more); $('moreBtn').textContent = ui.more ? 'Less' : 'More'; }
function toggleUI(k) { ui[k] = !ui[k]; try { localStorage.setItem('sa-ui', JSON.stringify(ui)); } catch { /* private window */ } applyUI(); }
$('infoBtn').onclick = () => toggleUI('info'); $('moreBtn').onclick = () => toggleUI('more'); applyUI();

initEvents({ root: $('events'), pick: (k) => setTool(W.tool === k ? null : k), go: (x, z) => { if (LIFE.follow) unfollow(); cam.tx = { x, z, h: Math.min(cam.h, 170) }; }, flash: (t) => flashHint(t), shown: (v) => $('spawnBtn').classList.toggle('on', v) });
const respMenu = $('respMenu');
PHASES.forEach((p, k) => {
  if (k === 0) return;
  const b = document.createElement('button'); b.innerHTML = `<b>${k}</b> ${p.name}<small>${p.sub}</small>`;
  b.onclick = () => { skipTo(k); respMenu.classList.remove('open'); };
  respMenu.appendChild(b);
});
$('spawnBtn').onclick = (e) => { e.stopPropagation(); respMenu.classList.remove('open'); toggleEvents(); };
$('respBtn').onclick = (e) => { e.stopPropagation(); respMenu.classList.toggle('open'); updRespMenu(); };
function updRespMenu() { [...respMenu.children].forEach((b, k) => b.classList.toggle('done', k + 1 <= W.phase)); }
const storyMenu = $('storyMenu');
$('storyBtn').onclick = (e) => { e.stopPropagation(); respMenu.classList.remove('open'); storyMenu.classList.toggle('open'); if (storyMenu.classList.contains('open')) updateFeatured(true); };
storyMenu.onclick = (e) => {
  e.stopPropagation();
  if (e.target.id === 'findBtn') { findInteresting(); storyMenu.classList.remove('open'); return; }
  const r = e.target.closest('.frow'); if (r) { const f = (LIFE.feat || []).find((q) => q.pid === +r.dataset.pid); selectPerson(+r.dataset.pid, f && f.p ? f.p.role : 0); storyMenu.classList.remove('open'); }
};
document.addEventListener('click', () => { respMenu.classList.remove('open'); storyMenu.classList.remove('open'); });

function closePanels() { document.querySelectorAll('.panel').forEach((p) => (p.style.display = 'none')); }
$('menuBtn').onclick = () => { closePanels(); $('menuPanel').style.display = 'block'; };
$('setBtn').onclick = () => { closePanels(); fillSettings(); $('setPanel').style.display = 'block'; };
initAIUI(closePanels);
document.querySelectorAll('.closeP').forEach((b) => (b.onclick = closePanels));
$('bannerGo').onclick = () => { const at = W.banner && W.banner.at; if (at) { if (LIFE.follow) unfollow(); cam.tx = { x: at.x, z: at.z, h: Math.min(cam.h, 170) }; } };
$('reportGo').onclick = $('restartBtn').onclick = () => { closePanels(); W.dice = freshDice(); freshWorld(); };
$('sameDiceBtn').onclick = () => { closePanels(); freshWorld(); };
LIFE.onOpen = closeFort;
LIFE.onNewDice = () => { W.dice = freshDice(); freshWorld(); };
$('reportClose').onclick = () => { $('report').style.display = 'none'; };

// settings
const SETTINGS = [
  ['pop', 'Street population at start', 'range', 800, 4500, 100, true],
  ['cars', 'Surface traffic (cars)', 'range', 60, 400, 10, true],
  ['zspeed', 'Infected speed', 'select', ['shamblers', 'mixed', 'runners']],
  ['brutal', 'Zombie strength (1 = old, 2 = hopeless)', 'range', 1, 2, 0.1],
  ['bite', 'Bite infection chance', 'range', 0.1, 1, 0.05],
  ['incubMin', 'Incubation min (s)', 'range', 5, 120, 5],
  ['incubMax', 'Incubation max (s)', 'range', 20, 300, 5],
  ['hidden', 'Chance bitten civilians hide it', 'range', 0, 1, 0.05],
  ['resp', 'Response delay (×)', 'range', 0.4, 3, 0.1],
  ['roe', 'Rules of engagement', 'select', ['auto', 'hold', 'lethal']],
  ['tod', 'Time of day', 'select', ['dynamic', 'midday', 'night']],
  ['weather', 'Weather', 'select', ['random', 'clear', 'rain', 'fog', 'heat']],
  ['darkness', 'Night darkness', 'select', ['real', 'dim', 'bright']],
  ['gas', 'Crash → gas leak chance', 'range', 0, 1, 0.05],
  ['hordeMax', 'Most hordes at once (0 = none)', 'range', 0, 20, 1],
  ['hordeSize', 'Biggest a horde can get', 'range', 30, 800, 10],
  ['wind', 'Santa Ana winds (fire spreads)', 'check'],
  ['airstrikes', 'Military may order airstrikes', 'check'],
  ['crowdFire', 'Soldiers may fire into crowds', 'check'],
  ['bridges', 'Military may demolish bridges', 'check'],
  ['autoP0', 'Random patient zero', 'check', null, null, null, true],
  ['seed', 'City seed', 'range', 1, 99, 1, true],
  ['quality', 'Graphics quality', 'select', ['auto', 'high', 'medium', 'low']],
  ['volume', 'Sound volume', 'range', 0, 1, 0.05],
  ['musicVol', 'Music volume', 'range', 0, 1, 0.05],
  ['music', 'Music', 'check'],
];
function fillSettings() {
  const box = $('setBody'); box.innerHTML = '';
  for (const [k, label, type, a, b, step, restart] of SETTINGS) {
    const row = document.createElement('label'); row.className = 'srow';
    const name = document.createElement('span'); name.textContent = label + (restart ? ' *' : ''); row.appendChild(name);
    let inp;
    if (type === 'range') {
      inp = document.createElement('input'); inp.type = 'range'; inp.min = a; inp.max = b; inp.step = step; inp.value = CFG[k];
      const val = document.createElement('em'); val.textContent = CFG[k];
      inp.oninput = () => { CFG[k] = +inp.value; val.textContent = inp.value; if (k === 'volume') setVolume(CFG.volume); if (k === 'musicVol') setMusicVolume(CFG.musicVol); };
      row.appendChild(inp); row.appendChild(val);
    } else if (type === 'select') {
      inp = document.createElement('select'); for (const o of a) { const op = document.createElement('option'); op.value = o; op.textContent = o; inp.appendChild(op); }
      inp.value = CFG[k]; inp.onchange = () => { CFG[k] = inp.value; if (k === 'quality') { if (inp.value === 'auto') { W.quality = 2; rung = 0; } applyQuality(); } };
      row.appendChild(inp);
    } else {
      inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!CFG[k]; inp.onchange = () => { CFG[k] = inp.checked; if (k === 'music') { setMusicOn(inp.checked); updMus(); } };
      row.appendChild(inp);
    }
    box.appendChild(row);
  }
}
$('applyRestart').onclick = () => { closePanels(); freshWorld(); };

// ---------------- HUD update ----------------
const radioEl = $('radioLog');
let lastRadio = 0, hudT = 0;
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const dayN = () => { const d = Math.floor(W.clock / 86400) + 1; return d > 1 && CFG.tod === 'dynamic' ? `Day ${d}, ` : ''; };
function dayLabel() {
  if (CFG.tod === 'midday') return 'Midday (fixed)'; if (CFG.tod === 'night') return 'Night (fixed)';
  const h = W.clock / 3600 % 24;
  return h < 5 ? 'Night' : h < 7 ? 'Dawn' : h < 11 ? 'Morning' : h < 13.5 ? 'Midday' : h < 16.5 ? 'Afternoon' : h < 18 ? 'Dusk' : 'Night';
}
const calm = (t) => (t === t.toUpperCase() ? t[0] + t.slice(1).toLowerCase() : t); // no shouting
function updateHud(dt) {
  { const wl = weatherLabel(); const ct = `${fmtClock(W.clock)}<small>${dayN() ? dayN() + dayLabel().toLowerCase() : dayLabel()}${wl ? ', ' + wl : ''}</small>`; if (ct !== W._ct) { W._ct = ct; $('clockT').innerHTML = ct; } }
  const ph = PHASES[W.phase];
  put($('phaseT'), W.ended || W.over ? calm((W.ended || W.over).title) : W.phase === 0 ? (W.outbreakT >= 0 ? 'Nobody has noticed yet' : 'Ordinary day') : ph.name);
  $('phaseT').style.color = W.ended ? (W.standDown ? '#b7c99a' : '#e98a72') : W.phase === 0 && W.outbreakT >= 0 ? '#e98a72' : ph.col;
  if (W.lastMsg !== W._msg) { W._msg = W.lastMsg; W._msgT = performance.now(); $('lastMsg').textContent = W.lastMsg || ''; }
  $('lastMsg').style.opacity = performance.now() - (W._msgT || 0) < 9000 ? 1 : 0;
  updateP0Chip();
  // radio
  if (W.radio.length !== lastRadio) {
    lastRadio = W.radio.length;
    radioEl.innerHTML = W.radio.slice(-8).map((r) => `<div class="r ${r.ch}"><i>${fmtClock(r.clock)}</i><b>${r.ch}</b> ${r.text}</div>`).join('');
    radioEl.scrollTop = 1e6;
  }
  const roe = CFG.roe === 'lethal' ? true : CFG.roe === 'hold' ? false : W.lethal;
  const allClear = W.ended && W.standDown;
  put($('st1'), allClear ? 'All clear' : W.ended ? 'Radio silent' : W.phase === 0 ? 'Dispatch ready' : W.phase >= 4 ? (W.phase >= 5 ? 'Military in command' : 'Guard in command') : 'Dispatch swamped');
  cls($('st1'), 'led ' + (allClear || W.phase === 0 ? 'g' : W.phase >= 4 || W.ended ? 'r' : 'a'));
  put($('st2'), !roe ? 'Weapons hold' : W.headDoc ? 'Aim for the head' : 'Weapons free');
  cls($('st2'), 'led ' + (!roe ? 'a' : 'r'));
  // banner
  const bn = $('banner');
  if (W.banner) { bn.style.display = 'block'; bn.style.opacity = Math.min(1, W.banner.t); put($('bannerT'), calm(W.banner.text)); put($('bannerS'), W.banner.sub); { const at = W.banner.at, far = at && (Math.abs(at.x - cam.x) + Math.abs(at.z - cam.z) > 90 || cam.h > 420); $('bannerGo').style.display = far ? '' : 'none'; } $('bannerT').style.color = W.ended && W.standDown ? '#b7c99a' : PHASES[W.phase].col; }
  else bn.style.display = 'none';
  hudT += dt;
  if (hudT > 0.3) {
    hudT = 0; updateEvents();
    const living = S.street + S.indoor + S.responders, zn = S.zombies + S.indoorZ;
    $('mini').innerHTML = `<b>${fmt(living)}</b> living` + (zn || W.phase ? ` · <b class="z">${fmt(zn)}</b> infected` : '');
    const rows = [
      ['Living (streets + indoors)', fmt(living)], ['On the streets', fmt(S.street)], ['Sheltering indoors', fmt(S.indoor)],
      ['Infected', fmt(S.zombies + S.indoorZ), 'red'], ['Bitten (incubating)', fmt(S.bitten), 'org'], ['Dead', fmt(W.stats.killed), 'gry'],
      ['Responders on foot', fmt(S.responders), 'blu'], ['Escaped the city', fmt(W.stats.escaped)], ['Evacuated by bus', fmt(W.stats.evacuated - (W.stats.airlifted || 0))], ['Airlifted from rooftops', fmt(W.stats.airlifted || 0)], ['Strongholds', (() => { const L = W.strong || []; const h = L.filter((s) => !s.fallen && !s.done).length, f = L.filter((s) => s.fallen).length; return L.length ? `${h} holding · ${f} fallen` : '—'; })(), 'grn'],
      ['In stadium shelter', fmt(S.sheltered)], ['Detained at checkpoints', fmt(W.stats.detained)], ['Checkpoint breaks / shot', `${W.stats.breaks || 0} / ${fmt(W.stats.crowdShot || 0)}`, 'org'], ['Raids on shelters', fmt(W.stats.raids || 0)], ['Killed by responders', fmt(W.stats.collateral), 'org'],
      ['Officers down / bitten', `${W.stats.copsDown} / ${W.stats.copsBitten}`], ['Headshots', fmt(W.stats.headshots)], ['Crashes', fmt(W.stats.crashes)],
      ['Police stations still answering', `${liveStations().length} / ${stations().length}`, 'blu'],
      ['Explosions', fmt(W.stats.explosions)], ['Buildings lost', fmt(W.stats.buildingsLost)], ['Bridges down', fmt(W.stats.bridgesDown)],
    ];
    $('fps').textContent = `${Math.round(fpsEma)} FPS · ${['low', 'med', 'high'][W.quality]}`;
    if (document.body.classList.contains('info')) $('statRows').innerHTML = rows.map(([a, b, c]) => `<div class="sr ${c || ''}"><span>${a}</span><b>${b}</b></div>`).join('');
    put($('ticker'), W.news || '');
    cls($('ticker'), W.newsMode || '');
    drawSpark();
    { const E = W.ended || W.over; if (E && W.endShown !== E.title && W.t > (E.t || 0)) { W.endShown = E.title; showReport(); } }
  }
}
function drawSpark() {
  const cv = $('spark'), g = cv.getContext('2d'), w = cv.width, h = cv.height;
  g.clearRect(0, 0, w, h);
  const H = W.history; if (H.length < 2) return;
  let mx = 1; for (const p of H) mx = Math.max(mx, p.alive, p.z);
  const line = (key, col) => { g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); H.forEach((p, k) => { const x = (k / (H.length - 1)) * w, y = h - (p[key] / mx) * (h - 4) - 2; k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); };
  line('alive', '#9db07f'); line('z', '#c9583f');
}
function showReport() {
  const E = W.ended || W.over; $('reportGo').style.display = E ? '' : 'none';
  const rec = W.phaseT[3] !== null && W.outbreakClock ? W.phaseT[3] - W.outbreakClock : null;
  const lines = [
    `Patient zero turned at ${W.outbreakClock ? fmtClock(W.outbreakClock) : '—'}.` + (rec !== null ? ` Officials admitted it ${rec >= 3600 ? `${Math.floor(rec / 3600)} h ` : ''}${Math.floor((rec % 3600) / 60)} min later.` : ' Officials never admitted it.'),
  ];
  const X = W.stats, nums = [['dead', X.killed, 1], ['turned', X.turned, 1], ['got out', X.escaped + X.evacuated], ['killed by responders', X.collateral], ['officers lost', X.copsDown], ['soldiers lost', X.soldiersDown], ['airstrikes', X.airstrikes], ['bridges destroyed', X.bridgesDown]];
  $('repTitle').textContent = calm(E.title); $('repSub').textContent = E.sub;
  $('repBody').innerHTML = lines.map((l) => `<p>${l}</p>`).join('') + `<div class="rnums">${nums.map(([k, n, r]) => `<div class="${r ? 'r' : ''}"><b>${fmt(n || 0)}</b>${k}</div>`).join('')}</div><h4>How it went</h4>` + W.timeline.map((t, k, L) => `${k && Math.floor(t.clock / 86400) > Math.floor(L[k - 1].clock / 86400) ? `<h4>Day ${Math.floor(t.clock / 86400) + 1}</h4>` : ''}<p><i>${fmtClock(t.clock)}</i>${calm(t.text).replace(' — ', ': ')}</p>`).join('');
  $('report').style.display = 'block';
}

// labels are slid into place, which costs the browser next to nothing; moving their left and top edges means a new layout every time
let VW = 1, VH = 1;
const at = (d, x, y) => { const X = Math.round(x * 2) / 2, Y = Math.round(y * 2) / 2; if (d._x !== X || d._y !== Y) { d._x = X; d._y = Y; d.style.translate = `${X}px ${Y}px`; } };
const show = (d, how) => { if (d._d !== how) { d._d = how; d.style.display = how; } }, put = (e, t) => { if (e._t !== t) { e._t = t; e.textContent = t; } }, cls = (e, c) => { if (e._c !== c) { e._c = c; e.className = c; } };
// speech bubbles
const bubbles = [];
for (let k = 0; k < 14; k++) { const d = document.createElement('div'); d.className = 'bub'; $('bubbles').appendChild(d); bubbles.push(d); }
const pv = new THREE.Vector3();
// notes never cover each other or the name tag of the person you follow: a new one goes on top of the pile
let notes = [];
function putNote(d) {
  const sx = ((pv.x + 1) / 2) * VW; let sy = ((1 - pv.y) / 2) * VH;
  for (let n = 0; n < 5; n++) { const q = notes.find(([x, y]) => Math.abs(x - sx) < 135 && Math.abs(y - sy) < 24); if (!q) break; sy = q[1] - 25; }
  notes.push([sx, sy]); at(d, sx, sy);
}
function updateBubbles(vx0, vz0, vx1, vz1) {
  let k = 0; notes = []; const tg = $('ftag'); if (tg && tg.style.display === 'block') notes.push([tg._x, tg._y + 4]);
  if (cam.h < 190) {
    for (let i = 0; i < A.n && k < bubbles.length; i++) {
      if (A.say[i] <= 0 || A.st[i] !== ST.ALIVE) continue;
      const x = A.x[i], z = A.z[i];
      if (x < vx0 || x > vx1 || z < vz0 || z > vz1) continue;
      pv.set(x, 2.4, z).project(RD.camera);
      const d = bubbles[k++];
      show(d, 'block'); put(d, A.sayT[i]);
      putNote(d);
      cls(d, 'bub ' + (A.role[i] === RO.CIV ? 'civ' : 'cop'));
    }
  }
  // drivers and loudspeakers
  if (cam.h < 190) for (const v of V) {
    if (k >= bubbles.length) break;
    if (!(v.sayUntil > W.t) || v.state === 'gone' || v.x < vx0 || v.x > vx1 || v.z < vz0 || v.z > vz1) continue;
    pv.set(v.x, 2.2, v.z).project(RD.camera);
    const d = bubbles[k++];
    show(d, 'block'); put(d, v.sayT);
    putNote(d);
    cls(d, 'bub ' + (v.kind === 'unit' ? 'cop' : 'civ'));
  }
  for (; k < bubbles.length; k++) show(bubbles[k], 'none');
}

// ---------------- quality / sizing ----------------
let lastW = 0, lastH = 0, lastPR = 0, fpsEma = 60, lowT = 0, highT = 0, rung = 0, quietT = 0, sinceUp = 99;
W.quality = 2;
function applyQuality() {
  const q = CFG.quality === 'high' ? 2 : CFG.quality === 'medium' ? 1 : CFG.quality === 'low' ? 0 : W.quality;
  W.quality = q;
  const size = q === 0 ? 1024 : 2048;
  if (RD.sun.shadow.mapSize.x !== size) { RD.sun.shadow.mapSize.set(size, size); if (RD.sun.shadow.map) { RD.sun.shadow.map.dispose(); RD.sun.shadow.map = null; } }
}
function pixelRatio() { const d = window.devicePixelRatio || 1; return CFG.quality === 'auto' ? Math.min(d, SHARP[rung][1]) : W.quality === 2 ? Math.min(d, 1.5) : W.quality === 1 ? 1 : 0.8; }
function sizeIfNeeded(w, h) {
  const pr = pixelRatio();
  if (w !== lastW || h !== lastH || pr !== lastPR) { RD.renderer.setPixelRatio(pr); RD.renderer.setSize(w, h, false); lastW = w; lastH = h; lastPR = pr; }
}
// [detail, sharpness] from best to plainest
const SHARP = [[2, 1.5], [2, 1.25], [1, 1.15], [1, 1], [0, 0.9], [0, 0.75]];
function autoQuality(rdt) {
  fpsEma = fpsEma * 0.95 + (1 / Math.max(rdt, 1e-3)) * 0.05;
  if (CFG.quality !== 'auto') return;
  // a little less sharp first, then plainer: small steps that keep it above fifty pictures a second. Only the drawing can be helped this way,
  // so nothing is given up while it's the city itself that is slow. A step up that didn't hold is not tried again for a good while
  const slow = fpsEma < (rung > 2 ? 40 : 50) && W.simMs < 0.6 * 1000 / fpsEma; quietT -= rdt; sinceUp += rdt;
  if (slow) { lowT += rdt; highT = 0; } else if (fpsEma > 57) { highT += rdt; lowT = 0; } else { lowT = 0; highT = 0; }
  if (lowT > (fpsEma < 30 ? 1.2 : 2.5) && rung < SHARP.length - 1) { rung++; lowT = 0; highT = 0; if (sinceUp < 30) quietT = 180; W.quality = SHARP[rung][0]; applyQuality(); }
  if (highT > 20 && quietT <= 0 && rung > 0) { rung--; highT = 0; lowT = 0; sinceUp = 0; W.quality = SHARP[rung][0]; applyQuality(); }
}

// ---------------- X-ray ----------------
const XR = ['auto', 'all', 'off'], XRL = { auto: 'See inside: point', all: 'See inside: all', off: 'See inside: off' };
W.xray = 'auto';
const mouse = { x: -1, y: -1, in: false };
canvas.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.in = true; });
canvas.addEventListener('pointerleave', () => { mouse.in = false; });
function cycleXray() { W.xray = XR[(XR.indexOf(W.xray) + 1) % XR.length]; $('xrayBtn').textContent = XRL[W.xray]; $('xrayBtn').classList.toggle('on', W.xray !== 'off'); }
$('xrayBtn').onclick = cycleXray;
function updateCut(dt) {
  let r = null;
  if (mouse.in && !(drag && drag.moved)) { ndc.set((mouse.x / VW) * 2 - 1, -(mouse.y / VH) * 2 + 1); ray.setFromCamera(ndc, RD.camera); r = ray.ray; }
  updateOpen(dt, { ray: r, follow: W.followAt, h: cam.h });
}
// labels over buildings with infected inside
const labels = [];
for (let k = 0; k < 14; k++) { const d = document.createElement('div'); d.className = 'blab'; $('bubbles').appendChild(d); labels.push(d); }
function updateLabels(vx0, vz0, vx1, vz1) {
  const list = [];
  if (cam.h < 1000) for (const b of C.buildings) {
    if (b.inf <= 0 || !b.door || signed(b)) continue;
    if (b.x1 < vx0 || b.x0 > vx1 || b.z1 < vz0 || b.z0 > vz1) continue;
    list.push(b);
  }
  list.sort((a, b) => b.inf - a.inf);
  let k = 0;
  const near = cam.h < 170; // from further off only the worst buildings are marked, with a bare number
  for (const b of list) {
    if (k >= labels.length || (cam.h > 300 && b.inf < 10)) break;
    const hy = b.shelter ? 20 : roofY(b.h) * (1 - (b.open || 0));
    pv.set((b.x0 + b.x1) / 2, hy + 1, (b.z0 + b.z1) / 2).project(RD.camera);
    const d = labels[k++];
    show(d, 'flex');
    const t = b.inf + (near ? `<em>${b.occ > 0 ? `inside, ${b.occ} trapped` : 'inside'}</em>` : ''); if (d._t !== t) { d._t = t; d.innerHTML = t; }
    at(d, ((pv.x + 1) / 2) * VW, ((1 - pv.y) / 2) * VH);
  }
  for (; k < labels.length; k++) show(labels[k], 'none');
}

initFortCard($('fort'), () => { if (LIFE.sel >= 0) deselect(); });
initMarks({ root: $('bubbles'), cam, canvas, go: (it) => { W.director = false; updDirBtn(); unfollow(); cam.tx = { x: it.x, z: it.z, h: Math.min(cam.h, it.kind === 'fort' ? 130 : 95) }; if (it.pick) it.pick(); } });
function onScreen(x, y, z) { pv.set(x, y, z).project(RD.camera); const sx = ((pv.x + 1) / 2) * VW, sy = ((1 - pv.y) / 2) * VH; return pv.z > 1 || sx < -30 || sy < -10 || sx > VW + 30 || sy > VH + 60 ? null : [sx, sy]; }
onScreen.raw = (x, y, z) => { pv.set(x, y, z).project(RD.camera); return pv.z > 1 ? null : [((pv.x + 1) / 2) * VW, ((1 - pv.y) / 2) * VH]; };
fortMarks.follow = (pid) => selectPerson(pid);
initFortCard.go = (m) => { W.director = false; updDirBtn(); cam.tx = { x: m.x, z: m.z, h: Math.min(cam.h, 70) }; m.pick(); };
function flashHint(t) { const h = $('toolhint'); h.style.display = 'block'; h.textContent = t; setTimeout(() => { if (!W.tool) h.style.display = 'none'; }, 2500); }
// the airstrike marker
const slabs = [];
for (let k = 0; k < 1; k++) { const d = document.createElement('div'); d.className = 'slab'; $('bubbles').appendChild(d); slabs.push(d); }
function updateStrongLabels(vx0, vz0, vx1, vz1) {
  let k = 0;
  if (W.strikeWarn) {
    pv.set(W.strikeWarn.x, 1, W.strikeWarn.z).project(RD.camera); const d = slabs[k++], t = '<span class="f">Airstrike</span><span class="t">planes inbound<em>clear the street</em></span>';
    show(d, 'block'); cls(d, 'slab strike' + (cam.h > 330 ? ' far' : '')); at(d, ((pv.x + 1) / 2) * VW, ((1 - pv.y) / 2) * VH); if (d._t !== t) { d._t = t; d.innerHTML = t; }
  }
  for (; k < slabs.length; k++) show(slabs[k], 'none');
}
// horde markers: how many, and which way they are going. The bigger the horde, the bigger the number.
const hlabs = [];
const HEADS = '<svg viewBox="0 0 24 17"><path d="M5 5.2a2.4 2.4 0 1 1 .1 0zM1 16c0-5 1.200-8.300 4-8.300 1.300 0 2.200.6 2.900 1.700-1.300 1.700-1.900 3.900-2 6.600zM19.200 5.800a2.400 2.400 0 1 1 .1 0zM18.200 16c-.1-2.700-.7-4.900-2-6.600.7-1 1.600-1.500 2.800-1.500 2.800 0 4 3.100 4 8.100zM11.300 5.600a3 3 0 1 1 1.500-.1zM7.400 16.600c0-6 1.500-9.300 4.700-9.300s4.700 3.300 4.700 9.300z"/></svg>';
for (let k = 0; k < 12; k++) { const d = document.createElement('div'); d.className = 'hlab'; d.innerHTML = `<div class="n">${HEADS}<b></b><i class="a"></i></div><div class="w"></div>`; $('bubbles').appendChild(d); hlabs.push({ d, n: d.querySelector('.n'), b: d.querySelector('b'), a: d.querySelector('.a'), w: d.querySelector('.w') }); }
const pv2 = new THREE.Vector3(), setT = (e, t) => { if (e._t !== t) { e._t = t; e.textContent = t; } };
function updateHordeLabels(vx0, vz0, vx1, vz1) {
  let k = 0; const placed = [], words = cam.h < 420;
  const hs = (W.hordes || []).filter((h) => !h.into && h.n >= 20).sort((a, b) => b.n - a.n);
  for (const h of hs) {
    if (k >= hlabs.length) break;
    if (h.x < vx0 - 20 || h.x > vx1 + 20 || h.z < vz0 - 20 || h.z > vz1 + 20) continue;
    pv.set(h.x, 5, h.z).project(RD.camera);
    const sx = ((pv.x + 1) / 2) * VW, sy = ((1 - pv.y) / 2) * VH - (cam.h < 200 ? 26 : 0);
    if (placed.some(([px, py]) => Math.abs(px - sx) < (words ? 120 : 62) && Math.abs(py - sy) < (words ? 46 : 28))) continue;
    placed.push([sx, sy]);
    const L = hlabs[k++], d = L.d;
    show(d, 'block'); at(d, sx, sy); { const f = Math.round(17 + Math.min(17, Math.sqrt(h.n) * 0.85)); if (L.f !== f) { L.f = f; L.n.style.fontSize = f + 'px'; } }
    const moving = h.field && !(h.dwell > 0); setT(L.b, String(h.n)); setT(L.w, !words ? '' : moving ? `to ${locName(h.tx, h.tz)}` : '');
    L.a.classList.toggle('off', !moving);
    if (moving) {
      pv2.set(h.tx, 2, h.tz).project(RD.camera);
      const tx = ((pv2.x + 1) / 2) * VW, ty = ((1 - pv2.y) / 2) * VH;
      { const r = Math.atan2(ty - sy, tx - sx).toFixed(1); if (L.r !== r) { L.r = r; L.a.style.transform = `rotate(${r}rad)`; } }
    }
  }
  for (; k < hlabs.length; k++) show(hlabs[k].d, 'none');
}

// ---------------- loop ----------------
let last = performance.now(), dirT = 0;
let errShown = 0, owed = 0, planned = 0, waited = 0;
// the rooms of a building are drawn up when somebody first goes in, and that takes a moment: in pictures with nothing else to think about,
// one is got ready ahead of time (a fight breaking into ten buildings at once used to stall the picture)
function planAhead() { const L = C.buildings; for (let n = 0; n < 40 && planned < L.length; n++) { const b = L[planned++]; if (real(b) && !b.lay && !b.arena) { layout(b); return; } } }
function simStep(dt) {
  remember();
  W.t += dt; W.clock += dt * W.clockRate; W.night = 1 - daylight();
  updateAgents(dt); updateVehicles(dt); updateWorldTick(dt); updateBarriers(dt); updateBuildingsTick(dt); updateIndoor(dt); updateDirector(dt); updateHordes(dt); updatePlaces(dt); updateTrek(dt); updateBridges(dt); updateMoments(dt); updatePush(dt); updateEscape(dt); updateStadium(dt); updateRuin(dt); updateStrongholds(dt); updateQuarantine(dt); updateWindows(dt); updateHospital(dt); updateWeather(dt); updateUnrest(dt); updateHumvees(dt); updateFatigue(dt); updateCars(dt); updateActs(dt); updateBrains(dt, W.camView, LIFE.sel, W.featured); updateResponse(dt); updateDecay(dt); updateAICmd(dt); pumpAI();
}
function frame(now) {
  requestAnimationFrame(frame);
  try { frameBody(now); } catch (e) {
    // never let one bad frame stop the city: log it, show it once, keep going
    console.error(e);
    W.errors = (W.errors || 0) + 1;
    if (performance.now() - errShown > 15000) { errShown = performance.now(); const t = $('toolhint'); if (t) { t.style.display = 'block'; t.textContent = 'Recovered from an error (please report): ' + String(e && e.message || e).slice(0, 120); setTimeout(() => { if (!W.tool) t.style.display = 'none'; }, 6000); } }
    last = now;
  }
}
function frameBody(now) {
  const rdt = Math.min(0.1, (now - last) / 1000); last = now;
  // keyboard pan
  const pan = cam.h * 1.1 * rdt;
  {
    const fx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0), fy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
    if (fx || fy) { const y = cam.vyaw || 0, c = Math.cos(y), n = Math.sin(y); unfollow(); cam.x += (fx * c + fy * n) * pan; cam.z += (fy * c - fx * n) * pan; cam.tx = null; }
  }
  if (keys.q || keys['-']) cam.h = clamp(cam.h * (1 + rdt * 1.5), 14, 2300); if (keys.e || keys['=']) cam.h = clamp(cam.h * (1 - rdt * 1.5), 14, 2300);
  if (cam.yawTo !== null) { const d = cam.yawTo - cam.yaw; if (Math.abs(d) < 0.004) { cam.yaw = cam.yawTo; cam.yawTo = null; } else cam.yaw += d * Math.min(1, rdt * 7); }
  cam.flat += clamp(cam.flatTo - cam.flat, -rdt * 2.2, rdt * 2.2);
  // following someone overrides the director
  updateLife(rdt);
  updateFeatured(false);
  // director: drift toward the most interesting recent event
  if (W.director && !LIFE.follow) {
    dirT -= rdt;
    if (dirT <= 0) {
      dirT = 6;
      let best = null, bs = 0;
      for (const e of W.events) { const s = e.w / (1 + (W.t - e.t) * 0.3); if (s > bs) { bs = s; best = e; } }
      if (best) cam.tx = { x: best.x, z: best.z, h: best.w > 6 ? 130 : 85 };
    }
  }
  if (W.hold) cam.yaw += rdt * 0.02;
  if (W.focusB && !W.hold && (W.t - (W.p0T || 0) > 75 || Math.hypot((W.focusB.x0 + W.focusB.x1) / 2 - cam.x, (W.focusB.z0 + W.focusB.z1) / 2 - cam.z) > 90)) W.focusB = null;
  if (cam.tx) {
    const k = Math.min(1, rdt * 1.6);
    cam.x += (cam.tx.x - cam.x) * k; cam.z += (cam.tx.z - cam.z) * k; cam.h += (cam.tx.h - cam.h) * k;
    if (Math.abs(cam.tx.h - cam.h) < 2 && Math.hypot(cam.tx.x - cam.x, cam.tx.z - cam.z) < 2 && !W.director) cam.tx = null;
  }
  cam.x = clamp(cam.x, -100, MAP + 100); cam.z = clamp(cam.z, -100, MAP + 100);
  // simulate
  const t0 = performance.now();
  if (!W.paused && !W.hold) {
    // the city moves on in steps of a thirtieth of a second (longer ones when it is sped up, or on a slow machine), however fast
    // the pictures come; smooth.js fills in between. If the steps can't keep up, time runs a little slower instead of the picture stalling
    const H = W.speed >= 4 ? 0.08 : W.speed >= 2 || fpsEma < 40 ? 0.05 : 1 / 30; owed += rdt * W.speed;
    const idle = owed < H; while (owed >= H) { simStep(H); owed -= H; if (performance.now() - t0 > 45 && owed >= H) { owed = 0; break; } }
    settle(); between(owed / H); if (idle || ++waited > 8) { waited = 0; planAhead(); }
  }
  W.simMs = W.simMs * 0.9 + (performance.now() - t0) * 0.1 || 0;
  // render
  VW = canvas.clientWidth; VH = canvas.clientHeight; const w = VW, h = VH; // read once: asking again after moving a label makes the browser lay the whole page out again
  W.camH = cam.h; W.camX = cam.x; W.camZ = cam.z; U.uTime.value = W.t;
  autoQuality(rdt);
  sizeIfNeeded(w, h);
  W.agentShadows = W.quality === 2 ? cam.h < 190 : W.quality === 1 ? cam.h < 130 : false; // from higher up a person's shadow is a pixel or two
  W.vehShadows = cam.h < (W.quality > 0 ? 420 : 200);
  placeCamera(cam, w, h); RD.camPitch = cam.vpitch;
  const F = footprint(cam), vx0 = F.x0, vx1 = F.x1, vz0 = F.z0, vz1 = F.z1;
  updateCut(rdt);
  updateScenery(F, cam.h); updateSigns(W.night);
  updateLighting(F.cx, F.cz, F.half); weatherLight(RD.sun, RD.hemi, RD.scene); drawWeatherFx(Math.min(0.1, rdt || 0.016), cam.h);
  const vdt = W.paused ? 0 : rdt * Math.min(W.speed, 2);
  if (!W.paused) updateFireFx(vdt, vx0, vz0, vx1, vz1);
  updateFlashes(vdt);
  draw(rdt, vx0, vz0, vx1, vz1);
  renderPost(RD.renderer, RD.scene, RD.camera);
  updateHud(rdt);
  updateBubbles(vx0, vz0, vx1, vz1);
  updateLabels(vx0, vz0, vx1, vz1);
  W.camView = { x0: vx0, z0: vz0, x1: vx1, z1: vz1, cx: cam.x, cz: cam.z, h: cam.h };
  updateHordeLabels(vx0, vz0, vx1, vz1);
  updateStrongLabels(vx0, vz0, vx1, vz1); updateMarks(onScreen, fortMarks(), linkLines()); updateFortCard();
  setListener(cam.x, cam.z, F.half, cam.h);
  if (!W.paused) updateAudio(rdt, audioWorld(vx0, vz0, vx1, vz1));
  {
    const S2 = S, living = S2.street + S2.indoor + S2.responders;
    if (W.phase === 0 && living > (W.pop0 || 0)) W.pop0 = living;
    const lr = W.radio.length ? W.radio[W.radio.length - 1] : null;
    if (lr && lr !== W._lastRadio) { W._lastRadio = lr; W._radioT = performance.now(); }
    updateMusic(rdt, { phase: W.phase, ended: !!W.ended, living, zombies: S2.zombies || 0, start: W.pop0 || 0, night: W.night, rain: W.rainK || 0, radioTalk: performance.now() - (W._radioT || 0) < 3500 });
  }
}
updSpeed();
requestAnimationFrame(frame);
window.__sendUnit = sendUnit; window.__decayAt = decayAt; window.__fort = { make: makeStronghold, open: openFort, help: helpFort, KEPT, plan: FORT.plan, F: FORT }; window.__BARS = BARS; window.__barLine = barrierLineAt; window.__setHide = (i, b) => { A.mode[i] = 3; A.tgt[i] = b; A.panic[i] = 0.5; }; window.__setZD = (i, b) => { A.mode[i] = 14; A.nd[i] = b; A.tm[i] = 60; }; window.__W = W; window.__S = S; window.__cam = cam; window.__A = A; window.__V = V; window.__C = C; window.__U = UNITS;
window.__RD = RD; window.__mkV = makeVehicle; window.__cause = cause; window.__runEvent = runEvent; window.__goingOn = goingOn; window.__events = toggleEvents; window.__UNITS = UNITS; window.__layout = layout; window.__nav = navOf; window.__exitF = exitField; window.__ensure = ensure; window.__ident = ident; window.__breakIn = (b, n) => { breakDoor(b); for (let k = 0; k < n; k++) { const i = spawnZombie(b.door.x, b.door.z); if (i >= 0) { comeIn(b, i); A.st[i] = 0; } } }; window.__DIR = DIR; window.__openStadium = openStadium; window.__arrive = arrive; window.__infectAt = (b, n) => { const sc = ensure(b); for (const c of sc.civ.slice(0, n)) c.bite = 0.5; }; window.__NAV = NAV; window.__DET = DET; window.__GROUPS = GROUPS; window.__ignite = igniteBuilding; window.__CH = VH; window.__CLIPS = CLIPS; window.__clipOf = debugClip; window.__INS = INS; window.__dbg = { CAR: CAR_, GUNNER, ACT, spawnResponder, spawnZombie, spawnCiv, RO, knockDown, startEnter, kill, BD: () => BODIES }; window.__skip = skipTo; window.__explode = explode; window.__horde = hordeAt; window.__lure = addLure; window.__CFG = CFG; window.__rescue = rescueAt; window.__LIFE = LIFE; window.__useOf = useOf; window.__CAR = CAR_; window.__horde = hordeAt; window.__wreck = wreckV; window.__music = musicState; window.__formCrew = formCrew; window.__LOOT = LOOT; window.__winsOf = winsOf; window.__hitWindow = hitWindow; window.__selP = (pid) => selectPerson(pid, 0); window.__P = Pmap; window.__THREE = THREE; window.__DECAY = DECAY; window.__DECAYT = pokeDecay; window.__RD = RD; window.__run = (sec, dt = 0.05) => { const t0 = performance.now(); for (let t = 0; t < sec; t += dt) simStep(dt); return performance.now() - t0; }; window.__stations = stations; window.__report = showReport;
