// node test_diag.mjs — synthetic sessions for diag.js; asserts the top verdict of each.
import { diagnose, TESTS, GEARS, checkConditions } from './diag.js';

const DT = 200; // ms, ~5 Hz
const R = GEARS.map((g) => g.rpmPerKmh); // rpm per km/h, 1st..5th
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const noise = (a) => (rnd() * 2 - 1) * a;

// Fault knobs; healthy defaults.
const HEALTHY = {
  baro: 100, mapOffset: 0, ectWarm: 88, ectCruise: 88, ectPlateau: 88, coldMinutes: 12,
  idleRpm: 750, huntAmp: 0, idleMap: 30, idleTrim: [0, 4], offTrim: [0, 4], allTrim: null,
  o2: 'healthy', slip: 0,
};

function build(over = {}) {
  const P = { ...HEALTHY, ...over };
  const samples = []; let t = 0, k = 0;
  const o2healthy = (tau) => (Math.sin(2 * Math.PI * 1.3 * tau) > 0 ? 0.75 : 0.15) + noise(0.04);
  const o2lazy = (tau) => 0.475 + 0.17 * Math.sin(2 * Math.PI * tau / 10) + noise(0.01);
  const o2 = (tau) => (P.o2 === 'lazy' ? o2lazy(tau) : o2healthy(tau));
  function push(step, s) {
    const slow = k++ % 2 === 0; // trims, O2, temps at ~2.5 Hz
    const trimPair = P.allTrim || (s.kmh === 0 && s.rpm < 1100 ? P.idleTrim : P.offTrim);
    const map = s.map != null ? Math.round(s.map + P.mapOffset) : null;
    const smp = {
      t, rpm: s.rpm != null ? Math.round(s.rpm) : null, kmh: s.kmh != null ? Math.round(s.kmh) : null, map,
      tps: s.tps ?? 1, load: s.load ?? 25, ect: slow ? s.ect : null, iat: slow ? (s.iat ?? 32) : null,
      stft: slow && s.cl !== false ? +(trimPair[0] + noise(2)).toFixed(1) : null,
      ltft: slow && s.cl !== false ? trimPair[1] : null,
      o2a: slow ? +(s.o2a ?? 0.45).toFixed(3) : null, o2b: slow ? +(s.o2b ?? 0.68 + noise(0.02)).toFixed(3) : null,
      adv: s.adv ?? 10, v: s.rpm > 0 ? 14.2 : 12.5, fss: s.fss ?? 2, mil: 0, dtc: 0,
      fuel: s.fuel ?? (s.rpm > 0 ? +(s.rpm * (map ?? 30) * 2.6e-5).toFixed(3) : 0),
      baro: P.baro + noise(0.1), step,
    };
    samples.push(smp); t += DT;
  }
  const run = (step, secs, fn) => { for (let tau = 0; tau < secs; tau += DT / 1000) push(step, fn(tau)); };
  const hunt = (tau) => P.huntAmp * Math.sin(2 * Math.PI * 0.4 * tau) + noise(10);
  const warm = P.ectWarm;

  run('koeo', 30, () => ({ rpm: 0, kmh: 0, map: P.baro, ect: 24, iat: 25, tps: 0, load: 0, fss: 0, o2a: 0.45, o2b: 0.45, fuel: 0 }));
  run('cold_start', P.coldMinutes * 60, (tau) => {
    const ect = P.ectPlateau >= 85 ? 25 + 63 * Math.min(1, tau / 600) : 25 + (P.ectPlateau - 25) * (1 - Math.exp(-tau / 240));
    const cl = tau > 60;
    return { rpm: Math.max(P.idleRpm, 1300 - tau * 2) + noise(10), kmh: 0, map: P.idleMap + 3, ect, iat: 28, fss: cl ? 2 : 1, cl, o2a: cl ? o2(tau) : 0.45 };
  });
  run('warm_idle', 180, (tau) => ({ rpm: P.idleRpm + hunt(tau), kmh: 0, map: P.idleMap + noise(0.5) + (P.huntAmp ? P.huntAmp / 40 * Math.sin(2 * Math.PI * 0.4 * tau) : 0), load: 22, ect: warm, o2a: o2(tau) }));
  run('idle_ac', 120, (tau) => ({ rpm: P.idleRpm + 50 + hunt(tau), kmh: 0, map: P.idleMap + 6, load: 28, ect: warm, o2a: o2(tau) }));
  run('hold_2500', 60, (tau) => ({ rpm: 2500 + noise(20), kmh: 0, map: 22, load: 18, tps: 6, ect: warm, o2a: o2(tau), adv: 30 }));
  const cruise = (kmh, gear, map, load) => (tau) => ({ rpm: kmh * R[gear - 1], kmh: kmh + noise(0.6), map, load, tps: 12, ect: P.ectCruise, adv: 30, o2a: o2(tau) });
  run('cruise_40', 60, cruise(40, 4, 38, 35));
  run('cruise_60', 90, cruise(60, 5, 42, 40));
  run('cruise_80', 90, cruise(80, 5, 50, 48));
  run('pull_gentle', 10, (tau) => { const rpm = 1500 + 250 * tau; return { rpm, kmh: rpm / R[2], map: 70, load: 60 + tau, tps: 35, adv: 15 + 1.5 * tau, ect: warm, o2a: o2(tau) }; });
  run('pull_wot', 6, (tau) => { const rpm = 2000 + 580 * tau; return { rpm, kmh: rpm / R[2], map: P.baro - 4, load: 95, tps: 95, adv: 12 + 2 * tau, ect: warm, fss: 4, o2a: 0.85 }; });
  run('decel_cut', 10, (tau) => { const rpm = 2400 - 90 * tau; return { rpm, kmh: rpm / R[3], map: 18, load: 5, tps: 0, ect: warm, fss: 4, o2a: 0.05, fuel: 0 }; });
  for (const [gear, v0] of [[4, 40], [5, 50]]) {
    const ref = R[gear - 1];
    run('clutch_slip', 5, (tau) => ({ rpm: v0 * ref, kmh: v0 + noise(0.4), map: 40, load: 35, tps: 14, ect: warm, adv: 30, o2a: o2(tau) }));
    let kmh = v0;
    run('clutch_slip', 6, (tau) => {
      kmh += gear === 4 ? 0.6 : 0.4;
      const s = P.slip ? P.slip * Math.min(1, tau / 1.5) : 0; // slip builds as torque rises
      return { rpm: kmh * ref * (1 + s), kmh, map: P.baro - 4, load: 95, tps: 95, ect: warm, fss: 4, adv: 20, o2a: 0.85 };
    });
  }
  // city: 7 cycles of 20 s idle, 20 s pull-away, 80 s cruise, 10 s coast
  for (let c = 0; c < 7; c++) {
    run('city_drive', 20, (tau) => ({ rpm: P.idleRpm + hunt(tau), kmh: 0, map: P.idleMap, ect: P.ectCruise, o2a: o2(tau) }));
    run('city_drive', 20, (tau) => { const kmh = 5 + 35 * tau / 20; return { rpm: Math.max(1100, kmh * R[2]), kmh, map: 55, load: 50, tps: 25, ect: P.ectCruise, adv: 22, o2a: o2(tau) }; });
    run('city_drive', 80, (tau) => ({ rpm: 40 * R[3], kmh: 40 + noise(0.6), map: 38, load: 35, tps: 12, ect: P.ectCruise, adv: 30, o2a: o2(tau) }));
    run('city_drive', 10, (tau) => { const kmh = 40 - 3 * tau; return { rpm: kmh * R[3], kmh, map: 18, load: 5, tps: 0, ect: P.ectCruise, fss: 4, o2a: 0.05, fuel: 0 }; });
  }
  return { samples, dtcs: [], meta: {} };
}

// ── cases ────────────────────────────────────────────────────────────────────
const CASES = [
  { name: 'healthy', session: build(), expect: null },
  { name: 'stuck-open thermostat', session: build({ ectPlateau: 70, ectWarm: 72, ectCruise: 63, coldMinutes: 16 }), expect: 'thermostat' },
  { name: 'vacuum leak', session: build({ idleTrim: [6, 12], offTrim: [1, 5], idleMap: 39, idleRpm: 850, huntAmp: 80 }), expect: 'vacuum_leak' },
  { name: 'lazy upstream O2', session: build({ o2: 'lazy' }), expect: 'o2_upstream' },
  { name: 'clutch slip', session: build({ slip: 0.08 }), expect: 'clutch_slip' },
  { name: 'rich from high-reading MAP', session: build({ mapOffset: 8, allTrim: [-6, -10] }), expect: 'map_sensor' },
];

let fail = 0;
const VERDICTS = new Set(['likely', 'suspect', 'ok', 'insufficient']);
function assert(cond, msg) { if (!cond) { fail++; console.log('  FAIL: ' + msg); } }

// contract sanity
assert(Array.isArray(TESTS) && TESTS.every((x) => x.id && x.title && x.instructions && x.minDurationS > 0 && typeof x.conditions === 'object'), 'TESTS shape');
assert(checkConditions({ ect: 85, kmh: 0, rpm: 800 }, TESTS.find((x) => x.id === 'warm_idle').conditions).ok, 'checkConditions pass');
assert(!checkConditions({ ect: 60, kmh: 0, rpm: null }, TESTS.find((x) => x.id === 'warm_idle').conditions).ok, 'checkConditions fail');
const empty = diagnose({ samples: [], dtcs: null, meta: {} });
assert(empty.length > 0 && empty.every((r) => r.verdict === 'insufficient'), 'empty session -> all insufficient');
const nulls = diagnose({ samples: build().samples.map((s) => ({ t: s.t, step: s.step, rpm: null, kmh: null, map: null })), dtcs: [], meta: {} });
assert(nulls.every((r) => r.verdict === 'insufficient' || r.id === 'dtc'), 'null fields -> insufficient');

for (const c of CASES) {
  const out = diagnose(c.session);
  console.log(`\n== ${c.name} (${c.session.samples.length} samples)`);
  for (const r of out.filter((r) => r.verdict !== 'insufficient').slice(0, 5)) console.log(`  ${r.verdict.padEnd(8)} ${r.confidence.toFixed(2)}  ${r.id}: ${r.evidence.slice(0, 2).join(' | ')}`);
  const ins = out.filter((r) => r.verdict === 'insufficient').map((r) => r.id);
  if (ins.length) console.log(`  insufficient: ${ins.join(', ')}`);
  for (const r of out) assert(VERDICTS.has(r.verdict) && r.confidence >= 0 && r.confidence <= 1 && Array.isArray(r.evidence) && typeof r.nextStep === 'string', `${c.name}: result shape ${r.id}`);
  if (c.expect) {
    assert(out[0].id === c.expect && out[0].verdict === 'likely', `${c.name}: expected top '${c.expect}' likely, got '${out[0].id}' ${out[0].verdict}`);
  } else {
    const flagged = out.filter((r) => r.verdict === 'likely' || r.verdict === 'suspect');
    assert(flagged.length === 0, `healthy: unexpected flags ${flagged.map((r) => `${r.id}(${r.verdict}) ${r.evidence.join(' | ')}`).join('; ')}`);
  }
}
console.log(fail ? `\n${fail} assertion(s) failed` : '\nALL PASS');
process.exit(fail ? 1 : 0);
