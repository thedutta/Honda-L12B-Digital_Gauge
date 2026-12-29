// ─────────────────────────────────────────────────────────────────────────────
//  Recorder — 10 Hz drive logger on LittleFS, safe against ignition power cuts.
//
//  Design
//    • update() runs in the UI loop. At 10 Hz it packs a 28-byte Sample, pushes
//      it onto a FreeRTOS queue (the RAM ring, ~8 s deep, never blocks) and
//      folds it into the live RunStats. No flash access happens on this path.
//    • A priority-1 writer task drains the queue into a RAM batch and every
//      REC_SYNC_MS writes + fsyncs it in one burst (one burst of flash activity
//      per period instead of a trickle). A power cut loses ≤ ~2 s of samples:
//      LittleFS is copy-on-write, so the file is always valid up to its last sync.
//    • start/stop are queued as control items IN ORDER with the samples, so a
//      fast stop→start can never mix runs. Opening/closing/space management and
//      the summary JSON writes all happen on the writer task.
//    • Summary /runs/rNNNN.json is rewritten (tmp + atomic rename) every 5 s with
//      "complete": false and at stop with "complete": true. At boot the task
//      rebuilds any missing/incomplete summary from the .bin ("recovered": true).
//    • File format: docs/RECORDING.md (16-byte header + packed LE samples).
//
//  The loop (AUTO RECORD, v1.0.22): every sample also goes to /loop/sNNNNNNNN.bin
//    segments (2 min each, same format, run number 0). Old segments are deleted
//    once the rest still cover 20 min, so the last 20 min are always on flash, even
//    across power cuts. saveLast() copies the newest 10 / 20 min into a normal run.
//    The loop's full size (REC_LOOP_MAX_KB) is held back from what runs may use.
//
//  Wraparound (v1.0.22): a run that fills the flash never deletes other runs and
//    never stops: below REC_WRAP_FREE_KB it starts overwriting its own oldest
//    samples (header flag REC_H_WRAPPED). Readers put the samples back in time
//    order (tMs only rises within a run, so the oldest is the smallest tMs).
//
//  Note: on the single-core C3 a flash erase/program stalls the cache for both
//  tasks, so the bursts are kept rare (sync every 1.5 s, JSON every 5 s); the
//  IDF yields between erase chunks (CONFIG_SPI_FLASH_YIELD_DURING_ERASE=y).
//
//  Style contract: POD structs in the header, free functions + file-static
//  state in the .cpp (same as Insights).
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>
#include <stddef.h>
#include "Telemetry.h"
#include "Insights.h"

#define REC_SAMPLE_MS     100      // 10 Hz
#define REC_SYNC_MS       1500     // batch write + fsync period (power-cut loss bound)
#define REC_JSON_MS       5000     // in-progress summary rewrite period
#define REC_MIN_FREE_KB   160      // before start: refuse below this (runs are never deleted to make room)
#define REC_WRAP_FREE_KB  64       // while recording: below this the run overwrites its own oldest data
#define REC_STOP_FREE_KB  24       // last resort: stop cleanly below this (room for the JSON)
#define REC_NEAR_FULL_PCT 90       // NOTES: REC STORAGE ALMOST FULL from here
#define REC_LOOP_SEG      1200     // loop segment: 2 min at 10 Hz
#define REC_LOOP_KEEP     12000    // the loop keeps at least the last 20 min
#define REC_LOOP_MAX_KB   400      // the loop's worst case on flash (≤ 13 200 samples + headers + blocks)
#define REC_MAX_RUN       9999

// On-disk sample, little-endian, packed (ESP32-C3 is LE). Layout is documented
// byte-for-byte in docs/RECORDING.md and mirrored in tools/brio_export.py.
struct __attribute__((packed)) RecSample {
    uint32_t tMs;          // ms since run start
    uint16_t rpm;
    uint16_t speed10;      // km/h × 10
    int16_t  latG1000;     // + = right
    int16_t  longG1000;    // + = forward
    int16_t  yaw10;        // °/s × 10, + = turning right
    uint8_t  throttlePct;
    uint8_t  loadPct;
    uint8_t  mapKpa;
    uint8_t  ect40;        // coolant °C + 40
    uint8_t  iat40;        // intake °C + 40
    uint8_t  gear;         // 0 = unknown/neutral
    uint16_t hp10;         // engine hp × 10
    int16_t  grade10;      // grade % × 10, + = uphill
    uint16_t fuel100;      // fuel L/h × 100
    uint8_t  timing2;      // timing ° × 2 + 128
    uint8_t  flags;        // REC_F_*
};
static_assert(sizeof(RecSample) == 28, "RecSample must stay 28 bytes (format v1)");

#define REC_F_CAN   0x01   // ECU data valid
#define REC_F_IMU   0x02   // IMU valid
#define REC_F_LIVE  0x04   // Insights "live" (ECU fresh this frame)
#define REC_F_RUN   0x08   // engine running
#define REC_F_GRADE 0x10   // grade valid (IMU levelled + ECU speed); longG - grade = slope-free accel
#define REC_F_MARK  0x20   // lap marker: the driver pressed B (MARK) just before this sample (fw ≥ 1.0.6)

struct __attribute__((packed)) RecHeader {
    char     magic[4];     // "BRR1"
    uint16_t version;      // 1
    uint16_t sampleSize;   // sizeof(RecSample) = 28
    uint16_t runNumber;
    uint8_t  flags;        // REC_H_* (was reserved, zero before v1.0.22)
    uint8_t  reserved[5];  // zero
};
#define REC_H_WRAPPED 0x01         // the run overwrote its own oldest samples: oldest = smallest tMs
static_assert(sizeof(RecHeader) == 16, "RecHeader must stay 16 bytes");

struct RunStats {
    uint16_t runNumber     = 0;      // 0 = no run yet this power-on
    uint32_t sampleCount   = 0;
    float    durationS     = 0.0f;
    float    movingS       = 0.0f;   // time with speed > 3 km/h
    float    distanceKm    = 0.0f;
    float    avgSpeedKmh   = 0.0f;   // distance / duration
    float    avgMovingKmh  = 0.0f;   // distance / moving time
    float    peakSpeedKmh  = 0.0f;
    float    peakLatG      = 0.0f;   // |lat|
    float    peakLatLeftG  = 0.0f;   // positive number
    float    peakLatRightG = 0.0f;
    float    peakAccelG    = 0.0f;   // +longG
    float    peakBrakeG    = 0.0f;   // −longG, positive number
    float    peakCombinedG = 0.0f;   // √(lat² + long²)
    float    peakRpm       = 0.0f;
    float    peakHp        = 0.0f;   // Insights engineHp
    float    best0to100S   = 0.0f;   // 0 = none this run
    float    fuelUsedL     = 0.0f;
    float    avgKmpl       = 0.0f;   // distance / fuel, 0 if no fuel data
    float    maxEctC       = -40.0f;
    float    maxIatC       = -40.0f;
    float    maxGradePct   = 0.0f;
    float    minGradePct   = 0.0f;
    uint16_t markers       = 0;      // lap marks (REC_F_MARK samples)
    bool     complete      = false;
    bool     recovered     = false;
    bool     fullStop      = false;  // stopped because the filesystem filled
};

struct RunInfo {
    uint16_t run      = 0;
    uint32_t bytes    = 0;           // .bin size
    bool     complete = false;       // summary says "complete": true
};

namespace recorder {

// Mount LittleFS (format on first failure), scan /runs, start the writer task
// (which first repairs summaries of runs cut short by a power loss).
bool begin(const char* fwVersion);
bool fsOk();

bool start(uint32_t nowMs);          // false if already active / no FS / no run numbers left
void stop(uint32_t nowMs);
bool toggle(uint32_t nowMs);         // start or stop; returns active() afterwards
int  mark();                         // lap marker on the next sample; returns this run's mark count (0 = not recording)
bool active();

// Every loop. Samples at 10 Hz while active; also mirrors the recording state
// into Telemetry.setRecording(). Never touches flash.
void update(const TelemetryData& d, const InsightState& is, uint32_t nowMs);

const RunStats& stats();             // current run, or the last finished one when idle
uint16_t runNumber();                // current / last run (0 = none)
uint32_t sampleCount();
uint32_t droppedSamples();           // queue overflow (writer starved) — should stay 0
uint32_t freeKB();                   // free for runs (the loop's share held back), refreshed by the writer task
uint32_t fsFreeKB();                 // the filesystem's own free space
uint32_t totalKB();
uint16_t runCount();
const char* fwVersion();

// Error reporting for the UI: fullStopped() latches when a run was auto-stopped
// because flash filled up; lastError() is a short upper-case toast text or "".
bool fullStopped();
const char* lastError();
void clearError();

// ── AUTO RECORD loop ──
void     setLoop(bool on);           // every loop, from settings (off deletes the loop segments)
bool     loopOn();
uint32_t loopSeconds();              // seconds kept in the loop now (≤ ~22 min)
uint32_t loopKB();
// Copy the newest `minutes` of the loop into a new run (done on the writer task).
enum SaveResult : int8_t { SAVE_NONE = 0, SAVE_OK, SAVE_EMPTY, SAVE_FULL, SAVE_FAIL, SAVE_BUSY, SAVE_OFF };
int8_t   saveLast(int minutes, uint32_t nowMs);   // SAVE_NONE = queued, else why not
int8_t   takeSaveResult(uint16_t* run, uint32_t* seconds);   // once per finished save, else SAVE_NONE
// Room left for the run being recorded (the loop's share held back)
uint8_t  fillPct();                  // 0..100 of the flash that runs may use
bool     wrapping();                 // the current run is overwriting its own oldest data

// ── File access for the USB console ──
size_t listRuns(RunInfo* out, size_t maxRuns);   // ascending run number
bool runBusy(uint16_t run);          // recording, or not yet closed by the writer
bool removeRun(uint16_t run);        // refuses busy runs
int  removeAll();                    // -1 while recording, else count removed
void binPath(uint16_t run, char* buf, size_t len);
// Read a finished run's samples in order: each(sample, index, total, ctx). False if it can't.
typedef void (*SampleFn)(const RecSample& s, uint32_t i, uint32_t n, void* ctx);
bool readRun(uint16_t run, SampleFn each, void* ctx);
// A run file's layout: n samples of ss bytes, the oldest at index `first` (0 unless it wrapped)
bool runOrder(uint16_t run, uint32_t* n, uint32_t* first, uint32_t* ss);
void jsonPath(uint16_t run, char* buf, size_t len);

}  // namespace recorder
