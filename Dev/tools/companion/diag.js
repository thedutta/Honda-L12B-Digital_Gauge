// diag.js — fuel-economy diagnosis for the 2012 Honda Brio 1.2 i-VTEC (L12B, 5MT, speed-density).
// ES module, no dependencies. Background and sources: docs/FE_DIAGNOSIS.md.
//
// ── Contract ─────────────────────────────────────────────────────────────────
//   export const TESTS            ordered guided tests {id, title, instructions, minDurationS, conditions}
//   export function diagnose(session) -> [{id, title, verdict, confidence, evidence[], nextStep}]
//        ranked most likely first. verdict: 'likely' | 'suspect' | 'ok' | 'insufficient'.
//   extras: checkConditions(sample, conditions), GEARS (expected rpm per km/h), FSS
//
// session = { samples: [{t, rpm, kmh, map, tps, load, ect, iat, stft, ltft, o2a, o2b, adv, v,
//                        fss, mil, dtc, fuel, baro, step}], dtcs: ['P0171', ...], meta: {} }
// Any field may be null. Units: t ms, map/baro kPa, tps/load/stft/ltft %, ect/iat °C,
// o2a/o2b V, adv ° BTDC, v volts, fuel L/h.
// meta (all optional): { baroKpa, altitudeM, coldSoak: true }  — used when the BMP280 baro is null.
//
// ── `conditions` keys ────────────────────────────────────────────────────────
// Every key is <field><Min|Max|Range>, where <field> is a sample field name:
//   <field>Min: n        sample[field] >= n
//   <field>Max: n        sample[field] <= n
//   <field>Range: [a,b]  a <= sample[field] <= b
// Fields used here: ect, kmh, rpm, tps. A null field fails its condition.
// checkConditions(sample, conditions) -> {ok, failing: [key, ...]} does the live check.

// ── Car constants ────────────────────────────────────────────────────────────
// Gear ratios: Honda Indonesia Brio 1.2 i-VTEC M/T spec sheet (reposted by a dealer, see FE_DIAGNOSIS.md):
// 1st 3.307, 2nd 1.750, 3rd 1.171, 4th 0.853, 5th 0.727, final 4.625. Treat as nominal; the slip
// check learns the real ratios from light-load driving and only uses these to label gears.
const RATIOS = [3.307, 1.750, 1.171, 0.853, 0.727];
const FINAL = 4.625;
// 175/65 R14: D = 14*25.4 + 2*0.65*175 = 583.1 mm; dynamic rolling circumference ~0.97*pi*D.
const TYRE_CIRC_M = 0.97 * Math.PI * 0.5831;
const WHEEL_RPM_PER_KMH = 1000 / 60 / TYRE_CIRC_M; // ~9.38
export const GEARS = RATIOS.map((r, i) => ({ gear: i + 1, ratio: r, rpmPerKmh: +(r * FINAL * WHEEL_RPM_PER_KMH).toFixed(1) }));
// -> 1st ~143, 2nd ~76, 3rd ~51, 4th ~37, 5th ~31.5 rpm per km/h (100 km/h in 5th ~3,150 rpm)

const E20_TRIM = 4;          // expected total trim offset from E20 on an E10 calibration (+3..+6 %)
const STD_BARO = 101.3;

// PID 0x03 fuel-system-status bits (SAE J1979)
export const FSS = { OL_TEMP: 0x01, CL: 0x02, OL_LOAD: 0x04, OL_FAULT: 0x08, CL_FAULT: 0x10 };
const isCL = (f) => f != null && (f & (FSS.CL | FSS.CL_FAULT)) !== 0;

// ── Guided tests ─────────────────────────────────────────────────────────────
export const TESTS = [
  { id: 'koeo', title: 'Key on, engine off (cold)',
    instructions: 'First thing in the morning, car parked overnight (6 h+), bonnet shut. Ignition ON, do NOT start. Wait 30 s. Compares MAP with the gauge barometer, and coolant with intake air temp (both should equal ambient).',
    minDurationS: 20, conditions: { rpmMax: 0 } },
  { id: 'cold_start', title: 'Cold start to warm idle',
    instructions: 'Straight after KOEO: start the engine and let it idle parked, A/C OFF, lights/blower off, no throttle, until the coolant reaches 85 °C or 20 minutes pass. Shows warm-up time, thermostat opening and when the ECU enters closed loop.',
    minDurationS: 480, conditions: { kmhMax: 0 } },
  { id: 'warm_idle', title: 'Warm idle, A/C off',
    instructions: 'Fully warm (after a 10+ min drive is fine), parked, A/C OFF, blower and lights off, steering straight. Hands and feet off for 3 minutes.',
    minDurationS: 150, conditions: { ectMin: 80, kmhMax: 0, rpmRange: [550, 1100] } },
  { id: 'idle_ac', title: 'Warm idle, A/C on',
    instructions: 'Same as above but A/C ON, fan on 2. 2 minutes. Idle should step up and stay steady.',
    minDurationS: 90, conditions: { ectMin: 80, kmhMax: 0, rpmRange: [550, 1300] } },
  { id: 'hold_2500', title: '2,500 rpm hold (neutral)',
    instructions: 'Parked, neutral, A/C off. Hold the engine at a steady 2,500 rpm with your foot for 60 s. The O2 sensor and the catalyst are checked here.',
    minDurationS: 45, conditions: { ectMin: 80, kmhMax: 0, rpmRange: [2300, 2700] } },
  { id: 'cruise_40', title: 'Steady cruise 40 km/h',
    instructions: 'Flat road, 4th gear, A/C off, hold 40 km/h as steadily as you can for 60 s.',
    minDurationS: 45, conditions: { ectMin: 75, kmhRange: [36, 44] } },
  { id: 'cruise_60', title: 'Steady cruise 60 km/h',
    instructions: 'Flat road, 5th gear, A/C off, hold 60 km/h for 60 s (90 s if possible).',
    minDurationS: 45, conditions: { ectMin: 75, kmhRange: [55, 65] } },
  { id: 'cruise_80', title: 'Steady cruise 80 km/h',
    instructions: 'Flat road, 5th gear, A/C off, hold 80 km/h for 90 s. Coolant must stay up here: a sag means the thermostat is open.',
    minDurationS: 60, conditions: { ectMin: 75, kmhRange: [75, 85] } },
  { id: 'pull_gentle', title: 'Gentle pull in 3rd',
    instructions: 'In 3rd from ~1,500 rpm, press about a third of the pedal and accelerate steadily to 4,000 rpm. Repeat twice. Watches timing (knock retard) under part load.',
    minDurationS: 10, conditions: { ectMin: 75, kmhMin: 10, tpsRange: [15, 55] } },
  { id: 'pull_wot', title: 'Full-throttle pull in 3rd',
    instructions: 'Only where safe and legal. In 3rd from ~2,000 rpm, floor it to 5,500 rpm, then lift. MAP should approach the barometer; timing should not dip.',
    minDurationS: 5, conditions: { ectMin: 75, kmhMin: 10, tpsMin: 80 } },
  { id: 'decel_cut', title: 'Deceleration fuel cut',
    instructions: 'From 60 km/h in 4th, lift fully off the throttle and coast in gear (clutch up) down to about 1,500 rpm. Repeat 2-3 times. Injectors should shut off: O2 drops below 0.2 V.',
    minDurationS: 8, conditions: { ectMin: 75, kmhMin: 20, rpmMin: 1200 } },
  { id: 'clutch_slip', title: 'Clutch slip check, 4th and 5th',
    instructions: 'Where safe: 4th gear at 40 km/h, cruise lightly 5 s, then floor it to 4,500 rpm. Then 5th gear from 50 km/h, cruise 5 s, floor it to 4,000 rpm. Don\'t touch the clutch pedal during the pull.',
    minDurationS: 15, conditions: { ectMin: 75, kmhMin: 30, rpmRange: [1200, 5000] } },
  { id: 'city_drive', title: 'Normal city drive',
    instructions: 'Your usual city route, at least 15 minutes, driven normally (A/C as you normally use it). Measures idle share, open-loop share and economy per segment.',
    minDurationS: 900, conditions: {} },
];

export function checkConditions(sample, conditions = {}) {
  const failing = [];
  for (const [k, lim] of Object.entries(conditions)) {
    const m = /^(.*)(Min|Max|Range)$/.exec(k);
    if (!m) continue;
    const v = sample?.[m[1]];
    const ok = v != null && (m[2] === 'Min' ? v >= lim : m[2] === 'Max' ? v <= lim : v >= lim[0] && v <= lim[1]);
    if (!ok) failing.push(k);
  }
  return { ok: failing.length === 0, failing };
}

// ── Small stats helpers ──────────────────────────────────────────────────────
const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const vals = (arr, k) => arr.map((s) => s[k]).filter(fin);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const std = (a) => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * p; const lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
const median = (a) => pct(a, 0.5);
const f = (x, d = 1) => (fin(x) ? x.toFixed(d) : 'n/a');
const sgn = (x, d = 1) => (fin(x) ? (x >= 0 ? '+' : '') + x.toFixed(d) : 'n/a');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const trim = (s) => (fin(s.stft) && fin(s.ltft) ? s.stft + s.ltft : null);
const trims = (arr) => arr.map(trim).filter(fin);
function durationS(arr) {
  let d = 0;
  for (let i = 1; i < arr.length; i++) { const dt = arr[i].t - arr[i - 1].t; if (dt > 0 && dt < 2000) d += dt; }
  return d / 1000;
}
function corr(a, b) {
  const n = Math.min(a.length, b.length); if (n < 5) return null;
  const ma = mean(a.slice(0, n)), mb = mean(b.slice(0, n));
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : null;
}

function res(id, title, verdict, confidence, evidence, nextStep) {
  return { id, title, verdict, confidence: +clamp(confidence, 0, 1).toFixed(2), evidence, nextStep };
}
const insufficient = (id, title, missing, nextStep) =>
  res(id, title, 'insufficient', 0, [`Missing: ${missing}`], nextStep);

// ── Session context ──────────────────────────────────────────────────────────
function makeCtx(session) {
  const all = (session?.samples || []).filter((s) => s && fin(s.t)).sort((a, b) => a.t - b.t);
  const meta = session?.meta || {};
  const dtcs = Array.isArray(session?.dtcs) ? session.dtcs.map((c) => String(c).toUpperCase()) : null;
  const AUTO = new Set(['koeo', 'warm_idle', 'hold_2500', 'cruise_40', 'cruise_60', 'cruise_80']);
  const cache = {};
  // step(id): samples tagged with that test; for a few unambiguous tests, untagged samples that
  // satisfy the test's conditions are used instead (flagged with .auto = true).
  function step(id) {
    if (cache[id]) return cache[id];
    let arr = all.filter((s) => s.step === id), auto = false;
    if (!arr.length && AUTO.has(id)) {
      const c = TESTS.find((x) => x.id === id).conditions;
      arr = all.filter((s) => s.step == null && checkConditions(s, c).ok); auto = arr.length > 0;
    }
    arr.auto = auto; return (cache[id] = arr);
  }
  const baroAll = vals(all, 'baro');
  let baro = baroAll.length ? median(baroAll) : null, baroSrc = 'gauge BMP280';
  if (baro == null && fin(meta.baroKpa)) { baro = meta.baroKpa; baroSrc = 'meta.baroKpa'; }
  if (baro == null && fin(meta.altitudeM)) { baro = STD_BARO * Math.pow(1 - 2.25577e-5 * meta.altitudeM, 5.25588); baroSrc = 'altitude estimate'; }
  const tpsAll = vals(all, 'tps');
  const tpsClosed = tpsAll.length ? pct(tpsAll, 0.02) + 3 : null; // closed-throttle reading + margin
  return { all, meta, dtcs, step, baro, baroSrc, tpsClosed };
}
const autoNote = (arr, id) => (arr.auto ? [`(${id} auto-detected from untagged samples)`] : []);
const hasDtc = (ctx, re) => (ctx.dtcs || []).filter((c) => re.test(c));

// Warm idle samples: tagged warm_idle, else auto-detected.
function warmIdle(ctx) { return ctx.step('warm_idle'); }
function offIdle(ctx) { // closed-loop part-load reference: 2500 hold, else cruises
  let a = ctx.step('hold_2500'); if (a.length >= 20) return { arr: a, src: 'hold_2500' };
  a = ['cruise_40', 'cruise_60', 'cruise_80'].flatMap((id) => ctx.step(id));
  return { arr: a, src: 'cruises' };
}
function idleHunt(arr) {
  const rpm = vals(arr, 'rpm'); if (rpm.length < 20) return null;
  // detrend with a ~10 s moving median so slow warm-up drift isn't called hunting
  const r = arr.filter((s) => fin(s.rpm)); const det = [];
  let lo = 0, hi = 0;
  for (let i = 0; i < r.length; i++) {
    while (r[lo].t < r[i].t - 5000) lo++;
    while (hi + 1 < r.length && r[hi + 1].t <= r[i].t + 5000) hi++;
    det.push(r[i].rpm - median(r.slice(lo, hi + 1).map((s) => s.rpm)));
  }
  return { med: median(rpm), p2p: pct(det, 0.95) - pct(det, 0.05), sd: std(det), n: rpm.length };
}

// ── Checks ───────────────────────────────────────────────────────────────────

function checkMapSensor(ctx) {
  const id = 'map_sensor', title = 'MAP sensor reading high (speed-density over-fuelling)';
  const k = ctx.step('koeo').filter((s) => !fin(s.rpm) || s.rpm < 50);
  const maps = vals(k, 'map');
  const wot = ctx.step('pull_wot').filter((s) => fin(s.tps) && s.tps >= 80 && fin(s.rpm) && s.rpm > 2500);
  const wotMax = vals(wot, 'map').length ? pct(vals(wot, 'map'), 0.9) : null;
  const next = 'Compare KOEO MAP with a phone barometer / local METAR (QFE) and check the MAP sensor connector, vacuum port and O-ring on the intake manifold. Back-probe the signal: ~2.7-3.0 V key-on at sea level (Honda 3-wire 5 V sensor). If the offset is real, replace the MAP sensor (it is a direct fuel multiplier on this engine).';
  if (maps.length < 5 && wotMax == null) return insufficient(id, title, 'KOEO step with MAP (and a full-throttle pull)', 'Run the KOEO test with the gauge barometer working.');
  const ev = [...autoNote(ctx.step('koeo'), 'koeo')];
  if (ctx.baro == null) {
    const m = median(maps);
    ev.push(`KOEO MAP ${f(m, 0)} kPa but no barometer reading (baro null, no meta.baroKpa/altitudeM)`);
    if (fin(m) && m > 104) return res(id, title, 'suspect', 0.5, [...ev, 'MAP above any plausible sea-level pressure (>104 kPa)'], next);
    return res(id, title, 'insufficient', 0, ev, 'Enable the BMP280 or give meta.altitudeM, then repeat KOEO.');
  }
  ev.push(`Barometer ${f(ctx.baro, 1)} kPa (${ctx.baroSrc})`);
  let score = 0, diff = null;
  if (maps.length >= 5) {
    diff = median(maps) - ctx.baro;
    ev.push(`KOEO MAP ${f(median(maps), 1)} kPa -> offset ${sgn(diff)} kPa (PID resolution 1 kPa; healthy within ±3)`);
    if (diff > 5) score += 2; else if (diff > 3) score += 1; else if (diff < -5) score -= 2;
  }
  if (wotMax != null) {
    const d = wotMax - ctx.baro;
    ev.push(`Full-throttle MAP (p90) ${f(wotMax, 0)} kPa = baro ${sgn(d, 0)} kPa (healthy: 2-8 kPa below baro)`);
    if (d > 2) score += 1;
  }
  const wi = warmIdle(ctx), t = trims(wi);
  if (t.length >= 5) { ev.push(`Warm idle total trim ${sgn(median(t))} % (a high-reading MAP makes the ECU pull fuel: negative)`); if (score > 0 && median(t) < -6) score += 1; }
  if (hasDtc(ctx, /^P010[5-9]$/).length) { ev.push(`DTC ${hasDtc(ctx, /^P010[5-9]$/).join(', ')}`); score += 2; }
  if (diff != null && diff < -5) return res(id, title, 'suspect', 0.6, [...ev, 'MAP reads LOW: that leans the mixture (positive trims), it does not cause over-fuelling'], next);
  if (score >= 3) return res(id, title, 'likely', 0.9, ev, next);
  if (score >= 2) return res(id, title, 'likely', 0.75, ev, next);
  if (score === 1) return res(id, title, 'suspect', 0.45, ev, next);
  return res(id, title, 'ok', maps.length >= 5 ? 0.8 : 0.5, ev, 'No action.');
}

function checkThermostat(ctx) {
  const id = 'thermostat', title = 'Thermostat stuck open / engine running cold';
  const cs = ctx.step('cold_start').filter((s) => fin(s.ect));
  const cruise = ['cruise_60', 'cruise_80'].flatMap((x) => ctx.step(x));
  const city = ctx.step('city_drive').filter((s) => fin(s.kmh) && s.kmh >= 50);
  const cr = [...cruise, ...city];
  const crEct = vals(cr, 'ect');
  const next = 'With the engine at "plateau", feel/IR-gun the upper radiator hose: if it is hot early in warm-up (before ~80 °C on the gauge) the thermostat is open. Replace with an OEM Honda thermostat and bleed the system. Also confirm the reading with an IR thermometer on the thermostat housing (rules out a low-reading ECT sensor).';
  if (cs.length < 10 && crEct.length < 10) return insufficient(id, title, 'cold_start step (ECT) and/or cruise_60/cruise_80 steps', 'Do the cold-start and 80 km/h cruise tests.');
  const ev = []; let score = 0, conf = 0.5;
  if (cs.length >= 10) {
    const t0 = cs[0].t, e0 = cs[0].ect, maxE = Math.max(...cs.map((s) => s.ect));
    const hit = cs.find((s) => s.ect >= 80);
    const minutes = (cs[cs.length - 1].t - t0) / 60000;
    ev.push(`Cold start: ECT ${f(e0, 0)} -> ${f(maxE, 0)} °C over ${f(minutes, 1)} min`);
    if (e0 > 50) ev.push('Start ECT above 50 °C: not a true cold start, warm-up time not judged');
    if (hit) {
      const tm = (hit.t - t0) / 60000; ev.push(`Reached 80 °C after ${f(tm, 1)} min of idling (healthy 1.2 L at idle: ~8-15 min)`);
      if (e0 <= 50 && tm > 20) score += 1;
    } else if (minutes >= 15) { ev.push(`Never reached 80 °C in ${f(minutes, 0)} min of idling`); score += 2; conf = 0.75; }
    else ev.push('Step too short to judge the plateau');
  }
  if (crEct.length >= 10) {
    const m = median(crEct), lo = pct(crEct, 0.05);
    ev.push(`Cruise ≥50 km/h ECT median ${f(m, 0)} °C, low ${f(lo, 0)} °C (healthy 82-95, thermostat opens ~76-80 °C)`);
    const wi = vals(warmIdle(ctx), 'ect'); if (wi.length) ev.push(`Warm-idle ECT ${f(median(wi), 0)} °C`);
    if (m < 75) { score += 3; conf = 0.9; } else if (m < 80 || lo < 74) { score += 1; conf = Math.max(conf, 0.55); }
  }
  const p128 = hasDtc(ctx, /^P0128$/); if (p128.length) { ev.push('DTC P0128 (coolant below thermostat regulating temperature)'); score += 2; conf = Math.max(conf, 0.85); }
  if (score >= 3) return res(id, title, 'likely', conf, ev, next);
  if (score >= 1) return res(id, title, 'suspect', Math.min(conf, 0.55), ev, next);
  return res(id, title, 'ok', crEct.length >= 10 ? 0.8 : 0.55, ev, 'No action.');
}

function checkEctSensor(ctx) {
  const id = 'ect_sensor', title = 'Coolant temp sensor reading low / noisy';
  const k = ctx.step('koeo');
  const ect = vals(k, 'ect'), iat = vals(k, 'iat');
  const ev = []; let score = 0, used = false;
  if (ect.length >= 3 && iat.length >= 3) {
    const e = median(ect), i = median(iat), d = e - i;
    if (e < 50 || ctx.meta.coldSoak) {
      used = true;
      ev.push(`Cold-soak KOEO: ECT ${f(e, 0)} °C vs IAT ${f(i, 0)} °C (diff ${sgn(d, 0)}; healthy within ±5)`);
      if (Math.abs(d) > 8) score += 2; else if (Math.abs(d) > 5) score += 1;
    } else ev.push(`KOEO ECT ${f(e, 0)} °C: engine not cold-soaked, sensor agreement not tested`);
  }
  const all = ctx.all.filter((s) => fin(s.ect));
  let jumps = 0;
  for (let i = 1; i < all.length; i++) if (all[i].step === all[i - 1].step && all[i].t - all[i - 1].t < 1500 && Math.abs(all[i].ect - all[i - 1].ect) >= 5) jumps++;
  if (all.length > 50) { used = true; ev.push(`ECT jumps ≥5 °C within 1.5 s (same test step): ${jumps}`); if (jumps >= 6) score += 2; else if (jumps >= 2) score += 1; }
  if (hasDtc(ctx, /^P011[5-9]$/).length) { score += 2; used = true; ev.push(`DTC ${hasDtc(ctx, /^P011[5-9]$/).join(', ')}`); }
  const next = 'Measure the ECT sensor resistance cold and hot against the Honda table, or compare the OBD reading with an IR thermometer on the thermostat housing when warm. Check the connector for green corrosion.';
  if (!used) return insufficient(id, title, 'cold-soak KOEO with ECT+IAT, or enough ECT samples', 'Run KOEO after an overnight park.');
  if (score >= 2) return res(id, title, 'likely', 0.7, ev, next);
  if (score === 1) return res(id, title, 'suspect', 0.4, ev, next);
  return res(id, title, 'ok', 0.6, ev, 'No action.');
}

function checkOpenLoop(ctx) {
  const id = 'open_loop', title = 'Open-loop time (ECU ignoring the O2 sensor)';
  const run = ctx.all.filter((s) => fin(s.fss) && fin(s.rpm) && s.rpm > 400);
  if (run.length < 30) return insufficient(id, title, 'fuel system status (fss) while running', 'Make sure PID 0x03 is logged.');
  const ev = []; let score = 0, conf = 0.5;
  const share = (a, fn) => (a.length ? a.filter(fn).length / a.length : 0);
  const warm = run.filter((s) => fin(s.ect) && s.ect >= 75);
  ev.push(`All running samples: closed loop ${f(100 * share(run, (s) => isCL(s.fss)), 0)} %, OL-cold ${f(100 * share(run, (s) => s.fss & FSS.OL_TEMP), 0)} %, OL-load/decel ${f(100 * share(run, (s) => s.fss & FSS.OL_LOAD), 0)} %, OL-fault ${f(100 * share(run, (s) => s.fss & FSS.OL_FAULT), 1)} %`);
  if (warm.length >= 20) {
    const olCold = share(warm, (s) => s.fss & FSS.OL_TEMP);
    ev.push(`Warm (ECT ≥75 °C) but "open loop, insufficient temperature": ${f(100 * olCold, 0)} % (healthy ~0)`);
    if (olCold > 0.1) { score += 3; conf = 0.8; }
  }
  const fault = share(run, (s) => (s.fss & FSS.OL_FAULT) || (s.fss & FSS.CL_FAULT));
  if (fault > 0.02) { score += 3; conf = 0.85; ev.push('ECU reports a system fault in fuel control: it uses fail-safe (usually rich) fuelling'); }
  const cs = ctx.step('cold_start').filter((s) => fin(s.fss) && fin(s.rpm) && s.rpm > 400);
  if (cs.length >= 10) {
    const firstCL = cs.find((s) => isCL(s.fss));
    const secs = firstCL ? (firstCL.t - cs[0].t) / 1000 : null;
    ev.push(firstCL ? `Closed loop reached ${f(secs, 0)} s after start (heated O2: typically < 90 s)` : `Never entered closed loop during ${f(durationS(cs) / 60, 1)} min cold idle`);
    if (!firstCL && durationS(cs) > 300) { score += 2; conf = Math.max(conf, 0.7); } else if (secs > 180) score += 1;
  }
  const city = ctx.step('city_drive').filter((s) => fin(s.fss) && fin(s.rpm) && s.rpm > 400);
  if (city.length >= 50 && ctx.tpsClosed != null) {
    const enrich = share(city, (s) => (s.fss & FSS.OL_LOAD) && fin(s.tps) && s.tps > ctx.tpsClosed + 5);
    ev.push(`City drive: power-enrichment (open loop with throttle open) ${f(100 * enrich, 0)} % of running time`);
    if (enrich > 0.15) score += 1;
  }
  const next = 'If warm but "insufficient temperature": suspect the ECT sensor (see that check). If fault bits are set: read DTCs including pending (Mode 07). High enrichment share: drive with lighter throttle, short-shift.';
  if (score >= 3) return res(id, title, 'likely', conf, ev, next);
  if (score >= 1) return res(id, title, 'suspect', 0.45, ev, next);
  return res(id, title, 'ok', 0.7, ev, 'No action.');
}

// trims per load region, closed loop + warm only
function trimRegions(ctx) {
  const ok = (s) => fin(trim(s)) && (!fin(s.ect) || s.ect >= 70) && (s.fss == null || isCL(s.fss));
  const all = ctx.all.filter(ok);
  const R = {
    idle: all.filter((s) => fin(s.rpm) && s.rpm < 1100 && (!fin(s.kmh) || s.kmh === 0)),
    light: all.filter((s) => fin(s.rpm) && s.rpm >= 1100 && fin(s.load) && s.load < 45),
    mid: all.filter((s) => fin(s.rpm) && s.rpm >= 1100 && fin(s.load) && s.load >= 45 && s.load < 75),
    high: all.filter((s) => fin(s.rpm) && s.rpm >= 1100 && fin(s.load) && s.load >= 75),
  };
  const out = {};
  for (const [k, a] of Object.entries(R)) out[k] = a.length >= 6 ? { t: median(trims(a)), lt: median(vals(a, 'ltft')), n: a.length } : null;
  return out;
}

function checkFuelTrims(ctx) {
  const id = 'fuel_trims', title = 'Fuel trims by load region';
  const R = trimRegions(ctx);
  const have = Object.entries(R).filter(([, v]) => v);
  if (have.length < 2) return insufficient(id, title, 'STFT+LTFT in closed loop at idle and at least one off-idle region', 'Do warm idle, 2,500 hold and the cruises.');
  const ev = have.map(([k, v]) => `${k}: total trim ${sgn(v.t)} % (LTFT ${sgn(v.lt)}, n=${v.n})`);
  ev.push(`Expected on E20 with E10 calibration: about +${E20_TRIM} %; normal band −8…+12 %`);
  const ts = have.map(([, v]) => v.t);
  const lo = (x) => x < -8, hi = (x) => x > 12;
  if (ts.every(lo)) return res(id, title, 'suspect', 0.6, [...ev, 'Negative in every region: something adds fuel proportionally (MAP reading high, fuel pressure high) - the loop is removing it'], 'See the MAP check; if MAP is fine, do a fuel-pressure test (regulator in the tank module).');
  if (ts.every(hi)) return res(id, title, 'suspect', 0.6, [...ev, 'Positive in every region: fuel delivery short (weak pump/clogged filter/injectors), MAP reading low, or the upstream O2 lying lean (check downstream O2)'], 'Fuel-pressure and volume test; see the O2 checks.');
  if (R.idle && (R.light || R.mid)) {
    const off = (R.light || R.mid).t;
    if (R.idle.t - off > 7 && R.idle.t > 12) return res(id, title, 'suspect', 0.55, [...ev, 'Lean at idle only, fading with airflow: unmetered air (see vacuum-leak check)'], 'Smoke test the intake.');
    if (off - R.idle.t > 6 && R.idle.t < -8) return res(id, title, 'suspect', 0.55, [...ev, 'Rich at idle only, fading with airflow: a fixed extra fuel source (purge valve, leaking injector)'], 'See the purge / injector check.');
  }
  const lt = have.map(([, v]) => v.lt).filter(fin);
  if (lt.some((x) => Math.abs(x) > 20)) return res(id, title, 'suspect', 0.5, [...ev, 'LTFT beyond ±20 % in a region: near its authority limit'], 'Find the region that is off and see the matching check.');
  return res(id, title, 'ok', 0.75, ev, 'No action: the closed loop is not fighting anything significant.');
}

function checkVacuumLeak(ctx) {
  const id = 'vacuum_leak', title = 'Vacuum / unmetered-air leak';
  const wi = warmIdle(ctx), { arr: off, src } = offIdle(ctx);
  const ti = trims(wi), to = trims(off);
  if (ti.length < 5) return insufficient(id, title, 'warm idle with STFT+LTFT', 'Do the warm-idle test.');
  const ev = [...autoNote(wi, 'warm_idle')];
  const idleT = median(ti); ev.push(`Warm idle total trim ${sgn(idleT)} % (E20 alone ≈ +${E20_TRIM})`);
  let score = 0;
  if (to.length >= 5) {
    const offT = median(to); ev.push(`Off-idle (${src}) total trim ${sgn(offT)} % -> idle minus off-idle ${sgn(idleT - offT)} %`);
    if (idleT > E20_TRIM + 8 && idleT - offT > 7) score += 2; else if (idleT > E20_TRIM + 6 && idleT - offT > 4) score += 1;
  } else if (idleT > E20_TRIM + 10) score += 1;
  const maps = vals(wi, 'map');
  if (maps.length >= 10) {
    const m = median(maps), vac = (ctx.baro ?? STD_BARO) - m;
    ev.push(`Warm idle MAP ${f(m, 0)} kPa, vacuum ${f(vac, 0)} kPa (healthy ≥ 64 kPa ≈ 19 inHg)`);
    if (vac < 62 && score > 0) score += 1;
  }
  const h = idleHunt(wi);
  if (h) { ev.push(`Idle ${f(h.med, 0)} rpm, hunting ±${f(h.p2p / 2, 0)} rpm`); if (h.p2p > 100 && score > 0) score += 1; if (h.med > 900 && score > 0) score += 1; }
  if (hasDtc(ctx, /^P0171$/).length) { ev.push('DTC P0171 (system too lean)'); score += 1; }
  ev.push('Speed-density note: a leak downstream of the throttle is partly seen by the MAP sensor, so trims move less than on a MAF car; idle MAP and idle control show it as much as trims.');
  const next = 'Smoke-test the intake (most tyre/AC shops can), or with the engine idling spray carb cleaner around the intake-manifold gasket, throttle-body gasket, brake-booster hose and PCV hose: an rpm change or STFT dropping marks the leak. Pinching the PCV hose and watching STFT also isolates the PCV circuit.';
  if (score >= 3) return res(id, title, 'likely', 0.8, ev, next);
  if (score >= 1) return res(id, title, 'suspect', 0.45, ev, next);
  return res(id, title, 'ok', 0.7, ev, 'No action.');
}

function checkPurgeInjector(ctx) {
  const id = 'purge_injector', title = 'EVAP purge stuck open / leaking injector (extra fuel)';
  const wi = warmIdle(ctx), { arr: off } = offIdle(ctx), dc = ctx.step('decel_cut');
  const ti = trims(wi), to = trims(off);
  const ev = [...autoNote(wi, 'warm_idle')]; let score = 0, used = false;
  if (ti.length >= 5) {
    used = true; const it = median(ti); ev.push(`Warm idle total trim ${sgn(it)} %`);
    if (to.length >= 5) { const ot = median(to); ev.push(`Off-idle total trim ${sgn(ot)} %`); if (it < -8 && ot - it > 6) score += 2; else if (it < -6 && ot - it > 4) score += 1; }
    else if (it < -10) score += 1;
  }
  const cut = dc.filter((s) => ctx.tpsClosed != null && fin(s.tps) && s.tps <= ctx.tpsClosed && fin(s.rpm) && s.rpm > 1300);
  const o2c = vals(cut, 'o2a');
  if (o2c.length >= 4) {
    used = true; const m = median(o2c);
    ev.push(`Upstream O2 during closed-throttle decel: median ${f(m, 2)} V (fuel cut should read < 0.2 V)`);
    if (m > 0.45) { score += 2; ev.push('O2 stays rich with injectors commanded off: injector dribbling or fuel cut not engaging'); }
  }
  if (hasDtc(ctx, /^P04(4[1-9]|5\d|96)$/).length) { score += 1; used = true; ev.push(`EVAP DTC ${hasDtc(ctx, /^P04(4[1-9]|5\d|96)$/).join(', ')}`); }
  if (!used) return insufficient(id, title, 'warm idle trims and/or decel_cut O2', 'Do warm idle and the decel fuel-cut test.');
  const next = 'Warm idle, pinch or plug the purge hose at the throttle body/manifold: if STFT rises by 5 %+ the purge valve was flowing at idle (it should be closed then) - replace it. For an injector: pull the plugs and look for one wetter/blacker than the rest; a fuel-pressure leak-down test confirms.';
  if (score >= 3) return res(id, title, 'likely', 0.75, ev, next);
  if (score >= 1) return res(id, title, 'suspect', 0.45, ev, next);
  return res(id, title, 'ok', 0.65, ev, 'No action.');
}

function checkIdleControl(ctx) {
  const id = 'idle_control', title = 'Idle hunting: dirty throttle body / idle control';
  const wi = warmIdle(ctx), ac = ctx.step('idle_ac');
  const h = idleHunt(wi);
  if (!h) return insufficient(id, title, 'warm idle rpm (≥ 20 samples)', 'Do the warm-idle test.');
  const ev = [...autoNote(wi, 'warm_idle'), `Warm idle ${f(h.med, 0)} rpm, hunting peak-to-peak ${f(h.p2p, 0)} rpm (healthy < 60; Honda spec ~700-800 rpm warm, no load)`];
  const mapv = vals(wi, 'map'); if (mapv.length > 10) ev.push(`Idle MAP swing ${f(pct(mapv, 0.95) - pct(mapv, 0.05), 1)} kPa`);
  let score = 0;
  if (h.p2p > 150) score += 2; else if (h.p2p > 60) score += 1;
  if (h.med > 900) { score += 1; ev.push('Warm idle above 900 rpm: wastes fuel in traffic'); }
  const ha = idleHunt(ac);
  if (ha) {
    ev.push(`A/C on: ${f(ha.med, 0)} rpm, hunting ${f(ha.p2p, 0)} rpm`);
    if (ha.p2p > 150 || ha.med < h.med - 50) score += 1;
  }
  const ti = trims(wi);
  const mixtureOff = ti.length >= 5 && (median(ti) > E20_TRIM + 8 || median(ti) < -8);
  if (mixtureOff) ev.push(`Idle trim ${sgn(median(ti))} % is abnormal: the hunting may be a symptom of a mixture fault (see vacuum-leak / purge checks)`);
  // is rpm swinging with STFT? (mixture-driven hunt)
  const both = wi.filter((s) => fin(s.rpm) && fin(s.stft));
  const c = corr(both.map((s) => s.rpm), both.map((s) => s.stft));
  if (fin(c)) ev.push(`rpm–STFT correlation ${f(c, 2)} (strong |r| suggests a mixture-driven hunt)`);
  if (hasDtc(ctx, /^P050[5-7]$/).length) { score += 2; ev.push(`DTC ${hasDtc(ctx, /^P050[5-7]$/).join(', ')}`); }
  const next = 'Clean the throttle body with throttle-body cleaner (key OFF, drive-by-wire: do not force the blade by hand), then do the Honda idle relearn: start, no loads, idle until the radiator fan cycles (~10 min) without touching the pedal. Check the PCV valve and the throttle-body/manifold gaskets while there.';
  if (score >= 2 && !mixtureOff) return res(id, title, 'likely', 0.7, ev, next);
  if (score >= 1) return res(id, title, 'suspect', mixtureOff ? 0.35 : 0.5, ev, next);
  return res(id, title, 'ok', 0.7, ev, 'No action.');
}

function o2Stats(arr) {
  const o = arr.filter((s) => fin(s.o2a));
  if (o.length < 10) return null;
  const v = o.map((s) => s.o2a);
  let state = null, changes = 0;
  for (const x of v) { const st = x > 0.55 ? 'R' : x < 0.35 ? 'L' : state; if (state && st !== state) changes++; state = st; }
  const dur = durationS(o) || (o[o.length - 1].t - o[0].t) / 1000;
  const dts = o.slice(1).map((s, i) => s.t - o[i].t).filter((d) => d > 0);
  return { n: o.length, mean: mean(v), p5: pct(v, 0.05), p95: pct(v, 0.95), sd: std(v), richFrac: v.filter((x) => x > 0.45).length / v.length,
    per10: dur > 0 ? (changes / dur) * 10 : null, dur, hz: dts.length ? 1000 / median(dts) : null };
}

function checkO2Upstream(ctx) {
  const id = 'o2_upstream', title = 'Upstream O2 sensor lazy / stuck';
  let arr = ctx.step('hold_2500'), src = 'hold_2500';
  if (vals(arr, 'o2a').length < 10) { arr = ['cruise_40', 'cruise_60', 'cruise_80'].flatMap((x) => ctx.step(x)); src = 'cruises'; }
  arr = arr.filter((s) => s.fss == null || isCL(s.fss));
  const st = o2Stats(arr);
  if (!st) return insufficient(id, title, 'upstream O2 (o2a) in closed loop at 2,500 rpm or cruise', 'Do the 2,500 rpm hold.');
  const ev = [...autoNote(arr, src), `${src}: ${st.n} O2 samples at ~${f(st.hz, 1)} Hz over ${f(st.dur, 0)} s`,
    `Rich/lean side changes ${f(st.per10, 1)} per 10 s (2 Hz sampling aliases real switching; a healthy sensor at 2,500 rpm still shows ≥ 3)`,
    `Range p5–p95 ${f(st.p5, 2)}–${f(st.p95, 2)} V (healthy swings below 0.2 and above 0.7), mean ${f(st.mean, 2)} V`];
  if (st.hz != null && st.hz < 1.5) ev.push('Sampling slower than 1.5 Hz: switching-rate result is weak');
  let score = 0;
  if (st.sd < 0.04) { score += 3; ev.push('Signal essentially flat: sensor dead/stuck or heater failed'); }
  const slow = st.per10 != null && st.per10 < 2.5, narrow = st.p95 < 0.7 || st.p5 > 0.2;
  if (slow) score += 1; if (narrow) score += 1;
  if (hasDtc(ctx, /^P01(3[0-9]|4[0-1])$/).length) { score += 2; ev.push(`DTC ${hasDtc(ctx, /^P01(3[0-9]|4[0-1])$/).join(', ')}`); }
  const next = 'Graph the upstream O2 at 2,500 rpm with a fast scanner or a scope (≥ 10 Hz): it should cross 0.45 V at least ~8 times in 10 s and swing 0.1–0.9 V. A slow or narrow sensor on a 2012 car is worn: replace the upstream (A/F or O2) sensor with the OEM part.';
  if (score >= 2) return res(id, title, 'likely', score >= 3 ? 0.85 : 0.75, ev, next);
  if (score === 1) return res(id, title, 'suspect', 0.45, ev, next);
  return res(id, title, 'ok', st.hz && st.hz >= 1.5 ? 0.7 : 0.5, ev, 'No action.');
}

function checkRichRunning(ctx) {
  const id = 'rich_running', title = 'Actually running rich? (downstream O2 vs upstream vs trims)';
  const arr = ['hold_2500', 'cruise_40', 'cruise_60', 'cruise_80'].flatMap((x) => ctx.step(x)).filter((s) => s.fss == null || isCL(s.fss));
  const b = vals(arr, 'o2b'), a = vals(arr, 'o2a'), t = trims(arr);
  if (b.length < 10) return insufficient(id, title, 'downstream O2 (o2b) during warm steady running', 'Do the 2,500 hold and the cruises.');
  const ev = [`Downstream O2 median ${f(median(b), 2)} V, ${f(100 * b.filter((x) => x > 0.8).length / b.length, 0)} % of samples > 0.8 V (healthy: steady 0.55–0.80)`];
  if (a.length) ev.push(`Upstream O2 mean ${f(mean(a), 2)} V (a working loop averages ~0.45)`);
  if (t.length) ev.push(`Total trim ${sgn(median(t))} %`);
  const bm = median(b);
  const next = 'Confirm with a 4-gas exhaust test (PUC centre): CO > 0.5 % / lambda < 0.97 at 2,500 rpm warm = rich. If upstream reads lean while downstream reads rich, replace the upstream O2 sensor.';
  if (bm > 0.8 && a.length && mean(a) < 0.35) return res(id, title, 'likely', 0.8, [...ev, 'Upstream says lean while downstream says rich: the upstream sensor is biased lean and the ECU is over-fuelling to "fix" it'], next);
  if (bm > 0.8 && t.length && median(t) < -10) return res(id, title, 'likely', 0.7, [...ev, 'Rich after the cat even with the loop pulling fuel at its limit: an over-fuelling source beyond trim authority'], next);
  if (bm > 0.85) return res(id, title, 'suspect', 0.5, [...ev, 'Downstream consistently high: mildly rich exhaust'], next);
  if (bm < 0.3) return res(id, title, 'suspect', 0.45, [...ev, 'Downstream lean: misfire or an exhaust air leak before the rear sensor (not over-fuelling)'], 'Check for misfire and exhaust leaks near the sensors.');
  return res(id, title, 'ok', 0.65, [...ev, 'No sign of rich exhaust in closed loop. If the car is rich, it is in open loop (cold, enrichment) - see the open-loop and thermostat checks.'], 'No action.');
}

function checkCat(ctx) {
  const id = 'catalyst', title = 'Catalyst: oxygen storage (downstream mirrors upstream)';
  let arr = ctx.step('hold_2500'); if (arr.length < 20) arr = ['cruise_60', 'cruise_80'].flatMap((x) => ctx.step(x));
  const pair = arr.filter((s) => fin(s.o2a) && fin(s.o2b));
  if (pair.length < 15) return insufficient(id, title, 'paired o2a/o2b samples at 2,500 rpm or cruise', 'Do the 2,500 rpm hold.');
  const A = pair.map((s) => s.o2a), B = pair.map((s) => s.o2b);
  const ratio = std(B) / (std(A) || 1e-9), c = corr(A, B);
  const ev = [`Downstream/upstream swing ratio ${f(ratio, 2)} (healthy < 0.3), correlation ${f(c, 2)}`];
  if (hasDtc(ctx, /^P042[0-9]$/).length) ev.push(`DTC ${hasDtc(ctx, /^P042[0-9]$/).join(', ')}`);
  const next = 'A worn cat by itself costs little fuel; a melted/plugged one does. Check backpressure at the upstream O2 port (< 1.5 psi idle, < 2.5 psi at 2,500 rpm) or IR temperature across the cat.';
  if (ratio > 0.7 || hasDtc(ctx, /^P042[0-9]$/).length) return res(id, title, 'suspect', 0.6, [...ev, 'Downstream follows upstream: little oxygen storage left (cat aged or contaminated by rich running)'], next);
  if (ratio > 0.45) return res(id, title, 'suspect', 0.35, ev, next);
  return res(id, title, 'ok', 0.65, ev, 'No action.');
}

function checkBreathing(ctx) {
  const id = 'breathing', title = 'Low idle vacuum: tight valve lash / exhaust restriction';
  const wi = warmIdle(ctx), maps = vals(wi, 'map');
  if (maps.length < 10) return insufficient(id, title, 'warm idle MAP', 'Do the warm-idle test.');
  const k = vals(ctx.step('koeo').filter((s) => !fin(s.rpm) || s.rpm < 50), 'map');
  const baro = ctx.baro ?? STD_BARO;
  const offset = k.length >= 5 && ctx.baro != null ? median(k) - ctx.baro : 0;
  const corrected = median(maps) - (Math.abs(offset) > 3 ? offset : 0);
  const vac = baro - corrected;
  const ev = [...autoNote(wi, 'warm_idle'), `Warm idle MAP ${f(median(maps), 0)} kPa${Math.abs(offset) > 3 ? ` (corrected for KOEO offset ${sgn(offset)} -> ${f(corrected, 0)})` : ''}, vacuum ${f(vac, 0)} kPa (healthy 64–75 kPa)`];
  let score = 0;
  if (vac < 58) score += 2; else if (vac < 63) score += 1;
  const h2 = ctx.step('hold_2500').filter((s) => fin(s.map));
  if (h2.length >= 20) {
    const first = median(h2.slice(0, 10).map((s) => s.map)), last = median(h2.slice(-10).map((s) => s.map));
    ev.push(`2,500 rpm hold MAP ${f(first, 0)} -> ${f(last, 0)} kPa (should be lower than idle and steady; rising = exhaust backing up)`);
    if (last - first > 3) score += 1;
  }
  const ti = trims(wi), h = idleHunt(wi);
  const otherCause = (ti.length >= 5 && median(ti) > E20_TRIM + 8) || (h && h.p2p > 100);
  if (otherCause && score > 0) ev.push('Idle trims/hunting also abnormal: a vacuum leak explains low vacuum better');
  const next = 'Check valve lash cold (L-series screw adjusters; Honda L15 spec IN 0.15–0.19 / EX 0.26–0.30 mm - confirm the L12B figure in the shop manual). Tight exhaust lash is common on high-km L-series and costs vacuum, torque and economy. For restriction: backpressure test at the O2 port.';
  if (score >= 2 && !otherCause) return res(id, title, 'likely', 0.6, ev, next);
  if (score >= 1) return res(id, title, 'suspect', otherCause ? 0.3 : 0.45, ev, next);
  return res(id, title, 'ok', 0.65, ev, 'No action.');
}

function checkKnock(ctx) {
  const id = 'knock_retard', title = 'Ignition timing retard (knock / carbon / plugs)';
  const pulls = ['pull_gentle', 'pull_wot'].flatMap((x) => ctx.step(x)).filter((s) => fin(s.adv) && fin(s.rpm));
  const cr = ['cruise_40', 'cruise_60'].flatMap((x) => ctx.step(x)).filter((s) => fin(s.adv));
  if (pulls.length < 10 && cr.length < 10) return insufficient(id, title, 'timing advance during pulls or cruise', 'Do the gentle and full-throttle pulls.');
  const ev = []; let score = 0;
  if (pulls.length >= 10) {
    let dips = 0;
    for (let i = 1; i < pulls.length; i++) {
      const p = pulls[i - 1], q = pulls[i];
      if (q.t - p.t < 700 && p.adv - q.adv >= 5 && q.rpm >= p.rpm - 50 && (!fin(q.tps) || !fin(p.tps) || q.tps >= p.tps - 5)) dips++;
    }
    const low = pulls.filter((s) => s.rpm >= 1500 && s.rpm <= 3000 && fin(s.load) && s.load > 60);
    ev.push(`Sudden timing drops ≥5° under steady/rising load: ${dips}`);
    if (low.length) ev.push(`Timing at 1,500–3,000 rpm, load > 60 %: median ${f(median(vals(low, 'adv')), 1)}° (≤ 5° is heavily retarded)`);
    if (dips >= 4) score += 2; else if (dips >= 2) score += 1;
    if (low.length >= 5 && median(vals(low, 'adv')) <= 5) score += 1;
  }
  if (cr.length >= 10) { const m = median(vals(cr, 'adv')); ev.push(`Light-cruise timing median ${f(m, 1)}° (healthy ~25–38°)`); if (m < 18) score += 1; }
  ev.push('E20 has higher octane than E10, so fuel-driven knock is less likely; carbon build-up or a hot plug is more so.');
  const next = 'Pull the plugs (gap, colour, tracking on coil boots), use a borescope for carbon on the pistons; a decarbonising treatment or clean injectors if heavy.';
  if (score >= 2) return res(id, title, 'likely', 0.6, ev, next);
  if (score === 1) return res(id, title, 'suspect', 0.4, ev, next);
  return res(id, title, 'ok', 0.6, ev, 'No action.');
}

function checkMisfire(ctx) {
  const id = 'misfire', title = 'Misfire';
  const mis = hasDtc(ctx, /^P030[0-4]$/);
  const wi = warmIdle(ctx).filter((s) => fin(s.rpm));
  const ev = ['OBD Mode 01 has no misfire counter; Mode 06 does (not logged yet).'];
  if (mis.length) return res(id, title, 'likely', 0.85, [...ev, `DTC ${mis.join(', ')}`], 'Swap the coil from the named cylinder to another one and see if the code follows; check plugs.');
  if (wi.length < 30) return insufficient(id, title, 'warm idle rpm, or misfire DTCs', 'Do warm idle; ideally read Mode 06 misfire counters.');
  const d = wi.slice(1).map((s, i) => s.rpm - wi[i].rpm).filter((x, i) => wi[i + 1].t - wi[i].t < 500);
  const jitter = std(d);
  const o = vals(warmIdle(ctx), 'o2a'), leanSpikes = o.length ? o.filter((x) => x < 0.12).length / o.length : 0;
  ev.push(`Idle sample-to-sample rpm jitter σ ${f(jitter, 0)} rpm (smooth idle < 25)`, `Upstream O2 < 0.12 V: ${f(100 * leanSpikes, 0)} % of idle samples`);
  const st = trims(warmIdle(ctx));
  if (jitter > 40 && leanSpikes > 0.3 && st.length && median(st) > E20_TRIM + 6) return res(id, title, 'suspect', 0.45, [...ev, 'Rough idle with lean O2 spikes and positive trims: unburnt oxygen from a misfire makes the ECU add fuel (actually rich)'], 'Check plugs and coils; read Mode 06.');
  if (jitter > 40) return res(id, title, 'suspect', 0.3, ev, 'Check plugs, coils, engine mounts.');
  return res(id, title, 'ok', 0.4, ev, 'No action (low certainty without Mode 06).');
}

function checkDecelCut(ctx) {
  const id = 'decel_cut', title = 'Deceleration fuel cut working';
  const dc = ctx.step('decel_cut');
  const cut = dc.filter((s) => ctx.tpsClosed != null && fin(s.tps) && s.tps <= ctx.tpsClosed && fin(s.rpm) && s.rpm > 1400);
  if (cut.length < 5) return insufficient(id, title, 'decel_cut step with closed throttle above 1,400 rpm', 'Do the decel fuel-cut test.');
  const ev = [];
  const fss = cut.filter((s) => fin(s.fss)), o2 = vals(cut, 'o2a'), fu = vals(cut, 'fuel');
  const cutShare = fss.length ? fss.filter((s) => s.fss & FSS.OL_LOAD).length / fss.length : null;
  if (cutShare != null) ev.push(`fss "open loop (decel)" ${f(100 * cutShare, 0)} % of closed-throttle samples`);
  if (o2.length) ev.push(`Upstream O2 median ${f(median(o2), 2)} V (cut: < 0.2)`);
  if (fu.length) ev.push(`Fuel estimate median ${f(median(fu), 2)} L/h`);
  const ect = vals(cut, 'ect'); if (ect.length) ev.push(`ECT ${f(median(ect), 0)} °C (fuel cut is inhibited when cold)`);
  const noCut = (o2.length && median(o2) > 0.3) || (cutShare != null && cutShare < 0.3);
  const next = 'Fuel cut needs a warm engine and a fully closed throttle. If it never engages warm: check ECT reading and the throttle position at rest (a sticky/dirty throttle that does not close fully keeps fuel on).';
  if (noCut) return res(id, title, 'suspect', 0.55, [...ev, 'Fuel is not being cut on closed-throttle overrun: every coast-down in traffic burns fuel'], next);
  return res(id, title, 'ok', 0.7, ev, 'No action.');
}

function checkClutchSlip(ctx) {
  const id = 'clutch_slip', title = 'Clutch slip (rpm/speed ratio vs gear ratios)';
  let base = ctx.step('clutch_slip'), src = 'clutch_slip';
  const extra = ['pull_wot', 'city_drive', 'cruise_40', 'cruise_60', 'cruise_80'].flatMap((x) => ctx.step(x));
  const use = [...base, ...extra].filter((s) => fin(s.rpm) && fin(s.kmh) && s.kmh >= 15 && s.rpm > 1000).sort((a, b) => a.t - b.t);
  if (use.length < 20) return insufficient(id, title, 'rpm and speed while driving (clutch_slip step)', 'Do the clutch-slip test in 4th and 5th.');
  const nominal = GEARS.map((g) => g.rpmPerKmh);
  const nearest = (r, refs) => { let bi = 0, bd = Infinity; refs.forEach((x, i) => { const d = Math.abs(Math.log(r / x)); if (d < bd) { bd = d; bi = i; } }); return { i: bi, d: bd }; };
  const light = use.filter((s) => fin(s.tps) ? s.tps < (ctx.tpsClosed ?? 0) + 25 : fin(s.load) && s.load < 50);
  // learn a speedo/tyre scale factor from light-load samples near nominal ratios
  const sc = light.map((s) => { const r = s.rpm / s.kmh, n = nearest(r, nominal); return n.d < 0.12 ? r / nominal[n.i] : null; }).filter(fin);
  const scale = sc.length >= 15 ? median(sc) : 1;
  const ref = nominal.map((x, i) => {
    const g = light.map((s) => s.rpm / s.kmh).filter((r) => { const n = nearest(r, nominal.map((y) => y * scale)); return n.i === i && n.d < 0.06; });
    return g.length >= 8 ? median(g) : nominal[i] * scale;
  });
  const ev0 = [`Expected rpm per km/h (Brio 5MT, 175/65 R14): ${nominal.map((x, i) => ['1st', '2nd', '3rd', '4th', '5th'][i] + ' ' + x).join(', ')}`,
    `Learned from light-load driving: ${ref.map((x, i) => `${i + 1}:${f(x, 1)}`).join(' ')} (speed/tyre scale ${f(scale, 3)})`];
  const heavy = use.filter((s) => (fin(s.tps) && s.tps >= 70) || (!fin(s.tps) && fin(s.load) && s.load >= 85)).filter((s) => s.kmh >= 25);
  const slips = { 3: [], 4: [] }; // gear index 3 = 4th, 4 = 5th
  for (const s of heavy) {
    const r = s.rpm / s.kmh;
    // the gear is the lowest one whose locked ratio is at or just below the observed ratio
    // (slip only raises rpm, so a slipping 4th reads between 4th and 3rd, never below 4th)
    let g = -1;
    for (let i = 0; i <= 4; i++) if (ref[i] <= r * 1.03 && r <= ref[i] * 1.25) { g = i; break; }
    if (g === 3 || g === 4) slips[g].push(r / ref[g] - 1);
  }
  // flare: rpm jumps with no matching speed gain at full throttle
  let flares = 0;
  for (let i = 1; i < heavy.length; i++) {
    const p = heavy[i - 1], q = heavy[i];
    if (q.t - p.t <= 600 && q.rpm - p.rpm > 0.08 * p.rpm && q.kmh - p.kmh < 0.01 * p.kmh + 1) flares++;
  }
  const n = slips[3].length + slips[4].length;
  if (n < 8) return insufficient(id, title, `full-throttle samples in 4th/5th (have ${n})`, 'Do the clutch-slip test: floor it in 4th from 40 km/h and in 5th from 50 km/h.');
  const all = [...slips[3], ...slips[4]], m = median(all);
  const ev = [];
  ev.push(`Full-throttle in 4th/5th: rpm above the locked ratio by median ${f(100 * m, 1)} %, p90 ${f(100 * pct(all, 0.9), 1)} % (n=${n}; integer speed PID adds ±1–2 % noise)`);
  ev.push(`rpm flares (+8 % rpm with no speed gain within 0.6 s): ${flares}`);
  ev.push(...ev0);
  if (base.length === 0) ev.push('(no tagged clutch_slip step; used pulls/cruises/city data)');
  const next = 'Confirm in the car: 5th gear at 50 km/h, floor it; if the rev needle rises faster than the speedo or jumps, the clutch slips. Also check free play at the pedal (a self-adjusting/hydraulic clutch with no free play can ride the release bearing).';
  if (m >= 0.05 || flares >= 3) return res(id, title, 'likely', m >= 0.08 ? 0.9 : 0.75, ev, next);
  if (m >= 0.025 || flares >= 1) return res(id, title, 'suspect', 0.45, ev, next);
  return res(id, title, 'ok', 0.75, ev, 'No action: the clutch holds at full throttle.');
}

function kmPerL(arr) {
  let km = 0, L = 0;
  for (let i = 1; i < arr.length; i++) {
    const p = arr[i - 1], q = arr[i], dt = (q.t - p.t) / 3600000;
    if (dt <= 0 || dt > 2 / 3600) continue;
    if (fin(p.kmh)) km += p.kmh * dt; if (fin(p.fuel)) L += p.fuel * dt;
  }
  return { km, L, kmpl: L > 0 ? km / L : null };
}

function checkEconomy(ctx) {
  const id = 'economy', title = 'Fuel use per segment (from the fuel estimate)';
  const ev = []; let score = 0, used = false;
  const wi = vals(warmIdle(ctx), 'fuel');
  if (wi.length >= 10) { used = true; const m = median(wi); ev.push(`Warm idle ${f(m, 2)} L/h (healthy 1.2 L: ~0.5–0.8)`); if (m > 1.0) score += 1; }
  const ac = vals(ctx.step('idle_ac'), 'fuel'); if (ac.length >= 10) { used = true; ev.push(`Idle with A/C ${f(median(ac), 2)} L/h`); }
  const expect = { cruise_40: 18, cruise_60: 17, cruise_80: 15 }; // floors well below healthy ~20-25 km/L
  for (const [sid, floor] of Object.entries(expect)) {
    const r = kmPerL(ctx.step(sid).filter((s) => fin(s.fuel)));
    if (r.kmpl != null && r.km > 0.2) { used = true; ev.push(`${sid}: ${f(r.kmpl, 1)} km/L (healthy ≥ ${floor + 3})`); if (r.kmpl < floor) score += 1; }
  }
  if (!used) return insufficient(id, title, 'fuel (L/h) during idle and cruise steps', 'Log the fuel estimate and do the idle and cruise tests.');
  ev.push('Note: if the fuel figure is computed from MAP×rpm it reflects airflow (and trims if applied); it cannot see a leaking injector. Brim-to-brim fill-ups remain the ground truth.');
  if (score >= 2) return res(id, title, 'suspect', 0.55, [...ev, 'Steady-state consumption itself is high: the fault is in the engine/drivetrain, not only traffic'], 'Work down the likely items above.');
  if (score === 1) return res(id, title, 'suspect', 0.35, ev, 'Repeat the cruise steps on a flat road with no wind.');
  return res(id, title, 'ok', 0.55, [...ev, 'Steady-state economy is healthy: the city figure is driven by how the car is used (see driving pattern)'], 'No action.');
}

function checkDrivingPattern(ctx) {
  const id = 'driving_pattern', title = 'Traffic / idle share (driving pattern)';
  const c = ctx.step('city_drive').filter((s) => fin(s.kmh) && fin(s.rpm) && s.rpm > 400);
  if (durationS(c) < 300) return insufficient(id, title, 'city_drive step of 5+ minutes', 'Log a normal city drive.');
  const ev = []; let idleT = 0, totT = 0, idleL = 0, totL = 0, km = 0;
  for (let i = 1; i < c.length; i++) {
    const p = c[i - 1], dt = (c[i].t - p.t) / 1000; if (dt <= 0 || dt > 2) continue;
    totT += dt; km += p.kmh * dt / 3600; const L = fin(p.fuel) ? p.fuel * dt / 3600 : 0; totL += L;
    if (p.kmh === 0) { idleT += dt; idleL += L; }
  }
  const avg = totT ? km / (totT / 3600) : 0;
  ev.push(`City drive ${f(totT / 60, 0)} min, ${f(km, 1)} km, average ${f(avg, 0)} km/h, stopped ${f(100 * idleT / totT, 0)} % of the time`);
  if (totL > 0) {
    ev.push(`Estimated ${f(km / totL, 1)} km/L overall; idling burned ${f(100 * idleL / totL, 0)} % of the fuel`);
    if (totL - idleL > 0) ev.push(`Without the idling it would have been ${f(km / (totL - idleL), 1)} km/L`);
  }
  const share = totT ? idleT / totT : 0, fshare = totL ? idleL / totL : 0;
  const next = 'Switch off for stops over ~1 minute, keep idle rpm normal (see idle check), use 4th/5th early. A Brio at 15 km/h average speed with 30 %+ idling typically reads 9–11 km/L even when healthy.';
  if (share > 0.35 && (fshare > 0.2 || !totL) && avg < 18) return res(id, title, 'likely', 0.6, [...ev, 'A large share of time and fuel goes to standing still: traffic explains part of the low figure'], next);
  if (share > 0.25 || avg < 15) return res(id, title, 'suspect', 0.4, ev, next);
  return res(id, title, 'ok', 0.6, ev, 'No action.');
}

function checkDtcs(ctx) {
  const id = 'dtc', title = 'Stored trouble codes';
  const mil = vals(ctx.all, 'mil'), cnt = vals(ctx.all, 'dtc');
  if (ctx.dtcs == null && !mil.length && !cnt.length) return insufficient(id, title, 'DTC list and MIL status', 'Read codes (Mode 03).');
  const codes = ctx.dtcs || [];
  const ev = [`MIL ${mil.some((x) => x) ? 'ON' : 'off'}, ECU code count ${cnt.length ? Math.max(...cnt) : 'n/a'}`, codes.length ? `Codes: ${codes.join(', ')}` : 'No stored codes (pending Mode 07 codes are not read yet)'];
  if (codes.length) return res(id, title, 'likely', 0.8, ev, 'Look up each code; the matching checks above already weigh them.');
  if (cnt.length && Math.max(...cnt) > 0) return res(id, title, 'suspect', 0.5, [...ev, 'ECU reports codes but none were read'], 'Read Mode 03.');
  return res(id, title, 'ok', 0.6, ev, 'No action.');
}

const CHECKS = [checkMapSensor, checkThermostat, checkEctSensor, checkOpenLoop, checkFuelTrims, checkVacuumLeak,
  checkPurgeInjector, checkIdleControl, checkO2Upstream, checkRichRunning, checkCat, checkBreathing, checkKnock,
  checkMisfire, checkDecelCut, checkClutchSlip, checkEconomy, checkDrivingPattern, checkDtcs];

const RANK = { likely: 3, suspect: 2, ok: 1, insufficient: 0 };

export function diagnose(session) {
  const ctx = makeCtx(session);
  const out = [];
  for (const fn of CHECKS) {
    try { out.push(fn(ctx)); }
    catch (e) { out.push(res(fn.name.replace(/^check/, '').toLowerCase(), fn.name, 'insufficient', 0, [`Check failed: ${e.message}`], 'Report this as a bug.')); }
  }
  // likely/suspect: most confident first; ok/insufficient after
  return out.sort((a, b) => RANK[b.verdict] - RANK[a.verdict] || b.confidence - a.confidence);
}
