// Hardware-only WS2812 writer (the browser sim stubs ws2812Init / ws2812Send in sim/shim.js).
#include "Ws2812.h"
#include "config.h"
#include <Arduino.h>
#include <hal/cpu_hal.h>
#include <soc/gpio_reg.h>
#include <freertos/FreeRTOS.h>

// ── WS2812 output ────────────────────────────────────────────────────────────
// Bit-banged against the CPU cycle counter with interrupts held off for the ~240 us frame.
// The NeoPixel library fed the LED waveform from an RMT refill interrupt; under the OBD
// loop's CAN interrupts that refill sometimes came late and the LEDs read garbage (stray
// green 2-3 LEDs above the bar). A held-off frame can't be interrupted, so it can't glitch.
// CAN loses nothing: the TWAI receive FIFO holds several frames, one arrives per ~260 us.
static portMUX_TYPE s_wsMux = portMUX_INITIALIZER_UNLOCKED;
static uint32_t s_tBit = 200, s_t0h = 64, s_t1h = 128;   // CPU cycles (160 MHz defaults)
void ws2812Init() {
    pinMode(PIN_WS2812_DIN, OUTPUT);
    digitalWrite(PIN_WS2812_DIN, LOW);
    uint32_t mhz = getCpuFrequencyMhz();
    s_tBit = mhz * 1250 / 1000; s_t0h = mhz * 400 / 1000; s_t1h = mhz * 800 / 1000;   // 1.25 us · 0.4 · 0.8
}
void IRAM_ATTR ws2812Send(const uint8_t* p, int n) {
    const uint32_t mask = 1u << PIN_WS2812_DIN;
    portENTER_CRITICAL(&s_wsMux);
    uint32_t t = cpu_hal_get_cycle_count() - s_tBit;
    for (int i = 0; i < n; i++) {
        uint8_t v = p[i];
        for (uint8_t m = 0x80; m; m >>= 1) {
            while (cpu_hal_get_cycle_count() - t < s_tBit) {}
            t = cpu_hal_get_cycle_count();
            REG_WRITE(GPIO_OUT_W1TS_REG, mask);
            uint32_t hi = (v & m) ? s_t1h : s_t0h;
            while (cpu_hal_get_cycle_count() - t < hi) {}
            REG_WRITE(GPIO_OUT_W1TC_REG, mask);
        }
    }
    while (cpu_hal_get_cycle_count() - t < s_tBit) {}
    portEXIT_CRITICAL(&s_wsMux);
}
// GRB on the wire; the LEDs latch after 50+ us low (the next frame is ~16 ms away)
