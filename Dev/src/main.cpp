// ─────────────────────────────────────────────────────────────────────────────
//  Brio Gauge — main entry point.
//
//  Milestone 1 (scaffold): brings up USB-CDC serial and prints the build banner,
//  pin map, and active vehicle profile. This is the first flashable artifact —
//  it confirms toolchain + native USB-CDC before any peripheral code lands.
//
//  Subsequent milestones create the FreeRTOS tasks (CAN / IMU / Input / Render /
//  RevLED) here; for now setup() just reports the configuration.
// ─────────────────────────────────────────────────────────────────────────────
#include <Arduino.h>
#include "config.h"
#include "vehicle_profile.h"
#include "Telemetry.h"
#ifdef APP_SNIFFER
#include "CanBus.h"
#else
#include "Displays.h"
#endif

static void printBanner() {
    Serial.println();
    Serial.println(F("┌───────────────────────────────────────────┐"));
    Serial.printf ("│  %-8s  v%-27s│\n", FW_NAME, FW_VERSION);
    Serial.println(F("│  ESP32-C3 SuperMini · dual-screen gauge    │"));
    Serial.println(F("└───────────────────────────────────────────┘"));

    Serial.println(F("Pin map:"));
    Serial.printf ("  I2C   SDA=%d SCL=%d @ %d Hz\n", PIN_I2C_SDA, PIN_I2C_SCL, I2C_CLOCK_HZ);
    Serial.printf ("  TFT   MOSI=%d SCK=%d CS=%d DC=%d BL=%d\n",
                   PIN_TFT_MOSI, PIN_TFT_SCK, PIN_TFT_CS, PIN_TFT_DC, PIN_TFT_BACKLIGHT);
    Serial.printf ("  CAN   TX=%d RX=%d\n", PIN_CAN_TX, PIN_CAN_RX);
    Serial.printf ("  LED   WS2812 DIN=%d x%d\n", PIN_WS2812_DIN, WS2812_COUNT);
    Serial.printf ("  BTN   LEFT=%d RIGHT=%d\n", PIN_BTN_LEFT, PIN_BTN_RIGHT);

    Serial.println(F("Vehicle profile: 2012 Brio L12B (stock)"));
    Serial.printf ("  redline=%d  shift@=%d  traction=%.2fg (danger %.2fg)\n",
                   vehicle::kRedline, vehicle::kShiftRpm,
                   vehicle::kTractionLimitG, vehicle::kDangerRingG);
    Serial.println();
}

void setup() {
    Serial.begin(115200);
    // Native USB-CDC enumerates a moment after boot; give a host terminal time to
    // attach so the banner isn't missed. Non-fatal if nothing is listening.
    uint32_t start = millis();
    while (!Serial && (millis() - start) < 2000) {
        delay(10);
    }

    Telemetry.begin();
    printBanner();

#ifdef APP_SNIFFER
    // ── CAN diagnostic tool ──────────────────────────────────────────────────
    Serial.println(F("=== SNIFFER MODE: listen-only @ 500k (zero bus disturbance) ==="));
    if (!canbus::begin(canbus::Mode::ListenOnly, 500000)) {
        Serial.println(F("!! TWAI install failed — check CAN pins/wiring."));
    } else {
        Serial.println(F("Streaming frames. Commands: help | table | 250k | 500k | normal | pids"));
        Serial.println(F("If silent: try '250k'. If still silent but bus reads ~60Ω, do 'normal' then 'pids'."));
    }
#else
    // ── Displays (milestone 2) ───────────────────────────────────────────────
    displays::begin();
    displays::showBootSplash();
    delay(1500);   // let the easter egg breathe

    // TODO(next milestones): create FreeRTOS tasks (CAN / IMU / Input / Render /
    // RevLED) and drive slide selection from the Inputs module. For now the loop
    // below renders directly and auto-cycles slides so all three are visible.
#endif
}

void loop() {
#ifdef APP_SNIFFER
    canbus::sniffPoll(Serial);
    canbus::serviceConsole(Serial);
    delay(2);
#else
    // Render loop. TEMP: auto-cycle slides every 3 s until the Inputs module
    // drives navigation. Telemetry is all zeros until the CAN task lands.
    static uint32_t lastCycle = 0;
    static int slide = 0;
    TelemetryData d = Telemetry.snapshot();
    displays::renderOled(d);
    displays::renderTft(d, (displays::Slide)slide);
    if (millis() - lastCycle >= 3000) {
        lastCycle = millis();
        slide = (slide + 1) % displays::SLIDE_COUNT;
    }
    delay(50);
#endif
}
