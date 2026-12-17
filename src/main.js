// Entry: camera controls, main loop, HUD.
import { seedRandom, freshDice } from './util.js';
import { initInteriors, useOf } from './interiors.js';
import { updateHospital, resetHospital } from './hospital.js';
import { updateUnrest, resetUnrest, formCrew, LOOT } from './unrest.js';
import { updateHumvees, resetHumvees } from './humvee.js';
import { updateCars, resetCars, CAR as CAR_ } from './cars.js';
import { updateActs, resetActs } from './acts.js';
import { updateFatigue } from './fatigue.js';
import { pumpAI } from './ai.js';
import { updateAICmd, resetAICmd } from './ai_cmd.js';
import { initAIUI } from './ai_ui.js';
import { resetWeather, updateWeather, initWeatherFx, drawWeatherFx, weatherLight, weatherLabel } from './weather.js';
import { initWindows, updateWindows, winsOf, hitWindow } from './windows.js';
import { furnGeo } from './furniture.js';
import * as THREE from 'three';
import { buildCity, C, MAP, RP, locName } from './city.js';
import { W, CFG, PHASES } from './state.js';
import { clamp, fmtClock, R } from './util.js';
import { initRender, buildStatic, buildDynamic, setCamera, updateLighting, updateFlashes, RD, U } from './render.js';
import { wreck as wreckV, kill, startEnter, knockDown, spawnResponder, spawnZombie, spawnCiv, resetSim, updateAgents, updateVehicles, updateWorldTick, updateBuildingsTick, updateFireFx, updateBarriers, A, ST, RO, S, V, MAXA, MAXV, explode } from './sim.js';
import { resetResponse, resetTimers, updateResponse, sendUnit, airstrike, infectAt, hordeAt, gasAt, skipTo, UNITS, barrierLineAt } from './response.js';
import { draw } from './draw.js';
import { initAudio, setListener, updateAudio, toggleMute, setVolume, audioState, SOUND_CREDITS } from './audio.js';
import { updateMusic, setMusicOn, setMusicVolume, musicState, MUSIC_CREDITS } from './music.js';
CFG.music = musicState().on; CFG.musicVol = musicState().vol;
import { BARS, addBarrier } from './barriers.js';
import { updateHordes, resetHordes, addLure } from './hordes.js';
import { updateStrongholds, resetStrongholds, rescueAt } from './strongholds.js';
import { updateQuarantine, resetQuarantine } from './quarantine.js';
import { initLife, updateLife, clickSelect, deselect, unfollow, select as selectPerson, updateFeatured, featuredStep, findInteresting, L as LIFE } from './life.js';
import { updateBrains, resetBrains } from './brain.js';
import { P as Pmap } from './persons.js';

const $ = (id) => document.getElementById(id);
const canvas = $('c');
initRender(canvas);
const cam = { x: RP(5) + 40, z: RP(5) + 60, h: 330, tx: null };
const keys = {};
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();

function freshWorld() {
  if (typeof deselect === 'function' && LIFE.sel >= 0) deselect();
  Object.assign(W, {
    t: 0, clock: 13.25 * 3600, phase: 0, phaseT: [null, null, null, null, null, null], phaseSimT: [0, 0, 0, 0, 0, 0],
    outbreakT: -1, lethal: false, headDoc: false, witnessed: false, calls: 0, events: [], noises: [], history: [], timeline: [],
    ended: null, lastCrash: null, fwCrashT: 0, standDown: false, tool: null, news: 'San Aurelio: sunny, 24°C. Downtown traffic moving normally.', lastMsg: '', firstCall: null, endShown: false,
  });
  for (const k in W.stats) W.stats[k] = 0;
  if (CFG.tod === 'night') W.clock = 22 * 3600;
  // same city seed = same city and the same people out on the street; the dice seed decides everything after
  if (!W.dice) W.dice = freshDice();
  seedRandom(CFG.seed * 104729 + 7);
  buildCity();
  buildStatic();
  buildDynamic(MAXA, MAXV);
  initInteriors(RD.dynGroup); initWindows(RD.dynGroup, furnGeo);
  resetTimers();
  resetResponse();
  resetQuarantine();
  seedRandom(CFG.seed * 104729 + 7); // the people of the city: same seed, same people, same places
  resetSim();
  resetHordes();
  resetStrongholds(); resetHospital(); resetWeather(); resetUnrest(); resetHumvees(); resetCars(); resetActs(); resetAICmd();
  resetBrains();
  W.featured = []; LIFE.feat = [];
  seedRandom(W.dice);
  { const sv = document.getElementById('seedV'), dv = document.getElementById('diceV'); if (sv) sv.textContent = CFG.seed; if (dv) dv.textContent = W.dice.toString(16).toUpperCase().padStart(8, '0'); }
  W.timeline.push({ clock: W.clock, text: 'Simulation start — normal city' });
}
initWeatherFx();
freshWorld();
initLife(canvas, cam);

// ---------------- sound ----------------
function startAudio() { initAudio().then(() => updSnd()); }
$('startBtn').onclick = () => { $('start').style.display = 'none'; startAudio(); };
window.addEventListener('pointerdown', () => { if (!audioState().ready) startAudio(); }, { once: true });
function updSnd() { const s = audioState(); $('sndBtn').textContent = s.muted || !s.ready ? '🔇 Sound' : '🔊 Sound'; $('sndBtn').classList.toggle('on', s.ready && !s.muted); }
function updMus() { const m = musicState(); $('musBtn').textContent = m.on ? '🎵 Music' : '🎵 Off'; $('musBtn').classList.toggle('on', m.on); }
$('musBtn').onclick = (e) => { e.stopPropagation(); if (!audioState().ready) startAudio(); setMusicOn(!musicState().on); CFG.music = musicState().on; updMus(); };
updMus();
$('sndBtn').onclick = (e) => { e.stopPropagation(); if (!audioState().ready) { startAudio(); return; } toggleMute(); updSnd(); };
$('credits').innerHTML = ['Character animations: Universal Animation Library 1 & 2 by Quaternius (CC0), retargeted', 'Character mesh: three.js examples X Bot (Mixamo rig)', ...SOUND_CREDITS, ...MUSIC_CREDITS].map((c) => `<div>${c}</div>`).join('');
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
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (W.tool && e.button === 0) { const p = screenToWorld(e.clientX, e.clientY); if (p) useTool(W.tool, p.x, p.z); return; }
  drag = { x: e.clientX, y: e.clientY, cx: cam.x, cz: cam.z, moved: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const r = canvas.getBoundingClientRect();
  const worldPerPx = (2 * cam.h * Math.tan((RD.camera.fov * Math.PI) / 360)) / r.height;
  cam.x = drag.cx - (e.clientX - drag.x) * worldPerPx;
  cam.z = drag.cz - (e.clientY - drag.y) * worldPerPx;
  if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) { drag.moved = true; W.director = false; updDirBtn(); unfollow(); }
  cam.tx = null;
});
canvas.addEventListener('pointerup', (e) => {
  // a click (not a drag) on a person selects them
  if (drag && !drag.moved && e.button === 0 && !W.tool) clickSelect(e.clientX, e.clientY);
  drag = null;
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const before = screenToWorld(e.clientX, e.clientY);
  const f = Math.exp(e.deltaY * 0.0012);
  cam.h = clamp(cam.h * f, 14, 2300);
  setCamera(cam.x, cam.z, cam.h, canvas.clientWidth, canvas.clientHeight);
  const after = screenToWorld(e.clientX, e.clientY);
  if (before && after) { cam.x += before.x - after.x; cam.z += before.z - after.z; }
  cam.tx = null;
}, { passive: false });
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  keys[e.key.toLowerCase()] = true;
  if (e.key === ' ') { W.paused = !W.paused; updSpeed(); e.preventDefault(); }
  if (e.key === '1') setSpeed(1); if (e.key === '2') setSpeed(2); if (e.key === '3') setSpeed(4); if (e.key === '4') setSpeed(8);
  if (e.key === 'Escape') { if (LIFE.sel >= 0 && !W.tool) { if (LIFE.follow) unfollow(); else deselect(); } setTool(null); closePanels(); }
  if (e.key.toLowerCase() === 'f') { W.director = !W.director; updDirBtn(); }
  if (e.key.toLowerCase() === 'o') overview();
  if (e.key.toLowerCase() === 'x') cycleXray();
  if (e.key === '[') featuredStep(-1); if (e.key === ']') featuredStep(1);
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

function overview() {
  if (cam.h > 900) { cam.tx = { x: cam.x, z: cam.z, h: 300 }; }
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
};
function useTool(t, x, z) {
  if (t === 'infect') infectAt(x, z, true);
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
  document.querySelectorAll('#spawnMenu button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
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

const spawnMenu = $('spawnMenu');
for (const [k, v] of Object.entries(TOOLS)) {
  const b = document.createElement('button'); b.textContent = v.label; b.dataset.t = k;
  b.onclick = () => { setTool(W.tool === k ? null : k); spawnMenu.classList.remove('open'); };
  spawnMenu.appendChild(b);
}
const respMenu = $('respMenu');
PHASES.forEach((p, k) => {
  if (k === 0) return;
  const b = document.createElement('button'); b.innerHTML = `<b>${k}</b> ${p.name}<small>${p.sub}</small>`;
  b.onclick = () => { skipTo(k); respMenu.classList.remove('open'); };
  respMenu.appendChild(b);
});
$('spawnBtn').onclick = (e) => { e.stopPropagation(); respMenu.classList.remove('open'); spawnMenu.classList.toggle('open'); };
$('respBtn').onclick = (e) => { e.stopPropagation(); spawnMenu.classList.remove('open'); respMenu.classList.toggle('open'); updRespMenu(); };
function updRespMenu() { [...respMenu.children].forEach((b, k) => b.classList.toggle('done', k + 1 <= W.phase)); }
const storyMenu = $('storyMenu');
$('storyBtn').onclick = (e) => { e.stopPropagation(); spawnMenu.classList.remove('open'); respMenu.classList.remove('open'); storyMenu.classList.toggle('open'); if (storyMenu.classList.contains('open')) updateFeatured(true); };
storyMenu.onclick = (e) => {
  e.stopPropagation();
  if (e.target.id === 'findBtn') { findInteresting(); storyMenu.classList.remove('open'); return; }
  const r = e.target.closest('.frow'); if (r) { const f = (LIFE.feat || []).find((q) => q.pid === +r.dataset.pid); selectPerson(+r.dataset.pid, f && f.p ? f.p.role : 0); storyMenu.classList.remove('open'); }
};
document.addEventListener('click', () => { spawnMenu.classList.remove('open'); respMenu.classList.remove('open'); storyMenu.classList.remove('open'); });

function closePanels() { document.querySelectorAll('.panel').forEach((p) => (p.style.display = 'none')); }
$('menuBtn').onclick = () => { closePanels(); $('menuPanel').style.display = 'block'; };
$('setBtn').onclick = () => { closePanels(); fillSettings(); $('setPanel').style.display = 'block'; };
initAIUI(closePanels);
document.querySelectorAll('.closeP').forEach((b) => (b.onclick = closePanels));
$('restartBtn').onclick = () => { closePanels(); W.dice = freshDice(); freshWorld(); };
$('sameDiceBtn').onclick = () => { closePanels(); freshWorld(); };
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
  ['hordeMax', 'Most hordes at once (0 = none)', 'range', 0, 12, 1],
  ['hordeSize', 'Biggest a horde can get', 'range', 30, 500, 10],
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
      inp.value = CFG[k]; inp.onchange = () => { CFG[k] = inp.value; if (k === 'quality') { if (inp.value === 'auto') W.quality = 2; applyQuality(); } };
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
function dayLabel() {
  if (CFG.tod === 'midday') return 'Midday (fixed)'; if (CFG.tod === 'night') return 'Night (fixed)';
  const h = W.clock / 3600 % 24;
  return h < 5 ? 'Night' : h < 7 ? 'Dawn' : h < 11 ? 'Morning' : h < 13.5 ? 'Midday' : h < 16.5 ? 'Afternoon' : h < 18 ? 'Dusk' : 'Night';
}
function updateHud(dt) {
  { const wl = weatherLabel(); $('clockT').textContent = fmtClock(W.clock) + ' ' + dayLabel() + (wl ? ' · ' + wl : ''); }
  const ph = PHASES[W.phase];
  $('phaseT').textContent = W.ended ? W.ended.title : W.phase === 0 ? (W.outbreakT >= 0 || W.p0 ? 'OUTBREAK IN PROGRESS — UNREPORTED' : 'NORMAL DAY') : ph.name;
  $('phaseT').style.color = W.ended ? (W.standDown ? '#5ce08a' : '#ff3b3b') : W.phase === 0 ? (W.p0 ? '#ff5a5a' : '#9fb3c8') : ph.col;
  $('lastMsg').textContent = W.lastMsg || '';
  // radio
  if (W.radio.length !== lastRadio) {
    lastRadio = W.radio.length;
    radioEl.innerHTML = W.radio.slice(-8).map((r) => `<div class="r ${r.ch}"><i>${fmtClock(r.clock)}</i><b>${r.ch}</b> ${r.text}</div>`).join('');
    radioEl.scrollTop = 1e6;
  }
  const roe = CFG.roe === 'lethal' ? true : CFG.roe === 'hold' ? false : W.lethal;
  const allClear = W.ended && W.standDown;
  $('st1').textContent = allClear ? 'ALL CLEAR' : W.ended ? 'COMMS LOST' : W.phase === 0 ? 'DISPATCH READY' : W.phase >= 4 ? (W.phase >= 5 ? 'MILITARY COMMAND' : 'GUARD COMMAND') : 'DISPATCH BUSY';
  $('st1').className = 'led ' + (allClear || W.phase === 0 ? 'g' : W.phase >= 4 || W.ended ? 'r' : 'a');
  $('st2').textContent = !roe ? 'WEAPONS HOLD' : W.headDoc ? 'HEADSHOTS ONLY' : 'WEAPONS FREE';
  $('st2').className = 'led ' + (!roe ? 'a' : 'r');
  // banner
  const bn = $('banner');
  if (W.banner) { bn.style.display = 'block'; bn.style.opacity = Math.min(1, W.banner.t); $('bannerT').textContent = W.banner.text; $('bannerS').textContent = W.banner.sub; $('bannerT').style.color = W.ended && W.standDown ? '#5ce08a' : PHASES[W.phase].col; }
  else bn.style.display = 'none';
  hudT += dt;
  if (hudT > 0.3) {
    hudT = 0;
    const living = S.street + S.indoor + S.responders;
    const rows = [
      ['Living (streets + indoors)', fmt(living)], ['On the streets', fmt(S.street)], ['Sheltering indoors', fmt(S.indoor)],
      ['Infected', fmt(S.zombies + S.indoorZ), 'red'], ['Bitten (incubating)', fmt(S.bitten), 'org'], ['Dead', fmt(W.stats.killed), 'gry'],
      ['Responders on foot', fmt(S.responders), 'blu'], ['Escaped the city', fmt(W.stats.escaped)], ['Evacuated by bus', fmt(W.stats.evacuated - (W.stats.airlifted || 0))], ['Airlifted from rooftops', fmt(W.stats.airlifted || 0)], ['Strongholds', (() => { const L = W.strong || []; const h = L.filter((s) => !s.fallen && !s.done).length, f = L.filter((s) => s.fallen).length; return L.length ? `${h} holding · ${f} fallen` : '—'; })(), 'grn'],
      ['In stadium shelter', fmt(S.sheltered)], ['Detained at checkpoints', fmt(W.stats.detained)], ['Checkpoint breaks / shot', `${W.stats.breaks || 0} / ${fmt(W.stats.crowdShot || 0)}`, 'org'], ['Raids on shelters', fmt(W.stats.raids || 0)], ['Killed by responders', fmt(W.stats.collateral), 'org'],
      ['Officers down / bitten', `${W.stats.copsDown} / ${W.stats.copsBitten}`], ['Headshots', fmt(W.stats.headshots)], ['Crashes', fmt(W.stats.crashes)],
      ['Explosions', fmt(W.stats.explosions)], ['Buildings lost', fmt(W.stats.buildingsLost)], ['Bridges down', fmt(W.stats.bridgesDown)],
    ];
    $('fps').textContent = `${Math.round(fpsEma)} FPS · ${['low', 'med', 'high'][W.quality]}`;
    $('statRows').innerHTML = rows.map(([a, b, c]) => `<div class="sr ${c || ''}"><span>${a}</span><b>${b}</b></div>`).join('');
    $('ticker').textContent = W.news || '';
    $('ticker').className = W.newsMode || '';
    drawSpark();
    if (W.ended && !W.endShown) { W.endShown = true; showReport(); }
  }
}
function drawSpark() {
  const cv = $('spark'), g = cv.getContext('2d'), w = cv.width, h = cv.height;
  g.clearRect(0, 0, w, h);
  const H = W.history; if (H.length < 2) return;
  let mx = 1; for (const p of H) mx = Math.max(mx, p.alive, p.z);
  const line = (key, col) => { g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); H.forEach((p, k) => { const x = (k / (H.length - 1)) * w, y = h - (p[key] / mx) * (h - 4) - 2; k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); };
  line('alive', '#4ade80'); line('z', '#ff4040');
}
function showReport() {
  const E = W.ended;
  const rec = W.phaseT[3] !== null && W.outbreakClock ? W.phaseT[3] - W.outbreakClock : null;
  const lines = [
    `Patient zero turned at ${W.outbreakClock ? fmtClock(W.outbreakClock) : '—'}.`,
    rec !== null ? `Officials recognized the infection ${Math.floor(rec / 3600)}h ${Math.floor((rec % 3600) / 60)}m later.` : 'The infection was never officially recognized.',
    `Dead: ${fmt(W.stats.killed)} · Turned: ${fmt(W.stats.turned)} · Killed by responders: ${fmt(W.stats.collateral)}`,
    `Escaped: ${fmt(W.stats.escaped)} · Evacuated: ${fmt(W.stats.evacuated)} · Detained: ${fmt(W.stats.detained)}`,
    `Officers down: ${W.stats.copsDown} · Soldiers down: ${W.stats.soldiersDown} · Airstrikes: ${W.stats.airstrikes} · Bridges destroyed: ${W.stats.bridgesDown}`,
  ];
  $('repTitle').textContent = E.title; $('repSub').textContent = E.sub;
  $('repBody').innerHTML = lines.map((l) => `<p>${l}</p>`).join('') + '<h4>Timeline</h4>' + W.timeline.map((t) => `<p><i>${fmtClock(t.clock)}</i> ${t.text}</p>`).join('');
  $('report').style.display = 'block';
}

// speech bubbles
const bubbles = [];
for (let k = 0; k < 14; k++) { const d = document.createElement('div'); d.className = 'bub'; $('bubbles').appendChild(d); bubbles.push(d); }
const pv = new THREE.Vector3();
function updateBubbles(vx0, vz0, vx1, vz1) {
  let k = 0;
  if (cam.h < 190) {
    for (let i = 0; i < A.n && k < bubbles.length; i++) {
      if (A.say[i] <= 0 || A.st[i] !== ST.ALIVE) continue;
      const x = A.x[i], z = A.z[i];
      if (x < vx0 || x > vx1 || z < vz0 || z > vz1) continue;
      pv.set(x, 2.4, z).project(RD.camera);
      const d = bubbles[k++];
      d.style.display = 'block'; d.textContent = A.sayT[i];
      d.style.left = ((pv.x + 1) / 2) * canvas.clientWidth + 'px'; d.style.top = ((1 - pv.y) / 2) * canvas.clientHeight + 'px';
      d.className = 'bub ' + (A.role[i] === RO.CIV ? 'civ' : 'cop');
    }
  }
  // drivers and loudspeakers
  if (cam.h < 190) for (const v of V) {
    if (k >= bubbles.length) break;
    if (!(v.sayUntil > W.t) || v.state === 'gone' || v.x < vx0 || v.x > vx1 || v.z < vz0 || v.z > vz1) continue;
    pv.set(v.x, 2.2, v.z).project(RD.camera);
    const d = bubbles[k++];
    d.style.display = 'block'; d.textContent = v.sayT;
    d.style.left = ((pv.x + 1) / 2) * canvas.clientWidth + 'px'; d.style.top = ((1 - pv.y) / 2) * canvas.clientHeight + 'px';
    d.className = 'bub ' + (v.kind === 'unit' ? 'cop' : 'civ');
  }
  for (; k < bubbles.length; k++) bubbles[k].style.display = 'none';
}

// ---------------- quality / sizing ----------------
let lastW = 0, lastH = 0, lastPR = 0, fpsEma = 60, lowT = 0, highT = 0, qualT = 0;
W.quality = 2;
function applyQuality() {
  const q = CFG.quality === 'high' ? 2 : CFG.quality === 'medium' ? 1 : CFG.quality === 'low' ? 0 : W.quality;
  W.quality = q;
  const size = q === 0 ? 1024 : 2048;
  if (RD.sun.shadow.mapSize.x !== size) { RD.sun.shadow.mapSize.set(size, size); if (RD.sun.shadow.map) { RD.sun.shadow.map.dispose(); RD.sun.shadow.map = null; } }
}
function pixelRatio() { return W.quality === 2 ? Math.min(window.devicePixelRatio || 1, 1.25) : W.quality === 1 ? 1 : 0.8; }
function sizeIfNeeded(w, h) {
  const pr = pixelRatio();
  if (w !== lastW || h !== lastH || pr !== lastPR) { RD.renderer.setPixelRatio(pr); RD.renderer.setSize(w, h, false); lastW = w; lastH = h; lastPR = pr; }
}
function autoQuality(rdt) {
  fpsEma = fpsEma * 0.95 + (1 / Math.max(rdt, 1e-3)) * 0.05;
  if (CFG.quality !== 'auto') return;
  if (fpsEma < 34) { lowT += rdt; highT = 0; } else if (fpsEma > 57) { highT += rdt; lowT = 0; } else { lowT = 0; highT = 0; }
  if (lowT > 3 && W.quality > 0) { W.quality--; lowT = 0; applyQuality(); }
  if (highT > 20 && W.quality < 2) { W.quality++; highT = 0; applyQuality(); }
}

// ---------------- X-ray ----------------
const XR = ['auto', 'all', 'off'], XRL = { auto: 'X-ray: cursor', all: 'X-ray: all', off: 'X-ray: off' };
W.xray = 'auto';
const mouse = { x: -1, y: -1, in: false };
canvas.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.in = true; });
canvas.addEventListener('pointerleave', () => { mouse.in = false; });
function cycleXray() { W.xray = XR[(XR.indexOf(W.xray) + 1) % XR.length]; $('xrayBtn').textContent = XRL[W.xray]; $('xrayBtn').classList.toggle('on', W.xray !== 'off'); }
$('xrayBtn').onclick = cycleXray;
function updateCut() {
  let r = 0, x = 0, z = 0;
  if (W.followCut && cam.h < 400) { x = W.followCut.x; z = W.followCut.z; r = clamp(cam.h * 0.3, 16, 60); }
  else if (W.xray === 'all' && cam.h < 1200) { r = 1e6; }
  else if (W.xray === 'auto' && mouse.in && !drag && cam.h < 340) {
    const p = screenToWorld(mouse.x, mouse.y);
    if (p) { x = p.x; z = p.z; r = clamp(cam.h * 0.3, 22, 80); }
  }
  U.uCut.value.set(x, z, r);
  RD.cutCircle = { x, z, r }; W.cutCircle = RD.cutCircle;
}
// labels over buildings with infected inside
const labels = [];
for (let k = 0; k < 14; k++) { const d = document.createElement('div'); d.className = 'blab'; $('bubbles').appendChild(d); labels.push(d); }
function updateLabels(vx0, vz0, vx1, vz1) {
  const list = [];
  if (cam.h < 1000) for (const b of C.buildings) {
    if (b.inf <= 0 || !b.door) continue;
    if (b.x1 < vx0 || b.x0 > vx1 || b.z1 < vz0 || b.z0 > vz1) continue;
    list.push(b);
  }
  list.sort((a, b) => b.inf - a.inf);
  let k = 0;
  for (const b of list) {
    if (k >= labels.length) break;
    const hy = b.shelter ? 20 : W.cap * (1 - Math.exp(-b.h / W.cap));
    pv.set((b.x0 + b.x1) / 2, hy + 1, (b.z0 + b.z1) / 2).project(RD.camera);
    const d = labels[k++];
    d.style.display = 'block';
    d.textContent = `☣ ${b.inf} infected inside` + (b.occ > 0 ? ` · ${b.occ} trapped` : '');
    d.style.left = ((pv.x + 1) / 2) * canvas.clientWidth + 'px'; d.style.top = ((1 - pv.y) / 2) * canvas.clientHeight + 'px';
  }
  for (; k < labels.length; k++) labels[k].style.display = 'none';
}

function flashHint(t) { const h = $('toolhint'); h.style.display = 'block'; h.textContent = t; setTimeout(() => { if (!W.tool) h.style.display = 'none'; }, 2500); }
// stronghold markers
const slabs = [];
for (let k = 0; k < 8; k++) { const d = document.createElement('div'); d.className = 'slab'; $('bubbles').appendChild(d); slabs.push(d); }
function updateStrongLabels(vx0, vz0, vx1, vz1) {
  let k = 0;
  for (const s of W.strong || []) {
    if (k >= slabs.length) break;
    const b = s.b;
    if (b.x1 < vx0 || b.x0 > vx1 || b.z1 < vz0 || b.z0 > vz1) continue;
    if ((s.fallen || s.done) && W.t - (s.endT ?? (s.endT = W.t)) > 40) continue;
    const hy = W.cap * (1 - Math.exp(-b.h / W.cap));
    pv.set((b.x0 + b.x1) / 2, hy + 2, (b.z0 + b.z1) / 2).project(RD.camera);
    const d = slabs[k++];
    d.style.display = 'block';
    d.style.left = ((pv.x + 1) / 2) * canvas.clientWidth + 'px'; d.style.top = ((1 - pv.y) / 2) * canvas.clientHeight + 'px';
    d.className = 'slab' + (s.fallen ? ' fell' : s.done ? ' done' : '');
    d.textContent = s.fallen ? `✝ ${s.name} — overrun` : s.done ? `✓ ${s.name} — evacuated (${s.saved})`
      : `⛨ ${s.name} · ${b.occ} survivors · ${s.armed} armed${s.out ? ' · OUT OF AMMO' : s.low ? ' · low ammo' : ''}${s.heli ? ' · ✈ rescue inbound' : ''}`;
  }
  for (; k < slabs.length; k++) slabs[k].style.display = 'none';
}
// horde markers: size and where they are heading, visible at any zoom
const hlabs = [];
for (let k = 0; k < 9; k++) { const d = document.createElement('div'); d.className = 'hlab'; d.innerHTML = '<i>➤</i><span></span>'; $('bubbles').appendChild(d); hlabs.push(d); }
const pv2 = new THREE.Vector3();
function updateHordeLabels(vx0, vz0, vx1, vz1) {
  let k = 0; const placed = [];
  const hs = (W.hordes || []).filter((h) => !h.into && h.n >= 20).sort((a, b) => b.n - a.n);
  for (const h of hs) {
    if (k >= hlabs.length) break;
    if (h.x < vx0 - 20 || h.x > vx1 + 20 || h.z < vz0 - 20 || h.z > vz1 + 20) continue;
    pv.set(h.x, 2, h.z).project(RD.camera);
    const sx = ((pv.x + 1) / 2) * canvas.clientWidth, sy = ((1 - pv.y) / 2) * canvas.clientHeight;
    if (placed.some(([px, py]) => Math.abs(px - sx) < 150 && Math.abs(py - sy) < 24)) continue;
    placed.push([sx, sy]);
    const d = hlabs[k++];
    d.style.display = 'flex'; d.style.left = sx + 'px'; d.style.top = sy + 'px';
    const moving = h.field && !(h.dwell > 0);
    d.lastChild.textContent = `HORDE · ${h.n}` + (moving ? ` → ${locName(h.tx, h.tz)}` : ' · milling');
    const ar = d.firstChild;
    if (moving) {
      pv2.set(h.tx, 2, h.tz).project(RD.camera);
      const tx = ((pv2.x + 1) / 2) * canvas.clientWidth, ty = ((1 - pv2.y) / 2) * canvas.clientHeight;
      ar.style.display = 'inline-block'; ar.style.transform = `rotate(${Math.atan2(ty - sy, tx - sx)}rad)`;
    } else ar.style.display = 'none';
    d.classList.toggle('big', h.n >= 200);
  }
  for (; k < hlabs.length; k++) hlabs[k].style.display = 'none';
}

// ---------------- loop ----------------
let last = performance.now(), dirT = 0;
let errShown = 0;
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
  if (keys.w || keys.a || keys.s || keys.d || keys.arrowup || keys.arrowdown || keys.arrowleft || keys.arrowright) unfollow();
  if (keys.w || keys.arrowup) { cam.z -= pan; cam.tx = null; } if (keys.s || keys.arrowdown) { cam.z += pan; cam.tx = null; }
  if (keys.a || keys.arrowleft) { cam.x -= pan; cam.tx = null; } if (keys.d || keys.arrowright) { cam.x += pan; cam.tx = null; }
  if (keys.q || keys['-']) cam.h = clamp(cam.h * (1 + rdt * 1.5), 14, 2300); if (keys.e || keys['=']) cam.h = clamp(cam.h * (1 - rdt * 1.5), 14, 2300);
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
      if (best) cam.tx = { x: best.x, z: best.z, h: clamp(best.w > 6 ? 170 : 110, 60, 400) };
    }
  }
  if (cam.tx) {
    const k = Math.min(1, rdt * 1.6);
    cam.x += (cam.tx.x - cam.x) * k; cam.z += (cam.tx.z - cam.z) * k; cam.h += (cam.tx.h - cam.h) * k;
    if (Math.abs(cam.tx.h - cam.h) < 2 && Math.hypot(cam.tx.x - cam.x, cam.tx.z - cam.z) < 2 && !W.director) cam.tx = null;
  }
  cam.x = clamp(cam.x, -100, MAP + 100); cam.z = clamp(cam.z, -100, MAP + 100);
  // simulate
  const t0 = performance.now();
  if (!W.paused) {
    const simDt = rdt * W.speed;
    const maxStep = W.speed >= 4 ? 0.08 : 0.05;
    const steps = Math.max(1, Math.ceil(simDt / maxStep)), dt = simDt / steps;
    for (let s = 0; s < steps; s++) {
      W.t += dt; W.clock += dt * W.clockRate;
      updateAgents(dt); updateVehicles(dt); updateWorldTick(dt); updateBarriers(dt); updateBuildingsTick(dt); updateHordes(dt); updateStrongholds(dt); updateQuarantine(dt); updateWindows(dt); updateHospital(dt); updateWeather(dt); updateUnrest(dt); updateHumvees(dt); updateFatigue(dt); updateCars(dt); updateActs(dt); updateBrains(dt, W.camView, LIFE.sel, W.featured); updateResponse(dt); updateAICmd(dt); pumpAI();
    }
  }
  W.simMs = W.simMs * 0.9 + (performance.now() - t0) * 0.1 || 0;
  // render
  const w = canvas.clientWidth, h = canvas.clientHeight;
  W.camH = cam.h; W.cap = clamp(cam.h * 0.5, 22, 320); U.uCap.value = W.cap; U.uTime.value = W.t;
  autoQuality(rdt);
  sizeIfNeeded(w, h);
  W.agentShadows = W.quality === 2 ? cam.h < 300 : W.quality === 1 ? cam.h < 160 : false;
  W.vehShadows = W.quality > 0 || cam.h < 200;
  setCamera(cam.x, cam.z, cam.h, w, h);
  updateCut();
  const halfH = cam.h * Math.tan((RD.camera.fov * Math.PI) / 360), halfW = halfH * (w / h);
  const vx0 = cam.x - halfW, vx1 = cam.x + halfW, vz0 = cam.z - halfH, vz1 = cam.z + halfH;
  updateLighting(cam.x, cam.z, Math.max(halfW, halfH)); weatherLight(RD.sun, RD.hemi, RD.scene); drawWeatherFx(Math.min(0.1, rdt || 0.016), cam.h);
  const vdt = W.paused ? 0 : rdt * Math.min(W.speed, 2);
  if (!W.paused) updateFireFx(vdt, vx0, vz0, vx1, vz1);
  updateFlashes(vdt);
  draw(rdt, vx0, vz0, vx1, vz1);
  RD.renderer.render(RD.scene, RD.camera);
  updateHud(rdt);
  updateBubbles(vx0, vz0, vx1, vz1);
  updateLabels(vx0, vz0, vx1, vz1);
  W.camView = { x0: vx0, z0: vz0, x1: vx1, z1: vz1, cx: cam.x, cz: cam.z, h: cam.h };
  updateHordeLabels(vx0, vz0, vx1, vz1);
  updateStrongLabels(vx0, vz0, vx1, vz1);
  setListener(cam.x, cam.z, Math.max(halfW, halfH), cam.h);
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
window.__sendUnit = sendUnit; window.__BARS = BARS; window.__barLine = barrierLineAt; window.__setHide = (i, b) => { A.mode[i] = 3; A.tgt[i] = b; A.panic[i] = 0.5; }; window.__setZD = (i, b) => { A.mode[i] = 14; A.nd[i] = b; A.tm[i] = 60; }; window.__W = W; window.__S = S; window.__cam = cam; window.__A = A; window.__V = V; window.__C = C; window.__U = UNITS;
window.__dbg = { spawnResponder, spawnZombie, spawnCiv, RO, knockDown, startEnter, kill }; window.__skip = skipTo; window.__explode = explode; window.__horde = hordeAt; window.__lure = addLure; window.__CFG = CFG; window.__rescue = rescueAt; window.__LIFE = LIFE; window.__useOf = useOf; window.__CAR = CAR_; window.__horde = hordeAt; window.__wreck = wreckV; window.__music = musicState; window.__formCrew = formCrew; window.__LOOT = LOOT; window.__winsOf = winsOf; window.__hitWindow = hitWindow; window.__selP = (pid) => selectPerson(pid, 0); window.__P = Pmap; window.__THREE = THREE; window.__RD = RD;
