// Pose lab: renders every clip at several times, side and top view, for checking animations.
import * as THREE from 'three';
import { bakeCharacters, bodyMaterial, propMaterial, CLIPS, CLIP, clipFrames, CH, PROPS, BASE_INFO } from './chars.js';
THREE.ColorManagement.enabled = false;
const params0 = new URLSearchParams(location.search);
const raw = (params0.get('raw') || '').split(',').filter(Boolean);
const ch = bakeCharacters(raw.map((r) => ({ name: r, dur: BASE_INFO[r].dur, fps: 30, loop: false, fn: (P, t) => P.once(r, t) })));
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setSize(1800, 1000); document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x8899aa);
scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 1.6));
const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(3, 6, 4); scene.add(dl);
const params = new URLSearchParams(location.search);
const view = params.get('view') || 'side';
const only = raw.length ? raw : params.get('clips') ? params.get('clips').split(',') : CLIPS.map((c) => c.name);
const times = [0, 0.25, 0.5, 0.75];
const n = only.length * times.length;
const lod = +(params.get('lod') || 0);
const geo = ch.geo[lod].clone();
const A = new Float32Array(n * 4), B = new Float32Array(n * 4), c0 = new Float32Array(n * 4), c1 = new Float32Array(n * 4), c2 = new Float32Array(n * 4), c3 = new Float32Array(n * 4);
geo.setAttribute('aAnimA', new THREE.InstancedBufferAttribute(A, 4)); geo.setAttribute('aAnimB', new THREE.InstancedBufferAttribute(B, 4));
for (const [k, a] of [['aCol0', c0], ['aCol1', c1], ['aCol2', c2], ['aCol3', c3]]) geo.setAttribute(k, new THREE.InstancedBufferAttribute(a, 4));
const mesh = new THREE.InstancedMesh(geo, bodyMaterial(lod), n);
const m4 = new THREE.Matrix4();
const yawRot = view === 'side' ? Math.PI / 2 : view === 'front' ? 0 : 0;
let k = 0;
only.forEach((name, ci) => {
  times.forEach((tf, ti) => {
    const c = CLIP[name];
    const tmp = [0, 0, 0];
    clipFrames(name, tf * c.dur * (c.loop ? 1 : 1.0001), tmp, 0);
    A.set([tmp[0], tmp[1], tmp[2], 1], k * 4); B.set([tmp[0], tmp[1], tmp[2], 0], k * 4);
    c0.set([0.2, 0.4, 0.75, 0], k * 4); c1.set([0.25, 0.25, 0.3, 0], k * 4); c2.set([0.9, 0.72, 0.6, 0], k * 4); c3.set([0.25, 0.15, 0.08, 0], k * 4);
    const x = ti * 2.4, z = view === 'top' ? ci * 2.6 : 0, y = view === 'top' ? 0 : -ci * 2.4;
    m4.makeRotationY(yawRot); m4.setPosition(x, y, z);
    mesh.setMatrixAt(k, m4);
    k++;
  });
});
if (params.get('pair')) {
  // victim + attacker overlaid exactly as the sim places them
  const off = +params.get('pair');
  for (let r = 0; r < only.length; r++) if (only[r] === 'zmaul') for (let ti = 0; ti < times.length; ti++) {
    const k2 = r * times.length + ti, k0 = (r - 1) * times.length + ti;
    mesh.getMatrixAt(k0, m4); const p = new THREE.Vector3().setFromMatrixPosition(m4);
    m4.makeRotationY(yawRot + Math.PI); m4.setPosition(p.x + Math.sin(yawRot) * off, p.y, p.z + Math.cos(yawRot) * off); mesh.setMatrixAt(k2, m4);
  }
}
scene.add(mesh);
// props on everyone for inspection
for (const [pname, p] of Object.entries(PROPS)) {
  if (!(params.get('props') || '').split(',').includes(pname)) continue;
  const g = ch.propGeo[pname].clone();
  g.setAttribute('aAnimA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aAnimB', new THREE.InstancedBufferAttribute(B, 4));
  const pm = new THREE.InstancedMesh(g, propMaterial(p.slot), n);
  for (let i = 0; i < n; i++) { mesh.getMatrixAt(i, m4); pm.setMatrixAt(i, m4); pm.setColorAt(i, new THREE.Color(0.3, 0.3, 0.35)); }
  scene.add(pm);
}
// labels via canvas plane? use DOM
only.forEach((name, ci) => { const d = document.createElement('div'); d.textContent = name; d.style.cssText = `position:absolute;left:4px;font:bold 13px sans-serif;color:#000;background:#fff8;padding:1px 3px`; d.dataset.z = ci * 2.6; document.body.appendChild(d); d.className = 'lbl'; });
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
const W = times.length * 2.4, H = only.length * 2.6;
if (view === 'top') { cam.position.set(W / 2 - 1.2, 30, H / 2 - 1.3); cam.up.set(0, 0, -1); cam.lookAt(W / 2 - 1.2, 0, H / 2 - 1.3); }
else { const cy = 1.0 - (only.length - 1) * 1.2; cam.position.set(W / 2 - 1.2, cy, 40); cam.lookAt(W / 2 - 1.2, cy, 0); }
const aspect = 1800 / 1000;
if (view === 'top') { const hh = Math.max(H / 2 + 0.5, (W / 2 + 0.5) / aspect); cam.left = -hh * aspect; cam.right = hh * aspect; cam.top = hh; cam.bottom = -hh; }
else { const hh = Math.max(only.length * 1.2 + 0.3, (W / 2 + 0.5) / aspect); cam.left = -hh * aspect; cam.right = hh * aspect; cam.top = hh; cam.bottom = -hh; }
cam.updateProjectionMatrix();
renderer.render(scene, cam);
window.__done = true; window.__info = { bakeMs: ch.bakeMs, frames: ch.total, nv: ch.nv };
