// ─────────────────────────────────────────────────────────────────────────────
//  Ui — the 320×240 landscape TFT.
//
//  Screen = up to 8 "bricks" (cards) + a 20 px info dock at the bottom.
//  Pages (button A cycles): DYNAMIC (default) → MORE → ENGINE → RECORD. REMAP
//  (PRESET_RETUNE) opens from SETTINGS. What a button does: lib/Shell.
//
//  DYNAMIC is the daily view: calm, informative, nothing redundant with the LED
//  bar or the car's own cluster. NOTES (only when something is of note) and the
//  four-gauge TEMPS strip sit on top; below: ECONOMY · GRADE · G · BHP · GEAR
//  (gear only when sure, always bottom-right). Smart ranking (always on) makes the
//  card that matters right now the HERO; NOTES takes over for P8+ or 3+ notes at P5+.
//  Layout changes: user actions and urgent notes are instant, everything else
//  settles (theme::kLayoutSettleMs / kLayoutDwellMs). SETTINGS (A+B) overlays it all;
//  a 48×24 legend chip top right says what each button does.
//  Gauge power: render() asks shell::lit(); dark = backlight 0, panel asleep, no SPI.
//
//  Look: theme.h and docs/UX_SPEC.md. Rendering: 40 px strips through one
//  320×40 sprite; while static only changed cards are pushed.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>
#include "Telemetry.h"
#include "Insights.h"

enum Preset : uint8_t { PRESET_DYNAMIC = 0, PRESET_MORE, PRESET_ENGINE, PRESET_RECORD, PRESET_RETUNE, PRESET_COUNT };
// PRESET_MORE = DYNAMIC's second slide: the cards that ranked out of slide 1.
// PRESET_RETUNE = the REMAP page: out of the A cycle, opened from SETTINGS → REMAP.

enum Widget : uint8_t { W_GEAR = 0, W_FUEL, W_GFORCE, W_INCLINE, W_TEMPS, W_POWER, W_NOTES,
                        W_ENGINE, W_REC, W_RETUNE, W_ALT, W_RECOPT, W_COUNT };

constexpr int kMaxBricks = 8;

struct Brick {
    uint8_t  widget  = 0;
    float    x = 0, y = 0, w = 0, h = 0;          // current rect
    float    fx = 0, fy = 0, fw = 0, fh = 0;      // tween from
    float    tx = 0, ty = 0, tw = 0, th = 0;      // tween to
    uint32_t t0      = 0;                         // flight starts at t0 + delay
    uint16_t delay   = 0;
    bool     moving  = false;
    uint8_t  retained = 0;                        // 1 = kept across a change: blanks, re-sizes, rematerialises
    uint8_t  morph   = 0;                         // this flight re-shapes a kept card (particles start in its old rect)
    float    light   = 0.0f;                      // 0 = bare wireframe … 1 = fill lit up
    float    content = 0.0f;                      // 0 = empty tile … 1 = content fully drawn
    float    lit     = 1.0f;                      // style crossfade prevStyle → style
    uint8_t  style   = 0;                         // TileStyle
    uint8_t  prevStyle = 0;
    uint32_t key     = 0;                         // last drawn content hash
};

enum TileStyle : uint8_t { STYLE_DARK = 0, STYLE_HERO, STYLE_CORAL };

// Recorder state for the RECORD card (filled by main.cpp from the Recorder)
struct RunView {
    bool     active     = false;
    bool     fsOk       = false;
    uint16_t run        = 0;     // current, or last finished (0 = none yet)
    uint32_t samples    = 0;
    uint32_t freeKB     = 0;
    float    durationS  = 0.0f;
    float    distanceKm = 0.0f;
    float    avgKmh     = 0.0f;
    float    peakKmh    = 0.0f;
    float    peakLatG   = 0.0f;
    float    peakAccelG = 0.0f;
    float    peakBrakeG = 0.0f;
    float    peakHp     = 0.0f;
    float    best0100   = 0.0f;
    uint16_t markers    = 0;     // lap marks this run
    bool     loopOn     = false; // AUTO RECORD: the last 20 min are being kept
    uint32_t loopS      = 0;     // seconds in the loop now
};

// System status shown in SETTINGS (filled by main.cpp; the UI stays hardware-free)
struct SysStatus {
    uint32_t canBitrate = 0;    // 0 = ECU not found yet
    uint16_t canReqId   = 0;
    uint8_t  imuId      = 0;    // WHO_AM_I, 0 = missing
    uint8_t  baroId     = 0;    // chip ID, 0 = missing
    bool     fwdLearned = false;
    bool     fsOk       = false;
    uint16_t runs       = 0;
    uint32_t freeKB     = 0;
};

namespace ui {

void begin();
void startSplash(uint32_t nowMs);
bool inSplash(uint32_t nowMs);
bool busy();                       // a boot screen, TEST BOOT SCREEN or the SETTINGS shutter is playing
void testBoot(uint32_t nowMs);     // SETTINGS -> SYSTEM -> TEST BOOT SCREEN: replay the boot, back to SETTINGS 1 s after
void skipSplash(uint32_t nowMs);               // any button press during the splash
void interrupt();   // any task: abandon the frame being drawn (a button event is waiting); next frame is full
void render(const TelemetryData& d, const InsightState& ins, uint32_t nowMs);

void nextPreset(uint32_t nowMs);                 // A tap
void home(uint32_t nowMs);                       // A hold: DYNAMIC
void showPage(uint8_t preset, uint32_t nowMs);   // SETTINGS → REMAP
uint8_t preset();
void toast(const char* text, uint32_t nowMs);   // short message in the info dock
void legendPoke(uint32_t nowMs);                // a button was pressed: show the legend chip

// RECORDING > STORAGE: the 4 MB flash, filled by main.cpp on FX_STORAGE
struct StorageInfo {
    uint32_t flashKB = 4096, appSlotKB = 0, fwKB = 0, nvsKB = 0, nvsUsedB = 0, fsKB = 0, fsUsedKB = 0, recKB = 0, loopKB = 0;
    uint16_t runs = 0;
    bool     fsOk = false;
};
void  setStorage(const StorageInfo& s);
void  setStatus(const SysStatus& s);
void  setRun(const RunView& r);
bool  recording();                              // from the last setRun()
bool  baroValid();
float baroMeanKpa();                            // ~2 s mean of the barometer (I'M HOME, TRIM)
float altitudeM();                              // shown altitude, against settings::seaLevelKpa()

// VIEW RECORDINGS (SETTINGS): main.cpp fills these from flash on FX_RUNS_LIST / FX_RUN_OPEN
void     runListClear();
void     runListAdd(uint16_t run, uint32_t bytes);   // newest first
int      runListCount();
uint16_t runListRun(int i);
int      traceMax();                                  // chart points per run (decimate to this)
void     traceBegin(uint16_t run);
// chart channels: one value per point; -999 = no valid sample in that bucket (the line breaks)
enum TraceCh : uint8_t { TC_KMH = 0, TC_RPM, TC_TPS, TC_HP, TC_LAT, TC_LON, TC_YAW, TC_GRADE,
                         TC_ECT, TC_IAT, TC_MAP, TC_LOAD, TC_KMPL, TC_FUEL, TC_TIMING, TC_GEAR, TC_COUNT };
void     traceSet(int i, int ch, float v);
void     traceEnd(int n, float durS, float distKm, float peakKmh, float peakRpm,
                  float peakLatG, float peakAccelG, float peakBrakeG, float peakHp, int marks);
void     traceFail(uint16_t run);

}  // namespace ui
