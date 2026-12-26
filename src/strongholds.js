// Survivor strongholds: a few buildings where people band together, barricade properly, and fight
// back from the windows with whatever guns they have. Their gunfire draws the hordes. They call for
// help on the CB; the military (or you) can send a helicopter to lift them off the roof.
import { offRoof, callUp, killInfected } from './indoor.js';
import { W, addNoise, addEvent } from './state.js';
import { musicSting, musicHope } from './music.js';
import { C, MAP, locName } from './city.js';
import { A, ST, zgrid, kill, makeVehicle, V, missPoint } from './sim.js';
import { radio } from './response.js';
import { fx_tracer, fx_spurt, fx_blood } from './render.js';
import { sfx } from './audio.js';
import { R, RI, pick, angDiff } from './util.js';

const NAMES = {
  tower: ['Meridian Tower', 'Pacific Trust Building', 'Harbor Life Tower', 'the Aurelio Plaza offices'],
  mid: ['Hotel Valencia', 'the Grand Ave Apartments', 'St. Brigid\'s Church', 'the Arroyo Lofts', 'Metro Hardware', 'the Olive St Gun Shop', 'Kessler Hospital annex', 'the Old Courthouse', 'Lincoln High School'],
};
let tick = 0, spawnT = 0, total = 0, rescueT = 0, chatT = 0;

export function resetStrongholds() { W.strong = []; tick = 0; spawnT = 0; total = 0; rescueT = 0; chatT = 0; }

const cx = (b) => (b.x0 + b.x1) / 2, cz = (b) => (b.z0 + b.z1) / 2;
const nameOf = (s) => s.name;

function candidates() {
  return C.buildings.filter((b) => b.door && !b.channel && !b.shelter && !b.collapsed && !(b.burn > 0) && !b.strong
    && b.dst === 0 && b.inf === 0 && b.occ >= 18
    && W.strong.every((s) => Math.hypot(cx(s.b) - cx(b), cz(s.b) - cz(b)) > 220));
}

export function makeStronghold(b) {
  const used = new Set(W.strong.map((s) => s.name));
  const pool = (b.h > 40 ? NAMES.tower : NAMES.mid).filter((n) => !used.has(n));
  const name = b.hospital ? b.name : pool.length ? pick(pool) : `the building on ${locName(b.door.x, b.door.z)}`;
  const ammo0 = RI(220, 420);
  const s = { b, name, ammo0, armed: Math.max(2, Math.min(8, RI(1, 4) + Math.floor(b.occ / 45))), ammo: ammo0, born: W.t, fallen: false, saved: 0, heli: null, low: false, out: false, killed: 0 };
  b.strong = s; b.name = name;
  b.barr = 1; b.dmax = Math.max(b.dmax || 0, 260); b.dhp = b.dmax;
  W.strong.push(s); total++;
  radio('CB', pick([
    `This is ${name}, on ${locName(b.door.x, b.door.z)}. We have ${b.occ} people and ${s.armed} guns. Doors are nailed shut. We're holding.`,
    `Anyone hearing this: ${name} is a safe place. ${b.occ} of us. We have guns. Don't come to the front door, they're everywhere.`,
  ]));
  addEvent(b.door.x, b.door.z, 3);
}

// survivors firing from the windows
function defend(s, step) {
  const b = s.b;
  if (s.armed <= 0 || s.ammo <= 0) return;
  const x = cx(b), z = cz(b), hw = (b.x1 - b.x0) / 2, hd = (b.z1 - b.z0) / 2;
  const reach = Math.max(hw, hd) + 32;
  const tg = [];
  zgrid.query(x, z, reach, (j) => { if (A.st[j] === ST.ZOMBIE && A.entT[j] <= 0) tg.push(j); });
  if (!tg.length) return;
  const shots = Math.min(s.ammo, RI(0, Math.min(s.armed, 4)));
  for (let k = 0; k < shots; k++) {
    const t = tg[(Math.random() * tg.length) | 0];
    if (A.st[t] !== ST.ZOMBIE) continue;
    // fire from the nearest window on the wall facing the target
    const fx = Math.max(b.x0, Math.min(b.x1, A.x[t])), fz = Math.max(b.z0, Math.min(b.z1, A.z[t]));
    const hit = Math.random() < 0.6;
    const [tx, tz] = hit ? [A.x[t], A.z[t]] : missPoint(fx, fz, A.x[t], A.z[t]);
    fx_tracer(fx, fz, tx, tz, 1, 0.75, 0.4);
    s.ammo--;
    sfx(Math.random() < 0.3 ? 'shotgun' : Math.random() < 0.5 ? 'rifle' : 'pistol', fx, fz, 0.9);
    W.shotRate = (W.shotRate || 0) + 1;
    if (hit) {
      fx_spurt(A.x[t], A.z[t]); fx_blood(A.x[t], A.z[t], 0.5);
      if (Math.random() < 0.45) { W.stats.headshots++; kill(t, 'headshot', true); s.killed++; }
      else { A.hp[t] -= 30; A.hitT[t] = 0.45; A.stun[t] = 0.15; if (A.hp[t] <= 0) { kill(t, 'shot'); s.killed++; } }
    }
  }
  addNoise(x, z, 150, 1.5);
  addEvent(x, z, 1);
  if (!s.low && s.ammo < 80) { s.low = true; radio('CB', `${nameOf(s)}: we're running low on ammo. Maybe ${s.ammo} rounds left. Please, somebody.`); }
  if (s.ammo <= 0 && !s.out) { s.out = true; radio('CB', `${nameOf(s)}: that's it, we're out. We're out of bullets. We're going to the roof.`); }
}

// rescue helicopter: fly in, hover over the roof, lift people off a few at a time, fly out east
function heliUpd(v, dt) {
  v.ry += dt * 25;
  const s = v.sh, b = s && s.b;
  const leaving = v.phase === 'out' || !b || s.fallen || b.occ <= 0;
  if (leaving && v.phase !== 'out') {
    v.phase = 'out';
    if (s) { s.heli = null; musicHope(); if (!s.fallen && b.occ > 0) radio('AIR', `Dustoff: full load from ${nameOf(s)}, ${v.load} aboard. ${b.occ} still on the roof. We'll be back.`); }
  }
  const tx = v.phase === 'out' ? MAP + 400 : cx(b), tz = v.phase === 'out' ? v.z : cz(b);
  const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz) || 1;
  const sp = Math.min(34, d * 0.7 + 2);
  v.x += (dx / d) * sp * dt; v.z += (dz / d) * sp * dt;
  if (d > 3) v.yaw += angDiff(v.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 1.5);
  v.y = W.cap + 14;
  if (Math.random() < dt * 0.8) addNoise(v.x, v.z, 120, 2, 0);
  if (v.phase === 'out') { if (v.x > MAP + 300) v.state = 'gone'; return; }
  if (d < 6) {
    if (v.phase !== 'load') { v.phase = 'load'; callUp(b, 24); radio('AIR', `Dustoff is over ${nameOf(s)}. Get to the roof, now.`); }
    v.loadT -= dt;
    if (v.loadT <= 0 && b.occ > 0) {
      v.loadT = R(1.6, 2.6);
      const n = offRoof(b, Math.min(RI(1, 3), v.cap - v.load));
      v.load += n; s.saved += n; W.stats.evacuated += n; W.stats.airlifted = (W.stats.airlifted || 0) + n;
      if (s.armed > b.occ) s.armed = b.occ;
      if (v.load >= v.cap || b.occ <= 0) {
        v.phase = 'out'; s.heli = null;
        radio('AIR', b.occ <= 0 ? `Dustoff: everyone's off ${nameOf(s)}. ${v.load} aboard, heading east.` : `Dustoff: full load from ${nameOf(s)}, ${v.load} aboard. ${b.occ} still on the roof. We'll be back.`);
        if (b.occ <= 0) { s.done = true; radio('CB', `${nameOf(s)}: ...they got us. They actually got us. Thank you. Thank you.`); }
      }
    }
  }
}

export function sendRescue(s, byPlayer = false) {
  if (!s || s.heli || s.fallen || s.done) return false;
  const v = makeVehicle('heli', 'air', MAP + 80, R(300, MAP - 300), -Math.PI / 2);
  v.state = 'air'; v.heli = 'rescue'; v.unit = -1; v.y = 120; v.col = [0.22, 0.27, 0.18];
  v.sh = s; v.upd = heliUpd; v.phase = 'in'; v.load = 0; v.cap = 20; v.loadT = 2;
  s.heli = v;
  radio('AIR', `Dustoff 1${RI(1, 9)}, inbound to ${nameOf(s)} for rooftop pickup. ${byPlayer ? 'Command priority.' : 'ETA two minutes.'}`);
  return true;
}

// player tool: rescue whichever stronghold is closest to the click
export function rescueAt(x, z) {
  let best = null, bd = 260 * 260;
  for (const s of W.strong) { if (s.fallen || s.done) continue; const d = (cx(s.b) - x) ** 2 + (cz(s.b) - z) ** 2; if (d < bd) { bd = d; best = s; } }
  if (!best) {
    // no stronghold there: lift people off whatever building with survivors is under the cursor
    let bb = null, bbd = 80 * 80;
    for (const b of C.buildings) { if (!b.door || b.occ <= 0 || b.collapsed || b.channel) continue; const d = (cx(b) - x) ** 2 + (cz(b) - z) ** 2; if (d < bbd) { bbd = d; bb = b; } }
    if (!bb) return false;
    if (!bb.strong) { makeStronghold(bb); best = bb.strong; best.armed = Math.min(best.armed, 2); }
    else best = bb.strong;
  }
  return sendRescue(best, true);
}

export function updateStrongholds(dt) {
  if (!W.strong) resetStrongholds();
  tick += dt; if (tick < 1) return;
  const step = tick; tick = 0;
  // new strongholds form once people understand what is happening
  if (W.phase >= 3 && !W.ended) {
    spawnT -= step;
    const alive = W.strong.filter((s) => !s.fallen && !s.done).length;
    if (spawnT <= 0 && alive < 4 && total < 8) {
      spawnT = R(40, 80);
      const c = candidates().sort((a, b) => b.occ - a.occ);
      if (c.length) makeStronghold(c[Math.min(c.length - 1, RI(0, 2))]);
    }
  }
  for (const s of W.strong) {
    if (s.fallen || s.done) continue;
    const b = s.b;
    if (b.collapsed || b.burn > 0 && b.occ <= 0) { s.fallen = true; musicSting('fall'); radio('CB', `${nameOf(s)}... fire... we can't...`); continue; }
    // keep the barricade up while there are hands to do it
    if (b.dst === 0 && b.occ > 3) { b.barr = Math.min(1, b.barr + step * 0.05); b.dhp = Math.min(b.dmax || 260, (b.dhp || 0) + step * 1.5); }
    defend(s, step);
    // the infected got in: the armed ones fight it out on the stairs
    if (b.inf > 0 && s.armed > 0) {
      const k = Math.min(b.inf, Math.random() < 0.6 ? RI(1, Math.min(3, s.armed)) : 0);
      killInfected(b, k); s.killed += k; s.ammo = Math.max(0, s.ammo - k * 3);
      if (k) sfx(Math.random() < 0.5 ? 'shotgun' : 'pistol', b.door.x, b.door.z, 0.7);
      if (Math.random() < 0.12 && s.armed > 0) s.armed--;
      if (!s.breachSaid) { s.breachSaid = true; radio('CB', `${nameOf(s)}: they're through the door! Everyone upstairs! Shoot them in the head!`); }
    }
    if (s.armed > b.occ) s.armed = b.occ;
    if (b.occ <= 0 || (b.inf > b.occ * 2 && b.inf > 4)) {
      s.fallen = true; musicSting('fall'); if (s.heli) s.heli.phase = 'out';
      radio('CB', `${nameOf(s)}...`);
      radio('DISP', `Lost contact with the survivor group at ${nameOf(s)}.`);
      continue;
    }
  }
  // occasional chatter from the ones still holding
  chatT -= step;
  if (chatT <= 0) {
    chatT = R(45, 90);
    const live = W.strong.filter((s) => !s.fallen && !s.done);
    if (live.length && W.phase >= 3) {
      const s = pick(live), b = s.b;
      const near = []; zgrid.query(cx(b), cz(b), 60, (j) => { if (A.st[j] === ST.ZOMBIE) near.push(j); });
      radio('CB', near.length > 40
        ? pick([`${nameOf(s)}: there's hundreds of them outside now. The shooting brings more.`, `${nameOf(s)}: they're piling up against the door. We can hear it giving.`])
        : pick([`${nameOf(s)} checking in. ${b.occ} of us. ${s.killed ? `${s.killed} of them down. ` : ''}Still here.`, `${nameOf(s)}: we can see the helicopters. Can anyone send one here? We have a flat roof.`, `${nameOf(s)}: we've got water for maybe two days. ${b.occ} people.`]));
    }
  }
  // command sends rescue flights once the military is running things
  if (W.phase >= 4 && !W.ended) {
    rescueT -= step;
    if (rescueT <= 0) {
      rescueT = R(40, 75);
      // take turns: whoever has waited longest, the ones with the infected at the door first
      const live = W.strong.filter((s) => !s.fallen && !s.done && !s.heli)
        .sort((a, b) => ((a.lastHeli || a.born) - (b.lastHeli || b.born)) - (a.b.inf > 0 ? 60 : 0) + (b.b.inf > 0 ? 60 : 0));
      if (live.length && V.filter((v) => v.heli === 'rescue' && v.state !== 'gone').length < 3) { live[0].lastHeli = W.t; sendRescue(live[0]); }
    }
  }
}
