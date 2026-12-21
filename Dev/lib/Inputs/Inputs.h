// ─────────────────────────────────────────────────────────────────────────────
//  Inputs — the two compliant faceplate buttons (debounce, long press, chord).
//    A = the big one, upper right (pin PIN_BTN_LEFT): moves.
//    B = the small one, lower left (pin PIN_BTN_RIGHT): does.
//  What each event does is lib/Shell's job. Long-press fires while held (no need
//  to release); short fires on release; both held = EV_BOTH (suppresses singles).
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>

enum InputEvent : uint8_t { EV_NONE = 0, EV_A_SHORT, EV_A_LONG, EV_B_SHORT, EV_B_LONG, EV_BOTH };

namespace inputs {

void begin();
// For the sim / tests: feed raw pressed states instead of reading GPIO.
InputEvent pollRaw(bool aDown, bool bDown, uint32_t nowMs);   // levels in → at most one event out
bool anyDown();                    // a debounced button is held (long-press/chord timers running)
// ms a single button (0 = A, 1 = B) has been held towards its long press; 0 when up,
// after the long press fired, or during a chord (the legend's hold preview)
uint32_t heldMs(uint8_t btn, uint32_t nowMs);

}  // namespace inputs
