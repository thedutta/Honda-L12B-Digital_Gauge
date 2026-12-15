#include "Demo.h"
#include "Telemetry.h"
#include "vehicle_profile.h"
#include <Arduino.h>
#include <math.h>

namespace demo {

static uint32_t s_t0 = 0, s_lastMs = 0;
static float s_speed = 0.0f, s_ect = 30.0f, s_gear = 1;

void begin(uint32_t now) { s_t0 = now; s_lastMs = now; s_speed = 0.0f; s_ect = 30.0f; s_gear = 1; }

void update(uint32_t now) {
    float dt = (now - s_lastMs) / 1000.0f;
    s_lastMs = now;
    float t = fmodf((now - s_t0) / 1000.0f, 120.0f);

    TelemetryData d;
    float thr = 12.0f, lat = 0.0f, grade = 0.0f, targetV = 0.0f;
    if (t < 8.0f)        { targetV = 0; }                                  // idle
    else if (t < 30.0f)  { targetV = 110; thr = 85; }                      // pulls through the gears
    else if (t < 55.0f)  { targetV = 55; thr = 40; lat = 0.45f * sinf(t * 1.3f); }   // twisties
    else if (t < 75.0f)  { targetV = 45; thr = 60; grade = 9.0f; }         // hill climb
    else if (t < 100.0f) { targetV = 80; thr = 22; }                       // cruise
    else if (t < 108.0f) { targetV = 0;  thr = 11; }                       // brake
    else                 { targetV = 0; }                                  // idle

    float a = (targetV - s_speed) / 3.6f * 0.6f;              // m/s²
    if (a > 3.0f) a = 3.0f;
    if (a < -7.0f) a = -7.0f;
    s_speed += a * 3.6f * dt;                                  // km/h
    if (s_speed < 0) s_speed = 0;

    // pick a gear like a driver: shift up at the flash point while pulling, else ~2.5k
    float shiftAt = thr > 70 ? vehicle::kShiftFlashRpm + 200 : 2600;
    if (s_speed < 2.0f) s_gear = 1;
    else if (s_gear < vehicle::kNumGears && s_speed * vehicle::kGearRpmPerKmh[(int)s_gear - 1] > shiftAt) s_gear++;
    else if (s_gear > 1 && s_speed * vehicle::kGearRpmPerKmh[(int)s_gear - 1] < 1300) s_gear--;
    float rpm = s_speed * vehicle::kGearRpmPerKmh[(int)s_gear - 1];
    float floorRpm = (s_gear == 1 && thr > 15.0f) ? 1800.0f : 780.0f + 30.0f * sinf(t * 3);  // clutch slip at launch
    if (rpm < floorRpm) rpm = floorRpm;

    s_ect += ((t > 10 ? 90.0f : 60.0f) - s_ect) * dt * 0.03f;   // warms over the loop

    d.rpm = rpm;  d.speedKmh = s_speed;  d.coolantC = s_ect;  d.iatC = 38;
    d.throttlePct = thr;  d.loadPct = 20 + thr * 0.7f;
    d.mapKpa = 28 + thr * 0.75f;
    d.timingAdv = s_speed < 2 ? 10 : 30 - thr * 0.15f;
    d.stftPct = 3 * sinf(t * 2.1f);  d.ltftPct = 5;
    d.batteryV = 14.2f;  d.o2UpV = 0.45f + 0.4f * sinf(t * 6);  d.o2DownV = 0.68f;
    d.fuelSys = s_ect < 60 ? 1 : (thr > 80 ? 4 : 2);
    Telemetry.writeEngine(d);
    Telemetry.writeImu(lat, a / 9.81f + sinf(atanf(grade / 100.0f)), lat * 20);
    Telemetry.writeEnv(31, 96.5f, 55);
    Telemetry.setCanStatus(true, now);
    Telemetry.setSensorStatus(true, true, true);
}

}  // namespace demo
