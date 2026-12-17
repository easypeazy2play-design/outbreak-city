// Story log, family relations, trust and the moments worth writing down.
// Everything here is driven by real simulation events; templates only choose the words.
import { W } from './state.js';
import { C, locName } from './city.js';
import { A, ST, MD, RO } from './sim.js';
import { P, ident, slotOf, insideOf, household, contacts, hf } from './persons.js';

const pickH = (p, salt, arr) => arr[Math.floor(hf(p.pid + Math.floor(W.t), salt) * arr.length)];
export function clockStr(c = W.clock) { const hh = Math.floor(c / 3600) % 24, mm = Math.floor(c / 60) % 60; return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; }
export function log(p, text, big = false) {
  const last = p.log[p.log.length - 1];
  if (last && last.text === text && W.t - last.t < 30) return;
  p.log.push({ t: W.t, clock: clockStr(), text, big });
  if (p.log.length > 160) p.log.splice(0, p.log.length - 160);
  if (big) (p.big || (p.big = [])).push({ clock: clockStr(), text });
}
const place = (x, z) => locName(x, z);
// a street-level description of a spot: alley behind / outside / corner of
function spot(p, x, z) {
  const inB = insideOf(p.pid);
  if (inB >= 0) { const b = C.buildings[inB]; return `inside ${b.name || 'the building on ' + place(b.door.x, b.door.z)}`; }
  return pickH(p, 5, ['on', 'outside a store on', 'in the street at', 'near the corner of', 'in the alley behind']) + ' ' + place(x, z);
}

// ---------- family words ----------
export function relWord(me, other) {
  const a = ident(me), b = ident(other);
  const d = b.age - a.age;
  if (d >= 17) return b.fem ? 'Mom' : 'Dad';
  if (d <= -17) return b.fem ? 'daughter' : 'son';
  if (a.age >= 20 && b.age >= 20 && a.fem !== b.fem && Math.abs(d) < 14) return b.fem ? 'wife' : 'husband';
  if (Math.abs(d) < 12) return b.fem ? 'sister' : 'brother';
  return b.fem ? 'aunt' : 'uncle';
}
export function relName(me, other) {
  const w = relWord(me, other), q = ident(other);
  if (w === 'Mom' || w === 'Dad') return w;
  return `${q.first} (${w})`;
}

// ---------- bonds and trust ----------
export function bonds(p) {
  if (!p.bonds) {
    const hh = household(p.pid).slice(0, 4).map((pid) => ({ pid, rel: 'family', trust: 8 }));
    const ct = contacts(p.pid).slice(0, 2).map((c) => ({ pid: c.pid, rel: c.rel, trust: c.rel === 'friend' ? 7 : 5 }));
    p.bonds = hh.concat(ct);
  }
  return p.bonds;
}
export function bondWith(p, pid) { return bonds(p).find((b) => b.pid === pid); }
export function addBond(p, pid, rel, trust) {
  let b = bondWith(p, pid);
  if (!b) { b = { pid, rel, trust }; bonds(p).push(b); }
  return b;
}
export function trust(p, pid, d, why) {
  const b = bondWith(p, pid); if (!b) return;
  const old = b.trust;
  b.trust = Math.max(1, Math.min(10, b.trust + d));
  if (why && Math.round(old) !== Math.round(b.trust)) log(p, `${why} (Trust in ${ident(pid).first}: ${Math.round(old)} → ${Math.round(b.trust)}.)`, Math.abs(d) >= 2);
}
// what this person currently believes about a bond: last confirmed status, not the truth
export function bondTruth(pid) {
  const q = P.get(pid);
  const i = slotOf(pid, A);
  if (i >= 0) return A.st[i] === ST.ZOMBIE ? 'turned' : A.st[i] === ST.CORPSE ? 'dead' : 'out';
  if (q && q.gone) return 'safe';
  if (q && (q.turnedAt)) return 'turned';
  if (q && q.diedAt) return 'dead';
  return insideOf(pid) >= 0 ? 'inside' : 'unknown';
}

// ---------- turning raw sim events into lines ----------
export function digest(p) {
  if (!p.ev || !p.ev.length) return;
  for (const e of p.ev.splice(0)) {
    const id = p.id;
    switch (e.type) {
      case 'bitten': {
        const who = e.by >= 0 ? ident(e.by) : null;
        const hidden = (() => { const i = slotOf(p.pid, A); return i >= 0 && A.hid[i]; })();
        const by = who ? (e.by < 3000000 && who.job ? ` One of them used to be a ${who.job}.` : '') : '';
        log(p, `Bitten ${spot(p, e.x, e.z)}. ${hidden ? pickH(p, 1, ['Told no one.', 'Pulled the sleeve down. Told no one.', 'Said it was a scratch from a fence.']) : pickH(p, 2, ['Showed the others.', 'Couldn\'t hide it. Everyone saw.'])}${by}`, true);
        p.bitClock = clockStr(); p.bitWhere = place(e.x, e.z);
        break;
      }
      case 'hurt': {
        const t = { stray: 'Hit by a stray bullet', shot: 'Shot by police who mistook them for an attacker', car: 'Clipped by a panicking driver', blast: 'Thrown by an explosion', crash: 'Hurt in a car crash', heat: 'Collapsed from the heat', robbed: 'Robbed at gunpoint' }[e.how] || 'Hurt';
        log(p, `${t} ${spot(p, e.x, e.z)}.`, e.how !== 'robbed');
        p.hurtHow = e.how;
        break;
      }
      case 'bit': if (p.turnedAt || p.preZombie) { p.zBit = (p.zBit || 0) + 1; if (p.zBit === 1 || p.zBit % 5 === 0) log(p, p.zBit === 1 ? `Caught someone ${spot(p, e.x, e.z)}.` : `${p.zBit} people bitten now.`); } break;
      case 'turned': log(p, `Turned ${spot(p, e.x, e.z)}.${p.bitClock ? ` Bitten at ${p.bitClock}.` : ''}`, true); p.turnClock = clockStr(); p.turnWhere = place(e.x, e.z); break;
      case 'died': {
        const how = { zombie: 'Pulled down by the infected', headshot: 'Shot', shot: 'Shot', explosion: 'Killed in an explosion', crush: 'Hit by a vehicle', fire: 'Caught in a fire', collateral: 'Caught in the crossfire' }[e.cause] || 'Died';
        if (!p.turnedAt) log(p, `${how} ${spot(p, e.x, e.z)}.`, true);
        break;
      }
      case 'destroyed': log(p, `Put down ${spot(p, e.x, e.z)}.`, true); break;
    }
  }
}

// ---------- things noticed over time (only for people being watched closely) ----------
export function observe(p, ctx) {
  const o = p.obs || (p.obs = { heard: {}, saw: false, know: 0, supLow: false, passMax: 0, passT: 0, lastIn: -1, fam: {} });
  const m = p.mind; if (!m) return;
  const i = ctx.i, inB = ctx.inB;
  // first time they hear each kind of trouble
  if (i >= 0 && A.st[i] === ST.ALIVE) {
    for (const n of W.noises) {
      if (!n.scary && n.kind !== 'alarm') continue;
      const d2 = (n.x - A.x[i]) ** 2 + (n.z - A.z[i]) ** 2; if (d2 > n.r * n.r || d2 < 100) continue;
      const kind = n.r >= 250 ? 'blast' : n.r >= 120 ? 'gunfire' : n.r >= 80 ? 'siren' : 'scream';
      if (o.heard[kind]) continue; o.heard[kind] = true;
      const dir = dirWord(n.x - A.x[i], n.z - A.z[i]), dist = Math.sqrt(d2);
      const blocks = dist > 160 ? 'a few blocks' : dist > 90 ? 'two blocks' : dist > 40 ? 'a block' : 'just';
      const what = { blast: 'an explosion', gunfire: 'gunfire', siren: 'sirens', scream: 'screaming' }[kind];
      log(p, `Heard ${what} ${blocks} ${dir}.${kind !== 'siren' ? ` Fear jumped to ${Math.round(Math.max(A.fear[i], A.panic[i] * 0.8) * 10)}/10.` : ''}`);
    }
    if (!o.saw && ctx.sn && ctx.sn.attack >= 0) {
      o.saw = true; const v = ctx.sn.attack;
      log(p, `Saw ${ident(A.pid[v] >= 0 ? A.pid[v] : 0).fem ? 'a woman' : 'a man'} pulled down ${spot(p, A.x[v], A.z[v])}.${W.phase <= 2 ? ' Thought it was a fight.' : ''}`, true);
    }
  }
  // what they believe is going on
  const know = m.know || 0;
  if (know > o.know) {
    o.know = know;
    log(p, know === 1 ? pickH(p, 7, ['The radio says it\'s a riot downtown.', 'Somebody said there\'s rioting a few blocks over.', 'Phone alerts: civil unrest. Stay away from downtown.'])
      : pickH(p, 8, ['The TV says the attackers are infected. The dead are getting back up.', 'It isn\'t a riot. People are coming back after they die.', 'They\'re saying it on the news now: infected. Don\'t get bitten.']), true);
  }
  // going in, coming out
  if (inB !== o.lastIn) {
    if (inB >= 0) { const b = C.buildings[inB]; log(p, `${pickH(p, 9, ['Slipped into', 'Ducked into', 'Got inside'])} ${b.name || 'the building at ' + place(b.door.x, b.door.z)}${b.inf > 0 ? '. Something was already in there.' : '.'}`); o.passMax = 0; }
    else if (o.lastIn >= 0) { const b = C.buildings[o.lastIn]; log(p, `Left ${b.name || 'the building at ' + place(b.door.x, b.door.z)}.`); }
    o.lastIn = inB;
  }
  // hiding while the dead walk past outside
  if (inB >= 0) {
    const b = C.buildings[inB];
    let n = 0; for (let j = 0; j < A.n; j++) if (A.st[j] === ST.ZOMBIE && (A.x[j] - b.door.x) ** 2 + (A.z[j] - b.door.z) ** 2 < 400) n++;
    if (n > o.passMax) { o.passMax = n; o.passT = W.t; }
    if (o.passMax >= 3 && n === 0 && W.t - o.passT > 5) {
      log(p, `${m.choice === 'HIDE' ? 'Stayed silent' : 'Held still'} while ${o.passMax} infected passed outside.`, o.passMax >= 6);
      if (o.passMax >= 6) grow(p, p.id.skill === 'stealth' ? 'skill' : 'nerve', 1, 'kept still while they passed');
      o.passMax = 0;
    }
  }
  if (!o.supLow && m.sup < 0.25) { o.supLow = true; log(p, pickH(p, 10, ['Supplies ran low. Last of the water.', 'Nothing left to eat but crackers.', 'Running out of water.'])); }
  if (o.supLow && m.sup > 0.5) o.supLow = false;
  // family news, when they'd plausibly learn it (seen, or on a call)
  for (const bd of bonds(p)) {
    if (bd.rel !== 'family') continue;
    const tr = bondTruth(bd.pid), prev = o.fam[bd.pid];
    if (prev === undefined) { o.fam[bd.pid] = tr; continue; }
    if (tr === prev) continue;
    const learnt = m.lastCallT && W.t - m.lastCallT < 3 || seesPerson(i, bd.pid);
    if (!learnt) continue;
    o.fam[bd.pid] = tr;
    const nm = relName(p.pid, bd.pid);
    if (tr === 'turned') log(p, seesPerson(i, bd.pid) ? `Saw ${nm}. Not ${nm} anymore.` : `${nm}'s phone was answered by breathing. Just breathing.`, true);
    else if (tr === 'dead') log(p, `Found out ${nm} is gone.`, true);
    else if (tr === 'safe') log(p, `${nm} made it out of the city.`, true);
  }
}
function seesPerson(i, pid) {
  if (i < 0) return false;
  const j = slotOf(pid, A); if (j < 0) return false;
  return (A.x[j] - A.x[i]) ** 2 + (A.z[j] - A.z[i]) ** 2 < 400;
}
function dirWord(dx, dz) {
  const a = Math.atan2(dx, -dz) * 180 / Math.PI;
  return a > -45 && a <= 45 ? 'north' : a > 45 && a <= 135 ? 'east' : a > -135 && a <= -45 ? 'west' : 'south';
}

// ---------- thoughts ----------
export function thought(p, st) {
  const m = p.mind, id = p.id;
  const fam = bonds(p).filter((b) => b.rel === 'family');
  const missing = fam.find((b) => { const t = bondTruth(b.pid); return t === 'unknown' || t === 'inside' || t === 'out'; });
  const nm = missing ? relName(p.pid, missing.pid) : null;
  const k = Math.floor(W.t / 12 + (p.pid % 5));
  const one = (arr) => arr[k % arr.length];
  if (st.code === 'ZOMBIE') {
    const s = p.stim;
    return one(['…', '(a sound, somewhere)', '(hungry)', s && W.t - s.t < 20 ? '(that noise again)' : '(nothing)']);
  }
  if (['DECEASED', 'GONE'].includes(st.code)) return '';
  if (['EVACUATED', 'ESCAPED'].includes(st.code)) return nm ? `Did ${nm} make it?` : 'Made it out.';
  if (st.code === 'BITTEN') return one(st.hidden ? ['It\'s just a scratch. It\'s just a scratch.', 'Nobody can know.', nm ? `I need to see ${nm} one more time.` : 'I feel so cold.', 'Maybe it\'s not what they say it is.'] : ['How long do I have?', nm ? `Tell ${nm} I tried.` : 'I don\'t want to be one of them.']);
  if (!m) return '';
  const fear = m.lastFear || 0;
  const c = m.choice;
  if (m.worry > 0.55 && nm) return one([`Why isn't ${nm} answering?`, `${nm} would know what to do.`, `Please let ${nm} be inside somewhere.`, `I have to get to ${nm}.`]);
  if (m.sup < 0.25) return one(['There\'s nothing left to drink.', 'We can\'t stay here much longer.', 'One more day. Maybe.']);
  if (c === 'RUN') return one(['Just need to reach the checkpoint.', 'Don\'t stop. Don\'t look back.', W.evacOn ? 'The buses. Get to the buses.' : 'Get out of the city.']);
  if (c === 'HIDE') return one(['Don\'t make a sound.', 'They\'ll pass. They have to pass.', 'Breathe slower.', 'Stay away from the windows.']);
  if (c === 'BOARD') return one(['Break up the table. We need boards.', 'Every nail is a dinner bell. Keep going anyway.', 'Over the glass. All of them.']);
  if (c === 'BRACE') return one(['Not a sound. Just push the wardrobe over.', 'Hammering will bring them. Use the shelves.', 'Lean on it. Don\'t let it move.']);
  if (c === 'DARK') return one(['Lights off. They can see the lights.', 'Sit in the dark. Don\'t give them a reason.', 'Kill the lamps.']);
  if (c === 'BARR') return one(['Push it against the door. Now.', 'Is the furniture going to be enough?', 'Hold the door. Just hold it.']);
  if (c === 'FIGHT') return one(['Aim for the head.', 'Make it count.', 'Come on. Come on.']);
  if (c === 'FREEZE') return one(['Move. Why can\'t I move?', '…', 'No no no no.']);
  if (c === 'DISTRACT') return one(['Give them something else to listen to.', 'Over there. Go over there.']);
  if (c === 'HOME') return one(['Just get home.', 'Home. Lock the door. Wait it out.', id.traits.includes('has a dog') ? 'Biscuit is alone in the apartment.' : 'Almost home.']);
  if (c === 'FAMILY' || c === 'CALL') return nm ? one([`Pick up, ${nm}. Pick up.`, `Where are you, ${nm}?`, `I'm coming, ${nm}.`]) : 'Where is everyone?';
  if (c === 'HELP') return one(['I can\'t just leave them.', 'Hold on, I\'m coming!']);
  if (c === 'HOLD') return one(W.lethal ? ['Hold the line.', 'Aim for the head.', 'There\'s too many.'] : ['Rioters, probably on something.', 'Keep them back.', 'Where is the backup?']);
  if (c === 'FALL') return 'Too many. Back up, back up.';
  if (c === 'DESERT') return 'I didn\'t sign up for this.';
  if (c === 'WATCH') return one(['What is he doing to that guy?', 'Is this a movie?', 'Somebody should call someone.']);
  if (c === 'GROUP') return 'Safer with other people.';
  if (c === 'SCAV') return one(['Water. Batteries. Anything.', 'Check the kitchen.']);
  if (c === 'OPEN') return 'We can\'t leave them out there.';
  if (c === 'SHUT') return one(['Don\'t open it. Don\'t.', 'What if one of them is bitten?']);
  if (st.code === 'SHELTERING' || st.code === 'HIDING') return W.phase <= 2 ? one(['Is this a riot? The radio keeps saying riot.', 'Keep the TV on. Wait for news.']) : one(['How long until help comes?', 'Stay inside. Lock the door.']);
  return W.phase === 0 ? one(['Just another day.', 'Need to grab lunch.', 'Traffic is a mess again.']) : one(['What are all the sirens about?', 'Something is wrong downtown.', 'Should I call home?']);
}

// ---------- stats that change with experience ----------
const STAT_NAME = { nerve: 'Nerve', fitness: 'Fitness', skill: 'Skill', empathy: 'Empathy' };
export function grow(p, key, d, why) {
  const v0 = p.st[key], lim0 = p.st0[key];
  const v = Math.max(1, Math.min(10, Math.max(lim0 - 3, Math.min(lim0 + 3, v0 + d))));
  if (v === v0) return false;
  p.st[key] = v;
  log(p, `${STAT_NAME[key]} ${v0} → ${v} (${why}).`, true);
  return true;
}
