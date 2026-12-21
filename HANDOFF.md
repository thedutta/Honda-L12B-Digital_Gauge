# HANDOFF: Brio Gauge context dump

A single place to pick this project up cold: what it is, where everything lives, how to build, flash
and test it, what was decided and why, and the hard-won facts about the car and the hardware.
State as of **firmware v1.0.14** (December 2026). README.md is the public overview; this file is the
working context.

---

## 1. What it is
A hand-built A-pillar gauge for a **2012 Honda Brio** (1.2 L **L12B** i-VTEC, 5-speed manual, runs on
**E20**). An **ESP32-C3 SuperMini** reads the ECU over OBD-II CAN, adds its own IMU and barometer, and
drives a **2.8" ILI9341 320×240 TFT** (landscape) and an **8 × WS2812B** rev bar. Two buttons. It records
drives to flash. It is installed and running on the car.

## 2. Hardware (facts that cost time to learn)
| Part | Notes |
|---|---|
| ESP32-C3 SuperMini | Single core, **no FPU** (per-frame maths must be integer / LUTs). Native USB-CDC = COM7 on the dev laptop, VID:PID 303A:1001 |
| ILI9341 TFT, SPI | **40 MHz is the ceiling**: 80 MHz gives artifacts/glitches, 60 MHz isn't possible (80 MHz ÷ integer). No TE/vsync pin, so some tearing is inherent |
| 8 × WS2812B | Behind a 3D-printed diffuser (dims them, hence the high brightness cap) |
| VP230 (SN65HVD230) CAN | Must be **powered** (an unpowered one holds RX low = "bus always busy", looks like a dead ECU). On-board 120 Ω removed |
| GY-521 (MPU6500 die) | IMU. Mount orientation calibrated in the car and stored in NVS |
| BMP280 | Baro + cabin temp. **No humidity** (it is not a BME280) |
| Buttons | **A** = big, upper right (moves). **B** = small, lower left (does things) |
| Power | 12 V cigarette-lighter socket (ignition-switched, so no battery drain) → internals of a car USB charger → 5 V → SuperMini 3.3 V |
| Enclosure | 3D printed, 4 parts, `CAD/Build V2/` (STEP + 3MF). M3 screws/bolts to the A-pillar |

**Pins** (`Dev/include/config.h`): I2C SCL 0 / SDA 1 · TFT SCK 4, CS 2, DC 8, MOSI 21, backlight 3
(`BL_MOSI_SWAPPED=1`: swapped so UART TX on GPIO21 can't light the backlight at power-on = no white
flash) · CAN TX 7 / RX 20 · WS2812 DIN 10 · buttons A 5, B 6 (interrupt driven).

## 3. The car (facts)
- **OBD answers only on 29-bit addressing**: request `0x18DB33F1`, ECU reply `0x18DAF110`, 500 kbit/s.
  11-bit 0x7DF/0x7E0 get no answer. The firmware tries 11-bit, then 29-bit, and remembers what worked.
- A **loose OBD plug** caused the "ECU data lost" loops during bring-up. With it seated: ~97 % reply
  rate at ~75 req/s, zero bus errors.
- Stored DTCs read and cleared on 2026-12-21: **P0108** (MAP circuit high) and **P2649** (VTEC/rocker
  arm actuator circuit high). The check-engine light **never** came on; warm idle MAP reads a healthy
  ~38 kPa. Most likely old/transient (e.g. a connector disturbed at the last service). Watch whether
  they come back.
- Fuel economy: ~17 km/L highway, ~8.5 km/L in heavy city traffic. Considered normal; closed.
- **Gear ratios** (rpm per km/h, `vehicle_profile.h`), from road notes (shifting at the old 5,900 flash
  at ~42 / ~80 / ~120 km/h): 1st 140, 2nd 74, 3rd 49, 4th 37*, 5th 30.5*, R 140 (*inferred).
  SETTINGS → CAR → LEARN GEARS overrides any of them; R vs 1st is decided by the IMU's push direction.
- Measured grip (G dial limits, `vehicle_profile.h`): lateral peak ~0.5 g (driver backing off at tyre
  squeal, not the car's limit; a Brio on eco tyres holds ~0.75-0.85 g), brake limit set to 0.55 g.
  Parametric: update after new tyres/suspension.
- Home elevation constant `kHomeElevationM` = 9 m. **Never commit the owner's location** (repo is public).

## 4. Repo, branches, release rules
- Repo: `C:\Users\adity\Documents\Projects\Brio_Gauge`, remote `github.com/thedutta/Honda-L12B-Digital_Gauge` (**public**).
- Work on `gauge-ui-v1`; `main` is fast-forwarded to it. Tags `vX.Y.Z` per car build.
- **Every build that goes to the car**: bump `FW_VERSION` (`Dev/include/config.h`), add a
  `CHANGELOG.md` entry, `git rm` the old `Dev/release/*.bin`, run `Dev/tools/make_release.py`, update the
  image names in README / Dev/README / docs/RELEASE_v1.0.md, tag on commit.
- Commit / push only when the owner asks.
- `LICENSE` contains the owner's full name; it was flagged to them and left as is.

```
Dev/include/   config.h (pins, FW_VERSION, timings), vehicle_profile.h (the car), theme.h (look), fonts/
Dev/lib/       Buttons Inputs Shell Settings SettStore Ui Lcd RevLed Insights Telemetry Obd CanBus
               Sensors Recorder Console Demo
Dev/src/main.cpp      setup, FreeRTOS tasks, main loop
Dev/sim/              browser simulator (transpiled firmware) + selftest.js
Dev/tools/            companion/ (Web Serial app), brio_export.py, make_release.py, make_vlw.py, patch_tft_espi.py
Dev/release/          current factory + app images, SHA256SUMS.txt
docs/                 UX_SPEC, ARCHITECTURE, HARDWARE, WIRING*, CAN_GUIDE, RECORDING, LED_COLOR, OS_PLAN, FE_DIAGNOSIS, TUNING_OPTIONS
```

## 5. Build, flash, debug (Windows, Git Bash, from `Dev/`)
```bash
~/.platformio/penv/Scripts/pio.exe run -e brio_gauge -e demo          # car + demo builds (also: sniffer)
~/.platformio/penv/Scripts/pio.exe device list | grep 303A             # is the gauge on USB?
# app-only flash (keeps settings, IMU cal, gears, recordings):
~/.platformio/penv/Scripts/python.exe ~/.platformio/packages/tool-esptoolpy/esptool.py \
    --chip esp32c3 --port COM7 --baud 921600 write_flash 0x10000 .pio/build/brio_gauge/firmware.bin
# factory image at 0x0 = first install only: erases settings + IMU calibration
```
- Serial console at 115200 (opening the port resets the chip). Boot prints the version, pin map, bar
  config, sensor IDs, the OBD connect sequence and `SPLASH:` frame timings. Console commands include
  `imu`, `imucal`, `can`, `live`, `ls`, `bin<N>`, `rm<N>`, `ledtest`.
- If a flash fails with the port busy, retry: the C3 re-enumerates after reset.
- TFT_eSPI is patched for the C3 by `tools/patch_tft_espi.py` (fixed a boot loop). **DMA is disabled**
  (`lib/Lcd`): `initDMA()` aborts on this core (bus already owned by Arduino SPI). Pushes are blocking.

## 6. Simulator (`Dev/sim/`)
- `python Dev/sim/build_sim.py` transpiles the firmware's UI / LED / Shell / Settings / Insights / Demo
  to JS, writes `dist/index.html` + `dist/firmware.js`, then runs `selftest.js` (takes ~10 min; must end
  with `OK`). `node sim/selftest.js` alone re-runs the test without rebuilding.
- Transpiler limits: no lambdas, no pointer out-params, no brace-initialised struct arrays, no `1L`
  literals; scalar array brace init is fine. Unknown namespaces are stubbed unless listed in
  `KNOWN_OBJS` (e.g. `lcd`). It keeps both branches of `#if`.
- Sources: **Feature tour** (`Sim.startTour()`, ~100 s, presses A/B itself and loops), the Demo.cpp
  drive with scenario jumps, manual sliders, fault injection. `Sim.led` arrays are reused per frame:
  copy them (`.slice()`) when sampling in tests.
- Hosted copy: claude.ai artifact `dae3b4a3-4df1-4550-a7e7-aa11f63a9a6d`
  (https://claude.ai/artifact/U2hvNsP4pJ3LEjEaMMSCZz); the live version id is in `sim/artifact.json`.

## 7. Firmware behaviour (where to look)
- **Boot** (`Ui.cpp` splash, `theme::kSplash*`): "dutta" assembles from ~700 particles while the
  backlight fades in, holds 2 s, dives between the t's into the cluster (4.5 s). LED bar runs in step.
  Splash clock starts at the first drawn frame. Integer-only renderer (~0.7 ms draw per 40-row strip).
- **Pages**: A cycles DYNAMIC → MORE → ENGINE → RECORD; A hold = home; A+B = SETTINGS.
  DYNAMIC is smart-ranked (always on): cards score importance, top = hero, next two = column, rest go
  to MORE; layout changes fly as blocky particles. No-data cards score zero.
- **Rev bar** (`RevLed.cpp`): 3000 → 6200 rpm over 8 LEDs (400 rpm each), each fully on/off; LEDs 1-3
  green, 4-6 yellow, 7-8 red, shared zone colour with a half-step blend; all 8 flash red at 8 Hz from
  6200 (cold engine: shift point drops toward 4000 and the bar shrinks). LED 8 blue when cold. Calm
  mode after 5 min under 3000. P9 alert = whole bar breathes red.
- **G card**: no smoothing, 0.04 g noise floor (G CUTOFF setting), limit ellipse from
  `kGPeakLat/kGPeakAccel/kGLimBrake` + margin, red rings near the limit. Without ECU speed, accel/brake
  G is not slope-corrected ("NC GRADE"). >2 g opens HOW COOKED ARE YOU? (1-10).
- **Grade**: gyro-fused pitch; requires ECU speed, shows nothing without it (wrong data << no data).
- **Notes**: priority ladder P9..P0 in `Insights.cpp` (coolant, voltage, trims, DTCs with codes, …).
- **Settings**: NVS via `SettStore`, batched writes. Includes LEARN GEARS, LEVEL IMU, G cutoff, clear
  fault codes (Mode 04, arm + hold B), VIEW RECORDINGS (9 charts per run), altitude I'M HOME, dark mode
  (AUTO START GAUGE off), reset settings (keeps IMU cal, gears, runs).
- **Recorder**: 10 Hz to LittleFS, power-cut safe, export via USB (`tools/brio_export.py` or the companion app).

## 8. Owner's design rules
- Honda interior palette on screen: black, warm greys, red, amber/orange. Blocky, high-contrast effects
  read best on this panel.
- Wrong data is worse than no data. Smart ranking always on. Screen is never considered distracting.
- LEDs: nothing below 3000 rpm (commute stays dark).
- Prefers terse, flash-and-check iteration on the real gauge; flash when asked, verify via the boot log.

## 9. Open ideas (not started, owner hasn't asked)
- Lateral G cross-check: gyro yaw rate × ECU speed alongside the accelerometer (immune to roll/bank).
- Pending-DTC read (Mode 07) to catch P0108/P2649 on first recurrence; MAP sanity check (KOEO ≈ baro).
- Re-learn 4th/5th on the road if the gear card shows "-" there; update G limits after new tyres.
- DMA strip pushes if a working init path is found for the C3 (would smooth the splash dive further).
