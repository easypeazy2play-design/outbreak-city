import fs from 'fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const buf = fs.readFileSync('/home/claude/assets/Xbot.glb');
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
new GLTFLoader().parse(ab, '', (g) => {
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => { if (o.isSkinnedMesh || o.isBone && o.name.endsWith('Hips')) console.log(o.type, o.name, o.position.toArray().map(v=>v.toFixed(3)), o.scale.toArray(), o.parent && o.parent.name, o.parent && o.parent.scale && o.parent.scale.toArray()); });
  const sm = []; g.scene.traverse((o) => o.isSkinnedMesh && sm.push(o));
  for (const m of sm) { m.geometry.computeBoundingBox(); console.log(m.name, m.geometry.boundingBox.min.toArray().map(v=>v.toFixed(2)), m.geometry.boundingBox.max.toArray().map(v=>v.toFixed(2)), m.material.name, m.bindMode); }
  const box = new THREE.Box3().setFromObject(g.scene); console.log('world box', box.min.toArray(), box.max.toArray());
  for (const a of g.animations) console.log(a.name, a.duration.toFixed(2), a.tracks.length, a.tracks.slice(0,3).map(t=>t.name+':'+t.times.length));
  const hipsPos = g.animations.find(a=>a.name==='walk').tracks.find(t=>t.name.includes('Hips.position'));
  console.log('walk hips pos first/last', hipsPos.values.slice(0,3), hipsPos.values.slice(-3));
}, (e) => console.error('ERR', e));
