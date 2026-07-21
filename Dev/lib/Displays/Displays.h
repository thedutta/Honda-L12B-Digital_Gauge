// ─────────────────────────────────────────────────────────────────────────────
//  Displays — OLED (U8g2 / SSD1309) + TFT (TFT_eSPI / ILI9341) rendering.
//
//  Milestone 2: bring-up, boot splash, and first-pass slide renders. Detailed
//  pixel layouts (gauge needles, animated dials) are refined once the physical
//  TFT orientation is confirmed; the friction-circle rings are already drawn
//  since they're centred and orientation-independent.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include "Telemetry.h"

namespace displays {

enum Slide { SLIDE_G = 0, SLIDE_POWER = 1, SLIDE_REC = 2, SLIDE_COUNT = 3 };

void begin();                                   // init both panels
void showBootSplash();                          // "welcome to honda" / "but a lil dutta"

void renderOled(const TelemetryData& d);        // persistent stat list + gear
void renderTft(const TelemetryData& d, Slide slide);

void setDisplaysOn(bool on);                    // blank/unblank both panels
bool displaysOn();

}  // namespace displays
