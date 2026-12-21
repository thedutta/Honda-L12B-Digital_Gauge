# Wiring: TFT screen + WS2812B bar (the last two)

Everything else is already on the board: buttons A (big) / B (small) on GPIO5/6 (pull-up in software, active low), CAN CTX/CRX on GPIO7/20, I²C SCL/SDA on GPIO0/1. This sheet is just the
display and the LED bar. Pin numbers match [`config.h`](../Dev/include/config.h) and
[`platformio.ini`](../Dev/platformio.ini). **Match by the GPIO number printed on the SuperMini,
not by physical position.**

Rails available: **5V** (from the car USB charger board) and **3V3** (from the SuperMini's
own regulator).

---

## 1. TFT: 2.8" red ILI9341 SPI board (no touch used)

### Header pins, left to right on the board (14-pin header)

| TFT pin | Goes to | Notes |
|---|---|---|
| **VCC** | **3V3** | See "Which rail" below. |
| **GND** | GND | |
| **CS** | **GPIO2** | Strapping pin, but it idles high (deselected), so boot is safe. |
| **RESET** | **3V3**, or see "RESET and 5V" below | Held high. Firmware has `TFT_RST=-1` and sends a software reset at every boot. Don't use GPIO9, the only free GPIO: it's the BOOT pin, and the panel's reset circuit can pull it low at power-on so the ESP starts in download mode. |
| **DC / RS** | **GPIO8** | Strapping pin + the onboard blue LED; boot-safe because CS gates it. |
| **SDI (MOSI)** | **GPIO21** | Swapped with LED; see "No white flash" below. |
| **SCK** | **GPIO4** | |
| **LED** | **GPIO3** | Backlight PWM (5 kHz). Read the check below first. |
| **SDO (MISO)** | — leave open | The firmware never reads the panel. |
| T_CLK, T_DIN, T_DO, T_IRQ | — leave open | Touch layer unused. |
| **T_CS** | **3V3** | Optional; keeps the touch chip deselected and quiet. |
| SD_* (side header) | — leave open | |

```
TFT                SuperMini
VCC   ───────────  3V3
GND   ───────────  GND
CS    ───────────  GPIO2
RESET ───────────  3V3
DC    ───────────  GPIO8
SDI   ───────────  GPIO21
SCK   ───────────  GPIO4
LED   ───────────  GPIO3
T_CS  ───────────  3V3   (optional)
```

### RESET and 5V
Don't wire RESET straight to 5V unless step 1 below says it's safe. The ILI9341 is a 3.3 V chip (inputs are rated to about 3.8 V). Many red boards connect their header pins straight to it, so 5 V on RESET can damage the panel. With the board powered and RESET disconnected, measure RESET to GND:
1. **About 5 V:** the board pulls RESET up to 5 V itself, so its RESET input already takes 5 V. Tie it to 5V, or just leave it open.
2. **About 3.3 V:** there's an onboard pull-up. **Leave RESET unconnected.** Nothing to solder.
3. **0 V or wandering:** use a divider from the 5V pad, which is easy to reach: **5V → 10 kΩ → RESET → 22 kΩ → GND** (about 3.4 V).

### Which rail for VCC
- **Start on 3V3.** The board's logic pins then sit at the same 3.3 V as the ESP, so the
  ESP's highs are read cleanly, whatever the board has between the header and the panel.
- **Current budget on the ESP's 3V3 regulator** (WiFi/BT off):

  | Load | Current |
  |---|---|
  | ESP32-C3 | ~25 mA |
  | TFT logic | ~10 mA |
  | Backlight, full | ~60–80 mA |
  | VP230 | ~10 mA |
  | GY-521 + GY-BMEP280 | ~5 mA |
  | **Total** | **~130 mA** |

  The SuperMini's regulator is rated about 500 mA, and the heat is around 0.2 W. It's fine.
- **If the screen is dim or the backlight barely lights on 3V3**, move **VCC to 5V** and change
  nothing else. The board's own regulator makes 3.3 V for the panel.
- **Jumper J1** (a pair of pads near the regulator, if your board has them): leave it **open**.
  Bridging it bypasses the regulator, and after that the board must **never** see 5 V.

### Backlight check (before you solder LED to GPIO3)
A GPIO can safely source about 20 mA. The backlight needs 60–80 mA.

1. Look next to the LED pin for a small 3-legged SOT-23 part (often marked **J3Y**, an S8050
   transistor). Most of these red boards have it. Then the LED pin only feeds that
   transistor's base, a few mA, and **GPIO3 straight to LED is correct.**
2. To confirm, power the board, put a multimeter (mA range) between **3V3 and LED**, and read
   it. Under ~10 mA: wire it direct. Over ~20 mA: there's no transistor, so add one. The pin
   then feeds the backlight directly, so it needs a high-side switch:
   - **Driver:** an NPN (2N3904/S8050) takes GPIO3 through a 1 kΩ base resistor; its
     emitter goes to GND.
   - **Switch:** its collector pulls the gate of a P-MOSFET (AO3401) low; a 10 kΩ resistor
     pulls the gate up to the rail.
   - **Connections:** the MOSFET's source goes to the rail and its drain to the LED pin.
   - **Firmware:** this inverts nothing (GPIO high = on).

### No white flash at power-on: why LED and SDI are swapped
The original plan had the backlight on GPIO21 and MOSI on GPIO3. GPIO21 is also the
ESP32-C3's UART0 TX. For the first ~0.2 s after power-on, before any firmware runs, the
boot ROM holds it **high**, which turned the backlight on over a panel that hadn't been
initialised yet: a white flash. Firmware can't reach that phase, so the fix was to trade two
of the screen's own wires. **This is how the gauge is wired now**, and the tables above
already show it:

| TFT pin | Original | Now |
|---|---|---|
| **LED** (backlight) | GPIO21 | **GPIO3** |
| **SDI (MOSI)** | GPIO3 | **GPIO21** |

The build selects it with `-D BL_MOSI_SWAPPED=1` in `Dev/platformio.ini` (set to 0 only for
a board still wired the original way). `config.h` derives both pins from that flag, and a
`static_assert` in `src/main.cpp` stops the build if the TFT_eSPI `TFT_MOSI` flag disagrees.
The firmware also drives the backlight pin low before `setup()`, keeps it off until the
first splash frame is drawn, then fades it in over 250 ms.
- **Why GPIO3:** it's not a strapping pin and is undriven at reset, so the backlight stays dark until the firmware fades it in.
- **Why MOSI can take GPIO21:** the ROM's boot chatter lands on the data line while SCK is idle, so nothing is clocked into the panel. The firmware software-resets the panel anyway.
- **Why not the other screen wires:** CS (GPIO2) and DC (GPIO8) are strapping pins, and DC also shares the onboard LED. SCK would clock junk into the panel.
- **If a faint glow remains** before the splash: add a 100 kΩ resistor from the LED wire to GND.

### SPI notes
- The firmware runs SPI at 27 MHz. Keep the five SPI/control wires **under ~15 cm** and
  bundled with a GND wire.
- If you see speckles or shifted colours, drop `SPI_FREQUENCY` to `20000000` in
  `platformio.ini`.

---

## 2. WS2812B bar (8 LEDs)

### Power: 5V only
Run the strip from **5V, never from the ESP's 3V3**:
- Blue and green need about 3.0–3.4 V across them, plus the driver's own headroom, so at
  3.3 V they sag and colours go wrong.
- The bar would also load the ESP's regulator.

How much 5V current to expect:
- **Normally ~50–100 mA, ~140 mA peak.** The firmware caps brightness in perceived (CIE L*)
  units: SETTINGS → DISPLAY → LED BRIGHTNESS is LOW 30 %, MID 45 % or HIGH 60 %
  (`LED_MAX_PERCEIVED` 0.60, the default). 60 % perceived is about 28 % of the electrical
  maximum, so 8 LEDs at full white under the cap would draw about 135 mA plus the chips' own
  ~1 mA each. The startup's white runs at 80 % of the cap, so less than that.
- **Firmware fault ceiling: 480 mA.** That's 8 × 60 mA, with all LEDs full white uncapped.
  Size the wire and the charger for it.

### The data-level problem (3.3 V data into a 5 V LED)
At 5 V supply, the WS2812B wants a data "high" of at least **0.7 × VDD = 3.5 V**. The C3 gives
3.3 V. It often works on the bench, then glitches when hot (the first LED shows the wrong colour,
and the error ripples down the bar). Pick one fix:

| Option | How | Verdict |
|---|---|---|
| **A. Diode in the strip's 5V feed** (no new chip) | A **1N4007** (or 1N4001) in series with the strip's +5V, stripe toward the LEDs. It drops about 0.7 V, so the strip runs at ~4.3 V and wants ≥ 3.0 V: 3.3 V data is clearly a high. | **Recommended.** One part, nothing to configure. 4.3 V is inside the WS2812B's range, and the colour tuning in `docs/LED_COLOR.md` already assumes ~4.4 V. A Schottky (1N5817) only drops ~0.3 V, which is too marginal. |
| B. Level shifter | **74AHCT125** (or SN74AHCT1G125) on 5V: GPIO10 → its input, its output → 330 Ω → DIN. Tie its OE pin to GND. | Best signal. Use it if you have one. Then skip the diode. |
| C. Nothing | Direct | Don't. It's the hot-car failure. |

### Connections (option A)
```
5V ──►|── 1N4007 ──┬──────────── strip +5V / VDD
                   │
                 470 µF (+ to this side)   + 100 nF ceramic, both at the strip
                   │
GND ───────────────┴──────────── strip GND     (same GND as the ESP)

GPIO10 ──── 330 Ω ───────────── strip DIN      (resistor at the strip end)
```

| Strip pad | Goes to |
|---|---|
| **+5V / VDD** | 5V through the 1N4007 (option A) or straight to 5V (option B) |
| **GND** | GND, common with the ESP |
| **DIN** | GPIO10 through **330 Ω**, mounted close to the first LED |
| **DOUT** (far end) | — leave open |

Rules that keep it reliable:
- **Arrow direction:** the strip's printed arrows must point away from DIN.
- **Ground wire:** run GND right next to the data wire (twist them if the run is longer than
  10 cm). The data signal returns through that ground.
- **Capacitor:** 470 µF electrolytic, at least 6.3 V, across +5V/GND at the strip. Optional
  but cheap: 100 nF ceramic across the same pins. A 1000 µF capacitor also works, but it's
  more than 8 LEDs need.
- **Power order:** never feed the strip data while its 5V is off. Both come from the same
  ignition-switched charger, so they power up together.

---

## 3. First power-on check
1. Flash the demo: `pio run -e demo -t upload` (from `Dev/`).
2. **Within 1 s:** the LEDs do a rev blip (green → yellow → red flash across the bar and back
   down), then a warm white fades in and out on all 8. The screen stays dark (no white flash),
   then ramps up with the "dutta" particle splash, which lasts 4.5 s. On the very first boot the
   recording storage is formatted first: a few seconds of black screen, once. If AUTO START GAUGE
   is OFF, the gauge stays dark instead: press either button to light it for 30 s.
3. Then the gauge cycles through the demo drive. Check:

| Check | If it's wrong |
|---|---|
| Text edges look smooth, not boxy | Report back. The glyph blend reads pixels from the sprite, which has never run on the real panel. |
| No speckles or shifted colours on the screen | Lower `SPI_FREQUENCY`. |
| The bar's first LED matches the rest, even after 10 min in the sun | Data level: fit option A or B. |
| No white flash at power-on; backlight steady after the fade-in | A flash means `BL_MOSI_SWAPPED` doesn't match the wiring (the build would also fail if config.h and the TFT flags disagree). Unsteady or dim: do the backlight check in section 1. |
| All 8 LEDs show red, green, blue, white | Send `ledtest` over the USB serial monitor: 8 s of each colour, whatever the ECU state. |
| The image is upside down | Set `TFT_ROTATION` to `3` in `config.h`. |
