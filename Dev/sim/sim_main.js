// ─────────────────────────────────────────────────────────────────────────────
//  sim_main.js — the sim's "main.cpp" + harness (no DOM; node selftest uses it too).
//
//  The parts marked [main.cpp] are a HAND PORT of Dev/src/main.cpp for the
//  FEATURE_DEMO build. Keep them in sync when main.cpp changes. Everything else
//  (manual source, fault injection, scenario jumps, stats) is SIM ONLY.
// ─────────────────────────────────────────────────────────────────────────────
const Sim = (() => {
  let FW = null, Telemetry, insights, revled, inputs, ui, demo;
  let s_led, s_lastLedMs = 0, s_lastUiMs = 0;                 // [main.cpp] statics
  const io = { aDown: false, bDown: false };                  // raw button state from the page
  const h = {
    source: 'demo',                     // 'demo' (Demo.cpp) | 'manual' (sliders)
    faults: new Set(),
    manual: { rpm: 2500, speedKmh: 60, coolantC: 88, iatC: 35, mapKpa: 45, timingAdv: 28, stftPct: 0, ltftPct: 3,
      throttlePct: 22, loadPct: 35, batteryV: 14.1, o2UpV: 0.45, o2DownV: 0.68, fuelSys: 2, dtcCount: 0, mil: false,
      latG: 0, longG: 0, yawDps: 0, cabinC: 28, baroKpa: 96.5, humidityPct: 50, canOk: true },
    lastEvent: '', eventLog: [], stats: { frames: [], pushes: 0, px: 0 }, d: null, errors: [],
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
  const rec = { active: false, run: 0, t0: 0, last: 0, st: null };
  function recStart(now) {
    rec.active = true; rec.run++; rec.t0 = rec.last = now;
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
    ui.setRun(r);
    Telemetry.setRecording(rec.active, rec.run, 0);
    const s = SysStatus(); s.fsOk = true; s.runs = rec.run; s.freeKB = 1280; s.canBitrate = 500000; s.canReqId = 0x7DF; s.imuId = 0x68; s.baroId = 0x58; s.fwdLearned = true;
    ui.setStatus(s);
  }

  // ── [main.cpp] handleInput / menuAction ──
  function menuAction(act, now) {
    if (act === MENU_LEVEL) ui.toast('DEMO · NO IMU', now);
    else if (act === MENU_TRIP) { insights.resetTrip(); ui.toast('TRIP RESET', now); }
  }
  function handleInput(ev, now) {
    if (ev !== EV_NONE) { h.lastEvent = Object.keys(__enum_InputEvent).find((k) => __enum_InputEvent[k] === ev); h.eventLog.unshift(`${(now / 1000).toFixed(1)}s ${h.lastEvent}`); h.eventLog.length = Math.min(h.eventLog.length, 6); }
    if (ev === EV_NONE) return;
    if (ui.inSplash(now)) { ui.skipSplash(now); return; }   // any button: straight to the gauge
    if (!ui.screenOn()) { ui.setScreenOn(true); return; }   // dark: any press only wakes
    if (ui.menuOpen()) {
      switch (ev) {
        case EV_A_SHORT: ui.menuNext(now); break;
        case EV_B_SHORT: menuAction(ui.menuSelect(now), now); break;
        case EV_A_LONG: case EV_BOTH: ui.menuToggle(now); break;
        default: break;
      }
      return;
    }
    switch (ev) {
      case EV_A_SHORT: ui.nextPreset(now); break;
      case EV_A_LONG: ui.toggleSmart(now); break;
      case EV_B_SHORT:
        if (ui.preset() === PRESET_RECORD) { if (rec.active) { rec.active = false; ui.toast('RUN SAVED', now); } else { recStart(now); ui.toast('RECORDING', now); } }
        else insights.ackTop();
        break;
      case EV_B_LONG: ui.setScreenOn(false); break;
      case EV_BOTH: ui.menuToggle(now); break;
      default: break;
    }
  }

  // ── [main.cpp] setup() — a fresh __firmware() instance = power-on (all statics reset) ──
  function setup() {
    __simNow = 1500;                    // setup() waits up to 1.5 s for USB-CDC before this point
    FW = __firmware();
    ({ Telemetry, insights, revled, inputs, ui, demo } = FW);
    s_led = __arrN([WS2812_COUNT, 3], 0); s_lastLedMs = 0; s_lastUiMs = 0;
    __simBacklight = 255;
    tft.fillScreen(TFT_BLACK);
    Telemetry.begin();
    const now = millis();
    insights.begin(now);
    inputs.begin();
    revled.begin(now);
    ui.begin();
    ui.startSplash(now);
    if (FEATURE_DEMO) demo.begin(now);
    rec.active = false; rec.run = 0; rec.st = null;
  }

  // ── [main.cpp] loop() — inputs.poll() swapped for pollRaw(page buttons) ──
  function loop() {
    const now = millis();
    if (h.source === 'demo') demo.update(now); else writeManual(now);   // [main.cpp] demo::update / SIM: sliders
    applyFaults();                                                       // SIM ONLY
    const d = Telemetry.snapshot();
    insights.update(d, now);
    recUpdate(d, insights.state(), now);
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
    h.d = d;
  }

  // advance the sim clock by ms, running loop() every `step` ms (firmware: delay(1) + loop work)
  function run(ms, step = 2) {
    const end = __simNow + ms;
    while (__simNow < end) {
      __simNow += step;
      try { loop(); } catch (e) { h.errors.push(e); throw e; }
    }
  }

  // ── SIM ONLY: manual source — writes Telemetry like the real producers ──
  function writeManual(now) {
    const m = h.manual, d = TelemetryData();
    for (const k of Object.keys(d)) if (k in m) d[k] = m[k];
    Telemetry.writeEngine(d);
    Telemetry.writeImu(m.latG, m.longG, m.yawDps);
    Telemetry.writeEnv(m.cabinC, m.baroKpa, m.humidityPct);
    Telemetry.setSensorStatus(true, true, true);
    Telemetry.setCanStatus(m.canOk, m.canOk ? now : 0);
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
    if (!h.faults.size) return;
    const d = Telemetry.snapshot();
    for (const f of h.faults) FAULTS[f].patch(d);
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
    io, h, FAULTS, SCENARIOS, setup, run, jump, demoT, demoPhase,
    get FW() { return FW; }, get led() { return s_led; },
  };
})();
if (typeof module !== 'undefined') module.exports = { Sim };
