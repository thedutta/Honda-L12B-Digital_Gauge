#include "Lcd.h"
#include "theme.h"
#include <esp_heap_caps.h>
#include <string.h>

namespace lcd {

static uint16_t* s_buf = nullptr;   // DMA-capable copy of the strip being sent
static bool      s_ok = false, s_inWrite = false;

void begin(TFT_eSPI& tft) {
    // TFT_eSPI's initDMA() aborts on this C3 build (spi_bus_initialize on the bus the Arduino SPI
    // driver already owns -> ESP_ERROR_CHECK -> boot loop), so strips stay blocking pushes for now.
    (void)tft;
    s_ok = false;
    Serial.printf("LCD: strip DMA %s\n", s_ok ? "on" : "off (blocking pushes)");
}

void pushBand(TFT_eSPI& tft, TFT_eSprite& spr, int y) {
    if (!s_ok) { spr.pushSprite(0, y); return; }
    tft.dmaWait();                                     // the previous strip has left the buffer
    memcpy(s_buf, spr.getPointer(), theme::kScreenW * theme::kBandH * 2);
    if (!s_inWrite) { tft.startWrite(); s_inWrite = true; }
    tft.pushImageDMA(0, y, theme::kScreenW, theme::kBandH, s_buf);
}

void flush(TFT_eSPI& tft) {
    if (!s_inWrite) return;
    tft.dmaWait();
    tft.endWrite();
    s_inWrite = false;
}

}  // namespace lcd
