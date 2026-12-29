// ─────────────────────────────────────────────────────────────────────────────
//  Brio Gauge — main entry point.
//
//  Data flow:   producers ──► Telemetry (raw) ──► Insights (derived) ──► RevLed + Ui
//               (Obd task + Sensors, or the bench Demo)          └──► Recorder (LittleFS)
//
//  Tasks:  btn  (prio 4, GPIO interrupt → debounce/long/chord → event queue)
//          leds (prio 3, a steady LED_FRAME_MS = 60 Hz, whatever the screen is doing)
//          obd  (prio 2, CAN request/response), recorder writer (prio 1, flash),
//          loop (prio 1): sensors · insights · events · UI · USB console.
//  UI timing: every UI_FRAME_MS (33 ms). A button event cuts the frame in flight
//  short (ui::interrupt) and the next pass redraws at once.
//
//  Buttons (docs/UX_SPEC.md → Buttons; the map itself lives in lib/Shell, which the
//  sim transpiles): A (big) moves, B (small) does. A tap next page · A hold home ·
//  B tap ack / MARK (RECORD: REC / MARK) · B hold REC start/stop anywhere · A+B
//  SETTINGS (QUICK while moving). This file only performs the hardware effects
//  shell::handle() returns (recorder, IMU level, NVS clear).
//  Gauge power: AUTO START GAUGE off = dark (ui + revled); everything here keeps running.
// ─────────────────────────────────────────────────────────────────────────────
#include <esp_ota_ops.h>
#include <esp_partition.h>
#include <nvs.h>
#include "BootLog.h"
#include <Arduino.h>
#include "config.h"
#include "vehicle_profile.h"
#include "Telemetry.h"
#include "Insights.h"

#ifdef APP_SNIFFER
#include "CanBus.h"
#else
#include "Settings.h"
#include "SettStore.h"
#include "Shell.h"
#include "RevLed.h"
#include "Ui.h"
#include "Inputs.h"
#include "Buttons.h"
#include "Recorder.h"
#include "Console.h"
#if FEATURE_DEMO
#include "Demo.h"
#else
#include "Sensors.h"
#include "Obd.h"
#endif
#endif

static void printBanner() {
    Serial.println();
    Serial.printf("%s v%s  ESP32-C3 SuperMini gauge\n", FW_NAME, FW_VERSION);
    Serial.printf("  TFT   MOSI=%d SCK=%d CS=%d DC=%d BL=%d (landscape)\n",
                  PIN_TFT_MOSI, PIN_TFT_SCK, PIN_TFT_CS, PIN_TFT_DC, PIN_TFT_BACKLIGHT);
    Serial.printf("  I2C   SDA=%d SCL=%d   CAN TX=%d RX=%d\n", PIN_I2C_SDA, PIN_I2C_SCL, PIN_CAN_TX, PIN_CAN_RX);
    Serial.printf("  LED   WS2812 DIN=%d x%d   BTN A=%d B=%d\n", PIN_WS2812_DIN, WS2812_COUNT, PIN_BTN_LEFT, PIN_BTN_RIGHT);
    Serial.printf("  Bar   %d-%d, 7 LEDs 3G/2Y/2O, all red full at shift %d (lead %d ms), red/blue late; redline %d\n",
                  vehicle::kLedBarFromRpm, vehicle::kShiftFlashRpm, vehicle::kShiftFlashRpm, vehicle::kShiftLeadMs, vehicle::kRedline);
    Serial.printf("  Mode  %s\n", FEATURE_DEMO ? "DEMO (scripted drive)" : "CAR");
}

// GPIO21 (backlight) is also UART0 TX, which idles HIGH, i.e. backlight on over a blank
// white panel. Pull it low before anything else runs, ahead of setup() and its USB wait.
// gpio_config() also moves the pad from the UART TX function to plain GPIO, which
// gpio_set_level() alone does not (the pad would stay wired to the UART).
#include <driver/gpio.h>
static_assert(TFT_MOSI == PIN_TFT_MOSI, "platformio.ini TFT_MOSI and config.h disagree (BL_MOSI_SWAPPED)");
__attribute__((constructor)) static void backlightOffEarly() {
    gpio_config_t c = {};
    c.pin_bit_mask = 1ULL << PIN_TFT_BACKLIGHT;
    c.mode = GPIO_MODE_OUTPUT;
    gpio_config(&c);
    gpio_set_level((gpio_num_t)PIN_TFT_BACKLIGHT, 0);
}


#ifndef APP_SNIFFER
static uint32_t    s_lastUiMs = 0, s_statusMs = 0;

// ── LED task: 60 Hz, real time ──
// insights::update() rewrites its state in place (e.g. clears critActive, then
// re-derives it), so the loop publishes a finished copy under a spinlock and the
// LED task only ever reads a whole one: no one-frame alert flicker.
static portMUX_TYPE s_insMux = portMUX_INITIALIZER_UNLOCKED;
static InsightState s_insPub;

static void publishInsights() {
    portENTER_CRITICAL(&s_insMux);
    s_insPub = insights::state();
    portEXIT_CRITICAL(&s_insMux);
}

static void ledTask(void*) {
    static uint8_t      frame[WS2812_COUNT][3];
    static InsightState ins;                     // static: keep it off the task stack
    TickType_t wake = xTaskGetTickCount();
    for (;;) {
        portENTER_CRITICAL(&s_insMux);
        ins = s_insPub;
        portEXIT_CRITICAL(&s_insMux);
        uint32_t now = millis();
        revled::compute(Telemetry.snapshot(), ins, now, frame);
        revled::show(frame);                     // dark: all zeros
        vTaskDelayUntil(&wake, pdMS_TO_TICKS(revled::dark() ? 200 : LED_FRAME_MS));   // dark: idle at 5 Hz
    }
}

static void toggleRecording(uint32_t now) {
    if (!recorder::fsOk()) { ui::toast("NO STORAGE · SEE SERIAL", now); return; }
    bool on = recorder::toggle(now);
    ui::toast(on ? "RECORDING" : "RUN SAVED", now);
}
// RECORD page: SAVE LAST 10 / 20 MIN of the AUTO RECORD loop (the result arrives in publishStatus)
static void saveLoop(int minutes, uint32_t now) {
    switch (recorder::saveLast(minutes, now)) {
        case recorder::SAVE_NONE:  ui::toast(minutes == 10 ? "SAVING LAST 10 MIN" : "SAVING LAST 20 MIN", now); break;
        case recorder::SAVE_OFF:   ui::toast("AUTO RECORD IS OFF · SETTINGS", now); break;
        case recorder::SAVE_BUSY:  ui::toast("STILL SAVING", now); break;
        case recorder::SAVE_EMPTY: ui::toast("NOTHING RECORDED YET", now); break;
        default:                   ui::toast("SAVE FAILED", now); break;
    }
}

// ── VIEW RECORDINGS: list the runs, and squeeze one run into the UI's chart points ──
static void loadRunList() {
    static RunInfo runs[32];
    size_t n = recorder::fsOk() ? recorder::listRuns(runs, 32) : 0;
    ui::runListClear();
    for (size_t i = n; i-- > 0;) ui::runListAdd(runs[i].run, runs[i].bytes);   // newest first
}
// RECORDING > STORAGE: what the 4 MB flash holds right now
static void loadStorage() {
    ui::StorageInfo s;
    s.flashKB = ESP.getFlashChipSize() / 1024;
    const esp_partition_t* app = esp_ota_get_running_partition();
    s.appSlotKB = app ? app->size / 1024 : 0;
    s.fwKB = (ESP.getSketchSize() + 1023) / 1024;
    const esp_partition_t* nvs = esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_NVS, NULL);
    s.nvsKB = nvs ? nvs->size / 1024 : 0;
    nvs_stats_t ns;
    if (nvs_get_stats(NULL, &ns) == ESP_OK) s.nvsUsedB = ns.used_entries * 32;
    const esp_partition_t* fs = esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_ANY, "littlefs");
    s.fsKB = fs ? fs->size / 1024 : recorder::totalKB();
    s.fsOk = recorder::fsOk();
    if (s.fsOk) {
        uint32_t tot = recorder::totalKB(), fr = recorder::freeKB();
        s.fsUsedKB = tot > fr ? tot - fr : 0;
        s.fsKB = tot ? tot : s.fsKB;
    }
    static RunInfo runs[32];
    size_t n = s.fsOk ? recorder::listRuns(runs, 32) : 0;
    uint32_t b = 0; for (size_t i = 0; i < n; i++) b += runs[i].bytes;
    s.recKB = (b + 1023) / 1024; s.runs = (uint16_t)n;
    s.loopKB = recorder::loopKB();
    if (s.fsOk) {                                         // raw filesystem use (the loop's held-back share is free space)
        uint32_t tot = recorder::totalKB(), fr = recorder::fsFreeKB();
        s.fsUsedKB = tot > fr ? tot - fr : 0;
    }
    ui::setStorage(s);
}
// chart points: each channel averaged over its bucket, from samples where it was valid; rpm and
// bhp keep the bucket's peak, yaw its biggest swing, gear the last one, lat/long the strongest
// pair (so G-G points are real moments)
enum TraceMode : uint8_t { TM_AVG = 0, TM_MAX, TM_EXT, TM_LAST };
static const uint8_t kTraceMode[ui::TC_COUNT] = { TM_AVG, TM_MAX, TM_AVG, TM_MAX, TM_EXT, TM_EXT, TM_EXT, TM_AVG,
                                                  TM_AVG, TM_AVG, TM_AVG, TM_AVG, TM_AVG, TM_AVG, TM_AVG, TM_LAST };
struct TraceAcc {
    int nOut = 0, bucket = 0, cnt = 0;
    float sum[ui::TC_COUNT] = {}; int n[ui::TC_COUNT] = {};
    float lat = 0, lon = 0, mag = -1, fuelSum = 0, kmhLive = 0; int liveCnt = 0;
    float durS = 0, distKm = 0, pkKmh = 0, pkRpm = 0, pkLat = 0, pkAcc = 0, pkBrk = 0, pkHp = 0; int marks = 0;
};
static void flushBucket(TraceAcc& a) {
    for (int c = 0; c < ui::TC_COUNT; c++) {
        if (c == ui::TC_LAT || c == ui::TC_LON || c == ui::TC_KMPL || !a.n[c]) continue;
        ui::traceSet(a.bucket, c, kTraceMode[c] == TM_AVG ? a.sum[c] / a.n[c] : a.sum[c]);
    }
    if (a.mag >= 0) { ui::traceSet(a.bucket, ui::TC_LAT, a.lat); ui::traceSet(a.bucket, ui::TC_LON, a.lon); }
    if (a.liveCnt > 0 && a.fuelSum > 0.05f * a.liveCnt) ui::traceSet(a.bucket, ui::TC_KMPL, fminf(40.0f, a.kmhLive / a.fuelSum));
    else if (a.liveCnt > 0 && a.kmhLive > 1.0f) ui::traceSet(a.bucket, ui::TC_KMPL, 40.0f);   // fuel cut: off the top
    for (int c = 0; c < ui::TC_COUNT; c++) { a.sum[c] = 0; a.n[c] = 0; }
    a.mag = -1; a.cnt = 0; a.fuelSum = 0; a.kmhLive = 0; a.liveCnt = 0;
}
static void acc(TraceAcc& a, int c, float v) {
    switch (kTraceMode[c]) {
        case TM_MAX:  if (!a.n[c] || v > a.sum[c]) a.sum[c] = v; break;
        case TM_EXT:  if (!a.n[c] || fabsf(v) > fabsf(a.sum[c])) a.sum[c] = v; break;
        case TM_LAST: a.sum[c] = v; break;
        default:      a.sum[c] += v; break;
    }
    a.n[c]++;
}
static void traceSample(const RecSample& s, uint32_t i, uint32_t n, void* ctx) {
    TraceAcc& a = *(TraceAcc*)ctx;
    float kmh = s.speed10 / 10.0f, rpm = s.rpm, lat = s.latG1000 / 1000.0f, lon = s.longG1000 / 1000.0f, hp = s.hp10 / 10.0f;
    // whole-run figures, at full 10 Hz resolution
    a.durS = s.tMs / 1000.0f;
    a.distKm += kmh * (REC_SAMPLE_MS / 1000.0f) / 3600.0f;
    if (kmh > a.pkKmh) a.pkKmh = kmh;
    if (rpm > a.pkRpm) a.pkRpm = rpm;
    if (fabsf(lat) > a.pkLat) a.pkLat = fabsf(lat);
    if (lon > a.pkAcc) a.pkAcc = lon;
    if (-lon > a.pkBrk) a.pkBrk = -lon;
    if (hp > a.pkHp) a.pkHp = hp;
    if (s.flags & REC_F_MARK) a.marks++;
    bool live = (s.flags & REC_F_LIVE) != 0, imu = (s.flags & REC_F_IMU) != 0, gradeOk = (s.flags & REC_F_GRADE) != 0;
    int N = ui::traceMax();
    int b = n > (uint32_t)N ? (int)((uint64_t)i * N / n) : (int)i;
    if (b != a.bucket && a.cnt > 0) { flushBucket(a); a.nOut = a.bucket + 1; }
    a.bucket = b; a.cnt++;
    if (live) {
        acc(a, ui::TC_KMH, kmh); acc(a, ui::TC_RPM, rpm); acc(a, ui::TC_TPS, s.throttlePct); acc(a, ui::TC_HP, hp);
        acc(a, ui::TC_ECT, s.ect40 - 40.0f); acc(a, ui::TC_IAT, s.iat40 - 40.0f); acc(a, ui::TC_MAP, s.mapKpa);
        acc(a, ui::TC_LOAD, s.loadPct); acc(a, ui::TC_FUEL, s.fuel100 / 100.0f);
        acc(a, ui::TC_TIMING, (s.timing2 - 128) / 2.0f); acc(a, ui::TC_GEAR, s.gear <= 5 ? s.gear : 0);
        a.fuelSum += s.fuel100 / 100.0f; a.kmhLive += kmh; a.liveCnt++;
    }
    if (imu) {
        acc(a, ui::TC_YAW, s.yaw10 / 10.0f);
        float m = lat * lat + lon * lon;
        if (m > a.mag) { a.mag = m; a.lat = lat; a.lon = lon; }
    }
    if (gradeOk) acc(a, ui::TC_GRADE, s.grade10 / 10.0f);
    if (i + 1 == n) { flushBucket(a); a.nOut = a.bucket + 1; }
}
static void loadRunTrace(uint16_t run) {
    static TraceAcc a;
    a = TraceAcc();
    ui::traceBegin(run);
    if (!run || !recorder::readRun(run, traceSample, &a)) { ui::traceFail(run); return; }
    ui::traceEnd(a.nOut, a.durS, a.distKm, a.pkKmh, a.pkRpm, a.pkLat, a.pkAcc, a.pkBrk, a.pkHp, a.marks);
}

// every button event goes through lib/Shell; only its hardware effects are done here
static void handleInput(InputEvent ev, uint32_t now) {
    if (ev == EV_NONE) return;
    char b[24];
    switch (shell::handle(ev, now)) {
        case FX_REC_TOGGLE: toggleRecording(now); break;
        case FX_REC_SAVE10: saveLoop(10, now); break;
        case FX_REC_SAVE20: saveLoop(20, now); break;
        case FX_REC_MARK: {
            int n = recorder::mark();
            if (n > 0) { snprintf(b, sizeof(b), "MARK %d", n); ui::toast(b, now); }
            break;
        }
        case FX_LEVEL_IMU:
#if FEATURE_DEMO
            ui::toast("DEMO · NO IMU", now);
#else
            sensors::requestLevel();
            ui::toast("HOLD STILL · LEVELLING", now);
#endif
            break;
        case FX_STORE_CLEAR: settstore::clearAll(); break;   // defaults are already live
        case FX_RUNS_LIST:   loadRunList(); break;
        case FX_STORAGE:     loadStorage(); break;
        case FX_RUN_DELETE: {
            uint16_t run = shell::viewRun();
            bool ok = run && recorder::removeRun(run);
            loadRunList(); shell::viewAfterDelete();
            ui::toast(ok ? "RUN DELETED" : "RUN BUSY · NOT DELETED", now);
            break; }
        case FX_RUNS_DELETE: {
            uint16_t pick[32]; int n = 0, done = 0;
            for (int i = 0; i < ui::runListCount() && n < 32; i++) if (shell::viewPicked(i)) pick[n++] = ui::runListRun(i);
            for (int i = 0; i < n; i++) if (recorder::removeRun(pick[i])) done++;
            loadRunList(); shell::viewAfterDelete();
            char t[32]; snprintf(t, sizeof(t), "%d RUN%s DELETED", done, done == 1 ? "" : "S");
            ui::toast(done == n ? t : "SOME RUNS BUSY", now);
            break; }
        case FX_RUNS_DELETE_ALL: {
            int r = recorder::removeAll();
            loadRunList(); shell::viewAfterDelete();
            if (r < 0) ui::toast("STOP RECORDING FIRST", now);
            else { char t[32]; snprintf(t, sizeof(t), "%d RUN%s DELETED", r, r == 1 ? "" : "S"); ui::toast(t, now); }
            break; }
        case FX_RUN_OPEN:    loadRunTrace(shell::viewRun()); break;
        case FX_CLEAR_DTC:
#if FEATURE_DEMO
            ui::toast("DEMO · NO ECU", now);
#else
            obd::requestClearDtc();
#endif
            break;
        default: break;
    }
}

// recorder + system state → the UI (cheap; a few times a second)
static void publishStatus(uint32_t now) {
    if (now - s_statusMs < 200) return;
    s_statusMs = now;
#if !FEATURE_DEMO
    switch (obd::takeClearResult()) {                    // CLEAR FAULT CODES outcome
        case obd::CLR_OK:       ui::toast("FAULT CODES CLEARED", now); break;
        case obd::CLR_REFUSED:  ui::toast("ECU REFUSED · TRY ENGINE OFF", now); break;
        case obd::CLR_NO_REPLY: ui::toast("NO REPLY FROM ECU", now); break;
        case obd::CLR_NO_ECU:   ui::toast("NO ECU CONNECTED", now); break;
        default: break;
    }
#endif
    const RunStats& st = recorder::stats();
    RunView r;
    r.active = recorder::active();
    r.fsOk = recorder::fsOk();
    r.run = st.runNumber;
    r.samples = st.sampleCount;
    r.freeKB = recorder::freeKB();
    r.durationS = st.durationS;      r.distanceKm = st.distanceKm;
    r.avgKmh = st.avgSpeedKmh;       r.peakKmh = st.peakSpeedKmh;
    r.peakLatG = st.peakLatG;        r.peakAccelG = st.peakAccelG;
    r.peakBrakeG = st.peakBrakeG;    r.peakHp = st.peakHp;
    r.best0100 = st.best0to100S;
    r.markers = st.markers;
    if (recorder::fullStopped()) { ui::toast("STORAGE FULL · RUN SAVED", now); recorder::clearError(); }
    else if (recorder::lastError()[0] && recorder::fsOk()) { ui::toast(recorder::lastError(), now); recorder::clearError(); }
    {   // SAVE LAST N MIN finished
        uint16_t run = 0; uint32_t sec = 0;
        char t[32];
        switch (recorder::takeSaveResult(&run, &sec)) {
            case recorder::SAVE_OK:    snprintf(t, sizeof(t), "SAVED %lu:%02lu AS RUN %u", (unsigned long)(sec / 60), (unsigned long)(sec % 60), (unsigned)run);
                                       ui::toast(t, now); break;
            case recorder::SAVE_EMPTY: ui::toast("NOTHING RECORDED YET", now); break;
            case recorder::SAVE_FULL:  ui::toast("STORAGE FULL · DELETE RUNS", now); break;
            case recorder::SAVE_FAIL:  ui::toast("SAVE FAILED", now); break;
            default: break;
        }
    }
    recorder::setLoop(settings::value(S_AUTOREC) != 0);
    Telemetry.setRecStorage(recorder::fillPct(), recorder::wrapping());
    r.loopOn = recorder::loopOn();
    r.loopS = recorder::loopSeconds();
    ui::setRun(r);

    SysStatus s;
    s.fsOk = r.fsOk;
    s.runs = recorder::runCount();
    s.freeKB = r.freeKB;
#if !FEATURE_DEMO
    s.canBitrate = obd::state() == obd::OBD_LIVE ? obd::bitrate() : 0;
    s.canReqId = (uint16_t)obd::requestId();
    s.imuId = sensors::imuId();
    s.baroId = sensors::baroId();
    s.fwdLearned = sensors::forwardLearned();
#else
    s.canBitrate = 500000; s.canReqId = 0x7DF;
#endif
    ui::setStatus(s);
}
#endif

void setup() {
    bootlog::begin();
    Serial.begin(115200);
    // In the car nothing reads USB, so logging must never block. NOT 0: HWCDC::write() counts its
    // retries down from this value with an unsigned counter, so 0 wraps to ~4 billion 1 ms waits
    // and the boot hangs on its first log line until a host reads (the "only boots with USB" bug).
    // 2 ms: one stalled write gives up, marks the host gone, and later writes are dropped at once.
    Serial.setTxTimeoutMs(2);
    uint32_t start = millis();
#ifdef APP_SNIFFER
    while (!Serial && (millis() - start) < 1500) delay(10);
#else
    while (!Serial && (millis() - start) < 300) delay(10);   // don't hold up the splash in the car
#endif

    bootlog::stage(bootlog::B_SERIAL);
    Telemetry.begin();
    printBanner();
    bootlog::stage(bootlog::B_BANNER);

#ifdef APP_SNIFFER
    Serial.println(F("=== SNIFFER MODE: listen-only @ 500k (zero bus disturbance) ==="));
    if (!canbus::begin(canbus::Mode::ListenOnly, 500000)) {
        Serial.println(F("!! TWAI install failed — check CAN pins/wiring."));
    } else {
        Serial.println(F("Streaming frames. Commands: help | table | 250k | 500k | normal | pids"));
    }
#else
    uint32_t now = millis();
    settstore::begin();        // first: AUTO START GAUGE decides the splash and the LED sweep
    Serial.printf("  Gauge %s\n", settings::value(S_AUTOON) ? "AUTO START" : "DARK (AUTO START GAUGE off: any button peeks)");
    bootlog::stage(bootlog::B_SETTINGS);
    insights::begin(now);
    inputs::begin();           // a button held at power-on is ignored until released
    buttons::begin();          // interrupt-driven from here on
    ui::begin();               // dark from power-on when AUTO START GAUGE is off
    bootlog::stage(bootlog::B_UI);
    // first boot formats LittleFS (a few seconds) — before the splash clock starts
    recorder::setLoop(settings::value(S_AUTOREC) != 0);   // before the writer starts: it must not wipe a kept loop
    if (!recorder::begin(FW_VERSION)) Serial.println(F("!! LittleFS mount failed — recording disabled"));
    bootlog::stage(bootlog::B_RECORDER);
    now = millis();
    revled::begin(now);        // rev-blip startup sweep, in step with the splash (none when dark)
    publishInsights();
    xTaskCreate(ledTask, "leds", 3072, nullptr, 3, nullptr);
    bootlog::stage(bootlog::B_LEDS);
    ui::startSplash(now);      // "dutta" particle splash; its clock starts at the first drawn frame (none when dark)
#if FEATURE_DEMO
    demo::begin(now);
#else
    sensors::begin(now);       // GY-521 + GY-BMEP280; prints what it found over USB serial
    bootlog::stage(bootlog::B_SENSORS);
    obd::begin();              // ECU poller task: finds the bitrate, polls Mode 01 at ~10 Hz
    bootlog::stage(bootlog::B_OBD);
#endif
    // last: setup() may legitimately take seconds (first-boot format); a hung LOOP
    // then resets the gauge in ~5 s instead of freezing on a stale frame
    enableLoopWDT();
    bootlog::stage(bootlog::B_SETUP_END);
#endif
}

void loop() {
    static bool s_first = true;
    if (s_first) { s_first = false; bootlog::stage(bootlog::B_LOOP); }
#ifdef APP_SNIFFER
    canbus::sniffPoll(Serial);
    canbus::serviceConsole(Serial);
    delay(2);
#else
    uint32_t now = millis();
#if FEATURE_DEMO
    demo::update(now);
#else
    {
        static bool wasLevelling = false;
        const InsightState& is = insights::state();
        { float kmh = Telemetry.snapshot().speedKmh;
          sensors::update(now, is.accelG, is.live && kmh > 5.0f, is.live && kmh < 1.0f); }
        if (wasLevelling && !sensors::levelPending()) ui::toast("IMU LEVELLED", now);
        wasLevelling = sensors::levelPending();
        shell::setImuRest(sensors::atRest());    // "parked" for SETTINGS when there is no ECU speed
    }
#endif
    insights::update(Telemetry.snapshot(), now);
    publishInsights();
    recorder::update(Telemetry.snapshot(), insights::state(), now);

    for (InputEvent ev; (ev = buttons::next()) != EV_NONE; ) {   // every queued press, in order
        handleInput(ev, now);
        s_statusMs = 0;
        publishStatus(now);
        insights::update(Telemetry.snapshot(), now);   // e.g. an ack shows instantly
        publishInsights();
        s_lastUiMs = now - UI_FRAME_MS;                // redraw this pass, not next frame
    }
    publishStatus(now);

    if (now - s_lastUiMs >= UI_FRAME_MS) {
        s_lastUiMs = now;
        ui::render(Telemetry.snapshot(), insights::state(), now);   // fresh snapshot, never stale
    }
    settstore::service(now);   // after the frame; writes only when settings say so (rarely)
    console::service(now);
    delay(1);
#endif
}
