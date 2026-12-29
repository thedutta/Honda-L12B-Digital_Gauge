// ─────────────────────────────────────────────────────────────────────────────
//  vehicle_profile.h — the ONE place car-specific constants live.
//
//  The Brio is evolving (L-series swap incoming). When the car changes, edit
//  THIS FILE ONLY — no logic elsewhere hardcodes these.
//
//  Current profile: 2012 Honda Brio, 1.2L L12B i-VTEC, 5MT, stock, on E20.
//  L12B facts: 88 PS @ 6000, 109 Nm @ 4500, redline 6500, fuel cut ~6800.
//  Its i-VTEC is the ECONOMY type (one intake valve idled below ~2.1k, load-
//  dependent), so the green→yellow split is the torque band, not a cam switch.
//  Values marked TODO(calibrate) are estimates — refine from recorded runs.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once

namespace vehicle {

// ── Engine ────────────────────────────────────────────────────────────────────
constexpr int   kIdleRpm        = 750;
constexpr int   kRedline        = 6500;
constexpr int   kFuelCutRpm     = 6800;
constexpr float kDisplacementL  = 1.198f;

// ── Rev bar (8 × WS2812, every LED fully on or off) ──────────────────────────
// Motorsport-style (v1.0.20; MoTeC / Cosworth / BMW M / F1 conventions): the cue is a hard change,
// never a blend. The bar runs on PREDICTED rpm (rpm + rpm/s x kShiftLeadMs) so it leads by the
// driver's reaction time + the OBD lag; in 1st (fast revs) that is ~600 rpm early, in 5th ~90.
//   LEDs 1-7  step on from kLedBarFromRpm to the shift point, each its own fixed colour:
//             1-3 green, 4-5 yellow, 6-7 orange (the early warning)
//   all 8     solid RED at FULL brightness (whatever LED BRIGHTNESS says) = shift now
//   late      red/blue flash at kShiftFlashHz: actual rpm past S + kShiftLateRpm, or red held
//             longer than kShiftLateMs
// A cold engine's earlier shift point scales the whole bar with it (same lead, same meaning).
constexpr int   kLedBarFromRpm       = 3000;   // LED1 lights here when warm; dark below (commuting never lights it)
constexpr int   kLedBarHystRpm       = 100;    // a LED goes off only this far below its step (no flicker)
constexpr int   kShiftLeadMs         = 250;    // ~200 ms reaction + ~50 ms OBD lag
constexpr int   kShiftHoldMs         = 150;    // red stays at least this long once shown
constexpr int   kShiftLateMs         = 400;    // red held this long and still not shifted: late flash
constexpr int   kShiftLateRpm        = 200;    // ... or actual rpm this far past the shift point
constexpr int   kShiftDropRpm        = 400;    // rpm falling this far from its peak = shifted: red clears at once
constexpr int   kBestShiftRpm   = 6400;   // max-accel shift point. TODO(calibrate) from power curve
constexpr int   kShiftFlashRpm  = 6200;   // warm shift point S: all 8 solid red, full brightness (redline 6500)
constexpr float kShiftFlashHz   = 7.5f;   // late flash: 7.5 Hz divides the 60 Hz LED frame evenly (4 on, 4 off)

// Cold engine: shift flash comes in early, LED8 glows blue while far from temp.
constexpr int   kColdShiftRpm     = 4000;   // flash point when stone cold
constexpr float kWarmStartC       = 40.0f;  // warmth 0 at/below this
constexpr float kWarmFullC        = 80.0f;  // warmth 1 at/above this
constexpr float kColdBlueFullC    = 60.0f;  // LED8 full blue below this
constexpr float kColdBlueOffC     = 75.0f;  // LED8 blue gone above this
constexpr float kEctIceFullC      = 40.0f;  // ECT reading full ice blue below this (far too cold to push)
constexpr float kEctIceOffC       = 65.0f;  // ... fading to the normal colour by here

// Calm mode: bar hides if no spirited driving; floor it once to wake.
constexpr int   kCalmSpiritedRpm  = 3000;   // any rpm above this resets the timer
constexpr float kCalmAfterS       = 300.0f; // 5 min without spirited driving → calm
constexpr int   kCalmWakeRpm      = 4000;   // wake on this rpm…
constexpr float kCalmWakeThrottle = 70.0f;  // …or this throttle % (L12B TPS reads ~11% closed)

// ── Drivetrain (gear from RPM ÷ road speed) ──────────────────────────────────
// gearRatio[i] = engine rpm per km/h in gear (i+1). The gear shown is the best fit of rpm / speed
// to these (R included), within kGearMatchTolerance; nothing else (no IMU) decides it.
// R and 1st measured on the car with LEARN GEARS (Dec 2026); 2nd-5th from the road notes,
// confirmed right on the gear card. R and 1st sit 2.5 % apart: the closer one wins.
constexpr int   kNumGears       = 5;
constexpr float kGearRpmPerKmh[kNumGears] = {
    140.5f,  // 1st  (measured)
     74.0f,  // 2nd  (5900 / 80)
     49.0f,  // 3rd  (5900 / 120)
     37.0f,  // 4th
     30.5f,  // 5th
};
constexpr float kReverseRpmPerKmh = 137.0f;   // measured
constexpr float kGearMatchTolerance = 0.08f;  // ±8% band to accept a gear
constexpr int   kGearStableMs       = 500;    // candidate must hold this long to show
constexpr int   kGearDropMs         = 150;    // hide stale gear this fast when it breaks
constexpr float kTireCircumferenceM = 1.79f;  // 175/65 R14. TODO(wheels)

// ── Traction / friction circle (g) ────────────────────────────────────────────
constexpr float kTractionLimitG = 0.80f;  // stock tires, dry. TODO(calibrate)
constexpr float kWarnMarginPct  = 0.10f;
constexpr float kDangerRingG    = kTractionLimitG * (1.0f - kWarnMarginPct);
// ── G dial limits (the red ellipse) ──────────────────────────────────────────
// The dial is drawn as a fraction of these limits, one per direction, so the red
// ellipse is "the most this car can do" and sits just past the card's edges.
// They depend on tyres, suspension, pads and road: re-measure after any of those
// change (do a few spirited runs, read CORNER / ACCEL / BRAKE G on the RECORD page,
// put the peaks below). Margin = headroom drawn beyond the measured peak.
// Measured Dec 2026 on the current (worn) tyres, stock suspension:
constexpr float kGPeakLat       = 0.52f;  // cornering, either side (tyres squeal ~0.5 g)
constexpr float kGPeakAccel     = 0.34f;  // full-throttle launch, 1st gear
constexpr float kGMargin        = 1.10f;  // +10 % headroom past the measured peaks
constexpr float kGLimLat        = kGPeakLat   * kGMargin;   // 0.57 g
constexpr float kGLimAccel      = kGPeakAccel * kGMargin;   // 0.37 g
constexpr float kGLimBrake      = 0.55f;  // set by the owner (measured peak 0.43 g); not scaled by the margin
// Altimeter reference: standard mean sea-level pressure (ISA), the default and the
// RESET TO STANDARD value. The barometer reads absolute pressure, so weather moves the
// shown altitude by ~8 m per hPa (±50-80 m over a week is normal). SETTINGS → ALTITUDE
// → I'M HOME stores the reference that makes "here" read kHomeElevationM (NVS "slp").
constexpr float kSeaLevelKpa    = 101.325f;
// Home ground elevation for I'M HOME, metres above mean sea level (a few metres of
// error is < 0.3 hPa, under the sensor's accuracy). Only the elevation is kept, no
// location. Console: set homedm <decimetres>.
constexpr float kHomeElevationM = 9.0f;
constexpr float kGNoiseG        = 0.04f;  // below this is idle/engine vibration: shows 0.00

// ── Power (accelerometer dyno) ───────────────────────────────────────────────
constexpr float kMassKg          = 1010.0f; // kerb ~920 + driver/fuel. TODO(calibrate)
constexpr float kCdA             = 0.68f;   // TODO(calibrate) via coast-down
constexpr float kRollingResist   = 0.013f;
constexpr float kDrivetrainLoss  = 0.15f;
constexpr float kAirDensity      = 1.20f;

// ── Engine power from calculated load (always available, unlike the IMU dyno) ─
// hp = load × T(rpm) × rpm / 7121. L12B: 88 PS @ 6000, 109 Nm @ 4500 (stock).
constexpr float kRatedHp          = 88.0f;  // BHP slider full scale (right edge). Change after a tune / swap.
constexpr int   kTorquePts        = 6;
constexpr float kTorqueRpm[6]     = {1000.0f, 2000.0f, 3000.0f, 4500.0f, 6000.0f, 6800.0f};
constexpr float kTorqueNm[6]      = {  78.0f,   92.0f,  100.0f,  109.0f,  103.0f,   90.0f};

// ── Fuel (speed-density estimate; no MAF on the L12B) ────────────────────────
constexpr float kVolEff          = 0.85f;   // TODO(calibrate) — folded into kFuelCal
constexpr float kStoichAfr       = 13.6f;   // E20 (petrol 14.7, ethanol 9.0, by mass)
constexpr float kFuelDensityKgL  = 0.750f;  // E20
constexpr float kFuelCal         = 1.00f;   // tank-to-tank correction. TODO(calibrate)
constexpr float kTpsClosedPct    = 14.0f;   // ≤ this = throttle closed (raw TPS idles ~11%)

// ── MAP / boost ───────────────────────────────────────────────────────────────
constexpr float kMapBoostThresholdKpa = 105.0f;  // turbo L-swap → MAP gauge becomes boost

// ── Health thresholds (feed the info bar rules in Insights) ──────────────────
constexpr float kCoolantWarnC     = 105.0f;
constexpr float kCoolantCritC     = 110.0f;
constexpr float kIatWarnC         = 60.0f;
constexpr float kVoltLowRunning   = 13.0f;
constexpr float kVoltFailRunning  = 12.2f;   // below this while running: alternator not charging
constexpr float kEctRiseMinC      = 90.0f;   // "rising fast" only once warm …
constexpr float kEctRiseCPerS     = 0.5f;    // … and climbing ≥ 5 °C in 10 s (fan / coolant loss)
constexpr float kVoltDrainOff     = 11.7f;   // below this with the engine OFF (ignition on): the battery is draining
constexpr float kVoltHigh         = 15.0f;
constexpr float kFuelTrimWarnPct  = 12.0f;   // |STFT+LTFT| (E20 shifts LTFT +3..+6)
constexpr float kKnockTimingDeg   = 5.0f;    // advance below this under low-rpm load = retard
constexpr float kIdleMapHighKpa   = 42.0f;   // warm idle MAP above this = lash/cat suspect
constexpr float kCruiseLoadHigh   = 50.0f;   // % load at flat 80 km/h = drag suspect
constexpr float kThermostatLowC   = 75.0f;   // ECT below this at highway cruise
constexpr float kIdleBurnHighLph  = 1.2f;

// ── ELECTRICAL LOAD: fuel change at idle -> electrical watts (estimate) ───────
// W = dL/h x fuel energy x marginal engine efficiency x alternator efficiency. Marginal (not average)
// idle efficiency: the extra fuel for a small extra torque is used far better than idle's base burn.
// Cross-check: ~100 W electrical costs ~0.08 L/h at idle in published tests. Change if you swap fuel.
constexpr float kFuelWhPerL       = 8300.0f;  // E20: 0.8 x 8.9 kWh/L petrol + 0.2 x 5.9 kWh/L ethanol
constexpr float kEngineMarginalEff = 0.25f;
constexpr float kAlternatorEff    = 0.60f;
constexpr float kWattsPerLph      = kFuelWhPerL * kEngineMarginalEff * kAlternatorEff;   // ~1245 W per L/h

}  // namespace vehicle
