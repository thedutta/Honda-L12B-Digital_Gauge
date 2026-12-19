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
//  Buttons (docs/UX_SPEC.md → Buttons):
//    A short = next preset · A long = smart enlarge on/off
//    B short = RECORD: start/stop · else: acknowledge the top note
//    B long  = screen off/on · A+B = menu
//    While the screen is dark, a short press only wakes it.
//    In the menu: A short = next row · B short = select · A long / A+B = close.
// ─────────────────────────────────────────────────────────────────────────────
#include <Arduino.h>
#include "config.h"
#include "vehicle_profile.h"
#include "Telemetry.h"
#include "Insights.h"

#ifdef APP_SNIFFER
#include "CanBus.h"
#else
#include <Preferences.h>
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
    Serial.printf("  Bar   green<%d yellow<%d red(8Hz)>=%d  redline %d\n",
                  vehicle::kPowerBandRpm, vehicle::kShiftFlashRpm, vehicle::kShiftFlashRpm, vehicle::kRedline);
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
static Preferences s_prefs;              // "gauge": brightness, smart enlarge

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
        revled::show(frame);
        vTaskDelayUntil(&wake, pdMS_TO_TICKS(LED_FRAME_MS));
    }
}

static void toggleRecording(uint32_t now) {
    if (!recorder::fsOk()) { ui::toast("NO STORAGE · SEE SERIAL", now); return; }
    bool on = recorder::toggle(now);
    ui::toast(on ? "RECORDING" : "RUN SAVED", now);
}

static void menuAction(uint8_t act, uint32_t now) {
    switch (act) {
        case MENU_BRIGHTNESS: s_prefs.putUChar("bright", ui::brightnessStep()); break;
        case MENU_LEVEL:
#if FEATURE_DEMO
            ui::toast("DEMO · NO IMU", now);
#else
            sensors::requestLevel();
            ui::toast("HOLD STILL · LEVELLING", now);
#endif
            break;
        case MENU_TRIP: insights::resetTrip(); ui::toast("TRIP RESET", now); break;
        default: break;
    }
}

static void handleInput(InputEvent ev, uint32_t now) {
    if (ev == EV_NONE) return;
    if (ui::inSplash(now)) { ui::skipSplash(now); return; }   // any button: straight to the gauge
    if (!ui::screenOn()) {                                    // dark: B long toggles, anything else just wakes
        ui::setScreenOn(true);
        return;
    }
    if (ui::menuOpen()) {
        switch (ev) {
            case EV_A_SHORT: ui::menuNext(now); break;
            case EV_B_SHORT: menuAction(ui::menuSelect(now), now); break;
            case EV_A_LONG:
            case EV_BOTH:    ui::menuToggle(now); break;
            default: break;
        }
        return;
    }
    switch (ev) {
        case EV_A_SHORT: ui::nextPreset(now); break;
        case EV_A_LONG:  ui::toggleSmart(now); s_prefs.putBool("smart", ui::smart()); break;
        case EV_B_SHORT:
            if (ui::preset() == PRESET_RECORD) toggleRecording(now);
            else insights::ackTop();
            break;
        case EV_B_LONG:  ui::setScreenOn(false); break;
        case EV_BOTH:    ui::menuToggle(now); break;
        default: break;
    }
}

// recorder + system state → the UI (cheap; a few times a second)
static void publishStatus(uint32_t now) {
    if (now - s_statusMs < 200) return;
    s_statusMs = now;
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
    ui::setRun(r);
    if (recorder::fullStopped()) { ui::toast("STORAGE FULL · RUN SAVED", now); recorder::clearError(); }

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
    Serial.begin(115200);
    Serial.setTxTimeoutMs(0);  // in the car nothing reads USB: logging must never block
    uint32_t start = millis();
#ifdef APP_SNIFFER
    while (!Serial && (millis() - start) < 1500) delay(10);
#else
    while (!Serial && (millis() - start) < 300) delay(10);   // don't hold up the splash in the car
#endif

    Telemetry.begin();
    printBanner();

#ifdef APP_SNIFFER
    Serial.println(F("=== SNIFFER MODE: listen-only @ 500k (zero bus disturbance) ==="));
    if (!canbus::begin(canbus::Mode::ListenOnly, 500000)) {
        Serial.println(F("!! TWAI install failed — check CAN pins/wiring."));
    } else {
        Serial.println(F("Streaming frames. Commands: help | table | 250k | 500k | normal | pids"));
    }
#else
    uint32_t now = millis();
    s_prefs.begin("gauge", false);
    insights::begin(now);
    inputs::begin();
    buttons::begin();          // interrupt-driven from here on
    ui::begin();
    ui::setBrightnessStep(s_prefs.getUChar("bright", 3));
    if (s_prefs.getBool("smart", true) != ui::smart()) ui::toggleSmart(now);
    // first boot formats LittleFS (a few seconds) — before the splash clock starts
    if (!recorder::begin(FW_VERSION)) Serial.println(F("!! LittleFS mount failed — recording disabled"));
    now = millis();
    revled::begin(now);        // warm-white startup sweep, in step with the splash
    publishInsights();
    xTaskCreate(ledTask, "leds", 3072, nullptr, 3, nullptr);
    ui::startSplash(now);      // WELCOME TO HONDA / A I R L I N E S
#if FEATURE_DEMO
    demo::begin(now);
#else
    sensors::begin(now);       // GY-521 + GY-BMEP280; prints what it found over USB serial
    obd::begin();              // ECU poller task: finds the bitrate, polls Mode 01 at ~10 Hz
#endif
    // last: setup() may legitimately take seconds (first-boot format); a hung LOOP
    // then resets the gauge in ~5 s instead of freezing on a stale frame
    enableLoopWDT();
#endif
}

void loop() {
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
    console::service(now);
    delay(1);
#endif
}
