// ─────────────────────────────────────────────────────────────────────────────
//  Telemetry — the shared snapshot store.
//
//  Producers (CAN task, IMU task, PowerEstimator) write their own fields; the
//  render/LED/recorder consumers take a coherent snapshot(). A short portMUX
//  critical section guarantees consistency without a task-blocking mutex, which
//  matters on the single-core C3 (no priority inversion stalling the CAN task).
//
//  Unknown / not-yet-read values are NAN (floats) or -1 (ints). Check isCanFresh()
//  before trusting engine fields.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>

// Plain-old-data snapshot passed around by value.
struct TelemetryData {
    // ── Engine (OBD-II Mode 01) ──
    float rpm         = 0.0f;   // 0x0C
    float speedKmh    = 0.0f;   // 0x0D
    float coolantC    = 0.0f;   // 0x05
    float iatC        = 0.0f;   // 0x0F
    float mapKpa      = 0.0f;   // 0x0B
    float timingAdv   = 0.0f;   // 0x0E
    float ltftPct     = 0.0f;   // 0x07
    float stftPct     = 0.0f;   // 0x06
    float throttlePct = 0.0f;   // 0x11
    float loadPct     = 0.0f;   // 0x04
    float batteryV    = 0.0f;   // 0x42 (control module voltage)

    // ── Derived ──
    int8_t gear       = -1;     // 1..5, -1 = neutral/unknown
    bool   shiftUp    = false;  // rpm >= shift threshold

    // ── IMU (g) ──
    float latG        = 0.0f;
    float longG       = 0.0f;
    float peakLatG    = 0.0f;
    float peakLongG   = 0.0f;

    // ── PowerEstimator ──
    float powerHp     = 0.0f;
    float peakPowerHp = 0.0f;
    float zeroTo100s  = 0.0f;   // last completed 0-100 km/h time, 0 = none

    // ── Meta ──
    bool     canOk        = false;
    uint32_t lastCanMs    = 0;
    bool     recording    = false;
    uint16_t runNumber    = 0;
    uint32_t sampleCount  = 0;
};

class TelemetryStore {
public:
    void begin();

    // Coherent snapshot for consumers.
    TelemetryData snapshot() const;

    // Producer-scoped writers (each locks briefly).
    void writeEngine(const TelemetryData& src);   // copies engine + battery fields
    void writeDerived(int8_t gear, bool shiftUp);
    void writeImu(float latG, float longG, float peakLatG, float peakLongG);
    void writePower(float hp, float peakHp, float zeroTo100s);
    void setCanStatus(bool ok, uint32_t stampMs);
    void setRecording(bool on, uint16_t runNumber, uint32_t sampleCount);

    // True if a CAN update landed within timeoutMs.
    bool isCanFresh(uint32_t nowMs, uint32_t timeoutMs = 1000) const;

private:
    TelemetryData data_;
};

// Single global instance (defined in Telemetry.cpp).
extern TelemetryStore Telemetry;
