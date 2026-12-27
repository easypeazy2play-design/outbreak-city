// The living are a danger too.
//  - Looters early on: smash shop windows, run out with whatever they can carry. Feeds the riot confusion.
//  - Raider crews later: selfish, reckless, armed people banding together to take other people's supplies.
//    The people inside roll the dice: hand it over, refuse (a loud gunfight that brings the dead), or let them in.
//  - Checkpoint breaks: crowds at the bridges and quarantine gates build up pressure - waiting, fear, gunfire,
//    people being pulled out of the line - until it breaks. Barriers go over, people surge through, the bitten
//    with them, and the soldiers roll their own dice: hold, warning shots, fire into the crowd, or desert.
import { sendOut, killLiving } from './indoor.js';
import { C } from './city.js';
import { W, CFG, addNoise, addEvent } from './state.js';
import { A, ST, RO, MD, grid, kill, startFlee, say, zombiesNear, startEnter, civOut, breakDoor, customField, FIELD, V, spawnCiv, hurt } from './sim.js';
const spawnCivAt = (x, z) => spawnCiv(x, z, 0.8);
import { pedField, nearestPed, locName } from './city.js';
import { radio } from './response.js';
import { sfx } from './audio.js';
import { musicSting } from './music.js';
import { fx_tracer, fx_blood, fx_smoke, fx_fire } from './render.js';
import { winsOf, hitWindow } from './windows.js';
import { useOf } from './interiors.js';
import { ident, P, insideOf } from './persons.js';
import { trust, log as slog } from './story.js';
import { R, RI, pick } from './util.js';

export const RAID = new Map();   // agent -> crew
export const LOOT = new Map();   // agent -> what they're carrying out, until when
let crews = [], formT = 40, cid = 0, crashT = 0;
export function resetUnrest() { W.gas = []; W.slicks = []; RAID.clear(); LOOT.clear(); crews = []; formT = 40; cid = 0; sites.clear(); W.stats.crowdShot = 0; W.stats.raids = 0; }

const alive = (i) => i >= 0 && A.st[i] === ST.ALIVE && A.role[i] === RO.CIV;
function traitsOf(i) { return A.pid[i] >= 0 ? ident(A.pid[i]).traits || [] : []; }

// walk the crew to a building over the pavement graph, stopping outside
const fieldCache = new Map(); let fieldV = 0;
function walkTo(i, b) {
  if (fieldV !== W.pedV) { fieldV = W.pedV; fieldCache.clear(); } let f = fieldCache.get(b.id);
  if (!f) { const n = nearestPed(b.door.x, b.door.z); if (n < 0) return; f = pedField([n]); fieldCache.set(b.id, f); if (fieldCache.size > 30) fieldCache.delete(fieldCache.keys().next().value); }
  customField.set(i, { f, b: -1 });
  A.mode[i] = MD.WALK; A.field[i] = FIELD.CUSTOM; A.nd[i] = -1; A.pv[i] = -1; A.panic[i] = Math.min(A.panic[i], 0.2);
}
function shoot(i, j, p) {
  const hit = Math.random() < p;
  const tx = A.x[j] + (hit ? 0 : R(-1.5, 1.5)), tz = A.z[j] + (hit ? 0 : R(-1.5, 1.5));
  fx_tracer(A.x[i], A.z[i], tx, tz, 1, 0.8, 0.45); sfx('pistol', A.x[i], A.z[i], 0.8);
  addNoise(A.x[i], A.z[i], 110, 2, 1);
  A.h[i] = Math.atan2(A.x[j] - A.x[i], A.z[j] - A.z[i]); A.fireT[i] = 0.24;
  if (hit) { fx_blood(A.x[j], A.z[j], 1); kill(j, A.st[j] === ST.ZOMBIE ? 'shot' : 'shot by raiders'); } else hurt(j, 'robbed');
}

// ---------- crews ----------
export function formCrew(kind) {
  for (let tries = 0; tries < 60; tries++) {
    const i = (Math.random() * A.n) | 0;
    if (!alive(i) || RAID.has(i) || A.brain[i] || A.bite[i] > 0 || A.pid[i] < 0 || A.mode[i] === MD.FLEE) continue;
    const t = traitsOf(i);
    if (!t.includes('selfish') && !t.includes('reckless') && Math.random() > 0.15) continue;
    const mem = [i];
    grid.query(A.x[i], A.z[i], 25, (j) => { if (mem.length < RI(3, 5) && j !== i && alive(j) && !RAID.has(j) && !A.brain[j] && A.bite[j] <= 0 && A.mode[j] !== MD.FLEE) mem.push(j); });
    if (mem.length < 2) continue;
    const c = { id: cid++, kind, mem, st: 'pick', t: 0, b: null, armed: 0, leader: i };
    for (const j of mem) { RAID.set(j, c); if (Math.random() < (kind === 'raid' ? 0.6 : 0.25)) { c.armed++; A.ammo[j] = RI(6, 18); } else A.ammo[j] = 0; }
    crews.push(c);
    for (const j of mem) { const p = P.get(A.pid[j]); if (p && p.id) slog(p, kind === 'loot' ? 'Fell in with a few others heading for the shops. Everyone else was doing it.' : 'Joined a crew. Guns, a plan: take what the scared ones are sitting on.', true); }
    return c;
  }
  return null;
}
function pickTarget(c) {
  const L = c.mem[0], x = A.x[L], z = A.z[L];
  let best = null, bs = -1e9;
  for (const b of C.buildings) {
    if (!b.draw || !b.door || b.channel || b.collapsed || b.dst !== 0 || b.raidedT > W.t) continue;
    const d = Math.hypot(b.door.x - x, b.door.z - z); if (d > 320) continue;
    let s;
    if (c.kind === 'loot') { const u = useOf(b); if (u !== 'shop' && u !== 'restaurant') continue; s = -d + (u === 'shop' ? 40 : 0) - b.occ * 2; }
    else { if (b.occ < 4 || b.inf > 0) continue; s = -d * 0.6 + (b.strong ? 120 : 0) + Math.min(60, b.occ) - (b.strong ? b.strong.armed * 12 : 0); }
    if (s > bs) { bs = s; best = b; }
  }
  return best;
}
function disband(c, flee = false) {
  for (const j of c.mem) { RAID.delete(j); if (alive(j)) { customField.delete(j); A.field[j] = 0; if (flee) startFlee(j, A.x[j] - R(-5, 5), A.z[j] - R(-5, 5)); else { A.mode[j] = MD.WALK; } } }
  c.mem = []; c.st = 'gone';
}
function centre(c) { let x = 0, z = 0, n = 0; for (const j of c.mem) if (alive(j)) { x += A.x[j]; z += A.z[j]; n++; } return n ? [x / n, z / n, n] : null; }

function updateCrew(c, dt) {
  c.mem = c.mem.filter((j) => { const ok = alive(j); if (!ok) RAID.delete(j); return ok; });
  if (c.st !== 'inside' && c.mem.length === 0) { c.st = 'gone'; return; }
  c.t += dt;
  const ce = c.st === 'inside' ? null : centre(c);
  // anyone in the crew who sees the dead close runs - the crew falls apart
  if (ce && zombiesNear(ce[0], ce[1], 10) >= 3) { disband(c, true); return; }
  switch (c.st) {
    case 'pick': {
      c.b = pickTarget(c); if (!c.b) { disband(c); return; }
      c.b.raidedT = W.t + 400;
      for (const j of c.mem) walkTo(j, c.b);
      c.st = 'go'; c.t = 0;
      break;
    }
    case 'go': {
      const b = c.b, d = Math.hypot(ce[0] - b.door.x, ce[1] - b.door.z);
      // stragglers who arrived early wait; keep everyone heading there
      for (const j of c.mem) if (A.field[j] !== FIELD.CUSTOM && Math.hypot(A.x[j] - b.door.x, A.z[j] - b.door.z) > 12) walkTo(j, b);
      // a lone person in the way gets robbed
      if (Math.random() < dt * 0.06) {
        const r = c.mem[(Math.random() * c.mem.length) | 0];
        grid.query(A.x[r], A.z[r], 4, (j) => {
          if (!alive(j) || RAID.has(j) || A.brain[j]) return;
          say(r, pick(['Bag. Now.', 'Give it here!', 'Don\'t be stupid. Hand it over.']), 1.6);
          startFlee(j, A.x[r], A.z[r]); A.panic[j] = 0.9;
          if (A.ammo[r] > 0 && Math.random() < 0.12) shoot(r, j, 0.7);
          return true;
        });
      }
      if (d < 9 || c.t > 120) { c.st = c.kind === 'loot' ? 'smash' : 'demand'; c.t = 0; }
      break;
    }
    case 'smash': {
      // through the shop window
      const b = c.b, ws = winsOf(b);
      const w = ws.reduce((a, q) => (!a || Math.hypot(q.x - ce[0], q.z - ce[1]) < Math.hypot(a.x - ce[0], a.z - ce[1]) ? q : a), null);
      for (const j of c.mem) { A.mode[j] = MD.IDLE; A.tm[j] = 5; customField.delete(j); A.field[j] = 0; }
      if (w) {
        const j = c.mem[0];
        A.x[j] += (w.x + w.nx * 0.7 - A.x[j]) * Math.min(1, dt * 2); A.z[j] += (w.z + w.nz * 0.7 - A.z[j]) * Math.min(1, dt * 2);
        A.h[j] = Math.atan2(-w.nx, -w.nz); A.pound[j] = 0.35;
        if (w.st === 0) hitWindow(b, w, dt * 4);
      }
      if (c.t > 3 && (!w || w.st === 1)) {
        if (!c.alarmed) {
          c.alarmed = true;
          radio('DISP', `Looting in progress at ${b.name || locName(b.door.x, b.door.z)}. Alarm is going off.`, true);
          addEvent(b.door.x, b.door.z, 4); W.news = `Looting reported across downtown. Police are stretched thin.`;
        }
        // the alarm wails for a while
        b.alarmT = W.t + 25;
        // in they go
        c.pids = c.mem.map((j) => A.pid[j]);
        for (const j of c.mem) { RAID.delete(j); startEnter(j, b); }
        c.mem = []; c.st = 'inside'; c.t = 0; c.out = R(6, 14);
      }
      break;
    }
    case 'inside': {
      const b = c.b;
      if (b.alarmT > W.t && Math.random() < dt * 0.8) addNoise(b.door.x, b.door.z, 85, 2, 0);
      if (c.t > c.out || b.dst === 1 || b.inf > 0) {
        // out they come, arms full
        for (const pid of c.pids || []) {
          const where = insideOf(pid); if (where !== b.id) continue;
          sendOut(b, 0.2, pid, (j) => {
          LOOT.set(j, { what: pick(['tv', 'crate', 'jugs', 'cans']), until: W.t + R(30, 60) });
          A.mode[j] = MD.WALK;
          if (c.kind === 'raid') { RAID.set(j, c); c.mem.push(j); }
          });
        }
        if (c.kind === 'loot') { c.st = 'gone'; for (const j of c.mem) RAID.delete(j); c.mem = []; }
        else { c.st = 'leave'; c.t = 0; for (const j of c.mem) startFlee(j, b.door.x, b.door.z); }
      }
      break;
    }
    case 'demand': {
      // standing at the door, shouting
      const b = c.b;
      for (const j of c.mem) { if (A.field[j] === FIELD.CUSTOM) { customField.delete(j); A.field[j] = 0; } A.mode[j] = MD.IDLE; A.tm[j] = 4; A.h[j] = Math.atan2(b.door.x - A.x[j], b.door.z - A.z[j]); }
      if (c.t < dt * 1.5) {
        say(c.mem[0], pick(['We know you\'ve got food in there!', 'Open up! We just want the supplies!', 'Nobody has to get hurt! Send it out!']), 2.5);
        addNoise(b.door.x, b.door.z, 50, 2, 0);
        W.stats.raids++;
        radio('CB', pick([
          `This is ${b.name || 'someone on ' + locName(b.door.x, b.door.z)}. There's a crew outside, ${c.mem.length} of them, ${c.armed ? 'armed' : 'with bats and pipes'}. They want our food.`,
          `Anyone near ${locName(b.door.x, b.door.z)}: there are people out here robbing shelters. Don't open your doors.`,
        ]));
      }
      if (c.t > 6) {
        // the people inside decide
        const armedIn = b.strong ? b.strong.armed : (b.occ > 12 ? 1 : 0);
        const r = Math.random();
        const give = 0.45 - armedIn * 0.05, letIn = 0.15;
        c.ans = r < give ? 'give' : r < give + letIn ? 'let' : 'refuse';
        c.st = c.ans; c.t = 0;
        robbedFeel(b, c, c.ans);
      }
      break;
    }
    case 'give': {
      // a bag pushed out through the door; they take it and go
      const b = c.b;
      if (c.t < dt * 1.5) {
        b.scav = Math.max(0, (b.scav ?? 1) - 0.6);
        if (b.strong) { b.strong.ammo = Math.floor(b.strong.ammo * 0.6); b.strong.food *= 0.4; }
        radio('CB', pick(['They took most of what we had. We gave it to them. What else could we do.', 'Gone. And so is our food.']), true);
        for (const j of c.mem) LOOT.set(j, { what: pick(['crate', 'jugs', 'cans']), until: W.t + R(40, 70) });
      }
      if (c.t > 2) { c.st = 'leave'; c.t = 0; for (const j of c.mem) startFlee(j, b.door.x, b.door.z); }
      break;
    }
    case 'refuse': {
      // a gunfight through the door: loud, and the dead hear all of it
      const b = c.b;
      const inGuns = b.strong ? b.strong.armed : (b.occ > 12 && Math.random() < 0.5 ? 1 : 0);
      for (const j of c.mem) {
        A.mode[j] = MD.IDLE; A.tm[j] = 3;
        if (A.ammo[j] > 0 && Math.random() < dt * 1.2) {
          A.ammo[j]--; A.h[j] = Math.atan2(b.door.x - A.x[j], b.door.z - A.z[j]); A.fireT[j] = 0.24;
          fx_tracer(A.x[j], A.z[j], b.door.x, b.door.z, 1, 0.8, 0.45); sfx('pistol', A.x[j], A.z[j], 0.85); addNoise(A.x[j], A.z[j], 130, 2, 1);
          if (Math.random() < 0.12 && b.occ > 0) killLiving(b, 1, 'shot');
        } else if (Math.random() < dt * 0.5) { b.dhp -= R(4, 10); sfx('doorHit', b.door.x, b.door.z, 0.8); addNoise(b.door.x, b.door.z, 70, 2, 1); A.pound[j] = 0.35; }
        if (inGuns && Math.random() < dt * 0.35 * inGuns) { fx_tracer(b.door.x, b.door.z, A.x[j], A.z[j], 1, 0.8, 0.45); sfx('rifle', b.door.x, b.door.z, 0.8); if (Math.random() < 0.45) { fx_blood(A.x[j], A.z[j], 1); kill(j, 'shot defending a shelter'); } }
      }
      if (b.dhp <= 0 && b.dst === 0) {
        breakDoor(b);
        radio('CB', `They're in! They broke the door at ${locName(b.door.x, b.door.z)}!`, true);
        b.scav = 0; if (b.strong) b.strong.ammo = Math.floor(b.strong.ammo * 0.3);
        if (b.occ > 0) killLiving(b, RI(1, 3), 'shot');
        for (const j of c.mem) LOOT.set(j, { what: pick(['crate', 'jugs', 'cans']), until: W.t + R(40, 70) });
        c.st = 'leave'; c.t = 0; for (const j of c.mem) startFlee(j, b.door.x, b.door.z);
      } else if (c.t > 40 || c.mem.length <= 1 || c.mem.every((j) => A.ammo[j] <= 0) && c.t > 15) {
        radio('CB', 'They\'re pulling back. We held. But every one of them heard that.', true);
        c.st = 'leave'; c.t = 0; for (const j of c.mem) startFlee(j, b.door.x, b.door.z);
      }
      break;
    }
    case 'let': {
      // invited in... for now
      const b = c.b;
      c.pids = c.mem.map((j) => A.pid[j]);
      for (const j of c.mem) { RAID.delete(j); startEnter(j, b); }
      c.mem = []; c.kind = 'raid'; c.st = 'inside'; c.t = 0; c.out = R(40, 90);
      c.betray = true;
      break;
    }
    case 'leave': {
      if (c.t > 20) disband(c);
      break;
    }
  }
  // the ones who were let in turn on them
  if (c.st === 'inside' && c.betray && c.t > c.out - 0.1 && !c.betrayed) {
    c.betrayed = true; const b = c.b;
    b.scav = 0; if (b.strong) b.strong.ammo = Math.floor(b.strong.ammo * 0.4);
    killLiving(b, RI(0, 2), 'shot');
    b.barr = 0; b.letIn = W.t + 30; b.doorPl = 0;
    radio('CB', pick(['We let them in. We let them in and they took everything and left the door open.', 'The people we took in robbed us. The door\'s open. God help us.']), true);
    robbedFeel(b, c, 'betray');
  }
}
// the people inside remember this
function robbedFeel(b, c, how) {
  const lead = c.pids ? c.pids[0] : A.pid[c.mem[0]];
  for (const [pid, p] of P) {
    if (insideOf(pid) !== b.id || !p.id) continue;
    if (how === 'give') { slog(p, 'Raiders at the door. We handed over our food so they\'d leave.'); }
    else if (how === 'refuse') slog(p, 'Raiders at the door. We said no. Then the shooting started.');
    else if (how === 'let') slog(p, 'Strangers at the door. We let them in.');
    else if (how === 'betray') { slog(p, 'The ones we let in robbed us and left the door open.', true); if (lead >= 0) trust(p, lead, -10, 'Robbed us after we took them in.'); }
    if (how !== 'let' && lead >= 0) trust(p, lead, -10, 'Raider.');
  }
}

// ---------- checkpoints ----------
const sites = new Map();
function siteList() {
  const out = [];
  for (const o of W.barriers) if (o.peds && o.bridge !== undefined && !o.broken) out.push({ key: 'b' + o.bridge, x: o.x0 - 3, z: (o.z0 + o.z1) / 2, out: [-1, 0], o, name: `the ${o.bridge + 1}${['st', 'nd', 'rd'][o.bridge] || 'th'} Street bridge` });
  const q = W.q;
  if (q && (q.stage === 'done' || q.stage === 'building') && !q.closed) for (const g of q.gates) {
    const dx = g.ox - g.x, dz = g.oz - g.z, l = Math.hypot(dx, dz) || 1;
    out.push({ key: 'g' + g.name, x: g.x - dx / l * 4, z: g.z - dz / l * 4, out: [-dx / l, -dz / l], g, name: `the ${g.name} gate` });
  }
  return out;
}
export function pressAt(x, z, amt) {
  for (const s of sites.values()) if (Math.hypot(s.x - x, s.z - z) < 40) s.p += amt;
}
let ckT = 0;
function updateCheckpoints(dt) {
  ckT += dt; if (ckT < 0.5) return; const step = ckT; ckT = 0;
  const live = siteList();
  for (const s of live) { const o = sites.get(s.key); if (o) Object.assign(o, { x: s.x, z: s.z, o: s.o, g: s.g, name: s.name, out: s.out }); else sites.set(s.key, Object.assign(s, { p: 0, said: 0, brokeT: -1 })); }
  for (const [k, s] of sites) if (!live.some((q) => q.key === k)) sites.delete(k);
  for (const s of sites.values()) {
    if (s.brokeT > 0 && W.t - s.brokeT < 90) continue;
    let n = 0;
    grid.query(s.x, s.z, 16, (j) => { if (alive(j)) n++; });
    const zN = zombiesNear(s.x, s.z, 60);
    let gun = 0; for (const no of W.noises) if (no.scary && no.r > 100 && Math.hypot(no.x - s.x, no.z - s.z) < 80) gun++;
    const heat = W.heatK || 0;
    const up = (Math.max(0, n - 8) * 0.0018 + zN * 0.004 + Math.min(3, gun) * 0.01) * (1 + heat * 0.5);
    s.p = Math.max(0, s.p + (up - (n < 6 ? 0.01 : 0)) * step);
    if (s.p > 0.45 && s.said < 1) { s.said = 1; radio('UNIT', `${cap(s.name)}: the crowd is pushing on the barriers. We need more bodies here.`, true); }
    if (s.p > 0.75 && s.said < 2) {
      s.said = 2; radio('UNIT', `${cap(s.name)}: warning shots fired. They're not backing off.`, true);
      warningShots(s);
    }
    if (s.p > 0.75 && Math.random() < step * 0.15) warningShots(s);
    if (s.p >= 1) breakSite(s);
  }
}
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
function soldiersNear(s, r = 45) {
  const out = []; grid.query(s.x, s.z, r, (j) => { if (A.st[j] === ST.ALIVE && (A.role[j] === RO.SOLDIER || A.role[j] === RO.COP)) out.push(j); }); return out;
}
function warningShots(s) {
  const so = soldiersNear(s);
  for (const j of so.slice(0, 3)) {
    fx_tracer(A.x[j], A.z[j], A.x[j] + R(-3, 3), A.z[j] + R(-3, 3), 1, 0.85, 0.5); sfx('rifle', A.x[j], A.z[j], 0.9); A.fireT[j] = 0.24;
  }
  addNoise(s.x, s.z, 140, 2, 1);
  grid.query(s.x, s.z, 18, (j) => { if (alive(j) && Math.random() < 0.3) { A.panic[j] = Math.min(1, A.panic[j] + 0.3); if (Math.random() < 0.2) say(j, pick(['Let us through!', 'We\'re not sick!', 'They\'re shooting!', 'My kids are over there!']), 1.6); } });
}
function breakSite(s) {
  s.brokeT = W.t; s.p = 0; s.said = 0; musicSting('break');
  W.stats.breaks = (W.stats.breaks || 0) + 1;
  if (s.o) {
    // the barrier goes over: everyone goes through
    s.o.broken = true; const k = W.barriers.indexOf(s.o); if (k >= 0) W.barriers.splice(k, 1);
    for (const v of V) if (v.type === 'barrier' && Math.hypot(v.x - s.x, v.z - s.z) < 18) { v.x += R(1, 4); v.yaw += R(-0.9, 0.9); }
    sfx('crash', s.x, s.z, 0.9);
  }
  if (s.g) s.g.brokenT = W.t + 60;
  let slipped = 0;
  grid.query(s.x, s.z, 24, (j) => {
    if (!alive(j)) return;
    startFlee(j, s.x + s.out[0] * 30, s.z + s.out[1] * 30); A.panic[j] = 0.9;
    if (A.bite[j] > 0) slipped++;
  });
  W.stats.slipped = (W.stats.slipped || 0) + slipped;
  // the soldiers' dice
  const so = soldiersNear(s);
  const r = Math.random();
  const fire = CFG.crowdFire !== false;
  const out = r < 0.3 ? 'hold' : r < 0.6 ? 'warn' : r < 0.9 && fire ? 'fire' : 'desert';
  radio('UNIT', `${cap(s.name)} has been overrun by the crowd! They're through the barriers!${slipped ? ' Some of them are bitten.' : ''}`);
  W.news = `Crowd breaks through the checkpoint at ${s.name}. Reports of shots fired.`;
  if (out === 'warn' || out === 'hold') { warningShots(s); if (out === 'hold') radio('UNIT', 'Hold fire! Hold fire! Let them go!', true); }
  else if (out === 'fire') {
    radio('UNIT', 'They opened up on the crowd. Oh my God. They opened up on the crowd.');
    let shots = 0;
    for (const j of so) {
      const vic = []; grid.query(A.x[j], A.z[j], 25, (q) => { if (alive(q)) vic.push(q); });
      for (let k = 0; k < Math.min(vic.length, RI(3, 7)); k++) {
        const q = vic[(Math.random() * vic.length) | 0];
        fx_tracer(A.x[j], A.z[j], A.x[q], A.z[q], 1, 0.85, 0.5); sfx('rifle', A.x[j], A.z[j], 0.9); A.fireT[j] = 0.24; shots++;
        if (Math.random() < 0.55 && alive(q)) { fx_blood(A.x[q], A.z[q], 1); kill(q, 'shot at the checkpoint'); W.stats.crowdShot++; }
      }
    }
    addNoise(s.x, s.z, 200, 3, 1);
  } else {
    radio('UNIT', `${cap(s.name)}: we've got soldiers dropping their weapons and running.`, true);
    for (const j of so.slice(0, RI(1, 3))) { A.unit[j] = -1; A.role[j] = RO.CIV; A.weap[j] = 1; A.shield[j] = 0; startFlee(j, s.x, s.z); A.panic[j] = 1; }
  }
}

// ---------- tick ----------
export function updateUnrest(dt) {
  if (W.ended) return;
  // new crews: looters while it still looks like a riot, raiders once it's every man for himself
  formT -= dt;
  if (formT <= 0) {
    formT = R(35, 70);
    const n = crews.filter((c) => c.st !== 'gone').length;
    if (W.phase >= 2 && W.phase <= 3 && n < 2) formCrew('loot');
    else if (W.phase >= 4 && n < 3 && Math.random() < 0.7) formCrew('raid');
  }
  for (const c of crews) if (c.st !== 'gone') updateCrew(c, dt);
  if (crews.length > 20) crews = crews.filter((c) => c.st !== 'gone');
  for (const [j, l] of LOOT) if (l.until < W.t || !alive(j)) LOOT.delete(j);
  updateCheckpoints(dt);
  // wrecks: people trapped inside calling out, horns jammed on, fuel waiting for a spark
  crashT += dt;
  if (crashT > 0.5) {
    const st = crashT; crashT = 0;
    for (const v of V) {
      if (v.state === 'gone') continue;
      if (v.hornStuck > W.t && Math.random() < st * 0.8) { sfx('horn', v.x, v.z, 0.6); addNoise(v.x, v.z, 70, 1.2, 0); }
      if (v.trapped > 0) {
        if (!(v.sayUntil > W.t) && Math.random() < st * 0.25) { v.sayUntil = W.t + 2.5; v.sayT = pick(["Help! I'm stuck!", "I can't get my leg out!", 'Somebody help me!', "Please! Don't leave me!", "The door won't open!"]); }
        if (zombiesNear(v.x, v.z, 2.6) > 0 && Math.random() < st * 0.35) {
          v.trapped--; W.stats.killed++; fx_blood(v.x, v.z, 1.2); sfx(Math.random() < 0.5 ? 'screamF' : 'screamM', v.x, v.z, 0.9);
          if (v.trapped === 0) v.sayUntil = 0;
        } else if (Math.random() < st * 0.03) {
          // someone gets the door open (or they finally kick free) and crawls out
          const j = spawnCivAt(v.x + R(-2, 2), v.z + R(-2, 2));
          if (j >= 0) { A.hp[j] = R(15, 45); A.mode[j] = MD.INJ; A.tm[j] = R(10, 30); hurt(j, 'crash'); }
          v.trapped--;
        }
      }
    }
    if (W.slicks && W.slicks.length) {
      W.slicks = W.slicks.filter((s) => W.t - s.t < 400);
      for (const s of W.slicks) {
        if (s.lit) continue;
        // a burning car, a fire nearby, or gunfire close by lights it
        let spark = false;
        for (const v of V) if (v.burn > 0 && Math.hypot(v.x - s.x, v.z - s.z) < 9) { spark = true; break; }
        if (!spark) for (const n of W.noises) if (n.scary && n.r > 100 && Math.hypot(n.x - s.x, n.z - s.z) < 7 && Math.random() < 0.08) { spark = true; break; }
        if (spark) { s.lit = true; if (s.v && !s.v.burn) { s.v.burn = R(20, 45); s.v.explodes = Math.random() < 0.4; } sfx('fire', s.x, s.z, 0.9); for (let k = 0; k < 6; k++) fx_fire(s.x + R(-2, 2), 0.2, s.z + R(-2, 2), 1); }
      }
    }
  }
  // tear gas clouds drifting over the street
  if (W.gas && W.gas.length) {
    W.gas = W.gas.filter((g) => g.until > W.t);
    for (const g of W.gas) {
      if (Math.random() < dt * 6) fx_smoke(g.x + R(-4, 4), 0.6, g.z + R(-4, 4), 0.7, 0.82);
      if (Math.random() < dt * 2) grid.query(g.x, g.z, 9, (j) => {
        if (!alive(j)) return;
        if (A.mode[j] !== MD.FLEE) startFlee(j, g.x, g.z);
        A.panic[j] = Math.min(1, A.panic[j] + 0.3);
        if (Math.random() < 0.15) say(j, pick(["I can't breathe!", "My eyes!", '*coughing*', "We're not the ones attacking!"]), 1.6);
      });
    }
  }
}
