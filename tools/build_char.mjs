// Offline: Xbot.glb (three.js examples, Mixamo rig) -> compact character data for the game.
// Output: src/char_data.js with bones (rest pose), sampled base clips, and two simplified LOD meshes
// with per-vertex body regions so the shader can dress each instance differently.
import fs from 'fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptSimplifier } from 'meshoptimizer';

const KEEP = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
const short = (n) => n.replace('mixamorig', '').replace(':', '');

const buf = fs.readFileSync('/home/claude/assets/Xbot.glb');
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
await MeshoptSimplifier.ready;

new GLTFLoader().parse(ab, '', async (g) => {
  const scene = g.scene;
  scene.updateMatrixWorld(true);
  const meshes = []; scene.traverse((o) => o.isSkinnedMesh && meshes.push(o));
  const skel = meshes[0].skeleton;
  const allBones = skel.bones;
  const keptIdx = KEEP.map((k) => allBones.findIndex((b) => short(b.name) === k));
  if (keptIdx.some((i) => i < 0)) throw new Error('missing bone');
  // map every original bone -> nearest kept ancestor
  const mapBone = (b) => { while (b && !KEEP.includes(short(b.name))) b = b.parent; return b ? KEEP.indexOf(short(b.name)) : 0; };
  const boneMap = allBones.map(mapBone);
  const kept = keptIdx.map((i) => allBones[i]);
  const parentOf = kept.map((b) => { let p = b.parent; while (p && !(p.isBone && KEEP.includes(short(p.name)))) { if (!p.isBone) return -1; p = p.parent; } return p && p.isBone ? KEEP.indexOf(short(p.name)) : -1; });
  // the armature (non-bone) parent of Hips gives the root transform
  const hips = kept[0];
  const root = hips.parent; root.updateMatrixWorld(true);
  const rootMatrix = root.matrixWorld.toArray();
  // rest pose of kept bones: local TRS relative to kept parent (collapse removed intermediate bones — none for KEEP)
  const rest = kept.map((b) => ({ t: b.position.toArray(), q: b.quaternion.toArray(), s: b.scale.toArray() }));

  // ---- geometry: skinned rest positions in world space (meters) ----
  const P = [], N = [], J = [], Wt = [], R = [];
  const v = new THREE.Vector3(), nrm = new THREE.Vector3();
  const boneWorldPos = kept.map((b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));
  const headPos = boneWorldPos[KEEP.indexOf('Head')];
  for (const m of meshes) {
    const geo = m.geometry, pos = geo.attributes.position, nor = geo.attributes.normal, ji = geo.attributes.skinIndex, wi = geo.attributes.skinWeight;
    const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
    const base = P.length / 3;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld);
      nrm.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      P.push(v.x, v.y, v.z); N.push(nrm.x, nrm.y, nrm.z);
      // merge weights onto kept bones
      const acc = new Map();
      for (let k = 0; k < 4; k++) { const w = wi.getComponent(i, k); if (w <= 0) continue; const b = boneMap[ji.getComponent(i, k)]; acc.set(b, (acc.get(b) || 0) + w); }
      const arr = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const s = arr.reduce((a, e) => a + e[1], 0) || 1;
      for (let k = 0; k < 4; k++) { J.push(arr[k] ? arr[k][0] : 0); Wt.push(arr[k] ? arr[k][1] / s : 0); }
    }
    m.__base = base;
  }
  // ---- regions from dominant bone ----
  const nV = P.length / 3;
  const hipsY = boneWorldPos[0].y;
  for (let i = 0; i < nV; i++) {
    const b = KEEP[J[i * 4]], y = P[i * 3 + 1], z = P[i * 3 + 2];
    let r = 1;
    if (b === 'Head' || b === 'Neck') {
      const top = y > headPos.y + 0.085, back = z < headPos.z - 0.02 && y > headPos.y + 0.0;
      r = (top || back) && b === 'Head' ? 5 : 0;
    } else if (b === 'LeftHand' || b === 'RightHand') r = 0;
    else if (b === 'LeftForeArm' || b === 'RightForeArm') r = 2;
    else if (b === 'Hips') r = y > hipsY + 0.06 ? 1 : 3;
    else if (b.includes('UpLeg') || b === 'LeftLeg' || b === 'RightLeg') r = 3;
    else if (b.includes('Foot') || b.includes('Toe')) r = 4;
    else r = 1;
    R.push(r);
  }
  // ---- weld + index ----
  const key = (i) => `${Math.round(P[i * 3] * 2000)},${Math.round(P[i * 3 + 1] * 2000)},${Math.round(P[i * 3 + 2] * 2000)}`;
  const weld = new Map(), remap = new Int32Array(nV);
  for (let i = 0; i < nV; i++) { const k = key(i); if (!weld.has(k)) weld.set(k, i); remap[i] = weld.get(k); }
  const idx = [];
  for (const m of meshes) {
    const ind = m.geometry.index;
    for (let t = 0; t < ind.count; t++) idx.push(remap[m.__base + ind.getX(t)]);
  }
  const indices = new Uint32Array(idx), positions = new Float32Array(P);
  console.log('verts', nV, 'welded', weld.size, 'tris', idx.length / 3);

  function lod(targetTris, err, pre = null) {
    let out, e = 0;
    if (pre) out = pre; else [out, e] = MeshoptSimplifier.simplify(indices, positions, 3, targetTris * 3, err, []);
    // compact
    const used = new Map(); const order = [];
    for (const i of out) if (!used.has(i)) { used.set(i, order.length); order.push(i); }
    const pos = new Float32Array(order.length * 3), nor = new Int8Array(order.length * 3), jj = new Uint8Array(order.length * 4), ww = new Uint8Array(order.length * 4), rr = new Uint8Array(order.length);
    order.forEach((src, k) => {
      for (let c = 0; c < 3; c++) { pos[k * 3 + c] = P[src * 3 + c]; nor[k * 3 + c] = Math.round(N[src * 3 + c] * 127); }
      let ws = 0; for (let c = 0; c < 4; c++) ws += Math.round(Wt[src * 4 + c] * 255);
      for (let c = 0; c < 4; c++) { jj[k * 4 + c] = J[src * 4 + c]; ww[k * 4 + c] = Math.round(Wt[src * 4 + c] * 255); }
      ww[k * 4] += 255 - ws;
      rr[k] = R[src];
    });
    const ind = new Uint16Array(out.length); out.forEach((i, k) => (ind[k] = used.get(i)));
    console.log('LOD', targetTris, '->', ind.length / 3, 'tris', order.length, 'verts', 'err', (e || 0).toFixed(4));
    return { pos, nor, jj, ww, rr, ind };
  }
  // vertex clustering for the far LOD (topology-agnostic, like a sloppy simplifier)
  function cluster(cell) {
    const rep = new Map(), map = new Int32Array(nV).fill(-1);
    for (let i = 0; i < nV; i++) {
      if (remap[i] !== i) continue;
      const k = `${Math.floor(P[i * 3] / cell)},${Math.floor(P[i * 3 + 1] / cell)},${Math.floor(P[i * 3 + 2] / cell)},${J[i * 4] === J[0] ? 0 : J[i * 4]}`;
      if (!rep.has(k)) rep.set(k, i);
      map[i] = rep.get(k);
    }
    const out = [];
    for (let t = 0; t < indices.length; t += 3) {
      const a = map[indices[t]], b = map[indices[t + 1]], c = map[indices[t + 2]];
      if (a === b || b === c || a === c) continue;
      out.push(a, b, c);
    }
    // dedupe identical triangles
    const seen = new Set(), o2 = [];
    for (let t = 0; t < out.length; t += 3) { const k = [out[t], out[t + 1], out[t + 2]].sort().join(); if (seen.has(k)) continue; seen.add(k); o2.push(out[t], out[t + 1], out[t + 2]); }
    return new Uint32Array(o2);
  }
  const L0 = lod(3600, 0.02);
  const cl = cluster(0.055);
  const L1 = lod(0, 0, cl);

  // ---- sample base clips at 30 fps (in-place: hips x/z pinned to rest) ----
  const mixer = new THREE.AnimationMixer(scene);
  const clips = {};
  for (const name of ['idle', 'walk', 'run', 'sneak_pose', 'sad_pose', 'agree', 'headShake']) {
    const clip = g.animations.find((a) => a.name === name);
    mixer.stopAllAction();
    const act = mixer.clipAction(clip); act.reset().play();
    const fps = 30, nf = Math.max(1, Math.round(clip.duration * fps));
    const q = new Float32Array(nf * kept.length * 4), hp = new Float32Array(nf * 3);
    for (let f = 0; f < nf; f++) {
      mixer.setTime((f / fps));
      kept.forEach((b, k) => { q.set(b.quaternion.toArray(), (f * kept.length + k) * 4); });
      hp.set([rest[0].t[0], hips.position.y, rest[0].t[2]], f * 3);
    }
    act.stop();
    clips[name] = { fps, nf, q: Array.from(q, (x) => +x.toFixed(4)), hp: Array.from(hp, (x) => +x.toFixed(2)) };
  }
  const b64 = (ta) => Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength).toString('base64');
  const mesh = (L) => ({ pos: b64(L.pos), nor: b64(L.nor), jj: b64(L.jj), ww: b64(L.ww), rr: b64(L.rr), ind: b64(L.ind), nv: L.rr.length, ni: L.ind.length });
  const out = { bones: KEEP, parent: parentOf, rest, rootMatrix, clips, lod0: mesh(L0), lod1: mesh(L1) };
  fs.writeFileSync('/home/claude/sim/src/char_data.js', '// Generated by tools/build_char.mjs from three.js examples Xbot.glb (Mixamo rig)\nexport default ' + JSON.stringify(out) + ';\n');
  console.log('wrote', (fs.statSync('/home/claude/sim/src/char_data.js').size / 1024).toFixed(0), 'KB');
}, (e) => console.error(e));
