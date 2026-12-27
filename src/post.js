// The last step of every frame: the 3D view is drawn into a texture first, then onto the screen with ink-like
// outlines around things (found from the depth of neighbouring pixels), a warm grade and a soft vignette.
import * as THREE from 'three';
import { W } from './state.js';
import { trimUploads } from './trim.js';

let rt = null, quad = null, cam = null, scene = null, samples = -1;
const FS = `
precision highp float;
uniform sampler2D tC; uniform highp sampler2D tD;
uniform vec2 px; uniform float near, far, k, ink, fadeA, fadeB, night, danger, asp;
varying vec2 vUv;
float raw(vec2 o){ return texture2D(tD, vUv + o * px).x; }
float lin(float d){ return near * far / (far - d * (far - near)); }
void main(){
  vec3 c = texture2D(tC, vUv).rgb;
  float d = raw(vec2(0.0)), z = lin(d);
  if (ink > 0.01 && d < 0.99999) {
    float l = raw(vec2(-1.0, 0.0)), r = raw(vec2(1.0, 0.0)), u = raw(vec2(0.0, 1.0)), b = raw(vec2(0.0, -1.0));
    // depth is linear across a flat surface, so the second difference is zero except where one thing ends and another begins
    float toM = z * z * (far - near) / (near * far);
    float h = (l + r - 2.0 * d) * toM, v = (u + b - 2.0 * d) * toM;
    float pw = z * k;                       // metres covered by one pixel here
    float e = max(max(h, v), max(-h, -v) * 0.45);
    float sm = clamp((z - 30.0) / 45.0, 0.0, 1.0) * 1.8; // small things keep their colour from further off
    float edge = smoothstep(1.6 * pw + 0.10 + sm, 4.0 * pw + 0.42 + sm, e);
    edge *= ink * (1.0 - smoothstep(fadeA, fadeB, z));
    c = mix(c, c * vec3(0.16, 0.13, 0.15), edge);
  }
  // warm grade: lift the shadows a little towards plum, push the lights towards honey
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(lum), c, 0.90 - 0.20 * danger);
  c *= mix(vec3(1.01, 1.0, 0.965), vec3(0.98, 1.0, 1.04), night * 0.7);
  c += vec3(0.004, 0.008, 0.012) * (1.0 - lum) * (1.0 - night);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
  vec2 q = (vUv - 0.5) * vec2(min(asp, 1.6) / 1.3, 1.0);
  float vg = smoothstep(0.35, 0.95, length(q));
  c *= 1.0 - vg * (0.30 + 0.12 * danger);
  c = mix(c, c * vec3(1.05, 0.9, 0.88), vg * danger);
  gl_FragColor = vec4(c, 1.0);
}`;
export function initPost() {
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    uniforms: { tC: { value: null }, tD: { value: null }, px: { value: new THREE.Vector2() }, near: { value: 1 }, far: { value: 6000 }, k: { value: 0.001 }, ink: { value: 0.8 }, fadeA: { value: 400 }, fadeB: { value: 1100 }, night: { value: 0 }, danger: { value: 0 }, asp: { value: 1.6 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FS, depthTest: false, depthWrite: false,
  });
  quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; scene.add(quad);
}
const sz = new THREE.Vector2(); let tick = 0;
export function renderPost(renderer, world, camera) {
  renderer.getDrawingBufferSize(sz);
  const want = W.quality === 0 ? 0 : 4;
  if (!rt || rt.width !== sz.x || rt.height !== sz.y || samples !== want) {
    if (rt) { rt.depthTexture.dispose(); rt.dispose(); }
    const dt = new THREE.DepthTexture(sz.x, sz.y); dt.type = THREE.UnsignedIntType; dt.format = THREE.DepthFormat;
    rt = new THREE.WebGLRenderTarget(sz.x, sz.y, { samples: want, depthTexture: dt, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    samples = want;
  }
  trimUploads(world);
  // shadows are redrawn for every second picture: nobody sees them trail by a sixtieth of a second, and it halves their cost
  renderer.shadowMap.autoUpdate = false; if (++tick % (W.quality === 2 && W.camH < 60 ? 1 : 2) === 0 || tick < 4) renderer.shadowMap.needsUpdate = true;
  renderer.setRenderTarget(rt); renderer.render(world, camera);
  renderer.setRenderTarget(null);
  const u = quad.material.uniforms;
  u.tC.value = rt.texture; u.tD.value = rt.depthTexture; u.px.value.set(1 / sz.x, 1 / sz.y);
  u.near.value = camera.near; u.far.value = camera.far; u.asp.value = sz.x / sz.y;
  u.k.value = 2 * Math.tan((camera.fov * Math.PI) / 360) / sz.y;
  u.ink.value = W.camH < 200 ? 0.8 : Math.max(0.3, 0.8 - (W.camH - 200) / 700);
  u.fadeA.value = Math.max(300, W.camH * 1.6); u.fadeB.value = Math.max(900, W.camH * 3.5);
  u.night.value = W.night || 0;
  u.danger.value += ((W.phase >= 5 ? 1 : W.phase >= 3 ? 0.55 : W.phase >= 1 ? 0.2 : 0) - u.danger.value) * 0.02;
  renderer.render(scene, cam);
}
