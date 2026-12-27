// Military Humvee with a roof-mounted machine gun. The gun only works with a soldier standing in the hatch;
// the turret turns on its own to follow the gunner's aim. The infected can drag the gunner down off the roof,
// and then someone else has to climb up - or the gun goes quiet.
import { W, CFG, addNoise } from './state.js';
import { A, ST, RO, MD, V, zgrid, grid, zlist, kill, say, losClear, knockDown, spawnResponder, makeVehicle } from './sim.js';
import { sfx } from './audio.js';
import { fx_tracer, fx_blood } from './render.js';
import { R, pick, angDiff } from './util.js';
import { fatigueOf, tire } from './fatigue.js';
import { startAct, ACT } from './acts.js';

export const GUNNER = new Map(); // agent -> humvee
const BELT = 200;

export function resetHumvees() { GUNNER.clear(); }
export function isGunner(i) { return GUNNER.has(i); }

export function setupHumvee(v) {
  v.type = 'humvee'; v.armored = true; v.ty = v.yaw; v.belt = BELT; v.reloadT = 0; v.burst = 0; v.burstT = 0; v.pickT = 0; v.tgt = -1; v.gunner = -1;
  v.col = [0.4, 0.4, 0.3]; v.climbing = -1; v.climber = -1;
}
export function mount(v, i) {
  if (i < 0 || A.st[i] !== ST.ALIVE) return false;
  if (v.gunner >= 0 && GUNNER.get(v.gunner) === v) return false;
  v.gunner = i; GUNNER.set(i, v);
  A.ovr[i] = 0; A.mode[i] = MD.RM;
  sfx('carDoor', v.x, v.z, 0.5);
  return true;
}
function dismount(v, pulled = false, by = -1) {
  const i = v.gunner;
  v.gunner = -1;
  if (i < 0) return;
  GUNNER.delete(i);
  if (A.st[i] !== ST.ALIVE) return;
  // dropped (or dragged) off the side onto the street
  const s = Math.random() < 0.5 ? 1 : -1, c = Math.cos(v.yaw), sn = Math.sin(v.yaw);
  const hx = v.x - sn * 0.35, hz = v.z - c * 0.35, gx = v.x + c * s * (v.W / 2 + 0.8), gz = v.z - sn * s * (v.W / 2 + 0.8);
  if (pulled) say(i, pick(["They've got me!", "I'm off the gun!", 'Get it off me!']), 1.6);
  // dragged (or climbing) down off the side
  startAct(i, { clip: pulled ? 'dragDown' : 'hatchClimb', dur: pulled ? 0.9 : 0.8, from: [hx, hz, 1.25], to: [gx, gz, 0], h: Math.atan2(v.x - gx, v.z - gz),
    onDone: (k) => { if (pulled && by >= 0 && A.st[by] === ST.ZOMBIE && A.st[k] === ST.ALIVE) knockDown(by, k, 3, true); } });
}

// up the side and in through the hatch
export function climbUp(v, i, done) {
  const c = Math.cos(v.yaw), sn = Math.sin(v.yaw);
  const side = ((A.x[i] - v.x) * c - (A.z[i] - v.z) * sn) >= 0 ? 1 : -1;
  const fx = v.x + c * side * (v.W / 2 + 0.55), fz = v.z - sn * side * (v.W / 2 + 0.55);
  const hx = v.x - sn * 0.35, hz = v.z - c * 0.35;
  v.climbing = i;
  sfx('carDoor', v.x, v.z, 0.4);
  startAct(i, { clip: 'hatchClimb', dur: 1.3, from: [fx, fz, 0], to: [hx, hz, 1.25], h: Math.atan2(hx - fx, hz - fz), onDone: () => { v.climbing = -1; done(); } });
}
// a military Humvee placed at a spot with its own gunner (bridges, checkpoints)
export function placeHumvee(x, z, yaw, unitId = -1) {
  const v = makeVehicle('humvee', 'unit', x, z, yaw);
  setupHumvee(v); v.state = 'stop'; v.unit = unitId; v.parked = true; v.lights = true;
  const i = spawnResponder(x + 2, z, RO.SOLDIER, unitId, { weap: 2 });
  if (i >= 0) mount(v, i);
  return v;
}

function pickTarget(v) {
  let best = -1, bd = 75 * 75;
  const gx = v.x, gz = v.z;
  for (const j of zlist) {
    const dx = A.x[j] - gx, dz = A.z[j] - gz, d2 = dx * dx + dz * dz;
    if (d2 >= bd || d2 < 4) continue;
    // never fire into our own people or civilians standing near it
    let clear = true;
    grid.query(A.x[j], A.z[j], 2.6, (k) => { if (A.st[k] === ST.ALIVE && k !== v.gunner) clear = false; });
    if (!clear || !losClear(gx, gz, A.x[j], A.z[j])) continue;
    bd = d2; best = j;
  }
  return best;
}

export function updateHumvees(dt) {
  for (const v of V) {
    if (v.type !== 'humvee' || v.state === 'gone') continue;
    if (v.ty === undefined) setupHumvee(v);
    const g = v.gunner;
    // no one on the gun: the nearest soldier from the unit climbs up
    if (g < 0 || A.st[g] !== ST.ALIVE || GUNNER.get(g) !== v) {
      if (g >= 0) { GUNNER.delete(g); v.gunner = -1; }
      if (v.wreck || v.burn > 0) continue;
      if (v.climbing >= 0 && ACT.has(v.climbing)) continue;
      if (v.climber >= 0 && A.st[v.climber] === ST.ALIVE && ACT.has(v.climber)) { /* climbing */ }
      else if (v.climber >= 0 && A.st[v.climber] === ST.ALIVE) {
        const c = v.climber, d = Math.hypot(A.x[c] - v.x, A.z[c] - v.z);
        A.ovr[c] = 2; A.ogx[c] = v.x; A.ogz[c] = v.z;
        if (d < 2.4 && !ACT.has(c)) {
          climbUp(v, c, () => { v.climber = -1; if (A.st[c] === ST.ALIVE) { mount(v, c); say(c, pick(["I'm on the gun!", 'Gun is up!', 'Got it, I got the gun!']), 1.5); } });
        }
      } else {
        v.climber = -1;
        let best = -1, bd = 20 * 20;
        grid.query(v.x, v.z, 20, (k) => {
          if (A.st[k] !== ST.ALIVE || A.role[k] !== RO.SOLDIER || GUNNER.has(k) || ACT.has(k)) return;
          if (v.unit >= 0 && A.unit[k] !== v.unit) return;
          const d2 = (A.x[k] - v.x) ** 2 + (A.z[k] - v.z) ** 2; if (d2 < bd) { bd = d2; best = k; }
        });
        if (best >= 0) { v.climber = best; say(best, pick(['Get on that gun!', "I'll take the gun!", 'Covering, moving to the gun!']), 1.5); }
      }
      continue;
    }
    // the gunner rides in the hatch: up through the roof, facing where the gun points
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    A.x[g] = v.x - s * 0.35; A.z[g] = v.z - c * 0.35; A.vx[g] = A.vz[g] = 0; A.h[g] = v.ty; A.mode[g] = MD.RM; A.ovr[g] = 0;
    if (v.wreck || v.burn > 0) { dismount(v); continue; }
    // the infected climbing onto the bonnet and roof, grabbing for whoever's up there
    let press = 0, grabber = -1;
    zgrid.query(v.x, v.z, v.L / 2 + 1.4, (j) => { if (A.st[j] === ST.ZOMBIE && Math.hypot(A.x[j] - v.x, A.z[j] - v.z) < v.L / 2 + 1.2) { press++; grabber = j; } });
    if (press && Math.random() < dt * 0.06 * press) { dismount(v, true, grabber); continue; }
    if (press >= 2 && Math.random() < dt * 0.4) sfx('bash', v.x, v.z, 0.5);
    // aim: pick a target every so often, swing the turret round to it
    v.pickT -= dt;
    if (v.pickT <= 0 || v.tgt < 0 || A.st[v.tgt] !== ST.ZOMBIE) { v.pickT = R(0.3, 0.6); v.tgt = pickTarget(v); }
    const t = v.tgt;
    const tired = fatigueOf(g);
    if (t >= 0) {
      const want = Math.atan2(A.x[t] - v.x, A.z[t] - v.z), da = angDiff(v.ty, want);
      const turn = 2.6 * (1 - tired * 0.4) * dt;
      v.ty += Math.max(-turn, Math.min(turn, da));
      // fire in bursts while it's on target
      if (v.reloadT > 0) { v.reloadT -= dt; if (v.reloadT <= 0) { v.belt = BELT; sfx('reloadR', v.x, v.z, 0.8); } continue; }
      if (Math.abs(da) < 0.12) {
        if (v.burst <= 0) { v.burstT -= dt; if (v.burstT <= 0) { v.burst = Math.round(R(5, 10)); v.burstT = R(0.7, 1.6) * (1 + tired * 0.8); } }
        if (v.burst > 0) {
          v.cd = (v.cd || 0) - dt;
          if (v.cd <= 0) { v.cd = 0.085; v.burst--; fire(v, g, t, tired); }
        }
      }
    } else if (v.reloadT > 0) { v.reloadT -= dt; if (v.reloadT <= 0) { v.belt = BELT; sfx('reloadR', v.x, v.z, 0.8); } }
  }
}
function fire(v, g, t, tired) {
  const d = Math.hypot(A.x[t] - v.x, A.z[t] - v.z);
  const mx = v.x + Math.sin(v.ty) * 1.5, mz = v.z + Math.cos(v.ty) * 1.5;
  const p = Math.max(0.12, 0.62 - d * 0.004 - W.night * 0.08 - (W.fogK || 0) * 0.15 - tired * 0.25 - (W.slack || 0) * 0.2);
  const hit = Math.random() < p;
  const ex = hit ? A.x[t] : A.x[t] + R(-2.5, 2.5) + Math.sin(v.ty) * R(1, 6), ez = hit ? A.z[t] : A.z[t] + R(-2.5, 2.5) + Math.cos(v.ty) * R(1, 6);
  if (v.belt % 2 === 0) fx_tracer(mx, mz, ex, ez, 1, 0.75, 0.35);
  sfx('mg', v.x, v.z, 0.9); A.fireT[g] = 0.16;
  addNoise(v.x, v.z, 260, 1.5, 1);
  tire(g, 0.006);
  if (hit) {
    fx_blood(A.x[t], A.z[t], 0.6);
    if (Math.random() < 0.12) { kill(t, 'shot', true); W.stats.headshots = (W.stats.headshots || 0) + 1; }
    else { A.hp[t] -= 30; A.stagT[t] = 0.25; if (A.hp[t] <= 0) kill(t, 'shot'); }
    if (A.st[t] !== ST.ZOMBIE) v.tgt = -1;
  }
  v.belt--;
  if (v.belt <= 0) { v.reloadT = R(5, 7) * (1 + tired * 0.5); v.burst = 0; say(g, pick(['Reloading!', 'Changing belts!', 'Gun dry! Reloading!']), 1.5); }
  if (Math.random() < 0.015) say(g, pick(['Get some!', 'Keep them back!', "There's too many!", 'Contact front!']), 1.4);
}
