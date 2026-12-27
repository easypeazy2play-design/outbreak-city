// Arroyo Stadium: an open-air shelter you can look down into. Once the Guard opens it, buses unload at the kerb and people
// on foot walk in between the stands, get looked over at the gate, and settle on the pitch or up in the seats. Everybody in
// it is a real person (indoor.js runs them), so if somebody hides a bite it can go from one tent to the whole place.
import { C } from './city.js';
import { W, addEvent } from './state.js';
import { A, ST, RO, MD,  grid, say, startFlee, zombiesNear, spawnCiv, KEPT } from './sim.js';
import { radio, sendUnit } from './response.js';
import { arrive } from './indoor.js';
import { GROUPS, gatherStreet, setOut, doorTo } from './trek.js';
import { stranger } from './persons.js';
import { musicSting } from './music.js';
import { RAID } from './unrest.js';
import { R, RI, pick } from './util.js';

let T = 0, s = null, inT = 0; const LOOKED = new Map();
export const ROOM = 2600;
export function resetStadium() { const b = C.special.stadiumB; T = 0; inT = 0; LOOKED.clear(); s = W.stadium = { open: false, lost: false, said: 0, turned: 0, came: 0, full: false, warn: 0, word: 0 }; if (b) { b.camp = false; b.lay = null; b.sc = null; b.occ = 0; b.inf = 0; b.pend.length = 0; b.dst = 0; b.dhp = 620; } }
export const taking = () => !!(s && s.open && !s.lost && !s.full && !W.sealedStadium);
export function openStadium(quiet = false) {
  const b = C.special.stadiumB; if (!b || s.open || s.lost) return; s.open = true; b.camp = true; b.lay = null; b.sc = null; b.dhp = 620; b.dst = 0; b.barr = 0; s.unit = sendUnit('guard', b.door.x, 181, 0, { fixed: true, name: 'stadium', post: { x: b.door.x, z: 178, fx: 0, fz: 1 } });
  if (!quiet) { radio('EAS', 'Arroyo Stadium on 2nd Street is open as an emergency shelter. Food, water and medical care. The National Guard is at the gate.'); W.news = 'Arroyo Stadium opens as an emergency shelter. Buses and people on foot are being let in.'; W.timeline.push({ clock: W.clock, text: 'Arroyo Stadium opens as a shelter' }); addEvent(b.door.x, b.door.z + 12, 6); }
}
// a bus at the kerb: some walk in past the camera, the rest are simply there
export function busIn(v) {
  const b = C.special.stadiumB, bites = v.hidden.map((h) => h + R(20, 60)); v.hidden = []; let n = v.load; v.load = 0; s.came += n;
  for (let k = 0; k < 16 && n > 0; k++) { const i = spawnCiv(v.x + R(-4, 4), 180 + R(-1.5, 1.5), 0, stranger()); if (i < 0) break; n--; if (bites.length && Math.random() < 0.3) { A.bite[i] = bites.pop(); A.hid[i] = 1; } A.mode[i] = MD.HIDE; A.tgt[i] = b.id; A.tm[i] = 0; A.panic[i] = 0.3; }
  arrive(b, n, bites);
}
const guards = (D) => { let n = 0; grid.query(D.x, D.z + 24, 27, (j) => { if (A.st[j] === ST.ALIVE && (A.role[j] === RO.SOLDIER || A.role[j] === RO.COP)) n++; }); return n; };
export function updateStadium(dt) {
  T += dt; if (T < 0.5) return; const step = T; T = 0; const b = C.special.stadiumB; if (!b || !s) return; const D = b.door;
  if (!s.open) { if (W.phase >= 3 && !W.ended && W.t - W.phaseSimT[3] > 25) openStadium(); return; }
  if (s.lost) return;
  b.barr = 0; b.doorPl = 0; s.full = b.occ > ROOM; s.guards = guards(D); const now = [];
  // at the gate: a medic with a torch. A bite in the open is turned away, a hidden one is found more often than not
  if (s.guards) grid.query(D.x, D.z + 8, 13, (j) => { if (A.st[j] !== ST.ALIVE || A.role[j] !== RO.CIV || !(A.bite[j] > 0) || A.mode[j] !== MD.HIDE || A.tgt[j] !== b.id || LOOKED.get(j) === A.pid[j]) return; LOOKED.set(j, A.pid[j]); if (Math.random() < (A.hid[j] ? 0.5 : 0.93)) now.push(j); });
  for (const j of now) { s.turned++; KEPT.delete(j); A.tgt[j] = -1; A.panic[j] = 0.9; startFlee(j, D.x, D.z); A.tm[j] = 7; say(j, pick(['It\'s a scratch! It\'s just a scratch!', 'Please. My kids are in there.', 'I\'m fine! Look at me, I\'m fine!']), 2.4); if (W.t - s.said > 45) { s.said = W.t; radio('UNIT', 'Stadium gate: got another bite. Turned them back. Keep the line moving.', true); } }
  // people who are near enough, and out of better ideas, head for it
  inT -= step; if (inT <= 0 && !s.full && b.inf <= 0 && !W.ended && zombiesNear(D.x, D.z + 14, 22) < 3) {
    const to = () => ({ ...doorTo('safe', b), z: 178, r: 14 }), mine = GROUPS.reduce((n, g) => n + (g.to.kind === 'safe' ? g.mem.length : 0), 0); inT = R(0.6, 1.4);
    if (mine < 170) for (let k = 0; k < 40; k++) { // whoever is out on foot
      const i = (Math.random() * A.n) | 0; if (A.st[i] !== ST.ALIVE || A.role[i] !== RO.CIV || A.brain[i] || KEPT.has(i) || RAID.has(i) || A.entT[i] > 0 || A.downT[i] > 0 || A.mode[i] !== MD.WALK && A.mode[i] !== MD.EVAC && A.mode[i] !== MD.EXIT && A.mode[i] !== MD.IDLE) continue;
      const d = Math.hypot(A.x[i] - D.x, A.z[i] - 178); if (d > 620 || Math.random() < d / 700 || A.x[i] > 1323) continue;
      const g = gatherStreet(A.x[i], A.z[i], 9, RI(1, 5), 'safe', to(), { wait: 0, sp: R(2.1, 2.9) }); if (g && Math.random() < 0.3) say(g.mem[0].i, pick(['The stadium. They\'re letting people in.', 'Come on, the stadium!', 'It\'s two blocks. We can make it.']), 2); break;
    }
    s.word -= 1; if (s.word <= 0 && mine < 220) { // and word goes round the buildings nearby
      for (let k = 0; k < 14; k++) { const q = pick(C.buildings); if (!q.draw || !q.door || q.door.wx === undefined || q.occ < 4 || q.inf > 0 || q.dst !== 0 || q.strong || q.station || q.hospital || q.wentT > W.t || Math.hypot(q.door.x - D.x, q.door.z - 178) > 420) continue; q.wentT = W.t + 60; setOut(q, RI(2, 6), 'safe', to(), { sp: R(2.1, 2.9) }); s.word = 2; break; }
    }
  }
  // a big crowd in a small place
  if (b.occ > 700 && W.t - s.warn > 170 && Math.random() < 0.02) { s.warn = W.t; radio('CB', pick([`There's more than ${Math.floor(b.occ / 100) * 100} of us in the stadium now. Two toilets are still working.`, 'Stadium: water is down to one bottle a day each. The kids go first.', 'Stadium: people are sleeping in the seats. It\'s cold, but there\'s a wall.', 'Somebody\'s coughing in the next tent. Nobody\'s saying anything about it.']), true); }
  if (b.inf > 0 && !s.inside) { s.inside = W.t; b.overrunMsg = true; }
  if (b.inf <= 0 && s.inside && b.occ > 0) { s.inside = 0; b.overrunMsg = false; radio('CMD', 'Stadium reports the disturbance is over. The dead are being taken out through the north tunnel.'); }
  if (b.inf > 0 && (b.occ <= 0 || b.inf > b.occ * 1.6)) fallen(b);
}
function fallen(b) {
  s.lost = true; b.overrunMsg = true; const n = b.inf; if (b.place) b.place.lost = true;
  radio('CMD', `We've lost the stadium. Everyone in it. If you can hear the gate, do not open it.`); W.news = 'Arroyo Stadium shelter has fallen. Thousands were inside.'.replace('Thousands', s.came + n > 1500 ? 'Thousands' : 'Hundreds'); W.timeline.push({ clock: W.clock, text: 'The stadium shelter falls' }); addEvent(b.door.x, b.door.z, 10); musicSting(1);
}
