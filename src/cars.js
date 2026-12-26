// Hiding in cars. Someone running for their life sees an empty car, gets in and locks the doors.
// A car is a bad shelter: the infected surround it, pound on it, smash the windows and drag people out.
// The people inside have choices: keep still and hope, drive off if the car still runs, or make a run for it.
// Some get lucky - nothing comes, or a unit arrives - and climb out later.
import { W, CFG, addNoise } from './state.js';
import { A, ST, RO, MD, V, vgrid, zgrid, grid, startFlee, knockDown, say, goLoose, zombiesNear, release } from './sim.js';
import { sfx } from './audio.js';
import { fx_glass } from './render.js';
import { R, pick } from './util.js';
import { startAct, ACT } from './acts.js';

export const CAR = new Map();   // agent -> car they're hiding in
const ENTER = new Map();        // agent -> { v, t } on their way into a car
export function resetCars() { CAR.clear(); ENTER.clear(); }
export const inCar = (i) => CAR.has(i);

function usable(v) {
  if (v.kind !== 'civ' || v.state === 'gone' || v.burn > 0 || v.burned || v.flip) return false;
  if (v.state !== 'aband' && v.state !== 'wreck') return false;
  return !v.hide || v.hide.length < 4;
}
function doorOf(v, i) {
  const s = ((A.x[i] - v.x) * Math.cos(v.yaw) - (A.z[i] - v.z) * Math.sin(v.yaw)) >= 0 ? 1 : -1;
  return [v.x + Math.cos(v.yaw) * s * (v.W / 2 + 0.45) + Math.sin(v.yaw) * 0.3, v.z - Math.sin(v.yaw) * s * (v.W / 2 + 0.45) + Math.cos(v.yaw) * 0.3];
}
function getOut(v, i, flee = false, dragged = -1) {
  CAR.delete(i);
  if (v.hide) v.hide = v.hide.filter((q) => q !== i);
  if (A.st[i] !== ST.ALIVE) return;
  A.x[i] = v.x + R(-0.5, 0.5); A.z[i] = v.z + R(-0.5, 0.5);
  const [dx, dz] = doorOf(v, i);
  sfx('carDoorOpen', v.x, v.z, 0.6);
  const sx = v.x + (dx - v.x) * 0.35, sz = v.z + (dz - v.z) * 0.35;
  if (dragged >= 0) {
    // hauled out through the broken window
    startAct(i, { clip: 'dragDown', dur: 0.9, from: [sx, sz, 0.45], to: [dx + (dx - v.x) * 0.4, dz + (dz - v.z) * 0.4, 0], h: Math.atan2(v.x - dx, v.z - dz),
      onDone: (k) => { if (A.st[dragged] === ST.ZOMBIE) knockDown(dragged, k, 3, true); } });
    return;
  }
  // climb out of the seat
  startAct(i, { clip: 'carExit', dur: 0.9, from: [sx, sz, 0.1], to: [dx, dz, 0], h: Math.atan2(dx - v.x, dz - v.z), onDone: (k) => after(k) });
  const after = (k) => {
  if (flee) { let zx = v.x, zz = v.z, bd = 1e9; zgrid.query(v.x, v.z, 25, (j) => { const d = (A.x[j] - v.x) ** 2 + (A.z[j] - v.z) ** 2; if (A.st[j] === ST.ZOMBIE && d < bd) { bd = d; zx = A.x[j]; zz = A.z[j]; } }); startFlee(i, zx, zz); A.panic[i] = 1; }
  else { A.mode[i] = MD.WALK; A.panic[i] = Math.min(A.panic[i], 0.5); }
  };
}

let scanT = 0;
export function updateCars(dt) {
  // fleeing people spotting an empty car close by
  scanT += dt;
  if (scanT > 0.4) {
    const st = scanT; scanT = 0;
    if (W.phase >= 1) for (let i = 0; i < A.n; i++) {
      if (A.st[i] !== ST.ALIVE || A.role[i] !== RO.CIV || A.mode[i] !== MD.FLEE || CAR.has(i) || ENTER.has(i) || A.bite[i] > 0 && Math.random() < 0.5) continue;
      if (Math.random() > st * 0.16 * (0.5 + A.fear[i])) continue;
      if (zombiesNear(A.x[i], A.z[i], 4) > 0) continue; // no time
      let best = null, bd = 9 * 9;
      vgrid.query(A.x[i], A.z[i], 10, (k) => { const v = V[k]; if (!v || !usable(v)) return; const d2 = (v.x - A.x[i]) ** 2 + (v.z - A.z[i]) ** 2; if (d2 < bd) { bd = d2; best = v; } });
      if (best) { ENTER.set(i, { v: best, t: 0 }); if (Math.random() < 0.4) say(i, pick(['In the car! Get in the car!', 'The car — get in!', 'Lock the doors!']), 1.5); }
    }
  }
  // getting in: run to the door, open it, in, shut it
  for (const [i, e] of ENTER) {
    const v = e.v; e.t += dt;
    if (A.st[i] !== ST.ALIVE || !usable(v) || e.t > 6) { ENTER.delete(i); continue; }
    const [dx, dz] = doorOf(v, i), d = Math.hypot(dx - A.x[i], dz - A.z[i]);
    if (d > 0.5) { const s = Math.min(d, 4.2 * dt); A.x[i] += (dx - A.x[i]) / d * s; A.z[i] += (dz - A.z[i]) / d * s; A.h[i] = Math.atan2(dx - A.x[i], dz - A.z[i]); A.vx[i] = (dx - A.x[i]) / d * 4; A.vz[i] = (dz - A.z[i]) / d * 4; continue; }
    ENTER.delete(i);
    // turn, back in, sit down into the seat - then the door slams
    (v.hide || (v.hide = [])).push(i);
    sfx('carDoorOpen', v.x, v.z, 0.6);
    const sx = v.x + (dx - v.x) * 0.35, sz = v.z + (dz - v.z) * 0.35;
    startAct(i, { clip: 'carEnter', dur: 1.0, from: [dx, dz, 0], to: [sx, sz, 0.1], h: Math.atan2(dx - v.x, dz - v.z), onDone: () => {
      if (A.st[i] !== ST.ALIVE || !usable(v) && !(v.hide && v.hide.includes(i))) return;
      CAR.set(i, v); v.closed = true; v.chp = v.chp ?? (v.state === 'wreck' ? 55 : 100); v.calmT = 0; v.decT = R(2, 4);
      sfx('carDoor', v.x, v.z, 0.7);
    } });
  }
  // the cars with people in them
  for (const v of V) {
    if (!v.hide || !v.hide.length) { if (v.closed && (!v.hide || !v.hide.length)) v.closed = false; continue; }
    v.hide = v.hide.filter((i) => A.st[i] === ST.ALIVE && (CAR.get(i) === v || ACT.has(i)));
    if (!v.hide.length) continue;
    for (const i of v.hide) if (!ACT.has(i)) { A.x[i] = v.x; A.z[i] = v.z; A.vx[i] = A.vz[i] = 0; }
    if (!v.hide.some((i) => CAR.has(i))) continue;
    if (v.state === 'gone' || v.burn > 0) { for (const i of v.hide.slice()) getOut(v, i, true); continue; }
    // after dark, a phone screen or the dome light gives them away; by day, a sob or a whisper
    if (W.night > 0.5 && Math.random() < dt * 0.25) W.noises.push({ x: v.x, z: v.z, r: 22, ttl: 1.2, scary: 0, light: 1, kind: 'light' });
    else if (Math.random() < dt * 0.06) addNoise(v.x, v.z, 9, 1, 0);
    // the infected at the car
    let n = 0, grab = -1;
    zgrid.query(v.x, v.z, v.L / 2 + 1.6, (j) => { if (A.st[j] === ST.ZOMBIE && Math.hypot(A.x[j] - v.x, A.z[j] - v.z) < v.L / 2 + 1.4) { n++; grab = j; A.pound[j] = 0.35; A.h[j] = Math.atan2(v.x - A.x[j], v.z - A.z[j]); } });
    if (n) {
      v.calmT = 0;
      const before = v.chp;
      v.chp -= dt * n * 2.4 * (CFG.brutal || 1);
      if (Math.random() < dt * n * 0.9) { sfx('bash', v.x, v.z, 0.6); v.jolt = Math.max(v.jolt || 0, 0.25); }
      if (Math.random() < dt * 1.2) v.alarm = Math.max(v.alarm || 0, 20);
      // windows going one by one
      for (const th of [75, 50, 25]) if (before > th && v.chp <= th) { sfx('glass', v.x, v.z, 0.9); fx_glass(v.x, v.z); addNoise(v.x, v.z, 40, 1.5, 1); const i = v.hide[0]; if (i >= 0) say(i, pick(['No no no no!', 'GO AWAY!', "They're breaking the glass!", 'Help us!']), 1.6); }
      if (v.chp <= 0 && grab >= 0) {
        // through the window: one of them is dragged out
        const i = v.hide.filter((q) => CAR.has(q)).pop(); getOut(v, i, false, grab);
        sfx(A.female[i] ? 'screamF' : 'screamM', v.x, v.z, 1);
        v.chp = 30;
        continue;
      }
    } else v.calmT = (v.calmT || 0) + dt;
    // the choice: sit tight, drive, or run
    v.decT -= dt;
    if (v.decT <= 0) {
      v.decT = R(2.5, 4.5);
      const lead = v.hide[0];
      const fear = A.fear[lead] || 0.5;
      // nothing has come for a long while, or help is here: climb out
      let help = false; grid.query(v.x, v.z, 12, (k) => { if (A.st[k] === ST.ALIVE && A.role[k] !== RO.CIV) help = true; });
      if ((v.calmT > 45 || help && n === 0) && zombiesNear(v.x, v.z, 15) === 0) { for (const i of v.hide.slice()) getOut(v, i, false); say(lead, pick(['I think they\'re gone...', 'Okay. Okay, out. Quietly.', 'Over here! We\'re in here!']), 1.8); continue; }
      if (n > 0) {
        const drives = v.state === 'aband' && !v.wreck && n <= 3 && Math.random() < 0.3 + (1 - fear) * 0.2;
        if (drives) {
          // the keys are still in it: floor it
          v.pids = v.hide.map((i) => A.pid[i]);
          v.occ = v.hide.length; v.kind = 'civ'; v.closed = false;
          for (const i of v.hide) { CAR.delete(i); }
          const ids = v.hide.slice(); v.hide = [];
          v.sayUntil = W.t + 2.2; v.sayT = pick(['GO GO GO!', 'Drive! DRIVE!', 'Hold on!']);
          driveOff(v, ids);
          continue;
        }
        if (v.chp < 50 && Math.random() < 0.2 + fear * 0.2) {
          // the glass is gone: better to run than wait
          say(lead, pick(['RUN!', "We can't stay here!", 'Out! Out the other side!']), 1.5);
          for (const i of v.hide.slice()) getOut(v, i, true);
        }
      }
    }
  }
}
// the car pulls away with them inside. They go with it (and climb out wherever it ends up).
function driveOff(v, ids) {
  for (const i of ids) release(i);
  v.state = 'road'; goLoose(v);
  sfx('engStart', v.x, v.z, 0.8);
}
