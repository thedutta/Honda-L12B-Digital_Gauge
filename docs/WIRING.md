# Wiring — protoboard soldering reference

The single bench reference for soldering the Brio Gauge. Pin functions match
[`config.h`](../Dev/include/config.h); rationale is in [HARDWARE.md](HARDWARE.md).

> ⚠️ **Match by GPIO number, not physical position.** ESP32-C3 SuperMini clones vary in
> pin order between manufacturers. The GPIO numbers are printed on the board silkscreen —
> **trust those.** The physical side tables below assume the common reference layout; verify
> against your board before soldering.

---

## Master connection table (authoritative — by GPIO)

Every pin is verified boot-safe: nothing that can be pulled low at power-on sits on a
strapping pin (GPIO2/8/9), and CAN TX idles recessive.

| GPIO | Connects to | Device | Function check |
|---|---|---|---|
| **0** | SDA | OLED + MPU6500 (+ future ADS1115) | general GPIO (ADC1), not strapping — I²C data, pull-up→3V3 ✓ |
| **1** | SCL | OLED + MPU6500 (+ future ADS1115) | general GPIO (ADC1), not strapping — I²C clock, pull-up→3V3 ✓ |
| **3** | MOSI | TFT (ILI9341) | general GPIO (ADC1) — SPI data ✓ |
| **4** | SCK | TFT | general GPIO (ADC1) — SPI clock ✓ |
| **2** | CS | TFT | **strapping** — idles HIGH = deselected → boot-safe ✓ |
| **8** | DC/RS | TFT | **strapping + onboard LED** — high-Z, CS-gated, boot-high ✓ |
| **7** | CTX (D/TXD-in) | VP230 CAN | general GPIO — **+10 kΩ→3V3** keeps bus recessive at boot ✓ |
| **20** | CRX (R/RXD-out) | VP230 CAN | UART0-RX — input at boot ✓ |
| **10** | DIN | WS2812 NeoPixel | general GPIO — data out ✓ |
| **5** | leg → GND | Button LEFT (nav) | general GPIO (ADC2), **not strapping** — INPUT_PULLUP ✓ |
| **6** | leg → GND | Button RIGHT (act) | general GPIO, not strapping — INPUT_PULLUP ✓ |
| **21** | LED/BLK | TFT backlight | UART0-TX — LEDC PWM (brief harmless boot-log flicker) ✓ |
| **9** | — | **BOOT — leave unconnected** | strapping/boot-select — never wire ✓ |
| **EN** | RST | TFT **and** OLED reset | chip reset — both display resets tie here ✓ |
| — | — | GPIO18/19 | **native USB D-/D+** — used internally, not on headers ✓ |

Power: **3V3** → OLED, MPU6500, VP230, TFT logic (VCC=3V3, →5V if dim). **5V** → WS2812,
TFT backlight. **One common GND** for everything incl. the charger 5V return and OBD ground.

---

## Physical layout — board as you'll hold it for soldering

**Orientation: component/button side facing UP, USB-C connector at the BOTTOM edge.**

```
                LEFT                              RIGHT
        ┌──────────────────────────────────────────────────┐
  IO20  ●  CAN RXD  (VP230 CRX/R)     TFT SCK           ●  IO4
  IO21  ●  TFT Backlight (PWM)        TFT MOSI          ●  IO3
  IO10  ●  WS2812 DIN                 TFT CS            ●  IO2
  IO9   ●  BOOT — leave unconnected   I²C SCL           ●  IO1
  IO8   ●  TFT DC/RS                  I²C SDA           ●  IO0
  IO7   ●  CAN TXD (+10kΩ→3V3)        3V3 rail          ●  3V3
  IO6   ●  Button RIGHT →GND          GND (common)      ●  GND
  IO5   ●  Button LEFT  →GND          5V rail           ●  5V
        └───────────────────────┐   ┌──────────────────┘
                                 │USB│
                                 └───┘

  The right column now reads SCL · SDA · 3V3 · GND · 5V — a contiguous I²C+power
  block, so each I²C device (OLED, MPU6500) is a clean 4-wire drop next to power.
```

### LEFT side (top → bottom)

| # | Pin | Connects to |
|---|---|---|
| 1 | IO20 | CAN **RXD** ← VP230 CRX (R) |
| 2 | IO21 | TFT **backlight** (LEDC PWM) |
| 3 | IO10 | WS2812 **DIN** (via 330 Ω series) |
| 4 | IO9 | **BOOT — leave unconnected** |
| 5 | IO8 | TFT **DC/RS** |
| 6 | IO7 | CAN **TXD** → VP230 CTX (D) · **+10 kΩ to 3V3** |
| 7 | IO6 | **Button RIGHT** (other leg → GND rail) |
| 8 | IO5 | **Button LEFT** (other leg → GND rail) |

### RIGHT side (top → bottom)

| # | Pin | Connects to |
|---|---|---|
| 1 | IO4 | TFT **SCK** |
| 2 | IO3 | TFT **MOSI** |
| 3 | IO2 | TFT **CS** |
| 4 | IO1 | I²C **SCL** (OLED + MPU6500) |
| 5 | IO0 | I²C **SDA** (OLED + MPU6500) |
| 6 | 3V3 | **3.3 V rail** → OLED, MPU6500, VP230, TFT VCC |
| 7 | GND | **common ground** |
| 8 | 5V | **5 V rail** → WS2812, TFT backlight |

> Note: if your board's silkscreen order differs, re-map by GPIO number — the connections
> above are keyed to GPIO, which is what's printed on the board.

---

## Per-device wiring

**Buttons (active-low, internal pull-up):**
```
Button LEFT:   leg A → IO5    leg B → GND
Button RIGHT:  leg A → IO6    leg B → GND
```
`pinMode(pin, INPUT_PULLUP)` → HIGH idle, LOW pressed. No external resistor.
(Optional 100 nF across each button's legs; also debounced in software.)

**WS2812 NeoPixel (8 LEDs):**
```
DIN  → IO10   (330–470 Ω in series at the first LED)
VCC  → 5V     (via cuttable jumper — allows a 1N5817 Schottky drop to ~4.4 V later)
GND  → GND    (common with ESP)
```
Add ~1000 µF across VCC/GND at the strip.

**VP230 (SN65HVD230) CAN transceiver:**
```
IO7  → CTX / D / TXD    (ESP TX drives transceiver data-in)   + 10 kΩ → 3V3
IO20 ← CRX / R / RXD    (transceiver data-out → ESP RX)
3V3  → VCC
GND  → GND
CANH → OBD-II pin 6
CANL → OBD-II pin 14
Rs   → GND              (high-speed mode; often hardwired on the module)
```
Direction check: ESP **TX(IO7) → transceiver D**; transceiver **R → ESP RX(IO20)**.
Onboard 120 Ω terminator stays **removed** (vehicle bus is already 60 Ω).

---

Sources: [espboards.dev — ESP32-C3 Super Mini](https://www.espboards.dev/esp32/esp32-c3-super-mini/),
[Last Minute Engineers pinout](https://lastminuteengineers.com/esp32-c3-super-mini-pinout-reference/),
[StudioPieters pinout guide](https://www.studiopieters.nl/esp32-c3-super-mini-pinout/).
