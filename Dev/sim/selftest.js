// selftest.js — run the transpiled firmware + sim_main.js in node against a stub canvas.
// Exercises: full 106 s demo loop, every page (A tap), home (A hold), record (B hold), ack / mark (B tap),
// SETTINGS (A+B), every scenario jump, every fault, the §5 reliability checks and §6 (v1.0.6 OS:
// button map table, legend, settings registry + store, lockout, confirm, altimeter, dark gauge + peek, P9).
// Exit 1 on any JS error or failed check.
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
  const fail = (m) => errs.push('RELIABILITY: ' + m);
  const both = (ms) => { Sim.io.aDown = true; Sim.io.bDown = true; step(ms); Sim.io.aDown = false; Sim.io.bDown = false; step(80); };
  const tap = (btn) => press(btn, 120);
  const openSet = () => press('bDown', 900);              // B hold opens SETTINGS (v1.0.22)
  const hold = (btn) => press(btn, 800);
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

  // 2) pages: A tap cycles DYNAMIC > MORE > ENGINE > RECORD > DYNAMIC (REMAP is in SETTINGS, not the cycle);
  //    on RECORD, A first moves down its three options, then on to DYNAMIC
  const seen = [];
  for (let k = 0; k < 7; k++) { tap('aDown'); step(2500); seen.push(name(__enum_Preset, Sim.FW.ui.preset())); }
  log.push('A tap x7 -> ' + seen.join(' > '));
  if (seen.join() !== 'PRESET_MORE,PRESET_ENGINE,PRESET_RECORD,PRESET_RECORD,PRESET_RECORD,PRESET_DYNAMIC,PRESET_MORE') fail('page cycle wrong: ' + seen.join());
  hold('aDown'); step(300);
  if (Sim.FW.ui.preset() !== PRESET_DYNAMIC) fail('A hold did not go home');
  // RECORD: B tap on START starts; on DYNAMIC B tap marks; A+B stops (and starts, from any page);
  //         A moves to SAVE LAST 10 MIN, B saves it
  tap('aDown'); tap('aDown'); tap('aDown'); step(500);
  const pr = name(__enum_Preset, Sim.FW.ui.preset()), sel0 = Sim.FW.shell.recSel();
  tap('bDown'); step(1500); const rec1 = Sim.FW.Telemetry.snapshot().recording;
  hold('aDown'); step(300); tap('bDown'); step(300); const rec2 = Sim.FW.Telemetry.snapshot().recording, marks = Sim.FW.ui.__vars.R.markers;
  both(900); step(300); const rec3 = Sim.FW.Telemetry.snapshot().recording;
  both(900); step(300); const rec4 = Sim.FW.Telemetry.snapshot().recording;
  both(900); step(300);
  tap('aDown'); tap('aDown'); tap('aDown'); tap('aDown'); step(300);            // RECORD, SAVE LAST 10 MIN
  const sel1 = Sim.FW.shell.recSel(); tap('bDown'); step(300); const toastT = Sim.FW.ui.__vars.s_toast, saved = /SAVED/.test(toastT);
  hold('aDown'); step(300);
  log.push('on ' + pr + ': B tap START -> recording ' + rec1 + ', DYNAMIC B tap -> still ' + rec2 + ' (' + marks + ' mark), A+B -> ' + rec3 + ', A+B -> ' + rec4 +
           ' | SAVE LAST 10 MIN (row ' + sel1 + ') -> "' + toastT + '"');
  if (pr !== 'PRESET_RECORD' || sel0 !== 0 || !rec1 || !rec2 || marks !== 1 || rec3 || !rec4 || sel1 !== 1 || !saved) fail('record gestures wrong');
  log.push('events ' + Sim.h.eventLog.slice().reverse().join(', '));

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
  if (!lostShown) fail('IGNITION OFF not raised after 2 s dropout');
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
  // 5d) priority 9 overrides the preset
  Sim.setup(); step(45000); Sim.jump('cruise'); step(3000);
  tap('aDown'); tap('aDown'); step(500);                    // -> ENGINE
  Sim.h.faults = new Set(['ect112']); step(3000);
  if (Sim.FW.ui.preset() !== PRESET_DYNAMIC) fail('priority 9 did not force DYNAMIC');
  Sim.h.faults = new Set();
  log.push('reliability: P9 on ENGINE -> preset ' + name(__enum_Preset, Sim.FW.ui.preset()));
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

  // 5g) SETTINGS: A+B opens, A moves, B steps BRIGHTNESS, A+B closes, idle closes after 20 s, cards fly back
  Sim.setup(); step(7000);
  openSet();
  if (!Sim.FW.shell.settingsOpen()) fail('B hold did not open SETTINGS');
  tap('aDown'); tap('aDown'); tap('aDown');
  if (Sim.FW.shell.selected() !== 3) fail('SETTINGS A did not advance (sel ' + Sim.FW.shell.selected() + ')');
  for (let k = 0; k < 4; k++) tap('aDown');                // wraps round to DISPLAY (7 rows)
  if (Sim.FW.shell.selected() !== 0) fail('SETTINGS A did not wrap (sel ' + Sim.FW.shell.selected() + ')');
  tap('bDown');                                            // DISPLAY
  const b0 = Sim.FW.settings.value(S_BRIGHT);
  hold('bDown');                                           // BRIGHTNESS: hold = dimmer
  if (Sim.FW.settings.value(S_BRIGHT) !== b0 - 1) fail('BRIGHTNESS hold did not step down');
  tap('bDown');
  if (Sim.FW.settings.value(S_BRIGHT) !== b0) fail('BRIGHTNESS tap did not step up');
  hold('aDown');                                           // back to the top level
  if (Sim.FW.shell.section() !== SEC_TOP || Sim.FW.shell.selected() !== 0) fail('A hold did not go back to the section row');
  both(900);
  if (Sim.FW.shell.settingsOpen()) fail('A+B did not close SETTINGS');
  step(800);
  const cards = U().s_brickCount;
  Sim.h.source = 'manual'; Object.assign(Sim.h.manual, { speedKmh: 60, rpm: 2500 }); step(500);   // moving
  openSet(); step(7000); const idleOpen = Sim.FW.shell.settingsOpen();
  step(1500); const idleShut = !Sim.FW.shell.settingsOpen();    // moving, 8 s without a press: main screen
  tap('aDown'); const onMore = Sim.FW.ui.preset() === PRESET_MORE;
  step(8500); const idleHome = Sim.FW.ui.preset() === PRESET_DYNAMIC;
  Object.assign(Sim.h.manual, { speedKmh: 0, rpm: 800 }); step(3000);   // parked: nothing times out
  openSet(); step(12000); const parkedOpen = Sim.FW.shell.settingsOpen(); both(900);
  Object.assign(Sim.h.manual, { speedKmh: 0, rpm: 0 }); step(3000);         // ignition on, engine off
  openSet(); step(12000); const offOpen = Sim.FW.shell.settingsOpen(); both(900);
  const rest0 = Sim.h.imuRest;
  Object.assign(Sim.h.manual, { canOk: false, latG: 0, longG: 0 }); Sim.h.imuRest = true; step(4000);   // no ECU, IMU at rest
  openSet(); step(12000); const noEcuOpen = Sim.FW.shell.settingsOpen(); both(900);
  Sim.h.imuRest = false; step(500);                                          // no ECU, moving (IMU not at rest)
  openSet(); step(9000); const noEcuMoving = !Sim.FW.shell.settingsOpen();
  Object.assign(Sim.h.manual, { canOk: true }); Sim.h.imuRest = rest0;
  if (!noEcuMoving) fail('SETTINGS did not idle out with no ECU while moving');
  Sim.h.source = 'demo';
  if (!offOpen) fail('SETTINGS idled out with the engine off (parked)');
  if (!noEcuOpen) fail('SETTINGS idled out with no ECU and the IMU at rest (parked)');
  if (!idleOpen || !idleShut) fail('SETTINGS idle (moving): open at 7 s ' + idleOpen + ', closed at 8.5 s ' + idleShut);
  if (!onMore || !idleHome) fail('page idle (moving): MORE ' + onMore + ', home after 8 s ' + idleHome);
  if (!parkedOpen) fail('SETTINGS idled out while parked (the 8 s timeout is for moving only)');
  log.push('reliability: SETTINGS open/next/enter/step/back/close ok; moving: 8 s idle closes it and sends MORE home; parked: stays; ' + cards + ' cards back');

  // 5i) P9 active: A does not leave DYNAMIC (no double rebuild)
  Sim.setup(); step(45000); Sim.jump('cruise'); step(3000);
  Sim.h.faults = new Set(['ect112']); step(3000);
  press('aDown', 120); step(200);
  if (Sim.FW.ui.preset() !== PRESET_DYNAMIC) fail('preset changed during an unacknowledged P9');
  Sim.h.faults = new Set();
  log.push('reliability: P9 unacked + A -> stays DYNAMIC');

  // 5j) ranking: LIVE MILEAGE is pinned small above GEAR (never ranked); a climb makes GRADE the hero
  Sim.setup(); step(30000); Sim.jump('launch'); step(8000);
  const Uv = Sim.FW.ui.__vars;
  if (Uv.s_heroW !== W_GFORCE) fail('launch hero is ' + name(__enum_Widget, Uv.s_heroW) + ', expected G');
  { const bf = [...Array(Uv.s_brickCount).keys()].map((j) => Uv.s_bricks[j]);
    const f = bf.find((b) => b.widget === W_FUEL), g = bf.find((b) => b.widget === W_GEAR);
    if (!f || !g) fail('LIVE MILEAGE or GEAR missing from slide 1');
    else {
      if (f.th < 40 || f.th >= 56) fail('LIVE MILEAGE card is ' + f.th + ' px tall, expected small (40-55)');
      const col = bf.filter((b) => Math.abs(b.tx - g.tx) < 0.5);   // right column: all one height
      if (col.some((b) => Math.abs(b.th - g.th) > 0.5)) fail('right column heights differ: ' + col.map((b) => Math.round(b.th)).join('/'));
      if (Math.abs(f.tx - g.tx) > 0.5 || f.ty + f.th > g.ty + 0.5 || g.ty - (f.ty + f.th) > 6) fail('LIVE MILEAGE is not right above GEAR');
    } }
  press('aDown', 120); step(800);
  if ([...Array(Uv.s_moreN).keys()].some((j) => Uv.s_moreW[j] === W_FUEL)) fail('LIVE MILEAGE ranked onto MORE');
  hold('aDown'); step(500);   // A hold: back to DYNAMIC
  Sim.jump('climb'); step(9000);
  if (Uv.s_heroW !== W_INCLINE) fail('climb hero is ' + name(__enum_Widget, Uv.s_heroW) + ', expected GRADE');
  log.push('reliability: ranking -> launch hero G, LIVE MILEAGE pinned above GEAR; climb hero GRADE');

  // 6) v1.0.6 OS ──────────────────────────────────────────────────────────────
  const SH = () => Sim.FW.shell, ST = () => Sim.FW.settings;
  const act = (a) => name(__enum_ShellAct, a);
  const manual = (o) => { Sim.h.source = 'manual'; Object.assign(Sim.h.manual, { rpm: 800, speedKmh: 0, coolantC: 88, batteryV: 14.1, canOk: true, baroKpa: 96.5 }, o || {}); };
  const quiet = () => { for (let k = 0; k < 30 && I().topMsg < MSG_COUNT; k++) { Sim.FW.insights.ackTop(); step(60); } };
  const recOn = () => Sim.FW.Telemetry.snapshot().recording;

  // 6a) registry: unique keys ≤ 15 chars, defaults in range, out-of-range refused, clamped steps
  { const keys = new Set();
    for (let id = 0; id < S_COUNT; id++) {
      const k = ST().key(id);
      if (!k || k.length > 15 || keys.has(k)) fail('settings key ' + id + ' "' + k + '" empty, too long or duplicate'); keys.add(k);
      if (!ST().valid(id, ST().def(id))) fail('default of ' + k + ' out of its range');
      if (ST().find(k) !== id) fail('settings.find("' + k + '") != ' + id);
    }
    Sim.setup(); step(500);
    if (ST().setValue(S_BRIGHT, 9, millis()) || ST().value(S_BRIGHT) !== 3) fail('setValue accepted bright 9');
    if (ST().setValue(S_SLP, 50000, millis())) fail('setValue accepted a 500 hPa reference');
    for (let k = 0; k < 8; k++) ST().step(S_BRIGHT, 1, millis());
    if (ST().value(S_BRIGHT) !== 4) fail('BRIGHTNESS step does not clamp at 5/5');
    log.push('settings: ' + S_COUNT + ' keys (' + [...keys].join(' ') + '), ranges + clamps ok'); }

  // 6b) store: five brightness changes inside 1 s -> exactly one commit, 1.5 s after the last
  { Sim.h.store = {}; Sim.setup(); step(7000);
    const c0 = Sim.h.commits;
    for (let k = 0; k < 5; k++) { ST().step(S_BRIGHT, k % 2 ? 1 : -1, millis()); step(180); }
    const early = Sim.h.commits - c0;
    step(1700);
    const n = Sim.h.commits - c0;
    if (early !== 0 || n !== 1) fail('store: ' + early + ' commits while changing, ' + n + ' after (want 0, 1)');
    if (Sim.h.store.bright !== ST().value(S_BRIGHT)) fail('store: bright not written');
    log.push('store: 5 changes in 0.9 s -> ' + n + ' commit after 1.5 s'); }

  // 6c) button map: shell.resolve() against the table in docs/UX_SPEC.md (data, not code)
  //   ctx: page, rec (recording), note (un-acked message), p9 (un-acked priority 9)
  const MAP = [
    // page            rec    note   p9     A tap             A hold      B tap            B hold          A+B
    ['PRESET_DYNAMIC', false, false, false, 'ACT_NEXT_PAGE', 'ACT_HOME', 'ACT_NONE',     'ACT_SETTINGS', 'ACT_REC'],
    ['PRESET_DYNAMIC', false, true,  false, 'ACT_NEXT_PAGE', 'ACT_HOME', 'ACT_ACK',      'ACT_SETTINGS', 'ACT_REC'],
    ['PRESET_DYNAMIC', true,  false, false, 'ACT_NEXT_PAGE', 'ACT_HOME', 'ACT_MARK',     'ACT_SETTINGS', 'ACT_REC'],
    ['PRESET_DYNAMIC', true,  true,  false, 'ACT_NEXT_PAGE', 'ACT_HOME', 'ACT_ACK',      'ACT_SETTINGS', 'ACT_REC'],
    ['PRESET_MORE',    false, false, false, 'ACT_NEXT_PAGE', 'ACT_HOME', 'ACT_NONE',     'ACT_SETTINGS', 'ACT_REC'],
    ['PRESET_ENGINE',  true,  false, false, 'ACT_NEXT_PAGE', 'ACT_HOME', 'ACT_MARK',     'ACT_SETTINGS', 'ACT_REC'],
    ['PRESET_ENGINE',  false, true,  false, 'ACT_NEXT_PAGE', 'ACT_HOME', 'ACT_ACK',      'ACT_SETTINGS', 'ACT_REC'],
    ['PRESET_RECORD',  false, false, false, 'ACT_R_DOWN',    'ACT_HOME', 'ACT_R_DO',     'ACT_SETTINGS', 'ACT_REC'],
    ['PRESET_RECORD',  true,  false, false, 'ACT_R_DOWN',    'ACT_HOME', 'ACT_R_DO',     'ACT_SETTINGS', 'ACT_REC'],
    ['PRESET_RECORD',  false, true,  false, 'ACT_R_DOWN',    'ACT_HOME', 'ACT_R_DO',     'ACT_SETTINGS', 'ACT_REC'],
    ['PRESET_RETUNE',  false, false, false, 'ACT_NEXT_PAGE', 'ACT_HOME', 'ACT_NONE',     'ACT_SETTINGS', 'ACT_REC'],
    ['PRESET_DYNAMIC', false, true,  true,  'ACT_REFUSE',    'ACT_HOME', 'ACT_ACK',      'ACT_REFUSE',   'ACT_REC'],
    ['PRESET_DYNAMIC', true,  true,  true,  'ACT_REFUSE',    'ACT_HOME', 'ACT_ACK',      'ACT_REFUSE',   'ACT_REC'],
  ];
  const EVS = [EV_A_SHORT, EV_A_LONG, EV_B_SHORT, EV_B_LONG, EV_BOTH];
  { let rows = 0;
    for (const [pg, rec, note, p9, ...want] of MAP) {
      Sim.h.faults = new Set(); Sim.setup(); manual(); step(7000); quiet();   // past the 6.1 s splash
      if (p9) { Sim.h.faults = new Set(['ect112']); step(2500); }
      else if (note) { Sim.h.faults = new Set(['dtc2']); step(1500); }
      if (rec) { both(900); step(300); }
      Sim.FW.ui.showPage(__enum_Preset[pg], millis()); step(400);
      const ctx = pg + (rec ? ' rec' : '') + (note ? ' note' : '') + (p9 ? ' P9' : '');
      if (recOn() !== rec || (I().topMsg < MSG_COUNT) !== note || (p9 && I().topPrio < 9)) { fail('map ctx not reached: ' + ctx + ' (top ' + I().topMsg + ')'); continue; }
      EVS.forEach((ev, k) => { const got = act(SH().resolve(ev)); if (got !== want[k]) fail('map ' + ctx + ' ' + name(__enum_InputEvent, ev) + ' -> ' + got + ', want ' + want[k]); });
      // the legend says what resolve() says (A tap word; B tap word, or the grey hold word when a tap does nothing)
      const Uv = U(), word = (t, hd) => SH().actLabel(t === ACT_NONE || t === ACT_REFUSE ? SH().resolve(hd) : t);
      const wantA = word(SH().resolve(EV_A_SHORT), EV_A_LONG), wantB = word(SH().resolve(EV_B_SHORT), EV_B_LONG);
      if (Uv.s_lgA !== wantA || Uv.s_lgB !== wantB) fail('legend ' + ctx + ' shows "' + Uv.s_lgA + '"/"' + Uv.s_lgB + '", resolver says "' + wantA + '"/"' + wantB + '"');
      rows++;
    }
    Sim.h.faults = new Set();
    // settings context: rows of every kind
    Sim.setup(); manual(); step(7000); openSet();
    const want = [[EV_A_SHORT, 'ACT_S_NEXT'], [EV_A_LONG, 'ACT_S_BACK'], [EV_B_SHORT, 'ACT_S_ENTER'], [EV_B_LONG, 'ACT_NONE'], [EV_BOTH, 'ACT_S_CLOSE']];
    want.forEach(([ev, w]) => { if (act(SH().resolve(ev)) !== w) fail('map SETTINGS top ' + name(__enum_InputEvent, ev) + ' -> ' + act(SH().resolve(ev))); });
    log.push('button map: ' + rows + ' contexts x 5 gestures match the table; legend words = resolver words'); }

  // 6d) legend: never on DYNAMIC uninvited; on within a frame of a press; gone 3.25 s after the last one
  { Sim.setup(); manual(); step(14000);                     // past the splash and the first-boot 8 s
    let uninvited = 0;
    for (let t = 0; t < 20000; t += 100) { step(100); if (U().s_legendVis) uninvited++; }
    tap('aDown'); hold('aDown');                            // -> MORE, then home (the hold fired ~280 ms ago)
    const on = U().s_legendVis;
    step(2600); const still = U().s_legendVis;
    step(500); const off = !U().s_legendVis;
    openSet(); const inSet = U().s_legendVis; both(900);
    if (uninvited) fail('legend on DYNAMIC uninvited for ' + uninvited + ' frames');
    if (!on || !still || !off) fail('legend timing: on ' + on + ', at 3 s ' + still + ', off at 3.4 s ' + off);
    if (!inSet) fail('legend not shown in SETTINGS');
    // a hold shows the hold word before it fires
    Sim.io.bDown = true; step(400); const hw = U().s_lgB, hf = U().s_lgBf; Sim.io.bDown = false; step(80);
    if (hw !== 'SET' || !(hf > 0.3 && hf < 1)) fail('B hold preview: "' + hw + '" fill ' + hf);
    log.push('legend: never uninvited on DYNAMIC (20 s), on after a press, off 3.25 s after it, always in SETTINGS, hold preview "' + hw + '" ' + hf.toFixed(2)); }

  // 6e) no lockout: moving A+B opens the full list; 8 s idle closes it; EXIT row closes; VIEW RECORDINGS list -> run -> charts -> back
  { Sim.setup(); manual({ speedKmh: 60, rpm: 2500 }); step(8000);
    openSet();
    const sec = SH().section(), rows = SH().rowCount(sec);
    step(7000); const stillOpen = SH().settingsOpen();     // 7 s idle: still there
    step(1500); const idled = !SH().settingsOpen();          // 8 s: back to the main screen
    openSet();
    tap('aDown'); tap('aDown'); tap('bDown'); tap('bDown'); step(200);   // RECORDING > VIEW RECORDINGS
    const list = SH().viewMode() === VIEW_LIST && Sim.FW.ui.runListCount() === 3;
    tap('aDown'); tap('bDown'); step(200);                   // 2nd run -> open
    const opened = SH().viewMode() === VIEW_RUN && SH().viewRun() === 11;
    tap('bDown'); tap('bDown'); tap('bDown'); tap('aDown'); const ch = SH().viewChart();   // B next x3, A back one
    hold('aDown'); const backList = SH().viewMode() === VIEW_LIST;
    hold('aDown'); const backTop = SH().viewMode() === VIEW_NONE && SH().settingsOpen();
    hold('aDown'); for (let k = 0; k < 4; k++) tap('aDown');  // top list, RECORDING -> EXIT SETTINGS
    const exitRow = SH().selectedRow() === ROW_EXIT;
    tap('bDown'); step(200); const closed = !SH().settingsOpen();
    if (sec !== SEC_TOP || rows !== 7) fail('moving B hold opened section ' + sec + ' with ' + rows + ' rows, want the full top list (7)');
    if (!stillOpen || !idled) fail('SETTINGS idle: open at 7 s ' + stillOpen + ', closed at 8.5 s ' + idled);
    if (!list || !opened || ch !== 2 || !backList || !backTop) fail('recordings viewer: list ' + list + ', open ' + opened + ', chart ' + ch + ', back ' + backList + '/' + backTop);
    if (!exitRow || !closed) fail('EXIT SETTINGS: row ' + exitRow + ', closed ' + closed);
    log.push('settings: full list while moving, closes after 8 s idle, VIEW RECORDINGS list -> RUN 11 -> 4 charts -> back, EXIT row closes'); }

  // 6f) altimeter round trip at 1008.0 hPa: I'M HOME -> 9 m, TRIM + -> 19 m, RESET (arm + hold) -> 43.8 m
  { Sim.h.store = {}; Sim.setup(); manual({ baroKpa: 100.8 }); step(9000);
    const alt = () => Sim.FW.ui.altitudeM();
    const a0 = alt();
    openSet(); tap('aDown'); tap('aDown'); tap('aDown'); tap('bDown');   // SETTINGS -> ALTITUDE
    tap('bDown'); step(2500); const aHome = alt();          // I'M HOME
    tap('aDown'); tap('bDown'); step(2500); const aTrim = alt();   // TRIM +10
    hold('bDown'); step(2500); const aTrimDn = alt();       // TRIM -10
    tap('aDown');                                            // RESET TO STANDARD
    tap('bDown'); step(300); const armed = SH().armed(), slpArmed = ST().value(S_SLP);
    step(3300); const disarmed = !SH().armed();
    tap('bDown'); hold('bDown'); step(2500); const aStd = alt();
    if (Math.abs(a0 - 43.8) > 0.5) fail('standard altitude at 1008 hPa ' + a0.toFixed(2));
    if (Math.abs(aHome - 9.0) > 0.3) fail("I'M HOME -> " + aHome.toFixed(2) + ' m');
    if (Math.abs(aTrim - 19.0) > 0.3 || Math.abs(aTrimDn - 9.0) > 0.3) fail('TRIM -> ' + aTrim.toFixed(2) + ' / ' + aTrimDn.toFixed(2));
    if (!armed || slpArmed === 0) fail('RESET: a tap alone changed the reference or did not arm');
    if (!disarmed) fail('RESET: did not disarm after 3 s');
    if (Math.abs(aStd - 43.8) > 0.5 || ST().value(S_SLP) !== 0) fail('RESET -> ' + aStd.toFixed(2) + ' m, slp ' + ST().value(S_SLP));
    // refused: a reading that would need a reference outside 870-1085 hPa
    tap('aDown');                                            // RESET TO STANDARD -> (wraps) I'M HOME
    manual({ baroKpa: 60 }); step(7000);
    tap('bDown'); step(300);
    if (ST().value(S_SLP) !== 0) fail("I'M HOME stored a reference from a 600 hPa reading");
    both(900);
    log.push('altimeter @1008 hPa: std ' + a0.toFixed(2) + ' m -> HOME ' + aHome.toFixed(2) + ' -> TRIM+ ' + aTrim.toFixed(2) + ' -> TRIM- ' + aTrimDn.toFixed(2) +
             ' -> RESET ' + aStd.toFixed(2) + ' m; 600 hPa refused'); }

  // 6g) AUTO START GAUGE: off via SETTINGS (arm + hold), dark 30 s after closing, no pushes / LEDs while dark,
  //     data keeps flowing, dark power-on (no splash, no sweep), a press wakes without acting, P9 lights it
  { Sim.h.store = {}; Sim.setup(); step(7000); Sim.jump('cruise'); step(3000);
    // via the screen: stop the car first (SYSTEM isn't on QUICK's list... AUTO START is; use the full list parked)
    manual(); step(2500);
    openSet(); for (let k = 0; k < 4; k++) tap('aDown'); tap('bDown');   // SYSTEM
    for (let k = 0; k < 5; k++) tap('aDown');                             // (SOURCE QR, STORAGE, BOOT SCREEN, TEST) -> AUTO START GAUGE
    tap('bDown'); const armedOff = SH().armed() && ST().value(S_AUTOON) === 1;
    hold('bDown'); step(100);
    const storedAtOnce = Sim.h.store.autoon === 0;
    step(19000); const litInSettings = SH().lit() && SH().settingsOpen();   // parked: no idle close; SETTINGS pauses the countdown…
    both(900); step(1100); const closed = !SH().settingsOpen();          // …until it's closed
    step(26000); const litBefore = SH().lit();                           // ~27 s after the close
    step(5000);
    const dark = !SH().lit(), ledDark = Sim.FW.revled.mode() === LED_DARK && Sim.led.every((c) => c.every((v) => v === 0));
    Sim.h.stats.frames = []; Sim.h.source = 'demo'; Sim.jump('chicanes');
    const tripBefore = I().tripKm; step(8000);
    const pushes = Sim.h.stats.frames.reduce((a, f) => a + f.pushes, 0), moved = I().tripKm > tripBefore;
    if (!armedOff || !storedAtOnce) fail('AUTO START OFF: armed ' + armedOff + ', committed at once ' + storedAtOnce);
    if (!litInSettings || !closed || !litBefore) fail('peek around SETTINGS: lit in SETTINGS ' + litInSettings + ', closed ' + closed + ', lit 29 s after ' + litBefore);
    if (!dark || !ledDark) fail('not dark 30 s after closing SETTINGS (lit ' + SH().lit() + ', LED ' + name(__enum_LedMode, Sim.FW.revled.mode()) + ')');
    if (pushes) fail('dark gauge still pushed ' + pushes + ' strips');
    if (!moved) fail('Insights stopped while dark');
    // a press wakes, and only wakes
    const p0 = Sim.FW.ui.preset(), r0 = recOn();
    tap('aDown'); step(400);
    const woke = SH().lit() && U().s_litShown && !U().s_waking;
    if (!woke || Sim.FW.ui.preset() !== p0) fail('wake: lit ' + woke + ', page changed ' + (Sim.FW.ui.preset() !== p0));
    both(900); step(200);
    if (recOn() === r0) fail('a press during a peek did not act (A+B should record)');
    both(900);
    step(25000); tap('aDown'); step(25000);                               // each press restarts the 30 s
    const stillLit = SH().lit();
    step(6000);
    const darkAgain = !SH().lit() && ST().value(S_AUTOON) === 0;
    if (!stillLit) fail('peek did not restart on a press');
    if (!darkAgain) fail('peek did not end 30 s after the last press, or the setting changed');
    // power-cycle dark: no splash, no LED sweep, backlight never on
    Sim.setup(); let sweep = false, bl = 0, splash = false;
    for (let t = 0; t < 5000; t += 50) { step(50); if (Sim.FW.revled.mode() === LED_STARTUP) sweep = true; bl = Math.max(bl, __simBacklight); if (U().s_splash) splash = true; }
    if (sweep || splash || bl) fail('dark power-on: sweep ' + sweep + ', splash ' + splash + ', backlight ' + bl);
    // P9 lights a dark gauge while it lasts; then the normal 30 s countdown
    manual({ rpm: 2000, speedKmh: 50 }); step(4000);
    Sim.h.faults = new Set(['ect112']); step(2500);
    const p9lit = SH().lit() && Sim.FW.revled.mode() === LED_ALERT;
    Sim.h.faults = new Set(); manual({ coolantC: 88 }); step(5000);
    const after = SH().lit();
    step(30000);
    if (!p9lit) fail('P9 did not light the dark gauge (lit ' + SH().lit() + ', LED ' + name(__enum_LedMode, Sim.FW.revled.mode()) + ')');
    if (!after || SH().lit()) fail('after the P9: lit ' + after + ' then dark ' + !SH().lit());
    // peek -> SETTINGS -> AUTO START ON: stays on, and across a power cycle
    tap('bDown'); step(300);
    openSet(); for (let k = 0; k < 4; k++) tap('aDown'); tap('bDown'); for (let k = 0; k < 5; k++) tap('aDown');   // SYSTEM, past SOURCE QR, STORAGE, BOOT SCREEN, TEST
    tap('bDown'); step(100);                                             // OFF -> ON: no confirm needed
    both(900); step(40000);
    const stays = SH().lit() && Sim.h.store.autoon === 1;
    Sim.setup(); step(500); const bootLit = SH().lit() && U().s_splash;
    if (!stays || !bootLit) fail('AUTO START back ON: stays lit ' + stays + ', lit splash after power cycle ' + bootLit);
    log.push('dark gauge: OFF by arm+hold (stored at once), dark 30 s after SETTINGS, 0 pushes + LEDs off while data runs, ' +
             'press wakes without acting, peek restarts per press, dark power-on (no splash/sweep/backlight), P9 lights it, ON restores'); }

  // 6j) gears are fixed best fit (R 137, 1st 140.5 rpm per km/h, no IMU), and
  //     SETTINGS -> CAR -> ELECTRICAL LOAD averages idle with loads off, then on, and shows the change
  { Sim.h.store = {}; Sim.setup(); manual({ latG: 0, longG: 0, yawDps: 0 }); step(9000); quiet();
    const drive = (kmh, k, ms) => { manual({ speedKmh: kmh, rpm: kmh * k, latG: 0, longG: 0, yawDps: 0 }); step(ms); };
    drive(20, 140.5, 1500); const g1 = I().gear;
    drive(0, 0, 1500); drive(6, 137, 1500); const gR = I().gear;
    drive(50, 49, 1500); const g3 = I().gear;
    if (g1 !== 1 || gR !== -1 || g3 !== 3) fail('best-fit gears: 140.5 -> ' + g1 + ', 137 -> ' + gR + ', 49 -> ' + g3);
    const idle = (v, load, map) => manual({ speedKmh: 0, rpm: 800, loadPct: load, mapKpa: map, batteryV: v, latG: 0, longG: 0, yawDps: 0 });
    idle(14.2, 20, 30); step(1500);
    openSet(); tap('aDown'); tap('bDown');                                 // -> CAR
    tap('aDown'); tap('aDown'); tap('bDown'); step(100);                   // -> ELECTRICAL LOAD
    const opened = SH().eloadOpen() && SH().eloadStep() === EL_BASE_WAIT;
    tap('bDown'); step(6500); const based = SH().eloadStep() === EL_LOAD_WAIT && Math.abs(SH().eloadBase(EV_VOLT) - 14.2) < 0.05;
    idle(13.9, 26, 34); step(1000);
    tap('bDown'); step(6500); const res = SH().eloadStep() === EL_RESULT;
    const dV = SH().eloadWith(EV_VOLT) - SH().eloadBase(EV_VOLT), dL = SH().eloadWith(EV_LOAD) - SH().eloadBase(EV_LOAD);
    const dF = SH().eloadWith(EV_FUEL) - SH().eloadBase(EV_FUEL);
    tap('bDown'); tap('bDown'); step(1000); manual({ speedKmh: 12, rpm: 1500 }); step(300);
    const refused = SH().eloadStep() === EL_LOAD_WAIT && SH().eloadErr() === 'CAR MOVED';
    hold('aDown'); const closed = !SH().eloadOpen() && SH().settingsOpen();
    if (!opened) fail('ELECTRICAL LOAD did not open');
    if (!based) fail('ELECTRICAL LOAD baseline: step ' + SH().eloadStep() + ', volts ' + SH().eloadBase(EV_VOLT));
    if (!res || Math.abs(dV + 0.3) > 0.05 || Math.abs(dL - 6) > 0.3 || !(dF > 0)) fail('ELECTRICAL LOAD result: ' + res + ' dV ' + dV + ' dLoad ' + dL + ' dFuel ' + dF);
    if (!refused) fail('ELECTRICAL LOAD kept an average while the car moved (step ' + SH().eloadStep() + ', ' + SH().eloadErr() + ')');
    if (!closed) fail('ELECTRICAL LOAD: A did not go back to SETTINGS');
    log.push('gears: 140.5 -> 1, 137 -> R, 49 -> 3 (best fit); electrical load: baseline, load on: ' + dV.toFixed(2) + ' V, +' + dL.toFixed(1) + ' % load, +' + dF.toFixed(2) + ' L/h, moving car refused'); }

  // 6t) THEME: SETTINGS -> DISPLAY -> THEME swaps the themed colours at run time, and back
  { Sim.h.store = {}; Sim.setup(); step(9000);
    const red0 = theme.kRed, surf0 = theme.kSurface;
    ST().setValue(S_THEME, THEME_GRUVBOX, millis()); step(200);
    const gr = theme.kRed === 0xFA46 && theme.kSurface === 0x2945;
    ST().setValue(S_THEME, THEME_HONDA, millis()); step(200);
    const back = theme.kRed === red0 && theme.kSurface === surf0;
    if (!gr || !back) fail('THEME: gruvbox ' + gr + ' (red ' + theme.kRed.toString(16) + '), back to honda ' + back);
    log.push('theme: GRUVBOX applied, HONDA restored'); }

  // 6k) HOW COOKED ARE YOU: over 2 g it asks 1-5, starting at 1; B up, B hold down (both wrap), A submits
  { Sim.h.store = {}; Sim.setup(); manual({ latG: 0, longG: 0, yawDps: 0 }); step(9000); quiet();
    manual({ latG: 2.3, longG: 0, yawDps: 0 }); step(200); manual({ latG: 0, longG: 0, yawDps: 0 }); step(200);
    const open = SH().cookedDialogOpen() && SH().cookedRating() === 1;
    tap('bDown'); const up = SH().cookedRating() === 2;
    hold('bDown'); hold('bDown'); const wrapDown = SH().cookedRating() === 5;
    tap('bDown'); const wrapUp = SH().cookedRating() === 1;
    tap('bDown'); tap('bDown'); tap('aDown'); step(100);
    const saved = !SH().cookedDialogOpen() && SH().cookedRatingJustSaved() && ST().value(S_COOKED) === 3;
    if (!open || !up || !wrapDown || !wrapUp || !saved)
      fail('how cooked: open@1 ' + open + ', B up ' + up + ', hold wraps to 5 ' + wrapDown + ', B wraps to 1 ' + wrapUp + ', A saves 3 ' + saved);
    log.push('how cooked: opens at 1 over 2 g, B up / hold down wrap 1<->5, A saved 3'); }

  // 6h) REMAP: SETTINGS -> REMAP opens the placeholder page; A goes on to DYNAMIC
  { Sim.setup(); manual(); step(6000);
    openSet(); for (let k = 0; k < 5; k++) tap('aDown'); tap('bDown'); step(300);
    const p = name(__enum_Preset, Sim.FW.ui.preset()), open = SH().settingsOpen();
    tap('aDown'); step(300);
    if (p !== 'PRESET_RETUNE' || open || Sim.FW.ui.preset() !== PRESET_DYNAMIC) fail('REMAP: page ' + p + ', settings open ' + open + ', then ' + Sim.FW.ui.preset());
    log.push('REMAP: opens from SETTINGS, A -> DYNAMIC'); }
  // 6i) layout changes fly as blocky particles (computed once per frame, bounded), then the cards settle
  { Sim.setup(); manual(); step(31000);
    Sim.FW.ui.showPage(PRESET_MORE, millis()); step(160);
    const V = Sim.FW.ui.__vars; let n = 0;
    for (let i = 0; i < V.s_brickCount; i++) n = Math.max(n, V.s_ptB[i]);
    step(1500); let moving = 0;
    for (let i = 0; i < V.s_brickCount; i++) if (V.s_bricks[i].moving) moving++;
    if (n <= 0 || n > 900 || moving) fail('layout particles: ' + n + ' mid-flight, ' + moving + ' cards still moving after 1.5 s');
    log.push('layout particles: ' + n + ' blocks mid-flight, all cards settled'); }
  // 6k) rev bar: 7 fixed-colour stages, all 8 solid red at full brightness at the shift point,
  //     red/blue when late, and a lead on fast-rising rpm
  { Sim.setup(); manual({ coolantC: 88 }); step(9000);
    const sum = (c) => c[0] + c[1] + c[2];
    const at = (rpm, ms) => { Sim.h.manual.rpm = rpm; Sim.h.manual.speedKmh = 60; step(ms || 400);
      const on = Sim.led.filter(c => sum(c) > 20);
      return { n: on.length, leds: Sim.led.map(c => c.slice()), max: Math.max(...Sim.led.map(sum)) }; };
    const r2 = at(2500), r4 = at(4000), r48 = at(4800), r58 = at(5800);
    const green = (c) => c[1] > c[0] * 2, yellow = (c) => c[0] > 40 && c[1] > c[0] * 0.3, orange = (c) => c[0] > 40 && c[1] < c[0] * 0.3 && c[1] > 0;
    const errs6k = [];
    if (r2.n !== 0) errs6k.push('2500: ' + r2.n + ' lit');
    if (r4.n !== 3 || !r4.leds.slice(0, 3).every(green)) errs6k.push('4000: ' + r4.n + ' lit, want 3 green');
    if (r48.n < 4 || r48.n > 5 || !green(r48.leds[0]) || !yellow(r48.leds[3]))   // a step jump may lead one LED errs6k.push('4800: ' + r48.n + ' lit, LED4 ' + r48.leds[3]);
    if (r58.n !== 7 || !orange(r58.leds[6]) || sum(r58.leds[7]) > 20) errs6k.push('5800: ' + r58.n + ' lit, LED7 ' + r58.leds[6]);
    const rS = at(6250, 120);
    if (rS.n !== 8 || !rS.leds.every(c => c[0] > 200 && c[1] < 10 && c[2] < 10) || rS.max <= r58.max) errs6k.push('shift: ' + rS.n + ' lit ' + rS.leds[0] + ' max ' + rS.max + ' vs ' + r58.max);
    let blue = false; for (let k = 0; k < 20; k++) { step(33); if (Sim.led.every(c => c[2] > 150 && c[0] < 20)) blue = true; }
    if (!blue) errs6k.push('no red/blue late flash');
    at(4500, 600);                                            // shifted: red clears
    if (Sim.led.some(c => sum(c) > 20 && c[0] > 200 && c[1] < 10) && Sim.led.filter(c => sum(c) > 20).length === 8) errs6k.push('red stuck after the shift');
    // lead: rpm climbing at ~2000 rpm/s turns red before the actual rpm reaches 6200
    let redAt = 0; Sim.h.manual.rpm = 4500; step(500);
    for (let r = 4500; r < 6400 && !redAt; r += 40) { Sim.h.manual.rpm = r; step(20); if (Sim.led.filter(c => sum(c) > 20 && c[0] > 200 && c[1] < 10).length === 8) redAt = r; }
    if (!redAt || redAt > 6100 || redAt < 5500) errs6k.push('lead: red at ' + redAt + ' rpm while climbing 2000 rpm/s');
    if (errs6k.length) fail('rev bar: ' + errs6k.join('; '));
    log.push('rev bar: 0/3/4/7 LEDs at 2.5k/4k/4.8k/5.8k (green, yellow, orange), all red full at shift, red/blue late, climbing: red at ' + redAt + ' rpm'); }
  // 6n) STORAGE page; deleting one run, picked runs, all runs
  { Sim.h.simRuns = undefined; Sim.setup(); manual(); step(6000);
    openSet(); tap('aDown'); tap('aDown'); tap('bDown'); tap('aDown'); tap('aDown'); tap('bDown'); step(200);   // RECORDING > STORAGE
    const st = U().s_store, stOk = SH().storageOpen() && st.fwKB === 672 && st.runs === 3;
    tap('aDown'); step(200); const stBack = !SH().storageOpen() && SH().settingsOpen();
    hold('aDown'); step(200);                                // back to the top list
    tap('bDown'); tap('bDown'); step(200);                  // RECORDING > VIEW RECORDINGS
    const items0 = SH().viewItems();                         // 3 runs + DELETE ALL
    tap('bDown'); step(200); hold('bDown'); step(200); hold('bDown'); step(300);   // open RUN 12, arm, confirm
    const one = Sim.FW.ui.runListCount() === 2 && SH().viewMode() === VIEW_LIST;
    hold('bDown'); tap('aDown'); hold('bDown'); step(200);   // pick both runs
    const items1 = SH().viewItems(), picked = SH().viewPickedCount();   // 2 runs + DELETE PICKED + DELETE ALL
    tap('aDown'); tap('bDown'); const armed = SH().viewArmed(); tap('bDown'); const undone = !SH().viewArmed();
    tap('bDown'); hold('bDown'); step(300);                  // DELETE PICKED: arm, confirm
    const none = Sim.FW.ui.runListCount() === 0 && SH().viewItems() === 0;
    Sim.h.simRuns = undefined; hold('aDown'); tap('bDown'); step(200);     // reload 3 runs
    for (let k = 0; k < 3; k++) tap('aDown'); tap('bDown'); hold('bDown'); step(300);   // DELETE ALL
    const all = Sim.FW.ui.runListCount() === 0;
    if (!stOk || !stBack) fail('STORAGE: open ' + stOk + ', back ' + stBack);
    if (items0 !== 4 || !one) fail('delete one run: items ' + items0 + ', deleted ' + one);
    if (items1 !== 4 || picked !== 2 || !armed || !undone || !none) fail('delete picked: items ' + items1 + ', picked ' + picked + ', armed ' + armed + ', undo ' + undone + ', gone ' + none);
    if (!all) fail('DELETE ALL left ' + Sim.FW.ui.runListCount() + ' runs');
    log.push('storage: flash chart opens/closes; runs deleted one / picked (2) / all, with arm + undo');
    both(900); Sim.h.simRuns = undefined; }
  // 6o) SETTINGS shutter (slides down / back up); BOOT SCREEN HONDA + TEST BOOT SCREEN; BOOT SCREEN NONE
  { Sim.h.store = {}; Sim.setup(); manual(); step(9000);
    Sim.io.bDown = true; step(700); const shutIn = U().s_shutMs !== 0 && U().s_shutDown;   // B hold fires at 600 ms
    Sim.io.bDown = false; step(400); const shutDone = U().s_shutMs === 0 && SH().settingsOpen();
    for (let k = 0; k < 4; k++) tap('aDown'); tap('bDown');                // SYSTEM
    for (let k = 0; k < 3; k++) tap('aDown'); tap('bDown'); step(100);     // BOOT SCREEN: DUTTA -> HONDA
    const honda = ST().value(S_BOOTANIM) === BOOT_HONDA;
    tap('aDown'); tap('bDown'); step(200);                                  // TEST BOOT SCREEN
    const testing = !SH().settingsOpen() && U().s_card && !U().s_splash;   // the coral card, no particles
    step(4200); const notYet = !SH().settingsOpen();
    step(2000); const back = SH().settingsOpen() && SH().section() === SEC_SYS && SH().rowAt(SEC_SYS, SH().selected()) === ROW_BOOTTEST;
    both(900); step(60); const shutOut = U().s_shutMs !== 0 && !U().s_shutDown; step(400);
    Sim.setup(); step(200); const bootHonda = U().s_card && !U().s_splash;
    Sim.h.store.bootanim = BOOT_NONE; Sim.setup(); step(100);
    const plain = !U().s_splash && U().s_brickCount > 0 && !U().s_blLive;
    step(2100); const lit = U().s_blLive;
    // HONDA SYNC: dark until the head unit's logo (5.8 s), out/in with its animation (19.4 s), out with Android (32.7 s)
    Sim.h.store.bootanim = BOOT_HSYNC; Sim.setup(); step(3000);
    const hsDark = U().s_card && U().s_cardSync && U().s_cardA === 0 && __simBacklight === 0;
    step(2500); const hsOn = U().s_cardA > 0.9 && __simBacklight > 0;
    step(12600); const hsDip = U().s_cardA < 0.8;
    step(1500); const hsBack = U().s_cardA > 0.95 && U().s_card;
    step(12200); const hsHeld = U().s_card;
    step(1200); const hsDone = !U().s_card;
    Sim.setup(); step(8000); tap('aDown'); step(500); const hsSkip = !U().s_card;
    if (!hsDark || !hsOn || !hsDip || !hsBack || !hsHeld || !hsDone || !hsSkip)
      fail('HONDA SYNC: dark ' + hsDark + ', on 7 s ' + hsOn + ', dip 19.6 s ' + hsDip + ', back ' + hsBack + ', held to 32.7 s ' + hsHeld + ', cards ' + hsDone + ', button skip ' + hsSkip);
    log.push('HONDA SYNC: dark to 5.8 s, card dips with the head unit at 19.4 s, held to 32.7 s, then the cards; a button skips');
    if (!shutIn || !shutDone || !shutOut) fail('SETTINGS shutter: down ' + shutIn + ', done ' + shutDone + ', up ' + shutOut);
    if (!honda || !testing || !notYet || !back) fail('TEST BOOT SCREEN: HONDA ' + honda + ', playing ' + testing + ', not back early ' + notYet + ', back on its row ' + back);
    if (!bootHonda) fail('BOOT SCREEN HONDA not used at power-on');
    if (!plain || !lit) fail('BOOT SCREEN NONE: cards at once ' + plain + ', backlight up in ~1.8 s ' + lit);
    log.push('boot screens: shutter down/up; HONDA card via TEST BOOT SCREEN, back on its row after; NONE ramps in 1.8 s');
    Sim.h.store = {}; }
  // 6m) SYSTEM > SOURCE QR: B shows the repo QR, any button goes back to the list
  { Sim.setup(); manual(); step(6000);
    openSet(); for (let k = 0; k < 4; k++) tap('aDown'); tap('bDown'); tap('aDown');   // SYSTEM > SOURCE QR
    tap('bDown'); step(200); const shown = SH().qrOpen() && SH().settingsOpen();
    tap('aDown'); step(200); const back = !SH().qrOpen() && SH().settingsOpen();
    if (!shown || !back) fail('SOURCE QR: shown ' + shown + ', back to the list ' + back);
    log.push('SOURCE QR: B shows the repo QR (' + kRepoQrSize + 'x' + kRepoQrSize + '), A goes back'); both(900); }
  // 6l) feature tour: one ~30 s loop: boot, pull to 3rd, two hard turns, descent, coolant 108 note, then loops
  { Sim.h.store = {}; Sim.startTour(); const gears = new Set(); let left = 0, right = 0, desc = false, hot = false, restarts = 0, lastT = 0, cooked = false;
    for (let i = 0; i < 330; i++) { step(100); const t = Sim.tourT(); if (t < lastT) restarts++; lastT = t;
      const d = Sim.FW.Telemetry.snapshot(); gears.add(I().gear); left = Math.max(left, d.latG); right = Math.min(right, d.latG);
      if (I().gradePct < -5) desc = true; if (I().msgs.some(m => m.active && /COOLANT/.test(m.text))) hot = true; if (SH().cookedDialogOpen()) cooked = true; }
    if (![1, 2, 3].every(g => gears.has(g)) || left < 0.5 || right > -0.5 || !desc || !hot || cooked || restarts < 1)
      fail('tour: gears ' + [...gears] + ', turns ' + left.toFixed(2) + '/' + right.toFixed(2) + ', descent ' + desc + ', coolant note ' + hot + ', cooked ' + cooked + ', restarts ' + restarts);
    log.push('tour: gears 1-3, two turns (' + left.toFixed(2) + ' / ' + right.toFixed(2) + ' g), descent, coolant note, looped ' + restarts + 'x'); }
  Sim.h.source = 'demo';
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
