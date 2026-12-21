#include "Ui.h"
#include "Shell.h"
#include "Settings.h"
#include "Inputs.h"
#include "RevLed.h"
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
// altimeter: barometric altitude (ISA, against settings::seaLevelKpa()) and climb rate
static float s_alt = 0.0f, s_altRate = 0.0f;                  // m, m/s
static bool  s_altInit = false;
static float s_baroMean = 0.0f;                               // ~2 s mean of the baro (I'M HOME, TRIM)
static int32_t s_slpSeen = -1;                                // reference in use (a change re-seeds s_alt)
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
static uint8_t  s_heroW = W_COUNT;    // applied hero card (W_COUNT = none)
static bool     s_notesOn = false;    // applied: NOTES card in the layout
// ── importance ranking (always on) ──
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

// info dock
static uint8_t  s_infoShown = MSG_COUNT;
static uint32_t s_infoMs = 0;
static char     s_toast[40] = {0};
// SETTINGS page (the model lives in lib/Shell; these are only what is on screen)
static bool     s_setShown = false;
static uint8_t  s_secShown = 0;
static int      s_menuSel = 0, s_menuPrevSel = 0;
static uint32_t s_menuMs = 0, s_menuSelMs = 0, s_menuKey = 0;
static SysStatus S;
static const uint8_t kBrightDuty[5] = { 24, 60, 120, 190, 255 };
// gauge power (AUTO START GAUGE): what the panel is doing now
static bool     s_litShown = true;
static bool     s_waking = false;
static uint32_t s_wakeMs = 0;
// legend chip (top right): what each button does here
static uint32_t s_legendMs = 0;       // last input (the chip holds kLegendHoldMs after it)
static uint32_t s_legendOnMs = 0;     // when it last appeared (fade-in)
static bool     s_legendVis = false;
static uint32_t s_chipKey = 0;
static const int kLegendHoldMs = 3000, kLegendInMs = 80, kLegendOutMs = 250, kLegendPeekMs = 150;
static const int kChipX = 267, kChipY = 5, kChipW = 48, kChipH = 24;
static uint32_t s_toastMs = 0, s_toastDur = theme::kPresetToastMs;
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
// ALTITUDE ranks only when it says something: zero within ±80 m of the reference
// (home ground, where GRADE already shows the altitude small), rising beyond that, i.e.
// real hills far outside the calibration.
static float altScore() {
    if (!D.baroOk) return 0.0f;
    float k = clamp01((fabsf(s_alt) - 80.0f) / 120.0f);
    return k > 0.0f ? 0.25f + 0.35f * k : 0.0f;
}
static float scoreTarget(uint8_t w) {
    // No data → no priority. Without the ECU only the IMU cards have anything to show,
    // so they take the hero and the column; ECONOMY / BHP drop to MORE.
    bool ecu = I.live, imu = D.imuOk;
    if (!ecu || !imu) {
        switch (w) {
            case W_GFORCE:  return imu ? 1.0f : 0.0f;
            case W_INCLINE: return 0.0f;                     // no speed → no grade (see Insights)
            case W_ALT:     return altScore();
            case W_FUEL:    return ecu ? 0.45f * (1.0f - I.push) + 0.50f * I.econ : 0.0f;
            case W_POWER:   return ecu ? 0.15f + 0.45f * I.push : 0.0f;
            case W_TEMPS:   return ecu ? 0.30f + 0.70f * I.thermal : 0.0f;
            default:        return 0.0f;
        }
    }
    switch (w) {
        case W_GFORCE:  return 0.25f + 0.75f * fmaxf(I.twisty, I.push);        // corners, launches, braking
        case W_INCLINE: return I.gradeOk ? 0.20f + 0.80f * I.hill : 0.0f;
        case W_ALT:     return altScore();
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
        if (c == W_ALT) continue;                            // ALTITUDE: medium at most, never the hero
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
    return s_wHero;                                              // the top-ranked card
}
static bool wantNotes() { return s_preset == PRESET_DYNAMIC && s_noteN > 0; }

static void wantList() {
    s_wantN = 0;
    if (s_preset == PRESET_DYNAMIC) {
        if (s_heroW == W_NOTES) {                            // alert: notes, temps, fuel, power, gear only
            s_want[0] = W_NOTES; s_want[1] = W_TEMPS; s_want[2] = W_FUEL; s_want[3] = W_POWER; s_wantN = 4;
        } else {                                             // ranked: notes, temps, hero, column
            if (s_notesOn) { s_want[s_wantN] = W_NOTES; s_wantN++; }
            s_want[s_wantN] = W_TEMPS; s_wantN++;
            if (s_heroW != W_TEMPS) { s_want[s_wantN] = s_heroW; s_wantN++; }
            for (int i = 0; i < s_colN; i++) { s_want[s_wantN] = s_colW[i]; s_wantN++; }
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
    int k = 0;
    for (int i = 0; i < s_brickCount; i++) {
        uint8_t w = s_bricks[i].widget;
        if (s_preset == PRESET_DYNAMIC && s_heroW == W_NOTES) {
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
    if (s_preset == PRESET_DYNAMIC) return w == s_heroW ? STYLE_HERO : STYLE_DARK;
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
    {
        if (s_heroW == W_NOTES) { s_moreW[0] = W_INCLINE; s_moreW[1] = W_GFORCE; s_moreW[2] = W_ALT; s_moreN = 3; }   // what the alert layout drops
        else {
            for (int i = 0; i < s_wMoreN; i++) if (s_wMore[i] != W_ALT) { s_moreW[s_moreN] = s_wMore[i]; s_moreN++; }
            for (int i = 0; i < s_wMoreN; i++) if (s_wMore[i] == W_ALT) { s_moreW[s_moreN] = W_ALT; s_moreN++; }   // ALTITUDE: medium at most, never the big slot
        }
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
        default:             return "REMAP";
    }
}
static const char* widgetLabel(uint8_t w) {
    switch (w) {
        case W_GEAR: return "GEAR";       case W_FUEL: return "ECONOMY";  case W_GFORCE: return "G-FORCE";
        case W_ALT:     return "ALTITUDE";
        case W_INCLINE: return "GRADE";   case W_TEMPS: return "TEMPS";   case W_POWER: return "POWER";
        case W_NOTES: return "NOTES";     case W_ENGINE: return "ENGINE"; case W_REC: return "RECORDER";
        default: return "REMAP";
    }
}

// ── widgets ──────────────────────────────────────────────────────────────────
// (x,y,w,h) screen rect. compact = column row (h < 56).

static void wGear(int x, int y, int w, int h) {
    bool compact = h < 56;
    bool big = h > 90;
    char b[24];
    if (compact) txt("GEAR", x + theme::kPadX, y + h / 2, ML_DATUM, FONT_LABEL, s_cLab);
    else header(x, y, w, "GEAR",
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

// ECU answering but the engine isn't turning: ignition on, engine off.
static bool engineOff() { return D.canOk && D.rpm < 200.0f; }

static void wFuel(int x, int y, int w, int h) {
    char b[28];
    if (engineOff()) {                                       // no fuel flowing: say so instead of a stale km/L
        if (h < 56) {
            txt("ENGINE OFF", x + theme::kPadX, y + h / 2 + 1, ML_DATUM, FONT_TITLE, s_cInk);
            if (w >= 150) txt("IGN ON", x + w - theme::kPadX, y + h / 2, MR_DATUM, FONT_LABEL, s_cLab);
            return;
        }
        header(x, y, w, "ECONOMY", s_cDim);
        if (I.kmplTrip > 0.0f) { snprintf(b, sizeof(b), "TRIP AVG %.1f KM/L", s_v[V_TRIP]); txt(b, x + theme::kPadX, y + 24, TL_DATUM, FONT_LABEL, s_cLab); }
        int cy = y + h / 2 + 6;
        txt("ENGINE OFF", x + w / 2, cy - 2, BC_DATUM, FONT_TITLE, s_cInk);
        txt("IGNITION ON", x + w / 2, cy + 4, TC_DATUM, FONT_LABEL, s_cLab);
        return;
    }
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
static bool  s_gLatOnly = false;                            // no ECU speed: long G not grade-corrected (NC GRADE)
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
static bool gRingsUnder(int x0, int y0, int x1, int y1);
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
    if (mag > settings::value(S_GCUT) * 0.01f) spr.drawWideLine(cx, Y(cy), px, Y(py), big ? 2.0f : 1.5f, col(theme::kRedDim), fillAt(cy));
    float t = big ? 2.0f : 1.5f;
    uint16_t c = col(theme::kRedHot), k = col(TFT_BLACK);
    float o = big ? 3.0f : 2.0f;                             // black outline, only when red is under it
    if (gRingsUnder((int)(px - a), (int)(py - a), (int)(px + a), (int)(py + a))) {
        spr.drawWideLine(px - a - o, Y(py), px + a + o, Y(py), t + 2.0f * o, k, k);
        spr.drawWideLine(px, Y(py - a - o), px, Y(py + a + o), t + 2.0f * o, k, k);
    }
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
// Limit warning: wide red rings, concentric on the dial centre (same oval as the limit
// ellipse), creeping in from the card edge toward the centre as you near your limit.
// Strongest on the side you push toward and at the outside, fading in toward the
// centre. From 40 % of the limit they show at the rim; by the limit they reach most of
// the way in; past it every ring is hot red, flashing 8 Hz. Three solid shades, hard
// edges and 4 px blocks on purpose: this panel has little contrast, gradients vanish.
static float gUseNow() { return gUse(s_v[V_LAT], s_v[V_LONG]); }
static bool gWarnOn() { return gUseNow() > 0.4f; }
// the ring field of this frame, so the crosshair / reading know whether red is under them
static bool  s_rgOn = false, s_rgOver = false;
static float s_rgIn = 2.0f, s_rgG = 0.0f, s_rgUx = 0.0f, s_rgUy = 0.0f, s_rgCx = 0.0f, s_rgCy = 0.0f;
static bool gRingsAt(float px, float py) {                   // red rings drawn at this point?
    if (!s_rgOn) return false;
    float xn = (px - s_rgCx) / s_gRx, yn = (py - s_rgCy) / s_gRy;
    float rho = sqrtf(xn * xn + yn * yn);
    if (rho < s_rgIn - 0.05f || rho > 1.5f) return false;
    if (s_rgOver) return true;
    float cs = rho > 1e-3f ? (xn * s_rgUx + yn * s_rgUy) / rho : 0.0f;
    float dir = 0.3f + 0.7f * (cs > 0.0f ? cs : 0.0f);
    float rad = clamp01((rho - s_rgIn) / (1.45f - s_rgIn + 1e-3f));
    return s_rgG * dir * (0.35f + 0.65f * rad) > 0.12f;
}
static bool gRingsUnder(int x0, int y0, int x1, int y1) {    // any of a box's corners / middle
    return gRingsAt(x0, y0) || gRingsAt(x1, y0) || gRingsAt(x0, y1) || gRingsAt(x1, y1) ||
           gRingsAt(0.5f * (x0 + x1), 0.5f * (y0 + y1));
}
static void gGlow(int x, int y, int w, int h, bool hero) {
    s_rgOn = false;
    float use = gUseNow();
    if (use <= 0.4f) return;
    float g = clamp01((use - 0.4f) / 0.6f);                  // 0 at 40 %, 1 at the limit
    g = g * g * (3.0f - 2.0f * g);
    bool over = use > 1.0f;
    bool flash = ((s_now / 62) & 1) != 0;
    // push direction, in the dial's normalised (rho = 1 on the limit oval) coordinates
    float lat = s_v[V_LAT], lon = s_v[V_LONG];
    float ux = lat / vehicle::kGLimLat, uy = -lon / gLimLon(lon);
    float un = sqrtf(ux * ux + uy * uy);
    if (un < 1e-3f) return;
    ux /= un; uy /= un;
    float cx = x + 0.5f * w, cy = y + 0.5f * h, rx = s_gRx, ry = s_gRy;
    const float kOut = 1.45f;                                // past the card corners
    float rIn = over ? 0.0f : kOut - (0.35f + 0.95f * g);    // inner edge of the ring field
    if (rIn < 0.0f) rIn = 0.0f;
    s_rgOn = true; s_rgOver = over; s_rgIn = rIn; s_rgG = g; s_rgUx = ux; s_rgUy = uy; s_rgCx = cx; s_rgCy = cy;
    float rr = 0.5f * (rx + ry);
    int Ppx = hero ? 22 : (h < 56 ? 12 : 17), ONpx = hero ? 13 : (h < 56 ? 7 : 10);   // ring period / width, px
    float P = Ppx / rr, ON = ONpx / rr;
    float ph = (float)((s_now / 30) % Ppx) / rr;             // rings creep inward ~33 px/s
    const int B = 4;                                         // block size along a row
    int ya = y + 2 > s_bandY ? y + 2 : s_bandY;
    int yb = y + h - 2 < s_bandY + theme::kBandH ? y + h - 2 : s_bandY + theme::kBandH;
    for (int yy = ya; yy < yb; yy++) {
        float dn = (yy + 0.5f - cy) / ry, dn2 = dn * dn;
        int d = yy - y; if (y + h - 1 - yy < d) d = y + h - 1 - yy;
        int ins = cornerInset(d);
        int x0 = x + 2 + ins, x1 = x + w - 2 - ins;
        int runX = -1; uint16_t runC = 0;
        for (int xx = x0; xx < x1; xx += B) {
            int xe = xx + B < x1 ? xx + B : x1;
            float xn = (0.5f * (xx + xe) - cx) / rx;
            float rho = sqrtf(xn * xn + dn2);
            uint16_t c = 0; bool on = false;
            if (rho >= rIn && rho <= kOut) {
                float m = fmodf(kOut - rho + ph, P);         // 0 at the outer edge of a ring
                if (m < ON) {
                    if (over) { on = true; c = flash ? theme::kRedHot : theme::kRed; }
                    else {
                        float cs = rho > 1e-3f ? (xn * ux + dn * uy) / rho : 0.0f;
                        float dir = 0.3f + 0.7f * (cs > 0.0f ? cs : 0.0f);         // push side strongest
                        float rad = clamp01((rho - rIn) / (kOut - rIn + 1e-3f));   // fades toward centre
                        float a = g * dir * (0.35f + 0.65f * rad);
                        if (a > 0.12f) {
                            on = true;
                            c = a > 0.6f ? theme::kRedHot : (a > 0.3f ? theme::kRed : theme::kRedDeep);
                        }
                    }
                }
            }
            if (on && runX >= 0 && c == runC) continue;      // extend the run
            if (runX >= 0) spr.drawFastHLine(runX, yy - s_bandY, xx - runX, col(runC));
            runX = on ? xx : -1; runC = c;
        }
        if (runX >= 0) spr.drawFastHLine(runX, yy - s_bandY, x1 - runX, col(runC));
    }
}
// text with a thick black outline, so it reads over the red rings
static void txtOutline(const char* s, int x, int y, uint8_t datum, const uint8_t* f, uint16_t c, int th);
static void txtOut(const char* s, int x, int y, uint8_t datum, const uint8_t* f, uint16_t c, int th) {
    useFont(f);
    {   // the text's box from its datum; no red under it → plain text
        int tw = spr.textWidth(s), th2 = spr.fontHeight();
        int bx = x, by = y;
        if (datum == TR_DATUM || datum == MR_DATUM || datum == BR_DATUM) bx = x - tw;
        else if (datum == TC_DATUM || datum == MC_DATUM || datum == BC_DATUM) bx = x - tw / 2;
        if (datum == BL_DATUM || datum == BR_DATUM || datum == BC_DATUM) by = y - th2;
        else if (datum == ML_DATUM || datum == MR_DATUM || datum == MC_DATUM) by = y - th2 / 2;
        if (!gRingsUnder(bx, by, bx + tw, by + th2)) { txt(s, x, y, datum, f, c); return; }
    }
    txtOutline(s, x, y, datum, f, c, th);
}
// text with a thick black outline, always
static void txtOutline(const char* s, int x, int y, uint8_t datum, const uint8_t* f, uint16_t c, int th) {
    useFont(f);
    spr.setTextDatum(datum);
    uint16_t k = blend(fillAt(y), TFT_BLACK, s_alpha);
    spr.setTextColor(k, k, false);
    for (int r = 1; r <= th; r++)
        for (int ox = -1; ox <= 1; ox++)
            for (int oy = -1; oy <= 1; oy++)
                if (ox != 0 || oy != 0) spr.drawString(s, x + ox * r, Y(y + oy * r));
    spr.setTextColor(blend(k, c, s_alpha), k, false);
    spr.drawString(s, x, Y(y));
}
static void wGForce(int x, int y, int w, int h) {
    char b[24];
    float lat = s_v[V_LAT], lon = s_v[V_LONG];
    float mag = sqrtf(lat * lat + lon * lon);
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
    gGlow(x, y, w, h, hero);                                 // under the dial
    gDial(x + w / 2, y + h / 2, ts, hero);
    if (compact) {                                           // smallest slot: one small label, bottom-right corner
        snprintf(b, sizeof(b), w >= 100 ? (s_gLatOnly ? "NC %.2f" : "G %.2f") : "%.2f", mag);
        txtOut(b, x + w - theme::kPadX, y + h - 4, BR_DATUM, FONT_LABEL, s_cInk, 1);
        gDot(x + w / 2, y + h / 2, false);
        return;
    }
    if (s_gLatOnly)    snprintf(b, sizeof(b), hero ? "G-FORCE " DOT " %s " DOT " NC GRADE" : (w >= 90 ? "G " DOT " NC GRADE" : "G NC"), gWord());
    else if (hero)     snprintf(b, sizeof(b), "G-FORCE " DOT " %s", gWord());
    else if (w >= 90)  snprintf(b, sizeof(b), "G " DOT " %s", gWord());
    else               snprintf(b, sizeof(b), "G");
    header(x, y, w, b, dot);
    // the reading, big and orange (red past your limit), bottom-left:
    // large card 38 px, medium 21 px; the crosshair is drawn over it last
    snprintf(b, sizeof(b), "%.2f", mag);
    const uint8_t* f = hero ? FONT_HERO : (w >= 80 ? FONT_TITLE : FONT_VALUE);
    txtOut(b, x + theme::kPadX - 1, y + h - (hero ? 10 : 6), BL_DATUM, f, over ? theme::kSevCrit : theme::kOrange, hero ? 3 : 2);
    if (hero) {
        float pk = 0.0f;
        for (int k = 0; k < kGSeg; k++) if (s_gPeak[k] > pk) pk = s_gPeak[k];
        snprintf(b, sizeof(b), "PEAK %.2f", pk);
        txt(b, x + w - theme::kPadX, y + h - 12, BR_DATUM, FONT_LABEL, s_cLab);
    }
    gDot(x + w / 2, y + h / 2, hero);                         // over the header/labels: never hidden
}

// ── ALTITUDE: barometric, m under 1 km, km above ─────────────────────────────
// returns a static buffer (no char* out-param: the sim's strings are values, not buffers)
static char s_altBuf[16];
static const char* altText(float m) {
    if (fabsf(m) < 999.5f) snprintf(s_altBuf, sizeof(s_altBuf), "%d M", (int)lroundf(m));
    else                   snprintf(s_altBuf, sizeof(s_altBuf), "%.2f KM", m / 1000.0f);
    return s_altBuf;
}
// where the sea-level reference came from: I'M HOME, TRIM, the console, or standard
static const char* slpTag() {
    switch (settings::value(S_SLPSRC)) {
        case SLP_HOME: return "HOME";  case SLP_TRIM: return "TRIM";  case SLP_CONSOLE: return "SET";  default: return "STD";
    }
}
static void wAlt(int x, int y, int w, int h) {
    char b[24];
    bool compact = h < 56;                                   // never drawn as a hero: medium at most
    if (!D.baroOk) {                                         // no barometer: no number
        if (compact) { txt("ALT", x + theme::kPadX, y + (h - 9) / 2, ML_DATUM, FONT_LABEL, s_cLab);
                       txt("--", x + w - theme::kPadX, y + (h - 9) / 2 + 1, MR_DATUM, FONT_VALUE, s_cDim); return; }
        header(x, y, w, "ALTITUDE", s_cDim);
        txt("--", x + theme::kPadX - 1, y + h - 7, BL_DATUM, FONT_VALUE, s_cDim);
        return;
    }
    snprintf(b, sizeof(b), "%s", altText(s_alt));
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
    // the number (21 px digits) with its unit beside it in the small font; the big fonts
    // only carry digits, so the unit is never baked into them
    bool km = fabsf(s_alt) >= 999.5f;
    if (km) snprintf(b, sizeof(b), "%.2f", s_alt / 1000.0f);
    else    snprintf(b, sizeof(b), "%d", (int)lroundf(s_alt));
    const uint8_t* f = w >= 80 ? FONT_TITLE : FONT_VALUE;
    int bx = x + theme::kPadX - 1, by = y + h - 6;
    txt(b, bx, by, BL_DATUM, f, s_cInk);
    int ux = bx + txtW(b, f) + 3;
    txt(km ? "KM" : "M", ux, by, BL_DATUM, FONT_LABEL, s_cLab);
    if (settings::value(S_SLPSRC) != SLP_STD) {              // "12 M · HOME": the reference in use
        snprintf(hd, sizeof(hd), DOT " %s", slpTag());
        txt(hd, ux + txtW(km ? "KM" : "M", FONT_LABEL) + 4, by, BL_DATUM, FONT_LABEL, s_cDim);
    }
    if (h >= 70 && w >= 100) {
        float lo = 1e9f, hi = -1e9f;
        for (int k = 0; k < kSpark; k++) { lo = fminf(lo, s_spark[W_ALT][k]); hi = fmaxf(hi, s_spark[W_ALT][k]); }
        if (hi - lo < 5.0f) { float c = 0.5f * (hi + lo); lo = c - 2.5f; hi = c + 2.5f; }
        sparkBars(W_ALT, x + w - theme::kPadX, y + h - 8, lo, hi);
    }
}

// current altitude, small, inside the GRADE card when it has room (medium and large)
static void gradeAlt(int x, int y, int w, int h, bool hero) {
    if (!D.baroOk || h < 60) return;
    char b[24];
    snprintf(b, sizeof(b), "ALT %s", altText(s_alt));
    if (hero) txt(b, x + w - theme::kPadX, y + h - 12, BR_DATUM, FONT_LABEL, s_cLab);   // beside the big number
    else      txt(b, x + w - theme::kPadX, y + h - 26, BR_DATUM, FONT_LABEL, s_cLab);   // medium: above the value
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
        gradeAlt(x, y, w, h, w > 150 && h > 120);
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
    gradeAlt(x, y, w, h, hero);
}

// ── POWER: a left → right slider, 0 to rated peak (vehicle::kRatedHp, 88 bhp) ──
// Same language as the GRADE card: card grey turning into a thick red glow that builds
// toward the bright red front edge; unfilled part is the dark "ground". Past ~70 % of
// peak the front runs hot red.
static void wPower(int x, int y, int w, int h) {
    char b[8];
    float hp = s_v[V_HP];
    float f = clamp01(hp / vehicle::kRatedHp);
    bool compact = h < 56, hero = w > 150 && h > 120;
    int L = x + 1, R = x + w - 1;
    int fx = L + (int)lroundf(f * (R - L));                  // front edge
    int glow = (int)(w * 0.75f);                             // thick: most of the card
    uint16_t sky = s_cFill;
    uint16_t hot = f > 0.7f ? theme::kRedHot : theme::kRed;
    for (int xx = L; xx < R; xx++) {
        int d = xx - x; if (x + w - 1 - xx < d) d = x + w - 1 - xx;
        int ins = cornerInset(d);
        int top = y + 1 + ins, bot = y + h - 1 - ins;
        if (xx < fx) {
            float t = clamp01(1.0f - (fx - xx) / (float)glow);
            t = t * t;                                       // gentle start, strong toward the front
            uint16_t c = t < 0.5f ? blend(sky, theme::kRedDeep, t * 2.0f) : blend(theme::kRedDeep, hot, (t - 0.5f) * 2.0f);
            vrun(xx, top, bot, col(c));
        } else vrun(xx, top, bot, col(theme::kSurfaceLo));
    }
    if (f > 0.005f) {                                        // bright front edge
        int fw = hero ? 4 : 3;
        for (int k = 0; k < fw && fx - k > L; k++) {
            int d = fx - k - x; if (x + w - 1 - (fx - k) < d) d = x + w - 1 - (fx - k);
            int ins = cornerInset(d);
            vrun(fx - k, y + 1 + ins, y + h - 1 - ins, col(hot));
        }
    }
    snprintf(b, sizeof(b), "%d", (int)lroundf(hp));
    if (compact) {
        txt("BHP", x + theme::kPadX, y + h / 2, ML_DATUM, FONT_LABEL, s_cLab);
        if (fx > x + w - theme::kPadX - txtW(b, FONT_TITLE)) txtOutline(b, x + w - theme::kPadX, y + h / 2 + 1, MR_DATUM, FONT_TITLE, s_cInk, 1);
        else txt(b, x + w - theme::kPadX, y + h / 2 + 1, MR_DATUM, FONT_TITLE, s_cInk);
        return;
    }
    char hd[24];
    snprintf(hd, sizeof(hd), w >= 100 ? "BHP " DOT " OF %d" : "BHP", (int)lroundf(vehicle::kRatedHp));
    header(x, y, w, hd, s_cDim);
    const uint8_t* nf = hero || w >= 80 ? FONT_HERO : FONT_TITLE;
    if (fx > x + w - theme::kPadX - txtW(b, nf)) txtOutline(b, x + w - theme::kPadX, y + h - 6, BR_DATUM, nf, s_cInk, 2);
    else txt(b, x + w - theme::kPadX, y + h - 6, BR_DATUM, nf, s_cInk);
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
    header(x, y, w, "REMAP " DOT " OFFLINE", theme::kSevAdv);
    txt("REMAP", x + theme::kPadX - 1, y + 46, BL_DATUM, FONT_TITLE, s_cInk);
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
        case W_GFORCE:  k = mix(k, s_gLatOnly); if (gWarnOn()) k = mix(k, (int32_t)(s_now / 62)); k = mix(k, q(s_v[V_LAT], 0.01f)); k = mix(k, q(s_v[V_LONG], 0.01f)); k = mix(k, s_gSeq); break;
        case W_ALT:     k = mix(k, D.baroOk); k = mix(k, (int32_t)lroundf(s_alt)); k = mix(k, (int32_t)(s_altRate * 4.0f)); k = mix(k, s_sparkSeq); break;
        case W_INCLINE: k = mix(k, (int32_t)lroundf(s_alt)); k = mix(k, I.gradeOk); k = mix(k, q(s_v[V_GRADE], 0.15f)); k = mix(k, q(D.baroKpa, 0.1f)); break;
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
        case W_FUEL:    k = mix(k, engineOff()); k = mix(k, q(s_v[V_KMPL], 0.1f)); k = mix(k, q(s_v[V_TRIP], 0.1f)); k = mix(k, q(s_v[V_LPH], 0.1f));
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
    // pager: one pill per page in the A cycle, the active one long (the reel's page indicator).
    // REMAP is reached from SETTINGS, not the cycle: no pill is lit there.
    bool inSet = shell::settingsOpen();
    int px = theme::kScreenW - theme::kMargin - 4;
    if (!inSet) {
        for (int p = PRESET_RETUNE - 1; p >= 0; p--) {
            int pw = (p == s_preset) ? 12 : 4;
            px -= pw;
            spr.fillRoundRect(px, Y(cy - 1), pw, 3, 1, p == s_preset ? theme::kAmber : theme::kWireHi);
            px -= 4;
        }
    }
    bool toastOn = s_toast[0] && (s_now - s_toastMs) < s_toastDur;
    int tx = theme::kMargin + 2;
    bool onCard = notesCardShown() && I.topMsg < MSG_COUNT && I.topPrio >= 4;
    if (inSet && !toastOn) {                                   // SETTINGS: the selected row's one-line hint
        uint8_t r = shell::selectedRow();
        const char* h = shell::rowHint(r);
        if (shell::viewMode() == VIEW_LIST) h = "A NEXT RUN " DOT " B OPEN " DOT " HOLD A BACK";
        if (shell::viewMode() == VIEW_RUN)  h = "A / B NEXT CHART " DOT " HOLD A BACK TO LIST";
        if (shell::armed()) h = "HOLD B TO CONFIRM " DOT " ANY OTHER PRESS CANCELS";
        txt(h, tx, cy, ML_DATUM, FONT_LABEL, shell::armed() ? theme::kSevCrit : theme::kLabel);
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
    bool toastOn = s_toast[0] && (s_now - s_toastMs) < s_toastDur;
    k = mix(k, toastOn); if (toastOn) { k = mix(k, s_toastMs); for (int i = 0; s_toast[i]; i++) k = mix(k, s_toast[i]);
        if (s_now - s_toastMs < (uint32_t)theme::kInfoSlideMs + 40) k = mix(k, s_now / 16); }
    k = mix(k, s_preset); k = mix(k, notesCardShown()); k = mix(k, shell::settingsOpen());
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

// Backlight at power-on and on a wake: off through panel init / sleep-out (an
// uninitialised ILI9341 shows white), then a 250 ms fade-in once the first frame is up.
static bool     s_blLive = false;
static uint32_t s_blFadeMs = 0;
static int      s_blDuty = -1;                // last duty written
static void backlight(uint8_t duty);
static uint8_t dutyNow() {
    int st = settings::value(S_BRIGHT);
    uint8_t d = kBrightDuty[st < 0 ? 0 : (st > 4 ? 4 : st)];
    if (shell::peekLeftMs() < (uint32_t)kPeekDimMs) d = d / 2;   // a peek is about to end: half
    return d;
}
static void backlightBoot(uint32_t now) {
    if (s_blLive) return;
    if (!s_blFadeMs) s_blFadeMs = now | 1;
    float f = clamp01((now - s_blFadeMs) / 250.0f);
    backlight((uint8_t)(dutyNow() * f * f + 0.5f));
    if (f >= 1.0f) s_blLive = true;
}
// after a frame: finish the fade-in, then follow BRIGHTNESS (SETTINGS, console) and the peek dim
static void backlightService(uint32_t now) {
    if (!s_blLive) { backlightBoot(now); return; }
    uint8_t d = dutyNow();
    if (d != s_blDuty) backlight(d);
}

// ── public API ───────────────────────────────────────────────────────────────
static void backlight(uint8_t duty) {
    s_blDuty = duty;
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcWrite(PIN_TFT_BACKLIGHT, duty);
#else
    ledcWrite(BL_LEDC_CHANNEL, duty);
#endif
}

static void endSplash();

// ── legend chip (top right): what each button does on this page ──────────────
// Mirrors the panel: a big ring top-right for A, a small ring bottom-left for B.
// Words come from shell::resolve(), the same function that performs the press.
// Amber = a tap does this; grey = only a hold does something; held = the hold's
// word, with the ring filling toward the long-press point.
static bool     s_legendPoked = false;
static const char* s_lgA = "";
static const char* s_lgB = "";
static uint16_t s_lgAc = 0, s_lgBc = 0;
static float    s_lgAf = 0.0f, s_lgBf = 0.0f;
static int      s_lgAk = 0, s_lgBk = 0;      // what is shown, for the dirty key

static void legendResolve() {
    uint32_t ha = inputs::heldMs(0, s_now), hb = inputs::heldMs(1, s_now);
    uint8_t aT = shell::resolve(EV_A_SHORT), aH = shell::resolve(EV_A_LONG);
    uint8_t bT = shell::resolve(EV_B_SHORT), bH = shell::resolve(EV_B_LONG);
    if (aT == ACT_REFUSE) aT = ACT_NONE;
    if (bT == ACT_REFUSE) bT = ACT_NONE;
    s_lgAf = ha >= (uint32_t)kLegendPeekMs ? clamp01(ha / (float)BTN_LONG_MS) : 0.0f;
    s_lgBf = hb >= (uint32_t)kLegendPeekMs ? clamp01(hb / (float)BTN_LONG_MS) : 0.0f;
    if (s_lgAf > 0.0f)       { s_lgA = shell::actLabel(aH); s_lgAc = theme::kAmber; s_lgAk = 100 + aH; }
    else if (aT != ACT_NONE) { s_lgA = shell::actLabel(aT); s_lgAc = theme::kAmber; s_lgAk = aT; }
    else if (aH != ACT_NONE) { s_lgA = shell::actLabel(aH); s_lgAc = theme::kLabel; s_lgAk = 200 + aH; }
    else                     { s_lgA = "";                  s_lgAc = theme::kWire;  s_lgAk = 0; }
    if (shell::settingsOpen() && shell::armed()) { s_lgB = "HOLD"; s_lgBc = theme::kSevCrit; s_lgBk = 300; }
    else if (s_lgBf > 0.0f)  { s_lgB = shell::actLabel(bH); s_lgBc = theme::kAmber; s_lgBk = 100 + bH; }
    else if (bT != ACT_NONE) { s_lgB = shell::actLabel(bT); s_lgBc = theme::kAmber; s_lgBk = bT; }
    else if (bH != ACT_NONE) { s_lgB = shell::actLabel(bH); s_lgBc = theme::kLabel; s_lgBk = 200 + bH; }
    else                     { s_lgB = "";                  s_lgBc = theme::kWire;  s_lgBk = 0; }
}

// 0 = hidden … 1 = fully shown. AUTO: after a press or a page change, for 3 s, never
// uninvited on DYNAMIC. ALWAYS: also permanent on the other pages. OFF: SETTINGS only.
static float legendAlpha() {
    if (shell::settingsOpen()) { s_legendVis = true; return 1.0f; }
    int mode = settings::value(S_HINTS);
    if (mode == HINTS_OFF) { s_legendVis = false; return 0.0f; }
    if (s_lgAf > 0.0f || s_lgBf > 0.0f) { s_legendMs = s_now; s_legendPoked = true; }   // a hold explains itself
    bool always = mode == HINTS_ALWAYS && s_preset != PRESET_DYNAMIC;
    int32_t since = (int32_t)(s_now - s_legendMs);
    bool on = always || (s_legendPoked && since < kLegendHoldMs + kLegendOutMs);
    if (!on) { s_legendVis = false; return 0.0f; }
    if (!s_legendVis) { s_legendVis = true; s_legendOnMs = s_now; }
    float a = clamp01((s_now - s_legendOnMs) / (float)kLegendInMs);
    if (!always && since > kLegendHoldMs) a *= 1.0f - clamp01((since - kLegendHoldMs) / (float)kLegendOutMs);
    return a;
}
static uint32_t chipKey(float a) {
    if (a <= 0.0f) return 1;
    uint32_t k = mix(mix(7, q(a, 0.125f)), q(s_lgAf, 0.0834f));
    k = mix(k, q(s_lgBf, 0.0834f)); k = mix(k, s_lgAk); k = mix(k, s_lgBk);
    k = mix(k, s_lgAc); k = mix(k, s_lgBc); k = mix(k, R.active);
    return k;
}
static void ring(int cx, int cy, int r, uint16_t c, float f, float a, uint16_t fill) {
    spr.drawCircle(cx, Y(cy), r, blend(fill, c, a));
    spr.drawCircle(cx, Y(cy), r - 1, blend(fill, c, a * 0.45f));
    if (f > 0.02f) {                                         // hold progress, clockwise from the top
        int end = 180 + (int)(f * 359.0f);
        int ir = r - 2 > 0 ? r - 2 : 0;
        uint16_t c2 = blend(fill, theme::kAmber, a);
        if (end <= 360) spr.drawArc(cx, Y(cy), r + 1, ir, 180, end, c2, fill, true);
        else {
            spr.drawArc(cx, Y(cy), r + 1, ir, 180, 360, c2, fill, true);
            spr.drawArc(cx, Y(cy), r + 1, ir, 0, end - 360, c2, fill, true);
        }
    }
}
static void drawLegend(float a) {
    if (a <= 0.0f || s_bandY != 0) return;                   // lies wholly in band 0 (y 0–39)
    uint16_t base = shell::settingsOpen() ? theme::kBg : theme::kSurface;
    uint16_t fill = blend(base, theme::kSurfaceHi, a);
    spr.fillRoundRect(kChipX, Y(kChipY), kChipW, kChipH, 3, fill);
    spr.drawRoundRect(kChipX, Y(kChipY), kChipW, kChipH, 3, blend(base, theme::kWire, a));
    s_cFill = fill; s_cFill2 = fill; s_tileY = kChipY; s_tileH = kChipH; s_alpha = a;
    ring(305, 12, 5, s_lgAc, s_lgAf, a, fill);               // A: the big button, upper right
    txt(s_lgA, 297, 12, MR_DATUM, FONT_LABEL, s_lgAc);
    ring(273, 22, 3, s_lgBc, s_lgBf, a, fill);               // B: the small one, lower left
    txt(s_lgB, 279, 22, ML_DATUM, FONT_LABEL, s_lgBc);
    s_alpha = 1.0f;
}
// first boot after a button-map change: the chip stays 8 s, with a toast
static void firstLegend(uint32_t now) {
    if (settings::value(S_SEENMAP) >= kButtonMapVersion) return;
    settings::setValue(S_SEENMAP, kButtonMapVersion, now);
    s_legendMs = now + 5000; s_legendPoked = true;           // 3 s hold + 5 s = 8 s
    snprintf(s_toast, sizeof(s_toast), "NEW BUTTONS " DOT " SEE TOP RIGHT");
    s_toastMs = now; s_toastDur = 5000;
}

// ── VIEW RECORDINGS: what main.cpp loaded from flash (the sim fakes it) ───────
static const int kRunListMax = 32;
static const int kTraceN = 200;                                // chart points per run
static uint16_t s_runList[kRunListMax];
static uint32_t s_runBytes[kRunListMax];
static int      s_runListN = 0;
static uint32_t s_runListSeq = 0;
static uint16_t s_trRun = 0;
static int      s_trN = 0;                                   // 0 = not loaded / empty
static bool     s_trFail = false;
static uint32_t s_traceSeq = 0;
static float    s_trKmh[kTraceN], s_trRpm[kTraceN], s_trLat[kTraceN], s_trLon[kTraceN];
static float    s_trDur = 0, s_trDist = 0, s_trPkKmh = 0, s_trPkRpm = 0, s_trPkLat = 0, s_trPkAcc = 0, s_trPkBrk = 0, s_trPkHp = 0;
static int      s_trMarks = 0;
void runListClear() { s_runListN = 0; s_runListSeq++; }
void runListAdd(uint16_t run, uint32_t bytes) {
    if (s_runListN >= kRunListMax) return;
    s_runList[s_runListN] = run; s_runBytes[s_runListN] = bytes; s_runListN++; s_runListSeq++;
}
int runListCount() { return s_runListN; }
uint16_t runListRun(int i) { return i >= 0 && i < s_runListN ? s_runList[i] : 0; }
int traceMax() { return kTraceN; }
void traceBegin(uint16_t run) { s_trRun = run; s_trN = 0; s_trFail = false; s_traceSeq++; }
void tracePoint(int i, float kmh, float rpm, float latG, float longG) {
    if (i < 0 || i >= kTraceN) return;
    s_trKmh[i] = kmh; s_trRpm[i] = rpm; s_trLat[i] = latG; s_trLon[i] = longG;
}
void traceEnd(int n, float durS, float distKm, float pkKmh, float pkRpm, float pkLat, float pkAcc, float pkBrk, float pkHp, int marks) {
    s_trN = n < kTraceN ? n : kTraceN;
    s_trDur = durS; s_trDist = distKm; s_trPkKmh = pkKmh; s_trPkRpm = pkRpm;
    s_trPkLat = pkLat; s_trPkAcc = pkAcc; s_trPkBrk = pkBrk; s_trPkHp = pkHp; s_trMarks = marks;
    s_traceSeq++;
}
void traceFail(uint16_t run) { s_trRun = run; s_trN = 0; s_trFail = true; s_traceSeq++; }

static const char* kChartName[4] = { "SUMMARY", "SPEED", "RPM", "G-G" };
static void drawRunList() {
    s_cFill = theme::kBg; s_cFill2 = theme::kBg; s_tileY = 0; s_tileH = theme::kScreenH;
    if (s_bandY == 0) txt("SETTINGS " DOT " RECORDINGS", theme::kMargin + 4, 11, TL_DATUM, FONT_LABEL, theme::kAmber);
    char b[40];
    if (s_runListN == 0) {
        txt(S.fsOk ? "NO RECORDINGS YET" : "STORAGE ERROR", theme::kScreenW / 2, 110, MC_DATUM, FONT_TITLE, theme::kLabel);
        txt("HOLD B ON ANY PAGE TO RECORD A RUN", theme::kScreenW / 2, 138, MC_DATUM, FONT_LABEL, theme::kLabel);
        return;
    }
    const int vis = 6, h = 27;
    int sel = shell::viewSel();
    int first = sel - (vis - 1); if (first < 0) first = 0;
    if (first > s_runListN - vis) first = s_runListN - vis > 0 ? s_runListN - vis : 0;
    for (int i = first; i < s_runListN && i < first + vis; i++) {
        int y = 31 + (i - first) * (h + 4);
        if (y > s_bandY + theme::kBandH || y + h < s_bandY) continue;
        bool on = i == sel;
        int x = theme::kMargin, w = theme::kScreenW - 2 * theme::kMargin;
        uint16_t top = on ? theme::kCoral : theme::kSurface, bot = on ? theme::kCoralDeep : theme::kSurfaceLo;
        tileBody(x, y, w, h, top, bot);
        s_cFill = top; s_cFill2 = bot; s_tileY = y; s_tileH = h;
        uint16_t ink = on ? theme::kInk : theme::kAmber, lab = on ? theme::kInk : theme::kLabel;
        snprintf(b, sizeof(b), "RUN %04u", (unsigned)s_runList[i]);
        txt(b, x + 10, y + h / 2 + 1, ML_DATUM, FONT_TEXT, ink);
        uint32_t smp = s_runBytes[i] > 16 ? (s_runBytes[i] - 16) / 28 : 0;
        float min = smp / 600.0f;                            // 10 Hz
        if (min < 1.0f) snprintf(b, sizeof(b), "%d S " DOT " %luK", (int)(smp / 10), (unsigned long)(s_runBytes[i] / 1024));
        else snprintf(b, sizeof(b), "%.1f MIN " DOT " %luK", min, (unsigned long)(s_runBytes[i] / 1024));
        txt(b, x + w - 10, y + h / 2, MR_DATUM, FONT_LABEL, lab);
    }
}
// one line chart across the plot box, 0 … top
static void chartLine(const float* v, int n, float top, int X0, int Y0, int X1, int Y1, uint16_t c) {
    float px = 0, py = 0;
    for (int i = 0; i < n; i++) {
        float x = X0 + (X1 - X0) * (n > 1 ? i / (float)(n - 1) : 0.0f);
        float y = Y1 - (Y1 - Y0) * clamp01(v[i] / top);
        if (i > 0) spr.drawWideLine(px, Y(py), x, Y(y), 2.0f, c, theme::kBg);
        px = x; py = y;
    }
}
static void drawRunCharts() {
    s_cFill = theme::kBg; s_cFill2 = theme::kBg; s_tileY = 0; s_tileH = theme::kScreenH;
    char b[48];
    int ch = shell::viewChart();
    if (s_bandY == 0) {
        snprintf(b, sizeof(b), "RUN %04u " DOT " %s", (unsigned)s_trRun, kChartName[ch]);
        txt(b, theme::kMargin + 4, 11, TL_DATUM, FONT_LABEL, theme::kAmber);
    }
    if (s_trFail || s_trN < 2) {
        txt(s_trFail ? "CAN'T READ THIS RUN" : "RUN TOO SHORT", theme::kScreenW / 2, 115, MC_DATUM, FONT_TITLE, theme::kLabel);
        return;
    }
    const int X0 = 40, Y0 = 36, X1 = theme::kScreenW - 12, Y1 = 196;
    uint16_t grid = theme::kWire;
    if (ch == 0) {                                           // SUMMARY: two columns of figures
        const char* lab[8] = { "TIME", "DISTANCE", "TOP SPEED", "PEAK RPM", "PEAK BHP", "CORNER G", "ACCEL G", "BRAKE G" };
        for (int i = 0; i < 8; i++) {
            int col_ = i / 4, row = i % 4;
            int x = 16 + col_ * 152, y = 44 + row * 40;
            switch (i) {
                case 0: if (s_trDur >= 60.0f) snprintf(b, sizeof(b), "%d:%02d", (int)(s_trDur / 60), (int)s_trDur % 60);
                        else snprintf(b, sizeof(b), "%d S", (int)s_trDur); break;
                case 1: snprintf(b, sizeof(b), "%.1f KM", s_trDist); break;
                case 2: snprintf(b, sizeof(b), "%d KM/H", (int)lroundf(s_trPkKmh)); break;
                case 3: snprintf(b, sizeof(b), "%d", (int)lroundf(s_trPkRpm)); break;
                case 4: snprintf(b, sizeof(b), "%d", (int)lroundf(s_trPkHp)); break;
                case 5: snprintf(b, sizeof(b), "%.2f", s_trPkLat); break;
                case 6: snprintf(b, sizeof(b), "%.2f", s_trPkAcc); break;
                default: snprintf(b, sizeof(b), "%.2f", s_trPkBrk); break;
            }
            txt(lab[i], x, y, TL_DATUM, FONT_LABEL, theme::kLabel);
            txt(b, x, y + 12, TL_DATUM, FONT_TITLE, theme::kAmber);
        }
        if (s_trMarks > 0) {
            snprintf(b, sizeof(b), "%d LAP MARKS", s_trMarks);
            txt(b, theme::kScreenW - 14, 204, BR_DATUM, FONT_LABEL, theme::kLabel);
        }
        return;
    }
    if (ch == 1 || ch == 2) {                                // SPEED / RPM over the run
        const float* v = ch == 1 ? s_trKmh : s_trRpm;
        float pk = ch == 1 ? s_trPkKmh : s_trPkRpm;
        float step = ch == 1 ? 20.0f : 1000.0f;
        float top = step * ceilf(fmaxf(pk, step) / step);
        for (int k = 0; k <= 4; k++) {
            int y = Y1 - (Y1 - Y0) * k / 4;
            if (y >= s_bandY && y < s_bandY + theme::kBandH) spr.drawFastHLine(X0, y - s_bandY, X1 - X0, grid);
            snprintf(b, sizeof(b), "%d", (int)lroundf(top * k / 4));
            txt(b, X0 - 6, y, MR_DATUM, FONT_LABEL, theme::kLabel);
        }
        chartLine(v, s_trN, top, X0, Y0, X1, Y1, ch == 1 ? theme::kOrange : theme::kRed);
        if (s_trDur >= 60.0f) snprintf(b, sizeof(b), "%s " DOT " PEAK %d " DOT " %d:%02d", ch == 1 ? "KM/H" : "RPM", (int)lroundf(pk), (int)(s_trDur / 60), (int)s_trDur % 60);
        else snprintf(b, sizeof(b), "%s " DOT " PEAK %d " DOT " %d S", ch == 1 ? "KM/H" : "RPM", (int)lroundf(pk), (int)s_trDur);
        txt(b, X1, 208, BR_DATUM, FONT_LABEL, theme::kLabel);
        return;
    }
    // G-G: every point lat (x) against long (y), your limit oval in red
    int cx = theme::kScreenW / 2, cy = (Y0 + Y1) / 2, R = (Y1 - Y0) / 2;
    float sc = R / 0.8f;                                     // ±0.8 g across the box
    if (cy >= s_bandY && cy < s_bandY + theme::kBandH) spr.drawFastHLine(cx - R, cy - s_bandY, 2 * R, grid);
    vrun(cx, cy - R, cy + R, grid);
    spr.drawEllipse(cx, Y(cy), (int)(vehicle::kGLimLat * sc), (int)(vehicle::kGLimAccel * sc), theme::kRedDim);
    spr.drawEllipse(cx, Y(cy), (int)(0.4f * sc), (int)(0.4f * sc), grid);
    for (int i = 0; i < s_trN; i++) {
        int x = cx + (int)lroundf(fmaxf(-0.8f, fminf(0.8f, s_trLat[i])) * sc);
        int y = cy - (int)lroundf(fmaxf(-0.8f, fminf(0.8f, s_trLon[i])) * sc);
        if (y + 2 < s_bandY || y - 1 >= s_bandY + theme::kBandH) continue;
        spr.fillRect(x - 1, y - 1 - s_bandY, 3, 3, theme::kOrange);
    }
    txt("ACCEL", cx, Y0 - 2, BC_DATUM, FONT_LABEL, theme::kLabel);
    txt("BRAKE", cx, Y1 + 12, BC_DATUM, FONT_LABEL, theme::kLabel);
    snprintf(b, sizeof(b), "L %.2f", s_trPkLat);
    txt(b, 16, cy, ML_DATUM, FONT_LABEL, theme::kLabel);
    txt("0.4 G RING", theme::kScreenW - 14, Y1 + 12, BR_DATUM, FONT_LABEL, theme::kLabel);
}
static void drawRunViewer() {
    spr.fillSprite(theme::kBg);
    if (shell::viewMode() == VIEW_LIST) drawRunList(); else drawRunCharts();
    s_alpha = 1.0f;
    drawLegend(1.0f);
    drawInfoBar();
}

// ── SETTINGS: the reel's list style — numbered rows, the selected one coral ──
static char s_rowBuf[40];
static char s_hdrBuf[48];
static const char* altHeader() {                             // SETTINGS · ALTITUDE sub-line
    if (!D.baroOk) snprintf(s_hdrBuf, sizeof(s_hdrBuf), "NO BAROMETER");
    else snprintf(s_hdrBuf, sizeof(s_hdrBuf), "NOW %s " DOT " REF %.1f HPA " DOT " %s", altText(s_alt), settings::seaLevelKpa() * 10.0f, slpTag());
    return s_hdrBuf;
}
static const char* rowValue(uint8_t r) {
    if (shell::rowLocked(r)) return "PARKED";
    switch (r) {
        case ROW_ALT:
            if (!D.baroOk) snprintf(s_rowBuf, sizeof(s_rowBuf), "NO BAROMETER");
            else snprintf(s_rowBuf, sizeof(s_rowBuf), "%s " DOT " %s", altText(s_alt), slpTag());
            break;
        case ROW_REC:
            if (R.active) snprintf(s_rowBuf, sizeof(s_rowBuf), "REC " DOT " RUN %d", (int)R.run);
            else if (S.fsOk) snprintf(s_rowBuf, sizeof(s_rowBuf), "%luK FREE", (unsigned long)S.freeKB);
            else snprintf(s_rowBuf, sizeof(s_rowBuf), "STORAGE ERROR");
            break;
        case ROW_DISP:  snprintf(s_rowBuf, sizeof(s_rowBuf), "BRIGHT %d/5", (int)settings::value(S_BRIGHT) + 1); break;
        case ROW_CAR:   snprintf(s_rowBuf, sizeof(s_rowBuf), "%s", S.imuId ? (S.fwdLearned ? "IMU OK" : "FWD LEARNING") : "IMU MISSING"); break;
        case ROW_SYS:   snprintf(s_rowBuf, sizeof(s_rowBuf), "V" FW_VERSION); break;
        case ROW_REMAP: snprintf(s_rowBuf, sizeof(s_rowBuf), "OFFLINE"); break;
        case ROW_HOME:  snprintf(s_rowBuf, sizeof(s_rowBuf), "SET %d M", (int)lroundf(settings::homeElevationM())); break;
        case ROW_TRIM:  snprintf(s_rowBuf, sizeof(s_rowBuf), "B +10 " DOT " HOLD -10"); break;
        case ROW_STD:   snprintf(s_rowBuf, sizeof(s_rowBuf), "%s", settings::value(S_SLP) ? "1013 HPA" : "IN USE"); break;
        case ROW_STORAGE:
            if (S.fsOk) snprintf(s_rowBuf, sizeof(s_rowBuf), "%luK " DOT " ~%d H " DOT " %d RUNS", (unsigned long)S.freeKB,
                                 (int)(S.freeKB * 1024UL / 1008000UL), (int)S.runs);       // 28 B × 10 Hz
            else snprintf(s_rowBuf, sizeof(s_rowBuf), "STORAGE ERROR");
            break;
        case ROW_LAP:
            if (R.active) snprintf(s_rowBuf, sizeof(s_rowBuf), "%d MARKED", (int)R.markers);
            else snprintf(s_rowBuf, sizeof(s_rowBuf), "WHILE RECORDING");
            break;
        case ROW_BRIGHT: return settings::valueText(S_BRIGHT);
        case ROW_LEDB:   return settings::valueText(S_LEDB);
        case ROW_HINTS:  return settings::valueText(S_HINTS);
        case ROW_AUTOON: return settings::valueText(S_AUTOON);
        case ROW_LEVEL:  snprintf(s_rowBuf, sizeof(s_rowBuf), "%s", S.imuId ? "HOLD STILL 2 S" : "IMU MISSING"); break;
        case ROW_GCUT:   return settings::valueText(S_GCUT);
        case ROW_RUNS:
            if (S.fsOk) snprintf(s_rowBuf, sizeof(s_rowBuf), "%d RUNS", (int)S.runs);
            else snprintf(s_rowBuf, sizeof(s_rowBuf), "STORAGE ERROR");
            break;
        case ROW_EXIT:   snprintf(s_rowBuf, sizeof(s_rowBuf), "A+B ALSO"); break;
        case ROW_CLRDTC: snprintf(s_rowBuf, sizeof(s_rowBuf), "%s", S.canBitrate ? "ECU MODE 04" : "NO ECU"); break;
        case ROW_TRIP:
            if (I.kmplTrip > 0.0f) snprintf(s_rowBuf, sizeof(s_rowBuf), "AVG %.1f KM/L", I.kmplTrip);
            else snprintf(s_rowBuf, sizeof(s_rowBuf), "AVG --");
            break;
        case ROW_ABOUT:
            if (shell::aboutPage() == 0) snprintf(s_rowBuf, sizeof(s_rowBuf), "V" FW_VERSION " " DOT " %s", __DATE__);
            else if (shell::aboutPage() == 1) {
                if (S.canBitrate) snprintf(s_rowBuf, sizeof(s_rowBuf), "ECU %luK %03X LIVE", (unsigned long)(S.canBitrate / 1000), S.canReqId);
                else snprintf(s_rowBuf, sizeof(s_rowBuf), "ECU NOT CONNECTED");
            } else snprintf(s_rowBuf, sizeof(s_rowBuf), "IMU %s " DOT " BARO %s", S.imuId ? (S.fwdLearned ? "LVL FWD" : "LVL") : "--",
                            S.baroId == 0x60 ? "BME280" : (S.baroId ? "BMP280" : "--"));
            break;
        case ROW_RESET: snprintf(s_rowBuf, sizeof(s_rowBuf), "KEEPS IMU + RUNS"); break;
        default: snprintf(s_rowBuf, sizeof(s_rowBuf), " "); break;
    }
    return s_rowBuf;
}
// everything the list shows, as numbers (the sim's strings don't hash per character)
static uint32_t settingsKey() {
    uint32_t k = mix(mix(mix(shell::section(), shell::selected()), shell::armed()), shell::parked());
    k = mix(k, shell::aboutPage());
    for (int i = 0; i < S_COUNT; i++) k = mix(k, settings::value(i));
    k = mix(k, D.baroOk); k = mix(k, (int32_t)lroundf(s_alt)); k = mix(k, R.active); k = mix(k, R.run); k = mix(k, R.markers);
    k = mix(k, S.freeKB / 4); k = mix(k, S.runs); k = mix(k, S.fsOk); k = mix(k, S.imuId); k = mix(k, S.fwdLearned);
    k = mix(k, S.canBitrate / 1000); k = mix(k, q(I.kmplTrip, 0.1f));
    if (shell::armed()) k = mix(k, (s_now - shell::armedMs()) / 100);
    k = mix(k, shell::viewMode()); k = mix(k, shell::viewSel()); k = mix(k, shell::viewChart());
    k = mix(k, s_runListSeq); k = mix(k, s_traceSeq);
    return k;
}
static bool menuAnimating() {
    int n = shell::rowCount(shell::section());
    return (s_now - s_menuMs) < (uint32_t)(theme::kMoveMs + n * theme::kStaggerMs + 50) ||   // +50: the
           (s_now - s_menuSelMs) < (uint32_t)theme::kLitBlendMs + 50;                     // final frame lands
}
// ── "HOW COOKED ARE YOU?" (lib/Shell: pull more than 2 g) ────────────────────
static const uint16_t kTickGreen = 0x3E4B;                   // #3CCB5A, the only green on this gauge
static bool     s_cookShown = false;
static uint32_t s_cookKey = 0;
static void cookedText(const char* s, int x, int y, uint8_t d, const uint8_t* f, uint16_t c, uint16_t bg) {
    s_cFill = bg; s_cFill2 = bg; s_tileY = 0; s_tileH = theme::kScreenH;
    txt(s, x, y, d, f, c);
}
static void drawCookedDialog() {
    spr.fillSprite(theme::kBg);
    const int X = 14, Yt = 26, W = theme::kScreenW - 28, H = theme::kScreenH - 52;
    tileBody(X, Yt, W, H, theme::kCoral, theme::kCoralDeep);
    char b[24];
    if (shell::cookedRatingJustSaved()) {                    // green tick + RATING SAVED
        float e = easeOutCubic((s_now - shell::cookedSavedMs()) / 350.0f);
        int cx = theme::kScreenW / 2, cy = Yt + 78;
        float t = 9.0f;
        // the tick draws itself: short leg, then the long one
        float a = clamp01(e * 2.0f), bb = clamp01(e * 2.0f - 1.0f);
        float x0 = cx - 34, y0 = cy, x1 = cx - 10, y1 = cy + 24, x2 = cx + 38, y2 = cy - 30;
        if (a > 0.0f)  spr.drawWideLine(x0, Y(y0), x0 + (x1 - x0) * a, Y(y0 + (y1 - y0) * a), t, kTickGreen, theme::kCoral);
        if (bb > 0.0f) spr.drawWideLine(x1, Y(y1), x1 + (x2 - x1) * bb, Y(y1 + (y2 - y1) * bb), t, kTickGreen, theme::kCoral);
        cookedText("RATING SAVED", cx, Yt + H - 46, MC_DATUM, FONT_TITLE, theme::kInk, theme::kCoralDeep);
        snprintf(b, sizeof(b), "%d / 10 COOKED", shell::cookedRating());
        cookedText(b, cx, Yt + H - 20, MC_DATUM, FONT_LABEL, theme::kCoralLabel, theme::kCoralDeep);
        return;
    }
    cookedText("HOW COOKED", theme::kScreenW / 2, Yt + 24, MC_DATUM, FONT_TITLE, theme::kInk, theme::kCoral);
    cookedText("ARE YOU?", theme::kScreenW / 2, Yt + 48, MC_DATUM, FONT_TITLE, theme::kInk, theme::kCoral);
    cookedText("PEAK G OVER 2.0. RATE IT 1-10", theme::kScreenW / 2, Yt + 70, MC_DATUM, FONT_LABEL, theme::kCoralLabel, theme::kCoral);
    // 1 … 10, the picked one filled
    const int n = 10, bw = 23, gap = 3, rowW = n * bw + (n - 1) * gap;
    int x0 = (theme::kScreenW - rowW) / 2, y0 = Yt + 92;
    for (int i = 1; i <= n; i++) {
        int x = x0 + (i - 1) * (bw + gap);
        bool on = i == shell::cookedRating();
        uint16_t bg = on ? theme::kInk : blend(theme::kCoral, theme::kCoralDeep, 0.5f);
        spr.fillRoundRect(x, Y(y0), bw, 30, 4, bg);
        snprintf(b, sizeof(b), "%d", i);
        cookedText(b, x + bw / 2, y0 + 15, MC_DATUM, FONT_VALUE, on ? theme::kCoral : theme::kInk, bg);
    }
    cookedText("B NEXT  " DOT "  HOLD B SAVE  " DOT "  A NOPE", theme::kScreenW / 2, Yt + H - 14, MC_DATUM, FONT_LABEL, theme::kInk, theme::kCoralDeep);
}

static void drawSettings() {
    if (shell::viewMode() != VIEW_NONE) { drawRunViewer(); return; }
    spr.fillSprite(theme::kBg);
    uint8_t sec = shell::section();
    // header (y 5–28): section title, the altitude reference on ALTITUDE; the chip sits on the right
    if (s_bandY == 0) {
        s_cFill = theme::kBg; s_cFill2 = theme::kBg; s_tileY = 0; s_tileH = 30;
        s_alpha = easeOutCubic((s_now - s_menuMs) / (float)theme::kMoveMs);
        txt(shell::sectionTitle(sec), theme::kMargin + 4, sec == SEC_ALT ? 6 : 11, TL_DATUM, FONT_LABEL, theme::kAmber);
        if (sec == SEC_ALT) txt(altHeader(), theme::kMargin + 4, 18, TL_DATUM, FONT_LABEL, theme::kLabel);
        s_alpha = 1.0f;
    }
    char num[4];
    int n = shell::rowCount(sec);
    const int vis = 6;                                       // rows on screen; the list scrolls past that
    int first = shell::selected() - (vis - 1); if (first < 0) first = 0;
    for (int r = first; r < n && r < first + vis; r++) {
        const int h = 27;
        int y = 31 + (r - first) * (h + 4);
        if (y > s_bandY + theme::kBandH || y + h < s_bandY) continue;
        float e = easeOutCubic(((int)(s_now - s_menuMs) - r * theme::kStaggerMs) / (float)theme::kMoveMs);
        if (e <= 0.0f) continue;
        uint8_t row = shell::rowAt(sec, r);
        bool arm = shell::armed() && r == shell::selected();
        bool locked = shell::rowLocked(row);
        int x = theme::kMargin + (int)((1.0f - e) * 24), w = theme::kScreenW - 2 * theme::kMargin;
        float sel = clamp01((s_now - s_menuSelMs) / (float)theme::kLitBlendMs);
        float on = r == s_menuSel ? sel : (r == s_menuPrevSel ? 1.0f - sel : 0.0f);
        uint16_t base = blend(theme::kSurface, theme::kBg, r * 0.07f);          // rows darken downward
        uint16_t hiT = arm ? theme::kRed : theme::kCoral, hiB = arm ? theme::kRedDim : theme::kCoralDeep;
        uint16_t top = blend(theme::kBg, blend(base, hiT, on), e);
        uint16_t bot = blend(theme::kBg, blend(base, hiB, on), e);
        tileBody(x, y, w, h, top, bot);
        s_cFill = top; s_cFill2 = bot; s_tileY = y; s_tileH = h; s_alpha = e;
        if (on > 0.5f) {
            s_bx = x; s_by = y; s_bw = w; s_bh = h;
            hatch(x + w / 2, y + 4, w / 2 - 6, h - 8, blend(bot, hiB, 0.35f));
            spr.setViewport(0, 0, theme::kScreenW, theme::kBandH, false);
        }
        uint16_t ink = blend(theme::kAmber, theme::kInk, on), lab = blend(theme::kLabel, theme::kInk, on);
        if (locked) { ink = blend(ink, top, 0.5f); lab = blend(lab, top, 0.5f); }
        snprintf(num, sizeof(num), "%02d", r + 1);
        txt(num, x + 10, y + h / 2, ML_DATUM, FONT_LABEL, lab);
        txt(shell::rowTitle(row), x + 34, y + h / 2 + 1, ML_DATUM, FONT_TEXT, ink);
        txt(arm ? "HOLD B" : rowValue(row), x + w - 10, y + h / 2, MR_DATUM, FONT_LABEL, lab);
        if (arm) {                                           // 3 s disarm bar on the row's bottom edge
            float left = 1.0f - clamp01((s_now - shell::armedMs()) / (float)kArmMs);
            int bw = (int)((w - 16) * left);
            if (bw > 0) spr.fillRect(x + 8, Y(y + h - 3), bw, 2, theme::kRedHot);
        }
    }
    s_alpha = 1.0f;
    drawLegend(1.0f);
    drawInfoBar();
}

void setStatus(const SysStatus& st) { S = st; }
void setRun(const RunView& r) { R = r; }
bool recording() { return R.active; }
bool baroValid() { return D.baroOk && s_altInit && isfinite(s_baroMean) && s_baroMean > 30.0f; }
float baroMeanKpa() { return s_baroMean; }
float altitudeM() { return s_alt; }
void legendPoke(uint32_t now) { s_legendMs = now; s_legendPoked = true; }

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
    backlight(0);                       // stays dark until the first frame is drawn
    s_litShown = settings::value(S_AUTOON) != 0;
    if (!s_litShown) {                  // AUTO START GAUGE off: dark from power-on
        tft.writecommand(0x28);         // DISPOFF
        tft.writecommand(0x10);         // SLPIN: the panel draws µA
    }
    spr.setColorDepth(16);
    spr.createSprite(theme::kScreenW, theme::kBandH);
    spr.setCallback(pixelUnder);
    for (int i = 0; i < V_COUNT; i++) s_v[i] = 0.0f;
    for (int k = 0; k < kGSeg; k++) s_gPeak[k] = 0.0f;
    for (int w = 0; w < W_COUNT; w++) for (int k = 0; k < kSpark; k++) s_spark[w][k] = 0.0f;
    s_preset = PRESET_DYNAMIC;
    s_brickCount = 0;
    rebuild(false);
}

// splash over → the gauge flies in. Also called by a button that lands in the gap between
// the splash's end and the next frame, so that press is never lost.
static void endSplash() {
    if (!s_splash) return;
    s_splash = false;
    if (!s_blLive) { s_blLive = true; backlight(dutyNow()); }   // skipped mid-fade
    s_preset = PRESET_DYNAMIC;
    collectNotes();
    s_brickCount = 0;                             // fresh fly-in after the splash
    rebuild(false);
    firstLegend(s_now);
}

void startSplash(uint32_t now) {
    if (!settings::value(S_AUTOON)) return;       // a dark boot has no splash
    s_splash = true; s_splashMs = now;
}
bool inSplash(uint32_t now) { return s_splash && (now - s_splashMs) < (uint32_t)theme::kSplashMs; }
void skipSplash(uint32_t now) { if (s_splash) s_splashMs = now - theme::kSplashMs; }   // any button

// A cycle: DYNAMIC → MORE → ENGINE → RECORD → DYNAMIC. REMAP (PRESET_RETUNE) is
// reached from SETTINGS only; A from there goes on to DYNAMIC.
void nextPreset(uint32_t now) {
    s_now = now;
    if (inSplash(now)) return;
    endSplash();
    if (I.topMsg < MSG_COUNT && I.topPrio >= 9) { toast("ALERT " DOT " B TO ACKNOWLEDGE", now); return; }
    s_preset = s_preset >= PRESET_RETUNE - 1 ? PRESET_DYNAMIC : s_preset + 1;
    rebuild(true);
    toast(presetName(s_preset), now);
}
void home(uint32_t now) {
    s_now = now;
    if (inSplash(now)) return;
    endSplash();
    if (s_preset == PRESET_DYNAMIC) return;       // already home: the chip says so
    s_preset = PRESET_DYNAMIC;
    rebuild(true);
    toast(presetName(s_preset), now);
}
void showPage(uint8_t p, uint32_t now) {
    s_now = now;
    if (inSplash(now)) return;
    endSplash();
    if (p >= PRESET_COUNT || p == s_preset) return;
    s_preset = p;
    rebuild(true);
    toast(presetName(p), now);
}
uint8_t preset() { return s_preset; }

void toast(const char* t, uint32_t now) {
    snprintf(s_toast, sizeof(s_toast), "%s", t);
    s_toastMs = now;
    s_toastDur = theme::kPresetToastMs;
}

static void prePass() {
    {   // noise gate: below ~0.05 g is idle/engine vibration. Soft knee 0.04-0.06 g so
        // real inputs above it are untouched and nothing snaps.
        // lateral G is valid from the IMU alone. Longitudinal has the hill taken out once the
        // grade is known (ECU speed); without it, it is shown raw and the card says NC GRADE
        float gl = D.latG, gn = I.gradeOk ? D.longG - I.gradePct / 100.0f : D.longG;
        s_gLatOnly = !I.gradeOk;
        float gm = sqrtf(gl * gl + gn * gn);
        // hard floor: under kGNoiseG it reads 0.00. No smoothing here: the G card follows the
        // IMU frame by frame (the sensor's own 44 Hz low-pass is the only filter).
        bool real = isfinite(gm) && gm >= settings::value(S_GCUT) * 0.01f;   // SETTINGS → CAR → G CUTOFF
        s_v[V_LAT]  = real && isfinite(gl) ? gl : 0.0f;
        s_v[V_LONG] = real && isfinite(gn) ? gn : 0.0f;
    }
    s_v[V_GRADE] = smoothTo(s_v[V_GRADE], I.gradePct, 0.30f);
    if (D.baroOk && isfinite(D.baroKpa) && D.baroKpa > 30.0f) {
        int32_t slp = settings::value(S_SLP);
        float a = settings::altitudeFor(D.baroKpa, settings::seaLevelKpa());
        if (!s_altInit) { s_alt = a; s_altRate = 0.0f; s_baroMean = D.baroKpa; s_slpSeen = slp; s_altInit = true; }
        if (slp != s_slpSeen) { s_slpSeen = slp; s_alt = a; s_altRate = 0.0f; }   // new reference: jump, no fake climb
        float prev = s_alt;
        s_alt = smoothTo(s_alt, a, 1.0f);                    // BMP280 noise is ~±0.5 m
        s_baroMean = smoothTo(s_baroMean, D.baroKpa, 1.0f);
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

// AUTO START GAUGE off: backlight 0, DISPOFF + SLPIN. GRAM keeps the last picture.
static void panelSleep() {
    backlight(0);
    s_blLive = false; s_blFadeMs = 0;
    tft.writecommand(0x28);             // DISPOFF
    tft.writecommand(0x10);             // SLPIN
}

void render(const TelemetryData& d, const InsightState& ins, uint32_t now) {
    s_abort = false;
    D = d; I = ins;
    s_dt = (now - s_lastNow) / 1000.0f;
    if (s_dt > 0.2f) s_dt = 0.2f;
    s_lastNow = now; s_now = now;

    // gauge power: shell decides (AUTO START GAUGE, peek, P9), the panel follows
    shell::tick(D, I, now);
    bool lit = shell::lit();
    revled::setDark(!lit);
    if (lit != s_litShown) {
        s_litShown = lit;
        if (!lit) panelSleep();
        else { tft.writecommand(0x11); s_waking = true; s_wakeMs = now; }   // SLPOUT; DISPON after 120 ms
    }
    if (!lit) return;                                  // dark: no drawing, no SPI
    if (s_waking) {
        if (now - s_wakeMs < 120) return;              // ILI9341: 120 ms after SLPOUT (non-blocking)
        tft.writecommand(0x29);                        // DISPON
        s_waking = false;
        s_altInit = false;                             // re-seed the smoothed values from live data
        s_splash = false;
        s_brickCount = 0;
        rebuild(false);                                // cards fly in; no splash, no LED sweep
        s_blLive = false; s_blFadeMs = 0;              // the backlight fades in over the first frame
        s_menuKey = 0;
        s_forceFull = true;
        firstLegend(now);
    }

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

    // SETTINGS (the model is in lib/Shell): open / close / section / row changes animate here
    bool open = shell::settingsOpen();
    if (open != s_setShown) {
        s_setShown = open;
        s_menuMs = s_menuSelMs = now;
        s_secShown = shell::section();
        s_menuSel = s_menuPrevSel = shell::selected();
        s_menuKey = 0;
        s_forceFull = true;
        if (!open) { s_brickCount = 0; rebuild(false); }   // cards fly back in
    }
    if (open) {
        if (shell::section() != s_secShown) {
            s_secShown = shell::section();
            s_menuMs = s_menuSelMs = now;
            s_menuSel = s_menuPrevSel = shell::selected();
        } else if (shell::selected() != s_menuSel) {
            s_menuPrevSel = s_menuSel; s_menuSel = shell::selected(); s_menuSelMs = now;
        }
        legendResolve();
        s_legendVis = true; s_legendOnMs = now;          // always on in SETTINGS
        uint32_t mk = mix(mix(settingsKey(), infoKey()), chipKey(1.0f));
        if (s_forceFull || menuAnimating() || mk != s_menuKey) {
            for (s_bandY = 0; s_bandY < theme::kScreenH; s_bandY += theme::kBandH) {
                if (s_abort) { s_forceFull = true; return; }   // a press is waiting
                drawSettings();
                spr.pushSprite(0, s_bandY);
            }
        }
        s_menuKey = mk;
        s_forceFull = false;
        backlightService(now);
        return;
    }

    // HOW COOKED ARE YOU? over everything else until answered (and its green tick)
    bool cook = shell::cookedDialogOpen() || shell::cookedRatingJustSaved();
    if (cook != s_cookShown) {
        s_cookShown = cook; s_cookKey = 0; s_forceFull = true;
        if (!cook) { s_brickCount = 0; rebuild(false); }    // cards fly back in
    }
    if (cook) {
        uint32_t ck = mix(mix(shell::cookedRating(), shell::cookedDialogOpen()),
                          shell::cookedRatingJustSaved() ? (int32_t)((now - shell::cookedSavedMs()) / 30) : -1);
        if (s_forceFull || ck != s_cookKey) {
            for (s_bandY = 0; s_bandY < theme::kScreenH; s_bandY += theme::kBandH) {
                if (s_abort) { s_forceFull = true; return; }
                drawCookedDialog();
                spr.pushSprite(0, s_bandY);
            }
        }
        s_cookKey = ck; s_forceFull = false;
        backlightService(now);
        return;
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
    // legend chip: its own key; a change re-pushes band 0 under it (the card beneath is redrawn first)
    legendResolve();
    float la = legendAlpha();
    uint32_t ck = chipKey(la);
    bool chipDirty = ck != s_chipKey;
    s_chipKey = ck;

    for (s_bandY = 0; s_bandY < theme::kScreenH; s_bandY += theme::kBandH) {
        if (s_abort) { s_forceFull = true; s_chipKey = 0; return; }   // a press is waiting: redraw everything next pass
        int x0 = theme::kScreenW, x1 = 0;
        if (full) { x0 = 0; x1 = theme::kScreenW; }
        for (int i = 0; i < s_brickCount && !full; i++) {
            if (!s_dirty[i]) continue;
            if (s_bricks[i].y < s_bandY + theme::kBandH && s_bricks[i].y + s_bricks[i].h > s_bandY) {
                if ((int)s_bricks[i].x < x0) x0 = (int)s_bricks[i].x;
                if ((int)(s_bricks[i].x + s_bricks[i].w) > x1) x1 = (int)(s_bricks[i].x + s_bricks[i].w);
            }
        }
        if (chipDirty && s_bandY == 0) { if (x0 > kChipX - 8) x0 = kChipX - 8; x1 = theme::kScreenW; }
        if (infoDirty && s_bandY + theme::kBandH > theme::kScreenH - theme::kInfoBarH) { x0 = 0; x1 = theme::kScreenW; }
        if (x1 <= x0) continue;
        if (x0 < 0) x0 = 0;
        if (x1 > theme::kScreenW) x1 = theme::kScreenW;
        spr.fillSprite(theme::kBg);
        if (exiting) for (int i = 0; i < s_oldCount; i++) drawExit(i);
        for (int i = 0; i < s_brickCount; i++) drawBrick(i);
        drawInfoBar();
        drawLegend(la);
        if (x0 == 0 && x1 == theme::kScreenW) spr.pushSprite(0, s_bandY);
        else spr.pushSprite(x0, s_bandY, x0, 0, x1 - x0, theme::kBandH);
    }
    s_forceFull = anyMoving;
    backlightService(now);
}

}  // namespace ui
