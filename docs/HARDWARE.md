# Hardware

MCU: **ESP32-C3 SuperMini** (built-in USB Serial/JTAG on GPIO18/19, so UART0 pins are
free for I/O). Everything runs at **3.3 V logic** — the C3 is **not 5 V tolerant**.

## Pinout (as wired)

Source of truth: [`Dev/include/config.h`](../Dev/include/config.h) and the TFT_eSPI flags in
[`Dev/platformio.ini`](../Dev/platformio.ini). Every pin is chosen to be **boot-safe**. The
C3's three strapping pins — GPIO2, GPIO8, GPIO9 — only carry roles whose idle state already
satisfies the boot requirement, so nothing that could be pulled low at power-on (a bus line
or a button) sits on them.

| Signal | GPIO | Notes |
|---|---|---|
| I²C SCL | 0 | GY-521 + GY-BMEP280 (+ reserved ADS1115 header). 4.7 kΩ pull-up → **3.3 V** |
| I²C SDA | 1 | 4.7 kΩ pull-up → 3.3 V |
| TFT MOSI (SDI) | 21 | ILI9341. UART0 TX: the boot ROM's chatter lands here while SCK is idle, so nothing is clocked in |
| TFT SCK | 4 | ILI9341 |
| TFT CS | 2 | **strapping**: idles HIGH = deselected → boot-safe |
| TFT DC | 8 | **strapping**: high-Z display input, CS-gated → boot-safe (onboard LED mirrors it) |
| TFT RST | — | tied to **3V3**; `TFT_RST=-1`, TFT_eSPI sends a software reset in `init()` |
| TFT Backlight | 3 | LEDC PWM, 5 kHz, 8-bit (5 brightness steps). Undriven at reset → dark until the firmware fades it in |
| CAN TXD | 7 | **add 10 kΩ pull-up → 3.3 V** (keeps bus recessive at boot/reset) |
| CAN RXD | 20 | UART0-RX pin — pure input at boot |
| WS2812 DIN | 10 | 8 LEDs. See level-shift note below |
| Button A (big, upper right: moves) | 5 | INPUT_PULLUP, active low, non-strapping — safe to press at boot. `PIN_BTN_LEFT` in config.h (historical name) |
| Button B (small, lower left: does) | 6 | INPUT_PULLUP, active low, non-strapping. `PIN_BTN_RIGHT` (historical name) |
| BOOT | 9 | **left as BOOT only** — never a button/bus, so it can't force download mode |

`I²C_CLOCK = 400 kHz`. IMU `0x68` (or `0x69`), baro `0x76` (or `0x77`); both addresses are probed. Drivers: `Dev/lib/Sensors`.

What each button does is set in firmware (`lib/Shell`), not by the wiring: see [UX_SPEC.md](UX_SPEC.md) → Buttons.
The faceplate button positions are what count; the pin names `LEFT`/`RIGHT` are left over from an earlier layout.

**Backlight / MOSI swap.** The panel's LED and SDI wires were swapped from the original plan
(backlight GPIO21, MOSI GPIO3). GPIO21 is UART0 TX, which the boot ROM holds high for
~0.2 s before any firmware runs; with the backlight there, every power-on flashed the
backlight over a blank white panel. `-D BL_MOSI_SWAPPED=1` in `platformio.ini` selects the
current wiring (leave it 0 for the original), and a `static_assert` in `src/main.cpp`
keeps `config.h` and the TFT_eSPI flags in step. Wiring details:
[WIRING_TFT_LEDS.md](WIRING_TFT_LEDS.md).

## Power

- **12 V from the cigarette-lighter socket**, which the Brio switches with the ignition, so the gauge
  is off (and draws nothing) when the car is off. On the perfboard, the internals of a **12 V car USB
  charger** turn that into the 5 V rail (470 µF bulk + 0.1 µF per IC).
- **3.3 V rail** from the SuperMini's onboard LDO feeds: ESP32-C3, GY-521, GY-BMEP280, VP230,
  TFT (VCC, which also supplies its backlight; see [WIRING_TFT_LEDS.md](WIRING_TFT_LEDS.md)).
- **5 V rail** feeds: the WS2812 strip (through its 1N4007 drop, or a level shifter).
- Keep **WiFi/BT off** (LDO current budget; it's a gauge).

## Component wiring notes

- **TFT (2.8" red ILI9341 board):** wire **VCC = 3.3 V** with 3.3 V logic so the onboard
  level shifter runs at 3.3 V and recognises the C3's logic highs cleanly. If the panel is
  dim/blank at 3.3 V, move **VCC to 5 V** (its regulator + shifter handle it; logic stays
  3.3 V). Keep SPI ≤ 27 MHz. MISO / SD slot / touch layer are unused.
- **WS2812 data level:** at 5 V VDD the DIN threshold is ~3.5 V but the GPIO swings 3.3 V.
  It usually works cold and glitches when the A-pillar gets sun-baked hot (first pixel shows
  wrong colour). Fix with no pin cost: a **series 1N4007** in the LED +5 V feed drops VDD to
  ~4.3 V (threshold ~3.0 V); a Schottky (1N5817, ~0.3 V) is too marginal. A 74AHCT125 level
  shifter is the alternative. Details: [WIRING_TFT_LEDS.md](WIRING_TFT_LEDS.md).
- **LED brightness cap:** the firmware caps the bar in perceived (CIE L*) units, set in SETTINGS →
  DISPLAY → LED BRIGHTNESS: LOW 30 %, MID 45 %, HIGH 60 % (`LED_MAX_PERCEIVED`, the default).
  60 % perceived is about 28 % of the electrical maximum: ~50–100 mA for the bar, ~140 mA at
  most during the startup. LOW and MID draw less.
- **CAN transceiver (VP230 / SN65HVD230):** the onboard 120 Ω termination resistor is
  **removed** — the vehicle bus is already terminated at 60 Ω, and a sniffer/extra node must
  not add termination. Rs pin tied low for 500 kbps.
- **Reserved I²C header:** bring SDA/SCL/3V3/GND to a spare 4-pin header for a future
  **ADS1115** (4-ch I²C ADC) — the drop-in path for an oil-pressure sender + oil-temp / fuel-
  pressure / wideband analog channels when the L15A goes in. No GPIO cost.

## OBD-II hookup (Cat5 twisted pair)

- Blue pair (blue / blue-white): **CAN_H (OBD pin 6)** / **CAN_L (OBD pin 14)** — H and L on
  the same twisted pair. Keep the stub short.
- Separate pair: ground, from the OBD port. Power comes from the cigarette-lighter socket, not the OBD port.

## Bill of materials

| Part | Detail |
|---|---|
| MCU | ESP32-C3 SuperMini (native USB-CDC/JTAG) |
| TFT | 2.8" ILI9341 240×320, SPI (red board) |
| CAN transceiver | VP230 / SN65HVD230 (3.3 V) |
| IMU | GY-521 module (I²C, 0x68). The fitted die reads WHO_AM_I 0x70 = **MPU6500**; the driver accepts 0x68 MPU6050, 0x70 MPU6500, 0x71 MPU9250 and 0x72/0x98 clones. Any mounting angle: calibrated in the car ([CAN_GUIDE.md](CAN_GUIDE.md) → IMU calibration) |
| Ambient sensor | GY-BMEP280 module (I²C, 0x76/0x77). The fitted die is a **BMP280** (chip ID 0x58: temperature + pressure, no humidity). A BME280 (0x60) is also detected, and only then does TEMPS show cabin humidity next to CABIN. Pressure drives the ALTITUDE card and the altitude in GRADE |
| Shift-light | 8× WS2812B |
| Buttons | 2× tactile |
| Power | 12 V cigarette-lighter plug + the internals of a 12 V car USB charger + 470 µF |
| Wiring | Cat5 twisted pair to OBD-II |
| *(future)* | ADS1115 + oil-pressure sender |
