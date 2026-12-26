// The police stations. Every patrol car and SWAT truck leaves from one of them, and when the infected get inside and
// nobody is left alive in there, that station stops answering. Lose them all and nobody comes any more.
import { W } from './state.js';
import { C, roadPath, RP, RIVER } from './city.js';

const NAMES = ['Harbor Street', 'Northgate', 'Mission', 'Millrace', 'Eastbank'];
// picked while the city is being built, one in each quarter and one across the river
export function pickStations(map) {
  const S = [], hq = C.special.hqB, T = [[0.2, 0.2], [0.55, 0.16], [0.2, 0.8], [0.55, 0.82], [0.88, 0.5]];
  T.forEach(([u, v], k) => {
    let best = null, bd = 1e18;
    for (const b of C.buildings) {
      const lot = C.lots[b.lot], w = b.x1 - b.x0, d = b.z1 - b.z0;
      if (!b.draw || !b.door || b.channel || b.hospital || b.shelter || b.noOcc || b === hq || b.station || S.includes(b) || (lot.kind !== 'lowrise' && lot.kind !== 'midrise')) continue;
      if (w < 16 || d < 16 || w * d > 1500) continue;
      const q = (b.x0 - u * map) ** 2 + (b.z0 - v * map) ** 2; if (q < bd) { bd = q; best = b; }
    }
    if (best) S.push(Object.assign(best, { station: { id: k + 1, name: NAMES[k] + ' Station', lost: false }, name: NAMES[k] + ' Police Station', use: 'station', style: 1, h: 8.4, h0: 8.4, wall: [0.7, 0.67, 0.6], occ: 16 }));
  });
  if (hq) { hq.station = { id: 0, name: 'Headquarters', lost: false, hq: true }; S.unshift(hq); }
  C.special.stations = S;
}
export const stations = () => (C.special.stations || []);
export const liveStations = () => stations().filter((b) => !b.station.lost);
export function resetStations() { for (const b of stations()) b.station.lost = false; }

export function nearestStation(x, z) {
  let best = null, bd = 1e18;
  for (const b of liveStations()) { if (W.sealed && b.x0 < RP(RIVER + 1)) continue; const d = (b.door.x - x) ** 2 + (b.door.z - z) ** 2 + Math.random() * 30000; if (d < bd) { bd = d; best = b; } }
  return best;
}
// the way out of the yard: the street in front of the station, then on along the roads
export function routeFrom(b, target) {
  const x = b.door.x, z = b.door.z; let e = null, s = 0, bd = 1e18;
  for (const q of C.edges) {
    if (!q.on || q.bridge >= 0 || q.blocked) continue; const a = C.nodes[q.a], t = Math.max(14, Math.min(q.len - 14, (x - a.x) * q.dx + (z - a.z) * q.dz)), d = (a.x + q.dx * t - x) ** 2 + (a.z + q.dz * t - z) ** 2;
    if (d < bd) { bd = d; e = q; s = t; }
  }
  if (!e) return null;
  let best = null, bl = 1e18;
  for (const dir of [1, -1]) { const to = dir > 0 ? e.b : e.a, rest = to === target ? [] : roadPath(to, target); if (!rest) continue; const L = rest.reduce((n, q) => n + C.edges[q.e].len, dir > 0 ? e.len - s : s); if (L < bl) { bl = L; best = { e: e.id, dir, s: dir > 0 ? s : e.len - s, path: [{ e: e.id, dir, to }, ...rest] }; } }
  return best;
}
// checked once a second: returns the stations that have just gone quiet
export function checkStations() {
  const out = [];
  for (const b of stations()) if (!b.station.lost && ((b.inf > 0 && b.occ <= 0) || b.collapsed || b.dst === 2)) { b.station.lost = true; out.push(b); }
  return out;
}
