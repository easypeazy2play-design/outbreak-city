// Procedural LA-inspired fictional city: "San Aurelio".
// Grid downtown, the concrete Arroyo River with bridges, an elevated freeway,
// a stadium, hospital, park, industrial east side.
import { setSeed, srand, SR, SRI, spick, clamp } from './util.js';
import { CFG } from './state.js';
import { pickStations, pickPlaces } from './stations.js';

export const PITCH = 126, N = 14, MAP = PITCH * N; // 1764 m
export const RP = (k) => 63 + PITCH * k;
export const FWY = 12;           // horizontal road index that is the elevated freeway
export const FWY_Z = RP(FWY), FWY_Y = 8, FWY_HW = 17;
export const RIVER = 10;         // block column of the river
export const BRIDGES = [1, 4, 7, 10];
export const hwV = new Array(N).fill(8);
export const hwH = new Array(N).fill(8);
hwH[FWY] = FWY_HW;
export const LANES = [1.9, 5.4];
export const FW_LANES = [2.2, 5.7, 9.2, 12.7];
export const SIDEWALK = 6;

export const VNAMES = ['Harbor Blvd', 'Vista Ave', 'Hope St', 'Flower St', 'Grand Ave', 'Olive St', 'Hill St',
  'Broadway', 'Spring St', 'Main St', 'Alameda St', 'Mission Rd', 'Soto St', 'Indiana St'];
export function HNAME(j) {
  if (j === FWY) return 'Route 6 Fwy';
  const n = j + 1;
  return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th') + ' St';
}

export const C = {
  nodes: [], edges: [], gid: [], // gid[i+1][j+1] -> node id, i,j in -1..14
  lots: [], lotGrid: null, buildings: [],
  ped: [], pedEdges: [], pedExits: [],
  trees: [], lamps: [], parked: [], signals: [], pumps: [],
  special: {}, bridges: [],
};

const inRange = (v) => v >= 0 && v < N;

export function edgeBox(node, axis) {
  // half-size of the intersection box along the travel axis
  if (node.exit) return 0;
  return axis === 'H' ? hwV[node.i] : hwH[node.j];
}

function addNode(i, j, x, z, exit) {
  const id = C.nodes.length;
  C.nodes.push({ id, i, j, x, z, exit, edges: [], sig: false, sigOff: srand() * 30, corners: {} });
  C.gid[i + 1][j + 1] = id;
  return id;
}
function addEdge(a, b, axis) {
  const A = C.nodes[a], B = C.nodes[b];
  const dx = B.x - A.x, dz = B.z - A.z, len = Math.hypot(dx, dz);
  const id = C.edges.length;
  const e = { id, a, b, len, dx: dx / len, dz: dz / len, axis, on: true, bridge: -1, hw: axis === 'H' ? hwH[A.j] : hwV[A.i] };
  C.edges.push(e);
  A.edges.push(id); B.edges.push(id);
  return e;
}
export const node = (i, j) => { const r = C.gid[i + 1]; return r ? r[j + 1] : undefined; };

function buildRoads() {
  for (let i = -1; i <= N; i++) { C.gid[i + 1] = []; }
  const js = []; for (let j = 0; j < N; j++) if (j !== FWY) js.push(j);
  for (let i = 0; i < N; i++) for (const j of js) addNode(i, j, RP(i), RP(j), false);
  for (const j of js) { addNode(-1, j, 0, RP(j), true); addNode(N, j, MAP, RP(j), true); }
  for (let i = 0; i < N; i++) { addNode(i, -1, RP(i), 0, true); addNode(i, N, RP(i), MAP, true); }
  // horizontal
  for (const j of js) {
    for (let i = -1; i < N; i++) {
      const a = node(i, j), b = node(i + 1, j);
      const e = addEdge(a, b, 'H');
      if (i === RIVER && !BRIDGES.includes(j)) e.on = false;
      if (i === RIVER && BRIDGES.includes(j)) { e.bridge = C.bridges.length; C.bridges.push({ e: e.id, j, up: true }); }
    }
  }
  // vertical (passing under the freeway)
  for (let i = 0; i < N; i++) {
    const seq = [-1, ...js, N];
    for (let k = 0; k < seq.length - 1; k++) addEdge(node(i, seq[k]), node(i, seq[k + 1]), 'V');
  }
  // merges: stadium (blocks 6..7, row 0), park (block col 2, rows 5..6), convention (blocks 3..4, row 9)
  disable(7, 0, 'V'); disable(2, 6, 'H'); disable(4, 9, 'V');
  for (const n of C.nodes) {
    if (n.exit) continue;
    let arms = 0; for (const eid of n.edges) if (C.edges[eid].on) arms++;
    n.sig = arms >= 3;
  }
}
function disable(i, j, axis) {
  // disable edge starting at node (i,j) going +x (H) or +z (V)
  const a = node(i, j);
  for (const eid of C.nodes[a].edges) {
    const e = C.edges[eid];
    if (e.a === a && e.axis === axis) { e.on = false; return; }
  }
}
export function edgeBetween(a, b) {
  for (const eid of C.nodes[a].edges) { const e = C.edges[eid]; if ((e.a === a && e.b === b) || (e.b === a && e.a === b)) return e; }
  return null;
}

// ---------- blocks & lots ----------
const BN = N + 1; // blocks -1..13
export function blockBounds(a, b) {
  const x0 = a < 0 ? 0 : RP(a) + hwV[a];
  const x1 = a >= N - 1 ? MAP : RP(a + 1) - hwV[a + 1];
  const z0 = b < 0 ? 0 : RP(b) + hwH[b];
  const z1 = b >= N - 1 ? MAP : RP(b + 1) - hwH[b + 1];
  return { x0, z0, x1, z1 };
}
export function cellOf(v) { let a = Math.floor((v - 63) / PITCH); return a < -1 ? -1 : a > N - 1 ? N - 1 : a; }
export function lotAt(x, z) {
  const a = cellOf(x), b = cellOf(z);
  return C.lotGrid[(a + 1) * BN + (b + 1)];
}

function buildLots() {
  const parent = new Int32Array(BN * BN).map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const uni = (p, q) => { parent[find(p)] = find(q); };
  const bid = (a, b) => (a + 1) * BN + (b + 1);
  for (const e of C.edges) {
    if (e.on) continue;
    const A = C.nodes[e.a];
    if (e.axis === 'H') uni(bid(A.i, A.j - 1), bid(A.i, A.j));
    else uni(bid(A.i - 1, A.j), bid(A.i, A.j));
  }
  const map = new Map();
  C.lotGrid = new Int32Array(BN * BN);
  for (let a = -1; a < N; a++) for (let b = -1; b < N; b++) {
    const r = find(bid(a, b));
    let lot = map.get(r);
    if (!lot) {
      lot = { id: C.lots.length, blocks: [], x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9, kind: 'lowrise', buildings: [], power: 1, district: 0 };
      map.set(r, lot); C.lots.push(lot);
    }
    lot.blocks.push([a, b]);
    const bb = blockBounds(a, b);
    lot.x0 = Math.min(lot.x0, bb.x0); lot.z0 = Math.min(lot.z0, bb.z0);
    lot.x1 = Math.max(lot.x1, bb.x1); lot.z1 = Math.max(lot.z1, bb.z1);
    C.lotGrid[bid(a, b)] = lot.id;
  }
  for (const lot of C.lots) {
    lot.cx = (lot.x0 + lot.x1) / 2; lot.cz = (lot.z0 + lot.z1) / 2;
    lot.ix0 = lot.x0 + SIDEWALK; lot.iz0 = lot.z0 + SIDEWALK; lot.ix1 = lot.x1 - SIDEWALK; lot.iz1 = lot.z1 - SIDEWALK;
    const [a, b] = lot.blocks[0];
    lot.district = (a < RIVER ? 0 : 1) * 10 + Math.floor((b + 1) / 4) * 3 + Math.floor((a + 1) / 4);
    lot.west = a < RIVER;
  }
}

function lotOfBlock(a, b) { return C.lots[C.lotGrid[(a + 1) * BN + (b + 1)]]; }

function assignKinds() {
  const S = C.special;
  for (const lot of C.lots) {
    const [a, b] = lot.blocks[0];
    if (a === RIVER) { lot.kind = 'river'; continue; }
    const core = a >= 3 && a <= 8 && b >= 2 && b <= 7;
    const mid = a >= 1 && a <= 9 && b >= 0 && b <= 10;
    if (core) lot.kind = 'tower';
    else if (a > RIVER) lot.kind = b <= 5 ? 'warehouse' : (b >= 11 ? 'warehouse' : 'houses');
    else if (b >= 11) lot.kind = srand() < 0.6 ? 'warehouse' : 'lowrise';
    else if (mid) lot.kind = 'midrise';
    else lot.kind = srand() < 0.5 ? 'lowrise' : 'houses';
    if (!core && lot.kind !== 'warehouse' && srand() < 0.1) lot.kind = 'parking';
    if (lot.kind === 'tower' && srand() < 0.08) lot.kind = 'plaza';
  }
  const set = (a, b, k) => { const l = lotOfBlock(a, b); l.kind = k; S[k] = l; return l; };
  set(6, 0, 'stadium'); set(2, 5, 'park'); set(3, 9, 'convention');
  set(8, 3, 'hospital'); set(5, 8, 'policehq'); set(6, 5, 'plaza');
  set(4, 5, 'tower'); set(9, 6, 'parking');
  S.gasLots = [];
  for (const [a, b] of [[1, 8], [9, 1], [12, 7], [0, 3], [7, 10], [11, 2]]) {
    const l = lotOfBlock(a, b);
    if (['lowrise', 'midrise', 'houses', 'warehouse'].includes(l.kind)) { l.gas = true; S.gasLots.push(l); }
  }
}

// ---------- buildings ----------
// style: 0 glass tower, 1 concrete bands, 2 brick/punched, 3 warehouse, 4 house, 5 roof unit, 6 stucco
const ROOF = {
  concrete: [0.6, 0.58, 0.54], tar: [0.37, 0.36, 0.36], light: [0.68, 0.65, 0.6],
  blue: [0.36, 0.44, 0.48], white: [0.74, 0.72, 0.67], rust: [0.46, 0.33, 0.27], terracotta: [0.52, 0.35, 0.28],
};
function addBuilding(lot, x0, z0, x1, z1, h, style, roof, wall, extra = {}) {
  if (x1 - x0 < 3 || z1 - z0 < 3) return null;
  const b = Object.assign({
    id: C.buildings.length, lot: lot.id, x0, z0, x1, z1, h, h0: h, style, roof, wall,
    seed: srand(), hp: 100, soot: 0, burn: 0, leak: -1, occ: 0, inf: 0, pend: [], solid: true, draw: true,
    collapsed: false, door: null, name: null,
  }, extra);
  const fp = (x1 - x0) * (z1 - z0);
  const floors = Math.max(1, h / 3.6);
  b.occ = Math.round(clamp(fp * Math.min(floors, 10) * 0.0035, 1, 140));
  if (b.noOcc) b.occ = 0;
  // door on the side facing nearest lot edge
  const dl = x0 - lot.ix0, dr = lot.ix1 - x1, dt = z0 - lot.iz0, db = lot.iz1 - z1;
  const m = Math.min(dl, dr, dt, db);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  // door: a point 1.2 m out on the sidewalk, which wall it is in, and its state
  if (m === dl) b.door = { x: x0 - 1.2, z: cz, wx: x0, wz: cz, nx: -1, nz: 0 };
  else if (m === dr) b.door = { x: x1 + 1.2, z: cz, wx: x1, wz: cz, nx: 1, nz: 0 };
  else if (m === dt) b.door = { x: cx, z: z0 - 1.2, wx: cx, wz: z0, nx: 0, nz: -1 };
  else b.door = { x: cx, z: z1 + 1.2, wx: cx, wz: z1, nx: 0, nz: 1 };
  b.dhp = style === 0 ? 70 : style === 4 ? 90 : 120; b.dmax = b.dhp; b.barr = 0; b.dst = 0; b.knock = 0;
  C.buildings.push(b); lot.buildings.push(b);
  return b;
}
const wallFor = (style) => {
  switch (style) {
    case 0: return spick([[0.33, 0.47, 0.54], [0.27, 0.4, 0.45], [0.42, 0.5, 0.52], [0.28, 0.35, 0.44]]);
    case 1: return spick([[0.7, 0.66, 0.59], [0.63, 0.59, 0.54], [0.73, 0.7, 0.65], [0.57, 0.55, 0.52]]);
    case 2: return spick([[0.5, 0.32, 0.27], [0.58, 0.44, 0.35], [0.43, 0.3, 0.27], [0.62, 0.55, 0.46]]);
    case 3: return spick([[0.66, 0.68, 0.66], [0.58, 0.64, 0.64], [0.8, 0.74, 0.62]]);
    case 4: return spick([[0.74, 0.69, 0.58], [0.58, 0.64, 0.64], [0.66, 0.54, 0.46], [0.78, 0.76, 0.71]]);
    default: return spick([[0.7, 0.63, 0.51], [0.7, 0.66, 0.59], [0.66, 0.52, 0.43]]);
  }
};

function splitRect(x0, z0, x1, z1, minSize, maxSize, gap) {
  // recursive split into parcels
  const out = [];
  const rec = (a, b, c, d, depth) => {
    const w = c - a, h = d - b;
    if ((w <= maxSize && h <= maxSize) || depth > 6) { out.push([a, b, c, d]); return; }
    if (w >= h) { const s = a + w * SR(0.35, 0.65); if (s - a < minSize || c - s < minSize) { out.push([a, b, c, d]); return; } rec(a, b, s - gap / 2, d, depth + 1); rec(s + gap / 2, b, c, d, depth + 1); }
    else { const s = b + h * SR(0.35, 0.65); if (s - b < minSize || d - s < minSize) { out.push([a, b, c, d]); return; } rec(a, b, c, s - gap / 2, depth + 1); rec(a, s + gap / 2, c, d, depth + 1); }
  };
  rec(x0, z0, x1, z1, 0);
  return out;
}

function addRoofUnits(b) {
  if (b.h < 12) return;
  const w = b.x1 - b.x0, d = b.z1 - b.z0;
  const n = SRI(1, b.h > 60 ? 4 : 3);
  for (let k = 0; k < n; k++) {
    const sw = SR(2, Math.min(9, w * 0.35)), sd = SR(2, Math.min(9, d * 0.35));
    const cx = SR(b.x0 + 2 + sw / 2, b.x1 - 2 - sw / 2), cz = SR(b.z0 + 2 + sd / 2, b.z1 - 2 - sd / 2);
    if (!(cx > 0) || !(cz > 0)) continue;
    C.roofUnits.push({ b: b.id, x0: cx - sw / 2, z0: cz - sd / 2, x1: cx + sw / 2, z1: cz + sd / 2, y: b.h, h: SR(1.2, k === 0 && b.h > 60 ? 6 : 2.5) });
  }
}

function genBuildings() {
  C.roofUnits = [];
  for (const lot of C.lots) {
    const { ix0, iz0, ix1, iz1 } = lot;
    const W_ = ix1 - ix0, D_ = iz1 - iz0;
    let parcels;
    let gasParcel = null;
    if (lot.gas) {
      // gas station in a corner
      const gx0 = ix0, gz0 = iz0, gx1 = ix0 + 42, gz1 = iz0 + 38;
      gasParcel = [gx0, gz0, gx1, gz1];
      lot.gasStation = { x0: gx0, z0: gz0, x1: gx1, z1: gz1, cx: (gx0 + gx1) / 2, cz: (gz0 + gz1) / 2, blown: false };
      C.pumps.push(lot.gasStation);
      // shop
      addBuilding(lot, gx0 + 26, gz0 + 4, gx1 - 2, gz1 - 10, 5, 6, ROOF.white, [0.9, 0.9, 0.88], { gasShop: true });
    }
    const avoidGas = (p) => !gasParcel || p[0] > gasParcel[2] + 2 || p[1] > gasParcel[3] + 2;
    switch (lot.kind) {
      case 'tower': {
        const nT = srand() < 0.55 ? 1 : 2;
        if (nT === 1) {
          const tw = W_ * SR(0.5, 0.8), td = D_ * SR(0.5, 0.8);
          const cx = SR(ix0 + tw / 2, ix1 - tw / 2), cz = SR(iz0 + td / 2, iz1 - td / 2);
          const style = srand() < 0.6 ? 0 : 1;
          const b = addBuilding(lot, cx - tw / 2, cz - td / 2, cx + tw / 2, cz + td / 2, SR(90, 220), style, style === 0 ? ROOF.concrete : ROOF.light, wallFor(style));
          if (b) addRoofUnits(b);
          lot.ground = 'plaza';
        } else {
          parcels = splitRect(ix0, iz0, ix1, iz1, 30, 60, 10);
          for (const p of parcels) {
            const style = srand() < 0.5 ? 0 : 1;
            const inset = SR(1, 6);
            const b = addBuilding(lot, p[0] + inset, p[1] + inset, p[2] - inset, p[3] - inset, SR(55, 170), style, style === 0 ? ROOF.concrete : ROOF.light, wallFor(style));
            if (b) addRoofUnits(b);
          }
          lot.ground = 'plaza';
        }
        break;
      }
      case 'midrise': {
        parcels = splitRect(ix0, iz0, ix1, iz1, 22, 50, 2).filter(avoidGas);
        for (const p of parcels) {
          if (srand() < 0.08) continue;
          const style = srand() < 0.5 ? 1 : 2;
          const b = addBuilding(lot, p[0], p[1], p[2], p[3], SR(16, 55), style, srand() < 0.5 ? ROOF.concrete : ROOF.tar, wallFor(style));
          if (b) addRoofUnits(b);
        }
        break;
      }
      case 'lowrise': {
        parcels = splitRect(ix0, iz0, ix1, iz1, 12, 30, 1.5).filter(avoidGas);
        for (const p of parcels) {
          if (srand() < 0.12) continue;
          const style = srand() < 0.5 ? 2 : 6;
          const b = addBuilding(lot, p[0], p[1], p[2], p[3], SR(5, 14), style, spick([ROOF.tar, ROOF.concrete, ROOF.light]), wallFor(style));
          if (b) addRoofUnits(b);
        }
        break;
      }
      case 'houses': {
        lot.ground = 'yards';
        const cols = Math.max(1, Math.floor(W_ / 22)), rows = Math.max(1, Math.floor(D_ / 24));
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const px0 = ix0 + (c * W_) / cols, px1 = ix0 + ((c + 1) * W_) / cols;
          const pz0 = iz0 + (r * D_) / rows, pz1 = iz0 + ((r + 1) * D_) / rows;
          if (gasParcel && !avoidGas([px0, pz0, px1, pz1])) continue;
          if (srand() < 0.08) continue;
          const w = (px1 - px0) * SR(0.5, 0.72), d = (pz1 - pz0) * SR(0.45, 0.65);
          const cx = (px0 + px1) / 2 + SR(-2, 2), cz = (pz0 + pz1) / 2 + SR(-2, 2);
          addBuilding(lot, cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2, SR(4, 7), 4, spick([ROOF.terracotta, ROOF.tar, ROOF.rust, ROOF.light]), wallFor(4));
        }
        break;
      }
      case 'warehouse': {
        parcels = splitRect(ix0, iz0, ix1, iz1, 30, 70, 8).filter(avoidGas);
        for (const p of parcels) {
          if (srand() < 0.15) continue;
          const b = addBuilding(lot, p[0] + 2, p[1] + 2, p[2] - 2, p[3] - 2, SR(8, 14), 3, spick([ROOF.blue, ROOF.blue, ROOF.white, ROOF.concrete, ROOF.light]), wallFor(3));
        }
        lot.ground = 'asphalt';
        break;
      }
      case 'hospital': {
        const b = addBuilding(lot, ix0 + 10, iz0 + 12, ix1 - 10, iz1 - 22, 42, 1, ROOF.white, [0.92, 0.92, 0.9], { name: 'St. Vincent Medical Center', hospital: true });
        b.occ = 260;
        C.special.hospitalB = b;
        lot.ground = 'plaza';
        break;
      }
      case 'policehq': {
        const b = addBuilding(lot, ix0 + 12, iz0 + 10, ix1 - 12, iz1 - 30, 48, 1, ROOF.concrete, [0.8, 0.8, 0.78], { name: 'SAPD Headquarters' });
        C.special.hqB = b;
        lot.ground = 'asphalt';
        break;
      }
      case 'convention': {
        const b = addBuilding(lot, ix0 + 14, iz0 + 18, ix1 - 14, iz1 - 30, 20, 3, ROOF.white, [0.75, 0.82, 0.88], { name: 'Convention Center' });
        lot.ground = 'plaza';
        break;
      }
      case 'stadium': {
        // the pitch is the place people live in; the stands around it are solid, with one way through them from the street
        const cx = lot.cx, cz = lot.cz, FX = 53, FZ = 22.5, D = 23.2, G = 4.6, r = 6 + D;
        lot.stad = { cx, cz, FX, FZ, D, G };
        const b = addBuilding(lot, cx - FX, cz - FZ, cx + FX, cz + FZ, 3, 1, ROOF.concrete, [0.6, 0.58, 0.54], { name: 'Arroyo Stadium', draw: false, noOcc: true });
        b.door = { x: cx, z: cz + FZ + 1.2, wx: cx, wz: cz + FZ, nx: 0, nz: 1 };
        b.occ = 0; b.shelter = true; b.arena = true;
        const stand = (x0, z0, x1, z1) => addBuilding(lot, x0, z0, x1, z1, 0, 3, ROOF.concrete, [0.6, 0.6, 0.6], { draw: false, noOcc: true, channel: true });
        for (const q of [-1, 1]) {
          stand(q < 0 ? cx - FX - D : cx + FX, cz - FZ, q < 0 ? cx - FX : cx + FX + D, cz + FZ);
          for (let k = 0; k < 6; k++) { // rounded at the corners
            const d0 = (D * k) / 6, d1 = (D * (k + 1)) / 6, y = Math.max(0, Math.min(r, 6 + d0)), hx = FX + D - (r - Math.sqrt(Math.max(0, r * r - y * y))), a = cz + q * (FZ + d0), c = cz + q * (FZ + d1), z0 = Math.min(a, c), z1 = Math.max(a, c);
            if (q > 0) { stand(cx - hx, z0, cx - G, z1); stand(cx + G, z0, cx + hx, z1); } else stand(cx - hx, z0, cx + hx, z1);
          }
        }
        C.special.stadiumB = b;
        lot.ground = 'asphalt';
        break;
      }
      case 'river': {
        // invisible obstacles for the channel, split by bridges
        const zs = [lot.z0];
        for (const j of BRIDGES) { zs.push(RP(j) - hwH[j] - SIDEWALK); zs.push(RP(j) + hwH[j] + SIDEWALK); }
        zs.push(lot.z1); zs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < zs.length; k += 2) {
          addBuilding(lot, lot.ix0, zs[k] + (k === 0 ? 0 : 0), lot.ix1, zs[k + 1], 0, 3, ROOF.concrete, [0.6, 0.6, 0.6], { draw: false, noOcc: true, channel: true });
        }
        break;
      }
      case 'parking': lot.ground = 'parking'; genParking(lot); break;
      case 'park': lot.ground = 'grass'; break;
      case 'plaza': lot.ground = 'plaza'; break;
    }
    if (!lot.ground) lot.ground = 'sidewalk';
  }
}

function genParking(lot) {
  const { ix0, iz0, ix1, iz1 } = lot;
  for (let z = iz0 + 4; z < iz1 - 4; z += 14) {
    for (let x = ix0 + 3; x < ix1 - 3; x += 2.9) {
      if (srand() < 0.35) continue;
      C.parked.push({ x: x + 1.2, z: z + 2.6, yaw: 0 });
      if (srand() < 0.6) C.parked.push({ x: x + 1.2, z: z + 8.2, yaw: Math.PI });
    }
  }
}

function genTrees() {
  // street trees along sidewalks + parks
  for (const lot of C.lots) {
    if (lot.kind === 'river' || lot.kind === 'stadium') continue;
    const step = 17;
    const sides = [[lot.x0 + 1.6, lot.z0, lot.x0 + 1.6, lot.z1], [lot.x1 - 1.6, lot.z0, lot.x1 - 1.6, lot.z1], [lot.x0, lot.z0 + 1.6, lot.x1, lot.z0 + 1.6], [lot.x0, lot.z1 - 1.6, lot.x1, lot.z1 - 1.6]];
    for (const [ax, az, bx, bz] of sides) {
      const L = Math.hypot(bx - ax, bz - az);
      for (let s = 14; s < L - 14; s += step) {
        const x = ax + ((bx - ax) * s) / L, z = az + ((bz - az) * s) / L;
        if (srand() < (lot.kind === 'tower' ? 0.45 : 0.6)) C.trees.push({ x, z, r: SR(2.4, 3.6), c: srand() });
        else if (srand() < 0.5) C.lamps.push({ x, z, lot: lot.id });
      }
    }
    if (lot.kind === 'park') {
      for (let k = 0; k < 90; k++) {
        const x = SR(lot.ix0 + 4, lot.ix1 - 4), z = SR(lot.iz0 + 4, lot.iz1 - 4);
        if (Math.abs(x - lot.cx) < 4 || Math.abs(z - lot.cz) < 4) continue; // paths
        C.trees.push({ x, z, r: SR(3, 5.5), c: srand() });
      }
    }
    if (lot.ground === 'plaza' || lot.ground === 'yards') {
      const n = lot.ground === 'yards' ? 10 : 5;
      for (let k = 0; k < n; k++) {
        const x = SR(lot.ix0 + 3, lot.ix1 - 3), z = SR(lot.iz0 + 3, lot.iz1 - 3);
        if (insideBuilding(x, z, 3)) continue;
        C.trees.push({ x, z, r: SR(2.2, 3.6), c: srand() });
      }
    }
  }
}

export function insideBuilding(x, z, pad = 0, lotId = -1) {
  const lot = C.lots[lotId >= 0 ? lotId : lotAt(x, z)];
  if (!lot) return null;
  for (const b of lot.buildings) {
    if (!b.solid) continue;
    if (x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad) return b;
  }
  return null;
}

// ---------- pedestrian graph ----------
function buildPed() {
  const P = C.ped;
  const add = (x, z, exit = false) => { P.push({ id: P.length, x, z, nb: [], exit }); return P.length - 1; };
  const link = (a, b, cross = false) => { if (a == null || b == null || a === b) return; P[a].nb.push(b); P[b].nb.push(a); C.pedEdges.push([a, b, cross]); };
  for (const n of C.nodes) {
    if (n.exit) continue;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const c = n.corners[sx + ',' + sz] = add(n.x + sx * (hwV[n.i] + 2.6), n.z + sz * (hwH[n.j] + 2.6)); P[c].jn = n; P[c].sx = sx; P[c].sz = sz; // which junction it's a corner of
    }
  }
  const cor = (n, sx, sz) => n.corners[sx + ',' + sz];
  const armOn = (n, di, dj) => {
    for (const eid of n.edges) {
      const e = C.edges[eid]; if (!e.on) continue;
      const o = C.nodes[e.a === n.id ? e.b : e.a];
      if (Math.sign(o.i - n.i) === di && Math.sign(o.j - n.j) === dj) return true;
    }
    return false;
  };
  for (const n of C.nodes) {
    if (n.exit) continue;
    link(cor(n, 1, -1), cor(n, 1, 1), armOn(n, 1, 0));
    link(cor(n, -1, -1), cor(n, -1, 1), armOn(n, -1, 0));
    link(cor(n, -1, -1), cor(n, 1, -1), armOn(n, 0, -1));
    link(cor(n, -1, 1), cor(n, 1, 1), armOn(n, 0, 1));
  }
  for (const e of C.edges) {
    if (!e.on) continue;
    const A = C.nodes[e.a], B = C.nodes[e.b];
    if (!A.exit && !B.exit) {
      if (e.axis === 'H') { for (const s of [-1, 1]) link(cor(A, 1, s), cor(B, -1, s)); }
      else { for (const s of [-1, 1]) link(cor(A, s, 1), cor(B, s, -1)); }
      if (e.bridge >= 0) e.pedLinks = [[cor(A, 1, -1), cor(B, -1, -1)], [cor(A, 1, 1), cor(B, -1, 1)]];
    } else {
      const G = A.exit ? B : A, X = A.exit ? A : B;
      for (const s of [-1, 1]) {
        let px, pz, c;
        if (e.axis === 'H') { c = cor(G, X.x < G.x ? -1 : 1, s); px = X.x < G.x ? 0.5 : MAP - 0.5; pz = P[c].z; }
        else { c = cor(G, s, X.z < G.z ? -1 : 1); pz = X.z < G.z ? 0.5 : MAP - 0.5; px = P[c].x; }
        const id = add(px, pz, true);
        P[id].west = px < RP(RIVER) + 60; P[id].side = e.axis === 'H' ? (px < 1 ? 'W' : 'E') : (pz < 1 ? 'N' : 'S');
        C.pedExits.push(id);
        link(c, id);
      }
    }
  }
}

export function unlinkPed(a, b) {
  const P = C.ped;
  P[a].nb = P[a].nb.filter((q) => q !== b);
  P[b].nb = P[b].nb.filter((q) => q !== a);
}

// Multi-source Dijkstra on ped graph.
export function pedField(sources) {
  const P = C.ped, n = P.length, blk = C.pedBlock;
  const d = new Float32Array(n).fill(1e9);
  const open = [];
  for (const s of sources) { d[s] = 0; open.push(s); }
  // simple binary-heap-free Dijkstra using bucketed relax (graph is small)
  const inQ = new Uint8Array(n);
  for (const s of sources) inQ[s] = 1;
  let qi = 0;
  while (qi < open.length) {
    const u = open[qi++]; inQ[u] = 0;
    for (const v of P[u].nb) {
      if (blk && blk.has(u < v ? u * 65536 + v : v * 65536 + u)) continue;
      const w = d[u] + Math.hypot(P[u].x - P[v].x, P[u].z - P[v].z);
      if (w < d[v]) { d[v] = w; if (!inQ[v]) { inQ[v] = 1; open.push(v); } }
    }
    if (open.length > 400000) break;
  }
  return d;
}

// Road graph field (distance to targets) and shortest paths.
export function roadField(targets, allowEdge = null) {
  const n = C.nodes.length;
  const d = new Float32Array(n).fill(1e9);
  const q = []; const inQ = new Uint8Array(n);
  for (const t of targets) { d[t] = 0; q.push(t); inQ[t] = 1; }
  let qi = 0;
  while (qi < q.length) {
    const u = q[qi++]; inQ[u] = 0;
    for (const eid of C.nodes[u].edges) {
      const e = C.edges[eid];
      if (!e.on || (allowEdge && !allowEdge(e))) continue;
      const v = e.a === u ? e.b : e.a;
      const w = d[u] + e.len;
      if (w < d[v]) { d[v] = w; if (!inQ[v]) { inQ[v] = 1; q.push(v); } }
    }
  }
  return d;
}
export function roadPath(from, to) {
  const d = roadField([to]);
  if (d[from] >= 1e9) return null;
  const path = [];
  let u = from, guard = 0;
  while (u !== to && guard++ < 400) {
    let best = null, bd = d[u];
    for (const eid of C.nodes[u].edges) {
      const e = C.edges[eid]; if (!e.on) continue;
      const v = e.a === u ? e.b : e.a;
      if (d[v] + e.len <= bd + 0.01) { bd = d[v] + e.len; best = { e: e.id, dir: e.a === u ? 1 : -1, to: v }; }
    }
    if (!best) return null;
    path.push(best); u = best.to;
  }
  return path;
}

export function nearestNode(x, z, groundOnly = true) {
  let best = -1, bd = 1e18;
  for (const n of C.nodes) {
    if (groundOnly && n.exit) continue;
    const d = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (d < bd) { bd = d; best = n.id; }
  }
  return best;
}
export function nearestPed(x, z, maxD = 1e9) {
  let best = -1, bd = maxD * maxD;
  // coarse: ped nodes near intersections; scan all (~800) is fine occasionally
  const P = C.ped;
  for (let i = 0; i < P.length; i++) {
    const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2;
    if (d < bd && P[i].nb.length) { bd = d; best = i; }
  }
  return best;
}

export function locName(x, z) {
  const i = clamp(Math.round((x - 63) / PITCH), 0, N - 1);
  let j = clamp(Math.round((z - 63) / PITCH), 0, N - 1);
  if (j === FWY) j = z < FWY_Z ? FWY - 1 : FWY + 1;
  return HNAME(j) + ' & ' + VNAMES[i];
}

export function buildCity() {
  setSeed(CFG.seed * 7919 + 13);
  Object.assign(C, { nodes: [], edges: [], gid: [], lots: [], lotGrid: null, buildings: [], ped: [], pedEdges: [], pedExits: [], trees: [], lamps: [], parked: [], signals: [], pumps: [], special: {}, bridges: [] });
  buildRoads();
  buildLots();
  assignKinds();
  genBuildings();
  pickStations(MAP); pickPlaces(MAP);
  genTrees();
  buildPed();
  // ped node for special places
  const S = C.special;
  S.stadiumPed = nearestPed(S.stadiumB.door.x, S.stadiumB.door.z);
  S.hospitalNode = nearestNode(S.hospitalB.door.x, S.hospitalB.door.z);
  S.stadiumNode = nearestNode(S.stadiumB.door.x, S.stadiumB.door.z);
  S.hqNode = nearestNode(S.hqB.door.x, S.hqB.door.z);
  // evac pickups: convention plaza, park, plaza, east side
  S.pickups = [
    { name: 'Convention Center', x: S.convention.cx, z: S.convention.z1 - 3 },
    { name: 'Lafayette Park', x: S.park.cx, z: S.park.z0 + 3 },
    { name: 'Civic Plaza', x: S.plaza.cx, z: S.plaza.z1 - 3 },
    { name: 'Boyle Yards', x: RP(12) + 40, z: RP(8) + 10.6 },
  ];
  for (const p of S.pickups) { p.ped = nearestPed(p.x, p.z); p.node = nearestNode(p.x, p.z); p.x = C.ped[p.ped].x; p.z = C.ped[p.ped].z; }
  let tot = 0; for (const b of C.buildings) tot += b.occ;
  C.indoorStart = tot;
  return C;
}
