#include "Demo.h"
#include "Telemetry.h"
#include "vehicle_profile.h"
#include <Arduino.h>
#include <math.h>

// ─────────────────────────────────────────────────────────────────────────────
//  Demo drive (FEATURE_DEMO builds and the browser sim). One loop = 106 s:
//
//     0 –   8  idle, warming
//     8 –  26  full-throttle launch from standstill, shifting at the red flash
//    26 –  30  hard brake to 60 for the chicanes
//    30 –  50  chicane set: five left/right flicks at ~0.75 g
//    50 –  56  roll on along a straight
//    56 –  72  grade climb (ramps to +10 %)
//    72 –  88  descent (−9 %), off throttle, engine braking
//    88 –  94  run-up to 90
//    94 –  98  emergency stop (~0.95 g)
//    98 – 106  stopped, idling, then loop
//
//  After power-on there's a 24 s warm-up idle first (kIntroS), so the first launch
//  comes after the 30 s blue "don't push yet" bar, with real revs on the LEDs.
//
//  The car is a rough Brio 1.2: ~58 kW, ~1050 kg with driver, traction-limited
//  near 0.33 g, aero drag; 0–100 comes out around 13–14 s, like the real thing.
//  Keep the phase table in sim/sim_main.js (SCENARIOS, demoPhase) in step.
// ─────────────────────────────────────────────────────────────────────────────
namespace demo {

static const float kLoopS = 106.0f;
static const float kIntroS = 24.0f;     // first-boot warm-up idle, before loop time starts
static uint32_t s_t0 = 0, s_lastMs = 0;
static float s_speed = 0.0f, s_ect = 45.0f, s_gear = 1, s_shiftUntil = 0.0f, s_lastT = 0.0f;

void begin(uint32_t now) {
    s_t0 = now; s_lastMs = now; s_speed = 0.0f; s_ect = 45.0f; s_gear = 1; s_shiftUntil = 0.0f; s_lastT = 0.0f;
}

static float ramp(float t, float a, float b) {   // 0 → 1 between a and b, smooth
    float x = (t - a) / (b - a);
    if (x <= 0.0f) return 0.0f;
    if (x >= 1.0f) return 1.0f;
    return x * x * (3.0f - 2.0f * x);
}

void update(uint32_t now) {
    float dt = (now - s_lastMs) / 1000.0f;
    s_lastMs = now;
    if (dt > 0.2f) dt = 0.2f;                                 // a stall (or a sim jump) must not teleport the car
    float el = (now - s_t0) / 1000.0f - kIntroS;
    float t = el < 0.0f ? 0.0f : fmodf(el, kLoopS);           // intro: sits at t = 0 (idle)
    if (t < s_lastT) s_shiftUntil = 0.0f;                    // wrapped into a new loop
    s_lastT = t;

    const float v = s_speed / 3.6f;                           // m/s
    float thr = 12.0f, lat = 0.0f, grade = 0.0f, a = 0.0f, targetV = -1.0f;
    bool wot = false;

    if (t < 8.0f) {                                           // idle
        targetV = 0.0f; thr = 11.0f;
    } else if (t < 26.0f) {                                   // full-throttle launch
        wot = true; thr = 100.0f;
        float drive = 49000.0f / (1050.0f * (v > 4.0f ? v : 4.0f));   // power-limited
        if (drive > 3.3f) drive = 3.3f;                                // traction-limited
        a = drive - 0.00042f * v * v - 0.15f;                          // aero + rolling
    } else if (t < 30.0f) {                                   // brake for the chicanes
        targetV = 60.0f; thr = 0.0f;
        a = s_speed > 61.0f ? -6.9f : 0.0f;
    } else if (t < 50.0f) {                                   // chicanes: 4 s per left-right pair
        float ph = sinf((t - 30.0f) * 2.0f * PI / 4.0f);
        lat = 0.75f * ph * ramp(t, 30.0f, 31.0f) * (1.0f - ramp(t, 49.0f, 50.0f));
        targetV = 62.0f - 7.0f * fabsf(ph);                   // lift a touch at each apex
        thr = 30.0f + 25.0f * (1.0f - fabsf(ph));
    } else if (t < 56.0f) {                                   // straight
        targetV = 55.0f; thr = 30.0f;
    } else if (t < 72.0f) {                                   // climb
        grade = 10.0f * ramp(t, 56.0f, 59.0f) * (1.0f - ramp(t, 69.0f, 72.0f));
        targetV = 50.0f; thr = 35.0f + 4.5f * grade;
    } else if (t < 88.0f) {                                   // descent, off throttle
        grade = -9.0f * ramp(t, 72.0f, 75.0f) * (1.0f - ramp(t, 85.0f, 88.0f));
        targetV = 55.0f; thr = grade < -2.0f ? 0.0f : 18.0f;
    } else if (t < 94.0f) {                                   // run-up
        targetV = 90.0f; thr = 75.0f;
    } else if (t < 98.0f) {                                   // emergency stop
        thr = 0.0f;
        a = s_speed > 0.5f ? -9.3f : 0.0f;
    } else {                                                  // stopped
        targetV = 0.0f; thr = 11.0f;
    }

    if (targetV >= 0.0f) {                                    // follow a target speed like a driver
        a = (targetV - s_speed) / 3.6f * 0.6f;
        if (a > 2.2f) a = 2.2f;
        if (a < -4.0f) a = -4.0f;
    }

    // gear changes: full-throttle upshifts at the red flash, with a 0.35 s lift
    bool shifting = t < s_shiftUntil;
    float shiftAt = wot ? vehicle::kShiftFlashRpm + 250 : 2700;
    if (s_speed < 2.0f) s_gear = 1;
    else if (!shifting && s_gear < vehicle::kNumGears &&
             s_speed * vehicle::kGearRpmPerKmh[(int)s_gear - 1] > shiftAt) {
        s_gear++;
        if (wot) { s_shiftUntil = t + 0.35f; shifting = true; }
    } else if (s_gear > 1 && s_speed * vehicle::kGearRpmPerKmh[(int)s_gear - 1] < 1300) s_gear--;
    if (shifting) { thr = 0.0f; a = -0.35f; }

    s_speed += a * 3.6f * dt;
    if (s_speed < 0.0f) s_speed = 0.0f;

    float rpm = s_speed * vehicle::kGearRpmPerKmh[(int)s_gear - 1];
    float floorRpm = (s_gear == 1 && thr > 15.0f) ? 2200.0f : 780.0f + 30.0f * sinf(t * 3);  // clutch slip at launch
    if (rpm < floorRpm) rpm = floorRpm;

    s_ect += ((t > 6.0f || s_ect > 70.0f ? 91.0f : 70.0f) - s_ect) * dt * 0.05f;   // warms over the first loop

    TelemetryData d;
    d.rpm = rpm;  d.speedKmh = s_speed;  d.coolantC = s_ect;  d.iatC = 36 + thr * 0.04f;
    d.throttlePct = thr;  d.loadPct = 18 + thr * 0.75f;
    d.mapKpa = 28 + thr * 0.72f;
    d.timingAdv = s_speed < 2 ? 10 : 32 - thr * 0.16f;
    d.stftPct = 3 * sinf(t * 2.1f);  d.ltftPct = 4;
    d.batteryV = 14.2f;  d.o2UpV = thr < 1.0f ? 0.05f : 0.45f + 0.4f * sinf(t * 6);  d.o2DownV = 0.68f;
    d.fuelSys = s_ect < 60 ? 1 : (thr > 80 ? 4 : 2);
    Telemetry.writeEngine(d);
    float yawDps = v > 2.0f ? lat * 9.81f / v * 57.3f : 0.0f;
    Telemetry.writeImu(lat, a / 9.81f + sinf(atanf(grade / 100.0f)), yawDps);
    Telemetry.writePitch(sinf(atanf(grade / 100.0f)), true);   // what the fused IMU pitch would give
    Telemetry.writeEnv(31, 96.5f - grade * 0.05f, 55);
    Telemetry.setCanStatus(true, now);
    Telemetry.setSensorStatus(true, true, true);
}

}  // namespace demo
