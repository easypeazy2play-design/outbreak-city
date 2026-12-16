// Short scripted moves that take a person from one spot (and height) to another while a one-off animation plays:
// climbing up into a Humvee hatch, being dragged down off it, getting into a car, getting out, being pulled through a window.
// While one runs the person's own AI waits.
import { A, ST } from './sim.js';
import { W } from './state.js';

// a quick one-off pose (spraying, throwing) that plays over whatever they're doing
export const TOOLC = new Map();
export function toolClip(i, clip, dur) { TOOLC.set(i, { clip, t0: W.t, until: W.t + dur }); }

export const ACT = new Map();
export function startAct(i, o) {
  // o: { clip, dur, from: [x, z, y], to: [x, z, y], h, onDone }
  ACT.set(i, { t: 0, ...o });
  A.x[i] = o.from[0]; A.z[i] = o.from[1];
  if (o.h !== undefined) A.h[i] = o.h;
}
export function actOf(i) { return ACT.get(i); }
export function actY(i) {
  const a = ACT.get(i); if (!a) return 0;
  const k = Math.min(1, a.t / a.dur), e = k * k * (3 - 2 * k);
  return a.from[2] + (a.to[2] - a.from[2]) * e;
}
export function resetActs() { ACT.clear(); TOOLC.clear(); }
export function updateActs(dt) {
  for (const [i, a] of ACT) {
    if (A.st[i] !== ST.ALIVE) { ACT.delete(i); continue; }
    a.t += dt;
    const k = Math.min(1, a.t / a.dur), e = k * k * (3 - 2 * k);
    A.x[i] = a.from[0] + (a.to[0] - a.from[0]) * e; A.z[i] = a.from[1] + (a.to[1] - a.from[1]) * e;
    A.vx[i] = A.vz[i] = 0;
    if (a.h !== undefined) A.h[i] = a.h;
    if (k >= 1) { ACT.delete(i); if (a.onDone) a.onDone(i); }
  }
}
