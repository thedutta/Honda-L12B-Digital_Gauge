# Brio Gauge

A custom, 3D-printed **telemetry gauge** for a 2012 Honda Brio (1.2 L L12B, 5MT, on E20):
live OBD-II engine data, an IMU-driven g-force and grade display, an 8-LED rev bar, and
on-device drive recording, built around an **ESP32-C3 SuperMini** and a 2.8" colour TFT.

![Concept render — A-pillar mount, night](Media/Car_Gauge%20v4.png)

> Status: **v1.0.4** (tag `v1.0.4`; versions in [CHANGELOG.md](CHANGELOG.md)). Car, demo and sniffer builds compile and pass the
> browser-sim self-test; first drives on the car are in progress. See
> [docs/RELEASE_v1.0.md](docs/RELEASE_v1.0.md) for what to check and the known limits.

---

## What it does (v1.0)

- **One screen: 2.8" ILI9341 TFT, 320×240 landscape.** Card ("bento") layout in Honda
  interior colours (black, warm greys, red, amber). Presets, cycled with button A:
  - **DYNAMIC** (default): NOTES (only when something is of note) and a four-gauge TEMPS
    strip on top; below, ECONOMY · GRADE · G · BHP · GEAR. No rpm/speed — the LED bar and
    the car's own cluster already show them.
  - **MORE**: DYNAMIC's second slide, holding the cards that ranked out of slide 1.
  - **ENGINE**: one 4×4 table of every live value (rpm, speed, MAP, load, TPS, timing,
    trims, O2, ECT, IAT, volts, λ state, fuel L/h, bhp).
  - **RECORD**: recorder card (start/stop, run clock, run stats) plus G and GEAR.
  - **RETUNE**: placeholder page.
- **Smart ranking.** Every DYNAMIC card is scored live from what the car is doing
  (pushing, cornering, climbing, heat building, cruising). The top card becomes the hero,
  the next two fill the column sized by score, GEAR stays bottom-right, and the rest move
  to MORE. Toggle with A long (stored). Details: [docs/UX_SPEC.md](docs/UX_SPEC.md).
- **Priority-ranked notes (P9 … P0).** Diagnostic rules (coolant, charging, MIL/DTCs with
  code text, fuel trim, knock, thermostat, idle MAP, …) run live; urgent ones take over the
  screen and the LED bar.
- **8× WS2812B rev bar** under the screen: dark below 3000 rpm, then green → yellow (4200)
  → red 8 Hz shift flash; cold-engine teal on LED 8; startup sweep, calm mode, P9 alert.
  Capped at 60 % perceived brightness (the enclosure's light panel diffuses them).
- **IMU (GY-521) and barometer (GY-BMEP280):** friction-circle G with a grip envelope,
  road grade, altitude. Mount at any angle: "up" is levelled from gravity, "forward" is
  learned once from a firm straight brake or pull; both are stored.
- **Derived values:** gear from rpm ÷ speed, speed-density fuel flow and km/L, bhp from
  calculated load, λ state, warm-up and cold-adjusted shift point.
- **Drive recorder:** 10 Hz samples to on-board flash (power-cut safe), run summaries,
  exported over USB to JSON + CSV with `Dev/tools/brio_export.py`.
- **2 buttons + A+B menu:** brightness, IMU levelling, trip reset, recordings, system info.

Engine data comes from the **OBD-II port** (ISO 15765-4 CAN, active Mode 01 polling plus
Mode 03 stored codes). The gauge runs off a switched 12 V ignition feed through an
automotive USB charger.

---

## Hardware and pin map (as wired)

ESP32-C3 SuperMini, 3.3 V logic. Source of truth: [`Dev/include/config.h`](Dev/include/config.h)
and [`Dev/platformio.ini`](Dev/platformio.ini).

| Signal | GPIO | Notes |
|---|---|---|
| TFT SCK | 4 | ILI9341, SPI at 27 MHz |
| TFT MOSI (SDI) | **21** | swapped with the backlight (`BL_MOSI_SWAPPED=1`), see below |
| TFT backlight (LED) | **3** | LEDC PWM, 5 kHz, 5 brightness steps |
| TFT CS | 2 | strapping pin, idles high: boot-safe |
| TFT DC | 8 | strapping pin, CS-gated: boot-safe |
| TFT RST | — | tied to 3V3; `TFT_RST=-1`, software reset in `tft.init()` |
| I²C SDA / SCL | 1 / 0 | 400 kHz. IMU 0x68/0x69, baro 0x76/0x77 (both probed) |
| CAN TX / RX | 7 / 20 | VP230 (SN65HVD230). 10 kΩ pull-up on TX |
| WS2812 DIN | 10 | 8 LEDs, 330 Ω series |
| Button A (nav) / B (act) | 5 / 6 | `INPUT_PULLUP`, active low, to GND |
| BOOT | 9 | left unconnected |

**Why MOSI and the backlight are swapped:** GPIO21 is UART0 TX, which the boot ROM drives
high for ~0.2 s before any firmware runs. With the backlight on GPIO21 that lit the
backlight over the blank white panel at every power-on. On GPIO3 the backlight stays dark
until the firmware fades it in. `-D BL_MOSI_SWAPPED=1` in `platformio.ini` selects this
wiring, and a `static_assert` in `src/main.cpp` stops the build if `config.h` and the
TFT_eSPI flags disagree. Details: [docs/WIRING_TFT_LEDS.md](docs/WIRING_TFT_LEDS.md).

Parts: ESP32-C3 SuperMini, 2.8" ILI9341 SPI (red board), VP230 CAN transceiver,
GY-521 (the fitted die reads WHO_AM_I 0x70 = MPU6500; the driver also accepts MPU6050 and
clones), GY-BMEP280 (the fitted die is a BMP280: temperature and pressure, no humidity),
8× WS2812B, 2 tactile buttons, automotive USB charger. Full BOM and power notes:
[docs/HARDWARE.md](docs/HARDWARE.md).

---

## Build and flash

Requires [PlatformIO](https://platformio.org/) (the VS Code extension is easiest). From `Dev/`:

| Env | What it is |
|---|---|
| `brio_gauge` | The gauge firmware (car) |
| `demo` | Same firmware with a scripted 106 s demo drive instead of CAN/I²C (bench, no car) |
| `sniffer` | CAN diagnostic tool: listen-only sniffer + supported-PID scan over USB-CDC |

```bash
cd Dev
pio run -e brio_gauge -t upload      # build + flash the gauge
pio run -e demo -t upload            # bench demo
pio run -e sniffer -t upload         # CAN tool (docs/CAN_GUIDE.md)
pio device monitor                   # 115200 baud, native USB-CDC
```

**Release image (no PlatformIO build needed):** `Dev/release/brio_gauge_v1.0.4_factory.bin`
is bootloader + partition table + app in one file, flashed at 0x0:

```bash
cd Dev
python -m esptool --chip esp32c3 write_flash 0x0 release/brio_gauge_v1.0.4_factory.bin
```

- Use PlatformIO's Python (`~/.platformio/penv/Scripts/python.exe` on Windows) if esptool
  isn't installed elsewhere.
- `brio_gauge_v1.0.4_app.bin` is the app alone, at 0x10000. Reflashing the app never erases
  recorded runs. Checksums: `Dev/release/SHA256SUMS.txt`.
- Rebuild the release files with `python tools/make_release.py` (from `Dev/`).
- First boot formats the recording partition: a few seconds of black screen, once.

---

## Exporting recordings

Plug the gauge into a PC over USB-C (it keeps running), close any serial monitor, then
from `Dev/`:

```bash
pip install pyserial
python tools/brio_export.py list
python tools/brio_export.py export        # new runs → ./brio_runs/  (rNNNN.json, .csv, .bin)
python tools/brio_export.py delete 7
```

The port is found automatically (`--port COM7` to force it); every transfer is CRC-checked.
Format and protocol: [docs/RECORDING.md](docs/RECORDING.md).

---

## Repository layout

```
Brio_Gauge/
├── Dev/                     PlatformIO firmware project (see Dev/README.md)
│   ├── platformio.ini       envs: brio_gauge, demo, sniffer
│   ├── partitions.csv       app0 2.5 MB + littlefs 1.375 MB (recordings)
│   ├── include/             config.h (pins), vehicle_profile.h (car), theme.h (look), fonts/
│   ├── lib/                 one module per folder (Ui, Insights, RevLed, Obd, …)
│   ├── src/main.cpp         tasks, button handling, menu actions
│   ├── tools/               brio_export.py, make_release.py, make_vlw.py, patch_tft_espi.py
│   ├── release/             v1.0.4 flash images + SHA256SUMS.txt
│   └── sim/                 browser simulator (transpiled firmware) + self-test
├── docs/                    design, wiring and reference docs (index below)
├── CAD/                     enclosure, faceplate, housing (STEP/STL/3MF), previews
└── Media/                   renders, mockups
```

## Docs index

| Doc | What's in it |
|---|---|
| [docs/RELEASE_v1.0.md](docs/RELEASE_v1.0.md) | v1.0.0 release report: flashing, features, fixes, first-drive checklist, known limits |
| [docs/UX_SPEC.md](docs/UX_SPEC.md) | Screen, presets, smart ranking, priority ladder, LED bar, buttons, menu, state machine |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Firmware modules, tasks, data flow, configuration split, build notes |
| [docs/HARDWARE.md](docs/HARDWARE.md) | Pinout rationale, power, component notes, BOM |
| [docs/WIRING.md](docs/WIRING.md) | Protoboard soldering reference (by GPIO and by physical side) |
| [docs/WIRING_TFT_LEDS.md](docs/WIRING_TFT_LEDS.md) | TFT and WS2812B wiring, backlight/MOSI swap, first power-on check |
| [docs/CAN_GUIDE.md](docs/CAN_GUIDE.md) | Confirming the bus, the sniffer, PIDs used, first drive with the live gauge |
| [docs/RECORDING.md](docs/RECORDING.md) | Drive recorder: file format, power-cut safety, USB export protocol |
| [docs/LED_COLOR.md](docs/LED_COLOR.md) | WS2812B white balance, perceptual brightness ramp, startup fade research |
| [docs/DIAGNOSTIC_BRIEF.md](docs/DIAGNOSTIC_BRIEF.md) | Brief for the next task: low fuel-economy diagnosis over OBD |

---

## Key design choices

- **Swap-proof by construction.** The car is due an L-series engine swap, new wheels and
  tyres. Every car-specific constant — redline, rev-bar bands, gear ratios, tyre size,
  traction limit, torque curve, fuel model, health thresholds — lives in
  [`vehicle_profile.h`](Dev/include/vehicle_profile.h). The swap is a config edit.
- **Boot-safe pinout.** The ESP32-C3's strapping pins (GPIO2/8/9) only carry roles whose
  idle state already satisfies the boot requirement (TFT CS/DC, BOOT). No bus or button
  that could be pulled low at power-on sits on a strapping pin, and the backlight is off
  a pin the boot ROM drives. See [docs/HARDWARE.md](docs/HARDWARE.md).
- **Never lies.** Stale ECU or IMU data dims its cards instead of freezing; gear, rpm and
  fuel are never shown stale; a hung loop is reset by the watchdog.
- **Responsive on a single core.** Buttons are interrupt-driven and abort the frame in
  flight; the LED bar has its own 60 Hz task; OBD polling and flash writes run in their own
  tasks so a slow ECU or flash burst never stalls the screen.

---

## License

MIT — see [LICENSE](LICENSE). Change it if you'd prefer something else; it's your project.
