// The army comes by air. Troops slide down ropes from a helicopter over the street; Humvees arrive hanging under a
// twin-rotor cargo helicopter and are set down on the road.
import { W, addNoise } from './state.js';
import { MAP } from './city.js';
import { makeVehicle } from './sim.js';
import { R } from './util.js';
import { sfx } from './audio.js';

export const ropes = []; // what the renderer draws this frame: [x0,y0,z0, x1,y1,z1]
const jobs = [];
export function resetAirlift() { jobs.length = 0; ropes.length = 0; }
export const airJobs = () => jobs.length;

function fly(v, dt, x, z, y, speed) { // ease toward a point; true once there
  const dx = x - v.x, dz = z - v.z, d = Math.hypot(dx, dz), want = Math.min(speed, 2.2 + d * 0.55);
  v.sp += Math.max(-14 * dt, Math.min(11 * dt, want - v.sp));
  if (d > 0.05) { const st = Math.min(d, v.sp * dt); v.x += (dx / d) * st; v.z += (dz / d) * st; }
  if (d > 9) { let a = Math.atan2(dx, dz) - v.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); v.yaw += a * Math.min(1, dt * 1.8); v.tr = -a * 0.25; } else v.tr = (v.tr || 0) * 0.94;
  v.tp = Math.min(0.2, v.sp * 0.006) * (d > 20 ? 1 : 0.3);
  v.y += Math.max(-7 * dt, Math.min(9 * dt, y - v.y)); v.ry = (v.ry || 0) + dt * 25;
  return d < 0.9 && Math.abs(v.y - y) < 0.35;
}
// job: { x, z, yaw, drop(): called for each soldier, n } or { x, z, yaw, cargo: vehicle type, landed(v) }
export function airlift(job) {
  const big = !!job.cargo, v = makeVehicle(big ? 'cheli' : 'heli', 'air', MAP + 90 + R(0, 160), Math.max(40, Math.min(MAP - 40, job.z + R(-260, 260))), -Math.PI / 2);
  v.state = 'air'; v.unit = -1; v.heli = big ? 'cargo' : 'troop'; v.col = [0.29, 0.31, 0.22]; v.y = W.cap + 26; v.sp = 34; v.army = true;
  const J = { ...job, v, st: 0, t: 0, k: 0 }; jobs.push(J);
  if (big) { const c = (J.c = makeVehicle(job.cargo, 'unit', v.x, v.z, v.yaw)); c.state = 'air'; c.unit = job.unit ?? -1; c.slung = true; c.upd = () => {}; c.lights = true; }
  v.upd = (_, dt) => step(J, dt);
  return J;
}
function step(J, dt) {
  const v = J.v, cruise = W.cap + 16 + (v.id % 3) * 3, hover = J.cargo ? 7.4 : 8.6;
  J.t += dt; if (Math.random() < dt * 0.6) addNoise(v.x, v.z, 80, 2, 0);
  if (J.st === 0) { if (fly(v, dt, J.x, J.z, cruise, 46)) { J.st = 1; J.t = 0; } }
  else if (J.st === 1) { let a = (J.yaw || 0) - v.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); v.yaw += a * Math.min(1, dt * 1.6); if (fly(v, dt, J.x, J.z, hover, 4)) { J.st = 2; J.t = 0; if (J.c) set(J); } }
  else if (J.st === 2) {
    fly(v, dt, J.x, J.z, hover + Math.sin(W.t * 1.3) * 0.15, 2);
    if (J.cargo) { if (J.t > 1.2) J.st = 3; } else if (J.k < J.n) { if (J.t > 0.42) { J.t = 0; const s = J.k % 2 ? 1 : -1, c = Math.cos(v.yaw), n = Math.sin(v.yaw); J.drop(v.x + c * s * 1.5 + n * 0.4, v.z - n * s * 1.5 + c * 0.4, v.y - 0.6, J.k); J.k++; } } else if (J.t > 1.6) { J.st = 3; }
  } else { J.gx = J.gx || MAP + 260; fly(v, dt, J.st === 3 && v.y < cruise - 4 ? v.x + Math.sin(v.yaw) * 3 : J.gx, J.st === 3 && v.y < cruise - 4 ? v.z + Math.cos(v.yaw) * 3 : J.z, cruise, 46); if (v.x > MAP + 200) { v.state = 'gone'; jobs.splice(jobs.indexOf(J), 1); return; } }
  const c = J.c; if (c && c.slung) { c.x = v.x; c.z = v.z; c.yaw = v.yaw; c.y = Math.max(0, v.y - 7.3); c.tr = (v.tr || 0) * 0.6; c.tp = -(v.tp || 0) * 0.5; }
}
function set(J) { // wheels on the ground, hooks off
  const c = J.c; c.slung = false; c.upd = null; c.y = 0; c.tr = c.tp = 0; c.jolt = 0.5; c.state = 'stop'; c.parked = true; c.sp = 0; sfx('carDoor', c.x, c.z, 0.8); J.landed(c);
}
export function drawRopes() { // called by the renderer
  ropes.length = 0;
  for (const J of jobs) {
    const v = J.v, c = Math.cos(v.yaw), n = Math.sin(v.yaw);
    if (J.c && J.c.slung) for (const [a, b] of [[-0.8, 1.6], [0.8, 1.6], [-0.8, -1.6], [0.8, -1.6]]) ropes.push([v.x, v.y + 0.5, v.z, J.c.x + c * a + n * b, J.c.y + 1.75, J.c.z - n * a + c * b]);
    else if (!J.cargo && J.st === 2) for (const s of [-1, 1]) ropes.push([v.x + c * s * 1.35 + n * 0.4, v.y + 0.7, v.z - n * s * 1.35 + c * 0.4, v.x + c * s * 1.5 + n * 0.4, 0, v.z - n * s * 1.5 + c * 0.4]);
  }
  return ropes;
}
