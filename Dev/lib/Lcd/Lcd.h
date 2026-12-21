#pragma once
// Strip pushes over DMA: the CPU draws the next 40-row strip while the previous one is
// still going out over SPI. Real hardware only (the sim stands in with a plain pushSprite).
#include <TFT_eSPI.h>

namespace lcd {
void begin(TFT_eSPI& tft);                                // after tft.init(); falls back to blocking pushes on failure
void pushBand(TFT_eSPI& tft, TFT_eSprite& spr, int y);    // full-width strip at row y (copies the sprite, returns at once)
void flush(TFT_eSPI& tft);                                // wait for the last strip; call before any other panel access
}
