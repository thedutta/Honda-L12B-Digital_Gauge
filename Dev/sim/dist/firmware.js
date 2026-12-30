// ---- build info ----
const SIM_BUILD = {"spiHz": 40000000, "builtAt": "2026-12-30 03:02", "srcHash": "d952d3f9", "warnings": ["config.h: preprocessor conditional ignored (both branches kept): #ifndef BL_MOSI_SWAPPED", "Ui.cpp: preprocessor conditional ignored (both branches kept): #if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3", "Ui.cpp: preprocessor conditional ignored (both branches kept): #else", "ui: unknown namespace/object \"bootlog\" stubbed (returns 0)", "ui: unknown namespace/object \"text\" stubbed (returns 0)"], "telemetryFields": [{"name": "rpm", "type": "float"}, {"name": "speedKmh", "type": "float"}, {"name": "coolantC", "type": "float"}, {"name": "iatC", "type": "float"}, {"name": "mapKpa", "type": "float"}, {"name": "timingAdv", "type": "float"}, {"name": "stftPct", "type": "float"}, {"name": "ltftPct", "type": "float"}, {"name": "throttlePct", "type": "float"}, {"name": "loadPct", "type": "float"}, {"name": "batteryV", "type": "float"}, {"name": "o2UpV", "type": "float"}, {"name": "o2DownV", "type": "float"}, {"name": "fuelSys", "type": "uint8_t"}, {"name": "dtcCount", "type": "uint8_t"}, {"name": "mil", "type": "bool"}, {"name": "latG", "type": "float"}, {"name": "longG", "type": "float"}, {"name": "yawDps", "type": "float"}, {"name": "pitchSin", "type": "float"}, {"name": "pitchOk", "type": "bool"}, {"name": "cabinC", "type": "float"}, {"name": "baroKpa", "type": "float"}, {"name": "humidityPct", "type": "float"}, {"name": "canOk", "type": "bool"}, {"name": "imuOk", "type": "bool"}, {"name": "baroOk", "type": "bool"}, {"name": "hasHumidity", "type": "bool"}, {"name": "lastCanMs", "type": "uint32_t"}, {"name": "recording", "type": "bool"}, {"name": "runNumber", "type": "uint16_t"}, {"name": "sampleCount", "type": "uint32_t"}, {"name": "recFillPct", "type": "uint8_t"}, {"name": "recWrapping", "type": "bool"}], "modules": ["Telemetry", "settings", "insights", "revled", "inputs", "shell", "ui", "demo"]};
// ─────────────────────────────────────────────────────────────────────────────
//  shim.js — crude TFT_eSPI / Arduino stand-ins for the browser sim.
//  Inlined into dist/index.html by build_sim.py. Works in node too (no canvas
//  => pass any object with a 2D-context-like API to makeTft()).
// ─────────────────────────────────────────────────────────────────────────────
/* eslint-disable */
const SIM = (typeof SIM_BUILD !== 'undefined') ? SIM_BUILD : { spiHz: 27000000 };
const __simWarnings = [];
function __simWarn(msg) {
  if (!__simWarnings.includes(msg)) { __simWarnings.push(msg); if (typeof onSimWarn === 'function') onSimWarn(msg); }
}

// ── TFT colours (RGB565) ────────────────────────────────────────────────────
const TFT_BLACK = 0x0000, TFT_NAVY = 0x000F, TFT_DARKGREEN = 0x03E0, TFT_DARKCYAN = 0x03EF,
  TFT_MAROON = 0x7800, TFT_PURPLE = 0x780F, TFT_OLIVE = 0x7BE0, TFT_LIGHTGREY = 0xD69A,
  TFT_DARKGREY = 0x7BEF, TFT_BLUE = 0x001F, TFT_GREEN = 0x07E0, TFT_CYAN = 0x07FF,
  TFT_RED = 0xF800, TFT_MAGENTA = 0xF81F, TFT_YELLOW = 0xFFE0, TFT_WHITE = 0xFFFF,
  TFT_ORANGE = 0xFDA0, TFT_GREENYELLOW = 0xB7E0, TFT_PINK = 0xFE19, TFT_BROWN = 0x9A60,
  TFT_GOLD = 0xFEA0, TFT_SILVER = 0xC618, TFT_SKYBLUE = 0x867D, TFT_VIOLET = 0x915C,
  TFT_TRANSPARENT = 0x0120;
function c565(c) {
  c = (c >>> 0) & 0xFFFF;
  const r = ((c >> 11) & 31) * 255 / 31, g = ((c >> 5) & 63) * 255 / 63, b = (c & 31) * 255 / 31;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

// ── Datums ───────────────────────────────────────────────────────────────────
const TL_DATUM = 0, TC_DATUM = 1, TR_DATUM = 2, ML_DATUM = 3, CL_DATUM = 3, MC_DATUM = 4,
  CC_DATUM = 4, MR_DATUM = 5, CR_DATUM = 5, BL_DATUM = 6, BC_DATUM = 7, BR_DATUM = 8,
  L_BASELINE = 9, C_BASELINE = 10, R_BASELINE = 11;

// ── Fonts: box height, canvas px, baseline offset, glyph set (null = all) ───
const FONTS = {
  1: { h: 8, px: 8, base: 7, face: 'monospace', set: null, mono: 6 },
  2: { h: 16, px: 15, base: 12, sx: 0.85, face: 'Arial, Helvetica, sans-serif', set: null },
  4: { h: 26, px: 25, base: 20, face: 'Arial, Helvetica, sans-serif', set: null },
  6: { h: 48, px: 50, base: 42, face: 'Arial, Helvetica, sans-serif', set: '0123456789.:-apm ' },
  7: { h: 48, seg: true, set: '0123456789.:- ' },
  8: { h: 75, px: 78, base: 66, sx: 1.25, face: 'Arial, Helvetica, sans-serif', set: '0123456789.:- ' },
};

// ── Arduino-ish helpers ──────────────────────────────────────────────────────
const sqrtf = Math.sqrt, sqrt = Math.sqrt, sinf = Math.sin, cosf = Math.cos, tanf = Math.tan,
  atan2f = Math.atan2, atan2 = Math.atan2, powf = Math.pow, pow = Math.pow, fabsf = Math.abs,
  fabs = Math.abs, floorf = Math.floor, ceilf = Math.ceil, roundf = Math.round, round = Math.round,
  floor = Math.floor, ceil = Math.ceil, expf = Math.exp, logf = Math.log, log10f = Math.log10,
  fminf = Math.min, fmaxf = Math.max, fmodf = (a, b) => a % b, fmod = (a, b) => a % b, isnan = isNaN, isfinite = Number.isFinite;
const sin = Math.sin, cos = Math.cos;
const min = Math.min, max = Math.max, abs = Math.abs;
const PI = Math.PI, M_PI = Math.PI, TWO_PI = 2 * Math.PI, HALF_PI = Math.PI / 2,
  DEG_TO_RAD = Math.PI / 180, RAD_TO_DEG = 180 / Math.PI, NAN = NaN, INFINITY = Infinity;
const lroundf = (x) => Math.sign(x) * Math.round(Math.abs(x)), lround = lroundf, atanf = Math.atan, atan = Math.atan,
  asinf = Math.asin, asin = Math.asin, acosf = Math.acos, acos = Math.acos, sqrtf_ = Math.sqrt, hypotf = Math.hypot;
// Arduino GPIO / LEDC stubs
const LOW = 0, HIGH = 1, INPUT = 0, OUTPUT = 1, INPUT_PULLUP = 2;
function ws2812Init() { } function ws2812Send() { }   // lib/RevLed/Ws2812.cpp is hardware-only
function pinMode() { } function digitalWrite() { } function digitalRead() { return HIGH; }   // buttons idle high (pull-up)
function delayMicroseconds() { }
const __DATE__ = 'SIM BUILD';   // the C preprocessor's build date
let __simBacklight = 255;
function ledcWrite(pinOrCh, duty) { __simBacklight = duty; }
function ledcAttach() { } function ledcSetup() { } function ledcAttachPin() { }
// struct / array helpers used by the transpiler
const __clone = (o) => (typeof structuredClone === 'function') ? structuredClone(o) : JSON.parse(JSON.stringify(o));
function __arr(n, v) { return new Array(Math.max(0, n | 0)).fill(v); }
function __arrOf(n, factory) { return Array.from({ length: Math.max(0, n | 0) }, () => factory()); }
function __arrN(dims, v) { return dims.length === 1 ? __arr(dims[0], v) : Array.from({ length: dims[0] }, () => __arrN(dims.slice(1), v)); }
function __snprintf(n, fmt, ...a) { return sprintf(fmt, ...a).slice(0, Math.max(0, n - 1)); }
function __strlen(s) { return String(s).length; }
const constrain = (x, a, b) => Math.min(Math.max(x, a), b);
// lib/Lcd (strip DMA) is hardware-only: the sim pushes strips directly
const lcd = { begin() {}, pushBand(t, s, y) { s.pushSprite(0, y); }, flush() {} };
const map = (x, a, b, c, d) => ~~((x - a) * (d - c) / (b - a) + c);
const radians = (d) => d * DEG_TO_RAD, degrees = (r) => r * RAD_TO_DEG;
const __t0 = (typeof performance !== 'undefined' ? performance : Date).now();
let __simNow = 0;   // THE sim clock (ms since power-on). The sim loop advances it; millis() reads it.
function millis() { return Math.floor(__simNow); }
function micros() { return millis() * 1000; }
function delay() { }
function yield_() { }
function F(s) { return s; }
// Swallow-everything stand-in (oled, Serial, unknown namespaces).
function __stub(name) {
  const fn = function () { return 0; };
  return new Proxy(fn, {
    get(t, k) { if (k === Symbol.toPrimitive || k === 'valueOf') return () => 0; if (k === 'toString') return () => '0'; return __stub(name + '.' + String(k)); },
    apply() { return 0; },
  });
}
const Serial = __stub('Serial');
const oled = __stub('oled');

// ── printf ───────────────────────────────────────────────────────────────────
function sprintf(fmt, ...args) {
  let i = 0;
  return String(fmt).replace(/%([-+ 0#]*)(\*|\d+)?(?:\.(\*|\d+))?(hh|h|ll|l|z|j|t|L)?([diouxXfFeEgGcsp%])/g,
    (m, flags, width, prec, len, conv) => {
      if (conv === '%') return '%';
      if (width === '*') width = args[i++];
      if (prec === '*') prec = args[i++];
      let v = args[i++], s;
      const p = prec === undefined ? undefined : +prec;
      switch (conv) {
        case 'd': case 'i': case 'u': {
          v = Number(v); v = isFinite(v) ? Math.trunc(v) : 0;
          if (conv === 'u' && v < 0) v = v >>> 0;
          s = Math.abs(v).toString();
          if (p !== undefined) s = s.padStart(p, '0');
          s = (v < 0 ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '') + s; break;
        }
        case 'x': case 'X': case 'o': { v = Math.trunc(Number(v)) >>> 0; s = v.toString(conv === 'o' ? 8 : 16); if (conv === 'X') s = s.toUpperCase(); if (flags.includes('#') && v) s = (conv === 'o' ? '0' : '0' + conv) + s; break; }
        case 'f': case 'F': case 'e': case 'E': case 'g': case 'G': {
          v = Number(v);
          if (isNaN(v)) s = 'nan'; else if (!isFinite(v)) s = v < 0 ? '-inf' : 'inf';
          else {
            const pp = p === undefined ? 6 : p;
            if (conv === 'f' || conv === 'F') s = Math.abs(v).toFixed(pp);
            else if (conv === 'e' || conv === 'E') s = Math.abs(v).toExponential(pp).replace(/e([+-])(\d)$/, 'e$10$2');
            else s = String(Number(Math.abs(v).toPrecision(pp || 1)));
            if (conv === 'E' || conv === 'G') s = s.toUpperCase();
            s = (v < 0 || Object.is(v, -0) && false ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '') + s;
          }
          break;
        }
        case 'c': s = typeof v === 'number' ? String.fromCharCode(v) : String(v ?? '').charAt(0); break;
        case 's': s = String(v ?? '(null)'); if (p !== undefined) s = s.slice(0, p); break;
        case 'p': s = '0x0'; break;
      }
      const w = width === undefined ? 0 : +width;
      if (s.length < w) {
        if (flags.includes('-')) s = s.padEnd(w, ' ');
        else if (flags.includes('0') && !'sc'.includes(conv) && p === undefined || flags.includes('0') && 'fFeEgG'.includes(conv)) {
          const sign = /^[+\- ]/.test(s) ? s[0] : ''; s = sign + s.slice(sign.length).padStart(w - sign.length, '0');
        } else s = s.padStart(w, ' ');
      }
      return s;
    });
}
const snprintf_ = sprintf;

// ── 7-segment glyphs for font 7 ─────────────────────────────────────────────
const SEG = { '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '' };
function segWidth(ch) { return (ch === '.' || ch === ':') ? 12 : 32; }
function drawSeg(ctx, ch, x, y, col) {
  ctx.fillStyle = col;
  if (ch === '.') { ctx.fillRect(x + 3, y + 41, 6, 6); return; }
  if (ch === ':') { ctx.fillRect(x + 3, y + 13, 6, 6); ctx.fillRect(x + 3, y + 30, 6, 6); return; }
  const segs = SEG[ch] || '', t = 5, W = 26, H = 47, x0 = x + 3, y0 = y;
  const hs = (yy) => { ctx.beginPath(); ctx.moveTo(x0 + 1, yy); ctx.lineTo(x0 + t, yy - t / 2); ctx.lineTo(x0 + W - t, yy - t / 2); ctx.lineTo(x0 + W - 1, yy); ctx.lineTo(x0 + W - t, yy + t / 2); ctx.lineTo(x0 + t, yy + t / 2); ctx.fill(); };
  const vs = (xx, ya, yb) => { ctx.beginPath(); ctx.moveTo(xx, ya + 1); ctx.lineTo(xx + t / 2, ya + t); ctx.lineTo(xx + t / 2, yb - t); ctx.lineTo(xx, yb - 1); ctx.lineTo(xx - t / 2, yb - t); ctx.lineTo(xx - t / 2, ya + t); ctx.fill(); };
  const top = y0 + t / 2, mid = y0 + H / 2, bot = y0 + H - t / 2;
  if (segs.includes('a')) hs(top);
  if (segs.includes('g')) hs(mid);
  if (segs.includes('d')) hs(bot);
  if (segs.includes('f')) vs(x0 + t / 2, top, mid);
  if (segs.includes('b')) vs(x0 + W - t / 2, top, mid);
  if (segs.includes('e')) vs(x0 + t / 2, mid, bot);
  if (segs.includes('c')) vs(x0 + W - t / 2, mid, bot);
}

// ── Smooth (.vlw) fonts: same bytes the firmware loads (include/fonts/brio_fonts.h) ──
// Metrics follow TFT_eSPI Smooth_font.cpp: maxAscent/maxDescent over printable ASCII,
// spaceWidth = (ascent+descent)*2/7, drawGlyph top = cursorY + maxAscent - dY.
function __vlw(b64) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', R = new Uint8Array(128);
  for (let i = 0; i < 64; i++) R[A.charCodeAt(i)] = i;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  const B = new Uint8Array(b64.length / 4 * 3 - pad);
  for (let i = 0, o = 0; i < b64.length; i += 4) {
    const v = (R[b64.charCodeAt(i)] << 18) | (R[b64.charCodeAt(i + 1)] << 12) | (R[b64.charCodeAt(i + 2)] << 6) | R[b64.charCodeAt(i + 3)];
    if (o < B.length) B[o++] = v >> 16; if (o < B.length) B[o++] = (v >> 8) & 255; if (o < B.length) B[o++] = v & 255;
  }
  const I32 = (o) => ((B[o] << 24) | (B[o + 1] << 16) | (B[o + 2] << 8) | B[o + 3]);
  const n = I32(0), F = { vlw: true, size: I32(8), ascent: I32(16), descent: I32(20), g: new Map(), B };
  F.maxAscent = F.ascent; F.maxDescent = F.descent;
  let off = 24 + n * 28;
  for (let i = 0; i < n; i++) {
    const o = 24 + i * 28, u = I32(o), h = I32(o + 4), w = I32(o + 8), xa = I32(o + 12), dy = I32(o + 16), dx = I32(o + 20);
    F.g.set(u, { h, w, xa, dy, dx, off, mask: null });
    if (u > 0x20 && u < 0x7F) { if (dy > F.maxAscent) F.maxAscent = dy; if (h - dy > F.maxDescent) F.maxDescent = h - dy; }
    off += w * h;
  }
  F.yAdv = F.maxAscent + F.maxDescent;
  F.spaceW = Math.trunc((F.ascent + F.descent) * 2 / 7);
  return F;
}
function __vlwMask(F, G) {          // white glyph with coverage alpha, built once per glyph
  if (G.mask !== null) return G.mask;
  G.mask = false;
  if (typeof OffscreenCanvas === 'undefined' || typeof ImageData === 'undefined' || !G.w || !G.h) return G.mask;
  const cv = new OffscreenCanvas(G.w, G.h), id = new ImageData(G.w, G.h);
  for (let i = 0; i < G.w * G.h; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255; id.data[i * 4 + 3] = F.B[G.off + i]; }
  cv.getContext('2d').putImageData(id, 0, 0);
  return (G.mask = cv);
}
let __vlwScratch = null;

// ── TFT_eSPI stand-in ────────────────────────────────────────────────────────
function makeTft(ctx, W0 = 240, H0 = 320) {
  const st = { rot: 0, datum: TL_DATUM, fg: TFT_WHITE, bg: TFT_WHITE, font: 1, size: 1, pad: 0, cx: 0, cy: 0, wrap: true };
  let pixels = 0; // pixels pushed over SPI since last frameStats()
  const px = (n) => { pixels += Math.max(0, n); };
  const P = (v) => Math.floor(Number(v) || 0);
  const W = () => (st.rot & 1) ? H0 : W0, H = () => (st.rot & 1) ? W0 : H0;
  const col = c565;
  const strict = () => (typeof SIM_STRICT_GLYPHS === 'undefined' || SIM_STRICT_GLYPHS);

  function fontOf(f) { const F = FONTS[f]; if (!F) { __simWarn(`font ${f} not loaded/unknown — using font 2`); return FONTS[2]; } return F; }
  function glyphs(s, f) {
    const F = fontOf(f); s = String(s);
    if (!F.set || !strict()) return s;
    let out = '', miss = '';
    for (const ch of s) { if (F.set.includes(ch)) out += ch; else { out += '\u0000'; miss += ch; } }
    if (miss) __simWarn(`font ${f} has no glyphs for "${miss}" in "${s}"; the real panel draws those blank (font ${f} has only "${F.set.trim()}")`);
    return out;
  }
  function textWidth(s, f = st.font) {
    const F = fontOf(f); s = glyphs(s, f); const k = st.size;
    if (F.seg) { let w = 0; for (const ch of s) w += ch === '\u0000' ? 12 : segWidth(ch); return w * k; }
    if (F.mono) return s.length * F.mono * k;
    ctx.font = `${F.px * k}px ${F.face}`;
    let w = 0; for (const ch of s) w += ch === '\u0000' ? F.h * 0.4 : ctx.measureText(ch).width * (F.sx || 1);
    return Math.round(w);
  }
  // smooth font path (loadFont active)
  function vlwWidth(s) {
    const F = st.vlw; let w = 0; const cs = Array.from(String(s));
    cs.forEach((ch, i) => {
      const G = F.g.get(ch.codePointAt(0));
      if (!G) { w += F.spaceW + 1; return; }
      if (w === 0 && G.dx < 0) w -= G.dx;
      w += (i < cs.length - 1) ? G.xa : (G.dx + G.w);
    });
    return w;
  }
  function vlwDraw(s, x, y) {
    const F = st.vlw, w = vlwWidth(s), h = F.yAdv, d = st.datum;
    x = P(x); y = P(y);
    const hcol = d % 3 === 1 || d === C_BASELINE ? 1 : (d % 3 === 2 || d === R_BASELINE ? 2 : 0);
    if (hcol === 1) x -= Math.trunc(w / 2); else if (hcol === 2) x -= w;
    if (d >= 3 && d <= 5) y -= Math.trunc(h / 2); else if (d >= 6 && d <= 8) y -= h; else if (d > 8) y -= F.maxAscent;
    const rgb = col(st.fg);
    let cx = x;
    for (const ch of String(s)) {
      const G = F.g.get(ch.codePointAt(0));
      if (!G) { cx += F.spaceW + 1; continue; }
      const m = __vlwMask(F, G);
      if (m && ctx.drawImage) {
        if (!__vlwScratch) __vlwScratch = new OffscreenCanvas(128, 128);
        const sc = __vlwScratch.getContext('2d');
        sc.globalCompositeOperation = 'copy'; sc.drawImage(m, 0, 0);
        sc.globalCompositeOperation = 'source-in'; sc.fillStyle = rgb; sc.fillRect(0, 0, G.w, G.h);
        ctx.drawImage(__vlwScratch, 0, 0, G.w, G.h, cx + G.dx, y + F.maxAscent - G.dy, G.w, G.h);
      }
      px(G.w * G.h);
      cx += G.xa;
    }
    return w;
  }
  function drawText(s, x, y, f, align) {
    if (st.vlw) return vlwDraw(s, x, y);
    s = String(s); x = P(x); y = P(y);
    const F = fontOf(f), k = st.size, h = F.h * k, w = textWidth(s, f), d = st.datum;
    let tx = x, ty = y;
    const hcol = d % 3 === 1 || d === C_BASELINE ? 1 : (d % 3 === 2 || d === R_BASELINE ? 2 : 0);
    if (d <= 8) {
      if (hcol === 1) tx = x - w / 2; else if (hcol === 2) tx = x - w;
      if (d >= 3 && d <= 5) ty = y - h / 2; else if (d >= 6) ty = y - h;
    } else { if (hcol === 1) tx = x - w / 2; else if (hcol === 2) tx = x - w; ty = y - (F.base || h * 0.8) * k; }
    tx = Math.round(tx); ty = Math.round(ty);
    let bw = w;
    if (st.bg !== st.fg) { // TFT_eSPI fills the glyph background when bg != fg
      let bx = tx;
      if (st.pad > w) { bw = st.pad; if (hcol === 1) bx = tx - (st.pad - w) / 2; else if (hcol === 2) bx = tx - (st.pad - w); }
      ctx.fillStyle = col(st.bg); ctx.fillRect(Math.round(bx), ty, Math.round(bw), h);
    }
    px(bw * h);
    const gs = glyphs(s, f);
    if (F.seg) {
      ctx.save(); ctx.translate(tx, ty); ctx.scale(k, k);
      let cx = 0; for (const ch of gs) { if (ch !== '\u0000') drawSeg(ctx, ch, cx, 0, col(st.fg)); cx += ch === '\u0000' ? 12 : segWidth(ch); }
      ctx.restore();
    } else {
      ctx.fillStyle = col(st.fg); ctx.font = `${F.px * k}px ${F.face}`; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      if (F.mono) { let cx = tx; for (const ch of gs) { if (ch !== '\u0000') ctx.fillText(ch, cx, ty + F.base * k); cx += F.mono * k; } }
      else {   // sx = horizontal squeeze so glyph widths match TFT_eSPI's fonts
        const sx = F.sx || 1; ctx.save(); ctx.translate(tx, ty + F.base * k); ctx.scale(sx, 1);
        let cx = 0; for (const ch of gs) { if (ch === '\u0000') cx += F.h * 0.4 / sx; else { ctx.fillText(ch, cx, 0); cx += ctx.measureText(ch).width; } }
        ctx.restore();
      }
    }
    return w;
  }
  const rect = (x, y, w, h, c) => { ctx.fillStyle = col(c); ctx.fillRect(P(x), P(y), P(w), P(h)); px(w * h); };
  const strokeRect = (x, y, w, h, c) => { rect(x, y, w, 1, c); rect(x, y + h - 1, w, 1, c); rect(x, y, 1, h, c); rect(x + w - 1, y, 1, h, c); };
  function rrPath(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
  // TFT_eSPI arc angles: 0 = 6 o'clock, clockwise, degrees.
  const arcRad = (a) => (a + 90) * Math.PI / 180;

  const tft = {
    init() { st.rot = 0; }, begin() { st.rot = 0; },
    setRotation(r) { st.rot = r & 3; if (typeof onSimRotation === 'function') onSimRotation(W(), H()); },
    getRotation: () => st.rot,
    width: W, height: H,
    fillScreen(c) { rect(0, 0, W(), H(), c); },
    fillRect: rect, drawRect: strokeRect,
    drawPixel(x, y, c) { rect(x, y, 1, 1, c); },
    drawFastHLine(x, y, w, c) { rect(x, y, w, 1, c); },
    drawFastVLine(x, y, h, c) { rect(x, y, 1, h, c); },
    drawLine(x0, y0, x1, y1, c) { ctx.strokeStyle = col(c); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(P(x0) + .5, P(y0) + .5); ctx.lineTo(P(x1) + .5, P(y1) + .5); ctx.stroke(); px(Math.hypot(x1 - x0, y1 - y0) * 4); },
    drawWideLine(x0, y0, x1, y1, w, c) { ctx.strokeStyle = col(c); ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.lineCap = 'butt'; px(Math.hypot(x1 - x0, y1 - y0) * w * 2); },
    drawWedgeLine(x0, y0, x1, y1, r0, r1, c) { tft.drawWideLine(x0, y0, x1, y1, r0 + r1, c); },
    drawCircle(x, y, r, c) { ctx.strokeStyle = col(c); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(P(x) + .5, P(y) + .5, r, 0, 2 * Math.PI); ctx.stroke(); px(2 * Math.PI * r * 4); },
    fillCircle(x, y, r, c) { ctx.fillStyle = col(c); ctx.beginPath(); ctx.arc(P(x) + .5, P(y) + .5, r + .5, 0, 2 * Math.PI); ctx.fill(); px(Math.PI * r * r); },
    drawSmoothCircle(x, y, r, fg, bg) { tft.drawCircle(x, y, r, fg); },
    fillSmoothCircle(x, y, r, c) { tft.fillCircle(x, y, r, c); },
    drawSpot(x, y, r, c) { tft.fillCircle(x, y, r, c); },
    drawEllipse(x, y, rx, ry, c) { ctx.strokeStyle = col(c); ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(P(x) + .5, P(y) + .5, rx, ry, 0, 0, 2 * Math.PI); ctx.stroke(); px((rx + ry) * 8); },
    fillEllipse(x, y, rx, ry, c) { ctx.fillStyle = col(c); ctx.beginPath(); ctx.ellipse(x + .5, y + .5, rx, ry, 0, 0, 2 * Math.PI); ctx.fill(); px(Math.PI * rx * ry); },
    drawRoundRect(x, y, w, h, r, c) { ctx.strokeStyle = col(c); ctx.lineWidth = 1; rrPath(P(x) + .5, P(y) + .5, w - 1, h - 1, r); ctx.stroke(); px((w + h) * 8); },
    fillRoundRect(x, y, w, h, r, c) { ctx.fillStyle = col(c); rrPath(P(x), P(y), w, h, r); ctx.fill(); px(w * h); },
    fillSmoothRoundRect(x, y, w, h, r, c) { tft.fillRoundRect(x, y, w, h, r, c); },
    drawTriangle(x0, y0, x1, y1, x2, y2, c) { ctx.strokeStyle = col(c); ctx.beginPath(); ctx.moveTo(x0 + .5, y0 + .5); ctx.lineTo(x1 + .5, y1 + .5); ctx.lineTo(x2 + .5, y2 + .5); ctx.closePath(); ctx.stroke(); px(200); },
    fillTriangle(x0, y0, x1, y1, x2, y2, c) { ctx.fillStyle = col(c); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath(); ctx.fill(); px(Math.abs((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)) / 2); },
    // drawArc(x, y, r, ir, startDeg, endDeg, fg, bg, smooth) — ring segment, 0° = bottom, clockwise
    drawArc(x, y, r, ir, a0, a1, fg, bg, smooth) {
      ctx.fillStyle = col(fg); ctx.beginPath();
      const s = arcRad(a0), e = arcRad(a1 <= a0 ? a1 + 360 : a1);
      ctx.arc(x, y, r, s, e); ctx.arc(x, y, ir, e, s, true); ctx.closePath(); ctx.fill();
      px(Math.PI * (r * r - ir * ir) * (((a1 - a0 + 360) % 360) || 360) / 360);
    },
    drawSmoothArc(x, y, r, ir, a0, a1, fg, bg, roundEnds) { tft.drawArc(x, y, r, ir, a0, a1, fg, bg, true); },
    fillArc(x, y, a0, segs, rx, ry, w, c) { // old TFT_eSPI example helper: start angle (0=top), 6° segments
      ctx.fillStyle = col(c); ctx.beginPath(); const s = (a0 - 90) * Math.PI / 180, e = s + segs * 6 * Math.PI / 180;
      ctx.ellipse(x, y, rx, ry, 0, s, e); ctx.ellipse(x, y, Math.max(0, rx - w), Math.max(0, ry - w), 0, e, s, true); ctx.closePath(); ctx.fill(); px(rx * w * segs / 3);
    },
    // ── text ──
    setTextDatum(d) { st.datum = d; }, getTextDatum: () => st.datum,
    setTextColor(fg, bg, fill) { st.fg = fg; st.bg = (bg === undefined) ? fg : bg; },
    setTextFont(f) { st.font = f; }, setFreeFont() { __simWarn('setFreeFont: GFX free fonts not simulated — using font 2'); st.font = 2; },
    setTextSize(s) { st.size = Math.max(1, s | 0); }, setTextPadding(p) { st.pad = p; }, setTextWrap(w) { st.wrap = !!w; },
    textWidth(s, f) { return st.vlw ? vlwWidth(s) : textWidth(s, f === undefined ? st.font : f); },
    fontHeight(f) { return st.vlw ? st.vlw.yAdv : fontOf(f === undefined ? st.font : f).h * st.size; },
    loadFont(F) { if (!F || !F.vlw) { __simWarn('loadFont: not a baked vlw array'); return; } st.vlw = F; },
    unloadFont() { st.vlw = null; },
    // glyph edges blend against the real pixels: canvas compositing already does this
    setCallback() { }, readPixel() { return 0; },
    drawString(s, x, y, f) { return drawText(s, x, y, f === undefined ? st.font : f); },
    drawCentreString(s, x, y, f) { const d = st.datum; st.datum = TC_DATUM; const r = drawText(s, x, y, f ?? st.font); st.datum = d; return r; },
    drawCenterString(s, x, y, f) { return tft.drawCentreString(s, x, y, f); },
    drawRightString(s, x, y, f) { const d = st.datum; st.datum = TR_DATUM; const r = drawText(s, x, y, f ?? st.font); st.datum = d; return r; },
    drawNumber(n, x, y, f) { return drawText(String(Math.trunc(n)), x, y, f ?? st.font); },
    drawFloat(n, dp, x, y, f) { return drawText(Number(n).toFixed(dp), x, y, f ?? st.font); },
    drawChar(c, x, y, f) { const d = st.datum; st.datum = TL_DATUM; const r = drawText(typeof c === 'number' ? String.fromCharCode(c) : c, x, y, f ?? st.font); st.datum = d; return r; },
    setCursor(x, y, f) { st.cx = x; st.cy = y; if (f !== undefined) st.font = f; },
    getCursorX: () => st.cx, getCursorY: () => st.cy,
    print(s) { s = String(s); const d = st.datum; st.datum = TL_DATUM; st.cx += drawText(s, st.cx, st.cy, st.font); st.datum = d; },
    println(s = '') { tft.print(s); st.cx = 0; st.cy += fontOf(st.font).h * st.size; },
    printf(fmt, ...a) { tft.print(sprintf(fmt, ...a)); },
    color565: (r, g, b) => ((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3),
    // exact TFT_eSPI alphaBlend (uint32 arithmetic)
    alphaBlend(a, fgc, bgc) {
      a &= 255; fgc &= 0xFFFF; bgc &= 0xFFFF;
      let rxb = bgc & 0xF81F; rxb = (rxb + (Math.imul(((fgc & 0xF81F) - rxb) >>> 0, a >> 2) >>> 6)) >>> 0;
      let xgx = bgc & 0x07E0; xgx = (xgx + (Math.imul(((fgc & 0x07E0) - xgx) >>> 0, a) >>> 8)) >>> 0;
      return (rxb & 0xF81F) | (xgx & 0x07E0);
    },
    // viewport: vpDatum=false => coordinates stay absolute, drawing is just clipped
    setViewport(x, y, w, h, vpDatum = true) {
      if (st.vp) ctx.restore();
      if (vpDatum) __simWarn('setViewport(..., vpDatum=true): coordinate offset not simulated, clip only');
      ctx.save(); ctx.beginPath(); ctx.rect(P(x), P(y), P(w), P(h)); ctx.clip(); st.vp = true;
    },
    resetViewport() { if (st.vp) { ctx.restore(); st.vp = false; } },
    __addPx(n) { px(n); },
    invertDisplay() { }, writecommand() { }, startWrite() { }, endWrite() { }, setSwapBytes() { },
    // sim-only
    __frameStats() { const p = pixels; pixels = 0; return { pixels: p, ms: p * 16 / SIM.spiHz * 1000 }; },
    __ctx: ctx,
  };
  return tft;
}

// Minimal TFT_eSprite: offscreen canvas, pushSprite blits onto the tft canvas.
class TFT_eSprite {
  constructor(parent) { this.parent = parent; this.c = null; }
  createSprite(w, h) {
    const cv = (typeof OffscreenCanvas !== 'undefined') ? new OffscreenCanvas(w, h) : (typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : null);
    if (!cv) { __simWarn('TFT_eSprite: no canvas available'); return 0; }
    this.c = cv; Object.assign(this, makeTft(cv.getContext('2d'), w, h)); this.width = () => w; this.height = () => h;
    this.sw = w; this.sh = h; return 1;
  }
  deleteSprite() { this.c = null; }
  created() { return !!this.c; }
  setColorDepth() { }
  fillSprite(c) { this.fillScreen(c); }
  // blit to the panel; counts as w*h pixels of SPI traffic on the parent
  pushSprite(x, y, sx, sy, sw, sh) {
    if (!this.c) return;
    const win = sh !== undefined;   // pushSprite(tx, ty, sx, sy, sw, sh) = push a window
    if (this.parent.__ctx && this.parent.__ctx.drawImage) {
      if (win) this.parent.__ctx.drawImage(this.c, sx, sy, sw, sh, x, y, sw, sh);
      else this.parent.__ctx.drawImage(this.c, x, y);
    }
    if (this.parent.__addPx) this.parent.__addPx(win ? sw * sh : this.sw * this.sh);
    this.parent.__pushes = (this.parent.__pushes || 0) + 1;
  }
}

// Adafruit_NeoPixel stand-in (for a future transpiled RevLed.cpp).
class Adafruit_NeoPixel {
  constructor(n = 8) { this.n = n; this.px = new Array(n).fill(0); this.bright = 255; globalThis.__simStrip = this; }
  begin() { } show() { } clear() { this.px.fill(0); } numPixels() { return this.n; }
  setBrightness(b) { this.bright = b; }
  setPixelColor(i, r, g, b) { if (i < 0 || i >= this.n) return; this.px[i] = (g === undefined) ? r : Adafruit_NeoPixel.Color(r, g, b); }
  fill(c, first = 0, count = 0) { for (let i = first; i < (count ? first + count : this.n); i++) this.setPixelColor(i, c); }
  static Color(r, g, b) { return ((r & 255) << 16) | ((g & 255) << 8) | (b & 255); }
  Color(r, g, b) { return Adafruit_NeoPixel.Color(r, g, b); }
}
const NEO_GRB = 0, NEO_RGB = 0, NEO_KHZ800 = 0;

// The global the transpiled firmware draws on (firmware's `static TFT_eSPI tft;` is skipped).
const __tftCanvas = (typeof document !== 'undefined') ? document.getElementById('tft') : null;
var tft = makeTft(__tftCanvas ? __tftCanvas.getContext('2d') : globalThis.__nodeCtx);

if (typeof module !== 'undefined') module.exports = { makeTft, sprintf, c565 };

// ---- config.h #defines ----
var FEATURE_DEMO = 1;   // the sim is the demo build (pio run -e demo)
var PIN_I2C_SCL; try { PIN_I2C_SCL = (0); } catch (e) { PIN_I2C_SCL = undefined; }
var PIN_I2C_SDA; try { PIN_I2C_SDA = (1); } catch (e) { PIN_I2C_SDA = undefined; }
var I2C_CLOCK_HZ; try { I2C_CLOCK_HZ = (400000); } catch (e) { I2C_CLOCK_HZ = undefined; }
var IMU_I2C_ADDR; try { IMU_I2C_ADDR = (0x68); } catch (e) { IMU_I2C_ADDR = undefined; }
var IMU_I2C_ADDR_ALT; try { IMU_I2C_ADDR_ALT = (0x69); } catch (e) { IMU_I2C_ADDR_ALT = undefined; }
var BARO_I2C_ADDR; try { BARO_I2C_ADDR = (0x76); } catch (e) { BARO_I2C_ADDR = undefined; }
var BARO_I2C_ADDR_ALT; try { BARO_I2C_ADDR_ALT = (0x77); } catch (e) { BARO_I2C_ADDR_ALT = undefined; }
var IMU_DEFAULT_FWD_AXIS; try { IMU_DEFAULT_FWD_AXIS = (0); } catch (e) { IMU_DEFAULT_FWD_AXIS = undefined; }
var IMU_DEFAULT_FWD_SIGN; try { IMU_DEFAULT_FWD_SIGN = (1); } catch (e) { IMU_DEFAULT_FWD_SIGN = undefined; }
var IMU_DEFAULT_UP_AXIS; try { IMU_DEFAULT_UP_AXIS = (2); } catch (e) { IMU_DEFAULT_UP_AXIS = undefined; }
var IMU_DEFAULT_UP_SIGN; try { IMU_DEFAULT_UP_SIGN = (1); } catch (e) { IMU_DEFAULT_UP_SIGN = undefined; }
var BL_MOSI_SWAPPED; try { BL_MOSI_SWAPPED = (0); } catch (e) { BL_MOSI_SWAPPED = undefined; }
var PIN_TFT_MOSI; try { PIN_TFT_MOSI = ((BL_MOSI_SWAPPED ? 21 : 3)); } catch (e) { PIN_TFT_MOSI = undefined; }
var PIN_TFT_SCK; try { PIN_TFT_SCK = (4); } catch (e) { PIN_TFT_SCK = undefined; }
var PIN_TFT_CS; try { PIN_TFT_CS = (2); } catch (e) { PIN_TFT_CS = undefined; }
var PIN_TFT_DC; try { PIN_TFT_DC = (8); } catch (e) { PIN_TFT_DC = undefined; }
var TFT_ROTATION; try { TFT_ROTATION = (1); } catch (e) { TFT_ROTATION = undefined; }
var PIN_CAN_TX; try { PIN_CAN_TX = (7); } catch (e) { PIN_CAN_TX = undefined; }
var PIN_CAN_RX; try { PIN_CAN_RX = (20); } catch (e) { PIN_CAN_RX = undefined; }
var PIN_WS2812_DIN; try { PIN_WS2812_DIN = (10); } catch (e) { PIN_WS2812_DIN = undefined; }
var WS2812_COUNT; try { WS2812_COUNT = (8); } catch (e) { WS2812_COUNT = undefined; }
var LED_MAX_PERCEIVED; try { LED_MAX_PERCEIVED = (0.60); } catch (e) { LED_MAX_PERCEIVED = undefined; }
var LED_FRAME_MS; try { LED_FRAME_MS = (16); } catch (e) { LED_FRAME_MS = undefined; }
var PIN_BTN_LEFT; try { PIN_BTN_LEFT = (5); } catch (e) { PIN_BTN_LEFT = undefined; }
var PIN_BTN_RIGHT; try { PIN_BTN_RIGHT = (6); } catch (e) { PIN_BTN_RIGHT = undefined; }
var BTN_DEBOUNCE_MS; try { BTN_DEBOUNCE_MS = (25); } catch (e) { BTN_DEBOUNCE_MS = undefined; }
var BTN_LONG_MS; try { BTN_LONG_MS = (600); } catch (e) { BTN_LONG_MS = undefined; }
var BTN_BOTH_MS; try { BTN_BOTH_MS = (800); } catch (e) { BTN_BOTH_MS = undefined; }
var PIN_TFT_BACKLIGHT; try { PIN_TFT_BACKLIGHT = ((BL_MOSI_SWAPPED ? 3 : 21)); } catch (e) { PIN_TFT_BACKLIGHT = undefined; }
var BL_LEDC_CHANNEL; try { BL_LEDC_CHANNEL = (0); } catch (e) { BL_LEDC_CHANNEL = undefined; }
var BL_LEDC_FREQ_HZ; try { BL_LEDC_FREQ_HZ = (5000); } catch (e) { BL_LEDC_FREQ_HZ = undefined; }
var BL_LEDC_RES_BITS; try { BL_LEDC_RES_BITS = (8); } catch (e) { BL_LEDC_RES_BITS = undefined; }
var BL_DEFAULT_LEVEL; try { BL_DEFAULT_LEVEL = (190); } catch (e) { BL_DEFAULT_LEVEL = undefined; }
var UI_FRAME_MS; try { UI_FRAME_MS = (16); } catch (e) { UI_FRAME_MS = undefined; }
var FW_NAME; try { FW_NAME = ("Brio Gauge"); } catch (e) { FW_NAME = undefined; }
var FW_VERSION; try { FW_VERSION = ("1.0.25"); } catch (e) { FW_VERSION = undefined; }
// ---- theme.h ----
const theme = (function () {




























let kBg = ~~(0x0000);  
let kSurface = ~~(0x20C2);  
let kSurfaceHi = ~~(0x2903);  
let kSurfaceLo = ~~(0x1881);  
let kWire = ~~(0x3985);  
let kWireHi = ~~(0x6AEA);  
let kDotOff = ~~(0x3164);  


let kAmber = ~~(0xF467);  
let kAmberDim = ~~(0x7A45);  
let kLabel = ~~(0x9C6F);  
let kRed = ~~(0xE985);  
let kRedHot = ~~(0xFA46);  
let kRedDim = ~~(0x8924);  
let kRedDeep = ~~(0x48A2);  


let kCoral = ~~(0xE40B); 
let kCoralDeep = ~~(0xB2A7); 
let kCoralLabel = ~~(0x79C5); 
let kInk = ~~(0x18A2); 


let kOrange = ~~(0xEC08);  
let kIce = ~~(0x6E7F);  
let kCold = ~~(0x838B);  
let kGhost = ~~(0x4904);  
let kSplitR = ~~(0xEA8B);  
let kSplitA = ~~(0xF507);  


let kSevInfo = ~~(0x9C6F);  
let kSevTip = ~~(0xDD4F);  
let kSevAdv = ~~(0xED89);  
let kSevWarn = ~~(0xF3C7);  
let kSevCrit = ~~(0xF247);  


let kScreenW = ~~(320);
let kScreenH = ~~(240);
let kMargin = ~~(1);
let kGap = ~~(5);
let kRadius = ~~(7);
let kInfoBarH = ~~(20);
let kPadX = ~~(8);     
let kPadY = ~~(7);
let kBandH = ~~(40);    


let kExitMs = ~~(75);    
let kMoveMs = ~~(190);   
let kStaggerMs = ~~(20);    
let kEchoLagMs = ~~(35);    
let kLightMs = ~~(90);    
let kContentFadeMs = ~~(80);    
let kLitBlendMs = ~~(130);   
let kGearSwapMs = ~~(120);
let kInfoSlideMs = ~~(100);
let kPresetToastMs = ~~(900);   
let kSplashAsmMs = ~~(2700);  
let kSplashHoldMs = ~~(2000);  
let kSplashZoomMs = ~~(700);   
let kSplashScanMs = ~~(1143);  
let kSplashMs = ~~(kSplashAsmMs + kSplashHoldMs + kSplashZoomMs);






let kSyncFadeAtMs = ~~(19400); 
let kSyncDiveAtMs = ~~(32700); 
let kSyncInMs = ~~(900);   
let kSyncStillAtMs = ~~(5800);  
let kSyncStillInMs = ~~(300);   
let kSyncFadeMs = ~~(400);   
let kSyncTestMs = ~~(1500);  
let kSparkSampleMs = ~~(400);   


let kLayoutSettleMs = ~~(600);   
let kLayoutDwellMs = ~~(2500);  


let kScrollHoldMs = ~~(2500);
let kScrollPxPerS = ~~(14);

  

return { kBg, kSurface, kSurfaceHi, kSurfaceLo, kWire, kWireHi, kDotOff, kAmber, kAmberDim, kLabel, kRed, kRedHot, kRedDim, kRedDeep, kCoral, kCoralDeep, kCoralLabel, kInk, kOrange, kIce, kCold, kGhost, kSplitR, kSplitA, kSevInfo, kSevTip, kSevAdv, kSevWarn, kSevCrit, kScreenW, kScreenH, kMargin, kGap, kRadius, kInfoBarH, kPadX, kPadY, kBandH, kExitMs, kMoveMs, kStaggerMs, kEchoLagMs, kLightMs, kContentFadeMs, kLitBlendMs, kGearSwapMs, kInfoSlideMs, kPresetToastMs, kSplashAsmMs, kSplashHoldMs, kSplashZoomMs, kSplashScanMs, kSplashMs, kSyncFadeAtMs, kSyncDiveAtMs, kSyncInMs, kSyncStillAtMs, kSyncStillInMs, kSyncFadeMs, kSyncTestMs, kSparkSampleMs, kLayoutSettleMs, kLayoutDwellMs, kScrollHoldMs, kScrollPxPerS };
})();
// ---- vehicle_profile.h ----
const vehicle = (function () {

















let kIdleRpm = ~~(750);
let kRedline = ~~(6500);
let kFuelCutRpm = ~~(6800);
let kDisplacementL = 1.198;











let kLedBarFromRpm = ~~(3000);   
let kLedBarHystRpm = ~~(100);    
let kShiftLeadMs = ~~(250);    
let kShiftHoldMs = ~~(150);    
let kShiftLateMs = ~~(400);    
let kShiftLateRpm = ~~(200);    
let kShiftDropRpm = ~~(400);    
let kBestShiftRpm = ~~(6400);   
let kShiftFlashRpm = ~~(6200);   
let kShiftFlashHz = 7.5;   


let kColdShiftRpm = ~~(4000);   
let kWarmStartC = 40.0;  
let kWarmFullC = 80.0;  
let kColdBlueFullC = 60.0;  
let kColdBlueOffC = 75.0;  
let kEctIceFullC = 40.0;  
let kEctIceOffC = 65.0;  


let kCalmSpiritedRpm = ~~(3000);   
let kCalmAfterS = 300.0; 
let kCalmWakeRpm = ~~(4000);   
let kCalmWakeThrottle = 70.0;  






let kNumGears = ~~(5);
let kGearRpmPerKmh = [
    140.5,  
     74.0,  
     49.0,  
     37.0,  
     30.5,  
];
let kReverseRpmPerKmh = 137.0;   
let kGearMatchTolerance = 0.08;  
let kGearStableMs = ~~(500);    
let kGearDropMs = ~~(150);    
let kTireCircumferenceM = 1.79;  


let kTractionLimitG = 0.80;  
let kWarnMarginPct = 0.10;
let kDangerRingG = kTractionLimitG * (1.0 - kWarnMarginPct);







let kGPeakLat = 0.52;  
let kGPeakAccel = 0.34;  
let kGMargin = 1.10;  
let kGLimLat = kGPeakLat   * kGMargin;   
let kGLimAccel = kGPeakAccel * kGMargin;   
let kGLimBrake = 0.55;  




let kSeaLevelKpa = 101.325;



let kHomeElevationM = 9.0;
let kGNoiseG = 0.04;  


let kMassKg = 1010.0; 
let kCdA = 0.68;   
let kRollingResist = 0.013;
let kDrivetrainLoss = 0.15;
let kAirDensity = 1.20;



let kRatedHp = 88.0;  
let kTorquePts = ~~(6);
let kTorqueRpm = [1000.0, 2000.0, 3000.0, 4500.0, 6000.0, 6800.0];
let kTorqueNm = [  78.0,   92.0,  100.0,  109.0,  103.0,   90.0];


let kVolEff = 0.85;   
let kStoichAfr = 13.6;   
let kFuelDensityKgL = 0.750;  
let kFuelCal = 1.00;   
let kTpsClosedPct = 14.0;   


let kMapBoostThresholdKpa = 105.0;  


let kCoolantWarnC = 105.0;
let kCoolantCritC = 110.0;
let kIatWarnC = 60.0;
let kVoltLowRunning = 13.0;
let kVoltFailRunning = 12.2;   
let kEctRiseMinC = 90.0;   
let kEctRiseCPerS = 0.5;    
let kVoltDrainOff = 11.7;   
let kVoltHigh = 15.0;
let kFuelTrimWarnPct = 12.0;   
let kKnockTimingDeg = 5.0;    
let kIdleMapHighKpa = 42.0;   
let kCruiseLoadHigh = 50.0;   
let kThermostatLowC = 75.0;   
let kIdleBurnHighLph = 1.2;





let kFuelWhPerL = 8300.0;  
let kEngineMarginalEff = 0.25;
let kAlternatorEff = 0.60;
let kWattsPerLph = kFuelWhPerL * kEngineMarginalEff * kAlternatorEff;   

  

return { kIdleRpm, kRedline, kFuelCutRpm, kDisplacementL, kLedBarFromRpm, kLedBarHystRpm, kShiftLeadMs, kShiftHoldMs, kShiftLateMs, kShiftLateRpm, kShiftDropRpm, kBestShiftRpm, kShiftFlashRpm, kShiftFlashHz, kColdShiftRpm, kWarmStartC, kWarmFullC, kColdBlueFullC, kColdBlueOffC, kEctIceFullC, kEctIceOffC, kCalmSpiritedRpm, kCalmAfterS, kCalmWakeRpm, kCalmWakeThrottle, kNumGears, kGearRpmPerKmh, kReverseRpmPerKmh, kGearMatchTolerance, kGearStableMs, kGearDropMs, kTireCircumferenceM, kTractionLimitG, kWarnMarginPct, kDangerRingG, kGPeakLat, kGPeakAccel, kGMargin, kGLimLat, kGLimAccel, kGLimBrake, kSeaLevelKpa, kHomeElevationM, kGNoiseG, kMassKg, kCdA, kRollingResist, kDrivetrainLoss, kAirDensity, kRatedHp, kTorquePts, kTorqueRpm, kTorqueNm, kVolEff, kStoichAfr, kFuelDensityKgL, kFuelCal, kTpsClosedPct, kMapBoostThresholdKpa, kCoolantWarnC, kCoolantCritC, kIatWarnC, kVoltLowRunning, kVoltFailRunning, kEctRiseMinC, kEctRiseCPerS, kVoltDrainOff, kVoltHigh, kFuelTrimWarnPct, kKnockTimingDeg, kIdleMapHighKpa, kCruiseLoadHigh, kThermostatLowC, kIdleBurnHighLph, kFuelWhPerL, kEngineMarginalEff, kAlternatorEff, kWattsPerLph };
})();
// ---- include/fonts/brio_fonts.h (vlw) ----
const FONT_GEAR = __vlw("AAAAEgAAAAsAAABAAAAAAAAAAEEAAAAQAAAAIAAAAAAAAAAAAAAAFQAAAAAAAAAAAAAAAAAAADAAAAAuAAAANQAAADUAAAAuAAAAAAAAAAAAAAAxAAAALgAAABoAAAAZAAAALv////8AAAAAAAAAMgAAAC4AAAA1AAAANQAAAC4AAAAAAAAAAAAAADMAAAAuAAAANAAAADQAAAAuAAAAAAAAAAAAAAA0AAAALgAAADAAAAAwAAAALgAAAAAAAAAAAAAANQAAAC4AAAA1AAAANQAAAC4AAAAAAAAAAAAAADYAAAAuAAAANQAAADUAAAAuAAAAAAAAAAAAAAA3AAAALgAAACsAAAArAAAALgAAAAAAAAAAAAAAOAAAAC4AAAA1AAAANQAAAC4AAAAAAAAAAAAAADkAAAAuAAAANAAAADQAAAAuAAAAAAAAAAAAAAAuAAAACgAAAA4AAAAOAAAACgAAAAAAAAAAAAAAOgAAACUAAAAPAAAADwAAACUAAAAAAAAAAAAAAC0AAAAYAAAAIgAAACIAAAAYAAAAAAAAAAAAAAArAAAAIAAAAB0AAAAdAAAAIAAAAAAAAAAAAAAAJQAAAC4AAAA+AAAAPgAAAC4AAAAAAAAAAAAAALAAAAAtAAAAHAAAABwAAAAtAAAAAAAAAAAAAABSAAAALgAAADUAAAA1AAAALgAAAAAAAAAAAAAAAAAAAAAAJYnN8v////////////////////////////////////LNiSUAAAAAAAAAAAAAAAAAAAAABIv7////////////////////////////////////////////+4sEAAAAAAAAAAAAAAAAABO//////////////////////////////////////////////////74TAAAAAAAAAAAAAAACvf///////////////////////////////////////////////////7sCAAAAAAAAAAAAAIH//////////////////////////////////////////////////////30AAAAAAAAAAAAc+f//////////////////////////////////////////////////////9xoAAAAAAAAAAH7/////////////////////////////////////////////////////////ewAAAAAAAAAAxf/////////////////////////////////////////////////////////DAAAAAAAAAADu/////////////////////////////////////////////////////////+0AAAAAAAAAAP3///////////PExMTExMTExMTExMTExMTExMTEy////////////////////QAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAABPE////////////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAj2v////////////////////8AAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAOev//////////////////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAFP3////////////////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAABy/v////////////////////////8AAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAADlP///////////////////////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAC7L/////////////////////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAABfL//////////////////////////////8AAAAAAAAAAP///////////8wAAAAAAAAAAAAp3//////////////////o5v///////////wAAAAAAAAAA////////////zAAAAAAAAAAAQO//////////////////1iDM////////////AAAAAAAAAAD////////////MAAAAAAAAAFz5/////////////////78QAMz///////////8AAAAAAAAAAP///////////8wAAAAAAAB8//////////////////+jBgAAzP///////////wAAAAAAAAAA////////////zAAAAAAEnf//////////////////gwAAAADM////////////AAAAAAAAAAD////////////MAAAADrr/////////////////+mEAAAAAAMz///////////8AAAAAAAAAAP///////////8wAABzS//////////////////FFAAAAAAAAzP///////////wAAAAAAAAAA////////////zAAw5f/////////////////iLQAAAAAAAADM////////////AAAAAAAAAAD////////////MSPL/////////////////zxoAAAAAAAAAAMz///////////8AAAAAAAAAAP////////////L7/////////////////7YMAAAAAAAAAAAAzP///////////wAAAAAAAAAA//////////////////////////////+YAwAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////////////////////+dwAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAP//////////////////////////+FcAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAA/////////////////////////+w8AAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////////////////cJgAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAP//////////////////////xhUAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAA/////////////////////6wJAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD///////////////////+NAQAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAPn/////////////////////////////////////////////////////////+AAAAAAAAAAA4f/////////////////////////////////////////////////////////fAAAAAAAAAACs/////////////////////////////////////////////////////////6oAAAAAAAAAAFr/////////////////////////////////////////////////////////VwAAAAAAAAAABeH//////////////////////////////////////////////////////98EAAAAAAAAAAAAR/7////////////////////////////////////////////////////+RAAAAAAAAAAAAAAAjP///////////////////////////////////////////////////4oAAAAAAAAAAAAAAAACkP////////////////////////////////////////////////+QAgAAAAAAAAAAAAAAAAAAafP////////////////////////////////////////////zaQAAAAAAAAAAAAAAAAAAAAAAGH7J8f////////////////////////////////////HJfhgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAjH////////////zAAAAAAAAAAAAAAAAAAApv/////////////MAAAAAAAAAAAAAAAAAH7//////////////8wAAAAAAAAAAAAAAABW/v//////////////zAAAAAAAAAAAAAAANvb////////////////MAAAAAAAAAAAAAB3n/////////////////8wAAAAAAAAAAAALz///////////////////zAAAAAAAAAAAArD////////////////////MAAAAAAAAAACK/////////////////////8wAAAAAAAAAYf//////////////////////zAAAAAAAAD76///////////////////////MAAAAAAAj7P///////////////////////8wAAAAAENf/////////////////////////zAAAAAS6///////////////////////////MAAAAlv///////////////v///////////8wAAG7///////////////9/////////////zABI/P//////////////sAH////////////MAXGAgICAgICAgICAgH4NAP///////////8wAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAC2Oz/P////////////////////////////////////zz48tAAAAAAAAAAAAAAAAAAAAAAmc/v////////////////////////////////////////////6dCgAAAAAAAAAAAAAAAAAg0v/////////////////////////////////////////////////SIAAAAAAAAAAAAAAACtL////////////////////////////////////////////////////SCgAAAAAAAAAAAACg//////////////////////////////////////////////////////+fAAAAAAAAAAAAL/7///////////////////////////////////////////////////////4uAAAAAAAAAACQ/////////////////////////////////////////////////////////5AAAAAAAAAAANH/////////////////////////////////////////////////////////0AAAAAAAAAAA8//////////////////////////////////////////////////////////yAAAAAAAAAAD////////////zxMTExMTExMTExMTExMTExMTExMTExMTExPP///////////8AAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAISEhISEhISEhGkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAAAAAAAAL4/Q8////////////////////////////////////////////////QAAAAAAAAAAAAAACp/+///////////////////////////////////////////////////sAAAAAAAAAAAAACLU/////////////////////////////////////////////////////8AAAAAAAAAAAAAL1P//////////////////////////////////////////////////////dgAAAAAAAAAAAKP///////////////////////////////////////////////////////MUAAAAAAAAAAAx////////////////////////////////////////////////////////aQAAAAAAAAAAAJP//////////////////////////////////////////////////////6QAAAAAAAAAAAAA0/////////////////////////////////////////////////////+aBgAAAAAAAAAAAAD1///////////////////////////////////////////////////nXwAAAAAAAAAAAAAAAP////////////PExMTExMTExMTExMTExMTExMTExMTExMTEw7eVUwgAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////zxMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMQAAAAAAAAAAP///////////////////////////////////////////////////////////wAAAAAAAAAA////////////////////////////////////////////////////////////AAAAAAAAAAD///////////////////////////////////////////////////////////8AAAAAAAAAAP///////////////////////////////////////////////////////////wAAAAAAAAAA////////////////////////////////////////////////////////////AAAAAAAAAAD///////////////////////////////////////////////////////////8AAAAAAAAAAP///////////////////////////////////////////////////////////wAAAAAAAAAA////////////////////////////////////////////////////////////AAAAAAAAAAD///////////////////////////////////////////////////////////8AAAAAAAAAAAAAAAAoicvw/v////////////////////////////////3txHwbAAAAAAAAAAAAAAAAAAAAAAeV/f//////////////////////////////////////////+HwCAAAAAAAAAAAAAAAAABzN////////////////////////////////////////////////uA4AAAAAAAAAAAAAAAjN//////////////////////////////////////////////////+wAQAAAAAAAAAAAACc/////////////////////////////////////////////////////3MAAAAAAAAAAAAt/v/////////////////////////////////////////////////////wDgAAAAAAAAAAj////////////////////////////////////////////////////////18AAAAAAAAAANH///////////////////////////////////////////////////////+eAAAAAAAAAADz////////////////////////////////////////////////////////vwAAAAAAAAAA////////////88TExMTExMTExMTExMTExMTExMTExMTExP///////////8sAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAGBgYGBgYGBgYEwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAHT//////////////////////////////////////////////8kAAAAAAAAAAAAAAAAAAAB0//////////////////////////////////////////////+7AAAAAAAAAAAAAAAAAAAAdP//////////////////////////////////////////////mAAAAAAAAAAAAAAAAAAAAHT//////////////////////////////////////////////4kAAAAAAAAAAAAAAAAAAAB0///////////////////////////////////////////////xEgAAAAAAAAAAAAAAAAAAdP///////////////////////////////////////////////2YAAAAAAAAAAAAAAAAAAHT///////////////////////////////////////////////+tAAAAAAAAAAAAAAAAAAB0////////////////////////////////////////////////3QAAAAAAAAAAAAAAAAAAdP////////////////////////////////////////////////QAAAAAAAAAAAAAAAAAAFjExMTExMTExMTExMTExMTExMTExMTExMTExMTz////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAA1NTU1NTU1NTUqAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAA////////////88TExMTExMTExMTExMTExMTExMTExMTExMTz////////////AAAAAAAAAPP/////////////////////////////////////////////////////////8wAAAAAAAADR/////////////////////////////////////////////////////////88AAAAAAAAAjv////////////////////////////////////////////////////////+OAAAAAAAAACv+///////////////////////////////////////////////////////+LQAAAAAAAAAAmP//////////////////////////////////////////////////////nQAAAAAAAAAAAAjN////////////////////////////////////////////////////0woAAAAAAAAAAAAAHM3/////////////////////////////////////////////////0yEAAAAAAAAAAAAAAAAIm/7/////////////////////////////////////////////owsAAAAAAAAAAAAAAAAAAAAsjtDz////////////////////////////////////9dOTMQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABV+f//////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGb9////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAef//////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGM////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA5//////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIsP//////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA6/////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFc3/////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAe2f//////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACnj////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANez/////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABE8///////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFP5////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAZP3/////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB3////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAIr//////////////////+jn////////////AAAAAAAAAAAAAAAAAAAAAAAAAAADnf//////////////////zx3M////////////AAAAAAAAAAAAAAAAAAAAAAAAAAeu//////////////////+uCwDM////////////AAAAAAAAAAAAAAAAAAAAAAAADb7//////////////////4UBAADM////////////AAAAAAAAAAAAAAAAAAAAAAAUzP/////////////////3WwAAAADM////////////AAAAAAAAAAAAAAAAAAAAAB3Y/////////////////+c4AAAAAADM////////////AAAAAAAAAAAAAAAAAAAAKOL/////////////////zx0AAAAAAADM////////////AAAAAAAAAAAAAAAAAAA06/////////////////+tCwAAAAAAAADM////////////AAAAAAAAAAAAAAAAAELy/////////////////4QBAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAUfj////////////////3WgAAAAAAAAAAAADM////////////AAAAAAAAAAAAAABj/P///////////////////////////////////////////////////////wAAAAD//////////////////////////////////////////////////////////wAAAAD//////////////////////////////////////////////////////////wAAAAD//////////////////////////////////////////////////////////wAAAAD//////////////////////////////////////////////////////////wAAAAD//////////////////////////////////////////////////////////wAAAAD//////////////////////////////////////////////////////////wAAAAD//////////////////////////////////////////////////////////wAAAAD//////////////////////////////////////////////////////////wAAAADExMTExMTExMTExMTExMTExMTExMTExMTExMTz////////////xMTExMTExAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAD///////////////////////////////////////////////////////////8AAAAAAAAAAP///////////////////////////////////////////////////////////wAAAAAAAAAA////////////////////////////////////////////////////////////AAAAAAAAAAD///////////////////////////////////////////////////////////8AAAAAAAAAAP///////////////////////////////////////////////////////////wAAAAAAAAAA////////////////////////////////////////////////////////////AAAAAAAAAAD///////////////////////////////////////////////////////////8AAAAAAAAAAP///////////////////////////////////////////////////////////wAAAAAAAAAA////////////////////////////////////////////////////////////AAAAAAAAAAD////////////zxMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMQAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////////////////////////////////////////z0ZEwAAAAAAAAAAAAAAAAAP////////////////////////////////////////////////////+jDAAAAAAAAAAAAAAA///////////////////////////////////////////////////////XIwAAAAAAAAAAAAD////////////////////////////////////////////////////////VDAAAAAAAAAAAAP////////////////////////////////////////////////////////+kAAAAAAAAAAAA//////////////////////////////////////////////////////////8yAAAAAAAAAAD//////////////////////////////////////////////////////////5QAAAAAAAAAAP//////////////////////////////////////////////////////////0wAAAAAAAAAA///////////////////////////////////////////////////////////zAAAAAAAAAADExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExPP///////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAADIyMjIyMjIyMifAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////zxMTExMTExMTExMTExMTExMTExMTExMTExPP///////////8AAAAAAAAAAPT/////////////////////////////////////////////////////////8wAAAAAAAAAA0v/////////////////////////////////////////////////////////RAAAAAAAAAACR/////////////////////////////////////////////////////////5AAAAAAAAAAAC7+///////////////////////////////////////////////////////+LAAAAAAAAAAAAJ7//////////////////////////////////////////////////////5oAAAAAAAAAAAAACc/////////////////////////////////////////////////////OCAAAAAAAAAAAAAAAHc7/////////////////////////////////////////////////zhwAAAAAAAAAAAAAAAAACJn+/////////////////////////////////////////////pkIAAAAAAAAAAAAAAAAAAAAACuN0PP////////////////////////////////////z0I4rAAAAAAAAAAAAAAAAAAAAAAAAL4/Q8///////////////////////////////////////BAAAAAAAAAAAAAAAAAAAAAAACp/+//////////////////////////////////////////8EAAAAAAAAAAAAAAAAAAAAACLU/////////////////////////////////////////////wQAAAAAAAAAAAAAAAAAAAAL1P//////////////////////////////////////////////BAAAAAAAAAAAAAAAAAAAAKP///////////////////////////////////////////////8EAAAAAAAAAAAAAAAAAAAx/////////////////////////////////////////////////wQAAAAAAAAAAAAAAAAAAJL/////////////////////////////////////////////////BAAAAAAAAAAAAAAAAAAA0v////////////////////////////////////////////////8EAAAAAAAAAAAAAAAAAADz/////////////////////////////////////////////////wQAAAAAAAAAAAAAAAAAAP////////////PExMTExMTExMTExMTExMTExMTExMTExMTExMTEAwAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP////////////////////////////////////////////////PRkTAAAAAAAAAAAAAAAAAA/////////////////////////////////////////////////////6MMAAAAAAAAAAAAAAD//////////////////////////////////////////////////////9cjAAAAAAAAAAAAAP///////////////////////////////////////////////////////9UMAAAAAAAAAAAA/////////////////////////////////////////////////////////6QAAAAAAAAAAAD//////////////////////////////////////////////////////////zIAAAAAAAAAAP//////////////////////////////////////////////////////////lAAAAAAAAAAA///////////////////////////////////////////////////////////TAAAAAAAAAAD///////////////////////////////////////////////////////////MAAAAAAAAAAP////////////PExMTExMTExMTExMTExMTExMTExMTExMTE8////////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAP////////////PExMTExMTExMTExMTExMTExMTExMTExMTE8////////////wAAAAAAAAAA8//////////////////////////////////////////////////////////zAAAAAAAAAADQ/////////////////////////////////////////////////////////9EAAAAAAAAAAI3/////////////////////////////////////////////////////////kAAAAAAAAAAAK/7///////////////////////////////////////////////////////4sAAAAAAAAAAAAmP//////////////////////////////////////////////////////mgAAAAAAAAAAAAAIzP///////////////////////////////////////////////////84IAAAAAAAAAAAAAAAbzP/////////////////////////////////////////////////OHAAAAAAAAAAAAAAAAAAImP7////////////////////////////////////////////+mQgAAAAAAAAAAAAAAAAAAAAAK43Q8/////////////////////////////////////PQjisAAAAAAAAAAACA//////////////////////////////////////7vx4AeAAAAAAAAAAAAgP//////////////////////////////////////////+YECAAAAAAAAAID/////////////////////////////////////////////uw8AAAAAAACA//////////////////////////////////////////////+xAQAAAAAAgP///////////////////////////////////////////////3MAAAAAAID////////////////////////////////////////////////wDgAAAACA/////////////////////////////////////////////////18AAAAAgP////////////////////////////////////////////////+eAAAAAID/////////////////////////////////////////////////vwAAAABixMTExMTExMTExMTExMTExMTExMTExMTExMTExP///////////8sAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAALY7P8////////////////////////////////////unMiy8AAAAAAAAAAAAAAAAAAAAACZz+/////////////////////////////////////////////60aAAAAAAAAAAAAAAAAAB/R/////////////////////////////////////////////////+4zAAAAAAAAAAAAAAAK0f///////////////////////////////////////////////////+0qAAAAAAAAAAAAAJ7//////////////////////////////////////////////////////8UBAAAAAAAAAAAt/v///////////////////////////////////////////////////////1gAAAAAAAAAAI//////////////////////////////////////////////////////////rgAAAAAAAAAA0P/////////////////////////////////////////////////////////0AAAAAAAAAADz//////////////////////////////////////////////////////////8AAAAAAAAAAP////////////PExMTExMTExMTExMTExMTExMTExMTExMTE8////////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAPz///////////PExMTExMTExMTExMTExMTExMTExMTExMTE8////////////AAAAAAAAAAA5//////////////////////////////////////////////////////////oAAAAAAAAAAC0/////////////////////////////////////////////////////////7kAAAAAAAAAAGD/////////////////////////////////////////////////////////bgAAAAAAAAAADPr///////////////////////////////////////////////////////sRAAAAAAAAAAAr/////////////////////////////////////////////////////////z8AAAAAAAAAAIn/////////////////////////////////////////////////////////ngAAAAAAAAAA0f/////////////////////////////////////////////////////////ZAAAAAAAAAAD1//////////////////////////////////////////////////////////YAAAAAAAAAAP///////////////////////////////////////////////////////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAP////////////PExMTExMTExMTExMTExMTExMTExMTExMTE8////////////wAAAAAAAAAA9P/////////////////////////////////////////////////////////zAAAAAAAAAADS/////////////////////////////////////////////////////////9AAAAAAAAAAAJD/////////////////////////////////////////////////////////jgAAAAAAAAAALf7///////////////////////////////////////////////////////0qAAAAAAAAAAAAm///////////////////////////////////////////////////////lwAAAAAAAAAAAAAIzf///////////////////////////////////////////////////8sHAAAAAAAAAAAAAAAczf/////////////////////////////////////////////////MGwAAAAAAAAAAAAAAAAAImP7////////////////////////////////////////////+mAgAAAAAAAAAAAAAAAAAAAAAK43Q8/////////////////////////////////////PQjisAAAAAAAAAAAAAAAAAAAAAAC6P0PP////////////////////////////////////005QzAAAAAAAAAAAAAAAAAAAACp/+/////////////////////////////////////////////6cOAAAAAAAAAAAAAAAAItT/////////////////////////////////////////////////2icAAAAAAAAAAAAAC9T////////////////////////////////////////////////////aDgAAAAAAAAAAAKP//////////////////////////////////////////////////////6cAAAAAAAAAADH/////////////////////////////////////////////////////////MwAAAAAAAACT/////////////////////////////////////////////////////////5MAAAAAAAAA0v/////////////////////////////////////////////////////////SAAAAAAAAAPX/////////////////////////////////////////////////////////8wAAAAAAAAD////////////zxMTExMTExMTExMTExMTExMTExMTExMTExPP///////////8AAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAD////////////zxMTExMTExMTExMTExMTExMTExMTExMTExPP///////////8AAAAAAAAA8v//////////////////////////////////////////////////////////AAAAAAAAAM///////////////////////////////////////////////////////////wAAAAAAAACN//////////////////////////////////////////////////////////8AAAAAAAAAK/7/////////////////////////////////////////////////////////AAAAAAAAAACY/////////////////////////////////////////////////////////wAAAAAAAAAACM3///////////////////////////////////////////////////////8AAAAAAAAAAAAczf//////////////////////////////////////////////////////AAAAAAAAAAAAAAib/v///////////////////////////////////////////////////wAAAAAAAAAAAAAAAC2P0fP///////////////////////////////////////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAABHDxMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExPP///////////8AAAAAAAAA2//////////////////////////////////////////////////////////zAAAAAAAAAJf/////////////////////////////////////////////////////////zwAAAAAAAAAv/v///////////////////////////////////////////////////////44AAAAAAAAAAK////////////////////////////////////////////////////////4tAAAAAAAAAAAm8v////////////////////////////////////////////////////+dAAAAAAAAAAAAAFL////////////////////////////////////////////////////TCgAAAAAAAAAAAAAAafz////////////////////////////////////////////////TIQAAAAAAAAAAAAAAAABG6f////////////////////////////////////////////+jCwAAAAAAAAAAAAAAAAAAAA5zxfH////////////////////////////////////105MxAAAAAAAAAAAAAAAAxMTExMTExMTEnAAAAAD////////////MAAAAAP///////////8wAAAAA////////////zAAAAAD////////////MAAAAAP///////////8wAAAAA////////////zAAAAAD////////////MAAAAAP///////////8wAAAAA////////////zAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAADExMTExMTExMScAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADExMTExMTExMScAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAD////////////MAAAAAAAAxMTExMTExMTExMTExMTExMTExMTExMTExMTEAAAAAAAAAP///////////////////////////////////wAAAAAAAAD///////////////////////////////////8AAAAAAAAA////////////////////////////////////AAAAAAAAAP///////////////////////////////////wAAAAAAAAD///////////////////////////////////8AAAAAAAAA////////////////////////////////////AAAAAAAAAP///////////////////////////////////wAAAAAAAAD///////////////////////////////////8AAAAAAAAA////////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAA////////////////////////////////////AAD///////////////////////////////////8AAP///////////////////////////////////wAA////////////////////////////////////AAD///////////////////////////////////8AAP///////////////////////////////////wAA////////////////////////////////////AAD///////////////////////////////////8AAP///////////////////////////////////wAAxMTExMTExMTz////////////xMTExMTExMTEAAAAAAAAAAAAAMz///////////8AAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAELv//+oAAAAAAAAAAAAAAAAAAAAFna96Pr///////rovXYWAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABj+v///6gAAAAAAAAAAAAAAAAAAGr1//////////////////VqAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABh///////qAAAAAAAAAAAAAAAAAGm//////////////////////+lAQAAAAAAAAAAAAAAAAAAAAAAAAAACaz///////+oAAAAAAAAAAAAAAAAff////////////////////////99AAAAAAAAAAAAAAAAAAAAAAAAABfJ/////////6gAAAAAAAAAAAAAACf8//////////////////////////wmAAAAAAAAAAAAAAAAAAAAAAAs4P//////////qAAAAAAAAAAAAAAAjv///////////////////////////40AAAAAAAAAAAAAAAAAAAAAR/H///////////+oAAAAAAAAAAAAAADR////////////////////////////0AAAAAAAAAAAAAAAAAAAAGj7/////////////6gAAAAAAAAAAAAAAPT////////////////////////////zAAAAAAAAAAAAAAAAAAKN////////////////qAAAAAAAAAAAAAAA//////////+xIwEAASOz//////////8AAAAAAAAAAAAAAAALsf////////////////+oAAAAAAAAAAAAAAD//////////xIAAAAAABP//////////wAAAAAAAAAAAAAAGs3//////////////////GEAAAAAAAAAAAAAAP//////////AAAAAAAAAP//////////AAAAAAAAAAAAADDk//////////////////NLAAAAAAAAAAAAAAAA//////////8SAAAAAAAT//////////8AAAAAAAAAAABM8//////////////////jLwAAAAAAAAAAAAAAAAD//////////7EiAQABI7P//////////wAAAAAAAAAAbv3/////////////////zRoAAAAAAAAAAAAAAAAAAPP////////////////////////////yAAAAAAAAA5P//////////////////7ALAAAAAAAAAAAAAAAAAAAAz////////////////////////////84AAAAAAA22//////////////////+NAgAAAAAAAAAAAAAAAAAAAACK////////////////////////////iQAAAAAd0f/////////////////7ZwAAAAAAAAAAAAAAAAAAAAAAACL7//////////////////////////siAAAANOb/////////////////8UYAAAAAAAAAAAAAAAAAAAAAAAAAAHX/////////////////////////cwAAAFH1/////////////////+ArAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJv//////////////////////5sAAAB0/f/////////////////IFwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGT0//////////////////RkAAAEmf//////////////////qgkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABR0vej7///////76L10FAAAD7v//////////////////4cBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACDV//////////////////phAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA46f/////////////////uQQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVvf/////////////////3CcAACSJzPH+//////3wy4klAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHr+/////////////////8QUAAOC/P////////////////2EBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWf//////////////////+lBwAEuf////////////////////+7BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAARv///////////////////gQAAAI3///////////////////////+NAAAAAAAAAAAAAAAAAAAAAAAAAAAAJNn/////////////////+FsAAAAu/v////////////////////////4tAAAAAAAAAAAAAAAAAAAAAAAAAD3s/////////////////+w8AAAAAJP//////////////////////////5IAAAAAAAAAAAAAAAAAAAAAAABc+f/////////////////YIwAAAAAA1P//////////////////////////0gAAAAAAAAAAAAAAAAAAAAAAgP//////////////////vxEAAAAAAAD1///////////////////////////zAAAAAAAAAAAAAAAAAAAAB6T//////////////////58FAAAAAAAAAP//////////pBUAABWk//////////8AAAAAAAAAAAAAAAAAABTE//////////////////56AAAAAAAAAAAA//////////8QAAAAABD//////////wAAAAAAAAAAAAAAAAAn3P/////////////////3VgAAAAAAAAAAAAD//////////wAAAAAAAP//////////AAAAAAAAAAAAAAAAOe7/////////////////6TgAAAAAAAAAAAAAAP//////////EAAAAAAQ//////////8AAAAAAAAAAAAAAACA/////////////////9QgAAAAAAAAAAAAAAAA//////////+kFQAAFaT//////////wAAAAAAAAAAAAAAAID///////////////+6DwAAAAAAAAAAAAAAAAD0///////////////////////////zAAAAAAAAAAAAAAAAgP//////////////mAQAAAAAAAAAAAAAAAAAANH//////////////////////////9AAAAAAAAAAAAAAAACA/////////////XQAAAAAAAAAAAAAAAAAAAAAj///////////////////////////jgAAAAAAAAAAAAAAAID///////////VQAAAAAAAAAAAAAAAAAAAAAAAp/f////////////////////////0pAAAAAAAAAAAAAAAAgP/////////mMwAAAAAAAAAAAAAAAAAAAAAAAACE////////////////////////gwAAAAAAAAAAAAAAAACA////////0BwAAAAAAAAAAAAAAAAAAAAAAAAAAAKv/////////////////////7ECAAAAAAAAAAAAAAAAAID//////7QMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJ8/P////////////////x/AgAAAAAAAAAAAAAAAAAAgP////+TAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAjiMzx/v/////+8MuIIwAAAAAAAAAAAAAAAAAAAACA///8bQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACmKy/D+//////7xzYspAAAAAAAAAAAAAAAACZn9/////////////////ZkIAAAAAAAAAAAAINH/////////////////////0R8AAAAAAAAAC9L////////////////////////RCgAAAAAAAKT//////////////////////////6AAAAAAADP////////////////////////////+MAAAAACV/////////////////////////////5MAAAAA1P/////////////////////////////TAAAAAPX/////////////////////////////8wAAAAD///////////8AAAAAAAD///////////8AAAAA////////////AAAAAAAA////////////AAAAAP///////////wAAAAAAAP///////////wAAAAD///////////8AAAAAAAD///////////8AAAAA////////////AAAAAAAA////////////AAAAAPP/////////////////////////////8gAAAADS/////////////////////////////9AAAAAAkP////////////////////////////+NAAAAAC3+///////////////////////////9KgAAAAAAmf//////////////////////////lQAAAAAAAAfK////////////////////////yAcAAAAAAAAAGsn/////////////////////yBkAAAAAAAAAAAAGkfz////////////////8kQYAAAAAAAAAAAAAAAAmiMvx/v//////8syJJgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/////////////////////////////////////////////////e7GgB4AAAAAAAAAAAAAAAD/////////////////////////////////////////////////////+YQDAAAAAAAAAAAAAP///////////////////////////////////////////////////////7wSAAAAAAAAAAAA/////////////////////////////////////////////////////////7oCAAAAAAAAAAD//////////////////////////////////////////////////////////4EAAAAAAAAAAP//////////////////////////////////////////////////////////+R0AAAAAAAAA////////////////////////////////////////////////////////////fwAAAAAAAAD////////////////////////////////////////////////////////////GAAAAAAAAAP///////////////////////////////////////////////////////////+8AAAAAAAAA////////////88TExMTExMTExMTExMTExMTExMTExMTExMTE8////////////gAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzP///////////wAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADM////////////AAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMz///////////8AAAAAAAAA////////////////////////////////////////////////////////////+wAAAAAAAAD////////////////////////////////////////////////////////////oAAAAAAAAAP///////////////////////////////////////////////////////////7kAAAAAAAAA////////////////////////////////////////////////////////////agAAAAAAAAD//////////////////////////////////////////////////////////+sMAAAAAAAAAP//////////////////////////////////////////////////////////VgAAAAAAAAAA/////////////////////////////////////////////////////////40AAAAAAAAAAAD///////////////////////////////////////////////////////6CAgAAAAAAAAAAAP/////////////////////////////////////////////////////YRwAAAAAAAAAAAAAA////////////88TExMTExMTExMTExPD/////////////////3bKJQwIAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAEr8///////////////MCQAAAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAG////////////////+pAAAAAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAJf///////////////9+AAAAAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAABLv///////////////5TAAAAAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAENj///////////////QwAAAAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAJOz//////////////+EXAAAAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAP/r//////////////8UHAAAAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAYf///////////////6AAAAAAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAiv///////////////3QAAAAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAACsP///////////////UoAAAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAALz///////////////8SkAAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAc5v//////////////3AAAAAAAAAD////////////MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA19v//////////////AAAAAAAAAP///////////8wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABV/v////////////8AAAAAAAAA////////////zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB8/////////////wAAAA==");
const FONT_HERO = __vlw("AAAAEgAAAAsAAAAmAAAAAAAAACcAAAAKAAAAIAAAAAAAAAAAAAAADQAAAAAAAAAAAAAAAAAAADAAAAAbAAAAHwAAACAAAAAbAAAAAAAAAAAAAAAxAAAAGwAAAA8AAAAQAAAAGwAAAAAAAAAAAAAAMgAAABsAAAAfAAAAIAAAABsAAAAAAAAAAAAAADMAAAAbAAAAHwAAACAAAAAbAAAAAAAAAAAAAAA0AAAAGwAAAB0AAAAeAAAAGwAAAAAAAAAAAAAANQAAABsAAAAfAAAAIAAAABsAAAAAAAAAAAAAADYAAAAbAAAAHwAAACAAAAAbAAAAAAAAAAAAAAA3AAAAGwAAABoAAAAbAAAAGwAAAAAAAAAAAAAAOAAAABsAAAAfAAAAIAAAABsAAAAAAAAAAAAAADkAAAAbAAAAHwAAACAAAAAbAAAAAAAAAAAAAAAuAAAABgAAAAkAAAAKAAAABgAAAAAAAAAAAAAAOgAAABYAAAAJAAAACgAAABYAAAAAAAAAAAAAAC0AAAAOAAAAFAAAABUAAAAOAAAAAAAAAAAAAAArAAAAEwAAABIAAAATAAAAEwAAAAAAAAAAAAAAJQAAABsAAAAlAAAAJgAAABsAAAAAAAAAAAAAALAAAAAbAAAAEQAAABIAAAAbAAAAAAAAAAAAAABSAAAAGwAAAB8AAAAgAAAAGwAAAAAAAAAAAAAAABqN3Pv////////////////////203cKAAAAAAAAADjp////////////////////////////0hwAAAAAABjo///////////////////////////////IBAAAAACL/////////////////////////////////1cAAAAA2/////////////////////////////////+qAAAAAPr/////9szMzMzMzMzMzMzM1///////////ygAAAAD//////9AAAAAAAAAAAAAAHdH//////////9AAAAAA///////QAAAAAAAAAAAAM+b////////////QAAAAAP//////0AAAAAAAAAAAT/X/////////////0AAAAAD//////9AAAAAAAAAAcv3//////////////9AAAAAA///////QAAAAAAAEl//////////9///////QAAAAAP//////0AAAAAAOuP/////////1T///////0AAAAAD//////9AAAAAf0//////////mMwD//////9AAAAAA///////QAAA16P/////////RHAAA///////QAAAAAP//////0ABT9v////////+1DQAAAP//////0AAAAAD//////9B2/v////////+TAwAAAAD//////9AAAAAA///////9//////////1vAAAAAAAA///////QAAAAAP////////////////NMAAAAAAAAAP//////0AAAAAD//////////////+QwAAAAAAAAAAD//////9AAAAAA/////////////84bAAAAAAAAAAAA///////QAAAAAP///////////7ILAAAAAAAAAAAAAP//////0AAAAAD1///////////OzMzMzMzMzMzMzMz//////8QAAAAAzv////////////////////////////////+dAAAAAHP/////////////////////////////////PwAAAAAK1f//////////////////////////////qwAAAAAAACPb////////////////////////////vQ4AAAAAAAAAEILZ+v////////////////////bPagQAAAAAAAAAAAAAAACk///////QAAAAAAAAAH/////////QAAAAAAAAWf/////////QAAAAAAA6+P/////////QAAAAACHq///////////QAAAAD9b////////////QAAAEu//////////////QAACa///////////////QAHT////////5///////QT/3///////9j///////QPUhISEhISD4A///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAAAAAAAA///////QAAAAAB6S3fv////////////////////31HwOAAAAAAAAAEXv////////////////////////////3CYAAAAAACPx///////////////////////////////XCQAAAACZ/////////////////////////////////2gAAAAA4f////////////////////////////////+wAAAAAPz/////9szMzMzMzMzMzMzMzMzMzP//////zAAAAAD//////9AAAAAAAAAAAAAAAAAAAAD//////9AAAAAA6Ojo6Oi8AAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAHZHd+///////////////////////////yAAAAAAAQO3//////////////////////////////6YAAAAAH+7///////////////////////////////9MAAAAAJX///////////////////////////////+1AQAAAADf//////////////////////////////+0DwAAAAAA/P/////2zMzMzMzMzMzMzMzMzMzMw6FLAQAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD///////bMzMzMzMzMzMzMzMzMzMzMzMzMzKUAAAAA///////////////////////////////////QAAAAAP//////////////////////////////////0AAAAAD//////////////////////////////////9AAAAAA///////////////////////////////////QAAAAAP//////////////////////////////////0AAAAAAAACGU3vv///////////////////fWfxAAAAAAAAAAAEnx///////////////////////////fKQAAAAAAACbz/////////////////////////////9oKAAAAAACf////////////////////////////////aQAAAAAA4////////////////////////////////7AAAAAAAP3/////9szMzMzMzMzMzMzMzMzM///////MAAAAAAD//////9AAAAAAAAAAAAAAAAAAAP//////0AAAAAAAuLi4uLiVAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAGnMzMzMzMzMzMzMzMzMzMz//////88AAAAAAAAAAACE///////////////////////////CAAAAAAAAAAAAhP//////////////////////////qgAAAAAAAAAAAIT///////////////////////////kmAAAAAAAAAACE////////////////////////////lgAAAAAAAAAAhP///////////////////////////8UAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAsLCwsLCPAAAAAAAAAAAAAAAAAAAA///////QAAAAAP//////0AAAAAAAAAAAAAAAAAAAAP//////0AAAAAD7//////bMzMzMzMzMzMzMzMzMzMz//////8wAAAAA3P////////////////////////////////+vAAAAAI7/////////////////////////////////ZAAAAAAa6v//////////////////////////////1QgAAAAAADnq////////////////////////////3CUAAAAAAAAAGo7c+/////////////////////jXgA8AAAAAAAAAAAAAAAAAAAAAAAAAAAy4//////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAYzf///////wAAAAAAAAAAAAAAAAAAAAAAAAAAKN//////////AAAAAAAAAAAAAAAAAAAAAAAAADzt//////////8AAAAAAAAAAAAAAAAAAAAAAABT9////////////wAAAAAAAAAAAAAAAAAAAAAAb/3/////////////AAAAAAAAAAAAAAAAAAAAAY3///////////////8AAAAAAAAAAAAAAAAAAAeo/////////////////wAAAAAAAAAAAAAAAAAQwf/////////++P//////AAAAAAAAAAAAAAAAHtX/////////8lHQ//////8AAAAAAAAAAAAAAC/l/////////9gpAND//////wAAAAAAAAAAAABF8v////////+yDgAA0P//////AAAAAAAAAAAAXvr////////+gAEAAADQ//////8AAAAAAAAAAHv/////////8E0AAAAAAND//////wAAAAAAAACZ///////////lzMzMzMzM9v//////zMzMzAAAAP//////////////////////////////////AAAA//////////////////////////////////8AAAD//////////////////////////////////wAAAP//////////////////////////////////AAAA//////////////////////////////////8AAAAAAAAAAAAAAAAAAAAAAAAA0P//////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAADQ//////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAND//////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA0P//////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAADQ//////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAND//////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA0P//////AAAAAAAAAAD//////////////////////////////////9AAAAAA///////////////////////////////////QAAAAAP//////////////////////////////////0AAAAAD//////////////////////////////////9AAAAAA///////////////////////////////////QAAAAAP//////9szMzMzMzMzMzMzMzMzMzMzMzMzMpQAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///////2zMzMzMzMzMzMzMzMzMzMw6BHAQAAAAAAAP///////////////////////////////7EOAAAAAAD/////////////////////////////////sgEAAAAA//////////////////////////////////9KAAAAAP//////////////////////////////////pAAAAAD//////////////////////////////////8cAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAqKioqKiIAAAAAAAAAAAAAAAAAAAA///////QAAAAAP//////0AAAAAAAAAAAAAAAAAAAAP//////0AAAAAD7//////bMzMzMzMzMzMzMzMzMzMz//////8sAAAAA3f////////////////////////////////+sAAAAAJD/////////////////////////////////XgAAAAAc7P//////////////////////////////zgYAAAAAADzs////////////////////////////1h8AAAAAAAAAHJHd+/////////////////////fUewwAAAAAAAAAACCT3vv/////////////////////rAAAAAAAAAAAAEbw/////////////////////////6wAAAAAAAAAACPx//////////////////////////+sAAAAAAAAAACZ////////////////////////////rAAAAAAAAAAA4f///////////////////////////6wAAAAAAAAAAPz/////9szMzMzMzMzMzMzMzMzMzMyJAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///////2zMzMzMzMzMzMzMzMzMzMw6BHAQAAAAAAAP///////////////////////////////7EOAAAAAAD/////////////////////////////////sgEAAAAA//////////////////////////////////9KAAAAAP//////////////////////////////////pAAAAAD//////////////////////////////////8cAAAAA///////QAAAAAAAAAAAAAAAAAAAA///////QAAAAAP//////0AAAAAAAAAAAAAAAAAAAAP//////0AAAAAD//////9AAAAAAAAAAAAAAAAAAAAD//////9AAAAAA///////QAAAAAAAAAAAAAAAAAAAA///////QAAAAAP//////0AAAAAAAAAAAAAAAAAAAAP//////0AAAAAD8//////bMzMzMzMzMzMzMzMzMzMz//////8sAAAAA4P////////////////////////////////+sAAAAAJX/////////////////////////////////XgAAAAAf7v//////////////////////////////zgYAAAAAAD/s////////////////////////////1h8AAAAAAAAAHJHd+/////////////////////fUewwAAAAAAP//////////////////////99V/EAAAAAAA///////////////////////////eKAAAAAD////////////////////////////YCgAAAP////////////////////////////9nAAAA/////////////////////////////7AAAADMzMzMzMzMzMzMzMzMzMzMzP//////zAAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAACSX3/v////////////////////414MQAAAAAAAAAE/z////////////////////////////5i4AAAAAACv2///////////////////////////////mDwAAAACk/////////////////////////////////38AAAAA5v/////////////////////////////////GAAAAAP7/////9szMzMzMzMzMzMzMzMzMzP//////0AAAAAD//////9AAAAAAAAAAAAAAAAAAAAD//////9AAAAAA///////QAAAAAAAAAAAAAAAAAAAA///////QAAAAAP//////0AAAAAAAAAAAAAAAAAAAAP//////0AAAAAD//////9AAAAAAAAAAAAAAAAAAAAD//////9AAAAAA+f/////2zMzMzMzMzMzMzMzMzMzM///////KAAAAANT/////////////////////////////////qQAAAACD/////////////////////////////////1UAAAAAkf////////////////////////////////9mAAAAANn/////////////////////////////////sAAAAAD6/////////////////////////////////8sAAAAA///////QAAAAAAAAAAAAAAAAAAAA///////QAAAAAP//////0AAAAAAAAAAAAAAAAAAAAP//////0AAAAAD//////9AAAAAAAAAAAAAAAAAAAAD//////9AAAAAA///////QAAAAAAAAAAAAAAAAAAAA///////QAAAAAP//////0AAAAAAAAAAAAAAAAAAAAP//////0AAAAAD6//////bMzMzMzMzMzMzMzMzMzMz//////8kAAAAA2/////////////////////////////////+pAAAAAIv/////////////////////////////////VwAAAAAY6P//////////////////////////////yAQAAAAAADfp////////////////////////////0hwAAAAAAAAAGo7d+/////////////////////fTeAoAAAAAAAAAACOX3/v////////////////////414ERAAAAAAAAAEzz////////////////////////////4CoAAAAAACj1///////////////////////////////aCgAAAACi/////////////////////////////////2kAAAAA5f////////////////////////////////+wAAAAAP7/////9szMzMzMzMzMzMzMzMzMzP//////zAAAAAD//////9AAAAAAAAAAAAAAAAAAAAD//////9AAAAAA///////QAAAAAAAAAAAAAAAAAAAA///////QAAAAAP//////0AAAAAAAAAAAAAAAAAAAAP//////0AAAAAD//////9AAAAAAAAAAAAAAAAAAAAD//////9AAAAAA/v/////2zMzMzMzMzMzMzMzMzMzM///////QAAAAAOP/////////////////////////////////0AAAAACd/////////////////////////////////9AAAAAAJPL////////////////////////////////QAAAAAABG8P//////////////////////////////0AAAAAAAACGV3/v//////////////////////////9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//////9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///////QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAXHzMzMzMzMzMzMzMzMzMzMzMzMzMz//////8wAAAAAw/////////////////////////////////+vAAAAAFX/////////////////////////////////ZAAAAAABuP//////////////////////////////1QgAAAAAABHG////////////////////////////3CUAAAAAAAAAB3bW+v////////////////////jWfw8AAAAAAADMzMzMzKUAAAD//////9AAAAD//////9AAAAD//////9AAAAD//////9AAAAD//////9AAAAD//////9AAAAD//////9AAAAD//////9AAAAD//////9AAAAD//////9AAAADMzMzMzKUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADMzMzMzKUAAAD//////9AAAAD//////9AAAAD//////9AAAAD//////9AAAAD//////9AAAADMzMzMzMzMzMzMzMzMzMzMAAAAAP////////////////////8AAAAA/////////////////////wAAAAD/////////////////////AAAAAP////////////////////8AAAAA/////////////////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAP//////0AAAAAAAAADMzMzMzP//////9szMzMzMAAD/////////////////////AAD/////////////////////AAD/////////////////////AAD/////////////////////AAD/////////////////////AAAAAAAAAP//////0AAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAP//////0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAr+b9///95q9AAAAAAAAAAAAAAAAAAAAAX/r/RAAAAAAAAAB+/v///////////n0AAAAAAAAAAAAAAAABg////0QAAAAAAABL////////////////RwAAAAAAAAAAAAAHpv////9EAAAAAAAAu////////////////7kAAAAAAAAAAAAUxP//////RAAAAAAAAO3////////////////sAAAAAAAAAAAm3P///////0QAAAAAAAD//////00BAU///////wAAAAAAAAA/7v////////88AAAAAAAA//////8AAAAA//////8AAAAAAABe+f////////1wAAAAAAAAAP//////SwEBTf//////AAAAAACC//////////RNAAAAAAAAAADs////////////////6wAAAAem/////////+UxAAAAAAAAAAAAuv///////////////7gAABPD/////////88bAAAAAAAAAAAAAEn///////////////9FACbc/////////7MMAAAAAAAAAAAAAAAAfP7///////////56AD/t/////////5IDAAAAAAAAAAAAAAAAAABAr+f+///9569AAF35/////////G0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIH/////////80sAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB6X/////////4y9Esef+///95q9CAAAAAAAAAAAAAAAAAAAAE8P/////////zRqC/////////////n8AAAAAAAAAAAAAAAAAJtv/////////sQtN////////////////SQAAAAAAAAAAAAAAPu3/////////kAIAvP///////////////7oAAAAAAAAAAAAAXfn////////8agAAAO3////////////////sAAAAAAAAAAAAgP/////////ySQAAAAD//////00BAlH//////wAAAAAAAAAGpP/////////iLgAAAAAA//////8AAAAA//////8AAAAAAAAAhf/////////MGQAAAAAAAP//////SwEBT///////AAAAAAAAAJD///////+vCgAAAAAAAADs////////////////6wAAAAAAAACQ//////+NAgAAAAAAAAAAuf///////////////7YAAAAAAAAAkP////toAAAAAAAAAAAAAEf///////////////5DAAAAAAAAAJD///FHAAAAAAAAAAAAAAAAef7///////////53AAAAAAAAAACQ/+EsAAAAAAAAAAAAAAAAAABAr+j+///9560+AAAAAAAAAAAdkt77///835MdAAAAAAAAPu3//////////+0/AAAAABzs/////////////+wcAAAAj////////////////44AAADc////////////////2wAAAPr/////AAAAAP/////6AAAA//////8AAAAA//////8AAAD//////wAAAAD//////wAAAPn/////AAAAAP/////5AAAA2v///////////////9kAAACK////////////////iQAAABjo/////////////+gYAAAAADjq///////////qOQAAAAAAABuR3vz///zfkhsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////////////////////+tyMGQAAAAAAAP///////////////////////////////+k5AAAAAAD/////////////////////////////////6RoAAAAA//////////////////////////////////+NAAAAAP//////////////////////////////////3AAAAAD///////bMzMzMzMzMzMzMzMzMzMz2//////sAAAAA///////QAAAAAAAAAAAAAAAAAAAA0P//////AAAAAP//////0AAAAAAAAAAAAAAAAAAAAND//////wAAAAD//////9AAAAAAAAAAAAAAAAAAAADQ//////8AAAAA///////QAAAAAAAAAAAAAAAAAAAA0P//////AAAAAP//////0AAAAAAAAAAAAAAAAAAAAND//////wAAAAD//////9AAAAAAAAAAAAAAAAAAAADQ//////8AAAAA///////2zMzMzMzMzMzMzMzMzMzM9v/////7AAAAAP//////////////////////////////////3AAAAAD//////////////////////////////////40AAAAA/////////////////////////////////+oaAAAAAP///////////////////////////////+o6AAAAAAD/////////////////////////////3I0ZAAAAAAAA///////QAAAAAAAAAB/q////////nQAAAAAAAAAAAP//////0AAAAAAAAAAAPPn///////9yAAAAAAAAAAD//////9AAAAAAAAAAAABg/////////EkAAAAAAAAA///////QAAAAAAAAAAAAAIv////////xKQAAAAAAAP//////0AAAAAAAAAAAAAACtP///////9wSAAAAAAD//////9AAAAAAAAAAAAAAAA3T////////vwUAAAAA///////QAAAAAAAAAAAAAAAAIev///////+YAAAAAP//////0AAAAAAAAAAAAAAAAAA9+f///////wAAAAD//////9AAAAAAAAAAAAAAAAAAAGL///////8AAA==");
const FONT_TITLE = __vlw("AAAAYQAAAAsAAAAVAAAAAAAAABYAAAAGAAAAIAAAAAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAACEAAAAPAAAABQAAAAYAAAAPAAAAAAAAAAAAAAAiAAAADwAAAAkAAAAKAAAADwAAAAAAAAAAAAAAIwAAAA8AAAARAAAAEgAAAA8AAAAAAAAAAAAAACQAAAATAAAAEQAAABIAAAARAAAAAAAAAAAAAAAlAAAADwAAABQAAAAVAAAADwAAAAAAAAAAAAAAJgAAABAAAAAUAAAAFQAAAA8AAAAAAAAAAAAAACcAAAAPAAAABQAAAAYAAAAPAAAAAAAAAAAAAAAoAAAADwAAAAYAAAAHAAAADwAAAAAAAAAAAAAAKQAAAA8AAAAGAAAABwAAAA8AAAAAAAAAAAAAACoAAAAPAAAACwAAAAwAAAAPAAAAAAAAAAAAAAArAAAACwAAAAsAAAAMAAAACwAAAAAAAAAAAAAALAAAAAYAAAAFAAAABgAAAAMAAAAAAAAAAAAAAC0AAAAJAAAACwAAAAwAAAAJAAAAAAAAAAAAAAAuAAAABAAAAAUAAAAGAAAABAAAAAAAAAAAAAAALwAAAA8AAAAMAAAADQAAAA8AAAAAAAAAAAAAADAAAAAPAAAAEQAAABIAAAAPAAAAAAAAAAAAAAAxAAAADwAAAAkAAAAKAAAADwAAAAAAAAAAAAAAMgAAAA8AAAARAAAAEgAAAA8AAAAAAAAAAAAAADMAAAAPAAAAEQAAABIAAAAPAAAAAAAAAAAAAAA0AAAADwAAABAAAAARAAAADwAAAAAAAAAAAAAANQAAAA8AAAARAAAAEgAAAA8AAAAAAAAAAAAAADYAAAAPAAAAEQAAABIAAAAPAAAAAAAAAAAAAAA3AAAADwAAAA4AAAAPAAAADwAAAAAAAAAAAAAAOAAAAA8AAAARAAAAEgAAAA8AAAAAAAAAAAAAADkAAAAPAAAAEQAAABIAAAAPAAAAAAAAAAAAAAA6AAAADAAAAAUAAAAGAAAADAAAAAAAAAAAAAAAOwAAAA8AAAAGAAAABwAAAAwAAAAAAAAAAAAAADwAAAAOAAAACwAAAAwAAAANAAAAAAAAAAAAAAA9AAAACwAAAA0AAAAOAAAACwAAAAAAAAAAAAAAPgAAAA4AAAAKAAAACwAAAA0AAAAAAAAAAAAAAD8AAAAPAAAADwAAABAAAAAPAAAAAAAAAAAAAABAAAAADwAAABEAAAASAAAADwAAAAAAAAAAAAAAQQAAAA8AAAARAAAAEgAAAA8AAAAAAAAAAAAAAEIAAAAPAAAAEQAAABIAAAAPAAAAAAAAAAAAAABDAAAADwAAABEAAAASAAAADwAAAAAAAAAAAAAARAAAAA8AAAARAAAAEgAAAA8AAAAAAAAAAAAAAEUAAAAPAAAAEAAAABEAAAAPAAAAAAAAAAAAAABGAAAADwAAAA8AAAAQAAAADwAAAAAAAAAAAAAARwAAAA8AAAARAAAAEgAAAA8AAAAAAAAAAAAAAEgAAAAPAAAAEQAAABIAAAAPAAAAAAAAAAAAAABJAAAADwAAAAUAAAAGAAAADwAAAAAAAAAAAAAASgAAAA8AAAARAAAAEgAAAA8AAAAAAAAAAAAAAEsAAAAPAAAAEAAAABEAAAAPAAAAAAAAAAAAAABMAAAADwAAABEAAAASAAAADwAAAAAAAAAAAAAATQAAAA8AAAATAAAAFAAAAA8AAAAAAAAAAAAAAE4AAAAPAAAAEQAAABIAAAAPAAAAAAAAAAAAAABPAAAADwAAABEAAAASAAAADwAAAAAAAAAAAAAAUAAAAA8AAAARAAAAEgAAAA8AAAAAAAAAAAAAAFEAAAAPAAAAEwAAABQAAAAPAAAAAAAAAAAAAABSAAAADwAAABEAAAASAAAADwAAAAAAAAAAAAAAUwAAAA8AAAARAAAAEgAAAA8AAAAAAAAAAAAAAFQAAAAPAAAAEQAAABIAAAAPAAAAAAAAAAAAAABVAAAADwAAABEAAAASAAAADwAAAAAAAAAAAAAAVgAAAA8AAAAVAAAAFgAAAA8AAAAAAAAAAAAAAFcAAAAPAAAAGQAAABoAAAAPAAAAAAAAAAAAAABYAAAADwAAABEAAAASAAAADwAAAAAAAAAAAAAAWQAAAA8AAAASAAAAEgAAAA8AAAAAAAAAAAAAAFoAAAAPAAAAEQAAABIAAAAPAAAAAAAAAAAAAABbAAAADwAAAAYAAAAHAAAADwAAAAAAAAAAAAAAXAAAAA8AAAAMAAAADQAAAA8AAAAAAAAAAAAAAF0AAAAPAAAABgAAAAcAAAAPAAAAAAAAAAAAAABeAAAADwAAAAsAAAAMAAAADwAAAAAAAAAAAAAAXwAAAAQAAAARAAAAEgAAAAEAAAAAAAAAAAAAAGAAAAARAAAABgAAAAcAAAARAAAAAAAAAAAAAABhAAAADAAAAA4AAAAPAAAADAAAAAAAAAAAAAAAYgAAABAAAAAOAAAADwAAABAAAAAAAAAAAAAAAGMAAAAMAAAADwAAABAAAAAMAAAAAAAAAAAAAABkAAAAEAAAAA4AAAAPAAAAEAAAAAAAAAAAAAAAZQAAAAwAAAAOAAAADwAAAAwAAAAAAAAAAAAAAGYAAAAQAAAACQAAAAoAAAAQAAAAAAAAAAAAAABnAAAAEQAAAA4AAAAPAAAADAAAAAAAAAAAAAAAaAAAABAAAAAOAAAADwAAABAAAAAAAAAAAAAAAGkAAAARAAAABQAAAAYAAAARAAAAAAAAAAAAAABqAAAAFgAAAAkAAAAGAAAAEf////wAAAAAAAAAawAAABAAAAAOAAAADwAAABAAAAAAAAAAAAAAAGwAAAAQAAAABwAAAAgAAAAQAAAAAAAAAAAAAABtAAAADAAAABQAAAAVAAAADAAAAAAAAAAAAAAAbgAAAAwAAAAOAAAADwAAAAwAAAAAAAAAAAAAAG8AAAAMAAAADgAAAA8AAAAMAAAAAAAAAAAAAABwAAAAEQAAAA4AAAAPAAAADAAAAAAAAAAAAAAAcQAAABEAAAAOAAAADwAAAAwAAAAAAAAAAAAAAHIAAAAMAAAADAAAAA0AAAAMAAAAAAAAAAAAAABzAAAADAAAAA4AAAAPAAAADAAAAAAAAAAAAAAAdAAAABAAAAAJAAAACgAAABAAAAAAAAAAAAAAAHUAAAAMAAAADgAAAA8AAAAMAAAAAAAAAAAAAAB2AAAADAAAABEAAAASAAAADAAAAAAAAAAAAAAAdwAAAAwAAAAWAAAAFwAAAAwAAAAAAAAAAAAAAHgAAAAMAAAADwAAABAAAAAMAAAAAAAAAAAAAAB5AAAAEQAAAA4AAAAPAAAADAAAAAAAAAAAAAAAegAAAAwAAAAOAAAADwAAAAwAAAAAAAAAAAAAAHsAAAAPAAAABgAAAAcAAAAPAAAAAAAAAAAAAAB8AAAAEwAAAAUAAAAGAAAAEQAAAAAAAAAAAAAAfQAAAA8AAAAHAAAABwAAAA8AAAAAAAAAAAAAAH4AAAAIAAAACgAAAAsAAAAIAAAAAAAAAAAAAACwAAAADwAAAAoAAAALAAAADwAAAAAAAAAAAAAAtwAAAA8AAAALAAAADAAAAA8AAAAAAAAAAAD///84AP///zgA////OAD///84AP///zgA////OAD///84AP///zgA////OAD///84AP///zgAKCgoCAD///84AP///zgA////OAD///9w////AAD///9w////AAD///9w////AAD///9w////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMH//1QACvb//zgAAAAAAAAV/P/1CgBS///TAAAAAAAAAGP//6oAAKP//24AAAAA//////////////////8AAAD//////////////////wAAAP//////////////////AAAAKCir//+KKCjk//9QKCgAAAAAANf//zkAGv//8QMAAAAAKCg3///5LShw///FKCgAAAD//////////////////wAAAP//////////////////AAAA//////////////////8AAAAAPP//wgAAgf//fgAAAAAAAACK//95AADR//8zAAAAAAAAANn//zAAIP//5wEAAAAAAAAAAAAAADj///8AAAAAAAAAAAAAAAAAOP///wAAAAAAAAAABo7r///////////+3WYAAACO/////////////////1QAAOz/////////////////tAAA////VyhX////KCiG///HAAD///84ADj///8AACpgYEsAAP///zgAOP///wAAAAAAAAAA8f/////////////+3GIAAACi/////////////////1IAABG2////////////////tgAAAAAUJyhX////KCiG///IAABcXFwUADj///8AAHD//8gAAP///1coV////ygohv//xwAA7P////////////////+xAACM/////////////////0wAAAaO7P///////////t1iAAAAAAAAAAA4////AAAAAAAAAAAAAAAAADj///8AAAAAAAAAAAaK6f//8qYVAAAAAAAAZf10AAAAiv///////8EAAAAAAHf//3QAAADq/////////yEAAACL////dAAAAP///3JE////NwADnv////9gAAAA////Uxz///83B6/////+eQAAAADp/////////y6+////+FkAAAAAAIj////////UzP///+4+AAAAAAAABYnp///yxOz////eKAAAAAAAAAAAAAAAACji////6sby///xriAAAAAAAAA06////7Tj////////2AMAAAAAQvL///+SMP//////////LQAAAFH4///9cgA4////Ozz///84AAAAzP//91MAAC3////T1P///y0AAADM/+s5AAAAA9f////////XAwAAAMzaIwAAAAAAH7Dy///yrx4AAAAYrfX/////////9acQAAAAAAAAAMj//////////////84CAAAAAAAm/////////////////zAAAAAAADj///8oKCgoKCgo////OAAAAAAAOP///wAAAAAAAABAQEAOAAAAAAAz////VAEAAAAAAAAAAAAAAAAAAEf/////01UBAAAAAAAAAAAAAAAA2f///////9NWAQAntLS0AAAAAAD///+y9v/////UVzr///8AAAAAAP///zgYj/b/////6f///wAAAAAA////OAAAGJD2////////FQAAAAD///9XKCgoKEC4///////xdQYAAOz/////////////////////fQAAiP/////////////////g//+AAAAEh+v////////////hXwJZ2YAAAAAAAAAAAAAAAAAAAAAAAAADHwAA////OAD///84AP///zgA////OAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABozs/2wAjf///2wA7f///2wA////VxAA////OAAA////OAAA////OAAA////OAAA////OAAA////OAAA////OAAA////VxAA7f///2wAiv///2wABYzs/2w4//SnEwA4////wAA4/////yQIKP///zcAAP///zgAAP///zgAAP///zgAAP///zgAAP///zgAAP///zgAAP///zgIKP///zc4/////yM4////vgA4//SoEwAAAAAA////OAAAAAAdHQD///84DywAAJD+xv///8v5zwAA4f//////////Ih7q//////////ZRAAJa//////+PCgAAA8P//////+oaAAAn5///ofz/+lYAAAAVsbcBd9ozAAAAAAAACgABCgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4////AAAAAAAAADj///8AAAAAAAAAOP///wAAAAAA////////////AAD///////////8AAP///////////wAAKChX////KCgoAAAAADj///8AAAAAAAAAOP///wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///zgA////OAD///81AP//9A4A//paAACOKAAAACgoKCgoKCgoKAAA////////////AAD///////////8AAP///////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACgoKAgA////OAD///84AP///zgAAAAAAAAAAAAAl/8AAAAAAAAAAABt//8AAAAAAAAAAEb8//8AAAAAAAAAKPD//7wAAAAAAAAS2///2hEAAAAAAAW////vJgAAAAAAAJr///tEAAAAAAAAcP///2sAAAAAAABI/P//lgAAAAAAACrx//+8BAAAAAAAE93//9oRAAAAAAAAwf//7ycAAAAAAAAA///7RQAAAAAAAAAA//9rAAAAAAAAAAAA/5YAAAAAAAAAAAAAA4Pp////////////6H4CAACA/////////////////3wAAOj/////////////////5wAA////VygoKCgojP//////AAD///84AAAAAYj///////8AAP///zgAAAms/////////wAA////OAAXyf////F+////AAD///84K+D////gKzj///8AAP///33x////yRcAOP///wAA/////////6wJAAA4////AAD///////+JAQAAADj///8AAP//////jCgoKCgoV////gAA4P/////////////////eAABv/////////////////2sAAAB25////////////+ZxAAAAAAAAkf///zgAAABo/////zgAAET7/////zgAKO///////zgT3P///f///zh6uLi4bP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgABIfq////////////6IQEAACJ/////////////////4kAAO3/////////////////7gAA////VygoKCgoKChX////AABYWFgTAAAAAAAAADj///8AAAAAAAAAAAAAAAAAOP///wAAA4Ho///////////////zAACE/////////////////54AAOr///////////////6sDQAA////VygoKCgoKCgnEgAAAAD///84AAAAAAAAAAAAAAAAAP///1coKCgoKCgoKCgoKAAA////////////////////AAD///////////////////8AAP///////////////////wAABYjr///////////1qxYAAACL////////////////xAAAAO3/////////////////JAAA////VygoKCgoKCj///83AABQUFARAAAAAAAAAP///zgAAAAAAAAAAAAAAAAA////OAAAAACE//////////////8sAAAAAIT//////////////3gAAAAAhP//////////////7wAAAAAUKCgoKCgoKChX////AAAoKCgIAAAAAAAAADj///8AAP///1coKCgoKCgoV////wAA7P/////////////////rAACI/////////////////4YAAAOD6f///////////+uIBAAAAAAAAAAAAABE8v//OAAAAAAAAAAAAABb+v///zgAAAAAAAAAAAB1/v////84AAAAAAAAAAKR////////OAAAAAAAAAeq/////////zgAAAAAABDA////9Vj///84AAAAABzT////3y8A////OAAAACvi////vhQAAP///zgAAADv/////////////////wAA//////////////////8AAP//////////////////AAAoKCgoKCgoKCj///9XKAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAAD///84AAAA////////////////////AAD///////////////////8AAP///////////////////wAA////VygoKCgoKCgoKCgoAAD///84AAAAAAAAAAAAAAAAAP///1coKCgoKCgoJxIAAAAA/////////////////qsMAAD//////////////////50AAP//////////////////8wAAAAAAAAAAAAAAAAA4////AAAoKCgIAAAAAAAAADj///8AAP///1coKCgoKCgoV////wAA7P/////////////////rAACI/////////////////4QAAASH6v///////////+mDAwAABIXp////////////tAAAAACI//////////////+0AAAAAOz//////////////7QAAAAA////VygoKCgoKCgoHAAAAAD///84AAAAAAAAAAAAAAAAAP///1coKCgoKCgoJxIAAAAA/////////////////qsMAAD//////////////////50AAP//////////////////8wAA////OAAAAAAAAAA4////AAD///84AAAAAAAAADj///8AAP///1coKCgoKCgoV////wAA7P/////////////////rAACG/////////////////4QAAASH6v///////////+mDAwCA////////////86UTAID//////////////8AAgP///////////////yQUKCgoKCgoKCgo////NwAAAAAAAAAAAAD///84AAAAAAAAAAAAAP///zgAAAAAAAAAAAAA////OAAAAAAAAAAAAAD///84AAAAAAAAAAAAAP///zgAAAAAAAAAAAAA////OAAAAAAAAAAAAAD///84AAAAAAAAAAAAAP///zgAAAAAAAAAAAAA////OAAAAAAAAAAAAAD///84AAAAAAAAAAAAAP///zgABITp////////////64QDAACG/////////////////5kAAOv/////////////////+AAA////VygoKCgoKChX////AAD///84AAAAAAAAADj///8AAP///zgAAAAAAAAAOP///wAA7P/////////////////tAAC7/////////////////7wAAPD/////////////////8wAA////VygoKCgoKChX////AAD///84AAAAAAAAADj///8AAP///1coKCgoKCgoV////wAA7P/////////////////rAACI/////////////////4QAAASH6v///////////+mDAwAABIfq////////////6ocEAACI/////////////////4gAAOz/////////////////7AAA////VygoKCgoKChX////AAD///84AAAAAAAAADj///8AAP///zgAAAAAAAAAOP///wAA8v//////////////////AACe//////////////////8AAA2t/v///////////////wAAAAATJygoKCgoKChX////AAAAAAAAAAAAAAAAADj///8AASgoKCgoKCgoKCgoV////wAA4P/////////////////rAABg/////////////////4YAAABr5f///////////+uHBAAA////OAD///84AP///zgAKCgoCAAAAAAAAAAAAAAAAAAAAAAAAAAAACgoKAgA////OAD///84AP///zgA////OAAA////OAAA////OAAAKCgoCAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA2NjYLwAA////OAAA////NgAA///7FQAA//99AAAAt00AAAAAAAAAAAAAAABCAAAAAAAAAAAlsf8AAAAAAAAQjfr//wAAAAADauv/////AAAARtT/////5WEAALT/////9YELAAAA/////6YbAAAAAAD/////2k4AAAAAAIH1/////7stAAAAAByl/v////yYAAAAAAA4x/////8AAAAAAAAAWuL//wAAAAAAAAAACX70AAAAAAAAAAAAABoAACgoKCgoKCgoKCgoAAD//////////////wAA//////////////8AAP//////////////AAAoKCgoKCgoKCgoKAAA//////////////8AAP//////////////AAD//////////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOwAAAAAAAAAAAP+pIAAAAAAAAAD///eGDQAAAAAA/////+hkAgAAAHDu/////9BBAAAAEpH6/////7AAAAAAJrT/////AAAAAEbU/////wAAJ7T/////+Y0AkPr/////sSQAAP/////RQgAAAAD//+lmAgAAAAAA+IoOAAAAAAAAACIAAAAAAAAAAAD/////////////7IwGAAD///////////////+PAAD////////////////wAAAoKCgoKCgoKChX////AAAAAAAAAAAAAAA4////AAAAAAAAAAAAAAA4////AAAAAASI6//////////1AAAAAIT///////////+mAAAAAOj//////////7IQAAAAAP///1coKCgnFAAAAAAAANTU1C4AAAAAAAAAAAAAACgoKAgAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAEh+r////////////ohAQAAIn/////////////////jAAA7P/////////////////vAAD///9XKCgoKCgoKFf///8AAP///zgmwPj/978kOP///wAA////OMf//////8M4////AAD///84+/9JKEn/+Tj///8AAP///zj+/ygAKP//OP///wAA////ONr/////////////AAD///84Rez///////////8AAP///zgABCIoKCgoKCgoKAAA////VygoKCgoKCgoKCgoAADs//////////////////8AAIb//////////////////wAABIfq////////////////AAADgen////////////nfwMAAIT/////////////////gAAA6v/////////////////oAAD///9XKCgoKCgoKFf///8AAP///zgAAAAAAAAAOP///wAA////OAAAAAAAAAA4////AAD///84AAAAAAAAADj///8AAP///////////////////wAA////////////////////AAD///////////////////8AAP///1coKCgoKCgoV////wAA////OAAAAAAAAAA4////AAD///84AAAAAAAAADj///8AAP///zgAAAAAAAAAOP///wAA////OAAAAAAAAAA4////AAD///////////////SkEgAAAP////////////////+7AAAA//////////////////8hAAD///9XKCgoKCgoKP///zcAAP///zgAAAAAAAAA////OAAA////VygoKCgoKCj///83AAD//////////////////ygAAP//////////////////hAAA///////////////////xAAD///84AAAAAAAAADj///8AAP///zgAAAAAAAAAOP///wAA////VygoKCgoKChX////AAD//////////////////+gAAP//////////////////gAAA////////////////6YMDAAADg+n///////////////8AAIT//////////////////wAA6v//////////////////AAD///91KCgoKCgoKCgoKCgAAP///zgAAAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAAAA////dygoKCgoKCgoKCgoAADq//////////////////8AAIT//////////////////wAABIfq////////////////AAD////////////////nfwMAAP//////////////////gAAA///////////////////oAAD///9XKCgoKCgoKFf///8AAP///zgAAAAAAAAAOP///wAA////OAAAAAAAAAA4////AAD///84AAAAAAAAADj///8AAP///zgAAAAAAAAAOP///wAA////OAAAAAAAAAA4////AAD///84AAAAAAAAADj///8AAP///zgAAAAAAAAAOP///wAA////VygoKCgoKChX////AAD//////////////////+gAAP//////////////////gAAA////////////////6YMDAAD//////////////////wAA//////////////////8AAP//////////////////AAD///9XKCgoKCgoKCgoKAAA////OAAAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAAD///////////////8AAAAA////////////////AAAAAP///////////////wAAAAD///9XKCgoKCgoKCgAAAAA////OAAAAAAAAAAAAAAAAP///1coKCgoKCgoKCgoAAD//////////////////wAA//////////////////8AAP//////////////////AAD//////////////////wD//////////////////wD//////////////////wD///9XKCgoKCgoKCgoKAD///84AAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAD///////////////8AAAD///////////////8AAAD///////////////8AAAD///9XKCgoKCgoKCgAAAD///84AAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAADgen////////////pgwMAAIT/////////////////hAAA6v/////////////////rAAD///9XKCgoKCgoKFf///8AAP///zgAAAAAAAAAFWRkZAAA////OAAAAAAAAAAAAAAAAAD///84AAAAAID///////8AAP///zgAAAAAgP///////wAA////OAAAAACA////////AAD///84AAAAABQoKFf///8AAP///zgAAAAAAAAAOP///wAA////VygoKCgoKChX////AADp/////////////////+QAAIT/////////////////eQAABIXq////////////6H4CAAD///84AAAAAAAAAAD///84AP///zgAAAAAAAAAAP///zgA////OAAAAAAAAAAA////OAD///84AAAAAAAAAAD///84AP///zgAAAAAAAAAAP///zgA////OAAAAAAAAAAA////OAD///////////////////84AP///////////////////zgA////////////////////OAD///9XKCgoKCgoKCj///84AP///zgAAAAAAAAAAP///zgA////OAAAAAAAAAAA////OAD///84AAAAAAAAAAD///84AP///zgAAAAAAAAAAP///zgA////OAAAAAAAAAAA////OAD///84AP///zgA////OAD///84AP///zgA////OAD///84AP///zgA////OAD///84AP///zgA////OAD///84AP///zgA////OAAAAAAAAAAAAAAAADj///8AAAAAAAAAAAAAAAAAOP///wAAAAAAAAAAAAAAAAA4////AAAAAAAAAAAAAAAAADj///8AAAAAAAAAAAAAAAAAOP///wAAAAAAAAAAAAAAAAA4////AAAAAAAAAAAAAAAAADj///8AAAAAAAAAAAAAAAAAOP///wAAAAAAAAAAAAAAAAA4////AAAAAAAAAAAAAAAAADj///8AAPT09DUAAAAAAAAAOP///wAA////VygoKCgoKChX////AADr/////////////////+gAAIb/////////////////gAAABIXq////////////6oMDAAD///84AAAAAAAATv7//4AA////OAAAAAAALPP///k6AP///zgAAAAAFN7///9gAAD///84AAAABcD///+JAAAA////OAAAAJf///+xAgAAAP///zgAAGv////RDAAAAAD////////////oHgAAAAAA////////////VgAAAAAAAP///////////9gQAAAAAAD///9XKCiO////vQUAAAAA////OAAAAq////+dAAAAAP///zgAAAALzv///3gAAAD///84AAAAABvl///+VAAA////OAAAAAAAM/X///Y1AP///zgAAAAAAABS/v//gAD///84AAAAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAAAA////VygoKCgoKCgoKCgoAAD///////////////////8AAP///////////////////wAA////////////////////AAD///+7BAAAAAAAAAAEvP///wAA/////5sAAAAAAAAAmv////8AAP//////dwAAAAAAdf//////AAD///////5UAAAAT/3//////wAA////////9jYAMvT///////8AAP///4r9///oO+X///2H////AAD///84dP////////9yOP///wAA////OACX//////+YADj///8AAP///zgAA7f///+5BAA4////AAD///84AAAN0f/UDgAAOP///wAA////OAAAABzOIAAAADj///8AAP///zgAAAAAAgAAAAA4////AAD///84AAAAAAAAAAAAOP///wAA////OAAAAAAAAAAAADj///8AAP///zgAAAAAAAAAAAA4////AAD///+7BAAAAAAAADj///8AAP////+YAAAAAAAAOP///wAA//////9wAAAAAAA4////AAD///////1LAAAAADj///8AAP////////ItAAAAOP///wAA////i/7//+EYAAA4////AAD///84ef///8kIADj///8AAP///zgAoP///6kBOP///wAA////OAAGwf///4M4////AAD///84AAAT3P///5T///8AAP///zgAAAAn7////////wAA////OAAAAABD+///////AAD///84AAAAAABl//////8AAP///zgAAAAAAACN/////wAA////OAAAAAAAAAKy////AAAEhOn////////////ofwMAAIf/////////////////gAAA6v/////////////////oAAD///9XKCgoKCgoKFf///8AAP///zgAAAAAAAAAOP///wAA////OAAAAAAAAAA4////AAD///84AAAAAAAAADj///8AAP///zgAAAAAAAAAOP///wAA////OAAAAAAAAAA4////AAD///84AAAAAAAAADj///8AAP///zgAAAAAAAAAOP///wAA////VygoKCgoKChX////AADq/////////////////+gAAIf/////////////////gAAABIfq////////////6YMDAAD////////////////ofwIAAP//////////////////fQAA///////////////////nAAD///9XKCgoKCgoKFf///8AAP///zgAAAAAAAAAOP///wAA////OAAAAAAAAAA4////AAD///84AAAAAAAAADj///8AAP//////////////////7wAA//////////////////+TAAD////////////////+pwoAAP///1coKCgoKCgoJxIAAAAA////OAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAAAAAEhOn////////////ofwMAAAAAh/////////////////+AAAAAAOr/////////////////6AAAAAD///9XKCgoKCgoKFf///8AAAAA////OAAAAAAAAAA4////AAAAAP///zgAAAAAAAAAOP///wAAAAD///84AAAAAAAAADj///8AAAAA////OAAAAAAAAAA4////AAAAAP///zgAAAAAAAAAOP///wAAAAD///84AAAAAAAAADj///8AAAAA////OAAAAAAAAAA4////AAAAAP///1coKCgoKCgoV////ygoAADq/////////////////////wAAh/////////////////////8AAASH6v//////////////////AAD////////////////ofwIAAP//////////////////fQAA///////////////////nAAD///9XKCgoKCgoKFf///8AAP///zgAAAAAAAAAOP///wAA////OAAAAAAAAAA4////AAD///84AAAAAAAAADj///8AAP//////////////////7wAA//////////////////+TAAD////////////////+pwoAAP///1coKChc/////zsAAAAA////OAAAAABQ/f//3RUAAAD///84AAAAAABy////xQcAAP///zgAAAAAAACW////pQAA////OAAAAAAAAAO2////AAAEg+n////////////pgwMAAIX/////////////////hAAA6v/////////////////rAAD///9XKCgoKCgoKFf///8AAP///zgAAAAAAAAAFWBgYAAA////OAAAAAAAAAAAAAAAAADx///////////////ofwMAAJ7/////////////////gQAADar+///////////////qAAAAABInKCgoKCgoKFf///8AAGRkZBUAAAAAAAAAOP///wAA////VygoKCgoKChX////AADt/////////////////+oAAIz/////////////////ggAABYjq////////////6YMDAAD///////////////////8AAP///////////////////wAA////////////////////AAAoKCgoKCj///9XKCgoKCgAAAAAAAAAAP///zgAAAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAP///zgAAAAAAAAAAAAAAAAA////OAAAAAAAAAD///84AAAAAAAAADj///8AAP///zgAAAAAAAAAOP///wAA////OAAAAAAAAAA4////AAD///84AAAAAAAAADj///8AAP///zgAAAAAAAAAOP///wAA////OAAAAAAAAAA4////AAD///84AAAAAAAAADj///8AAP///zgAAAAAAAAAOP///wAA////OAAAAAAAAAA4////AAD///84AAAAAAAAADj///8AAP///zgAAAAAAAAAOP///wAA////VygoKCgoKChX////AADq/////////////////+gAAIf/////////////////gAAABIfq////////////6YMDAA/q///LAgAAAAAAAAAAAAAf9///qABk////YwAAAAAAAAAAAACs///2HQACzf//6Q8AAAAAAAAAAEH///9+AAAAOv///40AAAAAAAAAA9L//+AIAAAAAKT///ooAAAAAAAAa////1MAAAAAABv0//+3AAAAAAAS7f//vgAAAAAAAAB6////TAAAAACV///8LAAAAAAAAAAH3f//2wYAAC38//+TAAAAAAAAAAAAT////3cAAL///+wRAAAAAAAAAAAAALn///MZVf///2gAAAAAAAAAAAAAACn7//+p4P//0AMAAAAAAAAAAAAAAACP////////PwAAAAAAAAAAAAAAAAAP6v////+oAAAAAAAAAAAAAAAAAAAAZP////YdAAAAAAAAAAAAAAAAAAAAAsz//34AAAAAAAAAABn8//9iAAAAAABk///xCQAAAAAAyP//rAAAuP//wQAAAAAAwv///1kAAAAAJv///08AAFr///4hAAAAIf7///+4AAAAAIT//+sFAAAJ8v//fgAAAH///////RoAAAHh//+TAAAAAJ7//9sAAADc//////92AABB////NQAAAABA////OwA8////2f//1QAAoP//1wAAAAAAAeD//5kAmv//203///80CvP//3kAAAAAAACE///vEPD//34E6P//k13///4dAAAAAAAAJ////63///4hAI7//+zA//++AAAAAAAAAADJ///////BAAAv////////YAAAAAAAAAAAa///////YwAAAND/////9QwAAAAAAAAAABP5////9g4AAABx/////6QAAAAAAAAAAAAAr////6cAAAAAFvv///9GAAAAAAAAAAAAAFH///9JAAAAAACz///lAgAAAAAAAAAAAAAG7P/nAwAAAAAAVP//igAAAAAAAAD////BBgAAAAAABcH///8AAKr///+eAAAAAACc////qgAACcz///92AAAAc////8oJAAAAGuT///1PAEv9///jGQAAAAAAMvX///Rc8v//9DEAAAAAAAAAU/7///////5QAAAAAAAAAAAAe///////dgAAAAAAAAAAAAAB2P///9UAAAAAAAAAAAAAAHv//////3cAAAAAAAAAAABT/v///////lEAAAAAAAAAMvX///Ng9f//9DEAAAAAABrk///9TQBS/v//5BoAAAAJy////3QAAAB5////zAoAAKr///+dAAAAAACg////rAAA////wQUAAAAAAAbB////AJ3///5OAAAAAAAAACXw///TCQrU///xJwAAAAAADNT///QpAAAr9f//1g0AAAAAq////18AAAAAYv///60BAAB4////oAAAAAAAAKP///96AEX9///WCwAAAAAAAAzY///9aO3///YsAAAAAAAAAAAv9////////2QAAAAAAAAAAAAAaP//////pgAAAAAAAAAAAAAAAKn////aDQAAAAAAAAAAAAAAAA7///9IAAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAAAAAD///84AAAAAAAAAAD///////////////////8AAP///////////////////wAA////////////////////AAAoKCgoKCgoKCiI/////6UAAAAAAAAAAAABg/////+CAAAAAAAAAAAAB6f////5XgAAAAAAAAAAABTE////7j8AAAAAAAAAAAAm3P///9wmAAAAAAAAAAAAP+7////EFAAAAAAAAAAAAF35////pwcAAAAAAAAAAACB/////4QBAAAAAAAAAAAApf////+IKCgoKCgoKCgoAAD///////////////////8AAP///////////////////wAA////////////////////AAD/////cAD/////cAD/////cAD///9XEQD///84AAD///84AAD///84AAD///84AAD///84AAD///84AAD///84AAD///9XEQD/////cAD/////cAD/////cAD/lQAAAAAAAAAAAAD//2sAAAAAAAAAAAD///tEAAAAAAAAAAC8///vJgAAAAAAAAAR2v//2hEAAAAAAAAAJ+///7wEAAAAAAAAAEX7//+VAAAAAAAAAABs////awAAAAAAAAAAlv//+0QAAAAAAAAABLz//+8mAAAAAAAAABHa///ZEQAAAAAAAAAn7///uwAAAAAAAAAARfz//wAAAAAAAAAAAGz//wAAAAAAAAAAAACW/zD/////ODD/////ODD/////OAco////OAAA////OAAA////OAAA////OAAA////OAAA////OAAA////OAAA////OAco////ODD/////ODD/////ODD/////ONjY2NjY2NjY2NgA2AAAAAAAAAAA2ADYAAAAAAAAAADYANgAAAAAAAAAANgA2AAAAAAAAAAA2ADYAAAAAAAAAADYANgAAAAAAAAAANgA2AAAAAAAAAAA2ADYAAAAAAAAAADYANgAAAAAAAAAANgA2AAAAAAAAAAA2ADYAAAAAAAAAADYANgAAAAAAAAAANgA2AAAAAAAAAAA2ADV1dXW1tfX19jYAAAoKCgoKCgoKCgoKCgoKCgAAP///////////////////wAA////////////////////AAD///////////////////8AEfz//z0AAMn//4IAAIT//8cAAD////wQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP////////////WpFQAA///////////////CAAD///////////////8lACgoKCgoKCgoKP///zgA////////////////OAD///////////////84AP///////////////zgA////VygoKCgo////OAD///9XKCgoKCj///84AOj//////////////zgAhf//////////////OAAEhuz///////////84AP///zgAAAAAAAAAAAAA////OAAAAAAAAAAAAAD///84AAAAAAAAAAAAAP///zgAAAAAAAAAAAAA////////////9akUAAD//////////////8IAAP///////////////yUA////VygoKCgo////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///1coKCgoKP///zgA////////////////JQD//////////////8QAAP////////////WsFQAAA4Lp////////////gAAAhv//////////////gAAA7P//////////////gAAA////VygoKCgoKCgoFAAA////OAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAAA////VygoKCgoKCgoFAAA7P//////////////gAAAiP//////////////gAAABIXq////////////gAAAAAAAAAAAAAAA////OAAAAAAAAAAAAAD///84AAAAAAAAAAAAAP///zgAAAAAAAAAAAAA////OAAGi+z///////////84AI7//////////////zgA7f//////////////OAD///9XKCgoKCj///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////VygoKCgo////OADu//////////////84AJD//////////////zgABo7t////////////OAAFiez////////0pRAAAIr/////////////tQAA7f//////////////HgD///9XKCgoKCj///83AP///1coKCgoKP///zgA////////////////OAD///////////////84AP///////////////zgA////VygoKCgoKCgoCADt//////////////84AIz//////////////zgABYzt////////////OAAFi+3/////gACK////////gADt////////gAD///9XKCgoFAD/////////gAD/////////gAD/////////gAD///9XKCgoFAD///84AAAAAAD///84AAAAAAD///84AAAAAAD///84AAAAAAD///84AAAAAAD///84AAAAAAD///84AAAAAAD///84AAAAAAAEhuv////////1qRMAAIr/////////////vgAA7f//////////////IgD///9XKCgoKCj///83AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////VygoKCgo////OADt//////////////84AIz//////////////zgABYrt////////////OAAAAAAAAAAAAAD///84AAACKCgoKCgoKP///zcAABD/////////////IwAAEP///////////8IAAAAQ//////////asFQAA////OAAAAAAAAAAAAAD///84AAAAAAAAAAAAAP///zgAAAAAAAAAAAAA////OAAAAAAAAAAAAAD////////////1pxMAAP//////////////vgAA////////////////JAD///9XKCgoKCj///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAAoKCgIAP///zgA////OAD///84AAAAAAAA////OAD///84AP///zgA////OAD///84AP///zgA////OAD///84AP///zgA////OAD///84AP///zgAAAAAACgoKAgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAAAAAAAAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgAAAAAAP///zgoKCgoKP///zf//////////x//////////ugD///////WpEwAA////OAAAAAAAAAAAAAD///84AAAAAAAAAAAAAP///zgAAAAAAAAAAAAA////OAAAAAAAAAAAAAD///84AAAAA6X///8AAP///zgAAAOn////fQAA////OAAEqf///4cAAAD///84BKr///+RAAAAAP//////////mwEAAAAA/////////84CAAAAAAD//////////1sAAAAAAP///1ct1///+DoAAAAA////OAAk7f//6iEAAAD///84AABB+///1Q4AAP///zgAAABo////uAAA////OAAAAACT////AAD///84AAAA////OAAAAP///zgAAAD///84AAAA////OAAAAP///zgAAAD///84AAAA////OAAAAP///zgAAAD///84AAAA////OAAAAP///zgAAAD///9XKBQA7f////+AAIv/////gAAGkO///4AA///////////////////1qxUAAAD/////////////////////wgAAAP//////////////////////JQAA////VygoKP///1coKCj///84AAD///84AAAA////OAAAAP///zgAAP///zgAAAD///84AAAA////OAAA////OAAAAP///zgAAAD///84AAD///84AAAA////OAAAAP///zgAAP///zgAAAD///84AAAA////OAAA////OAAAAP///zgAAAD///84AAD///84AAAA////OAAAAP///zgAAP///zgAAAD///84AAAA////OAAA////////////9agUAAD//////////////8IAAP///////////////yUA////VygoKCgo////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgABYns////////9agUAACK/////////////8IAAO3//////////////yUA////VygoKCgo////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///1coKCgoKP///zgA7f//////////////JQCM/////////////8QAAAWM7f////////WsFQAA////////////9agUAAD//////////////8IAAP///////////////yUA////VygoKCgo////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///1coKCgoKP///zgA////////////////JQD//////////////8QAAP////////////asFQAA////OAAAAAAAAAAAAAD///84AAAAAAAAAAAAAP///zgAAAAAAAAAAAAA////OAAAAAAAAAAAAAD///84AAAAAAAAAAAAAAaL7P///////////zgAjv//////////////OADt//////////////84AP///1coKCgoKP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///9XKCgoKCj///84AO7//////////////zgAkP//////////////OAAGju7///////////84AAAAAAAAAAAAAP///zgAAAAAAAAAAAAA////OAAAAAAAAAAAAAD///84AAAAAAAAAAAAAP///zgAAAAAAAAAAAAA////OAADf+f/////////AACF////////////AADs////////////AAD///9XKCgoKCgoAAD///84AAAAAAAAAAD///84AAAAAAAAAAD///84AAAAAAAAAAD///84AAAAAAAAAAD///84AAAAAAAAAAD///84AAAAAAAAAAD///84AAAAAAAAAAD///84AAAAAAAAAAAIke3////////0pxMAAJb/////////////vwAA8///////////////JAD///9XKCgoKCiYmJghAPj///////////SjDwAAr/////////////+xAAAVuv////////////8dAAAAFigoKCgoKP///zcAmJiYQCgoKCgo////NwDt//////////////8eAIz/////////////tQAABYzt////////9KMPAAD///84AAAAAAD///84AAAAAAD///84AAAAAAD///84AAAAAAD/////////gAD/////////gAD/////////gAD///9XKCgoFAD///84AAAAAAD///84AAAAAAD///84AAAAAAD///84AAAAAAD///9XKCgoFADp////////gACG////////gAAEiu7/////gAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////VygoKCgo////OADt//////////////8lAI3/////////////xAAABo7t////////9awVAEn///9qAAAAAAAAAFv///9TALr//+kNAAAAAAAH4P//xAAALv3//4QAAAAAAHX///42AAAAnP//9hsAAAAS7///pQAAAAAZ9P//ngAAAI////cfAAAAAAB+///9LgAi+f//hwAAAAAAAArk//+4AKn//+kOAAAAAAAAAGD///98////aAAAAAAAAAAAAs7//////9UDAAAAAAAAAAAAQv//////SQAAAAAAAAAAAAAAs////7oAAAAAAAAAAAAAAAAo+//9LgAAAAAAABf6//9ZAAAAALX//9gCAAAAMf///zYArP//xQAAACb+////UgAAAJT//9UAAEb///8xAACW/////8kAAAju//9zAAAB3f//nQAS9f//////QABa///7FgAAAHr///YSeP////3//7cAvf//sAAAAAAY+///eeT//82b////Uf7//04AAAAAAK7///n///9cJ/3///X//+gEAAAAAABI///////lBQCv//////+LAAAAAAAAAt//////egAAOf//////KQAAAAAAAAB8////9hMAAADD////xwAAAAAAAAAAGfv//5gAAAAATf///2YAAAAAAAAAAACv//4pAAAAAAHV//YOAAAAAAD////MDAAAAA7S////AACU////uAUABr3///+UAAACrf///6EBpP///60CAAAACMP////O////wggAAAAAABHV///////VEQAAAAAAAAAd5v///+YdAAAAAAAAAAA29v////Y2AAAAAAAAAB/o///////oHwAAAAAADtT///+y////1A4AAAAEuf///44Aj////7kEAACZ////sAIAArD///+YAAD////LCgAAAArL////AAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////OAAAAAAA////OAD///84AAAAAAD///84AP///zgAAAAAAP///zgA////VygoKCgo////OADt//////////////84AIr//////////////zgABYrs////////////OAAAAAAAAAAAAAD///84AAACKCgoKCgoKP///zcAABD/////////////IAAAEP///////////74AAAAQ//////////atFgAA////////////////AAD///////////////8AAP///////////////wAAKCgoKCgogv7///+hAAAAAAAABJD////6awAAAAAAABfC////5TkAAAAAAAA55f///8IXAAAAAAAAavr///+RBAAAAAAAAKH////+gigoKCgoKAAA////////////////AAD///////////////8AAP///////////////wAABYjq/3AAjP///3AA7f///3AA////VxEA////OAA8////OADY///zIgDY//+ZAADD////NgAH////OAAA////OAAA////VxEA7f///3AAiv///3AABIjq/3AA////OAD///84AP///zgA////OAD///84AP///zgA////OAD///84AP///zgA////OAD///84AP///zgA////OAD///84AP///zgA////OAD///84AP///zgA////ODT/9KcTAAA0////wAAANP////8kAAgo////NwAAAP///zgAAAD///9zAAAA3v///xAAAGH///8QAAD9///sCgAA////PgAAAP///zgACCj///83ADT/////IwA0////vgAANP/0pxMAAAAAGhgAAAAAAAAA6P//35BGOYcAAP//////////AABoExdetfHvugAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJ+5v//534CAAB8////////fAAA5f///////+QAAP///1dX////AAD///9XV////wAA5P///////+MAAHf///////93AAABeeb//+d6AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA2NjY2NjY2NjY2ADYAAAAAAAAAADYANgAAAAAAAAAANgA2AAAAAAAAAAA2ADYAAAAAAAAAADYANgAAAAAAAAAANgA2AAAAAAAAAAA2ADYAAAAAAAAAADYANgAAAAAAAAAANgA2AAAAAAAAAAA2ADYAAAAAAAAAADYANgAAAAAAAAAANgA2AAAAAAAAAAA2ADYAAAAAAAAAADYANXV1dbW19fX2NgA");
const FONT_VALUE = __vlw("AAAAYQAAAAsAAAAPAAAAAAAAABAAAAAEAAAAIAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAACEAAAALAAAAAwAAAAQAAAALAAAAAAAAAAAAAAAiAAAACwAAAAcAAAAIAAAACwAAAAAAAAAAAAAAIwAAAAsAAAANAAAADgAAAAsAAAAAAAAAAAAAACQAAAAOAAAADAAAAA0AAAANAAAAAAAAAAAAAAAlAAAADQAAAA8AAAAQAAAADAAAAAAAAAAAAAAAJgAAAAwAAAAOAAAADwAAAAsAAAAAAAAAAAAAACcAAAALAAAABAAAAAUAAAALAAAAAAAAAAAAAAAoAAAACwAAAAUAAAAGAAAACwAAAAAAAAAAAAAAKQAAAAsAAAAFAAAABgAAAAsAAAAAAAAAAAAAACoAAAALAAAACAAAAAkAAAALAAAAAAAAAAAAAAArAAAABwAAAAgAAAAJAAAABwAAAAAAAAAAAAAALAAAAAQAAAAEAAAABQAAAAIAAAAAAAAAAAAAAC0AAAAHAAAACAAAAAkAAAAHAAAAAAAAAAAAAAAuAAAAAwAAAAQAAAAFAAAAAwAAAAAAAAAAAAAALwAAAAwAAAAJAAAACgAAAAsAAAAAAAAAAAAAADAAAAALAAAADQAAAA4AAAALAAAAAAAAAAAAAAAxAAAACwAAAAYAAAAGAAAAC/////8AAAAAAAAAMgAAAAsAAAANAAAADgAAAAsAAAAAAAAAAAAAADMAAAALAAAADAAAAA0AAAALAAAAAAAAAAAAAAA0AAAACwAAAAwAAAANAAAACwAAAAAAAAAAAAAANQAAAAsAAAANAAAADgAAAAsAAAAAAAAAAAAAADYAAAALAAAADQAAAA4AAAALAAAAAAAAAAAAAAA3AAAACwAAAAsAAAAMAAAACwAAAAAAAAAAAAAAOAAAAAsAAAANAAAADgAAAAsAAAAAAAAAAAAAADkAAAALAAAADQAAAA4AAAALAAAAAAAAAAAAAAA6AAAACQAAAAQAAAAFAAAACQAAAAAAAAAAAAAAOwAAAAsAAAAEAAAABQAAAAkAAAAAAAAAAAAAADwAAAALAAAACAAAAAkAAAAKAAAAAAAAAAAAAAA9AAAACAAAAAoAAAALAAAACAAAAAAAAAAAAAAAPgAAAAsAAAAIAAAACQAAAAoAAAAAAAAAAAAAAD8AAAALAAAACgAAAAsAAAALAAAAAAAAAAAAAABAAAAACwAAAA0AAAAOAAAACwAAAAAAAAAAAAAAQQAAAAsAAAANAAAADgAAAAsAAAAAAAAAAAAAAEIAAAALAAAADQAAAA4AAAALAAAAAAAAAAAAAABDAAAACwAAAA0AAAAOAAAACwAAAAAAAAAAAAAARAAAAAsAAAANAAAADgAAAAsAAAAAAAAAAAAAAEUAAAALAAAADAAAAA0AAAALAAAAAAAAAAAAAABGAAAACwAAAAwAAAANAAAACwAAAAAAAAAAAAAARwAAAAsAAAANAAAADgAAAAsAAAAAAAAAAAAAAEgAAAALAAAADQAAAA4AAAALAAAAAAAAAAAAAABJAAAACwAAAAQAAAAFAAAACwAAAAAAAAAAAAAASgAAAAsAAAANAAAADgAAAAsAAAAAAAAAAAAAAEsAAAALAAAADAAAAA0AAAALAAAAAAAAAAAAAABMAAAACwAAAA0AAAAOAAAACwAAAAAAAAAAAAAATQAAAAsAAAAOAAAADwAAAAsAAAAAAAAAAAAAAE4AAAALAAAADQAAAA4AAAALAAAAAAAAAAAAAABPAAAACwAAAA0AAAAOAAAACwAAAAAAAAAAAAAAUAAAAAsAAAAMAAAADQAAAAsAAAAAAAAAAAAAAFEAAAALAAAADgAAAA8AAAALAAAAAAAAAAAAAABSAAAACwAAAA0AAAAOAAAACwAAAAAAAAAAAAAAUwAAAAsAAAANAAAADgAAAAsAAAAAAAAAAAAAAFQAAAALAAAADQAAAA4AAAALAAAAAAAAAAAAAABVAAAACwAAAA0AAAAOAAAACwAAAAAAAAAAAAAAVgAAAAsAAAAPAAAAEAAAAAsAAAAAAAAAAAAAAFcAAAALAAAAEgAAABMAAAALAAAAAAAAAAAAAABYAAAACwAAAA0AAAAOAAAACwAAAAAAAAAAAAAAWQAAAAsAAAAMAAAADQAAAAsAAAAAAAAAAAAAAFoAAAALAAAADQAAAA4AAAALAAAAAAAAAAAAAABbAAAACwAAAAQAAAAFAAAACwAAAAAAAAAAAAAAXAAAAAsAAAAJAAAACgAAAAsAAAAAAAAAAAAAAF0AAAALAAAABAAAAAUAAAALAAAAAAAAAAAAAABeAAAACwAAAAgAAAAJAAAACwAAAAAAAAAAAAAAXwAAAAMAAAANAAAADgAAAAEAAAAAAAAAAAAAAGAAAAANAAAABAAAAAUAAAANAAAAAAAAAAAAAABhAAAACQAAAAsAAAAMAAAACQAAAAAAAAAAAAAAYgAAAAwAAAAKAAAACwAAAAwAAAAAAAAAAAAAAGMAAAAJAAAACwAAAAwAAAAJAAAAAAAAAAAAAABkAAAADAAAAAsAAAAMAAAADAAAAAAAAAAAAAAAZQAAAAkAAAALAAAADAAAAAkAAAAAAAAAAAAAAGYAAAAMAAAABwAAAAgAAAAMAAAAAAAAAAAAAABnAAAADQAAAAsAAAAMAAAACQAAAAAAAAAAAAAAaAAAAAwAAAAKAAAACwAAAAwAAAAAAAAAAAAAAGkAAAANAAAABAAAAAUAAAANAAAAAAAAAAAAAABqAAAAEQAAAAcAAAAFAAAADf////0AAAAAAAAAawAAAAwAAAAKAAAACwAAAAwAAAAAAAAAAAAAAGwAAAAMAAAABgAAAAcAAAAMAAAAAAAAAAAAAABtAAAACQAAAA4AAAAPAAAACQAAAAAAAAAAAAAAbgAAAAkAAAALAAAADAAAAAkAAAAAAAAAAAAAAG8AAAAJAAAACwAAAAwAAAAJAAAAAAAAAAAAAABwAAAADQAAAAoAAAALAAAACQAAAAAAAAAAAAAAcQAAAA0AAAALAAAADAAAAAkAAAAAAAAAAAAAAHIAAAAJAAAACQAAAAoAAAAJAAAAAAAAAAAAAABzAAAACQAAAAsAAAAMAAAACQAAAAAAAAAAAAAAdAAAAAwAAAAHAAAACAAAAAwAAAAAAAAAAAAAAHUAAAAJAAAACwAAAAwAAAAJAAAAAAAAAAAAAAB2AAAACQAAAAwAAAANAAAACQAAAAAAAAAAAAAAdwAAAAkAAAAQAAAAEQAAAAkAAAAAAAAAAAAAAHgAAAAJAAAACwAAAAwAAAAJAAAAAAAAAAAAAAB5AAAADQAAAAsAAAAMAAAACQAAAAAAAAAAAAAAegAAAAkAAAALAAAADAAAAAkAAAAAAAAAAAAAAHsAAAALAAAABAAAAAUAAAALAAAAAAAAAAAAAAB8AAAADgAAAAMAAAAEAAAADAAAAAAAAAAAAAAAfQAAAAsAAAAFAAAABgAAAAsAAAAAAAAAAAAAAH4AAAAHAAAABwAAAAgAAAAHAAAAAAAAAAAAAACwAAAADQAAAAcAAAAIAAAADQAAAAAAAAAAAAAAtwAAAAsAAAAIAAAACQAAAAsAAAAAAAAAAAD/+AD/+AD/+AD/+AD/+AD/+AD/+AD/+AAIBwD/+AD/+AD/+AD/+AAA//gA//gAANjRANjRAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABL6wQAB4vEMAAAAAABk/2UAPP+RAAAAAP////////////8AAAD/////////////AAAACEz/iQgm/6wICAAAAACU/zcAb/9bAAAAAP////////////8AAAD/////////////AAAACGX/ZQhC/4gICAAAAACa/yoAdv9OAAAAAAAA0/ECAK//FwAAAAAAAAAAAPj/AAAAAAAAAAAAAPj/AAAAAAAAUuz////////qSAAA5P//////////4AAA//kICPj/CAju+wcA//gAAPj/AAAAAAAA4//////////pQgAAVfL/////////2wAAAAEICPj/CAjy/wYAAAAAAPj/AADw/wgA9/EICPj/CAjy/wYA2///////////2QAARur////////pQAAAAAAAAPj/AAAAAAAAAAAAAAAAAAAAAAAJAAAAVeX/5lYAAAAAAGq1AAAA5P///+QAAAAAfv+4AAAA//oU+v8AAAGS//5rAAAA4////+IABaX//GAAAAAAU+X/5lUKtv/3TwAAAAAAAAAAABHG//E/AAAAAAAAAAAAGtP/6TFT5v/mUwAAAAAl3//fJQDj////4gAAACfp/9QaAAD/+hT6/wAAAFz/xxIAAADk////4wAAAFy4CwAAAABV5v/mVQAAAAYBAAAAAAAAAAAAAAAAADzk///////3pAgAAAAA4f//////////awAAAAD/+QkICAgIbvSFAAAAAP34AAAAAAAAAAAAAAAD3/+0LwAAAAAAAAAAAMf/6//+qCYAAHx4AAAA//kHbOT//Jwd//gAAAD/+AAAB2vj//j/+AAAAP/5CQgICA919///oA0A4f////////////z/fgA63//////////YLXB2AAAAAAAAAAAAAAAAAAIA//gAAP/4AADY0QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA9498AAOL/4AAA//kIAAD/+AAAAP/4AAAA//gAAAD/+AAAAP/4AAAA//kIAADi/+AAAD7j3wAA5+A1AADo/9gAAAn/9wAAAP/4AAAA//gAAAD/+AAAAP/4AAAA//gAAAn/9wAA6P/YAADn4DUAAAAA//gAAAAAeS//+DV2ACz///////8kJqDx///wniQAGez//+oXAAB//7e7/3gAAABqGBhpAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPj/AAAAAAgI+P8ICAAA////////AAD///////8AAAAA+P8AAAAAAAD4/wAAAAAAAAAAAAAAAP/4AAD/9wAA/8oAAL4gAAAICAgICAgAAP///////wAA////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgHAAD/+AAA//gAAAAAAAAAAHeAAAAAAAAAP/yAAAAAAAAZ5/o5AAAAAATC/3AAAAAAAIz/qgAAAAAAUf/YDQAAAAAk8fUrAAAAAAnR/1wAAAAAAKD/lgAAAAAAAP/KBgAAAAAAAOweAAAAAAAAABQAAAAAAAAAADTd/////////9ouAADe////////////1AAA//kJCAgICYj///cAAP/4AAAACqv////4AAD/+AAAHM7/9lf/+AAA//gAOOf/5DMA//gAAP/4XPj/yRkAAP/4AAD/////pQgAAAD/+AAA////gwgICAgK//cAANn////////////PAAAw3P/////////ZKQAAAACd//gAAHD///gARfz+//gf4/SA//gAAAAA//gAAAAA//gAAAAA//gAAAAA//gAAAAA//gAAAAA//gAAAAA//gANd3/////////2i4AAN/////////////TAAD79QkICAgICAr/9wAAAAAAAAAAAAAA//gAAAAABwgICAgIC//3AABC5///////////0gAA6P//////////2i0AAP/4AQAAAAAAAAAAAAD/+QkICAgICAgIBwAA//////////////gAAP/////////////4AAOY+f///////94zAF/////////////YAHn0hAgICAgIC//3AAAAAAAAAAAAAf/4AAAAmP/////////yAAAAmP/////////uAAAABAgICAgICfn/AAAAAAAAAAAAAPj/AGfQcQgICAgICPj/AGH////////////gAASh+////////+Q8AAAAAAAAAAB1/vgAAAAAAAAABJn///gAAAAAAAAOuP////gAAAAAAB3S//RW//gAAAAAMub/3C0A//gAAABN9P+3EQAA//gAAAD9////////////AAD/////////////AAAICAgICAgI//gIAAAAAAAAAAAA//gAAAAAAAAAAAAA//gAAAD/////////////+AAA//////////////gAAP/5CQgICAgICAgHAAD/+AEAAAAAAAAAAAAA////////////2CsAAP/////////////SAAAICAgICAgICAr/9wAAAAAAAAAAAAAA//gAAN/aCQgICAgIC//3AADf////////////0AAANt7/////////2SsAADjf/////////0QAAADh//////////9EAAAA//kJCAgICAgIAgAAAP/4AQAAAAAAAAAAAAD////////////aLQAA/////////////9IAAP/4CAgICAgICv/3AAD/+AAAAAAAAAD/+AAA//kJCAgICAgL//cAAOH////////////QAAA43//////////bKwAA/////////981AAD//////////9gAAAgICAgICAr/9wAAAAAAAAAAAP/4AAAAAAAAAAAA//gAAAAAAAAAAAD/+AAAAAAAAAAAAP/4AAAAAAAAAAAA//gAAAAAAAAAAAD/+AAAAAAAAAAAAP/4AAAAAAAAAAAA//gAAELh/////////9M0AADq////////////1wAA//kJCAgICAgJ//gAAP/4AQAAAAAAAv/3AADc////////////1QAA4v///////////9sAAP/5CQgICAgICv/3AAD/+AAAAAAAAAD/+AAA/vkJCAgICAgL//YAANf////////////MAAAv3P/////////ZKAAAMtz/////////3TEAANr////////////XAAD/+QkICAgICAv/9wAA//gAAAAAAAAA//gAAP/5CQgICAgICP/4AADY////////////+AAAMNv///////////gAAAAAAAAAAAAAAv/4AAAHCAgICAgICAr/9wAAyP///////////9cAACnX/////////90xAAD/+AAA//gAAAgHAAAAAAAAAAAAAAAAAAAIBwAA//gAAP/4AAD/+AAA//gAAAgHAAAAAAAAAAAAAAAAAAAAAAAA+PAAAP/3AAD/zQAAxiUAAAAAAAAAAA8AAAAAACKvfwAAAAyG+P+AAAFe5v//pRoAyf//zDoAAAD//9UTAAAAAKL+/+xpAwAAADjJ///RMgAAAAFf5v+AAAAAAAAMiHgAAAAAAAAAAgAICAgICAgICAAA//////////8AAP//////////AAAICAgICAgICAAA//////////8AAP//////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAA5V0BAAAAAAD//8c2AAAAAGbq//6gGQAAAA+O+v/zTgAAAABo//+AAAAgq///50IAgvf/+YkNAAD//7IjAAAAANVFAAAAAAAABAAAAAAAAID/////////2y6A///////////UBAgICAgICAv/9wAAAAAAAAAA//gAAAAABwgICv/3AAA85v//////1QAA4f//////2S4AAP/5AQAAAAAAAAAoJgAAAAAAAAAA//gAAAAAAAAAAP/4AAAAAAAAADjf/////////9ouAADh////////////1QAA//kJCAgICAgK//cAAP/4AFbj/+dlAP/4AAD/+ADk////7QD/+AAA//gA//kI+P8A//gAAP/4AOX////////4AAD/+ABg7f//////+AAA//kICAkQEBAQEA8AAOH////////////4AAA43///////////+AAANd3/////////2S4AAN/////////////VAAD/+QkICAgICAr/9wAA//gAAAAAAAAA//gAAP/4AAAAAAAAAP/4AAD/////////////+AAA//////////////gAAP/4CAgICAgICP/4AAD/+AAAAAAAAAD/+AAA//gAAAAAAAAA//gAAP/4AAAAAAAAAP/4AAD//////////+RCAAAA////////////5wAAAP/5CQgICAgI+f8AAAD/+AEAAAAAAPj/AAAA////////////+AkAAP////////////+uAAD/+QkICAgICAv/9gAA//gAAAAAAAAA//gAAP/5CQgICAgID//2AAD/////////////zgAA////////////1ygAADXd////////////AADf/////////////wAA//wYCAgICAgICAgAAP/4AAAAAAAAAAAAAAD/+AAAAAAAAAAAAAAA//gAAAAAAAAAAAAAAP/4AAAAAAAAAAAAAAD/+AAAAAAAAAAAAAAA//wYCAgICAgICAgAAOD/////////////AAA43////////////wAA////////////2S4AAP/////////////VAAD/+QkICAgICAv/9wAA//gAAAAAAAAA//gAAP/4AAAAAAAAAP/4AAD/+AAAAAAAAAD/+AAA//gAAAAAAAAA//gAAP/4AAAAAAAAAP/4AAD/+QkICAgICAr/9wAA/////////////9YAAP///////////9swAAD/////////////AAD/////////////AAD/+AgICAgICAgIAAD/+AAAAAAAAAAAAAD//////////4AAAAD//////////4AAAAD/+AgICAgICAQAAAD/+AAAAAAAAAAAAAD/+AgICAgICAgIAAD/////////////AAD/////////////AAD/////////////AAD/////////////AAD/+AgICAgICAgIAAD/+AAAAAAAAAAAAAD//////////4AAAAD//////////4AAAAD/+AgICAgICAQAAAD/+AAAAAAAAAAAAAD/+AAAAAAAAAAAAAD/+AAAAAAAAAAAAAD/+AAAAAAAAAAAAAA13f/////////ZLAAA3////////////9QAAP/5CQgICAgIC//3AAD/+AAAAAAAAAAAAAAA//gAAAAABAgICAcAAP/4AAAAAIT////4AAD/+AAAAACE////+AAA//gAAAAAAAAA//gAAP/5CQgICAgICv/3AADg////////////2QAAON//////////2zMAAP/4AAAAAAAAAPj/AAD/+AAAAAAAAAD4/wAA//gAAAAAAAAA+P8AAP/4AAAAAAAAAPj/AAD//////////////wAA//////////////8AAP/4CAgICAgICPj/AAD/+AAAAAAAAAD4/wAA//gAAAAAAAAA+P8AAP/4AAAAAAAAAPj/AAD/+AAAAAAAAAD4/wAA//gAAP/4AAD/+AAA//gAAP/4AAD/+AAA//gAAP/4AAD/+AAA//gAAP/4AAAAAAAAAAAAAAD/+AAAAAAAAAAAAAAA//gAAAAAAAAAAAAAAP/4AAAAAAAAAAAAAAD/+AAAAAAAAAAAAAAA//gAAAAAAAAAAAAAAP/4AAAAAAAAAAAAAAD/+AAAZGAAAAAAAAAA//gAAP/5ERAQEBAQEv/3AADf////////////1gAANt7/////////3TEAAP/4AAAAAAA48/9kAP/4AAAAAC3u/5gAAP/4AAAAJOf/qwIAAP/4AAAb4P+8BgAAAP///////8sNAAAAAP///////7wCAAAAAP/4CAgq8v+FAAAAAP/4AAAAWP/+TAAAAP/4AAAAAJf/7iEAAP/4AAAAAAfO/80HAP/4AAAAAAAj8f9zAP/4AAAAAAAAAAAAAAD/+AAAAAAAAAAAAAAA//gAAAAAAAAAAAAAAP/4AAAAAAAAAAAAAAD/+AAAAAAAAAAAAAAA//gAAAAAAAAAAAAAAP/4AAAAAAAAAAAAAAD/+AAAAAAAAAAAAAAA//gQEBAQEBAQEBAAAP//////////////AAD//////////////wAA//+PAAAAAAAAkP//AAD///9eAAAAAF////8AAP////c1AAA19////wAA//iW/+QYGOT/k/j/AAD/+AXB/8XF/74E+P8AAP/4ABXg///fFAD4/wAA//gAADD19C4AAPj/AAD/+AAAAFZVAAAA+P8AAP/4AAAAAAAAAAD4/wAA//gAAAAAAAAAAPj/AAD/+AAAAAAAAAAA+P8AAP//lwAAAAAAAP/4AAD///9yAAAAAAD/+AAA/////U0AAAAA//gAAP/4kf/0MQAAAP/4AAD/+AO0/+QaAAD/+AAA//gADNH/zQsA//gAAP/4AAAd5v+wAv/4AAD/+AAAADT1/4z/+AAA//gAAAAAUv7///gAAP/4AAAAAAB3///4AAD/+AAAAAAAAJz/+AAANd3/////////2i4AAN/////////////VAAD/+QkICAgICAv/9wAA//gAAAAAAAAA//gAAP/4AAAAAAAAAP/4AAD/+AAAAAAAAAD/+AAA//gAAAAAAAAA//gAAP/4AAAAAAAAAP/4AAD/+QkICAgICAr/9wAA4P///////////9YAADjf/////////90xAAD////////////bMQD/////////////2AD/+QkICAgICAr/9wD/+AAAAAAAAAD/+AD/+AAAAAAAAAL/9wD/////////////2wD////////////jNwD/+AgICAgICAcAAAD/+AAAAAAAAAAAAAD/+AAAAAAAAAAAAAD/+AAAAAAAAAAAAAA13f/////////aLgAAAN/////////////VAAAA//kJCAgICAgL//cAAAD/+AAAAAAAAAD/+AAAAP/4AAAAAAAAAP/4AAAA//gAAAAAAAAA//gAAAD/+AAAAAAAAAD/+AAAAP/4AAAAAAAAAP/4AAAA//kJCAgICAgI//8IAADg//////////////8AADjf/////////////wAA////////////2zEAAP/////////////YAAD/+QkICAgICAr/9wAA//gAAAAAAAAA//gAAP/4AAAAAAAAAv/3AAD/////////////2wAA////////////4zcAAP/4CAgIIu//rwAAAAD/+AAAAAA7+v9zAAAA//gAAAAAAGj//EMAAP/4AAAAAAAAmv/nAAA+3//////////aLgAA5////////////9QAAP/5CQgICAgICvzzAAD/+AAAAAAAAAAAAAAA6f//////////2CgAAEXo///////////MAAAAAAcICAgICAr/9gAABAMAAAAAAAAA//gAAP/5ERAQEBAQE//2AADe////////////zAAANd7/////////2SgAAP//////////////AAD//////////////wAACAgICPj/CAgICAgAAAAAAAD4/wAAAAAAAAAAAAAA+P8AAAAAAAAAAAAAAPj/AAAAAAAAAAAAAAD4/wAAAAAAAAAAAAAA+P8AAAAAAAAAAAAAAPj/AAAAAAAAAAAAAAD4/wAAAAAAAAAAAAAA+P8AAAAAAAAA//gAAAAAAAAA//gAAP/4AAAAAAAAAP/4AAD/+AAAAAAAAAD/+AAA//gAAAAAAAAA//gAAP/4AAAAAAAAAP/4AAD/+AAAAAAAAAD/+AAA//gAAAAAAAAA//gAAP/4AAAAAAAAAP/4AAD/+REQEBAQEBL/9wAA4P///////////9YAADjf/////////90xADL9+SIAAAAAAAAAAMT/hgCe/6wAAAAAAAAAVf/oDQAZ8/8+AAAAAAAH3v9jAAAAe//MAQAAAAB3/88CAAAACOH/XwAAABbx/0AAAAAAAFj/5QoAAJn/rQAAAAAAAADF/4AALPz5IwAAAAAAAAA2/vUcuv+KAAAAAAAAAAAApP/S/+kOAAAAAAAAAAAAHPX//2YAAAAAAAAAAAAAAIH/0gMAAAAAAEv/zQAAAABX/+4HAAAAMv/nAwTq/yoAAACz//9SAAAAjv+OAACU/4YAABP6//+uAAAC5v8zAAA5/+ABAGv/yPz5EQBF/9gAAAAA3P8+AMf/WLn/ZgCg/3wAAAAAgv+aI//yCV3/wgny/yIAAAAAJ//vhv+hAAz1/nf/xgAAAAAAAMz/+v9FAACm//r/awAAAAAAAHD//+YCAABK///7FAAAAAAAABj8/40AAAAE6f+0AAAAAAAAAAC6/zEAAAAAkv9ZAAAAAADr/5sAAAAAAKD/6wAAPfn/dQAAAHn/+TwAAABf//1QAFH+/10AAAAAAIf/9GP1/4QAAAAAAAABrv///6oBAAAAAAAAABX4//cTAAAAAAAAAAGt////qwEAAAAAAACH//Vn9v+FAAAAAABf//5SAFT+/18AAAA8+f92AAAAef/5PgAA6/+cAAAAAACg/+wAoP+8AwAAAAAGyP+aDNn/hgAAAACV/9YKADL5/k4AAFr/+C8AAABz//AkKvT/bQAAAAABuP/S2P+zAAAAAAAAF+j//+UUAAAAAAAAAEf//kIAAAAAAAAAAAD/+AAAAAAAAAAAAAD/+AAAAAAAAAAAAAD/+AAAAAAAAAAAAAD/+AAAAAAAAP//////////////AAD//////////////wAACAgICAgICYn//58AAAAAAAAACan//XcAAAAAAAAAGcr/9E8AAAAAAAAAMOP/4zAAAAAAAAAAT/T/yhkAAAAAAAAAdv3/qQkAAAAAAAAAn///igkICAgICAgAAP//////////////AAD//////////////wAA///gAP//4AD/+AcA//gAAP/4AAD/+AAA//gAAP/4AAD/+AcA///gAP//4ADiFAAAAAAAAAD/vAMAAAAAAACu/4YAAAAAAAAO2f5PAAAAAAAAK/TwJQAAAAAAAFn/0goAAAAAAACS/6QAAAAAAAAFxf9tAAAAAAAAGuj6OQAAAAAAAD/7gAAAAAAAAAB0gADo//gA6P/4AAf/+AAA//gAAP/4AAD/+AAA//gAAP/4AAf/+ADo//gA6P/4rKysrKys0QCsAAAAAACsAKwAAAAAAKwArAAAAAAArACsAAAAAACsAKwAAAAAAKwArAAAAAAArACsAAAAAACsAKwAAAAAAKwArAAAAAAArAC8qaqqq6vkAAAICAgICAgICAgICAAA//////////////8AAP//////////////AAjUzwMAzf8zAI//cQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/////////9wwAAD//////////9YAAAgICAgICAr/9wAA///////////4AAD///////////gAAP/4CAgICAj/+AAA/vkJCAgICP/4AADU//////////gAAC/d////////+AAA//gAAAAAAAAAAP/4AAAAAAAAAAD/+AAAAAAAAAAA/////////9wwAP//////////1gD/+QkICAgL//cA//gAAAAAAP/4AP/4AAAAAAD/+AD/+AAAAAAA//gA//kJCAgICv/3AP//////////1wD/////////3DEANd7/////////AADe//////////8AAP/5CQgICAgICAAA//gAAAAAAAAAAAD/+AAAAAAAAAAAAP/4AAAAAAAAAAAA//kJCAgICAgIAADf//////////8AADff/////////wAAAAAAAAAAAP/4AAAAAAAAAAAA//gAAAAAAAAAAAD/+AAANd/////////4AADe//////////gAAP/5CQgICAv/+AAA//gAAAAAAP/4AAD/+AAAAAAA//gAAP/4AAAAAAD/+AAA//kJCAgICv/4AADf//////////gAADjg////////+AAANd///////9goAADe/////////8wAAP/5CQgICAv/9gAA//gICAgICP/4AAD///////////gAAP//////////+AAA//gICAgICAgHAADf//////////gAADff////////+AAANN3///+AAN7/////gAD/+QkICAQA//////+AAP//////gAD/+AgICAQA//gAAAAAAP/4AAAAAAD/+AAAAAAA//gAAAAAAP/4AAAAAAD/+AAAAAAAM97//////9srAADc/////////9AAAP/5CQgICAr/9wAA//gAAAAAAP/4AAD/+AAAAAAA//gAAP/4AAAAAAD/+AAA//kJCAgICv/4AADd//////////gAADXe////////+AAAAAAAAAAAAP/4AAAABAgICAgL//cAAACM////////1AAAAIz//////94xAAD/+AAAAAAAAAAA//gAAAAAAAAAAP/4AAAAAAAAAAD/////////2y4A///////////UAP/5CQgICAv/9wD/+AAAAAAA//gA//gAAAAAAP/4AP/4AAAAAAD/+AD/+AAAAAAA//gA//gAAAAAAP/4AP/4AAAAAAD/+AAIBwAA//gAAP/4AAAAAAAA//gAAP/4AAD/+AAA//gAAP/4AAD/+AAA//gAAP/4AAD/+AAAAAAACAcAAAAAAP/4AAAAAAD/+AAAAAAAAAAAAAAAAP/4AAAAAAD/+AAAAAAA//gAAAAAAP/4AAAAAAD/+AAAAAAA//gAAAAAAP/4AAAAAAD/+AAAAAAA//gAAAAAAP/4AAwMDA7/9wD//////88A/////9srAAD/+AAAAAAAAAAA//gAAAAAAAAAAP/4AAAAAAAAAAD/+AAAAA7b/3MA//gAAACp/80IAP/4AABs/+4hAAD/+Ag3+f5LAAAA//////+DAAAAAP//////nwEAAAD/+AAk5P+UAAAA//gAACTk/4cAAP/4AAAAJOT/XwD/+AAAAAD/+AAAAAD/+AAAAAD/+AAAAAD/+AAAAAD/+AAAAAD/+AAAAAD/+AAAAAD/+AAAAAD/+QkIAADd////AAAz3P//AAD/////////////6UQAAP//////////////5wAA//kJCAn5/woICPL/BwD/+AAAAPj/AAAA8P8IAP/4AAAA+P8AAADw/wgA//gAAAD4/wAAAPD/CAD/+AAAAPj/AAAA8P8IAP/4AAAA+P8AAADw/wgA//gAAAD4/wAAAPD/CAD/////////3DAAAP//////////1gAA//kJCAgIC//3AAD/+AAAAAAA//gAAP/4AAAAAAD/+AAA//gAAAAAAP/4AAD/+AAAAAAA//gAAP/4AAAAAAD/+AAA//gAAAAAAP/4AAA13///////3DAAAN7/////////1gAA//kJCAgIC//3AAD/+AAAAAAA//gAAP/4AAAAAAD/+AAA//gAAAAAAP/4AAD/+QkICAgK//cAAN//////////1wAAN9///////9wxAAD/////////3DAA///////////WAP/5CQgICAv/9wD/+AAAAAAA//gA//gAAAAAAP/4AP/4AAAAAAD/+AD/+QkICAgK//cA///////////XAP/////////cMQD/+AAAAAAAAAAA//gAAAAAAAAAAP/4AAAAAAAAAAD/+AAAAAAAAAAAN+D////////4AADe//////////gAAP/5CQgICAv/+AAA//gAAAAAAP/4AAD/+AAAAAAA//gAAP/4AAAAAAD/+AAA//kJCAgICv/4AADf//////////gAADff////////+AAAAAAAAAAAAP/4AAAAAAAAAAAA//gAAAAAAAAAAAD/+AAAAAAAAAAAAP/4AAA13///////AADe////////AAD/+QkICAgIAAD/+AAAAAAAAAD/+AAAAAAAAAD/+AAAAAAAAAD/+AAAAAAAAAD/+AAAAAAAAAD/+AAAAAAAAAAs2///////3C8AANL/////////1AAA/vkKCAgIC3x3AAD++QkICAgHAAAAANL////////mPwAALNz////////hAAB7eQkICAgL//gAAN3/////////3wAANt///////+A7AAD/+AAAAAAA//gAAAAAAP/4AAAAAAD//////4AA//////+AAP/4CAgIBAD/+AAAAAAA//gAAAAAAP/4AAAAAAD/+QkICAQA3P////+AADPe////gAD/+AAAAAAA//gAAP/4AAAAAAD/+AAA//gAAAAAAP/4AAD/+AAAAAAA//gAAP/4AAAAAAD/+AAA//gAAAAAAP/4AAD/+QkICAgK//cAAN//////////1wAAN9///////9wxAG3/1AIAAAAAAdH/bwbe/10AAAAAWv/gBgBd/94FAAAE2/9eAAAC0v9rAABm/9MCAAAATf/nCgjj/00AAAAAAMT/eHL/xQAAAAAAADz/7uv/PQAAAAAAAAC1//+0AAAAAAAAAAAu/f0uAAAAAEj/zgAAAEb//zQAAAHe/zkC5P80AACw//+mAAA9/9sAAIb/mQAe/P//+xwAmv9/AAAl//IMhv/FzP+KB+//IwAAAMT/bOr/Wl3/72H/xQAAAABj//X/6AYF5v/z/2gAAAAADfX//4MAAH3///kSAAAAAACh//wcAAAV9/+uAAAAAAAAQP+tAAAAAJz/UgAAAADq/40AAACO/+oAADz5/2AAYf/5OwAAAGH/+XH5/2AAAAAAAIz///+LAAAAAAAADPD/8AsAAAAAAACk////owAAAAAAcf/zVPP/cAAAAEH7/1QAU//7QAAA6/+JAAAAhv/qAAD/+AAAAAAA//gAAP/4AAAAAAD/+AAA//gAAAAAAP/4AAD/+AAAAAAA//gAAP/4AAAAAAD/+AAA//gAAAAAAP/4AAD/+QkICAgK//gAAN3/////////+AAANd7////////4AAAAAAAAAAAA//gAAAAECAgICAz/9gAAAIz////////RAAAAjP//////3C4AAP///////////wAA////////////AAAICAgIC5H//5wAAAAAABW9//hmAAAAAAA14v/iNgAAAAAAZfj/vRUAAAAAAJz//5ILCAgICAAA////////////AAD///////////8AADff4wDg/+QA//kIAP/4AGv/6gCg/2sAUf/1AAD/+AAA//kIAOD/5AA64eMA//gA//gA//gA//gA//gA//gA//gA//gA//gA//gA//gA//gA//gA//gA69wxAADs/9cAAAr/9wAAAP/4AAAA8/5nAABz/5wAAPz9TAAA//gAAAn/9wAA7P/YAADr3jQAAAABAAAAAADm8pUmPQAA//////8AADEYhezYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYGAAAAJ9f//9QiANH/////yQD++QEC//YA/vkJCv/1AMz/////xAAiz/7+zB4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACsrKysrKzRAKwAAAAAAKwArAAAAAAArACsAAAAAACsAKwAAAAAAKwArAAAAAAArACsAAAAAACsAKwAAAAAAKwArAAAAAAArACsAAAAAACsALypqqqrq+QA");
const FONT_LABEL = __vlw("AAAAYQAAAAsAAAAKAAAAAAAAAAoAAAADAAAAIAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAACEAAAAHAAAAAgAAAAMAAAAHAAAAAAAAAAAAAAAiAAAABwAAAAUAAAAGAAAABwAAAAAAAAAAAAAAIwAAAAcAAAAHAAAACAAAAAcAAAAAAAAAAAAAACQAAAAKAAAABgAAAAcAAAAJAAAAAAAAAAAAAAAlAAAACQAAAAgAAAAJAAAACAAAAAAAAAAAAAAAJgAAAAcAAAAGAAAABwAAAAcAAAAAAAAAAAAAACcAAAAHAAAAAwAAAAQAAAAHAAAAAAAAAAAAAAAoAAAACgAAAAUAAAAFAAAACAAAAAAAAAAAAAAAKQAAAAoAAAAEAAAABAAAAAj/////AAAAAAAAACoAAAAHAAAABQAAAAYAAAAHAAAAAAAAAAAAAAArAAAABQAAAAcAAAAIAAAABQAAAAAAAAAAAAAALAAAAAMAAAADAAAABAAAAAEAAAAAAAAAAAAAAC0AAAADAAAABAAAAAUAAAADAAAAAAAAAAAAAAAuAAAAAgAAAAIAAAADAAAAAgAAAAAAAAAAAAAALwAAAAkAAAAFAAAABQAAAAf/////AAAAAAAAADAAAAAHAAAABgAAAAcAAAAHAAAAAAAAAAAAAAAxAAAABwAAAAUAAAAGAAAABwAAAAAAAAAAAAAAMgAAAAcAAAAGAAAABwAAAAcAAAAAAAAAAAAAADMAAAAHAAAABwAAAAgAAAAHAAAAAAAAAAAAAAA0AAAABwAAAAgAAAAIAAAABwAAAAAAAAAAAAAANQAAAAcAAAAGAAAABwAAAAcAAAAAAAAAAAAAADYAAAAHAAAABgAAAAcAAAAHAAAAAAAAAAAAAAA3AAAABwAAAAYAAAAGAAAAB/////8AAAAAAAAAOAAAAAcAAAAGAAAABwAAAAcAAAAAAAAAAAAAADkAAAAHAAAABgAAAAcAAAAHAAAAAAAAAAAAAAA6AAAABQAAAAIAAAADAAAABQAAAAAAAAAAAAAAOwAAAAcAAAACAAAAAwAAAAUAAAAAAAAAAAAAADwAAAAGAAAABgAAAAcAAAAGAAAAAAAAAAAAAAA9AAAABQAAAAYAAAAHAAAABQAAAAAAAAAAAAAAPgAAAAYAAAAGAAAABwAAAAYAAAAAAAAAAAAAAD8AAAAHAAAABQAAAAYAAAAHAAAAAAAAAAAAAABAAAAACQAAAAsAAAAMAAAABwAAAAAAAAAAAAAAQQAAAAcAAAAHAAAABwAAAAcAAAAAAAAAAAAAAEIAAAAHAAAABwAAAAgAAAAHAAAAAAAAAAAAAABDAAAABwAAAAYAAAAHAAAABwAAAAAAAAAAAAAARAAAAAcAAAAHAAAACAAAAAcAAAAAAAAAAAAAAEUAAAAHAAAABgAAAAcAAAAHAAAAAAAAAAAAAABGAAAABwAAAAYAAAAGAAAABwAAAAAAAAAAAAAARwAAAAcAAAAHAAAACAAAAAcAAAAAAAAAAAAAAEgAAAAHAAAABwAAAAgAAAAHAAAAAAAAAAAAAABJAAAABwAAAAMAAAAEAAAABwAAAAAAAAAAAAAASgAAAAcAAAAGAAAABwAAAAcAAAAAAAAAAAAAAEsAAAAHAAAABwAAAAcAAAAHAAAAAAAAAAAAAABMAAAABwAAAAYAAAAHAAAABwAAAAAAAAAAAAAATQAAAAcAAAAJAAAACgAAAAcAAAAAAAAAAAAAAE4AAAAHAAAABwAAAAgAAAAHAAAAAAAAAAAAAABPAAAABwAAAAcAAAAIAAAABwAAAAAAAAAAAAAAUAAAAAcAAAAGAAAABwAAAAcAAAAAAAAAAAAAAFEAAAAJAAAABwAAAAgAAAAHAAAAAAAAAAAAAABSAAAABwAAAAYAAAAHAAAABwAAAAAAAAAAAAAAUwAAAAcAAAAGAAAABwAAAAcAAAAAAAAAAAAAAFQAAAAHAAAABwAAAAcAAAAHAAAAAAAAAAAAAABVAAAABwAAAAcAAAAIAAAABwAAAAAAAAAAAAAAVgAAAAcAAAAGAAAABwAAAAcAAAAAAAAAAAAAAFcAAAAHAAAACQAAAAoAAAAHAAAAAAAAAAAAAABYAAAABwAAAAcAAAAHAAAABwAAAAAAAAAAAAAAWQAAAAcAAAAHAAAABwAAAAcAAAAAAAAAAAAAAFoAAAAHAAAABgAAAAcAAAAHAAAAAAAAAAAAAABbAAAACgAAAAQAAAAFAAAACAAAAAAAAAAAAAAAXAAAAAkAAAAFAAAABQAAAAf/////AAAAAAAAAF0AAAAKAAAABAAAAAUAAAAIAAAAAAAAAAAAAABeAAAABwAAAAYAAAAHAAAABwAAAAAAAAAAAAAAXwAAAAEAAAAGAAAABwAAAAAAAAAAAAAAAAAAAGAAAAAHAAAAAwAAAAQAAAAHAAAAAAAAAAAAAABhAAAABQAAAAYAAAAHAAAABQAAAAAAAAAAAAAAYgAAAAcAAAAGAAAABwAAAAcAAAAAAAAAAAAAAGMAAAAFAAAABgAAAAcAAAAFAAAAAAAAAAAAAABkAAAABwAAAAcAAAAIAAAABwAAAAAAAAAAAAAAZQAAAAUAAAAGAAAABwAAAAUAAAAAAAAAAAAAAGYAAAAHAAAABQAAAAYAAAAHAAAAAAAAAAAAAABnAAAABwAAAAcAAAAIAAAABQAAAAAAAAAAAAAAaAAAAAcAAAAHAAAACAAAAAcAAAAAAAAAAAAAAGkAAAAHAAAAAwAAAAQAAAAHAAAAAAAAAAAAAABqAAAACQAAAAQAAAAEAAAAB/////8AAAAAAAAAawAAAAcAAAAGAAAABwAAAAcAAAAAAAAAAAAAAGwAAAAHAAAAAwAAAAQAAAAHAAAAAAAAAAAAAABtAAAABQAAAAkAAAAKAAAABQAAAAAAAAAAAAAAbgAAAAUAAAAHAAAACAAAAAUAAAAAAAAAAAAAAG8AAAAFAAAABgAAAAcAAAAFAAAAAAAAAAAAAABwAAAABwAAAAYAAAAHAAAABQAAAAAAAAAAAAAAcQAAAAcAAAAHAAAACAAAAAUAAAAAAAAAAAAAAHIAAAAFAAAABAAAAAUAAAAFAAAAAAAAAAAAAABzAAAABQAAAAYAAAAHAAAABQAAAAAAAAAAAAAAdAAAAAcAAAAFAAAABgAAAAcAAAAAAAAAAAAAAHUAAAAFAAAABwAAAAgAAAAFAAAAAAAAAAAAAAB2AAAABQAAAAYAAAAGAAAABQAAAAAAAAAAAAAAdwAAAAUAAAAIAAAACQAAAAUAAAAAAAAAAAAAAHgAAAAFAAAABgAAAAcAAAAFAAAAAAAAAAAAAAB5AAAABwAAAAcAAAAIAAAABQAAAAAAAAAAAAAAegAAAAUAAAAGAAAABwAAAAUAAAAAAAAAAAAAAHsAAAAKAAAABQAAAAYAAAAIAAAAAAAAAAAAAAB8AAAACwAAAAMAAAAEAAAACQAAAAAAAAAAAAAAfQAAAAoAAAAFAAAABgAAAAgAAAAAAAAAAAAAAH4AAAAFAAAABgAAAAcAAAAFAAAAAAAAAAAAAACwAAAABwAAAAQAAAAFAAAABwAAAAAAAAAAAAAAtwAAAAQAAAACAAAAAwAAAAQAAAAAAAAAABzsHOwc7BzsHOwFmAm6XMRcxAAAtwC3AF6pYagAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHOwc7AAAABzsHOwAAEHq/ur+6BUAHOwc7AAAQer+6v7oFQAc7BzsAAAAHOwc7AAAAAAAAwAAAAAc7AAAAFfx/8EoDfU67GXLCPF79g5xAC/I/7UnDooc8G/TBO1Z7FPRADjy/8k4AAAc7AAAAAAAAAAAAAABsPCDAAKuIRL5OOIAioYAAKLoeVyxAgAAAAA2zA0AAAAAGtMioud3AAjGQRL5OeEAgGoAAK7wgwAFAAAAAAAAAHvorgAACfUWAAAAB+wgHOwAAEz66v7LA+UfHOwACvUTHOwAAHzh3+wAXMQAALcAXqkAAAAAAAAAAAAAAAAAABGb4igAq6USAAb6EwAAGfAAAAAc7AAAABzsAAAAGfAAAAAG+hMAAACqohEAABCb4ihY2oAEACHJdwAARc8AACHpAAAc7AAAHOwAACDpAABEzwAfx3ZY24ADMTHrLRsgpN+jDeLY/9K4LmniaxcAAAAAAAAAAAAAAAAAAAAAABzsAAAAAKPq/uh3AAAAHOwAAAAAABzsAAAAAAAAAAAAAFq0AACzAF60AD3o6KMAAAAAAAAAAAWYCboAAABOuQAAAKJmAAAF7BUAAEm/AAAAnGsAAAPpGgAAQ8QAAACXcQAAAuceAAAAOtDovR4A4EgAeq4T8gAAIuMc7AAAHOwT8gAAIuMA4UUAd68APNLowCAANvvsAACyjOwALuYl7AAYIRzsAAAAHOwAAAAc7AAAABzsAAA31OrJLQXtOgBhyQtwAAA04gAADF3adQBY46I/AAjxGgAAABv96OjoxwDZ6Ojv7AAAAAAy0aYAAABr3UwAAAAAo/HWRwAHQgAAVd0ACPMzAFnNAABF0OfKKQAAAABx+uwAAAAAHfJm7AAAAACymBzsAAAAU9sLHOwAAAniOAAc7AAAGvPo6Or+6BkAAAAAHOwAABz+6OjonxzsAAAAABzseOXGKBrzgAR/vwdDAAAk5gfyMQB0uQBE2+vEIwBE1eXPQwTqLgBIoxnwk+rCGRz/WweIuhr2AAAn5QXvRAB0uAA82ezCIQfo6Ojq7AAAAABfvwAAAArjOQAAAH6uAAAAGPAoAAAAl5oAAAAA5C4AAABh0+PJQQ73JgBT2gXoLgBcvQBP/fXuKwbsLgBaxQ32JABR2ABZ1+TNQgAv0uzHIQPnRgB2xRb1AAAn6wPoVAaF7AA31uWM6Qm5IgBbwQBj2OjIKgnABZUAAAWYCboJwAWVAAAAADysAHIArQAAABpnAANTtd9+ABz8bAIAAAVszcxoAAAAAC99AAAAAAAAAADk6OjoKwAAAAAAAADk6OjoKwAAAAAAAAAAAAAAABBkDQAAAAud5aE/AAAACZPsAAiE3LpVABN9HgAAAAAAAAAAAA+s5dE9g5wATNorHABztgAAnpERAABsAAAABZcAAAAJuwAAAAAmo+Po5KAdAAAAL+ZgCAAIZ+MfAAC9Xzzf5ZPsfZwABfsM6UYAduwu2QAX8Bf0AAAk7B3qAAT7D+ZEAHbtOtAAALVxNdrpkt/pWAAAJeZ3EwAAAAAAAAAAG5fe6OjZAAAAAAPt+z8AAAA64ZOIAAAAg48/0QAAAMw8AuYaABb76Oj2YgBeqwAAWaoAp3EAACDvAwrq/ujp1kUAHOwAAE3dABzsAABWvQAc/uju9TEAHOwAAFbDABzsAABL2wrq/ujo1kIANczoxiYA3FIAb7cS9AAAEncc7AAAAAAS9AAAFpIA3FMAcLcANczoxyYK6v7o5aQTABzsAAaZnwAc7AAAKN0AHOwAABzsABzsAAAo3QAc7AAGmZ8K6v7o5qQTHP7o6Og6HOwAAAAAHOwAAAAAHP7o6OAAHOwAAAAAHOwAAAAAHP7o6OhEHP7o6OgkHOwAAAAAHOwAAAAAHP7o6NIAHOwAAAAAHOwAAAAAHOwAAAAAADXM6s0xAADcUgBeyAAS9AAABCQAHOwAwOngABb0AAAn7AAB31MAgOwAADrY6ZXsABzsAAAc7AAc7AAAHOwAHOwAABzsABz+6Ojq7AAc7AAAHOwAHOwAABzsABzsAAAc7AAc7AAc7AAc7AAc7AAc7AAc7AAc7AAAACTq/qMAAAAc7AAAAAAc7AAAAAAc7AAUsQAc6wAG9yFNzwAAZeTiSQAc7AAEuaIBHOwAmLcFABzsdMkLAAAc/vwrAAAAHOxx0BAAABzsAI/ECgAc7AABq7YFHOwAAAAAHOwAAAAAHOwAAAAAHOwAAAAAHOwAAAAAHOwAAAAAHP/4+PhJHP7zBQAr++wAHOzIOABps+wAHOyLdgCnduwAHOxOswDkOewAHOwS7STgHOwAHOwA1I+jHOwAHOwAl/tmHOwAHP75EBzsABzsv1cc7AAc7HKiHOwAHOwl6h7sABzsANhT7AAc7ACLnewAHOwAPvHsAAAktufjng8A0W8BBpefEfQBAAAl4BzsAAAAHOwR9AEAACbgANBvAQaXngAlt+fknw8c/ujo0Tkc7AAATdcc7AAAVNMc/ujnxDAc7AAAAAAc7AAAAAAc7AAAAAAAJLbn454PANFvAQaXnxH0AQAAJeAc7AAAABzsEfQBAAAm4ADQbwEGl54AJbf48J8PAAAAs4kAAAAAAGvtfgAc/ujo1kEc7AAAR9kc7AAAUtcc/ujp8zkc7AAAL7gc7AAAHOwc7AAAHOwAVNTlwygM9R8AYssI8V4KDnEAL6zrticOigAEb9ME7T0AU9EAONbmyTg96Or+6OgOAAAc7AAAAAAAHOwAAAAAABzsAAAAAAAc7AAAAAAAHOwAAAAAABzsAAAAHOwAABzsABzsAAAc7AAc7AAAHOwAHOwAABzsABnvAAAf6AAD6j4AbrsAADjZ68cmAKl3AABM1GG/AACSjRr5DADZRgDSTiD2CACLlWe4AABD3a5xAAAH9PwrAJp4AJr7dQCddHSbAMadoQC/T069APBDzQDhKSjgHuII8wj6Bgb5T7QA10neAADdmocAqZe4AAC38VoAe/CSAG/NAQBl0wIG3lUI40sAAFnYeMAAAAABzv83AAAAFOf1YwAAAK6iPu8jAGLXCwB8xgNE5gsAJ/IdALV/ALCEAAAp8FbnDAAAAJb/ZQAAAAAk8QMAAAAAHOwAAAAAABzsAAAAAOjo6OrsAAAAAIG8AAAAX9gSAABC5CIAACvmNwAAC99SAAAAHP7o6OjgBc/paRzuAAAc7AAAHOwAABzsAAAc7AAAHOwAABzsAAAc7gAABc/paQPpGgAAAJttAAAAR8AAAAAF6xcAAACgZwAAAE27AAAAB+0TAAAApmIAAABStpTrpgAAHuwAABzsAAAc7AAAHOwAABzsAAAc7AAAHOwAAB7sAJTrpgAACt3uJQAAfLaCrQAS5CsL3TYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABE6Ojo6HAguhkAAAAAAAAAAAAAAAAAAAAAAAAAUt/oXgAAfCo83gAAkubq7AAL/BRI7QAAnOqlzZIc7AAAAAAc7AAAAAAc///x0ysc/0YAdr4c9AAAJOYc/0QAdL0c6Hzp0iAAPNLqvB8D6FAAc5wW9wAAAQAD504AaZ8AMdTowB8AAAAAHOwAAAAAABzsAABL4vP/7AAE7EYAduwAF/QAACTsAAPqRAB07AAAPeHibOwAAD3T6sEeA+Y3AHutFv7o6OrUAuIzAEVEAC7S6cwsAAnf6SAAHO0AAHTq/uhMABzsAAAAHOwAAAAc7AAAABzsAAAARt/ia+wAA+pGAHbsABf0AAAk7AAE7EcAduwAAEDi4XTsAAAAAAAd7AAARuDg6LgAHOwAAAAAABzsAAAAAAAc74/k1TgAHP9OAFnTABzxAAAc6wAc7AAAHOwAHOwAABzsADuxAAAAABzsABzsABzsABzsABzsAAA1twAAAAAAABzsAAAc7AAAHOwAABzsAAAc7AAAHewAEee4ABzsAAAAABzsAAAAABzsAHXPExzsaM0SABz++icAABzsY9MYABzsAGXXGxzsABzsABzsABzsABzsABzsABzsABzoivFasexmABz8HUT8HUTbABzsABzsABzsABzsABzsABzsABzsABzsABzsABzskujVOAAc/04AWdMAHPEAABzrABzsAAAc7AAc7AAAHOwAADDU7MIiA+ZJAHa6FvQAACTmA+ZHAHe6ADHU7MMiHOh86dMsHP9GAHa/HPQAACTmHP9EAHS9HP//8dIgHOwAAAAAHOwAAAAAAEnh4mzsAAPrRgB27AAX9AAAJOwAA+tEAHTsAABA4vL/7AAAAAAAHOwAAAAAABzsABzywp8c+x0AHOwAABzsAAAc7AAAAIrr30UAAOcXNmMAAEivtlcAE74PEucAAH/n6n4AAA52AAAAHOwAAGzq/uhaABzsAAAAHOwAAAAc7AAAAAjf3TMc7AAAHOwAHOwAABzsABvsAAAh7AAK9ycAfuwAAF3f44DsAJp8ABL0D0TPAGC0AAPqIbJfAACZf/EQAABD+7YAAHeOA/PjAKNeS7MtwNUYyDQg2GCLoEvrCwHul1ZrkN8AAMrvIjbvtQBE2wkS4zMAhYidcAAACOzgAQAAiYaccwBJ2AgR4zgc7AAAHOwAHOwAABzsABvsAAAh7AAK9ycAe+wAAF3f34TsAAAAAAAd7AAAbODg6LMAA+jo6uwAAAADm6cAAAu0kgIACcl1AAAAHP7o6OgAAALR6WkAG+4AAAAc7AAAABzsAAAAI+IAAHvyfQAAACHnAAAAHOwAAAAc7gAAAAfO6WkOdgAc7AAc7AAc7AAc7AAc7AAc7AAc7AAc7AAc7AAc7ACU66YAAAAf6wAAABzsAAAAHOwAAAAT8AEAAACx7k8AGPABAAAc7AAAAB7sAACU6qcAAAiC4VKHSRmAJt2cDQAAAAAAAAAAAAAAAAAAAAAAAACV4msL+kLaAJXiawAAAAAAAAAAAAAAAAAAAAAEmgm6AAAAAA==");
const FONT_TEXT = __vlw("AAAAYQAAAAsAAAAMAAAAAAAAAAwAAAAEAAAAIAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAACEAAAAIAAAABAAAAAQAAAAIAAAAAAAAAAAAAAAiAAAACAAAAAYAAAAGAAAACAAAAAAAAAAAAAAAIwAAAAgAAAAJAAAACQAAAAgAAAAAAAAAAAAAACQAAAAMAAAACAAAAAgAAAAKAAAAAAAAAAAAAAAlAAAACgAAAAoAAAAKAAAACQAAAAAAAAAAAAAAJgAAAAgAAAAIAAAACAAAAAgAAAAAAAAAAAAAACcAAAAIAAAAAwAAAAMAAAAIAAAAAAAAAAAAAAAoAAAADQAAAAUAAAAFAAAACQAAAAAAAAAAAAAAKQAAAA0AAAAFAAAABQAAAAkAAAAAAAAAAAAAACoAAAAIAAAABwAAAAcAAAAIAAAAAAAAAAAAAAArAAAABwAAAAcAAAAHAAAABwAAAAAAAAAAAAAALAAAAAUAAAADAAAAAwAAAAIAAAAAAAAAAAAAAC0AAAAEAAAABgAAAAYAAAAEAAAAAAAAAAAAAAAuAAAAAgAAAAQAAAAEAAAAAgAAAAAAAAAAAAAALwAAAAoAAAAGAAAABQAAAAj/////AAAAAAAAADAAAAAIAAAACAAAAAgAAAAIAAAAAAAAAAAAAAAxAAAACAAAAAYAAAAFAAAACP////8AAAAAAAAAMgAAAAgAAAAIAAAACAAAAAgAAAAAAAAAAAAAADMAAAAIAAAACAAAAAgAAAAIAAAAAAAAAAAAAAA0AAAACAAAAAgAAAAIAAAACAAAAAAAAAAAAAAANQAAAAgAAAAIAAAACAAAAAgAAAAAAAAAAAAAADYAAAAIAAAACAAAAAgAAAAIAAAAAAAAAAAAAAA3AAAACAAAAAgAAAAHAAAACP////8AAAAAAAAAOAAAAAgAAAAIAAAACAAAAAgAAAAAAAAAAAAAADkAAAAIAAAACAAAAAgAAAAIAAAAAAAAAAAAAAA6AAAABgAAAAQAAAAEAAAABgAAAAAAAAAAAAAAOwAAAAkAAAAEAAAABAAAAAYAAAAAAAAAAAAAADwAAAAHAAAABwAAAAcAAAAHAAAAAAAAAAAAAAA9AAAABgAAAAcAAAAHAAAABgAAAAAAAAAAAAAAPgAAAAcAAAAHAAAABwAAAAcAAAAAAAAAAAAAAD8AAAAIAAAACAAAAAgAAAAIAAAAAAAAAAAAAABAAAAACgAAAAwAAAAMAAAACAAAAAAAAAAAAAAAQQAAAAgAAAAIAAAACAAAAAgAAAAAAAAAAAAAAEIAAAAIAAAACAAAAAgAAAAIAAAAAAAAAAAAAABDAAAACAAAAAgAAAAIAAAACAAAAAAAAAAAAAAARAAAAAgAAAAIAAAACAAAAAgAAAAAAAAAAAAAAEUAAAAIAAAABwAAAAcAAAAIAAAAAAAAAAAAAABGAAAACAAAAAYAAAAGAAAACAAAAAAAAAAAAAAARwAAAAgAAAAIAAAACAAAAAgAAAAAAAAAAAAAAEgAAAAIAAAACAAAAAgAAAAIAAAAAAAAAAAAAABJAAAACAAAAAMAAAADAAAACAAAAAAAAAAAAAAASgAAAAgAAAAIAAAACAAAAAgAAAAAAAAAAAAAAEsAAAAIAAAACAAAAAcAAAAIAAAAAAAAAAAAAABMAAAACAAAAAcAAAAGAAAACAAAAAAAAAAAAAAATQAAAAgAAAALAAAACwAAAAgAAAAAAAAAAAAAAE4AAAAIAAAACAAAAAgAAAAIAAAAAAAAAAAAAABPAAAACAAAAAkAAAAJAAAACAAAAAAAAAAAAAAAUAAAAAgAAAAIAAAACAAAAAgAAAAAAAAAAAAAAFEAAAALAAAACQAAAAkAAAAIAAAAAAAAAAAAAABSAAAACAAAAAgAAAAIAAAACAAAAAAAAAAAAAAAUwAAAAgAAAAIAAAACAAAAAgAAAAAAAAAAAAAAFQAAAAIAAAACAAAAAgAAAAIAAAAAAAAAAAAAABVAAAACAAAAAgAAAAIAAAACAAAAAAAAAAAAAAAVgAAAAgAAAAIAAAABwAAAAgAAAAAAAAAAAAAAFcAAAAIAAAACwAAAAsAAAAIAAAAAAAAAAAAAABYAAAACAAAAAgAAAAIAAAACAAAAAAAAAAAAAAAWQAAAAgAAAAIAAAABwAAAAj/////AAAAAAAAAFoAAAAIAAAABwAAAAcAAAAIAAAAAAAAAAAAAABbAAAADQAAAAQAAAAEAAAACQAAAAAAAAAAAAAAXAAAAAoAAAAGAAAABQAAAAj/////AAAAAAAAAF0AAAANAAAABQAAAAQAAAAJ/////wAAAAAAAABeAAAACAAAAAcAAAAHAAAACAAAAAAAAAAAAAAAXwAAAAMAAAAIAAAACAAAAAAAAAAAAAAAAAAAAGAAAAAIAAAAAwAAAAMAAAAIAAAAAAAAAAAAAABhAAAABgAAAAcAAAAHAAAABgAAAAAAAAAAAAAAYgAAAAgAAAAIAAAACAAAAAgAAAAAAAAAAAAAAGMAAAAGAAAABwAAAAcAAAAGAAAAAAAAAAAAAABkAAAACAAAAAgAAAAIAAAACAAAAAAAAAAAAAAAZQAAAAYAAAAHAAAABwAAAAYAAAAAAAAAAAAAAGYAAAAIAAAABwAAAAcAAAAIAAAAAAAAAAAAAABnAAAACAAAAAgAAAAIAAAABgAAAAAAAAAAAAAAaAAAAAgAAAAHAAAABwAAAAgAAAAAAAAAAAAAAGkAAAAJAAAAAwAAAAMAAAAJAAAAAAAAAAAAAABqAAAACwAAAAQAAAADAAAACf////8AAAAAAAAAawAAAAgAAAAHAAAABwAAAAgAAAAAAAAAAAAAAGwAAAAIAAAAAwAAAAMAAAAIAAAAAAAAAAAAAABtAAAABgAAAAsAAAALAAAABgAAAAAAAAAAAAAAbgAAAAYAAAAHAAAABwAAAAYAAAAAAAAAAAAAAG8AAAAGAAAACAAAAAgAAAAGAAAAAAAAAAAAAABwAAAACAAAAAgAAAAIAAAABgAAAAAAAAAAAAAAcQAAAAgAAAAIAAAACAAAAAYAAAAAAAAAAAAAAHIAAAAGAAAABQAAAAUAAAAGAAAAAAAAAAAAAABzAAAABgAAAAcAAAAHAAAABgAAAAAAAAAAAAAAdAAAAAgAAAAHAAAABwAAAAgAAAAAAAAAAAAAAHUAAAAGAAAABwAAAAcAAAAGAAAAAAAAAAAAAAB2AAAABgAAAAcAAAAHAAAABgAAAAAAAAAAAAAAdwAAAAYAAAAKAAAACgAAAAYAAAAAAAAAAAAAAHgAAAAGAAAABwAAAAcAAAAGAAAAAAAAAAAAAAB5AAAACAAAAAcAAAAHAAAABgAAAAAAAAAAAAAAegAAAAYAAAAHAAAABwAAAAYAAAAAAAAAAAAAAHsAAAANAAAABQAAAAUAAAAJAAAAAAAAAAAAAAB8AAAADQAAAAMAAAADAAAACgAAAAAAAAAAAAAAfQAAAA0AAAAGAAAABQAAAAn/////AAAAAAAAAH4AAAAFAAAABwAAAAcAAAAFAAAAAAAAAAAAAACwAAAACQAAAAYAAAAGAAAACQAAAAAAAAAAAAAAtwAAAAQAAAADAAAAAwAAAAQAAAAAAAAAAAA0/wQANP8EADT/BAA0/wQANP8EADT/BAC6ugAAycsAAL3ITe5RAJT5O9yAALDWSP5WAA8EBg4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA0/wQw/wgAAAA0/wQw/wgAAP////////8AABhH/xtD/x8AAAA0/wQw/wgAAPT2//T2//QAACRQ/ydN/yoAAAA0/wQw/wgAAAAACzgAAAAAAAA0/wQAAABLzf//rx4AFPh7Vf+5yAAk/y00/zjVAQCN8OX/JwAAAAATjP/0ggAq+BM0/1H4AAbjol3/rNIAACq5//+5JAAAAAA0/wQAAAAAAAo0AAAAAAAAAAAAAAAAAAKc8+t1AAW4LAAo/0x09gCarAEABsD9/pdtzwsAAAAAFxFD5R4AAAAAAAAj5zyZ520AAAAO1WMi/4DxAAACtJEAJP928wAAiLoDAACl83cAAEYRAAAAAAAAAABk3P6cAAAAHv5pHQ4AAAAW90MANP8EAAA39vb2//RIBNOKJ1D/Jwoo/xIANP8EABL7bws6/wQAAFPl////BAAAvcgAlPkAsNYADwQAAAAAAAAAAAAAAAAAAGTIugB78m4pBO5oAAAk/yAAADP/CQAANP8IAAA0/wgAADP/CAAAKP8aAAAJ91IAAACb3TwEAAqY9MoAAAAFFaTIWAAAJHP4WAAAAIvJAAAAS/cAAAA1/wcAADT/CAAANP8IAAA0/wcAAEb6AAAAd9YAA0HqdgCy9IwEABMFAAAAAFA4/xdFAABTp++oNgB0+ev/5/1IClep8KZBBgBYOv8bSwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADT/BAAAAAA0/wQAAAD09v/09AAAJFD/JyQAAAA0/wQAAAAAAAAAAAAAAAAAAAAAAJibALn+AAHTAKrOABgHAPT09PQAACQkJCQAAAAAAAAAAAAAAAAAALuxAADKwgAAAAAAvn4AAAAa/SQAAAByyQAAAADNbwAAACf8GAAAAIK6AAAAANtgAAAANvcOAAAAkasAAAAD51EAAAAAIbLv6JwPAADQsCk1zaEAHf8eAABL7AAz/wgAADT/AzP/CAAANP8DHf8dAABK7AAB0qsoMsmiAAAjtPDqnhEAAAB9//8IAA7unP8IAH7ZOP8IAqJLNP8IAAAANP8IAAAANP8IAAAANP8IAAAANP8IACq59fCpGgAG46EoLrbFACTYEQAAQvwAAAAAAAmoyQAAAEOi7bYgAACl2WkcAAAAH/8yGBgYFgAz///////0AAD///////8EABgYGEO9ygIAABWzrz4AAAAANP/uvioAAAAHJDCs3QAm4BMAAEH7AQbkpSkstbsAACu89fGpFwAAAAB3//8EAAAAJPaQ/wQAAAC+qjT/BAAAZOgUNP8EABTvTwA0/wQANP/09Pb/9GYHJCQkUP8nDwAAAAA0/wQANP//////vAA0/xsYGBgRADT/UNjpoREANP/TPkPWqgAHJA8AAEv3ACTcEwAASPQABOChJzXMowAAK772758PAAAruvT2yEQABeKFJSF0uwAr/2Pa6qEQADT/wj9L3aYANP8mAABS9gAu/xsAAEf0AAfmryo1zJ4AAC299u2ZDAAM////////CAEYGBgYdewDAAAAABDpaAAAAAAAl84CAAAAADb8PAAAAAADzaUAAAAAAGT0GwAAAAAAragAAAAAAFXI8Oq8OQAe/XEhJ5XqABL0TQEEddQAADnw+/3eHwAE2pYwN7SvACr/EgAAP/gADfCNJCutzQAAOcX38rIhAAAsuvXwqBgAB+aaJi+4vQAt/xUAAEL8ARD2fAgPpf8EAEbq/fSX/wQRYAodCUL5AQ3yhyI0xbQAAD3I+O+mFAAAyMAAALqyAAAAAAAAAAAAALuxAADKwgAAyMAAALqyAAAAAAAAAAAAAKKUAADE9gAAAtYAALbFAAAZBgAAAAACRnsAAC2L5ud7ADH/nUMCAAAi4OGLNAAAAAFAnfG3AAAAAAAJPgAAAAAAAAAAAP//////AAAYGBgYGAAA9PT09PQAACQkJCQkAAAAAAAAAAAAAAAAAAAAJYAnAAAAABqy+M50HAAAAA1Ytv4HAAhPoe7QBSn024MpAAAVNQAAAAAAAAAAAAAAAAAzvvbysyYAC+yaKy2r1wAhtAwAAEv1AAAAAAhz63IAAAAAj9YuAAAAAABOQgAAAAAAALuvAAAAAAAAyr4AAAAAAA2B1PT10nkHAAAAFtzHUiMhTsfJCQAAqL0DQ+Dphf/SggAL+kAD55Amt/9l2wAp/xIq/xMAQ/8++wEn/xQq/xIAQ/86/AEJ90kE4ooitP9v2wAAmc8NNd3wcOPwWAAAC8XhbzMeHBwAAAAAAANnv+r9//8EAAAAAH///hcAAAAAzJ/0YQAAABr+Q62tAAAAZu4EXvIGAACzowAT/EUACfb59PT+kQBN+iwkJITdAJq9AAAAKv8pNP////3XTQAER/8fH4fyAAA0/wgCaNYAADT/9PjtKAAANP8qKJ62AAA0/wgAO/0BBEf/HxyU3gA0/////tw1AAAerOzspxUAAMu4Li7DqwAc/yMAAD/dADP/CAAAAAAAM/8IAAABCAAc/yMAAEPzAADLuC0uw60AAB6t7e2pFgA0////55sPAARH/x81zZsAADT/CABO6AAANP8IADT/AwA0/wgANP8DADT/CABP6AAER/8fNc2dADT////onhAANP//////CDT/HxgYGAA0/wgAAAAANP/09PSnADT/KiQkGAA0/wgAAAAANP8fGBgYAjT//////xg0/////+w0/x8YGBY0/wgAAAA0//T09JQ0/yokJBU0/wgAAAA0/wgAAAA0/wgAAAAAHqzs7KgWAADLuC40xK8AHP8iAAA7xAAz/wgAAAAAADP/CFv09PQDI/8jDSRc/wQA0LguK7v/BAAhuPbkcP8ENP8IAAA0/wQ0/wgAADT/BDT/CAAANP8ENP/09PT2/wQ0/yokJFD/BDT/CAAANP8ENP8IAAA0/wQ0/wgAADT/BDT/CDT/CDT/CDT/CDT/CDT/CDT/CDT/CAAAAP////8AAAAAGEf/GwAAAAAANP8EAAAAAAA0/wQACCwBADT/BAAu/wwAOPwCAArxeyGZ0AAAAEbT9s41AAA0/wgAN++EADT/CD3xdQAANP9K8mcAAAA0//2BAAAAADT/iOslAAAANP8Ipd0WAAA0/wgIyMsLADT/CAAY4rUENP8IAAAAADT/CAAAAAA0/wgAAAAANP8IAAAAADT/CAAAAAA0/wgAAAAANP8uKCgoAzT//////xQ0//90AAAAov//BDT/sr8AAAHpsv8ENP9l+g4ANv9k/wQ0/x39UwCA5jT/BDT/CMqdAMqdNP8ENP8IgOYW/lM0/wQ0/wg3/5P7DzT/BDT/CALq/8AANP8ENP//bQA0/wQ0/63AADT/BDT/U/0XNP8ENP8N7mc0/wQ0/wieuzT/BDT/CEj7R/8ENP8IBOyW/wQ0/wgAm/f/BAATleD22XoFAAC+yUAgTeCMABj/KAAAAFTnADP/CAAAADT/AzP/CAAAADT/Axj/JwAAAFPnAAC+xz4fS96MAAATleH32XsFADT////4uyMANP8fGCauyQA0/wgAAD38ATT/CAAGlNYANP/09PzcNQA0/yokGwEAADT/CAAAAAAANP8IAAAAAAAAE5Xg9tl6BQAAvslAIE3gjAAY/ygAAABU5wAz/wgAAAA0/wMz/wgAAAA0/wMY/ycAAABT5wAAvsc+H0vejAAAE5Xn/9p7BQAAAAAz/woAAAAAAAAR7PhTAAAAAAAACyMMAAA0////9sg+ADT/Hxgip+QANP8IAAA99wA0/wgAA4uAADT/9PT7/7sANP8qJCRy/wM0/wgAADT/BDT/CAAANP8EAEnM+O+sHgAU+HshMbbIACT/LQAANNUBAI7xsW4jAAAAABNYmfF/ACr4EwAAT/cABuOiKSio0gAAKrn09LUkAAD///////8AABgYR/8bGAAAAAA0/wQAAAAAADT/BAAAAAAANP8EAAAAAAA0/wQAAAAAADT/BAAAAAAANP8EAAA0/wgAADT/BDT/CAAANP8ENP8IAAA0/wQ0/wgAADT/BDT/CAAANP8EKf8WAABC+AAD3qQnMcOuAAAqvfbwphMAm70AAABW+ApQ+g4AAKC4AAz5VQAB6W4AALqhADb/JAAAb+oCgNoAAAAk/znLkAAAAADZn/5GAAAAAI7/9QcAAInBAADo/4oAIv8nYeYAFf+suQBG+wU6/wtE8lTnAGrYABL/L3PCIv8WjrEAAOtToZEA70SyiQAAw3jQYQC/c9ZiAACcofkwAI6j9zoAAHT4+gYAXfj/EwBR+i0AAHrrFQCryQIk91oAABftb760AAAAAF//8hwAAAAAdvT5KwAAACH1WKnGAgAAubsAGvJrAFv4JQAAb/IcA82sAAAG0qAANP1VAILtFAAAkepE+mIAAAAN5P/DAQAAAABZ/y0AAAAAADT/CAAAAAAANP8IAAAAAAA0/wgAABT//////wQBGBgYf/ECAAAANPdRAAAAEuCKAAAAArfBAwAAAIDnGAAAACX9VhgYGAE0//////8QDdP01TP/Mh80/wgANP8IADT/CAA0/wgANP8IADT/CAA0/wgANP8IADT/DAAX8/fVAA8kHwXtTAAAAACZpwAAAAA+9QwAAAAB4lwAAAAAirYAAAAAL/sVAAAAANRrAAAAAHrFAAAAACD+IAAAAADFegv087cAASRY/wcAADT/CAAANP8IAAA0/wgAADT/CAAANP8IAAA0/wgAADT/CAAANP8IAAA4/wgL9PndAQEkIwkAAABz9NcGAAAQ7oLtbgAAiN4Gc+oNBJpKAAedQgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD09PT09PQAACQkJCQkJAAWx1wACh0AAAAAAAAAAAAAAAAAAAAAAAAAO8r11EAAAIpuHXPfAABr2vP2/wMf/18kXP8EHv9aKbr/HQBw5upsy8w0/wgAAAAAADT/CAAAAAAANP9W3fWuFAA0/7IrN86tADT/HQAASfcANP8dAABJ9gA0/7IrNs6qADT/T+P2rhMAACG19euAAQHWtTBB5Wsn/yMAADgwJ/8iAAA0MQHXsi453m8AI7j264EBAAAAAAA0/wQAAAAAADT/BAApxPfOZf8EAtuyKjfO/wQo/x0AAEn/BCf/HQAASf8EAtuyKjfO/wQAKcT411z/BAAhuPXqjgUB038pM9F/Jv/09PT6wyb/PCQkLBwB0qwoOOFYACC29e+MBQAAFN3/vAAAADT/IREAAP//////AAAYR/8bGAAAADT/BAAAAAA0/wQAAAAANP8EAAAAADT/BAAAACfB99Zc/wQC2bIqN87/BCf/HQAASf8EKP8dAABJ/wQC27IqN87/BAAqxPfTZv8EAAQUFBRK/wMAPP////+6ADT/CAAAAAA0/wgAAAAANP9v7OE0ADT/mySZ2AA0/xoAOf4CNP8IADT/BDT/CAA0/wQ0/wgANP8EAAYAF9sAAAAANP8INP8INP8INP8INP8INP8IAAAGAAAX2wAAAAAAADT/CAA0/wgANP8IADT/CAA0/wgANP8IBUj/B1z/wQA0/wgAAAAANP8IAAAAADT/CCXcmwQ0/0HqeQAANP/9fQAAADT/gugiAAA0/wib2xYANP8IBbzLDDT/CDT/CDT/CDT/CDT/CDT/CDT/CDT/CDT/V+7oT4v12kcANP+DIYz/gCGM6gA0/w0ANf8JADX/AzT/CAA0/wQANP8ENP8IADT/BAA0/wQ0/wgANP8EADT/BDT/ZPHhNAA0/5skmdgANP8aADn+AjT/CAA0/wQ0/wgANP8ENP8IADT/BAAfsvTtmw0AAdOyKzbOpAAn/x0AAEn2ACb/HAAASfYAAdOwKjbOpAAAH7P07psNADT/TuP2rRMANP+yKzfOqwA0/x0AAEn3ADT/HQAASfcANP+yKzbOrQA0/1fd9q4UADT/CAAAAAAANP8IAAAAAAAAKcT411z/BALbsio3zv8EKP8dAABJ/wQn/x0AAEn/BALbsio2zv8EACnE989l/wQAAAAAADT/BAAAAAAANP8ENP+c+ig0/3obAzT/DAAANP8IAAA0/wgAADT/CAAAAITq9bgbACX/UCurhAAIwrtyOAAABycuZLmxAEH5VB548AAAbd352VMAAAA0/wQAAAAANP8EAAAA//////8AABhH/xsYAAAANP8EAAAAADT/BAAAAAAz/xUGAAAADdb/yAA0/wgANP8ENP8IADT/BDT/CAA0/wQx/w0AR/8EEfpzJ7v/BABa7Odz/wSOwAAAOvwUOP0WAIy8AAHiZQDdZwAAjrgx/BYAADj6lr4AAAAB4f9qAABf2gBa/9wAW90AM/sEjKj+EICyAAr9JL9c3UGlhwAA3UrwJ6dzylsAALGU8QFxpe4wAACG9b4AO/X9CAAt8EkANPNAAEnpLt9gAAAAjP2kAAAADuJy7BoAAJq1AJyzAET8LAAa9F40/wgANP8ENP8IADT/BDT/CAA0/wQx/w0ARv8EEfpzJ7z/BABa7eN1/wQACRQUSv8DAHT////BABj//////wQCGBgZnOUCAAAPs8MXAAAr2pUFAAAh83kYGBgCNP//////HAAL0PTVADL/Mx8ANP8IAAA0/wgAADT/CAAAPvwEAKv4fAAAGVz5BAAANP8IAAA0/wgAADT/DQAAGfP93AAACxwYGoAENP8INP8INP8INP8INP8INP8INP8INP8INP8INP8INP8INP8IC/TzsQAAASRY/wYAAAA0/wgAAAA0/wgAAAA0/wgAAAAm/xQAAAAApvnCAAAk/zgcAAA0/wgAAAA0/wgAAAA5/wgAC/z93gEAARwbBgAAAEDLxheTUA/ZWKb+th8AAwAAFgAAAAAAAAAAAAAAAAAAAAAAXuPXOgAZ/WCG5QAi/zRh8QAAjfv3YQAAAA4HAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAu68AysAAAAAAAAA=");
// ---- include/repo_qr.h ----
const kRepoQrSize = 33, kRepoQrStride = 5;
const kRepoQr = [254, 8, 189, 63, 128, 130, 73, 36, 32, 128, 186, 171, 38, 46, 128, 186, 144, 50, 174, 128, 186, 239, 165, 46, 128, 130, 238, 8, 160, 128, 254, 170, 170, 191, 128, 0, 130, 140, 0, 0, 190, 6, 64, 62, 0, 201, 5, 249, 54, 128, 82, 47, 198, 234, 0, 132, 76, 236, 207, 0, 18, 234, 135, 92, 0, 208, 53, 59, 21, 128, 51, 81, 138, 127, 0, 80, 155, 60, 246, 0, 71, 11, 75, 218, 128, 161, 28, 25, 54, 128, 150, 251, 170, 219, 0, 145, 93, 30, 30, 0, 191, 43, 54, 213, 0, 244, 239, 157, 36, 128, 170, 198, 8, 91, 0, 145, 30, 143, 114, 0, 138, 146, 66, 253, 0, 0, 222, 213, 138, 128, 254, 9, 75, 171, 0, 130, 223, 239, 142, 128, 186, 205, 154, 253, 128, 186, 217, 57, 203, 128, 186, 167, 138, 54, 0, 130, 15, 38, 42, 0, 254, 213, 195, 213, 0];
const REPO_URL_TEXT = "https://github.com/thedutta/Honda-L12B-Digital_Gauge";
// ---- lib\Telemetry\Telemetry.h ----
function TelemetryData() {

    
    let rpm = 0.0;   
    let speedKmh = 0.0;   
    let coolantC = 0.0;   
    let iatC = 0.0;   
    let mapKpa = 0.0;   
    let timingAdv = 0.0;   
    let stftPct = 0.0;   
    let ltftPct = 0.0;   
    let throttlePct = 0.0;   
    let loadPct = 0.0;   
    let batteryV = 0.0;   
    let o2UpV = 0.0;   
    let o2DownV = 0.0;   
    let fuelSys = ~~(0);      
    let dtcCount = ~~(0);      
    let mil = false;  
    let dtcCodes = ""; 

    
    
    
    let latG = 0.0;   
    let longG = 0.0;   
    let yawDps = 0.0;   
    
    
    let pitchSin = 0.0;
    let pitchOk = false;

    
    let cabinC = 0.0;
    let baroKpa = 101.3;
    let humidityPct = 0.0;

    
    let canOk = false;
    let imuOk = false;  
    let baroOk = false;
    let hasHumidity = false;  
    let lastCanMs = ~~(0);
    let recording = false;
    let runNumber = ~~(0);
    let sampleCount = ~~(0);
    let recFillPct = ~~(0);      
    let recWrapping = false;  

return { rpm, speedKmh, coolantC, iatC, mapKpa, timingAdv, stftPct, ltftPct, throttlePct, loadPct, batteryV, o2UpV, o2DownV, fuelSys, dtcCount, mil, dtcCodes, latG, longG, yawDps, pitchSin, pitchOk, cabinC, baroKpa, humidityPct, canOk, imuOk, baroOk, hasHumidity, lastCanMs, recording, runNumber, sampleCount, recFillPct, recWrapping };
}

/* skipped: extern TelemetryStore Telemetry; */
// ---- lib\Settings\Settings.h ----
const S_BRIGHT = 0;
const S_LEDB = 1;
const S_HINTS = 2;
const S_AUTOON = 3;
const S_SLP = 4;
const S_SLPSRC = 5;
const S_HOMEDM = 6;
const S_SEENMAP = 7;
const S_COOKED = 8;
const S_GCUT = 9;
const S_THEME = 10;
const S_AUTOREC = 11;
const S_BOOTANIM = 12;
const S_COUNT = 13;
const __enum_SettingId = {S_BRIGHT: 0, S_LEDB: 1, S_HINTS: 2, S_AUTOON: 3, S_SLP: 4, S_SLPSRC: 5, S_HOMEDM: 6, S_SEENMAP: 7, S_COOKED: 8, S_GCUT: 9, S_THEME: 10, S_AUTOREC: 11, S_BOOTANIM: 12, S_COUNT: 13};

const ST_INT = 0;
const ST_BOOL = 1;
const ST_ENUM = 2;
const __enum_SetType = {ST_INT: 0, ST_BOOL: 1, ST_ENUM: 2};

const SLP_STD = 0;
const SLP_HOME = 1;
const SLP_TRIM = 2;
const SLP_CONSOLE = 3;
const __enum_SlpSource = {SLP_STD: 0, SLP_HOME: 1, SLP_TRIM: 2, SLP_CONSOLE: 3};

const HINTS_AUTO = 0;
const HINTS_ALWAYS = 1;
const HINTS_OFF = 2;
const __enum_HintMode = {HINTS_AUTO: 0, HINTS_ALWAYS: 1, HINTS_OFF: 2};

const LEDB_LOW = 0;
const LEDB_MID = 1;
const LEDB_HIGH = 2;
const __enum_LedLevel = {LEDB_LOW: 0, LEDB_MID: 1, LEDB_HIGH: 2};

const BOOT_DUTTA = 0;
const BOOT_HONDA = 1;
const BOOT_NONE = 2;
const BOOT_SYNC = 3;
const BOOT_HSYNC = 4;
const BOOT_COUNT = 5;
const __enum_BootAnim = {BOOT_DUTTA: 0, BOOT_HONDA: 1, BOOT_NONE: 2, BOOT_SYNC: 3, BOOT_HSYNC: 4, BOOT_COUNT: 5};

const THEME_HONDA = 0;
const THEME_MONOKAI = 1;
const THEME_ONEDARK = 2;
const THEME_GRUVBOX = 3;
const THEME_MIDNIGHT = 4;
const THEME_DAY = 5;
const THEME_COUNT = 6;
const __enum_ThemeId = {THEME_HONDA: 0, THEME_MONOKAI: 1, THEME_ONEDARK: 2, THEME_GRUVBOX: 3, THEME_MIDNIGHT: 4, THEME_DAY: 5, THEME_COUNT: 6};

let kSlpMinPa = ~~(87000);
let kSlpMaxPa = ~~(108500);
let kSettingsCommitMs = ~~(1500);
let kButtonMapVersion = ~~(2);
// ---- lib\Insights\Insights.h ----
const SEV_NONE = 0;
const SEV_INFO = 1;
const SEV_TIP = 2;
const SEV_ADV = 3;
const SEV_WARN = 4;
const SEV_CRIT = 5;
const __enum_Severity = {SEV_NONE: 0, SEV_INFO: 1, SEV_TIP: 2, SEV_ADV: 3, SEV_WARN: 4, SEV_CRIT: 5};

const FOCUS_NONE = 0;
const FOCUS_GFORCE = 1;
const FOCUS_INCLINE = 2;
const FOCUS_TEMPS = 3;
const FOCUS_FUEL = 4;
const __enum_Focus = {FOCUS_NONE: 0, FOCUS_GFORCE: 1, FOCUS_INCLINE: 2, FOCUS_TEMPS: 3, FOCUS_FUEL: 4};

const LAM_UNKNOWN = 0;
const LAM_CLOSED = 1;
const LAM_OPEN_COLD = 2;
const LAM_ENRICH = 3;
const LAM_FUELCUT = 4;
const LAM_FAULT = 5;
const __enum_LambdaState = {LAM_UNKNOWN: 0, LAM_CLOSED: 1, LAM_OPEN_COLD: 2, LAM_ENRICH: 3, LAM_FUELCUT: 4, LAM_FAULT: 5};

const MSG_ECT_CRIT = 0;
const MSG_ECT_HIGH = 1;
const MSG_VOLT_LOW = 2;
const MSG_VOLT_HIGH = 3;
const MSG_DTC = 4;
const MSG_KNOCK = 5;
const MSG_TRIM = 6;
const MSG_IDLE_MAP = 7;
const MSG_THERMO = 8;
const MSG_DRAG = 9;
const MSG_FUEL_BURN = 10;
const MSG_IAT_HIGH = 11;
const MSG_FOG = 12;
const MSG_WARMUP = 13;
const MSG_NO_ECU = 14;
const MSG_ECT_RISE = 15;
const MSG_MIL = 16;
const MSG_CHARGE_FAIL = 17;
const MSG_O2_FAULT = 18;
const MSG_ECU_LOST = 19;
const MSG_REC_FULL = 20;
const MSG_BATT_DRAIN = 21;
const MSG_COUNT = 22;
const __enum_MsgId = {MSG_ECT_CRIT: 0, MSG_ECT_HIGH: 1, MSG_VOLT_LOW: 2, MSG_VOLT_HIGH: 3, MSG_DTC: 4, MSG_KNOCK: 5, MSG_TRIM: 6, MSG_IDLE_MAP: 7, MSG_THERMO: 8, MSG_DRAG: 9, MSG_FUEL_BURN: 10, MSG_IAT_HIGH: 11, MSG_FOG: 12, MSG_WARMUP: 13, MSG_NO_ECU: 14, MSG_ECT_RISE: 15, MSG_MIL: 16, MSG_CHARGE_FAIL: 17, MSG_O2_FAULT: 18, MSG_ECU_LOST: 19, MSG_REC_FULL: 20, MSG_BATT_DRAIN: 21, MSG_COUNT: 22};

function InfoMsg() {

    let active = false;
    let acked = false;
    let sev = ~~(SEV_NONE);   
    let prio = ~~(0);          
    let sinceMs = ~~(0);
    let text = "";

return { active, acked, sev, prio, sinceMs, text };
}

function InsightState() {

    
    let gear = ~~(0);      
    let gearFit = 0.0;   
    
    let running = false;
    let runSeconds = 0.0;
    let warmth = 0.0;   
    let shiftRpm = 0.0;   
    
    let fuelLph = 0.0;
    let kmplInst = 0.0;   
    let kmplTrip = 0.0;
    let tripKm = 0.0;
    let tripFuelL = 0.0;
    let lambda = ~~(LAM_UNKNOWN);
    let lambdaEst = 1.0;
    
    let accelG = 0.0;   
    let gradePct = 0.0;   
    let gradeOk = false;  
                                   
    let powerHp = 0.0;
    let peakPowerHp = 0.0;
    let engineHp = 0.0;   
    let peakEngineHp = 0.0;
    let peakLatG = 0.0;
    let peakLongG = 0.0;
    let zeroTo100s = 0.0;   
    
    let twisty = 0.0;   
    let hill = 0.0;
    let thermal = 0.0;
    let econ = 0.0;
    let push = 0.0;   
    let focus = ~~(FOCUS_NONE);
    
    let msgs = __arrOf(MSG_COUNT, InfoMsg);
    let topMsg = ~~(MSG_COUNT);  
    let topSev = ~~(SEV_NONE);
    let topPrio = ~~(0);          
    let critActive = false;      
    let live = false;      
    let activeCount = ~~(0);

return { gear, gearFit, running, runSeconds, warmth, shiftRpm, fuelLph, kmplInst, kmplTrip, tripKm, tripFuelL, lambda, lambdaEst, accelG, gradePct, gradeOk, powerHp, peakPowerHp, engineHp, peakEngineHp, peakLatG, peakLongG, zeroTo100s, twisty, hill, thermal, econ, push, focus, msgs, topMsg, topSev, topPrio, critActive, live, activeCount };
}

// ---- lib\RevLed\RevLed.h ----
const LED_STARTUP = 0;
const LED_ALERT = 1;
const LED_NOPUSH = 2;
const LED_CALM = 3;
const LED_NORMAL = 4;
const LED_OFF = 5;
const LED_DARK = 6;
const __enum_LedMode = {LED_STARTUP: 0, LED_ALERT: 1, LED_NOPUSH: 2, LED_CALM: 3, LED_NORMAL: 4, LED_OFF: 5, LED_DARK: 6};

// ---- lib\Inputs\Inputs.h ----
const EV_NONE = 0;
const EV_A_SHORT = 1;
const EV_A_LONG = 2;
const EV_B_SHORT = 3;
const EV_B_LONG = 4;
const EV_BOTH = 5;
const __enum_InputEvent = {EV_NONE: 0, EV_A_SHORT: 1, EV_A_LONG: 2, EV_B_SHORT: 3, EV_B_LONG: 4, EV_BOTH: 5};

// ---- lib\Shell\Shell.h ----
const ACT_NONE = 0;
const ACT_SKIP_SPLASH = 1;
const ACT_WAKE = 2;
const ACT_NEXT_PAGE = 3;
const ACT_HOME = 4;
const ACT_ACK = 5;
const ACT_MARK = 6;
const ACT_REC = 7;
const ACT_SETTINGS = 8;
const ACT_REFUSE = 9;
const ACT_S_NEXT = 10;
const ACT_S_BACK = 11;
const ACT_S_CLOSE = 12;
const ACT_S_ENTER = 13;
const ACT_S_RUN = 14;
const ACT_S_UP = 15;
const ACT_S_DOWN = 16;
const ACT_S_ARM = 17;
const ACT_S_CONFIRM = 18;
const ACT_S_DISARM = 19;
const ACT_S_INFO = 20;
const ACT_S_LOCKED = 21;
const ACT_S_QR = 22;
const ACT_QR_CLOSE = 23;
const ACT_S_STORAGE = 24;
const ACT_STORE_CLOSE = 25;
const ACT_COOKED_UP = 26;
const ACT_COOKED_DOWN = 27;
const ACT_COOKED_SAVE = 28;
const ACT_COOKED_NOPE = 29;
const ACT_V_NEXT = 30;
const ACT_V_OPEN = 31;
const ACT_V_BACK = 32;
const ACT_V_CHART = 33;
const ACT_V_PREV = 34;
const ACT_V_SELECT = 35;
const ACT_V_ARM = 36;
const ACT_V_DISARM = 37;
const ACT_V_DELETE = 38;
const ACT_E_GO = 39;
const ACT_E_AGAIN = 40;
const ACT_E_REBASE = 41;
const ACT_E_BACK = 42;
const ACT_E_CANCEL = 43;
const ACT_R_DOWN = 44;
const ACT_R_DO = 45;
const ACT_COUNT = 46;
const __enum_ShellAct = {ACT_NONE: 0, ACT_SKIP_SPLASH: 1, ACT_WAKE: 2, ACT_NEXT_PAGE: 3, ACT_HOME: 4, ACT_ACK: 5, ACT_MARK: 6, ACT_REC: 7, ACT_SETTINGS: 8, ACT_REFUSE: 9, ACT_S_NEXT: 10, ACT_S_BACK: 11, ACT_S_CLOSE: 12, ACT_S_ENTER: 13, ACT_S_RUN: 14, ACT_S_UP: 15, ACT_S_DOWN: 16, ACT_S_ARM: 17, ACT_S_CONFIRM: 18, ACT_S_DISARM: 19, ACT_S_INFO: 20, ACT_S_LOCKED: 21, ACT_S_QR: 22, ACT_QR_CLOSE: 23, ACT_S_STORAGE: 24, ACT_STORE_CLOSE: 25, ACT_COOKED_UP: 26, ACT_COOKED_DOWN: 27, ACT_COOKED_SAVE: 28, ACT_COOKED_NOPE: 29, ACT_V_NEXT: 30, ACT_V_OPEN: 31, ACT_V_BACK: 32, ACT_V_CHART: 33, ACT_V_PREV: 34, ACT_V_SELECT: 35, ACT_V_ARM: 36, ACT_V_DISARM: 37, ACT_V_DELETE: 38, ACT_E_GO: 39, ACT_E_AGAIN: 40, ACT_E_REBASE: 41, ACT_E_BACK: 42, ACT_E_CANCEL: 43, ACT_R_DOWN: 44, ACT_R_DO: 45, ACT_COUNT: 46};

const FX_NONE = 0;
const FX_REC_TOGGLE = 1;
const FX_REC_MARK = 2;
const FX_LEVEL_IMU = 3;
const FX_STORE_CLEAR = 4;
const FX_RUNS_LIST = 5;
const FX_RUN_OPEN = 6;
const FX_CLEAR_DTC = 7;
const FX_RUN_DELETE = 8;
const FX_RUNS_DELETE = 9;
const FX_RUNS_DELETE_ALL = 10;
const FX_STORAGE = 11;
const FX_REC_SAVE10 = 12;
const FX_REC_SAVE20 = 13;
const __enum_ShellFx = {FX_NONE: 0, FX_REC_TOGGLE: 1, FX_REC_MARK: 2, FX_LEVEL_IMU: 3, FX_STORE_CLEAR: 4, FX_RUNS_LIST: 5, FX_RUN_OPEN: 6, FX_CLEAR_DTC: 7, FX_RUN_DELETE: 8, FX_RUNS_DELETE: 9, FX_RUNS_DELETE_ALL: 10, FX_STORAGE: 11, FX_REC_SAVE10: 12, FX_REC_SAVE20: 13};

const RO_START = 0;
const RO_SAVE10 = 1;
const RO_SAVE20 = 2;
const RO_COUNT = 3;
const __enum_RecOpt = {RO_START: 0, RO_SAVE10: 1, RO_SAVE20: 2, RO_COUNT: 3};

const VI_RUN = 0;
const VI_DEL_PICKED = 1;
const VI_DEL_ALL = 2;
const __enum_ViewItem = {VI_RUN: 0, VI_DEL_PICKED: 1, VI_DEL_ALL: 2};

const SEC_TOP = 0;
const SEC_ALT = 1;
const SEC_REC = 2;
const SEC_DISP = 3;
const SEC_CAR = 4;
const SEC_SYS = 5;
const SEC_QUICK = 6;
const SEC_COUNT = 7;
const __enum_SetSection = {SEC_TOP: 0, SEC_ALT: 1, SEC_REC: 2, SEC_DISP: 3, SEC_CAR: 4, SEC_SYS: 5, SEC_QUICK: 6, SEC_COUNT: 7};

const ROW_DISP = 0;
const ROW_CAR = 1;
const ROW_REC = 2;
const ROW_ALT = 3;
const ROW_SYS = 4;
const ROW_REMAP = 5;
const ROW_EXIT = 6;
const ROW_HOME = 7;
const ROW_TRIM = 8;
const ROW_STD = 9;
const ROW_RUNS = 10;
const ROW_AUTOREC = 11;
const ROW_STORAGE = 12;
const ROW_LAP = 13;
const ROW_BRIGHT = 14;
const ROW_LEDB = 15;
const ROW_HINTS = 16;
const ROW_THEME = 17;
const ROW_LEVEL = 18;
const ROW_GCUT = 19;
const ROW_ELOAD = 20;
const ROW_TRIP = 21;
const ROW_CLRDTC = 22;
const ROW_ABOUT = 23;
const ROW_QR = 24;
const ROW_BOOT = 25;
const ROW_BOOTTEST = 26;
const ROW_AUTOON = 27;
const ROW_RESET = 28;
const ROW_COUNT = 29;
const __enum_SetRow = {ROW_DISP: 0, ROW_CAR: 1, ROW_REC: 2, ROW_ALT: 3, ROW_SYS: 4, ROW_REMAP: 5, ROW_EXIT: 6, ROW_HOME: 7, ROW_TRIM: 8, ROW_STD: 9, ROW_RUNS: 10, ROW_AUTOREC: 11, ROW_STORAGE: 12, ROW_LAP: 13, ROW_BRIGHT: 14, ROW_LEDB: 15, ROW_HINTS: 16, ROW_THEME: 17, ROW_LEVEL: 18, ROW_GCUT: 19, ROW_ELOAD: 20, ROW_TRIP: 21, ROW_CLRDTC: 22, ROW_ABOUT: 23, ROW_QR: 24, ROW_BOOT: 25, ROW_BOOTTEST: 26, ROW_AUTOON: 27, ROW_RESET: 28, ROW_COUNT: 29};

const VIEW_NONE = 0;
const VIEW_LIST = 1;
const VIEW_RUN = 2;
const __enum_ViewMode = {VIEW_NONE: 0, VIEW_LIST: 1, VIEW_RUN: 2};

let kViewCharts = ~~(6);
const RK_SECTION = 0;
const RK_ACTION = 1;
const RK_STEP = 2;
const RK_CHOICE = 3;
const RK_INFO = 4;
const __enum_RowKind = {RK_SECTION: 0, RK_ACTION: 1, RK_STEP: 2, RK_CHOICE: 3, RK_INFO: 4};

let kPeekMs = ~~(30000);
let kPeekDimMs = ~~(3000);
let kArmMs = ~~(3000);
let kParkHoldMs = ~~(2000);
let kParkKmh = ~~(5);
let kAltTrimM = ~~(10);
let kEloadMs = ~~(6000);
const EL_BASE_WAIT = 0;
const EL_BASE_MEAS = 1;
const EL_LOAD_WAIT = 2;
const EL_LOAD_MEAS = 3;
const EL_RESULT = 4;
const __enum_EloadStep = {EL_BASE_WAIT: 0, EL_BASE_MEAS: 1, EL_LOAD_WAIT: 2, EL_LOAD_MEAS: 3, EL_RESULT: 4};

const EV_VOLT = 0;
const EV_RPM = 1;
const EV_LOAD = 2;
const EV_MAP = 3;
const EV_FUEL = 4;
const EV_COUNT = 5;
const __enum_EloadVal = {EV_VOLT: 0, EV_RPM: 1, EV_LOAD: 2, EV_MAP: 3, EV_FUEL: 4, EV_COUNT: 5};

let kCookedG = 2.0;
let kCookedSavedMs = ~~(1600);
let kCookedMax = ~~(5);
// ---- lib\Ui\Ui.h ----
const PRESET_DYNAMIC = 0;
const PRESET_MORE = 1;
const PRESET_ENGINE = 2;
const PRESET_RECORD = 3;
const PRESET_RETUNE = 4;
const PRESET_COUNT = 5;
const __enum_Preset = {PRESET_DYNAMIC: 0, PRESET_MORE: 1, PRESET_ENGINE: 2, PRESET_RECORD: 3, PRESET_RETUNE: 4, PRESET_COUNT: 5};

const W_GEAR = 0;
const W_FUEL = 1;
const W_GFORCE = 2;
const W_INCLINE = 3;
const W_TEMPS = 4;
const W_POWER = 5;
const W_NOTES = 6;
const W_ENGINE = 7;
const W_REC = 8;
const W_RETUNE = 9;
const W_ALT = 10;
const W_RECOPT = 11;
const W_COUNT = 12;
const __enum_Widget = {W_GEAR: 0, W_FUEL: 1, W_GFORCE: 2, W_INCLINE: 3, W_TEMPS: 4, W_POWER: 5, W_NOTES: 6, W_ENGINE: 7, W_REC: 8, W_RETUNE: 9, W_ALT: 10, W_RECOPT: 11, W_COUNT: 12};

let kMaxBricks = ~~(8);
function Brick() {

    let widget = ~~(0);
    let x = 0, y = 0, w = 0, h = 0;          
    let fx = 0, fy = 0, fw = 0, fh = 0;      
    let tx = 0, ty = 0, tw = 0, th = 0;      
    let t0 = ~~(0);                         
    let delay = ~~(0);
    let moving = false;
    let retained = ~~(0);                        
    let morph = ~~(0);                         
    let light = 0.0;                      
    let content = 0.0;                      
    let lit = 1.0;                      
    let style = ~~(0);                         
    let prevStyle = ~~(0);
    let key = ~~(0);                         

return { widget, x, y, w, h, fx, fy, fw, fh, tx, ty, tw, th, t0, delay, moving, retained, morph, light, content, lit, style, prevStyle, key };
}

const STYLE_DARK = 0;
const STYLE_HERO = 1;
const STYLE_CORAL = 2;
const __enum_TileStyle = {STYLE_DARK: 0, STYLE_HERO: 1, STYLE_CORAL: 2};

function RunView() {

    let active = false;
    let fsOk = false;
    let run = ~~(0);     
    let samples = ~~(0);
    let freeKB = ~~(0);
    let durationS = 0.0;
    let distanceKm = 0.0;
    let avgKmh = 0.0;
    let peakKmh = 0.0;
    let peakLatG = 0.0;
    let peakAccelG = 0.0;
    let peakBrakeG = 0.0;
    let peakHp = 0.0;
    let best0100 = 0.0;
    let markers = ~~(0);     
    let loopOn = false; 
    let loopS = ~~(0);     

return { active, fsOk, run, samples, freeKB, durationS, distanceKm, avgKmh, peakKmh, peakLatG, peakAccelG, peakBrakeG, peakHp, best0100, markers, loopOn, loopS };
}

function SysStatus() {

    let canBitrate = ~~(0);    
    let canReqId = ~~(0);
    let imuId = ~~(0);    
    let baroId = ~~(0);    
    let fwdLearned = false;
    let fsOk = false;
    let runs = ~~(0);
    let freeKB = ~~(0);

return { canBitrate, canReqId, imuId, baroId, fwdLearned, fsOk, runs, freeKB };
}

function StorageInfo() {

    let flashKB = ~~(4096), appSlotKB = ~~(0), fwKB = ~~(0), nvsKB = ~~(0), nvsUsedB = ~~(0), fsKB = ~~(0), fsUsedKB = ~~(0), recKB = ~~(0), loopKB = ~~(0);
    let runs = ~~(0);
    let fsOk = false;

return { flashKB, appSlotKB, fwKB, nvsKB, nvsUsedB, fsKB, fsUsedKB, recKB, loopKB, runs, fsOk };
}

const TC_KMH = 0;
const TC_RPM = 1;
const TC_TPS = 2;
const TC_HP = 3;
const TC_LAT = 4;
const TC_LON = 5;
const TC_YAW = 6;
const TC_GRADE = 7;
const TC_ECT = 8;
const TC_IAT = 9;
const TC_MAP = 10;
const TC_LOAD = 11;
const TC_KMPL = 12;
const TC_FUEL = 13;
const TC_TIMING = 14;
const TC_GEAR = 15;
const TC_COUNT = 16;
const __enum_TraceCh = {TC_KMH: 0, TC_RPM: 1, TC_TPS: 2, TC_HP: 3, TC_LAT: 4, TC_LON: 5, TC_YAW: 6, TC_GRADE: 7, TC_ECT: 8, TC_IAT: 9, TC_MAP: 10, TC_LOAD: 11, TC_KMPL: 12, TC_FUEL: 13, TC_TIMING: 14, TC_GEAR: 15, TC_COUNT: 16};

// ---- lib\Demo\Demo.h ----

// ==== firmware modules: one call = one power-on (fresh statics) ====
function __firmware() {
// ---- Telemetry: transpiled from Telemetry.cpp ----
const Telemetry = (function () {

let data_ = TelemetryData();   // TelemetryStore member data_ (hard-coded)
/* skipped: static portMUX_TYPE s_mux = portMUX_INITIALIZER_UNLOCKED; */
/* skipped: TelemetryStore Telemetry; */
function begin() {
    
    data_ = TelemetryData();
    
}
function snapshot() {
    
    let copy = __clone(data_);
    
    return copy;
}
function writeEngine(s) {
    
    data_.rpm         = s.rpm;
    data_.speedKmh    = s.speedKmh;
    data_.coolantC    = s.coolantC;
    data_.iatC        = s.iatC;
    data_.mapKpa      = s.mapKpa;
    data_.timingAdv   = s.timingAdv;
    data_.stftPct     = s.stftPct;
    data_.ltftPct     = s.ltftPct;
    data_.throttlePct = s.throttlePct;
    data_.loadPct     = s.loadPct;
    data_.batteryV    = s.batteryV;
    data_.o2UpV       = s.o2UpV;
    data_.o2DownV     = s.o2DownV;
    data_.fuelSys     = s.fuelSys;
    data_.dtcCount    = s.dtcCount;
    data_.mil         = s.mil;
    data_.dtcCodes = __snprintf( (24), "%s", s.dtcCodes);
    
}
function writeImu(latG, longG, yawDps) {
    
    data_.latG   = latG;
    data_.longG  = longG;
    data_.yawDps = yawDps;
    
}
function writePitch(pitchSin, ok) {
    
    data_.pitchSin = pitchSin;
    data_.pitchOk  = ok;
    
}
function writeEnv(cabinC, baroKpa, humidityPct) {
    
    data_.cabinC      = cabinC;
    data_.baroKpa     = baroKpa;
    data_.humidityPct = humidityPct;
    
}
function setSensorStatus(imuOk, baroOk, hasHumidity) {
    
    data_.imuOk       = imuOk;
    data_.baroOk      = baroOk;
    data_.hasHumidity = hasHumidity;
    
}
function setCanStatus(ok, stampMs) {
    
    data_.canOk     = ok;
    data_.lastCanMs = stampMs;
    
}
function setRecording(on, runNumber, sampleCount) {
    
    data_.recording   = on;
    data_.runNumber   = runNumber;
    data_.sampleCount = sampleCount;
    
}
function setRecStorage(fillPct, wrapping) {
    
    data_.recFillPct  = fillPct;
    data_.recWrapping = wrapping;
    
}
function isCanFresh(nowMs, timeoutMs) {
    
    let ok = data_.canOk && (nowMs - data_.lastCanMs) < timeoutMs;
    
    return ok;
}
return { begin, isCanFresh, setCanStatus, setRecStorage, setRecording, setSensorStatus, snapshot, writeEngine, writeEnv, writeImu, writePitch, __vars: {  } };
})();
// ---- settings: transpiled from Settings.cpp ----
const settings = (function () {

let s_val = __arr(S_COUNT, 0);
let s_stored = __arr(S_COUNT, 0);
let s_init = false;
let s_urgent = false, s_flush = false;
let s_changeMs = ~~(0), s_commitMs = ~~(0);
let s_txt = "";
function key(id) {
    switch (id) {
        case S_BRIGHT:  return "bright";
        case S_LEDB:    return "ledb";
        case S_HINTS:   return "hints";
        case S_AUTOON:  return "autoon";
        case S_SLP:     return "slp";
        case S_SLPSRC:  return "slpsrc";
        case S_HOMEDM:  return "homedm";
        case S_SEENMAP: return "seenmap";
        case S_COOKED:  return "cooked";
        case S_GCUT:    return "gcut";
        case S_THEME:   return "theme";
        case S_AUTOREC: return "autorec";
        case S_BOOTANIM: return "bootanim";
        default:        return "";
    }
}
function type(id) {
    switch (id) {
        case S_AUTOON: case S_AUTOREC: return ST_BOOL;
        case S_LEDB: case S_HINTS: case S_THEME: case S_BOOTANIM: return ST_ENUM;
        default: return ST_INT;
    }
}
function byteSized(id) { return id == S_BRIGHT; }
function def(id) {
    switch (id) {
        case S_BRIGHT:  return 3;
        case S_LEDB:    return LEDB_HIGH;
        case S_HINTS:   return HINTS_AUTO;
        case S_AUTOON:  return 1;
        case S_AUTOREC: return 1;
        case S_HOMEDM:  return ~~lroundf(vehicle.kHomeElevationM * 10.0);
        case S_GCUT:    return ~~lroundf(vehicle.kGNoiseG * 100.0);
        default:        return 0;            
    }
}
function lo(id) {
    switch (id) {
        case S_HOMEDM: return -500;          
        default:       return 0;
    }
}
function hi(id) {
    switch (id) {
        case S_BRIGHT:  return 4;
        case S_LEDB:    return LEDB_HIGH;
        case S_HINTS:   return HINTS_OFF;
        case S_AUTOON:  return 1;
        case S_SLP:     return kSlpMaxPa;
        case S_SLPSRC:  return SLP_CONSOLE;
        case S_HOMEDM:  return 50000;        
        case S_SEENMAP: return 255;
        case S_COOKED:  return 5;
        case S_GCUT:    return 20;           
        case S_THEME:   return THEME_COUNT - 1;
        case S_AUTOREC: return 1;
        case S_BOOTANIM: return BOOT_COUNT - 1;
        default:        return 0;
    }
}
function init() {
    if (s_init) return;
    for (let i = ~~(0); i < S_COUNT; i++) { s_val[i] = def(i); s_stored[i] = s_val[i]; }
    s_init = true;
}
function valid(id, v) {
    if (id >= S_COUNT || v < lo(id) || v > hi(id)) return false;
    if (id == S_SLP && v != 0 && v < kSlpMinPa) return false;   
    return true;
}
function value(id) { init(); return id < S_COUNT ? s_val[id] : 0; }
function setValue(id, v, now) {
    init();
    if (!valid(id, v)) return false;
    if (s_val[id] == v) return true;
    s_val[id] = v;
    s_changeMs = now;
    if (id == S_AUTOON) s_urgent = true;                 
    return true;
}
function step(id, dir, now) {
    let v = ~~(value(id) + dir);
    if (id == S_HINTS || id == S_THEME || id == S_BOOTANIM) { if (v > hi(id)) v = lo(id); if (v < lo(id)) v = hi(id); }
    if (v > hi(id)) v = hi(id);
    if (v < lo(id)) v = lo(id);
    setValue(id, v, now);
}
function valueText(id) {
    let v = ~~(value(id));
    switch (id) {
        case S_BRIGHT: s_txt = __snprintf( (28), "%d / 5", ~~v + 1); break;
        case S_LEDB:   s_txt = __snprintf( (28), "%s", v == LEDB_LOW ? "LOW" : (v == LEDB_MID ? "MID" : "HIGH")); break;
        case S_HINTS:  s_txt = __snprintf( (28), "%s", v == HINTS_AUTO ? "AUTO" : (v == HINTS_ALWAYS ? "ALWAYS" : "OFF")); break;
        case S_AUTOON: case S_AUTOREC: s_txt = __snprintf( (28), "%s", v ? "ON" : "OFF"); break;
        case S_SLP:    s_txt = __snprintf( (28), "%.1f HPA", seaLevelKpa() * 10.0); break;
        case S_HOMEDM: s_txt = __snprintf( (28), "%.1f M", v / 10.0); break;
        case S_GCUT:   s_txt = __snprintf( (28), "%d.%02d G", ~~(~~(v / 100)), ~~(v % 100)); break;
        case S_THEME:  s_txt = __snprintf( (28), "%s", v == THEME_MONOKAI ? "MONOKAI" : (v == THEME_ONEDARK ? "ONE DARK" : (v == THEME_GRUVBOX ? "GRUVBOX" : (v == THEME_MIDNIGHT ? "MIDNIGHT" : (v == THEME_DAY ? "DAY" : "HONDA"))))); break;
        case S_BOOTANIM: s_txt = __snprintf( (28), "%s", v == BOOT_HONDA ? "HONDA SHORT" : (v == BOOT_NONE ? "NONE" : (v == BOOT_SYNC ? "DUTTA SYNC" : (v == BOOT_HSYNC ? "HONDA SYNC" : "DUTTA SHORT")))); break;
        default:       s_txt = __snprintf( (28), "%d", ~~v); break;
    }
    return s_txt;
}
function same(a, b) {
    for (let k = ~~(0); k < 16; k++) {
        if (a[k] != b[k]) return false;
        if (!a[k]) return true;
    }
    return true;
}
function find(k) {
    for (let i = ~~(0); i < S_COUNT; i++) if (same(key(i), k)) return i;
    return -1;
}
function load(id, v) {
    init();
    if (id >= S_COUNT) return;
    if (!valid(id, v)) v = def(id);                      
    s_val[id] = v;
    s_stored[id] = v;
}
function dirtyMask() {
    init();
    let m = ~~(0);
    for (let i = ~~(0); i < S_COUNT; i++) if (s_val[i] != s_stored[i]) m |= (1 << i);
    return m;
}
function commitDue(now) {
    if (!dirtyMask()) { s_urgent = false; s_flush = false; return false; }
    if (s_urgent || s_flush) return true;
    return (now - s_changeMs) >= ~~kSettingsCommitMs && (now - s_commitMs) >= ~~kSettingsCommitMs;
}
function committed(now) {
    for (let i = ~~(0); i < S_COUNT; i++) s_stored[i] = s_val[i];
    s_commitMs = now;
    s_urgent = false;
    s_flush = false;
}
function flushSoon() { s_flush = true; }
function resetAll() {
    for (let i = ~~(0); i < S_COUNT; i++) { s_val[i] = def(i); s_stored[i] = s_val[i]; }
    s_init = true;
    s_urgent = false;
    s_flush = false;
}
function seaLevelKpa() {
    let pa = ~~(value(S_SLP));
    return pa > 0 ? pa / 1000.0 : vehicle.kSeaLevelKpa;
}
function altitudeFor(p, p0) { return 44330.0 * (1.0 - powf(p / p0, 0.1903)); }
function seaLevelFor(p, h) { return p / powf(1.0 - h / 44330.0, 1.0 / 0.1903); }
function homeElevationM() { return value(S_HOMEDM) / 10.0; }
function gearRatio(g) {                                 
    if (g < 0 || g > vehicle.kNumGears) return 0.0;
    return g == 0 ? vehicle.kReverseRpmPerKmh : vehicle.kGearRpmPerKmh[g - 1];
}
return { altitudeFor, byteSized, commitDue, committed, def, dirtyMask, find, flushSoon, gearRatio, hi, homeElevationM, init, key, lo, load, resetAll, same, seaLevelFor, seaLevelKpa, setValue, step, type, valid, value, valueText, __vars: { get s_changeMs() { return s_changeMs; }, set s_changeMs(x) { s_changeMs = x; }, get s_commitMs() { return s_commitMs; }, set s_commitMs(x) { s_commitMs = x; }, get s_flush() { return s_flush; }, set s_flush(x) { s_flush = x; }, get s_init() { return s_init; }, set s_init(x) { s_init = x; }, get s_stored() { return s_stored; }, set s_stored(x) { s_stored = x; }, get s_txt() { return s_txt; }, set s_txt(x) { s_txt = x; }, get s_urgent() { return s_urgent; }, set s_urgent(x) { s_urgent = x; }, get s_val() { return s_val; }, set s_val(x) { s_val = x; } } };
})();
// ---- insights: transpiled from Insights.cpp ----
const insights = (function () {

let s = InsightState();
let s_lastMs = ~~(0);
let s_bootMs = ~~(0);
let s_startMs = ~~(0);
let s_stopMs = ~~(0);
let s_trimHigh = false;
let s_hadRun = false;
let s_lastLiveMs = ~~(0);
let s_everLive = false;
let s_ectHist = __arr(6, 0);
let s_ectHead = ~~(0);
let s_ectCount = ~~(0);
let s_ectMs = ~~(0);
let s_candGear = ~~(0);
let s_candSinceMs = ~~(0);
let s_prevSpeed = 0.0;
let s_latAbsEma = 0.0;
let s_longEma = 0.0;
let s_gradeEma = 0.0;
let s_flipEma = 0.0;
let s_pushEma = 0.0;
let s_latSign = ~~(0);
let s_launchMs = ~~(0);
let s_focusSinceMs = ~~(0);
let s_focusLowMs = ~~(0);
let s_condOnMs = __arr(MSG_COUNT, 0);
let s_condOffMs = __arr(MSG_COUNT, 0);
function clamp01(x) { return x < 0.0 ? 0.0 : (x > 1.0 ? 1.0 : x); }
function smoothstep(a, b, x) {
    let t = clamp01((x - a) / (b - a));
    return t * t * (3.0 - 2.0 * t);
}
function ema(cur, target, dt, tau) {
    return cur + (target - cur) * (1.0 - expf(-dt / tau));   
}
function sevOf(prio) {
    if (prio >= 9) return SEV_CRIT;
    if (prio >= 7) return SEV_WARN;
    if (prio >= 5) return SEV_ADV;
    if (prio >= 3) return SEV_TIP;
    return SEV_INFO;
}
function rule(id, cond, holdMs, prio, text, now) {
    if (cond) {
        if (s_condOnMs[id] == 0) s_condOnMs[id] = now;
        s_condOffMs[id] = 0;
        if (!s.msgs[id].active && (now - s_condOnMs[id]) >= holdMs) {
            s.msgs[id].active  = true;
            s.msgs[id].acked   = false;
            s.msgs[id].sinceMs = now;
        }
        if (s.msgs[id].active) {
            if (prio > s.msgs[id].prio) s.msgs[id].acked = false;   
            s.msgs[id].prio = prio;
            s.msgs[id].sev = sevOf(prio);
            s.msgs[id].text = __snprintf( (30), "%s", text);
        }
    } else {
        s_condOnMs[id] = 0;
        if (s_condOffMs[id] == 0) s_condOffMs[id] = now;
        if (s.msgs[id].active && (now - s_condOffMs[id]) >= 2000) {
            s.msgs[id].active = false;   
            s.msgs[id].acked  = false;
        }
    }
}
function begin(nowMs) {
    s = __clone(InsightState());
    s_pushEma = 0.0;
    s_gradeEma = 0.0;
    s_bootMs = nowMs;
    s_lastMs = nowMs;
    for (let i = ~~(0); i < MSG_COUNT; i++) { s_condOnMs[i] = 0; s_condOffMs[i] = 0; }
}
function state() { return s; }
function resetTrip() { s.tripKm = 0.0; s.tripFuelL = 0.0; s.kmplTrip = 0.0; }
function ackTop() {
    if (s.topMsg < MSG_COUNT) s.msgs[s.topMsg].acked = true;
}
function updateGear(d, now) {
    let cand = ~~(0);
    let bestErr = 1.0;
    let tol = vehicle.kGearMatchTolerance;
    if (d.speedKmh > 3.0 && d.rpm > 500.0) {
        let ratio = d.rpm / d.speedKmh;
        for (let g = ~~(0); g <= vehicle.kNumGears; g++) {          
            let k = settings.gearRatio(g);
            if (k <= 0.0) continue;
            let err = fabsf(ratio - k) / k;
            if (err < bestErr) { bestErr = err; cand = g == 0 ? -1 : ~~g; }
        }
        if (bestErr > tol) cand = 0;                                
    }
    s.gearFit = cand ? clamp01(1.0 - bestErr / vehicle.kGearMatchTolerance) : 0.0;

    if (cand != s_candGear) { s_candGear = cand; s_candSinceMs = now; }
    let held = ~~(now - s_candSinceMs);
    if (s_candGear != s.gear && held >= ~~vehicle.kGearDropMs) s.gear = 0;          
    if (s_candGear != 0 && held >= ~~vehicle.kGearStableMs) s.gear = s_candGear;   
}
function updateFuel(d, dt) {
    let fuelCut = d.throttlePct <= vehicle.kTpsClosedPct && d.rpm > 1400.0 &&
                   d.speedKmh > 10.0 && d.mapKpa < 30.0;
    let lph = 0.0;
    if (s.running && !fuelCut) {
        
        let airKgS = (d.mapKpa * 1000.0) * (vehicle.kDisplacementL / 1000.0) *
                       (d.rpm / 120.0) * vehicle.kVolEff / (287.05 * (d.iatC + 273.15));
        let trim = 1.0 + (d.stftPct + d.ltftPct) / 100.0;
        let rich = (s.lambda == LAM_ENRICH) ? 1.0 / 0.86 : (s.lambda == LAM_OPEN_COLD ? 1.0 / 0.92 : 1.0);
        let fuelKgS = airKgS / vehicle.kStoichAfr * trim * rich * vehicle.kFuelCal;
        lph = fuelKgS / vehicle.kFuelDensityKgL * 3600.0;
    }
    s.fuelLph = ema(s.fuelLph, lph, dt, 0.8);
    let inst = 0.0;
    if (fuelCut) inst = 99.9;
    else if (lph > 0.05 && d.speedKmh > 3.0) inst = d.speedKmh / lph;
    if (inst > 99.9) inst = 99.9;
    s.kmplInst = inst;                                        

    s.tripKm    += d.speedKmh * dt / 3600.0;
    s.tripFuelL += lph * dt / 3600.0;
    s.kmplTrip   = s.tripFuelL > 0.05 ? s.tripKm / s.tripFuelL : 0.0;
}
function updateLambda(d) {
    if (!s.running)                          { s.lambda = LAM_UNKNOWN;   s.lambdaEst = 1.0;  return; }
    if (d.fuelSys & (8 | 16))                { s.lambda = LAM_FAULT;     s.lambdaEst = 1.0;  return; }
    if (d.fuelSys & 2)                       { s.lambda = LAM_CLOSED;    s.lambdaEst = 1.0;  return; }
    if (d.fuelSys & 1)                       { s.lambda = LAM_OPEN_COLD; s.lambdaEst = 0.92; return; }
    if (d.fuelSys & 4) {
        if (d.throttlePct <= vehicle.kTpsClosedPct) { s.lambda = LAM_FUELCUT; s.lambdaEst = 9.99; }
        else                                         { s.lambda = LAM_ENRICH;  s.lambdaEst = 0.86; }
        return;
    }
    s.lambda = LAM_UNKNOWN; s.lambdaEst = 1.0;
}
function updateDynamics(d, dt, now) {
    let dv = (d.speedKmh - s_prevSpeed) / 3.6;          
    s_prevSpeed = d.speedKmh;
    let aMs2 = dt > 0.0 ? dv / dt : 0.0;
    s.accelG = ema(s.accelG, aMs2 / 9.81, dt, 0.35);

    
    
    let imu = d.imuOk && isfinite(d.longG) && isfinite(d.latG);          
    s_longEma = ema(s_longEma, imu ? d.longG : s.accelG, dt, 0.35);   
    let sinT = s_longEma - s.accelG;
    if (imu && d.pitchOk && isfinite(d.pitchSin)) sinT = d.pitchSin;     
    if (sinT > 0.5) sinT = 0.5;
    if (sinT < -0.5) sinT = -0.5;
    let grade = tanf(asinf(sinT)) * 100.0;
    
    
    
    s.gradeOk = imu && s.live && d.pitchOk;
    if (!s.gradeOk) { grade = 0.0; s_gradeEma = 0.0; }
    s_gradeEma = ema(s_gradeEma, grade, dt, 1.0);
    {   
        let ag = fabsf(s_gradeEma), k = clamp01((ag - 0.6) / 0.8);
        s.gradePct = s_gradeEma * k * k * (3.0 - 2.0 * k);
    }

    
    let v = d.speedKmh / 3.6;
    let hp = 0.0;
    if (s.gear > 0 && d.throttlePct > 40.0 && v > 3.0) {
        let wheelW = vehicle.kMassKg * d.longG * 9.81 * v
                     + 0.5 * vehicle.kAirDensity * vehicle.kCdA * v * v * v
                     + vehicle.kRollingResist * vehicle.kMassKg * 9.81 * v;
        hp = wheelW / (1.0 - vehicle.kDrivetrainLoss) / 745.7;
        if (hp < 0.0) hp = 0.0;
    }
    s.powerHp = ema(s.powerHp, hp, dt, hp > s.powerHp ? 0.25 : 0.8);
    if (s.powerHp > s.peakPowerHp) s.peakPowerHp = s.powerHp;

    
    let tq = vehicle.kTorqueNm[0];
    for (let i = ~~(1); i < vehicle.kTorquePts; i++) {
        if (d.rpm <= vehicle.kTorqueRpm[i]) {
            let f = (d.rpm - vehicle.kTorqueRpm[i - 1]) / (vehicle.kTorqueRpm[i] - vehicle.kTorqueRpm[i - 1]);
            if (f < 0.0) f = 0.0;
            tq = vehicle.kTorqueNm[i - 1] + (vehicle.kTorqueNm[i] - vehicle.kTorqueNm[i - 1]) * f;
            break;
        }
        tq = vehicle.kTorqueNm[i];
    }
    let ehp = (s.running && s.live) ? (d.loadPct / 100.0) * tq * d.rpm / 7121.0 : 0.0;
    if (s.lambda == LAM_FUELCUT) ehp = 0.0;
    s.engineHp = ema(s.engineHp, ehp, dt, 0.15);
    if (s.engineHp > s.peakEngineHp) s.peakEngineHp = s.engineHp;

    if (fabsf(d.latG) > fabsf(s.peakLatG))   s.peakLatG  = d.latG;
    if (s.gradeOk) {                                 
        let lonC = d.longG - s.gradePct / 100.0;
        if (fabsf(lonC) > fabsf(s.peakLongG)) s.peakLongG = lonC;
    }

    
    if (d.speedKmh < 1.0) s_launchMs = 0;
    else if (s_launchMs == 0 && d.speedKmh < 5.0) s_launchMs = now;
    if (s_launchMs != 0 && d.speedKmh >= 100.0) {
        s.zeroTo100s = (now - s_launchMs) / 1000.0;
        s_launchMs = 0;
    }

    
    s_latAbsEma = ema(s_latAbsEma, fabsf(d.latG), dt, 3.0);
    let sign = ~~(d.latG > 0.15 ? 1 : (d.latG < -0.15 ? -1 : 0));
    let flip = 0.0;
    if (sign != 0 && s_latSign != 0 && sign != s_latSign) flip = 1.0;
    if (sign != 0) s_latSign = sign;
    s_flipEma = ema(s_flipEma, dt > 0.0 ? flip / dt : 0.0, dt, 8.0);

    
    let inst = 0.0;
    if (s.live && s.running && d.speedKmh > 2.0) {
        
        let thr = smoothstep(55.0, 85.0, d.throttlePct) * (1.0 - smoothstep(3.0, 7.0, s.gradePct));
        inst = fmaxf(thr, smoothstep(4200.0, 5400.0, d.rpm));
    }
    if (d.imuOk && d.speedKmh > 5.0) {
        inst = fmaxf(inst, smoothstep(0.18, 0.35, fabsf(d.longG - s.gradePct / 100.0)));   
        inst = fmaxf(inst, smoothstep(0.25, 0.45, fabsf(d.latG)));
    }
    s_pushEma = ema(s_pushEma, inst, dt, inst > s_pushEma ? 0.4 : 5.0);
    s.push = s_pushEma;
}
function updateFocus(d, now) {
    let moving = d.speedKmh > 15.0;
    s.twisty  = moving ? smoothstep(0.10, 0.28, s_latAbsEma) * smoothstep(0.03, 0.15, s_flipEma) : 0.0;
    s.hill    = smoothstep(4.0, 8.0, fabsf(s.gradePct));
    s.thermal = !s.live ? 0.0 : fmaxf(smoothstep(vehicle.kCoolantWarnC - 8.0, vehicle.kCoolantWarnC, d.coolantC),
                                       smoothstep(vehicle.kIatWarnC - 10.0, vehicle.kIatWarnC, d.iatC));
    if (s.msgs[MSG_THERMO].active) s.thermal = fmaxf(s.thermal, 0.7);
    s.econ    = (s.msgs[MSG_FUEL_BURN].active || s.msgs[MSG_DRAG].active) ? 0.7 : 0.0;

    
    let best = 0.0; let want = ~~(FOCUS_NONE);
    if (s.econ    > best) { best = s.econ;    want = FOCUS_FUEL; }
    if (s.hill    > best) { best = s.hill;    want = FOCUS_INCLINE; }
    if (s.twisty  > best) { best = s.twisty;  want = FOCUS_GFORCE; }
    if (s.thermal >= best && s.thermal > 0.0) { best = s.thermal; want = FOCUS_TEMPS; }

    if (s.focus == FOCUS_NONE) {
        if (best > 0.6) { s.focus = want; s_focusSinceMs = now; s_focusLowMs = 0; }
        return;
    }
    
    let curScore = s.focus == FOCUS_GFORCE ? s.twisty : s.focus == FOCUS_INCLINE ? s.hill
                   : s.focus == FOCUS_TEMPS ? s.thermal : s.econ;
    if (now - s_focusSinceMs < 4000) return;
    if (want != s.focus && best > curScore + 0.25 && best > 0.6) {   
        s.focus = want; s_focusSinceMs = now; s_focusLowMs = 0; return;
    }
    if (curScore < 0.35) {
        if (s_focusLowMs == 0) s_focusLowMs = now;
        if (now - s_focusLowMs >= 3000) { s.focus = FOCUS_NONE; s_focusLowMs = 0; }
    } else {
        s_focusLowMs = 0;
    }
}
function updateMessages(d, now) {
    let t = "";
    let live = s.live;
    let warm = d.coolantC >= 80.0;
    let idle = s.running && d.speedKmh < 1.0 && d.rpm < 1000.0;
    let flat = fabsf(s.gradePct) < 1.5;
    let steady = fabsf(s.accelG) < 0.03;

    
    
    t = __snprintf( (30), "COOLANT %dC  PULL OVER", ~~d.coolantC);
    rule(MSG_ECT_CRIT, live && d.coolantC >= vehicle.kCoolantCritC, 1000, 9, t, now);

    let ectRate = 0.0;                                  
    if (s_ectCount >= 6) ectRate = (s_ectHist[(s_ectHead + 5) % 6] - s_ectHist[s_ectHead]) / 10.0;
    t = __snprintf( (30), "COOLANT RISING FAST %dC", ~~d.coolantC);
    rule(MSG_ECT_RISE, live && s.running && d.coolantC >= vehicle.kEctRiseMinC && d.coolantC < vehicle.kCoolantCritC &&
                       ectRate >= vehicle.kEctRiseCPerS, 2000, 8, t, now);

    if (d.dtcCodes[0]) t = __snprintf( (30), "CHECK ENGINE %s", d.dtcCodes);
    else               t = __snprintf( (30), "CHECK ENGINE  %d DTC", ~~d.dtcCount);
    rule(MSG_MIL, live && d.mil, 500, 8, t, now);

    t = __snprintf( (30), "NOT CHARGING %.1fV", d.batteryV);
    rule(MSG_CHARGE_FAIL, live && s.running && s.runSeconds > 10.0 && d.batteryV > 1.0 &&
                          d.batteryV < vehicle.kVoltFailRunning, 5000, 8, t, now);

    t = __snprintf( (30), "COOLANT HIGH %dC", ~~d.coolantC);
    rule(MSG_ECT_HIGH, live && d.coolantC >= vehicle.kCoolantWarnC && d.coolantC < vehicle.kCoolantCritC, 3000, 7, t, now);

    t = __snprintf( (30), "TIMING RETARD %d@%dk", ~~d.timingAdv, ~~(d.rpm / 1000.0));
    rule(MSG_KNOCK, live && warm && d.rpm > 1500.0 && d.rpm < 3000.0 && d.loadPct > 60.0 &&
                    d.timingAdv < vehicle.kKnockTimingDeg, 1000, 7, t, now);

    t = __snprintf( (30), "OVERVOLTAGE %.1fV", d.batteryV);
    rule(MSG_VOLT_HIGH, live && d.batteryV > vehicle.kVoltHigh, 3000, 7, t, now);

    rule(MSG_ECU_LOST, !live && s_everLive, 1500, 3, "IGNITION OFF", now);   

    t = __snprintf( (30), "VOLTAGE LOW %.1fV", d.batteryV);
    rule(MSG_VOLT_LOW, live && s.running && s.runSeconds > 10.0 && d.batteryV >= vehicle.kVoltFailRunning &&
                       d.batteryV < vehicle.kVoltLowRunning, 5000, 6, t, now);

    
    rule(MSG_BATT_DRAIN, live && !s.running && d.batteryV > 1.0 && d.batteryV < vehicle.kVoltDrainOff, 5000, 8,
                         "LOW VOLTAGE, START ENGINE", now);   

    if (d.dtcCodes[0]) t = __snprintf( (30), "DTC %s", d.dtcCodes);
    else               t = __snprintf( (30), "%d DTC STORED", ~~d.dtcCount);
    rule(MSG_DTC, live && d.dtcCount > 0 && !d.mil, 500, 6, t, now);

    rule(MSG_O2_FAULT, live && s.running && (d.fuelSys & (8 | 16)), 5000, 6, "O2 LOOP FAULT", now);

    let trim = d.stftPct + d.ltftPct;
    t = __snprintf( (30), "FUEL TRIM %+d%%", ~~trim);
    if (fabsf(trim) > 20.0) s_trimHigh = true;            
    else if (fabsf(trim) < 17.0) s_trimHigh = false;
    rule(MSG_TRIM, live && warm && s.lambda == LAM_CLOSED && fabsf(trim) > vehicle.kFuelTrimWarnPct, 20000,
         s_trimHigh ? 6 : 5, t, now);

    t = __snprintf( (30), "IDLE MAP HIGH %dkPa", ~~d.mapKpa);
    rule(MSG_IDLE_MAP, live && warm && idle && d.mapKpa > vehicle.kIdleMapHighKpa, 10000, 5, t, now);

    t = __snprintf( (30), "THERMOSTAT? %dC AT CRUISE", ~~d.coolantC);
    rule(MSG_THERMO, live && s.runSeconds > 600.0 && d.speedKmh > 70.0 && d.coolantC < vehicle.kThermostatLowC, 60000, 5, t, now);

    t = __snprintf( (30), "INTAKE HOT %dC", ~~d.iatC);
    rule(MSG_IAT_HIGH, live && d.iatC > vehicle.kIatWarnC, 5000, 5, t, now);

    t = __snprintf( (30), "HIGH CRUISE LOAD  DRAG?");
    rule(MSG_DRAG, live && warm && fabsf(d.speedKmh - 80.0) < 5.0 && flat && steady && d.loadPct > vehicle.kCruiseLoadHigh, 20000, 4, t, now);

    let burnIdle = live && warm && idle && s.fuelLph > vehicle.kIdleBurnHighLph;
    let burnCruise = live && warm && d.speedKmh > 55.0 && d.speedKmh < 85.0 && flat && steady && s.kmplInst > 0.1 && s.kmplInst < 11.0;
    if (burnIdle) t = __snprintf( (30), "HIGH IDLE BURN %.1fL/H", s.fuelLph);
    else          t = __snprintf( (30), "HIGH FUEL BURN %.1fKM/L", s.kmplInst);
    rule(MSG_FUEL_BURN, burnIdle || burnCruise, 30000, 4, t, now);

    rule(MSG_FOG, d.humidityPct > 85.0, 10000, 4, "FOG RISK  DEMIST", now);

    t = __snprintf( (30), "WARMING UP %dC  TAKE IT EASY", ~~d.coolantC);
    rule(MSG_WARMUP, live && s.running && s.warmth < 1.0, 0, 3, t, now);

    
    if (d.recWrapping) t = __snprintf( (30), "REC FULL  LOOPING THIS RUN");
    else               t = __snprintf( (30), "REC STORAGE ALMOST FULL %d%%", ~~d.recFillPct);
    rule(MSG_REC_FULL, d.recording && (d.recWrapping || d.recFillPct >= 90), 0, 5, t, now);

    rule(MSG_NO_ECU, !live && !s_everLive && (now - s_bootMs) > 3000, 0, 2, "WAITING FOR ECU", now);

    
    s.topMsg = MSG_COUNT; s.topSev = SEV_NONE; s.topPrio = 0; s.activeCount = 0; s.critActive = false;
    for (let i = ~~(0); i < MSG_COUNT; i++) if (s.msgs[i].active && s.msgs[i].prio >= 9) s.critActive = true;
    let topSince = ~~(0);
    for (let i = ~~(0); i < MSG_COUNT; i++) {
        if (!s.msgs[i].active || s.msgs[i].acked) continue;
        s.activeCount++;
        if (s.topMsg == MSG_COUNT || s.msgs[i].prio > s.topPrio || (s.msgs[i].prio == s.topPrio && s.msgs[i].sinceMs > topSince)) {
            s.topPrio = s.msgs[i].prio; s.topSev = s.msgs[i].sev; s.topMsg = i; topSince = s.msgs[i].sinceMs;
        }
    }
}
function fin(v) { return isfinite(v) ? v : 0.0; }
function update(din, now) {
    let d = __clone(din);                               
    d.latG = fin(d.latG); d.longG = fin(d.longG); d.yawDps = fin(d.yawDps);
    d.cabinC = fin(d.cabinC); d.baroKpa = fin(d.baroKpa); d.humidityPct = fin(d.humidityPct);
    let dt = (now - s_lastMs) / 1000.0;
    if (dt > 0.5) dt = 0.5;
    s_lastMs = now;

    
    
    
    s.live = d.canOk;
    if (s.live) { s_lastLiveMs = now; s_everLive = true; }
    let run = s.live ? d.rpm > 400.0 : (s.running && (now - s_lastLiveMs) < 3000);
    if (run && !s.running && (!s_hadRun || (now - s_stopMs) > 5000)) s_startMs = now;
    if (run) s_hadRun = true;
    if (!run && s.running) s_stopMs = now;
    s.running    = run;
    s.runSeconds = run ? (now - s_startMs) / 1000.0 : 0.0;
    if (s.live && now - s_ectMs >= 2000) {                 
        s_ectMs = now;
        s_ectHist[s_ectHead] = d.coolantC;
        s_ectHead = (s_ectHead + 1) % 6;
        if (s_ectCount < 6) s_ectCount++;
    }
    s.warmth     = clamp01((d.coolantC - vehicle.kWarmStartC) / (vehicle.kWarmFullC - vehicle.kWarmStartC));
    s.shiftRpm   = vehicle.kColdShiftRpm + (vehicle.kShiftFlashRpm - vehicle.kColdShiftRpm) * s.warmth;

    if (s.live) {
        updateLambda(d);
        updateGear(d, now);
        updateFuel(d, dt);                                 
    } else {
        s.lambda = LAM_UNKNOWN;
        s.gear = 0; s.gearFit = 0.0; s_candGear = 0;      
    }
    updateDynamics(d, dt, now);
    updateMessages(d, now);
    updateFocus(d, now);
}
return { ackTop, begin, clamp01, ema, fin, resetTrip, rule, sevOf, smoothstep, state, update, updateDynamics, updateFocus, updateFuel, updateGear, updateLambda, updateMessages, __vars: { get s() { return s; }, set s(x) { s = x; }, get s_bootMs() { return s_bootMs; }, set s_bootMs(x) { s_bootMs = x; }, get s_candGear() { return s_candGear; }, set s_candGear(x) { s_candGear = x; }, get s_candSinceMs() { return s_candSinceMs; }, set s_candSinceMs(x) { s_candSinceMs = x; }, get s_condOffMs() { return s_condOffMs; }, set s_condOffMs(x) { s_condOffMs = x; }, get s_condOnMs() { return s_condOnMs; }, set s_condOnMs(x) { s_condOnMs = x; }, get s_ectCount() { return s_ectCount; }, set s_ectCount(x) { s_ectCount = x; }, get s_ectHead() { return s_ectHead; }, set s_ectHead(x) { s_ectHead = x; }, get s_ectHist() { return s_ectHist; }, set s_ectHist(x) { s_ectHist = x; }, get s_ectMs() { return s_ectMs; }, set s_ectMs(x) { s_ectMs = x; }, get s_everLive() { return s_everLive; }, set s_everLive(x) { s_everLive = x; }, get s_flipEma() { return s_flipEma; }, set s_flipEma(x) { s_flipEma = x; }, get s_focusLowMs() { return s_focusLowMs; }, set s_focusLowMs(x) { s_focusLowMs = x; }, get s_focusSinceMs() { return s_focusSinceMs; }, set s_focusSinceMs(x) { s_focusSinceMs = x; }, get s_gradeEma() { return s_gradeEma; }, set s_gradeEma(x) { s_gradeEma = x; }, get s_hadRun() { return s_hadRun; }, set s_hadRun(x) { s_hadRun = x; }, get s_lastLiveMs() { return s_lastLiveMs; }, set s_lastLiveMs(x) { s_lastLiveMs = x; }, get s_lastMs() { return s_lastMs; }, set s_lastMs(x) { s_lastMs = x; }, get s_latAbsEma() { return s_latAbsEma; }, set s_latAbsEma(x) { s_latAbsEma = x; }, get s_latSign() { return s_latSign; }, set s_latSign(x) { s_latSign = x; }, get s_launchMs() { return s_launchMs; }, set s_launchMs(x) { s_launchMs = x; }, get s_longEma() { return s_longEma; }, set s_longEma(x) { s_longEma = x; }, get s_prevSpeed() { return s_prevSpeed; }, set s_prevSpeed(x) { s_prevSpeed = x; }, get s_pushEma() { return s_pushEma; }, set s_pushEma(x) { s_pushEma = x; }, get s_startMs() { return s_startMs; }, set s_startMs(x) { s_startMs = x; }, get s_stopMs() { return s_stopMs; }, set s_stopMs(x) { s_stopMs = x; }, get s_trimHigh() { return s_trimHigh; }, set s_trimHigh(x) { s_trimHigh = x; } } };
})();
// ---- revled: transpiled from RevLed.cpp ----
const revled = (function () {

let started = false;
let kTest = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255]];
let kWarm = [255, 220, 143];
let kGreen = [0, 255, 40];
let kYellow = [255, 150, 0];
let kRed = [255, 0, 0];
let kBlue = [20, 110, 255];
let s_wsBuf = __arr(WS2812_COUNT * 3, 0);
function wsShow(frame) {
    for (let i = ~~(0); i < WS2812_COUNT; i++) { s_wsBuf[3 * i] = frame[i][1]; s_wsBuf[3 * i + 1] = frame[i][0]; s_wsBuf[3 * i + 2] = frame[i][2]; }
    ws2812Send(s_wsBuf, WS2812_COUNT * 3);
}
function wsSolid(n, r, g, b) {
    for (let i = ~~(0); i < WS2812_COUNT; i++) { let on = i < n; s_wsBuf[3 * i] = on ? g : 0; s_wsBuf[3 * i + 1] = on ? r : 0; s_wsBuf[3 * i + 2] = on ? b : 0; }
    ws2812Send(s_wsBuf, WS2812_COUNT * 3);
}
let s_waitSync = false;
let s_bootMs = ~~(0), s_lastMs = ~~(0), s_lastSpiritedMs = ~~(0), s_testUntil = ~~(0);
let s_calm = false;
let s_dark = false, s_noStartup = false;
let s_cap = LED_MAX_PERCEIVED;
let s_mode = ~~(LED_STARTUP);
let s_cur = __arrN([WS2812_COUNT, 3], 0);
let s_tgt = __arrN([WS2812_COUNT, 3], 0);
function clamp01(x) { return x < 0.0 ? 0.0 : (x > 1.0 ? 1.0 : x); }
function easeInOut(t) { t = clamp01(t); return t < 0.5 ? 4.0 * t * t * t : 1.0 - powf(-2.0 * t + 2.0, 3.0) / 2.0; }
function lstarToY(p) {
    let L = p * 100.0;
    return L > 8.0 ? powf((L + 16.0) / 116.0, 3.0) : L / 903.3;
}
function put(i, col, p) {
    let y = lstarToY(clamp01(p) * s_cap);
    s_tgt[i][0] = y * col[0];
    s_tgt[i][1] = y * col[1];
    s_tgt[i][2] = y * col[2];
}
function clearTgt() {
    for (let i = ~~(0); i < WS2812_COUNT; i++) { s_tgt[i][0] = 0; s_tgt[i][1] = 0; s_tgt[i][2] = 0; }
}
function begin(nowMs) {
    ws2812Init();               
    wsSolid(0, 0, 0, 0);
    s_bootMs = nowMs; s_lastMs = nowMs; s_lastSpiritedMs = nowMs;
    s_calm = false; s_mode = LED_STARTUP;
    s_waitSync = true;                         
    s_dark = !settings.value(S_AUTOON);       
    s_noStartup = s_dark || (settings.value(S_BOOTANIM) != BOOT_DUTTA && settings.value(S_BOOTANIM) != BOOT_SYNC);  
    if (s_dark) s_mode = LED_DARK;
    for (let i = ~~(0); i < WS2812_COUNT; i++) for (let c = ~~(0); c < 3; c++) { s_cur[i][c] = 0; s_tgt[i][c] = 0; }
}
function test(nowMs) { s_testUntil = nowMs + 8000; }
function mark(n) {
    /*static hoisted*/
    if (!started) { ws2812Init(); started = true; }
    wsSolid(n, 30, 0, 30);
}
function mode() { return s_mode; }
let s_holdMs = ~~(theme.kSplashHoldMs);
function syncStartup(splashMs, holdMs) { s_bootMs = splashMs; s_waitSync = false; s_holdMs = holdMs; }
function replayStartup(nowMs, sweep) {   
    s_bootMs = nowMs; s_waitSync = sweep; s_noStartup = !sweep; s_calm = false;
}
function setDark(d) { s_dark = d; }
function dark() { return s_dark; }
function calm() { return s_calm; }
let kStage = [ [0, 255, 40], [0, 255, 40], [0, 255, 40],
                                      [255, 150, 0], [255, 150, 0], [255, 60, 0], [255, 25, 0] ];
let kLateBlue = [0, 0, 255];
const SH_NONE = 0;
const SH_RED = 1;
const SH_LATE = 2;

let s_barN = ~~(0);
function barCount(r, from, step) { return r < from ? 0 : ~~((r - from) / step) + 1; }
function bar(rpm, shiftRpm, shift, now, hyst) {
    let n = ~~(WS2812_COUNT);
    if (shift != SH_NONE) {                                  
        if (hyst) s_cap = 1.0;                              
        s_barN = n;
        let periodMs = ~~(~~(1000.0 / vehicle.kShiftFlashHz + 0.5));
        let second = (now % periodMs) >= ~~(periodMs / 2);
        for (let i = ~~(0); i < n; i++) put(i, shift == SH_LATE && second ? kLateBlue : kRed, 1.0);
        return true;
    }
    let from = vehicle.kLedBarFromRpm * shiftRpm / +vehicle.kShiftFlashRpm;   
    let step = (shiftRpm - from) / (n - 1);
    if (step < 50.0) step = 50.0;
    let up = ~~(barCount(rpm, from, step)), dn = ~~(barCount(rpm + vehicle.kLedBarHystRpm, from, step));
    if (!hyst) s_barN = up;
    else if (up > s_barN) s_barN = up;
    else if (dn < s_barN) s_barN = dn;
    if (s_barN > n - 1) s_barN = n - 1;                      
    for (let i = ~~(0); i < n - 1; i++) put(i, kStage[i], i < s_barN ? (i < 3 ? 0.75 : 1.0) : 0.0);
    put(n - 1, kRed, 0.0);
    return false;
}
let kRateN = ~~(4);
let s_rRpm = __arr(kRateN, 0);
let s_rMs = __arr(kRateN, 0);
let s_rHead = ~~(0), s_rCount = ~~(0);
let s_rLast = -1.0;
function rpmRate(rpm, now) {
    if (rpm != s_rLast) {                                    
        s_rLast = rpm;
        s_rRpm[s_rHead] = rpm; s_rMs[s_rHead] = now;
        s_rHead = (s_rHead + 1) % kRateN;
        if (s_rCount < kRateN) s_rCount++;
    }
    if (s_rCount < 3) return 0.0;
    let newest = ~~((s_rHead - 1 + kRateN) % kRateN);
    if (now - s_rMs[newest] > 150) return 0.0;              
    let mt = 0.0, mr = 0.0;
    for (let k = ~~(0); k < s_rCount; k++) { mt += +~~(s_rMs[k] - s_rMs[newest]); mr += s_rRpm[k]; }
    mt /= s_rCount; mr /= s_rCount;
    let num = 0.0, den = 0.0;
    for (let k = ~~(0); k < s_rCount; k++) {
        let dt = +~~(s_rMs[k] - s_rMs[newest]) - mt;
        num += dt * (s_rRpm[k] - mr); den += dt * dt;
    }
    if (den < 1.0) return 0.0;
    let r = num / den * 1000.0;                           
    if (!(r >= 300.0)) return 0.0;                         
    return r > 5000.0 ? 5000.0 : r;
}
let s_shift = ~~(SH_NONE);
let s_redMs = ~~(0);
let s_redPeak = 0.0;
function shiftState(rpm, pred, S, now) {
    let want = pred >= S;
    if (want && s_shift == SH_NONE) { s_shift = SH_RED; s_redMs = now; s_redPeak = rpm; }
    if (s_shift != SH_NONE) {
        if (rpm > s_redPeak) s_redPeak = rpm;
        let shifted = rpm < s_redPeak - vehicle.kShiftDropRpm;
        let fell = !want && pred < S - vehicle.kLedBarHystRpm && now - s_redMs >= ~~vehicle.kShiftHoldMs;
        if (shifted || fell) s_shift = SH_NONE;
        else if (rpm >= S + vehicle.kShiftLateRpm || now - s_redMs > ~~vehicle.kShiftLateMs) s_shift = SH_LATE;
    }
    return s_shift;
}
let kCalmWhite = [255, 178, 92];
let kSplitOrange = [255, 100, 10];
function startup(now) {
    if (s_noStartup) return false;
    if (s_waitSync) {                                        
        if (now - s_bootMs < ~~(theme.kSyncFadeAtMs + theme.kSyncFadeMs + 5000)) return true;
        s_waitSync = false; s_bootMs = now;
    }
    let t = ~~(~~(now - s_bootMs));
    let tLand = ~~(theme.kSplashAsmMs), tZoom = ~~(tLand + s_holdMs), total = ~~(tZoom + theme.kSplashZoomMs);
    let kRevStart = ~~(225), kRedHold = ~~(375), kRevDown = ~~(675), kWhiteIn = ~~(600);   
    if (t >= total) return false;
    
    
    let ramp = clamp01((t - 150) / 3750.0);
    s_cap *= ramp;
    if (t < kRevStart) return true;                          
    let tTop = ~~(tLand - ~~(kRedHold / 2)), tDown = ~~(tTop + kRedHold), tWhite = ~~(tDown + kRevDown);
    if (t < tWhite) {                                        
        let e = t < tTop ? +(t - kRevStart) / (tTop - kRevStart) : (t < tDown ? 1.0 : 1.0 - +(t - tDown) / kRevDown);
        e = e * e * (3.0 - 2.0 * e);
        let rpm = vehicle.kLedBarFromRpm + e * (vehicle.kShiftFlashRpm + 200 - vehicle.kLedBarFromRpm);
        let red = rpm >= vehicle.kShiftFlashRpm;
        if (red) s_cap = ramp;                              
        bar(rpm, +vehicle.kShiftFlashRpm, red ? SH_RED : SH_NONE, now, false);
        return true;
    }
    if (t < tZoom) {                                         
        let p = easeInOut(+(t - tWhite) / kWhiteIn);
        for (let i = ~~(0); i < WS2812_COUNT; i++) put(i, kCalmWhite, 0.8 * p);
        return true;
    }
    let z = clamp01(+(t - tZoom) / theme.kSplashZoomMs);
    let gap = z * z * (WS2812_COUNT * 0.5 + 0.5);      
    for (let i = ~~(0); i < WS2812_COUNT; i++) {
        let d = fabsf(i - (WS2812_COUNT - 1) * 0.5);
        if (d < gap) { put(i, kCalmWhite, 0.0); continue; }
        let edge = d < gap + 1.0;                          
        put(i, edge ? kSplitOrange : kCalmWhite, 0.8 * (1.0 - z * z));
    }
    return true;
}
function coldness(d) {
    return 1.0 - clamp01((d.coolantC - vehicle.kColdBlueFullC) / (vehicle.kColdBlueOffC - vehicle.kColdBlueFullC));
}
function normalBar(d, ins, now) {
    let pred = d.rpm + rpmRate(d.rpm, now) * (vehicle.kShiftLeadMs / 1000.0);
    let lit8 = bar(pred, ins.shiftRpm, shiftState(d.rpm, pred, ins.shiftRpm, now), now, true);
    
    let blue = coldness(d);
    if (ins.running && blue > 0.0 && !lit8) put(WS2812_COUNT - 1, kBlue, 0.6 * blue);
}
function compute(d, ins, now, out) {
    let dt = (now - s_lastMs) / 1000.0;
    s_lastMs = now;
    clearTgt();
    let snap = false;   
    let lv = ~~(settings.value(S_LEDB));
    s_cap = lv <= LEDB_LOW ? 0.30 : (lv == LEDB_MID ? 0.45 : LED_MAX_PERCEIVED);

    
    if (d.rpm > vehicle.kCalmSpiritedRpm && !s_calm) s_lastSpiritedMs = now;
    if (!s_calm && (now - s_lastSpiritedMs) / 1000.0 > vehicle.kCalmAfterS) s_calm = true;
    if (s_calm && (d.rpm >= vehicle.kCalmWakeRpm || d.throttlePct >= vehicle.kCalmWakeThrottle)) {
        s_calm = false; s_lastSpiritedMs = now;
    }

    if (s_dark) {                             
        s_mode = LED_DARK;
        s_noStartup = true;                   
    } else if (~~(s_testUntil - now) > 0) {   
        /*static hoisted*/
        let phase = ~~(~~((8000 - (s_testUntil - now)) / 2000));
        if (phase > 3) phase = 3;
        for (let i = ~~(0); i < WS2812_COUNT; i++) put(i, kTest[phase], 0.8);
        s_mode = LED_STARTUP;   
    } else if (startup(now)) {
        s_mode = LED_STARTUP;
    } else if (ins.critActive) {   
        s_mode = LED_ALERT;
        let p = 0.25 + 0.75 * (0.5 + 0.5 * sinf(now * 0.001 * 2.0 * PI * 1.5));
        for (let i = ~~(0); i < WS2812_COUNT; i++) put(i, kRed, p);
    } else if (!ins.running || !ins.live) {   
        s_mode = LED_OFF;
    } else if (s_calm) {
        s_mode = LED_CALM;   
        let blue = coldness(d);
        if (blue > 0.0) put(WS2812_COUNT - 1, kBlue, 0.6 * blue);
    } else {
        s_mode = LED_NORMAL;
        normalBar(d, ins, now);
    }

    
    
    snap;
    let k = clamp01(dt / 0.4);
    for (let i = ~~(0); i < WS2812_COUNT; i++) {
        for (let c = ~~(0); c < 3; c++) {
            if (s_mode != LED_CALM) s_cur[i][c] = s_tgt[i][c];
            else s_cur[i][c] += (s_tgt[i][c] - s_cur[i][c]) * k;
            let v = s_cur[i][c] + 0.5;
            out[i][c] = v > 255.0 ? 255 : ~~v;
        }
    }
}
function show(frame) {
    wsShow(frame);
}
return { SH_LATE, SH_NONE, SH_RED, bar, barCount, begin, calm, clamp01, clearTgt, coldness, compute, dark, easeInOut, lstarToY, mark, mode, normalBar, put, replayStartup, rpmRate, setDark, shiftState, show, startup, syncStartup, test, wsShow, wsSolid, __vars: { get kBlue() { return kBlue; }, set kBlue(x) { kBlue = x; }, get kCalmWhite() { return kCalmWhite; }, set kCalmWhite(x) { kCalmWhite = x; }, get kGreen() { return kGreen; }, set kGreen(x) { kGreen = x; }, get kLateBlue() { return kLateBlue; }, set kLateBlue(x) { kLateBlue = x; }, get kRateN() { return kRateN; }, set kRateN(x) { kRateN = x; }, get kRed() { return kRed; }, set kRed(x) { kRed = x; }, get kSplitOrange() { return kSplitOrange; }, set kSplitOrange(x) { kSplitOrange = x; }, get kStage() { return kStage; }, set kStage(x) { kStage = x; }, get kTest() { return kTest; }, set kTest(x) { kTest = x; }, get kWarm() { return kWarm; }, set kWarm(x) { kWarm = x; }, get kYellow() { return kYellow; }, set kYellow(x) { kYellow = x; }, get s_barN() { return s_barN; }, set s_barN(x) { s_barN = x; }, get s_bootMs() { return s_bootMs; }, set s_bootMs(x) { s_bootMs = x; }, get s_calm() { return s_calm; }, set s_calm(x) { s_calm = x; }, get s_cap() { return s_cap; }, set s_cap(x) { s_cap = x; }, get s_cur() { return s_cur; }, set s_cur(x) { s_cur = x; }, get s_dark() { return s_dark; }, set s_dark(x) { s_dark = x; }, get s_holdMs() { return s_holdMs; }, set s_holdMs(x) { s_holdMs = x; }, get s_lastMs() { return s_lastMs; }, set s_lastMs(x) { s_lastMs = x; }, get s_lastSpiritedMs() { return s_lastSpiritedMs; }, set s_lastSpiritedMs(x) { s_lastSpiritedMs = x; }, get s_mode() { return s_mode; }, set s_mode(x) { s_mode = x; }, get s_noStartup() { return s_noStartup; }, set s_noStartup(x) { s_noStartup = x; }, get s_rCount() { return s_rCount; }, set s_rCount(x) { s_rCount = x; }, get s_rHead() { return s_rHead; }, set s_rHead(x) { s_rHead = x; }, get s_rLast() { return s_rLast; }, set s_rLast(x) { s_rLast = x; }, get s_rMs() { return s_rMs; }, set s_rMs(x) { s_rMs = x; }, get s_rRpm() { return s_rRpm; }, set s_rRpm(x) { s_rRpm = x; }, get s_redMs() { return s_redMs; }, set s_redMs(x) { s_redMs = x; }, get s_redPeak() { return s_redPeak; }, set s_redPeak(x) { s_redPeak = x; }, get s_shift() { return s_shift; }, set s_shift(x) { s_shift = x; }, get s_testUntil() { return s_testUntil; }, set s_testUntil(x) { s_testUntil = x; }, get s_tgt() { return s_tgt; }, set s_tgt(x) { s_tgt = x; }, get s_waitSync() { return s_waitSync; }, set s_waitSync(x) { s_waitSync = x; }, get s_wsBuf() { return s_wsBuf; }, set s_wsBuf(x) { s_wsBuf = x; }, get started() { return started; }, set started(x) { started = x; } } };
})();
// ---- inputs: transpiled from Inputs.cpp ----
const inputs = (function () {

let s_aDown = false, s_bDown = false;
let s_aEdgeMs = ~~(0), s_bEdgeMs = ~~(0);
let s_aDownMs = ~~(0), s_bDownMs = ~~(0);
let s_aLongFired = false, s_bLongFired = false;
let s_bothFired = false, s_bothArmed = false;
function begin() {
    pinMode(PIN_BTN_LEFT, INPUT_PULLUP);
    pinMode(PIN_BTN_RIGHT, INPUT_PULLUP);
    delayMicroseconds(50);
    
    s_aDown = digitalRead(PIN_BTN_LEFT) == LOW;
    s_bDown = digitalRead(PIN_BTN_RIGHT) == LOW;
    s_aLongFired = s_aDown;
    s_bLongFired = s_bDown;
}
function anyDown() { return s_aDown || s_bDown; }
function heldMs(btn, now) {
    if (s_bothArmed || (s_aDown && s_bDown)) return 0;
    let d = ~~(0);
    if (btn == 0 && s_aDown && !s_aLongFired) d = ~~(now - s_aDownMs);
    if (btn == 1 && s_bDown && !s_bLongFired) d = ~~(now - s_bDownMs);
    return d > 0 ? ~~d : 0;                
}
function pollRaw(aRaw, bRaw, now) {
    let ev = EV_NONE;

    
    
    
    let aPrev = s_aDown, bPrev = s_bDown;
    if (aRaw != s_aDown && now - s_aEdgeMs >= BTN_DEBOUNCE_MS) { s_aDown = aRaw; s_aEdgeMs = now; }
    if (bRaw != s_bDown && now - s_bEdgeMs >= BTN_DEBOUNCE_MS) { s_bDown = bRaw; s_bEdgeMs = now; }

    if (s_aDown && !aPrev) { s_aDownMs = now; s_aLongFired = false; }
    if (s_bDown && !bPrev) { s_bDownMs = now; s_bLongFired = false; }

    
    if (s_aDown && s_bDown) {
        s_bothArmed = true;
        let since = ~~(now - (s_aDownMs > s_bDownMs ? s_aDownMs : s_bDownMs));
        if (!s_bothFired && since >= BTN_BOTH_MS) { s_bothFired = true; ev = EV_BOTH; }
    }

    if (!s_bothArmed) {
        if (s_aDown && !s_bDown && !s_aLongFired && now - s_aDownMs >= BTN_LONG_MS) { s_aLongFired = true; ev = EV_A_LONG; }
        if (s_bDown && !s_aDown && !s_bLongFired && now - s_bDownMs >= BTN_LONG_MS) { s_bLongFired = true; ev = EV_B_LONG; }
        if (!s_aDown && aPrev && !s_aLongFired) ev = EV_A_SHORT;
        if (!s_bDown && bPrev && !s_bLongFired) ev = EV_B_SHORT;
    }

    if (!s_aDown && !s_bDown) { s_bothArmed = false; s_bothFired = false; }
    return ev;
}
return { anyDown, begin, heldMs, pollRaw, __vars: { get s_aDown() { return s_aDown; }, set s_aDown(x) { s_aDown = x; }, get s_aDownMs() { return s_aDownMs; }, set s_aDownMs(x) { s_aDownMs = x; }, get s_aEdgeMs() { return s_aEdgeMs; }, set s_aEdgeMs(x) { s_aEdgeMs = x; }, get s_aLongFired() { return s_aLongFired; }, set s_aLongFired(x) { s_aLongFired = x; }, get s_bDown() { return s_bDown; }, set s_bDown(x) { s_bDown = x; }, get s_bDownMs() { return s_bDownMs; }, set s_bDownMs(x) { s_bDownMs = x; }, get s_bEdgeMs() { return s_bEdgeMs; }, set s_bEdgeMs(x) { s_bEdgeMs = x; }, get s_bLongFired() { return s_bLongFired; }, set s_bLongFired(x) { s_bLongFired = x; }, get s_bothArmed() { return s_bothArmed; }, set s_bothArmed(x) { s_bothArmed = x; }, get s_bothFired() { return s_bothFired; }, set s_bothFired(x) { s_bothFired = x; } } };
})();
// ---- shell: transpiled from Shell.cpp ----
const shell = (function () {

const DOT = "·";
let sys = [ ROW_ABOUT, ROW_QR, ROW_STORAGE, ROW_BOOT, ROW_BOOTTEST, ROW_AUTOON, ROW_RESET ];
let s_now = ~~(0);
let s_open = false;
let s_sec = ~~(SEC_TOP);
let s_sel = ~~(0);
let s_topSel = ~~(0);
let s_armed = false;
let s_armMs = ~~(0), s_inMs = ~~(0);
let s_about = ~~(0);
let s_qr = false;
let s_view = ~~(VIEW_NONE);
let s_viewSel = ~~(0), s_viewChart = ~~(0);
let s_viewPick = ~~(0);
let s_viewArmed = false;
let s_storage = false;
let s_recSel = ~~(0);
let s_el = false;
let s_elStep = ~~(EL_BASE_WAIT);
let s_elT0 = ~~(0);
let s_elSum = __arr(EV_COUNT, 0);
let s_elN = __arr(EV_COUNT, 0);
let s_elBase = __arr(EV_COUNT, 0), s_elWith = __arr(EV_COUNT, 0);
let s_elErr = "";
let s_peek = false;
let s_peekMs = ~~(0);
let s_crit = false;
let s_aoInit = false;
let s_aoWas = ~~(1);
let s_imuRest = false;
let s_parked = false;
let s_wasStill = false;
let s_stillMs = ~~(0);
let s_toastBuf = "";
function rowCount(sec) {
    switch (sec) {
        case SEC_TOP:   return 7;
        case SEC_ALT:   return 3;
        case SEC_REC:   return 4;
        case SEC_DISP:  return 4;
        case SEC_CAR:   return 5;
        case SEC_SYS:   return 7;
        default:        return 0;
    }
}
function rowAt(sec, i) {
    switch (sec) {
        case SEC_TOP:   return ~~(ROW_DISP + i);    
        case SEC_ALT:   return ~~(ROW_HOME + i);
        case SEC_REC:   return ~~(ROW_RUNS + i);    
        case SEC_DISP:  return ~~(ROW_BRIGHT + i);
        case SEC_CAR:   return ~~(ROW_LEVEL + i);
        case SEC_SYS: {                                  
            /*static hoisted*/
            return i >= 0 && i < 7 ? sys[i] : ROW_ABOUT; }
        default: return ROW_ALT;
    }
}
function sectionOf(r) {
    switch (r) {
        case ROW_ALT: return SEC_ALT;   case ROW_REC: return SEC_REC;   case ROW_DISP: return SEC_DISP;
        case ROW_CAR: return SEC_CAR;   case ROW_SYS: return SEC_SYS;   default: return SEC_TOP;
    }
}
function rowKind(r) {
    switch (r) {
        case ROW_ALT: case ROW_REC: case ROW_DISP: case ROW_CAR: case ROW_SYS: return RK_SECTION;
        case ROW_TRIM: case ROW_BRIGHT: case ROW_LEDB: case ROW_GCUT: return RK_STEP;
        case ROW_HINTS: case ROW_THEME: case ROW_AUTOON: case ROW_AUTOREC: case ROW_BOOT: return RK_CHOICE;
        case ROW_STORAGE: case ROW_LAP: case ROW_ABOUT: case ROW_QR: return RK_INFO;
        default: return RK_ACTION;          
    }
}
function rowParkedOnly(r) { r; return false; }
function rowConfirm(r) { return r == ROW_STD || r == ROW_RESET || r == ROW_CLRDTC; }
function rowLocked(r) { return rowParkedOnly(r) && !s_parked; }
function rowTitle(r) {
    switch (r) {
        case ROW_RUNS: return "VIEW RECORDINGS"; case ROW_EXIT: return "EXIT SETTINGS";
        case ROW_ALT: return "ALTITUDE";        case ROW_REC: return "RECORDING";   case ROW_DISP: return "DISPLAY";
        case ROW_CAR: return "CAR";             case ROW_SYS: return "SYSTEM";      case ROW_REMAP: return "REMAP";
        case ROW_HOME: return "I'M HOME";       case ROW_TRIM: return "TRIM";       case ROW_STD: return "RESET TO STANDARD";
        case ROW_STORAGE: return "STORAGE";     case ROW_LAP: return "LAP MARK";    case ROW_AUTOREC: return "AUTO RECORD";
        case ROW_BRIGHT: return "BRIGHTNESS";   case ROW_LEDB: return "LED BRIGHTNESS"; case ROW_HINTS: return "BUTTON HINTS";
        case ROW_THEME: return "THEME";
        case ROW_LEVEL: return "RE-LEARN LEVEL"; case ROW_GCUT: return "G CUTOFF"; case ROW_TRIP: return "RESET TRIP";
        case ROW_ELOAD: return "ELECTRICAL LOAD";
        case ROW_CLRDTC: return "CLEAR FAULT CODES";
        case ROW_ABOUT: return "ABOUT";         case ROW_QR: return "SOURCE QR";         case ROW_AUTOON: return "AUTO START GAUGE"; case ROW_RESET: return "RESET SETTINGS";
        case ROW_BOOT:  return "BOOT SCREEN";   case ROW_BOOTTEST: return "TEST BOOT SCREEN";
        default: return "";
    }
}
function rowHint(r) {
    switch (r) {
        case ROW_RUNS:    return "B OPENS THE RUN LIST " + DOT + " CHARTS PER RUN";
        case ROW_EXIT:    return "BACK TO THE GAUGE";
        case ROW_ALT:     return "HOME REFERENCE " + DOT + " TRIM " + DOT + " STANDARD";
        case ROW_REC:     return "RUNS " + DOT + " AUTO RECORD " + DOT + " STORAGE " + DOT + " LAP";
        case ROW_AUTOREC: return "ALWAYS KEEPS THE LAST 20 MIN " + DOT + " SAVE ON RECORD";
        case ROW_DISP:    return "SCREEN, LEDS, HINTS, THEME";
        case ROW_CAR:     return "LEVEL " + DOT + " G CUTOFF " + DOT + " ELEC LOAD " + DOT + " TRIP " + DOT + " CODES";
        case ROW_SYS:     return "ABOUT " + DOT + " QR " + DOT + " STORAGE " + DOT + " AUTO START " + DOT + " RESET";
        case ROW_REMAP:   return "LIVE ECU MAPS " + DOT + " COMING WITH THE L SWAP";
        case ROW_HOME:    return "SETS ALTITUDE TO HOME HERE " + DOT + " PARK AT HOME";
        case ROW_TRIM:    return "NUDGE THE ALTITUDE BY 10 M";
        case ROW_STD:     return "BACK TO 1013.25 HPA " + DOT + " TAP, THEN HOLD B";
        case ROW_STORAGE: return "EXPORT OVER USB " + DOT + " TOOLS/BRIO_EXPORT.PY";
        case ROW_LAP:     return "A+B HOLD RECORDS " + DOT + " B TAP MARKS A LAP";
        case ROW_BRIGHT:  return "B BRIGHTER " + DOT + " HOLD B DIMMER";
        case ROW_LEDB:    return "SHIFT-LIGHT BAR LEVEL";
        case ROW_HINTS:   return "THE BUTTON CHIP, TOP RIGHT";
        case ROW_THEME:   return "COLOURS " + DOT + " B NEXT";
        case ROW_LEVEL:   return "FLAT GROUND, STILL " + DOT + " LEVELS IN 2 S";
        case ROW_GCUT:    return "G BELOW THIS READS 0.00 " + DOT + " B UP " + DOT + " HOLD B DOWN";
        case ROW_ELOAD:   return "WHAT A LOAD COSTS AT IDLE " + DOT + " ENGINE ON, PARKED";
        case ROW_TRIP:    return "RESETS THE TRIP ECONOMY";
        case ROW_CLRDTC:  return "ERASES ECU CODES + CEL " + DOT + " TAP, THEN HOLD B";
        case ROW_ABOUT:   return "B FOR MORE";
        case ROW_QR:      return "B SHOWS A QR TO THE GITHUB REPO";
        case ROW_AUTOON:  return "OFF = DARK UNTIL A BUTTON " + DOT + " LOGGING RUNS ON";
        case ROW_BOOT:    return "DUTTA " + DOT + " WELCOME TO HONDA " + DOT + " NONE";
        case ROW_BOOTTEST: return "B PLAYS IT, BACK HERE 1 S AFTER";
        case ROW_RESET:   return "KEEPS IMU CAL + RUNS " + DOT + " TAP, THEN HOLD B";
        default:          return "";
    }
}
function sectionTitle(sec) {
    switch (sec) {
        case SEC_ALT:   return "SETTINGS " + DOT + " ALTITUDE";
        case SEC_REC:   return "SETTINGS " + DOT + " RECORDING";
        case SEC_DISP:  return "SETTINGS " + DOT + " DISPLAY";
        case SEC_CAR:   return "SETTINGS " + DOT + " CAR";
        case SEC_SYS:   return "SETTINGS " + DOT + " SYSTEM";
        default:        return "SETTINGS";
    }
}
function settingsOpen() { return s_open; }
function recSel() { return s_recSel; }
function section() { return s_sec; }
function selected() { return s_sel; }
function selectedRow() { return rowAt(s_sec, s_sel); }
function armed() { return s_armed; }
function armedMs() { return s_armMs; }
function aboutPage() { return s_about; }
function qrOpen() { return s_qr; }
function parked() { return s_parked; }
function viewMode() { return s_view; }
function viewSel() { return s_viewSel; }
function viewRun() { return s_viewSel < ui.runListCount() ? ui.runListRun(s_viewSel) : 0; }
function viewChart() { return s_viewChart; }
function viewPickedCount() { let n = ~~(0); for (let i = ~~(0); i < 32; i++) if (s_viewPick & (1 << i)) n++; return n; }
function viewItems() { let n = ~~(ui.runListCount()); return n ? n + (viewPickedCount() ? 1 : 0) + 1 : 0; }
function viewItemKind(i) {
    let n = ~~(ui.runListCount());
    if (i < n) return VI_RUN;
    return (i == n && viewPickedCount()) ? VI_DEL_PICKED : VI_DEL_ALL;
}
function viewPicked(i) { return i >= 0 && i < 32 && (s_viewPick & (1 << i)); }
function viewArmed() { return s_viewArmed; }
function storageOpen() { return s_storage; }
function viewAfterDelete() { s_viewPick = 0; s_viewSel = 0; s_viewArmed = false; s_view = VIEW_LIST; }
function eloadOpen() { return s_el; }
function eloadStep() { return s_elStep; }
function eloadBase(v) { return v >= 0 && v < EV_COUNT ? s_elBase[v] : -1.0; }
function eloadWith(v) { return v >= 0 && v < EV_COUNT ? s_elWith[v] : -1.0; }
function eloadErr() { return s_elErr; }
function eloadProgress() {
    if (!s_el || (s_elStep != EL_BASE_MEAS && s_elStep != EL_LOAD_MEAS)) return 0.0;
    let p = (s_now - s_elT0) / +kEloadMs;
    return p < 0.0 ? 0.0 : (p > 1.0 ? 1.0 : p);
}
function setImuRest(rest) { s_imuRest = rest; }
function lit() {
    if (settings.value(S_AUTOON) || s_open || s_crit) return true;
    return s_peek && (s_now - s_peekMs) < ~~kPeekMs;
}
function peekLeftMs() {
    if (settings.value(S_AUTOON) || s_open || s_crit || !s_peek) return 0x7FFFFFFF;
    let el = ~~(s_now - s_peekMs);
    return el >= ~~kPeekMs ? 0 : ~~kPeekMs - el;
}
function openSettings(now) {
    s_open = true;
    s_sec = SEC_TOP;                
    s_view = VIEW_NONE;
    s_sel = 0; s_topSel = 0;
    s_armed = false;
    s_about = 0;
    s_inMs = now;
}
let kIdleMs = ~~(8000);
let s_bootTest = false;
function returnFromBootTest(now) {
    if (!s_bootTest) return;
    s_bootTest = false;
    openSettings(now);
    s_sec = SEC_SYS; s_topSel = ROW_SYS - ROW_DISP;
    for (let i = ~~(0); i < rowCount(SEC_SYS); i++) if (rowAt(SEC_SYS, i) == ROW_BOOTTEST) s_sel = i;
}
function closeSettings(now) {
    s_storage = false; s_viewArmed = false;
    s_qr = false;
    if (!s_open) return;
    s_open = false;
    s_armed = false;
    s_view = VIEW_NONE;
    s_el = false;
    s_peekMs = now;                 
    settings.flushSoon();
}
function elStart(step, now) {
    s_elStep = step; s_elT0 = now; s_elErr = "";
    for (let i = ~~(0); i < EV_COUNT; i++) { s_elSum[i] = 0.0; s_elN[i] = 0; }
}
function eloadTick(d, ins, now) {
    if (s_elStep != EL_BASE_MEAS && s_elStep != EL_LOAD_MEAS) return;
    let base = s_elStep == EL_BASE_MEAS;
    let err = !ins.live ? "NO ECU DATA" : (!ins.running ? "ENGINE NOT RUNNING" : (d.speedKmh > 2.0 ? "CAR MOVED" : ""));
    if (err[0]) { s_elStep = base ? EL_BASE_WAIT : EL_LOAD_WAIT; s_elErr = err; return; }
    let v = [ d.batteryV, d.rpm, d.loadPct, d.mapKpa, ins.fuelLph ];
    for (let i = ~~(0); i < EV_COUNT; i++) {
        if (i == EV_VOLT && v[i] < 5.0) continue;           
        s_elSum[i] += v[i]; s_elN[i]++;
    }
    if (now - s_elT0 < ~~kEloadMs) return;
    let out = base ? s_elBase : s_elWith;
    for (let i = ~~(0); i < EV_COUNT; i++) out[i] = s_elN[i] > 0 ? s_elSum[i] / s_elN[i] : -1.0;
    s_elStep = base ? EL_LOAD_WAIT : EL_RESULT;
    ui.toast(base ? "BASELINE SAVED" : "LOAD MEASURED", now);
}
let s_cookedOpen = false, s_cookedReArmed = true;
let s_cookedRating = ~~(1);
let s_cookedSavedMs = ~~(0);
let s_cookedSaved = false;
function askHowCookedAreYou1to5() { s_cookedOpen = true; s_cookedRating = 1; s_cookedReArmed = false; }
function saveHowCookedRating(now) {
    settings.setValue(S_COOKED, s_cookedRating, now);
    s_cookedOpen = false; s_cookedSaved = true; s_cookedSavedMs = now;
}
function cookedDialogOpen() { return s_cookedOpen; }
function cookedRating() { return s_cookedRating; }
function cookedRatingJustSaved() { return s_cookedSaved && s_now - s_cookedSavedMs < ~~kCookedSavedMs; }
function cookedSavedMs() { return s_cookedSavedMs; }
function tick(d, ins, now) {
    s_now = now;
    
    let still = ins.live ? d.speedKmh <= kParkKmh : s_imuRest;
    if (still && !s_wasStill) s_stillMs = now;
    s_wasStill = still;
    s_parked = still && (now - s_stillMs) >= ~~kParkHoldMs;
    
    let ao = ~~(settings.value(S_AUTOON));
    if (s_aoInit && s_aoWas && !ao) { s_peek = true; s_peekMs = now; }
    s_aoWas = ao; s_aoInit = true;
    
    if (s_crit && !ins.critActive) { s_peek = true; s_peekMs = now; }
    s_crit = ins.critActive;
    if (s_open) {
        s_peekMs = now;                                       
        if (ins.topMsg < MSG_COUNT && ins.topPrio >= 9) { closeSettings(now); ui.toast("ALERT", now); }   
        if (s_armed && now - s_armMs > ~~kArmMs) s_armed = false;
        if (s_viewArmed && now - s_armMs > ~~kArmMs) s_viewArmed = false;
        if (s_el) eloadTick(d, ins, now);
    }
    if (s_peek && (now - s_peekMs) >= ~~kPeekMs) s_peek = false;
    
    
    
    if (!s_parked && now - s_inMs >= ~~kIdleMs && !ui.busy() && !s_cookedOpen) {
        if (s_open) { if (!s_el && s_view == VIEW_NONE && !s_armed && !s_viewArmed) closeSettings(now); }
        else if (ui.preset() != PRESET_DYNAMIC) { s_recSel = 0; ui.home(now); }
        s_inMs = now;
    }

    let peakG = sqrtf(d.latG * d.latG + d.longG * d.longG);
    if (peakG > kCookedG && s_cookedReArmed && !s_open) askHowCookedAreYou1to5();
    if (peakG < 1.0) s_cookedReArmed = true;                
}
function resolveViewer(ev) {
    
    if (s_view == VIEW_LIST) {
        let run = viewItemKind(s_viewSel) == VI_RUN;
        switch (ev) {
            case EV_A_SHORT: return viewItems() > 1 ? ACT_V_NEXT : ACT_NONE;
            case EV_B_SHORT:
                if (!viewItems()) return ACT_NONE;
                if (s_viewArmed) return ACT_V_DISARM;
                return run ? ACT_V_OPEN : ACT_V_ARM;
            case EV_B_LONG:
                if (!viewItems()) return ACT_NONE;
                if (run) return ACT_V_SELECT;
                return s_viewArmed ? ACT_V_DELETE : ACT_V_ARM;
            case EV_A_LONG:  return ACT_V_BACK;
            case EV_BOTH:    return ACT_S_CLOSE;
            default:         return ACT_NONE;
        }
    }
    
    switch (ev) {
        case EV_A_SHORT: return s_viewArmed ? ACT_V_DISARM : ACT_V_PREV;
        case EV_B_SHORT: return s_viewArmed ? ACT_V_DISARM : ACT_V_CHART;
        case EV_B_LONG:  return s_viewArmed ? ACT_V_DELETE : ACT_V_ARM;
        case EV_A_LONG:  return ACT_V_BACK;
        case EV_BOTH:    return ACT_S_CLOSE;
        default:         return ACT_NONE;
    }
}
function resolveEload(ev) {
    let meas = s_elStep == EL_BASE_MEAS || s_elStep == EL_LOAD_MEAS;
    switch (ev) {
        
        
        case EV_A_SHORT: return ACT_NONE;
        case EV_A_LONG:  return meas ? ACT_E_CANCEL : ACT_E_BACK;
        case EV_B_SHORT: return meas ? ACT_NONE : (s_elStep == EL_RESULT ? ACT_E_AGAIN : ACT_E_GO);
        case EV_B_LONG:  return s_elStep == EL_BASE_WAIT || s_elStep == EL_BASE_MEAS ? ACT_NONE : ACT_E_REBASE;
        case EV_BOTH:    return ACT_S_CLOSE;
        default:         return ACT_NONE;
    }
}
function resolveSettings(ev) {
    if (s_qr) return ACT_QR_CLOSE;                       
    if (s_storage) return ACT_STORE_CLOSE;               
    if (s_el) return resolveEload(ev);
    if (s_view != VIEW_NONE) return resolveViewer(ev);
    let r = ~~(rowAt(s_sec, s_sel));
    let k = ~~(rowKind(r));
    switch (ev) {
        case EV_A_SHORT: return ACT_S_NEXT;
        case EV_A_LONG:  return ACT_S_BACK;
        case EV_BOTH:    return ACT_S_CLOSE;
        case EV_B_SHORT:
            if (s_armed) return ACT_S_DISARM;
            if (rowLocked(r)) return ACT_S_LOCKED;
            if (k == RK_SECTION) return ACT_S_ENTER;
            if (k == RK_ACTION) return rowConfirm(r) ? ACT_S_ARM : ACT_S_RUN;
            if (k == RK_STEP) return ACT_S_UP;
            if (k == RK_CHOICE) return (r == ROW_AUTOON && settings.value(S_AUTOON)) ? ACT_S_ARM : ACT_S_UP;
            return r == ROW_ABOUT ? ACT_S_INFO : (r == ROW_QR ? ACT_S_QR : (r == ROW_STORAGE ? ACT_S_STORAGE : ACT_NONE));
        case EV_B_LONG:
            if (s_armed) return ACT_S_CONFIRM;
            if (rowLocked(r)) return ACT_S_LOCKED;
            if (k == RK_STEP || (k == RK_CHOICE && r != ROW_AUTOON)) return ACT_S_DOWN;
            return ACT_NONE;
        default: return ACT_NONE;
    }
}
function resolve(ev) {
    if (ev == EV_NONE) return ACT_NONE;
    if (ui.inSplash(s_now)) return ACT_SKIP_SPLASH;
    if (!lit()) return ACT_WAKE;
    if (s_cookedOpen) {
        switch (ev) {
            case EV_B_SHORT: return ACT_COOKED_UP;
            case EV_B_LONG:  return ACT_COOKED_DOWN;
            case EV_A_SHORT: return ACT_COOKED_SAVE;
            case EV_A_LONG:  return ACT_COOKED_NOPE;          
            case EV_BOTH:    return ACT_COOKED_NOPE;
            default:         return ACT_NONE;
        }
    }
    if (s_open) return resolveSettings(ev);
    let is = insights.state();
    let note = is.topMsg < MSG_COUNT;                       
    let p9 = note && is.topPrio >= 9;
    let rec = ui.recording();
    let recPage = ui.preset() == PRESET_RECORD;
    switch (ev) {
        case EV_A_SHORT:
            if (p9) return ACT_REFUSE;
            return recPage && s_recSel < RO_COUNT - 1 ? ACT_R_DOWN : ACT_NEXT_PAGE;
        case EV_A_LONG:  return ACT_HOME;
        case EV_B_SHORT:
            if (p9) return ACT_ACK;
            if (recPage) return ACT_R_DO;
            if (note) return ACT_ACK;
            return rec ? ACT_MARK : ACT_NONE;
        case EV_B_LONG:  return p9 ? ACT_REFUSE : ACT_SETTINGS;
        case EV_BOTH:    return ACT_REC;
        default:         return ACT_NONE;
    }
}
function actLabel(act) {
    let r = ~~(rowAt(s_sec, s_sel));
    switch (act) {
        case ACT_NEXT_PAGE: return "NEXT";
        case ACT_HOME:      return "HOME";
        case ACT_ACK:       return "ACK";
        case ACT_MARK:      return "MARK";
        case ACT_REC:       return ui.recording() ? "STOP" : "REC";
        case ACT_SETTINGS:  return "SET";
        case ACT_R_DOWN:    return "DOWN";
        case ACT_R_DO:      return s_recSel == RO_START ? (ui.recording() ? "STOP" : "REC") : "SAVE";
        case ACT_S_NEXT:    return "NEXT";
        case ACT_S_BACK:    return s_sec == SEC_TOP ? "EXIT" : "BACK";
        case ACT_S_CLOSE:   return "EXIT";
        case ACT_S_ENTER:   return "OPEN";
        case ACT_S_RUN:     return (r == ROW_REMAP || r == ROW_RUNS || r == ROW_ELOAD) ? "OPEN" : (r == ROW_EXIT ? "EXIT" : "SET");
        case ACT_V_NEXT:    return "NEXT";
        case ACT_V_OPEN:    return "OPEN";
        case ACT_V_BACK:    return "BACK";
        case ACT_V_CHART:   return "NEXT";
        case ACT_V_PREV:    return "PREV";
        case ACT_V_SELECT:  return "PICK";
        case ACT_V_ARM:     return "DEL";
        case ACT_V_DISARM:  return "UNDO";
        case ACT_V_DELETE:  return "HOLD";
        case ACT_S_STORAGE: return "SHOW";
        case ACT_STORE_CLOSE: return "BACK";
        case ACT_E_GO:      return "MEASURE";
        case ACT_E_AGAIN:   return "AGAIN";
        case ACT_E_REBASE:  return "RESTART";
        case ACT_E_CANCEL:  return "CANCEL";
        case ACT_E_BACK:    return "BACK";
        case ACT_S_UP:      return r == ROW_TRIM ? "+10" : (r == ROW_GCUT ? "+.01" : (rowKind(r) == RK_CHOICE ? "SET" : "+"));
        case ACT_S_DOWN:    return r == ROW_TRIM ? "-10" : (r == ROW_GCUT ? "-.01" : (rowKind(r) == RK_CHOICE ? "SET" : "-"));
        case ACT_S_ARM:     return "SET";
        case ACT_S_CONFIRM: return "HOLD";
        case ACT_S_DISARM:  return "UNDO";
        case ACT_S_INFO:    return "MORE";
        case ACT_S_QR:      return "SHOW";
        case ACT_QR_CLOSE:  return "BACK";
        case ACT_S_LOCKED:  return "PARK";
        case ACT_COOKED_UP:   return "UP";
        case ACT_COOKED_DOWN: return "DOWN";
        case ACT_COOKED_SAVE: return "SAVE";
        case ACT_COOKED_NOPE: return "NOPE";
        default:            return "";                       
    }
}
function storeSeaLevel(p, p0, src, now) {
    if (!isfinite(p) || p < 30.0 || p > 110.0 || !isfinite(p0) ||
        p0 * 1000.0 < kSlpMinPa || p0 * 1000.0 > kSlpMaxPa) {
        ui.toast("BARO OUT OF RANGE", now);
        return false;
    }
    settings.setValue(S_SLP, ~~lroundf(p0 * 1000.0), now);
    settings.setValue(S_SLPSRC, src, now);
    return true;
}
function altHome(now) {
    if (!ui.baroValid()) { ui.toast("NO BAROMETER", now); return; }
    let p = ui.baroMeanKpa();
    let h = settings.homeElevationM();
    if (storeSeaLevel(p, settings.seaLevelFor(p, h), SLP_HOME, now)) {
        s_toastBuf = __snprintf( (32), "ALTITUDE SET TO %d M", ~~lroundf(h));
        ui.toast(s_toastBuf, now);
    }
}
function altTrim(dm, now) {
    if (!ui.baroValid()) { ui.toast("NO BAROMETER", now); return; }
    let p = ui.baroMeanKpa();
    let h = settings.altitudeFor(p, settings.seaLevelKpa()) + dm;
    if (storeSeaLevel(p, settings.seaLevelFor(p, h), SLP_TRIM, now)) {
        s_toastBuf = __snprintf( (32), "ALTITUDE %d M", ~~lroundf(h));
        ui.toast(s_toastBuf, now);
    }
}
function runRow(r, now) {
    switch (r) {
        case ROW_REMAP:  closeSettings(now); ui.showPage(PRESET_RETUNE, now); return FX_NONE;
        case ROW_EXIT:   closeSettings(now); return FX_NONE;
        case ROW_BOOTTEST: closeSettings(now); s_bootTest = true; ui.testBoot(now); return FX_NONE;
        case ROW_RUNS:   s_view = VIEW_LIST; s_viewSel = 0; s_viewChart = 0; s_viewPick = 0; s_viewArmed = false; return FX_RUNS_LIST;
        case ROW_HOME:   altHome(now); return FX_NONE;
        case ROW_STD:
            settings.setValue(S_SLP, 0, now); settings.setValue(S_SLPSRC, SLP_STD, now);
            ui.toast("ALTITUDE " + DOT + " 1013 HPA STANDARD", now);
            return FX_NONE;
        case ROW_LEVEL:  return FX_LEVEL_IMU;
        case ROW_ELOAD:
            s_el = true; elStart(EL_BASE_WAIT, now);
            for (let i = ~~(0); i < EV_COUNT; i++) { s_elBase[i] = -1.0; s_elWith[i] = -1.0; }
            return FX_NONE;
        case ROW_TRIP:   insights.resetTrip(); ui.toast("TRIP RESET", now); return FX_NONE;
        case ROW_CLRDTC: ui.toast("CLEARING FAULT CODES", now); return FX_CLEAR_DTC;
        case ROW_AUTOON:                                     
            settings.setValue(S_AUTOON, 0, now);
            ui.toast("DARK 30 S AFTER SETTINGS", now);
            return FX_NONE;
        case ROW_RESET:
            settings.resetAll();
            s_aoWas = 1;                                     
            ui.toast("SETTINGS RESET", now);
            return FX_STORE_CLEAR;
        default: return FX_NONE;
    }
}
function stepRow(r, dir, now) {
    switch (r) {
        case ROW_TRIM:   altTrim(dir * kAltTrimM, now); break;
        case ROW_BRIGHT: settings.step(S_BRIGHT, dir, now); break;
        case ROW_LEDB:   settings.step(S_LEDB, dir, now); break;
        case ROW_GCUT:   settings.step(S_GCUT, dir, now); break;
        case ROW_HINTS:  settings.step(S_HINTS, dir, now); break;
        case ROW_THEME:
            settings.step(S_THEME, dir, now);
            if (settings.value(S_THEME) == THEME_MIDNIGHT) {             
                settings.setValue(S_BRIGHT, 0, now);
                ui.toast("MIDNIGHT " + DOT + " DARKEST BACKLIGHT", now);
            }
            break;
        case ROW_BOOT:   settings.step(S_BOOTANIM, dir, now); break;
        case ROW_AUTOON: settings.setValue(S_AUTOON, 1, now); ui.toast("AUTO START " + DOT + " ON", now); break;
        case ROW_AUTOREC:
            settings.setValue(S_AUTOREC, settings.value(S_AUTOREC) ? 0 : 1, now);
            ui.toast(settings.value(S_AUTOREC) ? "AUTO RECORD " + DOT + " LAST 20 MIN KEPT" : "AUTO RECORD " + DOT + " OFF", now);
            break;
        default: break;
    }
}
function handle(ev, now) {
    s_now = now;
    if (ev == EV_NONE) return FX_NONE;
    let act = ~~(resolve(ev));
    let r = ~~(rowAt(s_sec, s_sel));
    if (act != ACT_SKIP_SPLASH) ui.legendPoke(now);
    if (s_peek) s_peekMs = now;                              
    s_inMs = now;
    switch (act) {
        case ACT_SKIP_SPLASH: ui.skipSplash(now); break;
        case ACT_WAKE:        s_peek = true; s_peekMs = now; break;   
        case ACT_NEXT_PAGE:   s_recSel = 0; ui.nextPreset(now); break;
        case ACT_HOME:        s_recSel = 0; ui.home(now); break;
        case ACT_R_DOWN:      s_recSel++; break;
        case ACT_R_DO:
            if (s_recSel == RO_SAVE10) return FX_REC_SAVE10;
            if (s_recSel == RO_SAVE20) return FX_REC_SAVE20;
            return FX_REC_TOGGLE;
        case ACT_ACK:         insights.ackTop(); break;
        case ACT_MARK:        return FX_REC_MARK;
        case ACT_REC:         return FX_REC_TOGGLE;
        case ACT_SETTINGS:    openSettings(now); break;
        case ACT_REFUSE:      ui.toast("ALERT " + DOT + " B TO ACKNOWLEDGE", now); break;
        case ACT_S_NEXT:      s_armed = false; s_about = 0; s_sel = (s_sel + 1) % rowCount(s_sec); break;
        case ACT_S_BACK:
            s_armed = false; s_about = 0;
            if (s_sec == SEC_TOP) closeSettings(now);
            else { s_sec = SEC_TOP; s_sel = s_topSel; }
            break;
        case ACT_S_CLOSE:     closeSettings(now); break;
        case ACT_S_ENTER:     s_topSel = s_sel; s_sec = sectionOf(r); s_sel = 0; s_about = 0; break;
        case ACT_S_RUN:       return runRow(r, now);
        case ACT_S_UP:        stepRow(r, 1, now); break;
        case ACT_S_DOWN:      stepRow(r, -1, now); break;
        case ACT_S_ARM:       s_armed = true; s_armMs = now; break;
        case ACT_S_DISARM:    s_armed = false; break;
        case ACT_S_CONFIRM:   s_armed = false; return runRow(r, now);
        case ACT_S_INFO:      s_about = (s_about + 1) % 3; break;
        case ACT_S_QR:        s_qr = true; break;
        case ACT_QR_CLOSE:    s_qr = false; break;
        case ACT_S_LOCKED:    ui.toast("PARK TO CHANGE", now); break;
        case ACT_V_NEXT:      s_viewArmed = false; s_viewSel = (s_viewSel + 1) % (viewItems() > 0 ? viewItems() : 1); break;
        case ACT_V_OPEN:      s_view = VIEW_RUN; s_viewChart = 0; s_viewArmed = false; return FX_RUN_OPEN;
        case ACT_V_SELECT:    if (s_viewSel < 32) s_viewPick ^= 1 << s_viewSel; break;
        case ACT_V_ARM:       s_viewArmed = true; s_armMs = now; break;
        case ACT_V_DISARM:    s_viewArmed = false; break;
        case ACT_V_DELETE: {
            s_viewArmed = false;
            let fx = ~~(s_view == VIEW_RUN ? FX_RUN_DELETE
                       : (viewItemKind(s_viewSel) == VI_DEL_PICKED ? FX_RUNS_DELETE : FX_RUNS_DELETE_ALL));
            s_view = VIEW_LIST;                          
            return fx; }
        case ACT_S_STORAGE:   s_storage = true; return FX_STORAGE;
        case ACT_STORE_CLOSE: s_storage = false; break;
        case ACT_V_CHART:     s_viewChart = (s_viewChart + 1) % kViewCharts; break;
        case ACT_V_PREV:      s_viewChart = (s_viewChart + kViewCharts - 1) % kViewCharts; break;
        case ACT_V_BACK:      s_viewArmed = false; s_view = s_view == VIEW_RUN ? VIEW_LIST : VIEW_NONE; break;
        case ACT_E_GO:        elStart(s_elStep == EL_BASE_WAIT ? EL_BASE_MEAS : EL_LOAD_MEAS, now); break;
        case ACT_E_AGAIN:     elStart(EL_LOAD_WAIT, now); break;
        case ACT_E_REBASE:    elStart(EL_BASE_WAIT, now); break;
        case ACT_E_BACK:      s_el = false; break;
        case ACT_E_CANCEL:    s_elStep = s_elStep == EL_BASE_MEAS ? EL_BASE_WAIT : EL_LOAD_WAIT; s_elErr = ""; break;
        case ACT_COOKED_UP:   s_cookedRating = s_cookedRating % kCookedMax + 1; break;              
        case ACT_COOKED_DOWN: s_cookedRating = s_cookedRating > 1 ? s_cookedRating - 1 : kCookedMax; break;   
        case ACT_COOKED_SAVE: saveHowCookedRating(now); break;
        case ACT_COOKED_NOPE: s_cookedOpen = false; break;
        default: break;
    }
    return FX_NONE;
}
return { aboutPage, actLabel, altHome, altTrim, armed, armedMs, askHowCookedAreYou1to5, closeSettings, cookedDialogOpen, cookedRating, cookedRatingJustSaved, cookedSavedMs, elStart, eloadBase, eloadErr, eloadOpen, eloadProgress, eloadStep, eloadTick, eloadWith, handle, lit, openSettings, parked, peekLeftMs, qrOpen, recSel, resolve, resolveEload, resolveSettings, resolveViewer, returnFromBootTest, rowAt, rowConfirm, rowCount, rowHint, rowKind, rowLocked, rowParkedOnly, rowTitle, runRow, saveHowCookedRating, section, sectionOf, sectionTitle, selected, selectedRow, setImuRest, settingsOpen, stepRow, storageOpen, storeSeaLevel, tick, viewAfterDelete, viewArmed, viewChart, viewItemKind, viewItems, viewMode, viewPicked, viewPickedCount, viewRun, viewSel, __vars: { get kIdleMs() { return kIdleMs; }, set kIdleMs(x) { kIdleMs = x; }, get s_about() { return s_about; }, set s_about(x) { s_about = x; }, get s_aoInit() { return s_aoInit; }, set s_aoInit(x) { s_aoInit = x; }, get s_aoWas() { return s_aoWas; }, set s_aoWas(x) { s_aoWas = x; }, get s_armMs() { return s_armMs; }, set s_armMs(x) { s_armMs = x; }, get s_armed() { return s_armed; }, set s_armed(x) { s_armed = x; }, get s_bootTest() { return s_bootTest; }, set s_bootTest(x) { s_bootTest = x; }, get s_cookedOpen() { return s_cookedOpen; }, set s_cookedOpen(x) { s_cookedOpen = x; }, get s_cookedRating() { return s_cookedRating; }, set s_cookedRating(x) { s_cookedRating = x; }, get s_cookedReArmed() { return s_cookedReArmed; }, set s_cookedReArmed(x) { s_cookedReArmed = x; }, get s_cookedSaved() { return s_cookedSaved; }, set s_cookedSaved(x) { s_cookedSaved = x; }, get s_cookedSavedMs() { return s_cookedSavedMs; }, set s_cookedSavedMs(x) { s_cookedSavedMs = x; }, get s_crit() { return s_crit; }, set s_crit(x) { s_crit = x; }, get s_el() { return s_el; }, set s_el(x) { s_el = x; }, get s_elBase() { return s_elBase; }, set s_elBase(x) { s_elBase = x; }, get s_elErr() { return s_elErr; }, set s_elErr(x) { s_elErr = x; }, get s_elN() { return s_elN; }, set s_elN(x) { s_elN = x; }, get s_elStep() { return s_elStep; }, set s_elStep(x) { s_elStep = x; }, get s_elSum() { return s_elSum; }, set s_elSum(x) { s_elSum = x; }, get s_elT0() { return s_elT0; }, set s_elT0(x) { s_elT0 = x; }, get s_elWith() { return s_elWith; }, set s_elWith(x) { s_elWith = x; }, get s_imuRest() { return s_imuRest; }, set s_imuRest(x) { s_imuRest = x; }, get s_inMs() { return s_inMs; }, set s_inMs(x) { s_inMs = x; }, get s_now() { return s_now; }, set s_now(x) { s_now = x; }, get s_open() { return s_open; }, set s_open(x) { s_open = x; }, get s_parked() { return s_parked; }, set s_parked(x) { s_parked = x; }, get s_peek() { return s_peek; }, set s_peek(x) { s_peek = x; }, get s_peekMs() { return s_peekMs; }, set s_peekMs(x) { s_peekMs = x; }, get s_qr() { return s_qr; }, set s_qr(x) { s_qr = x; }, get s_recSel() { return s_recSel; }, set s_recSel(x) { s_recSel = x; }, get s_sec() { return s_sec; }, set s_sec(x) { s_sec = x; }, get s_sel() { return s_sel; }, set s_sel(x) { s_sel = x; }, get s_stillMs() { return s_stillMs; }, set s_stillMs(x) { s_stillMs = x; }, get s_storage() { return s_storage; }, set s_storage(x) { s_storage = x; }, get s_toastBuf() { return s_toastBuf; }, set s_toastBuf(x) { s_toastBuf = x; }, get s_topSel() { return s_topSel; }, set s_topSel(x) { s_topSel = x; }, get s_view() { return s_view; }, set s_view(x) { s_view = x; }, get s_viewArmed() { return s_viewArmed; }, set s_viewArmed(x) { s_viewArmed = x; }, get s_viewChart() { return s_viewChart; }, set s_viewChart(x) { s_viewChart = x; }, get s_viewPick() { return s_viewPick; }, set s_viewPick(x) { s_viewPick = x; }, get s_viewSel() { return s_viewSel; }, set s_viewSel(x) { s_viewSel = x; }, get s_wasStill() { return s_wasStill; }, set s_wasStill(x) { s_wasStill = x; }, get sys() { return sys; }, set sys(x) { sys = x; } } };
})();
// ---- ui: transpiled from Ui.cpp ----
const ui = (function () {
const bootlog = __stub("bootlog");
const text = __stub("text");
const DOT = "·";
const DEG = "°";
let kCol = [ 0, 1, 3, 2 ];
let hue = [ 0xF800, 0xFA80, theme.kOrange, 0xFC40, 0xFD00,      
                                         0xFEA0, 0xFFE0, 0x9CF3, 0xC618, 0xFFFF ];
let kStepTxt = [ "STEP 1 / 3", "STEP 1 / 3", "STEP 2 / 3", "STEP 2 / 3", "STEP 3 / 3" ];
/* skipped: static TFT_eSPI tft; */
let spr = new TFT_eSprite(tft);
let D = TelemetryData();
let I = InsightState();
let s_now = ~~(0), s_lastNow = ~~(0);
let s_dt = 0.0;
let s_alt = 0.0, s_altRate = 0.0;
let s_altInit = false;
let s_baroMean = 0.0;
let s_slpSeen = ~~(-1);
let s_bandY = ~~(0);
let s_alpha = 1.0;
let s_cFill = ~~(0), s_cFill2 = ~~(0), s_cInk = ~~(0), s_cLab = ~~(0), s_cDim = ~~(0), s_cBorder = ~~(0), s_cSeg = ~~(0);
let s_tileY = ~~(0), s_tileH = ~~(1);
let s_bx = ~~(0), s_by = ~~(0), s_bw = ~~(0), s_bh = ~~(0);
let s_bricks = __arrOf(kMaxBricks, Brick);
let s_next = __arrOf(kMaxBricks, Brick);
let s_old = __arrOf(kMaxBricks, Brick);
let s_oldCount = ~~(0);
let s_exitMs = ~~(0);
let s_transMs = ~~(0);
let s_dirty = __arr(kMaxBricks, false);
let s_brickCount = ~~(0);
let s_want = __arr(kMaxBricks, 0);
let s_wantN = ~~(0);
let s_preset = ~~(PRESET_DYNAMIC);
let s_heroW = ~~(W_COUNT);
let s_notesOn = false;
let kPoolN = ~~(4);
let kPool = [ W_INCLINE, W_GFORCE, W_POWER, W_ALT ];
let s_score = __arr(W_COUNT, 0);
let s_wHero = ~~(W_GFORCE), s_wCol = __arr(2, 0), s_wMore = __arr(kPoolN, 0);
let s_wColN = ~~(0), s_wMoreN = ~~(0);
let s_colW = __arr(2, 0), s_moreW = __arr(kPoolN, 0);
let s_colN = ~~(0), s_moreN = ~~(0);
let s_colWt = __arr(3, 0);
let s_appliedKey = ~~(0), s_pendKeyU = ~~(0);
let s_forceFull = true;
let s_splash = false;
let s_splashZoom = false;
let s_spN = [0, 0, 0], s_spSum = [0, 0, 0], s_spMax = [0, 0, 0];
let s_dvGauge = ~~(0), s_dvWord = ~~(0), s_dvPush = ~~(0), s_dvBands = ~~(0), s_dvPre = ~~(0);
let s_spDraw = ~~(0), s_spPush = ~~(0), s_spBands = ~~(0);
let s_spT0 = ~~(0), s_spR = [0, 0, 0], s_spRs = ~~(0);
let s_spPh = ~~(-1);
let s_bandBlack = [false, false, false, false, false, false];
let s_splashMs = ~~(0);
let s_syncPre = false;
let s_syncDrawn = false, s_syncInit = false;
let s_syncFadeAt = ~~(0), s_syncShownMs = ~~(0);
let s_syncInMs = ~~(900);
let s_syncRamp = false;
let s_syncSkipMs = ~~(0);
let s_font = null;
const V_LAT = 0;
const V_LONG = 1;
const V_GRADE = 2;
const V_ECT = 3;
const V_IAT = 4;
const V_CAB = 5;
const V_VOLT = 6;
const V_KMPL = 7;
const V_TRIP = 8;
const V_LPH = 9;
const V_STFT = 10;
const V_LTFT = 11;
const V_HP = 12;
const V_COUNT = 13;

let s_v = __arr(V_COUNT, 0);
let kSpark = ~~(10);
let s_spark = __arrN([W_COUNT, kSpark], 0);
let s_sparkHead = ~~(0);
let s_sparkMs = ~~(0), s_sparkSeq = ~~(0);
let s_gearShown = ~~(0), s_gearPrev = ~~(0);
let s_gearSwapMs = ~~(0);
let kGSeg = ~~(32);
let s_gPeak = __arr(kGSeg, 0);
let s_gMs = ~~(0), s_gSeq = ~~(0);
let s_notes = __arr(MSG_COUNT, 0);
let s_noteN = ~~(0);
let s_noteSev = ~~(0);
let s_notePrio = ~~(0);
let s_noteMajor = ~~(0);
let s_noteHash = ~~(0), s_notesT0 = ~~(0);
let s_layoutMs = ~~(0);
let s_pendMs = ~~(0);
let s_infoShown = ~~(MSG_COUNT);
let s_infoMs = ~~(0);
let s_toast = "";
let s_setShown = false;
let s_bootPlain = false;
let s_card = false;
let s_cardMs = ~~(0);
let s_cardKey = ~~(-1);
let kCardInMs = ~~(1100), kCardHoldMs = ~~(1800), kCardOutMs = ~~(700);
let kCardMs = ~~(kCardInMs + kCardHoldMs + kCardOutMs);
let s_cardSync = false, s_cardDone = false;
let s_cardS = ~~(0), s_cardF = ~~(0), s_cardD = ~~(0);
let s_cardSkip = ~~(0);
let s_cardA = 0.0, s_cardA0 = 0.0;
let s_testBoot = false;
let s_testBackMs = ~~(0);
let s_shutMs = ~~(0);
let s_shutDown = false;
let s_shutPrev = ~~(0);
let kShutMs = ~~(280);
let s_secShown = ~~(0);
let s_menuSel = ~~(0), s_menuPrevSel = ~~(0);
let s_menuMs = ~~(0), s_menuSelMs = ~~(0), s_menuKey = ~~(0);
let S = SysStatus();
let kBrightDuty = [ 24, 60, 120, 190, 255 ];
let s_litShown = true;
let s_waking = false;
let s_wakeMs = ~~(0);
let s_legendMs = ~~(0);
let s_legendOnMs = ~~(0);
let s_legendVis = false;
let s_chipKey = ~~(0);
let kLegendHoldMs = ~~(3000), kLegendInMs = ~~(80), kLegendOutMs = ~~(250), kLegendPeekMs = ~~(150);
let kChipX = ~~(267), kChipY = ~~(5), kChipW = ~~(48), kChipH = ~~(24);
let s_toastMs = ~~(0), s_toastDur = ~~(theme.kPresetToastMs);
let s_infoKey = ~~(0);
let R = RunView();
function clamp01(x) { return x < 0.0 ? 0.0 : (x > 1.0 ? 1.0 : x); }
function easeOutCubic(t) { t = clamp01(t); let u = 1.0 - t; return 1.0 - u * u * u; }
function easeOutBack(t) {
    t = clamp01(t);
    let c1 = 1.15, c3 = c1 + 1.0;
    let u = t - 1.0;
    return 1.0 + c3 * u * u * u + c1 * u * u;
}
function easeInOutSine(t) { return 0.5 - 0.5 * cosf(clamp01(t) * 3.14159265); }
function lerpf(a, b, t) { return a + (b - a) * t; }
function smoothTo(cur, target, tau) {     
    if (!isfinite(target)) return isfinite(cur) ? cur : 0.0;
    if (!isfinite(cur)) return target;
    return cur + (target - cur) * (1.0 - expf(-s_dt / tau));   
}
function mix(h, v) { return ~~(h * 31 + ~~v); }
function q(v, step) { return ~~lroundf(v / step); }
function blend(a, b, t) {          
    return spr.alphaBlend(~~(clamp01(t) * 255.0), b, a);
}
function col(c) { return blend(s_cFill, c, s_alpha); }
const R_FILL = 0;
const R_FILL2 = 1;
const R_INK = 2;
const R_LAB = 3;
const R_DIM = 4;
const R_BORDER = 5;
const R_SEG = 6;

function role(style, r) {
    if (style == STYLE_HERO) {        
        let h = [theme.kSurfaceHi, theme.kSurface, theme.kRed, theme.kLabel, theme.kRedDim, theme.kWireHi, theme.kRed];
        return h[r];
    }
    if (style == STYLE_CORAL) {
        let c = [theme.kCoral, theme.kCoralDeep, theme.kInk, theme.kCoralLabel, theme.kCoralDeep, theme.kCoralDeep, theme.kInk];
        return c[r];
    }
    let d = [theme.kSurface, theme.kSurface, theme.kAmber, theme.kLabel, theme.kAmberDim, theme.kWire, theme.kOrange];
    return d[r];
}
function sevColor(sev) {
    switch (sev) {
        case SEV_TIP:  return theme.kSevTip;
        case SEV_ADV:  return theme.kSevAdv;
        case SEV_WARN: return theme.kSevWarn;
        case SEV_CRIT: return theme.kSevCrit;
        default:       return theme.kSevInfo;
    }
}
function Y(y) { return ~~y - s_bandY; }
function pixelUnder(x, y) { return spr.readPixel(x, y); }
function useFont(f) {
    if (f == s_font) return;
    if (s_font) spr.unloadFont();
    spr.loadFont(f);
    s_font = f;
}
function fillAt(y) {
    let t = clamp01((y - s_tileY) / +s_tileH);
    return blend(s_cFill, s_cFill2, t);
}
function txt(s, x, y, datum, f, c) {
    useFont(f);
    spr.setTextDatum(datum);
    let bg = ~~(fillAt(y));
    spr.setTextColor(blend(bg, c, s_alpha), bg, false);
    spr.drawString(s, x, Y(y));
}
function txtW(s, f) { useFont(f); return spr.textWidth(s); }
function advance(one, f) {   
    let two = "";
    two = __snprintf( (8), "%sI", one);
    return txtW(two, f) - txtW("I", f);
}
function cornerInset(d) {
    let r = ~~(theme.kRadius);
    if (d >= r) return 0;
    let k = r - d - 0.5;
    return ~~(r - sqrtf(+(r * r) - k * k) + 0.5);
}
function vrun(x, y0, y1, c) {
    let a = ~~(y0 > s_bandY ? y0 : s_bandY);
    let b = ~~(y1 < s_bandY + theme.kBandH ? y1 : s_bandY + theme.kBandH);
    if (b > a) spr.drawFastVLine(x, a - s_bandY, b - a, c);
}
function tileBody(x, y, w, h, top, bot) {
    let y0 = ~~(y > s_bandY ? y : s_bandY);
    let y1 = ~~((y + h) < (s_bandY + theme.kBandH) ? (y + h) : (s_bandY + theme.kBandH));
    for (let yy = ~~(y0); yy < y1; yy++) {
        let d = ~~(yy - y); if (y + h - 1 - yy < d) d = y + h - 1 - yy;
        let inset = ~~(cornerInset(d));
        let t = clamp01((yy - y) / +h);
        spr.drawFastHLine(x + inset, yy - s_bandY, w - 2 * inset, blend(top, bot, t));
    }
}
function clipBox(x, y, w, h) {
    let top = ~~(Y(y) < 0 ? 0 : Y(y)), bot = ~~(Y(y + h) > theme.kBandH ? theme.kBandH : Y(y + h));
    if (bot <= top) return false;
    spr.setViewport(x, top, w, bot - top, false);
    return true;
}
function restoreClip() { spr.setViewport(s_bx + 1, Y(s_by) + 1, s_bw - 2, s_bh - 2, false); }
function segBar(x, y, n, sw, sh, gap, f, on) {
    let lit = ~~(~~lroundf(clamp01(f) * n));
    for (let i = ~~(0); i < n; i++)
        spr.fillRect(x + i * (sw + gap), Y(y), sw, sh, col(i < lit ? on : theme.kDotOff));
}
function segBarC(x, y, n, sw, sh, gap, v, range, on) {
    let half = ~~(~~(n / 2));
    let lit = ~~(~~lroundf(clamp01(fabsf(v) / range) * half));
    for (let i = ~~(0); i < n; i++) {
        let l = v >= 0 ? (i >= half && i < half + lit) : (i < half && i >= half - lit);
        let c = ~~(l ? on : theme.kDotOff);
        if (!l && (i == half - 1 || i == half)) c = theme.kWireHi;   
        spr.fillRect(x + i * (sw + gap), Y(y), sw, sh, col(c));
    }
}
function dotRow(x, y, n, r, pitch, filled, on) {
    for (let i = ~~(0); i < n; i++)
        spr.fillCircle(x + i * pitch, Y(y), r, col(i < filled ? on : theme.kDotOff));
}
function sparkBars(widget, rx, by, lo, hi) {
    for (let k = ~~(0); k < kSpark; k++) {
        let i = ~~((s_sparkHead + k) % kSpark);
        let f = clamp01((s_spark[widget][i] - lo) / (hi - lo));
        let bh = ~~(2 + ~~(f * 9));
        spr.fillRect(rx - (kSpark - k) * 3, Y(by - bh), 2, bh, col(s_cDim));
    }
}
function header(x, y, w, label, dot) {
    txt(label, x + theme.kPadX, y + theme.kPadY, TL_DATUM, FONT_LABEL, s_cLab);
    spr.fillCircle(x + w - 9, Y(y + 10), 2, col(dot));
}
function hatch(x, y, w, h, c) {   
    if (!clipBox(x, y, w, h)) return;
    for (let k = ~~(-h); k < w; k += 6) spr.drawLine(x + k, Y(y + h), x + k + h, Y(y), c);
    spr.resetViewport();
}
function collectNotes() {
    s_noteN = 0; s_noteSev = 0; s_notePrio = 0; s_noteMajor = 0;
    let h = ~~(7);
    for (let p = ~~(9); p >= 4; p--) {
        for (let m = ~~(0); m < MSG_COUNT; m++) {
            if (!I.msgs[m].active || I.msgs[m].prio != p) continue;
            if (I.msgs[m].acked && p < 9) continue;
            s_notes[s_noteN] = m;
            s_noteN++;
            if (I.msgs[m].sev > s_noteSev) s_noteSev = I.msgs[m].sev;
            if (!I.msgs[m].acked) {
                if (p > s_notePrio) s_notePrio = p;
                if (p >= 5) s_noteMajor++;
            }
            h = mix(h, m);
        }
    }
    if (h != s_noteHash) { s_noteHash = h; s_notesT0 = s_now; }   
}
function scrollOffset(over) {
    if (over <= 0) return 0;
    let travel = ~~(over * 1000 / theme.kScrollPxPerS);
    let cycle = ~~(2 * theme.kScrollHoldMs + 2 * travel);
    let t = ~~(~~((s_now - s_notesT0) % ~~cycle));
    if (t < theme.kScrollHoldMs) return 0;
    t -= theme.kScrollHoldMs;
    if (t < travel) return ~~(over * easeInOutSine(t / +travel));
    t -= travel;
    if (t < theme.kScrollHoldMs) return over;
    t -= theme.kScrollHoldMs;
    return ~~(over * (1.0 - easeInOutSine(t / +travel)));
}
function notesBody(h) { return h >= 56 ? h - 26 : h - 8; }
function notesRowH(w, h) { return (w > 180 && h > 120) ? 20 : 15; }
function altScore() {
    if (!D.baroOk) return 0.0;
    let k = clamp01((fabsf(s_alt) - 80.0) / 120.0);
    return k > 0.0 ? 0.25 + 0.35 * k : 0.0;
}
function scoreTarget(w) {
    
    
    let ecu = I.live, imu = D.imuOk;
    if (!ecu || !imu) {
        switch (w) {
            case W_GFORCE:  return imu ? 1.0 : 0.0;
            case W_INCLINE: return 0.0;                     
            case W_ALT:     return altScore();
            case W_FUEL:    return ecu ? 0.45 * (1.0 - I.push) + 0.50 * I.econ : 0.0;
            case W_POWER:   return ecu ? 0.15 + 0.45 * I.push : 0.0;
            case W_TEMPS:   return ecu ? 0.30 + 0.70 * I.thermal : 0.0;
            default:        return 0.0;
        }
    }
    switch (w) {
        case W_GFORCE:  return 0.25 + 0.75 * fmaxf(I.twisty, I.push);        
        case W_INCLINE: return I.gradeOk ? 0.20 + 0.80 * I.hill : 0.0;
        case W_ALT:     return altScore();
        case W_FUEL:    return 0.45 * (1.0 - I.push) + 0.50 * I.econ;       
        case W_POWER:   return 0.15 + 0.45 * I.push;
        case W_TEMPS:   return 0.30 + 0.70 * I.thermal;
        default:        return 0.0;
    }
}
function updateScores() {
    let k = 1.0 - expf(-s_dt / 1.0);                     
    for (let w = ~~(0); w < W_COUNT; w++) s_score[w] += (scoreTarget(w) - s_score[w]) * k;
}
function inColApplied(w) { for (let i = ~~(0); i < s_colN; i++) if (s_colW[i] == w) return true; return false; }
function computeWish() {
    let best = -1.0;
    s_wHero = W_GFORCE;
    for (let i = ~~(0); i <= kPoolN; i++) {
        let c = ~~(i < kPoolN ? kPool[i] : W_TEMPS);
        if (c == W_TEMPS && I.thermal < 0.6) continue;      
        if (c == W_ALT) continue;                            
        let sc = s_score[c] + (c == s_heroW ? 0.12 : 0.0);
        if (sc > best) { best = sc; s_wHero = c; }
    }
    let order = __arr(kPoolN, 0);
    let key = __arr(kPoolN, 0);
    let n = ~~(0);
    for (let i = ~~(0); i < kPoolN; i++) {
        if (kPool[i] == s_wHero) continue;
        order[n] = kPool[i];
        key[n] = s_score[kPool[i]] + (inColApplied(kPool[i]) ? 0.08 : 0.0);
        n++;
    }
    for (let a = ~~(0); a < n; a++) for (let b = ~~(a + 1); b < n; b++)
        if (key[b] > key[a]) { let tk = key[a]; key[a] = key[b]; key[b] = tk; let to = ~~(order[a]); order[a] = order[b]; order[b] = to; }
    
    let colMax = ~~(wantNotes() ? 0 : (s_wHero == W_TEMPS ? 2 : 1));
    s_wColN = 0; s_wMoreN = 0;
    for (let i = ~~(0); i < n; i++) {
        let noData = s_score[order[i]] < 0.05 && scoreTarget(order[i]) == 0.0;   
        if (s_wColN < colMax && !noData) { s_wCol[s_wColN] = order[i]; s_wColN++; }
        else { s_wMore[s_wMoreN] = order[i]; s_wMoreN++; }
    }
    
    if (s_wColN == 2 && s_colN == 2 && s_wCol[0] == s_colW[1] && s_wCol[1] == s_colW[0] &&
        s_score[s_wCol[0]] - s_score[s_wCol[1]] < 0.15) {
        let t = ~~(s_wCol[0]); s_wCol[0] = s_wCol[1]; s_wCol[1] = t;
    }
}
function wishKey() {                                   
    let h = ~~(wantHero());
    let k = ~~(mix(mix(mix(1, s_preset), h), wantNotes()));
    if (s_preset == PRESET_DYNAMIC && h != W_COUNT && h != W_NOTES)
        for (let i = ~~(0); i < s_wColN; i++) k = mix(k, s_wCol[i] + 1);
    if (s_preset == PRESET_MORE)
        for (let i = ~~(0); i < s_wMoreN; i++) k = mix(k, s_wMore[i] + 1);
    return k;
}
function wantHero() {
    if (s_preset != PRESET_DYNAMIC) return W_COUNT;
    if (s_notePrio >= 8 || s_noteMajor >= 3) return W_NOTES;     
    return s_wHero;                                              
}
function wantNotes() { return s_preset == PRESET_DYNAMIC && s_noteN > 0; }
function wantList() {
    s_wantN = 0;
    if (s_preset == PRESET_DYNAMIC) {
        if (s_heroW == W_NOTES) {                            
            s_want[0] = W_NOTES; s_want[1] = W_TEMPS; s_want[2] = W_FUEL; s_want[3] = W_POWER; s_wantN = 4;
        } else {                                             
            if (s_notesOn) { s_want[s_wantN] = W_NOTES; s_wantN++; }
            s_want[s_wantN] = W_TEMPS; s_wantN++;
            if (s_heroW != W_TEMPS) { s_want[s_wantN] = s_heroW; s_wantN++; }
            for (let i = ~~(0); i < s_colN; i++) { s_want[s_wantN] = s_colW[i]; s_wantN++; }
            s_want[s_wantN] = W_FUEL; s_wantN++;             
        }
        s_want[s_wantN] = W_GEAR; s_wantN++;                 
    } else if (s_preset == PRESET_MORE) {                    
        for (let i = ~~(0); i < s_moreN; i++) { s_want[s_wantN] = s_moreW[i]; s_wantN++; }
        s_want[s_wantN] = W_GEAR; s_wantN++;
    } else if (s_preset == PRESET_ENGINE) {
        s_want[0] = W_ENGINE; s_wantN = 1;
    } else if (s_preset == PRESET_RECORD) {
        s_want[0] = W_REC; s_want[1] = W_RECOPT; s_want[2] = W_GEAR; s_wantN = 3;
    } else {
        s_want[0] = W_RETUNE; s_wantN = 1;
    }
}
function setTarget(i, x, y, w, h) {
    s_bricks[i].tx = x; s_bricks[i].ty = y; s_bricks[i].tw = w; s_bricks[i].th = h;
}
function layoutAll() {
    let L = theme.kMargin, T = theme.kMargin, G = theme.kGap;
    let W = theme.kScreenW - 2 * theme.kMargin;                         
    let H = theme.kScreenH - theme.kInfoBarH - theme.kMargin - G;      
    
    let k = ~~(0);
    for (let i = ~~(0); i < s_brickCount; i++) {
        let w = ~~(s_bricks[i].widget);
        if (s_preset == PRESET_DYNAMIC && s_heroW == W_NOTES) {
            
            if (w == W_NOTES) setTarget(i, L, T, W, 92);
            if (w == W_TEMPS) setTarget(i, L, T + 97, W, 58);
            if (w == W_FUEL)  setTarget(i, L, T + 160, 150, H - 160);
            if (w == W_POWER) setTarget(i, L + 155, T + 160, 75, H - 160);
            if (w == W_GEAR)  setTarget(i, L + 235, T + 160, W - 235, H - 160);
        } else if (s_preset == PRESET_DYNAMIC) {
            
            
            
            let y0 = T + (s_notesOn ? 44 + G : 0);
            let yh = y0 + (s_heroW != W_TEMPS ? 58 + G : 0);
            let hh = T + H - yh;
            if (w == W_NOTES)       setTarget(i, L, T, W, 44);
            else if (w == s_heroW)  setTarget(i, L, yh, 200, hh);
            else if (w == W_TEMPS)  setTarget(i, L, y0, W, 58);
            else {
                
                let m = ~~(s_colN + 2);
                let sh = (hh - (m - 1) * G) / m;
                let c = ~~(s_colN + (w == W_GEAR ? 1 : 0));       
                for (let j = ~~(0); j < s_colN; j++) if (s_colW[j] == w) c = j;
                setTarget(i, L + 205, yh + c * (sh + G), W - 205, sh);
                k++;
            }
        } else if (s_preset == PRESET_MORE) {
            
            if (i == 0 && s_brickCount > 1) setTarget(i, L, T, 200, H);
            else {
                let m = ~~(s_brickCount > 1 ? s_brickCount - 1 : 1);   
                let r = ~~(s_brickCount > 1 ? i - 1 : 0);
                let sh = (H - (m - 1) * G) / m;
                setTarget(i, L + 205, T + r * (sh + G), W - 205, sh);
            }
        } else if (s_preset == PRESET_RECORD) {
            let gh = 58;                         
            if (w == W_REC)    setTarget(i, L, T, 200, H);
            if (w == W_RECOPT) setTarget(i, L + 205, T, W - 205, H - gh - G);
            if (w == W_GEAR)   setTarget(i, L + 205, T + H - gh, W - 205, gh);
        } else {
            setTarget(i, L, T, W, H);
        }
    }
}
function wantStyle(i) {
    let w = ~~(s_bricks[i].widget);
    if (w == W_REC) return R.active ? STYLE_CORAL : STYLE_HERO;
    if (s_preset == PRESET_DYNAMIC) return w == s_heroW ? STYLE_HERO : STYLE_DARK;
    if (s_preset == PRESET_MORE) return (i == 0 && w != W_GEAR) ? STYLE_HERO : STYLE_DARK;
    return STYLE_DARK;
}
function rebuild(transition) {
    computeWish();
    let key = ~~(wishKey());
    s_heroW = wantHero();
    s_notesOn = wantNotes();
    s_colN = 0; s_moreN = 0;
    if (s_preset == PRESET_DYNAMIC && s_heroW != W_COUNT && s_heroW != W_NOTES) {
        for (let i = ~~(0); i < s_wColN; i++) { s_colW[i] = s_wCol[i]; s_colWt[i] = 0.6 + s_score[s_wCol[i]]; s_colN++; }
        s_colWt[s_colN] = I.live ? 0.85 : 0.45;        
    }
    {
        if (s_heroW == W_NOTES) { s_moreW[0] = W_INCLINE; s_moreW[1] = W_GFORCE; s_moreW[2] = W_ALT; s_moreN = 3; }   
        else {
            for (let i = ~~(0); i < s_wMoreN; i++) if (s_wMore[i] != W_ALT) { s_moreW[s_moreN] = s_wMore[i]; s_moreN++; }
            for (let i = ~~(0); i < s_wMoreN; i++) if (s_wMore[i] == W_ALT) { s_moreW[s_moreN] = W_ALT; s_moreN++; }   
        }
    }
    s_appliedKey = key;
    wantList();
    s_oldCount = 0;
    for (let j = ~~(0); j < s_brickCount; j++) {
        let kept = false;
        for (let i = ~~(0); i < s_wantN; i++) if (s_want[i] == s_bricks[j].widget) kept = true;
        let unseen = s_bricks[j].moving && !s_bricks[j].retained &&
                      ~~(s_now - s_bricks[j].t0) - s_bricks[j].delay < 0;
        if (!kept && transition && !unseen) {
            let ob = __clone(s_bricks[j]);
            s_old[s_oldCount] = ob;
            s_oldCount++;
        }
    }
    for (let i = ~~(0); i < s_wantN; i++) {
        let found = ~~(-1);
        if (transition) for (let j = ~~(0); j < s_brickCount; j++) if (s_bricks[j].widget == s_want[i]) found = j;
        if (found >= 0 && s_bricks[found].moving && ~~(s_now - s_bricks[found].t0) - s_bricks[found].delay < 0 &&
            !s_bricks[found].retained) found = -1;           
        if (found >= 0) {
            let kb = __clone(s_bricks[found]);
            kb.retained = 1;
            kb.morph = 1;
            s_next[i] = kb;
        } else {
            let nb = Brick();
            nb.widget = s_want[i];
            nb.retained = 0;
            nb.morph = 0;
            s_next[i] = nb;
        }
    }
    for (let i = ~~(0); i < s_wantN; i++) { let cb = __clone(s_next[i]); s_bricks[i] = cb; }
    s_brickCount = s_wantN;
    layoutAll();

    let start = ~~(s_now + (transition ? theme.kExitMs : 0));
    for (let i = ~~(0); i < s_brickCount; i++) {
        let rank = ~~(0);
        for (let j = ~~(0); j < s_brickCount; j++)
            if (s_bricks[j].tx + s_bricks[j].ty < s_bricks[i].tx + s_bricks[i].ty ||
                (s_bricks[j].tx + s_bricks[j].ty == s_bricks[i].tx + s_bricks[i].ty && j < i)) rank++;
        if (s_bricks[i].retained) {                      
            s_bricks[i].fx = s_bricks[i].x; s_bricks[i].fy = s_bricks[i].y;
            s_bricks[i].fw = s_bricks[i].w; s_bricks[i].fh = s_bricks[i].h;
        } else {                                         
            s_bricks[i].fx = s_bricks[i].tx + 8 + s_bricks[i].tw * 0.03;
            s_bricks[i].fy = s_bricks[i].ty + 5 + s_bricks[i].th * 0.03;
            s_bricks[i].fw = s_bricks[i].tw * 0.94;
            s_bricks[i].fh = s_bricks[i].th * 0.94;
            s_bricks[i].x = s_bricks[i].fx; s_bricks[i].y = s_bricks[i].fy;
            s_bricks[i].w = s_bricks[i].fw; s_bricks[i].h = s_bricks[i].fh;
            s_bricks[i].light = 0.0;
            s_bricks[i].content = 0.0;
            s_bricks[i].style = wantStyle(i);
            s_bricks[i].prevStyle = s_bricks[i].style;
            s_bricks[i].lit = 1.0;
        }
        s_bricks[i].t0 = start;
        s_bricks[i].delay = rank * theme.kStaggerMs;
        s_bricks[i].moving = true;
    }
    s_exitMs = s_now;
    s_transMs = s_now;
    s_layoutMs = s_now;
    s_pendKeyU = 0;
    s_forceFull = true;
}
function presetName(p) {
    switch (p) {
        case PRESET_DYNAMIC: return "DYNAMIC";
        case PRESET_MORE:    return "DYNAMIC " + DOT + " MORE";
        case PRESET_ENGINE:  return "ENGINE";
        case PRESET_RECORD:  return "RECORD";
        default:             return "REMAP";
    }
}
function widgetLabel(w) {
    switch (w) {
        case W_GEAR: return "GEAR";       case W_FUEL: return "LIVE MILEAGE";  case W_GFORCE: return "G-FORCE";
        case W_ALT:     return "ALTITUDE";
        case W_INCLINE: return "GRADE";   case W_TEMPS: return "TEMPS";   case W_POWER: return "POWER";
        case W_NOTES: return "NOTES";     case W_ENGINE: return "ENGINE"; case W_REC: return "RECORDER";
        case W_RECOPT: return "OPTIONS";
        default: return "REMAP";
    }
}
function gearText(b, n, g) {
    if (g < 0) b = __snprintf( n, "R");
    else if (g > 0) b = __snprintf( n, "%d", ~~g);
    else b = __snprintf( n, "-");
}
function wGear(x, y, w, h) {
    let compact = h < 56;
    let big = h > 90;
    let b = "";
    if (compact) txt("GEAR", x + theme.kPadX, y + ~~(h / 2), ML_DATUM, FONT_LABEL, s_cLab);
    else header(x, y, w, "GEAR",
                s_gearShown != 0 ? s_cDim : theme.kDotOff);
    let tall = compact && h >= 40;                          
    let f = compact ? (tall ? FONT_HERO : FONT_TITLE) : (big ? FONT_GEAR : FONT_HERO);
    let cx = ~~(compact ? x + w - (tall ? 26 : 18) : x + ~~(w / 2) + (big ? 0 : 8));
    let cy = ~~(compact ? y + ~~(h / 2) : y + ~~(h / 2) + (big ? 2 : 7));
    let t = clamp01((s_now - s_gearSwapMs) / +theme.kGearSwapMs);
    let e = easeOutCubic(t);
    let travel = h * 0.32;
    if (t < 1.0) {                                          
        gearText(b, (24), s_gearPrev);
        let oy = ~~(cy - ~~(e * travel));
        let a = (1.0 - e);
        let keep = s_alpha;
        s_alpha = keep * a * 0.55;
        txt(b, cx - 2, oy, MC_DATUM, f, theme.kSplitR);
        txt(b, cx + 2, oy, MC_DATUM, f, theme.kSplitA);
        s_alpha = keep * a;
        txt(b, cx, oy, MC_DATUM, f, s_gearPrev != 0 ? s_cInk : theme.kDotOff);
        s_alpha = keep;
    }
    gearText(b, (24), s_gearShown);
    let keep = s_alpha;
    s_alpha = keep * e;
    txt(b, cx, cy + ~~((1.0 - e) * travel), MC_DATUM, f, s_gearShown != 0 ? s_cInk : theme.kDotOff);
    s_alpha = keep;
    if (big) {                                               
        let lit = ~~(~~lroundf(I.gearFit * 5.0));
        dotRow(x + ~~(w / 2) - 16, y + h - 11, 5, 2, 8, s_gearShown != 0 ? lit : 0, s_cSeg);
    }
}
function lambdaShort() {
    switch (I.lambda) {
        case LAM_CLOSED: return "CL";     case LAM_OPEN_COLD: return "WARMUP"; case LAM_ENRICH: return "RICH";
        case LAM_FUELCUT: return "CUT";   case LAM_FAULT: return "FAULT";      default: return "--";
    }
}
let kFuelHistN = ~~(56), kFuelColW = ~~(2);
let kFuelStepMs = ~~(250);
let s_fuelHist = __arr(kFuelHistN, 0);
let s_fuelHead = ~~(0);
let s_fuelMs = ~~(0), s_fuelSeq = ~~(0);
function fuelScroll() { return ~~(clamp01((s_now - s_fuelMs) / +kFuelStepMs) * kFuelColW); }
function fuelGraph(x, y, w, h) {
    let gc = ~~(blend(s_cFill, theme.kSevCrit, 0.40));
    let x0 = ~~(x + 2), x1 = ~~(x + w - 2), yb = ~~(y + h - 2), top = ~~(y + 4);
    let off = ~~(fuelScroll());
    for (let k = ~~(0); k < kFuelHistN; k++) {                   
        let v = s_fuelHist[(s_fuelHead - 1 - k + 2 * kFuelHistN) % kFuelHistN];
        let cr = ~~(x1 + kFuelColW - off - k * kFuelColW);
        let cl = ~~(cr - kFuelColW);
        if (cr <= x0) break;
        if (v < 0.0) continue;
        if (cl < x0) cl = x0;
        if (cr > x1) cr = x1;
        if (cr <= cl) continue;
        let bh = ~~(1 + ~~(clamp01(v / 25.0) * (yb - top - 1)));
        spr.fillRect(cl, Y(yb - bh), cr - cl, bh, col(gc));
    }
}
function engineOff() { return D.canOk && D.rpm < 200.0; }
function wFuel(x, y, w, h) {
    let b = "";
    if (engineOff()) {                                       
        let room = ~~(w - 2 * theme.kPadX);
        if (h < 56) {                                        
            txt("ENGINE OFF", x + theme.kPadX, y + ~~(h / 2) + 1, ML_DATUM, txtW("ENGINE OFF", FONT_TEXT) <= room ? FONT_TEXT : FONT_LABEL, s_cInk);
            return;
        }
        let hd = txtW("LIVE MILEAGE " + DOT + " IGN ON", FONT_LABEL) <= room - 8 ? "LIVE MILEAGE " + DOT + " IGN ON" : "LIVE MILEAGE";
        header(x, y, w, hd, s_cDim);
        if (h <= 120) {                                      
            txt("ENGINE OFF", x + theme.kPadX, y + h - 22, BL_DATUM, txtW("ENGINE OFF", FONT_TEXT) <= room ? FONT_TEXT : FONT_LABEL, s_cInk);
            if (I.kmplTrip > 0.0) b = __snprintf( (28), "TRIP AVG %.1f", s_v[V_TRIP]);
            else b = __snprintf( (28), "IGNITION ON");
            txt(b, x + theme.kPadX, y + h - 8, BL_DATUM, FONT_LABEL, s_cLab);
            return;
        }
        if (I.kmplTrip > 0.0) {                             
            b = __snprintf( (28), "TRIP AVG %.1f KM/L", s_v[V_TRIP]);
            txt(b, x + theme.kPadX, y + 24, TL_DATUM, FONT_LABEL, s_cLab);
        }
        let cy = ~~(y + ~~(h / 2) + 6);
        txt("ENGINE OFF", x + ~~(w / 2), cy - 2, BC_DATUM, txtW("ENGINE OFF", FONT_TITLE) <= room ? FONT_TITLE : FONT_TEXT, s_cInk);
        txt("IGNITION ON", x + ~~(w / 2), cy + 4, TC_DATUM, FONT_LABEL, s_cLab);
        return;
    }
    let cut = I.lambda == LAM_FUELCUT || s_v[V_KMPL] >= 99.0;
    if (cut) b = __snprintf( (28), "--");
    else     b = __snprintf( (28), "%.1f", s_v[V_KMPL]);
    if (h < 56) {                                            
        fuelGraph(x, y, w, h);
        let room = ~~(w - 2 * theme.kPadX);
        let nf = txtW(b, FONT_HERO) + 6 + txtW("KM/L", FONT_LABEL) <= room ? FONT_HERO : FONT_TITLE;
        let lb = "";                                         
        lb = __snprintf( (16), "%.1f L/H", s_v[V_LPH]);
        txtOutline("KM/L", x + theme.kPadX, y + ~~(h / 2) - 1, BL_DATUM, FONT_LABEL, s_cLab, 1);
        txtOutline(lb, x + theme.kPadX, y + ~~(h / 2) + 1, TL_DATUM, FONT_LABEL, s_cLab, 1);
        txtOutline(b, x + w - theme.kPadX, y + ~~(h / 2) + 1, MR_DATUM, nf, theme.kOrange, 2);
        return;
    }
    let hero = h > 120;
    let hb = "";
    hb = __snprintf( (32), "LIVE MILEAGE " + DOT + " %s", cut ? "FUEL CUT" : lambdaShort());
    if (txtW(hb, FONT_LABEL) > w - 2 * theme.kPadX - 8) hb = __snprintf( (32), "LIVE MILEAGE");
    let fault = I.lambda == LAM_FAULT || fabsf(s_v[V_STFT] + s_v[V_LTFT]) > vehicle.kFuelTrimWarnPct;
    header(x, y, w, hb, fault ? theme.kSevAdv : s_cDim);
    
    
    let room = ~~(w - 2 * theme.kPadX);
    let nf = FONT_HERO;
    if (!hero && (h < 72 || txtW(b, FONT_HERO) + 4 + txtW("KM/L", FONT_LABEL) > room)) nf = FONT_TITLE;
    useFont(nf);
    let by = ~~(hero ? y + 84 : y + h - (nf == FONT_HERO ? 10 : 8));
    if (hero || by - spr.fontHeight() >= y + 37) {
        if (I.kmplTrip > 0.0) hb = __snprintf( (32), "AVG %.1f  " + DOT + "  %.1f L/H", s_v[V_TRIP], s_v[V_LPH]);
        else                   hb = __snprintf( (32), "AVG --  " + DOT + "  %.1f L/H", s_v[V_LPH]);
        if (txtW(hb, FONT_LABEL) > room) {
            if (I.kmplTrip > 0.0) hb = __snprintf( (32), "AVG %.1f", s_v[V_TRIP]);
            else                   hb = __snprintf( (32), "AVG --");
            useFont(nf);
            if (by - spr.fontHeight() >= y + 52) {           
                let lb = "";
                lb = __snprintf( (16), "%.1f L/H", s_v[V_LPH]);
                txt(lb, x + theme.kPadX, y + 38, TL_DATUM, FONT_LABEL, s_cLab);
            }
        }
        txt(hb, x + theme.kPadX, y + 24, TL_DATUM, FONT_LABEL, s_cLab);
    }
    txt(b, x + theme.kPadX - 1, by, BL_DATUM, nf, s_cInk);
    let nw = ~~(txtW(b, nf));
    txt("KM/L", x + theme.kPadX + nw + 4, by - (nf == FONT_HERO ? 3 : 1), BL_DATUM, FONT_LABEL, s_cLab);
    if (hero) {                                              
        let trimC = ~~(fault ? theme.kSevAdv : s_cSeg);
        let sy = ~~(y + 100);
        b = __snprintf( (28), "ST %+d", ~~s_v[V_STFT]);
        txt(b, x + theme.kPadX, sy, TL_DATUM, FONT_LABEL, s_cLab);
        segBarC(x + 50, sy + 2, 16, 5, 5, 2, s_v[V_STFT], 25.0, trimC);
        b = __snprintf( (28), "LT %+d", ~~s_v[V_LTFT]);
        txt(b, x + theme.kPadX, sy + 16, TL_DATUM, FONT_LABEL, s_cLab);
        segBarC(x + 50, sy + 18, 16, 5, 5, 2, s_v[V_LTFT], 25.0, trimC);
        sparkBars(W_FUEL, x + w - theme.kPadX, y + h - 8, 0, 25);
    }
}
let s_gLatOnly = false;
let s_gRx = 1.0, s_gRy = 1.0;
let s_gX0 = ~~(0), s_gY0 = ~~(0), s_gX1 = ~~(0), s_gY1 = ~~(0);
function gLimLon(lon) { return lon >= 0.0 ? vehicle.kGLimAccel : vehicle.kGLimBrake; }
function gUse(lat, lon) {
    let u = lat / vehicle.kGLimLat, v = lon / gLimLon(lon);
    return sqrtf(u * u + v * v);
}
let s_gMx = 0.0, s_gMy = 0.0;
function gMap(lat, lon, cx, cy) {
    s_gMx = cx + lat / vehicle.kGLimLat * s_gRx;
    s_gMy = cy - lon / gLimLon(lon) * s_gRy;
}
function gDot(cx, cy, big) {
    let lat = s_v[V_LAT], lon = s_v[V_LONG];
    let mag = sqrtf(lat * lat + lon * lon);
    let u = gUse(lat, lon);
    if (u > 1.3) { lat *= 1.3 / u; lon *= 1.3 / u; }
    gMap(lat, lon, cx, cy);
    let px = s_gMx, py = s_gMy;
    let a = ~~(big ? 7 : 5);                                     
    px = fminf(fmaxf(px, +(s_gX0 + a + 1)), +(s_gX1 - a - 1));   
    py = fminf(fmaxf(py, +(s_gY0 + a + 1)), +(s_gY1 - a - 1));
    if (mag > settings.value(S_GCUT) * 0.01) spr.drawWideLine(cx, Y(cy), px, Y(py), big ? 2.0 : 1.5, col(theme.kRedDim), fillAt(cy));
    let t = big ? 2.0 : 1.5;
    let c = ~~(col(theme.kRedHot)), k = ~~(col(TFT_BLACK));
    let o = big ? 3.0 : 2.0;                             
    if (gRingsUnder(~~(px - a), ~~(py - a), ~~(px + a), ~~(py + a))) {
        spr.drawWideLine(px - a - o, Y(py), px + a + o, Y(py), t + 2.0 * o, k, k);
        spr.drawWideLine(px, Y(py - a - o), px, Y(py + a + o), t + 2.0 * o, k, k);
    }
    spr.drawWideLine(px - a, Y(py), px + a, Y(py), t, c, fillAt(cy));
    spr.drawWideLine(px, Y(py - a), px, Y(py + a), t, c, fillAt(cy));
}
function gEllipse(cx, cy, rx, ry, c) {
    spr.drawEllipse(cx, Y(cy), ~~rx, ~~ry, c);
}
function gDial(cx, cy, ts, big) {
    let lat = s_v[V_LAT], lon = s_v[V_LONG];
    let ang = atan2f(lat, lon);                            
    let grid = ~~(col(theme.kWire));
    let ex = ~~(~~(s_gRx * 1.3)), ey = ~~(~~(s_gRy * 1.3));
    spr.drawFastHLine(cx - ex, Y(cy), 2 * ex + 1, grid);
    spr.drawFastVLine(cx, Y(cy - ey), 2 * ey + 1, grid);
    gEllipse(cx, cy, s_gRx * 0.5, s_gRy * 0.5, grid);       
    let red = ~~(col(theme.kRedDeep));                      
    gEllipse(cx, cy, s_gRx, s_gRy, red);
    gEllipse(cx, cy, s_gRx - 1, s_gRy - 1, red);
    
    let step = 6.2831853 / kGSeg;
    for (let k = ~~(0); k < kGSeg; k++) {
        let k2 = ~~((k + 1) % kGSeg);
        let p1 = s_gPeak[k], p2 = s_gPeak[k2];
        gMap(p1 * sinf(k * step), p1 * cosf(k * step), cx, cy);
        let x1 = s_gMx, y1 = s_gMy;
        gMap(p2 * sinf(k2 * step), p2 * cosf(k2 * step), cx, cy);
        let x2 = s_gMx, y2 = s_gMy;
        spr.drawLine(~~x1, Y(y1), ~~x2, Y(y2), col(theme.kRedDim));
    }
    
    let force = clamp01(gUse(lat, lon));
    let t0 = ~~(big ? 3 : 2), t1 = ~~(big ? 8 : 5);
    for (let k = ~~(0); k < kGSeg; k++) {
        let a = k * step;
        let d = cosf(a - ang);
        let glow = d > 0.0 ? force * d * d * d * d : 0.0;
        let c = ~~(blend(theme.kDotOff, theme.kRedHot, glow));
        let ex0 = sinf(a) * s_gRx * ts, ey0 = cosf(a) * s_gRy * ts;
        let n = sqrtf(ex0 * ex0 + ey0 * ey0);
        let ux = n > 0 ? ex0 / n : 0, uy = n > 0 ? ey0 / n : 0;
        spr.drawWideLine(cx + ex0 + ux * t0, Y(cy - ey0 - uy * t0), cx + ex0 + ux * t1, Y(cy - ey0 - uy * t1),
                         big ? 2.5 : 2.0, col(c), fillAt(cy));
    }
    gDot(cx, cy, big);
}
function gateStep(e0, e1, x) { let t = clamp01((x - e0) / (e1 - e0)); return t * t * (3.0 - 2.0 * t); }
function gUseNow() { return gUse(s_v[V_LAT], s_v[V_LONG]); }
function gWarnOn() { return gUseNow() > 0.4; }
let s_rgOn = false, s_rgOver = false;
let s_rgIn = 2.0, s_rgG = 0.0, s_rgUx = 0.0, s_rgUy = 0.0, s_rgCx = 0.0, s_rgCy = 0.0;
function gRingI(xn, yn, rho) {
    if (rho < s_rgIn || rho > 1.45) return 0.0;
    let cs = rho > 1e-3 ? (xn * s_rgUx + yn * s_rgUy) / rho : 0.0;
    if (cs <= 0.0) return 0.0;
    let dir = cs * cs; dir *= dir;                             
    let rad = clamp01((rho - s_rgIn) / (1.45 - s_rgIn + 1e-3));
    rad = rad * rad;                                             
    return (s_rgOver ? 1.0 : s_rgG) * dir * (0.15 + 0.85 * rad) * (s_rgOver ? 1.6 : 1.0);
}
function gRingsAt(px, py) {                   
    if (!s_rgOn) return false;
    let xn = (px - s_rgCx) / s_gRx, yn = (py - s_rgCy) / s_gRy;
    return gRingI(xn, yn, sqrtf(xn * xn + yn * yn)) > 0.12;
}
function gRingsUnder(x0, y0, x1, y1) {    
    return gRingsAt(x0, y0) || gRingsAt(x1, y0) || gRingsAt(x0, y1) || gRingsAt(x1, y1) ||
           gRingsAt(0.5 * (x0 + x1), 0.5 * (y0 + y1));
}
function gGlow(x, y, w, h, hero) {
    s_rgOn = false;
    let use = gUseNow();
    if (use <= 0.4) return;
    let g = clamp01((use - 0.4) / 0.6);                  
    g = g * g * (3.0 - 2.0 * g);
    let over = use > 1.0;
    let flash = ((~~(s_now / 62)) & 1) != 0;
    
    let lat = s_v[V_LAT], lon = s_v[V_LONG];
    let ux = lat / vehicle.kGLimLat, uy = -lon / gLimLon(lon);
    let un = sqrtf(ux * ux + uy * uy);
    if (un < 1e-3) return;
    ux /= un; uy /= un;
    let cx = x + 0.5 * w, cy = y + 0.5 * h, rx = s_gRx, ry = s_gRy;
    let kOut = 1.45;                                
    let rIn = over ? 0.2 : kOut - (0.35 + 0.95 * g);    
    if (rIn < 0.0) rIn = 0.0;
    s_rgOn = true; s_rgOver = over; s_rgIn = rIn; s_rgG = g; s_rgUx = ux; s_rgUy = uy; s_rgCx = cx; s_rgCy = cy;
    let rr = 0.5 * (rx + ry);
    let Ppx = ~~(hero ? 22 : (h < 56 ? 12 : 17)), ONpx = ~~(hero ? 13 : (h < 56 ? 7 : 10));   
    let P = Ppx / rr, ON = ONpx / rr;
    let ph = +((~~(s_now / 30)) % Ppx) / rr;             
    let B = ~~(4);                                         
    let ya = ~~(y + 2 > s_bandY ? y + 2 : s_bandY);
    let yb = ~~(y + h - 2 < s_bandY + theme.kBandH ? y + h - 2 : s_bandY + theme.kBandH);
    for (let yy = ~~(ya); yy < yb; yy++) {
        let dn = (yy + 0.5 - cy) / ry, dn2 = dn * dn;
        let d = ~~(yy - y); if (y + h - 1 - yy < d) d = y + h - 1 - yy;
        let ins = ~~(cornerInset(d));
        let x0 = ~~(x + 2 + ins), x1 = ~~(x + w - 2 - ins);
        let runX = ~~(-1); let runC = ~~(0);
        for (let xx = ~~(x0); xx < x1; xx += B) {
            let xe = ~~(xx + B < x1 ? xx + B : x1);
            let xn = (0.5 * (xx + xe) - cx) / rx;
            let r2 = xn * xn + dn2, dot = xn * ux + dn * uy;
            let c = ~~(0); let on = false;
            
            
            if (r2 >= rIn * rIn && r2 <= kOut * kOut && dot > 0.0 && dot * dot > 0.27 * r2) {
                let rho = sqrtf(r2);
                let m = fmodf(kOut - rho + ph, P);         
                if (m < ON) {
                    let a = gRingI(xn, dn, rho);
                    if (a > 0.12) {
                        on = true;
                        if (over) c = a > 0.5 ? (flash ? theme.kRedHot : theme.kRed) : theme.kRedDeep;
                        else      c = a > 0.6 ? theme.kRedHot : (a > 0.3 ? theme.kRed : theme.kRedDeep);
                    }
                }
            }
            if (on && runX >= 0 && c == runC) continue;      
            if (runX >= 0) spr.drawFastHLine(runX, yy - s_bandY, xx - runX, col(runC));
            runX = on ? xx : -1; runC = c;
        }
        if (runX >= 0) spr.drawFastHLine(runX, yy - s_bandY, x1 - runX, col(runC));
    }
}
function txtOut(s, x, y, datum, f, c, th) {
    useFont(f);
    {   
        let tw = ~~(spr.textWidth(s)), th2 = ~~(spr.fontHeight());
        let bx = ~~(x), by = ~~(y);
        if (datum == TR_DATUM || datum == MR_DATUM || datum == BR_DATUM) bx = x - tw;
        else if (datum == TC_DATUM || datum == MC_DATUM || datum == BC_DATUM) bx = x - ~~(tw / 2);
        if (datum == BL_DATUM || datum == BR_DATUM || datum == BC_DATUM) by = y - th2;
        else if (datum == ML_DATUM || datum == MR_DATUM || datum == MC_DATUM) by = y - ~~(th2 / 2);
        if (!gRingsUnder(bx, by, bx + tw, by + th2)) { txt(s, x, y, datum, f, c); return; }
    }
    txtOutline(s, x, y, datum, f, c, th);
}
function txtOutline(s, x, y, datum, f, c, th) {
    useFont(f);
    spr.setTextDatum(datum);
    let k = ~~(blend(fillAt(y), TFT_BLACK, s_alpha));
    spr.setTextColor(k, k, false);
    for (let r = ~~(1); r <= th; r++)
        for (let ox = ~~(-1); ox <= 1; ox++)
            for (let oy = ~~(-1); oy <= 1; oy++)
                if (ox != 0 || oy != 0) spr.drawString(s, x + ox * r, Y(y + oy * r));
    spr.setTextColor(blend(k, c, s_alpha), k, false);
    spr.drawString(s, x, Y(y));
}
function wGForce(x, y, w, h) {
    let b = "";                                              
    let lat = s_v[V_LAT], lon = s_v[V_LONG];
    let mag = sqrtf(lat * lat + lon * lon);
    let over = gUse(lat, lon) > 1.0;
    let dot = ~~(over ? theme.kSevCrit : s_cDim);
    let hero = w > 150 && h > 120;
    let compact = h < 56;
    
    
    let tk = ~~(hero ? 8 : 5);
    s_gRx = 0.5 * w + 4.0;
    s_gRy = 0.5 * h + 4.0;
    let ts = 1.41421 * fminf((0.5 * w - tk - 5) / s_gRx, (0.5 * h - tk - 5) / s_gRy);
    s_gX0 = x; s_gY0 = y; s_gX1 = x + w; s_gY1 = y + h;
    gGlow(x, y, w, h, hero);                                 
    gDial(x + ~~(w / 2), y + ~~(h / 2), ts, hero);
    if (compact) {                                           
        b = __snprintf( (40), w >= 100 ? (s_gLatOnly ? "NC %.2f" : "G %.2f") : "%.2f", mag);
        txtOut(b, x + w - theme.kPadX, y + h - 4, BR_DATUM, FONT_LABEL, s_cInk, 1);
        gDot(x + ~~(w / 2), y + ~~(h / 2), false);
        return;
    }
    if (s_gLatOnly) b = __snprintf( (40), hero ? "G-FORCE " + DOT + " NC GRADE" : (w >= 90 ? "G-FORCE " + DOT + " NC" : "G NC"));
    else            b = __snprintf( (40), w >= 70 ? "G-FORCE" : "G");
    header(x, y, w, b, dot);
    
    
    b = __snprintf( (40), "%.2f", mag);
    let f = hero ? FONT_HERO : (w >= 80 ? FONT_TITLE : FONT_VALUE);
    txtOut(b, x + theme.kPadX - 1, y + h - (hero ? 10 : 6), BL_DATUM, f, over ? theme.kSevCrit : theme.kOrange, hero ? 3 : 2);
    if (hero) {
        let pk = 0.0;
        for (let k = ~~(0); k < kGSeg; k++) if (s_gPeak[k] > pk) pk = s_gPeak[k];
        b = __snprintf( (40), "PEAK %.2f", pk);
        txt(b, x + w - theme.kPadX, y + h - 12, BR_DATUM, FONT_LABEL, s_cLab);
    }
    gDot(x + ~~(w / 2), y + ~~(h / 2), hero);                         
}
let s_altBuf = "";
function altText(m) {
    if (fabsf(m) < 999.5) s_altBuf = __snprintf( (16), "%d M", ~~lroundf(m));
    else                   s_altBuf = __snprintf( (16), "%.2f KM", m / 1000.0);
    return s_altBuf;
}
function slpTag() {
    switch (settings.value(S_SLPSRC)) {
        case SLP_HOME: return "HOME";  case SLP_TRIM: return "TRIM";  case SLP_CONSOLE: return "SET";  default: return "STD";
    }
}
function wAlt(x, y, w, h) {
    let b = "";
    let compact = h < 56;                                   
    if (!D.baroOk) {                                         
        if (compact) { txt("ALT", x + theme.kPadX, y + (h - 9) / 2, ML_DATUM, FONT_LABEL, s_cLab);
                       txt("--", x + w - theme.kPadX, y + (h - 9) / 2 + 1, MR_DATUM, FONT_VALUE, s_cDim); return; }
        header(x, y, w, "ALTITUDE", s_cDim);
        txt("--", x + theme.kPadX - 1, y + h - 7, BL_DATUM, FONT_VALUE, s_cDim);
        return;
    }
    b = __snprintf( (24), "%s", altText(s_alt));
    let trend = s_altRate > 0.4 ? "CLIMBING" : (s_altRate < -0.4 ? "DESCENDING" : "LEVEL");
    if (compact) {
        txt("ALT", x + theme.kPadX, y + (h - 9) / 2, ML_DATUM, FONT_LABEL, s_cLab);
        txt(b, x + w - theme.kPadX, y + (h - 9) / 2 + 1, MR_DATUM, FONT_VALUE, s_cInk);
        return;
    }
    let hd = "";
    if (w >= 120) hd = __snprintf( (32), "ALTITUDE " + DOT + " %s", trend);
    else          hd = __snprintf( (32), "ALT " + DOT + " %s", s_altRate > 0.4 ? "UP" : (s_altRate < -0.4 ? "DOWN" : "LEVEL"));
    header(x, y, w, hd, s_cDim);
    
    
    let km = fabsf(s_alt) >= 999.5;
    if (km) b = __snprintf( (24), "%.2f", s_alt / 1000.0);
    else    b = __snprintf( (24), "%d", ~~lroundf(s_alt));
    let f = w >= 80 ? FONT_TITLE : FONT_VALUE;
    let bx = ~~(x + theme.kPadX - 1), by = ~~(y + h - 6);
    txt(b, bx, by, BL_DATUM, f, s_cInk);
    let ux = ~~(bx + txtW(b, f) + 3);
    txt(km ? "KM" : "M", ux, by, BL_DATUM, FONT_LABEL, s_cLab);
    if (settings.value(S_SLPSRC) != SLP_STD) {              
        hd = __snprintf( (32), DOT + " %s", slpTag());
        txt(hd, ux + txtW(km ? "KM" : "M", FONT_LABEL) + 4, by, BL_DATUM, FONT_LABEL, s_cDim);
    }
    if (h >= 70 && w >= 100) {
        let lo = 1e9, hi = -1e9;
        for (let k = ~~(0); k < kSpark; k++) { lo = fminf(lo, s_spark[W_ALT][k]); hi = fmaxf(hi, s_spark[W_ALT][k]); }
        if (hi - lo < 5.0) { let c = 0.5 * (hi + lo); lo = c - 2.5; hi = c + 2.5; }
        sparkBars(W_ALT, x + w - theme.kPadX, y + h - 8, lo, hi);
    }
}
function gradeAlt(x, y, w, h, hero) {
    if (!D.baroOk || h < 60) return;
    let b = "";
    b = __snprintf( (24), "ALT %s", altText(s_alt));
    if (hero) txt(b, x + w - theme.kPadX, y + h - 12, BR_DATUM, FONT_LABEL, s_cLab);   
    else      txt(b, x + w - theme.kPadX, y + h - 26, BR_DATUM, FONT_LABEL, s_cLab);   
}
function wIncline(x, y, w, h) {
    let b = "";
    if (!I.gradeOk) {                                        
        let cmp = h < 56;
        if (cmp) {
            let wide = txtW("GRADE " + DOT + " NO SPEED", FONT_LABEL) <= w - 2 * theme.kPadX;   
            txt(wide ? "GRADE " + DOT + " NO SPEED" : "GRADE", x + theme.kPadX, y + (h - 9) / 2, ML_DATUM, FONT_LABEL, s_cLab);
            if (wide) return;
            txt("--", x + w - theme.kPadX, y + (h - 9) / 2 + 1, MR_DATUM, FONT_VALUE, s_cDim);
            return;
        }
        let fits = txtW("GRADE " + DOT + " NO SPEED", FONT_LABEL) <= w - 2 * theme.kPadX - 8;   
        header(x, y, w, fits ? "GRADE " + DOT + " NO SPEED" : "GRADE", s_cDim);
        let big = w > 150 && h > 120;
        txt("--", x + theme.kPadX - 1, y + h - (big ? 10 : 7), BL_DATUM, big ? FONT_HERO : FONT_VALUE, s_cDim);
        gradeAlt(x, y, w, h, big);
        return;
    }
    let rad = atanf(s_v[V_GRADE] / 100.0);
    let deg = rad * 57.29578;
    let vis = rad * 2.5;                                  
    if (vis > 0.5) vis = 0.5;
    if (vis < -0.5) vis = -0.5;
    let tn = tanf(vis);
    let compact = h < 56;
    let hero = w > 150 && h > 120;
    let cx = ~~(x + ~~(w / 2));
    let cyL = ~~(y + (compact ? h - 9 : ~~(h * 0.58)));       
    let glow = ~~(~~(h * 0.8));
    let sky = ~~(s_cFill);
    for (let xx = ~~(x + 1); xx < x + w - 1; xx++) {
        let d = ~~(xx - x); if (x + w - 1 - xx < d) d = x + w - 1 - xx;
        let ins = ~~(cornerInset(d));
        let top = ~~(y + 1 + ins), bot = ~~(y + h - 1 - ins);
        let ly = ~~(~~(cyL - (xx - cx) * tn));
        if (ly < top) ly = top;
        if (ly > bot) ly = bot;
        let ys = ~~(top);                                        
        if (s_bandY > top) ys = top + (s_bandY - top) / 3 * 3;
        for (let yy = ~~(ys); yy < ly && yy < s_bandY + theme.kBandH; yy += 3) {   
            let ye = ~~(yy + 3 < ly ? yy + 3 : ly);
            if (ye <= s_bandY) continue;
            let t = clamp01(1.0 - (ly - yy) / +glow);
            vrun(xx, yy, ye, col(blend(sky, theme.kRedDeep, t * t)));
        }
        vrun(xx, ly, bot, col(theme.kSurfaceLo));            
    }
    let x0 = x + 1, x1 = x + w - 2;
    spr.drawWideLine(x0, Y(cyL + (cx - x0) * tn), x1, Y(cyL - (x1 - cx) * tn), hero ? 3.0 : 2.0, col(theme.kRed), theme.kSurfaceLo);
    if (fabsf(deg) < 0.05) b = __snprintf( (24), "0.0" + DEG);
    else if (fabsf(deg) < 10.0) b = __snprintf( (24), "%+.1f" + DEG, deg);
    else b = __snprintf( (24), "%+d" + DEG, ~~lroundf(deg));
    let ink = ~~(fabsf(deg) > 6.0 ? theme.kSevAdv : s_cInk);
    if (compact && w < 100) {                                
        txt(b, x + theme.kPadX - 1, y + 5, TL_DATUM, FONT_VALUE, ink);
        return;
    }
    if (compact) {
        txt("GRADE", x + theme.kPadX, y + (h - 9) / 2, ML_DATUM, FONT_LABEL, s_cLab);
        txt(b, x + w - theme.kPadX, y + (h - 9) / 2 + 1, MR_DATUM, FONT_VALUE, ink);
        return;
    }
    let st = "GRADE " + DOT + " FLAT";
    if (deg > 2.0)  st = "GRADE " + DOT + " CLIMB";
    if (deg < -2.0) st = "GRADE " + DOT + " DESCENT";
    header(x, y, w, txtW(st, FONT_LABEL) > w - 2 * theme.kPadX - 8 ? (deg > 2.0 ? "CLIMB" : (deg < -2.0 ? "DESCENT" : "GRADE")) : st,
           fabsf(deg) > 6.0 ? theme.kSevAdv : s_cDim);
    {   
        let nf = hero ? FONT_HERO : FONT_VALUE;
        let nx = ~~(x + theme.kPadX - 1), ny = ~~(y + h - (hero ? 10 : 7));
        let tw = ~~(txtW(b, nf)), th = ~~(spr.fontHeight());
        let lyL = cyL - (nx - cx) * tn, lyR = cyL - (nx + tw - cx) * tn;
        if (ny - th < fmaxf(lyL, lyR) + 3.0) txtOutline(b, nx, ny, BL_DATUM, nf, ink, hero ? 2 : 1);
        else txt(b, nx, ny, BL_DATUM, nf, ink);
    }
    gradeAlt(x, y, w, h, hero);
}
function wPower(x, y, w, h) {
    let b = "";
    let hp = 2.0 * lroundf(s_v[V_HP] * 0.5);            
    let f = clamp01(hp / vehicle.kRatedHp);
    let compact = h < 56, hero = w > 150 && h > 120;
    let L = ~~(x + 1), R = ~~(x + w - 1);
    let fx = ~~(L + ~~lroundf(f * (R - L)));                  
    let glow = ~~(~~(w * 0.75));                             
    let sky = ~~(s_cFill);
    let hot = ~~(f > 0.7 ? theme.kRedHot : theme.kRed);
    for (let xx = ~~(L); xx < R; xx++) {
        let d = ~~(xx - x); if (x + w - 1 - xx < d) d = x + w - 1 - xx;
        let ins = ~~(cornerInset(d));
        let top = ~~(y + 1 + ins), bot = ~~(y + h - 1 - ins);
        if (xx < fx) {
            let t = clamp01(1.0 - (fx - xx) / +glow);
            t = t * t;                                       
            let c = ~~(t < 0.5 ? blend(sky, theme.kRedDeep, t * 2.0) : blend(theme.kRedDeep, hot, (t - 0.5) * 2.0));
            vrun(xx, top, bot, col(c));
        } else vrun(xx, top, bot, col(theme.kSurfaceLo));
    }
    if (f > 0.005) {                                        
        let fw = ~~(hero ? 4 : 3);
        for (let k = ~~(0); k < fw && fx - k > L; k++) {
            let d = ~~(fx - k - x); if (x + w - 1 - (fx - k) < d) d = x + w - 1 - (fx - k);
            let ins = ~~(cornerInset(d));
            vrun(fx - k, y + 1 + ins, y + h - 1 - ins, col(hot));
        }
    }
    b = __snprintf( (8), "%d", ~~lroundf(hp));
    if (compact) {
        txtOutline("BHP", x + theme.kPadX, y + ~~(h / 2), ML_DATUM, FONT_LABEL, s_cLab, 1);   
        txtOutline(b, x + w - theme.kPadX, y + ~~(h / 2) + 1, MR_DATUM, FONT_TITLE, s_cInk, 1);   
        return;
    }
    let hd = "";
    hd = __snprintf( (24), w >= 100 ? "BHP " + DOT + " OF %d" : "BHP", ~~lroundf(vehicle.kRatedHp));
    txtOutline(hd, x + theme.kPadX, y + theme.kPadY, TL_DATUM, FONT_LABEL, s_cLab, 1);   
    spr.fillCircle(x + w - 9, Y(y + 10), 2, col(s_cDim));
    let nf = (hero || w >= 80) && h >= 64 ? FONT_HERO : FONT_TITLE;   
    txtOutline(b, x + w - theme.kPadX, y + h - 6, BR_DATUM, nf, s_cInk, 2);   
}
function ectColor(c) {
    if (c >= vehicle.kCoolantCritC) return theme.kSevCrit;
    if (c >= vehicle.kCoolantWarnC) return theme.kSevWarn;
    if (c < vehicle.kEctIceOffC) {                         
        let t = clamp01((c - vehicle.kEctIceFullC) / (vehicle.kEctIceOffC - vehicle.kEctIceFullC));
        return blend(theme.kIce, s_cSeg, t);
    }
    return s_cSeg;
}
function ectInk(c) {                            
    if (c >= vehicle.kCoolantWarnC) return ectColor(c);
    let t = clamp01((c - vehicle.kEctIceFullC) / (vehicle.kEctIceOffC - vehicle.kEctIceFullC));
    return t < 1.0 ? blend(theme.kIce, s_cInk, t) : s_cInk;
}
let s_trLab = "ECT";
let s_cabLab = "";
let s_trV = 0, s_trLo = 0, s_trHi = 1;
let s_trC = ~~(0), s_trI = ~~(0);
function tempRow(r) {
    s_trLab = "ECT"; s_trV = s_v[V_ECT]; s_trLo = 40; s_trHi = 120; s_trC = ectColor(s_trV); s_trI = ectInk(s_trV);
    if (r == 1) { s_trLab = "IAT";   s_trV = s_v[V_IAT];  s_trLo = 0;  s_trHi = 80; s_trC = s_trV > vehicle.kIatWarnC ? theme.kSevAdv : s_cSeg; }
    if (r == 2) { s_trLab = "CABIN"; s_trV = s_v[V_CAB];  s_trLo = 10; s_trHi = 60; s_trC = s_cSeg;
                  
                  
                  if (D.hasHumidity && isfinite(D.humidityPct)) {
                      s_cabLab = __snprintf( (24), "CABIN " + DOT + " %d%%", ~~lroundf(D.humidityPct));
                      s_trLab = s_cabLab;
                  } }
    if (r == 3) { s_trLab = "VOLT";  s_trV = s_v[V_VOLT]; s_trLo = 11; s_trHi = 15;
                  s_trC = (s_trV < vehicle.kVoltLowRunning && I.running) || s_trV > vehicle.kVoltHigh ? theme.kSevWarn : s_cSeg; }
    if (r != 0) s_trI = (s_trC == s_cSeg || s_trC == theme.kCold) ? s_cInk : s_trC;
}
function wTemps(x, y, w, h) {
    let b = "";
    let ect = s_v[V_ECT];
    let dot = ~~(ect >= vehicle.kCoolantWarnC ? ectColor(ect) : (I.warmth < 1.0 ? theme.kCold : s_cDim));
    if (h < 56) {
        b = __snprintf( (24), "%d" + DEG, ~~ect);
        txt("ECT", x + theme.kPadX, y + ~~(h / 2), ML_DATUM, FONT_LABEL, s_cLab);
        txt(b, x + w - theme.kPadX, y + ~~(h / 2) + 1, MR_DATUM, FONT_VALUE, ectInk(ect));
        return;
    }
    if (w < 100) {                                           
        header(x, y, w, "ECT", dot);
        b = __snprintf( (24), "%d" + DEG, ~~ect);
        txt(b, x + theme.kPadX - 1, y + h - 16, BL_DATUM, FONT_TITLE, ectInk(ect));
        segBar(x + theme.kPadX, y + h - 11, 8, 5, 3, 2, (ect - 40) / 80.0, ectColor(ect));
        return;
    }
    if (h < 120) {                                           
        spr.fillCircle(x + w - 9, Y(y + 10), 2, col(dot));
        let cw = ~~((w - 2 * theme.kPadX) / 4);
        /*static hoisted*/          
        for (let c = ~~(0); c < 4; c++) {
            let r = ~~(kCol[c]);
            tempRow(r);
            let cx = ~~(x + theme.kPadX + c * cw);
            if (r == 3) b = __snprintf( (24), "%.1f", s_trV);
            else        b = __snprintf( (24), "%d" + DEG, ~~s_trV);
            txt(r == 2 ? "CABIN" : s_trLab, cx, y + theme.kPadY, TL_DATUM, FONT_LABEL, s_cLab);
            txt(b, cx - 1, y + 42, BL_DATUM, FONT_TITLE, s_trI);
            segBar(cx, y + h - 13, 7, 5, 4, 2, (s_trV - s_trLo) / (s_trHi - s_trLo), s_trC);
            if (r == 2 && D.hasHumidity && isfinite(D.humidityPct)) {   
                b = __snprintf( (24), "%d%%", ~~lroundf(D.humidityPct));
                txt(b, cx + txtW("CABIN", FONT_LABEL) + 4, y + theme.kPadY, TL_DATUM, FONT_LABEL, theme.kOrange);
            }
        }
        return;
    }
    let st = ect >= vehicle.kCoolantWarnC ? "HOT" : (I.warmth < 1.0 ? "WARMING" : "OK");
    b = __snprintf( (24), "TEMPS " + DOT + " %s", st);
    header(x, y, w, b, dot);
    let ry = ~~(y + 28);
    for (let r = ~~(0); r < 4; r++) {
        tempRow(r);
        if (r == 3) b = __snprintf( (24), "%.1f", s_trV);
        else        b = __snprintf( (24), "%d" + DEG, ~~s_trV);
        txt(s_trLab, x + theme.kPadX, ry, TL_DATUM, FONT_LABEL, s_cLab);
        txt(b, x + w - theme.kPadX, ry - 3, TR_DATUM, FONT_TITLE, s_trI);
        segBar(x + theme.kPadX, ry + 17, 16, 9, 5, 2, (s_trV - s_trLo) / (s_trHi - s_trLo), s_trC);
        ry += 31;
    }
    if (I.warmth < 1.0) {                                   
        txt("WARM-UP", x + theme.kPadX, y + h - 10, ML_DATUM, FONT_LABEL, s_cLab);
        dotRow(x + 70, y + h - 10, 8, 2, 9, ~~(I.warmth * 8.0), theme.kOrange);
    }
}
function wNotes(x, y, w, h) {
    let b = "";
    let hdr = h >= 56;
    let rowH = ~~(notesRowH(w, h));
    let f = w > 180 ? FONT_TEXT : FONT_LABEL;
    if (hdr) {
        b = __snprintf( (24), "NOTES " + DOT + " %02d", s_noteN);
        header(x, y, w, b, sevColor(s_noteSev));
    }
    let top = ~~(y + (hdr ? 22 : 4));
    let bodyH = ~~(notesBody(h));
    if (s_noteN == 0) { txt("ALL CLEAR", x + theme.kPadX, top + ~~(rowH / 2), ML_DATUM, FONT_LABEL, s_cLab); return; }
    let over = ~~(s_noteN * rowH - bodyH);
    let off = ~~(scrollOffset(over));
    if (clipBox(x + 1, top, w - 2, bodyH)) {
        for (let r = ~~(0); r < s_noteN; r++) {
            let ry = ~~(top + r * rowH - off);
            if (ry + rowH < top || ry > top + bodyH) continue;
            let m = ~~(s_notes[r]);
            let c = ~~(sevColor(I.msgs[m].sev));
            if (I.msgs[m].acked) c = blend(s_cFill, c, 0.45);     
            spr.fillRect(x + theme.kPadX, Y(ry + 3), 3, rowH - 6, col(c));
            txt(I.msgs[m].text, x + theme.kPadX + 8, ry + ~~(rowH / 2) + 1, ML_DATUM, f,
                I.msgs[m].sev >= SEV_WARN ? c : theme.kAmber);   
        }
        restoreClip();
    }
    if (over > 0) {                                          
        let track = ~~(bodyH - 4), pip = ~~(track * bodyH / (s_noteN * rowH));
        let py = ~~(top + 2 + (track - pip) * off / over);
        spr.fillRect(x + w - 4, Y(py), 2, pip, col(s_cDim));
    }
}
function tile(i, x0, y0, tw, th, label, val, c) {
    let r = ~~(~~(i / 4)), cc = ~~(i % 4);
    let a = clamp01(s_alpha * 1.8 - (r + cc) * 0.12);    
    let cx = ~~(x0 + cc * tw), cy = ~~(y0 + r * th);
    let depth = ~~(blend(theme.kSurface, theme.kBg, r * 0.12));   
    let keep = s_alpha;
    spr.fillRoundRect(cx + 1, Y(cy + 1), tw - 2, th - 2, 4, blend(theme.kBg, depth, a));
    spr.drawRoundRect(cx + 1, Y(cy + 1), tw - 2, th - 2, 4, blend(theme.kBg, theme.kWire, a));
    let sf = ~~(s_cFill), sf2 = ~~(s_cFill2);
    s_cFill = depth; s_cFill2 = depth;
    s_alpha = a;
    txt(label, cx + 6, cy + 6, TL_DATUM, FONT_LABEL, theme.kLabel);
    txt(val, cx + tw - 7, cy + th - 6, BR_DATUM, FONT_VALUE, c);
    s_cFill = sf; s_cFill2 = sf2;
    s_alpha = keep;
}
function wEngine(x, y, w, h) {
    let b = "";
    let tw = ~~(~~(w / 4)), th = ~~(~~(h / 4));
    s_tileY = y; s_tileH = h;
    let T = ~~(theme.kAmber);
    b = __snprintf( (16), "%d", ~~D.rpm);           tile(0, x, y, tw, th, "RPM", b, T);
    b = __snprintf( (16), "%d", ~~D.speedKmh);      tile(1, x, y, tw, th, "KM/H", b, T);
    b = __snprintf( (16), "%d", ~~D.mapKpa);        tile(2, x, y, tw, th, "MAP KPA", b, T);
    b = __snprintf( (16), "%d%%", ~~D.loadPct);     tile(3, x, y, tw, th, "LOAD", b, T);
    b = __snprintf( (16), "%d%%", ~~D.throttlePct); tile(4, x, y, tw, th, "TPS", b, T);
    b = __snprintf( (16), "%.1f" + DEG, D.timingAdv);    tile(5, x, y, tw, th, "TIMING", b, D.timingAdv < vehicle.kKnockTimingDeg && D.loadPct > 60 ? theme.kSevWarn : T);
    b = __snprintf( (16), "%+.1f", D.stftPct);         tile(6, x, y, tw, th, "STFT", b, T);
    b = __snprintf( (16), "%+.1f", D.ltftPct);         tile(7, x, y, tw, th, "LTFT", b, fabsf(D.ltftPct) > 10 ? theme.kSevAdv : T);
    b = __snprintf( (16), "%.2f", D.o2UpV);            tile(8, x, y, tw, th, "O2 UP", b, T);
    b = __snprintf( (16), "%.2f", D.o2DownV);          tile(9, x, y, tw, th, "O2 DOWN", b, T);
    b = __snprintf( (16), "%d" + DEG, ~~D.coolantC);  tile(10, x, y, tw, th, "ECT", b, D.coolantC >= vehicle.kCoolantWarnC ? theme.kSevWarn : T);
    b = __snprintf( (16), "%d" + DEG, ~~D.iatC);      tile(11, x, y, tw, th, "IAT", b, T);
    b = __snprintf( (16), "%.1f", D.batteryV);         tile(12, x, y, tw, th, "VOLTS", b, T);
    if (I.lambdaEst > 9) b = __snprintf( (16), "CUT");
    else                 b = __snprintf( (16), "%.2f", I.lambdaEst);
    tile(13, x, y, tw, th, "LAMBDA~", b, T);
    b = __snprintf( (16), "%.1f", I.fuelLph);          tile(14, x, y, tw, th, "FUEL L/H", b, T);
    b = __snprintf( (16), "%d", ~~I.engineHp);      tile(15, x, y, tw, th, "POWER BHP", b, T);
}
function recCell(x, y, label, val) {
    txt(label, x, y, TL_DATUM, FONT_LABEL, s_cLab);
    txt(val, x - 1, y + 27, BL_DATUM, FONT_VALUE, s_cInk);
}
function wRec(x, y, w, h) {
    let b = "";
    let rec = R.active, have = R.run > 0;
    if (rec) { hatch(x + ~~(w / 2), y + 1, ~~(w / 2) - 1, 40, col(blend(s_cFill, s_cFill2, 0.25))); restoreClip(); }
    if (!R.fsOk)     b = __snprintf( (28), "RECORDER " + DOT + " NO STORAGE");
    else if (rec)    b = __snprintf( (28), "RUN " + DOT + " %04d", R.run);
    else if (have)   b = __snprintf( (28), "LAST RUN " + DOT + " %04d", R.run);
    else             b = __snprintf( (28), "RECORDER");
    header(x, y, w, b, rec ? theme.kSevCrit : s_cDim);
    let el = ~~(~~R.durationS);
    b = __snprintf( (28), "%02lu:%02lu", ~~(~~(el / 60)), ~~(el % 60));
    txt(rec ? "REC" : "READY", x + theme.kPadX - 1, y + 48, BL_DATUM, FONT_TITLE, s_cInk);
    txt(b, x + w - theme.kPadX, y + 48, BR_DATUM, FONT_TITLE, s_cInk);

    let cw = ~~((w - 2 * theme.kPadX) / 2), x0 = ~~(x + theme.kPadX), y0 = ~~(y + 58), rh = ~~(34);
    for (let k = ~~(0); k < 8; k++) {
        let lab = "";
        if (!have) b = __snprintf( (28), "--");
        switch (k) {
            case 0: lab = "TOP KM/H";   if (have) b = __snprintf( (28), "%d", ~~lroundf(R.peakKmh)); break;
            case 1: lab = "AVG KM/H";   if (have) b = __snprintf( (28), "%d", ~~lroundf(R.avgKmh)); break;
            case 2: lab = "DIST KM";    if (have) b = __snprintf( (28), "%.1f", R.distanceKm); break;
            case 3: lab = "PEAK BHP";   if (have) b = __snprintf( (28), "%d", ~~lroundf(R.peakHp)); break;
            case 4: lab = "CORNER G";   if (have) b = __snprintf( (28), "%.2f", R.peakLatG); break;
            case 5: lab = "0-100 S";    if (have) { if (R.best0100 > 0) b = __snprintf( (28), "%.1f", R.best0100); else b = __snprintf( (28), "--"); } break;
            case 6: lab = "ACCEL G";    if (have) b = __snprintf( (28), "%.2f", R.peakAccelG); break;
            default: lab = "BRAKE G";   if (have) b = __snprintf( (28), "%.2f", R.peakBrakeG); break;
        }
        recCell(x0 + (k % 2) * cw, y0 + (~~(k / 2)) * rh, lab, b);
    }
    txt(rec ? "A+B HOLD " + DOT + " STOP" : "A+B HOLD " + DOT + " REC", x + theme.kPadX, y + h - 11, ML_DATUM, FONT_LABEL, s_cLab);
    if (R.fsOk) { b = __snprintf( (28), "%luK FREE", ~~R.freeKB); txt(b, x + w - theme.kPadX, y + h - 11, MR_DATUM, FONT_LABEL, s_cDim); }
}
function wRecOpt(x, y, w, h) {
    let b = "";
    header(x, y, w, "OPTIONS", R.loopOn ? theme.kSevCrit : s_cDim);
    let foot = ~~(18), top = ~~(y + 24), rh = ~~((h - 24 - foot) / RO_COUNT);
    let sel = ~~(shell.recSel());
    let f1 = ~~(s_cFill), f2 = ~~(s_cFill2);
    for (let k = ~~(0); k < RO_COUNT; k++) {
        let ry = ~~(top + k * rh);
        let on = k == sel;
        let l1 = k == RO_START ? "RUN" : "SAVE LAST";
        let l2 = k == RO_START ? (R.active ? "STOP" : "START") : (k == RO_SAVE10 ? "10 MIN" : "20 MIN");
        if (on) {
            spr.fillRoundRect(x + 4, Y(ry), w - 8, rh - 4, 4, col(theme.kRed));
            s_cFill = theme.kRed; s_cFill2 = theme.kRed;             
        }
        let dim = k != RO_START && !R.loopOn;                         
        let c1 = ~~(on ? theme.kInk : s_cLab), c2 = ~~(on ? theme.kInk : (dim ? s_cDim : s_cInk));
        if (rh >= 46) {
            txt(l1, x + 10, ry + 5, TL_DATUM, FONT_LABEL, c1);
            let f = txtW(l2, FONT_TITLE) <= w - 20 ? FONT_TITLE : FONT_VALUE;
            txt(l2, x + 9, ry + rh - 9, BL_DATUM, f, c2);
        } else {                                                       
            txt(k == RO_START ? "RUN" : "SAVE", x + 10, ry + (rh - 4) / 2, ML_DATUM, FONT_LABEL, c1);
            txt(l2, x + w - 10, ry + (rh - 4) / 2 + 1, MR_DATUM, FONT_TEXT, c2);
        }
        s_cFill = f1; s_cFill2 = f2;
    }
    if (R.loopOn) {
        let s = ~~(R.loopS > 1200 ? 1200 : R.loopS);               
        b = __snprintf( (24), "LOOP %lu:%02lu", ~~(~~(s / 60)), ~~(s % 60));
    } else b = __snprintf( (24), "AUTO REC OFF");
    txt(b, x + theme.kPadX, y + h - 10, ML_DATUM, FONT_LABEL, R.loopOn ? s_cLab : s_cDim);
}
function wRetune(x, y, w, h) {
    let cols = ~~(16), rows = ~~(8), gx = ~~(x + 10), gy = ~~(y + 56), gw = ~~(w - 20), gh = ~~(h - 82);
    let cw = gw / +cols, ch = gh / +rows;
    let scan = ~~((~~(s_now / 120)) % cols);
    for (let r = ~~(0); r <= rows; r++) spr.drawFastHLine(gx, Y(gy + ~~(r * ch)), gw, col(theme.kWire));
    for (let c = ~~(0); c <= cols; c++) spr.drawFastVLine(gx + ~~(c * cw), Y(gy), gh, col(theme.kWire));
    spr.drawRect(gx + ~~(scan * cw), Y(gy), ~~cw + 1, gh + 1, col(theme.kRedDim));
    header(x, y, w, "REMAP " + DOT + " OFFLINE", theme.kSevAdv);
    txt("REMAP", x + theme.kPadX - 1, y + 46, BL_DATUM, FONT_TITLE, s_cInk);
    txt("LIVE ECU MAPS OVER OBD", x + w - theme.kPadX, y + 43, BR_DATUM, FONT_LABEL, s_cLab);
    txt("NOT YET " + DOT + " COMING WITH THE L SWAP", x + theme.kPadX, y + h - 12, ML_DATUM, FONT_LABEL, s_cLab);
}
let s_tx = 0, s_ty = 0, s_tw = 0, s_th = 0;
function tweenRect(i, tt) {
    let e = tt <= 0.0 ? 0.0 : easeOutBack(tt);
    s_tx = lerpf(s_bricks[i].fx, s_bricks[i].tx, e); s_ty = lerpf(s_bricks[i].fy, s_bricks[i].ty, e);
    s_tw = lerpf(s_bricks[i].fw, s_bricks[i].tw, e); s_th = lerpf(s_bricks[i].fh, s_bricks[i].th, e);
}
function resolvePalette(i) {
    let lt = s_bricks[i].lit, lg = s_bricks[i].light;
    let a = ~~(s_bricks[i].prevStyle), b = ~~(s_bricks[i].style);
    s_cFill   = blend(theme.kBg, blend(role(a, R_FILL),   role(b, R_FILL),   lt), lg);
    s_cFill2  = blend(theme.kBg, blend(role(a, R_FILL2),  role(b, R_FILL2),  lt), lg);
    s_cBorder = blend(theme.kWireHi, blend(role(a, R_BORDER), role(b, R_BORDER), lt), lg);   
    s_cInk    = blend(role(a, R_INK), role(b, R_INK), lt);
    s_cLab    = blend(role(a, R_LAB), role(b, R_LAB), lt);
    s_cDim    = blend(role(a, R_DIM), role(b, R_DIM), lt);
    s_cSeg    = blend(role(a, R_SEG), role(b, R_SEG), lt);
}
let s_flyMs = ~~(theme.kMoveMs);
let s_revealSlow = 1.0;
function elapsed(i) { return ~~(s_now - s_bricks[i].t0) - s_bricks[i].delay; }
let s_spanX0 = ~~(0), s_spanX1 = ~~(theme.kScreenW);
let kPtMax = ~~(900), kPtBlock = ~~(2);
let s_ptX = __arr(kPtMax, 0), s_ptY = __arr(kPtMax, 0);
let s_ptC = __arr(kPtMax, 0);
let s_ptA = __arr(kMaxBricks, 0), s_ptB = __arr(kMaxBricks, 0);
function ptHash(i, k) {                        
    let a = ~~((i * 73 + k * 151 + 17) % 997), b = ~~((i * 37 + k * 53 + 11) % 991);
    return (a * b) % 1000;
}
function computeParticles() {
    let n = ~~(0);
    for (let i = ~~(0); i < s_brickCount; i++) {
        s_ptA[i] = n; s_ptB[i] = n;
        let el = ~~(elapsed(i));
        if (!s_bricks[i].moving || el < 0) continue;
        let t = el / +s_flyMs;
        if (t > 1.0) t = 1.0;
        let tw = s_bricks[i].tw, th = s_bricks[i].th;
        let pitch = ~~(~~ceilf(sqrtf(tw * th / 220.0)));     
        if (pitch < 8) pitch = 8;
        let cols = ~~(~~(tw / pitch)), rows = ~~(~~(th / pitch));
        if (cols < 1) cols = 1;
        if (rows < 1) rows = 1;
        let st = ~~(s_bricks[i].style);
        
        let edge0 = ~~(st == STYLE_CORAL ? theme.kCoral : role(st, R_INK));
        let body0 = ~~(st == STYLE_CORAL ? theme.kCoralDeep : blend(role(st, R_FILL), role(st, R_INK), 0.30));
        let glow = 0.45 + 0.55 * t * t;
        let edge = ~~(blend(theme.kBg, edge0, glow)), body = ~~(blend(theme.kBg, body0, glow));
        let morph = s_bricks[i].morph != 0;
        for (let gy = ~~(0); gy < rows && n < kPtMax; gy++) {
            for (let gx = ~~(0); gx < cols && n < kPtMax; gx++) {
                let pid = ~~(i * 389 + gy * cols + gx);
                let u = (gx + 0.5) / cols, v = (gy + 0.5) / rows;
                let dx = s_bricks[i].tx + u * tw, dy = s_bricks[i].ty + v * th;
                let sx = dx + (ptHash(pid, 0) - 500) * 0.032;   
                let sy = dy + (ptHash(pid, 1) - 500) * 0.032;
                if (morph) { sx = s_bricks[i].fx + u * s_bricks[i].fw; sy = s_bricks[i].fy + v * s_bricks[i].fh; }
                let d = ptHash(pid, 2) * 0.00025;               
                let e = clamp01((t - d) / 0.75); e = e * e * (3.0 - 2.0 * e);   
                let wob = 4.0 * e * (1.0 - e) * (ptHash(pid, 3) - 500) * 0.008;  
                let px = ~~(~~(sx + (dx - sx) * e + wob)), py = ~~(~~(sy + (dy - sy) * e - wob * 0.6));
                s_ptX[n] = ~~(px & ~(kPtBlock - 1));         
                s_ptY[n] = ~~(py & ~(kPtBlock - 1));
                s_ptC[n] = (gx == 0 || gy == 0 || gx == cols - 1 || gy == rows - 1) ? edge : body;
                n++;
            }
        }
        s_ptB[i] = n;
    }
}
function drawBrick(i) {
    let x = ~~(~~s_bricks[i].x), y = ~~(~~s_bricks[i].y), w = ~~(~~s_bricks[i].w), h = ~~(~~s_bricks[i].h);
    let el = ~~(elapsed(i));
    let flying = s_bricks[i].moving && el >= 0;
    if (s_bricks[i].moving && el < 0 && !s_bricks[i].retained) return;   
    if (flying) {                                    
        for (let k = ~~(s_ptA[i]); k < s_ptB[i]; k++) {
            let py = ~~(s_ptY[k]);
            if (py + kPtBlock <= s_bandY || py >= s_bandY + theme.kBandH) continue;
            spr.fillRect(s_ptX[k], py - s_bandY, kPtBlock, kPtBlock, s_ptC[k]);
        }
        return;
    }
    if (w < 8 || h < 8) return;
    if (y + h + 12 < s_bandY || y - 12 >= s_bandY + theme.kBandH) return;
    if (x + w + 12 <= s_spanX0 || x - 12 >= s_spanX1) return;   
    resolvePalette(i);
    s_tileY = y; s_tileH = h;
    tileBody(x, y, w, h, s_cFill, s_cFill2);
    spr.drawRoundRect(x, Y(y), w, h, theme.kRadius, s_cBorder);
    if (s_bricks[i].content <= 0.0) return;
    s_alpha = s_bricks[i].content;
    let wd = ~~(s_bricks[i].widget);
    if (!I.live && (wd == W_FUEL || wd == W_POWER || wd == W_TEMPS || wd == W_GEAR || wd == W_ENGINE))
        s_alpha *= 0.3;                               
    if (!D.imuOk && (wd == W_GFORCE || wd == W_INCLINE)) s_alpha *= 0.3;   
    s_bx = x; s_by = y; s_bw = w; s_bh = h;
    restoreClip();
    switch (s_bricks[i].widget) {
        case W_GEAR:    wGear(x, y, w, h);    break;
        case W_FUEL:    wFuel(x, y, w, h);    break;
        case W_GFORCE:  wGForce(x, y, w, h);  break;
        case W_INCLINE: wIncline(x, y, w, h); break;
        case W_ALT:     wAlt(x, y, w, h);     break;
        case W_TEMPS:   wTemps(x, y, w, h);   break;
        case W_POWER:   wPower(x, y, w, h);   break;
        case W_NOTES:   wNotes(x, y, w, h);   break;
        case W_ENGINE:  wEngine(x, y, w, h);  break;
        case W_REC:     wRec(x, y, w, h);     break;
        case W_RECOPT:  wRecOpt(x, y, w, h);  break;
        case W_RETUNE:  wRetune(x, y, w, h);  break;
        default: break;
    }
    spr.resetViewport();
    s_alpha = 1.0;
}
function drawExit(i) {
    let e = clamp01((s_now - s_exitMs) / +theme.kExitMs);
    let x = ~~(~~s_old[i].x), y = ~~(~~s_old[i].y), w = ~~(~~s_old[i].w), h = ~~(~~s_old[i].h);
    if (y + h < s_bandY || y >= s_bandY + theme.kBandH) return;
    let sh = ~~(1 + ~~(e * 3));
    let fill = ~~(blend(blend(theme.kSurface, theme.kGhost, e), theme.kBg, e * e));
    s_cFill = fill; s_cFill2 = fill; s_tileY = y; s_tileH = h;
    tileBody(x, y, w, h, fill, fill);
    spr.drawRoundRect(x - sh, Y(y), w, h, theme.kRadius, blend(theme.kBg, theme.kSplitR, 1.0 - e));
    spr.drawRoundRect(x + sh, Y(y), w, h, theme.kRadius, blend(theme.kBg, theme.kSplitA, 1.0 - e));
    s_alpha = 1.0 - e;
    txt(widgetLabel(s_old[i].widget), x + theme.kPadX - sh, y + theme.kPadY, TL_DATUM, FONT_LABEL, theme.kSplitR);
    txt(widgetLabel(s_old[i].widget), x + theme.kPadX + sh, y + theme.kPadY, TL_DATUM, FONT_LABEL, theme.kSplitA);
    s_alpha = 1.0;
}
function brickKey(i) {
    let k = ~~(mix(0, s_bricks[i].widget));
    k = mix(k, ~~s_bricks[i].w); k = mix(k, ~~s_bricks[i].h);
    k = mix(k, q(s_bricks[i].lit, 0.02)); k = mix(k, s_bricks[i].style); k = mix(k, I.live); k = mix(k, D.imuOk);
    let bw = ~~(~~s_bricks[i].w), bh = ~~(~~s_bricks[i].h);
    switch (s_bricks[i].widget) {
        case W_GEAR:    k = mix(k, s_gearShown); k = mix(k, q(I.gearFit, 0.2));
                        if (s_now - s_gearSwapMs < ~~theme.kGearSwapMs + 40) k = mix(k, ~~(s_now / 16)); break;
        case W_GFORCE:  k = mix(k, s_gLatOnly); if (gWarnOn()) k = mix(k, ~~(~~(s_now / 62))); k = mix(k, q(s_v[V_LAT], 0.01)); k = mix(k, q(s_v[V_LONG], 0.01)); k = mix(k, s_gSeq); break;
        case W_ALT:     k = mix(k, D.baroOk); k = mix(k, ~~lroundf(s_alt)); k = mix(k, ~~(s_altRate * 4.0)); if (bh >= 70 && bw >= 100) k = mix(k, s_sparkSeq); break;   
        case W_INCLINE: k = mix(k, ~~lroundf(s_alt)); k = mix(k, I.gradeOk); k = mix(k, q(s_v[V_GRADE], 0.15)); k = mix(k, q(D.baroKpa, 0.1));
                        k = mix(k, ~~lroundf(atanf(s_v[V_GRADE] / 100.0) * 572.9578)); break;   
        case W_POWER:   k = mix(k, ~~lroundf(s_v[V_HP] * 0.5)); break;   
        case W_NOTES:   k = mix(k, s_noteHash); k = mix(k, s_noteN);
                        for (let r = ~~(0); r < s_noteN; r++) {          
                            let m = ~~(s_notes[r]);
                            k = mix(k, I.msgs[m].acked); k = mix(k, I.msgs[m].sev);
                            for (let c = ~~(0); c < 30 && I.msgs[m].text.charCodeAt(c); c++) k = mix(k, I.msgs[m].text.charCodeAt(c));
                        }
                        k = mix(k, scrollOffset(s_noteN * notesRowH(bw, bh) - notesBody(bh))); break;
        case W_TEMPS:   k = mix(k, ~~s_v[V_ECT]); k = mix(k, ~~s_v[V_IAT]); k = mix(k, ~~s_v[V_CAB]);   
                        k = mix(k, D.hasHumidity ? ~~lroundf(D.humidityPct) : -1);
                        k = mix(k, q(s_v[V_VOLT], 0.1)); k = mix(k, ~~(I.warmth * 8.0)); k = mix(k, I.warmth < 1.0); k = mix(k, I.running); break;
        case W_FUEL:    k = mix(k, engineOff()); k = mix(k, s_fuelSeq); k = mix(k, fuelScroll()); k = mix(k, q(s_v[V_KMPL], 0.1)); k = mix(k, q(s_v[V_TRIP], 0.1)); k = mix(k, q(s_v[V_LPH], 0.1));
                        k = mix(k, I.lambda); k = mix(k, q(s_v[V_STFT], 2.5)); k = mix(k, q(s_v[V_LTFT], 2.5)); k = mix(k, I.kmplTrip > 0.0);
                        if (bh > 120) { k = mix(k, ~~s_v[V_STFT]); k = mix(k, ~~s_v[V_LTFT]); k = mix(k, s_sparkSeq); } break;   
        case W_ENGINE:  k = mix(k, q(D.rpm, 25)); k = mix(k, ~~D.speedKmh); k = mix(k, ~~D.mapKpa); k = mix(k, ~~D.loadPct);
                        k = mix(k, ~~D.throttlePct); k = mix(k, q(D.timingAdv, 0.5)); k = mix(k, q(D.stftPct, 0.1));
                        k = mix(k, q(D.ltftPct, 0.1)); k = mix(k, q(D.o2UpV, 0.01)); k = mix(k, q(D.o2DownV, 0.01));
                        k = mix(k, ~~D.coolantC); k = mix(k, ~~D.iatC); k = mix(k, q(D.batteryV, 0.1));
                        k = mix(k, q(I.fuelLph, 0.1)); k = mix(k, ~~I.engineHp); k = mix(k, I.lambda);
                        if (s_now - s_bricks[i].t0 < 600) k = mix(k, ~~(s_now / 16)); break;   
        case W_REC:     k = mix(k, R.active); k = mix(k, R.run); k = mix(k, ~~R.durationS); k = mix(k, R.fsOk); k = mix(k, R.freeKB / 8);
                        k = mix(k, q(R.peakKmh, 1)); k = mix(k, q(R.avgKmh, 1)); k = mix(k, q(R.distanceKm, 0.1));
                        k = mix(k, q(R.peakLatG, 0.01)); k = mix(k, q(R.peakAccelG, 0.01)); k = mix(k, q(R.peakBrakeG, 0.01));
                        k = mix(k, q(R.best0100, 0.1)); k = mix(k, q(R.peakHp, 1)); break;
        case W_RETUNE:  k = mix(k, ~~(s_now / 120)); break;
        case W_RECOPT:  k = mix(k, shell.recSel()); k = mix(k, R.active); k = mix(k, R.loopOn); k = mix(k, ~~R.loopS); break;
        default: break;
    }
    return k;
}
function notesCardShown() {
    for (let i = ~~(0); i < s_brickCount; i++) if (s_bricks[i].widget == W_NOTES) return true;
    return false;
}
function drawInfoBar() {
    let y0 = ~~(theme.kScreenH - theme.kInfoBarH);
    if (y0 + theme.kInfoBarH < s_bandY || y0 >= s_bandY + theme.kBandH) return;
    spr.fillRect(0, Y(y0), theme.kScreenW, theme.kInfoBarH, theme.kBg);
    s_cFill = theme.kBg; s_cFill2 = theme.kBg; s_tileY = y0; s_tileH = theme.kInfoBarH;
    s_alpha = 1.0;
    let cy = ~~(y0 + theme.kInfoBarH / 2);
    
    
    let inSet = shell.settingsOpen();
    let px = ~~(theme.kScreenW - theme.kMargin - 4);
    if (!inSet) {
        for (let p = ~~(PRESET_RETUNE - 1); p >= 0; p--) {
            let pw = ~~((p == s_preset) ? 12 : 4);
            px -= pw;
            spr.fillRoundRect(px, Y(cy - 1), pw, 3, 1, p == s_preset ? theme.kAmber : theme.kWireHi);
            px -= 4;
        }
    }
    let toastOn = s_toast[0] && (s_now - s_toastMs) < s_toastDur;
    let tx = ~~(theme.kMargin + 2);
    let onCard = notesCardShown() && I.topMsg < MSG_COUNT && I.topPrio >= 4;
    if (inSet && !toastOn) {                                   
        let r = ~~(shell.selectedRow());
        let h = shell.rowHint(r);
        if (shell.viewMode() == VIEW_LIST) h = "A NEXT RUN " + DOT + " B OPEN " + DOT + " HOLD A BACK";
        if (shell.viewMode() == VIEW_RUN)  h = "A / B NEXT CHART " + DOT + " HOLD A BACK TO LIST";
        if (shell.eloadOpen()) h = shell.eloadStep() == EL_RESULT ? "B NEXT LOAD " + DOT + " HOLD B NEW BASELINE " + DOT + " A BACK"
                                  : "B MEASURES " + DOT + " HOLD B NEW BASELINE " + DOT + " A BACK";
        if (shell.armed()) h = "HOLD B TO CONFIRM " + DOT + " ANY OTHER PRESS CANCELS";
        txt(h, tx, cy, ML_DATUM, FONT_LABEL, shell.armed() ? theme.kSevCrit : theme.kLabel);
    } else if (toastOn) {
        s_alpha = easeOutCubic((s_now - s_toastMs) / +theme.kInfoSlideMs);
        txt(s_toast, tx + ~~((1.0 - s_alpha) * 14), cy, ML_DATUM, FONT_LABEL, theme.kAmber);
    } else if (onCard) {                                     
        txt("B " + DOT + " ACKNOWLEDGE TOP NOTE", tx, cy, ML_DATUM, FONT_LABEL, theme.kLabel);
    } else if (I.topMsg < MSG_COUNT) {
        let e = easeOutCubic((s_now - s_infoMs) / +theme.kInfoSlideMs);
        let c = ~~(sevColor(I.msgs[I.topMsg].sev));
        spr.fillRect(tx, Y(cy - 5), 3, 11, blend(theme.kBg, c, e));
        s_alpha = e;
        txt(I.msgs[I.topMsg].text, tx + 9 + ~~((1.0 - e) * 14), cy + 1, ML_DATUM, FONT_TEXT,
            I.msgs[I.topMsg].sev >= SEV_ADV ? c : theme.kAmber);
        if (I.activeCount > 1) {
            let b = "";
            b = __snprintf( (6), "+%d", I.activeCount - 1);
            txt(b, px - 4, cy, MR_DATUM, FONT_LABEL, theme.kLabel);
        }
    } else {
        txt("ALL NOMINAL", tx, cy, ML_DATUM, FONT_LABEL, theme.kLabel);
    }
    s_alpha = 1.0;
}
function infoKey() {
    let k = ~~(mix(I.topMsg, I.activeCount));
    if (I.topMsg < MSG_COUNT) for (let i = ~~(0); i < 30 && I.msgs[I.topMsg].text.charCodeAt(i); i++) k = mix(k, I.msgs[I.topMsg].text.charCodeAt(i));
    if (s_now - s_infoMs < ~~theme.kInfoSlideMs + 40) k = mix(k, ~~(s_now / 16));
    let toastOn = s_toast[0] && (s_now - s_toastMs) < s_toastDur;
    k = mix(k, toastOn); if (toastOn) { k = mix(k, s_toastMs); for (let i = ~~(0); s_toast[i]; i++) k = mix(k, s_toast[i]);
        if (s_now - s_toastMs < ~~theme.kInfoSlideMs + 40) k = mix(k, ~~(s_now / 16)); }
    k = mix(k, s_preset); k = mix(k, notesCardShown()); k = mix(k, shell.settingsOpen());
    return k;
}
let kAsmMs = ~~(theme.kSplashAsmMs), kHoldMs = ~~(theme.kSplashHoldMs), kZoomMs = ~~(theme.kSplashZoomMs);
let s_holdMs = ~~(kHoldMs);
let kSlant = 0.26;
let kUnit = 6.8;
let kSplashPiece = [   
    0,4,0,  0,5,8,  0,4,18,  0,5,26,
    1,4,36,  1,4,44,  1,5,26,
    2,4,52,  2,4,60,  2,5,68,
    3,4,52,  3,4,60,  3,5,68,
    4,5,78,  4,4,88,  4,5,96,  4,4,106,  4,5,114,
];
let kSplashPieces = ~~(18);
let kSplashPts = [   
    5,0.9, 7,0, 7,10, 5,10,
    0,3.8, 0.8,3, 5,3, 5,5, 0,5,
    0,5, 2,5, 2,8, 0,8,
    0,8, 5,8, 5,10, 0.8,10, 0,9.2,
    0,3, 2,3, 2,8, 0,8,
    5,3, 7,3, 7,10, 5,10,
    1,1.3, 3,0.3, 3,8, 1,8,
    0,3, 6,3, 5.4,5, 0,5,
    1,8, 6,8, 6,10, 1.8,10, 1,9.2,
    0.6,3, 6.2,3, 7,3.8, 7,5, 0.6,5,
    5,5, 7,5, 7,10, 5,10,
    0,6.8, 0.8,6, 5,6, 5,7.4, 0,7.4,
    0,7.4, 2,7.4, 2,8.6, 0,8.6,
    0,8.6, 5,8.6, 5,10, 0.8,10, 0,9.2,
];
let kLetterX = [ 0.0, 8.2, 16.4, 23.6, 30.8 ];
let kWordUnitsW = 37.8 + 10.0 * kSlant;
let kWordX0 = (theme.kScreenW - kWordUnitsW * kUnit) * 0.5;
let kWordY0 = (theme.kScreenH - 10.0 * kUnit) * 0.5 - 4.0;
let kMaxLet = ~~(8), kMaxPc = ~~(24), kMaxPts = ~~(128);
let kSplashPtsN = ~~(124);
let s_lgX0 = __arr(kMaxLet, 0), s_lgY0 = __arr(kMaxLet, 0), s_lgU = __arr(kMaxLet, 0), s_lgW = __arr(kMaxLet, 0);
let s_lgPc0 = __arr(kMaxLet, 0), s_lgPcN = __arr(kMaxLet, 0);
let s_pcLet = __arr(kMaxPc, 0), s_pcN = __arr(kMaxPc, 0), s_pcO = __arr(kMaxPc, 0);
let s_pts = __arr(kMaxPts, 0);
let s_nLet = ~~(0), s_nPc = ~~(0);
let s_zl = ~~(2);
let s_zxL = 3.0, s_zxR = 8.2, s_zx = 6.6, s_zy = 6.5;
let s_wTop = 0.0, s_wBot = 0.0;
let s_swCx = ~~(theme.kScreenW / 2), s_swCy = ~~(theme.kScreenH / 2);
let s_bootStyle = ~~(0);
function addLetter(x0, y0, u, w, pc0, pcN, tab, stride) {
    if (s_nLet >= kMaxLet) return;
    let l = ~~(s_nLet++);
    s_lgX0[l] = x0; s_lgY0[l] = y0; s_lgU[l] = u; s_lgW[l] = w;
    s_lgPc0[l] = ~~s_nPc; s_lgPcN[l] = 0;
    for (let k = ~~(0); k < pcN && s_nPc < kMaxPc; k++) {
        let i = ~~(s_nPc++);
        s_pcLet[i] = ~~l; s_pcN[i] = ~~tab[(pc0 + k) * stride + stride - 2]; s_pcO[i] = ~~tab[(pc0 + k) * stride + stride - 1];
        s_lgPcN[l]++;
    }
}
function splashLayout(style) {
    s_nLet = 0; s_nPc = 0;
    {
        for (let i = ~~(0); i < kSplashPtsN; i++) s_pts[i] = kSplashPts[i];
        for (let l = ~~(0); l < 5; l++) {
            let pc0 = ~~(-1), n = ~~(0);
            for (let pc = ~~(0); pc < kSplashPieces; pc++) if (kSplashPiece[pc * 3] == l) { if (pc0 < 0) pc0 = pc; n++; }
            addLetter(kWordX0 + kLetterX[l] * kUnit, kWordY0, kUnit, 7.0, pc0, n, kSplashPiece, 3);
        }
        s_zl = 2; s_zxL = 3.0; s_zxR = 8.2; s_zx = 6.6; s_zy = 6.5;
        s_wTop = kWordY0; s_wBot = kWordY0 + 10.0 * kUnit;
    }
    s_swCx = theme.kScreenW / 2; s_swCy = ~~((s_wTop + s_wBot) * 0.5);
}
function glyphSX(letter, x, y) { return s_lgX0[letter] + (x + (10.0 - y) * kSlant) * s_lgU[letter]; }
function glyphSY(letter, y) { return s_lgY0[letter] + y * s_lgU[letter]; }
function insidePiece(pc, x, y) {          
    let n = ~~(s_pcN[pc]), o = ~~(s_pcO[pc]);
    let sgn = ~~(0);
    for (let k = ~~(0); k < n; k++) {
        let ax = s_pts[o + 2 * k], ay = s_pts[o + 2 * k + 1];
        let k2 = ~~((k + 1) % n);
        let bx = s_pts[o + 2 * k2], by = s_pts[o + 2 * k2 + 1];
        let cr = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
        let sg = ~~(cr > 0.0 ? 1 : (cr < 0.0 ? -1 : 0));
        if (sg == 0) continue;
        if (sgn == 0) sgn = sg; else if (sg != sgn) return false;
    }
    return true;
}
function insideLetter(letter, x, y) {
    for (let k = ~~(0); k < s_lgPcN[letter]; k++)
        if (insidePiece(s_lgPc0[letter] + k, x, y)) return true;
    return false;
}
let kWSlots = ~~(3), kWEdge = ~~(6);
let s_eY0 = __arr(kWSlots * kMaxPc * kWEdge, 0), s_eY1 = __arr(kWSlots * kMaxPc * kWEdge, 0);
let s_eX = __arr(kWSlots * kMaxPc * kWEdge, 0), s_eDx = __arr(kWSlots * kMaxPc * kWEdge, 0);
let s_pcR0 = __arr(kWSlots * kMaxPc, 0), s_pcR1 = __arr(kWSlots * kMaxPc, 0);
function splashPrep(slot, ox, oy, zs, zx, zy) {
    for (let pc = ~~(0); pc < s_nPc; pc++) {
        let letter = ~~(s_pcLet[pc]), n = ~~(s_pcN[pc]), o = ~~(s_pcO[pc]);
        let vx = __arr(6, 0), vy = __arr(6, 0), xmin = 1e9, xmax = -1e9;
        for (let k = ~~(0); k < n; k++) {
            let x = glyphSX(letter, s_pts[o + 2 * k], s_pts[o + 2 * k + 1]) + ox;
            let y = glyphSY(letter, s_pts[o + 2 * k + 1]) + oy;
            vx[k] = zx + (x - zx) * zs; vy[k] = zy + (y - zy) * zs;
            if (vx[k] < xmin) xmin = vx[k];
            if (vx[k] > xmax) xmax = vx[k];
        }
        let pi = ~~(slot * kMaxPc + pc), r0 = ~~(theme.kScreenH), r1 = ~~(0);
        for (let k = ~~(0); k < kWEdge; k++) {
            let ei = ~~(pi * kWEdge + k);
            s_eY0[ei] = 0; s_eY1[ei] = 0;
            if (k >= n || xmax < 0.0 || xmin >= theme.kScreenW) continue;
            let k2 = ~~(k + 1 < n ? k + 1 : 0);
            let ay = vy[k], by = vy[k2], ax = vx[k], bx = vx[k2];
            if (ay == by) continue;
            let lo = ay < by ? ay : by, hi = ay < by ? by : ay;
            let e0 = ~~(~~ceilf(lo - 0.5)), e1 = ~~(~~ceilf(hi - 0.5));   
            if (e0 < 0) e0 = 0;
            if (e1 > theme.kScreenH) e1 = theme.kScreenH;
            if (e0 >= e1) continue;
            let slope = (bx - ax) / (by - ay);
            let xs = ax + (e0 + 0.5 - ay) * slope;
            if (xs > 16000.0) xs = 16000.0;
            if (xs < -16000.0) xs = -16000.0;
            if (slope > 30000.0) slope = 30000.0;
            if (slope < -30000.0) slope = -30000.0;
            s_eY0[ei] = ~~e0; s_eY1[ei] = ~~e1;
            s_eX[ei] = ~~(xs * 256.0); s_eDx[ei] = ~~(slope * 256.0);
            if (e0 < r0) r0 = e0;
            if (e1 > r1) r1 = e1;
        }
        s_pcR0[pi] = ~~r0; s_pcR1[pi] = ~~r1;
    }
}
function splashFill(slot, c) {               
    let b0 = ~~(s_bandY), b1 = ~~(s_bandY + theme.kBandH);
    for (let pc = ~~(0); pc < s_nPc; pc++) {
        let pi = ~~(slot * kMaxPc + pc);
        let r0 = ~~(s_pcR0[pi] > b0 ? s_pcR0[pi] : b0), r1 = ~~(s_pcR1[pi] < b1 ? s_pcR1[pi] : b1);
        for (let r = ~~(r0); r < r1; r++) {
            let xl = ~~(0x7FFFFFFF), xr = ~~(-0x7FFFFFFF);
            for (let k = ~~(0); k < kWEdge; k++) {
                let ei = ~~(pi * kWEdge + k);
                if (r < s_eY0[ei] || r >= s_eY1[ei]) continue;
                let x = ~~(s_eX[ei] + (r - s_eY0[ei]) * s_eDx[ei]);
                if (x < xl) xl = x;
                if (x > xr) xr = x;
            }
            if (xr <= xl) continue;
            let a = ~~((xl + 128) >> 8), b = ~~((xr + 128) >> 8);
            if (a < 0) a = 0;
            if (b > theme.kScreenW) b = theme.kScreenW;
            if (b > a) spr.drawFastHLine(a, r - s_bandY, b - a, c);
        }
    }
}
function hash01(i, k) {                          
    
    
    let h = ~~(~~(i * 7919 + k * 104729 + 12345));
    for (let r = ~~(0); r < 3; r++) { h ^= (h << 13); h ^= (h >> 17) & 0x7FFF; h ^= (h << 5); }
    return +(h & 0xFFFFFF) / 16777216.0;
}
let kMaxP = ~~(1440);
let s_qSx = __arr(kMaxP, 0), s_qSy = __arr(kMaxP, 0), s_qTx = __arr(kMaxP, 0), s_qTy = __arr(kMaxP, 0), s_qNx = __arr(kMaxP, 0), s_qNy = __arr(kMaxP, 0), s_qSw = __arr(kMaxP, 0);
let s_qDel = __arr(kMaxP, 0);
let s_qDurInv = __arr(kMaxP, 0);
let s_qWait = __arr(kMaxP, 0);
let s_qHue = __arr(kMaxP, 0);
let s_qRot = __arr(kMaxP, 0);
let s_lutSin = __arr(256, 0);
let s_lutE = __arr(257, 0), s_lutBow = __arr(257, 0);
let kHues = ~~(10);
let s_lutC = __arrN([kHues, 33], 0);
let s_pX = __arr(kMaxP, 0), s_pY = __arr(kMaxP, 0);
let s_pS = __arr(kMaxP, 0);
let s_pC = __arr(kMaxP, 0);
let s_pN = ~~(0);
function splashInit() {
    for (let k = ~~(0); k <= 256; k++) {
        let e = easeOutCubic(k / 256.0);
        s_lutE[k] = ~~lroundf(e * 1024.0);
        s_lutBow[k] = ~~lroundf(4.0 * e * (1.0 - e) * 1024.0);
    }
    /*static hoisted*/              
    for (let h = ~~(0); h < kHues; h++)
        for (let k = ~~(0); k <= 32; k++) { let w = k / 32.0; s_lutC[h][k] = blend(hue[h], 0xFFFF, w * w * (3.0 - 2.0 * w)); }
    for (let k = ~~(0); k < 256; k++) s_lutSin[k] = ~~lroundf(sinf(k * 6.2831853 / 256.0) * 1024.0);
    splashLayout(s_bootStyle);
    
    let pitch = 2.5;
    for (let pass = ~~(0); pass < 12; pass++) {
        let cnt = ~~(0);
        for (let letter = ~~(0); letter < s_nLet; letter++) {
            let g = pitch / s_lgU[letter];
            for (let y = 0.15; y < 10.0; y += g)
                for (let x = 0.15; x < s_lgW[letter]; x += g) if (insideLetter(letter, x, y)) cnt++;
        }
        if (cnt <= kMaxP) break;
        pitch *= 1.06;
    }
    s_pN = 0;
    for (let letter = ~~(0); letter < s_nLet; letter++) {
        let g = pitch / s_lgU[letter];
        for (let y = 0.15; y < 10.0; y += g)
            for (let x = 0.15; x < s_lgW[letter]; x += g) {
                if (!insideLetter(letter, x, y) || s_pN >= kMaxP) continue;
                let i = ~~(s_pN++);
                let tx = glyphSX(letter, x, y) - 1.0, ty = glyphSY(letter, y) - 1.0;
                let ang = hash01(i, 3) * 6.2832, rad = 190.0 + hash01(i, 4) * 170.0;
                let sx = theme.kScreenW * 0.5 + cosf(ang) * rad * 1.3, sy = theme.kScreenH * 0.5 + sinf(ang) * rad;
                let dx = tx - sx, dy = ty - sy, dl = sqrtf(dx * dx + dy * dy) + 1e-3;
                s_qTx[i] = ~~lroundf(tx); s_qTy[i] = ~~lroundf(ty);
                s_qSx[i] = ~~lroundf(sx); s_qSy[i] = ~~lroundf(sy);
                s_qNx[i] = ~~lroundf(-dy / dl * 256.0); s_qNy[i] = ~~lroundf(dx / dl * 256.0);   
                s_qDel[i] = ~~(hash01(i, 1) * 1050.0);
                s_qDurInv[i] = ~~(1048576 / (1200 + ~~(hash01(i, 2) * 450.0)));   
                s_qHue[i] = hash01(i, 9) < 0.5 ? kHues - 1                          
                                                : ~~(hash01(i, 7) * (kHues - 1)) % (kHues - 1);
                s_qRot[i] = ~~(110 + hash01(i, 8) * 90.0);                  
                s_qSw[i] = ~~lroundf((hash01(i, 5) - 0.5) * 140.0);
                s_qWait[i] = hash01(i, 6) > 0.4 ? 0 : 1;
            }
    }
}
function splashParticles(t) {                         
    for (let i = ~~(0); i < s_pN; i++) {
        let dt = ~~(t - s_qDel[i]);
        if (dt <= 0) {                                       
            s_pX[i] = s_qSx[i]; s_pY[i] = s_qSy[i];
            s_pS[i] = s_qWait[i] ? 2 : 0; s_pC[i] = theme.kRedDeep;
            continue;
        }
        let uRaw = ~~((dt * s_qDurInv[i]) >> 10);
        let u = ~~(uRaw > 1024 ? 1024 : uRaw);
        let li = ~~(u >> 2), e = ~~(s_lutE[li]), bow = ~~((s_qSw[i] * s_lutBow[li]) >> 10);
        let px = ~~(s_qSx[i] + (((s_qTx[i] - s_qSx[i]) * e) >> 10) + ((s_qNx[i] * bow) >> 8));
        let py = ~~(s_qSy[i] + (((s_qTy[i] - s_qSy[i]) * e) >> 10) + ((s_qNy[i] * bow) >> 8));
        
        let a = ~~(((s_qRot[i] * (1024 - e)) >> 10) & 255);
        let sn = ~~(s_lutSin[a]), cs = ~~(s_lutSin[(a + 64) & 255]);
        let ox = ~~(px - s_swCx), oy = ~~(py - s_swCy);
        s_pX[i] = ~~(s_swCx + ((ox * cs - oy * sn) >> 10));
        s_pY[i] = ~~(s_swCy + ((ox * sn + oy * cs) >> 10));
        s_pS[i] = e > 512 ? 3 : 2;                           
        let w = ~~((uRaw - 1024) * 32 / 300);                    
        s_pC[i] = s_lutC[s_qHue[i]][w < 0 ? 0 : (w > 32 ? 32 : w)];
    }
}
function splashZoomScale() {
    let zu = clamp01((~~(s_now - s_splashMs) - (kAsmMs + s_holdMs)) / +kZoomMs);
    return zu > 0.0 ? powf(30.0, zu * zu) : 1.0;
}
function splashWindowIn(y0, y1) {          
    let zs = splashZoomScale(), zy = glyphSY(s_zl, s_zy);
    let wy0 = s_lgY0[s_zl], wy1 = wy0 + 10.0 * s_lgU[s_zl];
    let top = zy + (wy0 - zy) * zs, bot = zy + (wy1 - zy) * zs;
    return bot >= y0 && top < y1;
}
let s_sfZs = 1.0;
let s_sfT = ~~(0);
let s_sfShadow = false, s_sfGlitch = false;
let s_sfShC = ~~(0), s_sfWc = ~~(0), s_sfGlC = ~~(0);
let s_sfSolid = 0.0;
let s_mkL0 = ~~(0), s_mkLd = ~~(0), s_mkR0 = ~~(0), s_mkRd = ~~(0);
let s_mkTop = ~~(0), s_mkBot = ~~(0);
function splashFrame(overlay) {
    let t = ~~(~~(s_now - s_splashMs));
    s_sfT = t;
    let tHold = ~~(kAsmMs), tZoom = ~~(kAsmMs + s_holdMs);
    if (!overlay && t < tHold + 200) splashParticles(t);
    let zx = glyphSX(s_zl, s_zx, s_zy), zy = glyphSY(s_zl, s_zy);   
    let zu = clamp01((t - tZoom) / +kZoomMs);
    let zs = zu > 0.0 ? powf(30.0, zu * zu) : 1.0;      
    s_sfZs = zs;
    let fadeOut = overlay ? 0.0 : clamp01((zu - 0.6) / 0.4);
    let solid = clamp01((t - (tHold - 300)) / 300.0);     
    s_sfSolid = solid;
    let gslot = ~~(~~(t / 80));
    let glitch = t > tHold + 250 && t < tZoom && hash01(gslot, 7) > 0.88;
    s_sfGlitch = glitch && zs < 2.0;
    s_sfShadow = solid > 0.0 && zs < 2.0;
    if (s_sfShadow) {
        let sh = glitch ? 6.0 : 3.0;
        s_sfShC = blend(theme.kBg, theme.kSplitR, (glitch ? 0.9 : 0.6) * solid * (1.0 - fadeOut));
        splashPrep(0, -sh, 1.0, zs, zx, zy);
    }
    if (s_sfGlitch) { s_sfGlC = blend(theme.kBg, theme.kSplitA, 0.7); splashPrep(1, 4.0, -1.0, zs, zx, zy); }
    if (solid > 0.0) {
        s_sfWc = blend(theme.kBg, 0xFFFF, solid * (1.0 - fadeOut));
        splashPrep(2, glitch && hash01(gslot, 9) > 0.5 ? 2.0 : 0.0, 0.0, zs, zx, zy);
    }
    if (overlay) {                                           
        let wy0 = s_lgY0[s_zl], wu = s_lgU[s_zl];
        let gy0 = (zy + (0.0 - zy) / zs - wy0) / wu, gy1 = (zy + (1.0 - zy) / zs - wy0) / wu;
        let l0 = zx + (glyphSX(s_zl, s_zxL, gy0) - zx) * zs, l1 = zx + (glyphSX(s_zl, s_zxL, gy1) - zx) * zs;
        let q0 = zx + (glyphSX(s_zl, s_zxR, gy0) - zx) * zs, q1 = zx + (glyphSX(s_zl, s_zxR, gy1) - zx) * zs;
        s_mkL0 = ~~(l0 * 256.0); s_mkLd = ~~((l1 - l0) * 256.0);
        s_mkR0 = ~~(q0 * 256.0); s_mkRd = ~~((q1 - q0) * 256.0);
        let top = zy + (wy0 - zy) * zs, bot = zy + (wy0 + 10.0 * wu - zy) * zs;
        s_mkTop = top < -1.0 ? -1 : ~~top; s_mkBot = bot > theme.kScreenH + 1 ? theme.kScreenH + 1 : ~~bot;
    }
}
function splashWindowFull() {
    if (s_mkTop > 0 || s_mkBot < theme.kScreenH) return false;
    let lTop = ~~(s_mkL0), lBot = ~~(s_mkL0 + (theme.kScreenH - 1) * s_mkLd);
    let rTop = ~~(s_mkR0), rBot = ~~(s_mkR0 + (theme.kScreenH - 1) * s_mkRd);
    return lTop < 0 && lBot < 0 && rTop >= theme.kScreenW * 256 && rBot >= theme.kScreenW * 256;
}
function drawSplash(overlay) {   
    let t = ~~(s_sfT);
    let tHold = ~~(kAsmMs);
    if (!overlay) spr.fillSprite(theme.kBg);
    if (overlay) {                                           
        for (let r = ~~(0); r < theme.kBandH; r++) {
            let y = ~~(s_bandY + r);
            if (y < s_mkTop || y > s_mkBot) { spr.drawFastHLine(0, r, theme.kScreenW, theme.kBg); continue; }
            let il = ~~((s_mkL0 + y * s_mkLd) >> 8), ir = ~~(((s_mkR0 + y * s_mkRd) >> 8) + 1);
            if (il > 0) spr.drawFastHLine(0, r, il < theme.kScreenW ? il : theme.kScreenW, theme.kBg);
            if (ir < theme.kScreenW) spr.drawFastHLine(ir > 0 ? ir : 0, r, theme.kScreenW - (ir > 0 ? ir : 0), theme.kBg);
        }
    }
    if (!overlay && s_sfSolid < 1.0) {                      
        for (let i = ~~(0); i < s_pN; i++) {
            let sz = ~~(s_pS[i]); if (!sz) continue;
            let y = ~~(s_pY[i]);
            if (y + sz <= s_bandY || y >= s_bandY + theme.kBandH) continue;
            spr.fillRect(s_pX[i], y - s_bandY, sz, sz, s_pC[i]);
        }
    }
    if (s_sfSolid > 0.0) {
        if (s_sfShadow) splashFill(0, s_sfShC);
        if (s_sfGlitch) splashFill(1, s_sfGlC);
        splashFill(2, s_sfWc);
        
        if (!overlay && t > tHold && s_sfZs < 1.05) {
            let span = 1.5 * (s_wBot - s_wTop + 12), top = (s_wTop + s_wBot) * 0.5 - span * 0.5;
            let sy = ~~(~~(top + fmodf((t - tHold) * span / theme.kSplashScanMs, span)));
            if (sy >= s_bandY && sy < s_bandY + theme.kBandH)
                spr.drawFastHLine(0, sy - s_bandY, theme.kScreenW, 0xF800);
        }
    }
    if (!overlay && !s_syncPre && t > tHold && s_sfZs < 1.05) {   
        s_alpha = clamp01((t - tHold) / 400.0);
        txt("V" + FW_VERSION, theme.kScreenW - 10, theme.kScreenH - 8, BR_DATUM, FONT_LABEL, theme.kLabel);
        s_alpha = 1.0;
    }
}
function cardSyncA(now) {
    if (s_cardSkip) {                                    
        let k = clamp01((now - s_cardSkip) / 250.0);
        if (k >= 1.0) s_cardDone = true;
        return s_cardA0 * (1.0 - k);
    }
    let a = 0;
    if (~~(now - s_cardS) < 0) a = 0.0;                                   
    else if (~~(now - s_cardF) < 0) a = easeInOutSine(clamp01((now - s_cardS) / 300.0));   
    else {
        let t = ~~(~~(now - s_cardF));
        if (t < 400) a = 1.0 - t / 400.0;                                     
        else if (t < 1500) a = easeInOutSine((t - 400) / 1100.0);              
        else if (~~(now - s_cardD) < 0) a = 1.0;                       
        else {
            let k = clamp01((now - s_cardD) / +kCardOutMs);             
            if (k >= 1.0) s_cardDone = true;
            a = 1.0 - easeInOutSine(k);
        }
    }
    s_cardA = a;
    return a;
}
function drawCard(a) {                   
    spr.fillSprite(theme.kBg);
    s_cFill = theme.kBg; s_cFill2 = theme.kBg;      
    let m = ~~(12), cx = ~~(m), cy = ~~(m), cw = ~~(theme.kScreenW - 2 * m), ch = ~~(theme.kScreenH - 2 * m);
    let white = ~~(0xFFFF), soft = ~~(0x9CF3);      
    s_alpha = a;
    txt("IGNITION " + DOT + " ON", cx + 16, cy + 14, TL_DATUM, FONT_LABEL, soft);
    txt("V" + FW_VERSION, cx + cw - 16, cy + 14, TR_DATUM, FONT_LABEL, soft);
    txt("WELCOME TO", cx + 16, cy + ~~(ch / 2) + 2, BL_DATUM, FONT_TITLE, white);
    txt("HONDA", cx + 16, cy + ~~(ch / 2) + 32, BL_DATUM, FONT_TITLE, white);
    txt("A I R L I N E S", cx + 16, cy + ch - 20, ML_DATUM, FONT_LABEL, soft);
    s_alpha = 1.0;
}
let s_blLive = false;
let s_blFadeMs = ~~(0);
let s_blRampMs = ~~(250);
let s_blDuty = ~~(-1);
function dutyNow() {
    let st = ~~(settings.value(S_BRIGHT));
    let d = ~~(kBrightDuty[st < 0 ? 0 : (st > 4 ? 4 : st)]);
    if (shell.peekLeftMs() < ~~kPeekDimMs) d = ~~(d / 2);   
    return d;
}
function backlightBoot(now) {
    if (s_blLive) return;
    if (!s_blFadeMs) s_blFadeMs = now ? now : 1;   
    
    
    if (s_splash) {
        let g = clamp01((now - s_blFadeMs) / +kAsmMs);
        let k = s_syncRamp ? powf(g, 1.3) : 0.18 + 0.82 * powf(g, 1.6);   
        backlight(~~(dutyNow() * k + 0.5));
        if (g >= 1.0) { s_blLive = true; s_blRampMs = 250; s_syncRamp = false; }
        return;
    }
    let f = clamp01((now - s_blFadeMs) / +s_blRampMs);
    backlight(~~(dutyNow() * powf(f, 2.2) + 0.5));                     
    if (f >= 1.0) { s_blLive = true; s_blRampMs = 250; }
}
function backlightService(now) {
    if (!s_blLive) { backlightBoot(now); return; }
    let d = ~~(dutyNow());
    if (d != s_blDuty) backlight(d);
}
function backlight(duty) {
    s_blDuty = duty;

    ledcWrite(PIN_TFT_BACKLIGHT, duty);

    ledcWrite(BL_LEDC_CHANNEL, duty);

}
let s_legendPoked = false;
let s_lgA = "";
let s_lgB = "";
let s_lgAc = ~~(0), s_lgBc = ~~(0);
let s_lgAf = 0.0, s_lgBf = 0.0;
let s_lgAk = ~~(0), s_lgBk = ~~(0);
function legendResolve() {
    let ha = ~~(inputs.heldMs(0, s_now)), hb = ~~(inputs.heldMs(1, s_now));
    let aT = ~~(shell.resolve(EV_A_SHORT)), aH = ~~(shell.resolve(EV_A_LONG));
    let bT = ~~(shell.resolve(EV_B_SHORT)), bH = ~~(shell.resolve(EV_B_LONG));
    if (aT == ACT_REFUSE) aT = ACT_NONE;
    if (bT == ACT_REFUSE) bT = ACT_NONE;
    s_lgAf = ha >= ~~kLegendPeekMs ? clamp01(ha / +BTN_LONG_MS) : 0.0;
    s_lgBf = hb >= ~~kLegendPeekMs ? clamp01(hb / +BTN_LONG_MS) : 0.0;
    if (s_lgAf > 0.0)       { s_lgA = shell.actLabel(aH); s_lgAc = theme.kAmber; s_lgAk = 100 + aH; }
    else if (aT != ACT_NONE) { s_lgA = shell.actLabel(aT); s_lgAc = theme.kAmber; s_lgAk = aT; }
    else if (aH != ACT_NONE) { s_lgA = shell.actLabel(aH); s_lgAc = theme.kLabel; s_lgAk = 200 + aH; }
    else                     { s_lgA = "";                  s_lgAc = theme.kWire;  s_lgAk = 0; }
    if (shell.settingsOpen() && shell.armed()) { s_lgB = "HOLD"; s_lgBc = theme.kSevCrit; s_lgBk = 300; }
    else if (s_lgBf > 0.0)  { s_lgB = shell.actLabel(bH); s_lgBc = theme.kAmber; s_lgBk = 100 + bH; }
    else if (bT != ACT_NONE) { s_lgB = shell.actLabel(bT); s_lgBc = theme.kAmber; s_lgBk = bT; }
    else if (bH != ACT_NONE) { s_lgB = shell.actLabel(bH); s_lgBc = theme.kLabel; s_lgBk = 200 + bH; }
    else                     { s_lgB = "";                  s_lgBc = theme.kWire;  s_lgBk = 0; }
}
function legendAlpha() {
    if (shell.settingsOpen()) { s_legendVis = true; return 1.0; }
    let mode = ~~(settings.value(S_HINTS));
    if (mode == HINTS_OFF) { s_legendVis = false; return 0.0; }
    if (s_lgAf > 0.0 || s_lgBf > 0.0) { s_legendMs = s_now; s_legendPoked = true; }   
    let always = mode == HINTS_ALWAYS && s_preset != PRESET_DYNAMIC;
    let since = ~~(~~(s_now - s_legendMs));
    let on = always || (s_legendPoked && since < kLegendHoldMs + kLegendOutMs);
    if (!on) { s_legendVis = false; return 0.0; }
    if (!s_legendVis) { s_legendVis = true; s_legendOnMs = s_now; }
    let a = clamp01((s_now - s_legendOnMs) / +kLegendInMs);
    if (!always && since > kLegendHoldMs) a *= 1.0 - clamp01((since - kLegendHoldMs) / +kLegendOutMs);
    return a;
}
function chipKey(a) {
    if (a <= 0.0) return 1;
    let k = ~~(mix(mix(7, q(a, 0.125)), q(s_lgAf, 0.0834)));
    k = mix(k, q(s_lgBf, 0.0834)); k = mix(k, s_lgAk); k = mix(k, s_lgBk);
    k = mix(k, s_lgAc); k = mix(k, s_lgBc); k = mix(k, R.active);
    return k;
}
function ring(cx, cy, r, c, f, a, fill) {
    spr.drawCircle(cx, Y(cy), r, blend(fill, c, a));
    spr.drawCircle(cx, Y(cy), r - 1, blend(fill, c, a * 0.45));
    if (f > 0.02) {                                         
        let end = ~~(180 + ~~(f * 359.0));
        let ir = ~~(r - 2 > 0 ? r - 2 : 0);
        let c2 = ~~(blend(fill, theme.kAmber, a));
        if (end <= 360) spr.drawArc(cx, Y(cy), r + 1, ir, 180, end, c2, fill, true);
        else {
            spr.drawArc(cx, Y(cy), r + 1, ir, 180, 360, c2, fill, true);
            spr.drawArc(cx, Y(cy), r + 1, ir, 0, end - 360, c2, fill, true);
        }
    }
}
function drawLegend(a) {
    if (a <= 0.0 || s_bandY >= kChipY + kChipH + 2 || s_bandY + theme.kBandH <= 0) return;   
    let base = ~~(shell.settingsOpen() ? theme.kBg : theme.kSurface);
    let fill = ~~(blend(base, theme.kSurfaceHi, a));
    spr.fillRoundRect(kChipX, Y(kChipY), kChipW, kChipH, 3, fill);
    spr.drawRoundRect(kChipX, Y(kChipY), kChipW, kChipH, 3, blend(base, theme.kWire, a));
    s_cFill = fill; s_cFill2 = fill; s_tileY = kChipY; s_tileH = kChipH; s_alpha = a;
    ring(305, 12, 5, s_lgAc, s_lgAf, a, fill);               
    txt(s_lgA, 297, 12, MR_DATUM, FONT_LABEL, s_lgAc);
    ring(273, 22, 3, s_lgBc, s_lgBf, a, fill);               
    txt(s_lgB, 279, 22, ML_DATUM, FONT_LABEL, s_lgBc);
    s_alpha = 1.0;
}
function firstLegend(now) {
    if (settings.value(S_SEENMAP) >= kButtonMapVersion) return;
    settings.setValue(S_SEENMAP, kButtonMapVersion, now);
    s_legendMs = now + 5000; s_legendPoked = true;           
    s_toast = __snprintf( (40), "NEW BUTTONS " + DOT + " SEE TOP RIGHT");
    s_toastMs = now; s_toastDur = 5000;
}
let kRunListMax = ~~(32);
let kTraceN = ~~(200);
let s_runList = __arr(kRunListMax, 0);
let s_runBytes = __arr(kRunListMax, 0);
let s_runListN = ~~(0);
let s_runListSeq = ~~(0);
let s_trRun = ~~(0);
let s_trN = ~~(0);
let s_trFail = false;
let s_traceSeq = ~~(0);
let s_tr = __arrN([TC_COUNT, kTraceN], 0);
let kNoVal = -999.0;
let s_trDur = 0, s_trDist = 0, s_trPkKmh = 0, s_trPkRpm = 0, s_trPkLat = 0, s_trPkAcc = 0, s_trPkBrk = 0, s_trPkHp = 0;
let s_trMarks = ~~(0);
let s_store = StorageInfo();
let s_storeSeq = ~~(0);
function setStorage(s) { s_store = __clone(s); s_storeSeq++; }
function runBytes(run) { for (let i = ~~(0); i < s_runListN; i++) if (s_runList[i] == run) return s_runBytes[i]; return 0; }
function runLenText(b, n, bytes) {
    let smp = ~~(bytes > 16 ? (bytes - 16) / 28 : 0);
    let min = smp / 600.0;
    if (min < 1.0) b = __snprintf( n, "%d S " + DOT + " %luK", ~~(~~(smp / 10)), ~~((bytes + 1023) / 1024));
    else b = __snprintf( n, "%.1f MIN " + DOT + " %luK", min, ~~((bytes + 1023) / 1024));
}
function runListClear() { s_runListN = 0; s_runListSeq++; }
function runListAdd(run, bytes) {
    if (s_runListN >= kRunListMax) return;
    s_runList[s_runListN] = run; s_runBytes[s_runListN] = bytes; s_runListN++; s_runListSeq++;
}
function runListCount() { return s_runListN; }
function runListRun(i) { return i >= 0 && i < s_runListN ? s_runList[i] : 0; }
function traceMax() { return kTraceN; }
function traceBegin(run) {
    s_trRun = run; s_trN = 0; s_trFail = false; s_traceSeq++;
    for (let c = ~~(0); c < TC_COUNT; c++) for (let i = ~~(0); i < kTraceN; i++) s_tr[c][i] = -999.0;
}
function traceSet(i, ch, v) { if (i >= 0 && i < kTraceN && ch >= 0 && ch < TC_COUNT) s_tr[ch][i] = v; }
function traceEnd(n, durS, distKm, pkKmh, pkRpm, pkLat, pkAcc, pkBrk, pkHp, marks) {
    s_trN = n < kTraceN ? n : kTraceN;
    s_trDur = durS; s_trDist = distKm; s_trPkKmh = pkKmh; s_trPkRpm = pkRpm;
    s_trPkLat = pkLat; s_trPkAcc = pkAcc; s_trPkBrk = pkBrk; s_trPkHp = pkHp; s_trMarks = marks;
    s_traceSeq++;
}
function traceFail(run) { s_trRun = run; s_trN = 0; s_trFail = true; s_traceSeq++; }
let kChartName = [ "SUMMARY", "DRIVE", "FORCES", "ENGINE", "ECONOMY", "G-G" ];
let kPageCh = [
    [ TC_KMH,  TC_RPM,   TC_TPS,  TC_HP     ],   
    [ TC_LAT,  TC_LON,   TC_YAW,  TC_GRADE  ],   
    [ TC_ECT,  TC_IAT,   TC_MAP,  TC_LOAD   ],   
    [ TC_KMPL, TC_FUEL,  TC_GEAR, TC_TIMING ],   
];
let kSerC = [ theme.kOrange, 0x2E5F, 0x57EA, 0xF9FF ];
let kTcName = [ "SPEED", "RPM", "THROTTLE", "POWER", "LATERAL", "LONG", "YAW", "GRADE",
                                         "COOLANT", "INTAKE", "MAP", "LOAD", "MILEAGE", "FUEL", "TIMING", "GEAR" ];
let kTcUnit = [ "KM/H", "RPM", "%", "BHP", "G", "G", "DEG/S", "%",
                                         "C", "C", "KPA", "%", "KM/L", "L/H", "DEG", "" ];
let kTcStep = [ 20, 1000, 25, 20, 0.2, 0.2, 10, 5, 20, 10, 20, 25, 5, 1, 10, 1 ];
let kTcMode = [ 0, 0, 3, 0, 1, 1, 1, 1, 2, 2, 0, 3, 0, 0, 2, 3 ];
let kTcHi = [ 0, 0, 100, 0, 0, 0, 0, 0, 0, 0, 0, 100, 0, 0, 0, 5 ];
let kTcDec = [ 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 ];
let s_tcLo = 0.0, s_tcHi = 1.0;
function tcRange(c, mn, mx) {
    let st = kTcStep[c];
    switch (kTcMode[c]) {
        case 1: { let m = st * ceilf(fmaxf(fmaxf(fabsf(mn), fabsf(mx)), st) / st); s_tcLo = -m; s_tcHi = m; break; }
        case 2: s_tcLo = st * floorf(mn / st); s_tcHi = st * ceilf(mx / st); if (s_tcHi - s_tcLo < 2 * st) s_tcHi = s_tcLo + 2 * st; break;
        case 3: s_tcLo = 0.0; s_tcHi = kTcHi[c]; break;
        default: s_tcLo = 0.0; s_tcHi = st * ceilf(fmaxf(mx, st) / st); break;
    }
}
function tcNum(b, n, c, v) {
    if (kTcDec[c]) b = __snprintf( n, "%.1f", v); else b = __snprintf( n, "%d", ~~lroundf(v));
}
function timeText(b, n, s) {
    if (s >= 60.0) b = __snprintf( n, "%d:%02d", ~~(s / 60), ~~s % 60); else b = __snprintf( n, "%d S", ~~lroundf(s));
}
function drawRunList() {
    s_cFill = theme.kBg; s_cFill2 = theme.kBg; s_tileY = 0; s_tileH = theme.kScreenH;
    if (s_bandY == 0) txt("SETTINGS " + DOT + " RECORDINGS", theme.kMargin + 4, 11, TL_DATUM, FONT_LABEL, theme.kAmber);
    let b = "";
    if (s_runListN == 0) {
        txt(S.fsOk ? "NO RECORDINGS YET" : "STORAGE ERROR", theme.kScreenW / 2, 110, MC_DATUM, FONT_TITLE, theme.kLabel);
        txt("HOLD B ON ANY PAGE TO RECORD A RUN", theme.kScreenW / 2, 138, MC_DATUM, FONT_LABEL, theme.kLabel);
        return;
    }
    let vis = ~~(6), h = ~~(27);
    let items = ~~(shell.viewItems()), picked = ~~(shell.viewPickedCount());
    let sel = ~~(shell.viewSel());
    let first = ~~(sel - (vis - 1)); if (first < 0) first = 0;
    if (first > items - vis) first = items - vis > 0 ? items - vis : 0;
    for (let i = ~~(first); i < items && i < first + vis; i++) {
        let y = ~~(31 + (i - first) * (h + 4));
        if (y > s_bandY + theme.kBandH || y + h < s_bandY) continue;
        let on = i == sel, armed = on && shell.viewArmed();
        let x = ~~(theme.kMargin), w = ~~(theme.kScreenW - 2 * theme.kMargin);
        let kind = ~~(shell.viewItemKind(i));
        let top = 0, bot = 0;
        if (armed)                { top = theme.kRed;   bot = theme.kRedDeep; }
        else if (on)              { top = theme.kCoral; bot = theme.kCoralDeep; }
        else                      { top = theme.kSurface; bot = theme.kSurfaceLo; }
        tileBody(x, y, w, h, top, bot);
        s_cFill = top; s_cFill2 = bot; s_tileY = y; s_tileH = h;
        let ink = ~~((on || armed) ? theme.kInk : theme.kAmber), lab = ~~((on || armed) ? theme.kInk : theme.kLabel);
        if (kind != VI_RUN) {                                
            if (armed) b = __snprintf( (40), "HOLD B AGAIN: DELETE %d", kind == VI_DEL_PICKED ? picked : s_runListN);
            else if (kind == VI_DEL_PICKED) b = __snprintf( (40), "DELETE PICKED (%d)", picked);
            else b = __snprintf( (40), "DELETE ALL RUNS (%d)", s_runListN);
            txt(b, x + 10, y + ~~(h / 2) + 1, ML_DATUM, FONT_TEXT, armed ? TFT_WHITE : (on ? theme.kInk : theme.kRedHot));
            if (!armed) txt("B, THEN HOLD B", x + w - 10, y + ~~(h / 2), MR_DATUM, FONT_LABEL, lab);
            continue;
        }
        let tx = ~~(x + 10);
        if (shell.viewPicked(i)) {                          
            spr.fillRect(x + 8, Y(y + ~~(h / 2) - 5), 10, 10, on ? theme.kInk : theme.kRedHot);
            tx = x + 24;
        }
        b = __snprintf( (40), "RUN %04u", ~~s_runList[i]);
        txt(b, tx, y + ~~(h / 2) + 1, ML_DATUM, FONT_TEXT, ink);
        runLenText(b, (40), s_runBytes[i]);
        txt(b, x + w - 10, y + ~~(h / 2), MR_DATUM, FONT_LABEL, lab);
    }
}
function chartLine(v, n, lo, hi, X0, Y0, X1, Y1, c) {
    let px = 0, py = 0; let have = false;
    for (let i = ~~(0); i < n; i++) {
        if (v[i] <= kNoVal + 1.0) { have = false; continue; }
        let x = X0 + (X1 - X0) * (n > 1 ? i / +(n - 1) : 0.0);
        let y = Y1 - (Y1 - Y0) * clamp01((v[i] - lo) / (hi - lo));
        if (have) spr.drawWideLine(px, Y(py), x, Y(y), 2.0, c, theme.kBg);
        px = x; py = y; have = true;
    }
}
function drawRunCharts() {
    s_cFill = theme.kBg; s_cFill2 = theme.kBg; s_tileY = 0; s_tileH = theme.kScreenH;
    let b = "";
    let ch = ~~(shell.viewChart());
    if (s_bandY == 0) {
        let len = ""; runLenText(len, (24), runBytes(s_trRun));
        b = __snprintf( (48), "RUN %04u " + DOT + " %s", ~~s_trRun, len);
        txt(b, theme.kMargin + 4, 11, TL_DATUM, FONT_LABEL, theme.kAmber);
        b = __snprintf( (48), "%s %d/%d", kChartName[ch], ch + 1, kViewCharts);
        txt(b, theme.kScreenW - theme.kMargin - 4, 11, TR_DATUM, FONT_LABEL, theme.kLabel);
    }
    if (s_trFail || s_trN < 2) {
        txt(s_trFail ? "CAN'T READ THIS RUN" : "RUN TOO SHORT", theme.kScreenW / 2, 115, MC_DATUM, FONT_TITLE, theme.kLabel);
        return;
    }
    let Y0 = ~~(36), Y1 = ~~(196);
    let grid = ~~(theme.kWire);
    if (ch == 0) {                                           
        let lab = [ "TIME", "DISTANCE", "TOP SPEED", "PEAK RPM", "PEAK BHP", "CORNER G", "ACCEL G", "BRAKE G" ];
        for (let i = ~~(0); i < 8; i++) {
            let col_ = ~~(~~(i / 4)), row = ~~(i % 4);
            let x = ~~(16 + col_ * 152), y = ~~(44 + row * 40);
            switch (i) {
                case 0: if (s_trDur >= 60.0) b = __snprintf( (48), "%d:%02d", ~~(s_trDur / 60), ~~s_trDur % 60);
                        else b = __snprintf( (48), "%d S", ~~s_trDur); break;
                case 1: b = __snprintf( (48), "%.1f KM", s_trDist); break;
                case 2: b = __snprintf( (48), "%d KM/H", ~~lroundf(s_trPkKmh)); break;
                case 3: b = __snprintf( (48), "%d", ~~lroundf(s_trPkRpm)); break;
                case 4: b = __snprintf( (48), "%d", ~~lroundf(s_trPkHp)); break;
                case 5: b = __snprintf( (48), "%.2f", s_trPkLat); break;
                case 6: b = __snprintf( (48), "%.2f", s_trPkAcc); break;
                default: b = __snprintf( (48), "%.2f", s_trPkBrk); break;
            }
            txt(lab[i], x, y, TL_DATUM, FONT_LABEL, theme.kLabel);
            txt(b, x, y + 12, TL_DATUM, FONT_TITLE, theme.kAmber);
        }
        if (s_trMarks > 0) {
            b = __snprintf( (48), "%d LAP MARKS", s_trMarks);
            txt(b, theme.kScreenW - 14, 204, BR_DATUM, FONT_LABEL, theme.kLabel);
        }
        return;
    }
    if (ch >= 1 && ch <= 4) {                                
        let X0 = ~~(34), X1 = ~~(theme.kScreenW - 36), Y0 = ~~(32), Y1 = ~~(158);
        let pc = kPageCh[ch - 1];
        let lo = __arr(4, 0), hi = __arr(4, 0); let cnt = __arr(4, 0);
        let any = ~~(0);
        for (let k = ~~(0); k < 4; k++) {
            let v = s_tr[pc[k]];
            let mn = 1e9, mx = -1e9; cnt[k] = 0;
            for (let i = ~~(0); i < s_trN; i++) if (v[i] > kNoVal + 1.0) { mn = fminf(mn, v[i]); mx = fmaxf(mx, v[i]); cnt[k]++; }
            if (cnt[k] < 2) { mn = 0; mx = 1; }
            tcRange(pc[k], mn, mx); lo[k] = s_tcLo; hi[k] = s_tcHi;
            if (cnt[k] >= 2) any++;
        }
        for (let g = ~~(0); g <= 4; g++) {                       
            let y = ~~(Y1 - (Y1 - Y0) * g / 4);
            if (y >= s_bandY && y < s_bandY + theme.kBandH) spr.drawFastHLine(X0, y - s_bandY, X1 - X0, grid);
            if (cnt[0] >= 2) { tcNum(b, (48), pc[0], lo[0] + (hi[0] - lo[0]) * g / 4); txt(b, X0 - 4, y, MR_DATUM, FONT_LABEL, kSerC[0]); }
            if (cnt[1] >= 2) { tcNum(b, (48), pc[1], lo[1] + (hi[1] - lo[1]) * g / 4); txt(b, X1 + 4, y, ML_DATUM, FONT_LABEL, kSerC[1]); }
        }
        if (!any) txt("NO DATA FOR THESE IN THIS RUN", (X0 + X1) / 2, (Y0 + Y1) / 2, MC_DATUM, FONT_LABEL, theme.kLabel);
        for (let k = ~~(3); k >= 0; k--) if (cnt[k] >= 2) chartLine(s_tr[pc[k]], s_trN, lo[k], hi[k], X0, Y0, X1, Y1, kSerC[k]);
        
        txt("0", X0, Y1 + 9, MC_DATUM, FONT_LABEL, theme.kLabel);
        timeText(b, (48), s_trDur / 2); txt(b, (X0 + X1) / 2, Y1 + 9, MC_DATUM, FONT_LABEL, theme.kLabel);
        timeText(b, (48), s_trDur);     txt(b, X1, Y1 + 9, MC_DATUM, FONT_LABEL, theme.kLabel);
        
        let LW = ~~((theme.kScreenW - 2 * theme.kMargin) / 4), LY = ~~(184);
        for (let k = ~~(0); k < 4; k++) {
            let c = ~~(pc[k]), x = ~~(theme.kMargin + 2 + k * LW);
            let ok = cnt[k] >= 2;
            if (LY - 4 >= s_bandY && LY - 4 < s_bandY + theme.kBandH) spr.fillRect(x, LY - 4 - s_bandY, 8, 8, ok ? kSerC[k] : theme.kDotOff);
            txt(kTcName[c], x + 12, LY, ML_DATUM, FONT_LABEL, ok ? kSerC[k] : theme.kDotOff);
            if (!ok) b = __snprintf( (48), "NO DATA");
            else if (kTcMode[c] == 1) { let m = ""; tcNum(m, (12), c, hi[k]); b = __snprintf( (48), "+/-%s %s", m, kTcUnit[c]); }
            else { let a0 = "", a1 = ""; tcNum(a0, (12), c, lo[k]); tcNum(a1, (12), c, hi[k]); b = __snprintf( (48), "%s-%s %s", a0, a1, kTcUnit[c]); }
            txt(b, x, LY + 14, ML_DATUM, FONT_LABEL, theme.kLabel);
        }
        return;
    }
    
    let cx = ~~(theme.kScreenW / 2), cy = ~~((Y0 + Y1) / 2), R = ~~((Y1 - Y0) / 2);
    let sc = R / 0.8;                                     
    if (cy >= s_bandY && cy < s_bandY + theme.kBandH) spr.drawFastHLine(cx - R, cy - s_bandY, 2 * R, grid);
    vrun(cx, cy - R, cy + R, grid);
    for (let k = ~~(0); k < 48; k++) {                           
        let a0 = k * 6.2831853 / 48, a1 = (k + 1) * 6.2831853 / 48;
        let c0 = cosf(a0), c1 = cosf(a1);
        let x0 = cx + sinf(a0) * vehicle.kGLimLat * sc, y0 = cy - c0 * (c0 >= 0.0 ? vehicle.kGLimAccel : vehicle.kGLimBrake) * sc;
        let x1 = cx + sinf(a1) * vehicle.kGLimLat * sc, y1 = cy - c1 * (c1 >= 0.0 ? vehicle.kGLimAccel : vehicle.kGLimBrake) * sc;
        spr.drawLine(~~x0, Y(y0), ~~x1, Y(y1), theme.kRedDim);
    }
    spr.drawEllipse(cx, Y(cy), ~~(0.4 * sc), ~~(0.4 * sc), grid);
    for (let i = ~~(0); i < s_trN; i++) {
        let x = ~~(cx + ~~lroundf(fmaxf(-0.8, fminf(0.8, s_tr[TC_LAT][i])) * sc));
        let y = ~~(cy - ~~lroundf(fmaxf(-0.8, fminf(0.8, s_tr[TC_LON][i])) * sc));
        if (y + 2 < s_bandY || y - 1 >= s_bandY + theme.kBandH) continue;
        spr.fillRect(x - 1, y - 1 - s_bandY, 3, 3, theme.kOrange);
    }
    txt("ACCEL", cx, Y0 - 2, BC_DATUM, FONT_LABEL, theme.kLabel);
    txt("BRAKE", cx, Y1 + 12, BC_DATUM, FONT_LABEL, theme.kLabel);
    b = __snprintf( (48), "L %.2f", s_trPkLat);
    txt(b, 16, cy, ML_DATUM, FONT_LABEL, theme.kLabel);
    txt("0.4 G RING", theme.kScreenW - 14, Y1 + 12, BR_DATUM, FONT_LABEL, theme.kLabel);
}
function drawRunViewer() {
    spr.fillSprite(theme.kBg);
    if (shell.viewMode() == VIEW_LIST) drawRunList();
    else {
        drawRunCharts();
        if (shell.viewArmed()) {                            
            let y = ~~(theme.kScreenH - 34), x = ~~(theme.kMargin), w = ~~(theme.kScreenW - 2 * theme.kMargin), h = ~~(28);
            tileBody(x, y, w, h, theme.kRed, theme.kRedDeep);
            s_cFill = theme.kRed; s_cFill2 = theme.kRedDeep; s_tileY = y; s_tileH = h;
            let b = ""; b = __snprintf( (40), "HOLD B AGAIN: DELETE RUN %04u", ~~s_trRun);
            txt(b, theme.kScreenW / 2, y + ~~(h / 2) + 1, MC_DATUM, FONT_LABEL, TFT_WHITE);
        }
    }
    s_alpha = 1.0;
    drawLegend(1.0);
    drawInfoBar();
}
let s_rowBuf = "";
let s_hdrBuf = "";
function altHeader() {                             
    if (!D.baroOk) s_hdrBuf = __snprintf( (48), "NO BAROMETER");
    else s_hdrBuf = __snprintf( (48), "NOW %s " + DOT + " REF %.1f HPA " + DOT + " %s", altText(s_alt), settings.seaLevelKpa() * 10.0, slpTag());
    return s_hdrBuf;
}
function rowValue(r) {
    if (shell.rowLocked(r)) return "PARKED";
    switch (r) {
        case ROW_ELOAD: s_rowBuf = __snprintf( (40), "%s", I.running ? "IDLE TEST" : "ENGINE OFF"); break;
        case ROW_ALT:
            if (!D.baroOk) s_rowBuf = __snprintf( (40), "NO BAROMETER");
            else s_rowBuf = __snprintf( (40), "%s " + DOT + " %s", altText(s_alt), slpTag());
            break;
        case ROW_REC:
            if (R.active) s_rowBuf = __snprintf( (40), "REC " + DOT + " RUN %d", ~~R.run);
            else if (S.fsOk) s_rowBuf = __snprintf( (40), "%luK FREE", ~~S.freeKB);
            else s_rowBuf = __snprintf( (40), "STORAGE ERROR");
            break;
        case ROW_DISP:  s_rowBuf = __snprintf( (40), "BRIGHT %d/5", ~~settings.value(S_BRIGHT) + 1); break;
        case ROW_CAR:   s_rowBuf = __snprintf( (40), "%s", S.imuId ? (S.fwdLearned ? "IMU OK" : "FWD LEARNING") : "IMU MISSING"); break;
        case ROW_SYS:   s_rowBuf = __snprintf( (40), "V" + FW_VERSION); break;
        case ROW_REMAP: s_rowBuf = __snprintf( (40), "OFFLINE"); break;
        case ROW_HOME:  s_rowBuf = __snprintf( (40), "SET %d M", ~~lroundf(settings.homeElevationM())); break;
        case ROW_TRIM:  s_rowBuf = __snprintf( (40), "B +10 " + DOT + " HOLD -10"); break;
        case ROW_STD:   s_rowBuf = __snprintf( (40), "%s", settings.value(S_SLP) ? "1013 HPA" : "IN USE"); break;
        case ROW_STORAGE:
            if (S.fsOk) s_rowBuf = __snprintf( (40), "%luK " + DOT + " ~%d H " + DOT + " %d RUNS", ~~S.freeKB,
                                 ~~(S.freeKB * 1024 / 1008000), ~~S.runs);       
            else s_rowBuf = __snprintf( (40), "STORAGE ERROR");
            break;
        case ROW_LAP:
            if (R.active) s_rowBuf = __snprintf( (40), "%d MARKED", ~~R.markers);
            else s_rowBuf = __snprintf( (40), "WHILE RECORDING");
            break;
        case ROW_BRIGHT: return settings.valueText(S_BRIGHT);
        case ROW_LEDB:   return settings.valueText(S_LEDB);
        case ROW_HINTS:  return settings.valueText(S_HINTS);
        case ROW_THEME:  return settings.valueText(S_THEME);
        case ROW_BOOT:   return settings.valueText(S_BOOTANIM);
        case ROW_BOOTTEST: s_rowBuf = __snprintf( (40), "B PLAYS IT"); break;
        case ROW_AUTOON: return settings.valueText(S_AUTOON);
        case ROW_AUTOREC:
            if (!settings.value(S_AUTOREC)) s_rowBuf = __snprintf( (40), "OFF");
            else { let s = ~~(R.loopS > 1200 ? 1200 : R.loopS);
                   s_rowBuf = __snprintf( (40), "ON " + DOT + " %lu:%02lu KEPT", ~~(~~(s / 60)), ~~(s % 60)); }
            break;
        case ROW_LEVEL:  s_rowBuf = __snprintf( (40), "%s", S.imuId ? "HOLD STILL 2 S" : "IMU MISSING"); break;
        case ROW_GCUT:   return settings.valueText(S_GCUT);
        case ROW_RUNS:
            if (S.fsOk) s_rowBuf = __snprintf( (40), "%d RUNS", ~~S.runs);
            else s_rowBuf = __snprintf( (40), "STORAGE ERROR");
            break;
        case ROW_EXIT:   s_rowBuf = __snprintf( (40), "A+B ALSO"); break;
        case ROW_CLRDTC: s_rowBuf = __snprintf( (40), "%s", S.canBitrate ? "ECU MODE 04" : "NO ECU"); break;
        case ROW_TRIP:
            if (I.kmplTrip > 0.0) s_rowBuf = __snprintf( (40), "AVG %.1f KM/L", I.kmplTrip);
            else s_rowBuf = __snprintf( (40), "AVG --");
            break;
        case ROW_ABOUT:
            if (shell.aboutPage() == 0) s_rowBuf = __snprintf( (40), "V" + FW_VERSION + " " + DOT + " %s", __DATE__);
            else if (shell.aboutPage() == 1) {
                if (S.canBitrate) s_rowBuf = __snprintf( (40), "ECU %luK %03X LIVE", ~~(S.canBitrate / 1000), S.canReqId);
                else s_rowBuf = __snprintf( (40), "ECU NOT CONNECTED");
            } else s_rowBuf = __snprintf( (40), "IMU %s " + DOT + " BARO %s", S.imuId ? (S.fwdLearned ? "LVL FWD" : "LVL") : "--",
                            S.baroId == 0x60 ? "BME280" : (S.baroId ? "BMP280" : "--"));
            break;
        case ROW_RESET: s_rowBuf = __snprintf( (40), "KEEPS IMU + RUNS"); break;
        case ROW_QR:    s_rowBuf = __snprintf( (40), "GITHUB"); break;
        default: s_rowBuf = __snprintf( (40), " "); break;
    }
    return s_rowBuf;
}
function settingsKey() {
    let k = ~~(mix(mix(mix(shell.section(), shell.selected()), shell.armed()), shell.parked()));
    k = mix(k, shell.aboutPage()); k = mix(k, shell.qrOpen()); k = mix(k, shell.storageOpen()); k = mix(k, s_storeSeq);
    k = mix(k, shell.viewArmed()); k = mix(k, shell.viewPickedCount()); k = mix(k, shell.viewItems());
    for (let i = ~~(0); i < s_runListN && i < 32; i++) k = mix(k, shell.viewPicked(i));
    for (let i = ~~(0); i < S_COUNT; i++) k = mix(k, settings.value(i));
    k = mix(k, D.baroOk); k = mix(k, ~~lroundf(s_alt)); k = mix(k, R.active); k = mix(k, R.run); k = mix(k, R.markers);
    k = mix(k, S.freeKB / 4); k = mix(k, S.runs); k = mix(k, S.fsOk); k = mix(k, S.imuId); k = mix(k, S.fwdLearned);
    k = mix(k, S.canBitrate / 1000); k = mix(k, q(I.kmplTrip, 0.1));
    if (shell.armed()) k = mix(k, (s_now - shell.armedMs()) / 100);
    k = mix(k, shell.viewMode()); k = mix(k, shell.viewSel()); k = mix(k, shell.viewChart());
    k = mix(k, s_runListSeq); k = mix(k, s_traceSeq);
    if (shell.eloadOpen()) {
        k = mix(k, 7 + shell.eloadStep()); k = mix(k, q(shell.eloadProgress(), 0.02));
        k = mix(k, I.live); k = mix(k, I.running); k = mix(k, ~~__strlen(shell.eloadErr()));   
        for (let v = ~~(0); v < EV_COUNT; v++) { k = mix(k, q(shell.eloadBase(v), 0.01)); k = mix(k, q(shell.eloadWith(v), 0.01)); }
    }
    return k;
}
function menuAnimating() {
    let n = ~~(shell.rowCount(shell.section()));
    return (s_now - s_menuMs) < ~~(theme.kMoveMs + n * theme.kStaggerMs + 50) ||   
           (s_now - s_menuSelMs) < ~~theme.kLitBlendMs + 50;                     
}
let kTickGreen = ~~(0x3E4B);
let s_cookShown = false;
let s_cookKey = ~~(0);
function cookedText(s, x, y, d, f, c, bg) {
    s_cFill = bg; s_cFill2 = bg; s_tileY = 0; s_tileH = theme.kScreenH;
    txt(s, x, y, d, f, c);
}
function cookedWord(r) {
    return r <= 1 ? "CAN DRIVE AWAY" : (r == 3 ? "CAN DRIVE" : (r >= 5 ? "CAN'T DRIVE" : (r == 2 ? "FINE-ISH" : "SHAKEN")));
}
function drawCookedDialog() {
    spr.fillSprite(theme.kBg);
    let X = ~~(14), Yt = ~~(26), W = ~~(theme.kScreenW - 28), H = ~~(theme.kScreenH - 52);
    tileBody(X, Yt, W, H, theme.kCoral, theme.kCoralDeep);
    let b = "";
    if (shell.cookedRatingJustSaved()) {                    
        let e = easeOutCubic((s_now - shell.cookedSavedMs()) / 350.0);
        let cx = ~~(theme.kScreenW / 2), cy = ~~(Yt + 78);
        let t = 9.0;
        
        let a = clamp01(e * 2.0), bb = clamp01(e * 2.0 - 1.0);
        let x0 = cx - 34, y0 = cy, x1 = cx - 10, y1 = cy + 24, x2 = cx + 38, y2 = cy - 30;
        if (a > 0.0)  spr.drawWideLine(x0, Y(y0), x0 + (x1 - x0) * a, Y(y0 + (y1 - y0) * a), t, kTickGreen, theme.kCoral);
        if (bb > 0.0) spr.drawWideLine(x1, Y(y1), x1 + (x2 - x1) * bb, Y(y1 + (y2 - y1) * bb), t, kTickGreen, theme.kCoral);
        cookedText("RATING SAVED", cx, Yt + H - 46, MC_DATUM, FONT_TITLE, theme.kInk, theme.kCoralDeep);
        b = __snprintf( (24), "%d / 5 " + DOT + " %s", shell.cookedRating(), cookedWord(shell.cookedRating()));
        cookedText(b, cx, Yt + H - 20, MC_DATUM, FONT_LABEL, theme.kCoralLabel, theme.kCoralDeep);
        return;
    }
    cookedText("HOW COOKED", theme.kScreenW / 2, Yt + 24, MC_DATUM, FONT_TITLE, theme.kInk, theme.kCoral);
    cookedText("ARE YOU?", theme.kScreenW / 2, Yt + 48, MC_DATUM, FONT_TITLE, theme.kInk, theme.kCoral);
    cookedText("PEAK G OVER 2.0. RATE IT 1-5", theme.kScreenW / 2, Yt + 70, MC_DATUM, FONT_LABEL, theme.kCoralLabel, theme.kCoral);
    
    let n = ~~(5), bw = ~~(44), gap = ~~(8), rowW = ~~(n * bw + (n - 1) * gap);
    
    let x0 = ~~((theme.kScreenW - rowW) / 2), y0 = ~~(Yt + 86);
    for (let i = ~~(1); i <= n; i++) {
        let x = ~~(x0 + (i - 1) * (bw + gap));
        let on = i == shell.cookedRating();
        let bg = ~~(on ? theme.kInk : blend(theme.kCoral, theme.kCoralDeep, 0.5));
        spr.fillRoundRect(x, Y(y0), bw, 30, 4, bg);
        b = __snprintf( (24), "%d", i);
        cookedText(b, x + ~~(bw / 2), y0 + 15, MC_DATUM, FONT_VALUE, on ? theme.kCoral : theme.kInk, bg);
    }
    
    let ly = ~~(y0 + 40), lh = ~~(11);
    let c1 = ~~(x0 + ~~(bw / 2)), c3 = ~~(x0 + 2 * (bw + gap) + ~~(bw / 2)), c5 = ~~(x0 + 4 * (bw + gap) + ~~(bw / 2));
    cookedText("CAN DRIVE", c1, ly, MC_DATUM, FONT_LABEL, theme.kInk, theme.kCoral);
    cookedText("AWAY", c1, ly + lh, MC_DATUM, FONT_LABEL, theme.kInk, theme.kCoral);
    cookedText("CAN", c3, ly, MC_DATUM, FONT_LABEL, theme.kInk, theme.kCoral);
    cookedText("DRIVE", c3, ly + lh, MC_DATUM, FONT_LABEL, theme.kInk, theme.kCoral);
    cookedText("CAN'T", c5, ly, MC_DATUM, FONT_LABEL, theme.kInk, theme.kCoral);
    cookedText("B UP  " + DOT + "  HOLD B DOWN  " + DOT + "  A SUBMIT", theme.kScreenW / 2, Yt + H - 14, MC_DATUM, FONT_LABEL, theme.kInk, theme.kCoralDeep);
    drawLegend(1.0);                                         
}
let kElName = [ "ECU VOLTS", "IDLE RPM", "LOAD %", "MAP KPA", "FUEL L/H" ];
function elFmt(b, n, v, x, delta) {
    if (x < -0.5 && !delta) { b = __snprintf( n, "--"); return; }
    switch (v) {
        case EV_VOLT: b = __snprintf( n, delta ? "%+.2f" : "%.2f", x); break;
        case EV_RPM:  b = __snprintf( n, delta ? "%+.0f" : "%.0f", x); break;
        case EV_FUEL: b = __snprintf( n, delta ? "%+.2f" : "%.2f", x); break;
        default:      b = __snprintf( n, delta ? "%+.1f" : "%.1f", x); break;
    }
}
function drawEload() {
    spr.fillSprite(theme.kBg);
    let b = "";
    let st = ~~(shell.eloadStep());
    if (s_bandY == 0) {
        s_cFill = theme.kBg; s_cFill2 = theme.kBg; s_tileY = 0; s_tileH = 30;
        txt("SETTINGS " + DOT + " ELECTRICAL LOAD", theme.kMargin + 4, 11, TL_DATUM, FONT_LABEL, theme.kAmber);
        /*static hoisted*/
        let s0 = ~~(shell.eloadStep());
        txt(kStepTxt[s0 > 4 ? 4 : s0], theme.kScreenW - theme.kMargin - 70, 11, TR_DATUM, FONT_LABEL, theme.kLabel);
    }
    
    let TX = ~~(theme.kMargin), TY = ~~(32), TW = ~~(theme.kScreenW - 2 * theme.kMargin), TH = ~~(58);
    tileBody(TX, TY, TW, TH, theme.kCoral, theme.kCoralDeep);
    s_cFill = theme.kCoral; s_cFill2 = theme.kCoralDeep; s_tileY = TY; s_tileH = TH; s_alpha = 1.0;
    let l1 = ""; let l2 = "";
    let dF = shell.eloadWith(EV_FUEL) - shell.eloadBase(EV_FUEL);
    switch (st) {
        case EL_BASE_WAIT: l1 = "ALL LOADS OFF, IDLING"; l2 = "LIGHTS, BLOWER, A/C OFF " + DOT + " THEN PRESS B"; break;
        case EL_BASE_MEAS: l1 = "MEASURING BASELINE";    l2 = "6 S " + DOT + " KEEP STILL " + DOT + " A HOLD CANCELS"; break;
        case EL_LOAD_WAIT: l1 = "SWITCH ONE LOAD ON";    l2 = "WAIT 3 S FOR THE IDLE " + DOT + " THEN PRESS B"; break;
        case EL_LOAD_MEAS: l1 = "MEASURING WITH LOAD";   l2 = "6 S " + DOT + " KEEP STILL " + DOT + " A HOLD CANCELS"; break;
        default: {
            let w = dF * vehicle.kWattsPerLph;
            b = __snprintf( (48), "%+.0f W " + DOT + " %+.2f L/H", w, dF); l1 = b;
            l2 = "WHAT THIS LOAD COSTS AT IDLE (W ESTIMATED)";
            break;
        }
    }
    let err = shell.eloadErr();
    let bad = err[0] || ((st == EL_BASE_WAIT || st == EL_LOAD_WAIT) && (!I.live || !I.running));
    if (bad) l2 = err[0] ? err : (!I.live ? "NO ECU DATA" : "START THE ENGINE");
    txt(l1, TX + 10, TY + 17, ML_DATUM, FONT_TITLE, theme.kInk);
    txt(l2, TX + 10, TY + 38, ML_DATUM, FONT_LABEL, bad ? theme.kRedDeep : theme.kInk);
    if (st == EL_BASE_MEAS || st == EL_LOAD_MEAS) {
        let bx = ~~(TX + 10), bw = ~~(TW - 20), by = ~~(TY + TH - 10);
        spr.fillRect(bx, Y(by), bw, 4, theme.kCoralDeep);
        let fw = ~~(~~(bw * shell.eloadProgress()));
        if (fw > 0) spr.fillRect(bx, Y(by), fw, 4, theme.kInk);
    }
    
    let X0 = ~~(theme.kMargin + 6), CO = ~~(168), CW = ~~(232), CD = ~~(theme.kScreenW - theme.kMargin - 6), HY = ~~(102);
    txt("LOADS OFF", CO, HY, MR_DATUM, FONT_LABEL, theme.kLabel);
    txt("LOAD ON", CW, HY, MR_DATUM, FONT_LABEL, theme.kLabel);
    txt("CHANGE", CD, HY, MR_DATUM, FONT_LABEL, theme.kLabel);
    for (let v = ~~(0); v < EV_COUNT; v++) {
        let y = ~~(HY + 16 + v * 17);
        if (y - 9 > s_bandY + theme.kBandH || y + 9 < s_bandY) continue;
        if (v & 1) { spr.fillRect(theme.kMargin, Y(y - 8), theme.kScreenW - 2 * theme.kMargin, 16, theme.kSurface); s_cFill = theme.kSurface; }
        else s_cFill = theme.kBg;
        s_cFill2 = s_cFill; s_tileY = y - 8; s_tileH = 16;
        let a = shell.eloadBase(v), w = shell.eloadWith(v);
        txt(kElName[v], X0, y, ML_DATUM, FONT_LABEL, theme.kLabel);
        elFmt(b, (48), v, a, false); txt(b, CO, y, MR_DATUM, FONT_TEXT, a > -0.5 ? theme.kInk : theme.kDotOff);
        elFmt(b, (48), v, w, false); txt(b, CW, y, MR_DATUM, FONT_TEXT, w > -0.5 ? theme.kInk : theme.kDotOff);
        if (a > -0.5 && w > -0.5) { elFmt(b, (48), v, w - a, true); txt(b, CD, y, MR_DATUM, FONT_TEXT, theme.kAmber); }
        else txt("--", CD, y, MR_DATUM, FONT_TEXT, theme.kDotOff);
    }
    {   
        let y = ~~(HY + 16 + EV_COUNT * 17);
        if (!(y - 9 > s_bandY + theme.kBandH || y + 9 < s_bandY)) {
            if (EV_COUNT & 1) { spr.fillRect(theme.kMargin, Y(y - 8), theme.kScreenW - 2 * theme.kMargin, 16, theme.kSurface); s_cFill = theme.kSurface; }
            else s_cFill = theme.kBg;
            s_cFill2 = s_cFill; s_tileY = y - 8; s_tileH = 16;
            let a = shell.eloadBase(EV_FUEL), w = shell.eloadWith(EV_FUEL);
            txt("POWER W", X0, y, ML_DATUM, FONT_LABEL, theme.kLabel);
            txt("--", CO, y, MR_DATUM, FONT_TEXT, theme.kDotOff);
            txt("--", CW, y, MR_DATUM, FONT_TEXT, theme.kDotOff);
            if (a > -0.5 && w > -0.5) { b = __snprintf( (48), "%+.0f", (w - a) * vehicle.kWattsPerLph); txt(b, CD, y, MR_DATUM, FONT_TEXT, theme.kAmber); }
            else txt("--", CD, y, MR_DATUM, FONT_TEXT, theme.kDotOff);
        }
    }
    s_cFill = theme.kBg; s_cFill2 = theme.kBg; s_alpha = 1.0;
    drawLegend(1.0);
    drawInfoBar();
}
function storeRow(i, c, hollow, name, val) {
    let X0 = ~~(theme.kMargin + 4), W = ~~(theme.kScreenW - 2 * X0), y = ~~(84 + i * 23);
    if (hollow) { spr.drawRect(X0, Y(y - 6), 12, 12, theme.kLabel); spr.fillRect(X0 + 2, Y(y - 4), 8, 8, c); }
    else spr.fillRect(X0, Y(y - 6), 12, 12, c);
    txt(name, X0 + 20, y, ML_DATUM, FONT_LABEL, theme.kLabel);
    txt(val, X0 + W, y, MR_DATUM, FONT_TEXT, theme.kAmber);
}
const SG_FW = 0;
const SG_SPARE = 1;
const SG_SET = 2;
const SG_REC = 3;
const SG_LOOP = 4;
const SG_FREE = 5;
const SG_SYS = 6;
const SG_N = 7;
const __enum_StoreSeg = {SG_FW: 0, SG_SPARE: 1, SG_SET: 2, SG_REC: 3, SG_LOOP: 4, SG_FREE: 5, SG_SYS: 6, SG_N: 7};

let kStoreRows = ~~(6);
function drawStorage() {
    spr.fillSprite(theme.kBg);
    s_cFill = theme.kBg; s_cFill2 = theme.kBg; s_tileY = 0; s_tileH = theme.kScreenH; s_alpha = 1.0;
    let m = s_store;
    let b = "";
    if (s_bandY == 0) {
        txt("SETTINGS " + DOT + " STORAGE", theme.kMargin + 4, 11, TL_DATUM, FONT_LABEL, theme.kAmber);
        txt("4 MB FLASH", theme.kScreenW - theme.kMargin - 4, 11, TR_DATUM, FONT_LABEL, theme.kLabel);
    }
    let fsFree = ~~(m.fsKB > m.fsUsedKB ? m.fsKB - m.fsUsedKB : 0);
    let nvsUsedKB = ~~((m.nvsUsedB + 1023) / 1024);
    let sysKB = ~~(m.flashKB > m.appSlotKB + m.nvsKB + m.fsKB ? m.flashKB - m.appSlotKB - m.nvsKB - m.fsKB : 0);
    let kb = __arr(SG_N, 0);
    kb[SG_FW] = m.fwKB; kb[SG_SPARE] = m.appSlotKB > m.fwKB ? m.appSlotKB - m.fwKB : 0; kb[SG_SET] = m.nvsKB;
    kb[SG_LOOP] = m.loopKB < m.fsUsedKB ? m.loopKB : m.fsUsedKB;
    kb[SG_REC] = m.fsUsedKB - kb[SG_LOOP]; kb[SG_FREE] = fsFree; kb[SG_SYS] = sysKB;
    let col = [ theme.kAmber, theme.kAmberDim, theme.kCoral, theme.kRedHot, theme.kRedDim, theme.kDotOff, theme.kLabel ];
    
    let ord = __arr(SG_N, 0); let n = ~~(0);
    for (let i = ~~(0); i < SG_N; i++) if (kb[i]) ord[n++] = i;
    for (let i = ~~(0); i < n; i++)
        for (let j = ~~(i + 1); j < n; j++)
            if (kb[ord[j]] > kb[ord[i]]) { let t = ~~(ord[i]); ord[i] = ord[j]; ord[j] = t; }
    
    let X0 = ~~(theme.kMargin + 4), W = ~~(theme.kScreenW - 2 * X0), BY = ~~(32), BH = ~~(26);
    let total = ~~(0); for (let i = ~~(0); i < n; i++) total += kb[ord[i]];
    if (!total) total = 1;
    let acc = ~~(0); let x = ~~(X0);
    for (let k = ~~(n - 1); k >= 0; k--) {
        let i = ~~(ord[k]);
        acc += kb[i];
        let x1 = ~~(X0 + ~~(~~W * acc / total));
        if (x1 < x + 3) x1 = x + 3;                          
        if (x1 > X0 + W) x1 = X0 + W;
        spr.fillRect(x, Y(BY), x1 - x, BH, col[i]);
        if (x1 < X0 + W) spr.drawFastVLine(x1, Y(BY), BH, theme.kBg);   
        x = x1 + 1;
    }
    txt("0", X0, BY + BH + 9, TL_DATUM, FONT_LABEL, theme.kLabel);
    txt("4 MB", X0 + W, BY + BH + 9, TR_DATUM, FONT_LABEL, theme.kLabel);
    
    let shown = ~~(n <= kStoreRows ? n : kStoreRows - 1);
    for (let k = ~~(0); k < shown; k++) {
        let i = ~~(ord[k]);
        let name = "";
        switch (i) {
            case SG_FW:    name = "FIRMWARE";
                           b = __snprintf( (48), "%lu KB", ~~kb[i]); break;
            case SG_SPARE: name = "SPARE FOR UPDATES";
                           b = __snprintf( (48), "%lu KB", ~~kb[i]); break;
            case SG_SET:   name = "SETTINGS";
                           b = __snprintf( (48), "%lu / %lu KB", ~~nvsUsedKB, ~~kb[i]); break;
            case SG_REC:   name = "RECORDINGS";
                           b = __snprintf( (48), "%lu KB " + DOT + " %u RUNS", ~~kb[i], ~~m.runs); break;
            case SG_LOOP:  name = "LAST 20 MIN LOOP";
                           b = __snprintf( (48), "%lu KB", ~~kb[i]); break;
            case SG_FREE:  name = "FREE";
                           b = __snprintf( (48), "%lu KB " + DOT + " ~%lu MIN", ~~kb[i], ~~(kb[i] * 1024 / 16800)); break;
            default:       name = "BOOT + TABLES";
                           b = __snprintf( (48), "%lu KB", ~~kb[i]); break;
        }
        storeRow(k, col[i], i == SG_FREE, name, b);
    }
    if (shown < n) {
        let rest = ~~(0); for (let k = ~~(shown); k < n; k++) rest += kb[ord[k]];
        b = __snprintf( (48), "%lu KB", ~~rest);
        storeRow(shown, col[ord[shown]], false, "OTHER", b);
    }
    if (!m.fsOk) txt("RECORDING STORAGE ERROR", theme.kScreenW / 2, theme.kScreenH - 30, MC_DATUM, FONT_LABEL, theme.kRedHot);
    txt("ANY BUTTON GOES BACK", theme.kScreenW / 2, theme.kScreenH - 12, MC_DATUM, FONT_LABEL, theme.kAmber);
}
function drawRepoQr() {
    spr.fillSprite(theme.kBg);
    let M = ~~(5), Q = ~~(3);                                   
    let side = ~~((kRepoQrSize + 2 * Q) * M);               
    let x0 = ~~(theme.kMargin + 4), y0 = ~~((theme.kScreenH - side) / 2);
    spr.fillRect(x0, y0 - s_bandY, side, side, TFT_WHITE);
    for (let r = ~~(0); r < kRepoQrSize; r++) {
        let y = ~~(y0 + (Q + r) * M);
        if (y + M <= s_bandY || y >= s_bandY + theme.kBandH) continue;
        for (let c = ~~(0); c < kRepoQrSize; c++)
            if ((kRepoQr[r * kRepoQrStride + ~~(c / 8)] >> (7 - c % 8)) & 1)
                spr.fillRect(x0 + (Q + c) * M, y - s_bandY, M, M, TFT_BLACK);
    }
    s_cFill = theme.kBg; s_cFill2 = theme.kBg; s_tileY = 0; s_tileH = theme.kScreenH; s_alpha = 1.0;
    let tx = ~~(x0 + side + 12);
    txt("SOURCE", tx, y0 + 4, TL_DATUM, FONT_LABEL, theme.kLabel);
    txt("GITHUB", tx, y0 + 22, TL_DATUM, FONT_TITLE, theme.kAmber);
    txt("thedutta /", tx, y0 + 56, TL_DATUM, FONT_LABEL, theme.kSevTip);
    txt("Honda-L12B-", tx, y0 + 72, TL_DATUM, FONT_LABEL, theme.kSevTip);
    txt("Digital_Gauge", tx, y0 + 88, TL_DATUM, FONT_LABEL, theme.kSevTip);
    txt("FIRMWARE, CAD,", tx, y0 + 124, TL_DATUM, FONT_LABEL, theme.kLabel);
    txt("DOCS + SIM", tx, y0 + 140, TL_DATUM, FONT_LABEL, theme.kLabel);
    txt("ANY BUTTON", tx, y0 + side - 28, TL_DATUM, FONT_LABEL, theme.kAmber);
    txt("GOES BACK", tx, y0 + side - 12, TL_DATUM, FONT_LABEL, theme.kAmber);
}
function drawSettings() {
    if (shell.qrOpen()) { drawRepoQr(); return; }
    if (shell.storageOpen()) { drawStorage(); return; }
    if (shell.eloadOpen()) { drawEload(); return; }
    if (shell.viewMode() != VIEW_NONE) { drawRunViewer(); return; }
    spr.fillSprite(theme.kBg);
    let sec = ~~(shell.section());
    
    if (s_bandY < 30) {                                      
        s_cFill = theme.kBg; s_cFill2 = theme.kBg; s_tileY = 0; s_tileH = 30;
        s_alpha = easeOutCubic((s_now - s_menuMs) / +theme.kMoveMs);
        txt(shell.sectionTitle(sec), theme.kMargin + 4, sec == SEC_ALT ? 6 : 11, TL_DATUM, FONT_LABEL, theme.kAmber);
        if (sec == SEC_ALT) txt(altHeader(), theme.kMargin + 4, 18, TL_DATUM, FONT_LABEL, theme.kLabel);
        s_alpha = 1.0;
    }
    let num = "";
    let n = ~~(shell.rowCount(sec));
    let vis = ~~(6);                                       
    let first = ~~(shell.selected() - (vis - 1)); if (first < 0) first = 0;
    for (let r = ~~(first); r < n && r < first + vis; r++) {
        let h = ~~(27);
        let y = ~~(31 + (r - first) * (h + 4));
        if (y > s_bandY + theme.kBandH || y + h < s_bandY) continue;
        let e = easeOutCubic((~~(s_now - s_menuMs) - r * theme.kStaggerMs) / +theme.kMoveMs);
        if (e <= 0.0) continue;
        let row = ~~(shell.rowAt(sec, r));
        let arm = shell.armed() && r == shell.selected();
        let locked = shell.rowLocked(row);
        let x = ~~(theme.kMargin + ~~((1.0 - e) * 24)), w = ~~(theme.kScreenW - 2 * theme.kMargin);
        let sel = clamp01((s_now - s_menuSelMs) / +theme.kLitBlendMs);
        let on = r == s_menuSel ? sel : (r == s_menuPrevSel ? 1.0 - sel : 0.0);
        let base = ~~(blend(theme.kSurface, theme.kBg, r * 0.07));          
        let hiT = ~~(arm ? theme.kRed : theme.kCoral), hiB = ~~(arm ? theme.kRedDim : theme.kCoralDeep);
        let top = ~~(blend(theme.kBg, blend(base, hiT, on), e));
        let bot = ~~(blend(theme.kBg, blend(base, hiB, on), e));
        tileBody(x, y, w, h, top, bot);
        s_cFill = top; s_cFill2 = bot; s_tileY = y; s_tileH = h; s_alpha = e;
        if (on > 0.5) {
            s_bx = x; s_by = y; s_bw = w; s_bh = h;
            hatch(x + ~~(w / 2), y + 4, ~~(w / 2) - 6, h - 8, blend(bot, hiB, 0.35));
            spr.setViewport(0, 0, theme.kScreenW, theme.kBandH, false);
        }
        let ink = ~~(blend(theme.kAmber, theme.kInk, on)), lab = ~~(blend(theme.kLabel, theme.kInk, on));
        if (locked) { ink = blend(ink, top, 0.5); lab = blend(lab, top, 0.5); }
        num = __snprintf( (4), "%02d", r + 1);
        txt(num, x + 10, y + ~~(h / 2), ML_DATUM, FONT_LABEL, lab);
        txt(shell.rowTitle(row), x + 34, y + ~~(h / 2) + 1, ML_DATUM, FONT_TEXT, ink);
        txt(arm ? "HOLD B" : rowValue(row), x + w - 10, y + ~~(h / 2), MR_DATUM, FONT_LABEL, lab);
        if (arm) {                                           
            let left = 1.0 - clamp01((s_now - shell.armedMs()) / +kArmMs);
            let bw = ~~(~~((w - 16) * left));
            if (bw > 0) spr.fillRect(x + 8, Y(y + h - 3), bw, 2, theme.kRedHot);
        }
    }
    s_alpha = 1.0;
    drawLegend(1.0);
    drawInfoBar();
}
function setStatus(st) { S = __clone(st); }
function setRun(r) { R = __clone(r); }
function recording() { return R.active; }
function baroValid() { return D.baroOk && s_altInit && isfinite(s_baroMean) && s_baroMean > 30.0; }
function baroMeanKpa() { return s_baroMean; }
function altitudeM() { return s_alt; }
function legendPoke(now) { s_legendMs = now; s_legendPoked = true; }
function begin() {
    tft.init();
    tft.setRotation(TFT_ROTATION);
    tft.fillScreen(theme.kBg);

    ledcAttach(PIN_TFT_BACKLIGHT, BL_LEDC_FREQ_HZ, BL_LEDC_RES_BITS);

    ledcSetup(BL_LEDC_CHANNEL, BL_LEDC_FREQ_HZ, BL_LEDC_RES_BITS);
    ledcAttachPin(PIN_TFT_BACKLIGHT, BL_LEDC_CHANNEL);

    backlight(0);                       
    s_litShown = settings.value(S_AUTOON) != 0;
    if (!s_litShown) {                  
        lcd.flush(tft); tft.writecommand(0x28);         
        lcd.flush(tft); tft.writecommand(0x10);         
    }
    spr.setColorDepth(16);
    spr.createSprite(theme.kScreenW, theme.kBandH);
    lcd.begin(tft);
    spr.setCallback(pixelUnder);
    for (let i = ~~(0); i < V_COUNT; i++) s_v[i] = 0.0;
    for (let k = ~~(0); k < kGSeg; k++) s_gPeak[k] = 0.0;
    for (let w = ~~(0); w < W_COUNT; w++) for (let k = ~~(0); k < kSpark; k++) s_spark[w][k] = 0.0;
    s_preset = PRESET_DYNAMIC;
    s_brickCount = 0;
    rebuild(false);
}
function gaugeUnderSplash(landed) {       
    s_preset = PRESET_DYNAMIC;
    collectNotes();
    s_brickCount = 0;
    rebuild(false);
    if (landed)                                   
        for (let i = ~~(0); i < s_brickCount; i++) {
            s_bricks[i].x = s_bricks[i].tx; s_bricks[i].y = s_bricks[i].ty;
            s_bricks[i].w = s_bricks[i].tw; s_bricks[i].h = s_bricks[i].th;
            s_bricks[i].moving = false; s_bricks[i].retained = 0;
            s_bricks[i].light = 1.0; s_bricks[i].lit = 1.0; s_bricks[i].content = 0.0;
        }
    firstLegend(s_now);
}
function endSplash() {
    bootlog.stage(bootlog.B_SPLASH_END);
    if (!s_splash) return;
    s_splash = false;
    if (!s_blLive) { s_blLive = true; backlight(dutyNow()); }   
    if (!s_splashZoom) gaugeUnderSplash(false);   
    s_splashZoom = false;
    if (s_testBoot) s_testBackMs = s_now + 1000;  
    s_forceFull = true;                           
    if (s_spPh >= 0) { splashStat(s_now); s_spPh = -1; }
    Serial.printf("SPLASH: %lu bands (assemble+hold): draw avg %lu us, push avg %lu us\n", ~~s_spBands,
        ~~(s_spBands ? ~~(s_spDraw / s_spBands) : 0), ~~(s_spBands ? ~~(s_spPush / s_spBands) : 0));
    Serial.printf("SPLASH: dive %lu bands: gauge avg %lu us, word avg %lu us, push avg %lu us; pre-band total %lu us\n",
        ~~s_dvBands, ~~(s_dvBands ? ~~(s_dvGauge / s_dvBands) : 0), ~~(s_dvBands ? ~~(s_dvWord / s_dvBands) : 0),
        ~~(s_dvBands ? ~~(s_dvPush / s_dvBands) : 0), ~~s_dvPre);
    for (let k = ~~(0); k < 3; k++) Serial.printf("SPLASH: phase %d render avg %lu us\n", k, ~~(s_spN[k] ? s_spR[k] / s_spN[k] : 0));
    Serial.printf("SPLASH: frames/avg/max ms  assemble %lu/%lu/%lu  hold %lu/%lu/%lu  dive %lu/%lu/%lu\n",
        ~~s_spN[0], ~~(s_spN[0] ? s_spSum[0] / s_spN[0] : 0), ~~s_spMax[0],
        ~~s_spN[1], ~~(s_spN[1] ? s_spSum[1] / s_spN[1] : 0), ~~s_spMax[1],
        ~~s_spN[2], ~~(s_spN[2] ? s_spSum[2] / s_spN[2] : 0), ~~s_spMax[2]);
    for (let b = ~~(0); b < 6; b++) s_bandBlack[b] = false;
}
function bootBegin(fadeAt) {
    s_bootStyle = ~~settings.value(S_BOOTANIM);
    s_holdMs = kHoldMs;
    if (s_bootStyle == BOOT_SYNC) {                
        s_bootStyle = BOOT_DUTTA;                  
        s_splash = true; s_splashMs = 0;
        s_syncPre = true; s_syncDrawn = false; s_syncInit = false; s_syncFadeAt = fadeAt; s_syncSkipMs = 0;
        
        s_syncInMs = theme.kSyncInMs;
        let hold = ~~(theme.kSyncDiveAtMs - ~~(fadeAt + theme.kSyncFadeMs) - kAsmMs);
        if (fadeAt == ~~theme.kSyncFadeAtMs && hold > kHoldMs) s_holdMs = hold;
        splashLayout(BOOT_DUTTA);                  
        return;
    }
    if (s_bootStyle == BOOT_NONE) { s_bootPlain = true; s_blRampMs = 1800; return; }
    s_cardSync = false;
    if (s_bootStyle == BOOT_HSYNC) {               
        s_bootStyle = BOOT_HONDA;
        s_card = true; s_cardMs = 0; s_cardKey = -1;
        s_cardSync = true; s_cardDone = false; s_cardSkip = 0; s_cardA = 0.0;
        if (fadeAt == ~~theme.kSyncFadeAtMs) {          
            s_cardS = theme.kSyncStillAtMs; s_cardF = fadeAt; s_cardD = theme.kSyncDiveAtMs;
        } else {                                                  
            s_cardS = fadeAt - theme.kSyncTestMs; s_cardF = fadeAt;
            s_cardD = fadeAt + 400 + kCardInMs + kCardHoldMs;
        }
        return;
    }
    if (s_bootStyle == BOOT_HONDA) { s_card = true; s_cardMs = 0; s_cardKey = -1; s_blRampMs = kCardInMs; return; }
    s_splash = true; s_splashMs = 0;              
    splashInit();
}
function startSplash(now) {
    if (!settings.value(S_AUTOON)) return;       
    bootBegin(~~theme.kSyncFadeAtMs);    
}
function testBoot(now) {                     
    s_testBoot = true; s_testBackMs = 0;
    s_shutMs = 0; s_setShown = false; s_cookShown = false;
    s_oldCount = 0; s_splashZoom = false;
    backlight(0); s_blLive = false; s_blFadeMs = 0;   
    bootBegin(now + theme.kSyncTestMs);
    revled.replayStartup(now, s_bootStyle == BOOT_DUTTA);
    s_forceFull = true;
}
function inSplash(now) {
    if (s_card) return s_cardSync ? !s_cardDone : (!s_cardMs || (now - s_cardMs) < ~~kCardMs);
    if (s_syncPre) return true;
    return s_splash && (!s_splashMs || (now - s_splashMs) < ~~(kAsmMs + s_holdMs + kZoomMs));
}
function skipSplash(now) {                   
    if (s_card && s_cardSync) { if (!s_cardSkip) { s_cardSkip = now ? now : 1; s_cardA0 = s_cardA; } return; }
    if (s_card) { let t0 = ~~(now - kCardMs); s_cardMs = t0 ? t0 : 1; return; }
    if (s_syncPre) { if (!s_syncSkipMs) s_syncSkipMs = now ? now : 1; return; }   
    if (s_splash) { let t0 = ~~(now - ~~(kAsmMs + s_holdMs + kZoomMs)); s_splashMs = t0 ? t0 : 1; }
}
function busy() { return s_splash || s_card || s_bootPlain || s_testBoot || s_shutMs != 0; }
function nextPreset(now) {
    s_now = now;
    if (inSplash(now)) return;
    endSplash();
    if (I.topMsg < MSG_COUNT && I.topPrio >= 9) { toast("ALERT " + DOT + " B TO ACKNOWLEDGE", now); return; }
    s_preset = s_preset >= PRESET_RETUNE - 1 ? PRESET_DYNAMIC : s_preset + 1;
    rebuild(true);
    toast(presetName(s_preset), now);
}
function home(now) {
    s_now = now;
    if (inSplash(now)) return;
    endSplash();
    if (s_preset == PRESET_DYNAMIC) return;       
    s_preset = PRESET_DYNAMIC;
    rebuild(true);
    toast(presetName(s_preset), now);
}
function showPage(p, now) {
    s_now = now;
    if (inSplash(now)) return;
    endSplash();
    if (p >= PRESET_COUNT || p == s_preset) return;
    s_preset = p;
    rebuild(true);
    toast(presetName(p), now);
}
function preset() { return s_preset; }
function toast(t, now) {
    s_toast = __snprintf( (40), "%s", t);
    s_toastMs = now;
    s_toastDur = theme.kPresetToastMs;
}
function prePass() {
    {   
        
        
        
        let gl = D.latG, gn = I.gradeOk ? D.longG - I.gradePct / 100.0 : D.longG;
        s_gLatOnly = !I.gradeOk;
        let gm = sqrtf(gl * gl + gn * gn);
        
        
        let real = isfinite(gm) && gm >= settings.value(S_GCUT) * 0.01;   
        s_v[V_LAT]  = real && isfinite(gl) ? gl : 0.0;
        s_v[V_LONG] = real && isfinite(gn) ? gn : 0.0;
    }
    s_v[V_GRADE] = smoothTo(s_v[V_GRADE], I.gradePct, 0.30);
    if (D.baroOk && isfinite(D.baroKpa) && D.baroKpa > 30.0) {
        let slp = ~~(settings.value(S_SLP));
        let a = settings.altitudeFor(D.baroKpa, settings.seaLevelKpa());
        if (!s_altInit) { s_alt = a; s_altRate = 0.0; s_baroMean = D.baroKpa; s_slpSeen = slp; s_altInit = true; }
        if (slp != s_slpSeen) { s_slpSeen = slp; s_alt = a; s_altRate = 0.0; }   
        let prev = s_alt;
        s_alt = smoothTo(s_alt, a, 1.0);                    
        s_baroMean = smoothTo(s_baroMean, D.baroKpa, 1.0);
        if (s_dt > 0.0) s_altRate = smoothTo(s_altRate, (s_alt - prev) / s_dt, 3.0);
    } else s_altInit = false;
    s_v[V_ECT]   = smoothTo(s_v[V_ECT],   D.coolantC, 0.50);
    s_v[V_IAT]   = smoothTo(s_v[V_IAT],   D.iatC,     0.50);
    s_v[V_CAB]   = smoothTo(s_v[V_CAB],   D.cabinC,   1.00);
    s_v[V_VOLT]  = smoothTo(s_v[V_VOLT],  D.batteryV, 0.30);
    s_v[V_KMPL]  = I.kmplInst;                                  
    s_v[V_TRIP]  = smoothTo(s_v[V_TRIP],  I.kmplTrip, 0.50);
    s_v[V_LPH]   = smoothTo(s_v[V_LPH],   I.fuelLph,  0.40);
    s_v[V_STFT]  = smoothTo(s_v[V_STFT],  D.stftPct,  0.20);
    s_v[V_LTFT]  = smoothTo(s_v[V_LTFT],  D.ltftPct,  0.50);
    s_v[V_HP]    = smoothTo(s_v[V_HP],    I.engineHp, 0.12);

    if (I.gear != s_gearShown) { s_gearPrev = s_gearShown; s_gearShown = I.gear; s_gearSwapMs = s_now; }

    
    let lat = s_v[V_LAT], lon = s_v[V_LONG];
    let mag = sqrtf(lat * lat + lon * lon), ang = atan2f(lat, lon);
    for (let k = ~~(0); k < kGSeg; k++) {
        let d = cosf(k * 6.2831853 / kGSeg - ang);
        let v = d > 0.0 ? mag * d : 0.0;
        s_gPeak[k] -= s_dt * 0.02;
        if (s_gPeak[k] < v) s_gPeak[k] = v;
        if (s_gPeak[k] < 0.0) s_gPeak[k] = 0.0;
    }
    if (s_now - s_gMs >= 250) { s_gMs = s_now; s_gSeq++; }

    if (s_now - s_fuelMs >= kFuelStepMs) {                   
        s_fuelMs = s_now;
        s_fuelHist[s_fuelHead] = (!I.live || engineOff()) ? -1.0 : (s_v[V_KMPL] >= 99.0 ? 25.0 : s_v[V_KMPL]);
        s_fuelHead = (s_fuelHead + 1) % kFuelHistN;
        s_fuelSeq++;
    }
    if (s_now - s_sparkMs >= ~~theme.kSparkSampleMs) {
        s_sparkMs = s_now;
        s_spark[W_FUEL][s_sparkHead]    = s_v[V_KMPL] >= 99.0 ? 25.0 : s_v[V_KMPL];
        s_spark[W_INCLINE][s_sparkHead] = s_v[V_GRADE];
        s_spark[W_ALT][s_sparkHead]     = s_alt;
        s_spark[W_GFORCE][s_sparkHead]  = mag;
        s_spark[W_TEMPS][s_sparkHead]   = s_v[V_ECT];
        s_sparkHead = (s_sparkHead + 1) % kSpark;
        s_sparkSeq++;
    }

    if (I.topMsg != s_infoShown) { s_infoShown = I.topMsg; s_infoMs = s_now; }

    collectNotes();
    
    if (s_preset != PRESET_DYNAMIC && I.topMsg < MSG_COUNT && I.topPrio >= 9) {
        s_preset = PRESET_DYNAMIC;
        rebuild(true);
        toast("ALERT", s_now);
    }
    
    updateScores();
    if (s_preset == PRESET_DYNAMIC || s_preset == PRESET_MORE) {
        computeWish();
        let key = ~~(wishKey());
        if (key != s_appliedKey) {
            let h = ~~(wantHero());
            let n = wantNotes();
            let urgent = (h == W_NOTES && s_heroW != W_NOTES) || (n && !s_notesOn && s_notePrio >= 6);
            if (key != s_pendKeyU) { s_pendKeyU = key; s_pendMs = s_now; }
            if (urgent || ((s_now - s_pendMs) >= ~~theme.kLayoutSettleMs &&
                           (s_now - s_layoutMs) >= ~~theme.kLayoutDwellMs)) rebuild(true);
        } else {
            s_pendKeyU = 0;
        }
    }

    
    for (let i = ~~(0); i < s_brickCount; i++) {
        if (s_bricks[i].moving) continue;
        let want = ~~(wantStyle(i));
        if (want != s_bricks[i].style) {
            s_bricks[i].prevStyle = s_bricks[i].lit >= 1.0 ? s_bricks[i].style : s_bricks[i].prevStyle;
            s_bricks[i].style = want;
            s_bricks[i].lit = 0.0;
        }
        if (s_bricks[i].lit < 1.0) s_bricks[i].lit = clamp01(s_bricks[i].lit + s_dt * 1000.0 / theme.kLitBlendMs);
    }
}
let s_abort = false;
function interrupt() { s_abort = true; }
function panelSleep() {
    backlight(0);
    s_blLive = false; s_blFadeMs = 0;
    lcd.flush(tft); tft.writecommand(0x28);             
    lcd.flush(tft); tft.writecommand(0x10);             
}
function splashStat(now) {               
    if (s_spPh >= 0) {
        let ms = ~~(millis() - s_spT0);
        s_spN[s_spPh]++; s_spSum[s_spPh] += ms; if (ms > s_spMax[s_spPh]) s_spMax[s_spPh] = ms;
    }
    s_spPh = -1;
    if (s_splash && s_splashMs) {
        let st = ~~(now - s_splashMs);
        s_spPh = st < ~~kAsmMs ? 0 : (st < ~~(kAsmMs + s_holdMs) ? 1 : 2);
        s_spT0 = millis();
    }
    s_spRs = micros();
}
function splashRenderDone() { if (s_spPh >= 0) s_spR[s_spPh] += micros() - s_spRs; }
let s_themeId = ~~(-1);
function themeSet(red, redHot, redDim, redDeep, orange, amber, amberDim, label, surf, surfHi, surfLo, wire, wireHi, dotOff, crit, warn, adv, info, cold, ice) {
    theme.kRed = red; theme.kRedHot = redHot; theme.kRedDim = redDim; theme.kRedDeep = redDeep;
    theme.kOrange = orange; theme.kAmber = amber; theme.kAmberDim = amberDim; theme.kLabel = label;
    theme.kSurface = surf; theme.kSurfaceHi = surfHi; theme.kSurfaceLo = surfLo; theme.kWire = wire;
    theme.kWireHi = wireHi; theme.kDotOff = dotOff; theme.kSevCrit = crit; theme.kSevWarn = warn;
    theme.kSevAdv = adv; theme.kSevInfo = info; theme.kCold = cold; theme.kIce = ice;
}
function applyTheme(id) {
    switch (id) {
        case THEME_MONOKAI:   
            themeSet(0xF92E, 0xFA71, 0x88C8, 0x3864, 0xFCA3, 0xE6CE, 0x7387, 0x944E, 0x2103, 0x2964, 0x18C2, 0x39E6, 0x738B, 0x31A5, 0xF92E, 0xFCA3, 0xE6CE, 0x944E, 0x738B, 0x6E7F);
            break;
        case THEME_ONEDARK:   
            themeSet(0xE36E, 0xFBD0, 0x79C8, 0x30C3, 0xD4CC, 0xE60F, 0x7B28, 0x7C31, 0x2125, 0x2987, 0x18C3, 0x3A09, 0x5B0E, 0x2987, 0xE36E, 0xD4CC, 0xE60F, 0x7C31, 0x5B0E, 0x6E7F);
            break;
        case THEME_GRUVBOX:   
            themeSet(0xFA46, 0xFB4A, 0x9943, 0x38A2, 0xFC03, 0xFDE5, 0x8B43, 0xACD0, 0x2945, 0x3185, 0x1904, 0x39C6, 0x62EA, 0x39C6, 0xFA46, 0xFC03, 0xFDE5, 0xACD0, 0x7B6C, 0x6E7F);
            break;
        case THEME_MIDNIGHT:  
            themeSet(0xE947, 0xFA2A, 0x78E6, 0x3843, 0xE20A, 0xFC51, 0x7988, 0x8D5B, 0x0000, 0x0020, 0x0000, 0x0886, 0x2190, 0x10A6, 0xF9E9, 0xF34A, 0xEC8F, 0x8D5B, 0x5B72, 0x6E7F);
            break;
        case THEME_DAY:       
            themeSet(0xD0E3, 0xF184, 0xF490, 0xFEB9, 0xE301, 0xBA40, 0xDC8C, 0x6AEA, 0xF77D, 0xFFFF, 0xE6DA, 0xCDF6, 0x9C70, 0xDE99, 0xD0E2, 0xCA82, 0xAB80, 0x6AEA, 0x7B6C, 0x1BF9);
            break;
        default:          
            themeSet(0xE985, 0xFA46, 0x8924, 0x48A2, 0xEC08, 0xF467, 0x7A45, 0x9C6F, 0x20C2, 0x2903, 0x1881, 0x3985, 0x6AEA, 0x3164, 0xF247, 0xF3C7, 0xED89, 0x9C6F, 0x838B, 0x6E7F);
            break;
    }
    s_themeId = id;
}
function landBricks() {                          
    for (let i = ~~(0); i < s_brickCount; i++) {
        s_bricks[i].x = s_bricks[i].tx; s_bricks[i].y = s_bricks[i].ty;
        s_bricks[i].w = s_bricks[i].tw; s_bricks[i].h = s_bricks[i].th;
        s_bricks[i].moving = false; s_bricks[i].retained = 0;
        s_bricks[i].light = 1.0; s_bricks[i].lit = 1.0; s_bricks[i].content = 1.0;
    }
    s_oldCount = 0;
}
function drawGaugeStrip() {                      
    spr.fillSprite(theme.kBg);
    s_spanX0 = 0; s_spanX1 = theme.kScreenW;
    for (let i = ~~(0); i < s_brickCount; i++) drawBrick(i);
    drawInfoBar();
    drawLegend(legendAlpha());
}
function drawShutter(now) {
    let p = clamp01((now - s_shutMs) / +kShutMs);
    let e = s_shutDown ? easeOutCubic(p) : 1.0 - p * p * p;          
    let edge = ~~(~~(e * theme.kScreenH + 0.5));
    let off = ~~(theme.kScreenH - edge);                                   
    let g0 = ~~(edge), g1 = ~~(s_shutDown ? edge : s_shutPrev);                 
    legendResolve();
    s_legendVis = true; s_legendOnMs = now;
    for (let b = ~~(0); b < theme.kScreenH; b += theme.kBandH) {
        let split = ~~(edge - b); if (split < 0) split = 0; if (split > theme.kBandH) split = theme.kBandH;
        if (split > 0) {                                                
            s_bandY = b + off;
            drawSettings();
            for (let k = ~~(1); k <= 3; k++) {                              
                let r = ~~(edge - k - b);
                if (r >= 0 && r < split) spr.drawFastHLine(0, r, theme.kScreenW, k == 3 ? theme.kBg : theme.kRed);
            }
            lcd.flush(tft); spr.pushSprite(0, b, 0, 0, theme.kScreenW, split);
        }
        let r0 = ~~(g0 > b ? g0 : b), r1 = ~~(g1 < b + theme.kBandH ? g1 : b + theme.kBandH);
        if (r1 > r0) {                                                  
            s_bandY = b;
            drawGaugeStrip();
            lcd.flush(tft); spr.pushSprite(0, r0, 0, r0 - b, theme.kScreenW, r1 - r0);
        }
    }
    s_bandY = 0;
    lcd.flush(tft);
    s_shutPrev = edge;
}
function render(d, ins, now) {
    s_abort = false;
    D = __clone(d); I = __clone(ins);
    s_dt = (now - s_lastNow) / 1000.0;
    if (s_dt > 0.2) s_dt = 0.2;
    s_lastNow = now; s_now = now;
    if (settings.value(S_THEME) != s_themeId) { applyTheme(settings.value(S_THEME)); s_forceFull = true; }

    
    shell.tick(D, I, now);
    let lit = shell.lit();
    revled.setDark(!lit);
    if (lit != s_litShown) {
        s_litShown = lit;
        if (!lit) panelSleep();
        else { lcd.flush(tft); tft.writecommand(0x11); s_waking = true; s_wakeMs = now; }   
    }
    if (!lit) return;                                  
    if (s_waking) {
        if (now - s_wakeMs < 120) return;              
        lcd.flush(tft); tft.writecommand(0x29);                        
        s_waking = false;
        s_altInit = false;                             
        s_splash = false;
        s_brickCount = 0;
        rebuild(false);                                
        s_blLive = false; s_blFadeMs = 0; s_blRampMs = 250;   
        s_menuKey = 0;
        s_forceFull = true;
        firstLegend(now);
    }

    splashStat(now);
    if (s_testBoot && s_testBackMs && ~~(now - s_testBackMs) >= 0) {   
        s_testBoot = false; s_testBackMs = 0;
        if (!shell.settingsOpen()) shell.returnFromBootTest(now);
    }
    if (s_bootPlain) {                                 
        s_bootPlain = false;                           
        s_brickCount = 0; rebuild(false);
        for (let i = ~~(0); i < s_brickCount; i++) s_bricks[i].delay = 0;
        s_flyMs = 1200;
        s_blLive = false; s_blFadeMs = 0; s_blRampMs = 1800;
        s_forceFull = true;
        firstLegend(now);
        if (!s_testBoot) bootlog.stage(bootlog.B_FRAME1);
        else s_testBackMs = now + 2800;                
    }
    if (s_card) {                                      
        if (!s_cardMs) { s_cardMs = now ? now : 1; if (!s_testBoot) bootlog.stage(bootlog.B_FRAME1); }
        let t = ~~(~~(now - s_cardMs));
        let on = t < kCardMs;
        let a = 0.0;
        if (s_cardSync) { a = cardSyncA(now); on = !s_cardDone; }
        else if (on) a = t < kCardInMs ? easeInOutSine(t / +kCardInMs)
                    : (t < kCardInMs + kCardHoldMs ? 1.0 : 1.0 - easeInOutSine((t - kCardInMs - kCardHoldMs) / +kCardOutMs));
        if (on) {
            let key = ~~(~~(a * 64.0 + 0.5));
            if (key != s_cardKey || s_forceFull) {
                for (s_bandY = 0; s_bandY < theme.kScreenH; s_bandY += theme.kBandH) {
                    drawCard(a);
                    lcd.pushBand(tft, spr, s_bandY);
                }
                lcd.flush(tft);
                s_cardKey = key; s_forceFull = false;
            }
            if (!s_cardSync) backlightService(now);
            else if (!s_cardSkip && ~~(now - s_cardS) < 0) { if (s_blDuty != 0) backlight(0); }   
            else { s_blLive = true; backlightService(now); }      
            return;
        }
        s_card = false;                                
        if (!s_blLive) { s_blLive = true; backlight(dutyNow()); }
        s_preset = PRESET_DYNAMIC;
        collectNotes();
        s_brickCount = 0; rebuild(false);
        for (let i = ~~(0); i < s_brickCount; i++) {
            s_bricks[i].x = s_bricks[i].tx; s_bricks[i].y = s_bricks[i].ty;
            s_bricks[i].w = s_bricks[i].tw; s_bricks[i].h = s_bricks[i].th;
            s_bricks[i].moving = false; s_bricks[i].retained = 0;
            s_bricks[i].light = 0.0; s_bricks[i].content = 0.0; s_bricks[i].lit = 1.0;
        }
        s_revealSlow = 7.0;                           
        s_forceFull = true;
        firstLegend(now);
        if (s_testBoot) s_testBackMs = now + 2200;
    }
    if (s_syncPre) {                                   
        if (!s_syncDrawn) {                            
            backlight(0);
            s_now = now; s_splashMs = now - ~~(kAsmMs + 700);
            splashFrame(false);
            for (s_bandY = 0; s_bandY < theme.kScreenH; s_bandY += theme.kBandH) { drawSplash(false); lcd.pushBand(tft, spr, s_bandY); }
            lcd.flush(tft);
            s_splashMs = 0; s_syncDrawn = true; s_syncShownMs = now ? now : 1;
            if (s_syncFadeAt == ~~theme.kSyncFadeAtMs && now < ~~theme.kSyncStillAtMs) {
                s_syncShownMs = theme.kSyncStillAtMs;   
                s_syncInMs = theme.kSyncStillInMs;
            }
            bootlog.stage(bootlog.B_FRAME1);
            return;
        }
        
        let fin = ~~(now - s_syncShownMs) <= 0 ? 0.0 : clamp01((now - s_syncShownMs) / +s_syncInMs);
        let lvl = powf(fin, 2.2);
        if (s_syncSkipMs) {                            
            let k = clamp01((now - s_syncSkipMs) / 250.0);
            if (k < 1.0) { let d = ~~(~~(dutyNow() * lvl * (1.0 - k) + 0.5)); if (d != s_blDuty) backlight(d); return; }
            backlight(0);
            s_syncPre = false; s_syncSkipMs = 0;
            revled.replayStartup(now, false);         
            s_blLive = true;                           
            endSplash();
            s_blLive = false; s_blFadeMs = 0; s_blRampMs = 700;   
            backlight(0);
            return;
        }
        if (~~(now - s_syncFadeAt) >= 0) lvl *= 1.0 - clamp01((now - s_syncFadeAt) / +theme.kSyncFadeMs);
        let d = ~~(~~(dutyNow() * lvl + 0.5));
        if (d != s_blDuty) backlight(d);
        
        if (fin >= 1.0 && !s_syncInit) { splashInit(); s_syncInit = true; return; }
        if (~~(now - s_syncFadeAt) < ~~theme.kSyncFadeMs) return;
        if (!s_syncInit) { splashInit(); s_syncInit = true; }   
        backlight(0);
        s_syncPre = false; s_blLive = false; s_blFadeMs = 0; s_syncRamp = true;   
        s_forceFull = true;
    }
    if (s_splash && !s_splashMs) {                     
        s_splashMs = now ? now : 1; s_now = now;      
        revled.syncStartup(s_splashMs, s_holdMs);
        bootlog.stage(bootlog.B_FRAME1);
    }
    if (s_splash) {
        let st = ~~(now - s_splashMs);
        if (inSplash(now) && st < ~~(kAsmMs + s_holdMs)) {
            let hold = st > ~~(kAsmMs + 450);    
            splashFrame(false);
            for (s_bandY = 0; s_bandY < theme.kScreenH; s_bandY += theme.kBandH) {
                if (hold && s_bandY + theme.kBandH < s_wTop - 8 && s_bandY + theme.kBandH < theme.kScreenH - 20) continue;
                if (hold && s_bandY > s_wBot + 8 && s_bandY < theme.kScreenH - theme.kBandH) continue;
                let a0 = ~~(micros());
                drawSplash(false);
                let a1 = ~~(micros());
                lcd.pushBand(tft, spr, s_bandY);
                s_spDraw += a1 - a0; s_spPush += micros() - a1; s_spBands++;
            }
            lcd.flush(tft);
            backlightBoot(now);                         
            splashRenderDone();
            return;
        }
        if (inSplash(now)) {                            
            if (!s_splashZoom) { s_splashZoom = true; gaugeUnderSplash(true); }
            splashFrame(true);
            if (splashWindowFull()) endSplash();         
            else s_forceFull = true;
        } else endSplash();
    }

    prePass();

    
    let open = shell.settingsOpen();
    if (open != s_setShown) {
        s_setShown = open;
        s_menuMs = s_menuSelMs = now;
        s_secShown = shell.section();
        s_menuSel = s_menuPrevSel = shell.selected();
        s_menuKey = 0;
        s_forceFull = true;
        let shutter = !s_testBoot && !shell.cookedDialogOpen() && !shell.cookedRatingJustSaved();
        if (shutter) {                                   
            s_shutMs = now ? now : 1; s_shutDown = open;
            s_shutPrev = open ? 0 : theme.kScreenH;      
            s_menuMs = s_menuSelMs = now - 2000;          
        }
        if (!open) { s_brickCount = 0; rebuild(false); if (shutter) landBricks(); }   
        else if (shutter) landBricks();
    }
    if (s_shutMs) {
        if (now - s_shutMs >= ~~kShutMs) { s_shutMs = 0; s_forceFull = true; s_chipKey = 0; s_infoKey = 0; }
        else { drawShutter(now); backlightService(now); return; }
    }
    if (open) {
        if (shell.section() != s_secShown) {
            s_secShown = shell.section();
            s_menuMs = s_menuSelMs = now;
            s_menuSel = s_menuPrevSel = shell.selected();
        } else if (shell.selected() != s_menuSel) {
            s_menuPrevSel = s_menuSel; s_menuSel = shell.selected(); s_menuSelMs = now;
        }
        legendResolve();
        s_legendVis = true; s_legendOnMs = now;          
        let mk = ~~(mix(mix(settingsKey(), infoKey()), chipKey(1.0)));
        if (s_forceFull || menuAnimating() || mk != s_menuKey) {
            for (s_bandY = 0; s_bandY < theme.kScreenH; s_bandY += theme.kBandH) {
                if (s_abort) { s_forceFull = true; return; }   
                drawSettings();
                lcd.pushBand(tft, spr, s_bandY);
            }
        }
        lcd.flush(tft);
        s_menuKey = mk;
        s_forceFull = false;
        backlightService(now);
        return;
    }

    
    let cook = shell.cookedDialogOpen() || shell.cookedRatingJustSaved();
    if (cook != s_cookShown) {
        s_cookShown = cook; s_cookKey = 0; s_forceFull = true;
        if (!cook) { s_brickCount = 0; rebuild(false); }    
    }
    if (cook) {
        legendResolve();
        let ck = ~~(mix(mix(shell.cookedRating(), shell.cookedDialogOpen()),
                          shell.cookedRatingJustSaved() ? ~~((now - shell.cookedSavedMs()) / 30) : -1));
        ck = mix(ck, chipKey(1.0));
        if (s_forceFull || ck != s_cookKey) {
            for (s_bandY = 0; s_bandY < theme.kScreenH; s_bandY += theme.kBandH) {
                if (s_abort) { s_forceFull = true; return; }
                drawCookedDialog();
                lcd.pushBand(tft, spr, s_bandY);
            }
        }
        lcd.flush(tft);
        s_cookKey = ck; s_forceFull = false;
        backlightService(now);
        return;
    }

    let exiting = s_oldCount > 0 && (now - s_exitMs) < ~~theme.kExitMs;
    if (!exiting) s_oldCount = 0;

    let anyMoving = exiting;
    for (let i = ~~(0); i < s_brickCount; i++) {
        let el = ~~(elapsed(i));
        if (s_bricks[i].moving) {
            anyMoving = true;
            if (el < 0) {
                if (s_bricks[i].retained) {      
                    let f = 1.0 - clamp01((now - s_transMs) / +theme.kExitMs);
                    s_bricks[i].light = fminf(s_bricks[i].light, f);
                    s_bricks[i].content = fminf(s_bricks[i].content, f);
                }
                continue;
            }
            if (s_bricks[i].retained) {          
                s_bricks[i].retained = 0;
                s_bricks[i].style = wantStyle(i);
                s_bricks[i].prevStyle = s_bricks[i].style;
                s_bricks[i].lit = 1.0;
                s_bricks[i].light = 0.0;
                s_bricks[i].content = 0.0;
            }
            let t = el / +s_flyMs;
            if (t >= 1.0) {
                s_bricks[i].moving = false;
                s_bricks[i].x = s_bricks[i].tx; s_bricks[i].y = s_bricks[i].ty;
                s_bricks[i].w = s_bricks[i].tw; s_bricks[i].h = s_bricks[i].th;
            } else {
                tweenRect(i, t);
                s_bricks[i].x = s_tx; s_bricks[i].y = s_ty; s_bricks[i].w = s_tw; s_bricks[i].h = s_th;
            }
        } else if (s_bricks[i].light < 1.0) {
            s_bricks[i].light = clamp01(s_bricks[i].light + s_dt * 1000.0 / (theme.kLightMs * s_revealSlow));
        } else if (s_bricks[i].content < 1.0 && !s_splashZoom) {   
            s_bricks[i].content = clamp01(s_bricks[i].content + s_dt * 1000.0 / (theme.kContentFadeMs * s_revealSlow));
        }
    }

    if (!anyMoving) s_flyMs = theme.kMoveMs;            
    let revealing = false;
    for (let i = ~~(0); i < s_brickCount; i++) if (s_bricks[i].light < 1.0 || s_bricks[i].content < 1.0) revealing = true;
    if (!revealing) s_revealSlow = 1.0;
    let full = s_forceFull || anyMoving;
    if (anyMoving) computeParticles();                   
    for (let i = ~~(0); i < s_brickCount; i++) {
        
        
        let k = ~~(mix(mix(brickKey(i), q(s_bricks[i].light, 0.004)), q(s_bricks[i].content, 0.004)));
        s_dirty[i] = full || s_bricks[i].light < 1.0 || s_bricks[i].content < 1.0 || s_bricks[i].lit < 1.0 || k != s_bricks[i].key;
        s_bricks[i].key = k;
    }
    let ik = ~~(infoKey());
    let infoDirty = full || ik != s_infoKey;
    s_infoKey = ik;
    
    legendResolve();
    let la = legendAlpha();
    let ck = ~~(chipKey(la));
    let chipDirty = ck != s_chipKey;
    s_chipKey = ck;

    for (s_bandY = 0; s_bandY < theme.kScreenH; s_bandY += theme.kBandH) {
        if (s_abort) { s_forceFull = true; s_chipKey = 0; return; }   
        let x0 = ~~(theme.kScreenW), x1 = ~~(0);
        if (full) { x0 = 0; x1 = theme.kScreenW; }
        for (let i = ~~(0); i < s_brickCount && !full; i++) {
            if (!s_dirty[i]) continue;
            if (s_bricks[i].y < s_bandY + theme.kBandH && s_bricks[i].y + s_bricks[i].h > s_bandY) {
                if (~~s_bricks[i].x < x0) x0 = ~~s_bricks[i].x;
                if (~~(s_bricks[i].x + s_bricks[i].w) > x1) x1 = ~~(s_bricks[i].x + s_bricks[i].w);
            }
        }
        if (chipDirty && s_bandY == 0) { if (x0 > kChipX - 8) x0 = kChipX - 8; x1 = theme.kScreenW; }
        if (infoDirty && s_bandY + theme.kBandH > theme.kScreenH - theme.kInfoBarH) { x0 = 0; x1 = theme.kScreenW; }
        if (x1 <= x0) continue;
        if (x0 < 0) x0 = 0;
        if (x1 > theme.kScreenW) x1 = theme.kScreenW;
        spr.fillSprite(theme.kBg);
        s_spanX0 = x0; s_spanX1 = x1;
        if (s_splashZoom && (s_mkBot < s_bandY - 2 || s_mkTop >= s_bandY + theme.kBandH + 2)) {   
            let bi = ~~(s_bandY / theme.kBandH);
            if (!s_bandBlack[bi]) { lcd.pushBand(tft, spr, s_bandY); s_bandBlack[bi] = true; }   
            continue;
        }
        if (s_splashZoom) s_bandBlack[s_bandY / theme.kBandH] = false;
        let d0 = ~~(micros());
        if (exiting) for (let i = ~~(0); i < s_oldCount; i++) drawExit(i);
        for (let i = ~~(0); i < s_brickCount; i++) drawBrick(i);
        drawInfoBar();
        drawLegend(la);
        let d1 = ~~(micros());
        if (s_splashZoom) drawSplash(true);
        let d2 = ~~(micros());
        if (x0 == 0 && x1 == theme.kScreenW) lcd.pushBand(tft, spr, s_bandY);
        else { lcd.flush(tft); spr.pushSprite(x0, s_bandY, x0, 0, x1 - x0, theme.kBandH); }
        if (s_splashZoom) { s_dvGauge += d1 - d0; s_dvWord += d2 - d1; s_dvPush += micros() - d2; s_dvBands++; }
    }
    lcd.flush(tft);
    s_forceFull = anyMoving;
    if (s_splashZoom) splashRenderDone();
    backlightService(now);
}
return { R_BORDER, R_DIM, R_FILL, R_FILL2, R_INK, R_LAB, R_SEG, SG_FREE, SG_FW, SG_LOOP, SG_N, SG_REC, SG_SET, SG_SPARE, SG_SYS, V_CAB, V_COUNT, V_ECT, V_GRADE, V_HP, V_IAT, V_KMPL, V_LAT, V_LONG, V_LPH, V_LTFT, V_STFT, V_TRIP, V_VOLT, Y, __enum_StoreSeg, addLetter, advance, altHeader, altScore, altText, altitudeM, applyTheme, backlight, backlightBoot, backlightService, baroMeanKpa, baroValid, begin, blend, bootBegin, brickKey, busy, cardSyncA, chartLine, chipKey, clamp01, clipBox, col, collectNotes, computeParticles, computeWish, cookedText, cookedWord, cornerInset, dotRow, drawBrick, drawCard, drawCookedDialog, drawEload, drawExit, drawGaugeStrip, drawInfoBar, drawLegend, drawRepoQr, drawRunCharts, drawRunList, drawRunViewer, drawSettings, drawShutter, drawSplash, drawStorage, dutyNow, easeInOutSine, easeOutBack, easeOutCubic, ectColor, ectInk, elFmt, elapsed, endSplash, engineOff, fillAt, firstLegend, fuelGraph, fuelScroll, gDial, gDot, gEllipse, gGlow, gLimLon, gMap, gRingI, gRingsAt, gRingsUnder, gUse, gUseNow, gWarnOn, gateStep, gaugeUnderSplash, gearText, glyphSX, glyphSY, gradeAlt, hash01, hatch, header, home, inColApplied, inSplash, infoKey, insideLetter, insidePiece, interrupt, lambdaShort, landBricks, layoutAll, legendAlpha, legendPoke, legendResolve, lerpf, menuAnimating, mix, nextPreset, notesBody, notesCardShown, notesRowH, panelSleep, pixelUnder, prePass, preset, presetName, ptHash, q, rebuild, recCell, recording, render, resolvePalette, restoreClip, ring, role, rowValue, runBytes, runLenText, runListAdd, runListClear, runListCount, runListRun, scoreTarget, scrollOffset, segBar, segBarC, setRun, setStatus, setStorage, setTarget, settingsKey, sevColor, showPage, skipSplash, slpTag, smoothTo, sparkBars, splashFill, splashFrame, splashInit, splashLayout, splashParticles, splashPrep, splashRenderDone, splashStat, splashWindowFull, splashWindowIn, splashZoomScale, startSplash, storeRow, tcNum, tcRange, tempRow, testBoot, themeSet, tile, tileBody, timeText, toast, traceBegin, traceEnd, traceFail, traceMax, traceSet, tweenRect, txt, txtOut, txtOutline, txtW, updateScores, useFont, vrun, wAlt, wEngine, wFuel, wGForce, wGear, wIncline, wNotes, wPower, wRec, wRecOpt, wRetune, wTemps, wantHero, wantList, wantNotes, wantStyle, widgetLabel, wishKey, __vars: { get D() { return D; }, set D(x) { D = x; }, get I() { return I; }, set I(x) { I = x; }, get R() { return R; }, set R(x) { R = x; }, get S() { return S; }, set S(x) { S = x; }, get hue() { return hue; }, set hue(x) { hue = x; }, get kAsmMs() { return kAsmMs; }, set kAsmMs(x) { kAsmMs = x; }, get kBrightDuty() { return kBrightDuty; }, set kBrightDuty(x) { kBrightDuty = x; }, get kCardHoldMs() { return kCardHoldMs; }, set kCardHoldMs(x) { kCardHoldMs = x; }, get kCardInMs() { return kCardInMs; }, set kCardInMs(x) { kCardInMs = x; }, get kCardMs() { return kCardMs; }, set kCardMs(x) { kCardMs = x; }, get kCardOutMs() { return kCardOutMs; }, set kCardOutMs(x) { kCardOutMs = x; }, get kChartName() { return kChartName; }, set kChartName(x) { kChartName = x; }, get kChipH() { return kChipH; }, set kChipH(x) { kChipH = x; }, get kChipW() { return kChipW; }, set kChipW(x) { kChipW = x; }, get kChipX() { return kChipX; }, set kChipX(x) { kChipX = x; }, get kChipY() { return kChipY; }, set kChipY(x) { kChipY = x; }, get kCol() { return kCol; }, set kCol(x) { kCol = x; }, get kElName() { return kElName; }, set kElName(x) { kElName = x; }, get kFuelColW() { return kFuelColW; }, set kFuelColW(x) { kFuelColW = x; }, get kFuelHistN() { return kFuelHistN; }, set kFuelHistN(x) { kFuelHistN = x; }, get kFuelStepMs() { return kFuelStepMs; }, set kFuelStepMs(x) { kFuelStepMs = x; }, get kGSeg() { return kGSeg; }, set kGSeg(x) { kGSeg = x; }, get kHoldMs() { return kHoldMs; }, set kHoldMs(x) { kHoldMs = x; }, get kHues() { return kHues; }, set kHues(x) { kHues = x; }, get kLegendHoldMs() { return kLegendHoldMs; }, set kLegendHoldMs(x) { kLegendHoldMs = x; }, get kLegendInMs() { return kLegendInMs; }, set kLegendInMs(x) { kLegendInMs = x; }, get kLegendOutMs() { return kLegendOutMs; }, set kLegendOutMs(x) { kLegendOutMs = x; }, get kLegendPeekMs() { return kLegendPeekMs; }, set kLegendPeekMs(x) { kLegendPeekMs = x; }, get kLetterX() { return kLetterX; }, set kLetterX(x) { kLetterX = x; }, get kMaxLet() { return kMaxLet; }, set kMaxLet(x) { kMaxLet = x; }, get kMaxP() { return kMaxP; }, set kMaxP(x) { kMaxP = x; }, get kMaxPc() { return kMaxPc; }, set kMaxPc(x) { kMaxPc = x; }, get kMaxPts() { return kMaxPts; }, set kMaxPts(x) { kMaxPts = x; }, get kNoVal() { return kNoVal; }, set kNoVal(x) { kNoVal = x; }, get kPageCh() { return kPageCh; }, set kPageCh(x) { kPageCh = x; }, get kPool() { return kPool; }, set kPool(x) { kPool = x; }, get kPoolN() { return kPoolN; }, set kPoolN(x) { kPoolN = x; }, get kPtBlock() { return kPtBlock; }, set kPtBlock(x) { kPtBlock = x; }, get kPtMax() { return kPtMax; }, set kPtMax(x) { kPtMax = x; }, get kRunListMax() { return kRunListMax; }, set kRunListMax(x) { kRunListMax = x; }, get kSerC() { return kSerC; }, set kSerC(x) { kSerC = x; }, get kShutMs() { return kShutMs; }, set kShutMs(x) { kShutMs = x; }, get kSlant() { return kSlant; }, set kSlant(x) { kSlant = x; }, get kSpark() { return kSpark; }, set kSpark(x) { kSpark = x; }, get kSplashPiece() { return kSplashPiece; }, set kSplashPiece(x) { kSplashPiece = x; }, get kSplashPieces() { return kSplashPieces; }, set kSplashPieces(x) { kSplashPieces = x; }, get kSplashPts() { return kSplashPts; }, set kSplashPts(x) { kSplashPts = x; }, get kSplashPtsN() { return kSplashPtsN; }, set kSplashPtsN(x) { kSplashPtsN = x; }, get kStepTxt() { return kStepTxt; }, set kStepTxt(x) { kStepTxt = x; }, get kStoreRows() { return kStoreRows; }, set kStoreRows(x) { kStoreRows = x; }, get kTcDec() { return kTcDec; }, set kTcDec(x) { kTcDec = x; }, get kTcHi() { return kTcHi; }, set kTcHi(x) { kTcHi = x; }, get kTcMode() { return kTcMode; }, set kTcMode(x) { kTcMode = x; }, get kTcName() { return kTcName; }, set kTcName(x) { kTcName = x; }, get kTcStep() { return kTcStep; }, set kTcStep(x) { kTcStep = x; }, get kTcUnit() { return kTcUnit; }, set kTcUnit(x) { kTcUnit = x; }, get kTickGreen() { return kTickGreen; }, set kTickGreen(x) { kTickGreen = x; }, get kTraceN() { return kTraceN; }, set kTraceN(x) { kTraceN = x; }, get kUnit() { return kUnit; }, set kUnit(x) { kUnit = x; }, get kWEdge() { return kWEdge; }, set kWEdge(x) { kWEdge = x; }, get kWSlots() { return kWSlots; }, set kWSlots(x) { kWSlots = x; }, get kWordUnitsW() { return kWordUnitsW; }, set kWordUnitsW(x) { kWordUnitsW = x; }, get kWordX0() { return kWordX0; }, set kWordX0(x) { kWordX0 = x; }, get kWordY0() { return kWordY0; }, set kWordY0(x) { kWordY0 = x; }, get kZoomMs() { return kZoomMs; }, set kZoomMs(x) { kZoomMs = x; }, get s_abort() { return s_abort; }, set s_abort(x) { s_abort = x; }, get s_alpha() { return s_alpha; }, set s_alpha(x) { s_alpha = x; }, get s_alt() { return s_alt; }, set s_alt(x) { s_alt = x; }, get s_altBuf() { return s_altBuf; }, set s_altBuf(x) { s_altBuf = x; }, get s_altInit() { return s_altInit; }, set s_altInit(x) { s_altInit = x; }, get s_altRate() { return s_altRate; }, set s_altRate(x) { s_altRate = x; }, get s_appliedKey() { return s_appliedKey; }, set s_appliedKey(x) { s_appliedKey = x; }, get s_bandBlack() { return s_bandBlack; }, set s_bandBlack(x) { s_bandBlack = x; }, get s_bandY() { return s_bandY; }, set s_bandY(x) { s_bandY = x; }, get s_baroMean() { return s_baroMean; }, set s_baroMean(x) { s_baroMean = x; }, get s_bh() { return s_bh; }, set s_bh(x) { s_bh = x; }, get s_blDuty() { return s_blDuty; }, set s_blDuty(x) { s_blDuty = x; }, get s_blFadeMs() { return s_blFadeMs; }, set s_blFadeMs(x) { s_blFadeMs = x; }, get s_blLive() { return s_blLive; }, set s_blLive(x) { s_blLive = x; }, get s_blRampMs() { return s_blRampMs; }, set s_blRampMs(x) { s_blRampMs = x; }, get s_bootPlain() { return s_bootPlain; }, set s_bootPlain(x) { s_bootPlain = x; }, get s_bootStyle() { return s_bootStyle; }, set s_bootStyle(x) { s_bootStyle = x; }, get s_brickCount() { return s_brickCount; }, set s_brickCount(x) { s_brickCount = x; }, get s_bricks() { return s_bricks; }, set s_bricks(x) { s_bricks = x; }, get s_bw() { return s_bw; }, set s_bw(x) { s_bw = x; }, get s_bx() { return s_bx; }, set s_bx(x) { s_bx = x; }, get s_by() { return s_by; }, set s_by(x) { s_by = x; }, get s_cBorder() { return s_cBorder; }, set s_cBorder(x) { s_cBorder = x; }, get s_cDim() { return s_cDim; }, set s_cDim(x) { s_cDim = x; }, get s_cFill() { return s_cFill; }, set s_cFill(x) { s_cFill = x; }, get s_cFill2() { return s_cFill2; }, set s_cFill2(x) { s_cFill2 = x; }, get s_cInk() { return s_cInk; }, set s_cInk(x) { s_cInk = x; }, get s_cLab() { return s_cLab; }, set s_cLab(x) { s_cLab = x; }, get s_cSeg() { return s_cSeg; }, set s_cSeg(x) { s_cSeg = x; }, get s_cabLab() { return s_cabLab; }, set s_cabLab(x) { s_cabLab = x; }, get s_card() { return s_card; }, set s_card(x) { s_card = x; }, get s_cardA() { return s_cardA; }, set s_cardA(x) { s_cardA = x; }, get s_cardA0() { return s_cardA0; }, set s_cardA0(x) { s_cardA0 = x; }, get s_cardD() { return s_cardD; }, set s_cardD(x) { s_cardD = x; }, get s_cardDone() { return s_cardDone; }, set s_cardDone(x) { s_cardDone = x; }, get s_cardF() { return s_cardF; }, set s_cardF(x) { s_cardF = x; }, get s_cardKey() { return s_cardKey; }, set s_cardKey(x) { s_cardKey = x; }, get s_cardMs() { return s_cardMs; }, set s_cardMs(x) { s_cardMs = x; }, get s_cardS() { return s_cardS; }, set s_cardS(x) { s_cardS = x; }, get s_cardSkip() { return s_cardSkip; }, set s_cardSkip(x) { s_cardSkip = x; }, get s_cardSync() { return s_cardSync; }, set s_cardSync(x) { s_cardSync = x; }, get s_chipKey() { return s_chipKey; }, set s_chipKey(x) { s_chipKey = x; }, get s_colN() { return s_colN; }, set s_colN(x) { s_colN = x; }, get s_colW() { return s_colW; }, set s_colW(x) { s_colW = x; }, get s_colWt() { return s_colWt; }, set s_colWt(x) { s_colWt = x; }, get s_cookKey() { return s_cookKey; }, set s_cookKey(x) { s_cookKey = x; }, get s_cookShown() { return s_cookShown; }, set s_cookShown(x) { s_cookShown = x; }, get s_dirty() { return s_dirty; }, set s_dirty(x) { s_dirty = x; }, get s_dt() { return s_dt; }, set s_dt(x) { s_dt = x; }, get s_dvBands() { return s_dvBands; }, set s_dvBands(x) { s_dvBands = x; }, get s_dvGauge() { return s_dvGauge; }, set s_dvGauge(x) { s_dvGauge = x; }, get s_dvPre() { return s_dvPre; }, set s_dvPre(x) { s_dvPre = x; }, get s_dvPush() { return s_dvPush; }, set s_dvPush(x) { s_dvPush = x; }, get s_dvWord() { return s_dvWord; }, set s_dvWord(x) { s_dvWord = x; }, get s_eDx() { return s_eDx; }, set s_eDx(x) { s_eDx = x; }, get s_eX() { return s_eX; }, set s_eX(x) { s_eX = x; }, get s_eY0() { return s_eY0; }, set s_eY0(x) { s_eY0 = x; }, get s_eY1() { return s_eY1; }, set s_eY1(x) { s_eY1 = x; }, get s_exitMs() { return s_exitMs; }, set s_exitMs(x) { s_exitMs = x; }, get s_flyMs() { return s_flyMs; }, set s_flyMs(x) { s_flyMs = x; }, get s_font() { return s_font; }, set s_font(x) { s_font = x; }, get s_forceFull() { return s_forceFull; }, set s_forceFull(x) { s_forceFull = x; }, get s_fuelHead() { return s_fuelHead; }, set s_fuelHead(x) { s_fuelHead = x; }, get s_fuelHist() { return s_fuelHist; }, set s_fuelHist(x) { s_fuelHist = x; }, get s_fuelMs() { return s_fuelMs; }, set s_fuelMs(x) { s_fuelMs = x; }, get s_fuelSeq() { return s_fuelSeq; }, set s_fuelSeq(x) { s_fuelSeq = x; }, get s_gLatOnly() { return s_gLatOnly; }, set s_gLatOnly(x) { s_gLatOnly = x; }, get s_gMs() { return s_gMs; }, set s_gMs(x) { s_gMs = x; }, get s_gMx() { return s_gMx; }, set s_gMx(x) { s_gMx = x; }, get s_gMy() { return s_gMy; }, set s_gMy(x) { s_gMy = x; }, get s_gPeak() { return s_gPeak; }, set s_gPeak(x) { s_gPeak = x; }, get s_gRx() { return s_gRx; }, set s_gRx(x) { s_gRx = x; }, get s_gRy() { return s_gRy; }, set s_gRy(x) { s_gRy = x; }, get s_gSeq() { return s_gSeq; }, set s_gSeq(x) { s_gSeq = x; }, get s_gX0() { return s_gX0; }, set s_gX0(x) { s_gX0 = x; }, get s_gX1() { return s_gX1; }, set s_gX1(x) { s_gX1 = x; }, get s_gY0() { return s_gY0; }, set s_gY0(x) { s_gY0 = x; }, get s_gY1() { return s_gY1; }, set s_gY1(x) { s_gY1 = x; }, get s_gearPrev() { return s_gearPrev; }, set s_gearPrev(x) { s_gearPrev = x; }, get s_gearShown() { return s_gearShown; }, set s_gearShown(x) { s_gearShown = x; }, get s_gearSwapMs() { return s_gearSwapMs; }, set s_gearSwapMs(x) { s_gearSwapMs = x; }, get s_hdrBuf() { return s_hdrBuf; }, set s_hdrBuf(x) { s_hdrBuf = x; }, get s_heroW() { return s_heroW; }, set s_heroW(x) { s_heroW = x; }, get s_holdMs() { return s_holdMs; }, set s_holdMs(x) { s_holdMs = x; }, get s_infoKey() { return s_infoKey; }, set s_infoKey(x) { s_infoKey = x; }, get s_infoMs() { return s_infoMs; }, set s_infoMs(x) { s_infoMs = x; }, get s_infoShown() { return s_infoShown; }, set s_infoShown(x) { s_infoShown = x; }, get s_lastNow() { return s_lastNow; }, set s_lastNow(x) { s_lastNow = x; }, get s_layoutMs() { return s_layoutMs; }, set s_layoutMs(x) { s_layoutMs = x; }, get s_legendMs() { return s_legendMs; }, set s_legendMs(x) { s_legendMs = x; }, get s_legendOnMs() { return s_legendOnMs; }, set s_legendOnMs(x) { s_legendOnMs = x; }, get s_legendPoked() { return s_legendPoked; }, set s_legendPoked(x) { s_legendPoked = x; }, get s_legendVis() { return s_legendVis; }, set s_legendVis(x) { s_legendVis = x; }, get s_lgA() { return s_lgA; }, set s_lgA(x) { s_lgA = x; }, get s_lgAc() { return s_lgAc; }, set s_lgAc(x) { s_lgAc = x; }, get s_lgAf() { return s_lgAf; }, set s_lgAf(x) { s_lgAf = x; }, get s_lgAk() { return s_lgAk; }, set s_lgAk(x) { s_lgAk = x; }, get s_lgB() { return s_lgB; }, set s_lgB(x) { s_lgB = x; }, get s_lgBc() { return s_lgBc; }, set s_lgBc(x) { s_lgBc = x; }, get s_lgBf() { return s_lgBf; }, set s_lgBf(x) { s_lgBf = x; }, get s_lgBk() { return s_lgBk; }, set s_lgBk(x) { s_lgBk = x; }, get s_lgPc0() { return s_lgPc0; }, set s_lgPc0(x) { s_lgPc0 = x; }, get s_lgPcN() { return s_lgPcN; }, set s_lgPcN(x) { s_lgPcN = x; }, get s_lgU() { return s_lgU; }, set s_lgU(x) { s_lgU = x; }, get s_lgW() { return s_lgW; }, set s_lgW(x) { s_lgW = x; }, get s_lgX0() { return s_lgX0; }, set s_lgX0(x) { s_lgX0 = x; }, get s_lgY0() { return s_lgY0; }, set s_lgY0(x) { s_lgY0 = x; }, get s_litShown() { return s_litShown; }, set s_litShown(x) { s_litShown = x; }, get s_lutBow() { return s_lutBow; }, set s_lutBow(x) { s_lutBow = x; }, get s_lutC() { return s_lutC; }, set s_lutC(x) { s_lutC = x; }, get s_lutE() { return s_lutE; }, set s_lutE(x) { s_lutE = x; }, get s_lutSin() { return s_lutSin; }, set s_lutSin(x) { s_lutSin = x; }, get s_menuKey() { return s_menuKey; }, set s_menuKey(x) { s_menuKey = x; }, get s_menuMs() { return s_menuMs; }, set s_menuMs(x) { s_menuMs = x; }, get s_menuPrevSel() { return s_menuPrevSel; }, set s_menuPrevSel(x) { s_menuPrevSel = x; }, get s_menuSel() { return s_menuSel; }, set s_menuSel(x) { s_menuSel = x; }, get s_menuSelMs() { return s_menuSelMs; }, set s_menuSelMs(x) { s_menuSelMs = x; }, get s_mkBot() { return s_mkBot; }, set s_mkBot(x) { s_mkBot = x; }, get s_mkL0() { return s_mkL0; }, set s_mkL0(x) { s_mkL0 = x; }, get s_mkLd() { return s_mkLd; }, set s_mkLd(x) { s_mkLd = x; }, get s_mkR0() { return s_mkR0; }, set s_mkR0(x) { s_mkR0 = x; }, get s_mkRd() { return s_mkRd; }, set s_mkRd(x) { s_mkRd = x; }, get s_mkTop() { return s_mkTop; }, set s_mkTop(x) { s_mkTop = x; }, get s_moreN() { return s_moreN; }, set s_moreN(x) { s_moreN = x; }, get s_moreW() { return s_moreW; }, set s_moreW(x) { s_moreW = x; }, get s_nLet() { return s_nLet; }, set s_nLet(x) { s_nLet = x; }, get s_nPc() { return s_nPc; }, set s_nPc(x) { s_nPc = x; }, get s_next() { return s_next; }, set s_next(x) { s_next = x; }, get s_noteHash() { return s_noteHash; }, set s_noteHash(x) { s_noteHash = x; }, get s_noteMajor() { return s_noteMajor; }, set s_noteMajor(x) { s_noteMajor = x; }, get s_noteN() { return s_noteN; }, set s_noteN(x) { s_noteN = x; }, get s_notePrio() { return s_notePrio; }, set s_notePrio(x) { s_notePrio = x; }, get s_noteSev() { return s_noteSev; }, set s_noteSev(x) { s_noteSev = x; }, get s_notes() { return s_notes; }, set s_notes(x) { s_notes = x; }, get s_notesOn() { return s_notesOn; }, set s_notesOn(x) { s_notesOn = x; }, get s_notesT0() { return s_notesT0; }, set s_notesT0(x) { s_notesT0 = x; }, get s_now() { return s_now; }, set s_now(x) { s_now = x; }, get s_old() { return s_old; }, set s_old(x) { s_old = x; }, get s_oldCount() { return s_oldCount; }, set s_oldCount(x) { s_oldCount = x; }, get s_pC() { return s_pC; }, set s_pC(x) { s_pC = x; }, get s_pN() { return s_pN; }, set s_pN(x) { s_pN = x; }, get s_pS() { return s_pS; }, set s_pS(x) { s_pS = x; }, get s_pX() { return s_pX; }, set s_pX(x) { s_pX = x; }, get s_pY() { return s_pY; }, set s_pY(x) { s_pY = x; }, get s_pcLet() { return s_pcLet; }, set s_pcLet(x) { s_pcLet = x; }, get s_pcN() { return s_pcN; }, set s_pcN(x) { s_pcN = x; }, get s_pcO() { return s_pcO; }, set s_pcO(x) { s_pcO = x; }, get s_pcR0() { return s_pcR0; }, set s_pcR0(x) { s_pcR0 = x; }, get s_pcR1() { return s_pcR1; }, set s_pcR1(x) { s_pcR1 = x; }, get s_pendKeyU() { return s_pendKeyU; }, set s_pendKeyU(x) { s_pendKeyU = x; }, get s_pendMs() { return s_pendMs; }, set s_pendMs(x) { s_pendMs = x; }, get s_preset() { return s_preset; }, set s_preset(x) { s_preset = x; }, get s_ptA() { return s_ptA; }, set s_ptA(x) { s_ptA = x; }, get s_ptB() { return s_ptB; }, set s_ptB(x) { s_ptB = x; }, get s_ptC() { return s_ptC; }, set s_ptC(x) { s_ptC = x; }, get s_ptX() { return s_ptX; }, set s_ptX(x) { s_ptX = x; }, get s_ptY() { return s_ptY; }, set s_ptY(x) { s_ptY = x; }, get s_pts() { return s_pts; }, set s_pts(x) { s_pts = x; }, get s_qDel() { return s_qDel; }, set s_qDel(x) { s_qDel = x; }, get s_qDurInv() { return s_qDurInv; }, set s_qDurInv(x) { s_qDurInv = x; }, get s_qHue() { return s_qHue; }, set s_qHue(x) { s_qHue = x; }, get s_qNx() { return s_qNx; }, set s_qNx(x) { s_qNx = x; }, get s_qNy() { return s_qNy; }, set s_qNy(x) { s_qNy = x; }, get s_qRot() { return s_qRot; }, set s_qRot(x) { s_qRot = x; }, get s_qSw() { return s_qSw; }, set s_qSw(x) { s_qSw = x; }, get s_qSx() { return s_qSx; }, set s_qSx(x) { s_qSx = x; }, get s_qSy() { return s_qSy; }, set s_qSy(x) { s_qSy = x; }, get s_qTx() { return s_qTx; }, set s_qTx(x) { s_qTx = x; }, get s_qTy() { return s_qTy; }, set s_qTy(x) { s_qTy = x; }, get s_qWait() { return s_qWait; }, set s_qWait(x) { s_qWait = x; }, get s_revealSlow() { return s_revealSlow; }, set s_revealSlow(x) { s_revealSlow = x; }, get s_rgCx() { return s_rgCx; }, set s_rgCx(x) { s_rgCx = x; }, get s_rgCy() { return s_rgCy; }, set s_rgCy(x) { s_rgCy = x; }, get s_rgG() { return s_rgG; }, set s_rgG(x) { s_rgG = x; }, get s_rgIn() { return s_rgIn; }, set s_rgIn(x) { s_rgIn = x; }, get s_rgOn() { return s_rgOn; }, set s_rgOn(x) { s_rgOn = x; }, get s_rgOver() { return s_rgOver; }, set s_rgOver(x) { s_rgOver = x; }, get s_rgUx() { return s_rgUx; }, set s_rgUx(x) { s_rgUx = x; }, get s_rgUy() { return s_rgUy; }, set s_rgUy(x) { s_rgUy = x; }, get s_rowBuf() { return s_rowBuf; }, set s_rowBuf(x) { s_rowBuf = x; }, get s_runBytes() { return s_runBytes; }, set s_runBytes(x) { s_runBytes = x; }, get s_runList() { return s_runList; }, set s_runList(x) { s_runList = x; }, get s_runListN() { return s_runListN; }, set s_runListN(x) { s_runListN = x; }, get s_runListSeq() { return s_runListSeq; }, set s_runListSeq(x) { s_runListSeq = x; }, get s_score() { return s_score; }, set s_score(x) { s_score = x; }, get s_secShown() { return s_secShown; }, set s_secShown(x) { s_secShown = x; }, get s_setShown() { return s_setShown; }, set s_setShown(x) { s_setShown = x; }, get s_sfGlC() { return s_sfGlC; }, set s_sfGlC(x) { s_sfGlC = x; }, get s_sfGlitch() { return s_sfGlitch; }, set s_sfGlitch(x) { s_sfGlitch = x; }, get s_sfShC() { return s_sfShC; }, set s_sfShC(x) { s_sfShC = x; }, get s_sfShadow() { return s_sfShadow; }, set s_sfShadow(x) { s_sfShadow = x; }, get s_sfSolid() { return s_sfSolid; }, set s_sfSolid(x) { s_sfSolid = x; }, get s_sfT() { return s_sfT; }, set s_sfT(x) { s_sfT = x; }, get s_sfWc() { return s_sfWc; }, set s_sfWc(x) { s_sfWc = x; }, get s_sfZs() { return s_sfZs; }, set s_sfZs(x) { s_sfZs = x; }, get s_shutDown() { return s_shutDown; }, set s_shutDown(x) { s_shutDown = x; }, get s_shutMs() { return s_shutMs; }, set s_shutMs(x) { s_shutMs = x; }, get s_shutPrev() { return s_shutPrev; }, set s_shutPrev(x) { s_shutPrev = x; }, get s_slpSeen() { return s_slpSeen; }, set s_slpSeen(x) { s_slpSeen = x; }, get s_spBands() { return s_spBands; }, set s_spBands(x) { s_spBands = x; }, get s_spDraw() { return s_spDraw; }, set s_spDraw(x) { s_spDraw = x; }, get s_spMax() { return s_spMax; }, set s_spMax(x) { s_spMax = x; }, get s_spN() { return s_spN; }, set s_spN(x) { s_spN = x; }, get s_spPh() { return s_spPh; }, set s_spPh(x) { s_spPh = x; }, get s_spPush() { return s_spPush; }, set s_spPush(x) { s_spPush = x; }, get s_spR() { return s_spR; }, set s_spR(x) { s_spR = x; }, get s_spRs() { return s_spRs; }, set s_spRs(x) { s_spRs = x; }, get s_spSum() { return s_spSum; }, set s_spSum(x) { s_spSum = x; }, get s_spT0() { return s_spT0; }, set s_spT0(x) { s_spT0 = x; }, get s_spanX0() { return s_spanX0; }, set s_spanX0(x) { s_spanX0 = x; }, get s_spanX1() { return s_spanX1; }, set s_spanX1(x) { s_spanX1 = x; }, get s_spark() { return s_spark; }, set s_spark(x) { s_spark = x; }, get s_sparkHead() { return s_sparkHead; }, set s_sparkHead(x) { s_sparkHead = x; }, get s_sparkMs() { return s_sparkMs; }, set s_sparkMs(x) { s_sparkMs = x; }, get s_sparkSeq() { return s_sparkSeq; }, set s_sparkSeq(x) { s_sparkSeq = x; }, get s_splash() { return s_splash; }, set s_splash(x) { s_splash = x; }, get s_splashMs() { return s_splashMs; }, set s_splashMs(x) { s_splashMs = x; }, get s_splashZoom() { return s_splashZoom; }, set s_splashZoom(x) { s_splashZoom = x; }, get s_store() { return s_store; }, set s_store(x) { s_store = x; }, get s_storeSeq() { return s_storeSeq; }, set s_storeSeq(x) { s_storeSeq = x; }, get s_swCx() { return s_swCx; }, set s_swCx(x) { s_swCx = x; }, get s_swCy() { return s_swCy; }, set s_swCy(x) { s_swCy = x; }, get s_syncDrawn() { return s_syncDrawn; }, set s_syncDrawn(x) { s_syncDrawn = x; }, get s_syncFadeAt() { return s_syncFadeAt; }, set s_syncFadeAt(x) { s_syncFadeAt = x; }, get s_syncInMs() { return s_syncInMs; }, set s_syncInMs(x) { s_syncInMs = x; }, get s_syncInit() { return s_syncInit; }, set s_syncInit(x) { s_syncInit = x; }, get s_syncPre() { return s_syncPre; }, set s_syncPre(x) { s_syncPre = x; }, get s_syncRamp() { return s_syncRamp; }, set s_syncRamp(x) { s_syncRamp = x; }, get s_syncShownMs() { return s_syncShownMs; }, set s_syncShownMs(x) { s_syncShownMs = x; }, get s_syncSkipMs() { return s_syncSkipMs; }, set s_syncSkipMs(x) { s_syncSkipMs = x; }, get s_tcHi() { return s_tcHi; }, set s_tcHi(x) { s_tcHi = x; }, get s_tcLo() { return s_tcLo; }, set s_tcLo(x) { s_tcLo = x; }, get s_testBackMs() { return s_testBackMs; }, set s_testBackMs(x) { s_testBackMs = x; }, get s_testBoot() { return s_testBoot; }, set s_testBoot(x) { s_testBoot = x; }, get s_th() { return s_th; }, set s_th(x) { s_th = x; }, get s_themeId() { return s_themeId; }, set s_themeId(x) { s_themeId = x; }, get s_tileH() { return s_tileH; }, set s_tileH(x) { s_tileH = x; }, get s_tileY() { return s_tileY; }, set s_tileY(x) { s_tileY = x; }, get s_toast() { return s_toast; }, set s_toast(x) { s_toast = x; }, get s_toastDur() { return s_toastDur; }, set s_toastDur(x) { s_toastDur = x; }, get s_toastMs() { return s_toastMs; }, set s_toastMs(x) { s_toastMs = x; }, get s_tr() { return s_tr; }, set s_tr(x) { s_tr = x; }, get s_trC() { return s_trC; }, set s_trC(x) { s_trC = x; }, get s_trDist() { return s_trDist; }, set s_trDist(x) { s_trDist = x; }, get s_trDur() { return s_trDur; }, set s_trDur(x) { s_trDur = x; }, get s_trFail() { return s_trFail; }, set s_trFail(x) { s_trFail = x; }, get s_trHi() { return s_trHi; }, set s_trHi(x) { s_trHi = x; }, get s_trI() { return s_trI; }, set s_trI(x) { s_trI = x; }, get s_trLab() { return s_trLab; }, set s_trLab(x) { s_trLab = x; }, get s_trLo() { return s_trLo; }, set s_trLo(x) { s_trLo = x; }, get s_trMarks() { return s_trMarks; }, set s_trMarks(x) { s_trMarks = x; }, get s_trN() { return s_trN; }, set s_trN(x) { s_trN = x; }, get s_trPkAcc() { return s_trPkAcc; }, set s_trPkAcc(x) { s_trPkAcc = x; }, get s_trPkBrk() { return s_trPkBrk; }, set s_trPkBrk(x) { s_trPkBrk = x; }, get s_trPkHp() { return s_trPkHp; }, set s_trPkHp(x) { s_trPkHp = x; }, get s_trPkKmh() { return s_trPkKmh; }, set s_trPkKmh(x) { s_trPkKmh = x; }, get s_trPkLat() { return s_trPkLat; }, set s_trPkLat(x) { s_trPkLat = x; }, get s_trPkRpm() { return s_trPkRpm; }, set s_trPkRpm(x) { s_trPkRpm = x; }, get s_trRun() { return s_trRun; }, set s_trRun(x) { s_trRun = x; }, get s_trV() { return s_trV; }, set s_trV(x) { s_trV = x; }, get s_traceSeq() { return s_traceSeq; }, set s_traceSeq(x) { s_traceSeq = x; }, get s_transMs() { return s_transMs; }, set s_transMs(x) { s_transMs = x; }, get s_tw() { return s_tw; }, set s_tw(x) { s_tw = x; }, get s_tx() { return s_tx; }, set s_tx(x) { s_tx = x; }, get s_ty() { return s_ty; }, set s_ty(x) { s_ty = x; }, get s_v() { return s_v; }, set s_v(x) { s_v = x; }, get s_wBot() { return s_wBot; }, set s_wBot(x) { s_wBot = x; }, get s_wCol() { return s_wCol; }, set s_wCol(x) { s_wCol = x; }, get s_wColN() { return s_wColN; }, set s_wColN(x) { s_wColN = x; }, get s_wHero() { return s_wHero; }, set s_wHero(x) { s_wHero = x; }, get s_wMore() { return s_wMore; }, set s_wMore(x) { s_wMore = x; }, get s_wMoreN() { return s_wMoreN; }, set s_wMoreN(x) { s_wMoreN = x; }, get s_wTop() { return s_wTop; }, set s_wTop(x) { s_wTop = x; }, get s_wakeMs() { return s_wakeMs; }, set s_wakeMs(x) { s_wakeMs = x; }, get s_waking() { return s_waking; }, set s_waking(x) { s_waking = x; }, get s_want() { return s_want; }, set s_want(x) { s_want = x; }, get s_wantN() { return s_wantN; }, set s_wantN(x) { s_wantN = x; }, get s_zl() { return s_zl; }, set s_zl(x) { s_zl = x; }, get s_zx() { return s_zx; }, set s_zx(x) { s_zx = x; }, get s_zxL() { return s_zxL; }, set s_zxL(x) { s_zxL = x; }, get s_zxR() { return s_zxR; }, set s_zxR(x) { s_zxR = x; }, get s_zy() { return s_zy; }, set s_zy(x) { s_zy = x; }, get spr() { return spr; }, set spr(x) { spr = x; } } };
})();
// ---- demo: transpiled from Demo.cpp ----
const demo = (function () {

let kLoopS = 106.0;
let kIntroS = 24.0;
let s_t0 = ~~(0), s_lastMs = ~~(0);
let s_speed = 0.0, s_ect = 45.0, s_gear = 1, s_shiftUntil = 0.0, s_lastT = 0.0;
function begin(now) {
    s_t0 = now; s_lastMs = now; s_speed = 0.0; s_ect = 45.0; s_gear = 1; s_shiftUntil = 0.0; s_lastT = 0.0;
}
function ramp(t, a, b) {   
    let x = (t - a) / (b - a);
    if (x <= 0.0) return 0.0;
    if (x >= 1.0) return 1.0;
    return x * x * (3.0 - 2.0 * x);
}
function update(now) {
    let dt = (now - s_lastMs) / 1000.0;
    s_lastMs = now;
    if (dt > 0.2) dt = 0.2;                                 
    let el = (now - s_t0) / 1000.0 - kIntroS;
    let t = el < 0.0 ? 0.0 : fmodf(el, kLoopS);           
    if (t < s_lastT) s_shiftUntil = 0.0;                    
    s_lastT = t;

    let v = s_speed / 3.6;                           
    let thr = 12.0, lat = 0.0, grade = 0.0, a = 0.0, targetV = -1.0;
    let wot = false;

    if (t < 8.0) {                                           
        targetV = 0.0; thr = 11.0;
    } else if (t < 26.0) {                                   
        wot = true; thr = 100.0;
        let drive = 49000.0 / (1050.0 * (v > 4.0 ? v : 4.0));   
        if (drive > 3.3) drive = 3.3;                                
        a = drive - 0.00042 * v * v - 0.15;                          
    } else if (t < 30.0) {                                   
        targetV = 60.0; thr = 0.0;
        a = s_speed > 61.0 ? -6.9 : 0.0;
    } else if (t < 50.0) {                                   
        let ph = sinf((t - 30.0) * 2.0 * PI / 4.0);
        lat = 0.75 * ph * ramp(t, 30.0, 31.0) * (1.0 - ramp(t, 49.0, 50.0));
        targetV = 62.0 - 7.0 * fabsf(ph);                   
        thr = 30.0 + 25.0 * (1.0 - fabsf(ph));
    } else if (t < 56.0) {                                   
        targetV = 55.0; thr = 30.0;
    } else if (t < 72.0) {                                   
        grade = 10.0 * ramp(t, 56.0, 59.0) * (1.0 - ramp(t, 69.0, 72.0));
        targetV = 50.0; thr = 35.0 + 4.5 * grade;
    } else if (t < 88.0) {                                   
        grade = -9.0 * ramp(t, 72.0, 75.0) * (1.0 - ramp(t, 85.0, 88.0));
        targetV = 55.0; thr = grade < -2.0 ? 0.0 : 18.0;
    } else if (t < 94.0) {                                   
        targetV = 90.0; thr = 75.0;
    } else if (t < 98.0) {                                   
        thr = 0.0;
        a = s_speed > 0.5 ? -9.3 : 0.0;
    } else {                                                  
        targetV = 0.0; thr = 11.0;
    }

    if (targetV >= 0.0) {                                    
        a = (targetV - s_speed) / 3.6 * 0.6;
        if (a > 2.2) a = 2.2;
        if (a < -4.0) a = -4.0;
    }

    
    let shifting = t < s_shiftUntil;
    let shiftAt = wot ? vehicle.kShiftFlashRpm + 250 : 2700;
    if (s_speed < 2.0) s_gear = 1;
    else if (!shifting && s_gear < vehicle.kNumGears &&
             s_speed * vehicle.kGearRpmPerKmh[~~s_gear - 1] > shiftAt) {
        s_gear++;
        if (wot) { s_shiftUntil = t + 0.35; shifting = true; }
    } else if (s_gear > 1 && s_speed * vehicle.kGearRpmPerKmh[~~s_gear - 1] < 1300) s_gear--;
    if (shifting) { thr = 0.0; a = -0.35; }

    s_speed += a * 3.6 * dt;
    if (s_speed < 0.0) s_speed = 0.0;

    let rpm = s_speed * vehicle.kGearRpmPerKmh[~~s_gear - 1];
    let floorRpm = (s_gear == 1 && thr > 15.0) ? 2200.0 : 780.0 + 30.0 * sinf(t * 3);  
    if (rpm < floorRpm) rpm = floorRpm;

    s_ect += ((t > 6.0 || s_ect > 70.0 ? 91.0 : 70.0) - s_ect) * dt * 0.05;   

    let d = TelemetryData();
    d.rpm = rpm;  d.speedKmh = s_speed;  d.coolantC = s_ect;  d.iatC = 36 + thr * 0.04;
    d.throttlePct = thr;  d.loadPct = 18 + thr * 0.75;
    d.mapKpa = 28 + thr * 0.72;
    d.timingAdv = s_speed < 2 ? 10 : 32 - thr * 0.16;
    d.stftPct = 3 * sinf(t * 2.1);  d.ltftPct = 4;
    d.batteryV = 14.2;  d.o2UpV = thr < 1.0 ? 0.05 : 0.45 + 0.4 * sinf(t * 6);  d.o2DownV = 0.68;
    d.fuelSys = s_ect < 60 ? 1 : (thr > 80 ? 4 : 2);
    Telemetry.writeEngine(d);
    let yawDps = v > 2.0 ? lat * 9.81 / v * 57.3 : 0.0;
    Telemetry.writeImu(lat, a / 9.81 + sinf(atanf(grade / 100.0)), yawDps);
    Telemetry.writePitch(sinf(atanf(grade / 100.0)), true);   
    Telemetry.writeEnv(31, 96.5 - grade * 0.05, 55);
    Telemetry.setCanStatus(true, now);
    Telemetry.setSensorStatus(true, true, true);
}
return { begin, ramp, update, __vars: { get kIntroS() { return kIntroS; }, set kIntroS(x) { kIntroS = x; }, get kLoopS() { return kLoopS; }, set kLoopS(x) { kLoopS = x; }, get s_ect() { return s_ect; }, set s_ect(x) { s_ect = x; }, get s_gear() { return s_gear; }, set s_gear(x) { s_gear = x; }, get s_lastMs() { return s_lastMs; }, set s_lastMs(x) { s_lastMs = x; }, get s_lastT() { return s_lastT; }, set s_lastT(x) { s_lastT = x; }, get s_shiftUntil() { return s_shiftUntil; }, set s_shiftUntil(x) { s_shiftUntil = x; }, get s_speed() { return s_speed; }, set s_speed(x) { s_speed = x; }, get s_t0() { return s_t0; }, set s_t0(x) { s_t0 = x; } } };
})();
return { Telemetry, settings, insights, revled, inputs, shell, ui, demo };
}
