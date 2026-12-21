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

enum ItemKind : uint8_t { IT_SAMPLE = 0, IT_OPEN, IT_CLOSE };
struct Item {
    uint8_t   kind;
    uint16_t  run;
    RecSample s;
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

static void refreshFree() {
    if (!s_fsOk) return;
    size_t total = LittleFS.totalBytes(), used = LittleFS.usedBytes();
    s_totalKB = total / 1024;
    s_freeKB  = (total > used ? total - used : 0) / 1024;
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
static bool statsFromBin(uint16_t run, RunStats& st) {
    char p[40];
    binPath(run, p, sizeof(p));
    File f = LittleFS.open(p, "r");
    if (!f) return false;
    RecHeader h;
    if (f.read((uint8_t*)&h, sizeof(h)) != sizeof(h) || memcmp(h.magic, "BRR1", 4) != 0 ||
        h.sampleSize < sizeof(RecSample)) {
        f.close();
        return false;
    }
    st = RunStats{};
    st.runNumber = run;
    static uint8_t buf[sizeof(RecSample) * 32];
    const size_t ss = h.sampleSize;             // newer minor versions may append fields
    const size_t per = sizeof(buf) / ss;
    uint32_t prevT = 0;
    bool first = true, armed = false;
    uint32_t launchT = 0;
    for (;;) {
        size_t got = f.read(buf, per * ss);
        size_t cnt = got / ss;                     // a torn last sample is ignored
        for (size_t i = 0; i < cnt; i++) {
            RecSample s;
            memcpy(&s, buf + i * ss, sizeof(s));
            float dt = first ? 0.0f : (s.tMs - prevT) / 1000.0f;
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
            first = false;
        }
        if (got < per * ss) break;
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

// Delete oldest runs (never `keep`) until REC_MIN_FREE_KB is free.
static bool makeSpace(uint16_t keep) {
    refreshFree();
    if (s_freeKB >= REC_MIN_FREE_KB) return true;
    static uint16_t runs[REC_MAX_LIST];
    size_t n = scanRuns(runs, REC_MAX_LIST, false);
    for (size_t i = 0; i < n && s_freeKB < REC_MIN_FREE_KB; i++) {
        if (runs[i] == keep) continue;
        Serial.printf("REC: low space (%lu KB), deleting run %u\n", (unsigned long)s_freeKB, (unsigned)runs[i]);
        deleteRunFiles(runs[i]);
        taskENTER_CRITICAL(&s_mux);
        if (s_runCount) s_runCount--;
        taskEXIT_CRITICAL(&s_mux);
        refreshFree();
    }
    return s_freeKB >= REC_MIN_FREE_KB;
}

static void fullStop();

// Write the batch and fsync. stdio buffering hides ENOSPC until the flush, so
// success is judged by the file size after the sync matching what we wrote.
static void flushBatch() {
    w_lastSync = millis();
    if (!w_file) { w_batchLen = 0; return; }
    if (w_batchLen) {
        size_t n = w_file.write(w_batch, w_batchLen);
        bool ok = (n == w_batchLen);
        w_bytes += w_batchLen;
        w_batchLen = 0;
        w_file.flush();
        if (!ok || w_file.size() != w_bytes) fullStop();
    }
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
    bool spaceOk = makeSpace(run);
    char p[40];
    binPath(run, p, sizeof(p));
    if (spaceOk) w_file = LittleFS.open(p, "w");
    if (!w_file) {                              // never created: un-count it
        setError(spaceOk ? "REC FAILED" : "STORAGE FULL", !spaceOk, run);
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
    if (run == w_run) { w_run = 0; w_created = false; }
    taskENTER_CRITICAL(&s_mux);
    if (s_openRun == run) s_openRun = 0;
    if (s_pendingClose == run) s_pendingClose = 0;
    taskEXIT_CRITICAL(&s_mux);
    refreshFree();
}

static void writerTask(void*) {
    recoverAll();
    refreshFree();
    for (;;) {
        Item it;
        const TickType_t wait = pdMS_TO_TICKS(w_file ? 100 : 1000);
        if (xQueueReceive(s_q, &it, wait) == pdTRUE) {
            switch (it.kind) {
                case IT_OPEN:  handleOpen(it.run); break;
                case IT_CLOSE: handleClose(it.run); break;
                case IT_SAMPLE:
                    if (w_file && it.run == w_run) {
                        memcpy(w_batch + w_batchLen, &it.s, sizeof(RecSample));
                        w_batchLen += sizeof(RecSample);
                        if (w_batchLen + sizeof(RecSample) > sizeof(w_batch)) flushBatch();
                    }
                    break;
            }
        }
        if (!w_file) continue;
        const uint32_t now = millis();
        if (now - w_lastSync >= REC_SYNC_MS) flushBatch();
        if (w_file && now - w_lastJson >= REC_JSON_MS) {
            w_lastJson = now;
            RunStats st;
            liveCopy(st);
            if (st.runNumber == w_run) writeSummary(st);
            refreshFree();
            if (s_freeKB < REC_STOP_FREE_KB) { flushBatch(); fullStop(); }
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
    if (!s_active) return;
    if (s_abort && s_abortRun == s_curRun) {       // writer hit a wall (full / open failed)
        s_abort = false;
        stop(nowMs);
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

const RunStats& stats() { return s_stats; }
uint16_t runNumber() { return s_stats.runNumber; }
uint32_t sampleCount() { return s_stats.sampleCount; }
uint32_t droppedSamples() { return s_dropped; }
uint32_t freeKB() { return s_freeKB; }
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
    File f = LittleFS.open(p, "r");
    if (!f) return false;
    RecHeader h;
    if (f.read((uint8_t*)&h, sizeof(h)) != sizeof(h) || memcmp(h.magic, "BRR1", 4) != 0 || h.sampleSize != sizeof(RecSample)) {
        f.close(); return false;
    }
    uint32_t n = (f.size() - sizeof(RecHeader)) / sizeof(RecSample);
    static RecSample buf[32];                                  // 896 B per read
    uint32_t i = 0;
    while (i < n) {
        size_t want = n - i < 32 ? n - i : 32;
        size_t got = f.read((uint8_t*)buf, want * sizeof(RecSample)) / sizeof(RecSample);
        if (got == 0) break;
        for (size_t k = 0; k < got; k++) each(buf[k], i + k, n, ctx);
        i += got;
        yield();
    }
    f.close();
    return i > 0;
}

bool runBusy(uint16_t run) {
    if (run == 0) return false;
    return (s_active && run == s_curRun) || run == s_openRun || run == s_pendingClose;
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
    if (s_active || s_openRun || s_pendingClose) return -1;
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
