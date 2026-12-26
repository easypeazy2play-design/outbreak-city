// Models made in Blender (tools/blender), unpacked from src/model_data.js into three.js geometry.
// part 'P' takes the paint colour of each instance, part 'D' keeps its own colours.
import * as THREE from 'three';
import { MODEL_DIR, MODEL_BIN } from './model_data.js';

let bin = null;
function bytes() {
  if (bin) return bin;
  const s = atob(MODEL_BIN), a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return (bin = a);
}
const cache = {};
export const hasModel = (name, part = 'D') => !!(MODEL_DIR[name] && MODEL_DIR[name][part]);
export function meshGeo(name, part = 'D') {
  const key = name + '/' + part;
  if (cache[key]) return cache[key];
  const e = MODEL_DIR[name] && MODEL_DIR[name][part], g = new THREE.BufferGeometry();
  if (!e) { // nothing in this part: an empty geometry keeps callers simple
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
    g.setIndex([0, 1, 2]); g.computeBoundingSphere(); return (cache[key] = g);
  }
  const b = bytes(), [off, nv, ni] = e, dv = new DataView(b.buffer);
  const pos = new Float32Array(nv * 3), idx = new Uint16Array(ni);
  let o = off;
  for (let k = 0; k < nv * 3; k++, o += 2) pos[k] = dv.getInt16(o, true) / 500;
  for (let k = 0; k < ni; k++, o += 2) idx[k] = dv.getUint16(o, true);
  const nor = new Int8Array(b.slice(o, o + nv * 3).buffer); o += nv * 3;
  const col = new Uint8Array(b.slice(o, o + nv * 3).buffer);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
  return (cache[key] = g);
}
// append a model to a GB (merged static geometry), placed with a Matrix4 and tinted
export function mergeInto(gb, name, m4, paint = [1, 1, 1], parts = ['P', 'D']) {
  const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m4);
  for (const part of parts) {
    if (!hasModel(name, part)) continue;
    const g = meshGeo(name, part), P = g.attributes.position, N = g.attributes.normal, K = g.attributes.color, b = gb.p.length / 3, t = part === 'P' ? paint : [1, 1, 1];
    for (let k = 0; k < P.count; k++) {
      v.fromBufferAttribute(P, k).applyMatrix4(m4); gb.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); gb.n.push(v.x, v.y, v.z);
      gb.c.push(K.getX(k) * t[0], K.getY(k) * t[1], K.getZ(k) * t[2]); gb.u.push(0, 0);
    }
    const I = g.index.array; for (let k = 0; k < I.length; k++) gb.i.push(b + I[k]);
  }
}
