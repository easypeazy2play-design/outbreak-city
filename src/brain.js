// Dice-roll decisions ("utility AI") for the people you are watching.
// Every ~1 s each brained person scores 2–4 concrete options from their stats, traits, needs, what they know
// and what is around them; the scores become percentages and a roll picks one. Low nerve under fear shrinks
// the list to the first thing that comes to mind. Everyone else in the city keeps the cheaper reflex AI.
import { W } from './state.js';
import { C, nearestPed, pedField, locName } from './city.js';
import { A, ST, MD, RO, V, FIELD, fields, customField, zgrid, grid, nearestDoor, startFlee, say, zombiesNear, civOut, kill, missPoint } from './sim.js';
import { P, track, ident, slotOf, insideOf, household, where, hf } from './persons.js';
import { addNoise } from './state.js';
import { winsOf } from './windows.js';
import { RAID } from './unrest.js';
import { fx_tracer, fx_spurt, fx_blood } from './render.js';
import { sfx } from './audio.js';
import { R, RI, clamp, pick } from './util.js';
import { AI, aiActive, enqueue, chat, parseJSON, SYS_PERSON } from './ai.js';
import { PHASES } from './state.js';
import { log as slog, digest, observe, bonds, bondWith, addBond, trust, relName, bondTruth, grow } from './story.js';

const ROLE_ID = (role) => (role === RO.COP ? 1 : role === RO.SWAT ? 2 : role === RO.SOLDIER ? 3 : 0);
const LABEL = {
  HIDE: 'STAY QUIET & HIDE', RUN: 'MAKE A RUN FOR IT', FAMILY: 'FIND FAMILY', CALL: 'CALL FAMILY', FIGHT: 'STAND & FIGHT', HELP: 'HELP THEM',
  CARRY: 'CARRY ON', WATCH: 'STOP AND WATCH', FREEZE: 'FREEZE', HOME: 'HEAD HOME', SCAV: 'SCAVENGE', BARR: 'BARRICADE & HOLD OUT',
  OPEN: 'OPEN THE DOOR', SHUT: 'KEEP THE DOOR SHUT', GROUP: 'JOIN A SAFE GROUP', HOLD: 'HOLD THE LINE', FALL: 'FALL BACK', DESERT: 'BREAK AND RUN', WAIT: 'WAIT IT OUT', DISTRACT: 'MAKE NOISE ELSEWHERE', TOGETHER: 'STAY TOGETHER', ALONE: 'GO OFF ALONE',
  BOARD: 'BOARD UP THE WINDOWS', BRACE: 'BRACE THE WINDOWS', DARK: 'KILL THE LIGHTS',
};
// gut order: what comes to mind first when there's no time to think
const INSTINCT = ['FREEZE', 'RUN', 'TOGETHER', 'HIDE', 'DISTRACT', 'ALONE', 'FIGHT', 'SHUT', 'BARR', 'HOME', 'FAMILY', 'CALL', 'HELP', 'OPEN', 'GROUP', 'SCAV', 'WATCH', 'CARRY', 'WAIT', 'HOLD', 'FALL', 'DESERT', 'BOARD', 'BRACE', 'DARK'];

const fieldCache = new Map();
function fieldToBuilding(b) {
  let f = fieldCache.get(b.id);
  if (!f) { const n = nearestPed(b.door.x, b.door.z); if (n < 0) return null; f = pedField([n]); fieldCache.set(b.id, f); if (fieldCache.size > 60) fieldCache.delete(fieldCache.keys().next().value); }
  return f;
}
export function resetBrains() { fieldCache.clear(); }

// ---------- per-person extra state ----------
function mind(p) {
  if (p.mind) return p.mind;
  const id = p.id, t = id.traits;
  const armed = id.role > 0 || (id.skill === 'shooting' && id.stats.skill >= 6 && hf(p.pid, 70) < 0.8) || (t.includes('ex-military') && hf(p.pid, 71) < 0.6);
  p.mind = {
    think: hf(p.pid, 72) * 1.2, know: 0, sup: 0.75 + hf(p.pid, 73) * 0.25, worry: 0, noise: 0,
    gun: armed && id.role === 0 ? RI(6, 24) : 0, opts: null, pick: null, roll: 0, choice: null, commitT: 0, decidedT: -99,
    with: -1, lastLogged: null, scared: 0, closeCalls: 0, called: {}, knownAt: {}, quiet: id.traits.includes('quiet') ? 1 : 0, minZd: 99, minZdT: -99,
  };
  return p.mind;
}
export function logLine(p, text, big = false) { slog(p, text, big); }

// ---------- reading the situation ----------
function senseStreet(i) {
  let zN = 0, zd = 1e9, zi = -1, attack = -1, hurt = -1;
  zgrid.query(A.x[i], A.z[i], 28, (j) => {
    if (A.st[j] !== ST.ZOMBIE) return;
    const d2 = (A.x[j] - A.x[i]) ** 2 + (A.z[j] - A.z[i]) ** 2; if (d2 > 784) return;
    zN++; if (d2 < zd) { zd = d2; zi = j; }
    const t = A.tgt[j]; if (t >= 0 && t !== i && A.st[t] === ST.ALIVE && A.role[t] === RO.CIV && d2 < 400) attack = t;
  });
  grid.query(A.x[i], A.z[i], 14, (j) => { if (j !== i && A.st[j] === ST.ALIVE && A.role[j] === RO.CIV && (A.mode[j] === MD.INJ || A.downT[j] > 0)) hurt = j; });
  let loud = 0;
  for (const n of W.noises) { if (!n.scary) continue; const d2 = (n.x - A.x[i]) ** 2 + (n.z - A.z[i]) ** 2; if (d2 < n.r * n.r) loud = Math.max(loud, 1 - Math.sqrt(d2) / n.r); }
  return { zN, zd: Math.sqrt(zd), zi, attack, hurt, loud };
}
function familyState(p) {
  const out = [];
  for (const pid of household(p.pid).slice(0, 4)) {
    const q = P.get(pid);
    const j = slotOf(pid, A);
    let st = 'unknown', x, z, b = -1;
    if (j >= 0) { st = A.st[j] === ST.ALIVE ? 'out' : A.st[j] === ST.ZOMBIE ? 'turned' : 'dead'; x = A.x[j]; z = A.z[j]; }
    else if (q && (q.gone)) st = 'safe';
    else if (q && (q.diedAt || q.turnedAt)) st = 'dead';
    else { b = insideOf(pid); if (b >= 0) { st = 'inside'; const bb = C.buildings[b]; x = bb.door.x; z = bb.door.z; } }
    out.push({ pid, st, x, z, b, age: ident(pid).age });
  }
  return out;
}

// ---------- scoring ----------
function optionsFor(p, i, inB) {
  const m = mind(p), id = p.id, s = p.st, t = id.traits;
  const fear = i >= 0 ? clamp(Math.max(A.fear[i], A.panic[i] * 0.8), 0, 1) : clamp(m.scared, 0, 1);
  const nerve = s.nerve, fit = s.fitness, emp = s.empathy;
  const o = [];
  const add = (key, score, data) => o.push({ key, label: LABEL[key], score, data });
  const fam = familyState(p);
  const famOut = fam.filter((f) => f.st === 'out' || f.st === 'inside');
  const kids = fam.some((f) => f.age < 16 && f.st !== 'safe' && f.st !== 'dead');
  m.worry = clamp(m.worry + (W.phase >= 2 ? 0.01 : 0) * (fam.length ? 1 : 0) * (kids ? 2 : 1), 0, 1);
  if (i >= 0 && A.role[i] !== RO.CIV) {
    // responders: orders vs. instinct
    const sn = senseStreet(i);
    add('HOLD', 4 + nerve * 0.35 - fear * 2 + (W.lethal ? 0.5 : 0));
    if (sn.zN > 3 || A.hp[i] < 60) add('FALL', 1 + fear * 3 + (10 - nerve) * 0.15 + (A.hp[i] < 60 ? 1.5 : 0) + sn.zN * 0.08);
    if (W.phase >= 4 && fear > 0.5 && nerve <= 5) add('DESERT', -1 + fear * 3 + (10 - nerve) * 0.3 + (t.includes('selfish') ? 1.5 : 0));
    if (sn.hurt >= 0 || sn.attack >= 0) add('HELP', emp * 0.4 + nerve * 0.2 - fear, { v: sn.attack >= 0 ? sn.attack : sn.hurt });
    return { o, fear, sn };
  }
  if (inB >= 0) {
    // indoors
    const b = C.buildings[inB];
    const danger = b.inf > 0, knock = b.knock > 0 && !danger, threat = b.bang > 0 || W.phase >= 3;
    m.sup = clamp(m.sup - 0.0016 * (1 + b.occ / 60) * (1 + (W.heatK || 0) * 0.8), 0, 1);
    add('HIDE', 2 + fear * 3 + (t.includes('quiet') ? 1 : 0) + (W.phase >= 3 ? 1 : 0) - (t.includes('claustrophobic') ? 1.5 : 0) - (danger ? 2 : 0));
    if (threat && b.dst === 0 && b.barr < 1) add('BARR', 1.5 + nerve * 0.25 + fear * 1.5 + (t.includes('handy') || id.skill === 'fixing' ? 1.2 : 0) + (b.bang > 0 ? 2 : 0));
    // the windows: nail boards across (loud, strong), jam furniture against them (quiet), or do nothing
    const ws = b.dst === 0 && threat ? winsOf(b).filter((w) => !w.brace && w.planks < w.maxPl && (w.plan === null || w.plan === 'leave')) : [];
    if (ws.length && !danger) {
      const loud = zombiesNear((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 30);
      add('BOARD', 1 + nerve * 0.2 + (t.includes('handy') || id.skill === 'fixing' ? 1.5 : 0) - loud * 0.25 + (ws.some((w) => w.st === 1) ? 1.5 : 0));
      add('BRACE', 1 + fear * 1.5 + (t.includes('quiet') ? 1 : 0) + loud * 0.15 + (ws.some((w) => w.bang > 0) ? 1.5 : 0));
    }
    if (W.night > 0.5 && !b.dark && b.dst === 0 && threat) add('DARK', 0.5 + fear * 2 + (t.includes('quiet') ? 1 : 0) - (t.includes('claustrophobic') ? 1 : 0));
    add('RUN', -0.5 + (danger ? 4 + (10 - nerve) * 0.2 : 0) + (1 - m.sup) * 4 + (W.evacOn ? 1.5 : 0) + (t.includes('claustrophobic') ? 1.5 : 0) + fit * 0.15 - (zombiesNear(b.door.x, b.door.z, 25) * 0.25) - (t.includes('stubborn') ? 2 : 0) - (id.age < 13 ? 2.5 : 0));
    if (m.sup < 0.6) add('SCAV', (1 - m.sup) * 4 - fear * 0.8 + (id.skill === 'stealth' ? 0.6 : 0));
    if (famOut.length && m.worry > 0.25 && id.age >= 13) add('FAMILY', m.worry * 4 * (0.5 + emp / 10) + (kids ? 2 : 0) - fear * 2.2 - (danger ? 0 : 0.5));
    if (fam.length && m.worry > 0.2 && W.phase < 5 && !(W.t - (m.calledT ?? -99) < 25)) add('CALL', 1 + m.worry * 3);
    if (knock) { add('OPEN', emp * 0.45 + (t.includes('caretaker') ? 1.5 : 0) - fear * 2 - (t.includes('selfish') ? 2 : 0)); add('SHUT', fear * 3 + (10 - emp) * 0.25 + (b.inf > 0 ? 2 : 0)); }
    if (danger && m.gun > 0) add('FIGHT', nerve * 0.45 + (t.includes('reckless') ? 1.5 : 0) - fear * 1.5);
    return { o, fear, b };
  }
  // out on the street
  const sn = senseStreet(i);
  m.sup = clamp(m.sup - 0.0006, 0, 1);
  if (sn.zN || sn.loud > 0.3 || W.phase >= 1 && sn.loud > 0) m.know = Math.max(m.know, sn.attack >= 0 || sn.zd < 12 || W.phase >= 3 ? 2 : 1);
  if (W.phase >= 3) m.know = 2;
  const close = sn.zd < 10, near = sn.zd < 25;
  const door = nearestDoor(A.x[i], A.z[i], 60, i);
  if (m.know < 2 && !close) add('CARRY', 3.5 + (m.know === 0 ? 2.5 : 0) - fear * 4 - sn.loud * 2);
  if (door) add('HIDE', 1 + m.quiet * 0.6 + fear * 3.2 + (near ? 1.5 : 0) + (10 - nerve) * 0.2 + (t.includes('quiet') ? 0.8 : 0) - (t.includes('claustrophobic') ? 2 : 0) + (m.know === 2 ? 0.8 : 0), { b: door.id });
  add('RUN', 0.5 + fear * 2.4 + fit * 0.3 + (W.evacOn ? 1.5 : 0) + (m.know === 2 ? 1 : 0) + (close ? 1.5 : 0) - (t.includes('bad heart') || t.includes('asthmatic') ? 1.5 : 0) - (t.includes('stubborn') ? 1 : 0));
  if (fear > 0.55 && nerve <= 5) add('FREEZE', (10 - nerve) * 0.35 * fear + (close ? 1 : 0) - 1.2);
  if (sn.attack >= 0 && m.know < 2 && !close) add('WATCH', 1.8 + (10 - emp) * 0.12 - fear * 2.2);
  if ((sn.attack >= 0 || sn.hurt >= 0)) add('HELP', -0.5 + emp * 0.45 + nerve * 0.2 - fear * 2.4 + (id.skill === 'medicine' ? 1.5 : 0) - (t.includes('selfish') ? 3 : 0), { v: sn.attack >= 0 ? sn.attack : sn.hurt });
  if (m.gun > 0 && sn.zN) add('FIGHT', -1 + nerve * 0.55 + id.stats.skill * 0.15 + (t.includes('reckless') ? 1.5 : 0) + (t.includes('ex-military') ? 1 : 0) - fear * 1.8 + (close ? 1 : 0), { z: sn.zi });
  const home = id.home >= 0 ? C.buildings[id.home] : null;
  if (home && home.door && !home.collapsed && home.inf === 0 && id.age >= 11) {
    const dh = Math.hypot(home.door.x - A.x[i], home.door.z - A.z[i]);
    if (dh > 25 && dh < 900) add('HOME', 1 + m.know * 1.2 + m.worry * 2 + (kids ? 1.5 : 0) - fear * 1.2 - dh / 500 + (t.includes('has a dog') ? 1.2 : 0), { b: home.id });
  }
  // family right there in sight: everything else can wait
  const seen = fam.find((f) => f.st === 'out' && Math.hypot(f.x - A.x[i], f.z - A.z[i]) < 35 && !(m.met && m.met[f.pid]));
  if (seen) add('FAMILY', 6 + emp * 0.2 - fear * 0.8, { f: seen });
  const fam1 = seen ? [] : famOut.filter((f) => f.x !== undefined && Math.hypot(f.x - A.x[i], f.z - A.z[i]) < 900);
  if (fam1.length && m.worry > 0.25 && id.age >= 13) add('FAMILY', m.worry * 4 * (0.5 + emp / 10) + (kids ? 2 : 0) - fear * 1.6, { f: fam1[0] });
  if (fam.length && m.worry > 0.3 && W.phase < 5 && !close && !(W.t - (m.calledT ?? -99) < 25)) add('CALL', 0.8 + m.worry * 2.5 - fear * 1.2);
  const strong = (W.strong || []).filter((s2) => !s2.fallen && !s2.done && Math.hypot(s2.b.door.x - A.x[i], s2.b.door.z - A.z[i]) < 500);
  if (strong.length && m.know === 2) add('GROUP', 1.5 + (10 - nerve) * 0.15 + emp * 0.1 - fear * 0.5, { b: strong[0].b.id });
  // reunited: stick with them
  if (m.with >= 0) {
    const j = slotOf(m.with, A);
    if (j >= 0 && A.st[j] === ST.ALIVE && (A.x[j] - A.x[i]) ** 2 + (A.z[j] - A.z[i]) ** 2 < 60 * 60) add('TOGETHER', 4.5 + emp * 0.2 - (t.includes('loner') ? 2 : 0), { j });
    else if (j < 0 || A.st[j] !== ST.ALIVE) m.with = -1;
  }
  // bitten and aware of it
  if (A.bite[i] > 0) {
    if (famOut.length) for (const q of o) if (q.key === 'FAMILY') q.score += 2.5;
    add('ALONE', -1 + emp * 0.45 + (A.hid[i] ? -1 : 1) - (t.includes('selfish') ? 3 : 0) + (W.phase >= 3 ? 1 : 0));
    for (const q of o) if (q.key === 'RUN' && A.hid[i]) q.score -= 1; // checkpoints check for bites
  }
  // clever ones use the dead's ears against them
  if (m.know === 2 && sn.zN >= 2 && sn.zd > 6 && sn.zd < 30) {
    const smart = (['stealth', 'fixing', 'driving'].includes(id.skill) ? id.stats.skill * 0.25 : 0) + (t.includes('ex-military') ? 1 : 0) + m.quiet * 0.5;
    add('DISTRACT', -1.5 + smart + nerve * 0.3 + Math.min(2, sn.zN * 0.15) - fear * 1.2, { zi: sn.zi });
  }
  if (m.sup < 0.4 && door && !near) add('SCAV', (1 - m.sup) * 3.5 - fear * 1.5, { b: door.id });
  return { o, fear, sn };
}

function rollDice(p, ctx) {
  const m = mind(p), s = p.st;
  // whatever they're already doing has momentum; switching costs something (more for steady people)
  if (m.choice) for (const q of ctx.o) if (q.key === m.choice) q.score += 1.2 + s.nerve * 0.12;
  let o = ctx.o.filter((q) => isFinite(q.score));
  if (!o.length) return null;
  // the panicked low-nerve mind only gets to the first ideas that pop up
  const n = clamp(Math.round(1 + s.nerve / 3.2 + (1 - ctx.fear) * 1.6), 1, 4);
  if (ctx.fear > 0.6 && s.nerve <= 5) o.sort((a, b) => INSTINCT.indexOf(a.key) - INSTINCT.indexOf(b.key));
  else o.sort((a, b) => b.score - a.score);
  o = o.slice(0, n);
  // even a frozen mind has a second thought
  if (o.length === 1 && ctx.o.length > 1) o.push(ctx.o.filter((q) => q !== o[0]).sort((a, b) => b.score - a.score)[0]);
  const T = 1.15;
  const mx = Math.max(...o.map((q) => q.score));
  let sum = 0; for (const q of o) { q.w = Math.exp((q.score - mx) / T); sum += q.w; }
  for (const q of o) q.pct = Math.round((q.w / sum) * 100);
  o.sort((a, b) => b.pct - a.pct);
  const r = Math.random(); let acc = 0, pick2 = o[o.length - 1];
  for (const q of o) { acc += q.w / sum; if (r <= acc) { pick2 = q; break; } }
  m.opts = o; m.pick = pick2; m.roll = r; m.decidedT = W.t;
  return pick2;
}

// ---------- doing it ----------
function goTo(i, b) {
  const f = fieldToBuilding(b);
  if (!f) { A.mode[i] = MD.HIDE; A.tgt[i] = b.id; return; }
  customField.set(i, { f, b: b.id });
  A.mode[i] = MD.WALK; A.field[i] = FIELD.CUSTOM; A.nd[i] = -1; A.pv[i] = -1;
}
function act(p, i, inB, c, resume = false) {
  const m = mind(p), id = p.id, key = c.key;
  if (resume) { const keep = m.commitT; actBody(p, i, inB, c); m.commitT = keep; if (i >= 0) A.lock[i] = keep - W.t; return; }
  actBody(p, i, inB, c, true);
}
function actBody(p, i, inB, c, fresh = false) {
  const m = mind(p), id = p.id, key = c.key;
  if (fresh) m.choice = key;
  m.choice = key; m.commitT = W.t + ({ CARRY: R(10, 18), WATCH: R(6, 10), FREEZE: R(3, 5), CALL: 6, HELP: R(6, 9), FIGHT: R(6, 10), FALL: 8, HOLD: R(8, 14), RUN: R(14, 24), HIDE: R(14, 24) }[key] || R(12, 22));
  m.fighting = key === 'FIGHT';
  if (i >= 0 && A.role[i] !== RO.CIV) {
    if (key === 'FALL') { const a = A.h[i] + Math.PI; A.ovr[i] = 6; A.ogx[i] = A.x[i] + Math.sin(a) * 14; A.ogz[i] = A.z[i] + Math.cos(a) * 14; say(i, pick(['Falling back!', 'Moving back!', 'I need space!']), 1.4); }
    else if (key === 'HELP' && c.data && c.data.v >= 0) { A.ovr[i] = 5; A.ogx[i] = A.x[c.data.v]; A.ogz[i] = A.z[c.data.v]; say(i, 'Hang on, I got you!', 1.4); }
    else if (key === 'DESERT') {
      // throws it all away: off the radio, out of the line, running
      A.unit[i] = -1; A.role[i] = RO.CIV; A.weap[i] = 1; A.shield[i] = 0; p.deserted = true; m.gun = A.ammo[i] || 6;
      startFlee(i, A.x[i] - Math.sin(A.h[i]) * 5, A.z[i] - Math.cos(A.h[i]) * 5); A.panic[i] = 1;
      say(i, pick(['I\'m done! I\'m done!', 'Screw this!', 'I can\'t, I can\'t!']), 1.8);
    }
    return;
  }
  if (inB >= 0) {
    const b = C.buildings[inB];
    if (key === 'BARR') { b.barr = Math.min(1, b.barr + 0.25); m.noise = 0.5; }
    else if (key === 'BOARD' || key === 'BRACE') { for (const w of winsOf(b)) if (!w.brace && w.planks < w.maxPl && (w.plan === null || w.plan === 'leave')) w.plan = key === 'BOARD' ? 'board' : 'brace'; m.noise = key === 'BOARD' ? 0.8 : 0.2; }
    else if (key === 'DARK') { b.dark = true; }
    else if (key === 'SCAV') { m.sup = clamp(m.sup + R(0.1, 0.3) * (b.scav === undefined ? 1 : b.scav), 0, 1); b.scav = Math.max(0.2, (b.scav ?? 1) - 0.15); m.noise = 0.3; }
    else if (key === 'OPEN') { b.letIn = W.t + 6; }
    else if (key === 'SHUT') { b.keepShut = W.t + 10; }
    else if (key === 'CALL') callFamily(p);
    else if (key === 'RUN' || key === 'FAMILY') {
      // step out of the door as themselves
      if (b.occ > 0) {
        for (const bd of bonds(p)) { if (insideOf(bd.pid) === inB) { const q = P.get(bd.pid); if (q && bd.rel === 'family' && C.buildings[inB].inf > 0) trust(q, p.pid, -3, `${p.id.first} ran and left us inside.`); } }
        b.occ--; where.set(p.pid, { b: -1 });
        const j = civOut(b, key === 'RUN' ? 0.7 : 0.4, p.pid);
        if (j >= 0) { A.brain[j] = 1; A.lock[j] = 6; if (key === 'RUN') { A.mode[j] = MD.EXIT; A.field[j] = W.evacOn && fields.evac ? FIELD.EVAC : FIELD.EXIT; if (A.field[j] === FIELD.EVAC) A.mode[j] = MD.EVAC; } m.pendingFam = key === 'FAMILY'; }
        else b.occ++;
      }
    }
    m.noise = key === 'HIDE' ? 0.03 : m.noise;
    return;
  }
  // street
  A.lock[i] = m.commitT - W.t;
  const d = c.data || {};
  switch (key) {
    case 'CARRY': A.mode[i] = MD.WALK; A.field[i] = FIELD.NONE; break;
    case 'HIDE': case 'SCAV': A.mode[i] = MD.HIDE; A.tgt[i] = d.b; p.scavenging = key === 'SCAV'; break;
    case 'GROUP': case 'HOME': goTo(i, C.buildings[d.b]); break;
    case 'RUN': {
      if (W.evacOn && fields.evac) { A.mode[i] = MD.EVAC; A.field[i] = FIELD.EVAC; } else { A.mode[i] = MD.EXIT; A.field[i] = FIELD.EXIT; }
      A.nd[i] = -1; A.panic[i] = Math.max(A.panic[i], 0.5); break;
    }
    case 'FREEZE': A.mode[i] = MD.IDLE; A.tm[i] = m.commitT - W.t; A.panic[i] = 1; if (Math.random() < 0.5) say(i, pick(['No no no no…', 'Oh God…', '…']), 1.5); break;
    case 'WATCH': A.mode[i] = MD.WATCH; A.tm[i] = m.commitT - W.t; if (d.v >= 0) { A.gx[i] = A.x[d.v]; A.gz[i] = A.z[d.v]; } break;
    case 'HELP': if (d.v >= 0) {
      A.mode[i] = MD.HELP; A.tgt[i] = d.v; A.tm[i] = m.commitT - W.t; say(i, pick(['Hey! Get off them!', 'I\'m coming!', 'Hold on!']), 1.5);
      // whoever they went back for will remember it
      if (!m.helped) { m.helped = 1; grow(p, 'empathy', 1, 'went back for a stranger'); }
      if (A.pid[d.v] >= 0) { const v = track(A.pid[d.v]); const bd = addBond(v, p.pid, 'saved them', 5); trust(v, p.pid, 3, `A stranger, ${p.id.first} ${p.id.last}, came back for me.`); addBond(p, A.pid[d.v], 'helped', 5); }
    } break;
    case 'FIGHT': A.mode[i] = MD.IDLE; A.tm[i] = m.commitT - W.t; A.weap[i] = 1; if (Math.random() < 0.4) say(i, pick(['Come on then!', 'Stay back!', 'Not today!']), 1.4); break;
    case 'FAMILY': {
      const f = d.f;
      if (f && f.b >= 0) goTo(i, C.buildings[f.b]);
      else if (f) { const j = slotOf(f.pid, A); if (j >= 0) { A.mode[i] = MD.HELP; A.tgt[i] = j; A.tm[i] = m.commitT - W.t; } }
      break;
    }
    case 'DISTRACT': distract(p, i); break;
    case 'TOGETHER': if (d.j >= 0) { A.mode[i] = MD.HELP; A.tgt[i] = d.j; A.tm[i] = m.commitT - W.t; } break;
    case 'ALONE': { const a = Math.random() * 6.28; A.mode[i] = MD.FLEE; A.gx[i] = A.x[i] + Math.sin(a) * 4; A.gz[i] = A.z[i] + Math.cos(a) * 4; A.tm[i] = 6; p.wentAlone = true; break; }
    case 'CALL': A.mode[i] = MD.WATCH; A.tm[i] = 5; A.gx[i] = A.x[i] + Math.sin(A.h[i]); A.gz[i] = A.z[i] + Math.cos(A.h[i]); callFamily(p); break;
  }
}
// set off a car alarm, or throw something across the street, away from where they'll go
function distract(p, i) {
  const m = mind(p);
  let car = null, bd = 40 * 40;
  for (const v of V) {
    if (v.state === 'gone' || v.state === 'air' || v.kind === 'bus' || v.unit >= 0) continue;
    const d = (v.x - A.x[i]) ** 2 + (v.z - A.z[i]) ** 2;
    if (d > 14 * 14 && d < bd) { bd = d; car = v; }
  }
  if (car) {
    car.alarm = 45;
    sfx('window', car.x, car.z, 0.7);
    m.distractRes = `Smashed a car window on ${locName(car.x, car.z)} to set the alarm off.`;
  } else {
    const zx = m.zi >= 0 ? A.x[m.zi] : A.x[i], zz = m.zi >= 0 ? A.z[m.zi] : A.z[i];
    const a = Math.atan2(zx - A.x[i], zz - A.z[i]) + R(-0.9, 0.9);
    const tx = A.x[i] + Math.sin(a) * 30, tz = A.z[i] + Math.cos(a) * 30;
    W.noises.push({ x: tx, z: tz, r: 70, ttl: 3, scary: 0, kind: 'thrown' });
    sfx('window', tx, tz, 0.6);
    m.distractRes = 'Threw a bottle across the street to pull them away.';
  }
  A.mode[i] = MD.IDLE; A.tm[i] = 2.5; m.commitT = W.t + 3;
  p.distracts = (p.distracts || 0) + 1;
  if (p.distracts === 2) grow(p, 'skill', 1, 'learned to work the noise');
}
function callFamily(p) {
  const m = mind(p);
  m.calledT = W.t; m.lastCallT = W.t;
  const fam = familyState(p);
  const reach = fam.filter((f) => f.st === 'out' || f.st === 'inside' || f.st === 'safe');
  const net = W.phase >= 5 ? 0.25 : W.phase >= 4 ? 0.55 : 0.85;
  if (reach.length && Math.random() < net) {
    const f = reach[0], q = ident(f.pid);
    m.worry = Math.max(0, m.worry - 0.45);
    m.callRes = `${q.first} picked up: ${f.st === 'inside' ? `hiding at ${locName(f.x, f.z)}` : f.st === 'safe' ? 'made it out' : `out near ${locName(f.x, f.z)}`}.`;
  } else {
    m.worry = Math.min(1, m.worry + 0.15);
    const q = fam.length ? ident(fam[0].pid) : null;
    m.callRes = q ? (W.phase >= 4 ? `Network busy. Couldn't reach ${q.first}.` : `${q.first} didn't answer.`) : 'Nobody to call.';
  }
}

// ---------- armed civilians shoot (loud!) ----------
function fightTick(p, i, dt) {
  const m = mind(p);
  if (!m.fighting || m.gun <= 0 || A.st[i] !== ST.ALIVE) return;
  m.shotCd = (m.shotCd || 0) - dt;
  let t = -1, bd = 400;
  zgrid.query(A.x[i], A.z[i], 20, (j) => { if (A.st[j] !== ST.ZOMBIE) return; const d2 = (A.x[j] - A.x[i]) ** 2 + (A.z[j] - A.z[i]) ** 2; if (d2 < bd) { bd = d2; t = j; } });
  if (t < 0) return;
  A.tgt[i] = t; A.h[i] = Math.atan2(A.x[t] - A.x[i], A.z[t] - A.z[i]);
  if (m.shotCd > 0) return;
  m.shotCd = R(0.7, 1.3); m.gun--; A.fireT[i] = 0.24;
  const hit = Math.random() < 0.45 + p.st.skill * 0.045 - (A.fear[i] * 0.15);
  const mp = hit ? [A.x[t], A.z[t]] : missPoint(A.x[i], A.z[i], A.x[t], A.z[t]);
  fx_tracer(A.x[i], A.z[i], mp[0], mp[1], 1, 0.8, 0.45);
  sfx('pistol', A.x[i], A.z[i], 0.9);
  addNoise(A.x[i], A.z[i], 130, 1.2); W.shotRate = (W.shotRate || 0) + 1; m.noise = 1;
  if (hit) {
    const k0 = m.kills || 0;
    fx_spurt(A.x[t], A.z[t]); if (Math.random() < 0.3 + p.st.skill * 0.04) { kill(t, 'headshot', true); m.kills = k0 + 1; } else { A.hp[t] -= 35; A.stun[t] = 0.25; if (A.hp[t] <= 0) { kill(t, 'shot'); m.kills = k0 + 1; } }
    if (m.kills > k0) { if (m.kills === 1) slog(p, 'Put one of them down. Hands shaking.', true); if (m.kills % 3 === 0) { grow(p, 'nerve', 1, `${m.kills} of them down`); if (p.id.skill === 'shooting') grow(p, 'skill', 1, 'steadier aim'); } }
  }
  if (m.gun === 0) { logLine(p, 'Out of bullets.', true); say(i, 'I\'m out!', 1.4); m.fighting = false; m.commitT = 0; }
}

// ---------- main ----------
function decisionText(p, c, m) {
  const pct = `(${c.pct}%)`;
  return `Chose “${LABEL[c.key].toLowerCase().replace(/^./, (x) => x.toUpperCase())}” ${pct}.`;
}
export function think(p, dt) {
  if (p.turnedAt || p.diedAt || p.gone) return; // the dead don't decide anything
  const m = mind(p);
  const i = slotOf(p.pid, A);
  if (i >= 0 && RAID.has(i)) return; // running with a crew now: the crew decides
  const inB = i < 0 ? insideOf(p.pid) : -1;
  if (i >= 0 && A.st[i] !== ST.ALIVE) return;
  if (i < 0 && inB < 0) return;
  if (i >= 0 && A.entT[i] > 0) return;
  if (p.inB >= 0 && inB >= 0 && p.scavenging) { m.sup = clamp(m.sup + 0.35, 0, 1); p.scavenging = false; logLine(p, `Found food and water inside ${locName(C.buildings[inB].door.x, C.buildings[inB].door.z)}.`); }
  // noise they make right now
  if (i >= 0) {
    const sp = Math.hypot(A.vx[i], A.vz[i]);
    m.noise = m.fighting ? 1 : (A.panic[i] > 0.9 ? 0.6 : sp > 2.5 ? 0.35 : sp > 0.4 ? 0.1 : 0.03) * (1 - m.quiet * 0.22);
    if (m.noise > 0.15) W.noises.push({ x: A.x[i], z: A.z[i], r: 8 + m.noise * 34, ttl: 1, scary: 0, kind: 'voice' });
    // close calls teach people to keep their heads down
    const sn0 = senseStreet(i); m.zi = sn0.zi;
    if (sn0.zd < 2.6) { m.minZd = sn0.zd; m.minZdT = W.t; }
    else if (m.minZd < 2.6 && sn0.zd > 14 && W.t - m.minZdT < 15 && A.bite[i] <= 0) {
      m.minZd = 99; m.closeCalls++;
      if (m.quiet < 3) m.quiet++;
      if (p.verbose) logLine(p, m.quiet >= 2 ? 'Another close call. Moving slower, staying quieter now.' : 'Close call. One of them got within arm\'s reach. Learned to keep quiet.', true);
      if (m.closeCalls % 2 === 1) grow(p, 'nerve', 1, 'survived a close call');
    } else if (W.t - m.minZdT > 15) m.minZd = 99;
  }
  if (inB >= 0) m.scared = clamp(m.scared * 0.97 + (C.buildings[inB].inf > 0 ? 0.3 : 0) + (C.buildings[inB].bang > 0 ? 0.08 : 0) + (W.phase >= 3 ? 0.02 : 0), 0, 1);
  const committed = W.t < m.commitT;
  const ctx = optionsFor(p, i, inB);
  m.lastFear = ctx.fear;
  if (ctx.fear > 0.85) { m.terrorT = (m.terrorT || 0) + 1.2; if (m.terrorT > 90 && p.st.nerve <= 5) { m.terrorT = 0; grow(p, 'nerve', -1, 'too long without a moment to breathe'); } } else m.terrorT = 0;
  ctx.i = i; ctx.inB = inB;
  if (p.keep || p.verbose) { observe(p, ctx); reunions(p, i, inB); }
  // a new danger breaks commitment: something close that the current plan doesn't handle
  const urgent = ctx.sn && ctx.sn.zd < 7 && !['RUN', 'HIDE', 'FIGHT', 'FREEZE', 'FALL', 'DESERT', 'HOLD', 'DISTRACT'].includes(m.choice) && W.t - m.decidedT > 8;
  const knock = inB >= 0 && C.buildings[inB].knock > 0 && !['OPEN', 'SHUT'].includes(m.choice) && W.t - m.decidedT > 4;
  const famSeen = m.choice !== 'FAMILY' && m.choice !== 'TOGETHER' && ctx.o.some((q) => q.key === 'FAMILY' && q.data && q.data.f && q.score >= 4.5);
  if (committed && !urgent && !knock && !famSeen) { if (i >= 0) A.lock[i] = m.commitT - W.t; return; }
  const c = rollDice(p, ctx);
  if (!c) return;
  aiAsk(p, i, inB, ctx);
  const changed = c.key !== m.lastLogged || W.t - (m.lastLogT || -99) > 90;
  act(p, i, inB, c);
  if (changed && p.verbose && ctx.o.length > 1 && !(c.key === 'CARRY' && m.lastLogged === undefined)) {
    let extra = '';
    if (c.key === 'CALL' && m.callRes) extra = ' ' + m.callRes;
    if (c.key === 'DISTRACT' && m.distractRes) extra = ' ' + m.distractRes;
    if (c.key === 'HOME' || c.key === 'GROUP') extra = ` Heading for ${locName(C.buildings[c.data.b].door.x, C.buildings[c.data.b].door.z)}.`;
    logLine(p, decisionText(p, c, m) + extra, c.pct < 50 || ['RUN', 'FAMILY', 'FIGHT', 'DESERT', 'OPEN', 'SHUT', 'HELP'].includes(c.key));
    m.lastLogged = c.key; m.lastLogT = W.t;
  } else if (!changed) { /* same plan again */ }
  if (c.key === 'CALL' && m.callRes && p.verbose && changed) {} // already appended
}

// ---------- an AI model making the call (optional; the dice decision stands until it answers) ----------
const ROLEW = ['civilian', 'police officer', 'SWAT officer', 'soldier (National Guard)'];
function describe(p, i, inB, ctx, opts) {
  const id = p.id, s = p.st, m = mind(p);
  const lines = [];
  lines.push(`${id.name}, ${id.age}, ${id.job || 'no job'}. ${ROLEW[id.role] || 'civilian'}. Traits: ${(id.traits || []).join(', ') || 'none'}.`);
  lines.push(`Nerve ${s.nerve}/10, fitness ${s.fitness}/10, empathy ${s.empathy}/10, skill ${s.skill}/10.`);
  lines.push(`Time ${Math.floor(W.clock / 3600)}:${String(Math.floor(W.clock / 60) % 60).padStart(2, '0')}${W.night > 0.5 ? ' (night)' : ''}. City status: ${PHASES[W.phase].name} — ${PHASES[W.phase].sub}.`);
  if (i >= 0) {
    const sn = ctx.sn || {};
    lines.push(`On the street near ${locName(A.x[i], A.z[i])}. Health ${Math.round(A.hp[i])}%.${A.bite[i] > 0 ? ' BITTEN (feels feverish).' : ''}`);
    lines.push(`Infected within 28 m: ${sn.zN || 0}${sn.zN ? `, nearest ${Math.round(sn.zd)} m` : ''}.${sn.attack >= 0 ? ' Someone nearby is being attacked.' : ''}${sn.hurt >= 0 ? ' An injured person is close by.' : ''}${sn.loud > 0.3 ? ' Gunfire/screaming close.' : ''}`);
  } else if (inB >= 0) {
    const b = C.buildings[inB];
    lines.push(`Inside ${b.name || 'a building'} near ${locName(b.door.x, b.door.z)} with about ${Math.max(0, (b.occ | 0) - 1)} others. Barricade ${Math.round(b.barr * 100)}%.${b.inf > 0 ? ` ${b.inf} INFECTED ARE INSIDE.` : ''}${b.bang > 0 ? ' Something is pounding on the door.' : ''}`);
  }
  lines.push(`Fear ${Math.round(ctx.fear * 100)}%. Food/water ${Math.round(m.sup * 100)}%.${m.choice ? ` Current plan: ${LABEL[m.choice].toLowerCase()}.` : ''}`);
  const mx = Math.max(...opts.map((q) => q.score)); let sum = 0; const w = opts.map((q) => { const e = Math.exp((q.score - mx) / 1.15); sum += e; return e; });
  lines.push('Options (KEY: what it means — how likely this person would be to do it):');
  opts.forEach((q, k) => lines.push(`${q.key}: ${LABEL[q.key].toLowerCase()} — ${Math.round((w[k] / sum) * 100)}%`));
  return lines.join('\n');
}
const AIP = [0, 0, 0]; // pending requests: civilians, responders, followed
function aiAsk(p, i, inB, ctx) {
  if (!aiActive()) return;
  try { aiAsk2(p, i, inB, ctx); } catch (e) { mind(p).aiPending = false; }
}
function aiAsk2(p, i, inB, ctx) {
  const m = mind(p);
  if (m.aiPending || W.t - (m.aiT || -99) < 8) return;
  const follow = p.pid === W.followPid, resp = i >= 0 && A.role[i] !== RO.CIV;
  if (follow ? !AI.follow : resp ? !AI.cops : !AI.civs) return;
  const cat = follow ? 2 : resp ? 1 : 0;
  if (AIP[cat] >= [8, 5, 1][cat]) return;
  const opts = ctx.o.filter((q) => isFinite(q.score));
  if (opts.length < 2) return;
  const text = describe(p, i, inB, ctx, opts), asked = W.t;
  m.aiPending = true; m.aiT = W.t; AIP[cat]++;
  const ok = enqueue(follow ? 3 : resp ? 2 : 1, 'p' + p.pid, async () => {
    let r = null;
    try { r = parseJSON(await chat(SYS_PERSON, text, 160)); } finally { m.aiPending = false; AIP[cat] = Math.max(0, AIP[cat] - 1); }
    if (follow) { m.aiNote = r ? null : 'no answer (using dice)'; }
    if (!r || !r.choice || W.t - asked > 30 || p.diedAt || p.turnedAt || p.gone) return;
    const q = opts.find((o) => o.key === String(r.choice).toUpperCase().trim()); if (!q) return;
    const i2 = slotOf(p.pid, A), inB2 = i2 < 0 ? insideOf(p.pid) : -1;
    if (i2 >= 0 && A.st[i2] !== ST.ALIVE) return;
    if (q.key !== m.choice) act(p, i2, inB2, q);
    m.pick = q; m.aiChoice = q.key; m.aiThought = r.thought ? String(r.thought).slice(0, 160) : ''; m.aiSay = r.say ? String(r.say).slice(0, 90) : ''; m.aiAt = W.t; m.aiNote = null;
    if (r.say && i2 >= 0) say(i2, String(r.say).slice(0, 90), 2.8);
    if ((p.verbose || follow) && (r.thought || q.key !== m.lastLogged)) { logLine(p, `[AI] ${r.thought ? `“${String(r.thought).slice(0, 140)}” ` : ''}→ ${LABEL[q.key].toLowerCase()}.`, q.key !== m.lastLogged); m.lastLogged = q.key; m.lastLogT = W.t; }
  }, () => { m.aiPending = false; AIP[cat] = Math.max(0, AIP[cat] - 1); });
  if (!ok) { m.aiPending = false; AIP[cat]--; }
}

// who gets a brain: followed/featured people, and whoever is near the camera when zoomed in
let nearT = 0;
export function updateBrains(dt, camView, followPid, featured) {
  if (W.paused || dt <= 0) return;
  W.followPid = followPid;
  nearT -= dt;
  if (nearT <= 0) {
    nearT = 1.5;
    for (let i = 0; i < A.n; i++) if (A.brain[i] && A.pid[i] >= 0) { const q = P.get(A.pid[i]); if (!q || (!q.keep && !(q.nearUntil > W.t))) A.brain[i] = 0; }
    if (camView && camView.h < 230) {
      const cand = [];
      for (let i = 0; i < A.n; i++) {
        if (A.st[i] !== ST.ALIVE || A.pid[i] < 0) continue;
        if (A.x[i] < camView.x0 || A.x[i] > camView.x1 || A.z[i] < camView.z0 || A.z[i] > camView.z1) continue;
        cand.push([(A.x[i] - camView.cx) ** 2 + (A.z[i] - camView.cz) ** 2, i]);
      }
      cand.sort((a, b) => a[0] - b[0]);
      for (const [, i] of cand.slice(0, 40)) { const p = track(A.pid[i], ROLE_ID(A.role[i])); A.brain[i] = 1; p.nearUntil = W.t + 30; }
    }
  }
  const keepers = new Set(featured || []);
  if (followPid >= 0) {
    keepers.add(followPid);
    // their family get a mind of their own too, so they can come looking
    const fp = P.get(followPid);
    if (fp && !fp.famKept) { fp.famKept = true; for (const bd of bonds(fp)) if (bd.rel === 'family') { const q = track(bd.pid); q.keep = true; q.verbose = true; } }
  }
  for (const pid of keepers) { const p = P.get(pid); if (p) { p.keep = true; p.verbose = true; const i = slotOf(pid, A); if (i >= 0) A.brain[i] = 1; } }
  // instinct rethinks requested by the sim (just got away, something jumped them)
  if (W.rethink && W.rethink.length) {
    for (const i of W.rethink) {
      const p = A.pid[i] >= 0 ? P.get(A.pid[i]) : null; if (!p || !p.mind) continue;
      const m = p.mind;
      // they flinched away from something; once clear, they pick up their plan where they left it
      if (m.choice && W.t < m.commitT && m.pick) { if (A.st[i] === ST.ALIVE && A.mode[i] !== MD.FLEE) act(p, i, -1, m.pick, true); }
      else if (W.t - m.decidedT > 6) { m.commitT = 0; m.think = 0; }
    }
    W.rethink.length = 0;
  }
  for (const p of P.values()) {
    if (p.ev && p.ev.length) digest(p);
    if (p.turnedAt && !p.zdiedAt && p.keep) undeadTick(p, dt);
    // someone watched who went indoors with a bite: it runs its course in there
    if (p.biteEnd > 0 && W.t >= p.biteEnd && !p.turnedAt) turnIndoors(p);
    const i = slotOf(p.pid, A);
    const brained = i >= 0 ? A.brain[i] === 1 : p.keep && !p.gone && !p.turnedAt && !p.diedAt && insideOf(p.pid) >= 0;
    if (!brained) continue;
    const m = mind(p);
    if (i >= 0) fightTick(p, i, dt);
    m.think -= dt;
    if (m.think > 0) continue;
    m.think = R(0.9, 1.4);
    think(p, dt);
  }
}
// family finding each other: on the street within a few metres, or under the same roof
function reunions(p, i, inB) {
  const m = mind(p);
  m.met = m.met || {};
  for (const bd of bonds(p)) {
    if (bd.rel !== 'family' || m.met[bd.pid]) continue;
    const j = slotOf(bd.pid, A);
    const together = (i >= 0 && j >= 0 && A.st[j] === ST.ALIVE && (A.x[j] - A.x[i]) ** 2 + (A.z[j] - A.z[i]) ** 2 < 16) || (inB >= 0 && insideOf(bd.pid) === inB && j < 0);
    if (!together) continue;
    m.met[bd.pid] = true;
    const q = track(bd.pid);
    const mq = mind(q); mq.met = mq.met || {}; mq.met[p.pid] = true;
    const here = inB >= 0 ? `inside ${C.buildings[inB].name || locName(C.buildings[inB].door.x, C.buildings[inB].door.z)}` : `on ${locName(A.x[i], A.z[i])}`;
    slog(p, `Found ${relName(p.pid, bd.pid)} ${here}.`, true);
    slog(q, `${relName(q.pid, p.pid)} found us ${here}.`, true);
    trust(p, bd.pid, 2); const back = addBond(q, p.pid, 'family', 8); back.trust = Math.min(10, back.trust + 2);
    m.worry = Math.max(0, m.worry - 0.6); mq.worry = Math.max(0, mq.worry - 0.6);
    // the steadier one leads, the other sticks close
    if (q.st.nerve > p.st.nerve) m.with = q.pid; else mq.with = p.pid;
  }
  // sheltering together builds trust; a hidden bite turning in the room destroys it
  if (inB >= 0 && Math.random() < 0.02) for (const bd of bonds(p)) if (insideOf(bd.pid) === inB) trust(p, bd.pid, 0.3);
}
function undeadTick(p, dt) {
  const i = slotOf(p.pid, A);
  if (i < 0 || A.st[i] !== ST.ZOMBIE) return;
  p.zDist = (p.zDist || 0) + Math.hypot(A.vx[i], A.vz[i]) * dt;
  if (A.mode[i] === MD.ZC && A.tgt[i] !== p.zLastTgt) { p.zLastTgt = A.tgt[i]; p.zChase = (p.zChase || 0) + 1; }
  // something of the old life still pulls at them: home, work, the people they knew
  p.pullT = (p.pullT || R(8, 16)) - dt;
  if (p.pullT > 0) return;
  p.pullT = R(10, 20);
  if (A.mode[i] !== MD.ZW || A.dorm[i] > 18 || Math.random() > 0.35) return;
  const id = p.id;
  const spots = [];
  if (id.home >= 0 && C.buildings[id.home].door) spots.push(['home', C.buildings[id.home].door]);
  if (id.work >= 0 && C.buildings[id.work] && C.buildings[id.work].door) spots.push(['work', C.buildings[id.work].door]);
  for (const bd of bonds(p)) { const j = slotOf(bd.pid, A); if (j >= 0 && A.st[j] === ST.ALIVE) spots.push([relName(p.pid, bd.pid), { x: A.x[j], z: A.z[j] }]); }
  const near = spots.filter(([, s]) => Math.hypot(s.x - A.x[i], s.z - A.z[i]) < 450);
  if (!near.length) return;
  const [what, s] = near[Math.floor(Math.random() * near.length)];
  A.mode[i] = MD.ZN; A.gx[i] = s.x + R(-4, 4); A.gz[i] = s.z + R(-4, 4); A.tm[i] = R(15, 30);
  p.pull = what;
  if (!p.pullLogged || p.pullLogged !== what) { p.pullLogged = what; slog(p, what === 'home' ? `Drifted back toward home on ${locName(s.x, s.z)}.` : what === 'work' ? `Shambled toward ${locName(s.x, s.z)}, where the old job was.` : `Wandered toward ${what}.`); }
}
function turnIndoors(p) {
  const bi = insideOf(p.pid);
  p.biteEnd = 0;
  if (bi < 0) return;
  const b = C.buildings[bi];
  // swap one of the anonymous pending bites for this one, then turn them where they stand
  if (b.pend && b.pend.length) b.pend.shift();
  if (b.occ > 0) { b.occ--; b.inf++; }
  if (b.sc) { const k = b.sc.civ.findIndex((a) => a.pid === p.pid); if (k >= 0) { const a = b.sc.civ.splice(k, 1)[0]; a.zom = true; a.tgt = null; a.down = false; b.sc.zom.push(a); } }
  p.turnedAt = W.t; p.turnedIn = bi; p.status = 'ZOMBIE';
  // anyone who knew them and was in that room learns what they hid
  for (const q of P.values()) { if (q === p || insideOf(q.pid) !== bi || q.turnedAt) continue; const bd = bondWith(q, p.pid); if (bd) trust(q, p.pid, -4, `${p.id.first} hid the bite and turned right there in the room.`); }
  (p.ev || (p.ev = [])).push({ type: 'turned', t: W.t, clock: W.clock, inside: bi });
  if (p.verbose) logLine(p, `Turned inside ${locName(b.door.x, b.door.z)}. Nobody saw it coming.`, true);
}
export { mind, LABEL };
