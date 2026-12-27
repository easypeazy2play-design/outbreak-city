// AI incident commander and AI-written radio/news (optional, see ai.js). The built-in response keeps running
// underneath; the commander adds its own orders on top and controls the rules of engagement and evacuation.
import { W, CFG, PHASES } from './state.js';
import { A, ST, zlist, S } from './sim.js';
import { locName } from './city.js';
import { UNITS, sendUnit, airstrike, setPhase, sealable, radio } from './response.js';
import { AI, aiActive, enqueue, chat, parseJSON, SYS_CMD, SYS_RADIO } from './ai.js';

let cmdT = 15, radT = 25, spots = [];
const SENT = new Set(); const MAXSENT = 6; // units the AI commander has sent; the city doesn't have endless trucks
export function resetAICmd() { SENT.clear(); cmdT = 15; radT = 25; spots = []; }

// the worst places right now: infected counted on a 60 m grid
function hotSpots() {
  const g = new Map();
  for (const i of zlist) { const k = Math.floor(A.x[i] / 60) * 1000 + Math.floor(A.z[i] / 60); const c = g.get(k) || { n: 0, x: 0, z: 0 }; c.n++; c.x += A.x[i]; c.z += A.z[i]; g.set(k, c); }
  return [...g.values()].sort((a, b) => b.n - a.n).slice(0, 6).map((c, k) => ({ id: 'S' + (k + 1), n: c.n, x: c.x / c.n, z: c.z / c.n, name: locName(c.x / c.n, c.z / c.n) }));
}
function picture() {
  spots = hotSpots();
  const u = UNITS.filter((q) => !q.dead).map((q) => `${q.call} (${q.type}, ${q.members.filter((i) => A.st[i] === ST.ALIVE).length} alive, ${q.state}) at ${locName(q.ax, q.az)}`).slice(0, 12);
  const living = S.street + S.indoor + S.responders;
  return [
    `Time ${Math.floor(W.clock / 3600) % 24}:${String(Math.floor(W.clock / 60) % 60).padStart(2, '0')}. Status: ${PHASES[W.phase].name} — ${PHASES[W.phase].sub}.`,
    `Living ${living}, infected ${S.zombies}, officers down ${W.stats.copsDown}, bitten officers ${W.stats.copsBitten}.`,
    `Lethal force authorized: ${W.lethal ? 'yes' : 'no'}. Evacuation ordered: ${W.evacOn ? 'yes' : 'no'}. Military airstrikes allowed: ${CFG.airstrikes && W.phase >= 4 ? 'yes' : 'no'}.`,
    `Units: ${u.length ? u.join('; ') : 'none'}.`,
    `Units you have dispatched that are still out: ${aiOut()}/${MAXSENT} (no more available beyond that). Spots that already have a unit within 80 m are covered.`,
    `Hot spots (id: what callers report): ${spots.map((s) => `${s.id}: ${s.n} attackers near ${s.name}`).join('; ') || 'none yet'}.`,
  ].join('\n');
}
function aiOut() { for (const u of [...SENT]) if (u.dead || !UNITS.includes(u)) SENT.delete(u); return SENT.size; }
function covered(s) { return UNITS.some((u) => !u.dead && Math.hypot(u.ax - s.x, u.az - s.z) < 80); }
function spot(id) { return spots.find((s) => s.id === String(id).toUpperCase()); }

export function updateAICmd(dt) {
  if (!aiActive() || W.ended) return;
  if (AI.commander && W.phase >= 1) {
    cmdT -= dt;
    if (cmdT <= 0) {
      cmdT = 15;
      const text = picture();
      enqueue(2.5, 'cmd', async () => {
        const r = parseJSON(await chat(SYS_CMD, text, 260));
        if (!r) return;
        let sends = 0;
        for (const o of (r.orders || []).slice(0, 3)) {
          if (o.do === 'send' && sends < 1) {
            const s = spot(o.at), t = ['patrol', 'swat', 'heavy', 'guard', 'mech'].includes(o.unit) ? o.unit : null;
            if (!s || !t || ((t === 'guard' || t === 'mech') && W.phase < 3)) continue;
            if (aiOut() >= MAXSENT || covered(s)) continue;
            SENT.add(sendUnit(t, s.x, s.z, 0)); sends++;
          } else if (o.do === 'roe' && CFG.roe === 'auto') {
            W.lethal = o.value === 'lethal' || (W.lethal && W.phase >= 3);
          } else if (o.do === 'evac' && W.phase === 3 && sealable()) {
            setPhase(4, 'ordered by the incident commander');
          } else if (o.do === 'airstrike' && CFG.airstrikes && W.phase >= 4) {
            const s = spot(o.at); if (s && s.n >= 8) airstrike(s.x, s.z, true);
          }
        }
        if (r.radio) radio('CMD', '[AI] ' + String(r.radio).slice(0, 160));
      });
    }
  }
  if (AI.radio && W.phase >= 1) {
    radT -= dt;
    if (radT <= 0) {
      radT = 40;
      const recent = W.radio.slice(-6).map((q) => `${q.ch}: ${q.text}`).join('\n');
      const text = picture() + '\nRecent radio:\n' + recent;
      enqueue(0.5, 'radio', async () => {
        const r = parseJSON(await chat(SYS_RADIO, text, 220));
        if (!r) return;
        for (const q of (r.radio || []).slice(0, 2)) if (q && q.text) radio(['DISP', 'UNIT', 'CB', 'CMD'].includes(q.ch) ? q.ch : 'DISP', '[AI] ' + String(q.text).slice(0, 180));
        if (r.news) W.news = String(r.news).slice(0, 140);
      });
    }
  }
}
