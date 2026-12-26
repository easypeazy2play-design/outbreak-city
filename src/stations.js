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

// ---------- fire stations, gun shops and supermarkets ----------
// Only the choosing happens here (the city is still being built); places.js runs them.
const PICK = {
  fire: { at: [[0.1, 0.52], [0.4, 0.34], [0.44, 0.68], [0.9, 0.24]], names: ['Engine Company 4', 'Engine Company 9', 'Engine Company 12', 'Engine Company 21'], kinds: ['lowrise', 'midrise'], min: 18, max: 1700, set: { use: 'station', style: 2, h: 7.6, h0: 7.6, wall: [0.56, 0.36, 0.29], occ: 12 } },
  guns: { at: [[0.3, 0.3], [0.52, 0.58]], names: ['Kessler Arms', 'the Olive St Gun Shop'], kinds: ['lowrise', 'midrise'], min: 11, max: 800, set: { use: 'shop', style: 6, h: 5.2, h0: 5.2, wall: [0.5, 0.47, 0.4], occ: 5 } },
  market: { at: [[0.24, 0.56], [0.6, 0.4], [0.4, 0.14], [0.9, 0.74]], names: ['Valencia Market', 'Pacific Foods', 'Grand Ave Market', 'Eastside Market'], kinds: ['lowrise', 'midrise', 'warehouse'], min: 19, max: 2600, set: { use: 'shop', style: 6, h: 6.4, h0: 6.4, wall: [0.74, 0.71, 0.63], occ: 26 } },
};
// chosen while the city is being built, after the police stations
export function pickPlaces(map) {
  const S = C.special, out = [];
  for (const [kind, K] of Object.entries(PICK)) K.at.forEach(([u, v], n) => {
    let best = null, bd = 1e18;
    for (const b of C.buildings) {
      const lot = C.lots[b.lot], w = b.x1 - b.x0, d = b.z1 - b.z0;
      if (!b.draw || !b.door || b.door.wx === undefined || b.channel || b.hospital || b.shelter || b.noOcc || b.station || b.place || b === S.hqB || b === S.conventionB || !K.kinds.includes(lot.kind)) continue;
      const front = b.door.nx ? d : w; if (Math.min(w, d) < Math.min(K.min, 16) || front < K.min || w * d > K.max) continue;
      const q = (b.x0 - u * map) ** 2 + (b.z0 - v * map) ** 2 - (kind === 'market' ? w * d * 25 : 0); if (q < bd) { bd = q; best = b; }
    }
    if (best) { Object.assign(best, K.set, { name: K.names[n], place: { kind, lost: false } }); out.push(best); }
  });
  for (const b of S.stations || []) b.place = { kind: b.station.hq ? 'hq' : 'police', lost: false };
  if (S.hospitalB) S.hospitalB.place = { kind: 'hospital', lost: false };
  if (S.stadiumB) S.stadiumB.place = { kind: 'shelter', lost: false };
  const cc = C.buildings.find((b) => b.name === 'Convention Center'); if (cc) cc.place = { kind: 'shelter', lost: false };
  S.places = [S.hospitalB, ...(S.stations || []), S.stadiumB, cc, ...out].filter(Boolean);
}
