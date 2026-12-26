// How far gone each part of the city is, from 0 (an ordinary day) to about 4 (nobody left).
// It is kept on a coarse grid and only ever goes up. Nothing changes a block at a time: every tree, car, lamp and
// wall reads the number where it stands, adds its own bit of luck, and moves to its next stage on its own.
import * as THREE from 'three';
import { W } from './state.js';
import { C, MAP, RIVER, RP } from './city.js';
import { zlist, A } from './sim.js';

export const DN = 64, DC = MAP / DN;
export const D = new Float32Array(DN * DN);
const heat = new Float32Array(DN * DN), luck = new Float32Array(DN * DN), px = new Uint8Array(DN * DN);
export const decayTex = new THREE.DataTexture(px, DN, DN, THREE.RedFormat, THREE.UnsignedByteType);
decayTex.minFilter = decayTex.magFilter = THREE.LinearFilter; decayTex.generateMipmaps = false; decayTex.unpackAlignment = 1;
for (let k = 0; k < D.length; k++) { const s = Math.sin(k * 12.9898) * 43758.5453; luck[k] = s - Math.floor(s); }

export function resetDecay() { D.fill(0); heat.fill(0); px.fill(0); decayTex.needsUpdate = true; tick = 0; ver++; }
export const cellAt = (x, z) => Math.max(0, Math.min(DN - 1, (z / DC) | 0)) * DN + Math.max(0, Math.min(DN - 1, (x / DC) | 0));
export function decayAt(x, z) { // smooth between cells
  const u = Math.max(0, Math.min(DN - 1.001, x / DC - 0.5)), v = Math.max(0, Math.min(DN - 1.001, z / DC - 0.5)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * DN + i;
  return (D[k] * (1 - a) + D[k + 1] * a) * (1 - b) + (D[k + DN] * (1 - a) + D[k + DN + 1] * a) * b;
}
// something terrible happened here (explosions, massacres)
export function hurt(x, z, n) { D[cellAt(x, z)] = Math.min(4, D[cellAt(x, z)] + n); }

export const FLOOR = [0, 0.12, 0.5, 0.95, 1.35, 1.75]; // what the news alone does to a street, by phase
let tick = 0; export let ver = 0;
export function updateDecay(dt) {
  tick += dt; if (tick < 1) return; const step = Math.min(8, tick); tick = 0;
  if (W.outbreakT < 0 && W.phase === 0) return;
  heat.fill(0);
  for (const i of zlist) heat[cellAt(A.x[i], A.z[i])] += 1;
  for (const b of C.buildings) if (b.inf > 0 && b.door) heat[cellAt(b.door.x, b.door.z)] += Math.min(5, b.inf * 0.4);
  const base = FLOOR[W.phase] + (W.phase >= 5 ? Math.min(0.9, (W.t - W.phaseSimT[5]) / 260) : 0), er = (RP(RIVER + 1) / DC) | 0;
  for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) {
    const k = j * DN + i, F = (W.standDown ? 0 : base) * (0.55 + 0.9 * luck[k]) * (i > er ? 0.5 : 1); let d = D[k];
    if (d < F) d += (F - d) * (1 - Math.exp(-0.035 * step));
    let h = heat[k], up = 0;
    for (const q of [i ? k - 1 : k, i < DN - 1 ? k + 1 : k, j ? k - DN : k, j < DN - 1 ? k + DN : k]) { h += heat[q] * 0.3; if (D[q] > up) up = D[q]; }
    if (h > 0.5) d += step * 0.0042 * Math.min(14, h) * Math.max(0, 1 - d / 4);
    if (up > 2.5 && d < up - 0.5 && d > 0.5) d += step * 0.007 * (up - 2.3); // trouble spills into the next street
    D[k] = d; px[k] = Math.min(255, d * 60);
  }
  decayTex.needsUpdate = true; ver++;
}
// shared by the ground and the walls: dirt first, then dead grass, then soot and dried blood
export const DECAY_GLSL = `
uniform sampler2D uDec; uniform float uDecS;
float dh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float dn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dh(i), dh(i + vec2(1, 0)), f.x), mix(dh(i + vec2(0, 1)), dh(i + vec2(1, 1)), f.x), f.y); }
float decayLv(vec2 g){ return texture2D(uDec, g * uDecS).r * 4.25; }
// dried blood in patches and drag marks, and soot; amt 0..1
vec3 stains(vec3 c, vec2 g, float amt){
  if (amt <= 0.0) return c;
  float soot = smoothstep(0.80 - amt * 0.22, 1.0 - amt * 0.12, dn(g * 0.11 + 31.0) * 0.72 + dn(g * 0.5) * 0.28);
  c = mix(c, vec3(0.13, 0.12, 0.115), soot * 0.75);
  float a = dn(g * 0.19 + 11.0) * 0.55 + dn(g * 0.8) * 0.30 + dn(g * 2.6) * 0.15, pool = smoothstep(0.86 - amt * 0.17, 0.90 - amt * 0.17, a);
  float drag = smoothstep(0.90 - amt * 0.10, 0.95 - amt * 0.10, dn(vec2(dot(g, vec2(0.8, 0.6)) * 0.12, dot(g, vec2(-0.6, 0.8)) * 1.1))) * smoothstep(0.3, 0.6, dn(g * 1.7));
  return mix(c, c * vec3(0.40, 0.235, 0.19) + vec3(0.022, 0.0, 0.0), max(pool, drag * 0.7) * 0.85);
}`;

export function pokeDecay() { for (let k = 0; k < D.length; k++) px[k] = Math.min(255, D[k] * 60); decayTex.needsUpdate = true; ver++; }
