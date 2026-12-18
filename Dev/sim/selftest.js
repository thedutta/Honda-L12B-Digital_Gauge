// selftest.js — run the transpiled firmware + sim_main.js in node against a stub canvas.
// Exercises: full 106 s demo loop, every preset (A short), smart toggle (A long), ack (B short),
// screen off/on (B long), chord, every scenario jump, every fault. Exit 1 on any JS error.
const fs = require('fs'), path = require('path'), vm = require('vm');
const dist = path.join(__dirname, 'dist');
const calls = {};
function stubCtx() {
  return new Proxy({}, {
    get(t, k) {
      if (k === 'measureText') return (s) => ({ width: String(s).length * 7 });
      if (k in t) return t[k];
      return (...a) => { calls[k] = (calls[k] || 0) + 1; };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
const sandbox = { console, performance, structuredClone, __nodeCtx: stubCtx(), OffscreenCanvas: class { getContext() { return stubCtx(); } } };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
const code = fs.readFileSync(path.join(dist, 'firmware.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'sim_main.js'), 'utf8') + `
;(function () {
  const log = [], errs = [];
  const name = (en, v) => Object.keys(en).find((k) => en[k] === v) || String(v);
  const I = () => Sim.FW.insights.state();
  const active = () => I().msgs.map((m, i) => m.active ? name(__enum_MsgId, i) + (m.acked ? '(acked)' : '') : null).filter(Boolean);
  const step = (ms) => { try { Sim.run(ms); } catch (e) { errs.push((e.stack || String(e)).split('\\n').slice(0, 3).join(' | ')); } };
  const press = (btn, ms) => { Sim.io[btn] = true; step(ms); Sim.io[btn] = false; step(80); };
  const nanCheck = (tag) => { for (const [k, v] of Object.entries(I())) if (typeof v === 'number' && !isFinite(v)) errs.push(tag + ': insights.' + k + ' = ' + v); };

  // 1) power-on + one full demo loop
  Sim.setup();
  const modes = new Set(), gears = new Set(), focus = new Set(), msgs = new Set();
  let maxPush = 0, frames = 0;
  for (let t = 0; t < 125000 && errs.length < 5; t += 100) {
    step(100);
    modes.add(name(__enum_LedMode, Sim.FW.revled.mode())); gears.add(I().gear); focus.add(name(__enum_Focus, I().focus));
    active().forEach((m) => msgs.add(m));
    for (const f of Sim.h.stats.frames) maxPush = Math.max(maxPush, f.pushes);
    nanCheck('demo');
  }
  log.push('demo loop: LED modes ' + [...modes].join(',') + ' | gears ' + [...gears].sort().join(',') + ' | focus ' + [...focus].join(',') + ' | msgs ' + [...msgs].join(','));
  log.push('max strips pushed in one UI frame: ' + maxPush);

  // 2) presets: A short x4 cycles DYNAMIC>ENGINE>RECORD>RETUNE>DYNAMIC
  const seen = [];
  for (let k = 0; k < 5; k++) { press('aDown', 120); step(2500); seen.push(name(__enum_Preset, Sim.FW.ui.preset())); }
  log.push('A short x5 -> ' + seen.join(' > '));
  if (seen.join() !== 'PRESET_MORE,PRESET_ENGINE,PRESET_RECORD,PRESET_RETUNE,PRESET_DYNAMIC') fail('preset cycle wrong: ' + seen.join());
  // RECORD: B short toggles recording
  press('aDown', 120); press('aDown', 120); press('aDown', 120); step(500);
  const pr = name(__enum_Preset, Sim.FW.ui.preset());
  press('bDown', 120); step(3000); const rec1 = Sim.FW.Telemetry.snapshot().recording;
  press('bDown', 120); step(300); const rec2 = Sim.FW.Telemetry.snapshot().recording;
  log.push('on ' + pr + ': B short -> recording ' + rec1 + ', again -> ' + rec2 + ' (run ' + Sim.FW.Telemetry.snapshot().runNumber + ')');
  press('aDown', 120); press('aDown', 120); step(1000);
  // A long, B long x2, chord
  const sm0 = Sim.FW.ui.smart(); press('aDown', 900); const sm1 = Sim.FW.ui.smart(); press('aDown', 900);
  press('bDown', 900); const scr = Sim.FW.ui.screenOn(); step(500); press('bDown', 900);
  Sim.io.aDown = Sim.io.bDown = true; step(1000); Sim.io.aDown = Sim.io.bDown = false; step(100);
  log.push('A long: smart ' + sm0 + '->' + sm1 + ' | B long: screenOn->' + scr + ' then ' + Sim.FW.ui.screenOn() + ' | events ' + Sim.h.eventLog.slice().reverse().join(', '));

  // 3) scenarios
  for (const sc of Object.keys(Sim.SCENARIOS)) {
    Sim.jump(sc); const f = new Set(); let maxG = 0;
    for (let t = 0; t < 20000; t += 100) { step(100); f.add(name(__enum_Focus, I().focus)); maxG = Math.max(maxG, Math.abs(I().gradePct)); }
    nanCheck(sc);
    log.push('scenario ' + sc + ': focus seen ' + [...f].join(',') + ' | gear ' + I().gear + ' | max |grade| ' + maxG.toFixed(1) + '% | LED ' + name(__enum_LedMode, Sim.FW.revled.mode()));
  }

  // 4) faults: fresh power-on, warm cruise, inject, wait
  const expect = { ect108: 'MSG_ECT_HIGH', ect112: 'MSG_ECT_CRIT', knock: 'MSG_KNOCK', ltft15: 'MSG_TRIM', volt122: 'MSG_VOLT_LOW', dtc2: 'MSG_DTC', hum90: 'MSG_FOG' };
  for (const f of Object.keys(Sim.FAULTS)) {
    Sim.setup(); step(40000); Sim.jump(f === 'knock' ? 'climb' : 'cruise'); step(3000);
    Sim.h.faults = new Set([f]);
    let firedAt = -1, ledAlert = false, heroTemps = false;
    for (let t = 0; t < 40000; t += 100) {
      step(100);
      if (firedAt < 0 && active().some((m) => m.startsWith(expect[f]))) firedAt = t;
      if (Sim.FW.revled.mode() === LED_ALERT) ledAlert = true;
      if (I().focus === FOCUS_TEMPS) heroTemps = true;
    }
    const top = I().topMsg < MSG_COUNT ? I().msgs[I().topMsg].text : 'none';
    Sim.FW.insights.ackTop(); step(200);
    const afterAck = I().topMsg < MSG_COUNT ? I().msgs[I().topMsg].text : 'none';
    Sim.h.faults = new Set();
    log.push('fault ' + f + ': ' + (firedAt >= 0 ? expect[f] + ' after ' + (firedAt / 1000).toFixed(1) + 's' : 'NOT FIRED (' + expect[f] + ')') +
      ' | top "' + top + '" | after B-ack "' + afterAck + '"' + (ledAlert ? ' | LED ALERT' : '') + (heroTemps ? ' | TEMPS hero' : ''));
    nanCheck(f);
  }

  // 5) reliability: each check pushes an error if the state machine misbehaves
  const U = () => Sim.FW.ui.__vars;
  const fail = (m) => errs.push('RELIABILITY: ' + m);
  // 5a) a button during the splash skips it and does not change the preset
  Sim.setup(); step(800); press('aDown', 120);
  if (U().s_splash) fail('splash not skipped by a button');
  if (Sim.FW.ui.preset() !== PRESET_DYNAMIC) fail('button during splash changed the preset');
  log.push('reliability: button during splash -> skipped, preset ' + name(__enum_Preset, Sim.FW.ui.preset()));
  // 5b) CAN dropout mid-drive: gear blanks at once, run continues, no cold-blue replay
  Sim.setup(); step(45000); Sim.jump('cruise'); step(4000);
  const runBefore = I().runSeconds;
  Sim.h.source = 'manual'; Object.assign(Sim.h.manual, { rpm: 2400, speedKmh: 80, coolantC: 88, canOk: false });
  step(300);
  const gearDuring = I().gear, live = I().live;
  step(1700);
  const lostShown = active().some((m) => m.startsWith('MSG_ECU_LOST'));
  Sim.h.manual.canOk = true; step(1000);
  const runAfter = I().runSeconds, ledAfter = name(__enum_LedMode, Sim.FW.revled.mode());
  if (gearDuring !== 0) fail('gear still shown with stale data');
  if (live) fail('insights.live true while CAN down');
  if (!lostShown) fail('ECU DATA LOST not raised after 2 s dropout');
  if (runAfter < runBefore) fail('run timer restarted after a 2 s dropout (' + runBefore.toFixed(0) + ' -> ' + runAfter.toFixed(0) + ')');
  if (ledAfter === 'LED_NOPUSH') fail('cold-blue LED replayed after a dropout');
  log.push('reliability: 2 s CAN dropout -> gear ' + gearDuring + ', ECU_LOST ' + lostShown + ', run ' + runBefore.toFixed(0) + 's -> ' + runAfter.toFixed(0) + 's, LED ' + ledAfter);
  Sim.h.source = 'demo';
  // 5c) layout never thrashes: non-urgent rebuilds keep >= dwell apart over a long mixed drive
  Sim.setup(); step(45000);
  let lastL = U().s_layoutMs, rebuilds = 0, minGap = 1e9;
  for (let t = 0; t < 240000; t += 50) {
    step(50);
    if (U().s_layoutMs !== lastL) { rebuilds++; minGap = Math.min(minGap, U().s_layoutMs - lastL); lastL = U().s_layoutMs; }
  }
  if (minGap < 2500) fail('layout changed twice within ' + minGap + ' ms with no urgent cause');
  log.push('reliability: 4 min drive -> ' + rebuilds + ' layout changes, min gap ' + (rebuilds ? (minGap / 1000).toFixed(1) + 's' : '-'));
  // 5d) priority 9 overrides the preset; 5e) and wakes a screen that was switched off
  Sim.setup(); step(45000); Sim.jump('cruise'); step(3000);
  press('aDown', 120); step(500);                          // -> ENGINE
  press('bDown', 800); step(200);                          // screen off
  const offBefore = !Sim.FW.ui.screenOn();
  Sim.h.faults = new Set(['ect112']); step(3000);
  if (Sim.FW.ui.preset() !== PRESET_DYNAMIC) fail('priority 9 did not force DYNAMIC');
  if (!Sim.FW.ui.screenOn()) fail('priority 9 did not wake the screen');
  press('bDown', 800); step(3000);                         // driver turns it off again: stays off
  const staysOff = !Sim.FW.ui.screenOn();
  if (!staysOff) fail('screen re-woken for the same note');
  Sim.h.faults = new Set();
  log.push('reliability: P9 on ENGINE w/ screen ' + (offBefore ? 'off' : 'on') + ' -> preset ' + name(__enum_Preset, Sim.FW.ui.preset()) + ', woke once, stays off after B-long: ' + staysOff);
  // 5f) NaN from a sensor never reaches the screen state
  Sim.setup(); step(45000); Sim.h.source = 'manual';
  Object.assign(Sim.h.manual, { latG: NaN, longG: Infinity, rpm: 2000, speedKmh: 50, canOk: true });
  step(1000);
  const bad = U().s_v.filter((v) => !Number.isFinite(v)).length;
  if (bad) fail(bad + ' UI values went NaN/inf');
  Object.assign(Sim.h.manual, { latG: 0, longG: 0 }); Sim.h.source = 'demo';
  log.push('reliability: NaN/inf IMU sample -> ' + bad + ' bad UI values');
  step(1000);
  if (!Number.isFinite(I().gradePct) || !Number.isFinite(I().powerHp)) fail('Insights filters poisoned by a NaN/inf sample');
  log.push('reliability: Insights after NaN/inf -> grade ' + I().gradePct.toFixed(2) + '%');

  // 5g) menu: A+B opens, A moves, B on BRIGHTNESS steps, A+B closes, idle closes, cards fly back
  Sim.setup(); step(6000);
  const both = (ms) => { Sim.io.aDown = true; Sim.io.bDown = true; step(ms); Sim.io.aDown = false; Sim.io.bDown = false; step(80); };
  both(900);
  if (!Sim.FW.ui.menuOpen()) fail('A+B did not open the menu');
  const b0 = Sim.FW.ui.brightnessStep();
  press('bDown', 120);
  if (Sim.FW.ui.brightnessStep() === b0) fail('menu BRIGHTNESS select did nothing');
  press('aDown', 120); press('aDown', 120);
  if (U().s_menuSel !== 2) fail('menu A did not advance (sel ' + U().s_menuSel + ')');
  both(900);
  if (Sim.FW.ui.menuOpen()) fail('A+B did not close the menu');
  step(800);
  const cards = U().s_brickCount;
  both(900); step(16000);
  if (Sim.FW.ui.menuOpen()) fail('menu did not close after 15 s idle');
  log.push('reliability: menu open/next/select/close/idle-close ok, ' + cards + ' cards back');

  // 5h) dark screen: a short press only wakes (no preset change)
  press('bDown', 800); step(200);
  const p0 = Sim.FW.ui.preset();
  press('aDown', 120); step(100);
  if (!Sim.FW.ui.screenOn()) fail('short press did not wake the screen');
  if (Sim.FW.ui.preset() !== p0) fail('short press while dark changed the preset');
  log.push('reliability: dark + A short -> woke, preset unchanged');

  // 5i) P9 active: A does not leave DYNAMIC (no double rebuild)
  Sim.setup(); step(45000); Sim.jump('cruise'); step(3000);
  Sim.h.faults = new Set(['ect112']); step(3000);
  press('aDown', 120); step(200);
  if (Sim.FW.ui.preset() !== PRESET_DYNAMIC) fail('preset changed during an unacknowledged P9');
  Sim.h.faults = new Set();
  log.push('reliability: P9 unacked + A -> stays DYNAMIC');

  // 5j) ranking: pushing takes ECONOMY off slide 1 (it lands on MORE); a climb makes GRADE the hero
  Sim.setup(); step(30000); Sim.jump('launch'); step(8000);
  const Uv = Sim.FW.ui.__vars;
  const onSlide1 = (w) => Uv.s_heroW === w || [...Array(Uv.s_colN).keys()].some((j) => Uv.s_colW[j] === w);
  if (onSlide1(W_FUEL)) fail('ECONOMY still on slide 1 during a full-throttle launch');
  if (Uv.s_heroW !== W_GFORCE) fail('launch hero is ' + name(__enum_Widget, Uv.s_heroW) + ', expected G');
  press('aDown', 120); step(800);
  const moreHasFuel = Sim.FW.ui.preset() === PRESET_MORE && [...Array(Uv.s_moreN).keys()].some((j) => Uv.s_moreW[j] === W_FUEL);
  if (!moreHasFuel) fail('ECONOMY not on the MORE slide while pushing');
  press('aDown', 120); press('aDown', 120); press('aDown', 120); press('aDown', 120); step(500);   // back to DYNAMIC
  Sim.jump('climb'); step(9000);
  if (Uv.s_heroW !== W_INCLINE) fail('climb hero is ' + name(__enum_Widget, Uv.s_heroW) + ', expected GRADE');
  log.push('reliability: ranking -> launch hero G, economy on MORE; climb hero GRADE');
  return { log, errs, warnings: __simWarnings };
})()`;
let r;
try { r = vm.runInContext(code, sandbox, { filename: 'firmware+sim_main.js' }); }
catch (e) { console.log('LOAD FAILED: ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n')); process.exit(1); }
r.log.forEach((l) => console.log(l));
console.log('canvas calls: ' + Object.entries(calls).map(([k, v]) => `${k}:${v}`).join(' '));
r.warnings.forEach((w) => console.log('runtime warn: ' + w));
if (r.errs.length) { console.log('ERRORS:\n' + r.errs.join('\n')); process.exit(1); }
console.log('OK');
