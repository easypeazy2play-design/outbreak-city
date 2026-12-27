// Three.js renderer: angled camera, procedural city meshes,
// instanced people/vehicles, particles, decals, night lighting, dot view.
import { useOf } from './interiors.js';
import * as THREE from 'three';
import { C, MAP, RP, N, hwV, hwH, FWY, FWY_Z, FWY_Y, FWY_HW, RIVER, BRIDGES, SIDEWALK, edgeBox, LANES } from './city.js';
import { W, CFG } from './state.js';
import { clamp, R, rnd } from './util.js';
import { GB } from './gb.js';
import { VMODELS, BURNT, burntGeo, bigRotorGeo, rotorGeo, doorGeo, barrierGeo, unitBox, turretGeo } from './models.js';
import { buildPeople } from './people.js';
import { buildScenery, updateScenery, updateSigns, sceneryDirty, COMP_GLSL } from './scenery.js';
import { initPost, renderPost } from './post.js';
import { meshGeo } from './meshes.js';
import { decayTex, DECAY_GLSL, D as DECAY, cellAt } from './decay.js';
export { GB, updateScenery, updateSigns, renderPost };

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
  const blot = (g, s, n, r0, r1, col) => { for (let i = 0; i < n; i++) { const x = Math.random() * s, y = Math.random() * s, r = r0 + Math.random() * (r1 - r0); g.fillStyle = col(); for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) { if (x + dx + r < 0 || x + dx - r > s || y + dy + r < 0 || y + dy - r > s) continue; g.beginPath(); g.ellipse(x + dx, y + dy, r, r * (0.5 + (i % 5) * 0.12), i, 0, 7); g.fill(); } } };
  T.asphalt = canvasTex(512, (g, s) => {
    noiseFill(g, s, '#504f52', 0.10, 26000, 2);
    blot(g, s, 26, 20, 70, () => `rgba(30,26,34,${0.03 + Math.random() * 0.05})`); blot(g, s, 14, 14, 50, () => 'rgba(190,176,160,0.05)');
    g.strokeStyle = 'rgba(28,25,30,0.45)'; g.lineWidth = 1.3; // tar-filled cracks
    for (let k = 0; k < 7; k++) { let x = Math.random() * s, y = Math.random() * s, a = Math.random() * 6; g.beginPath(); g.moveTo(x, y); for (let q = 0; q < 12; q++) { a += (Math.random() - 0.5) * 1.1; x += Math.cos(a) * 13; y += Math.sin(a) * 13; g.lineTo(x, y); } g.stroke(); }
  });
  T.sidewalk = canvasTex(512, (g, s) => {
    noiseFill(g, s, '#aaa398', 0.07, 16000, 2);
    for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) { const v = (Math.random() - 0.5) * 0.11; g.fillStyle = v > 0 ? `rgba(255,244,220,${v})` : `rgba(60,44,40,${-v})`; g.fillRect(x * s / 4, y * s / 4, s / 4, s / 4); }
    blot(g, s, 26, 2, 5, () => 'rgba(70,58,52,0.25)');
    g.strokeStyle = 'rgba(84,68,58,0.5)'; g.lineWidth = 3;
    for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * s / 4, 0); g.lineTo(k * s / 4, s); g.stroke(); g.beginPath(); g.moveTo(0, k * s / 4); g.lineTo(s, k * s / 4); g.stroke(); }
  });
  T.plaza = canvasTex(512, (g, s) => { // herringbone-ish pavers in three warm tones
    const c = ['#a99f90', '#9f9586', '#b1a899', '#978d7f']; const n = 16, w = s / n;
    for (let x = 0; x < n; x += 2) for (let y = 0; y < n; y++) { g.fillStyle = c[(Math.random() * 4) | 0]; g.fillRect(((x + (y % 2)) % n) * w, y * w, w * 2, w); if ((x + (y % 2)) % n === n - 1) g.fillRect(-w, y * w, w * 2, w); }
    g.strokeStyle = 'rgba(92,70,54,0.35)'; g.lineWidth = 1.6;
    for (let y = 0; y <= n; y++) { g.beginPath(); g.moveTo(0, y * w); g.lineTo(s, y * w); g.stroke(); for (let x = 0; x <= n; x += 2) { const q = (x + (y % 2)) * w; g.beginPath(); g.moveTo(q, y * w); g.lineTo(q, y * w + w); g.stroke(); } }
    for (let i = 0; i < 9000; i++) { const v = (Math.random() - 0.5) * 0.1; g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; g.fillRect(Math.random() * s, Math.random() * s, 2, 2); }
  });
  T.grass = canvasTex(512, (g, s) => {
    g.fillStyle = '#777f52'; g.fillRect(0, 0, s, s);
    blot(g, s, 60, 20, 80, () => (Math.random() < 0.5 ? 'rgba(156,152,92,0.18)' : 'rgba(70,88,56,0.2)'));
    for (let i = 0; i < 9000; i++) { const x = Math.random() * s, y = Math.random() * s, h = 3 + Math.random() * 7, q = Math.random(); g.strokeStyle = q < 0.5 ? 'rgba(76,92,54,0.5)' : q < 0.9 ? 'rgba(160,160,108,0.4)' : 'rgba(112,124,70,0.55)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 4, y - h); g.stroke(); }
    for (let i = 0; i < 14; i++) { g.fillStyle = ['#d8d0ac', '#c9b05c', '#cfc7b4'][i % 3]; g.beginPath(); g.arc(Math.random() * s, Math.random() * s, 1.6, 0, 7); g.fill(); }
  });
  T.dirt = canvasTex(256, (g, s) => { noiseFill(g, s, '#857660', 0.16, 12000, 3); blot(g, s, 14, 10, 40, () => 'rgba(112,128,62,0.14)'); });
  T.concrete = canvasTex(256, (g, s) => { noiseFill(g, s, '#a29b8f', 0.10, 9000, 2); g.strokeStyle = 'rgba(70,56,48,0.3)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke(); });
  T.water = canvasTex(256, (g, s) => { noiseFill(g, s, '#4a6c6e', 0.10, 3000, 4); blot(g, s, 30, 8, 26, () => 'rgba(190,230,225,0.10)'); });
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
// ---------------- height shader: true heights near the ground, squashed further up, so towers never hide the streets ----------------
export const U = { uCap: { value: 60 }, uK: { value: 0 }, uS: { value: 60 }, uNight: { value: 0 }, uTime: { value: 0 }, uDec: { value: decayTex }, uDecS: { value: 1 / MAP } };
// one box per building. aC = how far it has been opened up (0 closed, 1 gone); fl = [inset, drop] of the parapet
function bldGeo() {
  const P = [], N = [], F = [], I = [];
  const quad = (pts, n, fl) => {
    const b = P.length / 3, q = pts.map((p, k) => [p[0] - Math.sign(p[0]) * fl[k][0] * 0.1, p[1] - fl[k][1] * 0.1, p[2] - Math.sign(p[2]) * fl[k][0] * 0.1]); // where the shader will move them, for the winding
    for (let k = 0; k < 4; k++) { P.push(...pts[k]); N.push(...n); F.push(...fl[k]); }
    const u = [0, 1, 2].map((a) => q[1][a] - q[0][a]), v = [0, 1, 2].map((a) => q[2][a] - q[0][a]);
    const o = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
    if (o >= 0) I.push(b, b + 1, b + 2, b, b + 2, b + 3); else I.push(b, b + 2, b + 1, b, b + 3, b + 2);
  };
  const h = 0.5, C4 = [[-h, -h], [h, -h], [h, h], [-h, h]], NN = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
  for (let k = 0; k < 4; k++) {
    const a = C4[k], b = C4[(k + 1) % 4], n = NN[k], o = [0, 0], i = [1, 0], d = [1, 1];
    quad([[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], 1, b[1]], [a[0], 1, a[1]]], n, [o, o, o, o]);            // outer wall
    quad([[a[0], 1, a[1]], [b[0], 1, b[1]], [b[0], 1, b[1]], [a[0], 1, a[1]]], [0, 1, 0], [o, o, i, i]);        // top of the parapet
    quad([[a[0], 1, a[1]], [b[0], 1, b[1]], [b[0], 1, b[1]], [a[0], 1, a[1]]], n.map((q) => -q), [i, i, d, d]); // its inner side
  }
  quad([[-h, 1, -h], [h, 1, -h], [h, 1, h], [-h, 1, h]], [0, 1, 0], [[1, 1], [1, 1], [1, 1], [1, 1]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('fl', new THREE.Float32BufferAttribute(F, 2)); g.setIndex(I);
  return g;
}
const BLD_V = `
${COMP_GLSL}
attribute vec4 aB; attribute vec3 aW; attribute float aC; attribute vec2 fl;
flat varying vec4 vB; flat varying vec3 vW; varying vec3 vLoc; flat varying vec3 vSz; flat varying vec3 vN0; varying vec3 vWp; flat varying float vTop;
`;
const BLD_BEGIN = `
vB = aB; vW = aW; vN0 = normal;
vSz = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
`;
const BLD_PROJ = `
vec4 wpC = instanceMatrix * vec4(transformed, 1.0);
bool par = aB.x < 3.5 || aB.x > 4.5;
float inset = par ? 0.32 : 0.0, drop = par ? 0.62 : 0.0;
wpC.xz -= sign(position.xz) * fl.x * inset;
float full = cmpY(vSz.y);
wpC.y = cmpY(wpC.y) - fl.y * min(drop, full * 0.3);
wpC.y *= 1.0 - aC;
if (aC > 0.985) wpC.y = -40.0;
vTop = full; vWp = wpC.xyz; vLoc = (position + vec3(0.5, 0.0, 0.5)) * vSz; vLoc.y = wpC.y;
vec4 mvPosition = viewMatrix * wpC;
gl_Position = projectionMatrix * mvPosition;
`;
// the ground gets dirty, the lawns die, and blood and soot soak in (see decay.js). kind 1 = lawn
function groundMat(mat, kind) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGw = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGw;\n' + DECAY_GLSL).replace('#include <color_fragment>', `#include <color_fragment>
      { float dl = decayLv(vGw.xz) + (dn(vGw.xz * 0.05) - 0.5) * 0.5; vec3 c = diffuseColor.rgb; float n = dn(vGw.xz * 0.22), l = dot(c, vec3(0.3, 0.59, 0.11));
        ${kind ? 'c = mix(c, mix(vec3(0.50, 0.42, 0.26), vec3(0.34, 0.27, 0.19), n) * (0.55 + l), smoothstep(0.5, 1.9, dl + n * 0.5 - 0.25) * 0.88);' : 'c = mix(c, mix(vec3(l), vec3(0.36, 0.31, 0.26), 0.45) * 0.88, smoothstep(0.4, 2.2, dl) * (0.35 + 0.5 * smoothstep(0.35, 0.75, n))); c *= 1.0 - 0.24 * smoothstep(1.0, 2.6, dl);'}
        diffuseColor.rgb = litter(stains(c, vGw.xz, clamp((dl - 1.0) / 1.9, 0.0, 1.0)), vGw.xz, ${kind ? 'min(dl, 0.8 + (dl - 0.8) * 0.3)' : 'dl'}); }`);
  };
  return mat;
}
function bldShader(mat, frag) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + BLD_V).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + BLD_BEGIN).replace('#include <project_vertex>', BLD_PROJ).replace('#include <worldpos_vertex>', 'vec4 worldPosition = wpC;');
    if (frag) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + BLD_F_HEAD + DECAY_GLSL).replace('#include <color_fragment>', BLD_F_BODY);
  };
  return mat;
}
const BLD_F_HEAD = `
flat varying vec4 vB; flat varying vec3 vW; varying vec3 vLoc; flat varying vec3 vSz; flat varying vec3 vN0; varying vec3 vWp; flat varying float vTop;
uniform float uNight;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);
  float a=hash12(i), b=hash12(i+vec2(1,0)), c=hash12(i+vec2(0,1)), d=hash12(i+vec2(1,1));
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
// 1 inside [a,b], with soft edges w wide
float band(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
// what is left of one window: h its own luck, dl how far gone the street is, q where in the pane (-1..1)
vec3 ruin(vec3 gl, float h, float dl, vec2 q, float k, inout float lit){
  float go = clamp(dl * 0.36 - 0.36, 0.0, 0.92), s = fract(h * 7.31 + 0.13), t = fract(h * 13.7);
  lit *= 1.0 - smoothstep(1.4 + t * 0.6, 1.9 + t * 0.6, dl);
  gl *= 1.0 - 0.45 * smoothstep(0.9, 2.2, dl);                                                     // filthy glass
  if (s > go) return gl;
  lit = 0.0;
  if (t < 0.3) { float y = q.y * 2.3 + q.x * (t - 0.15) * 1.6; return mix(mix(vec3(0.07), vec3(0.47, 0.37, 0.26) * (0.72 + 0.5 * fract(floor(y) * 0.37 + h * 5.0)), step(0.16, fract(y))), vec3(0.36, 0.29, 0.21), k); }
  float a = atan(q.y, q.x), r = max(abs(q.x), abs(q.y)), teeth = 0.62 + 0.36 * abs(fract(a * 1.75 + h * 9.0) * 2.0 - 1.0) * fract(h * 31.0 + floor(a * 1.75 + h * 9.0) * 0.37);
  return mix(mix(vec3(0.03, 0.03, 0.035), gl * 1.5 + 0.05, step(teeth, r)), vec3(0.05), k);
}
// smoke and fire came out of this one: black up the wall above it. fc = across (-1..1), up = metres above the window
float scorch(float h, float dl, float fc, float up){ float s = fract(h * 7.31 + 0.13), on = step(s, clamp(dl * 0.30 - 0.42, 0.0, 0.8)) * step(0.62, fract(h * 13.7)); return on * (1.0 - smoothstep(0.55, 1.25, abs(fc) + up * 0.12)) * (1.0 - smoothstep(0.2, 1.7, up)) * step(0.0, up); }
vec3 bricks(vec3 wc, vec2 q, float sd, float fw){
  float row = floor(q.y / 0.26), x = q.x / 0.62 + 0.5 * mod(row, 2.0);
  float n = hash12(vec2(floor(x), row) + sd);
  float mortar = max(1.0 - smoothstep(0.0, 0.10, fract(x)), 1.0 - smoothstep(0.0, 0.18, fract(q.y / 0.26)));
  float keep = clamp(1.25 - fw * 5.0, 0.0, 1.0);
  return mix(wc * (0.94 + 0.10 * vnoise(q * 0.6 + sd)), mix(wc * (0.80 + 0.36 * n), wc * 0.45 + vec3(0.36, 0.34, 0.31), mortar * 0.55), keep);
}
`;
const BLD_F_BODY = `
#include <color_fragment>
{
  vec3 roofC = diffuseColor.rgb;
  float st = vB.x; float sd = vB.y * 97.0; float soot = vB.z; float pw = vB.w;
  vec3 c = roofC; float lit = 0.0;
  float fw = max(fwidth(vLoc.x) + fwidth(vLoc.z), fwidth(vLoc.y));
  float dlv = decayLv(vWp.xz), dfar = smoothstep(0.10, 0.5, fw);
  if (vN0.y > 0.5) {
    vec2 p = vLoc.xz;
    float n = vnoise(p * 0.22 + sd) * 0.6 + vnoise(p * 1.6 + sd) * 0.4;
    float edge = min(min(p.x, vSz.x - p.x), min(p.y, vSz.z - p.y));
    if (st > 3.5 && st < 4.5) c = roofC * 0.9;
    else if (edge < 0.33) c = mix(vW, vec3(0.80, 0.77, 0.71), 0.62) * 1.02;           // coping stone
    else {
      c = roofC * (0.82 + 0.30 * n);
      c *= 0.80 + 0.20 * smoothstep(0.33, 1.6, edge);                                 // shade under the parapet
      if (st > 2.5 && st < 3.5) c *= 0.88 + 0.12 * smoothstep(0.02, 0.12 + fw, abs(fract(p.x * 0.8) - 0.5));
      else { // felt strips, patches and old puddle rings
        c *= 0.95 + 0.05 * smoothstep(0.0, 0.03 + fw * 0.4, abs(fract(p.x * 0.36) - 0.5));
        float pt = hash12(floor(p * 0.17) + sd); if (pt > 0.86) c *= 0.88; else if (pt < 0.08) c *= 1.09;
        float pd = vnoise(p * 0.13 + sd * 3.0); c *= 1.0 - 0.10 * band(pd, 0.66, 0.70, 0.02);
      }
    }
  } else if (vN0.y < -0.5) {
    c = vec3(0.1);
  } else {
    float u = abs(vN0.x) > 0.5 ? vLoc.z : vLoc.x, L = abs(vN0.x) > 0.5 ? vSz.z : vSz.x;
    float v = vLoc.y, top = vTop;
    vec3 wc = vW;
    float w = clamp(fw, 0.012, 0.4);
    float fh = 3.15, g0 = 3.35;                    // storey height, height of the ground floor
    float vv = v - g0, fl = floor(vv / fh), fv = fract(vv / fh) * fh;
    bool upper = v > g0 && (fl + 1.0) * fh + g0 < top + 0.55;
    if (st < 0.5) { // curtain wall: ribbons of glass between pale fins
      float bay = 1.9, fu = fract(u / bay) * bay;
      float fin = 1.0 - band(fu, 0.12, bay - 0.02, w), slab = 1.0 - band(fv, 0.34, fh, w);
      float pane = hash12(floor(vec2(u / bay, fl)) + sd);
      vec3 gl = mix(wc * 0.62, wc * 1.25 + vec3(0.05, 0.08, 0.10), clamp(v / max(top, 1.0), 0.0, 1.0)) * (0.80 + 0.34 * pane);
      gl += 0.10 * smoothstep(0.45, 0.5, fract((u * 0.7 + v) * 0.09 + sd));           // reflected sky
      lit = step(0.62, pane) * (1.0 - max(fin, slab)); gl = ruin(gl, pane, dlv, vec2(fu / bay * 2.0 - 1.0, (fv - 0.34) / (fh - 0.34) * 2.0 - 1.0), dfar, lit);
      c = mix(gl, vec3(0.80, 0.79, 0.75), max(fin * 0.8, slab));
      if (v < g0) { c = mix(vec3(0.15, 0.19, 0.22) + 0.05 * pane, vec3(0.78, 0.76, 0.71), max(1.0 - band(fract(u / 3.8) * 3.8, 0.26, 3.78, w), step(2.85, v))); lit = 0.5 * band(v, 0.3, 2.8, 0.05); }
    } else if (st < 1.5) { // concrete frame with strip windows
      c = wc * (0.93 + 0.10 * vnoise(vec2(u, v) * 0.5 + sd));
      c *= 1.0 - 0.10 * smoothstep(0.55, 0.8, vnoise(vec2(u * 1.3, v * 0.12) + sd)); // rain streaks
      if (upper) {
        float bay = 3.0, fu = fract(u / bay) * bay, h = hash12(vec2(floor(u / bay), fl) + sd);
        float win = band(fu, 0.35, bay - 0.05, w) * band(fv, 0.95, 2.45, w);
        vec3 gl = vec3(0.17, 0.21, 0.26) + 0.10 * h + 0.10 * smoothstep(0.9, 2.5, fv);
        gl = mix(gl, vec3(0.74, 0.70, 0.60), step(0.72, h) * step(1.35 + h * 0.6, fv));  // blinds
        gl *= 1.0 - 0.5 * (1.0 - smoothstep(0.03, 0.05 + w, abs(fu - bay * 0.55)));
        lit = win * step(0.60, h); gl = ruin(gl, h, dlv, vec2((fu - bay * 0.55) / (bay * 0.45), (fv - 1.7) / 0.75), dfar, lit);
        c = mix(c, vec3(0.06, 0.055, 0.05), 0.9 * max(scorch(h, dlv, (fu - bay * 0.55) / (bay * 0.4), fv - 2.4), 0.0)); c = mix(c, gl, win);
        c = mix(c, wc * 1.10, band(fv, 0.78, 0.94, w) * band(fu, 0.25, bay, w));        // sill
        c *= 1.0 - 0.16 * band(fv, 2.45, 2.62, w);
      } else if (v < g0) c = mix(c, wc * 0.80, step(v, 0.6));
      c = mix(c, wc * 1.08, band(v, g0 - 0.22, g0 + 0.10, w));
    } else if (st < 2.5 || st > 5.5) { // brick (2) and stucco (6), with proper punched windows
      bool br = st < 2.5;
      c = br ? bricks(wc, vec2(u, v), sd, fw) : wc * (0.92 + 0.12 * vnoise(vec2(u, v) * 0.8 + sd));
      vec3 trim = br ? vec3(0.83, 0.77, 0.66) : wc * 0.72;
      if (upper) {
        float n = max(1.0, floor(L / 3.1)), bay = L / n, fu = fract(u / bay) * bay, h = hash12(vec2(floor(u / bay), fl) + sd);
        float a = bay * 0.5 - 0.62, b = bay * 0.5 + 0.62;
        float win = band(fu, a, b, w) * band(fv, 0.85, 2.45, w), fr = band(fu, a - 0.14, b + 0.14, w) * band(fv, 0.70, 2.62, w);
        vec3 gl = vec3(0.16, 0.19, 0.24) + 0.10 * h + 0.09 * smoothstep(0.8, 2.5, fv);
        float cur = step(0.45, h) * (1.0 - band(fu, a + 0.32, b - 0.32, 0.03));
        gl = mix(gl, mix(vec3(0.80, 0.74, 0.62), vec3(0.62, 0.40, 0.34), step(0.75, h)), cur);
        gl *= 1.0 - 0.55 * max(band(fu, bay * 0.5 - 0.04, bay * 0.5 + 0.04, w), band(fv, 1.62, 1.70, w));
        lit = win * step(0.52, h); gl = ruin(gl, h, dlv, vec2((fu - bay * 0.5) / 0.62, (fv - 1.65) / 0.8), dfar, lit);
        c = mix(c, trim, fr); c = mix(c, vec3(0.06, 0.055, 0.05), 0.9 * scorch(h, dlv, (fu - bay * 0.5) / 0.85, fv - 2.4)); c = mix(c, gl, win);
        c *= 1.0 - 0.22 * band(fv, 0.52, 0.70, w) * band(fu, a - 0.2, b + 0.2, w);
      }
      if (v < 0.55) c *= 0.74;
      c = mix(c, trim, band(v, g0 - 0.18, g0 + 0.12, w) * 0.85);                      // string course
    } else if (st < 3.5) { // corrugated shed with loading doors
      c = wc * (0.90 + 0.10 * smoothstep(0.1, 0.4, abs(fract(u * 1.6) - 0.5) * 2.0)) * (0.95 + 0.08 * vnoise(vec2(u, v) * 0.35 + sd));
      float n = max(1.0, floor(L / 9.0)), bay = L / n, fu = fract(u / bay) * bay, h = hash12(vec2(floor(u / bay), sd));
      if (h > 0.35) {
        float dk = band(fu, bay * 0.5 - 1.7, bay * 0.5 + 1.7, w) * step(v, 3.3), dr = band(fu, bay * 0.5 - 1.9, bay * 0.5 + 1.9, w) * step(v, 3.5);
        c = mix(c, vec3(0.90, 0.74, 0.22), dr); c = mix(c, vec3(0.50, 0.52, 0.53) * (0.86 + 0.14 * smoothstep(0.1, 0.3, abs(fract(v * 2.4) - 0.5))), dk);
      }
      if (v < 0.7) c *= 0.8;
    } else { // clapboard houses
      c = wc * (0.90 + 0.10 * smoothstep(0.0, 0.22 + w, fract(v * 3.6)));
      if (v < 0.35) c = vec3(0.52, 0.49, 0.45);
      float cn = min(u, L - u); c = mix(c, vec3(0.94, 0.93, 0.89), 1.0 - smoothstep(0.16, 0.16 + w, cn));
    }
    c *= 0.80 + 0.20 * smoothstep(0.0, 1.4, v);                                         // dirt and shade at the foot
    if (st < 3.5 || st > 4.5) { c *= 1.0 - 0.20 * band(v, top - 0.75, top - 0.42, w); c = mix(c, mix(wc, vec3(0.80, 0.77, 0.71), 0.5), smoothstep(top - 0.44, top - 0.40, v)); } // cornice
  }
  { float dl = decayLv(vWp.xz), g0 = vN0.y < 0.5 ? dn(vec2(vWp.x + vWp.z, vWp.y * 0.6) * 0.35) : dn(vWp.xz * 0.13) * 0.6 + dn(vWp.xz * 0.6) * 0.4;
    c = mix(c, c * vec3(0.60, 0.55, 0.48), smoothstep(0.7, 2.3, dl) * (0.5 + 0.5 * smoothstep(0.3, 0.8, g0)));
    if (vN0.y < 0.5) c *= 1.0 - 0.30 * smoothstep(1.0, 2.6, dl) * smoothstep(0.42, 0.72, dn(vec2((vWp.x + vWp.z) * 1.1, vWp.y * 0.13)));  // long dirty runs down the walls
    if (vN0.y < 0.5) { float hi = 2.6 - vWp.y; if (hi > 0.0) c = stains(c, vec2(vWp.x + vWp.z, vWp.y * 1.4), clamp((dl - 1.7) * 0.42, 0.0, 0.8) * min(1.0, hi)); }
    else c = mix(c, vec3(0.13, 0.12, 0.115), smoothstep(0.62, 0.95, dn(vWp.xz * 0.12 + 31.0) * 0.7 + dn(vWp.xz * 0.5) * 0.3) * clamp((dl - 1.3) * 0.5, 0.0, 0.85)); } // roofs only take soot
  float sn = vnoise(vLoc.xz * 0.3 + vLoc.y * 0.25 + sd);
  c = mix(c, vec3(0.05, 0.045, 0.04), clamp(soot * (0.5 + 0.7 * sn), 0.0, 0.96));
  diffuseColor.rgb = c;
  totalEmissiveRadiance += lit * uNight * pw * (1.0 - soot) * vec3(1.0, 0.76, 0.42) * 0.62;
}
`;
// decals painted on a roof follow the drawn roof height
function roofDecalMat(mat, b) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U); sh.uniforms.uO = b._uO = b._uO || { value: 0 };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + COMP_GLSL + '\nuniform float uO;')
      .replace('#include <project_vertex>', 'vec4 wpC = modelMatrix * vec4(transformed, 1.0); wpC.y = (cmpY(wpC.y) - 0.60) * (1.0 - uO); if (uO > 0.9) wpC.y = -40.0; vec4 mvPosition = viewMatrix * wpC; gl_Position = projectionMatrix * mvPosition;')
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = wpC;');
  };
  return mat;
}

// ---------------- particle shader ----------------
function particleMat(tex, additive, face = false) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: tex } },
    // face: puffs always turn towards the camera; the others lie flat on the ground
    vertexShader: `attribute vec4 iCol; varying vec4 vC; varying vec2 vUv;
      void main(){ vC = iCol; vUv = uv; ${face ? `
        vec4 mv = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
        mv.xy += instanceMatrix[0].xz * position.x - instanceMatrix[2].xz * position.z;
        gl_Position = projectionMatrix * mv;` : 'gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);'} }`,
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
    this.mesh = new THREE.InstancedMesh(g, particleMat(tex, additive, true), max);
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
    this.mesh.instanceMatrix.addUpdateRange(o, 16); this.mesh.instanceColor.addUpdateRange(this.i * 3, 3); // only send what changed
    this.i = (this.i + 1) % this.max; this.count = Math.min(this.max, this.count + 1);
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
}

// ---------------- init ----------------
export function initRender(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x17150f);
  const camera = new THREE.PerspectiveCamera(42, 1, 1, 6000);
  const hemi = new THREE.HemisphereLight(0xe8eef5, 0x7a7468, 1.4);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  scene.add(sun); scene.add(sun.target);
  const T = makeTextures();
  initPost();
  Object.assign(RD, { renderer, scene, camera, hemi, sun, T, flash: [] });
  for (let k = 0; k < 4; k++) { const L = new THREE.PointLight(0xffaa55, 0, 120, 1.6); scene.add(L); RD.flash.push({ L, t: 0, i: 0 }); }
  return RD;
}

// ---------------- static city ----------------
export function buildStatic() {
  const { scene, T } = RD;
  if (RD.staticGroup) { scene.remove(RD.staticGroup); }
  const grp = new THREE.Group(); RD.staticGroup = grp; scene.add(grp);
  const lam = (map, extra = {}) => { const { kind, ...o } = extra; return groundMat(new THREE.MeshLambertMaterial(Object.assign({ map, vertexColors: true }, o)), kind ?? 0); };
  const roads = new GB(), side = new GB(), plaza = new GB(), grass = new GB(), dirt = new GB(), conc = new GB(), water = new GB(), marks = new GB();
  const Y_ROAD = 0, Y_SIDE = 0.02, Y_FILL = 0.03, Y_MARK = 0.045;
  const W1 = [1, 1, 1], YEL = [0.8, 0.65, 0.27], WHT = [0.8, 0.79, 0.75], GRN = [0.33, 0.42, 0.33];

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
    dressGround(lot, { grass, plaza, side, dirt }, Y_FILL);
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
    marks.rect(lot.x0, lot.z0, lot.x1, lot.z0 + 0.25, Y_MARK - 0.01, [0.6, 0.55, 0.49]);
    marks.rect(lot.x0, lot.z1 - 0.25, lot.x1, lot.z1, Y_MARK - 0.01, [0.6, 0.55, 0.49]);
    marks.rect(lot.x0, lot.z0, lot.x0 + 0.25, lot.z1, Y_MARK - 0.01, [0.6, 0.55, 0.49]);
    marks.rect(lot.x1 - 0.25, lot.z0, lot.x1, lot.z1, Y_MARK - 0.01, [0.6, 0.55, 0.49]);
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
  add(roads, lam(T.asphalt)); add(side, lam(T.sidewalk)); add(plaza, lam(T.plaza)); add(grass, lam(T.grass, { kind: 1 }));
  add(dirt, lam(T.dirt)); add(conc, lam(T.concrete)); add(water, lam(T.water, { emissive: 0x000000 }));
  add(marks, new THREE.MeshLambertMaterial({ vertexColors: true }));

  buildBridges(grp, lam);
  buildFreeway(grp, lam);
  buildBuildings(grp);
  buildStadium(grp);
  buildProps(grp);
}

// lawns and flower beds on the plazas, a paved path to every front door, and a planted strip along some kerbs
const gh = (a, b) => { a = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x51ed27, 0xc2b2ae35); a ^= a >>> 13; a = Math.imul(a, 0xc2b2ae35); a ^= a >>> 16; return (a >>> 0) / 4294967296; };
function dressGround(lot, G, y) {
  const edge = [0.62, 0.55, 0.47], hits = (x0, z0, x1, z1, p) => lot.buildings.some((b) => b.draw && x0 < b.x1 + p && x1 > b.x0 - p && z0 < b.z1 + p && z1 > b.z0 - p);
  if (lot.ground === 'plaza') {
    // cut the square into lawns and paths, differently every time: split it in two over and over until the pieces are the right size
    let k = 0; const rr = () => gh(lot.id * 71 + 3, k++), min = 9 + rr() * 9, path = 1.6 + rr() * 1.6, green = 0.5 + rr() * 0.35, bed = [0.86, 0.82, 0.76];
    const cut = (x0, z0, x1, z1, deep) => {
      const w = x1 - x0, d = z1 - z0; if (w < 4 || d < 4) return; const hit = hits(x0, z0, x1, z1, 2.5), big = Math.max(w, d);
      if (deep < 7 && ((hit && big > 8) || big > min * 2.3 || (big > min * 1.5 && rr() < 0.55))) {
        const t = 0.32 + rr() * 0.36, g = (deep < 2 ? path * 1.5 : path) / 2; if (w > d) { cut(x0, z0, x0 + w * t - g, z1, deep + 1); cut(x0 + w * t + g, z0, x1, z1, deep + 1); } else { cut(x0, z0, x1, z0 + d * t - g, deep + 1); cut(x0, z0 + d * t + g, x1, z1, deep + 1); } return;
      }
      if (hit) return; const q = rr();
      if (q < green) { G.side.rect(x0, z0, x1, z1, y + 0.008, edge, 1 / 8); G.grass.rect(x0 + 0.35, z0 + 0.35, x1 - 0.35, z1 - 0.35, y + 0.016, [1, 1, 1], 1 / 9); } else if (q < green + 0.16) G.side.rect(x0, z0, x1, z1, y + 0.008, bed, 1 / 5);
    };
    cut(lot.ix0 + 1.5, lot.iz0 + 1.5, lot.ix1 - 1.5, lot.iz1 - 1.5, 0);
  }
  for (const b of lot.buildings) {
    const d = b.door; if (!b.draw || !d || d.wx === undefined || lot.ground !== 'yards') continue;
    const L = d.nx ? (d.nx > 0 ? lot.ix1 - d.wx : d.wx - lot.ix0) : (d.nz > 0 ? lot.iz1 - d.wz : d.wz - lot.iz0);
    const x1 = d.wx + d.nx * L, z1 = d.wz + d.nz * L, hw = 0.95; if (L < 0.5) continue;
    G.side.rect(Math.min(d.wx, x1) - (d.nz ? hw : 0), Math.min(d.wz, z1) - (d.nx ? hw : 0), Math.max(d.wx, x1) + (d.nz ? hw : 0), Math.max(d.wz, z1) + (d.nx ? hw : 0), y + 0.012, [1.02, 0.98, 0.9], 1 / 8);
  }
  if (lot.kind !== 'warehouse' && lot.kind !== 'stadium' && lot.kind !== 'parking') { // tree lawn between pavement and kerb, broken every few metres
    const lx = lot.x1 - lot.x0, lz = lot.z1 - lot.z0, a = 0.55, b = 2.55;
    for (const [L, q] of [[lx, 0], [lx, 1], [lz, 2], [lz, 3]]) { if (gh(lot.id, q + 40) > 0.75) continue; for (let s = 13; s + 9 < L - 13; s += 12) {
      if (gh(lot.id * 13 + q, s | 0) > 0.8) continue;
      const s1 = s + 9, r = q === 0 ? [lot.x0 + s, lot.z0 + a, lot.x0 + s1, lot.z0 + b] : q === 1 ? [lot.x0 + s, lot.z1 - b, lot.x0 + s1, lot.z1 - a] : q === 2 ? [lot.x0 + a, lot.z0 + s, lot.x0 + b, lot.z0 + s1] : [lot.x1 - b, lot.z0 + s, lot.x1 - a, lot.z0 + s1];
      G.grass.rect(r[0], r[1], r[2], r[3], 0.034, [0.97, 0.97, 0.94], 1 / 9);
    } }
  }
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
  const B = C.buildings.filter((b) => b.draw), n = B.length;
  const geo = bldGeo();
  const aB = new Float32Array(n * 4), aW = new Float32Array(n * 3), aC = new Float32Array(n);
  geo.setAttribute('aB', new THREE.InstancedBufferAttribute(aB, 4));
  geo.setAttribute('aW', new THREE.InstancedBufferAttribute(aW, 3));
  geo.setAttribute('aC', new THREE.InstancedBufferAttribute(aC, 1).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.InstancedMesh(geo, bldShader(new THREE.MeshLambertMaterial({ color: 0xffffff }), true), n);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.customDepthMaterial = bldShader(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), false);
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  B.forEach((b, k) => {
    b.inst = k;
    m4.makeScale(b.x1 - b.x0, b.h, b.z1 - b.z0); m4.setPosition((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2);
    mesh.setMatrixAt(k, m4); col.setRGB(b.roof[0], b.roof[1], b.roof[2]); mesh.setColorAt(k, col);
    aB.set([b.style, b.seed, 0, 1], k * 4); aW.set(b.wall, k * 3);
  });
  mesh.instanceMatrix.needsUpdate = true;
  grp.add(mesh);
  RD.bld = { mesh, aB, aW, aC, m4 };
  // painted on the roofs: helipads and the hospital cross
  const decal = (tex, b, size, ox = 0, oz = 0) => {
    const m = roofDecalMat(new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), b);
    const me = new THREE.Mesh(flatPlane(), m); me.scale.set(size, 1, size); me.position.set((b.x0 + b.x1) / 2 + ox, b.h, (b.z0 + b.z1) / 2 + oz); me.receiveShadow = true;
    grp.add(me); return me;
  };
  const S = C.special;
  decal(RD.T.cross, S.hospitalB, 18, -18, 0);
  decal(RD.T.helipad, S.hospitalB, 18, 18, 0);
  decal(RD.T.helipad, S.hqB, 22, 0, 0);
}
// a building opening up or closing again
export function setOpen(b, v) {
  b.open = v; sceneryDirty();
  if (b.inst == null || !RD.bld) return;
  RD.bld.aC[b.inst] = v; if (b._uO) b._uO.value = v;
  RD.bld.mesh.geometry.attributes.aC.needsUpdate = true;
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
  sceneryDirty();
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
  const cols = [[0.33, 0.38, 0.45], [0.5, 0.47, 0.41], [0.42, 0.31, 0.28], [0.4, 0.43, 0.46]];
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI * 2, a1 = ((s + 1) / segs) * Math.PI * 2;
    const P = (a, f, y) => [cx + Math.cos(a) * rx * f, y, cz + Math.sin(a) * rz * f];
    // outer wall
    const o0 = P(a0, 1, 0), o1 = P(a1, 1, 0), t0 = P(a0, 1, 22), t1 = P(a1, 1, 22);
    const nx = Math.cos((a0 + a1) / 2), nz = Math.sin((a0 + a1) / 2);
    g.quad([o0, o1, t1, t0], [nx, 0, nz], [0.62, 0.6, 0.56]);
    // seating bowl: slopes from top rim (22) down to inner (4)
    const bands = 5;
    for (let b = 0; b < bands; b++) {
      const f0 = 1 - (b / bands) * 0.36, f1 = 1 - ((b + 1) / bands) * 0.36;
      const y0 = 22 - (b / bands) * 18, y1 = 22 - ((b + 1) / bands) * 18;
      const c = cols[(b + (s % 8 < 4 ? 0 : 1)) % cols.length];
      g.quad([P(a0, f0, y0), P(a1, f0, y0), P(a1, f1, y1), P(a0, f1, y1)], [-nx * 0.5, 0.85, -nz * 0.5], c);
    }
    // field
    g.tri([cx, 0.06, cz], P(a0, 0.64, 0.06), P(a1, 0.64, 0.06), [0, 1, 0], s % 8 < 4 ? [0.36, 0.42, 0.27] : [0.33, 0.39, 0.25]);
  }
  // rim cap
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI * 2, a1 = ((s + 1) / segs) * Math.PI * 2;
    g.quad([[cx + Math.cos(a0) * rx, 22, cz + Math.sin(a0) * rz], [cx + Math.cos(a1) * rx, 22, cz + Math.sin(a1) * rz], [cx + Math.cos(a1) * rx * 0.97, 22, cz + Math.sin(a1) * rz * 0.97], [cx + Math.cos(a0) * rx * 0.97, 22, cz + Math.sin(a0) * rz * 0.97]], [0, 1, 0], [0.9, 0.9, 0.88]);
  }
  // diamond
  const d = Math.min(rx, rz) * 0.32;
  g.quad([[cx, 0.08, cz + d * 0.9], [cx + d, 0.08, cz], [cx, 0.08, cz - d * 1.1], [cx - d, 0.08, cz]], [0, 1, 0], [0.5, 0.41, 0.31]);
  const m = new THREE.Mesh(g.geo(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  m.castShadow = true; m.receiveShadow = true;
  grp.add(m);
}

function buildProps(grp) {
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  buildScenery(grp, U);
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
      for (const lo of LANES) sig.push({ n: n.id, axis: e.axis, x: sx + rx * lo, z: sz + rz * lo, dx: -dx, dz: -dz, yaw: Math.atan2(-dx, -dz) });
    }
  }
  const mm = new THREE.Mesh(mast.geo(), new THREE.MeshLambertMaterial({ vertexColors: true })); mm.castShadow = true; grp.add(mm);
  grp.add(new THREE.Mesh(arrows.geo(), new THREE.MeshLambertMaterial({ vertexColors: true })));
  // signal heads: a dark housing with one lamp lit
  const hg = meshGeo('signalhead', 'D'), heads = new THREE.InstancedMesh(hg, new THREE.MeshLambertMaterial({ vertexColors: true }), Math.max(1, sig.length));
  const sh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 10).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }), Math.max(1, sig.length));
  const _y = new THREE.Vector3(0, 1, 0);
  sig.forEach((g, i) => {
    m4.makeRotationAxis(_y, g.yaw); m4.setPosition(g.x, 5.35, g.z); heads.setMatrixAt(i, m4);
    sh.setMatrixAt(i, m4); sh.setColorAt(i, col.setRGB(0.2, 0.9, 0.3));
  });
  heads.frustumCulled = sh.frustumCulled = false; heads.castShadow = true; grp.add(heads, sh);
  RD.sig = { mesh: sh, heads, list: sig };
  // gas station canopies + pumps
  const gp = new GB();
  for (const s of C.pumps) {
    gp.box(s.x0 + 2, 5.2, s.z0 + 6, s.x0 + 24, 5.8, s.z1 - 6, [0.6, 0.58, 0.54]);
    for (let q = s.z0 + 8; q < s.z1 - 7; q += 2.4) gp.box(s.x0 + 2.4, 5.8, q, s.x0 + 23.6, 5.84, q + 0.12, [0.46, 0.45, 0.42]); gp.box(s.x0 + 10, 5.8, s.z0 + 9, s.x0 + 12.4, 6.5, s.z0 + 11, [0.5, 0.5, 0.48]);
    gp.box(s.x0 + 2, 5.2, s.z0 + 6, s.x0 + 24, 5.5, s.z0 + 6.6, [0.55, 0.2, 0.16]);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) gp.box(s.x0 + 7 + a * 10, 0, s.z0 + 10 + b * 7, s.x0 + 8.4 + a * 10, 1.6, s.z0 + 11 + b * 7, [0.52, 0.22, 0.18]);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) gp.box(s.x0 + 6 + a * 12, 0, s.z0 + 10 + b * 12, s.x0 + 6.5 + a * 12, 5.2, s.z0 + 10.5 + b * 12, [0.6, 0.6, 0.58]);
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
  for (const [k, M] of Object.entries(VMODELS)) RD.vm[k] = { paint: mk(M.P, M.cap), detail: mk(M.D, M.cap), cap: M.cap, hi: [M.P, M.D], lo: M.Pl ? [M.Pl, M.Dl] : null };
  RD.rotor = mk(rotorGeo(), 30); RD.bigrotor = mk(bigRotorGeo(), 34); RD.ropes = mk(unitBox(), 160);
  RD.burnt = {}; for (const k of BURNT) { RD.burnt[k] = mk(burntGeo(k), 220); RD.burnt[k].castShadow = true; RD.burnt[k].n = 0; }
  RD.turret = mk(turretGeo(), 40);
  RD.doors = mk(doorGeo(), 600);
  RD.barm = {}; for (const t of ['saw', 'fence', 'jersey', 'wall']) RD.barm[t] = mk(barrierGeo(t), t === 'wall' ? 1400 : 700);
  for (const t of ['scrap_a', 'scrap_b', 'scrap_c', 'scrap_x', 'gate']) RD.barm[t] = mk(barrierGeo(t), 420);
  // what stands about in and on a stronghold (filled by draw.js)
  RD.fort = {}; for (const [t, n] of [['sbring', 90], ['fortflag', 12], ['lookout', 40], ['growbed', 40], ['rainbarrel', 30], ['dropcrate', 30], ['chute', 12], ['tentcamp', 24], ['firebarrel', 30], ['picnic', 16]]) RD.fort[t] = mk(meshGeo(t, 'D'), n);
  RD.bdoor = mk(unitBox(), 4000);
  RD.slab = mk(meshGeo('door', 'P'), 900); RD.knob = mk(meshGeo('door', 'D'), 900);
  const vl = mk(new THREE.BoxGeometry(1, 1, 1), maxV, new THREE.MeshBasicMaterial({ color: 0xffffff })); vl.castShadow = false;
  // health bars
  const barG = new THREE.PlaneGeometry(1, 1);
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
  const blood = new Decals(9000, T.splat, 2), scorch = new Decals(5000, T.scorch, 1);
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
  RD.blood.add(x + R(-0.4, 0.4), z + R(-0.4, 0.4), R(0.7, 1.6) * amount, R(0.32, 0.46), 0.02, 0.02);
}
export function fx_bloodPool(x, z) { RD.blood.add(x, z, R(1.9, 3.1), 0.27, 0.015, 0.015, 0.055); for (let k = 0; k < 2; k++) RD.blood.add(x + R(-2, 2), z + R(-2, 2), R(0.5, 1.1), 0.3, 0.016, 0.016, 0.053); }
export function fx_spurt(x, z) {
  for (let k = 0; k < 4; k++) RD.smoke.spawn(x, 1.2, z, R(-2, 2), R(0, 2), R(-2, 2), R(0.25, 0.5), 0.3, 0.8, 0.5, 0.02, 0.02, 0.9, 2, 6, 1);
}
export function fx_tracer(x0, z0, x1, z1, r = 1, g = 0.85, b = 0.5, y0 = 1.85) {
  RD.tr.push({ x0, z0, x1, z1, t: 0, r, g, b, y0 });
  if (RD.tr.length > 400) RD.tr.shift();
  RD.fire.spawn(x0, y0, z0, 0, 0, 0, 0.07, 1.0, 1.7, 1, 0.85, 0.45, 1, 0, 0, 1);
  RD.smoke.spawn(x0, y0 + 0.05, z0, R(-0.3, 0.3), 0.6, R(-0.3, 0.3), 0.7, 0.3, 1.2, 0.6, 0.6, 0.6, 0.35, 0.5, 0, 1);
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
// tx,tz = the spot on the ground being looked at, h = how far back the camera is, pitch = angle above the ground
export function setCamera(tx, tz, h, w, hgt, yaw = 0, pitch = Math.PI / 2) {
  const { camera } = RD, cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
  camera.aspect = w / hgt; camera.near = Math.max(0.5, h * 0.06); camera.far = Math.max(900, h * 5); camera.updateProjectionMatrix();
  camera.position.set(tx + sy * cp * h, sp * h, tz + cy * cp * h);
  camera.up.set(-sy * sp, cp, -cy * sp);
  camera.lookAt(tx, 0, tz); camera.updateMatrixWorld();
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
  const dir = new THREE.Vector3(Math.cos(az) * 0.8 - 0.25, el * 1.05 + 0.1, 0.62).normalize(); // from the south, so the walls facing the camera are lit
  const span = clamp(viewHalf * 1.15, 120, 1100);
  sun.position.set(tx + dir.x * 900, dir.y * 900, tz + dir.z * 900);
  sun.target.position.set(tx, 0, tz);
  const sc = sun.shadow.camera;
  sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 10; sc.far = 2400; sc.updateProjectionMatrix();
  // how dark night really gets: 'real' is moonlight only - you see what the lamps, headlights and flashlights show you
  const dk = CFG.darkness === 'bright' ? 0 : CFG.darkness === 'dim' ? 0.5 : 1;
  const nk = W.night * dk;
  sun.intensity = (0.62 + 1.5 * day) * (1 - 0.42 * nk);
  sun.color.setRGB(1.02, 0.95 - dusk * 0.25, 0.86 - dusk * 0.4);
  hemi.intensity = (1.3 + 0.12 * day) * (1 - 0.2 * nk);
  hemi.color.setRGB(0.84 + 0.1 * day, 0.86 + 0.05 * day, 0.97);
  hemi.groundColor.setRGB(0.38 + 0.26 * day, 0.34 + 0.2 * day, 0.36 + 0.12 * day);
  if (W.night > 0.5) { hemi.color.setRGB(0.6, 0.66, 0.82); hemi.groundColor.setRGB(0.36, 0.36, 0.42); sun.color.setRGB(0.66, 0.74, 0.95); }
  scene.background.setRGB((0.062 + 0.036 * day) * (1 - 0.6 * nk), (0.056 + 0.034 * day) * (1 - 0.6 * nk), (0.044 + 0.028 * day) * (1 - 0.5 * nk));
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
    pos[o] = t.x0; pos[o + 1] = t.y0; pos[o + 2] = t.z0; pos[o + 3] = t.x1; pos[o + 4] = 1.4; pos[o + 5] = t.z1;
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
