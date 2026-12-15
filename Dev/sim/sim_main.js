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

  // ── [main.cpp] handleInput ──
  function handleInput(ev, now) {
    if (ev !== EV_NONE) { h.lastEvent = Object.keys(__enum_InputEvent).find((k) => __enum_InputEvent[k] === ev); h.eventLog.unshift(`${(now / 1000).toFixed(1)}s ${h.lastEvent}`); h.eventLog.length = Math.min(h.eventLog.length, 6); }
    if (ev === EV_NONE) return;
    if (ui.inSplash(now)) { ui.skipSplash(now); return; }   // any button: straight to the gauge
    switch (ev) {
      case EV_A_SHORT: ui.nextPreset(now); break;
      case EV_A_LONG: ui.toggleSmart(now); break;
      case EV_B_SHORT:
        if (ui.preset() === PRESET_RECORD) {
          const d = Telemetry.snapshot();
          Telemetry.setRecording(!d.recording, d.recording ? d.runNumber : d.runNumber + 1, 0);
        } else {
          insights.ackTop();
        }
        break;
      case EV_B_LONG: ui.setScreenOn(!ui.screenOn()); break;
      case EV_BOTH: ui.toast('MENU  COMING SOON', now); break;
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
  }

  // ── [main.cpp] loop() — inputs.poll() swapped for pollRaw(page buttons) ──
  function loop() {
    const now = millis();
    if (h.source === 'demo') demo.update(now); else writeManual(now);   // [main.cpp] demo::update / SIM: sliders
    applyFaults();                                                       // SIM ONLY
    const d = Telemetry.snapshot();
    insights.update(d, now);
    const ev = inputs.pollRaw(io.aDown, io.bDown, now);
    handleInput(ev, now);
    if (ev !== EV_NONE) { insights.update(Telemetry.snapshot(), now); s_lastUiMs = now - UI_FRAME_MS; }   // instant redraw
    ledTick(now);
    if (now - s_lastUiMs >= UI_FRAME_MS) {
      s_lastUiMs = now;
      ui.render(d, insights.state(), now);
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
  const SCENARIOS = {
    idle: { t: 0, v: 0, label: 'Idle (0 s)' },
    pulls: { t: 8, v: 0, label: 'Gear pulls (8 s)' },
    twisties: { t: 30, v: 55, label: 'Twisties (30 s)' },
    hill: { t: 55, v: 45, label: 'Hill climb (55 s)' },
    cruise: { t: 75, v: 80, label: 'Cruise 80 (75 s)' },
  };
  function jump(name) {
    const sc = SCENARIOS[name], now = millis(), V = demo.__vars;
    h.source = 'demo';
    V.s_t0 = now - sc.t * 1000; V.s_lastMs = now; V.s_speed = sc.v;
    insights.__vars.s_prevSpeed = sc.v;   // no fake d(speed)/dt spike from the teleport
    if (V.s_ect < 85) V.s_ect = 88;    // jumping also warms the engine, else WARMING UP hogs the info bar
  }
  function demoT() { const V = demo.__vars; return ((millis() - V.s_t0) / 1000) % 120; }
  function demoPhase(t) {             // labels for Demo.cpp's segments
    return t < 8 ? 'idle' : t < 30 ? 'gear pulls' : t < 55 ? 'twisties' : t < 75 ? 'hill climb' : t < 100 ? 'cruise' : t < 108 ? 'brake' : 'idle';
  }

  return {
    io, h, FAULTS, SCENARIOS, setup, run, jump, demoT, demoPhase,
    get FW() { return FW; }, get led() { return s_led; },
  };
})();
if (typeof module !== 'undefined') module.exports = { Sim };
