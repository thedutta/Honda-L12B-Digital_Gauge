// ─────────────────────────────────────────────────────────────────────────────
//  Brio Gauge — main entry point.
//
//  Data flow:   producers ──► Telemetry (raw) ──► Insights (derived) ──► RevLed + Ui
//               (OBD poller / IMU / BME280, or the bench Demo)
//
//  Loop timing (single cooperative loop for now; FreeRTOS tasks later):
//    • LEDs   every LED_FRAME_MS (10 ms) — before AND after the UI so the 8 Hz
//             flash stays clean while a strip render is in flight
//    • UI     every UI_FRAME_MS (33 ms) — dirty strips only when static
//    • Inputs every loop
//
//  Buttons:  A short = next preset · A long = smart enlarge on/off
//            B short = context (RECORD: start/stop · else: ack info message)
//            B long  = screen off/on
// ─────────────────────────────────────────────────────────────────────────────
#include <Arduino.h>
#include "config.h"
#include "vehicle_profile.h"
#include "Telemetry.h"
#include "Insights.h"

#ifdef APP_SNIFFER
#include "CanBus.h"
#else
#include "RevLed.h"
#include "Ui.h"
#include "Inputs.h"
#if !FEATURE_DEMO
#include "Sensors.h"
#endif
#if FEATURE_DEMO
#include "Demo.h"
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

#ifndef APP_SNIFFER
static uint8_t  s_led[WS2812_COUNT][3];
static uint32_t s_lastLedMs = 0, s_lastUiMs = 0;

static void ledTick(uint32_t now) {
    if (now - s_lastLedMs < LED_FRAME_MS) return;
    s_lastLedMs = now;
    TelemetryData d = Telemetry.snapshot();
    revled::compute(d, insights::state(), now, s_led);
    revled::show(s_led);
}

static void handleInput(InputEvent ev, uint32_t now) {
    if (ev == EV_NONE) return;
    if (ui::inSplash(now)) { ui::skipSplash(now); return; }   // any button: straight to the gauge
    switch (ev) {
        case EV_A_SHORT: ui::nextPreset(now); break;
        case EV_A_LONG:  ui::toggleSmart(now); break;
        case EV_B_SHORT:
            if (ui::preset() == PRESET_RECORD) {
                TelemetryData d = Telemetry.snapshot();
                // TODO(recorder): open/close a LittleFS log; for now just flips the flag
                Telemetry.setRecording(!d.recording, d.recording ? d.runNumber : d.runNumber + 1, 0);
            } else {
                insights::ackTop();
            }
            break;
        case EV_B_LONG:  ui::setScreenOn(!ui::screenOn()); break;
#if FEATURE_DEMO
        case EV_BOTH:    ui::toast("MENU  COMING SOON", now); break;
#else
        case EV_BOTH:                            // until the menu exists: re-level the IMU
            sensors::requestLevel();
            ui::toast("HOLD STILL  LEVELLING", now);
            break;
#endif
        default: break;
    }
}
#endif

void setup() {
    Serial.begin(115200);
    uint32_t start = millis();
    while (!Serial && (millis() - start) < 1500) delay(10);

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
    enableLoopWDT();           // a hung loop resets the gauge (~5 s) instead of freezing on a stale frame
    uint32_t now = millis();
    insights::begin(now);
    inputs::begin();
    revled::begin(now);        // warm-white startup sweep starts now
    ui::begin();
    ui::startSplash(now);      // WELCOME TO HONDA / A I R L I N E S
#if FEATURE_DEMO
    demo::begin(now);
#else
    sensors::begin(now);       // GY-521 + GY-BMEP280; prints what it found over USB serial
#endif
    // TODO(next): canbus::begin(Normal) + OBD Mode 01 poll scheduler (PID list in
    // docs/DIAGNOSTIC_BRIEF.md), recorder.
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
        sensors::update(now, is.accelG, is.live && Telemetry.snapshot().speedKmh > 5.0f);
        if (wasLevelling && !sensors::levelPending()) ui::toast("IMU LEVELLED", now);
        wasLevelling = sensors::levelPending();
    }
#endif
    TelemetryData d = Telemetry.snapshot();
    insights::update(d, now);

    InputEvent ev = inputs::poll(now);
    handleInput(ev, now);
    if (ev != EV_NONE) {                         // user action: redraw this pass, not next frame
        insights::update(Telemetry.snapshot(), now);   // e.g. an ack shows instantly
        s_lastUiMs = now - UI_FRAME_MS;
    }
    ledTick(now);

    if (now - s_lastUiMs >= UI_FRAME_MS) {
        s_lastUiMs = now;
        ui::render(d, insights::state(), now);
        ledTick(millis());
    }
    delay(1);
#endif
}
