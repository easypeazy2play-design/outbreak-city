// The city's voice going quiet: escalating TV news, a police channel that thins out as units are lost,
// the last officer still calling in, civilians begging for help on CB, then the emergency broadcast and dead air.
import { W } from './state.js';
import { C, locName } from './city.js';
import { A, ST, RO, S } from './sim.js';
import { UNITS, radio } from './response.js';
import { sfx } from './audio.js';
import { R, pick } from './util.js';

const fmt = (n) => Math.round(n).toLocaleString('en-US');
// headline pools per stage; functions get live numbers
const NEWS = {
  0: [() => 'San Aurelio: sunny, 24°C. Downtown traffic moving normally.', () => 'Arroyo Stadium sold out for Saturday night\'s game.', () => 'City council approves new Metro line extension.'],
  1: [(c) => `BREAKING: Reports of a violent disturbance downtown near ${c.loc}.`, (c) => `Police urge residents to avoid the area around ${c.loc}.`, () => 'Witnesses describe the attackers as "out of their minds", biting people.'],
  2: [() => 'LIVE: Police declare a tactical alert as rioting spreads through downtown San Aurelio.', (c) => `Hospitals report a surge of bite injuries. ${fmt(c.dead)} confirmed dead.`, () => 'Unconfirmed reports: attackers keep coming after being shot.', () => 'Mayor\'s office: "This is a public safety emergency. Stay home."'],
  3: [() => 'CONFIRMED: Officials say the attackers are infected and the dead are reanimating. Stay indoors.', (c) => `Death toll rises to ${fmt(c.dead)}. Authorities have lost count of the infected.`, () => 'Do not approach anyone who appears sick or injured. Lock your doors.', () => 'Freeways out of the city are at a standstill.'],
  4: [() => 'EVACUATION: National Guard seals downtown; buses running from designated pickup points.', () => 'Do not attempt to cross military checkpoints on foot.', (c) => `${fmt(c.evac)} residents evacuated so far. Bridges east are the only way out.`, () => 'Power outages spreading across the west side.'],
  5: [() => 'MILITARY TAKES CONTROL: West San Aurelio abandoned. Air strikes reported over downtown.', () => 'We are losing contact with our crews in the field.', () => 'If you are west of the river... stay where you are.', () => 'Communications are failing across the region.'],
};
const COLLAPSE = ['Governor declares martial law. The state government has relocated.', 'All residents remaining in the city are to shelter in place until further notice.', 'We... we have been told to leave the studio. We are staying on air as long as we can.'];
const EAS = 'EMERGENCY ALERT SYSTEM  •  A STATE OF EMERGENCY IS IN EFFECT FOR SAN AURELIO COUNTY  •  SHELTER IN PLACE  •  DO NOT ATTEMPT TO LEAVE  •  DO NOT APPROACH THE INFECTED  •  THIS IS NOT A TEST  •  ';
const LAST_WORDS = 'If anyone is still watching this, get to the east side. Don\'t wait for the buses, just—';

let st = null;
export function resetBroadcast() { st = { idx: 0, nextNews: 0, mode: '', stage: -1, lastCop: -1, lastCopT: 0, copLines: 0, nextCB: 0, nextUnanswered: 0, silent: false, nextStatic: 0 }; W.newsMode = ''; }

export function updateBroadcast(step) {
  if (!st) resetBroadcast();
  const c = { loc: W.firstCall ? locName(W.firstCall.x, W.firstCall.z) : 'downtown', dead: W.stats.killed, evac: W.stats.evacuated };
  if (W.ended) { if (W.standDown) { st.mode = ''; W.newsMode = ''; } return; }
  // how far gone things are past the military takeover
  const t5 = W.phase >= 5 ? W.t - W.phaseSimT[5] : -1;
  let stage = W.phase;
  if (t5 > 150) stage = 6;   // collapse
  if (t5 > 330) stage = 7;   // emergency broadcast
  if (t5 > 520) stage = 8;   // dead air
  if (stage !== st.stage) {
    st.stage = stage; st.idx = 0; st.nextNews = W.t;
    if (stage === 4 || stage === 7) sfx('eas', null, null, 1);
    if (stage === 5) sfx('bells', null, null, 0.8);
    if (stage === 6) radio('EAS', 'Governor declares martial law. State government relocated to Sacramento.');
    if (stage === 7) radio('EAS', 'This is the Emergency Alert System. This is not a test.');
  }
  // ticker
  if (W.t >= st.nextNews) {
    const big = (W.hordes || []).filter((h) => !h.into).sort((a, b) => b.n - a.n)[0];
    if (stage >= 3 && stage <= 5 && big && big.n >= 120 && Math.random() < 0.2 && !/^HELICOPTER/.test(W.news || '')) { W.news = `HELICOPTER FOOTAGE: A mass of infected, ${big.n >= 400 ? 'many hundreds' : 'hundreds'} strong, moving through the streets near ${locName(big.x, big.z)}.`; W.newsMode = ''; st.nextNews = W.t + R(18, 30); }
    else if (stage <= 5) { const pool = NEWS[stage]; W.news = pool[st.idx % pool.length](c); st.idx++; W.newsMode = ''; st.nextNews = W.t + R(18, 30); }
    else if (stage === 6) { W.news = st.idx < COLLAPSE.length ? COLLAPSE[st.idx] : LAST_WORDS; st.idx++; W.newsMode = ''; st.nextNews = W.t + (st.idx > COLLAPSE.length ? 999 : 35); }
    else if (stage === 7) { W.news = EAS + EAS; W.newsMode = 'eas'; st.nextNews = W.t + 60; sfx('eas', null, null, 0.9); }
    else { W.news = '— — —   NO SIGNAL   — — —'; W.newsMode = 'dead'; st.nextNews = W.t + 1e9; sfx('static', null, null, 1.5); }
  }
  if (stage === 8 && W.t > st.nextStatic) { st.nextStatic = W.t + R(25, 60); sfx('static', null, null, 0.6); }

  // police channel: dispatch keeps calling units that never answer
  if (W.phase >= 4 && W.t > st.nextUnanswered) {
    st.nextUnanswered = W.t + R(25, 50);
    const lost = UNITS.filter((u) => u.dead && u.type !== 'guard');
    if (lost.length) { const u = pick(lost); radio('DISP', `${u.call}, ${u.call}, dispatch... come back?  ...  ${u.call}?`); }
  }
  // the last officer: when the police are nearly gone, one keeps checking in until they stop
  const cops = [];
  for (let i = 0; i < A.n; i++) if (A.st[i] === ST.ALIVE && (A.role[i] === RO.COP || A.role[i] === RO.SWAT)) cops.push(i);
  if (W.phase >= 5 && cops.length > 0 && cops.length <= 10) {
    if (st.lastCop < 0 || A.st[st.lastCop] !== ST.ALIVE) {
      if (st.lastCop >= 0 && st.copLines > 0) { radio('DISP', 'Unit... unit, respond. ...Anyone on this channel?'); st.copLines = 0; }
      st.lastCop = pick(cops); st.lastCopT = W.t + R(5, 15);
      st.call = `${(Math.random() * 9 + 1) | 0}-Adam-${(Math.random() * 80 + 10) | 0}`;
    }
    if (W.t > st.lastCopT) {
      const i = st.lastCop, where = locName(A.x[i], A.z[i]);
      const lines = [`This is ${st.call}. Still holding near ${where}. Anyone copy?`, `${st.call}... I'm still here. ${where}. Is anybody left?`, `${st.call}. Running low on ammo. They're all around the building.`, `${st.call}... if anyone hears this... tell my wife—`];
      radio('UNIT', lines[Math.min(st.copLines, lines.length - 1)]);
      st.copLines++; st.lastCopT = W.t + R(40, 90) * (1 + st.copLines * 0.4);
    }
  } else if (W.phase >= 5 && cops.length === 0 && !st.silent) {
    st.silent = true; radio('DISP', '...'); sfx('static', null, null, 1.2);
  }
  // CB: civilians trapped in buildings broadcasting for help
  if (W.phase >= 3 && W.t > st.nextCB) {
    st.nextCB = W.t + R(30, 70);
    const trapped = C.buildings.filter((b) => b.draw && !b.collapsed && b.occ >= 4 && (b.inf > 0 || b.barr > 0.5 || b.dst === 1));
    if (trapped.length) {
      const b = pick(trapped), where = b.name || `the building on ${locName(b.door.x, b.door.z)}`;
      const n = b.occ;
      const msg = b.inf > 0
        ? pick([`They're inside! ${where}! Oh God, they're in here!`, `Anyone! ${where}, they got through the door, we're upstairs!`, `Please... ${where}... we can hear them on the stairs.`])
        : pick([`Is anyone out there? We're in ${where}. There's ${n} of us.`, `This is ${where}. ${n} people. We barricaded the door. We need water.`, `Anyone on this channel... ${where}... we have kids with us.`, `We can see the smoke from ${where}. Is the military coming? Hello?`]);
      radio('CB', msg);
    }
  }
}
