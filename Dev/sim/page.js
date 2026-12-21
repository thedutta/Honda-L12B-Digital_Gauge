// ─────────────────────────────────────────────────────────────────────────────
//  page.js — DOM glue: drives Sim (sim_main.js) in real time, buttons/keys,
//  LED dots, side panel. No firmware logic lives here.
// ─────────────────────────────────────────────────────────────────────────────
{
  const $ = (id) => document.getElementById(id);
  const B = SIM_BUILD;
  const ename = (en, v) => (Object.keys(en).find((k) => en[k] === v) || String(v));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  $('buildinfo').textContent = `Modules ${B.modules.join(', ')} transpiled from the firmware · built ${B.builtAt} · src ${B.srcHash} · SPI ${(B.spiHz / 1e6).toFixed(0)} MHz`;

  // warnings
  const warnList = $('warns');
  const addWarn = (w) => { const li = document.createElement('li'); li.textContent = w; warnList.append(li); };
  B.warnings.forEach(addWarn);
  if (!B.warnings.length) addWarn('none at build time');
  window.onSimWarn = (w) => addWarn('runtime: ' + w);
  __simWarnings.forEach((w) => addWarn('runtime: ' + w));

  // ── photo rig geometry ──
  // Measured on Media/CGG.jpeg (original 1206x1060 px) and shifted by the crop origin used by
  // assets/make_photo.py (CROP x0 400, y0 150), so these are pixels of assets/gauge_photo.jpg (660x750).
  const OX = 400, OY = 150, P = (x, y) => [x - OX, y - OY];
  const GEO = {
    screen: [P(532.7, 548.1), P(812.2, 540.6), P(807.0, 753.7), P(529.6, 752.2)],   // lit area TL TR BR BL
    ledX: [566.0, 602.0, 637.5, 673.5, 710.0, 747.5, 784.5, 822.5].map((x) => x - OX),  // slit centres
    ledTop: 780 - OY, ledBot: 830 - OY, ledDrop: 0.55,      // slit top/bottom; the right end sits ~4 px lower
    btnA: { c: P(819, 340), w: 58, h: 66, rot: -20 },       // larger, upper right
    btnB: { c: P(799, 399.5), w: 45, h: 39, rot: -12 },     // smaller, lower left of A
  };
  // Homography mapping the 320x240 canvas rect onto the measured quad -> CSS matrix3d.
  function quadMatrix(w, h, q) {
    const src = [[0, 0], [w, 0], [w, h], [0, h]], A = [], bv = [];
    src.forEach(([x, y], i) => {
      const [u, v] = q[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); bv.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); bv.push(v);
    });
    for (let c = 0; c < 8; c++) {                     // Gauss-Jordan with partial pivoting
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [bv[c], bv[p]] = [bv[p], bv[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        bv[r] -= f * bv[c];
      }
    }
    const [a, b, c, d, e, f, g, hh] = bv.map((v, i) => v / A[i][i]);
    return `matrix3d(${[a, d, 0, g, b, e, 0, hh, 0, 0, 1, 0, c, f, 0, 1].map((n) => +n.toFixed(9)).join(',')})`;
  }
  const scr = quadMatrix(320, 240, GEO.screen);
  $('tft').style.transform = scr; $('glass').style.transform = scr;
  for (const [id, g] of [['btnA', GEO.btnA], ['btnB', GEO.btnB]]) {
    Object.assign($(id).style, { left: g.c[0] - g.w / 2 + 'px', top: g.c[1] - g.h / 2 + 'px', width: g.w + 'px', height: g.h + 'px', transform: `rotate(${g.rot}deg)` });
    $(id).dataset.rot = g.rot;
  }
  Object.assign($('tagA').style, { left: GEO.btnA.c[0] + 40 + 'px', top: GEO.btnA.c[1] - 10 + 'px' });
  Object.assign($('tagB').style, { right: 660 - GEO.btnB.c[0] + 34 + 'px', top: GEO.btnB.c[1] - 8 + 'px' });
  // scale the whole stage (photo + overlays) as one unit
  const rig = $('rig'), stage = $('stage');
  const fit = () => { stage.style.transform = `scale(${rig.clientWidth / 660})`; };
  new ResizeObserver(fit).observe(rig); fit();

  // ── LED slits ──
  const ledEls = [];
  for (let i = 0; i < WS2812_COUNT; i++) {
    const e = document.createElement('div'); e.className = 'slit';
    const x = GEO.ledX[Math.min(i, GEO.ledX.length - 1)], dy = i * GEO.ledDrop;
    Object.assign(e.style, { left: x - 7.5 + 'px', top: GEO.ledTop + dy + 'px', height: GEO.ledBot - GEO.ledTop + 'px' });
    $('leds').append(e); ledEls.push(e);
  }
  // Display boost: firmware PWM is linear and capped at LED_MAX_PERCEIVED (40 % L*). Map back to perceived
  // brightness and normalise by the cap so a full-cap LED shows at full colour on a monitor.
  function boost(rgb) {
    const m = Math.max(rgb[0], rgb[1], rgb[2]);
    if (m <= 0) return null;
    const Y = m / 255, L = Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y;
    const p = Math.min(1, (L / 100) / LED_MAX_PERCEIVED);
    return { c: `rgb(${rgb.map((c) => Math.round(c / m * 255 * p)).join(',')})`, core: `rgba(255,255,255,${(0.85 * p).toFixed(2)})`, p };
  }
  const lastLed = [];
  function drawLeds() {
    const led = Sim.led; if (!led) return;
    ledEls.forEach((e, i) => {
      const key = led[i].join(','); if (lastLed[i] === key) return; lastLed[i] = key;
      const b = boost(led[i]);
      e.classList.toggle('on', !!b);
      e.title = `LED ${i + 1}: PWM ${key}`;
      if (!b) return;
      // diffuser look from the photo: hot near-white upper core fading to the LED colour at the bottom
      e.style.background = `linear-gradient(to bottom, ${b.c} 0%, ${b.core} 12%, ${b.core} 50%, ${b.c} 85%, ${b.c} 100%)`;
      e.style.boxShadow = `0 0 6px 1px ${b.c}, 0 0 18px 5px ${b.c.replace('rgb', 'rgba').replace(')', ',0.35)')}`;
    });
  }

  // ── buttons: pointer + keys feed raw states into inputs.pollRaw via Sim.io ──
  const setBtn = (k, down) => {
    Sim.io[k] = down;
    const el = $(k === 'aDown' ? 'btnA' : 'btnB');
    el.classList.toggle('down', down);
    el.style.transform = `rotate(${el.dataset.rot}deg)${down ? ' scale(0.94)' : ''}`;
  };
  for (const [id, k] of [['btnA', 'aDown'], ['btnB', 'bDown']]) {
    const el = $(id);
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); setBtn(k, true); e.preventDefault(); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => setBtn(k, false));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); setBtn(k, true); } });
    el.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') setBtn(k, false); });
  }
  const keyMap = (e) => (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') ? 'aDown' : (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') ? 'bDown' : null;
  const typing = (e) => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox';
  document.addEventListener('keydown', (e) => { const k = keyMap(e); if (!k || typing(e)) return; e.preventDefault(); if (!e.repeat) setBtn(k, true); });
  document.addEventListener('keyup', (e) => { const k = keyMap(e); if (k) setBtn(k, false); });
  window.addEventListener('blur', () => { setBtn('aDown', false); setBtn('bDown', false); });
  // ── firmware controls ──
  $('power').onclick = () => { try { Sim.setup(); } catch (e) { simError('setup: ' + (e.stack || e.message)); } };
  $('strict').onchange = (e) => { window.SIM_STRICT_GLYPHS = e.target.checked; };
  window.SIM_STRICT_GLYPHS = true;

  // ── telemetry source ──
  const setSource = (m) => { Sim.h.source = m; for (const [id, k] of [['mTour', 'tour'], ['mDemo', 'demo'], ['mManual', 'manual']]) $(id).setAttribute('aria-pressed', m === k); $('sliders').hidden = m !== 'manual';
    if (m !== 'tour') { Sim.io.aDown = false; Sim.io.bDown = false; } };
  $('mDemo').onclick = () => setSource('demo'); $('mManual').onclick = () => setSource('manual');
  $('mTour').onclick = () => { try { Sim.startTour(); } catch (e) { simError('tour: ' + (e.stack || e.message)); } setSource('tour'); };
  $('scen').innerHTML = Object.entries(Sim.SCENARIOS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
  $('go').onclick = () => { Sim.jump($('scen').value); setSource('demo'); };
  $('faults').innerHTML = Object.entries(Sim.FAULTS).map(([k, f]) => `<button class="fault" data-f="${k}" aria-pressed="false" title="${esc(f.note || '')}">${esc(f.label)}</button>`).join('');
  $('faults').onclick = (e) => {
    const b = e.target.closest('button[data-f]'); if (!b) return;
    const f = b.dataset.f, on = !Sim.h.faults.has(f);
    on ? Sim.h.faults.add(f) : Sim.h.faults.delete(f); b.setAttribute('aria-pressed', on);
  };
  const SL = [['rpm', 0, 7200, 10], ['speedKmh', 0, 180, 1], ['throttlePct', 0, 100, 1], ['loadPct', 0, 100, 1], ['mapKpa', 15, 110, 1],
    ['coolantC', -10, 125, 1], ['iatC', -10, 80, 1], ['timingAdv', -10, 45, 0.5], ['stftPct', -25, 25, 0.5], ['ltftPct', -25, 25, 0.5],
    ['batteryV', 9, 16, 0.05], ['o2UpV', 0, 1, 0.01], ['o2DownV', 0, 1, 0.01], ['fuelSys', 0, 16, 1], ['dtcCount', 0, 9, 1],
    ['latG', -1.2, 1.2, 0.01], ['longG', -1.2, 1.2, 0.01], ['yawDps', -60, 60, 1], ['cabinC', -5, 60, 1], ['baroKpa', 70, 105, 0.1], ['humidityPct', 0, 100, 1]];
  const m = Sim.h.manual;
  $('sliders').innerHTML = SL.map(([k, a, b, s]) => `<label class="sl"><span>${k}</span><input type="range" id="s_${k}" min="${a}" max="${b}" step="${s}" value="${m[k]}"><output id="o_${k}">${m[k]}</output></label>`).join('')
    + '<label class="chk"><input type="checkbox" id="s_mil"> mil</label><label class="chk"><input type="checkbox" id="s_canOk" checked> canOk</label>'
    + '<p class="muted" style="grid-column:1/-1;margin:4px 0 0">fuelSys: 1 open-loop cold, 2 closed loop, 4 open-loop load/decel, 8/16 fault.</p>';
  SL.forEach(([k]) => { $('s_' + k).oninput = (e) => { m[k] = +e.target.value; $('o_' + k).textContent = e.target.value; }; });
  $('s_mil').onchange = (e) => { m.mil = e.target.checked; };
  $('s_canOk').onchange = (e) => { m.canOk = e.target.checked; };

  // ── panel ──
  const fmt = (v) => typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(Math.abs(v) < 10 ? 2 : 1)) : String(v);
  $('tele').innerHTML = B.telemetryFields.map((f) => `<div><span>${f.name}</span><b id="t_${f.name}"></b></div>`).join('');
  const SEVC = { SEV_INFO: '#8a8a88', SEV_TIP: '#6fc3d0', SEV_ADV: '#e8c547', SEV_WARN: '#f08a3c', SEV_CRIT: '#f0483e', SEV_NONE: '#444' };
  function panel() {
    const FW = Sim.FW; if (!FW) return;
    const I = FW.insights.state(), d = Sim.h.d || FW.Telemetry.snapshot(), now = millis();
    $('stPreset').textContent = ename(__enum_Preset, FW.ui.preset()).replace('PRESET_', '');
    $('stSmart').textContent = FW.shell.lit() ? (FW.settings.value(S_AUTOON) ? 'auto start' : 'peek ' + Math.ceil(FW.shell.peekLeftMs() / 1000) + ' s') : 'dark';
    $('stLed').textContent = ename(__enum_LedMode, FW.revled.mode()).replace('LED_', '') + (FW.revled.calm() ? ' (calm)' : '');
    $('stEv').textContent = Sim.h.eventLog[0] || '—';
    const fr = Sim.h.stats.frames;
    if (fr.length) {
      const px = fr.reduce((a, f) => a + f.px, 0) / fr.length, pu = fr.reduce((a, f) => a + f.pushes, 0) / fr.length;
      const ms = px * 16 / B.spiHz * 1000;
      $('spi').textContent = `${pu.toFixed(1)} strips/frame ≈ ${ms.toFixed(0)} ms SPI`;
      $('spi').title = `Average over the last ${fr.length} UI frames. Only strips actually pushed (320x40 each) and fillScreen count. UI frame budget is ${UI_FRAME_MS} ms.`;
    }
    $('clock').textContent = `millis() ${(now / 1000).toFixed(1)} s · gauge ${FW.shell.lit() ? 'lit' : 'dark'}${FW.shell.settingsOpen() ? ' · SETTINGS' : ''} · backlight ${__simBacklight}/255${FW.ui.inSplash(now) ? ' · splash' : ''}`;
    $('phase').textContent = Sim.h.source === 'tour' ? `Feature tour t = ${Sim.tourT().toFixed(1)} s of ${Sim.TOUR_S} · ${Sim.tourPhase(Sim.tourT())} (it presses A / B itself)`
      : Sim.h.source === 'demo' ? `Demo t = ${Sim.demoT().toFixed(1)} s of 106 · ${Sim.demoPhase(Sim.demoT())}` : 'Manual sliders → Telemetry.writeEngine/Imu/Env each loop';
    // scores
    const hero = ename(__enum_Focus, I.focus);
    $('scores').innerHTML = [['twisty', 'FOCUS_GFORCE'], ['hill', 'FOCUS_INCLINE'], ['thermal', 'FOCUS_TEMPS'], ['econ', 'FOCUS_FUEL']].map(([k, f]) =>
      `<div class="score${hero === f ? ' hero' : ''}"><span>${k}</span><i><b style="width:${Math.round(I[k] * 100)}%"></b></i><span>${I[k].toFixed(2)}</span></div>`).join('')
      + `<p class="muted" style="margin:4px 0 0">Focus: <b>${hero.replace('FOCUS_', '')}</b> (hero above 0.6, holds 4 s, releases after 3 s below 0.35)</p>`;
    const cand = FW.insights.__vars.s_candGear;
    const rows = [['gear', I.gear || '–'], ['candidate', cand || '–'], ['gearFit', I.gearFit], ['lambda', ename(__enum_LambdaState, I.lambda).replace('LAM_', '')],
      ['lambdaEst', I.lambdaEst], ['fuelLph', I.fuelLph], ['kmplInst', I.kmplInst], ['kmplTrip', I.kmplTrip], ['tripKm', I.tripKm],
      ['accelG', I.accelG], ['gradePct', I.gradePct], ['powerHp', I.powerHp], ['peakPowerHp', I.peakPowerHp], ['peakLatG', I.peakLatG],
      ['peakLongG', I.peakLongG], ['zeroTo100s', I.zeroTo100s], ['warmth', I.warmth], ['shiftRpm', I.shiftRpm], ['running', I.running], ['runSeconds', I.runSeconds]];
    $('ins').innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${esc(fmt(v))}</b></div>`).join('');
    // messages: every rule slot, with pending hold timers
    const on = FW.insights.__vars.s_condOnMs;
    $('msgHint').textContent = `${I.activeCount} shown`;
    $('msgs').innerHTML = I.msgs.map((mm, i) => {
      const id = ename(__enum_MsgId, i).replace('MSG_', ''), sev = ename(__enum_Severity, mm.sev);
      const pending = !mm.active && on && on[i] ? `pending ${((now - on[i]) / 1000).toFixed(0)} s` : '';
      const state = mm.active ? (mm.acked ? 'acked' : (I.topMsg === i ? 'TOP' : 'active')) : pending;
      return `<li class="${mm.active ? '' : 'off'}${I.topMsg === i ? ' top' : ''}"><i style="background:${mm.active ? SEVC[sev] : '#2a2d32'}"></i><span>${esc(mm.active ? mm.text : id)}</span><span class="muted">${esc(state)}</span></li>`;
    }).join('');
    for (const f of B.telemetryFields) { const e = $('t_' + f.name); if (e) e.textContent = fmt(d[f.name]); }
  }

  // ── real-time driver ──
  const canvas = $('tft');
  let last = performance.now();
  function frame(t) {
    const dt = Math.min(100, t - last); last = t;
    if (!$('pause').checked && Sim.FW) {
      try { Sim.run(dt * +$('speed').value); } catch (e) { simError('loop: ' + (e.stack || e.message)); }
    }
    drawLeds();
    canvas.style.filter = `brightness(${Math.min(1, __simBacklight / BL_DEFAULT_LEVEL)})`;   // ledc backlight duty
    requestAnimationFrame(frame);
  }
  try { Sim.setup(); } catch (e) { simError('setup: ' + (e.stack || e.message)); }
  requestAnimationFrame(frame);
  setInterval(() => { try { panel(); } catch (e) { simError('panel: ' + e.message); } }, 150);
}
