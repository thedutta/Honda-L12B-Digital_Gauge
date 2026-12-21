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
| **0** | SCL | IMU + baro (+ future ADS1115) | general GPIO (ADC1), not strapping — I²C clock, pull-up→3V3 ✓ |
| **1** | SDA | IMU + baro (+ future ADS1115) | general GPIO (ADC1), not strapping — I²C data, pull-up→3V3 ✓ |
| **3** | LED/BLK | TFT backlight | general GPIO (ADC1), not strapping, undriven at reset — LEDC PWM, dark until the firmware fades it in ✓ |
| **4** | SCK | TFT | general GPIO (ADC1) — SPI clock ✓ |
| **2** | CS | TFT | **strapping** — idles HIGH = deselected → boot-safe ✓ |
| **8** | DC/RS | TFT | **strapping + onboard LED** — high-Z, CS-gated, boot-high ✓ |
| **7** | CTX (D/TXD-in) | VP230 CAN | general GPIO — **+10 kΩ→3V3** keeps bus recessive at boot ✓ |
| **20** | CRX (R/RXD-out) | VP230 CAN | UART0-RX — input at boot ✓ |
| **10** | DIN | WS2812 NeoPixel | general GPIO — data out ✓ |
| **5** | leg → GND | Button A (big, upper right) | general GPIO (ADC2), **not strapping** — INPUT_PULLUP ✓ |
| **6** | leg → GND | Button B (small, lower left) | general GPIO, not strapping — INPUT_PULLUP ✓ |
| **21** | SDI/MOSI | TFT (ILI9341) | UART0-TX — SPI data; the ROM's boot chatter lands here while SCK is idle, so nothing is clocked in ✓ |
| **9** | — | **BOOT — leave unconnected** | strapping/boot-select — never wire ✓ |
| **3V3** | RST | TFT reset | held high; firmware sends a software reset (EN pad was hard to reach) ✓ |
| — | — | GPIO18/19 | **native USB D-/D+** — used internally, not on headers ✓ |

Power: **3V3** → GY-521, GY-BMEP280, VP230, TFT VCC (→5V if dim; the backlight runs off VCC).
**5V** → WS2812 (via its 1N4007). **One common GND** for everything incl. the charger 5V return
and OBD ground.

> **TFT LED and SDI are swapped** relative to the original plan (backlight was GPIO21, MOSI
> GPIO3). This removes the white flash at power-on; the build selects it with
> `-D BL_MOSI_SWAPPED=1` in `Dev/platformio.ini`. Why: [WIRING_TFT_LEDS.md](WIRING_TFT_LEDS.md).

---

## Physical layout — board as you'll hold it for soldering

**Orientation: component/button side facing UP, USB-C connector at the BOTTOM edge.**

```
                LEFT                              RIGHT
        ┌──────────────────────────────────────────────────┐
  IO20  ●  CAN RXD  (VP230 CRX/R)     TFT SCK           ●  IO4
  IO21  ●  TFT MOSI (SDI)             TFT Backlight     ●  IO3
  IO10  ●  WS2812 DIN                 TFT CS            ●  IO2
  IO9   ●  BOOT — leave unconnected   I²C SDA           ●  IO1
  IO8   ●  TFT DC/RS                  I²C SCL           ●  IO0
  IO7   ●  CAN TXD (+10kΩ→3V3)        3V3 rail          ●  3V3
  IO6   ●  Button B (small) →GND      GND (common)      ●  GND
  IO5   ●  Button A (big) →GND        5V rail           ●  5V
        └───────────────────────┐   ┌──────────────────┘
                                 │USB│
                                 └───┘

  The right column reads SDA · SCL · 3V3 · GND · 5V — a contiguous I²C+power
  block, so each I²C device (GY-521, GY-BMEP280) is a clean 4-wire drop next to power.
```

### LEFT side (top → bottom)

| # | Pin | Connects to |
|---|---|---|
| 1 | IO20 | CAN **RXD** ← VP230 CRX (R) |
| 2 | IO21 | TFT **SDI / MOSI** |
| 3 | IO10 | WS2812 **DIN** (via 330 Ω series) |
| 4 | IO9 | **BOOT — leave unconnected** |
| 5 | IO8 | TFT **DC/RS** |
| 6 | IO7 | CAN **TXD** → VP230 CTX (D) · **+10 kΩ to 3V3** |
| 7 | IO6 | **Button B** (small, lower left on the faceplate; other leg → GND rail) |
| 8 | IO5 | **Button A** (big, upper right on the faceplate; other leg → GND rail) |

### RIGHT side (top → bottom)

| # | Pin | Connects to |
|---|---|---|
| 1 | IO4 | TFT **SCK** |
| 2 | IO3 | TFT **LED / backlight** (LEDC PWM) |
| 3 | IO2 | TFT **CS** |
| 4 | IO1 | I²C **SDA** (IMU + baro) |
| 5 | IO0 | I²C **SCL** (IMU + baro) |
| 6 | 3V3 | **3.3 V rail** → GY-521, GY-BMEP280, VP230, TFT VCC |
| 7 | GND | **common ground** |
| 8 | 5V | **5 V rail** → WS2812 |

> Note: if your board's silkscreen order differs, re-map by GPIO number — the connections
> above are keyed to GPIO, which is what's printed on the board.

---

## Per-device wiring

**Buttons (active-low, internal pull-up):**
```
Button A (big, upper right):   leg 1 → IO5    leg 2 → GND
Button B (small, lower left):  leg 1 → IO6    leg 2 → GND
```
`pinMode(pin, INPUT_PULLUP)` → HIGH idle, LOW pressed. No external resistor.
(Optional 100 nF across each button's legs; the firmware also filters 2 ms glitches and
debounces with a 25 ms leading-edge lockout.) What each button does is firmware, not wiring:
[UX_SPEC.md](UX_SPEC.md) → Buttons. The config.h names `PIN_BTN_LEFT` / `PIN_BTN_RIGHT` are historical.

**TFT (ILI9341, 2.8" red board):**
```
VCC → 3V3   GND → GND   CS → IO2   RESET → 3V3   DC → IO8
SDI → IO21  SCK → IO4   LED → IO3  SDO, touch, SD → open   T_CS → 3V3 (optional)
```
Full details and checks: [WIRING_TFT_LEDS.md](WIRING_TFT_LEDS.md).

**WS2812 NeoPixel (8 LEDs):**
```
DIN  → IO10   (330 Ω in series at the first LED)
VCC  → 5V     (through a 1N4007, stripe toward the LEDs: ~4.3 V, so 3.3 V data reads high)
GND  → GND    (common with ESP)
```
Add 470 µF (+ 100 nF) across VCC/GND at the strip. Details: [WIRING_TFT_LEDS.md](WIRING_TFT_LEDS.md).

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
