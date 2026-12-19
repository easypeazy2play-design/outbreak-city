// Three.js renderer: top-down perspective camera, procedural city meshes,
// instanced people/vehicles, particles, decals, night lighting, dot view.
import { useOf } from './interiors.js';
import * as THREE from 'three';
import { C, MAP, RP, N, hwV, hwH, FWY, FWY_Z, FWY_Y, FWY_HW, RIVER, BRIDGES, SIDEWALK, edgeBox, LANES } from './city.js';
import { W, CFG } from './state.js';
import { clamp, R, rnd } from './util.js';
import { GB } from './gb.js';
import { VMODELS, rotorGeo, doorGeo, barrierGeo, unitBox, turretGeo } from './models.js';
import { buildPeople } from './people.js';
export { GB };

THREE.ColorManagement.enabled = false;

export const RD = {}; // render handles

// ---------------- textures ----------------
function canvasTex(size, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); draw(g, size);
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
function noiseFill(g, s, base, amp, n = 9000, sz = 2) {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    const v = (Math.random() - 0.5) * amp;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    g.fillRect(Math.random() * s, Math.random() * s, sz * Math.random() + 0.5, sz * Math.random() + 0.5);
  }
}
function makeTextures() {
  const T = {};
  T.asphalt = canvasTex(256, (g, s) => { noiseFill(g, s, '#3d3f42', 0.16, 14000, 2); for (let i = 0; i < 8; i++) { g.fillStyle = 'rgba(0,0,0,0.08)'; g.beginPath(); g.ellipse(Math.random() * s, Math.random() * s, 30 * Math.random() + 10, 12 * Math.random() + 5, Math.random() * 3, 0, 7); g.fill(); } });
  T.sidewalk = canvasTex(256, (g, s) => {
    noiseFill(g, s, '#a7a7a3', 0.1, 8000, 2);
    g.strokeStyle = 'rgba(60,60,60,0.35)'; g.lineWidth = 2;
    for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * s / 4, 0); g.lineTo(k * s / 4, s); g.stroke(); g.beginPath(); g.moveTo(0, k * s / 4); g.lineTo(s, k * s / 4); g.stroke(); }
  });
  T.plaza = canvasTex(256, (g, s) => {
    noiseFill(g, s, '#b9b6ae', 0.08, 6000, 2);
    g.strokeStyle = 'rgba(90,85,80,0.25)'; g.lineWidth = 1.5;
    for (let k = 0; k <= 8; k++) { g.beginPath(); g.moveTo(k * s / 8, 0); g.lineTo(k * s / 8, s); g.stroke(); g.beginPath(); g.moveTo(0, k * s / 8); g.lineTo(s, k * s / 8); g.stroke(); }
  });
  T.grass = canvasTex(256, (g, s) => { noiseFill(g, s, '#4f7d34', 0.22, 16000, 3); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${120 + Math.random() * 80},${150 + Math.random() * 60},60,0.15)`; g.beginPath(); g.arc(Math.random() * s, Math.random() * s, Math.random() * 20 + 5, 0, 7); g.fill(); } });
  T.dirt = canvasTex(256, (g, s) => noiseFill(g, s, '#7b7266', 0.18, 12000, 3));
  T.concrete = canvasTex(256, (g, s) => { noiseFill(g, s, '#9a9892', 0.12, 9000, 2); g.strokeStyle = 'rgba(40,40,40,0.25)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke(); });
  T.water = canvasTex(256, (g, s) => { noiseFill(g, s, '#3e5a55', 0.15, 6000, 4); });
  T.splat = canvasTex(128, (g, s) => {
    g.clearRect(0, 0, s, s);
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(s / 2, s / 2, s * 0.22, 0, 7); g.fill();
    for (let i = 0; i < 26; i++) { const a = Math.random() * 7, r = s * (0.1 + Math.random() * 0.3); g.beginPath(); g.arc(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, s * (0.02 + Math.random() * 0.08), 0, 7); g.fill(); }
  }, false);
  T.scorch = canvasTex(128, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); }, false);
  T.soft = canvasTex(64, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); }, false);
  T.puff = canvasTex(128, (g, s) => {
    g.clearRect(0, 0, s, s);
    for (let i = 0; i < 14; i++) { const x = s / 2 + (Math.random() - 0.5) * s * 0.4, y = s / 2 + (Math.random() - 0.5) * s * 0.4, r = s * (0.15 + Math.random() * 0.15); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); }
  }, false);
  T.cone = canvasTex(64, (g, s) => { const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(s * 0.4, 0); g.lineTo(s * 0.6, 0); g.lineTo(s, s); g.lineTo(0, s); g.fill(); }, false);
  T.helipad = canvasTex(256, (g, s) => { g.clearRect(0, 0, s, s); g.strokeStyle = '#f2f2f2'; g.lineWidth = 10; g.beginPath(); g.arc(s / 2, s / 2, s * 0.4, 0, 7); g.stroke(); g.fillStyle = '#f2f2f2'; g.font = 'bold 150px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', s / 2, s / 2 + 8); }, false);
  T.cross = canvasTex(256, (g, s) => { g.clearRect(0, 0, s, s); g.fillStyle = '#fff'; g.fillRect(s * 0.1, s * 0.1, s * 0.8, s * 0.8); g.fillStyle = '#d22'; g.fillRect(s * 0.4, s * 0.2, s * 0.2, s * 0.6); g.fillRect(s * 0.2, s * 0.4, s * 0.6, s * 0.2); }, false);
  return T;
}

// ---------------- geometry builder ----------------
// ---------------- height compression shader (keeps tall towers below the camera) ----------------
const COMMON_GLSL = `
uniform float uCap;
varying vec3 vWp;
`;
function projCompress() {
  return `
vec4 wpC = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
wpC = instanceMatrix * wpC;
#endif
wpC = modelMatrix * wpC;
wpC.y = uCap * (1.0 - exp(-wpC.y / uCap));
vWp = wpC.xyz;
vec4 mvPosition = viewMatrix * wpC;
gl_Position = projectionMatrix * mvPosition;
`;
}
export const U = { uCap: { value: 60 }, uNight: { value: 0 }, uTime: { value: 0 }, uCut: { value: new THREE.Vector3(0, 0, 0) } };
function compress(mat, extraV = '', extraBegin = '', worldpos = true) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCap = U.uCap; sh.uniforms.uNight = U.uNight; sh.uniforms.uTime = U.uTime; sh.uniforms.uCut = U.uCut;
    // X-ray cutaway: drop everything above knee height inside the cut circle
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uCut;\nvarying vec3 vWp;')
      .replace('#include <clipping_planes_fragment>', 'if (uCut.z > 0.0 && vWp.y > 1.1 && length(vWp.xz - uCut.xy) < uCut.z) discard;\n#include <clipping_planes_fragment>');
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + COMMON_GLSL + extraV)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + extraBegin)
      .replace('#include <project_vertex>', projCompress());
    if (worldpos) sh.vertexShader = sh.vertexShader.replace('#include <worldpos_vertex>', 'vec4 worldPosition = wpC;');
    if (mat.userData.frag) mat.userData.frag(sh);
  };
  return mat;
}

const BLD_V = `
attribute vec4 aB; attribute vec3 aW;
varying vec4 vB; varying vec3 vW; varying vec3 vLoc; varying vec3 vSz; varying vec3 vN0;
`;
const BLD_BEGIN = `
vB = aB; vW = aW; vN0 = normal;
#ifdef USE_INSTANCING
vSz = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
#else
vSz = vec3(1.0);
#endif
vLoc = (position + vec3(0.5, 0.0, 0.5)) * vSz;
`;
const BLD_F_HEAD = `
varying vec4 vB; varying vec3 vW; varying vec3 vLoc; varying vec3 vSz; varying vec3 vN0;
uniform float uNight;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);
  float a=hash12(i), b=hash12(i+vec2(1,0)), c=hash12(i+vec2(0,1)), d=hash12(i+vec2(1,1));
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
`;
const BLD_F_BODY = `
#include <color_fragment>
{
  vec3 roofC = diffuseColor.rgb;
  float st = vB.x; float sd = vB.y * 97.0; float soot = vB.z; float pw = vB.w;
  vec3 c = roofC; float lit = 0.0;
  if (vN0.y > 0.5) {
    vec2 p = vLoc.xz;
    float n = vnoise(p * 0.22 + sd) * 0.6 + vnoise(p * 1.6 + sd) * 0.4;
    c = roofC * (0.84 + 0.28 * n);
    float edge = min(min(p.x, vSz.x - p.x), min(p.y, vSz.z - p.y));
    if (st < 3.5 || st > 4.5) c *= edge < 0.45 ? 0.6 : (edge < 1.0 ? 1.12 : 1.0);
    if (abs(st - 3.0) < 0.5) c *= 0.86 + 0.14 * step(0.5, fract(p.x * 0.9));
    if (abs(st - 4.0) < 0.5) { float rx = abs(p.y / vSz.z - 0.5) * 2.0; c *= 0.72 + 0.4 * (1.0 - rx); }
    if (st < 0.5 && edge > 2.0) c *= 0.97 + 0.05 * step(0.5, fract(p.x * 0.25 + 0.5 * step(0.5, fract(p.y * 0.25))));
  } else if (vN0.y < -0.5) {
    c = vec3(0.1);
  } else {
    float u = abs(vN0.x) > 0.5 ? vLoc.z : vLoc.x;
    float v = vLoc.y;
    vec3 wc = vW;
    if (st < 0.5) {
      float fu = fract(u / 1.8), fv = fract(v / 3.8);
      float mull = max(step(0.92, fu), step(0.88, fv));
      float pane = hash12(floor(vec2(u / 1.8, v / 3.8)) + sd);
      vec3 g = wc * (0.72 + 0.42 * pane) + vec3(0.07, 0.09, 0.11) * clamp(v / max(vSz.y, 1.0), 0.0, 1.0);
      c = mix(g, vec3(0.74, 0.76, 0.78), mull);
      lit = step(0.7, pane) * (1.0 - mull);
    } else if (st < 1.5) {
      float fv = fract(v / 3.5), fu = fract(u / 2.6);
      float win = step(0.36, fv) * step(fv, 0.84) * step(0.07, fu);
      float h = hash12(floor(vec2(u / 2.6, v / 3.5)) + sd);
      c = mix(wc, vec3(0.13, 0.15, 0.18) + 0.08 * h, win);
      lit = win * step(0.68, h);
    } else if (st < 2.5 || st > 5.5) {
      float fu = fract(u / 3.2), fv = fract(v / 3.4);
      float win = step(0.26, fu) * step(fu, 0.74) * step(0.3, fv) * step(fv, 0.8);
      float h = hash12(floor(vec2(u / 3.2, v / 3.4)) + sd);
      c = mix(wc * (0.9 + 0.12 * vnoise(vec2(u, v) * 0.7)), vec3(0.14, 0.15, 0.17), win);
      lit = win * step(0.6, h);
      if (v < 4.0) {
        float sf = step(0.1, fract(u / 6.0)) * step(0.5, v) * step(v, 3.4);
        c = mix(c, vec3(0.1, 0.12, 0.14) + 0.12 * hash12(vec2(floor(u / 6.0), sd)), sf);
        lit = max(lit, sf * 0.9);
      }
    } else if (st < 3.5) {
      c = wc * (0.86 + 0.14 * step(0.5, fract(u * 1.2)));
      float dock = step(fract(u / 9.0), 0.42) * step(v, 4.2) * step(0.2, v);
      c = mix(c, vec3(0.33), dock);
    } else if (st < 4.5) {
      float fu = fract(u / 4.0);
      float win = step(0.35, fu) * step(fu, 0.65) * step(1.2, v) * step(v, 2.6);
      c = mix(wc, vec3(0.2, 0.22, 0.25), win);
      lit = win * step(0.45, hash12(vec2(floor(u / 4.0), sd)));
    } else {
      c = wc * 0.9;
    }
    c *= 0.74 + 0.26 * clamp(v / 14.0, 0.0, 1.0);
  }
  float sn = vnoise(vLoc.xz * 0.3 + vLoc.y * 0.25 + sd);
  c = mix(c, vec3(0.05, 0.045, 0.04), clamp(soot * (0.5 + 0.7 * sn), 0.0, 0.96));
  diffuseColor.rgb = c;
  totalEmissiveRadiance += lit * uNight * pw * (1.0 - soot) * vec3(1.0, 0.8, 0.48) * 0.42;
}
`;

// ---------------- particle shader ----------------
function particleMat(tex, additive) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: tex } },
    vertexShader: `attribute vec4 iCol; varying vec4 vC; varying vec2 vUv;
      void main(){ vC = iCol; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D map; varying vec4 vC; varying vec2 vUv;
      void main(){ vec4 t = texture2D(map, vUv); float a = t.a * vC.a; if (a < 0.003) discard; gl_FragColor = vec4(vC.rgb * t.rgb, a); }`,
    transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}
const flatPlane = () => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g; };

class PSys {
  constructor(max, tex, additive, order) {
    this.max = max; this.n = 0;
    const g = flatPlane();
    this.col = new Float32Array(max * 4);
    g.setAttribute('iCol', new THREE.InstancedBufferAttribute(this.col, 4));
    this.mesh = new THREE.InstancedMesh(g, particleMat(tex, additive), max);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
    this.mesh.count = 0;
    this.p = []; // particle objects pooled
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, drag = 0, grav = 0, fade = 1) {
    if (this.p.length >= this.max) this.p.shift();
    this.p.push({ x, y, z, vx, vy, vz, t: 0, life, s0, s1, r, g, b, a, drag, grav, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.8, fade });
  }
  update(dt) {
    const P = this.p; let w = 0;
    const m = this.mesh.instanceMatrix.array, col = this.col;
    for (let k = 0; k < P.length; k++) {
      const q = P[k]; q.t += dt;
      if (q.t >= q.life) continue;
      q.vx *= 1 - q.drag * dt; q.vz *= 1 - q.drag * dt; q.vy = q.vy * (1 - q.drag * dt) - q.grav * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rot += q.vr * dt;
      if (q.y < 0.1) { q.y = 0.1; q.vy = 0; }
      P[w++] = q;
    }
    P.length = w;
    const n = Math.min(w, this.max);
    for (let k = 0; k < n; k++) {
      const q = P[k], f = q.t / q.life, s = q.s0 + (q.s1 - q.s0) * f;
      const c = Math.cos(q.rot) * s, sn = Math.sin(q.rot) * s, o = k * 16;
      m[o] = c; m[o + 1] = 0; m[o + 2] = -sn; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = sn; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0;
      m[o + 12] = q.x; m[o + 13] = q.y; m[o + 14] = q.z; m[o + 15] = 1;
      const a = q.a * (q.fade === 1 ? (1 - f) : q.fade === 2 ? Math.sin(f * Math.PI) : (1 - f * f));
      col[k * 4] = q.r; col[k * 4 + 1] = q.g; col[k * 4 + 2] = q.b; col[k * 4 + 3] = a;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.geometry.attributes.iCol.needsUpdate = true;
  }
}

// Per-frame rebuilt glow quads (street lights, headlights, sirens, fire)
class Glow {
  constructor(max, tex) {
    this.max = max; this.n = 0;
    const g = flatPlane();
    this.col = new Float32Array(max * 4);
    g.setAttribute('iCol', new THREE.InstancedBufferAttribute(this.col, 4));
    this.mesh = new THREE.InstancedMesh(g, particleMat(tex, true), max);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }
  begin() { this.n = 0; }
  add(x, y, z, sx, sz, yaw, r, g, b, a) {
    if (this.n >= this.max) return;
    const m = this.mesh.instanceMatrix.array, o = this.n * 16, c = Math.cos(yaw), s = Math.sin(yaw);
    // R_y(yaw) * S(sx,1,sz); plane forward (+z) is texture v direction
    m[o] = c * sx; m[o + 1] = 0; m[o + 2] = -s * sx; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = s * sz; m[o + 9] = 0; m[o + 10] = c * sz; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    const k = this.n * 4; this.col[k] = r; this.col[k + 1] = g; this.col[k + 2] = b; this.col[k + 3] = a;
    this.n++;
  }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.geometry.attributes.iCol.needsUpdate = true; }
}

class Decals {
  constructor(max, tex, order) {
    this.max = max; this.i = 0; this.count = 0;
    const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.InstancedMesh(flatPlane(), mat, max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.receiveShadow = true;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  }
  add(x, z, size, r, g, b, y = 0.06, yaw = Math.random() * 6.28, sx = 1) {
    const m = this.mesh.instanceMatrix.array, o = this.i * 16, c = Math.cos(yaw) * size, s = Math.sin(yaw) * size;
    m[o] = c * sx; m[o + 1] = 0; m[o + 2] = -s * sx; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = s; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y + (this.i % 50) * 0.0004; m[o + 14] = z; m[o + 15] = 1;
    const ca = this.mesh.instanceColor.array; ca[this.i * 3] = r; ca[this.i * 3 + 1] = g; ca[this.i * 3 + 2] = b;
    this.i = (this.i + 1) % this.max; this.count = Math.min(this.max, this.count + 1);
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
}

// ---------------- init ----------------
export function initRender(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1c1f);
  const camera = new THREE.PerspectiveCamera(42, 1, 1, 6000);
  camera.up.set(0, 0, -1);
  const hemi = new THREE.HemisphereLight(0xe8eef5, 0x7a7468, 1.4);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  scene.add(sun); scene.add(sun.target);
  const T = makeTextures();
  Object.assign(RD, { renderer, scene, camera, hemi, sun, T, flash: [] });
  for (let k = 0; k < 4; k++) { const L = new THREE.PointLight(0xffaa55, 0, 120, 1.6); scene.add(L); RD.flash.push({ L, t: 0, i: 0 }); }
  return RD;
}

// ---------------- static city ----------------
export function buildStatic() {
  const { scene, T } = RD;
  if (RD.staticGroup) { scene.remove(RD.staticGroup); }
  const grp = new THREE.Group(); RD.staticGroup = grp; scene.add(grp);
  const lam = (map, extra = {}) => new THREE.MeshLambertMaterial(Object.assign({ map, vertexColors: true }, extra));
  const roads = new GB(), side = new GB(), plaza = new GB(), grass = new GB(), dirt = new GB(), conc = new GB(), water = new GB(), marks = new GB();
  const Y_ROAD = 0, Y_SIDE = 0.02, Y_FILL = 0.03, Y_MARK = 0.045;
  const W1 = [1, 1, 1], YEL = [0.95, 0.78, 0.2], WHT = [0.92, 0.92, 0.9], GRN = [0.25, 0.6, 0.35];

  // roads per edge (excluding intersection boxes) + intersections
  for (const e of C.edges) {
    if (!e.on || e.bridge >= 0) continue;
    const A = C.nodes[e.a], B = C.nodes[e.b];
    if (e.axis === 'H') roads.rect(A.x + edgeBox(A, 'H'), A.z - e.hw, B.x - edgeBox(B, 'H'), A.z + e.hw, Y_ROAD, W1);
    else roads.rect(A.x - e.hw, A.z + edgeBox(A, 'V'), A.x + e.hw, B.z - edgeBox(B, 'V'), Y_ROAD, W1);
  }
  for (const n of C.nodes) { if (n.exit) continue; roads.rect(n.x - hwV[n.i], n.z - hwH[n.j], n.x + hwV[n.i], n.z + hwH[n.j], Y_ROAD, W1); }
  // freeway corridor ground (under deck)
  dirt.rect(0, FWY_Z - FWY_HW, MAP, FWY_Z + FWY_HW, -0.01, [0.75, 0.73, 0.7], 1 / 10);

  // lots
  for (const lot of C.lots) {
    if (lot.kind === 'river') { buildRiver(lot, side, conc, water); continue; }
    side.rect(lot.x0, lot.z0, lot.x1, lot.z1, Y_SIDE, W1, 1 / 8);
    const g = lot.ground;
    const fill = g === 'plaza' ? plaza : g === 'grass' || g === 'yards' ? grass : g === 'asphalt' || g === 'parking' ? roads : null;
    if (fill) fill.rect(lot.ix0, lot.iz0, lot.ix1, lot.iz1, Y_FILL, g === 'asphalt' ? [0.92, 0.92, 0.92] : W1, 1 / 8);
    if (lot.kind === 'park') {
      plaza.rect(lot.cx - 2.5, lot.iz0, lot.cx + 2.5, lot.iz1, Y_FILL + 0.005, [0.95, 0.92, 0.85]);
      plaza.rect(lot.ix0, lot.cz - 2.5, lot.ix1, lot.cz + 2.5, Y_FILL + 0.005, [0.95, 0.92, 0.85]);
      water.rect(lot.cx + 12, lot.cz + 12, lot.cx + 40, lot.cz + 50, Y_FILL + 0.01, [0.6, 0.85, 0.95]);
    }
    if (lot.kind === 'parking') {
      for (let z = lot.iz0 + 4; z < lot.iz1 - 4; z += 14) for (let x = lot.ix0 + 3; x < lot.ix1 - 3; x += 2.9) {
        marks.rect(x, z, x + 0.12, z + 5.2, Y_MARK, WHT); marks.rect(x, z + 5.6, x + 0.12, z + 10.8, Y_MARK, WHT);
      }
    }
    if (lot.gasStation) {
      const s = lot.gasStation;
      roads.rect(s.x0, s.z0, s.x1, s.z1, Y_FILL + 0.005, [0.85, 0.85, 0.85]);
    }
    // gutter lines
    marks.rect(lot.x0, lot.z0, lot.x1, lot.z0 + 0.25, Y_MARK - 0.01, [0.45, 0.45, 0.44]);
    marks.rect(lot.x0, lot.z1 - 0.25, lot.x1, lot.z1, Y_MARK - 0.01, [0.45, 0.45, 0.44]);
    marks.rect(lot.x0, lot.z0, lot.x0 + 0.25, lot.z1, Y_MARK - 0.01, [0.45, 0.45, 0.44]);
    marks.rect(lot.x1 - 0.25, lot.z0, lot.x1, lot.z1, Y_MARK - 0.01, [0.45, 0.45, 0.44]);
  }

  // markings per edge
  for (const e of C.edges) {
    if (!e.on) continue;
    const A = C.nodes[e.a], B = C.nodes[e.b];
    const sa = edgeBox(A, e.axis), sb = e.len - edgeBox(B, e.axis);
    const P = (s) => [A.x + e.dx * s, A.z + e.dz * s];
    const [ax, az] = P(sa + (A.exit ? 0 : 6)), [bx, bz] = P(sb - (B.exit ? 0 : 6));
    const tgt = e.bridge >= 0 ? null : marks;
    const mk = tgt || (RD._bridgeMarks = RD._bridgeMarks || new GB());
    mk.strip(ax, az, bx, bz, -0.3, -0.16, Y_MARK, YEL); mk.strip(ax, az, bx, bz, 0.16, 0.3, Y_MARK, YEL);
    const L = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s + 3 < L; s += 9) {
      const x0 = ax + e.dx * s, z0 = az + e.dz * s, x1 = x0 + e.dx * 3, z1 = z0 + e.dz * 3;
      mk.strip(x0, z0, x1, z1, 3.58, 3.72, Y_MARK, WHT); mk.strip(x0, z0, x1, z1, -3.72, -3.58, Y_MARK, WHT);
    }
    if ((e.axis === 'V' && (A.i === 3 || A.i === 7 || A.i === 9)) || (e.axis === 'H' && A.j === 5)) {
      mk.strip(ax, az, bx, bz, e.hw - 1.1, e.hw - 0.3, Y_MARK, GRN); mk.strip(ax, az, bx, bz, -e.hw + 0.3, -e.hw + 1.1, Y_MARK, GRN);
    }
    // crosswalks + stop lines
    for (const [nd, sgn] of [[A, 1], [B, -1]]) {
      if (nd.exit) continue;
      const box = edgeBox(nd, e.axis);
      const base = sgn > 0 ? sa : sb;
      for (let l = -e.hw + 0.8; l < e.hw - 0.6; l += 1.3) {
        const s0 = base + sgn * 0.8, s1 = base + sgn * 4.2;
        const [x0, z0] = P(Math.min(s0, s1)), [x1, z1] = P(Math.max(s0, s1));
        mk.strip(x0, z0, x1, z1, l, l + 0.65, Y_MARK, WHT);
      }
      const ss = base + sgn * 5.2, [sx0, sz0] = P(ss), [sx1, sz1] = P(ss + sgn * 0.5);
      // approaching lanes are on the right side of travel direction toward this node
      if (sgn < 0) mk.strip(sx1, sz1, sx0, sz0, -e.hw + 0.5, -0.4, Y_MARK, WHT);
      else mk.strip(sx0, sz0, sx1, sz1, -e.hw + 0.5, -0.4, Y_MARK, WHT);
    }
  }

  const add = (gb, mat, recv = true) => { const m = new THREE.Mesh(gb.geo(), mat); m.receiveShadow = recv; grp.add(m); return m; };
  add(roads, lam(T.asphalt)); add(side, lam(T.sidewalk)); add(plaza, lam(T.plaza)); add(grass, lam(T.grass));
  add(dirt, lam(T.dirt)); add(conc, lam(T.concrete)); add(water, lam(T.water, { emissive: 0x000000 }));
  add(marks, new THREE.MeshLambertMaterial({ vertexColors: true }));

  buildBridges(grp, lam);
  buildFreeway(grp, lam);
  buildBuildings(grp);
  buildStadium(grp);
  buildProps(grp);
}

function buildRiver(lot, side, conc, water) {
  const bank = 6, slope = 14, depth = 5;
  // bank walkways
  side.rect(lot.x0, lot.z0, lot.x0 + bank, lot.z1, 0.02, [1, 1, 1]);
  side.rect(lot.x1 - bank, lot.z0, lot.x1, lot.z1, 0.02, [1, 1, 1]);
  const x0 = lot.x0 + bank, x1 = lot.x1 - bank;
  const zs = [lot.z0, lot.z1];
  // sloped walls
  conc.quad([[x0, 0, zs[0]], [x0 + slope, -depth, zs[0]], [x0 + slope, -depth, zs[1]], [x0, 0, zs[1]]], [0.34, 0.94, 0], [0.92, 0.92, 0.9]);
  conc.quad([[x1, 0, zs[0]], [x1 - slope, -depth, zs[0]], [x1 - slope, -depth, zs[1]], [x1, 0, zs[1]]], [-0.34, 0.94, 0], [0.92, 0.92, 0.9]);
  conc.rect(x0 + slope, zs[0], x1 - slope, zs[1], -depth, [0.8, 0.8, 0.78], 1 / 10);
  const cx = (x0 + x1) / 2;
  water.rect(cx - 7, zs[0], cx + 7, zs[1], -depth + 0.05, [1, 1, 1], 1 / 10);
}

function buildBridges(grp, lam) {
  RD.bridgeMeshes = [];
  for (const br of C.bridges) {
    const e = C.edges[br.e], A = C.nodes[e.a], B = C.nodes[e.b];
    const g = new GB(), sw = new GB(), mk = new GB(), rail = new GB();
    const x0 = A.x + hwV[A.i], x1 = B.x - hwV[B.i], z = A.z, hw = e.hw;
    g.rect(x0, z - hw, x1, z + hw, 0, [1, 1, 1]);
    sw.rect(x0, z - hw - SIDEWALK, x1, z - hw, 0.02, [1, 1, 1]); sw.rect(x0, z + hw, x1, z + hw + SIDEWALK, 0.02, [1, 1, 1]);
    rail.box(x0, 0, z - hw - SIDEWALK - 0.4, x1, 1.1, z - hw - SIDEWALK, [0.8, 0.8, 0.78]);
    rail.box(x0, 0, z + hw + SIDEWALK, x1, 1.1, z + hw + SIDEWALK + 0.4, [0.8, 0.8, 0.78]);
    rail.box(x0, -5, z - hw - SIDEWALK, x1, -0.05, z + hw + SIDEWALK, [0.62, 0.62, 0.6], false);
    mk.strip(x0, z, x1, z, -0.3, -0.16, 0.045, [0.95, 0.78, 0.2]); mk.strip(x0, z, x1, z, 0.16, 0.3, 0.045, [0.95, 0.78, 0.2]);
    for (let x = x0 + 2; x + 3 < x1; x += 9) { mk.strip(x, z, x + 3, z, 3.58, 3.72, 0.045, [0.9, 0.9, 0.9]); mk.strip(x, z, x + 3, z, -3.72, -3.58, 0.045, [0.9, 0.9, 0.9]); }
    const bg = new THREE.Group();
    const m1 = new THREE.Mesh(g.geo(), lam(RD.T.asphalt)); m1.receiveShadow = true;
    const m2 = new THREE.Mesh(sw.geo(), lam(RD.T.sidewalk)); m2.receiveShadow = true;
    const m3 = new THREE.Mesh(mk.geo(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    const m4 = new THREE.Mesh(rail.geo(), lam(RD.T.concrete)); m4.castShadow = true; m4.receiveShadow = true;
    bg.add(m1, m2, m3, m4); grp.add(bg);
    RD.bridgeMeshes.push(bg);
  }
}

function buildFreeway(grp, lam) {
  const g = new GB(), mk = new GB(), st = new GB();
  const z = FWY_Z, hw = FWY_HW, y = FWY_Y;
  g.rect(0, z - hw, MAP, z + hw, y, [1, 1, 1]);
  st.box(0, y - 1.6, z - hw, MAP, y - 0.02, z + hw, [0.7, 0.7, 0.68], false);
  st.box(0, y, z - hw, MAP, y + 1.1, z - hw + 0.5, [0.82, 0.82, 0.8]);
  st.box(0, y, z + hw - 0.5, MAP, y + 1.1, z + hw, [0.82, 0.82, 0.8]);
  st.box(0, y, z - 0.35, MAP, y + 0.9, z + 0.35, [0.85, 0.85, 0.82]);
  for (let x = 20; x < MAP; x += 42) { st.box(x - 1.2, 0, z - 6, x + 1.2, y - 1.6, z + 6, [0.66, 0.66, 0.64]); }
  for (const s of [-1, 1]) for (let l = 1; l < 4; l++) {
    const off = s * (0.6 + l * 3.5);
    for (let x = 0; x < MAP; x += 10) mk.strip(x, z + off, x + 4, z + off, -0.08, 0.08, y + 0.03, [0.9, 0.9, 0.9]);
  }
  mk.strip(0, z, MAP, z, -0.8, -0.6, y + 0.03, [0.95, 0.78, 0.2]); mk.strip(0, z, MAP, z, 0.6, 0.8, y + 0.03, [0.95, 0.78, 0.2]);
  const m1 = new THREE.Mesh(g.geo(), lam(RD.T.asphalt)); m1.receiveShadow = true; m1.castShadow = true;
  const m2 = new THREE.Mesh(st.geo(), lam(RD.T.concrete)); m2.castShadow = true; m2.receiveShadow = true;
  const m3 = new THREE.Mesh(mk.geo(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  grp.add(m1, m2, m3);
  if (RD._bridgeMarks) { RD._bridgeMarks = null; }
}

function buildBuildings(grp) {
  const B = C.buildings.filter((b) => b.draw);
  const units = C.roofUnits;
  const n = B.length + units.length;
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const aB = new Float32Array(n * 4), aW = new Float32Array(n * 3);
  geo.setAttribute('aB', new THREE.InstancedBufferAttribute(aB, 4));
  geo.setAttribute('aW', new THREE.InstancedBufferAttribute(aW, 3));
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.userData.frag = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + BLD_F_HEAD).replace('#include <color_fragment>', BLD_F_BODY);
  };
  compress(mat, BLD_V, BLD_BEGIN);
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.castShadow = true; mesh.receiveShadow = true;
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  compress(depth, '', '', false);
  mesh.customDepthMaterial = depth;
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  let k = 0;
  for (const b of B) {
    b.inst = k;
    m4.makeScale(b.x1 - b.x0, b.h, b.z1 - b.z0); m4.setPosition((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2);
    mesh.setMatrixAt(k, m4); col.setRGB(b.roof[0], b.roof[1], b.roof[2]); mesh.setColorAt(k, col);
    aB.set([b.style, b.seed, 0, 1], k * 4); aW.set(b.wall, k * 3);
    k++;
  }
  for (const u of units) {
    const b = C.buildings[u.b];
    u.inst = k;
    m4.makeScale(u.x1 - u.x0, u.h, u.z1 - u.z0); m4.setPosition((u.x0 + u.x1) / 2, u.y, (u.z0 + u.z1) / 2);
    mesh.setMatrixAt(k, m4); col.setRGB(0.78, 0.78, 0.76); mesh.setColorAt(k, col);
    aB.set([5, b.seed, 0, 1], k * 4); aW.set([0.7, 0.7, 0.68], k * 3);
    k++;
  }
  mesh.instanceMatrix.needsUpdate = true;
  grp.add(mesh);
  RD.bld = { mesh, aB, aW, m4 };
  // interior floors, visible when the X-ray cuts a building open
  const fl = new GB();
  const FLOOR = { hospital: [0.86, 0.88, 0.87], clinic: [0.84, 0.87, 0.86], office: [0.42, 0.47, 0.53], apartment: [0.6, 0.45, 0.3], house: [0.64, 0.48, 0.32], shop: [0.8, 0.78, 0.74], restaurant: [0.52, 0.34, 0.26], warehouse: [0.54, 0.54, 0.52], church: [0.66, 0.6, 0.52], hall: [0.62, 0.62, 0.6] };
  for (const b of B) {
    const t = FLOOR[useOf(b)] || [0.7, 0.68, 0.64];
    fl.rect(b.x0 + 0.05, b.z0 + 0.05, b.x1 - 0.05, b.z1 - 0.05, 0.04, t, 1 / 3);
  }
  const flm = new THREE.Mesh(fl.geo(), new THREE.MeshLambertMaterial({ vertexColors: true, map: RD.T.plaza }));
  flm.receiveShadow = true; grp.add(flm);
  // roof decals: helipads and hospital cross (compressed so they sit on roofs)
  const decal = (tex, b, size, ox = 0, oz = 0) => {
    const g = flatPlane();
    const m = compress(new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
    const me = new THREE.Mesh(g, m); me.scale.set(size, 1, size); me.position.set((b.x0 + b.x1) / 2 + ox, b.h + 0.05, (b.z0 + b.z1) / 2 + oz);
    grp.add(me); return me;
  };
  const S = C.special;
  decal(RD.T.cross, S.hospitalB, 18, -18, 0);
  decal(RD.T.helipad, S.hospitalB, 18, 18, 0);
  decal(RD.T.helipad, S.hqB, 22, 0, 0);
}

export function updateBuilding(b) {
  if (b.inst == null || !RD.bld) return;
  const { mesh, aB, m4 } = RD.bld;
  aB[b.inst * 4 + 2] = clamp(b.soot, 0, 1);
  aB[b.inst * 4 + 3] = C.lots[b.lot].power;
  m4.makeScale(b.x1 - b.x0, Math.max(0.5, b.h), b.z1 - b.z0); m4.setPosition((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2);
  mesh.setMatrixAt(b.inst, m4);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.geometry.attributes.aB.needsUpdate = true;
}
export function refreshPower() {
  if (!RD.bld) return;
  const { mesh, aB } = RD.bld;
  for (const b of C.buildings) if (b.inst != null) aB[b.inst * 4 + 3] = C.lots[b.lot].power;
  mesh.geometry.attributes.aB.needsUpdate = true;
}

function buildStadium(grp) {
  const lot = C.special.stadium; const { cx, cz, rx, rz } = lot.stad;
  const g = new GB();
  const segs = 64;
  const tiers = [[1.0, 0.62, 18, 3], [0.62, 0.5, 6, 0]]; // outer->inner ring, heights
  const cols = [[0.25, 0.42, 0.75], [0.85, 0.78, 0.35], [0.75, 0.3, 0.28], [0.3, 0.55, 0.8]];
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI * 2, a1 = ((s + 1) / segs) * Math.PI * 2;
    const P = (a, f, y) => [cx + Math.cos(a) * rx * f, y, cz + Math.sin(a) * rz * f];
    // outer wall
    const o0 = P(a0, 1, 0), o1 = P(a1, 1, 0), t0 = P(a0, 1, 22), t1 = P(a1, 1, 22);
    const nx = Math.cos((a0 + a1) / 2), nz = Math.sin((a0 + a1) / 2);
    g.quad([o0, o1, t1, t0], [nx, 0, nz], [0.82, 0.8, 0.76]);
    // seating bowl: slopes from top rim (22) down to inner (4)
    const bands = 5;
    for (let b = 0; b < bands; b++) {
      const f0 = 1 - (b / bands) * 0.36, f1 = 1 - ((b + 1) / bands) * 0.36;
      const y0 = 22 - (b / bands) * 18, y1 = 22 - ((b + 1) / bands) * 18;
      const c = cols[(b + (s % 8 < 4 ? 0 : 1)) % cols.length];
      g.quad([P(a0, f0, y0), P(a1, f0, y0), P(a1, f1, y1), P(a0, f1, y1)], [-nx * 0.5, 0.85, -nz * 0.5], c);
    }
    // field
    g.tri([cx, 0.06, cz], P(a0, 0.64, 0.06), P(a1, 0.64, 0.06), [0, 1, 0], [0.32, 0.6, 0.28]);
  }
  // rim cap
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI * 2, a1 = ((s + 1) / segs) * Math.PI * 2;
    g.quad([[cx + Math.cos(a0) * rx, 22, cz + Math.sin(a0) * rz], [cx + Math.cos(a1) * rx, 22, cz + Math.sin(a1) * rz], [cx + Math.cos(a1) * rx * 0.97, 22, cz + Math.sin(a1) * rz * 0.97], [cx + Math.cos(a0) * rx * 0.97, 22, cz + Math.sin(a0) * rz * 0.97]], [0, 1, 0], [0.9, 0.9, 0.88]);
  }
  // diamond
  const d = Math.min(rx, rz) * 0.32;
  g.quad([[cx, 0.08, cz + d * 0.9], [cx + d, 0.08, cz], [cx, 0.08, cz - d * 1.1], [cx - d, 0.08, cz]], [0, 1, 0], [0.7, 0.5, 0.35]);
  const m = new THREE.Mesh(g.geo(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  m.castShadow = true; m.receiveShadow = true;
  grp.add(m);
}

function buildProps(grp) {
  const { T } = RD;
  // trees
  const tg = new THREE.IcosahedronGeometry(1, 1);
  const tm = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const trees = new THREE.InstancedMesh(tg, tm, C.trees.length * 2);
  const m4 = new THREE.Matrix4(), col = new THREE.Color(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let k = 0;
  for (const t of C.trees) {
    const g = 0.42 + t.c * 0.18;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.c * 6);
    s.set(t.r, t.r * 0.75, t.r); p.set(t.x, 4 + t.r * 0.4, t.z); m4.compose(p, q, s);
    trees.setMatrixAt(k, m4); col.setRGB(0.22 + t.c * 0.1, g, 0.16); trees.setColorAt(k, col); k++;
    s.set(t.r * 0.6, t.r * 0.5, t.r * 0.6); p.set(t.x + t.r * 0.3, 4.6 + t.r * 0.6, t.z - t.r * 0.25); m4.compose(p, q, s);
    trees.setMatrixAt(k, m4); col.setRGB(0.3 + t.c * 0.1, g + 0.1, 0.2); trees.setColorAt(k, col); k++;
  }
  trees.castShadow = true; trees.receiveShadow = true;
  grp.add(trees);
  // lamps + signal poles (thin boxes)
  const pole = new THREE.BoxGeometry(1, 1, 1); pole.translate(0, 0.5, 0);
  const pm = new THREE.MeshLambertMaterial({ color: 0x55585c });
  const lampN = C.lamps.length;
  const lamps = new THREE.InstancedMesh(pole, pm, lampN * 2);
  k = 0;
  for (const l of C.lamps) {
    m4.makeScale(0.25, 7, 0.25); m4.setPosition(l.x, 0, l.z); lamps.setMatrixAt(k++, m4);
    m4.makeScale(1.6, 0.18, 0.4); m4.setPosition(l.x, 7, l.z); lamps.setMatrixAt(k++, m4);
  }
  lamps.castShadow = true; grp.add(lamps);
  // traffic signals: corner pole with a mast arm over the approach lanes, one head per lane
  const sig = [], mast = new GB(), arrows = new GB();
  const POLE = [0.42, 0.44, 0.46];
  for (const n of C.nodes) {
    if (n.exit) continue;
    for (const eid of n.edges) {
      const e = C.edges[eid]; if (!e.on) continue;
      const o = C.nodes[e.a === n.id ? e.b : e.a];
      const L = Math.hypot(n.x - o.x, n.z - o.z), dx = (n.x - o.x) / L, dz = (n.z - o.z) / L, rx = -dz, rz = dx;
      const box_ = edgeBox(n, e.axis), hw = e.hw;
      const sx = n.x - dx * (box_ + 5.6), sz = n.z - dz * (box_ + 5.6);
      // lane arrows painted before the stop line
      for (const lo of LANES) {
        const ax = sx - dx * 9 + rx * lo, az = sz - dz * 9 + rz * lo;
        arrows.strip(ax - dx * 3.2, az - dz * 3.2, ax, az, -0.12, 0.12, 0.046, [0.9, 0.9, 0.88]);
        arrows.tri([ax + rx * 0.55, 0.046, az + rz * 0.55], [ax - rx * 0.55, 0.046, az - rz * 0.55], [ax + dx * 1.1, 0.046, az + dz * 1.1], [0, 1, 0], [0.9, 0.9, 0.88]);
        arrows.tri([ax - rx * 0.55, 0.046, az - rz * 0.55], [ax + rx * 0.55, 0.046, az + rz * 0.55], [ax + dx * 1.1, 0.046, az + dz * 1.1], [0, 1, 0], [0.9, 0.9, 0.88]);
      }
      if (!n.sig) continue;
      const px = sx + rx * (hw + 1.3), pz = sz + rz * (hw + 1.3);
      mast.box(px - 0.18, 0, pz - 0.18, px + 0.18, 6.2, pz + 0.18, POLE);
      // arm from pole toward the centre line
      const ex = sx + rx * 0.6, ez = sz + rz * 0.6;
      const mx0 = Math.min(px, ex) - 0.1, mx1 = Math.max(px, ex) + 0.1, mz0 = Math.min(pz, ez) - 0.1, mz1 = Math.max(pz, ez) + 0.1;
      mast.box(mx0, 6.0, mz0, mx1, 6.2, mz1, POLE);
      for (const lo of LANES) sig.push({ n: n.id, axis: e.axis, x: sx + rx * lo, z: sz + rz * lo });
    }
  }
  const mm = new THREE.Mesh(mast.geo(), new THREE.MeshLambertMaterial({ vertexColors: true })); mm.castShadow = true; grp.add(mm);
  grp.add(new THREE.Mesh(arrows.geo(), new THREE.MeshLambertMaterial({ vertexColors: true })));
  const sh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.5, 0.55), new THREE.MeshBasicMaterial({ color: 0xffffff }), sig.length);
  sig.forEach((g, i) => { m4.makeTranslation(g.x, 5.75, g.z); sh.setMatrixAt(i, m4); sh.setColorAt(i, col.setRGB(0.2, 0.9, 0.3)); });
  grp.add(sh);
  RD.sig = { mesh: sh, list: sig };
  // parked cars (static) built as part of vehicle meshes is overkill; simple boxes here
  const pc = C.parked.length;
  const pb = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), pc * 2);
  k = 0;
  const pal = [[0.85, 0.85, 0.85], [0.15, 0.15, 0.16], [0.55, 0.56, 0.58], [0.7, 0.12, 0.12], [0.18, 0.3, 0.55], [0.9, 0.9, 0.92], [0.35, 0.35, 0.33]];
  for (const c of C.parked) {
    const cc = pal[(Math.random() * pal.length) | 0];
    m4.makeScale(1.9, 0.8, 4.4); m4.setPosition(c.x, 0.72, c.z); pb.setMatrixAt(k, m4); pb.setColorAt(k++, col.setRGB(cc[0], cc[1], cc[2]));
    m4.makeScale(1.7, 0.55, 2.3); m4.setPosition(c.x, 1.35, c.z + (c.yaw ? 0.2 : -0.2)); pb.setMatrixAt(k, m4); pb.setColorAt(k++, col.setRGB(cc[0] * 0.5 + 0.05, cc[1] * 0.5 + 0.06, cc[2] * 0.5 + 0.08));
  }
  pb.castShadow = true; pb.receiveShadow = true; grp.add(pb);
  // gas station canopies + pumps
  const gp = new GB();
  for (const s of C.pumps) {
    gp.box(s.x0 + 2, 5.2, s.z0 + 6, s.x0 + 24, 5.8, s.z1 - 6, [0.92, 0.92, 0.9]);
    gp.box(s.x0 + 2, 5.2, s.z0 + 6, s.x0 + 24, 5.5, s.z0 + 6.6, [0.85, 0.15, 0.12]);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) gp.box(s.x0 + 7 + a * 10, 0, s.z0 + 10 + b * 7, s.x0 + 8.4 + a * 10, 1.6, s.z0 + 11 + b * 7, [0.8, 0.2, 0.15]);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) gp.box(s.x0 + 6 + a * 12, 0, s.z0 + 10 + b * 12, s.x0 + 6.5 + a * 12, 5.2, s.z0 + 10.5 + b * 12, [0.8, 0.8, 0.8]);
  }
  const gm = new THREE.Mesh(gp.geo(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  gm.castShadow = true; gm.receiveShadow = true; grp.add(gm);
  RD.gasMesh = gm;
}

// ---------------- dynamic meshes ----------------
export function buildDynamic(maxA, maxV) {
  const { scene, T } = RD;
  if (RD.dynGroup) scene.remove(RD.dynGroup);
  const grp = new THREE.Group(); RD.dynGroup = grp; scene.add(grp);
  const mk = (geo, cap, mat) => {
    const m = new THREE.InstancedMesh(geo, mat || new THREE.MeshLambertMaterial({ vertexColors: true }), cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.cap = cap;
    grp.add(m); return m;
  };
  buildPeople(grp);
  // vehicles: per-type paint + detail meshes
  RD.vm = {};
  for (const [k, M] of Object.entries(VMODELS)) RD.vm[k] = { paint: mk(M.P, M.cap), detail: mk(M.D, M.cap), cap: M.cap };
  RD.rotor = mk(rotorGeo(), 12);
  RD.turret = mk(turretGeo(), 40);
  RD.doors = mk(doorGeo(), 600);
  RD.barm = {}; for (const t of ['saw', 'fence', 'jersey', 'wall']) RD.barm[t] = mk(barrierGeo(t), t === 'wall' ? 1400 : 700);
  RD.bdoor = mk(unitBox(), 4000);
  const vl = mk(new THREE.BoxGeometry(1, 1, 1), maxV, new THREE.MeshBasicMaterial({ color: 0xffffff })); vl.castShadow = false;
  // health bars
  const barG = flatPlane();
  const bars = new THREE.InstancedMesh(barG, new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }), 800);
  bars.renderOrder = 20; bars.frustumCulled = false; bars.count = 0; bars.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(800 * 3), 3); grp.add(bars);
  // dots
  const dg = new THREE.BufferGeometry();
  const dpos = new Float32Array((maxA + maxV) * 3), dcol = new Float32Array((maxA + maxV) * 3);
  dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3)); dg.setAttribute('color', new THREE.BufferAttribute(dcol, 3));
  const dots = new THREE.Points(dg, new THREE.PointsMaterial({ size: 4, sizeAttenuation: false, vertexColors: true, depthTest: false }));
  dots.renderOrder = 15; dots.frustumCulled = false; grp.add(dots);
  // particles, decals, glows, tracers, debris
  const fire = new PSys(2500, T.soft, true, 9), smoke = new PSys(2500, T.puff, false, 8), dust = new PSys(1200, T.puff, false, 7);
  const blood = new Decals(3500, T.splat, 2), scorch = new Decals(1400, T.scorch, 1);
  const glow = new Glow(3000, T.soft), cones = new Glow(800, T.cone);
  grp.add(fire.mesh, smoke.mesh, dust.mesh, blood.mesh, scorch.mesh, glow.mesh, cones.mesh);
  const tg = new THREE.BufferGeometry();
  const tpos = new Float32Array(400 * 6), tcol = new Float32Array(400 * 6);
  tg.setAttribute('position', new THREE.BufferAttribute(tpos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  const tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  tracers.frustumCulled = false; tracers.renderOrder = 10; grp.add(tracers);
  const deb = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), 1500);
  deb.castShadow = true; deb.frustumCulled = false; deb.count = 0; deb.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(1500 * 3), 3); grp.add(deb);
  Object.assign(RD, { vl, bars, dots, fire, smoke, dust, blood, scorch, glow, cones, tracers, tr: [], deb, debris: [], maxA, maxV });
}

// ---------- effect helpers (called by sim) ----------
export function fx_blood(x, z, amount = 1) {
  RD.blood.add(x + R(-0.4, 0.4), z + R(-0.4, 0.4), R(0.6, 1.4) * amount, R(0.35, 0.5), 0.02, 0.02);
}
export function fx_bloodPool(x, z) { RD.blood.add(x, z, R(1.6, 2.6), 0.3, 0.015, 0.015, 0.055); }
export function fx_spurt(x, z) {
  for (let k = 0; k < 4; k++) RD.smoke.spawn(x, 1.2, z, R(-2, 2), R(0, 2), R(-2, 2), R(0.25, 0.5), 0.3, 0.8, 0.5, 0.02, 0.02, 0.9, 2, 6, 1);
}
export function fx_tracer(x0, z0, x1, z1, r = 1, g = 0.85, b = 0.5) {
  RD.tr.push({ x0, z0, x1, z1, t: 0, r, g, b });
  if (RD.tr.length > 400) RD.tr.shift();
  RD.fire.spawn(x0, 1.85, z0, 0, 0, 0, 0.07, 1.0, 1.7, 1, 0.85, 0.45, 1, 0, 0, 1);
  RD.smoke.spawn(x0, 1.9, z0, R(-0.3, 0.3), 0.6, R(-0.3, 0.3), 0.7, 0.3, 1.2, 0.6, 0.6, 0.6, 0.35, 0.5, 0, 1);
}
export function fx_explosion(x, z, power) {
  const p = power;
  for (let k = 0; k < 40 + p * 3; k++) {
    const a = Math.random() * 6.28, s = Math.random() * p * 0.9;
    RD.fire.spawn(x + R(-1, 1), R(1, 4), z + R(-1, 1), Math.cos(a) * s, R(2, p * 0.6), Math.sin(a) * s, R(0.4, 1.2), p * 0.35, p * 0.9, 1, R(0.45, 0.75), 0.15, 1, 2.5, 0, 1);
  }
  for (let k = 0; k < 25 + p * 2; k++) {
    const a = Math.random() * 6.28, s = Math.random() * p * 0.5;
    RD.smoke.spawn(x, R(2, 6), z, Math.cos(a) * s, R(3, 8), Math.sin(a) * s, R(3, 7), p * 0.4, p * 1.6, 0.14, 0.13, 0.12, 0.8, 0.6, -0.2, 3);
  }
  for (let k = 0; k < 18 + p; k++) {
    const a = Math.random() * 6.28, s = R(4, p * 1.4);
    RD.debris.push({ x, y: 2, z, vx: Math.cos(a) * s, vy: R(4, 16), vz: Math.sin(a) * s, sx: R(0.3, 1.4), sy: R(0.2, 0.6), sz: R(0.3, 1.2), rot: Math.random() * 6, c: Math.random() < 0.5 ? 0.25 : 0.6, rest: false });
  }
  if (RD.debris.length > 1500) RD.debris.splice(0, RD.debris.length - 1500);
  RD.scorch.add(x, z, p * 1.1, 0.05, 0.045, 0.04, 0.05);
  const fl = RD.flash.reduce((a, b) => (a.t < b.t ? a : b));
  fl.L.position.set(x, 8, z); fl.t = 1; fl.i = p * 60; fl.L.distance = p * 8;
}
export function fx_fire(x, y, z, s = 1) {
  RD.fire.spawn(x + R(-1, 1) * s, y + R(0, 1), z + R(-1, 1) * s, R(-0.5, 0.5), R(2, 4), R(-0.5, 0.5), R(0.5, 1.1), 1.5 * s, 3 * s, 1, R(0.35, 0.6), 0.1, 0.9, 0.5, 0, 2);
}
export function fx_smoke(x, y, z, s = 1, dark = 0.12) {
  RD.smoke.spawn(x + R(-1, 1), y, z + R(-1, 1), R(-0.6, 0.6) + 1.2, R(2, 4), R(-0.6, 0.6) + 0.6, R(4, 8), 2 * s, 8 * s, dark, dark * 0.95, dark * 0.9, 0.55, 0.3, -0.05, 3);
}
export function fx_dust(x, z, s = 1) {
  RD.dust.spawn(x + R(-2, 2), R(0.5, 2), z + R(-2, 2), R(-2, 2), R(0.5, 2), R(-2, 2), R(2, 4), 2 * s, 7 * s, 0.6, 0.58, 0.55, 0.5, 0.5, 0, 3);
}
export function fx_glass(x, z) {
  for (let k = 0; k < 10; k++) RD.debris.push({ x, y: R(0.5, 2.5), z, vx: R(-5, 5), vy: R(1, 5), vz: R(-5, 5), sx: 0.2, sy: 0.05, sz: 0.2, rot: 0, c: 0.85, rest: false });
}

// ---------- per frame camera + light ----------
export function setCamera(tx, tz, h, w, hgt) {
  const { camera, renderer } = RD;
  camera.aspect = w / hgt; camera.updateProjectionMatrix();
  camera.position.set(tx, h, tz + (globalThis.__tilt || 0.001)); // __tilt: debug side view
  camera.lookAt(tx, 0, tz);
}

export function updateLighting(tx, tz, viewHalf) {
  const { sun, hemi, scene } = RD;
  // clock -> sun
  const hrs = W.clock / 3600;
  let day;
  if (CFG.tod === 'midday') day = 1; else if (CFG.tod === 'night') day = 0;
  else day = clamp(Math.min((hrs - 6.3) / 1.2, (17.6 - hrs) / 1.2), 0, 1);
  W.night = 1 - day; W.sun = day;
  const dusk = clamp(1 - Math.abs(day - 0.5) * 2, 0, 1) * (CFG.tod === 'dynamic' ? 1 : 0);
  const az = ((hrs - 6) / 12) * Math.PI; // east -> west
  const el = 0.55 + 0.35 * Math.sin(az);
  const dir = new THREE.Vector3(Math.cos(az) * 0.8, el * 1.2 + 0.2, -0.45).normalize();
  const span = clamp(viewHalf * 1.15, 120, 1100);
  sun.position.set(tx + dir.x * 900, dir.y * 900, tz + dir.z * 900);
  sun.target.position.set(tx, 0, tz);
  const sc = sun.shadow.camera;
  sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 10; sc.far = 2400; sc.updateProjectionMatrix();
  // how dark night really gets: 'real' is moonlight only - you see what the lamps, headlights and flashlights show you
  const dk = CFG.darkness === 'bright' ? 0 : CFG.darkness === 'dim' ? 0.5 : 1;
  const nk = W.night * dk;
  sun.intensity = (0.62 + 1.25 * day) * (1 - 0.8 * nk);
  sun.color.setRGB(1, 0.97 - dusk * 0.25, 0.92 - dusk * 0.45);
  hemi.intensity = (1.3 - 0.15 * day) * (1 - 0.68 * nk);
  hemi.color.setRGB(0.82 + 0.1 * day, 0.86 + 0.06 * day, 0.95);
  hemi.groundColor.setRGB(0.35 + 0.15 * day, 0.33 + 0.13 * day, 0.35 + 0.08 * day);
  if (W.night > 0.5) { hemi.color.setRGB(0.6, 0.66, 0.82); hemi.groundColor.setRGB(0.36, 0.36, 0.42); sun.color.setRGB(0.66, 0.74, 0.95); }
  scene.background.setRGB((0.06 + 0.05 * day) * (1 - 0.6 * nk), (0.065 + 0.05 * day) * (1 - 0.6 * nk), (0.08 + 0.05 * day) * (1 - 0.5 * nk));
  U.uNight.value = clamp(W.night * 1.4 - 0.1, 0, 1);
  sun.castShadow = viewHalf < (W.quality === 0 ? 450 : 900);
}

export function updateFlashes(dt) {
  for (const f of RD.flash) { if (f.t > 0) { f.t -= dt * 1.8; f.L.intensity = Math.max(0, f.t) * f.i; } else f.L.intensity = 0; }
  // tracers
  const pos = RD.tracers.geometry.attributes.position.array, col = RD.tracers.geometry.attributes.color.array;
  let w = 0;
  for (const t of RD.tr) {
    t.t += dt; if (t.t > 0.09) continue;
    const a = 1 - t.t / 0.09;
    const o = w * 6;
    pos[o] = t.x0; pos[o + 1] = 1.85; pos[o + 2] = t.z0; pos[o + 3] = t.x1; pos[o + 4] = 1.4; pos[o + 5] = t.z1;
    col[o] = t.r * a; col[o + 1] = t.g * a; col[o + 2] = t.b * a; col[o + 3] = t.r * a * 0.3; col[o + 4] = t.g * a * 0.3; col[o + 5] = t.b * a * 0.3;
    RD.tr[w++] = t;
  }
  RD.tr.length = w;
  RD.tracers.geometry.setDrawRange(0, w * 2);
  RD.tracers.geometry.attributes.position.needsUpdate = true; RD.tracers.geometry.attributes.color.needsUpdate = true;
  // debris
  const D = RD.debris, m = RD.deb.instanceMatrix.array, dc = RD.deb.instanceColor.array;
  for (let k = 0; k < D.length; k++) {
    const d = D[k];
    if (!d.rest) {
      d.vy -= 25 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rot += dt * 4;
      if (d.y <= d.sy / 2) { d.y = d.sy / 2; d.vy *= -0.3; d.vx *= 0.6; d.vz *= 0.6; if (Math.abs(d.vy) < 1) d.rest = true; }
    }
    const c = Math.cos(d.rot), s = Math.sin(d.rot), o = k * 16;
    m[o] = c * d.sx; m[o + 1] = 0; m[o + 2] = -s * d.sx; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = d.sy; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = s * d.sz; m[o + 9] = 0; m[o + 10] = c * d.sz; m[o + 11] = 0; m[o + 12] = d.x; m[o + 13] = d.y; m[o + 14] = d.z; m[o + 15] = 1;
    dc[k * 3] = d.c; dc[k * 3 + 1] = d.c * 0.98; dc[k * 3 + 2] = d.c * 0.95 + (d.c > 0.8 ? 0.05 : 0);
  }
  RD.deb.count = D.length; RD.deb.instanceMatrix.needsUpdate = true; RD.deb.instanceColor.needsUpdate = true;
  RD.fire.update(dt); RD.smoke.update(dt); RD.dust.update(dt);
}
