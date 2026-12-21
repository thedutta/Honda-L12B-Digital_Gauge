#include "Insights.h"
#include "vehicle_profile.h"
#include "Settings.h"
#include <Arduino.h>
#include <math.h>

namespace insights {

static InsightState s;
static uint32_t s_lastMs      = 0;
static uint32_t s_bootMs      = 0;
static uint32_t s_startMs     = 0;
static uint32_t s_stopMs      = 0;
static bool     s_trimHigh    = false;
static bool     s_hadRun      = false;
static uint32_t s_lastLiveMs  = 0;
static bool     s_everLive    = false;     // had ECU data at some point this power-on
static float    s_ectHist[6];              // coolant every 2 s → 10 s slope
static int      s_ectHead     = 0;
static int      s_ectCount    = 0;
static uint32_t s_ectMs       = 0;
// gear
static int8_t   s_candGear    = 0;
static uint32_t s_candSinceMs = 0;
// dynamics
static float    s_prevSpeed   = 0.0f;
static float    s_latAbsEma   = 0.0f;
static float    s_longEma     = 0.0f;   // IMU long g smoothed with the SAME tau as accelG
static float    s_gradeEma    = 0.0f;   // grade before the flat-ground dead-band
static float    s_flipEma     = 0.0f;
static float    s_pushEma     = 0.0f;   // fast attack, slow release: holds through shifts and braking zones
static int8_t   s_latSign     = 0;
static uint32_t s_launchMs    = 0;
// smart focus
static uint32_t s_focusSinceMs = 0;
static uint32_t s_focusLowMs   = 0;
// message rules: when each condition first became true / false
static uint32_t s_condOnMs[MSG_COUNT];
static uint32_t s_condOffMs[MSG_COUNT];

// ── helpers ──────────────────────────────────────────────────────────────────
static float clamp01(float x) { return x < 0.0f ? 0.0f : (x > 1.0f ? 1.0f : x); }
static float smoothstep(float a, float b, float x) {
    float t = clamp01((x - a) / (b - a));
    return t * t * (3.0f - 2.0f * t);
}
// exponential smoothing toward target with time constant tau (seconds)
static float ema(float cur, float target, float dt, float tau) {
    return cur + (target - cur) * (1.0f - expf(-dt / tau));   // exponential: frame-rate independent
}

// Raise/clear one message with debounce. holdMs = condition must persist this long.
static uint8_t sevOf(uint8_t prio) {
    if (prio >= 9) return SEV_CRIT;
    if (prio >= 7) return SEV_WARN;
    if (prio >= 5) return SEV_ADV;
    if (prio >= 3) return SEV_TIP;
    return SEV_INFO;
}

static void rule(int id, bool cond, uint32_t holdMs, uint8_t prio, const char* text, uint32_t now) {
    if (cond) {
        if (s_condOnMs[id] == 0) s_condOnMs[id] = now;
        s_condOffMs[id] = 0;
        if (!s.msgs[id].active && (now - s_condOnMs[id]) >= holdMs) {
            s.msgs[id].active  = true;
            s.msgs[id].acked   = false;
            s.msgs[id].sinceMs = now;
        }
        if (s.msgs[id].active) {
            if (prio > s.msgs[id].prio) s.msgs[id].acked = false;   // escalation re-arms an ack
            s.msgs[id].prio = prio;
            s.msgs[id].sev = sevOf(prio);
            snprintf(s.msgs[id].text, sizeof(s.msgs[id].text), "%s", text);
        }
    } else {
        s_condOnMs[id] = 0;
        if (s_condOffMs[id] == 0) s_condOffMs[id] = now;
        if (s.msgs[id].active && (now - s_condOffMs[id]) >= 2000) {
            s.msgs[id].active = false;   // clears after 2 s of being false
            s.msgs[id].acked  = false;
        }
    }
}

void begin(uint32_t nowMs) {
    s = InsightState{};
    s_pushEma = 0.0f;
    s_gradeEma = 0.0f;
    s_bootMs = nowMs;
    s_lastMs = nowMs;
    for (int i = 0; i < MSG_COUNT; i++) { s_condOnMs[i] = 0; s_condOffMs[i] = 0; }
}

const InsightState& state() { return s; }

void resetTrip() { s.tripKm = 0.0f; s.tripFuelL = 0.0f; s.kmplTrip = 0.0f; }

void ackTop() {
    if (s.topMsg < MSG_COUNT) s.msgs[s.topMsg].acked = true;
}

// ── gear: best fit, then 0.5 s of agreement before it is shown ──────────────
// Which way the car is going, for R vs 1st (their ratios can sit within a few %): speed
// rising while the IMU feels a push backwards = reversing. 0 = not known yet (after a stop).
static int8_t   s_dir = 0;
static float    s_prevKmh = 0.0f, s_dvdt = 0.0f;
static uint32_t s_prevKmhMs = 0, s_movingMs = 0;
int8_t direction() { return s_dir; }
static void updateDirection(const TelemetryData& d, uint32_t now) {
    if (!s_prevKmhMs) { s_prevKmh = d.speedKmh; s_prevKmhMs = now; }
    if (now - s_prevKmhMs >= 100) {
        float dv = (d.speedKmh - s_prevKmh) * 1000.0f / (now - s_prevKmhMs);   // km/h per s
        s_dvdt += 0.35f * (dv - s_dvdt);
        s_prevKmh = d.speedKmh; s_prevKmhMs = now;
    }
    if (d.speedKmh >= 1.0f) s_movingMs = now;
    else if (now - s_movingMs > 1000) { s_dir = 0; s_dvdt = 0.0f; }          // stopped: forget
    if (d.imuOk && fabsf(s_dvdt) > 1.5f && fabsf(d.longG) > 0.04f)
        s_dir = ((s_dvdt > 0.0f) == (d.longG > 0.0f)) ? 1 : -1;
}
static void updateGear(const TelemetryData& d, uint32_t now) {
    updateDirection(d, now);
    int8_t cand = 0;
    float bestErr = 1.0f, errR = 1.0f, err1 = 1.0f;
    const float tol = vehicle::kGearMatchTolerance;
    if (d.speedKmh > 3.0f && d.rpm > 500.0f) {
        float ratio = d.rpm / d.speedKmh;
        for (int g = 0; g <= vehicle::kNumGears; g++) {          // 0 = R (only once learned)
            float k = settings::gearRatio(g);
            if (k <= 0.0f) continue;
            float err = fabsf(ratio - k) / k;
            if (g == 0) errR = err;
            if (g == 1) err1 = err;
            if (err < bestErr) { bestErr = err; cand = g == 0 ? -1 : (int8_t)g; }
        }
        if (bestErr > tol) cand = 0;                                // clutch in / neutral / slip
        // R and 1st both fit: the IMU's push decides, and unknown shows nothing (no guessing)
        if ((cand == -1 || cand == 1) && errR <= tol && err1 <= tol)
            cand = s_dir < 0 ? -1 : (s_dir > 0 ? 1 : 0);
    }
    s.gearFit = cand ? clamp01(1.0f - bestErr / vehicle::kGearMatchTolerance) : 0.0f;

    if (cand != s_candGear) { s_candGear = cand; s_candSinceMs = now; }
    uint32_t held = now - s_candSinceMs;
    if (s_candGear != s.gear && held >= (uint32_t)vehicle::kGearDropMs) s.gear = 0;          // hide stale fast
    if (s_candGear != 0 && held >= (uint32_t)vehicle::kGearStableMs) s.gear = s_candGear;   // show when sure (-1 = R)
}

// ── fuel: speed-density airflow → fuel flow ──────────────────────────────────
static void updateFuel(const TelemetryData& d, float dt) {
    bool fuelCut = d.throttlePct <= vehicle::kTpsClosedPct && d.rpm > 1400.0f &&
                   d.speedKmh > 10.0f && d.mapKpa < 30.0f;
    float lph = 0.0f;
    if (s.running && !fuelCut) {
        // air kg/s = MAP·Vd·(rpm/120)·VE / (R·T)
        float airKgS = (d.mapKpa * 1000.0f) * (vehicle::kDisplacementL / 1000.0f) *
                       (d.rpm / 120.0f) * vehicle::kVolEff / (287.05f * (d.iatC + 273.15f));
        float trim   = 1.0f + (d.stftPct + d.ltftPct) / 100.0f;
        float rich   = (s.lambda == LAM_ENRICH) ? 1.0f / 0.86f : (s.lambda == LAM_OPEN_COLD ? 1.0f / 0.92f : 1.0f);
        float fuelKgS = airKgS / vehicle::kStoichAfr * trim * rich * vehicle::kFuelCal;
        lph = fuelKgS / vehicle::kFuelDensityKgL * 3600.0f;
    }
    s.fuelLph = ema(s.fuelLph, lph, dt, 0.8f);
    float inst = 0.0f;
    if (fuelCut) inst = 99.9f;
    else if (s.fuelLph > 0.05f && d.speedKmh > 3.0f) inst = d.speedKmh / s.fuelLph;
    if (inst > 99.9f) inst = 99.9f;
    s.kmplInst = ema(s.kmplInst, inst, dt, 1.2f);

    s.tripKm    += d.speedKmh * dt / 3600.0f;
    s.tripFuelL += lph * dt / 3600.0f;
    s.kmplTrip   = s.tripFuelL > 0.05f ? s.tripKm / s.tripFuelL : 0.0f;
}

// ── lambda: what the narrowband loop can honestly tell us ───────────────────
static void updateLambda(const TelemetryData& d) {
    if (!s.running)                          { s.lambda = LAM_UNKNOWN;   s.lambdaEst = 1.0f;  return; }
    if (d.fuelSys & (8 | 16))                { s.lambda = LAM_FAULT;     s.lambdaEst = 1.0f;  return; }
    if (d.fuelSys & 2)                       { s.lambda = LAM_CLOSED;    s.lambdaEst = 1.0f;  return; }
    if (d.fuelSys & 1)                       { s.lambda = LAM_OPEN_COLD; s.lambdaEst = 0.92f; return; }
    if (d.fuelSys & 4) {
        if (d.throttlePct <= vehicle::kTpsClosedPct) { s.lambda = LAM_FUELCUT; s.lambdaEst = 9.99f; }
        else                                         { s.lambda = LAM_ENRICH;  s.lambdaEst = 0.86f; }
        return;
    }
    s.lambda = LAM_UNKNOWN; s.lambdaEst = 1.0f;
}

// ── dynamics: accel, grade, power, peaks, 0-100 ─────────────────────────────
static void updateDynamics(const TelemetryData& d, float dt, uint32_t now) {
    float dv = (d.speedKmh - s_prevSpeed) / 3.6f;          // m/s
    s_prevSpeed = d.speedKmh;
    float aMs2 = dt > 0.0f ? dv / dt : 0.0f;
    s.accelG = ema(s.accelG, aMs2 / 9.81f, dt, 0.35f);

    // IMU sees accel + g·sin(grade); subtract the speed-derived accel → gravity.
    // Both sides get the same smoothing, otherwise braking lag reads as a hill.
    bool imu = d.imuOk && isfinite(d.longG) && isfinite(d.latG);          // a bad sample never poisons a filter
    s_longEma = ema(s_longEma, imu ? d.longG : s.accelG, dt, 0.35f);   // no IMU → grade settles to 0
    float sinT = s_longEma - s.accelG;
    if (imu && d.pitchOk && isfinite(d.pitchSin)) sinT = d.pitchSin;     // gyro-fused pitch: immune to accel
    if (sinT > 0.5f) sinT = 0.5f;
    if (sinT < -0.5f) sinT = -0.5f;
    float grade = tanf(asinf(sinT)) * 100.0f;
    // Without ECU speed nothing separates a hill from acceleration: the accelerometer reads
    // both the same and the gyro alone drifts. So no speed → no grade (and no slope-free
    // longitudinal G). The cards show "no data" instead of a number that may be wrong.
    s.gradeOk = imu && s.live && d.pitchOk;
    if (!s.gradeOk) { grade = 0.0f; s_gradeEma = 0.0f; }
    s_gradeEma = ema(s_gradeEma, grade, dt, 1.0f);
    {   // soft dead-band: |grade| under ~0.8 % is sensor noise on flat ground, show 0
        float ag = fabsf(s_gradeEma), k = clamp01((ag - 0.6f) / 0.8f);
        s.gradePct = s_gradeEma * k * k * (3.0f - 2.0f * k);
    }

    // power at the crank (only meaningful when driving in gear on throttle)
    float v = d.speedKmh / 3.6f;
    float hp = 0.0f;
    if (s.gear > 0 && d.throttlePct > 40.0f && v > 3.0f) {
        float wheelW = vehicle::kMassKg * d.longG * 9.81f * v
                     + 0.5f * vehicle::kAirDensity * vehicle::kCdA * v * v * v
                     + vehicle::kRollingResist * vehicle::kMassKg * 9.81f * v;
        hp = wheelW / (1.0f - vehicle::kDrivetrainLoss) / 745.7f;
        if (hp < 0.0f) hp = 0.0f;
    }
    s.powerHp = ema(s.powerHp, hp, dt, hp > s.powerHp ? 0.25f : 0.8f);
    if (s.powerHp > s.peakPowerHp) s.peakPowerHp = s.powerHp;

    // engine power from calculated load: what the engine is making right now
    float tq = vehicle::kTorqueNm[0];
    for (int i = 1; i < vehicle::kTorquePts; i++) {
        if (d.rpm <= vehicle::kTorqueRpm[i]) {
            float f = (d.rpm - vehicle::kTorqueRpm[i - 1]) / (vehicle::kTorqueRpm[i] - vehicle::kTorqueRpm[i - 1]);
            if (f < 0.0f) f = 0.0f;
            tq = vehicle::kTorqueNm[i - 1] + (vehicle::kTorqueNm[i] - vehicle::kTorqueNm[i - 1]) * f;
            break;
        }
        tq = vehicle::kTorqueNm[i];
    }
    float ehp = (s.running && s.live) ? (d.loadPct / 100.0f) * tq * d.rpm / 7121.0f : 0.0f;
    if (s.lambda == LAM_FUELCUT) ehp = 0.0f;
    s.engineHp = ema(s.engineHp, ehp, dt, 0.15f);
    if (s.engineHp > s.peakEngineHp) s.peakEngineHp = s.engineHp;

    if (fabsf(d.latG) > fabsf(s.peakLatG))   s.peakLatG  = d.latG;
    if (s.gradeOk) {                                 // accel/brake peak, minus the hill
        float lonC = d.longG - s.gradePct / 100.0f;
        if (fabsf(lonC) > fabsf(s.peakLongG)) s.peakLongG = lonC;
    }

    // 0-100: arm at standstill, time from first motion to 100 km/h
    if (d.speedKmh < 1.0f) s_launchMs = 0;
    else if (s_launchMs == 0 && d.speedKmh < 5.0f) s_launchMs = now;
    if (s_launchMs != 0 && d.speedKmh >= 100.0f) {
        s.zeroTo100s = (now - s_launchMs) / 1000.0f;
        s_launchMs = 0;
    }

    // twisty detection: sustained lateral load + frequent left/right flips
    s_latAbsEma = ema(s_latAbsEma, fabsf(d.latG), dt, 3.0f);
    int8_t sign = d.latG > 0.15f ? 1 : (d.latG < -0.15f ? -1 : 0);
    float flip = 0.0f;
    if (sign != 0 && s_latSign != 0 && sign != s_latSign) flip = 1.0f;
    if (sign != 0) s_latSign = sign;
    s_flipEma = ema(s_flipEma, dt > 0.0f ? flip / dt : 0.0f, dt, 8.0f);

    // pushing: any one of these says "driving it hard"; ECU terms only while the data is live
    float inst = 0.0f;
    if (s.live && s.running && d.speedKmh > 2.0f) {
        // throttle up a slope is the hill, not the driver: discount it by the grade
        float thr = smoothstep(55.0f, 85.0f, d.throttlePct) * (1.0f - smoothstep(3.0f, 7.0f, s.gradePct));
        inst = fmaxf(thr, smoothstep(4200.0f, 5400.0f, d.rpm));
    }
    if (d.imuOk && d.speedKmh > 5.0f) {
        inst = fmaxf(inst, smoothstep(0.18f, 0.35f, fabsf(d.longG - s.gradePct / 100.0f)));   // accel/brake, minus the hill
        inst = fmaxf(inst, smoothstep(0.25f, 0.45f, fabsf(d.latG)));
    }
    s_pushEma = ema(s_pushEma, inst, dt, inst > s_pushEma ? 0.4f : 5.0f);
    s.push = s_pushEma;
}

// ── smart mode: relevance scores → which brick gets enlarged ────────────────
static void updateFocus(const TelemetryData& d, uint32_t now) {
    bool moving = d.speedKmh > 15.0f;
    s.twisty  = moving ? smoothstep(0.10f, 0.28f, s_latAbsEma) * smoothstep(0.03f, 0.15f, s_flipEma) : 0.0f;
    s.hill    = smoothstep(4.0f, 8.0f, fabsf(s.gradePct));
    s.thermal = !s.live ? 0.0f : fmaxf(smoothstep(vehicle::kCoolantWarnC - 8.0f, vehicle::kCoolantWarnC, d.coolantC),
                                       smoothstep(vehicle::kIatWarnC - 10.0f, vehicle::kIatWarnC, d.iatC));
    if (s.msgs[MSG_THERMO].active) s.thermal = fmaxf(s.thermal, 0.7f);
    s.econ    = (s.msgs[MSG_FUEL_BURN].active || s.msgs[MSG_DRAG].active) ? 0.7f : 0.0f;

    // pick the strongest; thermal wins ties (safety first)
    float best = 0.0f; uint8_t want = FOCUS_NONE;
    if (s.econ    > best) { best = s.econ;    want = FOCUS_FUEL; }
    if (s.hill    > best) { best = s.hill;    want = FOCUS_INCLINE; }
    if (s.twisty  > best) { best = s.twisty;  want = FOCUS_GFORCE; }
    if (s.thermal >= best && s.thermal > 0.0f) { best = s.thermal; want = FOCUS_TEMPS; }

    if (s.focus == FOCUS_NONE) {
        if (best > 0.6f) { s.focus = want; s_focusSinceMs = now; s_focusLowMs = 0; }
        return;
    }
    // hold the current hero for kFocusHoldMs; release after it stays weak
    float curScore = s.focus == FOCUS_GFORCE ? s.twisty : s.focus == FOCUS_INCLINE ? s.hill
                   : s.focus == FOCUS_TEMPS ? s.thermal : s.econ;
    if (now - s_focusSinceMs < 4000) return;
    if (want != s.focus && best > curScore + 0.25f && best > 0.6f) {   // stronger context takes over
        s.focus = want; s_focusSinceMs = now; s_focusLowMs = 0; return;
    }
    if (curScore < 0.35f) {
        if (s_focusLowMs == 0) s_focusLowMs = now;
        if (now - s_focusLowMs >= 3000) { s.focus = FOCUS_NONE; s_focusLowMs = 0; }
    } else {
        s_focusLowMs = 0;
    }
}

// ── the diagnostic-brief rules ───────────────────────────────────────────────
static void updateMessages(const TelemetryData& d, uint32_t now) {
    char t[30];
    bool live  = s.live;
    bool warm  = d.coolantC >= 80.0f;
    bool idle  = s.running && d.speedKmh < 1.0f && d.rpm < 1000.0f;
    bool flat  = fabsf(s.gradePct) < 1.5f;
    bool steady = fabsf(s.accelG) < 0.03f;

    // Priority ladder (docs/UX_SPEC.md): 9 stop now · 8 act soon · 7 warning · 6 fault logged ·
    // 5 advisory · 4 tip · 3 status · 2 waiting · 1/0 never interrupts.
    snprintf(t, sizeof(t), "COOLANT %dC  PULL OVER", (int)d.coolantC);
    rule(MSG_ECT_CRIT, live && d.coolantC >= vehicle::kCoolantCritC, 1000, 9, t, now);

    float ectRate = 0.0f;                                  // °C/s over the last 10 s
    if (s_ectCount >= 6) ectRate = (s_ectHist[(s_ectHead + 5) % 6] - s_ectHist[s_ectHead]) / 10.0f;
    snprintf(t, sizeof(t), "COOLANT RISING FAST %dC", (int)d.coolantC);
    rule(MSG_ECT_RISE, live && s.running && d.coolantC >= vehicle::kEctRiseMinC && d.coolantC < vehicle::kCoolantCritC &&
                       ectRate >= vehicle::kEctRiseCPerS, 2000, 8, t, now);

    if (d.dtcCodes[0]) snprintf(t, sizeof(t), "CHECK ENGINE %s", d.dtcCodes);
    else               snprintf(t, sizeof(t), "CHECK ENGINE  %d DTC", (int)d.dtcCount);
    rule(MSG_MIL, live && d.mil, 500, 8, t, now);

    snprintf(t, sizeof(t), "NOT CHARGING %.1fV", d.batteryV);
    rule(MSG_CHARGE_FAIL, live && s.running && s.runSeconds > 10.0f && d.batteryV > 1.0f &&
                          d.batteryV < vehicle::kVoltFailRunning, 5000, 8, t, now);

    snprintf(t, sizeof(t), "COOLANT HIGH %dC", (int)d.coolantC);
    rule(MSG_ECT_HIGH, live && d.coolantC >= vehicle::kCoolantWarnC && d.coolantC < vehicle::kCoolantCritC, 3000, 7, t, now);

    snprintf(t, sizeof(t), "TIMING RETARD %d@%dk", (int)d.timingAdv, (int)(d.rpm / 1000.0f));
    rule(MSG_KNOCK, live && warm && d.rpm > 1500.0f && d.rpm < 3000.0f && d.loadPct > 60.0f &&
                    d.timingAdv < vehicle::kKnockTimingDeg, 1000, 7, t, now);

    snprintf(t, sizeof(t), "OVERVOLTAGE %.1fV", d.batteryV);
    rule(MSG_VOLT_HIGH, live && d.batteryV > vehicle::kVoltHigh, 3000, 7, t, now);

    rule(MSG_ECU_LOST, !live && s_everLive, 1500, 3, "IGNITION OFF", now);   // status: the ECU went quiet (key off / ACC)

    snprintf(t, sizeof(t), "VOLTAGE LOW %.1fV", d.batteryV);
    rule(MSG_VOLT_LOW, live && s.running && s.runSeconds > 10.0f && d.batteryV >= vehicle::kVoltFailRunning &&
                       d.batteryV < vehicle::kVoltLowRunning, 5000, 6, t, now);

    if (d.dtcCodes[0]) snprintf(t, sizeof(t), "DTC %s", d.dtcCodes);
    else               snprintf(t, sizeof(t), "%d DTC STORED", (int)d.dtcCount);
    rule(MSG_DTC, live && d.dtcCount > 0 && !d.mil, 500, 6, t, now);

    rule(MSG_O2_FAULT, live && s.running && (d.fuelSys & (8 | 16)), 5000, 6, "O2 LOOP FAULT", now);

    float trim = d.stftPct + d.ltftPct;
    snprintf(t, sizeof(t), "FUEL TRIM %+d%%", (int)trim);
    if (fabsf(trim) > 20.0f) s_trimHigh = true;            // hysteresis: no P5/P6 flapping near 20 %
    else if (fabsf(trim) < 17.0f) s_trimHigh = false;
    rule(MSG_TRIM, live && warm && s.lambda == LAM_CLOSED && fabsf(trim) > vehicle::kFuelTrimWarnPct, 20000,
         s_trimHigh ? 6 : 5, t, now);

    snprintf(t, sizeof(t), "IDLE MAP HIGH %dkPa", (int)d.mapKpa);
    rule(MSG_IDLE_MAP, live && warm && idle && d.mapKpa > vehicle::kIdleMapHighKpa, 10000, 5, t, now);

    snprintf(t, sizeof(t), "THERMOSTAT? %dC AT CRUISE", (int)d.coolantC);
    rule(MSG_THERMO, live && s.runSeconds > 600.0f && d.speedKmh > 70.0f && d.coolantC < vehicle::kThermostatLowC, 60000, 5, t, now);

    snprintf(t, sizeof(t), "INTAKE HOT %dC", (int)d.iatC);
    rule(MSG_IAT_HIGH, live && d.iatC > vehicle::kIatWarnC, 5000, 5, t, now);

    snprintf(t, sizeof(t), "HIGH CRUISE LOAD  DRAG?");
    rule(MSG_DRAG, live && warm && fabsf(d.speedKmh - 80.0f) < 5.0f && flat && steady && d.loadPct > vehicle::kCruiseLoadHigh, 20000, 4, t, now);

    bool burnIdle   = live && warm && idle && s.fuelLph > vehicle::kIdleBurnHighLph;
    bool burnCruise = live && warm && d.speedKmh > 55.0f && d.speedKmh < 85.0f && flat && steady && s.kmplInst > 0.1f && s.kmplInst < 11.0f;
    if (burnIdle) snprintf(t, sizeof(t), "HIGH IDLE BURN %.1fL/H", s.fuelLph);
    else          snprintf(t, sizeof(t), "HIGH FUEL BURN %.1fKM/L", s.kmplInst);
    rule(MSG_FUEL_BURN, burnIdle || burnCruise, 30000, 4, t, now);

    rule(MSG_FOG, d.humidityPct > 85.0f, 10000, 4, "FOG RISK  DEMIST", now);

    snprintf(t, sizeof(t), "WARMING UP %dC  TAKE IT EASY", (int)d.coolantC);
    rule(MSG_WARMUP, live && s.running && s.warmth < 1.0f, 0, 3, t, now);

    rule(MSG_NO_ECU, !live && !s_everLive && (now - s_bootMs) > 3000, 0, 2, "WAITING FOR ECU", now);

    // top = highest priority, newest first among equals
    s.topMsg = MSG_COUNT; s.topSev = SEV_NONE; s.topPrio = 0; s.activeCount = 0; s.critActive = false;
    for (int i = 0; i < MSG_COUNT; i++) if (s.msgs[i].active && s.msgs[i].prio >= 9) s.critActive = true;
    uint32_t topSince = 0;
    for (int i = 0; i < MSG_COUNT; i++) {
        if (!s.msgs[i].active || s.msgs[i].acked) continue;
        s.activeCount++;
        if (s.topMsg == MSG_COUNT || s.msgs[i].prio > s.topPrio || (s.msgs[i].prio == s.topPrio && s.msgs[i].sinceMs > topSince)) {
            s.topPrio = s.msgs[i].prio; s.topSev = s.msgs[i].sev; s.topMsg = i; topSince = s.msgs[i].sinceMs;
        }
    }
}

static float fin(float v) { return isfinite(v) ? v : 0.0f; }

void update(const TelemetryData& din, uint32_t now) {
    TelemetryData d = din;                               // sanitise: a NaN/inf reading never enters a filter
    d.latG = fin(d.latG); d.longG = fin(d.longG); d.yawDps = fin(d.yawDps);
    d.cabinC = fin(d.cabinC); d.baroKpa = fin(d.baroKpa); d.humidityPct = fin(d.humidityPct);
    float dt = (now - s_lastMs) / 1000.0f;
    if (dt > 0.5f) dt = 0.5f;
    s_lastMs = now;

    // Stale data is blanked, never shown frozen. A short CAN dropout must not look like a
    // stall: "running" holds for 3 s without data, and a restart within 5 s of stopping
    // continues the same run (so a blip can't replay the 30 s cold-blue LED sequence).
    s.live = d.canOk;
    if (s.live) { s_lastLiveMs = now; s_everLive = true; }
    bool run = s.live ? d.rpm > 400.0f : (s.running && (now - s_lastLiveMs) < 3000);
    if (run && !s.running && (!s_hadRun || (now - s_stopMs) > 5000)) s_startMs = now;
    if (run) s_hadRun = true;
    if (!run && s.running) s_stopMs = now;
    s.running    = run;
    s.runSeconds = run ? (now - s_startMs) / 1000.0f : 0.0f;
    if (s.live && now - s_ectMs >= 2000) {                 // coolant slope history
        s_ectMs = now;
        s_ectHist[s_ectHead] = d.coolantC;
        s_ectHead = (s_ectHead + 1) % 6;
        if (s_ectCount < 6) s_ectCount++;
    }
    s.warmth     = clamp01((d.coolantC - vehicle::kWarmStartC) / (vehicle::kWarmFullC - vehicle::kWarmStartC));
    s.shiftRpm   = vehicle::kColdShiftRpm + (vehicle::kShiftFlashRpm - vehicle::kColdShiftRpm) * s.warmth;

    if (s.live) {
        updateLambda(d);
        updateGear(d, now);
        updateFuel(d, dt);                                 // trip integrates only real data
    } else {
        s.lambda = LAM_UNKNOWN;
        s.gear = 0; s.gearFit = 0.0f; s_candGear = 0;      // never a frozen gear
    }
    updateDynamics(d, dt, now);
    updateMessages(d, now);
    updateFocus(d, now);
}

}  // namespace insights
