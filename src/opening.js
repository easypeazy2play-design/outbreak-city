// Every run begins with one person. Before the clock starts we meet them: who they are, who they live with, where
// those people are right now, and how it happened. Then the time they have left starts running out.
import { W } from './state.js';
import { C, RP, locName } from './city.js';
import { useOf } from './interiors.js';
import { ident, household, contacts, insideOf, where } from './persons.js';

const $ = (id) => document.getElementById(id);
const pick = (a) => a[(Math.random() * a.length) | 0];
const HOW = [
  'Stopped to help a man who had collapsed at a bus stop. The man bit.',
  'Bitten on the forearm breaking up a fight outside a corner store.',
  'Bitten by a sick dog on the way home last night. Has not told anyone.',
  'Scratched on the subway by someone who would not stop screaming.',
  'Cut a hand cleaning up after a break-in. The blood was not all from the burglar.',
  'Sat with a feverish stranger until the ambulance came. It took too long.',
  'Bitten through a glove at work. Wrapped it, finished the shift, went home.',
];
const FEEL = ['Fever since dawn.', 'Cannot keep water down.', 'Hands will not stop shaking.', 'Says it is only the flu.', 'The bandage keeps soaking through.', 'Has stopped answering the phone.'];

const relation = (me, o) => {
  const d = o.age - me.age;
  if (o.age < 18 && d < -15) return o.fem ? 'daughter' : 'son';
  if (d < -17) return o.fem ? 'daughter' : 'son';
  if (d > 38) return o.fem ? 'grandmother' : 'grandfather';
  if (d > 17) return o.fem ? 'mother' : 'father';
  return null;
};
export function castPatientZero() {
  let best = null, bs = -1;
  const homes = C.buildings.filter((b) => b.draw && !b.channel && !b.shelter && !b.station && !b.hospital && b.door && b.door.wx !== undefined && b.pid0 >= 0 && b.occ >= 4 && b.occ <= 90 && b.door.x > RP(1) && b.door.x < RP(9) && b.door.z > RP(1) && b.door.z < RP(10) && ['house', 'apartment'].includes(useOf(b)));
  for (let k = 0; k < 90 && homes.length; k++) {
    const b = pick(homes), pid = b.pid0 + ((Math.random() * b.occ) | 0), me = ident(pid); if (me.age < 19 || me.age > 74) continue;
    const fam = household(pid), s = (fam.length ? 2 : 0) + Math.min(3, fam.length) + (b.occ > 10 ? 1 : 0) + Math.random() * 1.5;
    if (s > bs) { bs = s; best = { b, pid, me, fam }; }
  }
  if (!best) { W.p0plan = null; return null; }
  const { b, pid, me, fam } = best; let partner = false; const doing = ['home, in the next room', 'home, asleep', 'home, cooking', 'home, knocking on the door', 'home, on the phone', 'home, watching the news'];
  const people = fam.filter((q) => ident(q).first !== me.first).slice(0, 4).map((q) => {
    const o = ident(q); let r = relation(me, o); if (!r) { if (!partner && o.age > 17) { r = 'partner'; partner = true; } else r = o.age < 18 ? (o.fem ? 'sister' : 'brother') : 'housemate'; }
    const at = insideOf(q); return { name: o.first, age: o.age, r, at: at === b.id ? doing.splice((Math.random() * doing.length) | 0, 1)[0] : at >= 0 ? 'inside, ' + locName(C.buildings[at].door.x, C.buildings[at].door.z) : 'out in the city' };
  });
  for (const c of contacts(pid)) if (people.length < 4) { const o = ident(c.pid), at = insideOf(c.pid); people.push({ name: o.first + ' ' + o.last, age: o.age, r: c.rel, at: at >= 0 ? locName(C.buildings[at].door.x, C.buildings[at].door.z) : 'out in the city' }); }
  where.set(pid, { b: b.id, in: true }); b.firstZ = pid;
  W.p0plan = { pid, b, me, people, how: pick(HOW), feel: pick(FEEL), left: 26 + Math.random() * 18, end: 0 };
  return W.p0plan;
}
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.max(0, Math.floor(t % 60))).padStart(2, '0')}`;
export function showOpening() {
  const p = W.p0plan, el = $('p0card'); W.hold = true; $('start').style.display = 'grid'; document.body.classList.add('opening');
  if (!p) { el.innerHTML = '<p class="how">Nobody knows yet where it begins.</p>'; return; }
  el.innerHTML = `<div class="k">It begins with one person</div><div class="nm">${esc(p.me.name)}</div><div class="jb">${p.me.age} · ${esc(p.me.job)} · ${esc(locName(p.b.door.x, p.b.door.z))}</div>
    <p class="how">${esc(p.how)} ${esc(p.feel)}</p>${p.people.length ? '<div class="fam">' + p.people.map((q) => `<div><b>${esc(q.name)}</b><span>${esc(q.r)}, ${q.age}</span><em>${esc(q.at)}</em></div>`).join('') + '</div>' : ''}
    <div class="left"><i></i>Time left <b>${mmss(p.left)}</b></div>`;
}
export function closeOpening() { W.hold = false; $('start').style.display = 'none'; document.body.classList.remove('opening'); }
let last = '';
export function updateP0Chip() { // the same person, still counting, in a small line under the clock
  const p = W.p0plan, el = $('p0chip'); let t = '';
  if (p && !W.hold && W.p0 && !p.gone) { const left = p.end - W.t; if (left > 0) t = `<b>${esc(p.me.name)}</b> has ${mmss(left)}`; else if (left > -14) t = `<b>${esc(p.me.name)}</b> has turned`; else p.gone = true; }
  if (t !== last) { last = t; el.innerHTML = t; el.style.display = t ? 'block' : 'none'; }
}
