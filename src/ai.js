// Optional: let a language model run people. Off by default. Works with Gemini, Claude, ChatGPT, Grok, Groq,
// or any OpenAI-compatible server (Ollama, LM Studio, OpenRouter...). The key is kept only in this browser
// (localStorage) and is never written into the game file.
//
// What it can run:
//  - the person you follow, nearby civilians, and police/soldiers on camera: each decision, the model picks one of
//    the moves the simulation already offers that person (it can't invent new ones), plus a thought and a line of speech
//  - an incident commander that sends units, sets the rules of engagement, calls evacuations and airstrikes
//  - extra radio traffic and news written from what's actually happening
// If the model is slow, errors, or the per-minute cap is reached, people just fall back to the normal dice.
import { W, CFG } from './state.js';

export const PRESETS = {
  gemini: { name: 'Gemini (Google)', kind: 'openai', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: 'gemini-3.1-flash-lite', models: ['gemini-3.1-flash-lite', 'gemini-3-flash', 'gemini-3.1-pro'], keyUrl: 'aistudio.google.com/apikey' },
  claude: { name: 'Claude (Anthropic)', kind: 'anthropic', url: 'https://api.anthropic.com/v1/messages', model: 'claude-haiku-5-5', models: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'], keyUrl: 'console.anthropic.com' },
  chatgpt: { name: 'ChatGPT (OpenAI)', kind: 'openai', url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-5-mini', models: ['gpt-5-mini', 'gpt-5-nano', 'gpt-4.1-mini'], keyUrl: 'platform.openai.com/api-keys' },
  grok: { name: 'Grok (xAI)', kind: 'openai', url: 'https://api.x.ai/v1/chat/completions', model: 'grok-4.3', models: ['grok-4.3', 'grok-4-fast'], keyUrl: 'console.x.ai' },
  groq: { name: 'Groq (fast, free tier)', kind: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.1-8b-instant', models: ['llama-3.1-8b-instant', 'llama-3.3-70b-versatile', 'openai/gpt-oss-20b'], keyUrl: 'console.groq.com/keys' },
  custom: { name: 'Custom (OpenAI-compatible, e.g. Ollama)', kind: 'openai', url: 'http://localhost:11434/v1/chat/completions', model: 'mistral', models: ['mistral', 'llama3.1'], keyUrl: '' },
};

const DEF = { on: false, provider: 'groq', url: PRESETS.groq.url, model: PRESETS.groq.model, key: '', rpm: 20, follow: true, civs: true, cops: true, commander: true, radio: true };
export const AI = { ...DEF };
try { Object.assign(AI, JSON.parse(localStorage.getItem('oc_ai') || '{}')); } catch (e) { /* storage blocked */ }
export function saveAI() { try { localStorage.setItem('oc_ai', JSON.stringify(AI)); } catch (e) { /* ignore */ } }
export const STAT = { game: 0, sent: 0, ok: 0, err: 0, lastErr: '', lastMs: 0, queued: 0 };

// ---------- transport ----------
let stamps = [], inflight = 0, fails = 0, holdUntil = 0;
const queue = []; // { pri, run }
function canSend() { const now = performance.now(); stamps = stamps.filter((t) => now - t < 60000); return stamps.length < AI.rpm && inflight < 4; }
export function enqueue(pri, key, run, drop) {
  if (!AI.on || (!AI.key && AI.provider !== 'custom')) return false;
  if (queue.some((q) => q.key === key)) return false;
  queue.push({ pri, key, run, drop, t: performance.now() });
  return true;
}
export function pumpAI() {
  // drop stale requests (the moment has passed)
  for (let k = queue.length - 1; k >= 0; k--) if (performance.now() - queue[k].t > 15000 || !AI.on) { const q = queue.splice(k, 1)[0]; if (q.drop) q.drop(); }
  STAT.queued = queue.length;
  if (performance.now() < holdUntil) return;
  while (queue.length && canSend()) {
    queue.sort((a, b) => b.pri - a.pri);
    const q = queue.shift();
    stamps.push(performance.now()); inflight++; STAT.game++;
    q.run().finally(() => { inflight--; });
  }
}
async function readJ(res) { try { return await res.json(); } catch (e) { return {}; } }
function httpErr(res, j) {
  const e = j && (Array.isArray(j) ? j[0] && j[0].error : j.error);
  const msg = e ? (typeof e === 'string' ? e : e.message || '') : '';
  const hint = res.status === 404 ? 'model name or URL not found — try Load models' : res.status === 401 || res.status === 403 ? 'key rejected' : res.status === 429 ? 'rate limit / quota — lower requests per minute' : '';
  return `HTTP ${res.status}${hint ? ' (' + hint + ')' : ''}${msg ? ': ' + String(msg).slice(0, 100) : ''}`;
}
export const LAST = { who: '' };
export async function chat(system, user, maxTokens = 220) {
  const P = PRESETS[AI.provider] || PRESETS.custom, kind = P.kind;
  STAT.sent++;
  const t0 = performance.now(); LAST.who = system.slice(0, 40);
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 20000);
  try {
    let res, text;
    if (kind === 'anthropic') {
      res = await fetch(AI.url, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', 'x-api-key': AI.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: AI.model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }) });
      const j = await readJ(res); if (!res.ok) throw new Error(httpErr(res, j));
      text = (j.content || []).map((c) => c.text || '').join('');
    } else {
      const h = { 'content-type': 'application/json' }; if (AI.key) h.authorization = 'Bearer ' + AI.key;
      res = await fetch(AI.url, { method: 'POST', signal: ctl.signal, headers: h,
        body: JSON.stringify({ model: AI.model, max_tokens: maxTokens, temperature: 0.9, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
      const j = await readJ(res); if (!res.ok) throw new Error(httpErr(res, j));
      text = j.choices && j.choices[0] && j.choices[0].message ? j.choices[0].message.content || '' : '';
    }
    fails = 0; STAT.ok++; STAT.lastMs = Math.round(performance.now() - t0);
    return text;
  } catch (e) {
    if (++fails >= 4) { holdUntil = performance.now() + 30000; fails = 0; } // a bad key or an outage: back off
    STAT.err++; STAT.lastErr = (e.name === 'AbortError' ? 'timed out after 20 s' : String(e.message || e)).slice(0, 160);
    return null;
  } finally { clearTimeout(to); }
}
export function parseJSON(t) {
  if (!t) return null;
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return null; }
}
// list the models a provider actually has right now (OpenAI-compatible /models)
export async function listModels() {
  const P = PRESETS[AI.provider] || PRESETS.custom;
  try {
    if (P.kind === 'anthropic') {
      const r = await fetch('https://api.anthropic.com/v1/models', { headers: { 'x-api-key': AI.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } });
      const j = await readJ(r); if (!r.ok) { STAT.lastErr = 'models list: ' + httpErr(r, j); return []; } return (j.data || []).map((m) => m.id);
    }
    const u = AI.url.replace(/\/chat\/completions\/?$/, '/models');
    const h = {}; if (AI.key) h.authorization = 'Bearer ' + AI.key;
    const r = await fetch(u, { headers: h }); const j = await readJ(r); if (!r.ok) { STAT.lastErr = 'models list: ' + httpErr(r, j); return []; }
    return (j.data || j.models || []).map((m) => (m.id || m.name || '').replace(/^models\//, '')).filter(Boolean);
  } catch (e) { STAT.lastErr = String(e.message || e); return []; }
}
export const aiActive = () => AI.on && (!!AI.key || AI.provider === 'custom');

// ---------- people ----------
export const SYS_PERSON = 'You decide what ONE person does next in a grim, realistic zombie-outbreak simulation in San Aurelio, a fictional Los Angeles-like city. ' +
  'Stay true to their personality, fear and what they actually know (early on, people and police think it is a riot or violent attackers). ' +
  'Choose ONLY from the listed options, using the exact KEY. Reply with JSON only, no other text: ' +
  '{"choice":"KEY","thought":"their private thought, max 14 words","say":"a short line they say out loud, or empty string"}';

// ---------- commander ----------
export const SYS_CMD = 'You are the incident commander for the San Aurelio police and military response during an outbreak in a fictional Los Angeles-like city. ' +
  'Early on you believe it is rioting. Be realistic and decisive; resources are limited. Reply with JSON only: ' +
  '{"orders":[{"do":"send","unit":"patrol|swat|heavy|guard|mech","at":"S1"},{"do":"roe","value":"hold|lethal"},{"do":"evac"},{"do":"airstrike","at":"S2"}],"radio":"one short order you broadcast"}. ' +
  'Use at most 3 orders and at most 1 send. Do not send to covered spots or beyond your unit limit; keep units in reserve. Only use spot ids from the list. Airstrikes only if the military is authorized.';

export const SYS_RADIO = 'You write short, realistic, grim radio traffic and TV news ticker lines for a zombie outbreak simulation in San Aurelio, a fictional Los Angeles-like city. ' +
  'Base everything strictly on the facts given; never invent outcomes. Early on, people think it is a riot. Reply with JSON only: ' +
  '{"radio":[{"ch":"DISP|UNIT|CB|CMD","text":"..."}],"news":"one ticker headline"}. Max 2 radio lines, each under 25 words.';
