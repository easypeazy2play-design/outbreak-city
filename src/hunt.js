// What keeps the infected coming. Hiding is no longer the same as being safe: they smell and hear the living behind the
// walls, gather at a building, get in, empty it, and move on to the next one.
//  - every horde (and every pack of stragglers) looks for the best building in reach once the noise dies down
//  - whoever arrives spreads out over the doors and windows of a few buildings at a time, so the rest of a street can listen to it
//  - W.hunt (0..2) is how hungry they are. director.js turns it up and down so a night has its quiet stretches and never dies
import { C, MAP } from './city.js';
import { W } from './state.js';

const CS = 80, NC = Math.ceil(MAP / CS);
let cells = null, att = null, seenT = null;
const usable = (b) => b.door && !b.channel && (!b.shelter || b.camp);
export function resetHunt() {
  cells = Array.from({ length: NC * NC }, () => []); att = new Int16Array(C.buildings.length); seenT = new Float32Array(C.buildings.length).fill(-999); W.hunt = 0;
  C.buildings.forEach((b) => { if (usable(b)) cells[Math.min(NC - 1, Math.max(0, (b.door.z / CS) | 0)) * NC + Math.min(NC - 1, Math.max(0, (b.door.x / CS) | 0))].push(b); });
}
export const isPrey = (b) => b.occ > 0 && !b.collapsed && !(b.burn > 0);
// every building with a door within r of here
export function around(x, z, r, fn) {
  if (!cells) resetHunt();
  const a0 = Math.max(0, ((x - r) / CS) | 0), a1 = Math.min(NC - 1, ((x + r) / CS) | 0), b0 = Math.max(0, ((z - r) / CS) | 0), b1 = Math.min(NC - 1, ((z + r) / CS) | 0);
  for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) for (const q of cells[b * NC + a]) { const d = Math.hypot(q.door.x - x, q.door.z - z); if (d < r) fn(q, d); }
}
// how many of them it takes: a handful for a house, a crowd for an office block, everyone there is for a stronghold
export const crowdFor = (b) => (b.strong && !b.strong.fallen && !b.strong.done ? 400 : Math.min(26, 5 + b.occ * 0.3));
export const attackers = (b) => (att ? att[b.id] : 0);
export function clearAttackers() { if (!att || att.length !== C.buildings.length) resetHunt(); att.fill(0); }
export const addAttacker = (id) => { if (id >= 0 && id < att.length) att[id]++; };
// the closest building with people in it that isn't already swarming
export function preyNear(x, z, r) {
  let best = null, bd = 1e9; if (W.sealedEast && x > W.sealedEast) return null;
  around(x, z, r, (b, d) => { if (!isPrey(b) || b.strong && !b.strong.fallen || att[b.id] >= crowdFor(b)) return; const s = d * (b.bang > 0 || b.knock > 0 ? 0.6 : 1) - Math.min(20, b.occ * 0.4); if (s < bd) { bd = s; best = b; } });
  return best;
}
// where a horde should go next: many people, not too far, nobody else on it, and not the place it just came from
export function bestPrey(h) {
  let best = null, bs = 0;
  for (const r of [260, 620, 1500]) {
    around(h.x, h.z, r, (b, d) => {
      if (!isPrey(b) || b.strong && !b.strong.fallen || W.t - seenT[b.id] < 45 || W.sealedEast && (b.door.x > W.sealedEast) !== (h.x > W.sealedEast)) return;
      let s = (6 + Math.min(70, b.occ)) / (50 + d) * (0.6 + Math.random() * 0.8); if (b.place && !b.place.lost) s *= 1.8; if (W.camView && Math.abs(b.door.x - W.camView.cx) < 170 && Math.abs(b.door.z - W.camView.cz) < 170) s *= 1.35;
      for (const o of W.hordes) if (o !== h && o.prey === b) s *= 0.15;
      if (s > bs) { bs = s; best = b; }
    });
    if (best) { seenT[best.id] = W.t; return best; }
  }
  return null;
}
// on the march: whatever has people in it and is close enough to the road
export function wayside(h) {
  const L = []; around(h.x, h.z, 34 + Math.min(26, h.n * 0.08), (b, d) => { if (isPrey(b) && !(b.strong && !b.strong.fallen) && attackers(b) < crowdFor(b)) L.push([d - Math.min(15, b.occ * 0.3), b]); });
  return L.sort((p, q) => p[0] - q[0]).slice(0, Math.max(1, Math.min(6, Math.round((1 + h.n / 45) * Math.min(1.6, W.hunt))))).map((q) => q[1]);
}
// the buildings a horde standing here goes for at once
export function assaultList(h) {
  if (h.goal && h.goal.b) return isPrey(h.goal.b) ? [h.goal.b] : [];
  const L = []; around(h.x, h.z, 85, (b, d) => { if (isPrey(b) && !(b.strong && !b.strong.fallen)) L.push([d - (b === h.prey ? 60 : 0) - attackers(b) * 2, b]); });
  return L.sort((p, q) => p[0] - q[0]).slice(0, Math.max(1, Math.round((1 + h.n / 38) * Math.min(2, W.hunt)))).map((q) => q[1]);
}
