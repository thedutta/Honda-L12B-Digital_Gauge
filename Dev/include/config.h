// ─────────────────────────────────────────────────────────────────────────────
//  config.h — hardware pin map, feature flags, and peripheral config.
//  This is the LOCKED pinout (see plan). Every strapping-pin choice here is
//  boot-safe; do not move buses onto GPIO2/8/9 casually.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once

// ── I²C bus (GY-521 MPU6050 + GY-BMEP280, and a reserved header for a future ADS1115) ──
// (The 2.42" OLED was dropped from the build — the TFT carries everything now.)
// SDA/SCL on GPIO0/1 (swapped with the buttons) so the I²C block sits next to the
// 3V3/GND power cluster on the board. Both pairs are non-strapping, so the swap is
// electrically free.
// As built: SCL on GPIO0, SDA on GPIO1.
#define PIN_I2C_SCL        0
#define PIN_I2C_SDA        1
#define I2C_CLOCK_HZ       400000
#define IMU_I2C_ADDR       0x68   // GY-521 (AD0 low)   — both addresses are probed
#define IMU_I2C_ADDR_ALT   0x69   //          AD0 high
#define BARO_I2C_ADDR      0x76   // GY-BMEP280 (SDO low) — both addresses are probed
#define BARO_I2C_ADDR_ALT  0x77   //            SDO high

// IMU mount: only a starting guess. "Up" is levelled from gravity (first boot /
// A+B) and "forward" is learned from straight-line accel and braking; both are
// stored in NVS. Axis 0 = X, 1 = Y, 2 = Z (the arrows printed on the GY-521).
#define IMU_DEFAULT_FWD_AXIS  0
#define IMU_DEFAULT_FWD_SIGN  1
#define IMU_DEFAULT_UP_AXIS   2
#define IMU_DEFAULT_UP_SIGN   1

// ── TFT SPI (pins also declared to TFT_eSPI via platformio build flags) ───────
#define PIN_TFT_MOSI       3
#define PIN_TFT_SCK        4
#define PIN_TFT_CS         2        // strapping: idles HIGH = deselected. Safe.
#define PIN_TFT_DC         8        // strapping: high-Z load, CS-gated. Safe.
// TFT RST -> 3V3 (held high), no GPIO: every header GPIO is taken except GPIO9 (BOOT,
// unsafe: the panel's reset RC can pull it low at power-on → download mode).
// TFT_eSPI sends a software reset (0x01) in init() when TFT_RST = -1.
#define TFT_ROTATION       1        // landscape 320x240 (3 = landscape flipped 180°)

// ── CAN (VP230 / SN65HVD230) ──────────────────────────────────────────────────
#define PIN_CAN_TX         7        // add 10 kΩ pull-up to 3V3 (recessive at boot)
#define PIN_CAN_RX         20       // UART0-RX pin, pure input at boot. Safe.

// ── WS2812 revmeter / shift-light ─────────────────────────────────────────────
#define PIN_WS2812_DIN     10
#define WS2812_COUNT       8
#define LED_MAX_PERCEIVED  0.40f    // cap: 40% perceived (L*) brightness — these get bright
#define LED_FRAME_MS       10       // 100 Hz LED update (smooth fades, clean 8 Hz flash)

// ── Buttons (INPUT_PULLUP, non-strapping — safe to pull low at boot) ──────────
// On GPIO5/6 (swapped with I²C). Route both ground legs to the GND rail.
#define PIN_BTN_LEFT       5        // A "nav":  short = next preset, long = smart-enlarge on/off
#define PIN_BTN_RIGHT      6        // B "act":  short = context (ack / record), long = screen off
#define BTN_DEBOUNCE_MS    25
#define BTN_LONG_MS        600
#define BTN_BOTH_MS        800      // both held → menu (future)

// ── Backlight (LEDC PWM on GPIO21; configurable brightness) ───────────────────
#define PIN_TFT_BACKLIGHT  21
#define BL_LEDC_CHANNEL    0
#define BL_LEDC_FREQ_HZ    5000
#define BL_LEDC_RES_BITS   8         // 0..255 duty
#define BL_DEFAULT_LEVEL   200       // startup brightness (of 255)
#define BL_MIN_LEVEL       10        // never fully off via brightness (use display-off)
#define BL_LEVEL_STEPS     5         // discrete steps cycled in the menu

// ── Feature flags ─────────────────────────────────────────────────────────────
#define FEATURE_RECORDER   1
#define FEATURE_IMU        1
#define FEATURE_POWER_EST  1
// Future drop-in: analog senders via ADS1115 on the reserved I²C header.
#define FEATURE_ADS1115    0
// Bench mode: synthesize a scripted drive instead of reading CAN (pio run -e demo).
#ifndef FEATURE_DEMO
#define FEATURE_DEMO       0
#endif
#define UI_FRAME_MS        33       // ~30 fps UI tick (dirty strips only when static)

// ── FreeRTOS task priorities (single-core C3; higher = more urgent) ───────────
#define PRIO_CAN           5
#define PRIO_IMU           4
#define PRIO_INPUT         4
#define PRIO_RENDER        2
#define PRIO_REVLED        2

// ── Firmware identity ─────────────────────────────────────────────────────────
#define FW_NAME            "Brio Gauge"
#define FW_VERSION         "0.1.0-dev"
