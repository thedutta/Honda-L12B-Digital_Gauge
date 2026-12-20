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
// altimeter: barometric altitude (ISA, vehicle::kSeaLevelKpa reference) and climb rate
static float s_alt = 0.0f, s_altRate = 0.0f;                  // m, m/s
static bool  s_altInit = false;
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
// ── importance ranking (smart mode) ──
// Every DYNAMIC card has a live, smoothed importance score. Slide 1 = the top card as
// hero + the next ones in the column (sized by score) + GEAR; the rest go to MORE.
// "wish" = what the ranking wants now; "applied" = what's on screen. The layout
// arbiter moves wish → applied only after it settles (no thrash).
static const int kPoolN = 5;
static const uint8_t kPool[kPoolN] = { W_FUEL, W_INCLINE, W_GFORCE, W_POWER, W_ALT };
static float    s_score[W_COUNT];
static uint8_t  s_wHero = W_FUEL, s_wCol[2], s_wMore[kPoolN];
static int      s_wColN = 0, s_wMoreN = 0;
static uint8_t  s_colW[2], s_moreW[kPoolN];
static int      s_colN = 0, s_moreN = 0;
static float    s_colWt[3];           // column weights, frozen at rebuild
static uint32_t s_appliedKey = 0, s_pendKeyU = 0;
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
static uint32_t s_pendMs = 0;
static uint8_t  s_wokeMsg = MSG_COUNT;
static uint32_t s_wokeSince = 0;

// info dock
static uint8_t  s_infoShown = MSG_COUNT;
static uint32_t s_infoMs = 0;
static char     s_toast[28] = {0};
// menu
static bool     s_menu = false;
static int      s_menuSel = 0, s_menuPrevSel = 0;
static uint32_t s_menuMs = 0, s_menuSelMs = 0, s_menuKey = 0;
static SysStatus S;
static uint8_t  s_brightStep = 3;
static const uint8_t kBrightDuty[5] = { 24, 60, 120, 190, 255 };
static uint32_t s_toastMs = 0;
static uint32_t s_infoKey = 0;

// recording clock
static RunView  R;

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
    return cur + (target - cur) * (1.0f - expf(-s_dt / tau));   // exponential: same feel at any frame rate
}
static uint32_t mix(uint32_t h, int32_t v) { return (uint32_t)(h * 31u + (uint32_t)v); }   // explicit wrap (sim has no uint32 overflow)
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
static float scoreTarget(uint8_t w) {
    // No data → no priority. Without the ECU only the IMU cards have anything to show,
    // so they take the hero and the column; ECONOMY / BHP drop to MORE.
    bool ecu = I.live, imu = D.imuOk;
    if (!ecu || !imu) {
        switch (w) {
            case W_GFORCE:  return imu ? 1.0f : 0.0f;
            case W_INCLINE: return 0.0f;                     // no speed → no grade (see Insights)
            case W_ALT:     return D.baroOk ? 0.5f : 0.0f;  // barometer needs no ECU
            case W_FUEL:    return ecu ? 0.45f * (1.0f - I.push) + 0.50f * I.econ : 0.0f;
            case W_POWER:   return ecu ? 0.15f + 0.45f * I.push : 0.0f;
            case W_TEMPS:   return ecu ? 0.30f + 0.70f * I.thermal : 0.0f;
            default:        return 0.0f;
        }
    }
    switch (w) {
        case W_GFORCE:  return 0.25f + 0.75f * fmaxf(I.twisty, I.push);        // corners, launches, braking
        case W_INCLINE: return I.gradeOk ? 0.20f + 0.80f * I.hill : 0.0f;
        case W_ALT:     return D.baroOk ? 0.10f + 0.30f * clamp01((fabsf(s_altRate) - 0.5f) / 1.5f) : 0.0f;   // mostly MORE; up when climbing fast
        case W_FUEL:    return 0.45f * (1.0f - I.push) + 0.50f * I.econ;       // cruising yes, pushing no
        case W_POWER:   return 0.15f + 0.45f * I.push;
        case W_TEMPS:   return 0.30f + 0.70f * I.thermal;
        default:        return 0.0f;
    }
}
static void updateScores() {
    float k = 1.0f - expf(-s_dt / 1.0f);                     // ~1 s smoothing
    for (int w = 0; w < W_COUNT; w++) s_score[w] += (scoreTarget(w) - s_score[w]) * k;
}
static bool inColApplied(uint8_t w) { for (int i = 0; i < s_colN; i++) if (s_colW[i] == w) return true; return false; }
static bool wantNotes();
// the ranking → s_wHero / s_wCol / s_wMore. Cards on screen get a bonus (hysteresis).
static void computeWish() {
    float best = -1.0f;
    s_wHero = W_FUEL;
    for (int i = 0; i <= kPoolN; i++) {
        uint8_t c = i < kPoolN ? kPool[i] : W_TEMPS;
        if (c == W_TEMPS && I.thermal < 0.6f) continue;      // TEMPS is the strip unless heat builds
        float sc = s_score[c] + (c == s_heroW ? 0.12f : 0.0f);
        if (sc > best) { best = sc; s_wHero = c; }
    }
    uint8_t order[kPoolN];
    float key[kPoolN];
    int n = 0;
    for (int i = 0; i < kPoolN; i++) {
        if (kPool[i] == s_wHero) continue;
        order[n] = kPool[i];
        key[n] = s_score[kPool[i]] + (inColApplied(kPool[i]) ? 0.08f : 0.0f);
        n++;
    }
    for (int a = 0; a < n; a++) for (int b = a + 1; b < n; b++)
        if (key[b] > key[a]) { float tk = key[a]; key[a] = key[b]; key[b] = tk; uint8_t to = order[a]; order[a] = order[b]; order[b] = to; }
    // room: with a NOTES strip on top the column only fits one card above GEAR
    int colMax = wantNotes() ? 1 : 2;
    s_wColN = 0; s_wMoreN = 0;
    for (int i = 0; i < n; i++) {
        bool noData = s_score[order[i]] < 0.05f && scoreTarget(order[i]) == 0.0f;   // dead card: MORE, not the column
        if (s_wColN < colMax && !noData) { s_wCol[s_wColN] = order[i]; s_wColN++; }
        else { s_wMore[s_wMoreN] = order[i]; s_wMoreN++; }
    }
    // two cards already in the column keep their order unless the lower one clearly leads
    if (s_wColN == 2 && s_colN == 2 && s_wCol[0] == s_colW[1] && s_wCol[1] == s_colW[0] &&
        s_score[s_wCol[0]] - s_score[s_wCol[1]] < 0.15f) {
        uint8_t t = s_wCol[0]; s_wCol[0] = s_wCol[1]; s_wCol[1] = t;
    }
}
static bool ranked() { return s_smart; }
static uint8_t wantHero();
static uint32_t wishKey() {                                   // call after computeWish()
    uint8_t h = wantHero();
    uint32_t k = mix(mix(mix(1, s_preset), h), wantNotes());
    if (s_preset == PRESET_DYNAMIC && h != W_COUNT && h != W_NOTES)
        for (int i = 0; i < s_wColN; i++) k = mix(k, s_wCol[i] + 1);
    if (s_preset == PRESET_MORE)
        for (int i = 0; i < s_wMoreN; i++) k = mix(k, s_wMore[i] + 1);
    return k;
}

static uint8_t wantHero() {
    if (s_preset != PRESET_DYNAMIC) return W_COUNT;
    if (s_notePrio >= 8 || s_noteMajor >= 3) return W_NOTES;     // act-now, or a lot to note: always
    if (!ranked()) return W_COUNT;
    return s_wHero;                                              // the top-ranked card
}
static bool wantNotes() { return s_preset == PRESET_DYNAMIC && s_noteN > 0; }

static void wantList() {
    s_wantN = 0;
    if (s_preset == PRESET_DYNAMIC) {
        if (s_heroW == W_NOTES) {                            // alert: notes, temps, fuel, power, gear only
            s_want[0] = W_NOTES; s_want[1] = W_TEMPS; s_want[2] = W_FUEL; s_want[3] = W_POWER; s_wantN = 4;
        } else if (s_heroW != W_COUNT) {                     // ranked: notes, temps, hero, column
            if (s_notesOn) { s_want[s_wantN] = W_NOTES; s_wantN++; }
            s_want[s_wantN] = W_TEMPS; s_wantN++;
            if (s_heroW != W_TEMPS) { s_want[s_wantN] = s_heroW; s_wantN++; }
            for (int i = 0; i < s_colN; i++) { s_want[s_wantN] = s_colW[i]; s_wantN++; }
        } else {
            s_want[0] = W_FUEL; s_want[1] = W_INCLINE; s_want[2] = W_GFORCE; s_want[3] = W_POWER; s_want[4] = W_TEMPS;
            s_wantN = 5;
            if (s_notesOn) { s_want[s_wantN] = W_NOTES; s_wantN++; }
        }
        s_want[s_wantN] = W_GEAR; s_wantN++;                 // last: gear always lands bottom-right
    } else if (s_preset == PRESET_MORE) {                    // slide 2: what ranked out, then GEAR
        for (int i = 0; i < s_moreN; i++) { s_want[s_wantN] = s_moreW[i]; s_wantN++; }
        s_want[s_wantN] = W_GEAR; s_wantN++;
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
            //  [NOTES ──────────────] (44, if any)
            //  [TEMPS strip ────────] (58, unless TEMPS is the hero)
            //  HERO 200 × rest | column: ranked cards, heights by score, GEAR last
            float y0 = T + (s_notesOn ? 44 + G : 0);
            float yh = y0 + (s_heroW != W_TEMPS ? 58 + G : 0);
            float hh = T + H - yh;
            if (w == W_NOTES)       setTarget(i, L, T, W, 44);
            else if (w == s_heroW)  setTarget(i, L, yh, 200, hh);
            else if (w == W_TEMPS)  setTarget(i, L, y0, W, 58);
            else {
                int m = s_colN + 1;                           // column members incl. GEAR
                float sum = 0.0f;
                for (int c = 0; c < m; c++) sum += s_colWt[c];
                float avail = hh - (m - 1) * G, cy = yh;
                for (int c = 0; c < k; c++) cy += avail * s_colWt[c] / sum + G;
                float ch = avail * s_colWt[k < m ? k : m - 1] / sum;
                setTarget(i, L + 205, cy, W - 205, ch);
                k++;
            }
        } else if (s_preset == PRESET_MORE) {
            // slide 2: the first ranked-out card big on the left, the rest + GEAR in a column
            if (i == 0 && s_brickCount > 1) setTarget(i, L, T, 200, H);
            else {
                int m = s_brickCount - 1;
                float sh = (H - (m - 1) * G) / m;
                setTarget(i, L + 205, T + (i - 1) * (sh + G), W - 205, sh);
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
    if (w == W_REC) return R.active ? STYLE_CORAL : STYLE_HERO;
    if (s_preset == PRESET_DYNAMIC) {
        if (s_heroW != W_COUNT) return w == s_heroW ? STYLE_HERO : STYLE_DARK;
        return w == W_FUEL ? STYLE_HERO : STYLE_DARK;    // the lit card of the bento
    }
    if (s_preset == PRESET_MORE) return (i == 0 && w != W_GEAR) ? STYLE_HERO : STYLE_DARK;
    return STYLE_DARK;
}

// Rebuild the card set. Cards that stay blank out, re-size to their new rect as
// wireframes and rematerialise; cards that leave glitch out; new cards fly in.
static uint32_t wishKey();
static void rebuild(bool transition) {
    computeWish();
    uint32_t key = wishKey();
    s_heroW = wantHero();
    s_notesOn = wantNotes();
    s_colN = 0; s_moreN = 0;
    if (s_preset == PRESET_DYNAMIC && s_heroW != W_COUNT && s_heroW != W_NOTES) {
        for (int i = 0; i < s_wColN; i++) { s_colW[i] = s_wCol[i]; s_colWt[i] = 0.6f + s_score[s_wCol[i]]; s_colN++; }
        s_colWt[s_colN] = I.live ? 0.85f : 0.45f;        // GEAR (shrinks when there is no ECU to give a gear)
    }
    if (ranked()) {
        if (s_heroW == W_NOTES) { s_moreW[0] = W_INCLINE; s_moreW[1] = W_GFORCE; s_moreW[2] = W_ALT; s_moreN = 3; }   // what the alert layout drops
        else for (int i = 0; i < s_wMoreN; i++) { s_moreW[i] = s_wMore[i]; s_moreN++; }
    }
    s_appliedKey = key;
    wantList();
    s_oldCount = 0;
    for (int j = 0; j < s_brickCount; j++) {
        bool kept = false;
        for (int i = 0; i < s_wantN; i++) if (s_want[i] == s_bricks[j].widget) kept = true;
        bool unseen = s_bricks[j].moving && !s_bricks[j].retained &&
                      (int)(s_now - s_bricks[j].t0) - s_bricks[j].delay < 0;
        if (!kept && transition && !unseen) {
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
    s_pendKeyU = 0;
    s_forceFull = true;
}

static const char* presetName(uint8_t p) {
    switch (p) {
        case PRESET_DYNAMIC: return "DYNAMIC";
        case PRESET_MORE:    return "DYNAMIC " DOT " MORE";
        case PRESET_ENGINE:  return "ENGINE";
        case PRESET_RECORD:  return "RECORD";
        default:             return "RETUNE";
    }
}
static const char* widgetLabel(uint8_t w) {
    switch (w) {
        case W_GEAR: return "GEAR";       case W_FUEL: return "ECONOMY";  case W_GFORCE: return "G-FORCE";
        case W_ALT:     return "ALTITUDE";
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
// the vector + dot (drawn again on top of any text, so digits never hide it)
// G dial: a friction ellipse scaled to your own limits. Each direction is drawn as a
// fraction of that direction's limit (corner / accel / brake, from vehicle_profile), so
// the red limit ellipse sits just past all four card edges at any card size and the
// crosshair shows how much of the available grip is in use. The numbers stay real g.
static bool  s_gLatOnly = false;                            // no ECU speed: lateral axis only
static float s_gRx = 1.0f, s_gRy = 1.0f;                     // limit ellipse semi-axes, px
static int   s_gX0 = 0, s_gY0 = 0, s_gX1 = 0, s_gY1 = 0;      // card rect
static float gLimLon(float lon) { return lon >= 0.0f ? vehicle::kGLimAccel : vehicle::kGLimBrake; }
// g -> fraction of the limit in that direction (1.0 = on the red ellipse)
static float gUse(float lat, float lon) {
    float u = lat / vehicle::kGLimLat, v = lon / gLimLon(lon);
    return sqrtf(u * u + v * v);
}
static float s_gMx = 0.0f, s_gMy = 0.0f;                    // gMap() result
static void gMap(float lat, float lon, int cx, int cy) {
    s_gMx = cx + lat / vehicle::kGLimLat * s_gRx;
    s_gMy = cy - lon / gLimLon(lon) * s_gRy;
}
static void gDot(int cx, int cy, bool big) {
    float lat = s_v[V_LAT], lon = s_v[V_LONG];
    float mag = sqrtf(lat * lat + lon * lon);
    float u = gUse(lat, lon);
    if (u > 1.3f) { lat *= 1.3f / u; lon *= 1.3f / u; }
    gMap(lat, lon, cx, cy);
    float px = s_gMx, py = s_gMy;
    int a = big ? 7 : 5;                                     // crosshair arm
    px = fminf(fmaxf(px, (float)(s_gX0 + a + 1)), (float)(s_gX1 - a - 1));   // never off the card
    py = fminf(fmaxf(py, (float)(s_gY0 + a + 1)), (float)(s_gY1 - a - 1));
    if (mag > vehicle::kGNoiseG) spr.drawWideLine(cx, Y(cy), px, Y(py), big ? 2.0f : 1.5f, col(theme::kRedDim), fillAt(cy));
    float t = big ? 2.0f : 1.5f;
    uint16_t c = col(theme::kRedHot);
    spr.drawWideLine(px - a, Y(py), px + a, Y(py), t, c, fillAt(cy));
    spr.drawWideLine(px, Y(py - a), px, Y(py + a), t, c, fillAt(cy));
}
static void gEllipse(int cx, int cy, float rx, float ry, uint16_t c) {
    spr.drawEllipse(cx, Y(cy), (int)rx, (int)ry, c);
}
// ts = scale of the tick ellipse (pulled in so the ticks sit inside the card's corners)
static void gDial(int cx, int cy, float ts, bool big) {
    float lat = s_v[V_LAT], lon = s_v[V_LONG];
    float ang = atan2f(lat, lon);                            // 0 = accel (up), + clockwise
    uint16_t grid = col(theme::kWire);
    int ex = (int)(s_gRx * 1.3f), ey = (int)(s_gRy * 1.3f);
    spr.drawFastHLine(cx - ex, Y(cy), 2 * ex + 1, grid);
    spr.drawFastVLine(cx, Y(cy - ey), 2 * ey + 1, grid);
    gEllipse(cx, cy, s_gRx * 0.5f, s_gRy * 0.5f, grid);       // half your limit
    uint16_t red = col(theme::kRedDeep);                      // your limit, 2 px
    gEllipse(cx, cy, s_gRx, s_gRy, red);
    gEllipse(cx, cy, s_gRx - 1, s_gRy - 1, red);
    // grip envelope: the peaks this drive, per direction
    float step = 6.2831853f / kGSeg;
    for (int k = 0; k < kGSeg; k++) {
        int k2 = (k + 1) % kGSeg;
        float p1 = s_gPeak[k], p2 = s_gPeak[k2];
        gMap(p1 * sinf(k * step), p1 * cosf(k * step), cx, cy);
        float x1 = s_gMx, y1 = s_gMy;
        gMap(p2 * sinf(k2 * step), p2 * cosf(k2 * step), cx, cy);
        float x2 = s_gMx, y2 = s_gMy;
        spr.drawLine((int)x1, Y(y1), (int)x2, Y(y2), col(theme::kRedDim));
    }
    // ticks on an inner ellipse: bold, light up toward the push
    float force = clamp01(gUse(lat, lon));
    int t0 = big ? 3 : 2, t1 = big ? 8 : 5;
    for (int k = 0; k < kGSeg; k++) {
        float a = k * step;
        float d = cosf(a - ang);
        float glow = d > 0.0f ? force * d * d * d * d : 0.0f;
        uint16_t c = blend(theme::kDotOff, theme::kRedHot, glow);
        float ex0 = sinf(a) * s_gRx * ts, ey0 = cosf(a) * s_gRy * ts;
        float n = sqrtf(ex0 * ex0 + ey0 * ey0);
        float ux = n > 0 ? ex0 / n : 0, uy = n > 0 ? ey0 / n : 0;
        spr.drawWideLine(cx + ex0 + ux * t0, Y(cy - ey0 - uy * t0), cx + ex0 + ux * t1, Y(cy - ey0 - uy * t1),
                         big ? 2.5f : 2.0f, col(c), fillAt(cy));
    }
    gDot(cx, cy, big);
}
static const char* gWord() {
    float lat = s_v[V_LAT], lon = s_v[V_LONG];
    if (sqrtf(lat * lat + lon * lon) < 0.08f) return "STEADY";
    if (fabsf(lon) >= fabsf(lat)) return lon > 0 ? "ACCEL" : "BRAKE";
    return lat > 0 ? "RIGHT" : "LEFT";
}
static float gateStep(float e0, float e1, float x) { float t = clamp01((x - e0) / (e1 - e0)); return t * t * (3.0f - 2.0f * t); }
static void wGForce(int x, int y, int w, int h) {
    char b[24];
    float lat = s_v[V_LAT], lon = s_v[V_LONG];
    float mag = s_gLatOnly ? fabsf(lat) : sqrtf(lat * lat + lon * lon);
    bool over = gUse(lat, lon) > 1.0f;
    uint16_t dot = over ? theme::kSevCrit : s_cDim;
    bool hero = w > 150 && h > 120;
    bool compact = h < 56;
    // red limit ellipse just past all four edges; ticks on a smaller ellipse whose
    // diagonals clear the rounded corners
    int tk = hero ? 8 : 5;
    s_gRx = 0.5f * w + 4.0f;
    s_gRy = 0.5f * h + 4.0f;
    float ts = 1.41421f * fminf((0.5f * w - tk - 5) / s_gRx, (0.5f * h - tk - 5) / s_gRy);
    s_gX0 = x; s_gY0 = y; s_gX1 = x + w; s_gY1 = y + h;
    gDial(x + w / 2, y + h / 2, ts, hero);
    if (compact) {                                           // smallest slot: one small label, bottom-right corner
        snprintf(b, sizeof(b), w >= 100 ? (s_gLatOnly ? "LAT %.2f" : "G %.2f") : "%.2f", mag);
        txt(b, x + w - theme::kPadX, y + h - 4, BR_DATUM, FONT_LABEL, s_cInk);
        gDot(x + w / 2, y + h / 2, false);
        return;
    }
    if (s_gLatOnly)    snprintf(b, sizeof(b), hero ? "G-FORCE " DOT " LATERAL ONLY" : (w >= 90 ? "G " DOT " LAT ONLY" : "LAT"));
    else if (hero)     snprintf(b, sizeof(b), "G-FORCE " DOT " %s", gWord());
    else if (w >= 90)  snprintf(b, sizeof(b), "G " DOT " %s", gWord());
    else               snprintf(b, sizeof(b), "G");
    header(x, y, w, b, dot);
    // the reading, big and orange (red past your limit), bottom-left:
    // large card 38 px, medium 21 px; the crosshair is drawn over it last
    snprintf(b, sizeof(b), "%.2f", mag);
    const uint8_t* f = hero ? FONT_HERO : (w >= 80 ? FONT_TITLE : FONT_VALUE);
    txt(b, x + theme::kPadX - 1, y + h - (hero ? 10 : 6), BL_DATUM, f, over ? theme::kSevCrit : theme::kOrange);
    if (hero) {
        float pk = 0.0f;
        for (int k = 0; k < kGSeg; k++) if (s_gPeak[k] > pk) pk = s_gPeak[k];
        snprintf(b, sizeof(b), "PEAK %.2f", pk);
        txt(b, x + w - theme::kPadX, y + h - 12, BR_DATUM, FONT_LABEL, s_cLab);
    }
    gDot(x + w / 2, y + h / 2, hero);                         // over the header/labels: never hidden
}

// ── ALTITUDE: barometric, m under 1 km, km above ─────────────────────────────
static void altText(char* b, size_t n, float m) {
    if (fabsf(m) < 999.5f) snprintf(b, n, "%d M", (int)lroundf(m));
    else                   snprintf(b, n, "%.2f KM", m / 1000.0f);
}
static void wAlt(int x, int y, int w, int h) {
    char b[24];
    bool compact = h < 56;
    bool hero = w > 150 && h > 120;
    if (!D.baroOk) {                                         // no barometer: no number
        if (compact) { txt("ALT", x + theme::kPadX, y + (h - 9) / 2, ML_DATUM, FONT_LABEL, s_cLab);
                       txt("--", x + w - theme::kPadX, y + (h - 9) / 2 + 1, MR_DATUM, FONT_VALUE, s_cDim); return; }
        header(x, y, w, "ALTITUDE", s_cDim);
        txt("--", x + theme::kPadX - 1, y + h - 7, BL_DATUM, FONT_VALUE, s_cDim);
        return;
    }
    altText(b, sizeof(b), s_alt);
    const char* trend = s_altRate > 0.4f ? "CLIMBING" : (s_altRate < -0.4f ? "DESCENDING" : "LEVEL");
    if (compact) {
        txt("ALT", x + theme::kPadX, y + (h - 9) / 2, ML_DATUM, FONT_LABEL, s_cLab);
        txt(b, x + w - theme::kPadX, y + (h - 9) / 2 + 1, MR_DATUM, FONT_VALUE, s_cInk);
        return;
    }
    char hd[32];
    if (w >= 120) snprintf(hd, sizeof(hd), "ALTITUDE " DOT " %s", trend);
    else          snprintf(hd, sizeof(hd), "ALT " DOT " %s", s_altRate > 0.4f ? "UP" : (s_altRate < -0.4f ? "DOWN" : "LEVEL"));
    header(x, y, w, hd, s_cDim);
    txt(b, x + theme::kPadX - 1, y + h - (hero ? 10 : 6), BL_DATUM, hero ? FONT_HERO : (w >= 80 ? FONT_TITLE : FONT_VALUE), s_cInk);
    if (hero) {
        snprintf(hd, sizeof(hd), "%+.0f M/MIN", s_altRate * 60.0f);
        txt(hd, x + w - theme::kPadX, y + h - 26, BR_DATUM, FONT_LABEL, s_cLab);
        snprintf(hd, sizeof(hd), "REF %.0f HPA", vehicle::kSeaLevelKpa * 10.0f);
        txt(hd, x + w - theme::kPadX, y + h - 12, BR_DATUM, FONT_LABEL, s_cLab);
    } else if (h >= 70 && w >= 100) {
        float lo = 1e9f, hi = -1e9f;
        for (int k = 0; k < kSpark; k++) { lo = fminf(lo, s_spark[W_ALT][k]); hi = fmaxf(hi, s_spark[W_ALT][k]); }
        if (hi - lo < 5.0f) { float c = 0.5f * (hi + lo); lo = c - 2.5f; hi = c + 2.5f; }
        sparkBars(W_ALT, x + w - theme::kPadX, y + h - 8, lo, hi);
    }
}

// ── GRADE: the card is a level. Ground below the tilt line, red dusk above ───
static void wIncline(int x, int y, int w, int h) {
    char b[24];
    if (!I.gradeOk) {                                        // no ECU speed: a hill can't be told from acceleration
        bool cmp = h < 56;
        if (cmp) {
            txt(w < 100 ? "GRADE" : "GRADE " DOT " NO SPEED", x + theme::kPadX, y + (h - 9) / 2, ML_DATUM, FONT_LABEL, s_cLab);
            if (w >= 100) return;
            txt("--", x + w - theme::kPadX, y + (h - 9) / 2 + 1, MR_DATUM, FONT_VALUE, s_cDim);
            return;
        }
        header(x, y, w, w < 100 ? "GRADE" : "GRADE " DOT " NO SPEED", s_cDim);
        txt("--", x + theme::kPadX - 1, y + h - 7, BL_DATUM, FONT_VALUE, s_cDim);
        return;
    }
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
static char     s_cabLab[24];                                 // "CABIN · 55%" when the sensor has humidity
static float    s_trV = 0, s_trLo = 0, s_trHi = 1;
static uint16_t s_trC = 0;
static void tempRow(int r) {
    s_trLab = "ECT"; s_trV = s_v[V_ECT]; s_trLo = 40; s_trHi = 120; s_trC = ectColor(s_trV);
    if (r == 1) { s_trLab = "IAT";   s_trV = s_v[V_IAT];  s_trLo = 0;  s_trHi = 80; s_trC = s_trV > vehicle::kIatWarnC ? theme::kSevAdv : s_cSeg; }
    if (r == 2) { s_trLab = "CABIN"; s_trV = s_v[V_CAB];  s_trLo = 10; s_trHi = 60; s_trC = s_cSeg;
                  // relative humidity, tiny, next to the label: only a BME280 measures it
                  // (a BMP280 has none: then nothing is shown, never a made-up number)
                  if (D.hasHumidity && isfinite(D.humidityPct)) {
                      snprintf(s_cabLab, sizeof(s_cabLab), "CABIN " DOT " %d%%", (int)lroundf(D.humidityPct));
                      s_trLab = s_cabLab;
                  } }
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

// RECORD: status + clock, then the run's stats (live while recording, the last run when idle)
static void recCell(int x, int y, const char* label, const char* val) {
    txt(label, x, y, TL_DATUM, FONT_LABEL, s_cLab);
    txt(val, x - 1, y + 27, BL_DATUM, FONT_VALUE, s_cInk);
}
static void wRec(int x, int y, int w, int h) {
    char b[28];
    bool rec = R.active, have = R.run > 0;
    if (rec) { hatch(x + w / 2, y + 1, w / 2 - 1, 40, col(blend(s_cFill, s_cFill2, 0.25f))); restoreClip(); }
    if (!R.fsOk)     snprintf(b, sizeof(b), "RECORDER " DOT " NO STORAGE");
    else if (rec)    snprintf(b, sizeof(b), "RUN " DOT " %04d", R.run);
    else if (have)   snprintf(b, sizeof(b), "LAST RUN " DOT " %04d", R.run);
    else             snprintf(b, sizeof(b), "RECORDER");
    header(x, y, w, b, rec ? theme::kSevCrit : s_cDim);
    uint32_t el = (uint32_t)R.durationS;
    snprintf(b, sizeof(b), "%02lu:%02lu", (unsigned long)(el / 60), (unsigned long)(el % 60));
    txt(rec ? "REC" : "READY", x + theme::kPadX - 1, y + 48, BL_DATUM, FONT_TITLE, s_cInk);
    txt(b, x + w - theme::kPadX, y + 48, BR_DATUM, FONT_TITLE, s_cInk);

    int cw = (w - 2 * theme::kPadX) / 2, x0 = x + theme::kPadX, y0 = y + 58, rh = 34;
    for (int k = 0; k < 8; k++) {
        const char* lab = "";
        if (!have) snprintf(b, sizeof(b), "--");
        switch (k) {
            case 0: lab = "TOP KM/H";   if (have) snprintf(b, sizeof(b), "%d", (int)lroundf(R.peakKmh)); break;
            case 1: lab = "AVG KM/H";   if (have) snprintf(b, sizeof(b), "%d", (int)lroundf(R.avgKmh)); break;
            case 2: lab = "DIST KM";    if (have) snprintf(b, sizeof(b), "%.1f", R.distanceKm); break;
            case 3: lab = "PEAK BHP";   if (have) snprintf(b, sizeof(b), "%d", (int)lroundf(R.peakHp)); break;
            case 4: lab = "CORNER G";   if (have) snprintf(b, sizeof(b), "%.2f", R.peakLatG); break;
            case 5: lab = "0-100 S";    if (have) { if (R.best0100 > 0) snprintf(b, sizeof(b), "%.1f", R.best0100); else snprintf(b, sizeof(b), "--"); } break;
            case 6: lab = "ACCEL G";    if (have) snprintf(b, sizeof(b), "%.2f", R.peakAccelG); break;
            default: lab = "BRAKE G";   if (have) snprintf(b, sizeof(b), "%.2f", R.peakBrakeG); break;
        }
        recCell(x0 + (k % 2) * cw, y0 + (k / 2) * rh, lab, b);
    }
    txt(rec ? "B " DOT " STOP" : "B " DOT " START", x + theme::kPadX, y + h - 11, ML_DATUM, FONT_LABEL, s_cLab);
    if (R.fsOk) { snprintf(b, sizeof(b), "%luK FREE", (unsigned long)R.freeKB); txt(b, x + w - theme::kPadX, y + h - 11, MR_DATUM, FONT_LABEL, s_cDim); }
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
        case W_ALT:     wAlt(x, y, w, h);     break;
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
        case W_GFORCE:  k = mix(k, s_gLatOnly); k = mix(k, q(s_v[V_LAT], 0.02f)); k = mix(k, q(s_v[V_LONG], 0.02f)); k = mix(k, s_gSeq); break;
        case W_ALT:     k = mix(k, D.baroOk); k = mix(k, (int32_t)lroundf(s_alt)); k = mix(k, (int32_t)(s_altRate * 4.0f)); k = mix(k, s_sparkSeq); break;
        case W_INCLINE: k = mix(k, I.gradeOk); k = mix(k, q(s_v[V_GRADE], 0.15f)); k = mix(k, q(D.baroKpa, 0.1f)); break;
        case W_POWER:   k = mix(k, (int)lroundf(s_v[V_HP])); break;
        case W_NOTES:   k = mix(k, s_noteHash); k = mix(k, s_noteN);
                        for (int r = 0; r < s_noteN; r++) {          // live text (e.g. rising coolant), ack dimming
                            int m = s_notes[r];
                            k = mix(k, I.msgs[m].acked); k = mix(k, I.msgs[m].sev);
                            for (int c = 0; c < 30 && I.msgs[m].text[c]; c++) k = mix(k, I.msgs[m].text[c]);
                        }
                        k = mix(k, scrollOffset(s_noteN * notesRowH(bw, bh) - notesBody(bh))); break;
        case W_TEMPS:   k = mix(k, q(s_v[V_ECT], 1)); k = mix(k, q(s_v[V_IAT], 1)); k = mix(k, q(s_v[V_CAB], 1)); k = mix(k, D.hasHumidity ? (int32_t)lroundf(D.humidityPct) : -1);
                        k = mix(k, q(s_v[V_VOLT], 0.1f)); k = mix(k, q(I.warmth, 0.125f)); break;
        case W_FUEL:    k = mix(k, q(s_v[V_KMPL], 0.1f)); k = mix(k, q(s_v[V_TRIP], 0.1f)); k = mix(k, q(s_v[V_LPH], 0.1f));
                        k = mix(k, I.lambda); k = mix(k, q(s_v[V_STFT], 2.5f)); k = mix(k, q(s_v[V_LTFT], 2.5f)); k = mix(k, s_sparkSeq); break;
        case W_ENGINE:  k = mix(k, q(D.rpm, 25)); k = mix(k, (int)D.speedKmh); k = mix(k, (int)D.mapKpa); k = mix(k, (int)D.loadPct);
                        k = mix(k, (int)D.throttlePct); k = mix(k, q(D.timingAdv, 0.5f)); k = mix(k, q(D.stftPct, 0.1f));
                        k = mix(k, q(D.ltftPct, 0.1f)); k = mix(k, q(D.o2UpV, 0.01f)); k = mix(k, q(D.o2DownV, 0.01f));
                        k = mix(k, (int)D.coolantC); k = mix(k, (int)D.iatC); k = mix(k, q(D.batteryV, 0.1f));
                        k = mix(k, q(I.fuelLph, 0.1f)); k = mix(k, (int)I.engineHp); k = mix(k, I.lambda);
                        if (s_now - s_bricks[i].t0 < 600) k = mix(k, s_now / 16); break;   // tile cascade
        case W_REC:     k = mix(k, R.active); k = mix(k, R.run); k = mix(k, (int)R.durationS); k = mix(k, R.fsOk); k = mix(k, R.freeKB / 8);
                        k = mix(k, q(R.peakKmh, 1)); k = mix(k, q(R.avgKmh, 1)); k = mix(k, q(R.distanceKm, 0.1f));
                        k = mix(k, q(R.peakLatG, 0.01f)); k = mix(k, q(R.peakAccelG, 0.01f)); k = mix(k, q(R.peakBrakeG, 0.01f));
                        k = mix(k, q(R.best0100, 0.1f)); k = mix(k, q(R.peakHp, 1)); break;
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
    if (s_menu && !toastOn) {
        txt("A " DOT " NEXT    B " DOT " SELECT    A+B " DOT " CLOSE", tx, cy, ML_DATUM, FONT_LABEL, theme::kLabel);
    } else if (toastOn) {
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
    k = mix(k, toastOn); if (toastOn) { for (int i = 0; s_toast[i]; i++) k = mix(k, s_toast[i]);
        if (s_now - s_toastMs < (uint32_t)theme::kInfoSlideMs + 40) k = mix(k, s_now / 16); }
    k = mix(k, s_smart); k = mix(k, s_preset); k = mix(k, notesCardShown()); k = mix(k, s_menu);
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
    const int m = 12;                                                 // equal margin on all four edges
    const int cw = theme::kScreenW - 2 * m, ch = theme::kScreenH - 2 * m;
    int cx = m;
    if (t < 160) {                                                    // bare wireframe, then its echo
        spr.drawRoundRect(cx, Y(m + 50 + t / 4), cw, ch, 10, theme::kWire);
        spr.drawRoundRect(cx, Y(m + 50), cw, ch, 10, theme::kWireHi);
        return;
    }
    float rise = easeOutBack((t - 160) / 650.0f);
    int cy = m + (int)((1.0f - rise) * 50);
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
    txt("IGNITION " DOT " ON", cx + 16, cy + 14, TL_DATUM, FONT_LABEL, theme::kCoralLabel);
    txt("V" FW_VERSION, cx + cw - 16, cy + 14, TR_DATUM, FONT_LABEL, theme::kCoralLabel);
    s_alpha = 1.0f - out;
    // heavy two-line title, letters arrive one by one through a wireframe cell
    char c1[2] = {0, 0};
    for (int line = 0; line < 2; line++) {
        const char* s = line == 0 ? "WELCOME TO" : "HONDA";
        int x = cx + 16, y = cy + ch / 2 + (line == 0 ? 2 : 32);   // title sits just below centre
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
    int ax = cx + 16;
    for (int i = 0; air[i]; i++) {
        c1[0] = air[i];
        float keep = s_alpha;
        s_alpha = keep * clamp01((t - 2050 - i * 110) / 300.0f);
        txt(c1, ax, cy + ch - 20, ML_DATUM, FONT_LABEL, theme::kCoralLabel);
        s_alpha = keep;
        ax += advance(c1, FONT_LABEL) + 6;
    }
    // micro bars + twinkling pixel glyphs (the reel's card decorations)
    for (int k = 0; k < 4; k++) {
        int bh = 3 + ((k * 5 + t / 110) % 9);
        spr.fillRect(cx + cw - 32 + k * 4, Y(cy + ch - 14 - bh), 2, bh, blend(bodyBot, theme::kInk, 0.8f * (1.0f - out)));
    }
    const int gx[5] = {196, 220, 232, 208, 244};
    const int gy[5] = {66, 54, 78, 90, 68};
    for (int k = 0; k < 5; k++) {
        if (((t / 170) + k * 3) % 5 == 0) continue;
        spr.fillRect(cx + gx[k], Y(cy + gy[k]), 2, 3 + (k % 2) * 3, blend(bodyTop, theme::kInk, 0.45f * (1.0f - out)));
    }
    s_alpha = 1.0f;
}

// Backlight at power-on: off through panel init (an uninitialised ILI9341 shows
// white), then a 250 ms fade-in that starts once the first splash frame is drawn.
static bool     s_blLive = false;
static uint32_t s_blFadeMs = 0;
static void backlight(uint8_t duty);
static void backlightBoot(uint32_t now) {
    if (s_blLive) return;
    if (!s_blFadeMs) s_blFadeMs = now | 1;
    float f = clamp01((now - s_blFadeMs) / 250.0f);
    backlight((uint8_t)(kBrightDuty[s_brightStep] * f * f + 0.5f));
    if (f >= 1.0f) s_blLive = true;
}

// ── public API ───────────────────────────────────────────────────────────────
static void backlight(uint8_t duty) {
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcWrite(PIN_TFT_BACKLIGHT, duty);
#else
    ledcWrite(BL_LEDC_CHANNEL, duty);
#endif
}


static void endSplash();

// ── A+B menu: the reel's list style — numbered rows, the selected one coral ──
static const int kMenuRows = 6;
static const char* menuTitle(int r) {
    switch (r) {
        case 0: return "BRIGHTNESS";  case 1: return "LEVEL IMU";  case 2: return "RESET TRIP";
        case 3: return "RECORDINGS";  case 4: return "SYSTEM";     default: return "EXIT";
    }
}
static char s_menuBuf[32];
static const char* menuSub(int r) {     // fills a static buffer (no out-params: the sim can't pass char* by reference)
    switch (r) {
        case 0: snprintf(s_menuBuf, sizeof(s_menuBuf), "%d / 5", s_brightStep + 1); break;
        case 1: snprintf(s_menuBuf, sizeof(s_menuBuf), "%s", S.imuId ? (S.fwdLearned ? "PARK FLAT " DOT " B" : "PARK FLAT " DOT " FWD LEARNING") : "IMU MISSING"); break;
        case 2: if (I.kmplTrip > 0.0f) snprintf(s_menuBuf, sizeof(s_menuBuf), "AVG %.1f KM/L", I.kmplTrip); else snprintf(s_menuBuf, sizeof(s_menuBuf), "AVG --"); break;
        case 3: if (S.fsOk) snprintf(s_menuBuf, sizeof(s_menuBuf), "%d RUN%s " DOT " %luK FREE", S.runs, S.runs == 1 ? "" : "S", (unsigned long)S.freeKB);
                else snprintf(s_menuBuf, sizeof(s_menuBuf), "STORAGE ERROR"); break;
        case 4: if (S.canBitrate) snprintf(s_menuBuf, sizeof(s_menuBuf), "V" FW_VERSION " " DOT " ECU %luK %03X", (unsigned long)(S.canBitrate / 1000), S.canReqId);
                else snprintf(s_menuBuf, sizeof(s_menuBuf), "V" FW_VERSION " " DOT " ECU SEARCHING"); break;
        default: snprintf(s_menuBuf, sizeof(s_menuBuf), "A+B"); break;
    }
    return s_menuBuf;
}
static uint32_t menuKeyNow() {
    uint32_t k = mix(s_menuSel, s_brightStep);
    for (int r = 0; r < kMenuRows; r++) { const char* b = menuSub(r); for (int i = 0; b[i]; i++) k = mix(k, b[i]); }
    return k;
}
static bool menuAnimating() {
    return (s_now - s_menuMs) < (uint32_t)(theme::kMoveMs + kMenuRows * theme::kStaggerMs + 50) ||   // +50: the
           (s_now - s_menuSelMs) < (uint32_t)theme::kLitBlendMs + 50;                              // final frame lands
}
static void drawMenu() {
    spr.fillSprite(theme::kBg);
    char num[4];
    for (int r = 0; r < kMenuRows; r++) {
        const int h = 31;
        int y = theme::kMargin + r * (h + 4);
        if (y > s_bandY + theme::kBandH || y + h < s_bandY) continue;
        float e = easeOutCubic(((int)(s_now - s_menuMs) - r * theme::kStaggerMs) / (float)theme::kMoveMs);
        if (e <= 0.0f) continue;
        int x = theme::kMargin + (int)((1.0f - e) * 24), w = theme::kScreenW - 2 * theme::kMargin;
        float sel = clamp01((s_now - s_menuSelMs) / (float)theme::kLitBlendMs);
        float on = r == s_menuSel ? sel : (r == s_menuPrevSel ? 1.0f - sel : 0.0f);
        uint16_t base = blend(theme::kSurface, theme::kBg, r * 0.07f);          // rows darken downward
        uint16_t top = blend(theme::kBg, blend(base, theme::kCoral, on), e);
        uint16_t bot = blend(theme::kBg, blend(base, theme::kCoralDeep, on), e);
        tileBody(x, y, w, h, top, bot);
        s_cFill = top; s_cFill2 = bot; s_tileY = y; s_tileH = h; s_alpha = e;
        if (on > 0.5f) {
            s_bx = x; s_by = y; s_bw = w; s_bh = h;
            hatch(x + w / 2, y + 4, w / 2 - 6, h - 8, blend(bot, theme::kCoralDeep, 0.35f));
            spr.setViewport(0, 0, theme::kScreenW, theme::kBandH, false);
        }
        uint16_t ink = blend(theme::kAmber, theme::kInk, on), lab = blend(theme::kLabel, theme::kInk, on);
        snprintf(num, sizeof(num), "%02d", r + 1);
        txt(num, x + 10, y + h / 2, ML_DATUM, FONT_LABEL, blend(theme::kLabel, theme::kInk, on));
        txt(menuTitle(r), x + 34, y + h / 2 + 1, ML_DATUM, FONT_TEXT, ink);
        txt(menuSub(r), x + w - 10, y + h / 2, MR_DATUM, FONT_LABEL, lab);
    }
    s_alpha = 1.0f;
    drawInfoBar();
}

void menuToggle(uint32_t now) {
    s_now = now;
    if (inSplash(now)) return;
    endSplash();
    s_menu = !s_menu;
    s_menuMs = s_menuSelMs = now;
    s_menuSel = s_menuPrevSel = 0;
    s_menuKey = 0;
    if (!s_menu) { s_brickCount = 0; rebuild(false); }   // cards fly back in
    s_forceFull = true;
}
bool menuOpen() { return s_menu; }
void menuNext(uint32_t now) {
    s_menuPrevSel = s_menuSel;
    s_menuSel = (s_menuSel + 1) % kMenuRows;
    s_menuSelMs = now;
}
uint8_t menuSelect(uint32_t now) {
    s_menuSelMs = now - theme::kLitBlendMs;   // no re-fade, just refresh
    s_menuMs = s_menuMs;                      // keep rows in place
    switch (s_menuSel) {
        case 0: s_brightStep = (s_brightStep + 1) % 5; backlight(kBrightDuty[s_brightStep]); return MENU_BRIGHTNESS;
        case 1: return MENU_LEVEL;
        case 2: return MENU_TRIP;
        case 5: menuToggle(now); return MENU_EXIT;
        default: return MENU_NONE;
    }
}
void setStatus(const SysStatus& st) { S = st; }
void setRun(const RunView& r) { R = r; }
uint8_t brightnessStep() { return s_brightStep; }
void setBrightnessStep(uint8_t st) { s_brightStep = st < 5 ? st : 4; if (s_on && s_blLive) backlight(kBrightDuty[s_brightStep]); }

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
    backlight(0);                       // stays dark until the first splash frame is drawn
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

// splash over → the gauge flies in. Also called by a button that lands in the gap between
// the splash's end and the next frame, so that press is never lost.
static void endSplash() {
    if (!s_splash) return;
    s_splash = false;
    if (!s_blLive) { s_blLive = true; if (s_on) backlight(kBrightDuty[s_brightStep]); }   // skipped mid-fade
    s_preset = PRESET_DYNAMIC;
    collectNotes();
    s_brickCount = 0;                             // fresh fly-in after the splash
    rebuild(false);
}

void startSplash(uint32_t now) { s_splash = true; s_splashMs = now; }
bool inSplash(uint32_t now) { return s_splash && (now - s_splashMs) < (uint32_t)theme::kSplashMs; }
void skipSplash(uint32_t now) { if (s_splash) s_splashMs = now - theme::kSplashMs; }   // any button

void nextPreset(uint32_t now) {
    s_now = now;
    if (inSplash(now)) return;
    endSplash();
    if (I.topMsg < MSG_COUNT && I.topPrio >= 9) { toast("ALERT " DOT " B TO ACKNOWLEDGE", now); return; }
    s_preset = (s_preset + 1) % PRESET_COUNT;
    if (s_preset == PRESET_MORE && !ranked()) s_preset = (s_preset + 1) % PRESET_COUNT;   // no slide 2 without ranking
    rebuild(true);
    toast(presetName(s_preset), now);
}
uint8_t preset() { return s_preset; }

void toggleSmart(uint32_t now) {
    s_smart = !s_smart;
    s_now = now;
    if (!inSplash(now)) endSplash();
    if (s_preset == PRESET_MORE && !s_smart) s_preset = PRESET_DYNAMIC;   // slide 2 only exists when ranked
    if ((s_preset == PRESET_DYNAMIC || s_preset == PRESET_MORE) && !s_splash) rebuild(true);   // user action: instant
    toast(s_smart ? "SMART RANKING " DOT " ON" : "SMART RANKING " DOT " OFF", now);
}
bool smart() { return s_smart; }

void setScreenOn(bool on) {
    s_on = on;
    backlight(on ? kBrightDuty[s_brightStep] : 0);
    if (!on) tft.fillScreen(TFT_BLACK);
    s_forceFull = true;
}
bool screenOn() { return s_on; }

void toast(const char* t, uint32_t now) {
    snprintf(s_toast, sizeof(s_toast), "%s", t);
    s_toastMs = now;
}

static void prePass() {
    {   // noise gate: below ~0.05 g is idle/engine vibration. Soft knee 0.04-0.06 g so
        // real inputs above it are untouched and nothing snaps.
        // lateral G is valid from the IMU alone; longitudinal only once the hill is known
        float gl = D.latG, gn = I.gradeOk ? D.longG - I.gradePct / 100.0f : 0.0f;
        s_gLatOnly = !I.gradeOk;
        float gm = sqrtf(gl * gl + gn * gn);
        float gate = isfinite(gm) ? gateStep(vehicle::kGNoiseG - 0.01f, vehicle::kGNoiseG + 0.01f, gm) : 0.0f;
        s_v[V_LAT]  = smoothTo(s_v[V_LAT],  gl * gate, 0.08f);
        s_v[V_LONG] = smoothTo(s_v[V_LONG], gn * gate, 0.08f);
    }
    s_v[V_GRADE] = smoothTo(s_v[V_GRADE], I.gradePct, 0.30f);
    if (D.baroOk && isfinite(D.baroKpa) && D.baroKpa > 30.0f) {
        float a = 44330.0f * (1.0f - powf(D.baroKpa / vehicle::kSeaLevelKpa, 0.1903f));
        if (!s_altInit) { s_alt = a; s_altRate = 0.0f; s_altInit = true; }
        float prev = s_alt;
        s_alt = smoothTo(s_alt, a, 1.0f);                    // BMP280 noise is ~±0.5 m
        if (s_dt > 0.0f) s_altRate = smoothTo(s_altRate, (s_alt - prev) / s_dt, 3.0f);
    } else s_altInit = false;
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
        s_spark[W_ALT][s_sparkHead]     = s_alt;
        s_spark[W_GFORCE][s_sparkHead]  = mag;
        s_spark[W_TEMPS][s_sparkHead]   = s_v[V_ECT];
        s_sparkHead = (s_sparkHead + 1) % kSpark;
        s_sparkSeq++;
    }

    if (I.topMsg != s_infoShown) { s_infoShown = I.topMsg; s_infoMs = s_now; }

    collectNotes();
    // priority 9 overrides the preset: it must be seen
    if (s_preset != PRESET_DYNAMIC && I.topMsg < MSG_COUNT && I.topPrio >= 9) {
        s_preset = PRESET_DYNAMIC;
        rebuild(true);
        toast("ALERT", s_now);
    }
    // layout arbiter: urgent → now; otherwise the wish must settle and the last layout must have stood
    updateScores();
    if (s_preset == PRESET_DYNAMIC || s_preset == PRESET_MORE) {
        computeWish();
        uint32_t key = wishKey();
        if (key != s_appliedKey) {
            uint8_t h = wantHero();
            bool n = wantNotes();
            bool urgent = (h == W_NOTES && s_heroW != W_NOTES) || (n && !s_notesOn && s_notePrio >= 6);
            if (key != s_pendKeyU) { s_pendKeyU = key; s_pendMs = s_now; }
            if (urgent || ((s_now - s_pendMs) >= (uint32_t)theme::kLayoutSettleMs &&
                           (s_now - s_layoutMs) >= (uint32_t)theme::kLayoutDwellMs)) rebuild(true);
        } else {
            s_pendKeyU = 0;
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

static volatile bool s_abort = false;
void interrupt() { s_abort = true; }

void render(const TelemetryData& d, const InsightState& ins, uint32_t now) {
    s_abort = false;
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
            backlightBoot(now);                         // light up only once there's a picture
            return;
        }
        endSplash();
    }

    prePass();

    if (s_menu) {
        if (I.topMsg < MSG_COUNT && I.topPrio >= 9) { menuToggle(now); toast("ALERT", now); }   // alerts win
        else if (s_now - (s_menuSelMs > s_menuMs ? s_menuSelMs : s_menuMs) > 15000) menuToggle(now);   // idle
        else {
            uint32_t mk = mix(menuKeyNow(), infoKey());
            if (s_forceFull || menuAnimating() || mk != s_menuKey) {
                for (s_bandY = 0; s_bandY < theme::kScreenH; s_bandY += theme::kBandH) {
                    if (s_abort) { s_forceFull = true; return; }   // a press is waiting
                    drawMenu();
                    spr.pushSprite(0, s_bandY);
                }
            }
            s_menuKey = mk;
            s_forceFull = false;
            return;
        }
    }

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
        // the reveal's progress is part of the key: the frame where light/content
        // reaches 1.0 must be drawn too, or a slow frame leaves the card half revealed
        uint32_t k = mix(mix(brickKey(i), q(s_bricks[i].light, 0.004f)), q(s_bricks[i].content, 0.004f));
        s_dirty[i] = full || s_bricks[i].light < 1.0f || s_bricks[i].content < 1.0f || s_bricks[i].lit < 1.0f || k != s_bricks[i].key;
        s_bricks[i].key = k;
    }
    uint32_t ik = infoKey();
    bool infoDirty = full || ik != s_infoKey;
    s_infoKey = ik;

    for (s_bandY = 0; s_bandY < theme::kScreenH; s_bandY += theme::kBandH) {
        if (s_abort) { s_forceFull = true; return; }   // a press is waiting: redraw everything next pass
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
