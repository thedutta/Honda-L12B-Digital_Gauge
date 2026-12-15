// ─────────────────────────────────────────────────────────────────────────────
//  Demo — scripted fake drive for bench testing without the car
//  (pio run -e demo). Writes Telemetry exactly like the real producers will.
//  ~120 s loop: cold start → idle → pulls through the gears → twisties →
//  hill climb → cruise → brake → idle (with coolant warming over the loop).
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>

namespace demo {
void begin(uint32_t nowMs);
void update(uint32_t nowMs);
}
