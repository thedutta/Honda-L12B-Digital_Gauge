// ─────────────────────────────────────────────────────────────────────────────
//  Ui — the 320×240 landscape TFT.
//
//  Screen = up to 8 "bricks" (cards) + a 20 px info dock at the bottom.
//  Presets (button A cycles): DYNAMIC (default) → ENGINE → RECORD → RETUNE.
//
//  DYNAMIC is the daily view: calm, informative, nothing redundant with the LED
//  bar or the car's own cluster:
//      ECONOMY · GRADE (level, degrees) · G (grip envelope) · POWER (bhp bar)
//      · TEMPS (+volts) · NOTES (warnings/codes, only when something is of note)
//      · GEAR (only when sure, always bottom-right)
//  The card that matters right now becomes the HERO (big, dark-grey card, red
//  visuals); the rest re-flow into a column. NOTES grows to hero when 3+
//  things are of note or anything is critical. The other presets are for
//  granular detail.
//
//  Look: theme.h and docs/UX_SPEC.md. Rendering: 40 px strips through one
//  320×40 sprite; while static only changed cards are pushed.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>
#include "Telemetry.h"
#include "Insights.h"

enum Preset : uint8_t { PRESET_DYNAMIC = 0, PRESET_ENGINE, PRESET_RECORD, PRESET_RETUNE, PRESET_COUNT };

enum Widget : uint8_t { W_GEAR = 0, W_FUEL, W_GFORCE, W_INCLINE, W_TEMPS, W_POWER, W_NOTES,
                        W_ENGINE, W_REC, W_RETUNE, W_COUNT };

constexpr int kMaxBricks = 8;

struct Brick {
    uint8_t  widget  = 0;
    float    x = 0, y = 0, w = 0, h = 0;          // current rect
    float    fx = 0, fy = 0, fw = 0, fh = 0;      // tween from
    float    tx = 0, ty = 0, tw = 0, th = 0;      // tween to
    uint32_t t0      = 0;                         // flight starts at t0 + delay
    uint16_t delay   = 0;
    bool     moving  = false;
    uint8_t  retained = 0;                        // 1 = kept across a change: blanks, re-sizes, rematerialises
    float    light   = 0.0f;                      // 0 = bare wireframe … 1 = fill lit up
    float    content = 0.0f;                      // 0 = empty tile … 1 = content fully drawn
    float    lit     = 1.0f;                      // style crossfade prevStyle → style
    uint8_t  style   = 0;                         // TileStyle
    uint8_t  prevStyle = 0;
    uint32_t key     = 0;                         // last drawn content hash
};

enum TileStyle : uint8_t { STYLE_DARK = 0, STYLE_HERO, STYLE_CORAL };

namespace ui {

void begin();
void startSplash(uint32_t nowMs);
bool inSplash(uint32_t nowMs);
void skipSplash(uint32_t nowMs);               // any button press during the splash
void render(const TelemetryData& d, const InsightState& ins, uint32_t nowMs);

void nextPreset(uint32_t nowMs);
uint8_t preset();
void toggleSmart(uint32_t nowMs);
bool smart();
void setScreenOn(bool on);
bool screenOn();
void toast(const char* text, uint32_t nowMs);   // short message in the info dock

}  // namespace ui
