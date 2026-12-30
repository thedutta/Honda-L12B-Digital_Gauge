# HANDOFF: Brio Gauge context dump

A single place to pick this project up cold: what it is, where everything lives, how to build, flash
and test it, what was decided and why, and the facts about the car and the hardware.
State as of **firmware v1.0.27** (December 2026). README.md is the public overview; this file is the
working context.

---

## 1. What it is
A hand-built A-pillar gauge for a **2012 Honda Brio** (1.2 L **L12B** i-VTEC, 5-speed manual, runs on
**E20**). An **ESP32-C3 SuperMini** reads the ECU over OBD-II CAN, adds its own IMU and barometer, and
drives a **2.8" ILI9341 320×240 TFT** (landscape) and an **8 × WS2812B** rev bar. Two buttons. It records
drives to flash. It is installed and running on the car.

## 2. Hardware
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
- **OBD poll loop (v1.0.18):** rpm is asked between every other request and every reading is published
  as it lands; requests are capped at one per 16 ms (~66 req/s). Measured: rpm 34-37 Hz, usually
  <= 34 ms apart, almost no misses. Uncapped it reached 450 req/s and the extra CAN interrupts made the
  WS2812 data glitch (top LEDs flickering), so keep the cap. Console `rpm` shows the live numbers.
  Since v1.0.19 the LEDs no longer use the NeoPixel library (its RMT refill interrupt could be delayed
  by CAN interrupts, which left stray green LEDs above the bar): `lib/RevLed/Ws2812.cpp` bit-bangs the
  ~240 us frame against the CPU cycle counter with interrupts held off. The sim stubs it.
- Stored DTCs read and cleared on 2026-12-21: **P0108** (MAP circuit high) and **P2649** (VTEC/rocker
  arm actuator circuit high). The check-engine light **never** came on; warm idle MAP reads a healthy
  ~38 kPa. Most likely old/transient (e.g. a connector disturbed at the last service). Watch whether
  they come back.
- Fuel economy: ~17 km/L highway, ~8.5 km/L in heavy city traffic. Considered normal; closed.
- **Gear ratios** (rpm per km/h, `vehicle_profile.h`), fixed since v1.0.19: R 137 and 1st 140.5
  (measured with the old LEARN GEARS), 2nd 74, 3rd 49, 4th 37, 5th 30.5 (road notes, confirmed on the
  gear card). The gear is the best fit within 8 %, nothing else (no IMU); R and 1st sit 2.5 % apart.
- Measured grip (G dial limits, `vehicle_profile.h`): lateral peak ~0.5 g (driver backing off at tyre
  squeal, not the car's limit; a Brio on eco tyres holds ~0.75-0.85 g), brake limit set to 0.55 g.
  Parametric: update after new tyres/suspension.
- Home elevation constant `kHomeElevationM` in `vehicle_profile.h`. The repo is public: no location,
  city, coordinates or email in any file.

## 4. Repo, branches, release rules
- Repo: `C:\Users\adity\Documents\Projects\Brio_Gauge`, remote `github.com/thedutta/Honda-L12B-Digital_Gauge` (**public**).
- Work on `gauge-ui-v1`; `main` is fast-forwarded to it. Tags `vX.Y.Z` per car build.
- **Every build that goes to the car**: bump `FW_VERSION` (`Dev/include/config.h`), add a
  `CHANGELOG.md` entry, `git rm` the old `Dev/release/*.bin`, run `Dev/tools/make_release.py`, update the
  image names in README / Dev/README / docs/RELEASE_v1.0.md, tag on commit.
- Commit / push only when the owner asks.
- `LICENSE` contains the owner's full name; it was flagged to them and left as is.

```
Dev/include/   config.h (pins, FW_VERSION, timings), vehicle_profile.h (the car), theme.h (look), fonts/,
               repo_qr.h (generated by tools/make_qr.py)
Dev/lib/       Buttons Inputs Shell Settings SettStore Ui Lcd RevLed Insights Telemetry Obd CanBus
               Sensors Recorder Console Demo BootLog
Dev/src/main.cpp      setup, FreeRTOS tasks, main loop
Dev/sim/              browser simulator (transpiled firmware) + selftest.js
Dev/tools/            companion/ (Web Serial app), brio_export.py, make_release.py, make_qr.py, make_vlw.py, patch_tft_espi.py
Dev/partitions.csv    flash layout (section 6)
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
  `boot`, `imu`, `imucal`, `can`, `rpm`, `live`, `ls`, `bin<N>`, `rm<N>`, `ledtest`.
- The C3 re-enumerates on USB after a reset; a flash started during that retries cleanly.
- **USB serial TX timeout is 2 ms** (`Serial.setTxTimeoutMs(2)` in setup, v1.0.15). arduino-esp32's
  `HWCDC::write()` counts its retries down from this value with an unsigned counter, so 0 would wrap
  to ~4 billion 1 ms waits and block the first boot log line until a USB host reads it. With 2 ms a
  stalled write gives up and later ones drop at once; the gauge boots on car power alone (banner →
  settings 4 ms, first splash frame at 2.5 s).
- **Boot log** (`lib/BootLog`, v1.0.15): reset reasons and per-stage boot times kept in RTC RAM, so
  they survive watchdog, panic and brown-out resets (a full power loss clears them). Console command
  `boot` prints them. To read it after a bad boot: keep car power on, plug in the laptop, reset over
  USB, send `boot`. To read it without resetting the gauge, open the port with DTR/RTS low.
- **SOURCE QR** (SETTINGS → SYSTEM): `python tools/make_qr.py` (needs `pip install segno`) bakes the
  repo URL into `include/repo_qr.h` (QR version 4, ECC M, drawn as 5 px modules on a white quiet
  zone). `build_sim.py` converts the same header for the simulator. Re-run it if the repo URL changes.
- TFT_eSPI is patched for the C3 by `tools/patch_tft_espi.py` (fixes a boot loop). Strip pushes are
  blocking (`lib/Lcd`): TFT_eSPI's `initDMA()` aborts on this core because Arduino SPI already owns the bus.

## 6. Flash layout (`Dev/partitions.csv`, v1.0.16)
| Name | Offset | Size | Holds |
|---|---|---|---|
| bootloader | 0x0 | | |
| partition table | 0x8000 | | |
| nvs | 0x9000 | 0x5000 (20 KB) | settings, IMU calibration, learned gears, OBD bitrate |
| otadata | 0xe000 | 0x2000 | boot_app0 |
| app0 | 0x10000 | 0xC1000 (772 KB) | firmware (~672 KB) + ~100 KB spare for updates |
| littlefs | 0xD1000 | 0x32F000 (3260 KB) | `run_XXXX.bin` recordings, ~3.3 h at 10 Hz (subtype `spiffs`, label `littlefs`) |

- A build larger than app0 fails PlatformIO's size check. Growing app0 means moving littlefs, and
  moving littlefs reformats it (recordings are wiped); v1.0.16's resize did this once (1408 → 3260 KB).
- **Changing the partition table while keeping settings:** flash bootloader @0x0 + partitions @0x8000
  + boot_app0 @0xe000 + app @0x10000 in one `write_flash`, leaving NVS at 0x9000 untouched (the factory
  image spans NVS and would erase it). The files are in `.pio/build/brio_gauge/` (`bootloader.bin`,
  `partitions.bin`, `firmware.bin`) and boot_app0 is in the arduino-esp32 framework
  (`tools/partitions/boot_app0.bin`).
- Normal updates are app-only at 0x10000 (section 5).

## 7. Simulator (`Dev/sim/`)
- `python Dev/sim/build_sim.py` transpiles the firmware's UI / LED / Shell / Settings / Insights / Demo
  to JS, writes `dist/index.html` + `dist/firmware.js`, then runs `selftest.js` (takes ~10 min; must end
  with `OK`). `node sim/selftest.js` alone re-runs the test without rebuilding.
- Transpiler limits: no lambdas, no pointer out-params, no brace-initialised struct arrays, no `1L`
  literals; scalar array brace init is fine. Unknown namespaces are stubbed unless listed in
  `KNOWN_OBJS` (e.g. `lcd`). It keeps both branches of `#if`.
- Sources: **Feature tour** (`Sim.startTour()`, ~30 s loop: boot, pull to 3rd, two combined-G turns, descent, coolant 108 C; `TOUR_PRESS` can script button presses), the Demo.cpp
  drive with scenario jumps, manual sliders (lat/long G to +/-3 G, enough to reach the cooked dialog), fault injection. `Sim.led` arrays are reused per frame:
  copy them (`.slice()`) when sampling in tests.
- Hosted copy: claude.ai artifact `dae3b4a3-4df1-4550-a7e7-aa11f63a9a6d`
  (https://claude.ai/artifact/KJvvDY9fJ7FfMgx4jT57pj); the live version id is in `sim/artifact.json`.

## 8. Firmware behaviour (where to look)
- **Boot** (`Ui.cpp` splash, `theme::kSplash*`): "dutta" assembles from ~1,400 particles, half
  white, the rest red, oranges, amber, yellow, gold, mid grey, light grey that swirl in (the path turns about the word's centre and unwinds as each lands) and go white
  once landed, while the backlight fades in (150 ms dark, 3.75 s, gamma 2.2; assembly 2.7 s, v1.0.19 timings); holds 2 s with a red scan line wiping 1.5x the
  word's height; dives between the t's into the cluster (5.4 s). LED bar runs in step, ramping with the backlight, full-brightness redline at the top.
  Splash clock starts at the first drawn frame. Integer-only renderer (~0.7 ms draw per 40-row strip).
  BOOT SCREEN (`S_BOOTANIM`): DUTTA = the particle splash (`splashLayout()`, per-letter origin + size, dive
  letter + window). HONDA SHORT (v1.0.24; DUTTA SHORT = DUTTA) = `drawCard()`, the v1.0.10 card in white on black, faded in/held/out (`s_card`,
  `kCard*Ms`), then the cards light in place (`s_revealSlow`). NONE = `s_bootPlain`: all cards fly in together
  (`s_flyMs` 1200, no stagger) over a 1.8 s backlight ramp. Only DUTTA, DUTTA SYNC and HONDA SYNC run the `revled` sweep. HONDA SYNC (v1.0.27, `BOOT_HSYNC`) = DUTTA SYNC with `s_syncCard`: the `s_syncPre` still is `drawCard(1)` instead of the word, then the same fade, splash, LED sweep and dive; the head unit's DUTTA/HONDA sets are swapped by `Media/headunit/bootswitch.sh` in Termux, which stages a set from the stick's `brio_boot/` for the vendor updater and clears it after the import. DUTTA SYNC (v1.0.25, `BOOT_SYNC`) = `s_syncPre`: the still word (dark until `kSyncStillAtMs`, the head unit's logo), backlight fade at `kSyncFadeAtMs`, then the normal splash with `s_holdMs` stretched to `kSyncDiveAtMs`; a button = `s_syncSkipMs` fade to the cards. The head-unit side (logo, `bootanimation.zip`, USB-stick import via the vendor updater, `debugdutta` shell) is in `Media/headunit/` (builder `bootanim/make_bootanim.py`). TEST BOOT SCREEN = `ui::testBoot`
  + `revled::replayStartup`; `shell::returnFromBootTest` reopens SETTINGS 1 s after. SETTINGS opens/closes as a
  shutter (`drawShutter`: shifted `drawSettings` above the edge, only newly uncovered gauge rows below).
- **Pages**: A cycles DYNAMIC → MORE → ENGINE → RECORD (on RECORD it first steps down START / SAVE LAST 10 MIN /
  SAVE LAST 20 MIN, B does one; GEAR under them since v1.0.24); A hold = back/home; B hold = SETTINGS;
  A+B = record start/stop (v1.0.22). Moving only (`!s_parked`), 8 s idle (`kIdleMs` in `shell::tick`) goes home / closes SETTINGS unless
  `ui::busy()` or a chart, ELECTRICAL LOAD, armed row or HOW COOKED is up (v1.0.24).
- **AUTO RECORD loop + wraparound** (`lib/Recorder`, v1.0.22): /loop 2-min segments keep the last 20 min;
  `saveLast()` copies into a run on the writer task. Runs are never deleted for space: a full run wraps over
  its own oldest samples (`REC_H_WRAPPED`, oldest = smallest tMs, binary search in `openBin`).
  DYNAMIC is smart-ranked (always on): cards score importance, top = hero, next one = column (two when
  TEMPS is the hero, none under a NOTES strip), rest go to MORE. Right column (`layoutAll`): ranked
  cards, then LIVE MILEAGE, then GEAR, all equal heights. LIVE MILEAGE is pinned (never ranked, never
  on MORE): big orange outlined km/l, small "KM/L" over "x.x L/H", red scrolling graph behind. GEAR
  small cards use the big digit when >= 40 px tall. TEMPS strip columns: ECT, IAT, VOLT, CABIN; CABIN
  has no bar, just "RH 45%" in orange under its temperature (BME280 only; blank on this car's BMP280). Screen margin
  `theme::kMargin` 1 px (gaps stay 5 px). Layout changes fly as blocky particles. No-data cards score zero.
- **Rev bar** (`RevLed.cpp`, constants in `vehicle_profile.h`): runs on predicted rpm (rpm + least-squares
  rpm/s over the last 4 OBD readings × `kShiftLeadMs` 250 ms, rising only). LEDs 1-7 step on 3000 →
  shift point, fixed colours (3 green, 2 yellow, 2 orange); at the shift point (6200 warm) all 8 solid
  red at full brightness (cap 1.0, ignores LED BRIGHTNESS), held ≥150 ms, cleared by a 400 rpm drop
  (a shift); red/blue 7.5 Hz flash when late (red >400 ms or rpm ≥ S+200). Cold: S drops toward 4000
  and the bar scales with it. Design notes from motorsport practice (MoTeC/Cosworth/BMW M/F1): the
  cue is a hard change, not a blend. LED 8 blue when cold. Calm
  mode after 5 min under 3000. P9 alert = whole bar breathes red.
- **G card**: header just "G-FORCE" (no direction word; "NC GRADE" added when not grade-corrected).
  No software smoothing: the MPU's 5 Hz hardware DLPF (~0.1 s, ~33 ms delay; `Sensors.cpp`) is the
  filter, read at 100 Hz. 0.04 g noise floor (G CUTOFF setting), limit ellipse from
  `kGPeakLat/kGPeakAccel/kGLimBrake` + margin, red rings near the limit. Without ECU speed, accel/brake
  G is not slope-corrected ("NC GRADE"). >2 g opens HOW COOKED ARE YOU? (1-5: 1 CAN DRIVE AWAY, 3 CAN DRIVE, 5
  CAN'T; starts at 1; B up, B hold down, both wrap; A submits; `shell askHowCookedAreYou1to5()`).
- **Grade**: gyro-fused pitch; requires ECU speed, shows nothing without it (wrong data << no data).
- **Notes**: priority ladder P9..P0 in `Insights.cpp` (coolant, voltage, trims, DTCs with codes, …).
- **Settings** (`Shell.cpp`: `rowAt` / `rowName` / `rowHint`; drawn in `Ui.cpp`): NVS via `SettStore`,
  batched writes. Top level: DISPLAY · CAR · RECORDING (VIEW RECORDINGS, AUTO RECORD, STORAGE, LAP) · ALTITUDE · SYSTEM · REMAP · EXIT.
  - ALTITUDE: I'M HOME, TRIM, RESET TO STANDARD.
  - RECORDING: VIEW RECORDINGS, AUTO RECORD, STORAGE, LAP MARK.
  - DISPLAY: BRIGHTNESS, LED BRIGHTNESS, BUTTON HINTS, THEME (HONDA / MONOKAI / ONE DARK / GRUVBOX / MIDNIGHT / DAY;
    `applyTheme()` in Ui.cpp swaps the themed `inline` colours in theme.h).
  - CAR: RE-LEARN LEVEL, G CUTOFF, ELECTRICAL LOAD, RESET TRIP, CLEAR FAULT CODES (Mode 04, arm + hold B).
    ELECTRICAL LOAD (`shell` `EL_*` steps, `ui drawEload`): 6 s idle averages of ECU volts, rpm, load,
    MAP and fuel L/h with loads off, then on; an average is dropped if the car moves or the engine stops.
  - SYSTEM, in this order: ABOUT, SOURCE QR, STORAGE, AUTO START GAUGE (off = dark mode), RESET
    SETTINGS (keeps IMU cal and runs). `rowAt(SEC_SYS, i)` maps it from a small table, since
    STORAGE is shared with RECORDING.
- **STORAGE page**: B on a STORAGE row → `ACT_S_STORAGE` → `FX_STORAGE`; `main.cpp loadStorage()` fills
  `ui::StorageInfo` (flash size, app slot, firmware size, NVS size/used, LittleFS size/used, recordings
  KB, run count) and calls `ui::setStorage()`; `Ui.cpp drawStorage()` draws the 4 MB as one stacked bar,
  smallest part left, largest right, legend largest first, smallest parts merged into OTHER when the
  legend runs out of room. Any button closes it (`ACT_STORE_CLOSE`).
- **VIEW RECORDINGS**: `main.cpp` fills the run list (`ui::runListAdd(run, bytes)`, newest first) on
  `FX_RUNS_LIST` and one run's charts on `FX_RUN_OPEN`. Titles show length and size
  (`RUN 0012 · 3.2 MIN · 45K`, from the file size: 16 B header + 28 B per sample). 6 pages per run:
  SUMMARY, DRIVE, FORCES, ENGINE, ECONOMY, G-G. `main.cpp traceSample` buckets 16 channels
  (`ui::TraceCh`, `ui::traceSet`) to 200 points; `Ui.cpp kPageCh` picks 4 per page, `kTc*` tables give
  each channel's name, unit, scale rule and decimals.
- **Run deletion**: `shell::resolveViewer` maps buttons to `ACT_V_*` actions: in the list, B hold on a
  run is `ACT_V_SELECT` (pick, bitmask `s_viewPick`); the rows after the runs are DELETE PICKED (when
  any are picked) and DELETE ALL RUNS, where B is `ACT_V_ARM` and B hold `ACT_V_DELETE`. Inside a run,
  B hold arms and a second B hold deletes. Any tap while armed is `ACT_V_DISARM`; an armed delete
  disarms after 3 s. `ACT_V_DELETE` returns `FX_RUN_DELETE`, `FX_RUNS_DELETE` or `FX_RUNS_DELETE_ALL`;
  `main.cpp` calls `recorder::removeRun` / `removeAll`, reloads the list, then
  `shell::viewAfterDelete()` (clears picks, back to the list) and toasts the result. The recorder
  refuses to delete the run being recorded.
- **Recorder**: 10 Hz to LittleFS, power-cut safe, export via USB (`tools/brio_export.py` or the companion app).

## 9. Owner's design rules
- Honda interior palette on screen: black, warm greys, red, amber/orange. Blocky, high-contrast effects
  read best on this panel.
- Wrong data is worse than no data. Smart ranking always on. Screen is never considered distracting.
- LEDs: nothing below 3000 rpm (commute stays dark).
- Prefers terse, flash-and-check iteration on the real gauge; flash when asked, verify via the boot log.

## 10. Open ideas (not started, owner hasn't asked)
- Lateral G cross-check: gyro yaw rate × ECU speed alongside the accelerometer (immune to roll/bank).
- Pending-DTC read (Mode 07) to catch P0108/P2649 on first recurrence; MAP sanity check (KOEO ≈ baro).
- Re-learn 4th/5th on the road if the gear card shows "-" there; update G limits after new tyres.
- DMA strip pushes if a working init path is found for the C3 (would smooth the splash dive further).
