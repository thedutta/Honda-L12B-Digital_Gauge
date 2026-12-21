#include "Settings.h"
#include "vehicle_profile.h"
#include <Arduino.h>
#include <math.h>

namespace settings {

static int32_t  s_val[S_COUNT];
static int32_t  s_stored[S_COUNT];       // last value written to (or read from) NVS
static bool     s_init = false;
static bool     s_urgent = false, s_flush = false;
static uint32_t s_changeMs = 0, s_commitMs = 0;
static char     s_txt[28];

const char* key(uint8_t id) {
    switch (id) {
        case S_BRIGHT:  return "bright";
        case S_LEDB:    return "ledb";
        case S_HINTS:   return "hints";
        case S_AUTOON:  return "autoon";
        case S_SLP:     return "slp";
        case S_SLPSRC:  return "slpsrc";
        case S_HOMEDM:  return "homedm";
        case S_SEENMAP: return "seenmap";
        case S_COOKED:  return "cooked";
        case S_GCUT:    return "gcut";
        case S_GEARR:   return "gearr";
        case S_GEAR1:   return "gear1";
        case S_GEAR2:   return "gear2";
        case S_GEAR3:   return "gear3";
        case S_GEAR4:   return "gear4";
        case S_GEAR5:   return "gear5";
        default:        return "";
    }
}
uint8_t type(uint8_t id) {
    switch (id) {
        case S_AUTOON: return ST_BOOL;
        case S_LEDB: case S_HINTS: return ST_ENUM;
        default: return ST_INT;
    }
}
bool byteSized(uint8_t id) { return id == S_BRIGHT; }
int32_t def(uint8_t id) {
    switch (id) {
        case S_BRIGHT:  return 3;
        case S_LEDB:    return LEDB_HIGH;
        case S_HINTS:   return HINTS_AUTO;
        case S_AUTOON:  return 1;
        case S_HOMEDM:  return (int32_t)lroundf(vehicle::kHomeElevationM * 10.0f);
        case S_GCUT:    return (int32_t)lroundf(vehicle::kGNoiseG * 100.0f);
        default:        return 0;            // S_SLP 0 = standard, S_SLPSRC, S_SEENMAP
    }
}
int32_t lo(uint8_t id) {
    switch (id) {
        case S_HOMEDM: return -500;          // −50 m (Dead Sea shores are −430 m; that's enough)
        default:       return 0;
    }
}
int32_t hi(uint8_t id) {
    switch (id) {
        case S_BRIGHT:  return 4;
        case S_LEDB:    return LEDB_HIGH;
        case S_HINTS:   return HINTS_OFF;
        case S_AUTOON:  return 1;
        case S_SLP:     return kSlpMaxPa;
        case S_SLPSRC:  return SLP_CONSOLE;
        case S_HOMEDM:  return 50000;        // 5000 m
        case S_SEENMAP: return 255;
        case S_COOKED:  return 10;
        case S_GCUT:    return 20;           // 0.20 g
        case S_GEARR: case S_GEAR1: case S_GEAR2: case S_GEAR3: case S_GEAR4: case S_GEAR5:
                        return 4000;         // 400 rpm per km/h
        default:        return 0;
    }
}

static void init() {
    if (s_init) return;
    for (int i = 0; i < S_COUNT; i++) { s_val[i] = def(i); s_stored[i] = s_val[i]; }
    s_init = true;
}

bool valid(uint8_t id, int32_t v) {
    if (id >= S_COUNT || v < lo(id) || v > hi(id)) return false;
    if (id == S_SLP && v != 0 && v < kSlpMinPa) return false;   // 0 = standard, else 870 … 1085 hPa
    return true;
}

int32_t value(uint8_t id) { init(); return id < S_COUNT ? s_val[id] : 0; }

bool setValue(uint8_t id, int32_t v, uint32_t now) {
    init();
    if (!valid(id, v)) return false;
    if (s_val[id] == v) return true;
    s_val[id] = v;
    s_changeMs = now;
    if (id == S_AUTOON) s_urgent = true;                 // remembered at once, both ways
    return true;
}

void step(uint8_t id, int dir, uint32_t now) {
    int32_t v = value(id) + dir;
    if (id == S_HINTS) { if (v > hi(id)) v = lo(id); if (v < lo(id)) v = hi(id); }
    if (v > hi(id)) v = hi(id);
    if (v < lo(id)) v = lo(id);
    setValue(id, v, now);
}

const char* valueText(uint8_t id) {
    int32_t v = value(id);
    switch (id) {
        case S_BRIGHT: snprintf(s_txt, sizeof(s_txt), "%d / 5", (int)v + 1); break;
        case S_LEDB:   snprintf(s_txt, sizeof(s_txt), "%s", v == LEDB_LOW ? "LOW" : (v == LEDB_MID ? "MID" : "HIGH")); break;
        case S_HINTS:  snprintf(s_txt, sizeof(s_txt), "%s", v == HINTS_AUTO ? "AUTO" : (v == HINTS_ALWAYS ? "ALWAYS" : "OFF")); break;
        case S_AUTOON: snprintf(s_txt, sizeof(s_txt), "%s", v ? "ON" : "OFF"); break;
        case S_SLP:    snprintf(s_txt, sizeof(s_txt), "%.1f HPA", seaLevelKpa() * 10.0f); break;
        case S_HOMEDM: snprintf(s_txt, sizeof(s_txt), "%.1f M", v / 10.0f); break;
        case S_GCUT:   snprintf(s_txt, sizeof(s_txt), "%d.%02d G", (int)(v / 100), (int)(v % 100)); break;
        case S_GEARR: case S_GEAR1: case S_GEAR2: case S_GEAR3: case S_GEAR4: case S_GEAR5:
            if (v) snprintf(s_txt, sizeof(s_txt), "%d.%d RPM/KMH", (int)(v / 10), (int)(v % 10));
            else   snprintf(s_txt, sizeof(s_txt), "%s", id == S_GEARR ? "NOT LEARNED" : "DEFAULT");
            break;
        default:       snprintf(s_txt, sizeof(s_txt), "%d", (int)v); break;
    }
    return s_txt;
}

static bool same(const char* a, const char* b) {
    for (int k = 0; k < 16; k++) {
        if (a[k] != b[k]) return false;
        if (!a[k]) return true;
    }
    return true;
}
int find(const char* k) {
    for (int i = 0; i < S_COUNT; i++) if (same(key(i), k)) return i;
    return -1;
}

void load(uint8_t id, int32_t v) {
    init();
    if (id >= S_COUNT) return;
    if (!valid(id, v)) v = def(id);                      // a corrupt or out-of-range value: the default
    s_val[id] = v;
    s_stored[id] = v;
}

uint32_t dirtyMask() {
    init();
    uint32_t m = 0;
    for (int i = 0; i < S_COUNT; i++) if (s_val[i] != s_stored[i]) m |= (1u << i);
    return m;
}
bool commitDue(uint32_t now) {
    if (!dirtyMask()) { s_urgent = false; s_flush = false; return false; }
    if (s_urgent || s_flush) return true;
    return (now - s_changeMs) >= (uint32_t)kSettingsCommitMs && (now - s_commitMs) >= (uint32_t)kSettingsCommitMs;
}
void committed(uint32_t now) {
    for (int i = 0; i < S_COUNT; i++) s_stored[i] = s_val[i];
    s_commitMs = now;
    s_urgent = false;
    s_flush = false;
}
void flushSoon() { s_flush = true; }
static bool isGear(int i) { return i >= S_GEARR && i <= S_GEAR5; }
void resetAll() {                                        // the learned gears are calibration: they stay
    for (int i = 0; i < S_COUNT; i++) { if (isGear(i)) continue; s_val[i] = def(i); s_stored[i] = s_val[i]; }
    s_init = true;
    s_urgent = false;
    s_flush = false;
}

// ── altimeter ────────────────────────────────────────────────────────────────
float seaLevelKpa() {
    int32_t pa = value(S_SLP);
    return pa > 0 ? pa / 1000.0f : vehicle::kSeaLevelKpa;
}
float altitudeFor(float p, float p0) { return 44330.0f * (1.0f - powf(p / p0, 0.1903f)); }
float seaLevelFor(float p, float h) { return p / powf(1.0f - h / 44330.0f, 1.0f / 0.1903f); }
float homeElevationM() { return value(S_HOMEDM) / 10.0f; }

// ── drivetrain ───────────────────────────────────────────────────────────────
bool gearLearned(int g) { return g >= 0 && g <= vehicle::kNumGears && value(S_GEARR + g) > 0; }
float gearRatio(int g) {
    if (g < 0 || g > vehicle::kNumGears) return 0.0f;
    int32_t v = value(S_GEARR + g);
    if (v > 0) return v / 10.0f;
    return g == 0 ? 0.0f : vehicle::kGearRpmPerKmh[g - 1];
}

}  // namespace settings
