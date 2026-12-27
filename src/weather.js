// Weather: rain (the infected hear half as far, everything darker and wet), fog (they - and everyone else - see
// much less), heat (water runs out, fires spread, people collapse running). Random through the day, or fixed in Settings.
import { W, CFG } from './state.js';
import { A, ST, RO, MD, hurt } from './sim.js';
import { R, pick } from './util.js';
import { radio } from './response.js';

const KINDS = ['clear', 'rain', 'fog', 'heat'];
const NAME = { clear: 'clear', rain: 'rain', fog: 'fog', heat: 'heat wave' };
export function resetWeather() {
  const fixed = CFG.weather && CFG.weather !== 'random' ? CFG.weather : null;
  const k = fixed || pick(['clear', 'clear', 'clear', 'rain', 'fog', 'heat']);
  W.wx = { kind: k, k: k === 'clear' ? 0 : 1, until: R(260, 620), next: null, told: false };
  applyK();
}
function applyK() {
  const x = W.wx, k = x.k;
  W.hearK = x.kind === 'rain' ? 1 - 0.5 * k : 1;
  W.sightK = x.kind === 'fog' ? 1 - 0.55 * k : x.kind === 'rain' ? 1 - 0.15 * k : 1;
  W.heatK = x.kind === 'heat' ? k : 0;
  W.rainK = x.kind === 'rain' ? k : 0;
  W.fogK = x.kind === 'fog' ? k : 0;
}
// what the weather segment says on an ordinary day: it has to match what is outside the window
export function calmNews() {
  const x = W.wx, k = x ? x.kind : 'clear', night = W.night > 0.5;
  return 'San Aurelio: ' + ({ rain: 'rain through the day, 14°C. Roads are wet, allow extra time.', fog: 'fog across the city, 12°C. Drive slowly near the river.', heat: 'extreme heat, 38°C. Check on your neighbors.' }[k] || (night ? 'clear tonight, 17°C. Downtown traffic is light.' : 'sunny, 24°C. Downtown traffic moving normally.'));
}
export function weatherLabel() {
  const x = W.wx; if (!x) return '';
  return x.kind === 'clear' ? '' : (x.k < 0.5 ? 'light ' : '') + NAME[x.kind];
}

let heatT = 0;
export function updateWeather(dt) {
  const x = W.wx; if (!x) return;
  const fixed = CFG.weather && CFG.weather !== 'random' ? CFG.weather : null;
  if (fixed && fixed !== x.kind && !x.next) { x.next = { kind: fixed, at: 0 }; x.until = 0; }
  if (fixed) x.until = Math.max(x.until, x.next ? -1 : 999);
  x.until -= dt;
  // the forecast: a minute's warning on the radio and the news ticker
  if (!fixed && !x.next && x.until < 70) {
    const nk = pick(KINDS.filter((q) => q !== x.kind));
    x.next = { kind: nk, at: x.until };
    const msg = {
      clear: 'Forecast: skies clearing over San Aurelio within the hour.',
      rain: 'Forecast: heavy rain moving in off the coast. Expect it within the hour.',
      fog: 'Forecast: marine layer rolling in tonight. Dense fog advisory for the basin.',
      heat: 'Forecast: excessive heat warning. Temperatures climbing past 40°C.',
    }[nk];
    W.news = msg; if (W.phase >= 1) radio('DISP', msg.replace('Forecast: ', 'Weather service: '), true);
  }
  // easing out of the old weather, then into the new
  if (x.next && x.until <= 0) {
    x.k -= dt / 25;
    if (x.k <= 0) { x.kind = x.next.kind; x.next = null; x.k = 0; x.until = R(300, 700); }
  } else if (x.kind !== 'clear' && x.k < 1) x.k = Math.min(1, x.k + dt / 30);
  if (x.kind === 'clear') x.k = 0;
  applyK();
  // heat: people running for their lives in 40 degrees go down
  if (W.heatK > 0) {
    heatT += dt;
    if (heatT > 0.5) {
      heatT = 0;
      for (let n = 0; n < 40; n++) {
        const i = (Math.random() * A.n) | 0;
        if (A.st[i] !== ST.ALIVE || A.role[i] !== RO.CIV || A.mode[i] !== MD.FLEE) continue;
        if (Math.random() < 0.004 * W.heatK) { A.mode[i] = MD.INJ; A.tm[i] = R(20, 60); hurt(i, 'heat'); }
      }
    }
  }
}

// ---------- the look of it: rain streaks, drifting fog, heat haze, drawn over the 3D view ----------
let cv = null, cx = null, drops = [], blobs = [];
export function initWeatherFx() {
  cv = document.getElementById('wxfx');
  if (!cv) { cv = document.createElement('canvas'); cv.id = 'wxfx'; Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 2 }); document.body.appendChild(cv); }
  cx = cv.getContext('2d');
}
export function drawWeatherFx(dt, camH) {
  if (!cv) return;
  const w = innerWidth, h = innerHeight;
  const rain = W.rainK || 0, fog = W.fogK || 0, heat = W.heatK || 0, dry = rain <= 0.01 && fog <= 0.01 && heat <= 0.01;
  if (dry !== cv._dry) { cv._dry = dry; cv.style.display = dry ? 'none' : ''; } if (dry) return; // a clear sky costs nothing
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  cx.clearRect(0, 0, w, h);
  const zoom = Math.max(0.35, Math.min(1.6, 120 / Math.max(20, camH)));
  // fog and rain are lit by the city: grey by day, nearly black at night
  const nl = 1 - 0.78 * (W.night || 0), fc = (c) => Math.round(c * nl);
  if (rain > 0.01) {
    cx.fillStyle = `rgba(30,40,55,${0.18 * rain * (1 - 0.6 * (W.night || 0))})`; cx.fillRect(0, 0, w, h);
    const n = Math.floor(420 * rain);
    while (drops.length < n) drops.push({ x: Math.random() * w, y: Math.random() * h, s: 0.6 + Math.random() * 0.8 });
    drops.length = n;
    cx.strokeStyle = `rgba(${fc(190) + 20},${fc(205) + 20},${fc(225) + 25},${0.28 + 0.2 * rain})`; cx.lineWidth = 1; cx.beginPath();
    const vy = 900 * zoom, vx = 160 * zoom, len = 0.022;
    for (const d of drops) {
      d.y += vy * d.s * dt; d.x += vx * d.s * dt;
      if (d.y > h) { d.y -= h + 20; d.x = Math.random() * w; }
      if (d.x > w) d.x -= w;
      cx.moveTo(d.x, d.y); cx.lineTo(d.x - vx * len * d.s, d.y - vy * len * d.s);
    }
    cx.stroke();
  }
  if (fog > 0.01) {
    cx.fillStyle = `rgba(${fc(178)},${fc(184)},${fc(190)},${0.2 * fog})`; cx.fillRect(0, 0, w, h);
    while (blobs.length < 14) blobs.push({ x: Math.random() * w, y: Math.random() * h, r: 160 + Math.random() * 260, v: 8 + Math.random() * 14 });
    for (const b of blobs) {
      b.x += b.v * dt * zoom; if (b.x - b.r > w) { b.x = -b.r; b.y = Math.random() * h; }
      const g = cx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * zoom);
      g.addColorStop(0, `rgba(${fc(200)},${fc(205)},${fc(210)},${0.26 * fog})`); g.addColorStop(1, `rgba(${fc(200)},${fc(205)},${fc(210)},0)`);
      cx.fillStyle = g; cx.beginPath(); cx.arc(b.x, b.y, b.r * zoom, 0, Math.PI * 2); cx.fill();
    }
  }
  if (heat > 0.01) {
    cx.fillStyle = `rgba(255,150,60,${0.08 * heat})`; cx.fillRect(0, 0, w, h);
    const g = cx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    g.addColorStop(0, 'rgba(255,200,120,0)'); g.addColorStop(1, `rgba(140,60,10,${0.22 * heat})`);
    cx.fillStyle = g; cx.fillRect(0, 0, w, h);
  }
}
// the 3D lighting under it: overcast for rain, flat and pale for fog, harsh and warm for heat
export function weatherLight(sun, hemi, scene) {
  const rain = W.rainK || 0, fog = W.fogK || 0, heat = W.heatK || 0;
  if (rain > 0) { sun.intensity *= 1 - 0.55 * rain * (1 - 0.6 * (W.night || 0)); hemi.intensity *= 1 - 0.08 * rain; hemi.color.lerp({ r: 0.55, g: 0.62, b: 0.72 }, 0.5 * rain); }
  if (fog > 0) { sun.intensity *= 1 - 0.55 * fog; hemi.intensity *= 1 + 0.1 * fog; hemi.color.lerp({ r: 0.85, g: 0.87, b: 0.9 }, 0.5 * fog); }
  if (heat > 0) { sun.intensity *= 1 + 0.15 * heat; sun.color.lerp({ r: 1, g: 0.82, b: 0.6 }, 0.5 * heat); }
}
