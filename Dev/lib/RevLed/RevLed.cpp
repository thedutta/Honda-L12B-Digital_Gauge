#include "RevLed.h"
#include "theme.h"
#include "Settings.h"
#include "config.h"
#include "vehicle_profile.h"
#include <Arduino.h>
#include "Ws2812.h"
#include <math.h>

namespace revled {

// Base colours at full scale (PWM ratios). Warm white = 5000 K from docs/LED_COLOR.md.
static const uint8_t kWarm[3]   = {255, 220, 143};
static const uint8_t kGreen[3]  = {0, 255, 40};
static const uint8_t kYellow[3] = {255, 150, 0};
static const uint8_t kRed[3]    = {255, 0, 0};
static const uint8_t kBlue[3]   = {20, 110, 255};   // cold: a saturated blue, a touch of teal (was a pale {80,190,220})


// ── WS2812 output: lib/RevLed/Ws2812.cpp (hardware only; the sim stubs it) ──
static uint8_t  s_wsBuf[WS2812_COUNT * 3];
static void wsShow(const uint8_t frame[][3]) {
    for (int i = 0; i < WS2812_COUNT; i++) { s_wsBuf[3 * i] = frame[i][1]; s_wsBuf[3 * i + 1] = frame[i][0]; s_wsBuf[3 * i + 2] = frame[i][2]; }
    ws2812Send(s_wsBuf, WS2812_COUNT * 3);
}
static void wsSolid(int n, uint8_t r, uint8_t g, uint8_t b) {
    for (int i = 0; i < WS2812_COUNT; i++) { bool on = i < n; s_wsBuf[3 * i] = on ? g : 0; s_wsBuf[3 * i + 1] = on ? r : 0; s_wsBuf[3 * i + 2] = on ? b : 0; }
    ws2812Send(s_wsBuf, WS2812_COUNT * 3);
}
static bool     s_waitSync = false;   // startup sweep waits for ui's first splash frame
static uint32_t s_bootMs = 0, s_lastMs = 0, s_lastSpiritedMs = 0, s_testUntil = 0;
static bool     s_calm = false;
static bool     s_dark = false, s_noStartup = false;
static float    s_cap = LED_MAX_PERCEIVED;   // LED BRIGHTNESS, read once per frame
static uint8_t  s_mode = LED_STARTUP;
static float    s_cur[WS2812_COUNT][3];   // smoothed linear output 0..255
static float    s_tgt[WS2812_COUNT][3];

static float clamp01(float x) { return x < 0.0f ? 0.0f : (x > 1.0f ? 1.0f : x); }
static float easeInOut(float t) { t = clamp01(t); return t < 0.5f ? 4.0f * t * t * t : 1.0f - powf(-2.0f * t + 2.0f, 3.0f) / 2.0f; }

// perceived 0..1 (CIE L*) → linear 0..1
static float lstarToY(float p) {
    float L = p * 100.0f;
    return L > 8.0f ? powf((L + 16.0f) / 116.0f, 3.0f) : L / 903.3f;
}

// set LED i to colour at perceived level p (0..1 of the allowed maximum)
static void put(int i, const uint8_t* col, float p) {
    float y = lstarToY(clamp01(p) * s_cap);
    s_tgt[i][0] = y * col[0];
    s_tgt[i][1] = y * col[1];
    s_tgt[i][2] = y * col[2];
}
static void clearTgt() {
    for (int i = 0; i < WS2812_COUNT; i++) { s_tgt[i][0] = 0; s_tgt[i][1] = 0; s_tgt[i][2] = 0; }
}

void begin(uint32_t nowMs) {
    ws2812Init();               // all dimming happens in perceived space here
    wsSolid(0, 0, 0, 0);
    s_bootMs = nowMs; s_lastMs = nowMs; s_lastSpiritedMs = nowMs;
    s_calm = false; s_mode = LED_STARTUP;
    s_waitSync = true;                         // the splash starts the sweep with its first frame
    s_noStartup = !settings::value(S_AUTOON);  // AUTO START GAUGE off: no sweep, dark from the first frame
    s_dark = s_noStartup;
    if (s_dark) s_mode = LED_DARK;
    for (int i = 0; i < WS2812_COUNT; i++) for (int c = 0; c < 3; c++) { s_cur[i][c] = 0; s_tgt[i][c] = 0; }
}

void test(uint32_t nowMs) { s_testUntil = nowMs + 8000; }

void mark(int n) {
    static bool started = false;
    if (!started) { ws2812Init(); started = true; }
    wsSolid(n, 30, 0, 30);
}

uint8_t mode() { return s_mode; }
void syncStartup(uint32_t splashMs) { s_bootMs = splashMs; s_waitSync = false; }   // the splash drew its first frame
void setDark(bool d) { s_dark = d; }
bool dark() { return s_dark; }
bool calm() { return s_calm; }

// The rev bar: LEDs fully on or off, one step each from kLedBarFromRpm to the shift point;
// every lit LED shares its zone's colour (LEDs 1-3 green, 4-6 yellow, 7-8 red); all 8 flash
// red at 8 Hz from the shift point. Returns whether LED8 is lit.
static int s_barN = 0;   // LEDs lit last frame (hysteresis)
static uint8_t s_barCol[3];   // the bar's shared colour this frame
static void barColour(const uint8_t* a, const uint8_t* b, float t) {
    t = clamp01(t);
    for (int c = 0; c < 3; c++) s_barCol[c] = (uint8_t)(a[c] + (b[c] - a[c]) * t + 0.5f);
}
static int barCount(float r, float from, float step) { return r < from ? 0 : (int)((r - from) / step) + 1; }
static bool bar(float rpm, float shiftRpm, uint32_t now, bool hyst) {
    const int n = WS2812_COUNT;
    float from = (float)vehicle::kLedBarFromRpm;
    float step = (shiftRpm - from) / n;
    if (step < 50.0f) step = 50.0f;
    int up = barCount(rpm, from, step), dn = barCount(rpm + vehicle::kLedBarHystRpm, from, step);
    if (!hyst) s_barN = up;
    else if (up > s_barN) s_barN = up;
    else if (dn < s_barN) s_barN = dn;
    if (s_barN > n) s_barN = n;

    // zones by LED: 1-3 green, 4-6 yellow, 7-8 red; blend in over the half step before each zone
    float yAt = from + vehicle::kLedGreenLeds * step;
    float rAt = from + (vehicle::kLedGreenLeds + vehicle::kLedYellowLeds) * step;
    float bw  = vehicle::kLedBlendSteps * step;
    if (rpm <= yAt - bw)      barColour(kGreen, kGreen, 0.0f);
    else if (rpm < yAt)       barColour(kGreen, kYellow, (rpm - (yAt - bw)) / bw);
    else if (rpm <= rAt - bw) barColour(kYellow, kYellow, 0.0f);
    else                      barColour(kYellow, kRed, (rpm - (rAt - bw)) / bw);

    uint32_t periodMs = (uint32_t)(1000.0f / vehicle::kShiftFlashHz);
    bool flash = rpm >= shiftRpm, flashOn = (now % periodMs) < periodMs / 2;
    for (int i = 0; i < n; i++) {
        bool on = flash ? flashOn : i < s_barN;
        put(i, flash ? kRed : s_barCol, on ? 1.0f : 0.0f);
    }
    return flash ? flashOn : s_barN >= n;
}

// In step with the "dutta" splash (same start, same theme:: timings):
//  assemble  the rev blip climbs 3k -> full bar as the particles fly in, red flash as the word lands
//  hold      revs drop back, then the calm white glow holds while the word holds
//  dive      white splits from the centre outward with orange edges, like the t's flying apart, and fades
static const uint8_t kCalmWhite[3] = {255, 178, 92};   // warmer than kWarm: less green and blue
static const uint8_t kSplitOrange[3] = {255, 100, 10};
static bool startup(uint32_t now) {
    if (s_noStartup) return false;
    if (s_waitSync) {                                        // dark until the splash's first frame (5 s fallback)
        if (now - s_bootMs < 5000) return true;
        s_waitSync = false; s_bootMs = now;
    }
    int t = (int)(now - s_bootMs);
    const int tLand = theme::kSplashAsmMs, tZoom = tLand + theme::kSplashHoldMs, total = theme::kSplashMs;
    const int kRevStart = 225, kRedHold = 375, kRevDown = 675, kWhiteIn = 600;   // 1.5x slower with the swirl (v1.0.19)
    if (t >= total) return false;
    if (t < kRevStart) return true;                          // dark for a moment
    const int tTop = tLand - kRedHold / 2, tDown = tTop + kRedHold, tWhite = tDown + kRevDown;
    if (t < tWhite) {                                        // the rev blip: up with the particles, red on landing, back down
        float e = t < tTop ? (float)(t - kRevStart) / (tTop - kRevStart) : (t < tDown ? 1.0f : 1.0f - (float)(t - tDown) / kRevDown);
        e = e * e * (3.0f - 2.0f * e);
        float rpm = vehicle::kLedBarFromRpm + e * (vehicle::kShiftFlashRpm + 200 - vehicle::kLedBarFromRpm);
        bar(rpm, (float)vehicle::kShiftFlashRpm, now, false);
        return true;
    }
    if (t < tZoom) {                                         // calm white, held with the word
        float p = easeInOut((float)(t - tWhite) / kWhiteIn);
        for (int i = 0; i < WS2812_COUNT; i++) put(i, kCalmWhite, 0.8f * p);
        return true;
    }
    float z = clamp01((float)(t - tZoom) / theme::kSplashZoomMs);
    float gap = z * z * (WS2812_COUNT * 0.5f + 0.5f);      // dark centre widening
    for (int i = 0; i < WS2812_COUNT; i++) {
        float d = fabsf(i - (WS2812_COUNT - 1) * 0.5f);
        if (d < gap) { put(i, kCalmWhite, 0.0f); continue; }
        bool edge = d < gap + 1.0f;                          // the LED at the split glows orange
        put(i, edge ? kSplitOrange : kCalmWhite, 0.8f * (1.0f - z * z));
    }
    return true;
}

// 1 = fully cold (LED8 teal) … 0 = warm
static float coldness(const TelemetryData& d) {
    return 1.0f - clamp01((d.coolantC - vehicle::kColdBlueFullC) / (vehicle::kColdBlueOffC - vehicle::kColdBlueFullC));
}

static void normalBar(const TelemetryData& d, const InsightState& ins, uint32_t now) {
    bool lit8 = bar(d.rpm, ins.shiftRpm, now, true);
    // cold: LED8 glows blue while the bar has not reached it
    float blue = coldness(d);
    if (ins.running && blue > 0.0f && !lit8) put(WS2812_COUNT - 1, kBlue, 0.6f * blue);
}

void compute(const TelemetryData& d, const InsightState& ins, uint32_t now, uint8_t out[][3]) {
    float dt = (now - s_lastMs) / 1000.0f;
    s_lastMs = now;
    clearTgt();
    bool snap = false;   // flashing must not be smoothed
    int lv = settings::value(S_LEDB);
    s_cap = lv <= LEDB_LOW ? 0.30f : (lv == LEDB_MID ? 0.45f : LED_MAX_PERCEIVED);

    // calm-mode bookkeeping runs regardless of what is shown
    if (d.rpm > vehicle::kCalmSpiritedRpm && !s_calm) s_lastSpiritedMs = now;
    if (!s_calm && (now - s_lastSpiritedMs) / 1000.0f > vehicle::kCalmAfterS) s_calm = true;
    if (s_calm && (d.rpm >= vehicle::kCalmWakeRpm || d.throttlePct >= vehicle::kCalmWakeThrottle)) {
        s_calm = false; s_lastSpiritedMs = now;
    }

    if (s_dark) {                             // gauge dark: all off, at once (a P9 lights it: see Shell)
        s_mode = LED_DARK;
        s_noStartup = true;                   // a peek never replays the sweep
    } else if ((int32_t)(s_testUntil - now) > 0) {   // bench test: 2 s each of R, G, B, W on every LED
        static const uint8_t kTest[4][3] = {{255, 0, 0}, {0, 255, 0}, {0, 0, 255}, {255, 255, 255}};
        int phase = (int)((8000 - (s_testUntil - now)) / 2000);
        if (phase > 3) phase = 3;
        for (int i = 0; i < WS2812_COUNT; i++) put(i, kTest[phase], 0.8f);
        s_mode = LED_STARTUP;   // unsmoothed
    } else if (startup(now)) {
        s_mode = LED_STARTUP;
    } else if (ins.critActive) {   // ack hides the text, not the alert
        s_mode = LED_ALERT;
        float p = 0.25f + 0.75f * (0.5f + 0.5f * sinf(now * 0.001f * 2.0f * PI * 1.5f));
        for (int i = 0; i < WS2812_COUNT; i++) put(i, kRed, p);
    } else if (!ins.running || !ins.live) {   // stale ECU data: the bar never shows old rpm
        s_mode = LED_OFF;
    } else if (s_calm) {
        s_mode = LED_CALM;   // bar fades away; LED8 still says "cold" if it is
        float blue = coldness(d);
        if (blue > 0.0f) put(WS2812_COUNT - 1, kBlue, 0.6f * blue);
    } else {
        s_mode = LED_NORMAL;
        normalBar(d, ins, now);
        snap = d.rpm >= ins.shiftRpm;
    }

    // the rev bar is binary: every LED is on or off at once, no smoothing. Only the calm fade
    // (the bar easing away after a quiet stretch) is smoothed, ~400 ms.
    (void)snap;
    float k = clamp01(dt / 0.4f);
    for (int i = 0; i < WS2812_COUNT; i++) {
        for (int c = 0; c < 3; c++) {
            if (s_mode != LED_CALM) s_cur[i][c] = s_tgt[i][c];
            else s_cur[i][c] += (s_tgt[i][c] - s_cur[i][c]) * k;
            float v = s_cur[i][c] + 0.5f;
            out[i][c] = v > 255.0f ? 255 : (uint8_t)v;
        }
    }
}

void show(const uint8_t frame[][3]) {
    wsShow(frame);
}

}  // namespace revled
