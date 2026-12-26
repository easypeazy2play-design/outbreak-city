// Positional sound: recorded CC0/CC-BY samples mixed relative to the camera.
// Sounds are only heard near the view; zooming in makes the street louder.
import SND from './sound_data.js';
import { initMusic } from './music.js';

let ctx = null, master = null, comp = null, ready = false, muted = false, volume = 0.8;
const buffers = {};
const last = {}, active = {};
const L = { x: 0, z: 0, half: 100, h: 300 };
const LIMIT = { doorHit: [0.12, 4], doorOpen: [0.4, 2], doorClose: [0.4, 2], window: [0.3, 2], wood: [0.3, 2], woodHit: [0.15, 3], drag: [0.6, 2], carDoor: [0.25, 3], carDoorOpen: [0.25, 3], engStart: [1, 2], shotgun: [0.08, 5], mg: [0.15, 3], shell: [0.2, 2], biteMiss: [0.1, 3], claw: [0.08, 4], gib: [0.12, 3], breathM: [3, 1], breathF: [3, 1], bells: [30, 1], chain: [0.12, 3], concHit: [0.15, 3], tear: [0.15, 3], mumble: [6, 1], screech: [0.4, 3], whistle: [1, 3], jet: [2, 2], eas: [5, 1], bullhorn: [2.5, 2],  pistol: [0.03, 8], rifle: [0.03, 10], groan: [0.15, 5], screamF: [0.4, 3], screamM: [0.4, 3], hurtF: [0.2, 3], hurtM: [0.2, 3], bite: [0.08, 4], clang: [0.08, 4], bash: [0.06, 4], swing: [0.06, 3], radio: [1.5, 1], static: [1.5, 1], crash: [0.15, 3], glass: [0.2, 2], boomS: [0.05, 4], boomM: [0.05, 4], boomL: [0.1, 3], thud: [0.1, 3], reloadP: [0.15, 3], reloadR: [0.15, 3], horn: [0.6, 2], shutter: [0.8, 1], zdeath: [0.15, 3], door: [0.3, 2], concrete: [0.3, 2], fire: [0.5, 2], brass: [0.1, 2] };
const BASEVOL = { doorHit: 0.75, doorOpen: 0.5, doorClose: 0.5, window: 0.6, wood: 0.65, woodHit: 0.6, drag: 0.45, carDoor: 0.5, carDoorOpen: 0.45, engStart: 0.45, shotgun: 0.85, mg: 0.8, shell: 0.4, biteMiss: 0.45, claw: 0.55, gib: 0.6, breathM: 0.35, breathF: 0.35, bells: 0.5, chain: 0.6, concHit: 0.6, tear: 0.55, mumble: 0.3, screech: 0.55, whistle: 0.7, jet: 0.9, eas: 0.5, bullhorn: 0.6,  pistol: 0.75, rifle: 0.7, groan: 0.55, screamF: 0.6, screamM: 0.6, hurtF: 0.5, hurtM: 0.5, bite: 0.6, clang: 0.7, bash: 0.6, swing: 0.4, radio: 0.22, static: 0.15, crash: 0.8, glass: 0.6, boomS: 0.9, boomM: 1, boomL: 1, thud: 0.6, reloadP: 0.5, reloadR: 0.5, horn: 0.5, shutter: 0.35, zdeath: 0.6, door: 0.7, concrete: 0.8, fire: 0.6, brass: 0.3 };

export function audioState() { return { ready, muted, volume }; }
export function setVolume(v) { volume = v; if (master) master.gain.value = muted ? 0 : volume; }
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : volume; return muted; }

export async function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(ctx.destination);
  master = ctx.createGain(); master.gain.value = muted ? 0 : volume; master.connect(comp);
  const jobs = [];
  for (const [name, list] of Object.entries(SND)) {
    buffers[name] = [];
    for (const b64 of list) {
      const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      jobs.push(ctx.decodeAudioData(u.buffer).then((buf) => buffers[name].push(buf)).catch(() => {}));
    }
  }
  await Promise.all(jobs);
  buffers.heli = [makeHeli()]; buffers.crackle = [makeCrackle()];
  buffers.airRaid = [makeAirRaid()]; buffers.jet = [makeJet()]; buffers.whistle = [makeWhistle()]; buffers.eas = [makeEAS()]; buffers.screech = [makeScreech(), makeScreech()]; buffers.bullhorn = [makeBullhorn(), makeBullhorn()];
  ready = true;
  startLoops();
  initMusic(ctx, master);
}

export function setListener(x, z, half, h) { L.x = x; L.z = z; L.half = half; L.h = h; }

function spatial(x, z) {
  if (x == null) return { g: 1, pan: 0, lp: 20000 };
  const R = Math.max(70, L.half * 1.5);
  const d = Math.hypot(x - L.x, z - L.z);
  if (d > R) return null;
  const k = 1 - d / R;
  const zoom = Math.min(1, Math.max(0.22, 120 / L.h));
  return { g: k * k * zoom, pan: Math.max(-1, Math.min(1, (x - L.x) / Math.max(30, L.half))) * 0.75, lp: 2500 + 17500 * k };
}

// one-shot at a world position (or UI sound when x is null)
export function sfx(name, x, z, vol = 1) {
  if (!ready || muted) return;
  const list = buffers[name]; if (!list || !list.length) return;
  const lim = LIMIT[name] || [0.05, 4];
  const now = ctx.currentTime;
  if (last[name] && now - last[name] < lim[0]) return;
  if ((active[name] || 0) >= lim[1]) return;
  const s = spatial(x, z); if (!s) return;
  const g = s.g * vol * (BASEVOL[name] ?? 0.6);
  if (g < 0.008) return;
  last[name] = now; active[name] = (active[name] || 0) + 1;
  const src = ctx.createBufferSource(); src.buffer = list[(Math.random() * list.length) | 0];
  src.playbackRate.value = 0.92 + Math.random() * 0.16;
  const gain = ctx.createGain(); gain.gain.value = g;
  const pan = ctx.createStereoPanner(); pan.pan.value = s.pan;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = s.lp;
  src.connect(lp); lp.connect(gain); gain.connect(pan); pan.connect(master);
  src.onended = () => { active[name]--; };
  src.start();
  // gunfire and explosions ring off the buildings: a darker copy a moment later, louder the further away it is
  if (ECHO[name]) {
    const far = x == null ? 0 : Math.min(1, Math.hypot(x - L.x, z - L.z) / Math.max(70, L.half * 1.5));
    const e = ctx.createBufferSource(); e.buffer = src.buffer; e.playbackRate.value = src.playbackRate.value * 0.97;
    const eg = ctx.createGain(); eg.gain.value = g * (0.28 + 0.5 * far) * ECHO[name];
    const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 1400 - 700 * far;
    const ep = ctx.createStereoPanner(); ep.pan.value = -s.pan * 0.6;
    e.connect(ef); ef.connect(eg); eg.connect(ep); ep.connect(master);
    e.start(ctx.currentTime + 0.14 + 0.32 * far + Math.random() * 0.06);
  }
}
const ECHO = { pistol: 1, rifle: 1, shotgun: 1, mg: 0.8, boomS: 0.7, boomM: 0.8, boomL: 1 };

// ---------- loops ----------
const loops = {};
function loopVoice(name, base = 1) {
  const src = ctx.createBufferSource(); src.buffer = buffers[name][0]; src.loop = true;
  src.playbackRate.value = 0.97 + Math.random() * 0.06;
  const gain = ctx.createGain(); gain.gain.value = 0;
  const pan = ctx.createStereoPanner();
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000;
  src.connect(lp); lp.connect(gain); gain.connect(pan); pan.connect(master);
  src.start(0, Math.random() * buffers[name][0].duration);
  return { src, gain, pan, lp, base };
}
function startLoops() {
  loops.ambDay = loopVoice('ambDay', 0.35); loops.ambNight = loopVoice('ambNight', 0.35);
  loops.engine = loopVoice('engine', 0.12);
  loops.siren = [0, 1, 2, 3, 4, 5].map((k) => { const v = loopVoice('siren', 0.34); v.src.playbackRate.value = 0.9 + k * 0.035; return v; });
  loops.sirenFar = [0, 1].map((k) => { const v = loopVoice('siren', 0.2); v.src.playbackRate.value = 0.86 + k * 0.09; v.lp.frequency.value = 1400; return v; });
  loops.roar = loopVoice('crowd', 0.3); loops.roar.lp.frequency.value = 650; loops.roar.src.playbackRate.value = 0.8;
  loops.alarm = [loopVoice('alarm', 0.3), loopVoice('alarm', 0.3)];
  loops.bldalarm = loopVoice('bldalarm', 0.22);
  loops.heli = [loopVoice('heli', 0.35), loopVoice('heli', 0.35)];
  loops.fire = [loopVoice('crackle', 0.4), loopVoice('crackle', 0.4)];
  // crowd and horde beds: follow how many are on screen
  loops.crowd = loopVoice('crowd', 0.55); loops.stampede = loopVoice('stampede', 0.5); loops.horde = loopVoice('horde', 0.6);
  loops.firefight = loopVoice('firefight', 0.35); loops.airRaid = loopVoice('airRaid', 0.16);
}
function setVoice(v, s, mult = 1) {
  const t = ctx.currentTime;
  const g = s ? s.g * v.base * mult : 0;
  v.gain.gain.setTargetAtTime(g, t, 0.15);
  if (s) { v.pan.pan.setTargetAtTime(s.pan, t, 0.1); v.lp.frequency.setTargetAtTime(s.lp, t, 0.1); }
}
// assign the nearest sources to a pool of loop voices
function assign(pool, sources) {
  sources.sort((a, b) => a.d - b.d);
  pool.forEach((v, k) => setVoice(v, sources[k] ? sources[k].s : null, sources[k] ? sources[k].m || 1 : 1));
}

let tAcc = 0, groanT = 0, screamT = 0;
// called every frame with world data accessors
export function updateAudio(dt, world) {
  if (!ready) return;
  tAcc += dt;
  if (tAcc < 0.1) return;
  tAcc = 0;
  const t = ctx.currentTime;
  const night = world.night;
  loops.ambDay.gain.gain.setTargetAtTime(loops.ambDay.base * (1 - night) * (world.dots ? 0.5 : 1), t, 0.5);
  loops.ambNight.gain.gain.setTargetAtTime(loops.ambNight.base * night * (world.dots ? 0.5 : 1), t, 0.5);
  // traffic hum scales with moving cars near the camera
  loops.engine.gain.gain.setTargetAtTime(loops.engine.base * Math.min(1, world.carsNear / 12) * Math.min(1, 160 / L.h), t, 0.4);
  const sir = [], alm = [], hel = [], fir = [];
  for (const v of world.vehicles) {
    if (v.state === 'gone') continue;
    if (v.siren && !v.wreck) { const s = spatial(v.x, v.z); if (s) sir.push({ s, d: s.g }); }
    if (v.alarm > 0) { const s = spatial(v.x, v.z); if (s) alm.push({ s, d: -s.g }); }
    if ((v.type === 'heli' || v.type === 'cheli') && v.state === 'air') { const s = spatial(v.x, v.z); if (s) hel.push({ s, d: -s.g }); else hel.push({ s: { g: 0.05, pan: 0, lp: 1500 }, d: 0 }); }
  }
  for (const l of world.lures || []) { const s = spatial(l.x, l.z); if (s) alm.push({ s, d: -s.g }); }
  for (const s of sir) s.d = -s.s.g;
  assign(loops.siren, sir);
  // the rest of the city's sirens, out of sync, far off
  const farS = Math.max(0, world.sirensAll - sir.length);
  loops.sirenFar.forEach((v, k) => v.gain.gain.setTargetAtTime(v.base * Math.min(1, farS / (4 + k * 4)), t, 1.2));
  // and under everything, the city itself: crowds, engines, fires, never quite silent once it starts
  loops.roar.gain.gain.setTargetAtTime(loops.roar.base * Math.min(1, (world.phase || 0) / 3) * (world.dots ? 1 : 0.6), t, 2); assign(loops.alarm, alm); assign(loops.heli, hel);
  for (const b of world.burning) { const s = spatial(b.x, b.z); if (s) fir.push({ s, d: -s.g, m: b.m }); }
  assign(loops.fire, fir);
  setVoice(loops.bldalarm, world.alarmAt ? spatial(world.alarmAt.x, world.alarmAt.z) : null);
  // beds: panicking crowd, stampede of running feet, the horde's moan, gunfire elsewhere in the city, air-raid sirens
  const zoomK = Math.min(1, Math.max(0.25, 160 / L.h));
  const bed = (v, k, at) => { const sp = at ? spatial(at.x, at.z) : null; v.gain.gain.setTargetAtTime(v.base * k, t, 0.6); if (sp) v.pan.pan.setTargetAtTime(sp.pan * 0.6, t, 0.3); };
  bed(loops.crowd, Math.min(1, world.panicCount / 25) * zoomK, world.panicAt);
  bed(loops.stampede, Math.min(1, world.runCount / 20) * zoomK, world.runAt);
  bed(loops.horde, Math.min(1, world.zombieCount / 40) * (world.dots ? 0.6 : zoomK), world.zombieNear);
  bed(loops.firefight, Math.min(1, world.shotRate / 6) * (world.shotsInView > 0 ? 0.35 : 1), null);
  bed(loops.airRaid, world.airRaid ? 1 : 0, null);
  // ambient groans and screams sampled from agents near the camera
  groanT -= 0.1; screamT -= 0.1;
  if (groanT <= 0 && world.zombieNear) { groanT = 0.35 + Math.random() * 1.2 / Math.max(1, world.zombieCount / 6); sfx('groan', world.zombieNear.x, world.zombieNear.z, 0.9); }
  if (world.breathAt && Math.random() < 0.02 && L.h < 60) sfx(Math.random() < 0.5 ? 'breathM' : 'breathF', world.breathAt.x, world.breathAt.z, 0.8);
  if (screamT <= 0 && world.fleeNear) { screamT = 1 + Math.random() * 3; sfx(Math.random() < 0.5 ? 'screamF' : 'screamM', world.fleeNear.x, world.fleeNear.z, 0.55); }
}

// ---------- synthesized beds ----------
function makeHeli() {
  const sr = ctx.sampleRate, len = sr * 2, buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr, ph = (t * 19) % 1; // blade passes per second
    const env = Math.exp(-ph * 9) * 0.9 + 0.1;
    const n = Math.random() * 2 - 1; lp += (n - lp) * 0.08;
    d[i] = lp * env * 1.6 + Math.sin(t * 2 * Math.PI * 38) * 0.05 * env;
  }
  return buf;
}
function makeCrackle() {
  const sr = ctx.sampleRate, len = sr * 3, buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const n = Math.random() * 2 - 1; lp += (n - lp) * 0.03;
    d[i] = lp * 0.6;
    if (Math.random() < 0.0009) { const L = 60 + Math.random() * 200, a = 0.4 + Math.random() * 0.6; for (let k = 0; k < L && i + k < len; k++) d[i + k] += (Math.random() * 2 - 1) * a * (1 - k / L); }
  }
  return buf;
}

export const SOUND_CREDITS = [
  'Sound effects from the CDDA "CC-Sounds" soundpack (github.com/Fris0uman/CDDA-Soundpacks), recordings via freesound.org / soundbible:',
  'GoodSoundForYou (9mm, CC-BY 3.0) · DoctorBoomstick (5.56 rifle, rifle reload, CC-BY 4.0) · FST180081 (brass, CC-BY 4.0)',
  'bmlake (explosions, CC-BY 3.0) · unfa (huge explosion, CC0) · j1987 (small explosion, CC0) · Glaneur de sons (ignition, CC-BY 3.0)',
  'MrPokephile (bites, CC0) · missozzy, LittleRobotSoundFactory (zombie deaths, CC-BY) · FuzzyTuesday, mazlyn (groans, CC0) · -sihiL (groans, CC-BY 3.0)',
  'tim.kahn (screams, CC-BY 4.0) · Legnalegna55, Reitanna, micahlg (hurt, CC0) · Soundscape_Leuphana (CC0), dheming (CC-BY 4.0) (metal impacts)',
  'SilverIllusionist, original_sound (bash, CC-BY 3.0) · Danjocross (swings, CC0) · Halleck (car impacts, CC-BY) · InspectorJ (glass, car alarm, CC-BY)',
  'qubodup (door smash, CC0) · magnuswaker (concrete, CC0) · kwahmah_02 (radio chatter, CC-BY 3.0) · digifishmusic (static, CC-BY 4.0)',
  'Legnalegna55 (horn, CC0) · conleec (police siren, CC0) · kyles (alarm, CC0) · Frederik_Sunne (engine, CC-BY) · klankbeeld (city day, CC-BY 3.0) · rsn267 (night, CC0)',
  'MATRIXXX_ (shotgun, CC-BY) · WEL (machine gun, CC-BY 3.0) · Slave2theLight (claws, CC-BY 3.0) · BOBtheROSS (bite miss, CC0) · PaulMorek (CC0), Audionautics (CC-BY) (gibs)',
  'FlatHill, eardeer (door hits, CC0) · Peter Havran (door open, CC-BY 3.0) · kyles (door close, CC0) · cmusounddesign (window, CC-BY) · egomassive (wood, CC0) · MWsfx (drag, CC0)',
  'monotraum, j1987 (car doors, CC0) · Breviceps (chain link, CC0) · oscaraudiogeek (concrete, CC0) · EminYILDIRIM, Aris621 (flesh, CC-BY 3.0) · Nox_Sound (bells, breathing, CC0) · dmoran87 (breathing, CC0) · SilentStrikeZ (mumbling, CC0)',
  'Air-raid siren, jets, bomb whistles, tire screeches and the emergency alert tone are synthesized in the browser.',
  'Character: "Xbot" from the three.js examples (Mixamo rig), animations partly from Mixamo via three.js examples.',
];

// air-raid siren: slow rising and falling wail, two slightly detuned horns
function makeAirRaid() {
  const sr = ctx.sampleRate, len = sr * 16, buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr, w = 0.5 - 0.5 * Math.cos((t / 16) * Math.PI * 2);
    const f = 260 + 420 * Math.pow(w, 0.7);
    p1 += (f / sr) * Math.PI * 2; p2 += ((f * 1.007) / sr) * Math.PI * 2;
    const tone = Math.sin(p1) + 0.45 * Math.sin(p1 * 2) + 0.25 * Math.sin(p1 * 3) + 0.8 * Math.sin(p2) + 0.3 * Math.sin(p2 * 2);
    d[i] = tone * 0.18 * (0.35 + 0.65 * w);
  }
  return buf;
}
// jet flyby: roaring filtered noise with a doppler sweep
function makeJet() {
  const sr = ctx.sampleRate, len = sr * 5, buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  let lp = 0, lp2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len, env = Math.exp(-Math.pow((t - 0.45) * 4.2, 2));
    const a = 0.02 + 0.25 * env;
    const n = Math.random() * 2 - 1; lp += (n - lp) * a; lp2 += (lp - lp2) * a;
    d[i] = (lp2 * 3.5 + Math.sin(i / sr * Math.PI * 2 * (900 - 500 * t)) * 0.08) * env;
  }
  return buf;
}
// falling bomb whistle
function makeWhistle() {
  const sr = ctx.sampleRate, len = sr * 2.2, buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len, f = 1900 - 1300 * t;
    ph += (f / sr) * Math.PI * 2;
    d[i] = Math.sin(ph) * 0.35 * Math.min(1, t * 4) * (0.6 + 0.4 * t);
  }
  return buf;
}
// emergency alert two-tone
function makeEAS() {
  const sr = ctx.sampleRate, len = sr * 3, buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) { const t = i / sr; d[i] = (Math.sin(t * 2 * Math.PI * 853) + Math.sin(t * 2 * Math.PI * 960)) * 0.22 * Math.min(1, t * 20, (3 - t) * 20); }
  return buf;
}
// tire screech: resonant band of noise with a wobbling pitch
// a voice through a cheap loudspeaker: a buzzy, band-limited babble with syllable rhythm (words aren't needed from that far up)
function makeBullhorn() {
  const sr = ctx.sampleRate, n = Math.floor(sr * 2.2), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  let ph = 0, f0 = 150 + Math.random() * 40;
  const syl = 3 + Math.random() * 1.5;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.max(0, Math.sin(Math.PI * ((t * syl) % 1))) ** 0.6 * Math.min(1, t * 8, (2.2 - t) * 6) * (t % 0.9 < 0.75 ? 1 : 0.15);
    const f = f0 * (1 + 0.12 * Math.sin(t * 2.1) + 0.06 * Math.sin(t * syl * 6.28));
    ph += f / sr; const saw = 2 * (ph % 1) - 1;
    // formant-ish colour: two resonances, hard clipped like a megaphone
    const v = saw * (0.6 + 0.4 * Math.sin(t * syl * 12.6)) + 0.2 * (Math.random() * 2 - 1);
    d[i] = Math.tanh(v * 3) * env * 0.5;
  }
  // band-limit to a tinny 500-3500 Hz with a simple two-pole filter pass
  let y1 = 0, y2 = 0, x1 = 0, x2 = 0; const w0 = 2 * Math.PI * 1500 / sr, q = 0.9, al = Math.sin(w0) / (2 * q), cs = Math.cos(w0);
  const b0 = al, b2 = -al, a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al;
  for (let i = 0; i < n; i++) { const x = d[i], y = (b0 * x + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y * 2.2; }
  return b;
}
function makeScreech() {
  const sr = ctx.sampleRate, len = sr * 1.4, buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  let y1 = 0, y2 = 0;
  const f0 = 1400 + Math.random() * 600;
  for (let i = 0; i < len; i++) {
    const t = i / sr, f = f0 + 160 * Math.sin(t * 37) + 80 * Math.sin(t * 91), w = (2 * Math.PI * f) / sr, r = 0.995;
    const x = Math.random() * 2 - 1, y = x * 0.06 + 2 * r * Math.cos(w) * y1 - r * r * y2;
    y2 = y1; y1 = y;
    d[i] = Math.max(-1, Math.min(1, y * 1.4)) * Math.min(1, t * 15, (1.4 - t) * 5);
  }
  return buf;
}
