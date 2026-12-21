// ─────────────────────────────────────────────────────────────────────────────
//  Sensors — the I²C bus: IMU (GY-521 / MPU6050 family) + barometer (GY-BMEP280).
//
//  Both drivers are register-level (no third-party libs) and identify the actual
//  die at runtime, because these modules are routinely shipped with a different
//  chip than the label says:
//    IMU  WHO_AM_I 0x75:  0x68 MPU6050 · 0x70 MPU6500 · 0x71 MPU9250 ·
//                         0x72 / 0x98 clones (ICM-20689-like). Same data registers.
//    Baro chip ID 0xD0:   0x58 BMP280 (no humidity) · 0x60 BME280 · 0x56/0x57 BMP samples.
//
//  Car frame: the IMU can be mounted at any angle.
//   • "up"  is LEVELLED from gravity at rest (auto on first boot after 2 s of
//     stillness, or on demand: A+B). Do it on flat ground — any slope here
//     becomes a permanent grade offset.
//   • "forward" is LEARNED while driving: the horizontal specific force is
//     correlated with the speed-derived acceleration during straight-line
//     accel/braking. Until learned, IMU_FWD_AXIS from config.h is used.
//   Both are stored in NVS and survive power-off.
//
//  Failure: a sensor that stops answering is marked not-OK in Telemetry (the UI
//  dims its cards — never a frozen value) and is re-probed every 2 s.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <Arduino.h>

namespace sensors {

void begin(uint32_t nowMs);
// speedAccelG: d(speed)/dt in g from Insights; speedValid: ECU data live and moving
// stopped: ECU live and the car at ~0 km/h (a sure standstill, engine shake or not)
void update(uint32_t nowMs, float speedAccelG, bool speedValid, bool stopped = false);

void requestLevel();            // re-level "up" at the next 2 s of stillness (A+B)
bool levelPending();
bool atRest();                  // the IMU rest detector (SETTINGS' "parked" without the ECU)

bool    imuOk();
bool    baroOk();
uint8_t imuId();                // WHO_AM_I value, 0 = not found
uint8_t baroId();               // chip ID, 0 = not found
bool    forwardLearned();

// Mounting calibration from the USB console (imu / imucal).
// raw: last accel sample (g, sensor frame); up/fwd: current unit vectors.
void imuDebug(float* raw, float* up, float* fwd, bool* levelled, bool* fwdLearned);
// pitch (deg), rest state, accel/gyro deviation, |gyro bias| (deg/s)
void pitchDebug(float* pitchDeg, bool* rest, float* aDev, float* gDev, float* biasMag);
// Store up and forward (sensor frame, any length). fwd is made orthogonal to up.
// Marks both as calibrated so nothing re-learns them. false if degenerate.
bool setCalibration(const float* up, const float* fwd);

}  // namespace sensors
