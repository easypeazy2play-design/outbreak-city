// Everyone has their own way of doing things. The rest of the game says what somebody is doing ("walk", "idle",
// "zwalk"); this picks how that particular person does it: by age, by how hurt or frightened they are, and by a
// habit that is always the same for the same person. In the street and indoors alike.
import { W } from './state.js';
import { ident } from './persons.js';
import { CLIP } from './chars.js';

const h32 = (a, b) => { a = Math.imul(a ^ 0x9e3779b9 ^ Math.imul(b + 1, 0x27d4eb2d), 0x85ebca6b); a ^= a >>> 13; a = Math.imul(a, 0xc2b2ae35); a ^= a >>> 16; return (a >>> 0) / 4294967296; };
const from = (l, r) => l[Math.min(l.length - 1, (r * l.length) | 0)];
const KNOWN = new Map();
function who(pid, role) {
  const k = pid * 8 + role; let p = KNOWN.get(k); if (p) return p;
  if (KNOWN.size > 30000) KNOWN.clear();
  const id = ident(pid, role); p = { old: id.age > 66, kid: id.age < 15, fem: id.fem, r: h32(pid, 1), q: h32(pid, 2) }; KNOWN.set(k, p); return p;
}
// metres a second each way of moving covers at its natural pace
const PACE = { walk: 1.35, run: 3.8, panic: 3.8, zwalk: 1.25, zrun: 3.9, zrun2: 4.4, zreach: 1.25, carry: 1.3, sneak: 1, run2: 4.8, run3: 4.9, pushF: 0.8, dragB: 0.7 };
const paceOf = (n) => PACE[n] || (CLIP[n].v ? CLIP[n].v * 1.25 : 0); // (people are drawn a little larger than life)
export function rateOf(n, spd) { const p = CLIP[n] && paceOf(n); return p ? Math.min(2, Math.max(0.6, spd / p)) : 1; }
const keepsUp = (n, spd) => spd / paceOf(n) < 2.15;
// what they're doing while standing about changes every so often
const turn = (pid, p, len) => h32(pid, 100 + Math.floor((W.t + p.q * 60) / (len * (0.7 + 0.6 * p.r))));

// st: { role, hp, bite, fear (0..1), z: infected, out: in the street }
export function own(name, pid, spd, st) {
  const p = who(pid, st.role || 0), r = p.r;
  switch (name) {
    case 'walk': {
      if (st.role) return from(['walk', 'walk2', 'walk4', 'brisk', 'walk'], r);
      if (st.hp < 45 && keepsUp('limp', spd)) return 'limp';
      if (st.hp < 45 || st.bite) return 'hurtwalk';
      if (p.old) { const w = r < 0.35 ? 'walkold' : r < 0.75 ? 'walksad' : 'walk4'; return keepsUp(w, spd) ? w : 'walk4'; }
      if (st.fear > 0.35) { if (r < 0.55 && keepsUp('careful', spd)) return 'careful'; }
      if (W.phase >= 3 && r > 0.85 && keepsUp('walksad', spd)) return 'walksad';
      if (spd > 1.8) return 'brisk';
      return p.fem ? from(['walk3', 'walk2', 'walk', 'walk3', 'brisk'], p.q) : from(['walk', 'walk2', 'walk4', 'brisk', 'walk'], p.q);
    }
    case 'limp': return keepsUp('limp', spd) ? 'limp' : 'hurtwalk';
    case 'run': return p.old ? 'run' : from(['run', 'run2', 'run3', 'run'], r);
    case 'panic': return from(['panic', 'panic', 'run3'], p.q);
    case 'sneak': return from(['sneak', 'sneak2', 'scaredwalk', 'careful'], r);
    case 'carry': return st.role ? 'carry' : from(['carry', 'carry2'], r);
    case 'zwalk': { const w = from(['zwalk', 'zwalk2', 'zwalk3', 'zdrag', 'zdrunk', 'zfrank', 'zdrunk', 'hurtwalk', 'zwalk'], r); return keepsUp(w, spd) ? w : p.q < 0.5 ? 'zdrunk' : 'zwalk'; }
    case 'zidle': return turn(pid, p, 14) < 0.45 ? 'zsway' : 'zidle';
    case 'zrun': return r < 0.5 ? 'zrun' : 'zrun2';
    case 'zattack': return r < 0.5 ? 'zattack' : 'zattack2';
    case 'hit': return r < 0.5 ? 'hit' : 'hit2';
    case 'idle': {
      const t = turn(pid, p, 16);
      if (st.role) return st.out && W.night > 0.55 && r < 0.5 ? 'torch' : from(['idle', 'idle2', 'idle3', 'armsX', 'idle4', 'lookabout'], t);
      if (st.fear > 0.35) return from(['lookabout', 'idle3', 'scared', 'idle2', r < 0.5 ? 'cry' : 'cry2'], t);
      if (st.out && (W.rainK || 0) > 0.4 && t < 0.4) return 'cold';
      if (p.old) return r < 0.35 ? 'idleold' : t < 0.5 ? 'idle2' : 'idle3';
      if (st.out && W.phase <= 1 && !p.kid) { if (t < 0.16) return 'phone'; if (t < 0.22) return 'smoke'; if (t < 0.28) return 'call2'; if (t < 0.34) return 'drink'; }
      return from(p.fem ? ['idlef', 'idle', 'idle3', 'armsX', 'idlef'] : ['idle', 'idle2', 'idle3', 'idle4', 'armsX'], h32(pid, (t * 1000) | 0));
    }
    case 'guardR': return turn(pid, p, 12) < 0.6 ? 'guardR' : 'aimR';
    case 'cower': return from(['cower', 'cower', 'scared', 'cower2'], r);
    case 'kneel': return from(['kneel', 'tend', 'cpr', 'kneel', 'tend'], r);
    case 'cry': return r < 0.5 ? 'cry' : 'cry2';
    case 'sitdown': return r < 0.5 ? 'sitdown' : 'sitdownB';
    case 'standup': return r < 0.5 ? 'standup' : 'standupB';
    case 'injured': return r < 0.65 ? 'injured' : 'sitfloor';
    case 'phone': return p.q < 0.8 ? 'phone' : 'point';
    case 'call': return r < 0.5 ? 'call' : 'call2';
    case 'shout': return from(['shout', 'point', 'traffic', 'wave', 'shout'], turn(pid, p, 5));
    case 'pushF': return r < 0.6 ? 'pushF' : 'push2';
    case 'dragB': return r < 0.6 ? 'dragB' : 'drag2';
    case 'talkA': { const t = turn(pid, p, 7); return W.phase >= 2 && t < 0.5 ? 'argueA' : t > 0.85 ? 'laugh' : t > 0.6 ? 'talkB' : 'talkA'; }
    case 'talkB': { const t = turn(pid, p, 7); return W.phase >= 2 && t < 0.5 ? 'argueB' : t > 0.9 ? 'laugh' : t > 0.55 ? 'idle3' : 'talkB'; }
    case 'sit': { const t = turn(pid, p, 15); return W.phase >= 2 && t < 0.3 ? 'sithead' : from(['sit', 'sitwait', 'sitchin', 'sitlean', 'sit'], t); }
    case 'sleep': return r < 0.5 ? 'sleep' : 'sleep2';
    case 'cook': return from(['cook', 'chop', 'cook', 'tidy'], turn(pid, p, 8));
    case 'wash': return from(['wash', 'washface', 'teeth', 'comb'], turn(pid, p, 9));
    case 'browse': return from(['browse', 'reachup', 'browse', 'reachhigh'], turn(pid, p, 7));
    case 'pace': return spd > 0.25 ? 'walk' : 'idle3';
    default: return name;
  }
}
// how somebody goes down, and how they get up again if they do
export const FALLS = [['death', 'dead', 'getup'], ['death2', 'dead2', 'getup2'], ['death3', 'dead3', 'getup3'], [null, 'dead', 'getup'], [null, 'deadF', 'getupF']];
export const fallOf = (pid) => { const r = h32(pid, 7); return r < 0.45 ? 0 : r < 0.75 ? 1 : 2; };
