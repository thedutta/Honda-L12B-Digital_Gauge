#include "Telemetry.h"
#include <Arduino.h>

// One spinlock guarding the store. Critical sections here copy ~80 bytes, so they
// last well under a microsecond — negligible impact on CAN latency.
static portMUX_TYPE s_mux = portMUX_INITIALIZER_UNLOCKED;

TelemetryStore Telemetry;

void TelemetryStore::begin() {
    taskENTER_CRITICAL(&s_mux);
    data_ = TelemetryData{};
    taskEXIT_CRITICAL(&s_mux);
}

TelemetryData TelemetryStore::snapshot() const {
    taskENTER_CRITICAL(&s_mux);
    TelemetryData copy = data_;
    taskEXIT_CRITICAL(&s_mux);
    return copy;
}

void TelemetryStore::writeEngine(const TelemetryData& s) {
    taskENTER_CRITICAL(&s_mux);
    data_.rpm         = s.rpm;
    data_.speedKmh    = s.speedKmh;
    data_.coolantC    = s.coolantC;
    data_.iatC        = s.iatC;
    data_.mapKpa      = s.mapKpa;
    data_.timingAdv   = s.timingAdv;
    data_.ltftPct     = s.ltftPct;
    data_.stftPct     = s.stftPct;
    data_.throttlePct = s.throttlePct;
    data_.loadPct     = s.loadPct;
    data_.batteryV    = s.batteryV;
    taskEXIT_CRITICAL(&s_mux);
}

void TelemetryStore::writeDerived(int8_t gear, bool shiftUp) {
    taskENTER_CRITICAL(&s_mux);
    data_.gear    = gear;
    data_.shiftUp = shiftUp;
    taskEXIT_CRITICAL(&s_mux);
}

void TelemetryStore::writeImu(float latG, float longG, float peakLatG, float peakLongG) {
    taskENTER_CRITICAL(&s_mux);
    data_.latG      = latG;
    data_.longG     = longG;
    data_.peakLatG  = peakLatG;
    data_.peakLongG = peakLongG;
    taskEXIT_CRITICAL(&s_mux);
}

void TelemetryStore::writePower(float hp, float peakHp, float zeroTo100s) {
    taskENTER_CRITICAL(&s_mux);
    data_.powerHp     = hp;
    data_.peakPowerHp = peakHp;
    data_.zeroTo100s  = zeroTo100s;
    taskEXIT_CRITICAL(&s_mux);
}

void TelemetryStore::setCanStatus(bool ok, uint32_t stampMs) {
    taskENTER_CRITICAL(&s_mux);
    data_.canOk     = ok;
    data_.lastCanMs = stampMs;
    taskEXIT_CRITICAL(&s_mux);
}

void TelemetryStore::setRecording(bool on, uint16_t runNumber, uint32_t sampleCount) {
    taskENTER_CRITICAL(&s_mux);
    data_.recording   = on;
    data_.runNumber   = runNumber;
    data_.sampleCount = sampleCount;
    taskEXIT_CRITICAL(&s_mux);
}

bool TelemetryStore::isCanFresh(uint32_t nowMs, uint32_t timeoutMs) const {
    taskENTER_CRITICAL(&s_mux);
    bool ok = data_.canOk && (nowMs - data_.lastCanMs) < timeoutMs;
    taskEXIT_CRITICAL(&s_mux);
    return ok;
}
