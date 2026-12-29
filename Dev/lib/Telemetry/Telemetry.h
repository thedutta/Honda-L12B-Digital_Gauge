// ─────────────────────────────────────────────────────────────────────────────
//  Telemetry — the shared RAW sensor snapshot store.
//
//  Producers (OBD poller, IMU, BME280, demo source) write their own fields;
//  consumers take a coherent snapshot(). Everything DERIVED (gear, mileage,
//  power, grade, alerts, smart-mode focus) lives in Insights, not here.
//
//  A short portMUX critical section guarantees consistency without a mutex
//  (no priority inversion stalling the CAN task on the single-core C3).
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>

struct TelemetryData {
    // ── Engine (OBD-II Mode 01) ──
    float rpm         = 0.0f;   // 0x0C
    float speedKmh    = 0.0f;   // 0x0D
    float coolantC    = 0.0f;   // 0x05
    float iatC        = 0.0f;   // 0x0F
    float mapKpa      = 0.0f;   // 0x0B
    float timingAdv   = 0.0f;   // 0x0E  ° BTDC
    float stftPct     = 0.0f;   // 0x06
    float ltftPct     = 0.0f;   // 0x07
    float throttlePct = 0.0f;   // 0x11  raw TPS (L12B idles ~11%)
    float loadPct     = 0.0f;   // 0x04
    float batteryV    = 0.0f;   // 0x42  control module voltage
    float o2UpV       = 0.0f;   // 0x14  B1S1 narrowband volts
    float o2DownV     = 0.0f;   // 0x15  B1S2 volts
    uint8_t fuelSys   = 0;      // 0x03 A: 1 OL cold, 2 CL, 4 OL load/decel, 8 OL fault, 16 CL fault
    uint8_t dtcCount  = 0;      // 0x01 A & 0x7F
    bool    mil       = false;  // 0x01 A bit 7
    char    dtcCodes[24] = {0}; // Mode 03 stored codes, e.g. "P0420 P0171" (first few)

    // ── IMU (car frame, after mount-angle calibration) ──
    // Specific force INCLUDING the gravity component — Insights separates
    // grade from acceleration using d(speed)/dt.
    float latG        = 0.0f;   // + = right
    float longG       = 0.0f;   // + = forward
    float yawDps      = 0.0f;   // + = turning right
    // Pitch from gyro + gravity fusion (Sensors): sin(nose-up angle). Not fooled by
    // acceleration, so Insights uses it for grade when pitchOk.
    float pitchSin    = 0.0f;
    bool  pitchOk     = false;

    // ── Environment (GY-BMEP280: BMP280 or BME280, cabin) ──
    float cabinC      = 0.0f;
    float baroKpa     = 101.3f;
    float humidityPct = 0.0f;

    // ── Meta ──
    bool     canOk        = false;
    bool     imuOk        = false;  // IMU answering (G / GRADE dim when false)
    bool     baroOk       = false;
    bool     hasHumidity  = false;  // BME280 die; a BMP280 has no humidity (humidityPct stays 0)
    uint32_t lastCanMs    = 0;
    bool     recording    = false;
    uint16_t runNumber    = 0;
    uint32_t sampleCount  = 0;
    uint8_t  recFillPct   = 0;      // flash used of what runs may use (0..100)
    bool     recWrapping  = false;  // the run being recorded overwrites its own oldest data
};

class TelemetryStore {
public:
    void begin();
    TelemetryData snapshot() const;

    void writeEngine(const TelemetryData& src);   // engine + OBD status fields
    void writeImu(float latG, float longG, float yawDps);
    void writePitch(float pitchSin, bool ok);
    void writeEnv(float cabinC, float baroKpa, float humidityPct);
    void setCanStatus(bool ok, uint32_t stampMs);
    void setSensorStatus(bool imuOk, bool baroOk, bool hasHumidity);
    void setRecording(bool on, uint16_t runNumber, uint32_t sampleCount);
    void setRecStorage(uint8_t fillPct, bool wrapping);

    bool isCanFresh(uint32_t nowMs, uint32_t timeoutMs = 1000) const;

private:
    TelemetryData data_;
};

extern TelemetryStore Telemetry;
