# Hardware

MCU: **ESP32-C3 SuperMini** (built-in USB Serial/JTAG on GPIO18/19, so UART0 pins are
free for I/O). Everything runs at **3.3 V logic** — the C3 is **not 5 V tolerant**.

## Pinout (locked)

Every pin is chosen to be **boot-safe**. The C3's three strapping pins — GPIO2, GPIO8,
GPIO9 — only carry roles whose idle state already satisfies the boot requirement, so
nothing that could be pulled low at power-on (a bus line or a button) sits on them.

| Signal | GPIO | Notes |
|---|---|---|
| I²C SCL / SDA | 0 / 1 | OLED + MPU6500 (+ reserved ADS1115 header). 4.7 kΩ pull-up → **3.3 V** |
| I²C SCL | 1 | 4.7 kΩ pull-up → 3.3 V |
| TFT MOSI | 3 | ILI9341 |
| TFT SCK | 4 | ILI9341 |
| TFT CS | 2 | **strapping**: idles HIGH = deselected → boot-safe |
| TFT DC | 8 | **strapping**: high-Z display input, CS-gated → boot-safe (onboard LED mirrors it) |
| TFT RST | EN | tied to chip reset — no GPIO cost |
| TFT Backlight | 21 | LEDC PWM (configurable brightness). Brief boot-log flicker, harmless |
| CAN TXD | 7 | **add 10 kΩ pull-up → 3.3 V** (keeps bus recessive at boot/reset) |
| CAN RXD | 20 | UART0-RX pin — pure input at boot |
| WS2812 DIN | 10 | 8 LEDs. See level-shift note below |
| Button LEFT (nav) | 5 | INPUT_PULLUP, non-strapping — safe to press at boot |
| Button RIGHT (act) | 6 | INPUT_PULLUP, non-strapping |
| BOOT | 9 | **left as BOOT only** — never a button/bus, so it can't force download mode |

`I²C_CLOCK = 400 kHz`. IMU `0x68` (or `0x69`), baro `0x76` (or `0x77`); both addresses are probed. Drivers: `Dev/lib/Sensors`.

## Power

- Switched **12 V ignition** feed (fused in the car's fuse box) → an **automotive-grade
  USB charger board** → 5 V rail on the perfboard (470 µF bulk + 0.1 µF per IC).
- **3.3 V rail** from the SuperMini's onboard LDO feeds: ESP32-C3, OLED, MPU6500, VP230.
- **5 V rail** feeds: WS2812 strip, TFT backlight.
- Keep **WiFi/BT off** (LDO current budget; it's a gauge).

## Component wiring notes

- **TFT (2.8" red ILI9341 board):** wire **VCC = 3.3 V** with 3.3 V logic so the onboard
  level shifter runs at 3.3 V and recognises the C3's logic highs cleanly. If the panel is
  dim/blank at 3.3 V, move **VCC to 5 V** (its regulator + shifter handle it; logic stays
  3.3 V). Keep SPI ≤ 27 MHz. MISO / SD slot / touch layer are unused.
- **WS2812 data level:** at 5 V VDD the DIN threshold is ~3.5 V but the GPIO swings 3.3 V.
  It usually works cold and glitches when the A-pillar gets sun-baked hot (first pixel shows
  wrong colour). Insurance with no pin cost: a **series Schottky (1N5817)** in the LED +5 V
  feed drops VDD to ~4.4 V (threshold ~3.1 V). Wire the +5 V feed as a **cuttable jumper**
  so the diode can be inserted later if needed.
- **CAN transceiver (VP230 / SN65HVD230):** the onboard 120 Ω termination resistor is
  **removed** — the vehicle bus is already terminated at 60 Ω, and a sniffer/extra node must
  not add termination. Rs pin tied low for 500 kbps.
- **Reserved I²C header:** bring SDA/SCL/3V3/GND to a spare 4-pin header for a future
  **ADS1115** (4-ch I²C ADC) — the drop-in path for an oil-pressure sender + oil-temp / fuel-
  pressure / wideband analog channels when the L15A goes in. No GPIO cost.

## OBD-II hookup (Cat5 twisted pair)

- Blue pair (blue / blue-white): **CAN_H (OBD pin 6)** / **CAN_L (OBD pin 14)** — H and L on
  the same twisted pair. Keep the stub short.
- Separate pairs: switched 12 V ignition, and chassis ground.

## Bill of materials

| Part | Detail |
|---|---|
| MCU | ESP32-C3 SuperMini (native USB-CDC/JTAG) |
| OLED | 2.42" SSD1309, I²C |
| TFT | 2.8" ILI9341 240×320, SPI (red board) |
| CAN transceiver | VP230 / SN65HVD230 (3.3 V) |
| IMU | GY-521 (MPU6050 family; clones read WHO_AM_I 0x68/0x70/0x72/0x98, all handled) (I²C, 0x68) |
| Ambient sensor | GY-BMEP280: chip ID 0x58 = BMP280 (temp/pressure), 0x60 = BME280 (+humidity); detected at boot (I²C, 0x76/0x77) |
| Shift-light | 8× WS2812B |
| Buttons | 2× tactile |
| Power | automotive USB charger board + 470 µF |
| Wiring | Cat5 twisted pair to OBD-II |
| *(future)* | ADS1115 + oil-pressure sender |
