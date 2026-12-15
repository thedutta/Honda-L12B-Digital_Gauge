#include "Inputs.h"
#include "config.h"
#include <Arduino.h>

namespace inputs {

// per-button debounced state
static bool     s_aDown = false, s_bDown = false;     // debounced
static bool     s_aRaw = false, s_bRaw = false;
static uint32_t s_aRawMs = 0, s_bRawMs = 0;            // last raw change
static uint32_t s_aDownMs = 0, s_bDownMs = 0;          // press start
static bool     s_aLongFired = false, s_bLongFired = false;
static bool     s_bothFired = false, s_bothArmed = false;

void begin() {
    pinMode(PIN_BTN_LEFT, INPUT_PULLUP);
    pinMode(PIN_BTN_RIGHT, INPUT_PULLUP);
}

InputEvent poll(uint32_t now) {
    return pollRaw(digitalRead(PIN_BTN_LEFT) == LOW, digitalRead(PIN_BTN_RIGHT) == LOW, now);
}

InputEvent pollRaw(bool aRaw, bool bRaw, uint32_t now) {
    InputEvent ev = EV_NONE;

    // debounce
    if (aRaw != s_aRaw) { s_aRaw = aRaw; s_aRawMs = now; }
    if (bRaw != s_bRaw) { s_bRaw = bRaw; s_bRawMs = now; }
    bool aPrev = s_aDown, bPrev = s_bDown;
    if (now - s_aRawMs >= BTN_DEBOUNCE_MS) s_aDown = s_aRaw;
    if (now - s_bRawMs >= BTN_DEBOUNCE_MS) s_bDown = s_bRaw;

    if (s_aDown && !aPrev) { s_aDownMs = now; s_aLongFired = false; }
    if (s_bDown && !bPrev) { s_bDownMs = now; s_bLongFired = false; }

    // both held → chord (suppresses the singles for this press)
    if (s_aDown && s_bDown) {
        s_bothArmed = true;
        uint32_t since = now - (s_aDownMs > s_bDownMs ? s_aDownMs : s_bDownMs);
        if (!s_bothFired && since >= BTN_BOTH_MS) { s_bothFired = true; ev = EV_BOTH; }
    }

    if (!s_bothArmed) {
        if (s_aDown && !s_aLongFired && now - s_aDownMs >= BTN_LONG_MS) { s_aLongFired = true; ev = EV_A_LONG; }
        if (s_bDown && !s_bLongFired && now - s_bDownMs >= BTN_LONG_MS) { s_bLongFired = true; ev = EV_B_LONG; }
        if (!s_aDown && aPrev && !s_aLongFired) ev = EV_A_SHORT;
        if (!s_bDown && bPrev && !s_bLongFired) ev = EV_B_SHORT;
    }

    if (!s_aDown && !s_bDown) { s_bothArmed = false; s_bothFired = false; }
    return ev;
}

}  // namespace inputs
