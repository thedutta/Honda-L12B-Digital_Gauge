// Pure data functions (no DOM) shared by the app and the Node test (test_parse.mjs).

// ── CRC-32/IEEE (zlib.crc32) ────────────────────────────────────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(bytes, crc = 0) {
  let c = (crc ^ 0xFFFFFFFF) >>> 0;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
export const hex8 = (n) => (n >>> 0).toString(16).padStart(8, '0');

// ── rNNNN.bin (docs/RECORDING.md, format 1) ─────────────────────────────────
export const RUN_FIELDS = ['t', 'rpm', 'kmh', 'latG', 'longG', 'yaw', 'tps', 'load', 'map', 'ect', 'iat',
  'gear', 'hp', 'grade', 'fuel', 'adv', 'canOk', 'imuOk', 'live', 'running'];

export function parseRunBin(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8.length < 16) throw new Error('file too short for a header');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const magic = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
  if (magic !== 'BRR1') throw new Error(`bad magic "${magic}" (expected BRR1)`);
  const version = dv.getUint16(4, true), sampleSize = dv.getUint16(6, true), run = dv.getUint16(8, true);
  if (sampleSize < 28) throw new Error(`sampleSize ${sampleSize} < 28`);
  const body = u8.length - 16;
  const n = Math.floor(body / sampleSize);
  const torn = body - n * sampleSize;
  const cols = {};
  for (const f of RUN_FIELDS) cols[f] = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const o = 16 + i * sampleSize;
    const flags = u8[o + 27];
    cols.t[i] = dv.getUint32(o, true);
    cols.rpm[i] = dv.getUint16(o + 4, true);
    cols.kmh[i] = dv.getUint16(o + 6, true) / 10;
    cols.latG[i] = dv.getInt16(o + 8, true) / 1000;
    cols.longG[i] = dv.getInt16(o + 10, true) / 1000;
    cols.yaw[i] = dv.getInt16(o + 12, true) / 10;
    cols.tps[i] = u8[o + 14];
    cols.load[i] = u8[o + 15];
    cols.map[i] = u8[o + 16];
    cols.ect[i] = u8[o + 17] - 40;
    cols.iat[i] = u8[o + 18] - 40;
    cols.gear[i] = u8[o + 19];
    cols.hp[i] = dv.getUint16(o + 20, true) / 10;
    cols.grade[i] = dv.getInt16(o + 22, true) / 10;
    cols.fuel[i] = dv.getUint16(o + 24, true) / 100;
    cols.adv[i] = (u8[o + 26] - 128) / 2;
    cols.canOk[i] = flags & 1 ? 1 : 0;
    cols.imuOk[i] = flags & 2 ? 1 : 0;
    cols.live[i] = flags & 4 ? 1 : 0;
    cols.running[i] = flags & 8 ? 1 : 0;
  }
  // Blank engine fields without CAN and IMU fields without IMU (NaN = gap in charts).
  const ENG = ['rpm', 'tps', 'load', 'map', 'ect', 'iat', 'hp', 'fuel', 'adv'];
  const IMU = ['latG', 'longG', 'yaw', 'grade'];
  for (let i = 0; i < n; i++) {
    if (!cols.canOk[i]) for (const f of ENG) cols[f][i] = NaN;
    if (!cols.imuOk[i]) for (const f of IMU) cols[f][i] = NaN;
  }
  return { magic, version, sampleSize, run, count: n, tornBytes: torn, cols };
}

// ── Economy: distance from speed, fuel from L/h, split idle / city / cruise ──
// Interval i→i+1 uses the mean of both ends; gaps > 1 s are not integrated
// (same rule as the firmware summary). Class by mean speed:
// idle < 3 km/h, city < 40 km/h, cruise ≥ 40 km/h.
export function economy(t /*ms*/, kmh, fuelLph, opts = {}) {
  const gapMs = opts.gapMs ?? 1000;
  const mk = () => ({ km: 0, L: 0, s: 0 });
  const r = { all: mk(), idle: mk(), city: mk(), cruise: mk(), fuelSamples: 0 };
  for (let i = 1; i < t.length; i++) {
    const dt = t[i] - t[i - 1];
    if (!(dt > 0) || dt > gapMs) continue;
    const v0 = kmh[i - 1], v1 = kmh[i];
    if (!Number.isFinite(v0) || !Number.isFinite(v1)) continue;
    const v = (v0 + v1) / 2, h = dt / 3600000;
    const km = v * h;
    const f0 = fuelLph[i - 1], f1 = fuelLph[i];
    const L = Number.isFinite(f0) && Number.isFinite(f1) ? ((f0 + f1) / 2) * h : 0;
    if (L > 0) r.fuelSamples++;
    const cls = v < 3 ? r.idle : v < 40 ? r.city : r.cruise;
    for (const b of [r.all, cls]) { b.km += km; b.L += L; b.s += dt / 1000; }
  }
  for (const k of ['all', 'idle', 'city', 'cruise']) {
    const b = r[k];
    b.kmpl = b.L > 0.001 ? b.km / b.L : null;
    b.lph = b.s > 0 ? b.L / (b.s / 3600) : null;
  }
  return r;
}

export function runStats(p) {
  const c = p.cols, n = p.count;
  const fin = (a) => { let mx = -Infinity, mn = Infinity, s = 0, k = 0;
    for (const v of a) if (Number.isFinite(v)) { if (v > mx) mx = v; if (v < mn) mn = v; s += v; k++; }
    return k ? { max: mx, min: mn, mean: s / k } : { max: null, min: null, mean: null }; };
  const dur = n ? (c.t[n - 1] - c.t[0]) / 1000 : 0;
  let moving = 0;
  for (let i = 1; i < n; i++) { const dt = c.t[i] - c.t[i - 1]; if (dt > 0 && dt <= 1000 && c.kmh[i] > 3) moving += dt / 1000; }
  return {
    durationS: dur, movingS: moving,
    speed: fin(c.kmh), rpm: fin(c.rpm), ect: fin(c.ect), iat: fin(c.iat), map: fin(c.map),
    latG: fin(c.latG), longG: fin(c.longG), grade: fin(c.grade), hp: fin(c.hp),
    canPct: n ? (100 * c.canOk.reduce((a, b) => a + b, 0)) / n : 0,
    eco: economy(c.t, c.kmh, c.fuel),
  };
}

// ── live line: "L t=123 rpm=800 kmh=0 ... codes=P0420,P0171" ────────────────
export const LIVE_FIELDS = ['t', 'rpm', 'kmh', 'map', 'tps', 'load', 'ect', 'iat', 'stft', 'ltft', 'o2a', 'o2b',
  'adv', 'v', 'fss', 'mil', 'dtc', 'fuel', 'can', 'live', 'lat', 'lon', 'grade', 'gear', 'baro'];
const ENGINE_LIVE = ['rpm', 'kmh', 'map', 'tps', 'load', 'ect', 'iat', 'stft', 'ltft', 'o2a', 'o2b', 'adv', 'v', 'fss', 'mil', 'dtc', 'fuel'];

export function parseLiveLine(line) {
  if (!line.startsWith('L ')) return null;
  const o = {};
  for (const tok of line.slice(2).trim().split(/\s+/)) {
    const eq = tok.indexOf('=');
    if (eq < 1) continue;
    const k = tok.slice(0, eq), v = tok.slice(eq + 1);
    if (k === 'codes') { o.codes = v === '-' || v === '' ? [] : v.split(','); continue; }
    const x = Number(v);
    o[k] = Number.isFinite(x) ? x : null;
  }
  if (o.t == null) return null;
  for (const f of LIVE_FIELDS) if (!(f in o)) o[f] = null;
  if (!o.codes) o.codes = [];
  // no CAN → the engine values are stale defaults, not measurements
  if (o.can === 0) for (const f of ENGINE_LIVE) o[f] = null;
  return o;
}

// ── live sessions: {samples, dtcs, meta} ↔ CSV ─────────────────────────────
export const SESSION_FIELDS = ['t', 'rpm', 'kmh', 'map', 'tps', 'load', 'ect', 'iat', 'stft', 'ltft', 'o2a', 'o2b',
  'adv', 'v', 'fss', 'mil', 'dtc', 'fuel', 'can', 'live', 'lat', 'lon', 'grade', 'gear', 'baro', 'step'];

export function sessionToCsv(session) {
  const rows = [SESSION_FIELDS.join(',')];
  for (const s of session.samples) rows.push(SESSION_FIELDS.map((f) => (s[f] == null ? '' : s[f])).join(','));
  return rows.join('\n') + '\n';
}

export function csvToSession(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const head = lines.shift().split(',').map((s) => s.trim());
  const samples = lines.map((l) => {
    const v = l.split(','), o = {};
    head.forEach((h, i) => {
      const s = (v[i] ?? '').trim();
      if (h === 'step') o.step = s || null;
      else o[h] = s === '' ? null : Number(s);
    });
    return o;
  });
  return { samples, dtcs: [], meta: { source: 'csv' } };
}

export function loadSessionText(text) {
  const tt = text.trimStart();
  if (tt.startsWith('{')) {
    const j = JSON.parse(tt);
    if (!Array.isArray(j.samples)) throw new Error('JSON has no samples[]');
    return { samples: j.samples, dtcs: j.dtcs || [], meta: j.meta || {} };
  }
  return csvToSession(text);
}
