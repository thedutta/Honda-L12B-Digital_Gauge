// ─────────────────────────────────────────────────────────────────────────────
//  sim_main.js — the sim's "main.cpp" + harness (no DOM; node selftest uses it too).
//
//  The parts marked [main.cpp] are a HAND PORT of Dev/src/main.cpp for the
//  FEATURE_DEMO build. Keep them in sync when main.cpp changes. Everything else
//  (manual source, fault injection, scenario jumps, stats) is SIM ONLY.
// ─────────────────────────────────────────────────────────────────────────────
const Sim = (() => {
  let FW = null, Telemetry, insights, revled, inputs, ui, demo, settings, shell;
  let s_led, s_lastLedMs = 0, s_lastUiMs = 0;                 // [main.cpp] statics
  const io = { aDown: false, bDown: false };                  // raw button state from the page
  const h = {
    source: 'demo',                     // 'demo' (Demo.cpp) | 'manual' (sliders)
    faults: new Set(),
    manual: { rpm: 2500, speedKmh: 60, coolantC: 88, iatC: 35, mapKpa: 45, timingAdv: 28, stftPct: 0, ltftPct: 3,
      throttlePct: 22, loadPct: 35, batteryV: 14.1, o2UpV: 0.45, o2DownV: 0.68, fuelSys: 2, dtcCount: 0, mil: false,
      latG: 0, longG: 0, yawDps: 0, cabinC: 28, baroKpa: 96.5, humidityPct: 50, canOk: true },
    lastEvent: '', eventLog: [], stats: { frames: [], pushes: 0, px: 0 }, d: null, errors: [],
    store: {}, commits: 0,              // SIM ONLY: stand-in for NVS "gauge" (survives Sim.setup = power cycle)
    imuRest: false,                     // SIM ONLY: what sensors::atRest() would say (no IMU in the sim)
  };

  // ── [main.cpp] ledTick ──
  function ledTick(now) {
    if (now - s_lastLedMs < LED_FRAME_MS) return;
    s_lastLedMs = now;
    const d = Telemetry.snapshot();
    revled.compute(d, insights.state(), now, s_led);
    revled.show(s_led);
  }

  // ── SIM ONLY: stand-in for lib/Recorder (LittleFS isn't in the sim) — same stats, kept in RAM ──
  const rec = { active: false, run: 0, t0: 0, last: 0, st: null, markers: 0 };
  function recStart(now) {
    rec.active = true; rec.run++; rec.t0 = rec.last = now; rec.markers = 0;
    rec.st = { dur: 0, dist: 0, peakKmh: 0, peakLat: 0, peakAcc: 0, peakBrk: 0, peakHp: 0, best0100: 0, z0: insights.state().zeroTo100s };
  }
  function recUpdate(d, is, now) {
    if (!rec.active) return;
    const dt = (now - rec.last) / 1000; rec.last = now; const st = rec.st;
    st.dur = (now - rec.t0) / 1000; st.dist += d.speedKmh * dt / 3600;
    st.peakKmh = Math.max(st.peakKmh, d.speedKmh); st.peakLat = Math.max(st.peakLat, Math.abs(d.latG));
    st.peakAcc = Math.max(st.peakAcc, d.longG); st.peakBrk = Math.max(st.peakBrk, -d.longG); st.peakHp = Math.max(st.peakHp, is.engineHp);
    if (is.zeroTo100s > 0 && is.zeroTo100s !== st.z0) { st.best0100 = st.best0100 ? Math.min(st.best0100, is.zeroTo100s) : is.zeroTo100s; st.z0 = is.zeroTo100s; }
  }
  function publishStatus() {
    const r = RunView(), st = rec.st;
    r.active = rec.active; r.fsOk = true; r.run = rec.run; r.freeKB = 1280;
    if (st) { r.durationS = st.dur; r.distanceKm = st.dist; r.avgKmh = st.dur > 0 ? st.dist / (st.dur / 3600) : 0; r.peakKmh = st.peakKmh;
              r.peakLatG = st.peakLat; r.peakAccelG = st.peakAcc; r.peakBrakeG = st.peakBrk; r.peakHp = st.peakHp; r.best0100 = st.best0100; }
    r.markers = rec.markers;
    ui.setRun(r);
    Telemetry.setRecording(rec.active, rec.run, 0);
    const s = SysStatus(); s.fsOk = true; s.runs = rec.run; s.freeKB = 1280; s.canBitrate = 500000; s.canReqId = 0x7DF; s.imuId = 0x68; s.baroId = 0x58; s.fwdLearned = true;
    ui.setStatus(s);
  }

  // ── SIM ONLY: lib/SettStore stand-in (in-memory NVS, same commit rule via settings.commitDue) ──
  function storeLoad() {
    for (let id = 0; id < S_COUNT; id++) { const k = settings.key(id); if (k in h.store) settings.load(id, h.store[k]); }
  }
  function storeService(now) {
    if (!settings.commitDue(now)) return;
    const m = settings.dirtyMask();
    for (let id = 0; id < S_COUNT; id++) if (m & (1 << id)) h.store[settings.key(id)] = settings.value(id);
    h.commits++;
    settings.committed(now);
  }

  // ── [main.cpp] handleInput: lib/Shell decides, main only does the hardware effects ──
  function toggleRecording(now) {
    if (rec.active) { rec.active = false; ui.toast('RUN SAVED', now); } else { recStart(now); ui.toast('RECORDING', now); }
  }
  function handleInput(ev, now) {
    if (ev !== EV_NONE) { h.lastEvent = Object.keys(__enum_InputEvent).find((k) => __enum_InputEvent[k] === ev); h.eventLog.unshift(`${(now / 1000).toFixed(1)}s ${h.lastEvent}`); h.eventLog.length = Math.min(h.eventLog.length, 6); }
    if (ev === EV_NONE) return;
    switch (shell.handle(ev, now)) {
      case FX_REC_TOGGLE: toggleRecording(now); break;
      case FX_REC_MARK: if (rec.active) { rec.markers++; ui.toast('MARK ' + rec.markers, now); } break;
      case FX_LEVEL_IMU: ui.toast('DEMO · NO IMU', now); break;
      case FX_CLEAR_DTC: ui.toast('DEMO · NO ECU', now); break;
      case FX_STORE_CLEAR: h.store = {}; break;
      case FX_RUNS_LIST: {                // SIM ONLY: three made-up runs (no flash in the browser)
        ui.runListClear(); [[12, 168000], [11, 41000], [10, 6200]].forEach(([r, b]) => ui.runListAdd(r, b)); break; }
      case FX_RUN_OPEN: {                 // SIM ONLY: a synthetic run — launch, corners, brake
        const run = shell.viewRun(), N = ui.traceMax(); ui.traceBegin(run);
        let pk = { kmh: 0, rpm: 0, lat: 0, acc: 0, brk: 0 };
        for (let i = 0; i < N; i++) {
          const t = i / N, kmh = 30 + 70 * Math.sin(Math.PI * t) ** 2 + 8 * Math.sin(t * 40);
          const rpm = 1500 + 4500 * Math.abs(Math.sin(t * 22)), lat = 0.5 * Math.sin(t * 31) * Math.sin(Math.PI * t), lon = 0.35 * Math.cos(t * 17);
          ui.tracePoint(i, kmh, rpm, lat, lon);
          const tps = Math.min(100, 15 + 70 * Math.abs(Math.sin(t * 22))), hp = Math.min(86, rpm / 6500 * 80 * tps / 100);
          ui.tracePoint2(i, tps, hp, 70 + 20 * Math.min(1, t * 4), 6 * Math.sin(t * 9), Math.max(4, Math.min(30, 22 - tps / 5)));
          pk = { kmh: Math.max(pk.kmh, kmh), rpm: Math.max(pk.rpm, rpm), lat: Math.max(pk.lat, Math.abs(lat)), acc: Math.max(pk.acc, lon), brk: Math.max(pk.brk, -lon) };
        }
        ui.traceHas(true, true);
        ui.traceEnd(N, run === 10 ? 22 : 640, 6.4, pk.kmh, pk.rpm, pk.lat, pk.acc, pk.brk, 71, 2); break; }
      default: break;
    }
  }

  // ── [main.cpp] setup() — a fresh __firmware() instance = power-on (all statics reset) ──
  function setup() {
    __simNow = 1500;                    // setup() waits up to 1.5 s for USB-CDC before this point
    FW = __firmware();
    ({ Telemetry, insights, revled, inputs, ui, demo, settings, shell } = FW);
    s_led = __arrN([WS2812_COUNT, 3], 0); s_lastLedMs = 0; s_lastUiMs = 0;
    __simBacklight = 0;
    tft.fillScreen(TFT_BLACK);
    Telemetry.begin();
    storeLoad();                        // settstore::begin(): before anything lights
    const now = millis();
    insights.begin(now);
    inputs.begin();
    ui.begin();
    revled.begin(now);
    ui.startSplash(now);
    if (FEATURE_DEMO) demo.begin(now);
    rec.active = false; rec.run = 0; rec.st = null; rec.markers = 0;
  }

  // ── [main.cpp] loop() — inputs.poll() swapped for pollRaw(page buttons) ──
  function loop() {
    const now = millis();
    if (h.source === 'demo') demo.update(now); else if (h.source === 'tour') tourUpdate(now); else writeManual(now);   // [main.cpp] demo::update / SIM
    if (h.source === 'tour') tourButtons(now);                           // SIM ONLY: the tour presses A / B itself
    applyFaults();                                                       // SIM ONLY
    const d = Telemetry.snapshot();
    insights.update(d, now);
    recUpdate(d, insights.state(), now);
    shell.setImuRest(h.imuRest);                                         // [main.cpp] sensors::atRest()
    const ev = inputs.pollRaw(io.aDown, io.bDown, now);
    handleInput(ev, now);
    if (ev !== EV_NONE) { insights.update(Telemetry.snapshot(), now); s_lastUiMs = now - UI_FRAME_MS; }   // instant redraw
    publishStatus();
    ledTick(now);
    if (now - s_lastUiMs >= UI_FRAME_MS) {
      s_lastUiMs = now;
      ui.render(Telemetry.snapshot(), insights.state(), now);
      ledTick(millis());
      const st = tft.__frameStats(); const pushes = tft.__pushes || 0; tft.__pushes = 0;
      h.stats.frames.push({ px: st.pixels, pushes }); if (h.stats.frames.length > 30) h.stats.frames.shift();
    }
    storeService(now);                                                   // [main.cpp] settstore::service
    h.d = d;
  }

  // advance the sim clock by ms, running loop() every `step` ms (firmware: delay(1) + loop work)
  function run(ms, step = 2) {
    let end = __simNow + ms;
    while (__simNow < end) {
      __simNow += step;
      try { loop(); } catch (e) { h.errors.push(e); throw e; }
      if (tour.restart) { const left = end - __simNow; startTour(); end = __simNow + left; }   // tour loops: power-cycle
    }
  }

  // ── SIM ONLY: manual source — writes Telemetry like the real producers ──
  function writeManual(now, src) {
    const m = src || h.manual, d = TelemetryData();
    for (const k of Object.keys(d)) if (k in m) d[k] = m[k];
    Telemetry.writeEngine(d);
    Telemetry.writeImu(m.latG, m.longG, m.yawDps);
    Telemetry.writeEnv(m.cabinC, m.baroKpa, m.humidityPct);
    Telemetry.setSensorStatus(true, true, true);
    Telemetry.setCanStatus(m.canOk, m.canOk ? now : 0);
    if (m.gradePct !== undefined) Telemetry.writePitch(Math.sin(Math.atan(m.gradePct / 100)), true);
  }

  // ── SIM ONLY: feature tour — a ~100 s scripted drive that shows every feature, presses the
  // buttons itself (pages, record, marks, SETTINGS, the cooked dialog), injects notes, then
  // power-cycles and loops. Times in s from power-on.
  const TOUR_S = 100;
  const tour = { t0: 0, restart: false, faults: new Set(), m: null };
  const TOUR_PRESS = [            // [t s, buttons, ms held]: tap 120, hold 900 (> BTN_LONG_MS), both 1000 (> BTN_BOTH_MS)
    [41.8, 'B', 120], [42.5, 'B', 120], [43.2, 'B', 120], [44.0, 'B', 900],        // how cooked? pick 8, save
    [60.0, 'A', 120], [62.5, 'A', 120], [65.0, 'A', 120],                          // MORE, ENGINE, RECORD
    [66.5, 'B', 120], [68.5, 'B', 120], [70.5, 'B', 900], [72.5, 'A', 900],         // record, mark, stop, home
    [80.0, 'B', 120],                                                               // ack the note
    [82.0, 'AB', 1000], [84.0, 'A', 120], [85.0, 'A', 120], [86.5, 'AB', 1000],     // SETTINGS: browse, close
  ];
  const TOUR_PHASES = [
    [5, 'power on: dutta splash + LED sweep'], [8, 'cold idle: LED 8 blue'], [11, 'cold free-rev: early shift flash'],
    [15, 'warming up'], [26.5, 'full-throttle launch: 1st, 2nd, 3rd, shift flashes'], [29.5, 'hard brake past the limit'],
    [40.4, 'chicanes: G dial + limit rings'], [41, 'pothole spike: how cooked?'], [45.5, 'rate it, save it'],
    [53, 'grade climb'], [59, 'descent, fuel cut'], [66, 'A: MORE, ENGINE, RECORD pages'], [72.5, 'B: record, mark, stop'],
    [76, 'A hold: home'], [82, 'notes: VOLTAGE LOW + coolant, B acks'], [88, 'A+B: SETTINGS'], [92, 'DTC note, slowing down'],
    [95, 'idle'], [98, 'engine off, ignition on'], [100, 'ignition off: ECU lost'],
  ];
  function tourT() { return (millis() - tour.t0) / 1000; }
  function tourPhase(t) { for (const [e, l] of TOUR_PHASES) if (t < e) return l; return 'restarting'; }
  function startTour() {
    h.source = 'tour'; tour.restart = false; tour.faults.clear();
    setup(); tour.t0 = millis() - 1500;   // t counts from power-on
  }
  function tourButtons(now) {
    const t = (now - tour.t0) / 1000;
    let a = false, b = false;
    for (const [at, k, ms] of TOUR_PRESS) if (t >= at && t < at + ms / 1000) { if (k.includes('A')) a = true; if (k.includes('B')) b = true; }
    io.aDown = a; io.bDown = b;
  }
  function tourUpdate(now) {
    const t = (now - tour.t0) / 1000;
    if (t >= TOUR_S) { tour.restart = true; return; }
    const R = vehicle.kGearRpmPerKmh, u = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
    let v = 0, g = 0, rpm = 800, thr = 11, lon = 0, lat = 0, grade = 0, can = true;
    const ect = t < 11 ? 45 : 45 + 43 * u(11, 15);
    if (t < 8) { /* splash, then idle */ }
    else if (t < 11) { const k = Math.sin(Math.PI * u(8, 11)); rpm = 800 + 3600 * k; thr = 11 + 45 * k; }
    else if (t < 15) { /* idle, warming */ }
    else if (t < 18.5) { g = 1; v = 44 * Math.pow(u(15, 18.5), 0.85); lon = 0.38; thr = 100; }
    else if (t < 18.8) { v = 44; lon = 0; thr = 11; rpm = 4200; }
    else if (t < 23.8) { g = 2; v = 44 + 40 * u(18.8, 23.8); lon = 0.26; thr = 100; }
    else if (t < 24.1) { v = 84; thr = 11; rpm = 4400; }
    else if (t < 26.5) { g = 3; v = 84 + 18 * u(24.1, 26.5); lon = 0.18; thr = 100; }
    else if (t < 29.5) { g = 3; v = 102 - 50 * u(26.5, 29.5); lon = -0.62; }
    else if (t < 40.4) { g = 3; v = 55 + 5 * Math.sin(t); lat = 0.58 * Math.sin(2 * Math.PI * (t - 29.5) / 2.6); thr = 45; }
    else if (t < 40.7) { g = 3; v = 52; lat = 2.2; thr = 30; }
    else if (t < 45.5) { g = 3; v = 50; thr = 25; }
    else if (t < 53) { g = 4; v = 55; grade = 12 * u(45.5, 47.5); thr = 75; }
    else if (t < 59) { g = 4; v = 58; grade = -10 * u(53, 54.5); }
    else if (t < 63) { g = 4; v = 58 + 30 * u(59, 63); thr = 60; lon = 0.12; }
    else if (t < 88) { g = 5; v = 88 + 2 * Math.sin(t / 3); thr = 18; }
    else if (t < 92) { v = 88 * (1 - u(88, 92)); g = v > 50 ? 5 : v > 22 ? 3 : 0; lon = -0.3; }
    else if (t < 95) { /* idle */ }
    else if (t < 98) { rpm = 0; }
    else { rpm = 0; can = false; }
    if (g) rpm = Math.max(g === 1 ? 2600 : 1100, v * R[g - 1]);
    const yaw = v > 5 ? lat * 9.81 / (v / 3.6) * 57.3 : 0;
    const map = rpm === 0 ? 100 : (thr <= 11 && rpm > 1400 && v > 10 ? 22 : 25 + 0.73 * thr);
    tour.m = Object.assign({}, h.manual, { rpm, speedKmh: v, throttlePct: thr, loadPct: Math.min(100, 15 + thr * 0.85), mapKpa: map,
      coolantC: ect, latG: lat, longG: lon, yawDps: yaw, gradePct: grade, canOk: can, dtcCount: 0, mil: false, batteryV: rpm ? 14.1 : 12.5 });
    tour.faults.clear();
    if (t >= 73 && t < 82) { tour.faults.add('volt122'); tour.faults.add('ect108'); }
    if (t >= 88 && t < 94) tour.faults.add('dtc2');
    writeManual(now, tour.m);
  }

  // ── SIM ONLY: fault injection (patched into the Telemetry store after the producer) ──
  const FAULTS = {
    ect108: { label: 'Coolant 108 C', patch: (d) => { d.coolantC = 108; } },
    ect112: { label: 'Coolant 112 C (critical)', patch: (d) => { d.coolantC = 112; } },
    knock: { label: 'Timing retard', patch: (d) => { d.timingAdv = 2; d.loadPct = Math.max(d.loadPct, 65); }, note: 'rule needs warm + 1.5–3k rpm' },
    ltft15: { label: 'LTFT +15', patch: (d) => { d.ltftPct = 15; }, note: '20 s hold, closed loop' },
    volt122: { label: 'Low volts 12.2', patch: (d) => { d.batteryV = 12.2; }, note: '5 s hold, run >10 s' },
    dtc2: { label: 'DTC x2', patch: (d) => { d.dtcCount = 2; } },
    hum90: { label: 'Humidity 90 %', patch: (d) => { d.humidityPct = 90; }, note: '10 s hold' },
  };
  function applyFaults() {
    const all = h.source === 'tour' ? new Set([...h.faults, ...tour.faults]) : h.faults;
    if (!all.size) return;
    const d = Telemetry.snapshot();
    for (const f of all) FAULTS[f].patch(d);
    Telemetry.writeEngine(d);
    Telemetry.writeEnv(d.cabinC, d.baroKpa, d.humidityPct);
  }

  // ── SIM ONLY: jump the demo clock (Demo.cpp segments: t in s within its 120 s loop) ──
  const DEMO_LOOP_S = 106;              // = kLoopS in Demo.cpp
  const SCENARIOS = {                   // start times match Demo.cpp's phase table
    idle: { t: 0, v: 0, label: 'Idle (0 s)' },
    launch: { t: 8, v: 0, label: 'Full-throttle launch (8 s)' },
    chicanes: { t: 30, v: 60, label: 'Chicanes (30 s)' },
    climb: { t: 58, v: 50, label: 'Grade climb (58 s)' },
    descent: { t: 74, v: 55, label: 'Descent (74 s)' },
    estop: { t: 93, v: 88, label: 'Emergency stop (93 s)' },
    cruise: { t: 52, v: 55, label: 'Straight (52 s)' },
  };
  function jump(name) {
    const sc = SCENARIOS[name], now = millis(), V = demo.__vars;
    h.source = 'demo';
    V.s_t0 = now - (sc.t + 24) * 1000; /* +kIntroS, Demo.cpp */ V.s_lastMs = now; V.s_speed = sc.v; V.s_lastT = sc.t; V.s_shiftUntil = 0;
    insights.__vars.s_prevSpeed = sc.v;   // no fake d(speed)/dt spike from the teleport
    if (V.s_ect < 85) V.s_ect = 88;    // jumping also warms the engine, else WARMING UP hogs the info bar
  }
  function demoT() { const V = demo.__vars; const el = (millis() - V.s_t0) / 1000 - 24; return el < 0 ? 0 : el % DEMO_LOOP_S; }
  function demoPhase(t) {             // labels for Demo.cpp's segments
    return t < 8 ? 'idle' : t < 26 ? 'full-throttle launch' : t < 30 ? 'braking' : t < 50 ? 'chicanes' : t < 56 ? 'straight'
      : t < 72 ? 'grade climb' : t < 88 ? 'descent' : t < 94 ? 'run-up' : t < 98 ? 'EMERGENCY STOP' : 'stopped';
  }

  return {
    io, h, FAULTS, SCENARIOS, setup, run, jump, demoT, demoPhase, startTour, tourT, tourPhase, TOUR_S,
    get FW() { return FW; }, get led() { return s_led; }, storeService,
  };
})();
if (typeof module !== 'undefined') module.exports = { Sim };
