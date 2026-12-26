// What a lost street does to the things in it: wrecks across the lanes, shopfronts kicked in, doors hanging open.
// decay.js says how far gone a place is; this file breaks real things there, a few at a time and never in plain sight.
import { C, insideBuilding } from './city.js';
import { W } from './state.js';
import { V, makeVehicle, vgrid, breakDoor } from './sim.js';
import { decayAt, D, DN, DC } from './decay.js';
import { winsOf, PLANK_HP } from './windows.js';
import { R, pick } from './util.js';

const AT = [1.15, 1.6, 2.1, 2.6]; // how bad it has to be for each next wreck
const TYPES = ['sedan', 'sedan', 'hatch', 'suv', 'pickup', 'van', 'taxi'], COL = [[0.76, 0.75, 0.72], [0.12, 0.12, 0.13], [0.55, 0.56, 0.58], [0.47, 0.16, 0.15], [0.2, 0.27, 0.38], [0.32, 0.33, 0.31], [0.66, 0.61, 0.52]];
let spots = null, done = null, tick = 0, bi = 0, made = 0;
export function resetRuin() { spots = null; done = new Uint8Array(DN * DN); tick = 0; bi = 0; made = 0; for (const b of C.buildings) b.ruined = 0; }
function survey() { // the places on the road, by decay cell, where a car could end up
  spots = new Map();
  for (const e of C.edges) {
    if (!e.on || e.bridge >= 0) continue; const a = C.nodes[e.a];
    if (a.fw || e.fw) continue;
    for (let s = 20; s < e.len - 20; s += 9) { const x = a.x + e.dx * s, z = a.z + e.dz * s, k = Math.min(DN - 1, (z / DC) | 0) * DN + Math.min(DN - 1, (x / DC) | 0); if (x < 5 || z < 5) continue; (spots.get(k) || spots.set(k, []).get(k)).push([x, z, e.dx, e.dz, e.hw || 8]); }
  }
}
const seen = (x, z) => { const v = W.camView; return v && v.h < 330 && x > v.x0 - 8 && x < v.x1 + 8 && z > v.z0 - 8 && z < v.z1 + 8; };
function wreckAt(k, bad) {
  const l = spots.get(k); if (!l) return true;
  for (let t = 0; t < 5; t++) {
    const [x0, z0, dx, dz, hw] = pick(l), side = Math.random() < 0.5 ? 1 : -1, kerb = Math.random() < 0.62, o = side * (kerb ? hw - R(0.2, 1.4) : R(3.6, 5.6)), x = x0 - dz * o, z = z0 + dx * o;
    if (seen(x, z)) return false; if (insideBuilding(x, z, 3)) continue;
    let clash = false; vgrid.query(x, z, 9, (j) => { const v = V[j]; if (v && v.state !== 'gone' && (v.x - x) ** 2 + (v.z - z) ** 2 < 40) { clash = true; return true; } }); if (clash) continue;
    const type = pick(TYPES), v = makeVehicle(type, 'civ', x, z, Math.atan2(dx * side, dz * side) + (kerb ? R(-0.35, 0.35) : R(-1.2, 1.2)));
    if (type !== 'taxi') v.col = pick(COL); v.occ = 0; v.ruin = true; v.sp = 0; const q = Math.random();
    if (q < 0.35 + bad * 0.1) { v.state = 'wreck'; v.wreck = true; v.tp = R(-0.03, 0.03); v.tr = R(-0.05, 0.05); if (Math.random() < 0.3 + bad * 0.12) { v.burned = true; v.burn = 0; } } else v.state = 'aband';
    made++; return true;
  }
  return true;
}
export function updateRuin(dt) {
  tick += dt; if (tick < 0.5) return; tick = 0;
  if (W.outbreakT < 0 && W.phase === 0) return; if (!done) resetRuin(); if (!spots) survey();
  let left = 3;
  if (made < 190 && V.length < 720) for (let n = 0; n < 700 && left > 0; n++) {
    const k = (Math.random() * D.length) | 0, q = done[k]; if (q >= AT.length || D[k] < AT[q] || !spots.has(k)) continue;
    if (Math.random() < 0.45) { done[k]++; continue; } if (wreckAt(k, q)) { done[k]++; left--; }
  }
  // the buildings: glass goes first, then the door
  for (let n = 0; n < 16; n++) {
    const b = C.buildings[(bi = (bi + 1) % C.buildings.length)]; if (!b.draw || !b.door || b.collapsed || b.channel || b.strong || b.occ > 0 && b.inf <= 0) continue;
    const l = decayAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); if (l < 1.3) continue;
    for (const w of winsOf(b)) if (w.st === 0 && Math.random() < (l - 1.1) * 0.35) { w.st = 1; w.planks = 0; w.php = PLANK_HP; w.brace = null; W.dirtyWin = true; }
    if (b.occ <= 0 && b.dst === 0 && l > 1.9 && Math.random() < 0.35 && !seen(b.door.x, b.door.z)) breakDoor(b);
  }
}
