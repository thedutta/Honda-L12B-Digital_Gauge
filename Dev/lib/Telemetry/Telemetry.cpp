#include "Telemetry.h"
#include <Arduino.h>
#include <stdio.h>

// One spinlock guarding the store. Critical sections here copy ~100 bytes, so they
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
    data_.stftPct     = s.stftPct;
    data_.ltftPct     = s.ltftPct;
    data_.throttlePct = s.throttlePct;
    data_.loadPct     = s.loadPct;
    data_.batteryV    = s.batteryV;
    data_.o2UpV       = s.o2UpV;
    data_.o2DownV     = s.o2DownV;
    data_.fuelSys     = s.fuelSys;
    data_.dtcCount    = s.dtcCount;
    data_.mil         = s.mil;
    snprintf(data_.dtcCodes, sizeof(data_.dtcCodes), "%s", s.dtcCodes);
    taskEXIT_CRITICAL(&s_mux);
}

void TelemetryStore::writeImu(float latG, float longG, float yawDps) {
    taskENTER_CRITICAL(&s_mux);
    data_.latG   = latG;
    data_.longG  = longG;
    data_.yawDps = yawDps;
    taskEXIT_CRITICAL(&s_mux);
}

void TelemetryStore::writePitch(float pitchSin, bool ok) {
    taskENTER_CRITICAL(&s_mux);
    data_.pitchSin = pitchSin;
    data_.pitchOk  = ok;
    taskEXIT_CRITICAL(&s_mux);
}

void TelemetryStore::writeEnv(float cabinC, float baroKpa, float humidityPct) {
    taskENTER_CRITICAL(&s_mux);
    data_.cabinC      = cabinC;
    data_.baroKpa     = baroKpa;
    data_.humidityPct = humidityPct;
    taskEXIT_CRITICAL(&s_mux);
}

void TelemetryStore::setSensorStatus(bool imuOk, bool baroOk, bool hasHumidity) {
    taskENTER_CRITICAL(&s_mux);
    data_.imuOk       = imuOk;
    data_.baroOk      = baroOk;
    data_.hasHumidity = hasHumidity;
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

void TelemetryStore::setRecStorage(uint8_t fillPct, bool wrapping) {
    taskENTER_CRITICAL(&s_mux);
    data_.recFillPct  = fillPct;
    data_.recWrapping = wrapping;
    taskEXIT_CRITICAL(&s_mux);
}

bool TelemetryStore::isCanFresh(uint32_t nowMs, uint32_t timeoutMs) const {
    taskENTER_CRITICAL(&s_mux);
    bool ok = data_.canOk && (nowMs - data_.lastCanMs) < timeoutMs;
    taskEXIT_CRITICAL(&s_mux);
    return ok;
}
