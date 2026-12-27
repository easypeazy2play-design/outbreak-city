// Signs that hover over the places that matter: a scrap of worn card with a symbol inked on it. The card changes when the
// place is in trouble or lost. Point at one for its name; click it to go there.
import { W } from './state.js';
import { roofY } from './state.js';
import { places } from './places.js';

const P = (d, extra = '') => `<svg viewBox="0 0 24 24"><path d="${d}"/>${extra}</svg>`;
const ICON = {
  hospital: P('M9.3 3.5h5.4v5.8h5.8v5.4h-5.8v5.8H9.3v-5.800H3.500V9.300h5.800z'),
  police: P('M12 2.500 20 5.300v5.900c0 5-3.300 8.700-8 10.500-4.700-1.800-8-5.500-8-10.500V5.300z', '<path class="k" d="m12 6.700 1.500 3.200 3.500.4-2.600 2.400.7 3.500-3.100-1.700-3.100 1.700.7-3.500L7 10.300l3.500-.4z"/>'),
  fire: P('M12.600 2.300c.6 3.100 5.900 5.800 5.900 11.500 0 4.200-2.900 7.200-6.500 7.200s-6.500-2.800-6.500-6.700c0-2.700 1.500-4.500 2.600-6.300.4 1.300 1 2 1.800 2.400-.2-3.200.7-6.200 2.700-8.100z', '<path class="k" d="M12.200 11.800c.3 1.600 2.500 2.600 2.500 5 0 1.600-1.100 2.600-2.600 2.600s-2.700-1-2.700-2.600c0-2.100 2-2.700 2.800-5z"/>'),
  guns: P('M2.500 7.200h17.800l1.200 1v3h-7.300l-.8 2.300H9.700l-2 6H3.200l1.700-6.300-2.400-2.800z', '<path class="k" d="M10.500 11.300h2.200l-.4 1.100h-2.100z"/>'),
  market: P('M2 3.500h3.200l.9 3H22l-2.300 8.200H8.400l.4 1.600h10.900v1.900H7.300L3.900 5.400H2zM9.200 19a1.700 1.700 0 1 1 0 3.400 1.700 1.700 0 0 1 0-3.400zm8.600 0a1.700 1.700 0 1 1 0 3.400 1.700 1.700 0 0 1 0-3.400z'),
  shelter: P('M12 3 22 11.500h-2.600V20.500H4.600V11.500H2z', '<path class="k" d="M12 11a1.700 1.700 0 1 1 0 3.400A1.700 1.700 0 0 1 12 11zm-3.200 7.600c0-2.300 1.300-3.500 3.200-3.500s3.200 1.200 3.200 3.500z"/>'),
  fort: P('M3.500 3.500h3.700v2.700h3V3.500h3.600v2.700h3V3.500h3.700v7.300l-1.700 1.400v8.300H5.200v-8.300L3.500 10.800z', '<path class="k" d="M12 13.300c1.500 0 2.400 1 2.400 2.500v4.700H9.600v-4.700c0-1.500.9-2.500 2.400-2.500z"/>'),
  run: P('M8.200 5.600C8.300 3.500 9.700 2.200 12 2.200s3.700 1.300 3.800 3.400c2.200.8 3.300 2.500 3.300 4.900v9.300c0 1.100-.8 1.900-1.900 1.900H6.800c-1.100 0-1.900-.8-1.900-1.900v-9.300c0-2.400 1.100-4.100 3.300-4.900zm1.900-.5h3.800c-.2-.8-.8-1.200-1.900-1.200s-1.700.4-1.900 1.200z', '<path class="k" d="M7.500 13.500h9v5.600h-9zm3.500 1.500v1.300h2V15z"/>'),
};
ICON.hq = ICON.police;
const SAY = {
  hospital: ['open', 'infected at the doors', 'overrun'], police: ['answering calls', 'under attack', 'lost, no more units'], hq: ['answering calls', 'under attack', 'lost'],
  fire: ['engines ready', 'under attack', 'lost, no more engines'], guns: ['open', 'infected close by', 'overrun'], market: ['open', 'infected close by', 'overrun'], shelter: ['standing', 'infected close by', 'overrun'],
};
let pool = [], root = null, go = null, cam = null, canvas = null;
export function initMarks(o) {
  ({ go, cam, canvas } = o); root = o.root;
  for (let k = 0; k < 34; k++) {
    const d = document.createElement('div'); d.className = 'mk'; d.innerHTML = '<div class="c"></div><div class="t"></div>'; root.appendChild(d);
    const m = { d, c: d.firstChild, t: d.lastChild, on: false }; pool.push(m);
    m.c.addEventListener('click', (e) => { e.stopPropagation(); if (m.it) go(m.it); });
    m.c.addEventListener('wheel', (e) => { e.preventDefault(); canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: e.deltaY, clientX: e.clientX, clientY: e.clientY, bubbles: false, cancelable: true })); }, { passive: false });
  }
}
const set = (e, k, v) => { if (e['_' + k] !== v) { e['_' + k] = v; if (k === 'html') e.innerHTML = v; else if (k === 'text') e.textContent = v; else e.className = v; } };
// a stronghold has its own sign, and keeps it for a while after it's gone
export const signed = (b) => !!b.strong && (!b.strong.fallen && !b.strong.done || W.t - (b.strong.endT || 0) <= 45);
const stadiumSays = (b, s) => { const S = W.stadium || {}, n = b.occ.toLocaleString('en-US'); return S.lost || s === 2 ? 'fallen' : !S.open ? 'closed' : b.inf > 0 ? `${n} inside, infected among them` : S.full ? `full, ${n} inside` : s === 1 ? `${n} inside, infected at the gate` : `${n} sheltering`; };
// project(x, y, z) -> [sx, sy, visible]
export function updateMarks(project, extra, ties = []) { // ties: [{ a, b }] strongholds that help each other
  if (!root) return; const list = [];
  for (const b of places()) {
    if (signed(b) || b.collapsed && b.place.kind !== 'hospital') continue; const p = b.place, s = p.lost ? 2 : p.hot ? 1 : 0;
    list.push({ b, kind: p.kind, s, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, y: roofY(b.h) * (1 - (b.open || 0)) + 1.5, name: b.name || '', sub: b.arena ? stadiumSays(b, s) : (SAY[p.kind] || SAY.shelter)[s] });
  }
  for (const e of extra) list.push(e);
  let k = 0; const far = cam.h > 520, close = cam.h < 60;
  for (const it of list) {
    const q = project(it.x, it.y, it.z); if (!q || k >= pool.length) continue; const m = pool[k++];
    m.it = it; if (!m.on) { m.on = true; m.d.style.display = 'block'; } { const t = `translate(${q[0].toFixed(1)}px, ${Math.max(q[1], 112).toFixed(1)}px)`; if (m.tf !== t) { m.tf = t; m.d.style.transform = t; } }
    set(m.d, 'cls', 'mk s' + it.s + (it.kind === 'fort' ? ' fort' : it.kind === 'run' ? ' run' : '') + (it.hue ? ' hued' : '') + (far ? ' far' : close ? ' close' : '') + (cam.h < 230 ? ' named' : '') + (W.tool ? ' off' : ''));
    if (m.hue !== it.hue) { m.hue = it.hue; m.d.style.setProperty('--hue', it.hue || 'transparent'); }
    set(m.c, 'html', ICON[it.kind] + (it.badge ? `<b>${it.badge}</b>` : '')); set(m.t, 'html', `${it.name}<em>${it.sub}</em>`);
  }
  drawRoutes([...ties.map((t) => ({ x: t.a.b.door.x, z: t.a.b.door.z, route: [0, [t.b.b.door.x, t.b.b.door.z]], hue: '#e6d6a4' })), ...list.filter((q) => q.route && q.route.length > 1)], project.raw);
  for (; k < pool.length; k++) if (pool[k].on) { pool[k].on = false; pool[k].d.style.display = 'none'; pool[k].it = null; }
}

// the way a group is walking: a dashed line in its own colour, chalked along the pavement
let svg = null; const lines = [];
function drawRoutes(l, raw) {
  if (!raw) return; if (!svg) { svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'routes'); root.prepend(svg); }
  let k = 0; if (cam.h < 620 && !W.tool) for (const it of l) {
    let d = '', on = false; const pts = [[it.x, it.z], ...it.route.slice(1)]; for (const [x, z] of pts) { const q = raw(x, 0.3, z); if (!q) { on = false; continue; } d += `${on ? 'L' : 'M'}${q[0].toFixed(0)} ${q[1].toFixed(0)}`; on = true; }
    let e = lines[k]; if (!e) { e = { a: document.createElementNS('http://www.w3.org/2000/svg', 'path'), b: document.createElementNS('http://www.w3.org/2000/svg', 'path') }; e.a.setAttribute('class', 'ra'); e.b.setAttribute('class', 'rb'); svg.append(e.a, e.b); lines[k] = e; }
    k++; e.a.setAttribute('d', d); e.b.setAttribute('d', d); e.b.style.stroke = it.hue; e.a.style.display = e.b.style.display = '';
  }
  for (; k < lines.length; k++) lines[k].a.style.display = lines[k].b.style.display = 'none';
}
