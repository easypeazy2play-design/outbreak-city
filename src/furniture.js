// Furniture: hand-built low-poly models (vertex coloured) and what each piece is like to move.
// Every model sits on y=0, centred on x/z, with its "front" facing +z.
import * as THREE from 'three';
import { GB } from './gb.js';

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
};
export const TYPES = Object.keys(FT);

const C = {
  wood: [0.48, 0.33, 0.2], woodL: [0.66, 0.5, 0.33], woodD: [0.3, 0.2, 0.13], metal: [0.6, 0.62, 0.64], metalD: [0.32, 0.33, 0.35],
  black: [0.08, 0.08, 0.09], white: [0.88, 0.88, 0.86], cream: [0.85, 0.8, 0.7], fabric: [0.36, 0.42, 0.52], fabric2: [0.55, 0.32, 0.28],
  green: [0.2, 0.45, 0.22], screen: [0.1, 0.14, 0.2], glass: [0.55, 0.7, 0.75], red: [0.7, 0.14, 0.12], blue: [0.2, 0.34, 0.6],
  steel: [0.72, 0.74, 0.76], mint: [0.55, 0.75, 0.7], olive: [0.33, 0.36, 0.22], sheet: [0.92, 0.93, 0.95], tan: [0.72, 0.6, 0.42],
};
const rnd = (s) => { s = Math.sin(s * 127.1) * 43758.5453; return s - Math.floor(s); };

function build(type) {
  const g = new GB();
  const B = (x0, y0, z0, x1, y1, z1, c) => g.box(x0, y0, z0, x1, y1, z1, c);
  const legs = (w, d, h, t, c, inset = 0.04) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) B(sx * (w / 2 - inset) - t / 2, 0, sz * (d / 2 - inset) - t / 2, sx * (w / 2 - inset) + t / 2, h, sz * (d / 2 - inset) + t / 2, c); };
  const cyl = (r, h, x, y, z, c, seg = 8) => g.addGeo(new THREE.CylinderGeometry(r, r, h, seg), new THREE.Matrix4().makeTranslation(x, y + h / 2, z), c);
  switch (type) {
    case 'sofa': { const c = C.fabric; B(-1, 0.08, -0.42, 1, 0.42, 0.42, c); B(-1, 0.42, -0.42, 1, 0.85, -0.2, c); B(-1, 0.08, -0.42, -0.82, 0.62, 0.42, c); B(0.82, 0.08, -0.42, 1, 0.62, 0.42, c);
      for (const x of [-0.42, 0.42]) B(x - 0.38, 0.42, -0.18, x + 0.38, 0.52, 0.38, [0.42, 0.48, 0.58]); legs(2, 0.85, 0.08, 0.06, C.woodD); break; }
    case 'armchair': { const c = C.fabric2; B(-0.42, 0.1, -0.4, 0.42, 0.42, 0.4, c); B(-0.42, 0.42, -0.4, 0.42, 0.85, -0.22, c); B(-0.42, 0.1, -0.4, -0.3, 0.62, 0.4, c); B(0.3, 0.1, -0.4, 0.42, 0.62, 0.4, c); legs(0.84, 0.8, 0.1, 0.05, C.woodD); break; }
    case 'coffee': B(-0.55, 0.36, -0.27, 0.55, 0.42, 0.27, C.woodL); legs(1.1, 0.54, 0.36, 0.05, C.wood); B(-0.2, 0.42, -0.1, 0.05, 0.46, 0.12, C.red); break;
    case 'tv': B(-0.6, 0, -0.2, 0.6, 0.5, 0.2, C.woodD); B(-0.62, 0.55, -0.03, 0.62, 1.15, 0.03, C.black); B(-0.58, 0.59, 0.03, 0.58, 1.11, 0.035, C.screen); B(-0.05, 0.5, -0.05, 0.05, 0.56, 0.05, C.black); break;
    case 'bed': B(-0.77, 0, -1.02, 0.77, 0.32, 1.02, C.wood); B(-0.75, 0.32, -0.98, 0.75, 0.52, 1.0, C.white); B(-0.77, 0, -1.02, 0.77, 0.95, -0.94, C.woodD);
      B(-0.7, 0.52, -0.9, -0.08, 0.62, -0.55, C.white); B(0.08, 0.52, -0.9, 0.7, 0.62, -0.55, C.white); B(-0.76, 0.52, -0.2, 0.76, 0.58, 1.0, C.blue); break;
    case 'bedS': B(-0.47, 0, -1.0, 0.47, 0.3, 1.0, C.metalD); B(-0.45, 0.3, -0.97, 0.45, 0.46, 0.98, C.white); B(-0.4, 0.46, -0.9, 0.4, 0.55, -0.6, C.white); B(-0.46, 0.46, -0.2, 0.46, 0.52, 0.98, C.green); break;
    case 'dresser': B(-0.6, 0.05, -0.25, 0.6, 0.95, 0.25, C.wood); for (let k = 0; k < 3; k++) { B(-0.56, 0.12 + k * 0.27, 0.25, 0.56, 0.34 + k * 0.27, 0.27, C.woodL); B(-0.06, 0.21 + k * 0.27, 0.27, 0.06, 0.25 + k * 0.27, 0.3, C.metal); } break;
    case 'wardrobe': B(-0.55, 0, -0.3, 0.55, 1.95, 0.3, C.woodL); B(-0.01, 0.05, 0.3, 0.01, 1.9, 0.31, C.woodD); for (const x of [-0.08, 0.08]) B(x - 0.015, 0.95, 0.3, x + 0.015, 1.15, 0.33, C.metal); break;
    case 'bookshelf': { B(-0.5, 0, -0.17, 0.5, 1.85, 0.17, C.wood); for (let k = 0; k < 5; k++) { const y = 0.08 + k * 0.36; B(-0.46, y, -0.12, 0.46, y + 0.03, 0.17, C.woodL);
        let x = -0.44; let s = k * 7 + 1; while (x < 0.4) { const bw = 0.04 + rnd(s++) * 0.05, bh = 0.18 + rnd(s++) * 0.1; const col = [[0.6, 0.15, 0.12], [0.15, 0.3, 0.5], [0.7, 0.6, 0.3], [0.2, 0.4, 0.25], [0.8, 0.78, 0.7]][(s * 3) % 5]; B(x, y + 0.03, -0.1, x + bw, y + 0.03 + bh, 0.12, col); x += bw + 0.005; } } break; }
    case 'dtable': B(-0.8, 0.7, -0.45, 0.8, 0.76, 0.45, C.woodL); legs(1.6, 0.9, 0.7, 0.07, C.wood); break;
    case 'chair': B(-0.22, 0.42, -0.22, 0.22, 0.47, 0.24, C.wood); B(-0.22, 0.47, -0.24, 0.22, 0.92, -0.2, C.wood); legs(0.44, 0.46, 0.42, 0.04, C.woodD); break;
    case 'counter': B(-1.2, 0, -0.31, 1.2, 0.88, 0.31, C.cream); B(-1.22, 0.88, -0.32, 1.22, 0.92, 0.32, [0.25, 0.25, 0.27]); B(0.3, 0.9, -0.2, 0.8, 0.93, 0.2, C.steel); B(-1.2, 0.1, 0.31, 1.2, 0.86, 0.315, [0.78, 0.74, 0.65]);
      for (let k = 0; k < 4; k++) B(-1.1 + k * 0.6, 0.75, 0.315, -0.8 + k * 0.6, 0.78, 0.33, C.metal); break;
    case 'fridge': B(-0.4, 0, -0.36, 0.4, 1.8, 0.36, C.white); B(-0.4, 1.12, 0.36, 0.4, 1.14, 0.365, C.metalD); B(0.28, 1.25, 0.36, 0.32, 1.6, 0.4, C.metal); B(0.28, 0.6, 0.36, 0.32, 1.0, 0.4, C.metal); break;
    case 'stove': B(-0.38, 0, -0.32, 0.38, 0.9, 0.32, C.white); B(-0.38, 0.9, -0.32, 0.38, 0.92, 0.32, C.black); for (const x of [-0.18, 0.18]) for (const z of [-0.14, 0.14]) cyl(0.09, 0.015, x, 0.92, z, C.metalD); B(-0.3, 0.2, 0.32, 0.3, 0.7, 0.33, C.black); break;
    case 'rug': B(-1.1, 0, -0.75, 1.1, 0.01, 0.75, [0.55, 0.25, 0.2]); B(-0.9, 0.01, -0.55, 0.9, 0.012, 0.55, [0.7, 0.55, 0.35]); break;
    case 'plant': cyl(0.17, 0.35, 0, 0, 0, [0.55, 0.32, 0.22]); g.addGeo(new THREE.IcosahedronGeometry(0.32, 0), new THREE.Matrix4().makeTranslation(0, 0.75, 0), C.green); break;
    case 'desk': B(-0.75, 0.71, -0.37, 0.75, 0.75, 0.37, C.woodL); B(-0.73, 0, -0.35, -0.68, 0.71, 0.35, C.metalD); B(0.68, 0, -0.35, 0.73, 0.71, 0.35, C.metalD); B(-0.7, 0.35, -0.36, 0.7, 0.71, -0.33, C.metalD);
      B(-0.3, 0.75, -0.25, 0.3, 1.12, -0.21, C.black); B(-0.27, 0.78, -0.21, 0.27, 1.09, -0.205, C.screen); B(-0.05, 0.75, -0.3, 0.05, 0.85, -0.22, C.black); B(-0.22, 0.75, 0.0, 0.22, 0.77, 0.15, C.metalD); break;
    case 'ochair': B(-0.25, 0.42, -0.25, 0.25, 0.5, 0.25, C.black); B(-0.24, 0.5, -0.27, 0.24, 1.05, -0.2, C.black); cyl(0.03, 0.4, 0, 0.02, 0, C.metalD); for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.28; B(Math.sin(a) * 0.26 - 0.03, 0, Math.cos(a) * 0.26 - 0.03, Math.sin(a) * 0.26 + 0.03, 0.05, Math.cos(a) * 0.26 + 0.03, C.black); } break;
    case 'filing': B(-0.25, 0, -0.32, 0.25, 1.35, 0.32, [0.55, 0.57, 0.55]); for (let k = 0; k < 4; k++) { B(-0.23, 0.08 + k * 0.32, 0.32, 0.23, 0.36 + k * 0.32, 0.33, [0.62, 0.64, 0.62]); B(-0.07, 0.3 + k * 0.32, 0.33, 0.07, 0.33 + k * 0.32, 0.36, C.metalD); } break;
    case 'ctable': B(-1.6, 0.71, -0.6, 1.6, 0.76, 0.6, C.woodD); B(-1.2, 0, -0.3, 1.2, 0.71, 0.3, C.black); break;
    case 'cooler': B(-0.17, 0, -0.17, 0.17, 0.9, 0.17, C.white); cyl(0.13, 0.32, 0, 0.9, 0, [0.6, 0.8, 0.95]); break;
    case 'copier': B(-0.5, 0, -0.35, 0.5, 1.0, 0.35, [0.82, 0.82, 0.8]); B(-0.45, 1.0, -0.3, 0.45, 1.1, 0.3, [0.7, 0.7, 0.68]); B(-0.3, 1.0, 0.1, 0.3, 1.02, 0.34, C.black); break;
    case 'cubicle': B(-0.9, 0, -0.04, 0.9, 1.3, 0.04, [0.5, 0.55, 0.6]); B(-0.92, 1.25, -0.05, 0.92, 1.3, 0.05, C.metal); break;
    case 'aisle': { B(-1.8, 0, -0.45, 1.8, 0.15, 0.45, C.metalD); B(-1.8, 0, -0.05, 1.8, 1.6, 0.05, C.metal); for (let k = 0; k < 4; k++) { const y = 0.15 + k * 0.38; B(-1.8, y, -0.45, 1.8, y + 0.03, 0.45, C.metal);
        for (let x = -1.7; x < 1.7; x += 0.22) for (const sz of [-1, 1]) { const s = x * 13 + k * 7 + sz; const col = [[0.85, 0.2, 0.15], [0.95, 0.75, 0.2], [0.2, 0.5, 0.8], [0.3, 0.65, 0.3], [0.9, 0.9, 0.85]][Math.floor(rnd(s) * 5)]; const ph = 0.14 + rnd(s + 1) * 0.16; B(x, y + 0.03, sz > 0 ? 0.08 : -0.4, x + 0.18, y + 0.03 + ph, sz > 0 ? 0.4 : -0.08, col); } } break; }
    case 'checkout': B(-0.9, 0, -0.4, 0.9, 0.9, 0.4, [0.75, 0.72, 0.68]); B(-0.92, 0.9, -0.42, 0.92, 0.95, 0.42, C.black); B(0.3, 0.95, -0.25, 0.65, 1.25, 0.05, C.metalD); B(0.32, 1.25, -0.2, 0.62, 1.3, 0.0, C.screen); B(-0.85, 0.95, -0.3, 0.1, 0.96, 0.3, [0.2, 0.2, 0.2]); break;
    case 'dcooler': B(-1.2, 0, -0.4, 1.2, 2.0, 0.4, C.white); for (let k = 0; k < 3; k++) { B(-1.15 + k * 0.8, 0.1, 0.4, -0.45 + k * 0.8, 1.9, 0.41, C.glass);
        for (let y = 0.2; y < 1.8; y += 0.4) for (let x = -1.1 + k * 0.8; x < -0.5 + k * 0.8; x += 0.12) B(x, y, 0.1, x + 0.08, y + 0.25, 0.35, [[0.8, 0.1, 0.1], [0.1, 0.4, 0.8], [0.95, 0.6, 0.1]][Math.floor(rnd(x * 9 + y) * 3)]); } break;
    case 'crate': B(-0.4, 0, -0.4, 0.4, 0.7, 0.4, C.tan); for (const y of [0.1, 0.6]) B(-0.41, y, -0.41, 0.41, y + 0.06, 0.41, C.wood); B(-0.41, 0, -0.03, 0.41, 0.7, 0.03, C.wood); break;
    case 'booth': B(-0.8, 0, -0.8, 0.8, 0.45, -0.3, C.red); B(-0.8, 0.45, -0.8, 0.8, 1.15, -0.65, C.red); B(-0.8, 0, 0.3, 0.8, 0.45, 0.8, C.red); B(-0.8, 0.45, 0.65, 0.8, 1.15, 0.8, C.red);
      B(-0.7, 0.72, -0.25, 0.7, 0.76, 0.25, C.white); B(-0.06, 0, -0.06, 0.06, 0.72, 0.06, C.metal); break;
    case 'rtable': B(-0.4, 0.72, -0.4, 0.4, 0.75, 0.4, C.woodL); cyl(0.04, 0.72, 0, 0, 0, C.metalD); B(-0.25, 0, -0.25, 0.25, 0.03, 0.25, C.metalD); break;
    case 'bar': B(-1.5, 0, -0.35, 1.5, 1.04, 0.35, C.woodD); B(-1.52, 1.04, -0.38, 1.52, 1.08, 0.4, C.woodL); B(-1.5, 0.1, 0.35, 1.5, 0.15, 0.4, C.metal); break;
    case 'stool': B(-0.2, 0.7, -0.2, 0.2, 0.75, 0.2, C.black); cyl(0.03, 0.7, 0, 0, 0, C.metal); B(-0.18, 0, -0.18, 0.18, 0.03, 0.18, C.metal); break;
    case 'rack': { const o = [0.85, 0.45, 0.12], bl = [0.15, 0.25, 0.55]; for (const x of [-1.33, 1.33]) for (const z of [-0.52, 0.52]) B(x - 0.04, 0, z - 0.04, x + 0.04, 3.2, z + 0.04, bl);
        for (const y of [0.1, 1.15, 2.2]) { B(-1.35, y, -0.55, 1.35, y + 0.1, -0.48, o); B(-1.35, y, 0.48, 1.35, y + 0.1, 0.55, o);
          for (const x of [-0.7, 0.7]) { B(x - 0.55, y + 0.1, -0.45, x + 0.55, y + 0.22, 0.45, C.wood); const bh = 0.35 + rnd(x + y) * 0.45; B(x - 0.5, y + 0.22, -0.42, x + 0.5, y + 0.22 + bh, 0.42, rnd(x * 3 + y) > 0.5 ? C.tan : [0.75, 0.72, 0.65]); } } break; }
    case 'pallet': B(-0.6, 0, -0.5, 0.6, 0.14, 0.5, C.wood); B(-0.55, 0.14, -0.45, 0.55, 1.1, 0.45, C.tan); B(-0.56, 0.5, -0.46, 0.56, 0.56, 0.46, [0.85, 0.85, 0.82]); break;
    case 'forklift': { const y = [0.95, 0.75, 0.12]; B(-0.6, 0.25, -0.9, 0.6, 1.1, 0.9, y); B(-0.55, 1.1, -0.6, 0.55, 2.1, 0.5, C.black); B(-0.5, 2.05, -0.65, 0.5, 2.12, 0.55, y);
      B(-0.5, 0, 0.95, -0.35, 2.0, 1.05, C.metalD); B(0.35, 0, 0.95, 0.5, 2.0, 1.05, C.metalD); B(-0.4, 0.05, 1.05, -0.28, 0.1, 1.95, C.metalD); B(0.28, 0.05, 1.05, 0.4, 0.1, 1.95, C.metalD);
      for (const z of [-0.6, 0.6]) for (const x of [-0.62, 0.62]) cyl(0.27, 0.2, x, 0.27, z, C.black); break; }
    case 'pew': B(-1.5, 0.42, -0.25, 1.5, 0.48, 0.25, C.woodD); B(-1.5, 0.48, -0.3, 1.5, 0.95, -0.24, C.woodD); for (const x of [-1.45, 1.45]) B(x - 0.04, 0, -0.3, x + 0.04, 0.95, 0.28, C.wood); break;
    case 'altar': B(-1, 0, -0.45, 1, 1.0, 0.45, C.white); B(-1.02, 0.9, -0.47, 1.02, 1.0, 0.47, [0.7, 0.55, 0.2]); B(-0.05, 1.0, -0.05, 0.05, 1.5, 0.05, [0.85, 0.7, 0.2]); B(-0.18, 1.3, -0.04, 0.18, 1.36, 0.04, [0.85, 0.7, 0.2]); break;
    case 'hbed': B(-0.5, 0, -1.05, 0.5, 0.55, 1.05, C.metal); B(-0.48, 0.55, -1.0, 0.48, 0.7, 1.0, C.sheet); B(-0.4, 0.7, -0.95, 0.4, 0.78, -0.7, C.white); B(-0.5, 0.55, -1.05, 0.5, 1.0, -1.0, C.steel); B(-0.5, 0.55, 1.0, 0.5, 0.85, 1.05, C.steel);
      for (const x of [-0.5, 0.5]) B(x - 0.02, 0.7, -0.5, x + 0.02, 0.95, 0.5, C.steel); B(-0.47, 0.7, -0.3, 0.47, 0.74, 0.95, C.mint); break;
    case 'gurney': B(-0.33, 0.75, -0.95, 0.33, 0.85, 0.95, C.sheet); B(-0.33, 0.68, -0.95, 0.33, 0.75, 0.95, C.steel); for (const z of [-0.85, 0.85]) { B(-0.03, 0.1, z - 0.03, 0.03, 0.68, z + 0.03, C.steel); B(-0.3, 0.06, z - 0.03, 0.3, 0.1, z + 0.03, C.steel); } break;
    case 'iv': cyl(0.015, 1.85, 0, 0, 0, C.steel); B(-0.2, 0, -0.02, 0.2, 0.04, 0.02, C.steel); B(-0.02, 0, -0.2, 0.02, 0.04, 0.2, C.steel); B(-0.08, 1.55, -0.03, 0.08, 1.8, 0.03, [0.75, 0.85, 0.95]); break;
    case 'monitor': cyl(0.03, 1.0, 0, 0, 0, C.metalD); B(-0.22, 0, -0.04, 0.22, 0.04, 0.04, C.metalD); B(-0.25, 1.0, -0.1, 0.25, 1.42, 0.06, C.black); B(-0.21, 1.04, 0.06, 0.21, 1.38, 0.065, [0.05, 0.25, 0.12]); B(-0.18, 1.2, 0.066, 0.18, 1.22, 0.068, [0.3, 0.95, 0.4]); break;
    case 'curtain': for (let k = 0; k < 8; k++) { const x = -1.2 + k * 0.3; B(x, 0.15, -0.02 + (k % 2) * 0.03, x + 0.3, 1.95, 0.02 + (k % 2) * 0.03, [0.6, 0.78, 0.8]); } B(-1.22, 1.96, -0.02, 1.22, 2.0, 0.02, C.steel); break;
    case 'nstation': B(-1.6, 0, -0.8, 1.6, 1.1, -0.5, C.cream); B(-1.6, 0, 0.5, 1.6, 1.1, 0.8, C.cream); B(-1.6, 0, -0.8, -1.3, 1.1, 0.8, C.cream); B(-1.62, 1.1, -0.82, 1.62, 1.14, -0.48, C.white); B(-1.62, 1.1, 0.48, 1.62, 1.14, 0.82, C.white);
      B(-0.5, 0.75, -0.75, 0.0, 1.05, -0.7, C.black); B(0.5, 0.75, 0.7, 1.0, 1.05, 0.75, C.black); break;
    case 'wchair': B(-0.25, 0.45, -0.2, 0.25, 0.5, 0.25, C.black); B(-0.25, 0.5, -0.25, 0.25, 0.95, -0.2, C.black); for (const x of [-0.31, 0.31]) g.addGeo(new THREE.TorusGeometry(0.28, 0.025, 4, 12).rotateY(Math.PI / 2), new THREE.Matrix4().makeTranslation(x, 0.3, -0.05), C.steel); break;
    case 'wchairs': B(-1.2, 0, -0.04, 1.2, 0.08, 0.04, C.metalD); for (let k = 0; k < 4; k++) { const x = -0.9 + k * 0.6; B(x - 0.25, 0.42, -0.25, x + 0.25, 0.48, 0.25, C.blue); B(x - 0.25, 0.48, -0.3, x + 0.25, 0.85, -0.25, C.blue); B(x - 0.03, 0.08, -0.03, x + 0.03, 0.42, 0.03, C.metalD); } break;
    case 'medcab': B(-0.5, 0, -0.22, 0.5, 1.9, 0.22, C.white); B(-0.46, 0.95, 0.22, 0.46, 1.85, 0.23, C.glass); B(-0.07, 1.5, 0.08, 0.07, 1.54, 0.2, C.red); B(-0.02, 1.45, 0.08, 0.02, 1.59, 0.2, C.red); break;
    case 'cot': B(-0.37, 0.35, -0.97, 0.37, 0.42, 0.97, C.olive); for (const z of [-0.9, 0.9]) { B(-0.37, 0, z - 0.03, -0.33, 0.35, z + 0.03, C.metalD); B(0.33, 0, z - 0.03, 0.37, 0.35, z + 0.03, C.metalD); } B(-0.3, 0.42, -0.9, 0.3, 0.48, -0.6, [0.7, 0.68, 0.6]); B(-0.36, 0.42, -0.4, 0.36, 0.45, 0.9, [0.45, 0.4, 0.32]); break;
    case 'sbag': B(-0.4, 0, -0.95, 0.4, 0.12, 0.95, [0.25, 0.4, 0.55]); B(-0.32, 0.05, -0.92, 0.32, 0.18, -0.6, [0.6, 0.6, 0.55]); break;
    case 'cans': { for (let lay = 0; lay < 4; lay++) for (let x = 0; x < 5 - (lay > 2 ? 1 : 0); x++) for (let z = 0; z < 3; z++) { const s = lay * 31 + x * 7 + z; cyl(0.075, 0.16, -0.36 + x * 0.18 + (lay > 2 ? 0.09 : 0), lay * 0.17, -0.18 + z * 0.18, [[0.75, 0.2, 0.15], [0.85, 0.75, 0.3], [0.3, 0.55, 0.3], [0.72, 0.72, 0.7]][Math.floor(rnd(s) * 4)], 6); } break; }
    case 'jugs': for (let x = 0; x < 3; x++) for (let z = 0; z < 2; z++) { B(-0.42 + x * 0.3, 0, -0.27 + z * 0.3, -0.18 + x * 0.3, 0.42, -0.03 + z * 0.3, [0.55, 0.75, 0.9]); cyl(0.04, 0.08, -0.3 + x * 0.3, 0.42, -0.15 + z * 0.3, C.blue, 6); } break;
    case 'ammo': B(-0.3, 0, -0.17, 0.3, 0.26, 0.17, C.olive); B(-0.31, 0.26, -0.18, 0.31, 0.3, 0.18, [0.28, 0.3, 0.18]); B(-0.08, 0.3, -0.03, 0.08, 0.33, 0.03, C.metalD); B(-0.25, 0.1, 0.17, 0.0, 0.18, 0.175, [0.85, 0.75, 0.3]); break;
    case 'radio': B(-0.65, 0.72, -0.35, 0.65, 0.76, 0.35, C.wood); legs(1.3, 0.7, 0.72, 0.05, C.woodD); B(-0.4, 0.76, -0.25, 0.2, 1.0, 0.05, C.metalD); B(-0.35, 0.82, 0.05, 0.15, 0.95, 0.06, [0.85, 0.6, 0.15]); cyl(0.008, 0.6, 0.15, 1.0, -0.15, C.black);
      B(0.3, 0.76, -0.1, 0.55, 0.78, 0.25, C.white); B(-0.6, 0.76, 0.1, -0.45, 0.85, 0.25, C.black); break;
    case 'firstaid': B(-0.6, 0.72, -0.3, 0.6, 0.76, 0.3, C.white); legs(1.2, 0.6, 0.72, 0.05, C.steel); B(-0.5, 0.76, -0.2, -0.1, 0.9, 0.1, C.red); B(-0.35, 0.9, -0.08, -0.25, 0.91, -0.02, C.white); B(0.1, 0.76, -0.2, 0.5, 0.82, 0.2, C.white); B(0.2, 0.82, -0.1, 0.4, 0.86, 0.1, [0.85, 0.3, 0.3]); break;
    case 'hammer': B(-0.015, -0.015, -0.15, 0.015, 0.015, 0.12, C.woodD); B(-0.05, -0.02, 0.1, 0.05, 0.02, 0.15, C.metalD); break;
    case 'splinter': for (let k = 0; k < 5; k++) { const a = k * 1.3, x = Math.cos(a) * 0.2, z = Math.sin(a) * 0.15; g.addGeo(new THREE.BoxGeometry(0.5 - k * 0.05, 0.03, 0.09), new THREE.Matrix4().makeRotationY(a * 0.9).setPosition(x, 0.02 + k * 0.012, z), [0.55 - k * 0.03, 0.42, 0.28]); } break;
    case 'plank': B(-0.72, -0.08, -0.02, 0.72, 0.08, 0.02, [0.62, 0.48, 0.3]); B(-0.6, -0.01, 0.02, -0.57, 0.02, 0.03, C.metalD); B(0.57, -0.01, 0.02, 0.6, 0.02, 0.03, C.metalD); break;
    default: B(-0.4, 0, -0.4, 0.4, 0.8, 0.4, C.wood);
  }
  return g.geo();
}
const cache = {};
export function furnGeo(type) { return cache[type] || (cache[type] = build(type)); }
