// The soundtrack. Follows the outbreak like Plague Inc's does: a quiet, slightly sad piano while the city is still
// normal, unease when the first attacks come in, creeping dread once it's confirmed, a relentless pulse as it falls
// apart, and grief when it's over. Hard moments get a hit; when the person you're following dies, the music stops.
// All tracks are CC0 from OpenGameArt.org.
import MUS from './music_data.js';

export const MUSIC_CREDITS = [
  'Music (CC0, OpenGameArt.org): "Emotional Piano" by Centurion_of_war; "Doubts" by Tsorthan Grove;',
  '"Post Apocalyptic Wastelands / Horror Atmosphere" by Juhani Junkala (SubspaceAudio); "Cold Silence" by Eponasoft;',
  '"The Plague" by Indieteur; "I Want to Go Home" by Eldritch Grim (after "Nostalgic Piano" by Rafael Krux);',
  '"EmptyCity" by yd; "Bleeding Out" by Brandon Morris',
];

// what each stage plays, and how loud it sits under the game
const STAGES = {
  calm: { tracks: ['calm'], vol: 0.32 },
  unease: { tracks: ['unease'], vol: 0.42 },
  dread: { tracks: ['dread', 'dread2'], vol: 0.55 },
  collapse: { tracks: ['collapse'], vol: 0.42 },
  fallen: { tracks: ['fallen', 'fallen2'], vol: 0.5 },
  ending: { tracks: ['ending'], vol: 0.6 },
};

let ctx = null, bus = null, filt = null, duck = null, out = null;
const buf = {};
let on = true, vol = 0.7, ready = false;
let stage = null, cur = null, pick = 0, holdT = 0, silenceT = 0;
try { const s = JSON.parse(localStorage.getItem('oc_music') || '{}'); if (s.on === false) on = false; if (typeof s.vol === 'number') vol = s.vol; } catch (e) { /* storage blocked */ }
const save = () => { try { localStorage.setItem('oc_music', JSON.stringify({ on, vol })); } catch (e) { /* ignore */ } };

export function musicState() { return { on, vol, ready, stage }; }
export function setMusicOn(v) { on = v; save(); apply(); }
export function setMusicVolume(v) { vol = v; save(); apply(); }
function apply() { if (out) out.gain.setTargetAtTime(on ? vol : 0, ctx.currentTime, 0.4); }

export async function initMusic(audioCtx, dest) {
  if (ctx) return;
  ctx = audioCtx;
  out = ctx.createGain(); out.gain.value = on ? vol : 0;
  // a little width for the mono tracks: one side slightly delayed
  const split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2), dl = ctx.createDelay(0.05); dl.delayTime.value = 0.017;
  duck = ctx.createGain(); duck.gain.value = 1;
  filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 20000; filt.Q.value = 0.3;
  bus = ctx.createGain(); bus.gain.value = 1;
  bus.connect(filt); filt.connect(duck); duck.connect(split);
  split.connect(merge, 0, 0); split.connect(dl, 0); dl.connect(merge, 0, 1);
  merge.connect(out); out.connect(dest);
  const jobs = Object.entries(MUS).map(([k, b64]) => {
    const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return ctx.decodeAudioData(u.buffer).then((b) => { buf[k] = b; }).catch(() => {});
  });
  await Promise.all(jobs);
  ready = true;
}

// one playing track: loops itself with a crossfade so it never cuts
function play(name, level, fade = 6) {
  const b = buf[name]; if (!b) return null;
  const v = { name, level, srcs: [], g: ctx.createGain(), next: 0 };
  v.g.gain.value = 0; v.g.connect(bus);
  v.g.gain.setTargetAtTime(level, ctx.currentTime, fade / 3);
  startCopy(v, ctx.currentTime + 0.05, 0);
  return v;
}
function startCopy(v, when, offset) {
  const b = buf[v.name], s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = b; s.connect(g); g.connect(v.g);
  const X = Math.min(5, b.duration * 0.1); // crossfade length
  g.gain.setValueAtTime(offset > 0 ? 1 : 0.0001, when);
  if (offset === 0) g.gain.linearRampToValueAtTime(1, when + X);
  const left = b.duration - offset;
  g.gain.setValueAtTime(1, when + left - X); g.gain.linearRampToValueAtTime(0.0001, when + left);
  s.start(when, offset);
  v.srcs.push(s); if (v.srcs.length > 3) v.srcs.shift();
  v.next = when + left - X; // when to start the next copy
}
function stop(v, fade = 5) {
  if (!v) return;
  const t = ctx.currentTime;
  v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(v.g.gain.value, t); v.g.gain.linearRampToValueAtTime(0.0001, t + fade);
  for (const s of v.srcs) { try { s.stop(t + fade + 0.1); } catch (e) { /* already stopped */ } }
  v.dead = true;
}

// which stage the city is in
function stageFor(w) {
  if (w.ended) return 'ending';
  const liv = Math.max(1, w.living), z = w.zombies;
  if (w.start > 0 && w.living < w.start * 0.2 && w.phase >= 3) return 'fallen';
  if (w.phase >= 5 && z > liv * 3) return 'fallen';
  if (w.phase >= 4 || z > liv) return 'collapse';
  if (w.phase >= 3) return 'dread';
  if (w.phase >= 1) return 'unease';
  return 'calm';
}

let acc = 0, lastNight = -1, lastFilt = -1;
export function updateMusic(dt, w) {
  if (!ready) return;
  acc += dt; if (acc < 0.25) return; const step = acc; acc = 0;
  const t = ctx.currentTime;
  // keep the current track looping
  if (cur && !cur.dead && t > cur.next - 0.2) startCopy(cur, cur.next, 0);
  // night and rain take the edge off: darker, muffled
  const f = 20000 - 12000 * (w.night || 0) - 9000 * (w.rain || 0);
  if (Math.abs(f - lastFilt) > 300) { lastFilt = f; filt.frequency.setTargetAtTime(Math.max(1800, f), t, 2); }
  // a death we cared about: silence, then it comes back slowly
  if (silenceT > 0) { silenceT -= step; if (silenceT <= 0) duck.gain.setTargetAtTime(radioDuck(w), t, 3); return; }
  duck.gain.setTargetAtTime(radioDuck(w), t, 0.4);
  // stage changes (held a little so it doesn't flicker back and forth)
  const want = stageFor(w);
  holdT -= step;
  if (want !== stage && holdT <= 0) {
    stage = want; holdT = want === 'ending' ? 0 : 12;
    const S = STAGES[stage];
    const name = S.tracks[pick++ % S.tracks.length];
    stop(cur, stage === 'ending' ? 3 : 7);
    cur = play(name, S.vol, stage === 'ending' ? 2 : 7);
  }
  // later in the dread stage it slides to the colder track; in the end it alternates
  if (cur && STAGES[stage] && STAGES[stage].tracks.length > 1 && cur.srcs.length >= 2 && !cur.swapped) {
    cur.swapped = true;
    const S = STAGES[stage], name = S.tracks.find((q) => q !== cur.name) || cur.name;
    stop(cur, 10); cur = play(name, S.vol, 10);
  }
}
function radioDuck(w) { return w.radioTalk ? 0.6 : 1; }

// ---------- moments ----------
// a heavy hit: something terrible just happened (a stronghold falls, a bridge goes, the bombs drop)
export function musicSting(kind = 'fall') {
  if (!ready || !on) return;
  const t = ctx.currentTime;
  const g = ctx.createGain(); g.connect(out);
  // a low, distorted boom with a long tail
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(); o.type = 'sine'; o2.type = 'triangle';
  o.frequency.setValueAtTime(kind === 'fall' ? 55 : 48, t); o.frequency.exponentialRampToValueAtTime(30, t + 3);
  o2.frequency.setValueAtTime(kind === 'fall' ? 82.4 : 73.4, t); o2.frequency.exponentialRampToValueAtTime(41, t + 3.5);
  const ws = ctx.createWaveShaper(); const c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * 3); } ws.curve = c;
  o.connect(ws); o2.connect(ws); ws.connect(g);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 5);
  // a rising wash of noise before it (like a reversed cymbal)
  const n = ctx.createBufferSource(), nb = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate), d = nb.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (i / d.length) ** 3;
  n.buffer = nb; const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 3000; nf.Q.value = 0.6;
  const ng = ctx.createGain(); ng.gain.value = 0.18; n.connect(nf); nf.connect(ng); ng.connect(out);
  n.start(t); o.start(t + 1.15); o2.start(t + 1.15); o.stop(t + 7); o2.stop(t + 7);
  g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t + 1.15); g.gain.exponentialRampToValueAtTime(0.55, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 6);
  duck.gain.setTargetAtTime(0.35, t + 1.1, 0.1); duck.gain.setTargetAtTime(1, t + 3, 2);
}
// the one you were following is gone: everything drops out to a single held note
export function musicLoss() {
  if (!ready || !on) return;
  const t = ctx.currentTime;
  duck.gain.cancelScheduledValues(t); duck.gain.setTargetAtTime(0.0001, t, 0.4);
  silenceT = 14;
  const g = ctx.createGain(); g.connect(out);
  for (const [fr, a] of [[220, 0.16], [329.6, 0.07], [440.6, 0.035]]) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr;
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 4.5; lg.gain.value = fr * 0.003; lfo.connect(lg); lg.connect(o.frequency);
    const og = ctx.createGain(); og.gain.value = a; o.connect(og); og.connect(g);
    o.start(t + 0.6); lfo.start(t + 0.6); o.stop(t + 11); lfo.stop(t + 11);
  }
  g.gain.setValueAtTime(0.0001, t + 0.6); g.gain.exponentialRampToValueAtTime(1, t + 2.5); g.gain.setValueAtTime(1, t + 6); g.gain.exponentialRampToValueAtTime(0.0001, t + 10.8);
}
// a brief lift when people are actually saved
export function musicHope() {
  if (!ready || !on || silenceT > 0) return;
  const t = ctx.currentTime, g = ctx.createGain(); g.connect(out);
  for (const [fr, dl] of [[261.6, 0], [329.6, 0.35], [392, 0.7], [523.3, 1.05]]) {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = fr;
    const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, t + dl); og.gain.exponentialRampToValueAtTime(0.06, t + dl + 0.05); og.gain.exponentialRampToValueAtTime(0.0001, t + dl + 3.5);
    o.connect(og); og.connect(g); o.start(t + dl); o.stop(t + dl + 3.6);
  }
  g.gain.value = 1;
}
