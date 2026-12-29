// ─────────────────────────────────────────────────────────────────────────────
//  RevLed — the 8 × WS2812 bar under the screen.
//
//  Priority (highest wins):
//    1. STARTUP   warm white fades in → holds → fades out (ignition on = boot)
//    2. ALERT     critical info message → whole bar breathes red
//    3. NO-PUSH   first 30 s after engine start → whole bar cool dim blue
//    4. CALM      no rpm > 3k for 5 min → bar fades away; floor it once to wake
//    5. NORMAL    1 LED per 1000 rpm from the left, fractional last LED:
//                   green  < power band (4.2k)
//                   yellow ≥ power band, always solid
//                   red    ≥ shift point − 500, always flashing 8 Hz
//                 + COLD overlay: LED8 blue while far below operating temp,
//                   and the red flash point drops toward 4k when cold.
//
//  All levels are in PERCEIVED brightness (CIE L*), capped at the LED BRIGHTNESS
//  setting (LOW 30 · MID 45 · HIGH = LED_MAX_PERCEIVED 60 %), then converted to
//  linear PWM — see docs/LED_COLOR.md.
//  Dark (AUTO START GAUGE off, not peeking): all off, mode LED_DARK. A dark boot
//  skips the startup sweep.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>
#include "Telemetry.h"
#include "Insights.h"

enum LedMode : uint8_t { LED_STARTUP = 0, LED_ALERT, LED_NOPUSH, LED_CALM, LED_NORMAL, LED_OFF, LED_DARK };

namespace revled {

void begin(uint32_t nowMs);                     // starts the startup sweep (none when the gauge boots dark)
void syncStartup(uint32_t splashMs, int holdMs);   // the splash drew its first particle frame
void replayStartup(uint32_t nowMs, bool sweep);   // TEST BOOT SCREEN: replay the sweep (sweep=false: none, BOOT SCREEN NONE)           // restart the startup sweep in step with the splash's first frame
void setDark(bool dark);                        // gauge dark: every LED off (ui::render sets it each frame)
bool dark();
void compute(const TelemetryData& d, const InsightState& ins, uint32_t nowMs,
             uint8_t out[][3]);                 // fills 8 × RGB (final PWM values)
void show(const uint8_t frame[][3]);            // push to the strip (hardware only)
void test(uint32_t nowMs);                      // bench check: 8 s of red/green/blue/white, whatever the ECU state
void mark(int n);                               // boot-stage trace: LEDs 1..n dim magenta (usable before begin())
uint8_t mode();                                 // current LedMode (for the UI / sim)
bool calm();

}  // namespace revled
