// Brio Gauge Companion - entry point: tabs, connect panel, console log, toasts.
import { gauge } from './serial.js';
import { initRuns, show } from './runs.js';
import { initLive } from './live.js';
import { initDiagnose } from './diagnose.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// ── tabs ──
function showTab(name) {
  for (const x of document.querySelectorAll('#tabs button')) x.classList.toggle('on', x.dataset.tab === name);
  for (const s of document.querySelectorAll('section.tab')) s.classList.toggle('on', s.id === 'tab-' + name);
  location.hash = name;
}
for (const b of document.querySelectorAll('#tabs button')) b.onclick = () => showTab(b.dataset.tab);
if (location.hash && $('tab-' + location.hash.slice(1))) showTab(location.hash.slice(1));

if (!('serial' in navigator)) { $('nows').hidden = false; $('btnConnect').disabled = true; }

// ── toasts ──
const toastBox = document.createElement('div');
toastBox.style.cssText = 'position:fixed;right:16px;bottom:16px;display:flex;flex-direction:column;gap:6px;z-index:20;max-width:420px';
document.body.appendChild(toastBox);
export function toast(msg, kind = '') {
  const d = document.createElement('div');
  d.className = `banner ${kind}`;
  d.style.cssText = 'margin:0;box-shadow:0 4px 16px #000a;font-size:13px';
  d.textContent = msg;
  toastBox.appendChild(d);
  setTimeout(() => d.remove(), kind === 'bad' ? 9000 : 4000);
}

// ── console log (last ~400 lines; live lines are not logged) ──
const logEl = $('log');
const logLines = [];
gauge.addEventListener('log', (e) => {
  const { text, kind } = e.detail;
  const cls = kind === 'tx' ? 'acc' : kind === 'err' ? 'bad' : '';
  logLines.push(`<span class="${cls}">${kind === 'tx' ? '&gt; ' : ''}${esc(text)}</span>`);
  if (logLines.length > 400) logLines.splice(0, logLines.length - 400);
  scheduleLog();
});
let logPending = false;
function scheduleLog() {
  if (logPending) return;
  logPending = true;
  requestAnimationFrame(() => {
    logPending = false;
    const atBottom = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 20;
    logEl.innerHTML = logLines.join('\n');
    if (atBottom) logEl.scrollTop = logEl.scrollHeight;
  });
}

// ── connect panel ──
function kv(rows) { return rows.map(([k, v]) => `<span>${esc(k)}</span><span>${v}</span>`).join(''); }

async function refreshInfo() {
  try {
    const h = await gauge.hello();
    const df = await gauge.df();
    const pct = df.totalKB ? (100 * df.usedKB) / df.totalKB : 0;
    $('devinfo').innerHTML = kv([
      ['Status', '<span class="good">connected</span>'],
      ['Firmware', esc(h.fw)],
      ['Filesystem', h.fsOk ? 'ok' : '<span class="bad">not mounted</span>'],
      ['Recording', h.recording ? `<span class="bad">yes, run ${h.run}</span>` : 'no'],
      ['Runs stored', String(df.runs)],
      ['Free space', `${df.freeKB} KB of ${df.totalKB} KB <span class="faint">(${pct.toFixed(0)}% used, ~${(df.freeKB / 100).toFixed(1)} h of recording)</span>`],
    ]);
  } catch (e) { toast(e.message, 'bad'); }
}

gauge.addEventListener('status', (e) => {
  const { state, text } = e.detail;
  $('conndot').className = 'dot ' + (state === 'on' ? 'on' : state === 'busy' ? 'busy' : state === 'err' ? 'err' : '');
  $('connlabel').textContent = text;
  const on = state === 'on';
  $('btnConnect').disabled = gauge.connected || !('serial' in navigator);
  $('btnDisconnect').disabled = !gauge.connected;
  $('btnHello').disabled = !on;
  $('btnSend').disabled = !gauge.connected;
  if (state === 'busy') $('devinfo').innerHTML = kv([['Status', `<span class="warn">${esc(text)}</span>`]]);
  if (state === 'off' || state === 'err') $('devinfo').innerHTML = kv([['Status', state === 'err' ? `<span class="bad">${esc(text)}</span>` : 'not connected']]);
});

$('btnConnect').onclick = async () => {
  try {
    await gauge.connect();
    await refreshInfo();
  } catch (e) {
    if (e.message !== 'No port chosen') toast(e.message, 'bad');
    if (gauge.connected && !gauge.ready) await gauge.disconnect();
  }
};
$('btnDisconnect').onclick = () => gauge.disconnect();
$('btnHello').onclick = refreshInfo;
const sendCmd = async () => {
  const t = $('cmd').value.trim();
  if (!t) return;
  $('cmd').value = '';
  if (/^bin\b/.test(t)) { toast('Use the Runs tab to download (bin needs the binary parser).', 'warn'); return; }
  try { await gauge.raw(t); } catch (e) { toast(e.message, 'bad'); }
};
$('btnSend').onclick = sendCmd;
$('cmd').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendCmd(); });

// Previously-granted port: reconnect without the picker is not done automatically
// (opening may reset the gauge); the user clicks Connect.
window.addEventListener('beforeunload', () => { if (gauge.liveOn) gauge.writeLine('live off').catch(() => {}); });

initRuns({ toast });
initLive({ toast });
initDiagnose({ toast });

// ?open=testdata/r0001.bin loads a run file served next to the app (handy for testing).
const openParam = new URLSearchParams(location.search).get('open');
if (openParam) fetch(openParam).then((r) => { if (!r.ok) throw new Error(`${openParam}: HTTP ${r.status}`); return r.arrayBuffer(); })
  .then((b) => show(openParam.split('/').pop(), new Uint8Array(b))).catch((e) => toast(e.message, 'bad'));

// ?mock: fake gauge streaming synthetic live lines (UI testing without the car). Nothing is sent anywhere.
if (new URLSearchParams(location.search).has('mock')) {
  gauge.ready = true; gauge.liveOn = true; gauge.info = { fw: 'mock' };
  gauge.status('on', 'MOCK data');
  let t = 0;
  setInterval(() => {
    t += 200;
    const s = t / 1000, kmh = Math.max(0, 35 + 30 * Math.sin(s / 20)), rpm = kmh < 3 ? 780 + 40 * Math.sin(s) : 900 + kmh * 38;
    const o2 = 0.45 + 0.4 * Math.sin(s * 3);
    gauge.emit('live', { t, rpm, kmh, map: 30 + kmh * 0.5, tps: 11 + kmh * 0.2, load: 20 + kmh * 0.5, ect: 90, iat: 35, stft: 3 * Math.sin(s / 2), ltft: -8.6,
      o2a: o2, o2b: 0.68, adv: 14, v: 14.1, fss: 2, mil: 0, dtc: 0, fuel: 0.7 + kmh * 0.05, can: 1, live: 1, lat: 0.05 * Math.sin(s), lon: 0.02, grade: 1.1, gear: kmh < 3 ? 0 : Math.min(5, 1 + Math.floor(kmh / 15)), codes: [] });
  }, 200);
}
