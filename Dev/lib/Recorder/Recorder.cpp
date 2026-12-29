#include "Recorder.h"
#include <Arduino.h>
#include <LittleFS.h>
#include <math.h>
#include <string.h>
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"

// See Recorder.h for the design. Ownership of the file-static state:
//   loop side  (start/stop/update):  s_active, s_curRun, s_stats, sampling clocks
//   writer task:                      the open File, the batch, s_openRun
//   shared (s_mux):                   s_shared/s_closing snapshots, counters, error latch

namespace recorder {

static const char* RUN_DIR = "/runs";
static const char* LOOP_DIR = "/loop";
#define DOT_U "\xC2\xB7"                     // the UI's middle dot (UTF-8)

enum ItemKind : uint8_t { IT_SAMPLE = 0, IT_OPEN, IT_CLOSE, IT_SAVE };
struct Item {
    uint8_t   kind;
    uint8_t   loop;      // IT_SAMPLE: also append to the AUTO RECORD loop
    uint16_t  run;       // IT_SAMPLE: the run it belongs to (0 = loop only)
    RecSample s;         // IT_SAVE: s.tMs = how many samples to save
};

#define REC_QUEUE_LEN   96                 // 9.6 s of samples = the RAM ring
#define REC_BATCH_BYTES (36 * sizeof(RecSample))   // > REC_SYNC_MS worth; flushed early if full
#define REC_MAX_LIST    512
#define REC_TASK_STACK  4096
#define REC_TASK_PRIO   1

static portMUX_TYPE   s_mux = portMUX_INITIALIZER_UNLOCKED;
static QueueHandle_t  s_q    = nullptr;
static TaskHandle_t   s_task = nullptr;
static bool           s_fsOk = false;
static char           s_fw[24] = "?";

// loop side
static bool     s_active    = false;
static uint16_t s_curRun    = 0;
static uint16_t s_nextRun   = 1;
static uint32_t s_t0        = 0;
static uint32_t s_nextMs    = 0;
static uint32_t s_prevT     = 0;
static float    s_last0100  = 0.0f;
static bool     s_have0100  = false;
static RunStats s_stats;

// shared (guarded by s_mux)
static RunStats s_shared;                 // copy of s_stats after every sample
static RunStats s_closing;                // final stats captured at stop()
static volatile uint16_t s_openRun      = 0;   // file open on the writer (or awaiting CLOSE)
static volatile uint16_t s_pendingClose = 0;   // stop() issued, CLOSE not yet processed
static volatile uint32_t s_dropped      = 0;
static volatile uint32_t s_freeKB       = 0;
static volatile uint32_t s_totalKB      = 0;
static volatile uint16_t s_runCount     = 0;
static volatile bool     s_abort        = false;   // writer asks the loop to stop this run
static volatile uint16_t s_abortRun     = 0;
static volatile bool     s_full         = false;   // latched until clearError()/start()
static const char* volatile s_err       = "";
// AUTO RECORD loop + room for runs
static volatile bool     s_loopWant     = false;   // loop side: settings say on
static volatile bool     s_loopKnown    = false;   // setLoop() has been called (until then the loop is left alone)
static volatile uint32_t s_loopSamples  = 0;       // writer: samples on flash in the loop
static volatile uint32_t s_loopBytes    = 0;
static volatile bool     s_saveBusy     = false;   // a saveLast() is queued / running
static volatile uint16_t s_savingRun    = 0;       // its run number while busy
static volatile int8_t   s_saveRes      = SAVE_NONE;
static volatile uint16_t s_saveRun      = 0;
static volatile uint32_t s_saveSec      = 0;
static volatile uint8_t  s_fill         = 0;       // fillPct()
static volatile bool     s_wrap         = false;   // the open run wraps

// ── helpers ──────────────────────────────────────────────────────────────────
static long clampl(long v, long lo, long hi) { return v < lo ? lo : (v > hi ? hi : v); }
static long rnd(float x) { return (long)lroundf(isfinite(x) ? x : 0.0f); }

void binPath(uint16_t run, char* buf, size_t len)  { snprintf(buf, len, "%s/r%04u.bin", RUN_DIR, (unsigned)run); }
void jsonPath(uint16_t run, char* buf, size_t len) { snprintf(buf, len, "%s/r%04u.json", RUN_DIR, (unsigned)run); }
static void tmpPath(uint16_t run, char* buf, size_t len) { snprintf(buf, len, "%s/r%04u.tmp", RUN_DIR, (unsigned)run); }

// "r0012.bin" → 12 (ext must match), 0 otherwise. Accepts a full path or a bare name.
static uint16_t parseRunName(const char* name, const char* ext) {
    const char* base = strrchr(name, '/');
    base = base ? base + 1 : name;
    if (base[0] != 'r') return 0;
    unsigned v = 0;
    for (int i = 1; i <= 4; i++) {
        if (base[i] < '0' || base[i] > '9') return 0;
        v = v * 10 + (base[i] - '0');
    }
    if (strcmp(base + 5, ext) != 0) return 0;
    return (uint16_t)v;
}

static volatile uint32_t s_runFreeKB = 0;          // free minus what the loop may still grow into
static void refreshFree() {
    if (!s_fsOk) return;
    size_t total = LittleFS.totalBytes(), used = LittleFS.usedBytes();
    s_totalKB = total / 1024;
    s_freeKB  = (total > used ? total - used : 0) / 1024;
    uint32_t loopKB = s_loopBytes / 1024;
    uint32_t hold = s_loopWant && loopKB < REC_LOOP_MAX_KB ? REC_LOOP_MAX_KB - loopKB : 0;
    s_runFreeKB = s_freeKB > hold ? s_freeKB - hold : 0;
    uint32_t room = s_totalKB > (s_loopWant ? REC_LOOP_MAX_KB : 0) ? s_totalKB - (s_loopWant ? REC_LOOP_MAX_KB : 0) : 1;
    uint32_t pct = 100 - (s_runFreeKB * 100 + room / 2) / room;
    s_fill = (uint8_t)(pct > 100 ? 100 : pct);
}

static void setError(const char* text, bool full, uint16_t abortRun) {
    taskENTER_CRITICAL(&s_mux);
    s_err = text;
    if (full) s_full = true;
    if (abortRun) { s_abortRun = abortRun; s_abort = true; }
    taskEXIT_CRITICAL(&s_mux);
}

// Collect run numbers that have a .bin, ascending. Returns count.
static size_t scanRuns(uint16_t* out, size_t maxRuns, bool removeTmp) {
    size_t n = 0;
    File dir = LittleFS.open(RUN_DIR);
    if (!dir || !dir.isDirectory()) return 0;
    for (File e = dir.openNextFile(); e; e = dir.openNextFile()) {
        char name[48];
        strlcpy(name, e.name(), sizeof(name));
        bool isDir = e.isDirectory();
        e.close();
        if (isDir) continue;
        if (removeTmp && parseRunName(name, ".tmp")) {
            char p[40];
            tmpPath(parseRunName(name, ".tmp"), p, sizeof(p));
            LittleFS.remove(p);
            continue;
        }
        uint16_t r = parseRunName(name, ".bin");
        if (r && n < maxRuns) out[n++] = r;
    }
    dir.close();
    // insertion sort — tiny lists
    for (size_t i = 1; i < n; i++) {
        uint16_t v = out[i];
        size_t j = i;
        while (j > 0 && out[j - 1] > v) { out[j] = out[j - 1]; j--; }
        out[j] = v;
    }
    return n;
}

static bool summaryComplete(uint16_t run) {
    char p[40];
    jsonPath(run, p, sizeof(p));
    File f = LittleFS.open(p, "r");
    if (!f) return false;
    char buf[160];
    size_t n = f.readBytes(buf, sizeof(buf) - 1);   // "complete" sits in the first lines
    f.close();
    buf[n] = 0;
    return strstr(buf, "\"complete\": true") != nullptr;
}

// ── stats (shared by the live path and boot-time recovery) ───────────────────
static void accumulate(RunStats& st, const RecSample& s, float dt) {
    const float spd = s.speed10 / 10.0f;
    st.sampleCount++;
    st.durationS = s.tMs / 1000.0f;
    if (dt > 0.0f) {
        st.distanceKm += spd * dt / 3600.0f;
        if (spd > 3.0f) st.movingS += dt;
    }
    if (spd > st.peakSpeedKmh) st.peakSpeedKmh = spd;
    if (s.flags & REC_F_MARK) st.markers++;

    if (s.flags & REC_F_CAN) {
        const float hp = s.hp10 / 10.0f, fuel = s.fuel100 / 100.0f;
        const float ect = (float)s.ect40 - 40.0f, iat = (float)s.iat40 - 40.0f;
        if (s.rpm > st.peakRpm) st.peakRpm = s.rpm;
        if (hp > st.peakHp) st.peakHp = hp;
        if (ect > st.maxEctC) st.maxEctC = ect;
        if (iat > st.maxIatC) st.maxIatC = iat;
        if (dt > 0.0f) st.fuelUsedL += fuel * dt / 3600.0f;
    }
    if (s.flags & REC_F_IMU) {
        const float lat = s.latG1000 / 1000.0f, lon = s.longG1000 / 1000.0f;
        const float grade = s.grade10 / 10.0f;
        if (fabsf(lat) > st.peakLatG) st.peakLatG = fabsf(lat);
        if (lat > st.peakLatRightG) st.peakLatRightG = lat;
        if (-lat > st.peakLatLeftG) st.peakLatLeftG = -lat;
        if (s.flags & REC_F_GRADE) {                 // accel/brake/grade only when the hill is known
            const float lonC = lon - grade / 100.0f;
            const float combC = sqrtf(lat * lat + lonC * lonC);
            if (lonC > st.peakAccelG) st.peakAccelG = lonC;
            if (-lonC > st.peakBrakeG) st.peakBrakeG = -lonC;
            if (combC > st.peakCombinedG) st.peakCombinedG = combC;
            if (grade > st.maxGradePct) st.maxGradePct = grade;
            if (grade < st.minGradePct) st.minGradePct = grade;
        } else if (fabsf(lat) > st.peakCombinedG) st.peakCombinedG = fabsf(lat);
    }
    st.avgSpeedKmh  = st.durationS > 0.5f ? st.distanceKm / (st.durationS / 3600.0f) : 0.0f;
    st.avgMovingKmh = st.movingS > 0.5f ? st.distanceKm / (st.movingS / 3600.0f) : 0.0f;
    st.avgKmpl      = st.fuelUsedL > 0.001f ? st.distanceKm / st.fuelUsedL : 0.0f;
}

static RecSample packSample(const TelemetryData& d, const InsightState& is, uint32_t tMs) {
    RecSample s;
    s.tMs         = tMs;
    s.rpm         = (uint16_t)clampl(rnd(d.rpm), 0, 65535);
    s.speed10     = (uint16_t)clampl(rnd(d.speedKmh * 10.0f), 0, 65535);
    s.latG1000    = (int16_t)clampl(rnd(d.latG * 1000.0f), -32768, 32767);
    s.longG1000   = (int16_t)clampl(rnd(d.longG * 1000.0f), -32768, 32767);
    s.yaw10       = (int16_t)clampl(rnd(d.yawDps * 10.0f), -32768, 32767);
    s.throttlePct = (uint8_t)clampl(rnd(d.throttlePct), 0, 255);
    s.loadPct     = (uint8_t)clampl(rnd(d.loadPct), 0, 255);
    s.mapKpa      = (uint8_t)clampl(rnd(d.mapKpa), 0, 255);
    s.ect40       = (uint8_t)clampl(rnd(d.coolantC) + 40, 0, 255);
    s.iat40       = (uint8_t)clampl(rnd(d.iatC) + 40, 0, 255);
    s.gear        = (uint8_t)clampl(is.gear, 0, 255);
    s.hp10        = (uint16_t)clampl(rnd(is.engineHp * 10.0f), 0, 65535);
    s.grade10     = (int16_t)clampl(rnd(is.gradePct * 10.0f), -32768, 32767);
    s.fuel100     = (uint16_t)clampl(rnd(is.fuelLph * 100.0f), 0, 65535);
    s.timing2     = (uint8_t)clampl(rnd(d.timingAdv * 2.0f) + 128, 0, 255);
    s.flags       = (d.canOk ? REC_F_CAN : 0) | (d.imuOk ? REC_F_IMU : 0) |
                    (is.live ? REC_F_LIVE : 0) | (is.running ? REC_F_RUN : 0) | (is.gradeOk ? REC_F_GRADE : 0);
    return s;
}

// ── summary JSON (hand-written; values are all plain numbers) ────────────────
static char s_json[1200];   // writer task only

static int fmtSummary(const RunStats& st) {
    char ect[12], iat[12];
    if (st.maxEctC > -40.0f) snprintf(ect, sizeof(ect), "%.0f", st.maxEctC); else strcpy(ect, "null");
    if (st.maxIatC > -40.0f) snprintf(iat, sizeof(iat), "%.0f", st.maxIatC); else strcpy(iat, "null");
    return snprintf(s_json, sizeof(s_json),
        "{\n"
        "  \"run\": %u,\n"
        "  \"complete\": %s,\n"
        "  \"recovered\": %s,\n"
        "  \"fullStop\": %s,\n"
        "  \"fw\": \"%s\",\n"
        "  \"format\": 1,\n"
        "  \"sampleHz\": %u,\n"
        "  \"sampleSize\": %u,\n"
        "  \"sampleCount\": %lu,\n"
        "  \"durationS\": %.1f,\n"
        "  \"movingS\": %.1f,\n"
        "  \"distanceKm\": %.3f,\n"
        "  \"avgSpeedKmh\": %.1f,\n"
        "  \"avgMovingKmh\": %.1f,\n"
        "  \"peakSpeedKmh\": %.1f,\n"
        "  \"peakRpm\": %.0f,\n"
        "  \"peakHp\": %.1f,\n"
        "  \"peakLatG\": %.3f,\n"
        "  \"peakLatLeftG\": %.3f,\n"
        "  \"peakLatRightG\": %.3f,\n"
        "  \"peakAccelG\": %.3f,\n"
        "  \"peakBrakeG\": %.3f,\n"
        "  \"peakCombinedG\": %.3f,\n"
        "  \"best0to100S\": %.2f,\n"
        "  \"fuelUsedL\": %.3f,\n"
        "  \"avgKmpl\": %.2f,\n"
        "  \"maxEctC\": %s,\n"
        "  \"maxIatC\": %s,\n"
        "  \"maxGradePct\": %.1f,\n"
        "  \"minGradePct\": %.1f,\n"
        "  \"markers\": %u\n"
        "}\n",
        (unsigned)st.runNumber, st.complete ? "true" : "false", st.recovered ? "true" : "false",
        st.fullStop ? "true" : "false", s_fw, (unsigned)(1000 / REC_SAMPLE_MS), (unsigned)sizeof(RecSample),
        (unsigned long)st.sampleCount, st.durationS, st.movingS, st.distanceKm, st.avgSpeedKmh,
        st.avgMovingKmh, st.peakSpeedKmh, st.peakRpm, st.peakHp, st.peakLatG, st.peakLatLeftG,
        st.peakLatRightG, st.peakAccelG, st.peakBrakeG, st.peakCombinedG, st.best0to100S,
        st.fuelUsedL, st.avgKmpl, ect, iat, st.maxGradePct, st.minGradePct, (unsigned)st.markers);
}

// tmp file + rename: a power cut leaves either the old or the new summary, never half.
static bool writeSummary(const RunStats& st) {
    int len = fmtSummary(st);
    if (len <= 0 || len >= (int)sizeof(s_json)) return false;
    char tmp[40], dst[40];
    tmpPath(st.runNumber, tmp, sizeof(tmp));
    jsonPath(st.runNumber, dst, sizeof(dst));
    File f = LittleFS.open(tmp, "w");
    if (!f) return false;
    size_t n = f.write((const uint8_t*)s_json, len);
    f.close();
    if (n != (size_t)len) { LittleFS.remove(tmp); return false; }
    if (!LittleFS.rename(tmp, dst)) {          // some VFS layers refuse to overwrite
        LittleFS.remove(dst);
        if (!LittleFS.rename(tmp, dst)) { LittleFS.remove(tmp); return false; }
    }
    return true;
}

// Rebuild a run's stats from its .bin (power-cut recovery / fallback). The 0-100
// comes from a simple standstill→100 km/h detector since Insights isn't stored.
// ── reading a run in time order ─────────────────────────────────────────────
// A wrapped run (REC_H_WRAPPED) overwrote its own oldest samples; tMs only rises within a run,
// so the oldest sample is the one with the smallest tMs: a rotated sorted array, binary search.
static uint32_t tAt(File& f, uint32_t i, uint32_t ss) {
    uint32_t t = 0;
    f.seek(sizeof(RecHeader) + i * ss);
    f.read((uint8_t*)&t, sizeof(t));
    return t;
}
static bool openBin(const char* path, File& f, RecHeader& h, uint32_t& n, uint32_t& first) {
    f = LittleFS.open(path, "r");
    if (!f) return false;
    if (f.read((uint8_t*)&h, sizeof(h)) != sizeof(h) || memcmp(h.magic, "BRR1", 4) != 0 ||
        h.sampleSize < sizeof(RecSample)) {
        f.close();
        return false;
    }
    n = (f.size() - sizeof(RecHeader)) / h.sampleSize;       // a torn last sample is ignored
    first = 0;
    if ((h.flags & REC_H_WRAPPED) && n > 1) {
        uint32_t lo = 0, hi = n - 1, tHi = tAt(f, hi, h.sampleSize);
        while (lo < hi) {
            uint32_t mid = (lo + hi) / 2, tm = tAt(f, mid, h.sampleSize);
            if (tm > tHi) lo = mid + 1; else { hi = mid; tHi = tm; }
        }
        first = lo;
    }
    return true;
}
// Samples [i, i+want) in time order, as far as one contiguous read goes. Returns samples read.
static size_t readOrdered(File& f, uint32_t ss, uint32_t n, uint32_t first, uint32_t i, uint8_t* buf, size_t want) {
    uint32_t p = (first + i) % n;
    if (want > n - p) want = n - p;                              // stops at the physical end
    f.seek(sizeof(RecHeader) + p * ss);
    return f.read(buf, want * ss) / ss;
}

static bool statsFromBin(uint16_t run, RunStats& st) {
    char p[40];
    binPath(run, p, sizeof(p));
    File f;
    RecHeader h;
    uint32_t n, first;
    if (!openBin(p, f, h, n, first)) return false;
    st = RunStats{};
    st.runNumber = run;
    static uint8_t buf[sizeof(RecSample) * 32];
    const size_t ss = h.sampleSize;             // newer minor versions may append fields
    const size_t per = sizeof(buf) / ss;
    uint32_t prevT = 0;
    bool firstS = true, armed = false;
    uint32_t launchT = 0;
    for (uint32_t i = 0; i < n;) {
        size_t cnt = readOrdered(f, ss, n, first, i, buf, per);
        if (cnt == 0) break;
        for (size_t k = 0; k < cnt; k++) {
            RecSample s;
            memcpy(&s, buf + k * ss, sizeof(s));
            float dt = firstS ? 0.0f : (s.tMs - prevT) / 1000.0f;
            if (dt < 0.0f || dt > 1.0f) dt = 0.0f;  // gaps: don't integrate across
            accumulate(st, s, dt);
            const float spd = s.speed10 / 10.0f;
            if (spd < 1.0f) { armed = true; launchT = s.tMs; }
            else if (armed && spd >= 100.0f) {
                float t = (s.tMs - launchT) / 1000.0f;
                if (t > 2.0f && t < 60.0f && (st.best0to100S == 0.0f || t < st.best0to100S)) st.best0to100S = t;
                armed = false;
            }
            prevT = s.tMs;
            firstS = false;
        }
        i += cnt;
        vTaskDelay(1);                             // share the CPU while scanning big files
    }
    f.close();
    return true;
}

static void deleteRunFiles(uint16_t run) {
    char p[40];
    binPath(run, p, sizeof(p));  LittleFS.remove(p);
    jsonPath(run, p, sizeof(p)); LittleFS.remove(p);
    tmpPath(run, p, sizeof(p));  LittleFS.remove(p);
}

// ── writer task ──────────────────────────────────────────────────────────────
static File     w_file;
static uint16_t w_run = 0;
static uint8_t  w_batch[REC_BATCH_BYTES];
static size_t   w_batchLen = 0;
static uint32_t w_bytes = 0;              // bytes that should be in the open file
static bool     w_created = false;        // the open run's .bin exists
static uint32_t w_lastSync = 0, w_lastJson = 0;

static void recoverAll() {
    static uint16_t runs[REC_MAX_LIST];
    size_t n = scanRuns(runs, REC_MAX_LIST, true);
    for (size_t i = 0; i < n; i++) {
        if (summaryComplete(runs[i])) continue;
        RunStats st;
        if (!statsFromBin(runs[i], st) || st.sampleCount == 0) {
            Serial.printf("REC: run %u empty/corrupt, removed\n", (unsigned)runs[i]);
            deleteRunFiles(runs[i]);
            taskENTER_CRITICAL(&s_mux);
            if (s_runCount) s_runCount--;
            taskEXIT_CRITICAL(&s_mux);
            continue;
        }
        st.complete = true;
        st.recovered = true;
        writeSummary(st);
        Serial.printf("REC: run %u recovered (%lu samples)\n", (unsigned)runs[i], (unsigned long)st.sampleCount);
    }
}

// Room for a new run? Runs are never deleted to make it: the driver decides what goes.
static bool roomForRun() {
    refreshFree();
    return s_runFreeKB >= REC_MIN_FREE_KB;
}

static void fullStop();

// Wraparound: once the flash is nearly full the run keeps its size (w_cap samples) and each
// batch overwrites its own oldest samples, starting from the first.
static bool     w_wrap = false;
static uint32_t w_cap = 0, w_wpos = 0;

// Write the batch and fsync. stdio buffering hides ENOSPC until the flush, so
// success is judged by the file size after the sync matching what we wrote.
static void flushBatch() {
    w_lastSync = millis();
    if (!w_file) { w_batchLen = 0; return; }
    if (!w_batchLen) return;
    bool ok = true;
    if (!w_wrap) {
        size_t n = w_file.write(w_batch, w_batchLen);
        ok = (n == w_batchLen);
        w_bytes += w_batchLen;
    } else {
        size_t off = 0;
        while (off < w_batchLen && ok) {
            uint32_t cnt = (w_batchLen - off) / sizeof(RecSample);
            if (cnt > w_cap - w_wpos) cnt = w_cap - w_wpos;
            w_file.seek(sizeof(RecHeader) + w_wpos * sizeof(RecSample));
            size_t len = cnt * sizeof(RecSample);
            ok = w_file.write(w_batch + off, len) == len;
            off += len;
            w_wpos = (w_wpos + cnt) % w_cap;
        }
    }
    w_batchLen = 0;
    w_file.flush();
    if (!ok || w_file.size() != w_bytes) fullStop();
}

// The flash is nearly full: from now on this run overwrites its own oldest samples.
// Too short to be worth looping (under a minute): stop instead, as before.
static void startWrap() {
    flushBatch();
    if (!w_file) return;
    uint32_t n = (w_bytes - sizeof(RecHeader)) / sizeof(RecSample);
    if (n < 600) { fullStop(); return; }
    w_cap = n; w_wpos = 0; w_wrap = true; s_wrap = true;
    w_bytes = sizeof(RecHeader) + n * sizeof(RecSample);
    uint8_t fl = REC_H_WRAPPED;
    w_file.seek(offsetof(RecHeader, flags));
    w_file.write(&fl, 1);
    w_file.flush();
    Serial.printf("REC: flash nearly full, run %u now loops over its last %lu s\n", (unsigned)w_run, (unsigned long)(n / 10));
}

static void liveCopy(RunStats& out) {
    taskENTER_CRITICAL(&s_mux);
    out = s_shared;
    taskEXIT_CRITICAL(&s_mux);
}

// Flash full mid-run: close what we have, tell the loop to stop. The final
// summary is written when the loop's CLOSE arrives (we kept REC_STOP_FREE_KB for it).
static void fullStop() {
    if (w_file) { w_file.flush(); w_file.close(); }
    w_batchLen = 0;
    Serial.printf("REC: storage full, run %u stopped\n", (unsigned)w_run);
    setError("STORAGE FULL", true, w_run);
}

static void handleOpen(uint16_t run) {
    if (w_file) { flushBatch(); w_file.close(); }
    w_run = run;
    s_openRun = run;
    w_batchLen = 0;
    w_bytes = 0;
    w_created = false;
    w_wrap = false; w_cap = w_wpos = 0; s_wrap = false;
    bool spaceOk = roomForRun();
    char p[40];
    binPath(run, p, sizeof(p));
    if (spaceOk) w_file = LittleFS.open(p, "w");
    if (!w_file) {                              // never created: un-count it
        setError(spaceOk ? "REC FAILED" : "STORAGE FULL " DOT_U " DELETE RUNS", false, run);
        taskENTER_CRITICAL(&s_mux);
        if (s_runCount) s_runCount--;
        taskEXIT_CRITICAL(&s_mux);
        return;
    }
    w_created = true;
    RecHeader h;
    memset(&h, 0, sizeof(h));
    memcpy(h.magic, "BRR1", 4);
    h.version = 1;
    h.sampleSize = sizeof(RecSample);
    h.runNumber = run;
    w_file.write((const uint8_t*)&h, sizeof(h));
    w_file.flush();
    w_bytes = sizeof(h);
    if (w_file.size() != w_bytes) { fullStop(); return; }
    w_lastSync = w_lastJson = millis();
    RunStats st;
    liveCopy(st);
    if (st.runNumber == run) writeSummary(st);  // "complete": false from the first second
}

static void handleClose(uint16_t run) {
    if (run == w_run && w_created) {
        if (w_file) { flushBatch(); w_file.close(); }
        RunStats st;
        taskENTER_CRITICAL(&s_mux);
        st = s_closing;
        taskEXIT_CRITICAL(&s_mux);
        if (st.runNumber != run) {               // overwritten by a quick stop/start/stop
            if (!statsFromBin(run, st)) st = RunStats{};
            st.runNumber = run;
        }
        st.complete = true;
        st.fullStop = s_full && s_abortRun == run;
        writeSummary(st);
    }
    if (run == w_run) { w_run = 0; w_created = false; w_wrap = false; s_wrap = false; }
    taskENTER_CRITICAL(&s_mux);
    if (s_openRun == run) s_openRun = 0;
    if (s_pendingClose == run) s_pendingClose = 0;
    taskEXIT_CRITICAL(&s_mux);
    refreshFree();
}

// ── AUTO RECORD loop (writer task) ──────────────────────────────────────────
// Segments /loop/sNNNNNNNN.bin, ascending = oldest first. The one being written is l_file.
#define LOOP_MAX_SEGS 16
#define LOOP_BATCH    (96 * sizeof(RecSample))        // 9.6 s: rides out a save without dropping
static uint32_t l_segs[LOOP_MAX_SEGS];                // closed segments, oldest first
static uint32_t l_segN[LOOP_MAX_SEGS];                // their sample counts
static int      l_nSegs = 0;
static File     l_file;
static uint32_t l_cur = 0, l_curN = 0, l_next = 1;    // open segment number / samples / next number
static uint8_t  l_batch[LOOP_BATCH];
static size_t   l_batchLen = 0;
static uint32_t l_lastSync = 0, l_retryMs = 0;
static bool     w_saving = false;                     // a save is copying: don't prune or rotate

static void loopPath(uint32_t seg, char* buf, size_t len) { snprintf(buf, len, "%s/s%08lu.bin", LOOP_DIR, (unsigned long)seg); }
static void loopPublish() {
    uint32_t n = l_curN, b = l_file ? sizeof(RecHeader) + l_curN * sizeof(RecSample) : 0;
    for (int i = 0; i < l_nSegs; i++) { n += l_segN[i]; b += sizeof(RecHeader) + l_segN[i] * sizeof(RecSample); }
    s_loopSamples = n; s_loopBytes = b;
}
static void loopScan() {
    l_nSegs = 0; l_next = 1;
    File d = LittleFS.open(LOOP_DIR);
    if (!d) return;
    for (File f = d.openNextFile(); f; f = d.openNextFile()) {
        const char* nm = f.name();
        const char* base = strrchr(nm, '/'); base = base ? base + 1 : nm;
        unsigned long seg = 0;
        uint32_t sz = f.size();
        f.close();
        if (sscanf(base, "s%08lu.bin", &seg) != 1 || seg == 0) continue;
        uint32_t cnt = sz > sizeof(RecHeader) ? (sz - sizeof(RecHeader)) / sizeof(RecSample) : 0;
        if (l_nSegs == LOOP_MAX_SEGS) {                      // too many (shouldn't happen): drop the oldest
            int lo = 0; for (int i = 1; i < l_nSegs; i++) if (l_segs[i] < l_segs[lo]) lo = i;
            char p[40]; loopPath(l_segs[lo], p, sizeof(p)); LittleFS.remove(p);
            l_segs[lo] = l_segs[l_nSegs - 1]; l_segN[lo] = l_segN[l_nSegs - 1]; l_nSegs--;
        }
        l_segs[l_nSegs] = seg; l_segN[l_nSegs] = cnt; l_nSegs++;
        if (seg + 1 > l_next) l_next = seg + 1;
    }
    d.close();
    for (int i = 0; i < l_nSegs; i++)                        // ascending
        for (int j = i + 1; j < l_nSegs; j++)
            if (l_segs[j] < l_segs[i]) { uint32_t t = l_segs[i]; l_segs[i] = l_segs[j]; l_segs[j] = t;
                                          t = l_segN[i]; l_segN[i] = l_segN[j]; l_segN[j] = t; }
    loopPublish();
}
// Drop the oldest segments while the rest still hold 20 min (never during a save's copy).
static void loopPrune(bool force) {
    if (w_saving) return;
    for (;;) {
        uint32_t total = l_curN;
        for (int i = 0; i < l_nSegs; i++) total += l_segN[i];
        if (l_nSegs == 0) break;
        if (!force && total - l_segN[0] < REC_LOOP_KEEP) break;
        char p[40]; loopPath(l_segs[0], p, sizeof(p)); LittleFS.remove(p);
        for (int i = 1; i < l_nSegs; i++) { l_segs[i - 1] = l_segs[i]; l_segN[i - 1] = l_segN[i]; }
        l_nSegs--;
        force = false;
    }
    loopPublish();
}
static void loopClose() {
    if (!l_file) return;
    l_file.close();
    if (l_curN && l_nSegs < LOOP_MAX_SEGS) { l_segs[l_nSegs] = l_cur; l_segN[l_nSegs] = l_curN; l_nSegs++; }
    else { char p[40]; loopPath(l_cur, p, sizeof(p)); LittleFS.remove(p); }   // empty: not worth keeping
    l_curN = 0;
    loopPublish();
}
static void loopOpen() {
    if (l_file || millis() < l_retryMs) return;
    l_cur = l_next++;
    char p[40]; loopPath(l_cur, p, sizeof(p));
    l_file = LittleFS.open(p, "w");
    if (!l_file) { l_retryMs = millis() + 10000; return; }
    RecHeader h;
    memset(&h, 0, sizeof(h));
    memcpy(h.magic, "BRR1", 4);
    h.version = 1; h.sampleSize = sizeof(RecSample); h.runNumber = 0;
    l_file.write((const uint8_t*)&h, sizeof(h));
    l_file.flush();
    l_curN = 0;
    l_lastSync = millis();
    loopPublish();
}
static void loopWipe() {
    if (l_file) { l_file.close(); char p[40]; loopPath(l_cur, p, sizeof(p)); LittleFS.remove(p); }
    l_curN = 0; l_batchLen = 0;
    while (l_nSegs) loopPrune(true);
    loopPublish();
}
static void loopFlush() {
    l_lastSync = millis();
    if (!l_file || !l_batchLen || w_saving) return;          // a save is reading: append after it
    size_t want = l_batchLen;
    size_t n = l_file.write(l_batch, want);
    l_file.flush();
    uint32_t expect = sizeof(RecHeader) + (l_curN + want / sizeof(RecSample)) * sizeof(RecSample);
    l_batchLen = 0;
    if (n != want || l_file.size() != expect) {              // flash full: free the oldest, retry later
        Serial.println("REC: loop write failed (flash full?), dropping its oldest 2 min");
        l_curN = (l_file.size() - sizeof(RecHeader)) / sizeof(RecSample);
        loopClose();
        loopPrune(true);
        l_retryMs = millis() + 10000;
        return;
    }
    l_curN += want / sizeof(RecSample);
    if (l_curN >= REC_LOOP_SEG) { loopClose(); loopPrune(false); loopOpen(); }
    else loopPublish();
}
static void loopAdd(const RecSample& smp) {
    if (!l_file) return;
    if (l_batchLen + sizeof(RecSample) > sizeof(l_batch)) {
        if (w_saving) return;                                // a long save: the loop loses these few
        loopFlush();
    }
    memcpy(l_batch + l_batchLen, &smp, sizeof(RecSample));
    l_batchLen += sizeof(RecSample);
}

static void process(const Item& it);

// SAVE LAST 10 / 20 MIN: copy the newest `want` loop samples into run `run`. tMs is renumbered
// from 0 at 10 Hz (the loop spans power cycles, so its own clock restarts).
static void handleSave(uint16_t run, uint32_t want) {
    int8_t res = SAVE_OK;
    uint32_t got = 0;
    loopFlush();
    uint32_t total = l_curN;
    for (int i = 0; i < l_nSegs; i++) total += l_segN[i];
    if (want > total) want = total;
    refreshFree();
    if (want == 0) res = SAVE_EMPTY;
    else if (s_runFreeKB < (want * sizeof(RecSample)) / 1024 + REC_STOP_FREE_KB) res = SAVE_FULL;
    File out;
    char p[40];
    if (res == SAVE_OK) {
        binPath(run, p, sizeof(p));
        out = LittleFS.open(p, "w");
        if (!out) res = SAVE_FAIL;
    }
    if (res == SAVE_OK) {
        w_saving = true;
        RecHeader h;
        memset(&h, 0, sizeof(h));
        memcpy(h.magic, "BRR1", 4);
        h.version = 1; h.sampleSize = sizeof(RecSample); h.runNumber = run;
        out.write((const uint8_t*)&h, sizeof(h));
        uint32_t skip = total - want;
        static RecSample buf[32];
        for (int k = 0; k <= l_nSegs && res == SAVE_OK && got < want; k++) {
            uint32_t seg = k < l_nSegs ? l_segs[k] : l_cur, cnt = k < l_nSegs ? l_segN[k] : l_curN;
            if (k == l_nSegs && !l_file) break;
            if (skip >= cnt) { skip -= cnt; continue; }
            char sp[40]; loopPath(seg, sp, sizeof(sp));
            File in = LittleFS.open(sp, "r");
            if (!in) { res = SAVE_FAIL; break; }
            in.seek(sizeof(RecHeader) + skip * sizeof(RecSample));
            uint32_t left = cnt - skip;
            skip = 0;
            while (left && got < want) {
                size_t n = left < 32 ? left : 32;
                if (n > want - got) n = want - got;
                size_t r = in.read((uint8_t*)buf, n * sizeof(RecSample)) / sizeof(RecSample);
                if (r == 0) break;
                for (size_t q = 0; q < r; q++) buf[q].tMs = (got + q) * REC_SAMPLE_MS;
                if (out.write((const uint8_t*)buf, r * sizeof(RecSample)) != r * sizeof(RecSample)) { res = SAVE_FULL; break; }
                got += r; left -= r;
                Item it;                                     // keep the live samples flowing meanwhile
                while (xQueueReceive(s_q, &it, 0) == pdTRUE) process(it);
                vTaskDelay(1);
            }
            in.close();
        }
        out.close();
        w_saving = false;
        if (got == 0 && res == SAVE_OK) res = SAVE_EMPTY;
    }
    if (res == SAVE_OK) {
        RunStats st;
        if (statsFromBin(run, st)) { st.complete = true; writeSummary(st); }
    } else {
        deleteRunFiles(run);                                 // never leave half a save behind
        taskENTER_CRITICAL(&s_mux);
        if (s_runCount) s_runCount--;
        taskEXIT_CRITICAL(&s_mux);
    }
    loopFlush();                                             // what arrived during the copy
    loopPrune(false);
    refreshFree();
    taskENTER_CRITICAL(&s_mux);
    s_saveRun = run; s_saveSec = got / 10; s_saveRes = res; s_saveBusy = false;
    taskEXIT_CRITICAL(&s_mux);
    Serial.printf("REC: save last -> run %u: %d (%lu samples)\n", (unsigned)run, (int)res, (unsigned long)got);
}

static void process(const Item& it) {
    switch (it.kind) {
        case IT_OPEN:  handleOpen(it.run); break;
        case IT_CLOSE: handleClose(it.run); break;
        case IT_SAVE:  handleSave(it.run, it.s.tMs); break;
        case IT_SAMPLE:
            if (it.run && w_file && it.run == w_run) {
                memcpy(w_batch + w_batchLen, &it.s, sizeof(RecSample));
                w_batchLen += sizeof(RecSample);
                if (w_batchLen + sizeof(RecSample) > sizeof(w_batch)) flushBatch();
            }
            if (it.loop) loopAdd(it.s);
            break;
    }
}

static void writerTask(void*) {
    recoverAll();
    if (!LittleFS.exists(LOOP_DIR)) LittleFS.mkdir(LOOP_DIR);
    loopScan();
    refreshFree();
    uint32_t lastFree = millis();
    for (;;) {
        Item it;
        const TickType_t wait = pdMS_TO_TICKS(w_file || l_file ? 100 : 1000);
        if (xQueueReceive(s_q, &it, wait) == pdTRUE) process(it);
        const uint32_t now = millis();
        // the loop follows the setting: on = a segment open, off = segments gone
        if (s_loopKnown && s_loopWant && !l_file) loopOpen();
        if (s_loopKnown && !s_loopWant && (l_file || l_nSegs)) { loopWipe(); refreshFree(); }
        if (l_file && now - l_lastSync >= REC_SYNC_MS * 2) loopFlush();   // the loop syncs half as often
        if (!w_file) {
            if (now - lastFree >= REC_JSON_MS) { lastFree = now; refreshFree(); }
            continue;
        }
        if (now - w_lastSync >= REC_SYNC_MS) flushBatch();
        if (w_file && now - w_lastJson >= REC_JSON_MS) {
            w_lastJson = now; lastFree = now;
            RunStats st;
            liveCopy(st);
            if (st.runNumber == w_run) writeSummary(st);
            refreshFree();
            if (!w_wrap && s_runFreeKB < REC_WRAP_FREE_KB) startWrap();
            else if (s_freeKB < REC_STOP_FREE_KB && !w_wrap) { flushBatch(); fullStop(); }
        }
    }
}

// ── public API ───────────────────────────────────────────────────────────────
bool begin(const char* fwVersion) {
    strlcpy(s_fw, fwVersion ? fwVersion : "?", sizeof(s_fw));
    s_fsOk = LittleFS.begin(true, "/littlefs", 10, "littlefs");
    if (!s_fsOk) {
        Serial.println("REC: LittleFS mount failed — recorder disabled");
        s_err = "NO STORAGE";
        return false;
    }
    if (!LittleFS.exists(RUN_DIR)) LittleFS.mkdir(RUN_DIR);

    static uint16_t runs[REC_MAX_LIST];
    size_t n = scanRuns(runs, REC_MAX_LIST, false);
    s_runCount = n;
    s_nextRun = n ? runs[n - 1] + 1 : 1;
    refreshFree();
    Serial.printf("REC: %u runs, next #%u, %lu/%lu KB free\n", (unsigned)n, (unsigned)s_nextRun,
                  (unsigned long)s_freeKB, (unsigned long)s_totalKB);

    s_q = xQueueCreate(REC_QUEUE_LEN, sizeof(Item));
    if (!s_q || xTaskCreate(writerTask, "rec", REC_TASK_STACK, nullptr, REC_TASK_PRIO, &s_task) != pdPASS) {
        s_fsOk = false;
        s_err = "REC FAILED";
        return false;
    }
    return true;
}

bool fsOk() { return s_fsOk; }
bool active() { return s_active; }

static bool s_markPending = false;   // loop task only (mark() and update() both run in loop)

bool start(uint32_t nowMs) {
    if (s_active || !s_fsOk) return false;
    s_markPending = false;
    if (s_nextRun > REC_MAX_RUN) { s_err = "RUN LIMIT"; return false; }
    const uint16_t run = s_nextRun++;
    clearError();
    s_stats = RunStats{};
    s_stats.runNumber = run;
    taskENTER_CRITICAL(&s_mux);
    s_shared = s_stats;
    s_runCount++;
    taskEXIT_CRITICAL(&s_mux);

    Item it;
    memset(&it, 0, sizeof(it));
    it.kind = IT_OPEN;
    it.run = run;
    if (xQueueSend(s_q, &it, pdMS_TO_TICKS(20)) != pdTRUE) {
        s_err = "REC BUSY";
        taskENTER_CRITICAL(&s_mux);
        if (s_runCount) s_runCount--;
        taskEXIT_CRITICAL(&s_mux);
        return false;
    }
    s_curRun = run;
    s_t0 = s_nextMs = nowMs;
    s_prevT = 0;
    s_have0100 = false;
    s_active = true;
    Telemetry.setRecording(true, run, 0);
    return true;
}

void stop(uint32_t nowMs) {
    (void)nowMs;
    if (!s_active) return;
    s_active = false;
    s_stats.complete = true;
    taskENTER_CRITICAL(&s_mux);
    s_shared = s_stats;
    s_closing = s_stats;
    s_pendingClose = s_curRun;
    taskEXIT_CRITICAL(&s_mux);
    Item it;
    memset(&it, 0, sizeof(it));
    it.kind = IT_CLOSE;
    it.run = s_curRun;
    // Must not be lost: if the ring is somehow full, wait a little for the writer.
    if (xQueueSend(s_q, &it, pdMS_TO_TICKS(50)) != pdTRUE) {
        xQueueReset(s_q);                          // drop the backlog rather than leak an open file
        xQueueSend(s_q, &it, 0);
    }
    Telemetry.setRecording(false, s_curRun, s_stats.sampleCount);
}

int mark() {
    if (!s_active) return 0;
    if (!s_markPending) s_markPending = true;
    return s_stats.markers + 1;
}

bool toggle(uint32_t nowMs) {
    if (s_active) stop(nowMs); else start(nowMs);
    return s_active;
}

void update(const TelemetryData& d, const InsightState& is, uint32_t nowMs) {
    const bool loop = s_loopWant && s_fsOk;
    if (!s_active && !loop) return;
    if (s_active && s_abort && s_abortRun == s_curRun) {   // writer hit a wall (full / open failed)
        s_abort = false;
        stop(nowMs);
        if (!loop) return;
    }
    if (!s_active) {                                       // loop only: one sample per 100 ms
        if ((int32_t)(nowMs - s_nextMs) < 0) return;
        s_nextMs += REC_SAMPLE_MS;
        if ((int32_t)(nowMs - s_nextMs) >= 0) s_nextMs = nowMs + REC_SAMPLE_MS;
        Item it;
        it.kind = IT_SAMPLE; it.loop = 1; it.run = 0;
        it.s = packSample(d, is, nowMs);
        if (xQueueSend(s_q, &it, 0) != pdTRUE) s_dropped++;
        return;
    }
    // best 0-100: Insights publishes each completed launch; take the best one seen this run
    if (!s_have0100) { s_last0100 = is.zeroTo100s; s_have0100 = true; }
    if (is.zeroTo100s > 0.0f && is.zeroTo100s != s_last0100) {
        if (s_stats.best0to100S == 0.0f || is.zeroTo100s < s_stats.best0to100S) s_stats.best0to100S = is.zeroTo100s;
    }
    s_last0100 = is.zeroTo100s;

    if ((int32_t)(nowMs - s_nextMs) < 0) return;
    s_nextMs += REC_SAMPLE_MS;
    if ((int32_t)(nowMs - s_nextMs) >= 0) s_nextMs = nowMs + REC_SAMPLE_MS;   // late: don't burst

    Item it;
    it.kind = IT_SAMPLE;
    it.loop = loop ? 1 : 0;
    it.run = s_curRun;
    it.s = packSample(d, is, nowMs - s_t0);
    if (s_markPending) { it.s.flags |= REC_F_MARK; s_markPending = false; }
    if (xQueueSend(s_q, &it, 0) != pdTRUE) {
        s_dropped++;
        return;
    }
    float dt = s_stats.sampleCount ? (it.s.tMs - s_prevT) / 1000.0f : 0.0f;
    if (dt > 1.0f) dt = 0.0f;
    s_prevT = it.s.tMs;
    accumulate(s_stats, it.s, dt);
    taskENTER_CRITICAL(&s_mux);
    s_shared = s_stats;
    taskEXIT_CRITICAL(&s_mux);
    Telemetry.setRecording(true, s_curRun, s_stats.sampleCount);
}

// ── AUTO RECORD loop + room ──
void setLoop(bool on) { s_loopWant = on; s_loopKnown = true; }
bool loopOn() { return s_loopWant && s_fsOk; }
uint32_t loopSeconds() { uint32_t n = s_loopSamples; return n / 10; }
uint32_t loopKB() { return (s_loopBytes + 1023) / 1024; }
uint8_t fillPct() { return s_fill; }
bool wrapping() { return s_active && s_wrap; }

int8_t saveLast(int minutes, uint32_t nowMs) {
    (void)nowMs;
    if (!s_fsOk) return SAVE_FAIL;
    if (!s_loopWant) return SAVE_OFF;
    if (s_saveBusy) return SAVE_BUSY;
    if (s_loopSamples == 0) return SAVE_EMPTY;
    if (s_nextRun > REC_MAX_RUN) { s_err = "RUN LIMIT"; return SAVE_FAIL; }
    const uint16_t run = s_nextRun++;
    Item it;
    memset(&it, 0, sizeof(it));
    it.kind = IT_SAVE;
    it.run = run;
    it.s.tMs = (uint32_t)minutes * 60000u / REC_SAMPLE_MS;
    taskENTER_CRITICAL(&s_mux);
    s_saveBusy = true;
    s_savingRun = run;
    s_runCount++;
    taskEXIT_CRITICAL(&s_mux);
    if (xQueueSend(s_q, &it, pdMS_TO_TICKS(20)) != pdTRUE) {
        taskENTER_CRITICAL(&s_mux);
        s_saveBusy = false;
        if (s_runCount) s_runCount--;
        taskEXIT_CRITICAL(&s_mux);
        return SAVE_BUSY;
    }
    return SAVE_NONE;
}
int8_t takeSaveResult(uint16_t* run, uint32_t* seconds) {
    taskENTER_CRITICAL(&s_mux);
    int8_t r = s_saveRes;
    s_saveRes = SAVE_NONE;
    if (run) *run = s_saveRun;
    if (seconds) *seconds = s_saveSec;
    taskEXIT_CRITICAL(&s_mux);
    return r;
}

const RunStats& stats() { return s_stats; }
uint16_t runNumber() { return s_stats.runNumber; }
uint32_t sampleCount() { return s_stats.sampleCount; }
uint32_t droppedSamples() { return s_dropped; }
uint32_t freeKB() { return s_runFreeKB; }
uint32_t fsFreeKB() { return s_freeKB; }
uint32_t totalKB() { return s_totalKB; }
uint16_t runCount() { return s_runCount; }
const char* fwVersion() { return s_fw; }
bool fullStopped() { return s_full; }
const char* lastError() { return s_err; }

void clearError() {
    taskENTER_CRITICAL(&s_mux);
    s_err = "";
    s_full = false;
    s_abort = false;
    taskEXIT_CRITICAL(&s_mux);
}

size_t listRuns(RunInfo* out, size_t maxRuns) {
    if (!s_fsOk) return 0;
    static uint16_t runs[REC_MAX_LIST];
    size_t n = scanRuns(runs, REC_MAX_LIST, false);
    if (n > maxRuns) n = maxRuns;
    for (size_t i = 0; i < n; i++) {
        char p[40];
        binPath(runs[i], p, sizeof(p));
        File f = LittleFS.open(p, "r");
        out[i].run = runs[i];
        out[i].bytes = f ? f.size() : 0;
        if (f) f.close();
        out[i].complete = !runBusy(runs[i]) && summaryComplete(runs[i]);
    }
    return n;
}

bool readRun(uint16_t run, SampleFn each, void* ctx) {
    if (!s_fsOk || runBusy(run) || !each) return false;
    char p[40];
    binPath(run, p, sizeof(p));
    File f;
    RecHeader h;
    uint32_t n, first;
    if (!openBin(p, f, h, n, first)) return false;
    if (h.sampleSize != sizeof(RecSample)) { f.close(); return false; }
    static RecSample buf[32];                                  // 896 B per read
    uint32_t i = 0;
    while (i < n) {
        size_t got = readOrdered(f, sizeof(RecSample), n, first, i, (uint8_t*)buf, n - i < 32 ? n - i : 32);
        if (got == 0) break;
        for (size_t k = 0; k < got; k++) each(buf[k], i + k, n, ctx);
        i += got;
        yield();
    }
    f.close();
    return i > 0;
}

bool runOrder(uint16_t run, uint32_t* n, uint32_t* first, uint32_t* ss) {
    if (!s_fsOk || runBusy(run)) return false;
    char p[40];
    binPath(run, p, sizeof(p));
    File f;
    RecHeader h;
    uint32_t nn, ff;
    if (!openBin(p, f, h, nn, ff)) return false;
    f.close();
    if (n) *n = nn;
    if (first) *first = ff;
    if (ss) *ss = h.sampleSize;
    return true;
}

bool runBusy(uint16_t run) {
    if (run == 0) return false;
    return (s_active && run == s_curRun) || run == s_openRun || run == s_pendingClose || (s_saveBusy && run == s_savingRun);
}

bool removeRun(uint16_t run) {
    if (!s_fsOk || runBusy(run)) return false;
    char p[40];
    binPath(run, p, sizeof(p));
    if (!LittleFS.exists(p)) return false;
    deleteRunFiles(run);
    taskENTER_CRITICAL(&s_mux);
    if (s_runCount) s_runCount--;
    taskEXIT_CRITICAL(&s_mux);
    refreshFree();
    return true;
}

int removeAll() {
    if (!s_fsOk) return 0;
    if (s_active || s_openRun || s_pendingClose || s_saveBusy) return -1;
    static uint16_t runs[REC_MAX_LIST];
    size_t n = scanRuns(runs, REC_MAX_LIST, true);
    for (size_t i = 0; i < n; i++) deleteRunFiles(runs[i]);
    taskENTER_CRITICAL(&s_mux);
    s_runCount = 0;
    taskEXIT_CRITICAL(&s_mux);
    refreshFree();
    return (int)n;
}

}  // namespace recorder
