// ─────────────────────────────────────────────────────────────────────────────
//  vehicle_profile.h — the ONE place car-specific constants live.
//
//  The Brio is actively evolving (L15A swap + wheels + tires incoming). When any
//  of that changes, edit THIS FILE ONLY — no logic elsewhere hardcodes these.
//
//  Current profile: 2012 Honda Brio, 1.2L L12B i-VTEC, 5-speed manual, stock.
//  Values marked TODO(calibrate) are estimates — refine from recorded runs.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once

namespace vehicle {

// ── Rev / shift thresholds (rpm) ──────────────────────────────────────────────
constexpr int   kIdleRpm        = 800;
constexpr int   kRevMeterStart  = 3000;   // LEDs stay dim warm-white below this
constexpr int   kBandGreenMax   = 4500;   // green  < 4.5k
constexpr int   kBandOrangeMax  = 5900;   // orange 4.5–5.9k
constexpr int   kBandFlashMax   = 6400;   // hyper-flash orange 5.9–6.4k
constexpr int   kRedline        = 6800;   // solid red above kBandFlashMax
constexpr int   kShiftRpm       = 5900;   // OLED gear box inverts at/above this

// ── Drivetrain (gear estimation from RPM ÷ road speed) ────────────────────────
// gearRatio[i] = engine rpm per km/h in gear (i+1). TODO(calibrate): verify on
// the car (drive each gear steady, log rpm & speed) or let auto-learn fill these.
constexpr int   kNumGears       = 5;
constexpr float kGearRpmPerKmh[kNumGears] = {
    148.0f,  // 1st
     82.0f,  // 2nd
     56.0f,  // 3rd
     43.0f,  // 4th
     35.0f,  // 5th
};
constexpr float kGearMatchTolerance = 0.12f;  // ±12% band to accept a gear
constexpr float kFinalDrive        = 4.294f;  // TODO(calibrate)
constexpr float kTireCircumferenceM = 1.79f;  // 175/65 R14 ≈ 1.79 m. TODO(wheels)

// ── Traction / friction circle (g) ────────────────────────────────────────────
constexpr float kTractionLimitG = 0.80f;  // stock tires, dry. TODO(calibrate)
constexpr float kWarnMarginPct  = 0.10f;  // danger ring at limit × (1 - margin)
constexpr float kDangerRingG    = kTractionLimitG * (1.0f - kWarnMarginPct); // ≈0.72

// ── PowerEstimator (accelerometer-dyno) ───────────────────────────────────────
constexpr float kMassKg          = 1010.0f; // kerb ~920 + driver/fuel. TODO(calibrate)
constexpr float kCdA             = 0.68f;   // drag area (Cd·A) m². TODO(calibrate)
constexpr float kRollingResist   = 0.013f;  // rolling resistance coeff
constexpr float kDrivetrainLoss  = 0.15f;   // wheel→crank correction (~15%)
constexpr float kAirDensity      = 1.20f;   // kg/m³

// ── MAP / boost ───────────────────────────────────────────────────────────────
// NA today: MAP maxes ~100 kPa. If a turbo L15 goes in, readings above this flip
// the telemetry MAP gauge into a boost gauge automatically.
constexpr float kMapBoostThresholdKpa = 105.0f;

// ── Health thresholds ─────────────────────────────────────────────────────────
constexpr float kCoolantWarnC     = 105.0f;
constexpr float kCoolantCritC     = 110.0f;
constexpr float kCoolantColdC     = 60.0f;   // below = "take it easy" info
constexpr float kIatWarnC         = 60.0f;
constexpr float kVoltLowRunning   = 11.5f;   // engine running, alternator should hold >13
constexpr float kVoltHigh         = 15.0f;
constexpr float kFuelTrimWarnPct  = 10.0f;   // |LTFT| beyond this = warn

}  // namespace vehicle
