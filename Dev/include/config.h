// ─────────────────────────────────────────────────────────────────────────────
//  config.h — hardware pin map, feature flags, and peripheral config.
//  This is the LOCKED pinout (see plan). Every strapping-pin choice here is
//  boot-safe; do not move buses onto GPIO2/8/9 casually.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once

// ── I²C bus (OLED + MPU6500 + BME280, and a reserved header for a future ADS1115) ─
// SDA/SCL on GPIO0/1 (swapped with the buttons) so the I²C block sits next to the
// 3V3/GND power cluster on the board. Both pairs are non-strapping, so the swap is
// electrically free.
#define PIN_I2C_SDA        0
#define PIN_I2C_SCL        1
#define I2C_CLOCK_HZ       400000   // 400 kHz fast mode for 30+ FPS OLED
#define OLED_I2C_ADDR      0x3C
#define MPU6500_I2C_ADDR   0x68   // MPU6500 (AD0=low); 0x69 if AD0 high
#define BME280_I2C_ADDR    0x76   // BME280 (SDO=low); 0x77 if SDO high

// ── TFT SPI (pins also declared to TFT_eSPI via platformio build flags) ───────
#define PIN_TFT_MOSI       3
#define PIN_TFT_SCK        4
#define PIN_TFT_CS         2        // strapping: idles HIGH = deselected. Safe.
#define PIN_TFT_DC         8        // strapping: high-Z load, CS-gated. Safe.
// TFT RST -> EN (chip reset), no GPIO.
#define TFT_ROTATION       0        // 0 = portrait 240x320 (matches render). 1/3 = landscape.
#define OLED_W             128
#define OLED_H             64

// ── CAN (VP230 / SN65HVD230) ──────────────────────────────────────────────────
#define PIN_CAN_TX         7        // add 10 kΩ pull-up to 3V3 (recessive at boot)
#define PIN_CAN_RX         20       // UART0-RX pin, pure input at boot. Safe.

// ── WS2812 revmeter / shift-light ─────────────────────────────────────────────
#define PIN_WS2812_DIN     10
#define WS2812_COUNT       8

// ── Buttons (INPUT_PULLUP, non-strapping — safe to pull low at boot) ──────────
// On GPIO5/6 (swapped with I²C). Route both ground legs to the GND rail.
#define PIN_BTN_LEFT       5        // nav: cycle slides / long-press = recovery
#define PIN_BTN_RIGHT      6        // act: displays on-off / record start-stop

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

// ── FreeRTOS task priorities (single-core C3; higher = more urgent) ───────────
#define PRIO_CAN           5
#define PRIO_IMU           4
#define PRIO_INPUT         4
#define PRIO_RENDER        2
#define PRIO_REVLED        2

// ── Firmware identity ─────────────────────────────────────────────────────────
#define FW_NAME            "Brio Gauge"
#define FW_VERSION         "0.1.0-dev"
