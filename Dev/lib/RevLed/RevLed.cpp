#include "RevLed.h"
#include "config.h"
#include "vehicle_profile.h"
#include <Arduino.h>
#include <Adafruit_NeoPixel.h>
#include <math.h>

namespace revled {

// Base colours at full scale (PWM ratios). Warm white = 5000 K from docs/LED_COLOR.md.
static const uint8_t kWarm[3]   = {255, 220, 143};
static const uint8_t kGreen[3]  = {0, 255, 40};
static const uint8_t kYellow[3] = {255, 150, 0};
static const uint8_t kRed[3]    = {255, 0, 0};
static const uint8_t kBlue[3]   = {80, 190, 220};   // cold: pale teal-blue (was {30,80,255}; paler, nudged toward teal)

// Startup sweep timings (ms)
// rev 3k → full bar (green, yellow, red flash at the top), all LEDs cross-fade to warm white, then fade out
static const int kDelayMs = 150, kRevMs = 1100, kRedHoldMs = 375, kToWhiteMs = 450, kWhiteHoldMs = 250, kOutMs = 700;

static Adafruit_NeoPixel strip(WS2812_COUNT, PIN_WS2812_DIN, NEO_GRB + NEO_KHZ800);
static uint32_t s_bootMs = 0, s_lastMs = 0, s_lastSpiritedMs = 0, s_testUntil = 0;
static bool     s_calm = false;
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
    float y = lstarToY(clamp01(p) * LED_MAX_PERCEIVED);
    s_tgt[i][0] = y * col[0];
    s_tgt[i][1] = y * col[1];
    s_tgt[i][2] = y * col[2];
}
static void clearTgt() {
    for (int i = 0; i < WS2812_COUNT; i++) { s_tgt[i][0] = 0; s_tgt[i][1] = 0; s_tgt[i][2] = 0; }
}

void begin(uint32_t nowMs) {
    strip.begin();
    strip.setBrightness(255);   // all dimming happens in perceived space here
    strip.clear();
    strip.show();
    s_bootMs = nowMs; s_lastMs = nowMs; s_lastSpiritedMs = nowMs;
    s_calm = false; s_mode = LED_STARTUP;
    for (int i = 0; i < WS2812_COUNT; i++) for (int c = 0; c < 3; c++) { s_cur[i][c] = 0; s_tgt[i][c] = 0; }
}

void test(uint32_t nowMs) { s_testUntil = nowMs + 8000; }

void mark(int n) {
    static bool started = false;
    if (!started) { strip.begin(); started = true; }
    strip.clear();
    for (int i = 0; i < n && i < WS2812_COUNT; i++) strip.setPixelColor(i, 30, 0, 30);
    strip.show();
}

uint8_t mode() { return s_mode; }
bool calm() { return s_calm; }

static bool startup(uint32_t now) {
    int t = (int)(now - s_bootMs) - kDelayMs;
    const int tRed = kRevMs, tWhite = tRed + kRedHoldMs, tHold = tWhite + kToWhiteMs,
              tOut = tHold + kWhiteHoldMs, total = tOut + kOutMs;
    if (t >= total) return false;
    if (t < 0) return true;                                  // dark for a moment
    uint32_t periodMs = (uint32_t)(1000.0f / vehicle::kShiftFlashHz);
    bool flashOn = (now % periodMs) < periodMs / 2;
    if (t < tWhite) {                                        // a blip of revs: 3k → full bar, like the real one
        float e = t < tRed ? (float)t / kRevMs : 1.0f;
        e = e * e * (3.0f - 2.0f * e);                       // eased: slow off idle, slows into the top
        float rpm = vehicle::kLedBarFromRpm + e * (vehicle::kLedBarToRpm - vehicle::kLedBarFromRpm);
        const uint8_t* col = rpm >= vehicle::kShiftFlashRpm ? kRed : (rpm >= vehicle::kPowerBandRpm ? kYellow : kGreen);
        bool off = col == kRed && !flashOn;
        float lit = (rpm - vehicle::kLedBarFromRpm) * vehicle::kLedBarLeds /
                    (float)(vehicle::kLedBarToRpm - vehicle::kLedBarFromRpm);
        for (int i = 0; i < vehicle::kLedBarLeds; i++) put(i, col, off ? 0.0f : clamp01(lit - i));
        return true;
    }
    // every LED: red → warm white, hold, fade to dark
    float w = t < tHold ? easeInOut((float)(t - tWhite) / kToWhiteMs) : 1.0f;
    float p = t < tOut ? 1.0f : 1.0f - easeInOut((float)(t - tOut) / kOutMs);
    for (int i = 0; i < WS2812_COUNT; i++) {
        uint8_t c[3];
        for (int k = 0; k < 3; k++) c[k] = (uint8_t)(kRed[k] + (kWarm[k] - kRed[k]) * w);
        float pi = i < vehicle::kLedBarLeds ? p : p * w;     // LED8 joins in as it turns white
        put(i, c, pi);
    }
    return true;
}

// 1 = fully cold (LED8 teal) … 0 = warm
static float coldness(const TelemetryData& d) {
    return 1.0f - clamp01((d.coolantC - vehicle::kColdBlueFullC) / (vehicle::kColdBlueOffC - vehicle::kColdBlueFullC));
}

static void normalBar(const TelemetryData& d, const InsightState& ins, uint32_t now) {
    const uint8_t* col = kGreen;
    bool flash = false;
    if (d.rpm >= ins.shiftRpm)                    { col = kRed; flash = true; }
    else if (d.rpm >= vehicle::kPowerBandRpm)     col = kYellow;

    // 8 Hz square flash: on for the first half of each period
    uint32_t periodMs = (uint32_t)(1000.0f / vehicle::kShiftFlashHz);
    bool flashOn = (now % periodMs) < periodMs / 2;       // integer phase: exact after any uptime

    // 3k→7k over LEDs 1–7; nothing below 3k (no idle glow), LED8 is left for "cold"
    float lit = (d.rpm - vehicle::kLedBarFromRpm) * vehicle::kLedBarLeds /
                (float)(vehicle::kLedBarToRpm - vehicle::kLedBarFromRpm);
    for (int i = 0; i < vehicle::kLedBarLeds; i++) {
        float p = clamp01(lit - i);
        if (flash && !flashOn) p = 0.0f;
        put(i, col, p);
    }

    // cold overlay on LED8 (the bar never reaches it)
    float blue = coldness(d);
    if (ins.running && blue > 0.0f) put(WS2812_COUNT - 1, kBlue, 0.6f * blue);
}

void compute(const TelemetryData& d, const InsightState& ins, uint32_t now, uint8_t out[][3]) {
    float dt = (now - s_lastMs) / 1000.0f;
    s_lastMs = now;
    clearTgt();
    bool snap = false;   // flashing must not be smoothed

    // calm-mode bookkeeping runs regardless of what is shown
    if (d.rpm > vehicle::kCalmSpiritedRpm && !s_calm) s_lastSpiritedMs = now;
    if (!s_calm && (now - s_lastSpiritedMs) / 1000.0f > vehicle::kCalmAfterS) s_calm = true;
    if (s_calm && (d.rpm >= vehicle::kCalmWakeRpm || d.throttlePct >= vehicle::kCalmWakeThrottle)) {
        s_calm = false; s_lastSpiritedMs = now;
    }

    if ((int32_t)(s_testUntil - now) > 0) {   // bench test: 2 s each of R, G, B, W on every LED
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
    } else if (ins.runSeconds < vehicle::kNoPushSeconds) {
        s_mode = LED_NOPUSH;
        for (int i = 0; i < WS2812_COUNT; i++) put(i, kBlue, 0.5f);
    } else if (s_calm) {
        s_mode = LED_CALM;   // bar fades away; LED8 still says "cold" if it is
        float blue = coldness(d);
        if (blue > 0.0f) put(WS2812_COUNT - 1, kBlue, 0.6f * blue);
    } else {
        s_mode = LED_NORMAL;
        normalBar(d, ins, now);
        snap = d.rpm >= ins.shiftRpm;
    }

    // smoothing: ~60 ms for rpm motion, ~400 ms for mode changes (calm fade)
    float tau = (s_mode == LED_CALM || s_mode == LED_OFF) ? 0.4f : 0.06f;
    float k = clamp01(dt / tau);
    for (int i = 0; i < WS2812_COUNT; i++) {
        for (int c = 0; c < 3; c++) {
            if (snap || s_mode == LED_STARTUP) s_cur[i][c] = s_tgt[i][c];
            else s_cur[i][c] += (s_tgt[i][c] - s_cur[i][c]) * k;
            float v = s_cur[i][c] + 0.5f;
            out[i][c] = v > 255.0f ? 255 : (uint8_t)v;
        }
    }
}

void show(const uint8_t frame[][3]) {
    for (int i = 0; i < WS2812_COUNT; i++) strip.setPixelColor(i, frame[i][0], frame[i][1], frame[i][2]);
    strip.show();
}

}  // namespace revled
