#include "Inputs.h"
#include "config.h"
#include <Arduino.h>

namespace inputs {

// per-button debounced state
static bool     s_aDown = false, s_bDown = false;     // debounced
static uint32_t s_aEdgeMs = 0, s_bEdgeMs = 0;          // last ACCEPTED change (debounce lockout)
static uint32_t s_aDownMs = 0, s_bDownMs = 0;          // press start
static bool     s_aLongFired = false, s_bLongFired = false;
static bool     s_bothFired = false, s_bothArmed = false;

void begin() {
    pinMode(PIN_BTN_LEFT, INPUT_PULLUP);
    pinMode(PIN_BTN_RIGHT, INPUT_PULLUP);
    delayMicroseconds(50);
    // A button already held at power-on (or a shorted one) produces nothing until released.
    s_aDown = digitalRead(PIN_BTN_LEFT) == LOW;
    s_bDown = digitalRead(PIN_BTN_RIGHT) == LOW;
    s_aLongFired = s_aDown;
    s_bLongFired = s_bDown;
}

bool anyDown() { return s_aDown || s_bDown; }

uint32_t heldMs(uint8_t btn, uint32_t now) {
    if (s_bothArmed || (s_aDown && s_bDown)) return 0;
    int32_t d = 0;
    if (btn == 0 && s_aDown && !s_aLongFired) d = (int32_t)(now - s_aDownMs);
    if (btn == 1 && s_bDown && !s_bLongFired) d = (int32_t)(now - s_bDownMs);
    return d > 0 ? (uint32_t)d : 0;                // the button task may stamp a press a hair after `now`
}

InputEvent pollRaw(bool aRaw, bool bRaw, uint32_t now) {
    InputEvent ev = EV_NONE;

    // leading-edge debounce: a change counts at once, then the pin is ignored for
    // BTN_DEBOUNCE_MS so contact bounce can't double it (zero added latency).
    // The hardware front end (lib/Buttons) has already filtered sub-2 ms glitches.
    bool aPrev = s_aDown, bPrev = s_bDown;
    if (aRaw != s_aDown && now - s_aEdgeMs >= BTN_DEBOUNCE_MS) { s_aDown = aRaw; s_aEdgeMs = now; }
    if (bRaw != s_bDown && now - s_bEdgeMs >= BTN_DEBOUNCE_MS) { s_bDown = bRaw; s_bEdgeMs = now; }

    if (s_aDown && !aPrev) { s_aDownMs = now; s_aLongFired = false; }
    if (s_bDown && !bPrev) { s_bDownMs = now; s_bLongFired = false; }

    // both held → chord (suppresses the singles for this press)
    if (s_aDown && s_bDown) {
        s_bothArmed = true;
        uint32_t since = now - (s_aDownMs > s_bDownMs ? s_aDownMs : s_bDownMs);
        if (!s_bothFired && since >= BTN_BOTH_MS) { s_bothFired = true; ev = EV_BOTH; }
    }

    if (!s_bothArmed) {
        if (s_aDown && !s_bDown && !s_aLongFired && now - s_aDownMs >= BTN_LONG_MS) { s_aLongFired = true; ev = EV_A_LONG; }
        if (s_bDown && !s_aDown && !s_bLongFired && now - s_bDownMs >= BTN_LONG_MS) { s_bLongFired = true; ev = EV_B_LONG; }
        if (!s_aDown && aPrev && !s_aLongFired) ev = EV_A_SHORT;
        if (!s_bDown && bPrev && !s_bLongFired) ev = EV_B_SHORT;
    }

    if (!s_aDown && !s_bDown) { s_bothArmed = false; s_bothFired = false; }
    return ev;
}

}  // namespace inputs
