// Keeps a game moving from the first bite to the end of the night, about half an hour.
// It never decides who lives. It watches how the city is doing against the shape of a good story, makes the infected
// hungrier or slower to match, and when things go quiet it sets off the next big moment.
import { W } from './state.js';
import { S } from './sim.js';

// how much of the city is still alive, minute by minute after the first one turned
const ARC = [[0, 1], [5, 0.985], [8, 0.94], [11, 0.86], [14, 0.75], [17, 0.62], [20, 0.49], [23, 0.36], [26, 0.25], [29, 0.17], [34, 0.1], [60, 0.04]];
export function arcAt(m) { for (let k = 1; k < ARC.length; k++) if (m < ARC[k][0]) { const [a, p] = ARC[k - 1], [b, q] = ARC[k]; return p + (q - p) * (m - a) / (b - a); } return 0.03; }
export const D = { fate: 1, pop: 0, t: 0, hungry: 0 };
export function resetDirector() { Object.assign(D, { fate: 0, pop: 0, t: 0, hungry: 0.5 }); W.hunt = 0; W.lull = 0; }
export const minutes = () => (W.outbreakT >= 0 ? (W.t - W.outbreakT) / 60 : -1);
export const alive = () => S.street + S.indoor;
export function updateDirector(dt) {
  D.t -= dt; if (D.t > 0) return; D.t = 2;
  if (W.outbreakT < 0) { W.hunt = 0; return; } if (!D.fate) D.fate = 0.68 + Math.random() * 0.55; // (rolled here, so every run has its own)
  const n = alive(); if (n > D.pop) D.pop = n;
  const m = minutes(), f = n / Math.max(1, D.pop), want = arcAt(m * D.fate);
  // too many still alive: hungrier. Too few: they slow down, and there's room for people to do things
  const base = 0.5 + 0.065 * Math.max(0, Math.min(16, m * D.fate - 5)); D.hungry += (Math.max(0.3, Math.min(2.8, base + (f - want) * 5)) - D.hungry) * 0.15;
  W.hunt = W.phase < 2 ? 0 : W.phase === 2 ? 0.25 : D.hungry * (0.85 + 0.45 * W.night) * (W.t < W.lull ? 0.4 : 1); // the first hour of a morning is theirs, not the infected's
}
