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
