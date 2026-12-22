#pragma once
// BootLog — why did the last boots end, and where did each one get to?
// Kept in RTC no-init RAM, so it survives watchdog, panic and brown-out resets (not a cold power-on
// after the rails fully drop). Read it over USB with the console command `boot`: connecting a
// host must not reset the chip (open the port with DTR/RTS low), or the log shows only this boot.
#include <Arduino.h>

namespace bootlog {

enum Stage : uint8_t {
    B_SETUP = 1, B_SERIAL, B_BANNER, B_SETTINGS, B_UI, B_RECORDER, B_LEDS, B_SENSORS, B_OBD,
    B_SETUP_END, B_LOOP, B_FRAME1, B_SPLASH_END, B_COUNT
};

void begin();                 // first thing in setup()
void stage(Stage s);          // mark a step reached (time since boot kept per stage)
void report(String& out);     // text for the console
const char* stageName(uint8_t s);

}  // namespace bootlog
