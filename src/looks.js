// What a person looks like. It comes from who they are, so the same person has the same
// clothes, hair and skin in the street, in a doorway and in a room.
import { duty, hf, ident } from './persons.js';

export const SKIN = [[0.94, 0.78, 0.65], [0.85, 0.66, 0.5], [0.72, 0.52, 0.38], [0.55, 0.38, 0.27], [0.4, 0.28, 0.2], [0.96, 0.84, 0.72]];
export const PANTS = [[0.18, 0.22, 0.35], [0.12, 0.12, 0.13], [0.35, 0.33, 0.3], [0.55, 0.5, 0.42], [0.22, 0.26, 0.4], [0.4, 0.4, 0.42], [0.62, 0.58, 0.5]];
export const HAIR = [[0.08, 0.06, 0.05], [0.12, 0.09, 0.06], [0.3, 0.2, 0.12], [0.55, 0.42, 0.25], [0.8, 0.68, 0.42], [0.55, 0.55, 0.55], [0.05, 0.05, 0.05], [0.45, 0.2, 0.1]];
export const SHIRT = [[0.85, 0.85, 0.85], [0.15, 0.17, 0.2], [0.3, 0.39, 0.55], [0.6, 0.27, 0.25], [0.38, 0.5, 0.38], [0.76, 0.66, 0.42], [0.5, 0.42, 0.52],
  [0.76, 0.54, 0.46], [0.42, 0.54, 0.62], [0.55, 0.55, 0.5], [0.95, 0.95, 0.9], [0.25, 0.25, 0.28], [0.75, 0.6, 0.45]];
const at = (arr, pid, salt) => arr[Math.floor(hf(pid, salt) * arr.length)];

const UNIFORM = { 1: [[0.1, 0.13, 0.25], [0.08, 0.1, 0.2]], 4: [[0.44, 0.37, 0.22], [0.36, 0.3, 0.18]] };
export function looksOf(pid) {
  const u = UNIFORM[duty.get(pid)]; if (u) return { shirt: u[0].slice(), pants: u[1].slice(), hair: at(HAIR, pid, 103).slice(), skin: at(SKIN, pid, 104).slice() };
  const j = 0.85 + 0.25 * hf(pid, 105), s = at(SHIRT, pid, 101), old = ident(pid).age > 62;
  return { shirt: [s[0] * j, s[1] * j, s[2] * j], pants: at(PANTS, pid, 102).slice(), hair: (old ? HAIR[5] : hf(pid, 106) < 0.06 ? at(SKIN, pid, 104) : at(HAIR, pid, 103)).slice(), skin: at(SKIN, pid, 104).slice() };
}
// the turned are drained of colour: filthy clothes, ashen skin
export function drain(L, pid) {
  const r = (k) => hf(pid, 110 + k), c = L.shirt, g = (c[0] + c[1] + c[2]) / 3, q = r(0) * 0.06, p = L.pants;
  return { hair: L.hair, skin: [0.5 + 0.1 * r(1), 0.6 + 0.08 * r(2), 0.45 + 0.07 * r(3)],
    shirt: [c[0] * 0.45 + g * 0.2 + 0.14 + q, c[1] * 0.42 + g * 0.2 + 0.1 + q, c[2] * 0.4 + g * 0.2 + 0.09 + q],
    pants: [p[0] * 0.7 + 0.07, p[1] * 0.66 + 0.06, p[2] * 0.62 + 0.055] };
}
export const sleeves = (pid) => (hf(pid, 107) < 0.4 ? 1 : 0);
export const gore = (pid) => 0.28 + 0.36 * hf(pid, 108);
