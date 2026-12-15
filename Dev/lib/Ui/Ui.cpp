#include "Ui.h"
#include "config.h"
#include "theme.h"
#include "vehicle_profile.h"
#include "fonts/brio_fonts.h"
#include <Arduino.h>
#include <TFT_eSPI.h>
#include <math.h>

// Visual language: theme.h. Card anatomy (from the reel):
//   ┌─────────────────────────────┐
//   │ LABEL · STATUS            • │  tiny tracked caps + status dot
//   │                             │
//   │ 14.2 KM/L            ▁▃▅▂▆ │  content anchored bottom-left, live micro-bars
//   └─────────────────────────────┘

#define DOT "·"   // the reel's " · " separator
#define DEG "°"

namespace ui {

static TFT_eSPI    tft;
static TFT_eSprite spr = TFT_eSprite(&tft);

// ── frame context ────────────────────────────────────────────────────────────
static TelemetryData D;
static InsightState  I;
static uint32_t s_now = 0, s_lastNow = 0;
static float    s_dt = 0.0f;
static int      s_bandY = 0;          // y origin of the strip being drawn
static float    s_alpha = 1.0f;       // content fade of the card being drawn

// current card palette (resolved per card: style crossfade × light-up)
static uint16_t s_cFill = 0, s_cFill2 = 0, s_cInk = 0, s_cLab = 0, s_cDim = 0, s_cBorder = 0, s_cSeg = 0;
static int      s_tileY = 0, s_tileH = 1;
static int      s_bx = 0, s_by = 0, s_bw = 0, s_bh = 0;   // card being drawn (for clip restore)

// ── state ────────────────────────────────────────────────────────────────────
static Brick    s_bricks[kMaxBricks];
static Brick    s_next[kMaxBricks];   // scratch while rebuilding
static Brick    s_old[kMaxBricks];    // outgoing cards during the exit glitch
static int      s_oldCount = 0;
static uint32_t s_exitMs = 0;
static uint32_t s_transMs = 0;
static bool     s_dirty[kMaxBricks];
static int      s_brickCount = 0;
static uint8_t  s_want[kMaxBricks];
static int      s_wantN = 0;
static uint8_t  s_preset = PRESET_DYNAMIC;
static bool     s_smart = true;
static uint8_t  s_heroW = W_COUNT;    // applied hero card (W_COUNT = none)
static bool     s_notesOn = false;    // applied: NOTES card in the layout
static bool     s_on = true;
static bool     s_forceFull = true;
static bool     s_splash = false;
static uint32_t s_splashMs = 0;
static const uint8_t* s_font = nullptr;

// smoothed display values
enum { V_LAT = 0, V_LONG, V_GRADE, V_ECT, V_IAT, V_CAB, V_VOLT, V_KMPL, V_TRIP, V_LPH, V_STFT, V_LTFT, V_HP, V_COUNT };
static float s_v[V_COUNT];

// micro-sparklines: real recent history, the reel's little bar glyphs made functional
static const int kSpark = 10;
static float    s_spark[W_COUNT][kSpark];
static int      s_sparkHead = 0;
static uint32_t s_sparkMs = 0, s_sparkSeq = 0;

// gear swap
static int8_t   s_gearShown = 0, s_gearPrev = 0;
static uint32_t s_gearSwapMs = 0;

// g: per-direction peak hold → the car's grip envelope, fading slowly
static const int kGSeg = 32;
static float    s_gPeak[kGSeg];
static uint32_t s_gMs = 0, s_gSeq = 0;

// notes (warnings, codes): visible = active, un-acked, tip or above
static uint8_t  s_notes[MSG_COUNT];
static int      s_noteN = 0;
static uint8_t  s_noteSev = 0;
static uint8_t  s_notePrio = 0;       // highest un-acked priority on the card
static int      s_noteMajor = 0;      // un-acked notes at priority ≥ 5
static uint32_t s_noteHash = 0, s_notesT0 = 0;

// layout arbiter
static uint32_t s_layoutMs = 0;       // last rebuild
static int      s_pendKey = -1;       // pending non-urgent layout wish
static uint32_t s_pendMs = 0;
static uint8_t  s_wokeMsg = MSG_COUNT;
static uint32_t s_wokeSince = 0;

// info dock
static uint8_t  s_infoShown = MSG_COUNT;
static uint32_t s_infoMs = 0;
static char     s_toast[28] = {0};
static uint32_t s_toastMs = 0;
static uint32_t s_infoKey = 0;

// recording clock
static bool     s_wasRec = false;
static uint32_t s_recStartMs = 0;

// ── math ─────────────────────────────────────────────────────────────────────
static float clamp01(float x) { return x < 0.0f ? 0.0f : (x > 1.0f ? 1.0f : x); }
static float easeOutCubic(float t) { t = clamp01(t); float u = 1.0f - t; return 1.0f - u * u * u; }
static float easeOutBack(float t) {
    t = clamp01(t);
    const float c1 = 1.15f, c3 = c1 + 1.0f;
    float u = t - 1.0f;
    return 1.0f + c3 * u * u * u + c1 * u * u;
}
static float easeInOutSine(float t) { return 0.5f - 0.5f * cosf(clamp01(t) * 3.14159265f); }
static float lerpf(float a, float b, float t) { return a + (b - a) * t; }
static float smoothTo(float cur, float target, float tau) {     // NaN/inf-proof: a bad sample is ignored
    if (!isfinite(target)) return isfinite(cur) ? cur : 0.0f;
    if (!isfinite(cur)) return target;
    return cur + (target - cur) * clamp01(s_dt / tau);
}
static uint32_t mix(uint32_t h, int32_t v) { return h * 31u + (uint32_t)v; }
static int q(float v, float step) { return (int)lroundf(v / step); }

// ── colour ───────────────────────────────────────────────────────────────────
static uint16_t blend(uint16_t a, uint16_t b, float t) {          // t=0 → a, t=1 → b
    return spr.alphaBlend((uint8_t)(clamp01(t) * 255.0f), b, a);
}
static uint16_t col(uint16_t c) { return blend(s_cFill, c, s_alpha); }   // content fade-in

enum { R_FILL = 0, R_FILL2, R_INK, R_LAB, R_DIM, R_BORDER, R_SEG };
static uint16_t role(uint8_t style, int r) {
    if (style == STYLE_HERO) {        // the dark-grey card with bold red visuals
        const uint16_t h[7] = {theme::kSurfaceHi, theme::kSurface, theme::kRed, theme::kLabel, theme::kRedDim, theme::kWireHi, theme::kRed};
        return h[r];
    }
    if (style == STYLE_CORAL) {
        const uint16_t c[7] = {theme::kCoral, theme::kCoralDeep, theme::kInk, theme::kCoralLabel, theme::kCoralDeep, theme::kCoralDeep, theme::kInk};
        return c[r];
    }
    const uint16_t d[7] = {theme::kSurface, theme::kSurface, theme::kAmber, theme::kLabel, theme::kAmberDim, theme::kWire, theme::kOrange};
    return d[r];
}
static uint16_t sevColor(uint8_t sev) {
    switch (sev) {
        case SEV_TIP:  return theme::kSevTip;
        case SEV_ADV:  return theme::kSevAdv;
        case SEV_WARN: return theme::kSevWarn;
        case SEV_CRIT: return theme::kSevCrit;
        default:       return theme::kSevInfo;
    }
}

// ── drawing primitives (screen coords → current strip) ──────────────────────
static int Y(float y) { return (int)y - s_bandY; }

// smooth-font edges blend against whatever is really underneath (gradients, fills)
static uint16_t pixelUnder(uint16_t x, uint16_t y) { return spr.readPixel(x, y); }

static void useFont(const uint8_t* f) {
    if (f == s_font) return;
    if (s_font) spr.unloadFont();
    spr.loadFont(f);
    s_font = f;
}
// fill colour under a given screen y inside the current card (vertical gradient)
static uint16_t fillAt(int y) {
    float t = clamp01((y - s_tileY) / (float)s_tileH);
    return blend(s_cFill, s_cFill2, t);
}
static void txt(const char* s, int x, int y, uint8_t datum, const uint8_t* f, uint16_t c) {
    useFont(f);
    spr.setTextDatum(datum);
    uint16_t bg = fillAt(y);
    spr.setTextColor(blend(bg, c, s_alpha), bg, false);
    spr.drawString(s, x, Y(y));
}
static int txtW(const char* s, const uint8_t* f) { useFont(f); return spr.textWidth(s); }
static int advance(const char* one, const uint8_t* f) {   // true pen advance of one glyph
    char two[8];
    snprintf(two, sizeof(two), "%sI", one);
    return txtW(two, f) - txtW("I", f);
}

// rounded-corner inset for a row/column d px from the card edge
static int cornerInset(int d) {
    const int r = theme::kRadius;
    if (d >= r) return 0;
    float k = r - d - 0.5f;
    return (int)(r - sqrtf((float)(r * r) - k * k) + 0.5f);
}
// vertical run clipped to the current strip
static void vrun(int x, int y0, int y1, uint16_t c) {
    int a = y0 > s_bandY ? y0 : s_bandY;
    int b = y1 < s_bandY + theme::kBandH ? y1 : s_bandY + theme::kBandH;
    if (b > a) spr.drawFastVLine(x, a - s_bandY, b - a, c);
}
// rounded card body with a vertical gradient, drawn only for rows in this strip
static void tileBody(int x, int y, int w, int h, uint16_t top, uint16_t bot) {
    int y0 = y > s_bandY ? y : s_bandY;
    int y1 = (y + h) < (s_bandY + theme::kBandH) ? (y + h) : (s_bandY + theme::kBandH);
    for (int yy = y0; yy < y1; yy++) {
        int d = yy - y; if (y + h - 1 - yy < d) d = y + h - 1 - yy;
        int inset = cornerInset(d);
        float t = clamp01((yy - y) / (float)h);
        spr.drawFastHLine(x + inset, yy - s_bandY, w - 2 * inset, blend(top, bot, t));
    }
}
// clip drawing to a box (screen coords) ∩ this strip; restoreClip() goes back to the card
static bool clipBox(int x, int y, int w, int h) {
    int top = Y(y) < 0 ? 0 : Y(y), bot = Y(y + h) > theme::kBandH ? theme::kBandH : Y(y + h);
    if (bot <= top) return false;
    spr.setViewport(x, top, w, bot - top, false);
    return true;
}
static void restoreClip() { spr.setViewport(s_bx + 1, Y(s_by) + 1, s_bw - 2, s_bh - 2, false); }

// orange segment bar (reel: "▮▮▮▮▮"); f = filled fraction
static void segBar(int x, int y, int n, int sw, int sh, int gap, float f, uint16_t on) {
    int lit = (int)lroundf(clamp01(f) * n);
    for (int i = 0; i < n; i++)
        spr.fillRect(x + i * (sw + gap), Y(y), sw, sh, col(i < lit ? on : theme::kDotOff));
}
// centred segment bar for ± values (trims): fills outward from the middle
static void segBarC(int x, int y, int n, int sw, int sh, int gap, float v, float range, uint16_t on) {
    int half = n / 2;
    int lit = (int)lroundf(clamp01(fabsf(v) / range) * half);
    for (int i = 0; i < n; i++) {
        bool l = v >= 0 ? (i >= half && i < half + lit) : (i < half && i >= half - lit);
        uint16_t c = l ? on : theme::kDotOff;
        if (!l && (i == half - 1 || i == half)) c = theme::kWireHi;   // centre marks
        spr.fillRect(x + i * (sw + gap), Y(y), sw, sh, col(c));
    }
}
static void dotRow(int x, int y, int n, int r, int pitch, int filled, uint16_t on) {
    for (int i = 0; i < n; i++)
        spr.fillCircle(x + i * pitch, Y(y), r, col(i < filled ? on : theme::kDotOff));
}
// live micro bars, bottom-right of a card
static void sparkBars(int widget, int rx, int by, float lo, float hi) {
    for (int k = 0; k < kSpark; k++) {
        int i = (s_sparkHead + k) % kSpark;
        float f = clamp01((s_spark[widget][i] - lo) / (hi - lo));
        int bh = 2 + (int)(f * 9);
        spr.fillRect(rx - (kSpark - k) * 3, Y(by - bh), 2, bh, col(s_cDim));
    }
}
// card header: "LABEL · STATUS" + status dot
static void header(int x, int y, int w, const char* label, uint16_t dot) {
    txt(label, x + theme::kPadX, y + theme::kPadY, TL_DATUM, FONT_LABEL, s_cLab);
    spr.fillCircle(x + w - 9, Y(y + 10), 2, col(dot));
}
static void hatch(int x, int y, int w, int h, uint16_t c) {   // the reel's diagonal texture, clipped to its box
    if (!clipBox(x, y, w, h)) return;
    for (int k = -h; k < w; k += 6) spr.drawLine(x + k, Y(y + h), x + k + h, Y(y), c);
    spr.resetViewport();
}

// ── notes (warnings + codes) ─────────────────────────────────────────────────
// Card shows priority ≥ 4, highest first (stable order within a priority).
// Acknowledged notes leave the card, except priority 9: it stays (dimmed) until it clears.
static void collectNotes() {
    s_noteN = 0; s_noteSev = 0; s_notePrio = 0; s_noteMajor = 0;
    uint32_t h = 7;
    for (int p = 9; p >= 4; p--) {
        for (int m = 0; m < MSG_COUNT; m++) {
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
    if (h != s_noteHash) { s_noteHash = h; s_notesT0 = s_now; }   // list changed: scroll restarts at the top
}
// gentle scroll: hold at top, ease down, hold, ease back up
static int scrollOffset(int over) {
    if (over <= 0) return 0;
    int travel = over * 1000 / theme::kScrollPxPerS;
    int cycle = 2 * theme::kScrollHoldMs + 2 * travel;
    int t = (int)((s_now - s_notesT0) % (uint32_t)cycle);
    if (t < theme::kScrollHoldMs) return 0;
    t -= theme::kScrollHoldMs;
    if (t < travel) return (int)(over * easeInOutSine(t / (float)travel));
    t -= travel;
    if (t < theme::kScrollHoldMs) return over;
    t -= theme::kScrollHoldMs;
    return (int)(over * (1.0f - easeInOutSine(t / (float)travel)));
}
static int notesBody(int h) { return h >= 56 ? h - 26 : h - 8; }
static int notesRowH(int w, int h) { return (w > 180 && h > 120) ? 20 : 15; }

// ── layout ───────────────────────────────────────────────────────────────────
static uint8_t wantHero() {
    if (s_preset != PRESET_DYNAMIC) return W_COUNT;
    if (s_notePrio >= 8 || s_noteMajor >= 3) return W_NOTES;     // act-now, or a lot to note: always
    if (!s_smart) return W_COUNT;
    if (s_noteN > 0) return W_COUNT;                             // notes on top outrank smart enlarge
    switch (I.focus) {
        case FOCUS_GFORCE:  return W_GFORCE;
        case FOCUS_INCLINE: return W_INCLINE;
        case FOCUS_TEMPS:   return W_TEMPS;
        case FOCUS_FUEL:    return W_FUEL;
        default:            return W_COUNT;
    }
}
static bool wantNotes() { return s_preset == PRESET_DYNAMIC && s_noteN > 0; }

static void wantList() {
    s_wantN = 0;
    if (s_preset == PRESET_DYNAMIC) {
        if (s_heroW == W_NOTES) {                            // alert: notes, temps, fuel, power, gear only
            s_want[0] = W_NOTES; s_want[1] = W_TEMPS; s_want[2] = W_FUEL; s_want[3] = W_POWER; s_wantN = 4;
        } else {
            s_want[0] = W_FUEL; s_want[1] = W_INCLINE; s_want[2] = W_GFORCE; s_want[3] = W_POWER; s_want[4] = W_TEMPS;
            s_wantN = 5;
            if (s_notesOn) { s_want[s_wantN] = W_NOTES; s_wantN++; }
        }
        s_want[s_wantN] = W_GEAR; s_wantN++;                 // last: gear always lands bottom-right
    } else if (s_preset == PRESET_ENGINE) {
        s_want[0] = W_ENGINE; s_wantN = 1;
    } else if (s_preset == PRESET_RECORD) {
        s_want[0] = W_REC; s_want[1] = W_GFORCE; s_want[2] = W_GEAR; s_wantN = 3;
    } else {
        s_want[0] = W_RETUNE; s_wantN = 1;
    }
}

static void setTarget(int i, float x, float y, float w, float h) {
    s_bricks[i].tx = x; s_bricks[i].ty = y; s_bricks[i].tw = w; s_bricks[i].th = h;
}

static void layoutAll() {
    const float L = theme::kMargin, T = theme::kMargin, G = theme::kGap;
    const float W = theme::kScreenW - 2 * theme::kMargin;                         // 310
    const float H = theme::kScreenH - theme::kInfoBarH - theme::kMargin - G;      // 210
    // DYNAMIC: NOTES and the four-gauge TEMPS strip sit on top, full width.
    int n = 0;                                    // column members (smart-hero layout)
    for (int i = 0; i < s_brickCount; i++) {
        uint8_t w = s_bricks[i].widget;
        if (w != s_heroW && !(w == W_TEMPS && s_heroW != W_TEMPS)) n++;
    }
    float top = T;                                // y where the cards under the strips start
    if (s_preset == PRESET_DYNAMIC && s_heroW == W_COUNT) top = T + (s_notesOn ? 44 + G : 0) + 58 + G;
    else if (s_preset == PRESET_DYNAMIC && s_heroW != W_NOTES && s_heroW != W_TEMPS) top = T + 58 + G;
    float bh = T + H - top;                       // height left under the strips
    float gh = (bh - G) / 2.0f;                   // 2×2 grid row height
    int k = 0;
    for (int i = 0; i < s_brickCount; i++) {
        uint8_t w = s_bricks[i].widget;
        if (s_preset == PRESET_DYNAMIC && s_heroW == W_COUNT) {
            //  [NOTES ──────────────────────]   (44, only when there is something to note)
            //  TEMPS  ECT | IAT | CABIN | VOLT  (58)
            //  ECONOMY        | GRADE | G
            //                 | POWER | GEAR
            if (w == W_NOTES)   setTarget(i, L, T, W, 44);
            if (w == W_TEMPS)   setTarget(i, L, top - G - 58, W, 58);
            if (w == W_FUEL)    setTarget(i, L, top, 150, bh);
            if (w == W_INCLINE) setTarget(i, L + 155, top, 75, gh);
            if (w == W_GFORCE)  setTarget(i, L + 235, top, 75, gh);
            if (w == W_POWER)   setTarget(i, L + 155, top + gh + G, 75, gh);
            if (w == W_GEAR)    setTarget(i, L + 235, top + gh + G, 75, gh);
        } else if (s_preset == PRESET_DYNAMIC && s_heroW == W_NOTES) {
            //  NOTES (big, on top) / TEMPS strip / ECONOMY | POWER | GEAR
            if (w == W_NOTES) setTarget(i, L, T, W, 92);
            if (w == W_TEMPS) setTarget(i, L, T + 97, W, 58);
            if (w == W_FUEL)  setTarget(i, L, T + 160, 150, H - 160);
            if (w == W_POWER) setTarget(i, L + 155, T + 160, 75, H - 160);
            if (w == W_GEAR)  setTarget(i, L + 235, T + 160, 75, H - 160);
        } else if (s_preset == PRESET_DYNAMIC) {
            // smart hero: TEMPS strip on top (unless TEMPS is the hero), hero left, the rest a column, GEAR last
            if (w == s_heroW)       setTarget(i, L, top, 200, bh);
            else if (w == W_TEMPS)  setTarget(i, L, T, W, 58);
            else {
                float sh = (bh - (n - 1) * G) / n;
                setTarget(i, L + 205, top + k * (sh + G), W - 205, sh);
                k++;
            }
        } else if (s_preset == PRESET_RECORD) {
            float rh = (H - G) / 2.0f;
            if (w == W_REC)    setTarget(i, L, T, 200, H);
            if (w == W_GFORCE) setTarget(i, L + 205, T, W - 205, rh);
            if (w == W_GEAR)   setTarget(i, L + 205, T + rh + G, W - 205, rh);
        } else {
            setTarget(i, L, T, W, H);
        }
    }
}

// which style each card wants right now
static uint8_t wantStyle(int i) {
    uint8_t w = s_bricks[i].widget;
    if (w == W_REC) return D.recording ? STYLE_CORAL : STYLE_HERO;
    if (s_preset == PRESET_DYNAMIC) {
        if (s_heroW != W_COUNT) return w == s_heroW ? STYLE_HERO : STYLE_DARK;
        return w == W_FUEL ? STYLE_HERO : STYLE_DARK;    // the lit card of the bento
    }
    return STYLE_DARK;
}

// Rebuild the card set. Cards that stay blank out, re-size to their new rect as
// wireframes and rematerialise; cards that leave glitch out; new cards fly in.
static void rebuild(bool transition) {
    s_heroW = wantHero();
    s_notesOn = wantNotes();
    wantList();
    s_oldCount = 0;
    for (int j = 0; j < s_brickCount; j++) {
        bool kept = false;
        for (int i = 0; i < s_wantN; i++) if (s_want[i] == s_bricks[j].widget) kept = true;
        if (!kept && transition) {
            Brick ob = s_bricks[j];
            s_old[s_oldCount] = ob;
            s_oldCount++;
        }
    }
    for (int i = 0; i < s_wantN; i++) {
        int found = -1;
        if (transition) for (int j = 0; j < s_brickCount; j++) if (s_bricks[j].widget == s_want[i]) found = j;
        if (found >= 0 && s_bricks[found].moving && (int)(s_now - s_bricks[found].t0) - s_bricks[found].delay < 0 &&
            !s_bricks[found].retained) found = -1;           // never shown yet: fly in fresh, no stray outline
        if (found >= 0) {
            Brick kb = s_bricks[found];
            kb.retained = 1;
            s_next[i] = kb;
        } else {
            Brick nb;
            nb.widget = s_want[i];
            nb.retained = 0;
            s_next[i] = nb;
        }
    }
    for (int i = 0; i < s_wantN; i++) { Brick cb = s_next[i]; s_bricks[i] = cb; }
    s_brickCount = s_wantN;
    layoutAll();

    uint32_t start = s_now + (transition ? theme::kExitMs : 0);
    for (int i = 0; i < s_brickCount; i++) {
        int rank = 0;
        for (int j = 0; j < s_brickCount; j++)
            if (s_bricks[j].tx + s_bricks[j].ty < s_bricks[i].tx + s_bricks[i].ty ||
                (s_bricks[j].tx + s_bricks[j].ty == s_bricks[i].tx + s_bricks[i].ty && j < i)) rank++;
        if (s_bricks[i].retained) {                      // re-size from where it is now
            s_bricks[i].fx = s_bricks[i].x; s_bricks[i].fy = s_bricks[i].y;
            s_bricks[i].fw = s_bricks[i].w; s_bricks[i].fh = s_bricks[i].h;
        } else {                                         // fly in from a small diagonal offset
            s_bricks[i].fx = s_bricks[i].tx + 8 + s_bricks[i].tw * 0.03f;
            s_bricks[i].fy = s_bricks[i].ty + 5 + s_bricks[i].th * 0.03f;
            s_bricks[i].fw = s_bricks[i].tw * 0.94f;
            s_bricks[i].fh = s_bricks[i].th * 0.94f;
            s_bricks[i].x = s_bricks[i].fx; s_bricks[i].y = s_bricks[i].fy;
            s_bricks[i].w = s_bricks[i].fw; s_bricks[i].h = s_bricks[i].fh;
            s_bricks[i].light = 0.0f;
            s_bricks[i].content = 0.0f;
            s_bricks[i].style = wantStyle(i);
            s_bricks[i].prevStyle = s_bricks[i].style;
            s_bricks[i].lit = 1.0f;
        }
        s_bricks[i].t0 = start;
        s_bricks[i].delay = rank * theme::kStaggerMs;
        s_bricks[i].moving = true;
    }
    s_exitMs = s_now;
    s_transMs = s_now;
    s_layoutMs = s_now;
    s_pendKey = -1;
    s_forceFull = true;
}

static const char* presetName(uint8_t p) {
    switch (p) {
        case PRESET_DYNAMIC: return "DYNAMIC";
        case PRESET_ENGINE:  return "ENGINE";
        case PRESET_RECORD:  return "RECORD";
        default:             return "RETUNE";
    }
}
static const char* widgetLabel(uint8_t w) {
    switch (w) {
        case W_GEAR: return "GEAR";       case W_FUEL: return "ECONOMY";  case W_GFORCE: return "G-FORCE";
        case W_INCLINE: return "GRADE";   case W_TEMPS: return "TEMPS";   case W_POWER: return "POWER";
        case W_NOTES: return "NOTES";     case W_ENGINE: return "ENGINE"; case W_REC: return "RECORDER";
        default: return "RETUNE";
    }
}

// ── widgets ──────────────────────────────────────────────────────────────────
// (x,y,w,h) screen rect. compact = column row (h < 56).

static void wGear(int x, int y, int w, int h) {
    bool compact = h < 56;
    bool big = h > 90;
    char b[24];
    if (compact) txt("GEAR", x + theme::kPadX, y + h / 2, ML_DATUM, FONT_LABEL, s_cLab);
    else header(x, y, w, big ? (s_gearShown > 0 ? "GEAR " DOT " SURE" : "GEAR " DOT " --") : "GEAR",
                s_gearShown > 0 ? s_cDim : theme::kDotOff);
    const uint8_t* f = compact ? FONT_TITLE : (big ? FONT_GEAR : FONT_HERO);
    int cx = compact ? x + w - 18 : x + w / 2 + (big ? 0 : 8);
    int cy = compact ? y + h / 2 : y + h / 2 + (big ? 2 : 7);
    float t = clamp01((s_now - s_gearSwapMs) / (float)theme::kGearSwapMs);
    float e = easeOutCubic(t);
    float travel = h * 0.32f;
    if (t < 1.0f) {                                          // old digit leaves upward, red/amber split
        if (s_gearPrev > 0) snprintf(b, sizeof(b), "%d", s_gearPrev);
        else                snprintf(b, sizeof(b), "-");
        int oy = cy - (int)(e * travel);
        float a = (1.0f - e);
        float keep = s_alpha;
        s_alpha = keep * a * 0.55f;
        txt(b, cx - 2, oy, MC_DATUM, f, theme::kSplitR);
        txt(b, cx + 2, oy, MC_DATUM, f, theme::kSplitA);
        s_alpha = keep * a;
        txt(b, cx, oy, MC_DATUM, f, s_gearPrev > 0 ? s_cInk : theme::kDotOff);
        s_alpha = keep;
    }
    if (s_gearShown > 0) snprintf(b, sizeof(b), "%d", s_gearShown);
    else                 snprintf(b, sizeof(b), "-");
    float keep = s_alpha;
    s_alpha = keep * e;
    txt(b, cx, cy + (int)((1.0f - e) * travel), MC_DATUM, f, s_gearShown > 0 ? s_cInk : theme::kDotOff);
    s_alpha = keep;
    if (big) {                                               // fit confidence: 5 dots
        int lit = (int)lroundf(I.gearFit * 5.0f);
        dotRow(x + w / 2 - 16, y + h - 11, 5, 2, 8, s_gearShown > 0 ? lit : 0, s_cSeg);
    }
}

static const char* lambdaShort() {
    switch (I.lambda) {
        case LAM_CLOSED: return "CL";     case LAM_OPEN_COLD: return "WARMUP"; case LAM_ENRICH: return "RICH";
        case LAM_FUELCUT: return "CUT";   case LAM_FAULT: return "FAULT";      default: return "--";
    }
}

static void wFuel(int x, int y, int w, int h) {
    char b[28];
    bool cut = I.lambda == LAM_FUELCUT || s_v[V_KMPL] >= 99.0f;
    if (cut) snprintf(b, sizeof(b), "--");
    else     snprintf(b, sizeof(b), "%.1f", s_v[V_KMPL]);
    if (h < 56) {
        txt(b, x + theme::kPadX, y + h / 2 + 1, ML_DATUM, FONT_VALUE, s_cInk);
        txt("KM/L", x + w - theme::kPadX, y + h / 2, MR_DATUM, FONT_LABEL, s_cLab);
        return;
    }
    bool hero = h > 120;
    char hb[32];
    snprintf(hb, sizeof(hb), "ECONOMY " DOT " %s", cut ? "FUEL CUT" : lambdaShort());
    bool fault = I.lambda == LAM_FAULT || fabsf(s_v[V_STFT] + s_v[V_LTFT]) > vehicle::kFuelTrimWarnPct;
    header(x, y, w, hb, fault ? theme::kSevAdv : s_cDim);
    if (I.kmplTrip > 0.0f) snprintf(hb, sizeof(hb), "AVG %.1f  " DOT "  %.1f L/H", s_v[V_TRIP], s_v[V_LPH]);
    else                   snprintf(hb, sizeof(hb), "AVG --  " DOT "  %.1f L/H", s_v[V_LPH]);
    txt(hb, x + theme::kPadX, y + 24, TL_DATUM, FONT_LABEL, s_cLab);
    int by = hero ? y + 84 : y + h - 10;
    txt(b, x + theme::kPadX - 1, by, BL_DATUM, FONT_HERO, s_cInk);
    int nw = txtW(b, FONT_HERO);
    txt("KM/L", x + theme::kPadX + nw + 4, by - 3, BL_DATUM, FONT_LABEL, s_cLab);
    if (hero) {                                              // trims + recent history
        uint16_t trimC = fault ? theme::kSevAdv : s_cSeg;
        int sy = y + 100;
        snprintf(b, sizeof(b), "ST %+d", (int)s_v[V_STFT]);
        txt(b, x + theme::kPadX, sy, TL_DATUM, FONT_LABEL, s_cLab);
        segBarC(x + 50, sy + 2, 16, 5, 5, 2, s_v[V_STFT], 25.0f, trimC);
        snprintf(b, sizeof(b), "LT %+d", (int)s_v[V_LTFT]);
        txt(b, x + theme::kPadX, sy + 16, TL_DATUM, FONT_LABEL, s_cLab);
        segBarC(x + 50, sy + 18, 16, 5, 5, 2, s_v[V_LTFT], 25.0f, trimC);
        sparkBars(W_FUEL, x + w - theme::kPadX, y + h - 8, 0, 25);
    }
}

// ── G: friction circle with a fading grip envelope ───────────────────────────
//   ring ticks glow red in the direction the car is being pushed; the dim red
//   outline is the per-direction peak (your grip envelope, fading over ~40 s)
static void gDial(int cx, int cy, int R, bool big) {
    float lat = s_v[V_LAT], lon = s_v[V_LONG];
    float mag = sqrtf(lat * lat + lon * lon);
    float ang = atan2f(lat, lon);                            // 0 = accel (up), + clockwise
    uint16_t grid = col(theme::kWire);
    spr.drawFastHLine(cx - R, Y(cy), 2 * R + 1, grid);
    spr.drawFastVLine(cx, Y(cy - R), 2 * R + 1, grid);
    spr.drawCircle(cx, Y(cy), R / 2, grid);
    spr.drawCircle(cx, Y(cy), R, col(theme::kWireHi));
    spr.drawCircle(cx, Y(cy), (int)(R * vehicle::kDangerRingG), col(theme::kRedDeep));
    // grip envelope (1.0 g = ring)
    float step = 6.2831853f / kGSeg;
    for (int k = 0; k < kGSeg; k++) {
        int k2 = (k + 1) % kGSeg;
        float r1 = R * fminf(s_gPeak[k], 1.0f), r2 = R * fminf(s_gPeak[k2], 1.0f);
        float a1 = k * step, a2 = k2 * step;
        spr.drawLine(cx + (int)(sinf(a1) * r1), Y(cy - cosf(a1) * r1), cx + (int)(sinf(a2) * r2), Y(cy - cosf(a2) * r2), col(theme::kRedDim));
    }
    // ring ticks: bold, light up toward the push
    float force = clamp01(mag / vehicle::kTractionLimitG);
    int t0 = big ? 3 : 2, t1 = big ? 8 : 5;
    for (int k = 0; k < kGSeg; k++) {
        float a = k * step;
        float d = cosf(a - ang);
        float glow = d > 0.0f ? force * d * d * d * d : 0.0f;
        uint16_t c = blend(theme::kDotOff, theme::kRedHot, glow);
        spr.drawWideLine(cx + sinf(a) * (R + t0), Y(cy - cosf(a) * (R + t0)), cx + sinf(a) * (R + t1), Y(cy - cosf(a) * (R + t1)),
                         big ? 2.5f : 2.0f, col(c), fillAt(cy));
    }
    // the vector
    float px = cx + lat * R, py = cy - lon * R;
    if (mag > 0.03f) spr.drawWideLine(cx, Y(cy), px, Y(py), big ? 3.0f : 2.0f, col(theme::kRed), fillAt(cy));
    spr.fillCircle((int)px, Y(py), big ? 6 : 4, col(theme::kRedHot));
    spr.fillCircle((int)px, Y(py), big ? 2 : 1, col(theme::kInk));
}
static const char* gWord() {
    float lat = s_v[V_LAT], lon = s_v[V_LONG];
    if (sqrtf(lat * lat + lon * lon) < 0.08f) return "STEADY";
    if (fabsf(lon) >= fabsf(lat)) return lon > 0 ? "ACCEL" : "BRAKE";
    return lat > 0 ? "RIGHT" : "LEFT";
}
static void wGForce(int x, int y, int w, int h) {
    char b[24];
    float lat = s_v[V_LAT], lon = s_v[V_LONG];
    float mag = sqrtf(lat * lat + lon * lon);
    uint16_t dot = mag > vehicle::kDangerRingG ? theme::kSevCrit : s_cDim;
    if (h < 56) {
        int r = h / 2 - 7;
        gDial(x + 9 + r, y + h / 2, r, false);
        snprintf(b, sizeof(b), "%.2f", mag);
        if (w < 100) txt(b, x + w - theme::kPadX, y + h - 6, BR_DATUM, FONT_LABEL, s_cInk);   // small tile
        else         txt(b, x + w - theme::kPadX, y + h / 2 + 1, MR_DATUM, FONT_VALUE, s_cInk);
        return;
    }
    if (w > 150 && h > 120) {                                // hero: numbers left, dial right
        snprintf(b, sizeof(b), "G-FORCE " DOT " %s", gWord());
        header(x, y, w, b, dot);
        int R = (h - 40) / 2 - 8;
        gDial(x + w - 14 - R, y + h / 2 + 8, R, true);
        snprintf(b, sizeof(b), "%.2f", mag);
        txt(b, x + theme::kPadX, y + 50, BL_DATUM, FONT_TITLE, s_cInk);
        txt("G", x + theme::kPadX + txtW(b, FONT_TITLE) + 3, y + 46, BL_DATUM, FONT_LABEL, s_cLab);
        float pk = 0.0f;
        for (int k = 0; k < kGSeg; k++) if (s_gPeak[k] > pk) pk = s_gPeak[k];
        snprintf(b, sizeof(b), "PEAK %.2f", pk);
        txt(b, x + theme::kPadX, y + h - 44, TL_DATUM, FONT_LABEL, s_cLab);
        snprintf(b, sizeof(b), "LAT %+.2f", lat);
        txt(b, x + theme::kPadX, y + h - 30, TL_DATUM, FONT_LABEL, s_cLab);
        snprintf(b, sizeof(b), "LON %+.2f", lon);
        txt(b, x + theme::kPadX, y + h - 16, TL_DATUM, FONT_LABEL, s_cLab);
        return;
    }
    snprintf(b, sizeof(b), "G " DOT " %.2f", mag);
    header(x, y, w, b, dot);
    int R = (int)(fminf(w - 22, h - 38) / 2);
    gDial(x + w / 2, y + 24 + (h - 26) / 2, R, false);
}

// ── GRADE: the card is a level. Ground below the tilt line, red dusk above ───
static void wIncline(int x, int y, int w, int h) {
    char b[24];
    float rad = atanf(s_v[V_GRADE] / 100.0f);
    float deg = rad * 57.29578f;
    float vis = rad * 2.5f;                                  // exaggerated so 3° reads at a glance
    if (vis > 0.5f) vis = 0.5f;
    if (vis < -0.5f) vis = -0.5f;
    float tn = tanf(vis);
    bool compact = h < 56;
    bool hero = w > 150 && h > 120;
    int cx = x + w / 2;
    int cyL = y + (compact ? h - 9 : (int)(h * 0.58f));       // compact: low horizon, text in the sky
    int glow = (int)(h * 0.8f);
    uint16_t sky = s_cFill;
    for (int xx = x + 1; xx < x + w - 1; xx++) {
        int d = xx - x; if (x + w - 1 - xx < d) d = x + w - 1 - xx;
        int ins = cornerInset(d);
        int top = y + 1 + ins, bot = y + h - 1 - ins;
        int ly = (int)(cyL - (xx - cx) * tn);
        if (ly < top) ly = top;
        if (ly > bot) ly = bot;
        for (int yy = top; yy < ly; yy += 3) {               // sky: card grey → dark red at the horizon
            int ye = yy + 3 < ly ? yy + 3 : ly;
            if (ye <= s_bandY || yy >= s_bandY + theme::kBandH) continue;
            float t = clamp01(1.0f - (ly - yy) / (float)glow);
            vrun(xx, yy, ye, col(blend(sky, theme::kRedDeep, t * t)));
        }
        vrun(xx, ly, bot, col(theme::kSurfaceLo));            // ground
    }
    float x0 = x + 1, x1 = x + w - 2;
    spr.drawWideLine(x0, Y(cyL + (cx - x0) * tn), x1, Y(cyL - (x1 - cx) * tn), hero ? 3.0f : 2.0f, col(theme::kRed), theme::kSurfaceLo);
    if (fabsf(deg) < 0.05f) snprintf(b, sizeof(b), "0.0" DEG);
    else if (fabsf(deg) < 10.0f) snprintf(b, sizeof(b), "%+.1f" DEG, deg);
    else snprintf(b, sizeof(b), "%+d" DEG, (int)lroundf(deg));
    uint16_t ink = fabsf(deg) > 6.0f ? theme::kSevAdv : s_cInk;
    if (compact && w < 100) {                                // small tile: the level says GRADE, just the number
        txt(b, x + theme::kPadX - 1, y + 5, TL_DATUM, FONT_VALUE, ink);
        return;
    }
    if (compact) {
        txt("GRADE", x + theme::kPadX, y + (h - 9) / 2, ML_DATUM, FONT_LABEL, s_cLab);
        txt(b, x + w - theme::kPadX, y + (h - 9) / 2 + 1, MR_DATUM, FONT_VALUE, ink);
        return;
    }
    const char* st = "GRADE " DOT " FLAT";
    if (deg > 2.0f)  st = "GRADE " DOT " CLIMB";
    if (deg < -2.0f) st = "GRADE " DOT " DESCENT";
    header(x, y, w, w < 100 ? (deg > 2.0f ? "CLIMB" : (deg < -2.0f ? "DESCENT" : "GRADE")) : st,
           fabsf(deg) > 6.0f ? theme::kSevAdv : s_cDim);
    txt(b, x + theme::kPadX - 1, y + h - (hero ? 10 : 7), BL_DATUM, hero ? FONT_HERO : FONT_VALUE, ink);
    if (hero) {
        float altM = 44330.0f * (1.0f - powf(D.baroKpa / 101.325f, 0.1903f));
        snprintf(b, sizeof(b), "ALT %d M", (int)altM);
        txt(b, x + w - theme::kPadX, y + h - 12, BR_DATUM, FONT_LABEL, s_cLab);
    }
}

// ── POWER: fills red left → right, same grey → dark-red as the level ────────
// POWER: a single live bhp number (the bar and peak were redundant with the rev LEDs)
static void wPower(int x, int y, int w, int h) {
    char b[8];
    snprintf(b, sizeof(b), "%d", (int)lroundf(s_v[V_HP]));
    if (h < 56) {
        txt("BHP", x + theme::kPadX, y + h / 2, ML_DATUM, FONT_LABEL, s_cLab);
        txt(b, x + w - theme::kPadX, y + h / 2 + 1, MR_DATUM, FONT_TITLE, s_cInk);
        return;
    }
    header(x, y, w, "BHP", s_cDim);
    txt(b, x + w - theme::kPadX, y + h - 6, BR_DATUM, FONT_HERO, s_cInk);
}

static uint16_t ectColor(float c) {
    if (c >= vehicle::kCoolantCritC) return theme::kSevCrit;
    if (c >= vehicle::kCoolantWarnC) return theme::kSevWarn;
    if (c < vehicle::kColdBlueOffC)  return theme::kCold;
    return s_cSeg;
}

// one temperature row: r = 0 ECT, 1 IAT, 2 CABIN, 3 VOLT (results in s_tr*)
static const char* s_trLab = "ECT";
static float    s_trV = 0, s_trLo = 0, s_trHi = 1;
static uint16_t s_trC = 0;
static void tempRow(int r) {
    s_trLab = "ECT"; s_trV = s_v[V_ECT]; s_trLo = 40; s_trHi = 120; s_trC = ectColor(s_trV);
    if (r == 1) { s_trLab = "IAT";   s_trV = s_v[V_IAT];  s_trLo = 0;  s_trHi = 80; s_trC = s_trV > vehicle::kIatWarnC ? theme::kSevAdv : s_cSeg; }
    if (r == 2) { s_trLab = "CABIN"; s_trV = s_v[V_CAB];  s_trLo = 10; s_trHi = 60; s_trC = s_cSeg; }
    if (r == 3) { s_trLab = "VOLT";  s_trV = s_v[V_VOLT]; s_trLo = 11; s_trHi = 15;
                  s_trC = (s_trV < vehicle::kVoltLowRunning && I.running) || s_trV > vehicle::kVoltHigh ? theme::kSevWarn : s_cSeg; }
}

static void wTemps(int x, int y, int w, int h) {
    char b[24];
    float ect = s_v[V_ECT];
    uint16_t dot = ect >= vehicle::kCoolantWarnC ? ectColor(ect) : (I.warmth < 1.0f ? theme::kCold : s_cDim);
    if (h < 56) {
        snprintf(b, sizeof(b), "%d" DEG, (int)ect);
        txt("ECT", x + theme::kPadX, y + h / 2, ML_DATUM, FONT_LABEL, s_cLab);
        txt(b, x + w - theme::kPadX, y + h / 2 + 1, MR_DATUM, FONT_VALUE, ect >= vehicle::kCoolantWarnC ? ectColor(ect) : s_cInk);
        return;
    }
    if (w < 100) {                                           // small: coolant only
        header(x, y, w, "ECT", dot);
        snprintf(b, sizeof(b), "%d" DEG, (int)ect);
        txt(b, x + theme::kPadX - 1, y + h - 16, BL_DATUM, FONT_TITLE, ect >= vehicle::kCoolantWarnC ? ectColor(ect) : s_cInk);
        segBar(x + theme::kPadX, y + h - 11, 8, 5, 3, 2, (ect - 40) / 80.0f, ectColor(ect));
        return;
    }
    if (h < 120) {                                           // wide strip: four columns
        spr.fillCircle(x + w - 9, Y(y + 10), 2, col(dot));
        int cw = (w - 2 * theme::kPadX) / 4;
        for (int r = 0; r < 4; r++) {
            tempRow(r);
            int cx = x + theme::kPadX + r * cw;
            if (r == 3) snprintf(b, sizeof(b), "%.1f", s_trV);
            else        snprintf(b, sizeof(b), "%d" DEG, (int)s_trV);
            txt(s_trLab, cx, y + theme::kPadY, TL_DATUM, FONT_LABEL, s_cLab);
            txt(b, cx - 1, y + 42, BL_DATUM, FONT_TITLE, (s_trC == s_cSeg || s_trC == theme::kCold) ? s_cInk : s_trC);
            segBar(cx, y + h - 13, 7, 5, 4, 2, (s_trV - s_trLo) / (s_trHi - s_trLo), s_trC);
        }
        return;
    }
    const char* st = ect >= vehicle::kCoolantWarnC ? "HOT" : (I.warmth < 1.0f ? "WARMING" : "OK");
    snprintf(b, sizeof(b), "TEMPS " DOT " %s", st);
    header(x, y, w, b, dot);
    int ry = y + 28;
    for (int r = 0; r < 4; r++) {
        tempRow(r);
        if (r == 3) snprintf(b, sizeof(b), "%.1f", s_trV);
        else        snprintf(b, sizeof(b), "%d" DEG, (int)s_trV);
        txt(s_trLab, x + theme::kPadX, ry, TL_DATUM, FONT_LABEL, s_cLab);
        txt(b, x + w - theme::kPadX, ry - 3, TR_DATUM, FONT_TITLE, (s_trC == s_cSeg || s_trC == theme::kCold) ? s_cInk : s_trC);
        segBar(x + theme::kPadX, ry + 17, 16, 9, 5, 2, (s_trV - s_trLo) / (s_trHi - s_trLo), s_trC);
        ry += 31;
    }
    if (I.warmth < 1.0f) {                                   // warm-up progress, dot matrix
        txt("WARM-UP", x + theme::kPadX, y + h - 10, ML_DATUM, FONT_LABEL, s_cLab);
        dotRow(x + 70, y + h - 10, 8, 2, 9, (int)(I.warmth * 8.0f), theme::kOrange);
    }
}

// ── NOTES: warnings + codes, most severe first; scrolls gently when it overflows
static void wNotes(int x, int y, int w, int h) {
    char b[24];
    bool hdr = h >= 56;
    int rowH = notesRowH(w, h);
    const uint8_t* f = w > 180 ? FONT_TEXT : FONT_LABEL;
    if (hdr) {
        snprintf(b, sizeof(b), "NOTES " DOT " %02d", s_noteN);
        header(x, y, w, b, sevColor(s_noteSev));
    }
    int top = y + (hdr ? 22 : 4);
    int bodyH = notesBody(h);
    if (s_noteN == 0) { txt("ALL CLEAR", x + theme::kPadX, top + rowH / 2, ML_DATUM, FONT_LABEL, s_cLab); return; }
    int over = s_noteN * rowH - bodyH;
    int off = scrollOffset(over);
    if (clipBox(x + 1, top, w - 2, bodyH)) {
        for (int r = 0; r < s_noteN; r++) {
            int ry = top + r * rowH - off;
            if (ry + rowH < top || ry > top + bodyH) continue;
            uint8_t m = s_notes[r];
            uint16_t c = sevColor(I.msgs[m].sev);
            if (I.msgs[m].acked) c = blend(s_cFill, c, 0.45f);     // acknowledged critical: still listed
            spr.fillRect(x + theme::kPadX, Y(ry + 3), 3, rowH - 6, col(c));
            txt(I.msgs[m].text, x + theme::kPadX + 8, ry + rowH / 2 + 1, ML_DATUM, f,
                I.msgs[m].sev >= SEV_WARN ? c : s_cInk);
        }
        restoreClip();
    }
    if (over > 0) {                                          // scroll position pip
        int track = bodyH - 4, pip = track * bodyH / (s_noteN * rowH);
        int py = top + 2 + (track - pip) * off / over;
        spr.fillRect(x + w - 4, Y(py), 2, pip, col(s_cDim));
    }
}

static void tile(int i, int x0, int y0, int tw, int th, const char* label, const char* val, uint16_t c) {
    int r = i / 4, cc = i % 4;
    float a = clamp01(s_alpha * 1.8f - (r + cc) * 0.12f);    // cascading diagonal reveal
    int cx = x0 + cc * tw, cy = y0 + r * th;
    uint16_t depth = blend(theme::kSurface, theme::kBg, r * 0.12f);   // rows darken downward
    float keep = s_alpha;
    spr.fillRoundRect(cx + 1, Y(cy + 1), tw - 2, th - 2, 4, blend(theme::kBg, depth, a));
    spr.drawRoundRect(cx + 1, Y(cy + 1), tw - 2, th - 2, 4, blend(theme::kBg, theme::kWire, a));
    uint16_t sf = s_cFill, sf2 = s_cFill2;
    s_cFill = depth; s_cFill2 = depth;
    s_alpha = a;
    txt(label, cx + 6, cy + 6, TL_DATUM, FONT_LABEL, theme::kLabel);
    txt(val, cx + tw - 7, cy + th - 6, BR_DATUM, FONT_VALUE, c);
    s_cFill = sf; s_cFill2 = sf2;
    s_alpha = keep;
}

static void wEngine(int x, int y, int w, int h) {
    char b[16];
    int tw = w / 4, th = h / 4;
    s_tileY = y; s_tileH = h;
    const uint16_t T = theme::kAmber;
    snprintf(b, sizeof(b), "%d", (int)D.rpm);           tile(0, x, y, tw, th, "RPM", b, T);
    snprintf(b, sizeof(b), "%d", (int)D.speedKmh);      tile(1, x, y, tw, th, "KM/H", b, T);
    snprintf(b, sizeof(b), "%d", (int)D.mapKpa);        tile(2, x, y, tw, th, "MAP KPA", b, T);
    snprintf(b, sizeof(b), "%d%%", (int)D.loadPct);     tile(3, x, y, tw, th, "LOAD", b, T);
    snprintf(b, sizeof(b), "%d%%", (int)D.throttlePct); tile(4, x, y, tw, th, "TPS", b, T);
    snprintf(b, sizeof(b), "%.1f" DEG, D.timingAdv);    tile(5, x, y, tw, th, "TIMING", b, D.timingAdv < vehicle::kKnockTimingDeg && D.loadPct > 60 ? theme::kSevWarn : T);
    snprintf(b, sizeof(b), "%+.1f", D.stftPct);         tile(6, x, y, tw, th, "STFT", b, T);
    snprintf(b, sizeof(b), "%+.1f", D.ltftPct);         tile(7, x, y, tw, th, "LTFT", b, fabsf(D.ltftPct) > 10 ? theme::kSevAdv : T);
    snprintf(b, sizeof(b), "%.2f", D.o2UpV);            tile(8, x, y, tw, th, "O2 UP", b, T);
    snprintf(b, sizeof(b), "%.2f", D.o2DownV);          tile(9, x, y, tw, th, "O2 DOWN", b, T);
    snprintf(b, sizeof(b), "%d" DEG, (int)D.coolantC);  tile(10, x, y, tw, th, "ECT", b, D.coolantC >= vehicle::kCoolantWarnC ? theme::kSevWarn : T);
    snprintf(b, sizeof(b), "%d" DEG, (int)D.iatC);      tile(11, x, y, tw, th, "IAT", b, T);
    snprintf(b, sizeof(b), "%.1f", D.batteryV);         tile(12, x, y, tw, th, "VOLTS", b, T);
    if (I.lambdaEst > 9) snprintf(b, sizeof(b), "CUT");
    else                 snprintf(b, sizeof(b), "%.2f", I.lambdaEst);
    tile(13, x, y, tw, th, "LAMBDA~", b, T);
    snprintf(b, sizeof(b), "%.1f", I.fuelLph);          tile(14, x, y, tw, th, "FUEL L/H", b, T);
    snprintf(b, sizeof(b), "%d", (int)I.engineHp);      tile(15, x, y, tw, th, "POWER BHP", b, T);
}

static void wRec(int x, int y, int w, int h) {
    char b[28];
    bool rec = D.recording;
    if (rec) { hatch(x + 1, y + 1, w - 2, h - 2, col(blend(s_cFill, s_cFill2, 0.25f))); restoreClip(); }
    snprintf(b, sizeof(b), "RECORDER " DOT " %04d", D.runNumber);
    header(x, y, w, b, rec ? blend(theme::kSevCrit, s_cFill, 0.5f + 0.5f * sinf(s_now * 0.006f)) : s_cDim);
    txt(rec ? "REC" : "READY", x + theme::kPadX - 1, y + 44, BL_DATUM, FONT_TITLE, s_cInk);
    uint32_t el = rec ? (s_now - s_recStartMs) / 1000 : 0;
    snprintf(b, sizeof(b), "%02lu:%02lu", (unsigned long)(el / 60), (unsigned long)(el % 60));
    txt(b, x + theme::kPadX - 1, y + 104, BL_DATUM, FONT_HERO, s_cInk);
    snprintf(b, sizeof(b), "%lu SAMPLES", (unsigned long)D.sampleCount);
    txt(b, x + theme::kPadX, y + 112, TL_DATUM, FONT_LABEL, s_cLab);
    if (I.zeroTo100s > 0) snprintf(b, sizeof(b), "0-100 " DOT " %.1fS", I.zeroTo100s);
    else                  snprintf(b, sizeof(b), "0-100 " DOT " --");
    txt(b, x + theme::kPadX, y + h - 50, TL_DATUM, FONT_LABEL, s_cInk);
    snprintf(b, sizeof(b), "DYNO PEAK " DOT " %d HP", (int)I.peakPowerHp);
    txt(b, x + theme::kPadX, y + h - 36, TL_DATUM, FONT_LABEL, s_cInk);
    txt(rec ? "B " DOT " STOP" : "B " DOT " START", x + theme::kPadX, y + h - 12, ML_DATUM, FONT_LABEL, s_cLab);
    sparkBars(W_GFORCE, x + w - theme::kPadX, y + h - 8, 0, 0.8f);
}

static void wRetune(int x, int y, int w, int h) {
    int cols = 16, rows = 8, gx = x + 10, gy = y + 56, gw = w - 20, gh = h - 82;
    float cw = gw / (float)cols, ch = gh / (float)rows;
    int scan = (s_now / 120) % cols;
    for (int r = 0; r <= rows; r++) spr.drawFastHLine(gx, Y(gy + (int)(r * ch)), gw, col(theme::kWire));
    for (int c = 0; c <= cols; c++) spr.drawFastVLine(gx + (int)(c * cw), Y(gy), gh, col(theme::kWire));
    spr.drawRect(gx + (int)(scan * cw), Y(gy), (int)cw + 1, gh + 1, col(theme::kRedDim));
    header(x, y, w, "RETUNE " DOT " OFFLINE", theme::kSevAdv);
    txt("RETUNE", x + theme::kPadX - 1, y + 46, BL_DATUM, FONT_TITLE, s_cInk);
    txt("LIVE ECU MAPS OVER OBD", x + w - theme::kPadX, y + 43, BR_DATUM, FONT_LABEL, s_cLab);
    txt("NOT YET " DOT " COMING WITH THE L SWAP", x + theme::kPadX, y + h - 12, ML_DATUM, FONT_LABEL, s_cLab);
}

// ── card frame + dispatch ────────────────────────────────────────────────────
static float s_tx, s_ty, s_tw, s_th;   // result of tweenRect()
static void tweenRect(int i, float tt) {
    float e = tt <= 0.0f ? 0.0f : easeOutBack(tt);
    s_tx = lerpf(s_bricks[i].fx, s_bricks[i].tx, e); s_ty = lerpf(s_bricks[i].fy, s_bricks[i].ty, e);
    s_tw = lerpf(s_bricks[i].fw, s_bricks[i].tw, e); s_th = lerpf(s_bricks[i].fh, s_bricks[i].th, e);
}

static void resolvePalette(int i) {
    float lt = s_bricks[i].lit, lg = s_bricks[i].light;
    uint8_t a = s_bricks[i].prevStyle, b = s_bricks[i].style;
    s_cFill   = blend(theme::kBg, blend(role(a, R_FILL),   role(b, R_FILL),   lt), lg);
    s_cFill2  = blend(theme::kBg, blend(role(a, R_FILL2),  role(b, R_FILL2),  lt), lg);
    s_cBorder = blend(theme::kWireHi, blend(role(a, R_BORDER), role(b, R_BORDER), lt), lg);   // wireframe hands over
    s_cInk    = blend(role(a, R_INK), role(b, R_INK), lt);
    s_cLab    = blend(role(a, R_LAB), role(b, R_LAB), lt);
    s_cDim    = blend(role(a, R_DIM), role(b, R_DIM), lt);
    s_cSeg    = blend(role(a, R_SEG), role(b, R_SEG), lt);
}

static int elapsed(int i) { return (int)(s_now - s_bricks[i].t0) - s_bricks[i].delay; }

static void drawBrick(int i) {
    int x = (int)s_bricks[i].x, y = (int)s_bricks[i].y, w = (int)s_bricks[i].w, h = (int)s_bricks[i].h;
    int el = elapsed(i);
    bool flying = s_bricks[i].moving && el >= 0;
    if (s_bricks[i].moving && el < 0 && !s_bricks[i].retained) return;   // waiting to fly in
    if (w < 8 || h < 8) return;
    if (y + h + 12 < s_bandY || y - 12 >= s_bandY + theme::kBandH) return;
    if (flying) {
        // bare wireframe with a lagging echo — "under the hood"
        tweenRect(i, (el - theme::kEchoLagMs) / (float)theme::kMoveMs);
        spr.drawRoundRect((int)s_tx, Y(s_ty), (int)s_tw, (int)s_th, theme::kRadius, theme::kWire);
        spr.drawRoundRect(x, Y(y), w, h, theme::kRadius, theme::kWireHi);
        spr.drawFastHLine(x + theme::kPadX, Y(y + theme::kPadY + 4), 26, theme::kWireHi);    // ghost label
        spr.fillCircle(x + w - 9, Y(y + 10), 2, theme::kWireHi);                            // ghost dot
        return;
    }
    resolvePalette(i);
    s_tileY = y; s_tileH = h;
    tileBody(x, y, w, h, s_cFill, s_cFill2);
    spr.drawRoundRect(x, Y(y), w, h, theme::kRadius, s_cBorder);
    if (s_bricks[i].content <= 0.0f) return;
    s_alpha = s_bricks[i].content;
    uint8_t wd = s_bricks[i].widget;
    if (!I.live && (wd == W_FUEL || wd == W_POWER || wd == W_TEMPS || wd == W_GEAR || wd == W_ENGINE))
        s_alpha *= 0.3f;                               // ECU data stale: dim, never pretend
    if (!D.imuOk && (wd == W_GFORCE || wd == W_INCLINE)) s_alpha *= 0.3f;   // IMU missing
    s_bx = x; s_by = y; s_bw = w; s_bh = h;
    restoreClip();
    switch (s_bricks[i].widget) {
        case W_GEAR:    wGear(x, y, w, h);    break;
        case W_FUEL:    wFuel(x, y, w, h);    break;
        case W_GFORCE:  wGForce(x, y, w, h);  break;
        case W_INCLINE: wIncline(x, y, w, h); break;
        case W_TEMPS:   wTemps(x, y, w, h);   break;
        case W_POWER:   wPower(x, y, w, h);   break;
        case W_NOTES:   wNotes(x, y, w, h);   break;
        case W_ENGINE:  wEngine(x, y, w, h);  break;
        case W_REC:     wRec(x, y, w, h);     break;
        case W_RETUNE:  wRetune(x, y, w, h);  break;
        default: break;
    }
    spr.resetViewport();
    s_alpha = 1.0f;
}

// outgoing cards: fill sours to maroon, outline + label split into red/amber, then gone
static void drawExit(int i) {
    float e = clamp01((s_now - s_exitMs) / (float)theme::kExitMs);
    int x = (int)s_old[i].x, y = (int)s_old[i].y, w = (int)s_old[i].w, h = (int)s_old[i].h;
    if (y + h < s_bandY || y >= s_bandY + theme::kBandH) return;
    int sh = 1 + (int)(e * 3);
    uint16_t fill = blend(blend(theme::kSurface, theme::kGhost, e), theme::kBg, e * e);
    s_cFill = fill; s_cFill2 = fill; s_tileY = y; s_tileH = h;
    tileBody(x, y, w, h, fill, fill);
    spr.drawRoundRect(x - sh, Y(y), w, h, theme::kRadius, blend(theme::kBg, theme::kSplitR, 1.0f - e));
    spr.drawRoundRect(x + sh, Y(y), w, h, theme::kRadius, blend(theme::kBg, theme::kSplitA, 1.0f - e));
    s_alpha = 1.0f - e;
    txt(widgetLabel(s_old[i].widget), x + theme::kPadX - sh, y + theme::kPadY, TL_DATUM, FONT_LABEL, theme::kSplitR);
    txt(widgetLabel(s_old[i].widget), x + theme::kPadX + sh, y + theme::kPadY, TL_DATUM, FONT_LABEL, theme::kSplitA);
    s_alpha = 1.0f;
}

static uint32_t brickKey(int i) {
    uint32_t k = mix(0, s_bricks[i].widget);
    k = mix(k, (int)s_bricks[i].w); k = mix(k, (int)s_bricks[i].h);
    k = mix(k, q(s_bricks[i].lit, 0.02f)); k = mix(k, s_bricks[i].style); k = mix(k, I.live); k = mix(k, D.imuOk);
    int bw = (int)s_bricks[i].w, bh = (int)s_bricks[i].h;
    switch (s_bricks[i].widget) {
        case W_GEAR:    k = mix(k, s_gearShown); k = mix(k, q(I.gearFit, 0.2f));
                        if (s_now - s_gearSwapMs < (uint32_t)theme::kGearSwapMs + 40) k = mix(k, s_now / 16); break;
        case W_GFORCE:  k = mix(k, q(s_v[V_LAT], 0.02f)); k = mix(k, q(s_v[V_LONG], 0.02f)); k = mix(k, s_gSeq); break;
        case W_INCLINE: k = mix(k, q(s_v[V_GRADE], 0.15f)); k = mix(k, q(D.baroKpa, 0.1f)); break;
        case W_POWER:   k = mix(k, (int)lroundf(s_v[V_HP])); break;
        case W_NOTES:   k = mix(k, s_noteHash); k = mix(k, s_noteN);
                        k = mix(k, scrollOffset(s_noteN * notesRowH(bw, bh) - notesBody(bh))); break;
        case W_TEMPS:   k = mix(k, q(s_v[V_ECT], 1)); k = mix(k, q(s_v[V_IAT], 1)); k = mix(k, q(s_v[V_CAB], 1));
                        k = mix(k, q(s_v[V_VOLT], 0.1f)); k = mix(k, q(I.warmth, 0.125f)); break;
        case W_FUEL:    k = mix(k, q(s_v[V_KMPL], 0.1f)); k = mix(k, q(s_v[V_TRIP], 0.1f)); k = mix(k, q(s_v[V_LPH], 0.1f));
                        k = mix(k, I.lambda); k = mix(k, q(s_v[V_STFT], 2.5f)); k = mix(k, q(s_v[V_LTFT], 2.5f)); k = mix(k, s_sparkSeq); break;
        case W_ENGINE:  k = mix(k, s_now / 100); break;
        case W_REC:     k = mix(k, D.recording); k = mix(k, D.sampleCount / 10); k = mix(k, s_now / (D.recording ? 100 : 1000)); k = mix(k, s_sparkSeq); break;
        case W_RETUNE:  k = mix(k, s_now / 120); break;
        default: break;
    }
    return k;
}

// ── info dock: severity tick · message · preset pager ────────────────────────
static bool notesCardShown() {
    for (int i = 0; i < s_brickCount; i++) if (s_bricks[i].widget == W_NOTES) return true;
    return false;
}
static void drawInfoBar() {
    int y0 = theme::kScreenH - theme::kInfoBarH;
    if (y0 + theme::kInfoBarH < s_bandY || y0 >= s_bandY + theme::kBandH) return;
    spr.fillRect(0, Y(y0), theme::kScreenW, theme::kInfoBarH, theme::kBg);
    s_cFill = theme::kBg; s_cFill2 = theme::kBg; s_tileY = y0; s_tileH = theme::kInfoBarH;
    s_alpha = 1.0f;
    int cy = y0 + theme::kInfoBarH / 2;
    // pager: one pill per preset, the active one long (the reel's page indicator)
    int px = theme::kScreenW - theme::kMargin - 4;
    for (int p = PRESET_COUNT - 1; p >= 0; p--) {
        int pw = (p == s_preset) ? 12 : 4;
        px -= pw;
        spr.fillRoundRect(px, Y(cy - 1), pw, 3, 1, p == s_preset ? theme::kAmber : theme::kWireHi);
        px -= 4;
    }
    if (s_preset == PRESET_DYNAMIC) {                        // smart-enlarge indicator
        spr.fillCircle(px - 4, Y(cy), 2, s_smart ? theme::kAmber : theme::kWireHi);
        px -= 10;
    }
    bool toastOn = s_toast[0] && (s_now - s_toastMs) < (uint32_t)theme::kPresetToastMs;
    int tx = theme::kMargin + 2;
    bool onCard = notesCardShown() && I.topMsg < MSG_COUNT && I.topPrio >= 4;
    if (toastOn) {
        s_alpha = easeOutCubic((s_now - s_toastMs) / (float)theme::kInfoSlideMs);
        txt(s_toast, tx + (int)((1.0f - s_alpha) * 14), cy, ML_DATUM, FONT_LABEL, theme::kAmber);
    } else if (onCard) {                                     // the NOTES card has it: stay quiet
        txt("B " DOT " ACKNOWLEDGE TOP NOTE", tx, cy, ML_DATUM, FONT_LABEL, theme::kLabel);
    } else if (I.topMsg < MSG_COUNT) {
        float e = easeOutCubic((s_now - s_infoMs) / (float)theme::kInfoSlideMs);
        uint16_t c = sevColor(I.msgs[I.topMsg].sev);
        spr.fillRect(tx, Y(cy - 5), 3, 11, blend(theme::kBg, c, e));
        s_alpha = e;
        txt(I.msgs[I.topMsg].text, tx + 9 + (int)((1.0f - e) * 14), cy + 1, ML_DATUM, FONT_TEXT,
            I.msgs[I.topMsg].sev >= SEV_ADV ? c : theme::kAmber);
        if (I.activeCount > 1) {
            char b[6];
            snprintf(b, sizeof(b), "+%d", I.activeCount - 1);
            txt(b, px - 4, cy, MR_DATUM, FONT_LABEL, theme::kLabel);
        }
    } else {
        txt("ALL NOMINAL", tx, cy, ML_DATUM, FONT_LABEL, theme::kLabel);
    }
    s_alpha = 1.0f;
}

static uint32_t infoKey() {
    uint32_t k = mix(I.topMsg, I.activeCount);
    if (I.topMsg < MSG_COUNT) for (int i = 0; i < 30 && I.msgs[I.topMsg].text[i]; i++) k = mix(k, I.msgs[I.topMsg].text[i]);
    if (s_now - s_infoMs < (uint32_t)theme::kInfoSlideMs + 40) k = mix(k, s_now / 16);
    bool toastOn = s_toast[0] && (s_now - s_toastMs) < (uint32_t)theme::kPresetToastMs;
    k = mix(k, toastOn); if (toastOn) k = mix(k, s_now / 16);
    k = mix(k, s_smart); k = mix(k, s_preset); k = mix(k, notesCardShown());
    return k;
}

// ── splash: the coral card (deliberately long; everything else is snappy) ────
//   IGNITION · ON                    01/01
//   WELCOME TO
//   HONDA                         ·  ▫
//   A I R L I N E S                ▁▃▅
static void drawSplash() {
    int t = (int)(s_now - s_splashMs);
    spr.fillSprite(theme::kBg);
    const int cw = 288, ch = 150;
    int cx = (theme::kScreenW - cw) / 2;
    if (t < 160) {                                                    // bare wireframe, then its echo
        spr.drawRoundRect(cx, Y(95 + t / 4), cw, ch, 10, theme::kWire);
        spr.drawRoundRect(cx, Y(95), cw, ch, 10, theme::kWireHi);
        return;
    }
    float rise = easeOutBack((t - 160) / 650.0f);
    int cy = 45 + (int)((1.0f - rise) * 50);
    float out = clamp01((t - (theme::kSplashMs - 500)) / 500.0f);   // glitch-out at the end
    uint16_t fill = blend(theme::kCoral, theme::kGhost, out);
    uint16_t fill2 = blend(theme::kCoralDeep, theme::kGhost, out);
    uint16_t bodyTop = blend(theme::kBg, fill, 1.0f - out * out);
    uint16_t bodyBot = blend(theme::kBg, fill2, 1.0f - out * out);
    if (out > 0.0f) {                                                 // red/amber split while it dies
        int sh = 1 + (int)(out * 4);
        spr.drawRoundRect(cx - sh, Y(cy), cw, ch, 10, blend(theme::kBg, theme::kSplitR, 1.0f - out));
        spr.drawRoundRect(cx + sh, Y(cy), cw, ch, 10, blend(theme::kBg, theme::kSplitA, 1.0f - out));
    }
    tileBody(cx, cy, cw, ch, bodyTop, bodyBot);
    s_cFill = bodyTop; s_cFill2 = bodyBot; s_tileY = cy; s_tileH = ch;
    if (out < 0.9f) hatch(cx + cw / 2, cy + 8, cw / 2 - 8, ch - 16, blend(bodyBot, theme::kCoralDeep, 0.35f));
    s_alpha = (1.0f - out) * clamp01((t - 500) / 300.0f);
    txt("IGNITION " DOT " ON", cx + 14, cy + 12, TL_DATUM, FONT_LABEL, theme::kCoralLabel);
    txt("01/01", cx + cw - 14, cy + 12, TR_DATUM, FONT_LABEL, theme::kCoralLabel);
    s_alpha = 1.0f - out;
    // heavy two-line title, letters arrive one by one through a wireframe cell
    char c1[2] = {0, 0};
    for (int line = 0; line < 2; line++) {
        const char* s = line == 0 ? "WELCOME TO" : "HONDA";
        int x = cx + 14, y = cy + (line == 0 ? 58 : 84);
        for (int i = 0; s[i]; i++) {
            c1[0] = s[i];
            int w = advance(c1, FONT_TITLE);
            int ti = t - 650 - (line * 10 + i) * 70;
            if (ti > 0 && s[i] != ' ') {
                if (ti < 120) spr.drawRect(x, Y(y - 18), w - 1, 20, blend(bodyTop, theme::kInk, 0.5f * (1.0f - out)));
                else {
                    float keep = s_alpha;
                    s_alpha = keep * clamp01((ti - 120) / 180.0f);
                    txt(c1, x, y, BL_DATUM, FONT_TITLE, theme::kInk);
                    s_alpha = keep;
                }
            }
            x += w;
        }
    }
    // the joke, small and wide like the reel's "TAP TO OPEN"
    const char* air = "AIRLINES";
    int ax = cx + 14;
    for (int i = 0; air[i]; i++) {
        c1[0] = air[i];
        float keep = s_alpha;
        s_alpha = keep * clamp01((t - 2050 - i * 110) / 300.0f);
        txt(c1, ax, cy + ch - 16, ML_DATUM, FONT_LABEL, theme::kCoralLabel);
        s_alpha = keep;
        ax += advance(c1, FONT_LABEL) + 6;
    }
    // micro bars + twinkling pixel glyphs (the reel's card decorations)
    for (int k = 0; k < 4; k++) {
        int bh = 3 + ((k * 5 + t / 110) % 9);
        spr.fillRect(cx + cw - 30 + k * 4, Y(cy + ch - 12 - bh), 2, bh, blend(bodyBot, theme::kInk, 0.8f * (1.0f - out)));
    }
    const int gx[5] = {190, 214, 226, 202, 238};
    const int gy[5] = {58, 46, 70, 82, 60};
    for (int k = 0; k < 5; k++) {
        if (((t / 170) + k * 3) % 5 == 0) continue;
        spr.fillRect(cx + gx[k], Y(cy + gy[k]), 2, 3 + (k % 2) * 3, blend(bodyTop, theme::kInk, 0.45f * (1.0f - out)));
    }
    s_alpha = 1.0f;
}

// ── public API ───────────────────────────────────────────────────────────────
static void backlight(uint8_t duty) {
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcWrite(PIN_TFT_BACKLIGHT, duty);
#else
    ledcWrite(BL_LEDC_CHANNEL, duty);
#endif
}

void begin() {
    tft.init();
    tft.setRotation(TFT_ROTATION);
    tft.fillScreen(theme::kBg);
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcAttach(PIN_TFT_BACKLIGHT, BL_LEDC_FREQ_HZ, BL_LEDC_RES_BITS);
#else
    ledcSetup(BL_LEDC_CHANNEL, BL_LEDC_FREQ_HZ, BL_LEDC_RES_BITS);
    ledcAttachPin(PIN_TFT_BACKLIGHT, BL_LEDC_CHANNEL);
#endif
    backlight(BL_DEFAULT_LEVEL);
    spr.setColorDepth(16);
    spr.createSprite(theme::kScreenW, theme::kBandH);
    spr.setCallback(pixelUnder);
    for (int i = 0; i < V_COUNT; i++) s_v[i] = 0.0f;
    for (int k = 0; k < kGSeg; k++) s_gPeak[k] = 0.0f;
    for (int w = 0; w < W_COUNT; w++) for (int k = 0; k < kSpark; k++) s_spark[w][k] = 0.0f;
    s_on = true;
    s_preset = PRESET_DYNAMIC;
    s_brickCount = 0;
    rebuild(false);
}

void startSplash(uint32_t now) { s_splash = true; s_splashMs = now; }
bool inSplash(uint32_t now) { return s_splash && (now - s_splashMs) < (uint32_t)theme::kSplashMs; }
void skipSplash(uint32_t now) { if (s_splash) s_splashMs = now - theme::kSplashMs; }   // any button

void nextPreset(uint32_t now) {
    s_now = now;
    if (s_splash) return;
    s_preset = (s_preset + 1) % PRESET_COUNT;
    rebuild(true);
    toast(presetName(s_preset), now);
}
uint8_t preset() { return s_preset; }

void toggleSmart(uint32_t now) {
    s_smart = !s_smart;
    s_now = now;
    if (s_preset == PRESET_DYNAMIC && !s_splash) rebuild(true);   // user action: instant
    toast(s_smart ? "SMART ENLARGE " DOT " ON" : "SMART ENLARGE " DOT " OFF", now);
}
bool smart() { return s_smart; }

void setScreenOn(bool on) {
    s_on = on;
    backlight(on ? BL_DEFAULT_LEVEL : 0);
    if (!on) tft.fillScreen(TFT_BLACK);
    s_forceFull = true;
}
bool screenOn() { return s_on; }

void toast(const char* t, uint32_t now) {
    snprintf(s_toast, sizeof(s_toast), "%s", t);
    s_toastMs = now;
}

static void prePass() {
    s_v[V_LAT]   = smoothTo(s_v[V_LAT],   D.latG,     0.08f);
    s_v[V_LONG]  = smoothTo(s_v[V_LONG],  D.longG - I.gradePct / 100.0f, 0.08f);
    s_v[V_GRADE] = smoothTo(s_v[V_GRADE], I.gradePct, 0.30f);
    s_v[V_ECT]   = smoothTo(s_v[V_ECT],   D.coolantC, 0.50f);
    s_v[V_IAT]   = smoothTo(s_v[V_IAT],   D.iatC,     0.50f);
    s_v[V_CAB]   = smoothTo(s_v[V_CAB],   D.cabinC,   1.00f);
    s_v[V_VOLT]  = smoothTo(s_v[V_VOLT],  D.batteryV, 0.30f);
    s_v[V_KMPL]  = smoothTo(s_v[V_KMPL],  I.kmplInst, 0.40f);
    s_v[V_TRIP]  = smoothTo(s_v[V_TRIP],  I.kmplTrip, 0.50f);
    s_v[V_LPH]   = smoothTo(s_v[V_LPH],   I.fuelLph,  0.40f);
    s_v[V_STFT]  = smoothTo(s_v[V_STFT],  D.stftPct,  0.20f);
    s_v[V_LTFT]  = smoothTo(s_v[V_LTFT],  D.ltftPct,  0.50f);
    s_v[V_HP]    = smoothTo(s_v[V_HP],    I.engineHp, 0.12f);

    if (I.gear != s_gearShown) { s_gearPrev = s_gearShown; s_gearShown = I.gear; s_gearSwapMs = s_now; }

    // grip envelope: support function of the g vector per direction, slow fade
    float lat = s_v[V_LAT], lon = s_v[V_LONG];
    float mag = sqrtf(lat * lat + lon * lon), ang = atan2f(lat, lon);
    for (int k = 0; k < kGSeg; k++) {
        float d = cosf(k * 6.2831853f / kGSeg - ang);
        float v = d > 0.0f ? mag * d : 0.0f;
        s_gPeak[k] -= s_dt * 0.02f;
        if (s_gPeak[k] < v) s_gPeak[k] = v;
        if (s_gPeak[k] < 0.0f) s_gPeak[k] = 0.0f;
    }
    if (s_now - s_gMs >= 250) { s_gMs = s_now; s_gSeq++; }

    if (s_now - s_sparkMs >= (uint32_t)theme::kSparkSampleMs) {
        s_sparkMs = s_now;
        s_spark[W_FUEL][s_sparkHead]    = s_v[V_KMPL] >= 99.0f ? 25.0f : s_v[V_KMPL];
        s_spark[W_INCLINE][s_sparkHead] = s_v[V_GRADE];
        s_spark[W_GFORCE][s_sparkHead]  = mag;
        s_spark[W_TEMPS][s_sparkHead]   = s_v[V_ECT];
        s_sparkHead = (s_sparkHead + 1) % kSpark;
        s_sparkSeq++;
    }

    if (I.topMsg != s_infoShown) { s_infoShown = I.topMsg; s_infoMs = s_now; }
    if (D.recording && !s_wasRec) s_recStartMs = s_now;
    s_wasRec = D.recording;

    collectNotes();
    // priority 9 overrides the preset: it must be seen
    if (s_preset != PRESET_DYNAMIC && I.topMsg < MSG_COUNT && I.topPrio >= 9) {
        s_preset = PRESET_DYNAMIC;
        rebuild(true);
        toast("ALERT", s_now);
    }
    // layout arbiter: urgent → now; otherwise the wish must settle and the last layout must have stood
    if (s_preset == PRESET_DYNAMIC) {
        uint8_t h = wantHero();
        bool n = wantNotes();
        if (h != s_heroW || n != s_notesOn) {
            bool urgent = (h == W_NOTES && s_heroW != W_NOTES) || (n && !s_notesOn && s_notePrio >= 6);
            int key = h * 2 + (n ? 1 : 0);
            if (key != s_pendKey) { s_pendKey = key; s_pendMs = s_now; }
            if (urgent || ((s_now - s_pendMs) >= (uint32_t)theme::kLayoutSettleMs &&
                           (s_now - s_layoutMs) >= (uint32_t)theme::kLayoutDwellMs)) rebuild(true);
        } else {
            s_pendKey = -1;
        }
    }

    // style crossfades (e.g. READY → REC) for cards that are settled
    for (int i = 0; i < s_brickCount; i++) {
        if (s_bricks[i].moving) continue;
        uint8_t want = wantStyle(i);
        if (want != s_bricks[i].style) {
            s_bricks[i].prevStyle = s_bricks[i].lit >= 1.0f ? s_bricks[i].style : s_bricks[i].prevStyle;
            s_bricks[i].style = want;
            s_bricks[i].lit = 0.0f;
        }
        if (s_bricks[i].lit < 1.0f) s_bricks[i].lit = clamp01(s_bricks[i].lit + s_dt * 1000.0f / theme::kLitBlendMs);
    }
}

void render(const TelemetryData& d, const InsightState& ins, uint32_t now) {
    D = d; I = ins;
    s_dt = (now - s_lastNow) / 1000.0f;
    if (s_dt > 0.2f) s_dt = 0.2f;
    s_lastNow = now; s_now = now;
    if (I.topMsg < MSG_COUNT && I.topPrio >= 8 &&
        (I.topMsg != s_wokeMsg || I.msgs[I.topMsg].sinceMs != s_wokeSince)) {
        s_wokeMsg = I.topMsg; s_wokeSince = I.msgs[I.topMsg].sinceMs;
        if (!s_on) setScreenOn(true);                  // a new act-now note wakes a dark screen (once)
    }
    if (!s_on) return;

    if (s_splash) {
        if (inSplash(now)) {
            for (s_bandY = 0; s_bandY < theme::kScreenH; s_bandY += theme::kBandH) {
                drawSplash();
                spr.pushSprite(0, s_bandY);
            }
            return;
        }
        s_splash = false;
        s_preset = PRESET_DYNAMIC;
        collectNotes();
        s_brickCount = 0;                         // fresh fly-in after the splash
        rebuild(false);
    }

    prePass();

    bool exiting = s_oldCount > 0 && (now - s_exitMs) < (uint32_t)theme::kExitMs;
    if (!exiting) s_oldCount = 0;

    bool anyMoving = exiting;
    for (int i = 0; i < s_brickCount; i++) {
        int el = elapsed(i);
        if (s_bricks[i].moving) {
            anyMoving = true;
            if (el < 0) {
                if (s_bricks[i].retained) {      // kept card blanks out in place
                    float f = 1.0f - clamp01((now - s_transMs) / (float)theme::kExitMs);
                    s_bricks[i].light = fminf(s_bricks[i].light, f);
                    s_bricks[i].content = fminf(s_bricks[i].content, f);
                }
                continue;
            }
            if (s_bricks[i].retained) {          // now a wireframe: take the new style
                s_bricks[i].retained = 0;
                s_bricks[i].style = wantStyle(i);
                s_bricks[i].prevStyle = s_bricks[i].style;
                s_bricks[i].lit = 1.0f;
                s_bricks[i].light = 0.0f;
                s_bricks[i].content = 0.0f;
            }
            float t = el / (float)theme::kMoveMs;
            if (t >= 1.0f) {
                s_bricks[i].moving = false;
                s_bricks[i].x = s_bricks[i].tx; s_bricks[i].y = s_bricks[i].ty;
                s_bricks[i].w = s_bricks[i].tw; s_bricks[i].h = s_bricks[i].th;
            } else {
                tweenRect(i, t);
                s_bricks[i].x = s_tx; s_bricks[i].y = s_ty; s_bricks[i].w = s_tw; s_bricks[i].h = s_th;
            }
        } else if (s_bricks[i].light < 1.0f) {
            s_bricks[i].light = clamp01(s_bricks[i].light + s_dt * 1000.0f / theme::kLightMs);
        } else if (s_bricks[i].content < 1.0f) {
            s_bricks[i].content = clamp01(s_bricks[i].content + s_dt * 1000.0f / theme::kContentFadeMs);
        }
    }

    bool full = s_forceFull || anyMoving;
    for (int i = 0; i < s_brickCount; i++) {
        uint32_t k = brickKey(i);
        s_dirty[i] = full || s_bricks[i].light < 1.0f || s_bricks[i].content < 1.0f || s_bricks[i].lit < 1.0f || k != s_bricks[i].key;
        s_bricks[i].key = k;
    }
    uint32_t ik = infoKey();
    bool infoDirty = full || ik != s_infoKey;
    s_infoKey = ik;

    for (s_bandY = 0; s_bandY < theme::kScreenH; s_bandY += theme::kBandH) {
        int x0 = theme::kScreenW, x1 = 0;
        if (full) { x0 = 0; x1 = theme::kScreenW; }
        for (int i = 0; i < s_brickCount && !full; i++) {
            if (!s_dirty[i]) continue;
            if (s_bricks[i].y < s_bandY + theme::kBandH && s_bricks[i].y + s_bricks[i].h > s_bandY) {
                if ((int)s_bricks[i].x < x0) x0 = (int)s_bricks[i].x;
                if ((int)(s_bricks[i].x + s_bricks[i].w) > x1) x1 = (int)(s_bricks[i].x + s_bricks[i].w);
            }
        }
        if (infoDirty && s_bandY + theme::kBandH > theme::kScreenH - theme::kInfoBarH) { x0 = 0; x1 = theme::kScreenW; }
        if (x1 <= x0) continue;
        if (x0 < 0) x0 = 0;
        if (x1 > theme::kScreenW) x1 = theme::kScreenW;
        spr.fillSprite(theme::kBg);
        if (exiting) for (int i = 0; i < s_oldCount; i++) drawExit(i);
        for (int i = 0; i < s_brickCount; i++) drawBrick(i);
        drawInfoBar();
        if (x0 == 0 && x1 == theme::kScreenW) spr.pushSprite(0, s_bandY);
        else spr.pushSprite(x0, s_bandY, x0, 0, x1 - x0, theme::kBandH);
    }
    s_forceFull = anyMoving;
}

}  // namespace ui
