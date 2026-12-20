// Small canvas strip-chart group: stacked charts sharing one x axis, cursor and zoom.
//   const g = new ChartGroup(container, series, {onCursor});
//   g.setData(xSeconds, {key: Float64Array|Array});   g.follow(60) for live rolling view
// series: [{key, label, unit, color, digits, min?, max?}]

const COL = { grid: '#25211d', axis: '#6b645d', text: '#9a9189', cursor: '#e6e0d9', sel: 'rgba(255,122,26,.15)' };

export class ChartGroup {
  constructor(el, series, opts = {}) {
    this.el = el;
    this.series = series;
    this.opts = opts;
    this.x = [];
    this.data = {};
    this.view = null;        // [x0, x1] or null = all
    this.followS = 0;        // >0: show last N seconds
    this.cursorX = null;
    this.drag = null;
    this.dirty = true;
    el.innerHTML = '';
    this.canvases = series.map((s) => {
      const c = document.createElement('canvas');
      c.className = 'chart';
      if (s.height) c.style.height = s.height + 'px';
      el.appendChild(c);
      return c;
    });
    this.bind();
    this.ro = new ResizeObserver(() => { this.dirty = true; });
    this.ro.observe(el);
    const loop = () => { if (this.dirty && this.el.isConnected && this.el.offsetParent) { this.dirty = false; this.draw(); } this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.el.innerHTML = ''; }

  setData(x, data) { this.x = x; this.data = data; this.dirty = true; }
  follow(seconds) { this.followS = seconds; this.dirty = true; }
  resetView() { this.view = null; this.dirty = true; }

  range() {
    const n = this.x.length;
    if (!n) return [0, 1];
    const lo = this.x[0], hi = this.x[n - 1];
    if (this.followS && !this.view) return [Math.max(lo, hi - this.followS), Math.max(hi, lo + 1)];
    if (this.view) return this.view;
    return [lo, hi > lo ? hi : lo + 1];
  }

  pxToX(c, px) { const [a, b] = this.range(); const w = c.clientWidth - this.padL - this.padR; return a + ((px - this.padL) / w) * (b - a); }

  bind() {
    this.padL = 48; this.padR = 8;
    for (const c of this.canvases) {
      c.addEventListener('mousemove', (e) => {
        const r = c.getBoundingClientRect();
        this.cursorX = this.pxToX(c, e.clientX - r.left);
        if (this.drag) this.drag.x1 = this.cursorX;
        this.dirty = true;
        this.opts.onCursor?.(this.cursorX);
      });
      c.addEventListener('mouseleave', () => { this.cursorX = null; this.dirty = true; this.opts.onCursor?.(null); });
      c.addEventListener('mousedown', (e) => {
        const r = c.getBoundingClientRect();
        const x = this.pxToX(c, e.clientX - r.left);
        this.drag = { x0: x, x1: x };
      });
      c.addEventListener('dblclick', () => this.resetView());
      c.addEventListener('wheel', (e) => {
        if (!this.x.length) return;
        e.preventDefault();
        const r = c.getBoundingClientRect();
        const xc = this.pxToX(c, e.clientX - r.left);
        const [a, b] = this.range();
        const k = e.deltaY > 0 ? 1.25 : 0.8;
        const lo = this.x[0], hi = this.x[this.x.length - 1];
        let na = xc - (xc - a) * k, nb = xc + (b - xc) * k;
        if (nb - na >= hi - lo) { this.view = null; } else {
          if (na < lo) { nb += lo - na; na = lo; }
          if (nb > hi) { na -= nb - hi; nb = hi; }
          this.view = [na, nb];
        }
        this.dirty = true;
      }, { passive: false });
    }
    window.addEventListener('mouseup', () => {
      if (!this.drag) return;
      const { x0, x1 } = this.drag;
      this.drag = null;
      const [a, b] = this.range();
      if (Math.abs(x1 - x0) > (b - a) / 200) this.view = [Math.min(x0, x1), Math.max(x0, x1)];
      this.dirty = true;
    });
  }

  // index of the last x ≤ v (binary search)
  idx(v) {
    const x = this.x; let lo = 0, hi = x.length - 1;
    if (hi < 0) return -1;
    if (v <= x[0]) return 0;
    if (v >= x[hi]) return hi;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (x[m] <= v) lo = m; else hi = m; }
    return lo;
  }

  draw() {
    const [a, b] = this.range();
    const dpr = window.devicePixelRatio || 1;
    const i0 = Math.max(0, this.idx(a) - 1), i1 = Math.min(this.x.length - 1, this.idx(b) + 1);
    const ci = this.cursorX != null && this.x.length ? this.idx(this.cursorX) : -1;
    this.series.forEach((s, k) => {
      const c = this.canvases[k];
      const W = c.clientWidth, H = c.clientHeight;
      if (!W || !H) return;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const g = c.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const L = this.padL, R = W - this.padR, T = 14, B = H - 6;
      const y = this.data[s.key] || [];
      // y range over the visible window
      let mn = Infinity, mx = -Infinity;
      for (let i = i0; i <= i1; i++) { const v = y[i]; if (v != null && Number.isFinite(v)) { if (v < mn) mn = v; if (v > mx) mx = v; } }
      if (s.min != null) mn = Math.min(mn, s.min);
      if (s.max != null) mx = Math.max(mx, s.max);
      if (!Number.isFinite(mn)) { mn = 0; mx = 1; }
      if (mx - mn < (s.span || 1e-6)) { const m = (mx + mn) / 2, h = (s.span || 1) / 2; mn = m - h; mx = m + h; }
      const pad = (mx - mn) * 0.06; mn -= pad; mx += pad;
      const X = (v) => L + ((v - a) / (b - a)) * (R - L);
      const Y = (v) => B - ((v - mn) / (mx - mn)) * (B - T);
      // grid + y labels
      g.font = '11px system-ui,sans-serif';
      g.fillStyle = COL.text; g.strokeStyle = COL.grid; g.lineWidth = 1;
      g.textAlign = 'right'; g.textBaseline = 'middle';
      for (const v of [mn + pad, (mn + mx) / 2, mx - pad]) {
        const py = Math.round(Y(v)) + 0.5;
        g.beginPath(); g.moveTo(L, py); g.lineTo(R, py); g.stroke();
        g.fillText(fmt(v, s.digits ?? 0), L - 5, py);
      }
      if (s.zero && mn < 0 && mx > 0) { g.strokeStyle = '#3a342e'; const py = Math.round(Y(0)) + 0.5; g.beginPath(); g.moveTo(L, py); g.lineTo(R, py); g.stroke(); }
      // series: per-pixel min/max when dense
      g.save(); g.beginPath(); g.rect(L, 0, R - L, H); g.clip();
      g.strokeStyle = s.color; g.lineWidth = 1.4; g.beginPath();
      const dense = i1 - i0 > (R - L) * 2;
      let pen = false;
      if (dense) {
        let col = -1, cmn = 0, cmx = 0, first = 0, last = 0, has = false;
        const flush = () => { if (!has) { pen = false; return; }
          const px = L + col + 0.5;
          if (!pen) g.moveTo(px, Y(first)); else g.lineTo(px, Y(first));
          g.lineTo(px, Y(cmn)); g.lineTo(px, Y(cmx)); g.lineTo(px, Y(last)); pen = true; };
        for (let i = i0; i <= i1; i++) {
          const p = Math.floor(X(this.x[i]) - L);
          if (p !== col) { if (col >= 0) flush(); col = p; has = false; }
          const v = y[i];
          if (v == null || !Number.isFinite(v)) { if (has) { flush(); } has = false; pen = false; continue; }
          if (!has) { cmn = cmx = first = v; has = true; } else { if (v < cmn) cmn = v; if (v > cmx) cmx = v; }
          last = v;
        }
        flush();
      } else {
        for (let i = i0; i <= i1; i++) {
          const v = y[i];
          if (v == null || !Number.isFinite(v)) { pen = false; continue; }
          const px = X(this.x[i]), py = Y(v);
          if (!pen) { g.moveTo(px, py); pen = true; } else g.lineTo(px, py);
        }
      }
      g.stroke();
      g.restore();
      // label + cursor value
      g.textAlign = 'left'; g.textBaseline = 'top'; g.fillStyle = s.color; g.font = '600 11px system-ui,sans-serif';
      let label = s.label + (s.unit ? ` ${s.unit}` : '');
      if (ci >= 0) { const v = y[ci]; label += '   ' + (v == null || !Number.isFinite(v) ? '-' : fmt(v, s.digits ?? 0)); }
      g.fillText(label, L + 4, 1);
      // drag selection
      if (this.drag) { g.fillStyle = COL.sel; const p0 = X(this.drag.x0), p1 = X(this.drag.x1); g.fillRect(Math.min(p0, p1), 0, Math.abs(p1 - p0), H); }
      // cursor
      if (ci >= 0) { const px = Math.round(X(this.x[ci])) + 0.5; g.strokeStyle = COL.cursor; g.globalAlpha = 0.5; g.lineWidth = 1; g.beginPath(); g.moveTo(px, 0); g.lineTo(px, H); g.stroke(); g.globalAlpha = 1; }
      // x labels on the last chart
      if (k === this.series.length - 1) {
        g.fillStyle = COL.axis; g.font = '10px system-ui,sans-serif'; g.textBaseline = 'bottom';
        g.textAlign = 'left'; g.fillText(fmtT(a), L + 2, H - 1);
        g.textAlign = 'right'; g.fillText(fmtT(b), R - 2, H - 1);
        if (ci >= 0) { g.textAlign = 'center'; g.fillStyle = COL.cursor; g.fillText(fmtT(this.x[ci]), X(this.x[ci]), H - 1); }
      }
    });
  }
}

export function fmt(v, d = 0) { return v == null || !Number.isFinite(v) ? '-' : v.toFixed(d); }
export function fmtT(s) {
  if (!Number.isFinite(s)) return '';
  const neg = s < 0; s = Math.abs(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  return (neg ? '-' : '') + (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(x).padStart(2, '0')}`;
}

// Chart definitions shared by the run viewer and the live view.
export const C = { rpm: '#ff7a1a', kmh: '#e6e0d9', tps: '#d9b36c', load: '#c98a5a', map: '#b9a58e', ect: '#ff6b5a',
  iat: '#e0c46a', adv: '#a6c46c', fuel: '#ffa35c', g: '#d7a6ff', grade: '#8fcf5a', trim: '#ffd000', o2: '#c9d27a' };
