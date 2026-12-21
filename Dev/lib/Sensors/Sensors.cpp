#include "Sensors.h"
#include <Wire.h>
#include <Preferences.h>
#include <math.h>
#include "config.h"
#include "Telemetry.h"

namespace sensors {

// ── I²C helpers ──────────────────────────────────────────────────────────────
static bool wr(uint8_t addr, uint8_t reg, uint8_t val) {
    Wire.beginTransmission(addr);
    Wire.write(reg);
    Wire.write(val);
    return Wire.endTransmission() == 0;
}

static bool rd(uint8_t addr, uint8_t reg, uint8_t* buf, uint8_t n) {
    Wire.beginTransmission(addr);
    Wire.write(reg);
    if (Wire.endTransmission(false) != 0) return false;
    if (Wire.requestFrom((int)addr, (int)n) != n) return false;
    for (uint8_t i = 0; i < n; i++) buf[i] = Wire.read();
    return true;
}

// A sensor reset mid-read (ESP restarted, sensor didn't) can hold SDA low forever.
// Clock SCL until the slave lets go, then issue a STOP. Standard I²C bus recovery.
static void busClear() {
    pinMode(PIN_I2C_SDA, INPUT_PULLUP);
    pinMode(PIN_I2C_SCL, INPUT_PULLUP);
    delayMicroseconds(10);
    if (digitalRead(PIN_I2C_SDA) == HIGH) return;
    pinMode(PIN_I2C_SCL, OUTPUT_OPEN_DRAIN);
    for (int i = 0; i < 9 && digitalRead(PIN_I2C_SDA) == LOW; i++) {
        digitalWrite(PIN_I2C_SCL, LOW);  delayMicroseconds(5);
        digitalWrite(PIN_I2C_SCL, HIGH); delayMicroseconds(5);
    }
    pinMode(PIN_I2C_SDA, OUTPUT_OPEN_DRAIN);              // STOP: SDA low → high while SCL high
    digitalWrite(PIN_I2C_SDA, LOW);  delayMicroseconds(5);
    digitalWrite(PIN_I2C_SDA, HIGH); delayMicroseconds(5);
    pinMode(PIN_I2C_SDA, INPUT_PULLUP);
    pinMode(PIN_I2C_SCL, INPUT_PULLUP);
}

// ── vector helpers ───────────────────────────────────────────────────────────
static float dot3(const float* a, const float* b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
static bool norm3(float* v) {
    float m = sqrtf(dot3(v, v));
    if (!(m > 1e-4f) || !isfinite(m)) return false;
    v[0] /= m; v[1] /= m; v[2] /= m;
    return true;
}
static void cross3(const float* a, const float* b, float* o) {
    o[0] = a[1] * b[2] - a[2] * b[1];
    o[1] = a[2] * b[0] - a[0] * b[2];
    o[2] = a[0] * b[1] - a[1] * b[0];
}
static void axisVec(int axis, int sign, float* v) { v[0] = v[1] = v[2] = 0.0f; v[axis] = (float)sign; }

// ═════════════════════════════════════════════════════════════════════════════
//  IMU — MPU6050 family
// ═════════════════════════════════════════════════════════════════════════════
static uint8_t  s_imuAddr = 0, s_imuId = 0;
static bool     s_imuOk = false;
static uint8_t  s_imuFails = 0;
static uint32_t s_imuMs = 0, s_imuProbeMs = 0;

static const float kAccLsb  = 8192.0f;    // ±4 g
static const float kGyroLsb = 65.5f;      // ±500 °/s

static bool imuProbe() {
    const uint8_t addrs[2] = { IMU_I2C_ADDR, IMU_I2C_ADDR_ALT };
    for (int k = 0; k < 2; k++) {
        uint8_t id = 0;
        if (!rd(addrs[k], 0x75, &id, 1) || id == 0x00 || id == 0xFF) continue;
        uint8_t a = addrs[k];
        bool ok = wr(a, 0x6B, 0x01)                     // PWR_MGMT_1: wake, PLL on gyro X
               && wr(a, 0x19, 9)                        // SMPLRT_DIV: 1 kHz / 10 = 100 Hz
               && wr(a, 0x1A, 0x04)                     // CONFIG: DLPF ~20 Hz (engine vibration)
               && wr(a, 0x1B, 0x08)                     // GYRO_CONFIG: ±500 °/s
               && wr(a, 0x1C, 0x08);                    // ACCEL_CONFIG: ±4 g
        if (ok && id != 0x68) wr(a, 0x1D, 0x04);        // 6500-class: separate accel DLPF ~20 Hz
        if (!ok) continue;
        s_imuAddr = a; s_imuId = id;
        return true;
    }
    s_imuId = 0;
    return false;
}

// car-frame calibration (persisted)
static Preferences s_prefs;
static float s_up[3]  = { 0, 0, 1 };        // unit "up" in the sensor frame
static float s_fwd[3] = { 1, 0, 0 };        // unit forward guess (sensor frame)
static bool  s_levelled = false, s_fwdLearned = false, s_levelReq = false;
static float s_bias[3] = { 0, 0, 0 };       // gyro bias, °/s (learned at rest, not stored)
static float s_raw[3] = { 0, 0, 1 };        // last accel sample (console 'imu')
static float s_fLat = 0, s_fLon = 0, s_fYaw = 0; // de-noised outputs
// pitch (nose-up, rad): gyro-integrated, pulled toward gravity only when that's trustworthy
static float s_pitch = 0.0f;
static bool  s_pitchInit = false;
static bool  s_biasSeeded = false;

// stillness detector + accumulators
static float    s_aEma[3] = { 0, 0, 0 }, s_gEma[3] = { 0, 0, 0 };
static float    s_aDev = 1.0f, s_gDev = 10.0f;
static uint32_t s_stillSinceMs = 0;
static float    s_sumA[3], s_sumG[3];
static int      s_sumN = 0;

// forward learning
static float s_learn[3] = { 0, 0, 0 };
static float s_learnW = 0.0f;

static void saveCal() {
    s_prefs.putBytes("up", s_up, sizeof(s_up));
    s_prefs.putBytes("fwd", s_fwd, sizeof(s_fwd));
    s_prefs.putBool("lv", s_levelled);
    s_prefs.putBool("fl", s_fwdLearned);
}

static void loadCal() {
    axisVec(IMU_DEFAULT_UP_AXIS, IMU_DEFAULT_UP_SIGN, s_up);
    axisVec(IMU_DEFAULT_FWD_AXIS, IMU_DEFAULT_FWD_SIGN, s_fwd);
    s_levelled = s_prefs.getBool("lv", false);
    s_fwdLearned = s_prefs.getBool("fl", false);
    float u[3], f[3];
    if (s_levelled && s_prefs.getBytes("up", u, sizeof(u)) == sizeof(u) && norm3(u)) memcpy(s_up, u, sizeof(u));
    else s_levelled = false;
    if (s_fwdLearned && s_prefs.getBytes("fwd", f, sizeof(f)) == sizeof(f) && norm3(f)) memcpy(s_fwd, f, sizeof(f));
    else s_fwdLearned = false;
    float gb[3];                                          // last known gyro bias: right from power-on
    if (s_prefs.getBytes("gb", gb, sizeof(gb)) == sizeof(gb) && isfinite(gb[0] + gb[1] + gb[2]) &&
        fabsf(gb[0]) < 20.0f && fabsf(gb[1]) < 20.0f && fabsf(gb[2]) < 20.0f) {
        memcpy(s_bias, gb, sizeof(gb));
        s_biasSeeded = true;
    }
}

// forward and right, orthogonal to up
static bool basis(float* f, float* r) {
    memcpy(f, s_fwd, sizeof(s_fwd));
    float k = dot3(f, s_up);
    for (int i = 0; i < 3; i++) f[i] -= k * s_up[i];
    if (!norm3(f) || fabsf(k) > 0.9f) {                 // guess ~parallel to up: pick any horizontal axis
        float alt[3]; axisVec(fabsf(s_up[0]) < 0.7f ? 0 : 1, 1, alt);
        k = dot3(alt, s_up);
        for (int i = 0; i < 3; i++) f[i] = alt[i] - k * s_up[i];
        if (!norm3(f)) return false;
    }
    cross3(f, s_up, r);                                  // forward × up = right
    return true;
}

static bool s_rest = false;
static void imuSample(uint32_t now, float speedAccelG, bool speedValid, bool stopped) {
    uint8_t b[14];
    if (!rd(s_imuAddr, 0x3B, b, 14)) {
        if (++s_imuFails >= 3) s_imuOk = false;
        return;
    }
    s_imuFails = 0;
    float a[3], g[3];
    for (int i = 0; i < 3; i++) {
        a[i] = (int16_t)((b[2 * i] << 8) | b[2 * i + 1]) / kAccLsb;
        g[i] = (int16_t)((b[8 + 2 * i] << 8) | b[9 + 2 * i]) / kGyroLsb;
    }
    float amag = sqrtf(dot3(a, a));
    if (!isfinite(amag) || amag < 0.2f || amag > 4.5f) return;   // glitch / not settled: ignore
    s_imuOk = true;
    memcpy(s_raw, a, sizeof(a));

    // stillness: small deviation from a ~0.5 s mean, and not moving per the ECU
    const float k = 0.02f;                               // 100 Hz → τ ≈ 0.5 s
    float ad = 0.0f, gd = 0.0f;
    for (int i = 0; i < 3; i++) {
        s_aEma[i] += (a[i] - s_aEma[i]) * k;
        s_gEma[i] += (g[i] - s_gEma[i]) * k;
        ad += fabsf(a[i] - s_aEma[i]);
        gd += fabsf(g[i] - s_gEma[i]);
    }
    s_aDev += (ad - s_aDev) * 0.05f;
    s_gDev += (gd - s_gDev) * 0.05f;
    bool still = !speedValid && s_aDev < 0.03f && s_gDev < 1.5f && fabsf(amag - 1.0f) < 0.08f;
    // rest (for pitch + gyro bias): a sure ECU standstill, or - without the ECU - no rotation,
    // steady gravity and only engine-shake-sized wobble. Looser than `still` (which levels).
    float gr0 = g[0] - s_bias[0], gr1 = g[1] - s_bias[1], gr2 = g[2] - s_bias[2];
    float gRate = sqrtf(gr0 * gr0 + gr1 * gr1 + gr2 * gr2);
    static float s_gRateEma = 0.0f;
    s_gRateEma += (gRate - s_gRateEma) * 0.05f;
    s_rest = !speedValid && (stopped || still ||
             (s_gRateEma < (s_biasSeeded ? 2.0f : 6.0f) && s_aDev < 0.08f && fabsf(amag - 1.0f) < 0.06f));
    if (s_rest) {                                        // keep the gyro bias fresh while stopped (τ ≈ 5 s)
        for (int i = 0; i < 3; i++) s_bias[i] += (s_gEma[i] - s_bias[i]) * 0.002f;
    }
    if (!still) { s_stillSinceMs = 0; s_sumN = 0; }
    else {
        if (s_stillSinceMs == 0) { s_stillSinceMs = now; s_sumN = 0; for (int i = 0; i < 3; i++) s_sumA[i] = s_sumG[i] = 0.0f; }
        for (int i = 0; i < 3; i++) { s_sumA[i] += a[i]; s_sumG[i] += g[i]; }
        s_sumN++;
        if (now - s_stillSinceMs >= 2000 && s_sumN > 50) {
            float m[3] = { s_sumA[0] / s_sumN, s_sumA[1] / s_sumN, s_sumA[2] / s_sumN };
            for (int i = 0; i < 3; i++) {                // gyro bias: seed, then track slowly
                float gb = s_sumG[i] / s_sumN;
                s_bias[i] = s_biasSeeded ? s_bias[i] + (gb - s_bias[i]) * 0.2f : gb;
            }
            s_biasSeeded = true;
            static bool s_biasSaved = false;
            static float s_biasSavedV[3] = { 0, 0, 0 };
            float dv = fabsf(s_bias[0] - s_biasSavedV[0]) + fabsf(s_bias[1] - s_biasSavedV[1]) + fabsf(s_bias[2] - s_biasSavedV[2]);
            if (!s_biasSaved || dv > 0.5f) {             // once per power-on, or after a real shift (flash wear)
                s_prefs.putBytes("gb", s_bias, sizeof(s_bias));
                memcpy(s_biasSavedV, s_bias, sizeof(s_bias));
                s_biasSaved = true;
            }
            if ((!s_levelled || s_levelReq) && norm3(m)) {
                memcpy(s_up, m, sizeof(m));
                s_levelled = true; s_levelReq = false;
                saveCal();
            }
            s_stillSinceMs = now; s_sumN = 0;            // next window
            for (int i = 0; i < 3; i++) s_sumA[i] = s_sumG[i] = 0.0f;
        }
    }

    float f[3], r[3];
    if (!basis(f, r)) return;
    float yaw = -((g[0] - s_bias[0]) * s_up[0] + (g[1] - s_bias[1]) * s_up[1] + (g[2] - s_bias[2]) * s_up[2]);

    // learn forward: straight-line accel/braking → the horizontal force points along ±forward
    if (s_levelled && !s_fwdLearned && speedValid && fabsf(speedAccelG) > 0.12f && fabsf(yaw) < 4.0f) {
        float ku = dot3(a, s_up);
        float w = fminf(fabsf(speedAccelG), 0.4f) * 0.01f;      // g·s
        float sg = speedAccelG > 0.0f ? 1.0f : -1.0f;
        for (int i = 0; i < 3; i++) s_learn[i] += sg * (a[i] - ku * s_up[i]) * 0.01f;
        s_learnW += w;
        if (s_learnW > 2.0f) {                            // e.g. ~10 s total at 0.2 g
            float L[3] = { s_learn[0], s_learn[1], s_learn[2] };
            float consistency = sqrtf(dot3(L, L)) / s_learnW;
            if (consistency > 0.5f && norm3(L)) {
                memcpy(s_fwd, L, sizeof(L));
                s_fwdLearned = true;
                saveCal();
            }
            s_learn[0] = s_learn[1] = s_learn[2] = 0.0f; s_learnW = 0.0f;   // retry if inconsistent
        }
    }

    float lon = dot3(a, f), lat = dot3(a, r);

    // Pitch. The accelerometer's forward axis reads sin(pitch) + acceleration, so on its
    // own every launch looks like a hill. The gyro's rotation about the right axis is
    // the true pitch rate (positive = nose up) and ignores acceleration; integrate it and
    // correct its slow drift toward gravity: fast when still, gently when the ECU speed
    // lets us remove the acceleration, barely at all when moving without speed.
    {
        float sinRef = lon - (speedValid ? speedAccelG : 0.0f);
        if (sinRef > 0.5f) sinRef = 0.5f;
        if (sinRef < -0.5f) sinRef = -0.5f;
        float ref = asinf(sinRef);
        if (!s_pitchInit) { s_pitch = ref; s_pitchInit = true; }
        float q = ((g[0] - s_bias[0]) * r[0] + (g[1] - s_bias[1]) * r[1] + (g[2] - s_bias[2]) * r[2]) * 0.0174533f;
        const float dt = 0.01f;
        float tau = s_rest ? 0.4f : (speedValid ? 3.0f : 8.0f);
        if (!s_biasSeeded) tau = fminf(tau, 2.0f);       // unknown gyro bias: lean on gravity
        if (isfinite(q)) s_pitch += q * dt;
        s_pitch += (ref - s_pitch) * (dt / tau);
        if (s_pitch > 0.6f) s_pitch = 0.6f;
        if (s_pitch < -0.6f) s_pitch = -0.6f;
        if (!isfinite(s_pitch)) s_pitch = ref;
        Telemetry.writePitch(sinf(s_pitch), s_levelled);
    }
    if (isfinite(lon) && isfinite(lat) && isfinite(yaw)) {
        const float kf = 0.18f;                          // 100 Hz EMA, τ ≈ 50 ms: kills engine shake, keeps transients
        s_fLat += (lat - s_fLat) * kf; s_fLon += (lon - s_fLon) * kf; s_fYaw += (yaw - s_fYaw) * kf;
        Telemetry.writeImu(s_fLat, s_fLon, s_fYaw);
    }
}

// ═════════════════════════════════════════════════════════════════════════════
//  Barometer — BMP280 / BME280 (Bosch integer compensation, datasheet §4.2.3/§8)
// ═════════════════════════════════════════════════════════════════════════════
static uint8_t  s_bAddr = 0, s_bId = 0;
static bool     s_bOk = false, s_hasHum = false;
static uint8_t  s_bFails = 0;
static uint32_t s_bMs = 0, s_bProbeMs = 0;
static uint16_t T1, P1;
static int16_t  T2, T3, P2, P3, P4, P5, P6, P7, P8, P9;
static uint8_t  H1, H3;
static int16_t  H2, H4, H5;
static int8_t   H6;

static bool baroProbe() {
    const uint8_t addrs[2] = { BARO_I2C_ADDR, BARO_I2C_ADDR_ALT };
    for (int k = 0; k < 2; k++) {
        uint8_t a = addrs[k], id = 0;
        if (!rd(a, 0xD0, &id, 1)) continue;
        if (id != 0x58 && id != 0x60 && id != 0x56 && id != 0x57) continue;
        wr(a, 0xE0, 0xB6);                               // soft reset
        delay(5);                                        // NVM → calibration registers copy
        uint8_t c[24];
        if (!rd(a, 0x88, c, 24)) continue;
        T1 = c[0] | (c[1] << 8);  T2 = c[2] | (c[3] << 8);  T3 = c[4] | (c[5] << 8);
        P1 = c[6] | (c[7] << 8);  P2 = c[8] | (c[9] << 8);  P3 = c[10] | (c[11] << 8);
        P4 = c[12] | (c[13] << 8); P5 = c[14] | (c[15] << 8); P6 = c[16] | (c[17] << 8);
        P7 = c[18] | (c[19] << 8); P8 = c[20] | (c[21] << 8); P9 = c[22] | (c[23] << 8);
        s_hasHum = (id == 0x60);
        if (s_hasHum) {
            uint8_t h[7];
            if (!rd(a, 0xA1, &H1, 1) || !rd(a, 0xE1, h, 7)) continue;
            H2 = h[0] | (h[1] << 8);
            H3 = h[2];
            H4 = (int16_t)((int8_t)h[3] * 16) | (h[4] & 0x0F);
            H5 = (int16_t)((int8_t)h[5] * 16) | (h[4] >> 4);
            H6 = (int8_t)h[6];
            wr(a, 0xF2, 0x01);                           // humidity ×1 (must precede ctrl_meas)
        }
        bool ok = wr(a, 0xF5, 0x50)                      // standby 125 ms, IIR filter ×16
               && wr(a, 0xF4, 0x57);                     // temp ×2, pressure ×16, normal mode
        if (!ok) continue;
        s_bAddr = a; s_bId = id;
        return true;
    }
    s_bId = 0;
    return false;
}

static void baroSample() {
    uint8_t b[8];
    uint8_t n = s_hasHum ? 8 : 6;
    if (!rd(s_bAddr, 0xF7, b, n)) {
        if (++s_bFails >= 3) s_bOk = false;
        return;
    }
    s_bFails = 0;
    int32_t adcP = ((int32_t)b[0] << 12) | ((int32_t)b[1] << 4) | (b[2] >> 4);
    int32_t adcT = ((int32_t)b[3] << 12) | ((int32_t)b[4] << 4) | (b[5] >> 4);
    if (adcP == 0x80000 || adcT == 0x80000) return;     // first conversion not done yet

    int32_t v1 = ((((adcT >> 3) - ((int32_t)T1 << 1))) * (int32_t)T2) >> 11;
    int32_t v2 = (((((adcT >> 4) - (int32_t)T1) * ((adcT >> 4) - (int32_t)T1)) >> 12) * (int32_t)T3) >> 14;
    int32_t tFine = v1 + v2;
    float tempC = ((tFine * 5 + 128) >> 8) / 100.0f;

    int64_t p1 = (int64_t)tFine - 128000;
    int64_t p2 = p1 * p1 * (int64_t)P6;
    p2 = p2 + ((p1 * (int64_t)P5) << 17);
    p2 = p2 + (((int64_t)P4) << 35);
    p1 = ((p1 * p1 * (int64_t)P3) >> 8) + ((p1 * (int64_t)P2) << 12);
    p1 = ((((int64_t)1) << 47) + p1) * ((int64_t)P1) >> 33;
    if (p1 == 0) return;
    int64_t p = 1048576 - adcP;
    p = (((p << 31) - p2) * 3125) / p1;
    p1 = (((int64_t)P9) * (p >> 13) * (p >> 13)) >> 25;
    p2 = (((int64_t)P8) * p) >> 19;
    p = ((p + p1 + p2) >> 8) + (((int64_t)P7) << 4);
    float kPa = (p / 256.0f) / 1000.0f;

    float rh = 0.0f;
    if (s_hasHum) {
        int32_t adcH = ((int32_t)b[6] << 8) | b[7];
        int32_t v = tFine - 76800;
        v = (((((adcH << 14) - (((int32_t)H4) << 20) - (((int32_t)H5) * v)) + 16384) >> 15) *
             (((((((v * ((int32_t)H6)) >> 10) * (((v * ((int32_t)H3)) >> 11) + 32768)) >> 10) + 2097152) *
               ((int32_t)H2) + 8192) >> 14));
        v = v - (((((v >> 15) * (v >> 15)) >> 7) * ((int32_t)H1)) >> 4);
        if (v < 0) v = 0;
        if (v > 419430400) v = 419430400;
        rh = (v >> 12) / 1024.0f;
    }
    if (kPa < 30.0f || kPa > 115.0f || tempC < -40.0f || tempC > 85.0f) return;   // implausible: drop
    s_bOk = true;
    Telemetry.writeEnv(tempC, kPa, rh);
}

// ═════════════════════════════════════════════════════════════════════════════
void begin(uint32_t now) {
    busClear();
    Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL, I2C_CLOCK_HZ);
    Wire.setTimeOut(10);                                 // a dead bus can't stall the gauge
    s_prefs.begin("imu", false);
    loadCal();
    s_imuOk = imuProbe();
    s_bOk = baroProbe();
    s_imuProbeMs = s_bProbeMs = now;
    Telemetry.setSensorStatus(s_imuOk, s_bOk, s_hasHum);
    Serial.printf("I2C: IMU %s (WHO_AM_I 0x%02X @0x%02X), baro %s (ID 0x%02X @0x%02X%s), level %s, fwd %s\n",
                  s_imuOk ? "ok" : "MISSING", s_imuId, s_imuAddr,
                  s_bOk ? "ok" : "MISSING", s_bId, s_bAddr, s_hasHum ? ", humidity" : ", no humidity",
                  s_levelled ? "stored" : "pending", s_fwdLearned ? "learned" : "default axis");
}

void update(uint32_t now, float speedAccelG, bool speedValid, bool stopped) {
    if (s_imuOk) {
        if (now - s_imuMs >= 10) { s_imuMs = now; imuSample(now, speedAccelG, speedValid, stopped); }
    } else if (now - s_imuProbeMs >= 2000) {
        s_imuProbeMs = now;
        s_imuOk = imuProbe();
    }
    if (s_bOk) {
        if (now - s_bMs >= 100) { s_bMs = now; baroSample(); }
    } else if (now - s_bProbeMs >= 2000) {
        s_bProbeMs = now;
        s_bOk = baroProbe();
    }
    if (!s_imuOk) { Telemetry.writeImu(0.0f, 0.0f, 0.0f); Telemetry.writePitch(0.0f, false); }  // never a frozen g
    Telemetry.setSensorStatus(s_imuOk, s_bOk, s_hasHum);
}

void requestLevel() { s_levelReq = true; s_stillSinceMs = 0; }
bool levelPending()  { return s_levelReq; }
bool imuOk()         { return s_imuOk; }
bool baroOk()        { return s_bOk; }
uint8_t imuId()      { return s_imuId; }
uint8_t baroId()     { return s_bId; }
bool forwardLearned() { return s_fwdLearned; }

void imuDebug(float* raw, float* up, float* fwd, bool* levelled, bool* fwdLearned) {
    memcpy(raw, s_raw, sizeof(s_raw));
    memcpy(up, s_up, sizeof(s_up));
    memcpy(fwd, s_fwd, sizeof(s_fwd));
    *levelled = s_levelled;
    *fwdLearned = s_fwdLearned;
}

bool atRest() { return s_rest; }

void pitchDebug(float* pitchDeg, bool* rest, float* aDev, float* gDev, float* biasMag) {
    *pitchDeg = s_pitch * 57.29578f; *rest = s_rest; *aDev = s_aDev; *gDev = s_gDev;
    *biasMag = sqrtf(dot3(s_bias, s_bias));
}

bool setCalibration(const float* up, const float* fwd) {
    float u[3] = { up[0], up[1], up[2] }, f[3] = { fwd[0], fwd[1], fwd[2] };
    if (!norm3(u)) return false;
    float k = dot3(f, u);
    for (int i = 0; i < 3; i++) f[i] -= k * u[i];
    if (!norm3(f)) return false;
    memcpy(s_up, u, sizeof(u));
    memcpy(s_fwd, f, sizeof(f));
    s_levelled = true; s_fwdLearned = true; s_levelReq = false;
    s_learn[0] = s_learn[1] = s_learn[2] = 0.0f; s_learnW = 0.0f;
    saveCal();
    return true;
}

}  // namespace sensors
