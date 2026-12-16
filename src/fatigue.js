// Officers and soldiers wear out. Every shot, every sprint, every shove with a shield, every hit they take costs
// something. Tired, they aim worse, fire and reload slower, move slower. Watching a partner go down shakes them.
// Standing still with nothing close gives some of it back.
import { W } from './state.js';
import { A, ST, RO, grid, zgrid, say } from './sim.js';
import { pick } from './util.js';

const N = 65536;
const FAT = new Float32Array(N), NERVE = new Float32Array(N), BASE = new Float32Array(N), SAID = new Uint8Array(N);

export function resetFatigueAt(i) { FAT[i] = 0; NERVE[i] = 0; BASE[i] = 0; SAID[i] = 0; }
export function fatigueOf(i) { return Math.min(1, FAT[i] + NERVE[i] * 0.5); }
export function tire(i, a) { if (A.role[i] !== RO.CIV) FAT[i] = Math.min(1, FAT[i] + a); }
// someone on our side just went down: everyone who saw it is shakier for a while
export function shakeAround(x, z, amt = 0.35) {
  grid.query(x, z, 22, (k) => { if (A.st[k] === ST.ALIVE && A.role[k] !== RO.CIV) NERVE[k] = Math.min(1, NERVE[k] + amt); });
}

let acc = 0;
export function updateFatigue(dt) {
  acc += dt; if (acc < 0.5) return; const step = acc; acc = 0;
  for (let i = 0; i < A.n; i++) {
    if (A.st[i] !== ST.ALIVE || A.role[i] === RO.CIV) continue;
    if (!BASE[i]) BASE[i] = A.spd[i];
    const sp = Math.hypot(A.vx[i], A.vz[i]);
    let near = 0;
    zgrid.query(A.x[i], A.z[i], 12, () => { near++; });
    if (sp > 2.2) FAT[i] = Math.min(1, FAT[i] + 0.006 * step);
    if (A.hitT[i] > 0) FAT[i] = Math.min(1, FAT[i] + 0.04);
    // a breather: nothing close, not running
    if (!near && sp < 1) { FAT[i] = Math.max(0, FAT[i] - 0.025 * step); NERVE[i] = Math.max(0, NERVE[i] - 0.012 * step); }
    else NERVE[i] = Math.max(0, NERVE[i] - 0.003 * step);
    const f = fatigueOf(i);
    A.spd[i] = BASE[i] * (1 - 0.3 * f);
    if (f > 0.65 && !SAID[i] && Math.random() < 0.3) { SAID[i] = 1; say(i, pick(["My arms are shot!", "I can't keep this up!", "I need a minute!", "I'm running on empty!", "Hands won't stop shaking..."]), 1.8); }
    if (f < 0.35) SAID[i] = 0;
  }
}
