// Diagnose tab: guided fuel-economy tests driven by diag.js (written separately).
// Contract: diag.js exports TESTS [{id,title,instructions,minDurationS,conditions}] and
// diagnose(session) → [{id,title,verdict,confidence,evidence[],nextStep}].
import { gauge } from './serial.js';
import { loadSessionText, sessionToCsv } from './parse.js';
import { ensureLive, fssText } from './live.js';
import { saveBlob } from './runs.js';
import { fmt } from './charts.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let mod = null, modErr = null;
let toast = () => {};
let state = null;   // {session, stepIdx, running, stepStart, heldS, lastT, results}
let last = null;    // latest live sample

async function loadModule() {
  try {
    mod = await import(`./diag.js?v=${Date.now()}`);
    if (!Array.isArray(mod.TESTS) || typeof mod.diagnose !== 'function') throw new Error('diag.js does not export TESTS[] and diagnose()');
    modErr = null;
  } catch (e) {
    mod = null;
    modErr = e;
  }
}

// ── conditions: accept the shapes diag.js may use ─────────────────────────
//  function(sample) → bool | {ok,label}       {rpm:[min,max], ect:{min:80}}
//  [{field|key, min, max, eq, label}] or [{label, test(sample)}] or [function]
const NAMES = { rpm: 'RPM', kmh: 'speed', map: 'MAP', tps: 'throttle', load: 'load', ect: 'coolant', iat: 'intake air', stft: 'STFT', ltft: 'LTFT', o2a: 'O2 up', o2b: 'O2 down', adv: 'timing', v: 'battery', fss: 'fuel system', fuel: 'fuel L/h' };
function rangeLabel(f, min, max, eq) {
  const n = NAMES[f] || f;
  if (f === 'rpm' && max === 0 && min == null) return 'engine off';
  if (f === 'kmh' && max === 0 && min == null) return 'car stopped';
  if (eq != null) return f === 'fss' ? `${n}: ${fssText(eq)}` : `${n} = ${eq}`;
  if (min != null && max != null) return `${n} ${min}–${max}`;
  if (min != null) return `${n} ≥ ${min}`;
  if (max != null) return `${n} ≤ ${max}`;
  return n;
}
function rangeTest(f, min, max, eq) {
  return (s) => { const v = s?.[f]; if (v == null) return false; if (eq != null) return Array.isArray(eq) ? eq.includes(v) : v === eq; return (min == null || v >= min) && (max == null || v <= max); };
}
export function normConditions(c) {
  if (!c) return [];
  if (typeof c === 'function') return [{ label: 'conditions', test: c }];
  if (Array.isArray(c)) {
    return c.map((x, i) => {
      if (typeof x === 'function') return { label: x.label || `condition ${i + 1}`, test: x };
      if (typeof x === 'string') return { label: x, test: null };
      const test = x.test || x.check || x.fn;
      if (typeof test === 'function') return { label: x.label || x.text || x.desc || `condition ${i + 1}`, test };
      const f = x.field || x.key;
      if (f) return { label: x.label || rangeLabel(f, x.min, x.max, x.eq), test: rangeTest(f, x.min, x.max, x.eq) };
      return { label: x.label || JSON.stringify(x), test: null };
    });
  }
  if (typeof c === 'object') {
    return Object.entries(c).map(([f, r]) => {
      const m = /^(.*)(Min|Max|Range)$/.exec(f);            // diag.js style: rpmMax: 0, kmhRange: [36, 44]
      if (m && (typeof r === 'number' || Array.isArray(r))) {
        const [lo, hi] = m[2] === 'Min' ? [r, null] : m[2] === 'Max' ? [null, r] : r;
        return { label: rangeLabel(m[1], lo, hi), test: rangeTest(m[1], lo, hi) };
      }
      if (typeof r === 'function') return { label: NAMES[f] || f, test: r };
      if (Array.isArray(r)) return { label: rangeLabel(f, r[0], r[1]), test: rangeTest(f, r[0], r[1]) };
      if (r && typeof r === 'object') return { label: r.label || rangeLabel(f, r.min, r.max, r.eq), test: rangeTest(f, r.min, r.max, r.eq) };
      return { label: rangeLabel(f, null, null, r), test: rangeTest(f, null, null, r) };
    });
  }
  if (typeof c === 'string') return [{ label: c, test: null }];
  return [];
}
function evalConds(conds, s) {
  return conds.map((c) => {
    if (!c.test) return { label: c.label, met: null };
    try {
      const r = c.test(s);
      if (r && typeof r === 'object') return { label: r.label || c.label, met: !!r.ok };
      return { label: c.label, met: !!r };
    } catch { return { label: c.label, met: false }; }
  });
}

// ── UI ───────────────────────────────────────────────────────────────────
export async function initDiagnose(opts) {
  toast = opts.toast;
  await loadModule();
  gauge.addEventListener('live', (e) => onSample(e.detail));
  gauge.addEventListener('status', () => { if (!state) render(); });
  render();
}

function render() {
  const root = $('diagroot');
  if (state?.stepIdx != null && state.stepIdx < tests().length && !state.results) return renderStep();
  if (state?.results) return renderResults();
  const ready = !!mod;
  root.innerHTML = `
    <div class="card">
      <h2>Fuel-economy diagnosis</h2>
      ${ready ? `<p style="margin:0 0 10px">${tests().length} guided steps. Plug the gauge into the laptop in the car, engine running; each step tells you what to do and checks the live data before it counts. You can skip any step.</p>
        <ol class="muted" style="margin:0 0 10px;padding-left:20px">${tests().map((t) => `<li>${esc(t.title)}${t.minDurationS ? ` <span class="faint">(${t.minDurationS} s)</span>` : ''}</li>`).join('')}</ol>`
      : `<div class="banner warn">Diagnostics module not ready yet${modErr && !/Failed to fetch|Cannot find|404|Importing a module/i.test(modErr.message) ? `: ${esc(modErr.message)}` : ''}. The guided tests appear here once <code>diag.js</code> exists.</div>`}
      <div class="row">
        <button class="b pri" id="dgStart" ${ready && gauge.ready ? '' : 'disabled'}>Start guided test</button>
        <label class="b" style="background:var(--panel2);border:1px solid var(--line2);border-radius:6px;padding:6px 12px;cursor:pointer">Analyse a saved session&hellip;<input type="file" id="dgFile" accept=".json,.csv"></label>
        <button class="b" id="dgReload">Reload module</button>
        ${!gauge.ready ? '<span class="faint">Connect the gauge to run the guided test.</span>' : ''}
      </div>
    </div>`;
  $('dgReload').onclick = async () => { await loadModule(); render(); toast(mod ? 'diag.js loaded' : 'diag.js not available yet'); };
  $('dgStart').onclick = start;
  $('dgFile').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      if (!mod) await loadModule();
      if (!mod) throw new Error('diagnostics module not ready yet');
      const session = loadSessionText(await f.text());
      session.meta = { ...session.meta, file: f.name };
      state = { session, stepIdx: null, results: runDiagnose(session) };
      render();
    } catch (err) { toast(`${f.name}: ${err.message}`, 'bad'); }
  };
}

const tests = () => (mod ? mod.TESTS : []);

async function start() {
  try { await ensureLive(); } catch (e) { toast(e.message, 'bad'); return; }
  state = {
    session: { samples: [], dtcs: [], meta: { started: new Date().toISOString(), fw: gauge.info?.fw ?? null, source: 'diagnose', steps: [] } },
    stepIdx: 0, running: false, heldS: 0, lastT: null, results: null,
  };
  render();
}

function step() { return tests()[state.stepIdx]; }

function renderStep() {
  const t = step();
  const conds = normConditions(t.conditions);
  state.conds = conds;
  $('diagroot').innerHTML = `
    <div class="card">
      <div class="steps">${tests().map((x, i) => `<span class="${i === state.stepIdx ? 'cur' : i < state.stepIdx ? 'done' : ''}">${i + 1}. ${esc(x.title)}</span>`).join('')}</div>
      <h2>Step ${state.stepIdx + 1} of ${tests().length}</h2>
      <div style="font-size:18px;font-weight:600;margin-bottom:6px">${esc(t.title)}</div>
      <div style="white-space:pre-wrap;max-width:80ch">${esc(t.instructions)}</div>
      <div class="cond" id="dgConds"></div>
      <div class="row" style="align-items:flex-end;gap:20px">
        <div><div class="muted" style="font-size:12px">time in conditions</div><div class="timer" id="dgTimer">0 s</div></div>
        <div class="muted" id="dgNow" style="font-size:13px;padding-bottom:8px"></div>
      </div>
      <div class="row" style="margin-top:10px">
        <button class="b pri" id="dgGo">${state.running ? 'Finish step' : 'Start step'}</button>
        <button class="b" id="dgSkip">Skip step</button>
        <button class="b" id="dgAnalyse">Analyse now</button>
        <button class="b danger" id="dgCancel">Cancel</button>
        <span class="faint" id="dgCount"></span>
      </div>
    </div>`;
  $('dgGo').onclick = () => {
    if (!state.running) { state.running = true; state.heldS = 0; state.lastT = null; state.stepStart = Date.now(); renderStep(); return; }
    finishStep(false);
  };
  $('dgSkip').onclick = () => finishStep(true);
  $('dgAnalyse').onclick = () => { if (state.running) finishStep(false, true); else analyse(); };
  $('dgCancel').onclick = () => { if (confirm('Discard this diagnosis session?')) { state = null; render(); } };
  tick();
}

function finishStep(skipped, thenAnalyse = false) {
  const t = step();
  state.session.meta.steps.push({ id: t.id, skipped, heldS: +state.heldS.toFixed(1), samples: state.session.samples.filter((s) => s.step === t.id).length });
  state.running = false;
  state.stepIdx++;
  if (thenAnalyse || state.stepIdx >= tests().length) analyse(); else renderStep();
}

function onSample(s) {
  last = s;
  if (!state || state.results || state.stepIdx == null) return;
  const t = step();
  if (!t) return;
  for (const c of s.codes || []) if (!state.session.dtcs.includes(c)) state.session.dtcs.push(c);
  if (state.running) {
    const met = evalConds(state.conds, s).every((c) => c.met !== false);
    if (met && state.lastT != null) { const dt = (s.t - state.lastT) / 1000; if (dt > 0 && dt < 2) state.heldS += dt; }
    state.lastT = s.t;
    const { codes, ...rest } = s;
    state.session.samples.push({ ...rest, step: t.id });
  }
  tick();
}

function tick() {
  if (!state || state.results || !$('dgConds')) return;
  const t = step();
  const ev = evalConds(state.conds, last);
  $('dgConds').innerHTML = ev.length ? ev.map((c) => `<span class="${c.met == null ? '' : c.met ? 'met' : 'unmet'}">${c.met ? '✓' : c.met == null ? '·' : '✗'} ${esc(c.label)}</span>`).join('') : '<span>no conditions</span>';
  const need = t.minDurationS || 0;
  const done = state.heldS >= need;
  $('dgTimer').innerHTML = state.running ? `${state.heldS.toFixed(0)} <small class="muted" style="font-size:18px">/ ${need} s</small>` : `<span class="muted">${need} s</span>`;
  $('dgTimer').style.color = state.running ? (done ? 'var(--ok)' : 'var(--acc)') : '';
  if (state.running && done) $('dgGo').textContent = 'Finish step ✓';
  $('dgNow').textContent = last ? `now: ${fmt(last.rpm)} rpm · ${fmt(last.kmh)} km/h · ECT ${fmt(last.ect)} °C · STFT ${fmt(last.stft, 1)} · LTFT ${fmt(last.ltft, 1)} · ${fssText(last.fss)}` : (gauge.liveOn ? 'waiting for live data…' : 'live stream off');
  $('dgCount').textContent = `${state.session.samples.length} samples collected`;
}

const RANK = { likely: 0, suspect: 1, ok: 2, insufficient: 3 };
function runDiagnose(session) {
  const r = mod.diagnose(session) || [];
  return [...r].sort((a, b) => (RANK[a.verdict] ?? 9) - (RANK[b.verdict] ?? 9) || (b.confidence ?? 0) - (a.confidence ?? 0));
}

function analyse() {
  state.running = false;
  state.session.meta.ended = new Date().toISOString();
  try { state.results = runDiagnose(state.session); } catch (e) { state.results = []; state.error = e; }
  render();
}

function renderResults() {
  const s = state.session;
  const res = state.results;
  const label = { likely: 'likely', suspect: 'suspect', ok: 'ok', insufficient: 'not enough data' };
  $('diagroot').innerHTML = `
    <div class="card">
      <h2>Diagnosis</h2>
      <div class="row" style="margin-bottom:10px">
        <span class="muted">${s.samples.length} samples${s.meta.file ? ` from ${esc(s.meta.file)}` : ''}${s.dtcs.length ? ` · codes: <b class="warn">${esc(s.dtcs.join(' '))}</b>` : ''}</span>
        <span style="margin-left:auto" class="row">
          ${s.meta.source === 'diagnose' ? '<button class="b" id="dgCsv">Session CSV</button><button class="b" id="dgJson">Session JSON</button>' : ''}
          <button class="b" id="dgRerun">Re-run analysis</button>
          <button class="b pri" id="dgNew">New diagnosis</button>
        </span>
      </div>
      ${state.error ? `<div class="banner bad">diagnose() threw: ${esc(state.error.message)}</div>` : ''}
      ${res.length ? res.map((r) => `
        <div class="result ${esc(r.verdict)}">
          <div class="row"><span class="pill ${esc(r.verdict)}">${esc(label[r.verdict] || r.verdict)}</span>
            <b>${esc(r.title)}</b><span class="faint" style="margin-left:auto">confidence ${Math.round((r.confidence ?? 0) * 100)}%</span></div>
          ${r.evidence?.length ? `<ul class="ev">${r.evidence.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
          ${r.nextStep ? `<div style="margin-top:6px;font-size:13px"><span class="acc">Next:</span> ${esc(r.nextStep)}</div>` : ''}
        </div>`).join('') : '<div class="muted">No findings returned.</div>'}
    </div>`;
  const stem = 'brio_diag_' + (s.meta.started || '').replace(/[:.]/g, '-').slice(0, 19);
  if ($('dgCsv')) { $('dgCsv').onclick = () => saveBlob(stem + '.csv', sessionToCsv(s), 'text/csv'); $('dgJson').onclick = () => saveBlob(stem + '.json', JSON.stringify(s), 'application/json'); }
  $('dgRerun').onclick = async () => { await loadModule(); if (!mod) { toast('diag.js not available', 'bad'); return; } state.error = null; try { state.results = runDiagnose(s); } catch (e) { state.results = []; state.error = e; } render(); };
  $('dgNew').onclick = () => { state = null; render(); };
}
