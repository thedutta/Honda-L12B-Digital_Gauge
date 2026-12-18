#pragma once
// ─────────────────────────────────────────────────────────────────────────────
//  Buttons — interrupt-driven front end for lib/Inputs (hardware only; the sim
//  feeds inputs::pollRaw directly).
//
//  A GPIO interrupt on either edge wakes a priority-4 task, which waits 2 ms
//  (glitch filter: an ignition spike shorter than that is ignored), reads the
//  pins and runs the shared state machine in lib/Inputs (leading-edge debounce,
//  long press, chord). While a button is held it ticks every 5 ms so long-press
//  and chord fire on time. Events go into a queue for loop(), and ui::interrupt()
//  cuts the frame being drawn short, so a press is acted on within ~1 band
//  (a few ms) however heavy the current frame is.
// ─────────────────────────────────────────────────────────────────────────────
#include "Inputs.h"

namespace buttons {

void       begin();     // after inputs::begin()
InputEvent next();      // non-blocking: the oldest queued event, or EV_NONE

}  // namespace buttons
