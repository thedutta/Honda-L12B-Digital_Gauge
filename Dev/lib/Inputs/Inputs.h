// ─────────────────────────────────────────────────────────────────────────────
//  Inputs — the two compliant faceplate buttons.
//    A (LEFT, nav):  short = next preset          long = smart-enlarge on/off
//    B (RIGHT, act): short = context action       long = screen off/on
//    both held     : menu (reserved)
//  Long-press fires while held (no need to release); short fires on release.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>

enum InputEvent : uint8_t { EV_NONE = 0, EV_A_SHORT, EV_A_LONG, EV_B_SHORT, EV_B_LONG, EV_BOTH };

namespace inputs {

void begin();
InputEvent poll(uint32_t nowMs);   // call every loop; returns at most one event
// For the sim / tests: feed raw pressed states instead of reading GPIO.
InputEvent pollRaw(bool aDown, bool bDown, uint32_t nowMs);

}  // namespace inputs
