// Runs tab: list / download / delete runs on the gauge, open .bin files, run viewer.
import { gauge } from './serial.js';
import { parseRunBin, runStats } from './parse.js';
import { ChartGroup, C, fmt, fmtT } from './charts.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const RUN_SERIES = [
  { key: 'rpm', label: 'RPM', color: C.rpm, min: 0 },
  { key: 'kmh', label: 'Speed', unit: 'km/h', color: C.kmh, min: 0 },
  { key: 'tps', label: 'Throttle', unit: '%', color: C.tps, min: 0 },
  { key: 'load', label: 'Load', unit: '%', color: C.load, min: 0 },
  { key: 'map', label: 'MAP', unit: 'kPa', color: C.map, span: 10 },
  { key: 'ect', label: 'Coolant', unit: '°C', color: C.ect, span: 10 },
  { key: 'iat', label: 'Intake air', unit: '°C', color: C.iat, span: 10 },
  { key: 'adv', label: 'Timing', unit: '° BTDC', color: C.adv, digits: 1 },
  { key: 'fuel', label: 'Fuel', unit: 'L/h', color: C.fuel, digits: 2, min: 0 },
  { key: 'latG', label: 'Lateral G', color: C.g, digits: 2, zero: true, span: 0.2 },
  { key: 'longG', label: 'Long G', color: C.g, digits: 2, zero: true, span: 0.2 },
  { key: 'grade', label: 'Grade', unit: '%', color: C.grade, digits: 1, zero: true, span: 2 },
];

let chart = null;
let current = null;        // {name, parsed, bytes}
const cache = new Map();   // run → Uint8Array

export function initRuns({ toast }) {
  $('btnList').onclick = () => refresh().catch((e) => toast(e.message, 'bad'));
  $('btnRmAll').onclick = async () => {
    if (!confirm('Delete ALL runs on the gauge? This cannot be undone.')) return;
    try { const n = await gauge.rmall(); toast(`Deleted ${n} runs`); cache.clear(); await refresh(); } catch (e) { toast(e.message, 'bad'); }
  };
  $('fileBin').onchange = async (e) => {
    for (const f of e.target.files) {
      try { show(f.name, new Uint8Array(await f.arrayBuffer())); } catch (err) { toast(`${f.name}: ${err.message}`, 'bad'); }
    }
    e.target.value = '';
  };
  gauge.addEventListener('status', (e) => {
    const on = e.detail.state === 'on';
    $('btnList').disabled = !on; $('btnRmAll').disabled = !on;
    if (on) refresh().catch(() => {});
    for (const b of document.querySelectorAll('#runlist button[data-dev]')) b.disabled = !on;
  });
  $('runlist').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const n = +b.dataset.run, act = b.dataset.act;
    try {
      if (act === 'view') show(`r${pad(n)}.bin`, await fetchBin(n, true));
      else if (act === 'save') saveBlob(`r${pad(n)}.bin`, await fetchBin(n, false));
      else if (act === 'rm') {
        if (!confirm(`Delete run ${n} from the gauge?`)) return;
        await gauge.rm(n); cache.delete(n); toast(`Deleted run ${n}`); await refresh();
      }
    } catch (err) { toast(err.message, 'bad'); }
  };
}

const pad = (n) => String(n).padStart(4, '0');

export function saveBlob(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function fetchBin(n, saveNew) {
  if (cache.has(n)) return cache.get(n);
  $('dlrow').hidden = false;
  $('dllabel').textContent = `run ${n}: starting`;
  $('dlbar').style.width = '0%';
  const t0 = performance.now();
  try {
    const data = await gauge.bin(n, (got, need) => {
      $('dlbar').style.width = `${(100 * got / need).toFixed(1)}%`;
      const kbs = got / 1024 / ((performance.now() - t0) / 1000);
      $('dllabel').textContent = `run ${n}: ${(got / 1024).toFixed(0)} / ${(need / 1024).toFixed(0)} KB, ${kbs.toFixed(0)} KB/s`;
    });
    $('dllabel').textContent = `run ${n}: ${(data.length / 1024).toFixed(1)} KB, CRC ok`;
    cache.set(n, data);
    if (saveNew) saveBlob(`r${pad(n)}.bin`, data);   // every fresh download also lands in Downloads
    return data;
  } catch (e) {
    $('dllabel').textContent = `run ${n}: failed - ${e.message}`;
    throw e;
  }
}

async function refresh() {
  const list = await gauge.ls();
  const el = $('runlist');
  if (!list.length) { el.innerHTML = '<span class="muted">No runs on the gauge. Record one from the RECORD preset (button A, then B).</span>'; return; }
  list.sort((a, b) => b.run - a.run);
  el.innerHTML = `<table><thead><tr><th>Run</th><th class="n">Size</th><th class="n">Time</th><th class="n">km</th><th class="n">km/L</th><th></th></tr></thead><tbody>${
    list.map((r) => `<tr id="run-${r.run}"><td>${r.run}${r.busy ? ' <span class="pill suspect">recording</span>' : ''}${r.complete ? '' : ' <span class="faint">open</span>'}</td>
      <td class="n">${(r.bytes / 1024).toFixed(1)} KB</td><td class="n" data-f="dur">…</td><td class="n" data-f="km"></td><td class="n" data-f="kmpl"></td>
      <td class="n"><button class="b sm" data-dev data-act="view" data-run="${r.run}" ${r.busy ? 'disabled' : ''}>Download + view</button>
      <button class="b sm" data-dev data-act="save" data-run="${r.run}" ${r.busy ? 'disabled' : ''}>Save</button>
      <button class="b sm danger" data-dev data-act="rm" data-run="${r.run}" ${r.busy ? 'disabled' : ''}>Delete</button></td></tr>`).join('')
  }</tbody></table>`;
  for (const r of list) {             // summaries one by one, after the table is up
    try {
      const s = await gauge.sum(r.run);
      const row = $(`run-${r.run}`); if (!row) continue;
      row.querySelector('[data-f=dur]').textContent = fmtT(s.durationS);
      row.querySelector('[data-f=km]').textContent = fmt(s.distanceKm, 1);
      row.querySelector('[data-f=kmpl]').textContent = s.avgKmpl ? fmt(s.avgKmpl, 1) : '-';
    } catch { const row = $(`run-${r.run}`); if (row) row.querySelector('[data-f=dur]').textContent = '?'; }
  }
}

function tile(label, value, unit = '', cls = '') {
  return `<div class="tile ${cls}"><div class="l">${esc(label)}</div><div class="v">${value}<small>${esc(unit)}</small></div></div>`;
}

export function show(name, bytes) {
  const p = parseRunBin(bytes);
  current = { name, parsed: p, bytes };
  const st = runStats(p);
  const e = st.eco;
  $('viewempty').hidden = true; $('viewbody').hidden = false;
  $('runhead').innerHTML = `<b>${esc(name)}</b><span class="muted">run ${p.run} · ${p.count} samples · stride ${p.sampleSize} B${p.tornBytes ? ` · torn tail ${p.tornBytes} B ignored` : ''} · ECU data ${st.canPct.toFixed(0)}% of samples</span>`;
  const kmpl = (b) => (b.kmpl == null ? '-' : fmt(b.kmpl, 1));
  const share = (b) => (e.all.L > 0 ? ` · ${(100 * b.L / e.all.L).toFixed(0)}% fuel` : '');
  $('runstats').innerHTML = [
    tile('Duration', fmtT(st.durationS)),
    tile('Distance', fmt(e.all.km, 2), 'km'),
    tile('Moving', fmtT(st.movingS)),
    tile('Avg moving', st.movingS ? fmt(e.all.km / (st.movingS / 3600), 1) : '-', 'km/h'),
    tile('Peak speed', fmt(st.speed.max, 0), 'km/h'),
    tile('Peak RPM', fmt(st.rpm.max, 0)),
    tile('Max coolant', fmt(st.ect.max, 0), '°C', st.ect.max >= 105 ? 'alarm' : st.ect.max >= 100 ? 'caution' : ''),
    tile('Max intake air', fmt(st.iat.max, 0), '°C'),
    tile('Fuel used', fmt(e.all.L, 2), 'L'),
    tile('Run km/L', kmpl(e.all), '', 'big'),
    `<div class="tile"><div class="l">Idle (&lt;3 km/h)</div><div class="v">${e.idle.lph == null ? '-' : fmt(e.idle.lph, 2)}<small>L/h</small></div><div class="faint" style="font-size:11px">${fmtT(e.idle.s)} · ${fmt(e.idle.L, 2)} L${share(e.idle)}</div></div>`,
    `<div class="tile"><div class="l">City (&lt;40 km/h)</div><div class="v">${kmpl(e.city)}<small>km/L</small></div><div class="faint" style="font-size:11px">${fmt(e.city.km, 1)} km · ${fmt(e.city.L, 2)} L${share(e.city)}</div></div>`,
    `<div class="tile"><div class="l">Cruise (≥40 km/h)</div><div class="v">${kmpl(e.cruise)}<small>km/L</small></div><div class="faint" style="font-size:11px">${fmt(e.cruise.km, 1)} km · ${fmt(e.cruise.L, 2)} L${share(e.cruise)}</div></div>`,
    tile('Peak lat G', fmt(Math.max(Math.abs(st.latG.max ?? 0), Math.abs(st.latG.min ?? 0)), 2), 'g'),
  ].join('') + `<div class="faint" style="grid-column:1/-1;font-size:11px">Fuel is the gauge's speed-density estimate (L/h field), so km/L is only as good as its calibration; idle fuel counts against the run total.</div>`;
  if (!chart) chart = new ChartGroup($('runcharts'), RUN_SERIES.map((s) => ({ ...s, height: 84 })));
  const t0 = p.count ? p.cols.t[0] : 0;
  chart.setData(Array.from(p.cols.t, (v) => (v - t0) / 1000), p.cols);
  chart.resetView();
  document.querySelector('#tabs button[data-tab=runs]').click();
}
