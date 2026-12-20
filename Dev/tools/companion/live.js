// Live tab: real-time ECU values from the firmware's "live on" stream, rolling charts,
// and session recording (CSV / JSON) for later analysis or the Diagnose tab.
import { gauge } from './serial.js';
import { sessionToCsv } from './parse.js';
import { ChartGroup, C, fmt } from './charts.js';
import { saveBlob } from './runs.js';

const $ = (id) => document.getElementById(id);
const WINDOW_S = 60, KEEP = 3000;   // ~10 min at 5 Hz in the chart buffer

export const FSS = { 0: '-', 1: 'open loop: cold', 2: 'closed loop', 4: 'open loop: load/decel', 8: 'open loop: fault', 16: 'closed loop: fault' };
export const fssText = (v) => (v == null ? '-' : FSS[v] ?? `0x${v.toString(16)}`);

const buf = [];
let chart = null;
let rec = null;              // session being recorded
let lastAt = 0;
let toastFn = () => {};

const LIVE_SERIES = [
  { key: 'rpm', label: 'RPM', color: C.rpm, min: 0 },
  { key: 'kmh', label: 'Speed', unit: 'km/h', color: C.kmh, min: 0 },
  { key: 'map', label: 'MAP', unit: 'kPa', color: C.map, span: 10 },
  { key: 'stft', label: 'STFT', unit: '%', color: C.trim, digits: 1, zero: true, span: 10 },
  { key: 'ltft', label: 'LTFT', unit: '%', color: C.trim, digits: 1, zero: true, span: 10 },
  { key: 'o2a', label: 'O2 upstream', unit: 'V', color: C.o2, digits: 2, min: 0, max: 1 },
  { key: 'fuel', label: 'Fuel', unit: 'L/h', color: C.fuel, digits: 2, min: 0 },
];

export function isRecording() { return !!rec; }

export async function ensureLive() {
  if (!gauge.ready) throw new Error('Connect the gauge first');
  if (!gauge.liveOn) await startLive();
}

async function startLive() {
  try {
    await gauge.live(true);
  } catch (e) {
    if (/unknown command/.test(e.message)) throw new Error('This firmware has no "live" command yet. Flash the new build (pio run -e brio_gauge -t upload), then reconnect.');
    throw e;
  }
  updateButtons();
}

function updateButtons() {
  const ready = gauge.ready;
  $('btnLive').disabled = !ready;
  $('btnLive').textContent = gauge.liveOn ? 'Stop live' : 'Start live';
  $('btnLive').classList.toggle('pri', !gauge.liveOn);
  $('btnLiveRec').disabled = !gauge.liveOn && !rec;
  $('btnLiveRec').textContent = rec ? 'Stop recording' : 'Record session';
  const has = rec ? rec.samples.length : lastSession?.samples.length;
  $('btnLiveCsv').disabled = !has; $('btnLiveJson').disabled = !has;
}

let lastSession = null;

export function initLive({ toast }) {
  toastFn = toast;
  chart = new ChartGroup($('livecharts'), LIVE_SERIES.map((s) => ({ ...s, height: 80 })));
  chart.follow(WINDOW_S);
  renderTiles(null);
  $('btnLive').onclick = async () => {
    try {
      if (gauge.liveOn) { await gauge.live(false); } else await startLive();
    } catch (e) { toast(e.message, 'bad'); }
    updateButtons();
  };
  $('btnLiveRec').onclick = () => {
    if (rec) { stopRecording(); return; }
    rec = { samples: [], dtcs: [], meta: { started: new Date().toISOString(), fw: gauge.info?.fw ?? null, source: 'live' } };
    updateButtons();
  };
  $('btnLiveCsv').onclick = () => { const s = rec || lastSession; if (s) saveBlob(`${fileStem(s)}.csv`, sessionToCsv(s), 'text/csv'); };
  $('btnLiveJson').onclick = () => { const s = rec || lastSession; if (s) saveBlob(`${fileStem(s)}.json`, JSON.stringify(s), 'application/json'); };
  gauge.addEventListener('status', updateButtons);
  gauge.addEventListener('live', (e) => onSample(e.detail));
  setInterval(() => {                                   // stale indicator
    if (gauge.liveOn && performance.now() - lastAt > 1500) $('liverecinfo').textContent = 'waiting for live lines…';
  }, 1000);
}

function fileStem(s) { return 'brio_live_' + (s.meta.started || new Date().toISOString()).replace(/[:.]/g, '-').slice(0, 19); }

function stopRecording() {
  rec.meta.ended = new Date().toISOString();
  lastSession = rec; rec = null;
  $('liverecinfo').textContent = `recorded ${lastSession.samples.length} samples`;
  updateButtons();
}

function onSample(s) {
  lastAt = performance.now();
  buf.push(s);
  if (buf.length > KEEP) buf.splice(0, buf.length - KEEP);
  if (rec) {
    rec.samples.push(s);
    for (const c of s.codes) if (!rec.dtcs.includes(c)) rec.dtcs.push(c);
    const n = rec.samples.length;
    $('liverecinfo').innerHTML = `<span class="bad">● REC</span> ${n} samples, ${((s.t - rec.samples[0].t) / 1000).toFixed(0)} s`;
    if (n === 1 || n % 5 === 0) updateButtons();
  } else if (!lastSession) $('liverecinfo').textContent = '';
  scheduleRender();
}

let pending = false;
function scheduleRender() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    const s = buf[buf.length - 1];
    renderTiles(s);
    const x = buf.map((b) => b.t / 1000);
    const d = {};
    for (const k of LIVE_SERIES) d[k.key] = buf.map((b) => b[k.key]);
    chart.setData(x, d);
  });
}

function tile(label, value, unit = '', cls = '') {
  return `<div class="tile ${cls}"><div class="l">${label}</div><div class="v">${value}<small>${unit}</small></div></div>`;
}

function renderTiles(s) {
  const v = (k) => (s ? s[k] : null);
  const ect = v('ect'), stft = v('stft'), ltft = v('ltft'), volts = v('v'), fuel = v('fuel'), kmh = v('kmh');
  const trimCls = (x) => (x == null ? '' : Math.abs(x) >= 20 ? 'alarm' : Math.abs(x) >= 10 ? 'caution' : '');
  const inst = fuel > 0.05 && kmh != null ? kmh / fuel : null;
  const codes = s?.codes?.length ? s.codes.join(' ') : (v('dtc') ? `${v('dtc')} stored` : 'none');
  const link = !s ? 'no data' : s.can ? (s.live ? 'ECU live' : 'ECU stale') : 'no ECU';
  $('livetiles').innerHTML = [
    tile('RPM', fmt(v('rpm'), 0), '', 'big'),
    tile('Speed', fmt(kmh, 0), 'km/h', 'big'),
    tile('MAP', fmt(v('map'), 0), 'kPa'),
    tile('Throttle', fmt(v('tps'), 1), '%'),
    tile('Load', fmt(v('load'), 1), '%'),
    tile('Coolant', fmt(ect, 0), '°C', ect >= 105 ? 'alarm' : ect >= 100 ? 'caution' : ''),
    tile('Intake air', fmt(v('iat'), 0), '°C'),
    tile('STFT', fmt(stft, 1), '%', trimCls(stft)),
    tile('LTFT', fmt(ltft, 1), '%', trimCls(ltft)),
    tile('O2 up (B1S1)', fmt(v('o2a'), 3), 'V'),
    tile('O2 down (B1S2)', fmt(v('o2b'), 3), 'V'),
    tile('Timing', fmt(v('adv'), 1), '°'),
    tile('Battery', fmt(volts, 2), 'V', volts != null && volts > 0 && (volts < 11.8 || volts > 15) ? 'caution' : ''),
    tile('Fuel flow', fmt(fuel, 2), 'L/h'),
    tile('Instant', inst == null ? '-' : fmt(Math.min(inst, 99.9), 1), 'km/L'),
    tile('Fuel system', `<span style="font-size:15px">${fssText(v('fss'))}</span>`, '', v('fss') >= 8 ? 'alarm' : v('fss') === 1 || v('fss') === 4 ? 'caution' : ''),
    tile('Check engine', v('mil') ? 'ON' : v('mil') === 0 ? 'off' : '-', '', v('mil') ? 'alarm' : ''),
    tile('Codes', `<span style="font-size:15px">${codes}</span>`, '', s?.codes?.length ? 'caution' : ''),
    tile('Gear', s?.gear ? s.gear : '-'),
    tile('Lat / long G', `${fmt(v('lat'), 2)} / ${fmt(v('lon'), 2)}`),
    tile('Grade', fmt(v('grade'), 1), '%'),
    tile('Barometer', fmt(v('baro'), 1), 'kPa'),
    tile('Link', `<span style="font-size:15px">${link}</span>`, '', s && !s.live ? 'caution' : ''),
  ].join('');
}
