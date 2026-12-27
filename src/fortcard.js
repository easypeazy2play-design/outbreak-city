// The card for one stronghold: who is left, how long the food and bullets last, what has happened, and what you can do for them.
import { W } from './state.js';
import { fmtClock } from './util.js';
import { headcount, foodLeft, ammoLeft, mood, canHelp, help, runSays } from './strongholds.js';
import { roofY } from './state.js';

let el = null, cur = null, last = 0;
export const fortOpen = () => cur;
export function initFortCard(root, onOpen) {
  el = root; el.addEventListener('click', (e) => { const t = e.target.closest('[data-a]'); if (!t || !cur) return; const a = t.dataset.a; if (a === 'run') { const m = fortMarks().find((q) => q.kind === 'run' && q.run === cur.runs[+t.dataset.k]); if (m && initFortCard.go) initFortCard.go(m); return; } if (a === 'close') closeFort(); else if (help(cur, a)) draw(true); });
  initFortCard.on = onOpen;
}
export function openFort(s) { cur = s; el.style.display = 'block'; document.body.classList.add('fort-open'); if (initFortCard.on) initFortCard.on(); draw(true); }
export function closeFort() { cur = null; el.style.display = 'none'; document.body.classList.remove('fort-open'); }
const bar = (name, v, note) => `<div class="fb${v < 0.22 ? ' low' : ''}"><span>${name}</span><i><u style="width:${Math.round(v * 100)}%"></u></i><b>${note}</b></div>`;
function draw() {
  const s = cur; if (!s) return; const [st, say] = mood(s), live = !s.fallen && !s.done, n = live ? headcount(s) : 0, out = s.runs.reduce((q, r) => q + r.mem.length, 0), min = s.food / Math.max(1, n) / 0.011 / 60;
  const kind = s.fallen ? 'Overrun' : s.done ? 'Evacuated' : s.stage === 2 ? 'Walled block' : s.fort && s.fort.stage === 1.5 ? 'Building a wall' : 'Fortified building';
  const B = (k, t, wait) => `<button data-a="${k}"${canHelp(s, k) ? '' : ' disabled'}>${canHelp(s, k) || !live ? t : wait}</button>`;
  const h = `<div class="fh"><div><div class="fn">${s.name[0].toUpperCase() + s.name.slice(1)}</div><div class="fk">${kind}${live && s.floors > 1 && s.lostF ? `, ${s.floors - s.lostF} of ${s.floors} floors held` : ''}</div></div><button data-a="close" title="Close">Close</button></div>
    <div class="fs s${st}">${say[0].toUpperCase() + say.slice(1)}</div>
    ${live ? `<div class="fp"><b>${n}</b> people${out ? `, <b>${out}</b> out looking for supplies` : ''}<br><b>${s.armed}</b> armed, <b>${s.killed}</b> infected put down</div>${bar('Food', foodLeft(s), s.food <= 0 ? 'none' : min < 1 ? 'under a minute' : `about ${Math.round(min)} min`)}${bar('Bullets', ammoLeft(s), Math.max(0, s.ammo))}
    ${s.runs.map((r, k) => { const q = runSays(r); return q ? `<button class="frun" data-a="run" data-k="${k}"><i></i><span>${q.sub[0].toUpperCase() + q.sub.slice(1)}</span><u>Show</u></button>` : ''; }).join('')}
    <div class="fa">${B('supplies', 'Drop supplies', 'Supplies on the way')}${B('soldiers', 'Send soldiers', 'Soldiers on the way')}${B('heli', 'Rescue helicopter', 'Helicopter on the way')}</div>` : `<div class="fp"><b>${s.saved}</b> got out, <b>${s.killed}</b> infected put down</div>`}
    <div class="fl">${s.log.map((l) => `<div><time>${fmtClock(l.clock)}</time><span>${l.text}</span></div>`).join('')}</div>`;
  if (h !== el._h) { el._h = h; el.innerHTML = h; el.style.setProperty('--hue', s.hue); }
}
export function updateFortCard() { if (!cur) return; if (!(W.strong || []).includes(cur)) { closeFort(); return; } const t = performance.now(); if (t - last > 400) { last = t; draw(); } }
// for the signs on the map
export function fortMarks() {
  const l = []; for (const s of W.strong || []) { if ((s.fallen || s.done) && W.t - (s.endT || 0) > 45) continue; const b = s.b, [st, say] = mood(s); l.push({ kind: 'fort', hue: s.hue, s: s.done ? 0 : st, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, y: roofY(b.h) * (1 - (b.open || 0)) + 2.4, name: s.name[0].toUpperCase() + s.name.slice(1), sub: say, badge: s.fallen || s.done ? '' : headcount(s), pick: () => openFort(s) }); }
  for (const s of W.strong || []) if (!s.fallen && !s.done) for (const r of s.runs) { const q = runSays(r); if (q) l.push({ kind: 'run', s: q.hot ? 1 : 0, x: q.x, z: q.z, y: 3, name: `${s.name[0].toUpperCase() + s.name.slice(1)} group`, sub: q.sub, hue: s.hue, route: q.route, run: r, back: q.back, pick: () => { openFort(s); if (q.pid >= 0 && fortMarks.follow) fortMarks.follow(q.pid); } }); }
  return l;
}
