#include "Shell.h"
#include "Inputs.h"
#include "Settings.h"
#include "Ui.h"
#include <Arduino.h>
#include <math.h>

#define DOT "·"

namespace shell {

static uint32_t s_now = 0;
// SETTINGS page model
static bool     s_open = false;
static uint8_t  s_sec = SEC_TOP;
static int      s_sel = 0;
static int      s_topSel = 0;          // the section row to land on when going back
static bool     s_armed = false;
static uint32_t s_armMs = 0, s_inMs = 0;
static int      s_about = 0;
static bool     s_qr = false;     // SOURCE QR showing
// VIEW RECORDINGS
static uint8_t  s_view = VIEW_NONE;
static int      s_viewSel = 0, s_viewChart = 0;
static uint32_t s_viewPick = 0;   // picked runs, bit = list index
static bool     s_viewArmed = false;
static bool     s_storage = false; // STORAGE page showing
// LEARN GEARS
static bool     s_learn = false;
static int      s_lStep = 0;
static int      s_lN = 0;                 // samples in the steady window (0 = none)
static uint32_t s_lT0 = 0;
static float    s_lMin = 0.0f, s_lMax = 0.0f, s_lSum = 0.0f, s_lRpm = 0.0f, s_lKmhMin = 0.0f, s_lKmhMax = 0.0f;
static float    s_lLive = 0.0f;
static bool     s_lWrong = false;
static float    s_lGot[kLearnSteps] = {0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f};
// power
static bool     s_peek = false;
static uint32_t s_peekMs = 0;
static bool     s_crit = false;        // a P9 is active (acked or not): lights a dark gauge
static bool     s_aoInit = false;
static int32_t  s_aoWas = 1;
// parked
static bool     s_imuRest = false;
static bool     s_parked = false;
static bool     s_wasStill = false;
static uint32_t s_stillMs = 0;
static char     s_toastBuf[32];

// ── rows ─────────────────────────────────────────────────────────────────────
int rowCount(uint8_t sec) {
    switch (sec) {
        case SEC_TOP:   return 8;
        case SEC_ALT:   return 3;
        case SEC_REC:   return 2;
        case SEC_DISP:  return 3;
        case SEC_CAR:   return 5;
        case SEC_SYS:   return 5;
        default:        return 0;
    }
}
uint8_t rowAt(uint8_t sec, int i) {
    switch (sec) {
        case SEC_TOP:   return (uint8_t)(ROW_RUNS + i);
        case SEC_ALT:   return (uint8_t)(ROW_HOME + i);
        case SEC_REC:   return (uint8_t)(ROW_STORAGE + i);
        case SEC_DISP:  return (uint8_t)(ROW_BRIGHT + i);
        case SEC_CAR:   return (uint8_t)(ROW_LEVEL + i);
        case SEC_SYS: {                                  // ABOUT · SOURCE QR · STORAGE · AUTO START · RESET
            static const uint8_t sys[5] = { ROW_ABOUT, ROW_QR, ROW_STORAGE, ROW_AUTOON, ROW_RESET };
            return i >= 0 && i < 5 ? sys[i] : ROW_ABOUT; }
        default: return ROW_ALT;
    }
}
static uint8_t sectionOf(uint8_t r) {
    switch (r) {
        case ROW_ALT: return SEC_ALT;   case ROW_REC: return SEC_REC;   case ROW_DISP: return SEC_DISP;
        case ROW_CAR: return SEC_CAR;   case ROW_SYS: return SEC_SYS;   default: return SEC_TOP;
    }
}
uint8_t rowKind(uint8_t r) {
    switch (r) {
        case ROW_ALT: case ROW_REC: case ROW_DISP: case ROW_CAR: case ROW_SYS: return RK_SECTION;
        case ROW_TRIM: case ROW_BRIGHT: case ROW_LEDB: case ROW_GCUT: return RK_STEP;
        case ROW_HINTS: case ROW_AUTOON: return RK_CHOICE;
        case ROW_STORAGE: case ROW_LAP: case ROW_ABOUT: case ROW_QR: return RK_INFO;
        default: return RK_ACTION;          // RECORDINGS, REMAP, EXIT, I'M HOME, RESET TO STANDARD, RE-LEARN LEVEL, RESET TRIP, RESET SETTINGS
    }
}
bool rowParkedOnly(uint8_t r) { (void)r; return false; }   // everything is available at any time (driver's call)
bool rowConfirm(uint8_t r) { return r == ROW_STD || r == ROW_RESET || r == ROW_CLRDTC; }    // AUTO START GAUGE: only switching it OFF
bool rowLocked(uint8_t r) { return rowParkedOnly(r) && !s_parked; }
const char* rowTitle(uint8_t r) {
    switch (r) {
        case ROW_RUNS: return "VIEW RECORDINGS"; case ROW_EXIT: return "EXIT SETTINGS";
        case ROW_ALT: return "ALTITUDE";        case ROW_REC: return "RECORDING";   case ROW_DISP: return "DISPLAY";
        case ROW_CAR: return "CAR";             case ROW_SYS: return "SYSTEM";      case ROW_REMAP: return "REMAP";
        case ROW_HOME: return "I'M HOME";       case ROW_TRIM: return "TRIM";       case ROW_STD: return "RESET TO STANDARD";
        case ROW_STORAGE: return "STORAGE";     case ROW_LAP: return "LAP MARK";
        case ROW_BRIGHT: return "BRIGHTNESS";   case ROW_LEDB: return "LED BRIGHTNESS"; case ROW_HINTS: return "BUTTON HINTS";
        case ROW_LEVEL: return "RE-LEARN LEVEL"; case ROW_GCUT: return "G CUTOFF"; case ROW_TRIP: return "RESET TRIP";
        case ROW_GEARS: return "LEARN GEARS";
        case ROW_CLRDTC: return "CLEAR FAULT CODES";
        case ROW_ABOUT: return "ABOUT";         case ROW_QR: return "SOURCE QR";         case ROW_AUTOON: return "AUTO START GAUGE"; case ROW_RESET: return "RESET SETTINGS";
        default: return "";
    }
}
const char* rowHint(uint8_t r) {
    switch (r) {
        case ROW_RUNS:    return "B OPENS THE RUN LIST " DOT " CHARTS PER RUN";
        case ROW_EXIT:    return "BACK TO THE GAUGE";
        case ROW_ALT:     return "HOME REFERENCE " DOT " TRIM " DOT " STANDARD";
        case ROW_REC:     return "B HOLD ON ANY PAGE STARTS / STOPS A RUN";
        case ROW_DISP:    return "SCREEN, LEDS, BUTTON HINTS";
        case ROW_CAR:     return "LEVEL " DOT " G CUTOFF " DOT " GEARS " DOT " TRIP " DOT " CODES";
        case ROW_SYS:     return "ABOUT " DOT " QR " DOT " STORAGE " DOT " AUTO START " DOT " RESET";
        case ROW_REMAP:   return "LIVE ECU MAPS " DOT " COMING WITH THE L SWAP";
        case ROW_HOME:    return "SETS ALTITUDE TO HOME HERE " DOT " PARK AT HOME";
        case ROW_TRIM:    return "NUDGE THE ALTITUDE BY 10 M";
        case ROW_STD:     return "BACK TO 1013.25 HPA " DOT " TAP, THEN HOLD B";
        case ROW_STORAGE: return "EXPORT OVER USB " DOT " TOOLS/BRIO_EXPORT.PY";
        case ROW_LAP:     return "WHILE RECORDING, B TAP MARKS A LAP";
        case ROW_BRIGHT:  return "B BRIGHTER " DOT " HOLD B DIMMER";
        case ROW_LEDB:    return "SHIFT-LIGHT BAR LEVEL";
        case ROW_HINTS:   return "THE BUTTON CHIP, TOP RIGHT";
        case ROW_LEVEL:   return "FLAT GROUND, STILL " DOT " LEVELS IN 2 S";
        case ROW_GCUT:    return "G BELOW THIS READS 0.00 " DOT " B UP " DOT " HOLD B DOWN";
        case ROW_GEARS:   return "DRIVE R, THEN 1-5 " DOT " EACH ONE LEARNS ITSELF";
        case ROW_TRIP:    return "RESETS THE TRIP ECONOMY";
        case ROW_CLRDTC:  return "ERASES ECU CODES + CEL " DOT " TAP, THEN HOLD B";
        case ROW_ABOUT:   return "B FOR MORE";
        case ROW_QR:      return "B SHOWS A QR TO THE GITHUB REPO";
        case ROW_AUTOON:  return "OFF = DARK UNTIL A BUTTON " DOT " LOGGING RUNS ON";
        case ROW_RESET:   return "KEEPS IMU CAL, GEARS + RUNS " DOT " TAP, THEN HOLD B";
        default:          return "";
    }
}
const char* sectionTitle(uint8_t sec) {
    switch (sec) {
        case SEC_ALT:   return "SETTINGS " DOT " ALTITUDE";
        case SEC_REC:   return "SETTINGS " DOT " RECORDING";
        case SEC_DISP:  return "SETTINGS " DOT " DISPLAY";
        case SEC_CAR:   return "SETTINGS " DOT " CAR";
        case SEC_SYS:   return "SETTINGS " DOT " SYSTEM";
        default:        return "SETTINGS";
    }
}

bool    settingsOpen() { return s_open; }
uint8_t section() { return s_sec; }
int     selected() { return s_sel; }
uint8_t selectedRow() { return rowAt(s_sec, s_sel); }
bool    armed() { return s_armed; }
uint32_t armedMs() { return s_armMs; }
int     aboutPage() { return s_about; }
bool    qrOpen() { return s_qr; }
bool    parked() { return s_parked; }
uint8_t viewMode() { return s_view; }
int     viewSel() { return s_viewSel; }
uint16_t viewRun() { return s_viewSel < ui::runListCount() ? ui::runListRun(s_viewSel) : 0; }
int     viewChart() { return s_viewChart; }
int     viewPickedCount() { int n = 0; for (int i = 0; i < 32; i++) if (s_viewPick & (1u << i)) n++; return n; }
int     viewItems() { int n = ui::runListCount(); return n ? n + (viewPickedCount() ? 1 : 0) + 1 : 0; }
uint8_t viewItemKind(int i) {
    int n = ui::runListCount();
    if (i < n) return VI_RUN;
    return (i == n && viewPickedCount()) ? VI_DEL_PICKED : VI_DEL_ALL;
}
bool    viewPicked(int i) { return i >= 0 && i < 32 && (s_viewPick & (1u << i)); }
bool    viewArmed() { return s_viewArmed; }
bool    storageOpen() { return s_storage; }
void    viewAfterDelete() { s_viewPick = 0; s_viewSel = 0; s_viewArmed = false; s_view = VIEW_LIST; }
bool    learnOpen() { return s_learn; }
int     learnStep() { return s_lStep; }
float   learnLive() { return s_lLive; }
bool    learnWrong() { return s_lWrong; }
float   learnGot(int g) { return g >= 0 && g < kLearnSteps ? s_lGot[g] : 0.0f; }
float   learnProgress() {
    if (!s_learn || s_lStep >= kLearnSteps || s_lN == 0 || s_lWrong) return 0.0f;
    float p = (s_now - s_lT0) / (float)(s_lStep == 0 ? kLearnRevMs : kLearnMs);
    return p < 0.0f ? 0.0f : (p > 1.0f ? 1.0f : p);
}
void    setImuRest(bool rest) { s_imuRest = rest; }

// ── power ────────────────────────────────────────────────────────────────────
bool lit() {
    if (settings::value(S_AUTOON) || s_open || s_crit) return true;
    return s_peek && (s_now - s_peekMs) < (uint32_t)kPeekMs;
}
uint32_t peekLeftMs() {
    if (settings::value(S_AUTOON) || s_open || s_crit || !s_peek) return 0x7FFFFFFF;
    uint32_t el = s_now - s_peekMs;
    return el >= (uint32_t)kPeekMs ? 0 : (uint32_t)kPeekMs - el;
}

static void openSettings(uint32_t now) {
    s_open = true;
    s_sec = SEC_TOP;                // everything, always (no reduced list while moving)
    s_view = VIEW_NONE;
    s_sel = 0; s_topSel = 0;
    s_armed = false;
    s_about = 0;
    s_inMs = now;
}
static void closeSettings(uint32_t now) {
    s_storage = false; s_viewArmed = false;
    s_qr = false;
    if (!s_open) return;
    s_open = false;
    s_armed = false;
    s_view = VIEW_NONE;
    s_learn = false;
    s_peekMs = now;                 // a peek's 30 s restart when SETTINGS closes
    settings::flushSoon();
}

// ── LEARN GEARS ──────────────────────────────────────────────────────────────
// R first, then 1-5. Each step waits for the rpm / speed ratio to hold still (clutch out),
// checks it makes sense, stores it and moves on. wrong data << no data: a ratio that can't
// be this gear is never stored, the page says why instead.
static void learnGo(int step) {
    s_lStep = step < 0 ? 0 : (step > kLearnSteps ? kLearnSteps : step);
    s_lN = 0; s_lWrong = false;
}
static const char* gearWord(int g) {
    switch (g) { case 0: return "R"; case 1: return "1ST"; case 2: return "2ND"; case 3: return "3RD";
                 case 4: return "4TH"; case 5: return "5TH"; default: return ""; }
}
static bool learnPlausible(int step, float k) {
    if (k < 10.0f || k > 350.0f) return false;
    int8_t dir = insights::direction();
    if (step == 0 && dir > 0) return false;                  // R: not while rolling forwards
    if (step > 0 && dir < 0) return false;                   // 1-5: not while reversing
    if (step >= 2) {                                          // each gear is taller than the one before
        float prev = s_lGot[step - 1] > 0.0f ? s_lGot[step - 1] : 0.0f;
        if (prev > 0.0f && k > prev * 0.92f) return false;   // still in the lower gear
    }
    for (int g = 1; g < kLearnSteps; g++) {                  // not a forward gear already learned now
        if (g == step || s_lGot[g] <= 0.0f) continue;
        if (fabsf(k - s_lGot[g]) / s_lGot[g] < 0.06f) return false;
    }
    return true;
}
static void learnTick(const TelemetryData& d, const InsightState& ins, uint32_t now) {
    if (s_lStep >= kLearnSteps) { s_lLive = 0.0f; return; }
    bool rev = s_lStep == 0;
    float minKmh = rev ? 2.0f : 6.0f, minRpm = rev ? 650.0f : 900.0f;
    if (!ins.live || d.speedKmh < minKmh || d.rpm < minRpm) { s_lLive = 0.0f; s_lN = 0; s_lWrong = false; return; }
    float r = d.rpm / d.speedKmh;
    s_lLive = r;
    if (s_lN > 0) {
        float mn = r < s_lMin ? r : s_lMin, mx = r > s_lMax ? r : s_lMax;
        if (mx - mn > kLearnSpread * (s_lSum / s_lN)) s_lN = 0;   // not steady: start again
    }
    if (s_lN == 0) {
        s_lT0 = now; s_lMin = r; s_lMax = r; s_lSum = 0.0f; s_lRpm = 0.0f;
        s_lKmhMin = d.speedKmh; s_lKmhMax = d.speedKmh;
    }
    s_lN++; s_lSum += r; s_lRpm += d.rpm;
    if (r < s_lMin) s_lMin = r;
    if (r > s_lMax) s_lMax = r;
    if (d.speedKmh < s_lKmhMin) s_lKmhMin = d.speedKmh;
    if (d.speedKmh > s_lKmhMax) s_lKmhMax = d.speedKmh;
    float mean = s_lSum / s_lN;
    s_lWrong = !learnPlausible(s_lStep, mean);
    if (s_lWrong) { s_lT0 = now; return; }                    // doesn't count until it fits
    // clutch out: the engine is clearly pulling (≥ 1500 rpm) or the speed moved with the ratio held
    bool engaged = rev || s_lRpm / s_lN >= 1500.0f || s_lKmhMax - s_lKmhMin >= 3.0f;
    uint32_t need = rev ? (uint32_t)kLearnRevMs : (uint32_t)kLearnMs;
    if (now - s_lT0 < need || !engaged || s_lN < 8) return;
    settings::setValue(S_GEARR + s_lStep, (int32_t)lroundf(mean * 10.0f), now);
    settings::flushSoon();                                    // saved even if the key goes off next
    s_lGot[s_lStep] = mean;
    snprintf(s_toastBuf, sizeof(s_toastBuf), "%s LEARNED " DOT " %.1f", gearWord(s_lStep), mean);
    ui::toast(s_toastBuf, now);
    learnGo(s_lStep + 1);
    if (s_lStep >= kLearnSteps) ui::toast("ALL GEARS LEARNED", now);
}

// ── how cooked are you? ──────────────────────────────────────────────────────
// Peak G over 2 means a crash, a kerb, or a dropped gauge. Either way, the gauge asks.
// B tap = next number (1-10), B hold = save it (green tick), A = pretend nothing happened.
static bool     s_cookedOpen = false, s_cookedReArmed = true;
static int      s_cookedRating = 5;
static uint32_t s_cookedSavedMs = 0;
static bool     s_cookedSaved = false;
static void askHowCookedAreYou1to10() { s_cookedOpen = true; s_cookedRating = 5; s_cookedReArmed = false; }
static void saveHowCookedRating(uint32_t now) {
    settings::setValue(S_COOKED, s_cookedRating, now);
    s_cookedOpen = false; s_cookedSaved = true; s_cookedSavedMs = now;
}
bool cookedDialogOpen() { return s_cookedOpen; }
int  cookedRating() { return s_cookedRating; }
bool cookedRatingJustSaved() { return s_cookedSaved && s_now - s_cookedSavedMs < (uint32_t)kCookedSavedMs; }
uint32_t cookedSavedMs() { return s_cookedSavedMs; }

void tick(const TelemetryData& d, const InsightState& ins, uint32_t now) {
    s_now = now;
    // parked: ECU speed ≤ 5 km/h for 2 s, or (no ECU) the IMU at rest for 2 s. Moving is instant.
    bool still = ins.live ? d.speedKmh <= kParkKmh : s_imuRest;
    if (still && !s_wasStill) s_stillMs = now;
    s_wasStill = still;
    s_parked = still && (now - s_stillMs) >= (uint32_t)kParkHoldMs;
    // AUTO START GAUGE switched off (SETTINGS or console): the 30 s countdown starts
    int32_t ao = settings::value(S_AUTOON);
    if (s_aoInit && s_aoWas && !ao) { s_peek = true; s_peekMs = now; }
    s_aoWas = ao; s_aoInit = true;
    // a P9 lights a dark gauge while it lasts; when it clears, the normal countdown runs
    if (s_crit && !ins.critActive) { s_peek = true; s_peekMs = now; }
    s_crit = ins.critActive;
    if (s_open) {
        s_peekMs = now;                                       // SETTINGS pauses the peek
        if (ins.topMsg < MSG_COUNT && ins.topPrio >= 9) { closeSettings(now); ui::toast("ALERT", now); }   // alerts win
        if (s_armed && now - s_armMs > (uint32_t)kArmMs) s_armed = false;
        if (s_viewArmed && now - s_armMs > (uint32_t)kArmMs) s_viewArmed = false;
        if (s_learn) learnTick(d, ins, now);
    }
    if (s_peek && (now - s_peekMs) >= (uint32_t)kPeekMs) s_peek = false;

    float peakG = sqrtf(d.latG * d.latG + d.longG * d.longG);
    if (peakG > kCookedG && s_cookedReArmed && !s_open) askHowCookedAreYou1to10();
    if (peakG < 1.0f) s_cookedReArmed = true;                // asks again only after you've calmed down
}

// ── the resolver ─────────────────────────────────────────────────────────────
// VIEW RECORDINGS: list — A next run, B open, A hold back · run — A previous / B next chart, A hold back
static uint8_t resolveViewer(uint8_t ev) {
    // list: A next · B open a run / arm a delete row · B hold pick a run / confirm an armed delete
    if (s_view == VIEW_LIST) {
        bool run = viewItemKind(s_viewSel) == VI_RUN;
        switch (ev) {
            case EV_A_SHORT: return viewItems() > 1 ? ACT_V_NEXT : ACT_NONE;
            case EV_B_SHORT:
                if (!viewItems()) return ACT_NONE;
                if (s_viewArmed) return ACT_V_DISARM;
                return run ? ACT_V_OPEN : ACT_V_ARM;
            case EV_B_LONG:
                if (!viewItems()) return ACT_NONE;
                if (run) return ACT_V_SELECT;
                return s_viewArmed ? ACT_V_DELETE : ACT_V_ARM;
            case EV_A_LONG:  return ACT_V_BACK;
            case EV_BOTH:    return ACT_S_CLOSE;
            default:         return ACT_NONE;
        }
    }
    // one run: A previous / B next chart · B hold arms DELETE THIS RUN, a second B hold confirms
    switch (ev) {
        case EV_A_SHORT: return s_viewArmed ? ACT_V_DISARM : ACT_V_PREV;
        case EV_B_SHORT: return s_viewArmed ? ACT_V_DISARM : ACT_V_CHART;
        case EV_B_LONG:  return s_viewArmed ? ACT_V_DELETE : ACT_V_ARM;
        case EV_A_LONG:  return ACT_V_BACK;
        case EV_BOTH:    return ACT_S_CLOSE;
        default:         return ACT_NONE;
    }
}
// LEARN GEARS: A skip this gear · A hold back · B redo the previous gear · B hold forget this one
static uint8_t resolveLearn(uint8_t ev) {
    bool done = s_lStep >= kLearnSteps;
    switch (ev) {
        case EV_A_SHORT: return done ? ACT_L_BACK : ACT_L_SKIP;
        case EV_A_LONG:  return ACT_L_BACK;
        case EV_B_SHORT: return s_lStep > 0 ? ACT_L_REDO : ACT_NONE;
        case EV_B_LONG:  return done ? ACT_NONE : ACT_L_FORGET;
        case EV_BOTH:    return ACT_S_CLOSE;
        default:         return ACT_NONE;
    }
}
static uint8_t resolveSettings(uint8_t ev) {
    if (s_qr) return ACT_QR_CLOSE;                       // any button closes the QR
    if (s_storage) return ACT_STORE_CLOSE;               // and the STORAGE page
    if (s_learn) return resolveLearn(ev);
    if (s_view != VIEW_NONE) return resolveViewer(ev);
    uint8_t r = rowAt(s_sec, s_sel);
    uint8_t k = rowKind(r);
    switch (ev) {
        case EV_A_SHORT: return ACT_S_NEXT;
        case EV_A_LONG:  return ACT_S_BACK;
        case EV_BOTH:    return ACT_S_CLOSE;
        case EV_B_SHORT:
            if (s_armed) return ACT_S_DISARM;
            if (rowLocked(r)) return ACT_S_LOCKED;
            if (k == RK_SECTION) return ACT_S_ENTER;
            if (k == RK_ACTION) return rowConfirm(r) ? ACT_S_ARM : ACT_S_RUN;
            if (k == RK_STEP) return ACT_S_UP;
            if (k == RK_CHOICE) return (r == ROW_AUTOON && settings::value(S_AUTOON)) ? ACT_S_ARM : ACT_S_UP;
            return r == ROW_ABOUT ? ACT_S_INFO : (r == ROW_QR ? ACT_S_QR : (r == ROW_STORAGE ? ACT_S_STORAGE : ACT_NONE));
        case EV_B_LONG:
            if (s_armed) return ACT_S_CONFIRM;
            if (rowLocked(r)) return ACT_S_LOCKED;
            if (k == RK_STEP || (k == RK_CHOICE && r != ROW_AUTOON)) return ACT_S_DOWN;
            return ACT_NONE;
        default: return ACT_NONE;
    }
}

uint8_t resolve(uint8_t ev) {
    if (ev == EV_NONE) return ACT_NONE;
    if (ui::inSplash(s_now)) return ACT_SKIP_SPLASH;
    if (!lit()) return ACT_WAKE;
    if (s_cookedOpen) return ev == EV_B_SHORT ? ACT_COOKED_NEXT : (ev == EV_B_LONG ? ACT_COOKED_SAVE : ACT_COOKED_NOPE);
    if (s_open) return resolveSettings(ev);
    const InsightState& is = insights::state();
    bool note = is.topMsg < MSG_COUNT;                       // an un-acked message
    bool p9 = note && is.topPrio >= 9;
    bool rec = ui::recording();
    switch (ev) {
        case EV_A_SHORT: return p9 ? ACT_REFUSE : ACT_NEXT_PAGE;
        case EV_A_LONG:  return ACT_HOME;
        case EV_B_SHORT:
            if (p9) return ACT_ACK;
            if (ui::preset() == PRESET_RECORD) return rec ? ACT_MARK : ACT_REC;
            if (note) return ACT_ACK;
            return rec ? ACT_MARK : ACT_NONE;
        case EV_B_LONG:  return ACT_REC;
        case EV_BOTH:    return p9 ? ACT_REFUSE : ACT_SETTINGS;
        default:         return ACT_NONE;
    }
}

const char* actLabel(uint8_t act) {
    uint8_t r = rowAt(s_sec, s_sel);
    switch (act) {
        case ACT_NEXT_PAGE: return "NEXT";
        case ACT_HOME:      return "HOME";
        case ACT_ACK:       return "ACK";
        case ACT_MARK:      return "MARK";
        case ACT_REC:       return ui::recording() ? "STOP" : "REC";
        case ACT_SETTINGS:  return "SET";
        case ACT_S_NEXT:    return "NEXT";
        case ACT_S_BACK:    return s_sec == SEC_TOP ? "EXIT" : "BACK";
        case ACT_S_CLOSE:   return "EXIT";
        case ACT_S_ENTER:   return "OPEN";
        case ACT_S_RUN:     return (r == ROW_REMAP || r == ROW_RUNS || r == ROW_GEARS) ? "OPEN" : (r == ROW_EXIT ? "EXIT" : "SET");
        case ACT_V_NEXT:    return "NEXT";
        case ACT_V_OPEN:    return "OPEN";
        case ACT_V_BACK:    return "BACK";
        case ACT_V_CHART:   return "NEXT";
        case ACT_V_PREV:    return "PREV";
        case ACT_V_SELECT:  return "PICK";
        case ACT_V_ARM:     return "DEL";
        case ACT_V_DISARM:  return "UNDO";
        case ACT_V_DELETE:  return "HOLD";
        case ACT_S_STORAGE: return "SHOW";
        case ACT_STORE_CLOSE: return "BACK";
        case ACT_L_SKIP:    return "SKIP";
        case ACT_L_REDO:    return "REDO";
        case ACT_L_FORGET:  return "CLR";
        case ACT_L_BACK:    return "BACK";
        case ACT_S_UP:      return r == ROW_TRIM ? "+10" : (r == ROW_GCUT ? "+.01" : (rowKind(r) == RK_CHOICE ? "SET" : "+"));
        case ACT_S_DOWN:    return r == ROW_TRIM ? "-10" : (r == ROW_GCUT ? "-.01" : (rowKind(r) == RK_CHOICE ? "SET" : "-"));
        case ACT_S_ARM:     return "SET";
        case ACT_S_CONFIRM: return "HOLD";
        case ACT_S_DISARM:  return "UNDO";
        case ACT_S_INFO:    return "MORE";
        case ACT_S_QR:      return "SHOW";
        case ACT_QR_CLOSE:  return "BACK";
        case ACT_S_LOCKED:  return "PARK";
        case ACT_COOKED_NEXT: return "NEXT";
        case ACT_COOKED_SAVE: return "SAVE";
        case ACT_COOKED_NOPE: return "NOPE";
        default:            return "";                       // NONE, REFUSE, SKIP_SPLASH, WAKE
    }
}

// ── altimeter actions ────────────────────────────────────────────────────────
// wrong data << no data: refuse rather than store a guess
static bool storeSeaLevel(float p, float p0, uint8_t src, uint32_t now) {
    if (!isfinite(p) || p < 30.0f || p > 110.0f || !isfinite(p0) ||
        p0 * 1000.0f < kSlpMinPa || p0 * 1000.0f > kSlpMaxPa) {
        ui::toast("BARO OUT OF RANGE", now);
        return false;
    }
    settings::setValue(S_SLP, (int32_t)lroundf(p0 * 1000.0f), now);
    settings::setValue(S_SLPSRC, src, now);
    return true;
}
static void altHome(uint32_t now) {
    if (!ui::baroValid()) { ui::toast("NO BAROMETER", now); return; }
    float p = ui::baroMeanKpa();
    float h = settings::homeElevationM();
    if (storeSeaLevel(p, settings::seaLevelFor(p, h), SLP_HOME, now)) {
        snprintf(s_toastBuf, sizeof(s_toastBuf), "ALTITUDE SET TO %d M", (int)lroundf(h));
        ui::toast(s_toastBuf, now);
    }
}
static void altTrim(int dm, uint32_t now) {
    if (!ui::baroValid()) { ui::toast("NO BAROMETER", now); return; }
    float p = ui::baroMeanKpa();
    float h = settings::altitudeFor(p, settings::seaLevelKpa()) + dm;
    if (storeSeaLevel(p, settings::seaLevelFor(p, h), SLP_TRIM, now)) {
        snprintf(s_toastBuf, sizeof(s_toastBuf), "ALTITUDE %d M", (int)lroundf(h));
        ui::toast(s_toastBuf, now);
    }
}

static uint8_t runRow(uint8_t r, uint32_t now) {
    switch (r) {
        case ROW_REMAP:  closeSettings(now); ui::showPage(PRESET_RETUNE, now); return FX_NONE;
        case ROW_EXIT:   closeSettings(now); return FX_NONE;
        case ROW_RUNS:   s_view = VIEW_LIST; s_viewSel = 0; s_viewChart = 0; s_viewPick = 0; s_viewArmed = false; return FX_RUNS_LIST;
        case ROW_HOME:   altHome(now); return FX_NONE;
        case ROW_STD:
            settings::setValue(S_SLP, 0, now); settings::setValue(S_SLPSRC, SLP_STD, now);
            ui::toast("ALTITUDE " DOT " 1013 HPA STANDARD", now);
            return FX_NONE;
        case ROW_LEVEL:  return FX_LEVEL_IMU;
        case ROW_GEARS:
            s_learn = true;
            for (int g = 0; g < kLearnSteps; g++) s_lGot[g] = 0.0f;
            learnGo(0);
            return FX_NONE;
        case ROW_TRIP:   insights::resetTrip(); ui::toast("TRIP RESET", now); return FX_NONE;
        case ROW_CLRDTC: ui::toast("CLEARING FAULT CODES", now); return FX_CLEAR_DTC;
        case ROW_AUTOON:                                     // confirmed: switch it OFF
            settings::setValue(S_AUTOON, 0, now);
            ui::toast("DARK 30 S AFTER SETTINGS", now);
            return FX_NONE;
        case ROW_RESET:
            settings::resetAll();
            s_aoWas = 1;                                     // defaults: AUTO START GAUGE on
            ui::toast("SETTINGS RESET", now);
            return FX_STORE_CLEAR;
        default: return FX_NONE;
    }
}
static void stepRow(uint8_t r, int dir, uint32_t now) {
    switch (r) {
        case ROW_TRIM:   altTrim(dir * kAltTrimM, now); break;
        case ROW_BRIGHT: settings::step(S_BRIGHT, dir, now); break;
        case ROW_LEDB:   settings::step(S_LEDB, dir, now); break;
        case ROW_GCUT:   settings::step(S_GCUT, dir, now); break;
        case ROW_HINTS:  settings::step(S_HINTS, dir, now); break;
        case ROW_AUTOON: settings::setValue(S_AUTOON, 1, now); ui::toast("AUTO START " DOT " ON", now); break;
        default: break;
    }
}

uint8_t handle(uint8_t ev, uint32_t now) {
    s_now = now;
    if (ev == EV_NONE) return FX_NONE;
    uint8_t act = resolve(ev);
    uint8_t r = rowAt(s_sec, s_sel);
    if (act != ACT_SKIP_SPLASH) ui::legendPoke(now);
    if (s_peek) s_peekMs = now;                              // every press restarts a peek
    s_inMs = now;
    switch (act) {
        case ACT_SKIP_SPLASH: ui::skipSplash(now); break;
        case ACT_WAKE:        s_peek = true; s_peekMs = now; break;   // consumed: does nothing else
        case ACT_NEXT_PAGE:   ui::nextPreset(now); break;
        case ACT_HOME:        ui::home(now); break;
        case ACT_ACK:         insights::ackTop(); break;
        case ACT_MARK:        return FX_REC_MARK;
        case ACT_REC:         return FX_REC_TOGGLE;
        case ACT_SETTINGS:    openSettings(now); break;
        case ACT_REFUSE:      ui::toast("ALERT " DOT " B TO ACKNOWLEDGE", now); break;
        case ACT_S_NEXT:      s_armed = false; s_about = 0; s_sel = (s_sel + 1) % rowCount(s_sec); break;
        case ACT_S_BACK:
            s_armed = false; s_about = 0;
            if (s_sec == SEC_TOP) closeSettings(now);
            else { s_sec = SEC_TOP; s_sel = s_topSel; }
            break;
        case ACT_S_CLOSE:     closeSettings(now); break;
        case ACT_S_ENTER:     s_topSel = s_sel; s_sec = sectionOf(r); s_sel = 0; s_about = 0; break;
        case ACT_S_RUN:       return runRow(r, now);
        case ACT_S_UP:        stepRow(r, 1, now); break;
        case ACT_S_DOWN:      stepRow(r, -1, now); break;
        case ACT_S_ARM:       s_armed = true; s_armMs = now; break;
        case ACT_S_DISARM:    s_armed = false; break;
        case ACT_S_CONFIRM:   s_armed = false; return runRow(r, now);
        case ACT_S_INFO:      s_about = (s_about + 1) % 3; break;
        case ACT_S_QR:        s_qr = true; break;
        case ACT_QR_CLOSE:    s_qr = false; break;
        case ACT_S_LOCKED:    ui::toast("PARK TO CHANGE", now); break;
        case ACT_V_NEXT:      s_viewArmed = false; s_viewSel = (s_viewSel + 1) % (viewItems() > 0 ? viewItems() : 1); break;
        case ACT_V_OPEN:      s_view = VIEW_RUN; s_viewChart = 0; s_viewArmed = false; return FX_RUN_OPEN;
        case ACT_V_SELECT:    if (s_viewSel < 32) s_viewPick ^= 1u << s_viewSel; break;
        case ACT_V_ARM:       s_viewArmed = true; s_armMs = now; break;
        case ACT_V_DISARM:    s_viewArmed = false; break;
        case ACT_V_DELETE: {
            s_viewArmed = false;
            uint8_t fx = s_view == VIEW_RUN ? FX_RUN_DELETE
                       : (viewItemKind(s_viewSel) == VI_DEL_PICKED ? FX_RUNS_DELETE : FX_RUNS_DELETE_ALL);
            s_view = VIEW_LIST;                          // main deletes, then reloads the list
            return fx; }
        case ACT_S_STORAGE:   s_storage = true; return FX_STORAGE;
        case ACT_STORE_CLOSE: s_storage = false; break;
        case ACT_V_CHART:     s_viewChart = (s_viewChart + 1) % kViewCharts; break;
        case ACT_V_PREV:      s_viewChart = (s_viewChart + kViewCharts - 1) % kViewCharts; break;
        case ACT_V_BACK:      s_viewArmed = false; s_view = s_view == VIEW_RUN ? VIEW_LIST : VIEW_NONE; break;
        case ACT_L_SKIP:      learnGo(s_lStep + 1); break;
        case ACT_L_REDO:      s_lGot[s_lStep > 0 ? s_lStep - 1 : 0] = 0.0f; learnGo(s_lStep - 1); break;
        case ACT_L_FORGET:
            settings::setValue(S_GEARR + s_lStep, 0, now);
            s_lGot[s_lStep] = 0.0f;
            snprintf(s_toastBuf, sizeof(s_toastBuf), "%s %s", gearWord(s_lStep), s_lStep ? "BACK TO DEFAULT" : "FORGOTTEN");
            ui::toast(s_toastBuf, now);
            break;
        case ACT_L_BACK:      s_learn = false; break;
        case ACT_COOKED_NEXT: s_cookedRating = s_cookedRating % 10 + 1; break;
        case ACT_COOKED_SAVE: saveHowCookedRating(now); break;
        case ACT_COOKED_NOPE: s_cookedOpen = false; break;
        default: break;
    }
    return FX_NONE;
}

}  // namespace shell
