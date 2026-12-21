// ─────────────────────────────────────────────────────────────────────────────
//  SettStore — lib/Settings ↔ NVS (Preferences namespace "gauge"). Hardware only:
//  the sim keeps its settings in memory (sim_main.js).
//
//  begin() reads every registry key once at boot, before anything lights (AUTO
//  START GAUGE decides the splash and the LED sweep). service() runs in loop()
//  after the frame and writes only when settings::commitDue() says so: dirty keys,
//  unchanged for 1.5 s, at most one commit per 1.5 s (AUTO START GAUGE: at once).
//  On the single-core C3 a flash write stalls everything for a few ms; doing it
//  rarely is what keeps it out of the way (one late frame, far from the watchdog).
//  Old keys (the pre-1.0.6 "smart") are simply not read; clearAll() drops them.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>

namespace settstore {

void     begin();
void     service(uint32_t nowMs);
void     clearAll();          // RESET SETTINGS: erase "gauge" (IMU cal, OBD bitrate and runs live elsewhere)
uint32_t commits();           // how many commits so far (console / tests)

}  // namespace settstore
