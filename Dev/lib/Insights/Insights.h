// ─────────────────────────────────────────────────────────────────────────────
//  Insights — everything the gauge INFERS from raw telemetry.
//
//    • gear            best-fit rpm/speed, shown only after 0.5 s of agreement
//    • warm-up         warmth 0..1, cold-adjusted shift point, engine run time
//    • fuel            speed-density fuel flow → instant / trip km/L, L/h
//    • lambda          closed-loop / enrichment / fuel-cut state from 0x03 + trims
//    • power           accelerometer dyno (crank hp, peak)
//    • grade           IMU long accel − d(speed)/dt = gravity → road grade %
//    • context scores  twisty / hill / thermal / economy → smart-mode focus
//    • info messages   the diagnostic-brief rules, debounced, with severity
//
//  Style contract (keeps the browser sim's transpiler happy): POD structs in
//  headers only; .cpp files hold free functions + file-static state.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>
#include "Telemetry.h"

enum Severity : uint8_t { SEV_NONE = 0, SEV_INFO, SEV_TIP, SEV_ADV, SEV_WARN, SEV_CRIT };

enum Focus : uint8_t { FOCUS_NONE = 0, FOCUS_GFORCE, FOCUS_INCLINE, FOCUS_TEMPS, FOCUS_FUEL };

enum LambdaState : uint8_t {
    LAM_UNKNOWN = 0, LAM_CLOSED, LAM_OPEN_COLD, LAM_ENRICH, LAM_FUELCUT, LAM_FAULT
};

// One slot per rule; the UI shows active, un-acked messages by severity.
enum MsgId : uint8_t {
    MSG_ECT_CRIT = 0, MSG_ECT_HIGH, MSG_VOLT_LOW, MSG_VOLT_HIGH, MSG_DTC,
    MSG_KNOCK, MSG_TRIM, MSG_IDLE_MAP, MSG_THERMO, MSG_DRAG, MSG_FUEL_BURN,
    MSG_IAT_HIGH, MSG_FOG, MSG_WARMUP, MSG_NO_ECU,
    MSG_ECT_RISE, MSG_MIL, MSG_CHARGE_FAIL, MSG_O2_FAULT, MSG_ECU_LOST, MSG_COUNT
};

struct InfoMsg {
    bool     active  = false;
    bool     acked   = false;
    uint8_t  sev     = SEV_NONE;   // colour band, derived from prio
    uint8_t  prio    = 0;          // 9 critical … 0 redundant (docs/UX_SPEC.md → Priority ladder)
    uint32_t sinceMs = 0;
    char     text[30] = {0};
};

struct InsightState {
    // gear
    int8_t   gear        = 0;      // 0 = unknown / neutral / clutch in; 1..5 = confident
    float    gearFit     = 0.0f;   // 0..1 match quality of the current candidate (gear: -1 = R, 0 = none)
    // engine state
    bool     running     = false;
    float    runSeconds  = 0.0f;
    float    warmth      = 0.0f;   // 0 cold .. 1 operating temp
    float    shiftRpm    = 0.0f;   // cold-adjusted red-flash threshold
    // fuel
    float    fuelLph     = 0.0f;
    float    kmplInst    = 0.0f;   // 99.9 = fuel cut / coasting
    float    kmplTrip    = 0.0f;
    float    tripKm      = 0.0f;
    float    tripFuelL   = 0.0f;
    uint8_t  lambda      = LAM_UNKNOWN;
    float    lambdaEst   = 1.0f;
    // dynamics
    float    accelG      = 0.0f;   // d(speed)/dt in g (smoothed)
    float    gradePct    = 0.0f;   // + = uphill (0 when !gradeOk)
    bool     gradeOk     = false;  // grade, and so slope-free longitudinal G, can be trusted:
                                   // needs the IMU levelled AND ECU speed (wrong data << no data)
    float    powerHp     = 0.0f;
    float    peakPowerHp = 0.0f;
    float    engineHp    = 0.0f;   // load × torque curve × rpm (live, any throttle)
    float    peakEngineHp = 0.0f;
    float    peakLatG    = 0.0f;
    float    peakLongG   = 0.0f;
    float    zeroTo100s  = 0.0f;   // last completed run, 0 = none
    // smart mode
    float    twisty      = 0.0f;   // 0..1 relevance scores
    float    hill        = 0.0f;
    float    thermal     = 0.0f;
    float    econ        = 0.0f;
    float    push        = 0.0f;   // 0..1 "driving it hard": throttle, revs, accel/brake/cornering g (fast on, slow off)
    uint8_t  focus       = FOCUS_NONE;
    // messages
    InfoMsg  msgs[MSG_COUNT];
    uint8_t  topMsg      = MSG_COUNT;  // highest-severity un-acked active, MSG_COUNT = none
    uint8_t  topSev      = SEV_NONE;
    uint8_t  topPrio     = 0;          // prio of topMsg
    bool     critActive  = false;      // any prio-9 condition, acked or not (drives the LED alert)
    bool     live        = false;      // ECU data fresh this frame (stale → everything derived is blanked)
    uint8_t  activeCount = 0;
};

namespace insights {

void begin(uint32_t nowMs);
void update(const TelemetryData& d, uint32_t nowMs);
const InsightState& state();
void ackTop();          // hide the current top message until it clears and re-raises
int8_t direction();                    // +1 forward, -1 reversing, 0 unknown (IMU push vs speed change)
void resetTrip();

}  // namespace insights
