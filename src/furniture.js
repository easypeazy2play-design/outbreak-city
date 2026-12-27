// Furniture: what each piece is like to move. The models themselves are made in Blender (tools/blender/furniture.py).
// Every model sits on y=0, centred on x/z, with its "front" facing +z.
import * as THREE from 'three';
import { meshGeo, hasModel } from './meshes.js';

// mass: 1 = one person carries it, 2 = carried/dragged by one person slowly, 3 = has to be pushed (or two people)
// str: how much it adds to a barricade; planks: boards you get by breaking it up; tall: can brace a window
export const FT = {
  sofa: { w: 2.0, d: 0.85, h: 0.85, mass: 3, str: 0.22, planks: 2 },
  armchair: { w: 0.85, d: 0.8, h: 0.85, mass: 2, str: 0.1 },
  coffee: { w: 1.1, d: 0.55, h: 0.42, mass: 1, str: 0.05, planks: 1 },
  tv: { w: 1.3, d: 0.45, h: 1.15, mass: 2, str: 0.08 },
  bed: { w: 1.55, d: 2.05, h: 0.6, mass: 3, str: 0.2, planks: 3 },
  bedS: { w: 0.95, d: 2.0, h: 0.55, mass: 2, str: 0.14, planks: 2 },
  dresser: { w: 1.2, d: 0.5, h: 0.95, mass: 2, str: 0.16, planks: 2, tall: true },
  wardrobe: { w: 1.1, d: 0.6, h: 1.95, mass: 3, str: 0.28, planks: 3, tall: true },
  bookshelf: { w: 1.0, d: 0.35, h: 1.85, mass: 2, str: 0.2, planks: 3, tall: true },
  dtable: { w: 1.6, d: 0.9, h: 0.76, mass: 2, str: 0.14, planks: 3 },
  chair: { w: 0.45, d: 0.48, h: 0.92, mass: 1, str: 0.04, planks: 1 },
  counter: { w: 2.4, d: 0.62, h: 0.92, mass: 9, str: 0 },
  fridge: { w: 0.8, d: 0.72, h: 1.8, mass: 3, str: 0.3, tall: true },
  stove: { w: 0.76, d: 0.65, h: 0.92, mass: 3, str: 0.18 },
  rug: { w: 2.2, d: 1.5, h: 0.01, mass: 9, str: 0 },
  plant: { w: 0.45, d: 0.45, h: 1.1, mass: 1, str: 0.02 },
  desk: { w: 1.5, d: 0.75, h: 0.75, mass: 2, str: 0.14, planks: 2 },
  ochair: { w: 0.6, d: 0.6, h: 1.05, mass: 1, str: 0.04 },
  filing: { w: 0.5, d: 0.65, h: 1.35, mass: 2, str: 0.2, tall: true },
  ctable: { w: 3.2, d: 1.2, h: 0.76, mass: 3, str: 0.2, planks: 4 },
  cooler: { w: 0.35, d: 0.35, h: 1.2, mass: 1, str: 0.03 },
  copier: { w: 1.0, d: 0.7, h: 1.1, mass: 3, str: 0.2 },
  cubicle: { w: 1.8, d: 0.08, h: 1.3, mass: 9, str: 0 },
  aisle: { w: 3.6, d: 0.9, h: 1.6, mass: 9, str: 0 },
  checkout: { w: 1.8, d: 0.8, h: 0.95, mass: 9, str: 0 },
  dcooler: { w: 2.4, d: 0.8, h: 2.0, mass: 9, str: 0 },
  crate: { w: 0.8, d: 0.8, h: 0.7, mass: 2, str: 0.12, planks: 2 },
  booth: { w: 1.6, d: 1.6, h: 1.15, mass: 9, str: 0 },
  rtable: { w: 0.8, d: 0.8, h: 0.75, mass: 1, str: 0.07, planks: 1 },
  bar: { w: 3.0, d: 0.7, h: 1.08, mass: 9, str: 0 },
  stool: { w: 0.4, d: 0.4, h: 0.75, mass: 1, str: 0.02 },
  rack: { w: 2.7, d: 1.1, h: 3.2, mass: 9, str: 0 },
  pallet: { w: 1.2, d: 1.0, h: 1.1, mass: 3, str: 0.2 },
  forklift: { w: 1.2, d: 2.6, h: 2.1, mass: 9, str: 0 },
  pew: { w: 3.0, d: 0.6, h: 0.95, mass: 3, str: 0.24, planks: 4 },
  altar: { w: 2.0, d: 0.9, h: 1.0, mass: 9, str: 0 },
  hbed: { w: 1.0, d: 2.1, h: 0.75, mass: 2, str: 0.16 },
  gurney: { w: 0.7, d: 1.95, h: 0.85, mass: 1, str: 0.08 },
  iv: { w: 0.4, d: 0.4, h: 1.9, mass: 1, str: 0.01 },
  monitor: { w: 0.5, d: 0.45, h: 1.45, mass: 1, str: 0.03 },
  curtain: { w: 2.4, d: 0.04, h: 2.0, mass: 9, str: 0 },
  nstation: { w: 3.2, d: 1.6, h: 1.1, mass: 9, str: 0 },
  wchair: { w: 0.65, d: 0.8, h: 0.95, mass: 1, str: 0.04 },
  wchairs: { w: 2.4, d: 0.6, h: 0.85, mass: 2, str: 0.12 },
  medcab: { w: 1.0, d: 0.45, h: 1.9, mass: 2, str: 0.2, tall: true },
  cot: { w: 0.75, d: 1.95, h: 0.45, mass: 1, str: 0.05 },
  sbag: { w: 0.8, d: 1.9, h: 0.12, mass: 9, str: 0 },
  cans: { w: 0.9, d: 0.6, h: 0.75, mass: 9, str: 0 },
  jugs: { w: 0.9, d: 0.6, h: 0.5, mass: 9, str: 0 },
  ammo: { w: 0.6, d: 0.35, h: 0.3, mass: 9, str: 0 },
  radio: { w: 1.3, d: 0.7, h: 1.05, mass: 9, str: 0 },
  firstaid: { w: 1.2, d: 0.6, h: 0.9, mass: 9, str: 0 },
  plank: { w: 1.45, d: 0.04, h: 0.16, mass: 1, str: 0 },
  hammer: { w: 0.1, d: 0.3, h: 0.04, mass: 1, str: 0 },
  splinter: { w: 0.9, d: 0.5, h: 0.12, mass: 9, str: 0 },
  toilet: { w: 0.45, d: 0.7, h: 0.8, mass: 9, str: 0 },
  bath: { w: 0.8, d: 1.75, h: 0.6, mass: 9, str: 0 },
  basin: { w: 0.75, d: 0.5, h: 0.9, mass: 9, str: 0 },
  nightst: { w: 0.45, d: 0.4, h: 0.55, mass: 1, str: 0.04, planks: 1 },
  lamp: { w: 0.4, d: 0.4, h: 1.6, mass: 1, str: 0.01 },
  shelf: { w: 1.8, d: 0.45, h: 1.8, mass: 2, str: 0.2, tall: true },
  washer: { w: 0.66, d: 0.64, h: 1.05, mass: 9, str: 0 },
  rail: { w: 1.5, d: 0.52, h: 1.5, mass: 1, str: 0.03 },
  display: { w: 1.62, d: 0.62, h: 1.1, mass: 9, str: 0 },
  tread: { w: 0.78, d: 1.7, h: 1.4, mass: 9, str: 0 },
  pool: { w: 2.5, d: 1.36, h: 0.85, mass: 9, str: 0 },
  arcade: { w: 0.66, d: 0.76, h: 1.75, mass: 3, str: 0.2, tall: true },
  piano: { w: 1.5, d: 0.6, h: 1.2, mass: 4, str: 0.35 },
  crib: { w: 1.24, d: 0.68, h: 1, mass: 1, str: 0.04 },
  island: { w: 2, d: 1, h: 0.96, mass: 9, str: 0 },
  stairs: { w: 1.34, d: 3.2, h: 2.6, mass: 9, str: 0 },
  bin: { w: 0.35, d: 0.35, h: 0.4, mass: 1, str: 0.01 },
};
// what goes up on the stadium's pitch. open: you can walk in at the ends
Object.assign(FT, {
  armytent: { w: 5.1, d: 6.5, h: 2.8, mass: 9, str: 0, m: 'armytent', open: true }, medtent: { w: 5.1, d: 6.5, h: 3, mass: 9, str: 0, m: 'medtent', open: true },
  dframe: { w: 1.56, d: 0.22, h: 2.1, mass: 9, str: 0 }, dframeh: { w: 1.56, d: 0.22, h: 2.1, mass: 9, str: 0 }, dframec: { w: 1.56, d: 0.22, h: 2.1, mass: 9, str: 0 }, dleaf: { w: 0.65, d: 0.06, h: 2, mass: 9, str: 0 }, dleafh: { w: 0.95, d: 0.06, h: 2, mass: 9, str: 0 }, dleafc: { w: 0.95, d: 0.06, h: 2, mass: 9, str: 0 },
  floodlight: { w: 1.4, d: 2.6, h: 6, mass: 9, str: 0, m: 'floodlight' }, toiletbox: { w: 1.2, d: 1.2, h: 2.3, mass: 9, str: 0, m: 'toiletbox' }, servingline: { w: 3.6, d: 0.8, h: 1.1, mass: 9, str: 0, m: 'servingline' },
  watertank: { w: 2.2, d: 3.1, h: 1.8, mass: 9, str: 0, m: 'watertank' }, genset: { w: 1.6, d: 2.5, h: 1.9, mass: 9, str: 0, m: 'genset' }, blastwall: { w: 1.5, d: 1.1, h: 3, mass: 9, str: 0, m: 'blastwall' }, crowdfence: { w: 2.5, d: 0.5, h: 1.15, mass: 9, str: 0, m: 'b_fence' },
});
export const TYPES = Object.keys(FT);
const made = {};
export function furnGeo(type) { // cloth (P) and everything else (D) in one geometry; aP marks the cloth
  if (made[type]) return made[type]; const n = FT[type] && FT[type].m || 'f_' + type, L = ['P', 'D'].filter((p) => hasModel(n, p)).map((p) => [meshGeo(n, p), p === 'P' ? 1 : 0]); let nv = 0, ni = 0; for (const [g] of L) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), ap = new Float32Array(nv), idx = new Uint16Array(ni); let v = 0, i = 0;
  for (const [g, p] of L) { const c = g.attributes.position.count; for (let k = 0; k < c; k++) { const q = (v + k) * 3; pos[q] = g.attributes.position.getX(k); pos[q + 1] = g.attributes.position.getY(k); pos[q + 2] = g.attributes.position.getZ(k); nor[q] = g.attributes.normal.getX(k); nor[q + 1] = g.attributes.normal.getY(k); nor[q + 2] = g.attributes.normal.getZ(k); col[q] = g.attributes.color.getX(k); col[q + 1] = g.attributes.color.getY(k); col[q + 2] = g.attributes.color.getZ(k); ap[v + k] = p; } for (let k = 0; k < g.index.count; k++) idx[i + k] = g.index.array[k] + v; v += c; i += g.index.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aP', new THREE.BufferAttribute(ap, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return (made[type] = g);
}
