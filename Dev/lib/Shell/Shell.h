// ─────────────────────────────────────────────────────────────────────────────
//  Shell — what a button does, the SETTINGS page model, and gauge power.
//
//  Pure (no hardware): the browser sim transpiles it, so the sim tests the real
//  button map. main.cpp (and sim_main.js) only call handle() and perform the
//  few hardware effects it returns (ShellFx).
//
//  One resolver: resolve(ev) says what an event would do right now, with no side
//  effects. handle() performs exactly that, and the top-right legend chip asks
//  resolve() for its words, so the legend can never disagree with the buttons.
//
//  Button map (docs/UX_SPEC.md → Buttons). A = big, upper right: moves. B = small,
//  lower left: does. Long = 600 ms, fires while held; A+B = both held 0.8 s.
//    gauge pages   A tap next page · A hold home (DYNAMIC) · B tap ack the top note,
//                  else MARK while recording · B hold SETTINGS · A+B REC start/stop
//    RECORD page   A tap moves down START / SAVE LAST 10 MIN / SAVE LAST 20 MIN, then
//                  on to the next page · B tap does the highlighted one
//    P9 un-acked   A tap refused · B tap ack · A+B refused
//    SETTINGS      A tap next row · A hold back / close · B tap open, do, step up,
//                  arm · B hold step down, confirm an armed row · A+B close
//    gauge dark    any press wakes it for 30 s and does nothing else
//    splash        any press skips it and does nothing else
//
//  Gauge power: AUTO START GAUGE off = dark (no backlight, panel asleep, no
//  rendering, LEDs off) while OBD, sensors, the recorder and the console run on.
//  A press peeks for kPeekMs (each press restarts it, SETTINGS pauses it); a
//  priority-9 alert lights it for as long as it is active.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>
#include "Telemetry.h"
#include "Insights.h"

enum ShellAct : uint8_t {
    ACT_NONE = 0, ACT_SKIP_SPLASH, ACT_WAKE,
    ACT_NEXT_PAGE, ACT_HOME, ACT_ACK, ACT_MARK, ACT_REC, ACT_SETTINGS, ACT_REFUSE,
    ACT_S_NEXT, ACT_S_BACK, ACT_S_CLOSE, ACT_S_ENTER, ACT_S_RUN, ACT_S_UP, ACT_S_DOWN,
    ACT_S_ARM, ACT_S_CONFIRM, ACT_S_DISARM, ACT_S_INFO, ACT_S_LOCKED, ACT_S_QR, ACT_QR_CLOSE, ACT_S_STORAGE, ACT_STORE_CLOSE,
    ACT_COOKED_UP, ACT_COOKED_DOWN, ACT_COOKED_SAVE, ACT_COOKED_NOPE,
    ACT_V_NEXT, ACT_V_OPEN, ACT_V_BACK, ACT_V_CHART, ACT_V_PREV, ACT_V_SELECT, ACT_V_ARM, ACT_V_DISARM, ACT_V_DELETE,
    ACT_E_GO, ACT_E_AGAIN, ACT_E_REBASE, ACT_E_BACK, ACT_E_CANCEL, ACT_R_DOWN, ACT_R_DO, ACT_COUNT
};

// what main.cpp has to do in hardware after handle()
enum ShellFx : uint8_t { FX_NONE = 0, FX_REC_TOGGLE, FX_REC_MARK, FX_LEVEL_IMU, FX_STORE_CLEAR,
                        FX_RUNS_LIST,   // VIEW RECORDINGS opened: main fills ui::runList*
                        FX_RUN_OPEN,    // a run picked: main loads shell::viewRun() into ui::trace*
                        FX_CLEAR_DTC,   // CLEAR FAULT CODES confirmed: main asks the OBD task (Mode 04)
                        FX_RUN_DELETE,  // delete shell::viewRun(), then reload the list
                        FX_RUNS_DELETE, // delete every run with shell::viewPicked(i), then reload
                        FX_RUNS_DELETE_ALL,
                        FX_STORAGE,     // STORAGE page opened: main fills ui::setStorage()
                        FX_REC_SAVE10,  // RECORD page: save the last 10 min of the loop as a run
                        FX_REC_SAVE20 };// ... the last 20 min
// RECORD page options (A moves down them, B does one)
enum RecOpt : uint8_t { RO_START = 0, RO_SAVE10, RO_SAVE20, RO_COUNT };
// VIEW RECORDINGS list items: the runs, then (if any are picked) DELETE PICKED, then DELETE ALL
enum ViewItem : uint8_t { VI_RUN = 0, VI_DEL_PICKED, VI_DEL_ALL };

enum SetSection : uint8_t { SEC_TOP = 0, SEC_ALT, SEC_REC, SEC_DISP, SEC_CAR, SEC_SYS, SEC_QUICK, SEC_COUNT };

enum SetRow : uint8_t {
    ROW_DISP = 0, ROW_CAR, ROW_REC, ROW_ALT, ROW_SYS, ROW_REMAP, ROW_EXIT,   // top level
    ROW_HOME, ROW_TRIM, ROW_STD,                                         // ALTITUDE
    ROW_RUNS, ROW_AUTOREC, ROW_STORAGE, ROW_LAP,                         // RECORDING
    ROW_BRIGHT, ROW_LEDB, ROW_HINTS, ROW_THEME,                          // DISPLAY
    ROW_LEVEL, ROW_GCUT, ROW_ELOAD, ROW_TRIP, ROW_CLRDTC,                // CAR
    ROW_ABOUT, ROW_QR, ROW_BOOT, ROW_BOOTTEST, ROW_AUTOON, ROW_RESET,    // SYSTEM
    ROW_COUNT
};
enum ViewMode : uint8_t { VIEW_NONE = 0, VIEW_LIST, VIEW_RUN };
constexpr int kViewCharts = 6;             // SUMMARY · DRIVE · FORCES · ENGINE · ECONOMY · G-G (4 lines a page)
enum RowKind : uint8_t { RK_SECTION = 0, RK_ACTION, RK_STEP, RK_CHOICE, RK_INFO };

constexpr int kPeekMs          = 30000;   // a dark gauge wakes this long after the last press
constexpr int kPeekDimMs       = 3000;    // the last 3 s of a peek dim the backlight to half
constexpr int kArmMs           = 3000;    // an armed destructive row disarms itself
constexpr int kParkHoldMs      = 2000;    // standstill this long = parked
constexpr int kParkKmh         = 5;
constexpr int kAltTrimM        = 10;
// ELECTRICAL LOAD: idle averages with the loads off (baseline), then with one switched on
constexpr int   kEloadMs       = 6000;    // each average
enum EloadStep : uint8_t { EL_BASE_WAIT = 0, EL_BASE_MEAS, EL_LOAD_WAIT, EL_LOAD_MEAS, EL_RESULT };
enum EloadVal  : uint8_t { EV_VOLT = 0, EV_RPM, EV_LOAD, EV_MAP, EV_FUEL, EV_COUNT };

namespace shell {

// ── every loop / frame ──
void    tick(const TelemetryData& d, const InsightState& ins, uint32_t nowMs);   // from ui::render
void    setImuRest(bool rest);             // main.cpp: the IMU rest detector (parked without the ECU)

// ── buttons ──
uint8_t resolve(uint8_t ev);               // pure: the ShellAct this event would do now
uint8_t handle(uint8_t ev, uint32_t nowMs);// do it; returns a ShellFx for main.cpp
const char* actLabel(uint8_t act);         // legend word (≤ 4 letters), "" = none

// ── power ──
bool     lit();                            // screen + LEDs on
uint32_t peekLeftMs();                     // ms until a peek goes dark (large when not peeking)
bool     parked();

// ── SETTINGS page model ──
bool    settingsOpen();
int     recSel();                          // RECORD page: the highlighted RecOpt
// VIEW RECORDINGS (inside SETTINGS): a run list, then one run's charts
uint8_t viewMode();
int     viewSel();                         // index into ui::runList
uint16_t viewRun();                        // the run number picked
int     viewChart();
int     viewItems();                       // list rows: runs + delete rows
uint8_t viewItemKind(int i);               // ViewItem
bool    viewPicked(int i);                 // run i is picked for DELETE PICKED (B hold toggles)
int     viewPickedCount();
bool    viewArmed();                       // a delete is armed: the next B hold confirms
bool    storageOpen();
void    viewAfterDelete();                 // main.cpp: runs deleted and the list reloaded                     // RECORDING > STORAGE: the flash usage page (any button closes)
// ELECTRICAL LOAD (inside SETTINGS → CAR): what switching a load on costs at idle
bool    eloadOpen();
uint8_t eloadStep();                       // EloadStep
float   eloadProgress();                   // 0..1 of the current average
float   eloadBase(int v);                  // EloadVal averages, loads off (-1 = none: e.g. no volts PID)
float   eloadWith(int v);                  // the same with the load on
const char* eloadErr();                    // why the last average stopped ("" = none)
// ── the troll: pull more than 2 g and the gauge asks how cooked you are ──
constexpr float kCookedG       = 2.0f;    // no Brio corners at 2 g. Something happened.
constexpr int   kCookedSavedMs = 1600;    // green tick on screen this long
constexpr int   kCookedMax     = 5;       // 1 CAN DRIVE AWAY · 3 CAN DRIVE · 5 CAN'T
bool    cookedDialogOpen();
int     cookedRating();                    // 1..kCookedMax, the one being picked (starts at 1)
bool    cookedRatingJustSaved();           // the green tick is showing
uint32_t cookedSavedMs();
uint8_t section();
int     rowCount(uint8_t sec);
void    returnFromBootTest(uint32_t now);   // TEST BOOT SCREEN done: SETTINGS back on its row
uint8_t rowAt(uint8_t sec, int i);
int     selected();
uint8_t selectedRow();
bool    armed();
uint32_t armedMs();                        // when it was armed
bool    qrOpen();                     // SYSTEM > SOURCE QR: the repo QR is on screen (any button closes it)
int     aboutPage();                       // 0..2: ABOUT's B pages through its lines
uint8_t rowKind(uint8_t r);
bool    rowParkedOnly(uint8_t r);
bool    rowConfirm(uint8_t r);
bool    rowLocked(uint8_t r);              // parked-only and moving
const char* rowTitle(uint8_t r);
const char* rowHint(uint8_t r);
const char* sectionTitle(uint8_t sec);

}  // namespace shell
