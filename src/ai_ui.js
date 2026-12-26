// The AI characters panel.
import { AI, PRESETS, STAT, saveAI, chat, listModels, parseJSON } from './ai.js';
import { W } from './state.js';
const $ = (id) => document.getElementById(id);

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
export function fillAI() {
  const P = PRESETS[AI.provider] || PRESETS.custom;
  const box = $('aiBody'); box.className = 'ai';
  box.innerHTML = `
  <label class="ck"><input type="checkbox" id="aiOn" ${AI.on ? 'checked' : ''}> <b>Turn AI characters on</b></label>
  <div class="r"><span>Provider</span><select id="aiProv">${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}" ${k === AI.provider ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
  <div class="r"><span>API key</span><input type="password" id="aiKey" value="${esc(AI.key)}" placeholder="${P.keyUrl ? 'get one at ' + esc(P.keyUrl) : 'optional for local servers'}" autocomplete="off"></div>
  <div class="r"><span>Model</span><div style="display:flex;gap:6px"><input type="text" id="aiModel" list="aiModels" value="${esc(AI.model)}"><datalist id="aiModels">${P.models.map((m) => `<option value="${esc(m)}">`).join('')}</datalist><button id="aiLoad" style="white-space:nowrap">Load models</button></div></div>
  <div class="r"><span>Endpoint URL</span><input type="text" id="aiUrl" value="${esc(AI.url)}"></div>
  <div class="r"><span>Max requests/min</span><input type="text" id="aiRpm" value="${AI.rpm}" style="width:70px"></div>
  <div style="margin-top:6px;font:700 17px/1.3 var(--head);margin-top:12px">What the AI runs:</div>
  <label class="ck"><input type="checkbox" id="aiFollow" ${AI.follow ? 'checked' : ''}> The person you follow</label>
  <label class="ck"><input type="checkbox" id="aiCivs" ${AI.civs ? 'checked' : ''}> Civilians near the camera (zoom in)</label>
  <label class="ck"><input type="checkbox" id="aiCops" ${AI.cops ? 'checked' : ''}> Police and soldiers near the camera</label>
  <label class="ck"><input type="checkbox" id="aiCmd" ${AI.commander ? 'checked' : ''}> Incident commander (sends units, rules of engagement, evacuation, airstrikes)</label>
  <label class="ck"><input type="checkbox" id="aiRadio" ${AI.radio ? 'checked' : ''}> Extra radio traffic and news headlines</label>
  ${AI.provider === 'custom' ? '<p style="font-size:12px;color:var(--dim)">Ollama: start it with OLLAMA_ORIGINS=* so the browser may connect.</p>' : ''}`;
  const save = () => { saveAI(); };
  $('aiOn').onchange = (e) => { AI.on = e.target.checked; save(); };
  $('aiProv').onchange = (e) => { AI.provider = e.target.value; const p = PRESETS[AI.provider]; AI.url = p.url; AI.model = p.model; save(); fillAI(); };
  $('aiKey').onchange = (e) => { AI.key = e.target.value.trim(); save(); };
  $('aiModel').onchange = (e) => { AI.model = e.target.value.trim(); save(); };
  $('aiUrl').onchange = (e) => { AI.url = e.target.value.trim(); save(); };
  $('aiRpm').onchange = (e) => { AI.rpm = Math.max(1, Math.min(600, +e.target.value || 20)); e.target.value = AI.rpm; save(); };
  for (const [id, k] of [['aiFollow', 'follow'], ['aiCivs', 'civs'], ['aiCops', 'cops'], ['aiCmd', 'commander'], ['aiRadio', 'radio']]) $(id).onchange = (e) => { AI[k] = e.target.checked; save(); };
  $('aiLoad').onclick = async () => {
    $('aiLoad').textContent = '...';
    const ms = await listModels();
    $('aiLoad').textContent = 'Load models';
    if (ms.length) { $('aiModels').innerHTML = ms.map((m) => `<option value="${esc(m)}">`).join(''); $('aiStat').textContent = `${ms.length} models found. Click the model box to pick one.`; }
    else $('aiStat').textContent = 'Could not list models: ' + (STAT.lastErr || 'no answer');
  };
  showStat();
}
export function showStat() {
  const el = $('aiStat'); if (!el || $('aiPanel').style.display !== 'block') return;
  if (el.dataset.msg && performance.now() < +el.dataset.until) return;
  let why = '';
  if (AI.on && STAT.game === 0) why = W.phase < 1 && !AI.follow && !AI.civs && !AI.cops ? 'Nothing sent yet: the commander and radio start once the first incident is reported.' : 'Nothing sent yet: zoom the camera in close to people, or follow someone. The commander and radio start once the first incident is reported.';
  if (!AI.on) why = 'AI is off.';
  el.textContent = (why ? why + ' ' : '') + `Requests ${STAT.sent} (from the game ${STAT.game}) · answered ${STAT.ok} · failed ${STAT.err} · waiting ${STAT.queued}${STAT.lastMs ? ` · last ${STAT.lastMs} ms` : ''}${STAT.lastErr ? ` · last error: ${STAT.lastErr}` : ''}`;
}
export function initAIUI(closePanels) {
  $('aiBtn').onclick = () => { closePanels(); fillAI(); $('aiPanel').style.display = 'block'; };
  $('aiTest').onclick = async () => {
    const el = $('aiStat'); el.dataset.msg = 1; el.dataset.until = performance.now() + 8000; el.textContent = 'Testing...';
    const t = await chat('Reply with JSON only.', 'Reply exactly: {"ok":true}', 30);
    STAT.testErr = !t;
    el.textContent = parseJSON(t) ? `Works. (${STAT.lastMs} ms)` : t ? 'Connected, but the reply was not JSON: ' + t.slice(0, 80) : 'Failed: ' + STAT.lastErr;
  };
  window.__AISTAT = STAT;
  setInterval(() => { showStat(); $('aiBtn').style.color = AI.on ? '#7fd68a' : ''; }, 1000);
}
