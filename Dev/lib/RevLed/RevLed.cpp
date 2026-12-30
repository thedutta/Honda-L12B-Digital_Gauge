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
    s_dark = !settings::value(S_AUTOON);       // AUTO START GAUGE off: no sweep, dark from the first frame
    s_noStartup = s_dark || (settings::value(S_BOOTANIM) != BOOT_DUTTA && settings::value(S_BOOTANIM) != BOOT_SYNC
                                && settings::value(S_BOOTANIM) != BOOT_HSYNC);  // the sweep belongs to "dutta" (HONDA SYNC plays it too)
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
static int s_holdMs = theme::kSplashHoldMs;   // the splash's word hold (DUTTA SYNC: until the head unit dives)
void syncStartup(uint32_t splashMs, int holdMs) { s_bootMs = splashMs; s_waitSync = false; s_holdMs = holdMs; }   // the splash drew its first frame
void replayStartup(uint32_t nowMs, bool sweep) {   // TEST BOOT SCREEN: the sweep again, waiting for the splash's first frame
    s_bootMs = nowMs; s_waitSync = sweep; s_noStartup = !sweep; s_calm = false;
}
void setDark(bool d) { s_dark = d; }
bool dark() { return s_dark; }
bool calm() { return s_calm; }

// The rev bar (see vehicle_profile.h): LEDs 1-7 step on to the shift point, each a fixed colour
// (1-3 green, 4-5 yellow, 6-7 orange); at the shift point all 8 go solid red at full brightness;
// late, they flash red/blue. `rpm` here is the predicted rpm. Returns whether LED8 is lit.
static const uint8_t kStage[7][3] = { {0, 255, 40}, {0, 255, 40}, {0, 255, 40},
                                      {255, 150, 0}, {255, 150, 0}, {255, 60, 0}, {255, 25, 0} };
static const uint8_t kLateBlue[3] = {0, 0, 255};
enum { SH_NONE = 0, SH_RED, SH_LATE };
static int s_barN = 0;   // LEDs lit last frame (hysteresis)
static int barCount(float r, float from, float step) { return r < from ? 0 : (int)((r - from) / step) + 1; }
static bool bar(float rpm, float shiftRpm, int shift, uint32_t now, bool hyst) {
    const int n = WS2812_COUNT;
    if (shift != SH_NONE) {                                  // shift now: the whole bar, full brightness
        if (hyst) s_cap = 1.0f;                              // driving: full brightness (the boot blip keeps the setting)
        s_barN = n;
        uint32_t periodMs = (uint32_t)(1000.0f / vehicle::kShiftFlashHz + 0.5f);
        bool second = (now % periodMs) >= periodMs / 2;
        for (int i = 0; i < n; i++) put(i, shift == SH_LATE && second ? kLateBlue : kRed, 1.0f);
        return true;
    }
    float from = vehicle::kLedBarFromRpm * shiftRpm / (float)vehicle::kShiftFlashRpm;   // cold: scales with S
    float step = (shiftRpm - from) / (n - 1);
    if (step < 50.0f) step = 50.0f;
    int up = barCount(rpm, from, step), dn = barCount(rpm + vehicle::kLedBarHystRpm, from, step);
    if (!hyst) s_barN = up;
    else if (up > s_barN) s_barN = up;
    else if (dn < s_barN) s_barN = dn;
    if (s_barN > n - 1) s_barN = n - 1;                      // LED8 only ever lights as part of "shift"
    for (int i = 0; i < n - 1; i++) put(i, kStage[i], i < s_barN ? (i < 3 ? 0.75f : 1.0f) : 0.0f);
    put(n - 1, kRed, 0.0f);
    return false;
}

// rpm/s from the last few OBD readings (least squares), rising only, for the bar's lead
static const int kRateN = 4;
static float    s_rRpm[kRateN];
static uint32_t s_rMs[kRateN];
static int      s_rHead = 0, s_rCount = 0;
static float    s_rLast = -1.0f;
static float rpmRate(float rpm, uint32_t now) {
    if (rpm != s_rLast) {                                    // a new reading (the bar runs faster than OBD)
        s_rLast = rpm;
        s_rRpm[s_rHead] = rpm; s_rMs[s_rHead] = now;
        s_rHead = (s_rHead + 1) % kRateN;
        if (s_rCount < kRateN) s_rCount++;
    }
    if (s_rCount < 3) return 0.0f;
    int newest = (s_rHead - 1 + kRateN) % kRateN;
    if (now - s_rMs[newest] > 150) return 0.0f;              // stale: no lead
    float mt = 0.0f, mr = 0.0f;
    for (int k = 0; k < s_rCount; k++) { mt += (float)(int32_t)(s_rMs[k] - s_rMs[newest]); mr += s_rRpm[k]; }
    mt /= s_rCount; mr /= s_rCount;
    float num = 0.0f, den = 0.0f;
    for (int k = 0; k < s_rCount; k++) {
        float dt = (float)(int32_t)(s_rMs[k] - s_rMs[newest]) - mt;
        num += dt * (s_rRpm[k] - mr); den += dt * dt;
    }
    if (den < 1.0f) return 0.0f;
    float r = num / den * 1000.0f;                           // rpm per second
    if (!(r >= 300.0f)) return 0.0f;                         // falling, flat, noise or NaN: never lead
    return r > 5000.0f ? 5000.0f : r;
}

// shift state: red from predicted S, held >= kShiftHoldMs, cleared at once by a shift
static int      s_shift = SH_NONE;
static uint32_t s_redMs = 0;
static float    s_redPeak = 0.0f;
static int shiftState(float rpm, float pred, float S, uint32_t now) {
    bool want = pred >= S;
    if (want && s_shift == SH_NONE) { s_shift = SH_RED; s_redMs = now; s_redPeak = rpm; }
    if (s_shift != SH_NONE) {
        if (rpm > s_redPeak) s_redPeak = rpm;
        bool shifted = rpm < s_redPeak - vehicle::kShiftDropRpm;
        bool fell = !want && pred < S - vehicle::kLedBarHystRpm && now - s_redMs >= (uint32_t)vehicle::kShiftHoldMs;
        if (shifted || fell) s_shift = SH_NONE;
        else if (rpm >= S + vehicle::kShiftLateRpm || now - s_redMs > (uint32_t)vehicle::kShiftLateMs) s_shift = SH_LATE;
    }
    return s_shift;
}

// In step with the "dutta" splash (same start, same theme:: timings):
//  assemble  the rev blip climbs 3k -> full bar as the particles fly in, red flash as the word lands
//  hold      revs drop back, then the calm white glow holds while the word holds
//  dive      white splits from the centre outward with orange edges, like the t's flying apart, and fades
static const uint8_t kCalmWhite[3] = {255, 178, 92};   // warmer than kWarm: less green and blue
static const uint8_t kSplitOrange[3] = {255, 100, 10};
static bool startup(uint32_t now) {
    if (s_noStartup) return false;
    if (s_waitSync) {                                        // dark until the particles start (fallback: DUTTA SYNC wait + 5 s)
        if (now - s_bootMs < (uint32_t)(theme::kSyncFadeAtMs + theme::kSyncFadeMs + 5000)) return true;
        s_waitSync = false; s_bootMs = now;
    }
    int t = (int)(now - s_bootMs);
    const int tLand = theme::kSplashAsmMs, tZoom = tLand + s_holdMs, total = tZoom + theme::kSplashZoomMs;
    const int kRevStart = 225, kRedHold = 375, kRevDown = 675, kWhiteIn = 600;   // 1.5x slower with the swirl (v1.0.19)
    if (t >= total) return false;
    // brightness follows the backlight's ramp (Ui: 150 ms dark, then duty x f^2.2 over 3.75 s). The LED
    // level is perceived (L*), which is already about a gamma-2.2 curve, so f itself matches
    float ramp = clamp01((t - 150) / 3750.0f);
    s_cap *= ramp;
    if (t < kRevStart) return true;                          // dark for a moment
    const int tTop = tLand - kRedHold / 2, tDown = tTop + kRedHold, tWhite = tDown + kRevDown;
    if (t < tWhite) {                                        // the rev blip: up with the particles, red on landing, back down
        float e = t < tTop ? (float)(t - kRevStart) / (tTop - kRevStart) : (t < tDown ? 1.0f : 1.0f - (float)(t - tDown) / kRevDown);
        e = e * e * (3.0f - 2.0f * e);
        float rpm = vehicle::kLedBarFromRpm + e * (vehicle::kShiftFlashRpm + 200 - vehicle::kLedBarFromRpm);
        bool red = rpm >= vehicle::kShiftFlashRpm;
        if (red) s_cap = ramp;                              // redline: full brightness, like a real shift (still on the ramp)
        bar(rpm, (float)vehicle::kShiftFlashRpm, red ? SH_RED : SH_NONE, now, false);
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
    float pred = d.rpm + rpmRate(d.rpm, now) * (vehicle::kShiftLeadMs / 1000.0f);
    bool lit8 = bar(pred, ins.shiftRpm, shiftState(d.rpm, pred, ins.shiftRpm, now), now, true);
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
