// The worn finish shared by every part of the interface: plates with ragged, chipped edges, scuffs and grain, all drawn
// here once at start-up and handed to the stylesheet as pictures.
function rng(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const url = (c) => `url(${c.toDataURL('image/png')})`;
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
// an outline that wanders in and out, with a bite taken here and there
function ragged(g, w, h, m, amp, r) {
  const pts = [], side = (x0, y0, x1, y1, nx, ny) => {
    const L = Math.hypot(x1 - x0, y1 - y0); let bite = 0;
    for (let t = 0; t < L; t += 2.2) { if (bite > 0) bite--; else if (r() < 0.018) bite = 2 + r() * 5; const o = r() * amp * 0.45 + (bite ? amp * (0.5 + r() * 0.5) : 0), k = t / L; pts.push([x0 + (x1 - x0) * k + nx * o, y0 + (y1 - y0) * k + ny * o]); }
  };
  side(m, m, w - m, m, 0, 1); side(w - m, m, w - m, h - m, -1, 0); side(w - m, h - m, m, h - m, 0, -1); side(m, h - m, m, m, 1, 0);
  g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
}
function plate({ size = 256, m = 6, amp = 5, base, edge, scuff, alpha = 1, seed, grain = 0.05, marks = 1 }) {
  const [c, g] = cv(size, size), r = rng(seed); g.save(); ragged(g, size, size, m, amp, r); g.clip(); g.globalAlpha = alpha; g.fillStyle = base; g.fillRect(0, 0, size, size); g.globalAlpha = 1;
  for (let k = 0; k < 7 * marks; k++) { const x = r() * size, y = r() * size, R = 14 + r() * 46, q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, `rgba(${scuff},${0.05 + r() * 0.05})`); q.addColorStop(1, `rgba(${scuff},0)`); g.fillStyle = q; g.fillRect(0, 0, size, size); } // smudges
  for (let k = 0; k < size * size * 0.05; k++) { g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${r() * grain * 2.4})` : `rgba(${scuff},${r() * grain * 1.8})`; g.fillRect(r() * size, r() * size, 1 + r(), 1 + r()); }
  for (let k = 0; k < 11 * marks; k++) { g.strokeStyle = `rgba(${scuff},${0.05 + r() * 0.12})`; g.lineWidth = 0.4 + r() * 0.7; const x = r() * size, y = r() * size, a = -0.5 + r() * 0.5 + (r() < 0.25 ? 1.4 : 0), L = 12 + r() * 60; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * L * 0.5 + r() * 5, y + Math.sin(a) * L * 0.5, x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); } // scratches
  g.restore(); const r2 = rng(seed); ragged(g, size, size, m, amp, r2); g.strokeStyle = edge; g.lineWidth = 1.6; g.stroke(); // rubbed along the edge
  return url(c);
}
function specks(size, n, big, col, seed) { const [c, g] = cv(size, size), r = rng(seed); g.fillStyle = col; for (let k = 0; k < n; k++) { const x = r() * size, y = r() * size, s = 0.4 + r() * r() * big; g.globalAlpha = 0.35 + r() * 0.65; g.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283, q = s * (0.5 + r()); g.lineTo(x + Math.cos(a) * q * 1.5, y + Math.sin(a) * q); } g.fill(); } return c; }
export function wornUI() {
  const st = document.documentElement.style, set = (k, v) => st.setProperty(k, v);
  set('--w-panel', plate({ size: 512, m: 7, amp: 6, marks: 2.4, base: '#1b1812', alpha: 0.975, edge: 'rgba(214,200,170,0.34)', scuff: '222,206,172', seed: 11 }));
  const b = { size: 128, m: 4, amp: 3.4, marks: 0.6, grain: 0.07 };
  set('--w-btn', plate({ ...b, base: '#3a352a', edge: 'rgba(226,212,180,0.38)', scuff: '235,220,188', seed: 23 }));
  set('--w-on', plate({ ...b, base: '#7a5c26', edge: 'rgba(240,214,150,0.6)', scuff: '20,15,8', seed: 31 }));
  set('--w-red', plate({ ...b, base: '#9c3e2b', edge: 'rgba(240,190,165,0.5)', scuff: '30,12,8', seed: 47, marks: 1.2 }));
  set('--w-paper', plate({ ...b, base: '#e6dcc6', edge: 'rgba(90,76,52,0.5)', scuff: '110,88,56', seed: 59, marks: 1 }));
  set('--w-paper2', plate({ ...b, base: '#c6ccc7', edge: 'rgba(60,72,74,0.5)', scuff: '60,76,80', seed: 61, marks: 1 }));
  set('--w-field', plate({ ...b, base: '#100e0a', edge: 'rgba(214,200,170,0.28)', scuff: '222,206,172', seed: 71, marks: 0.4 }));
  set('--w-chips', url(specks(160, 230, 2.1, 'rgba(24,18,11,0.75)', 83))); // dark chips over painted things
  { const [c, g] = cv(300, 300); g.fillStyle = '#fff'; g.fillRect(0, 0, 300, 300); g.globalCompositeOperation = 'destination-out'; g.drawImage(specks(300, 520, 2.5, '#000', 97), 0, 0); g.globalAlpha = 0.5; g.drawImage(specks(300, 60, 7, '#000', 101), 0, 0); set('--w-mask', url(c)); } // letters with paint missing
}
