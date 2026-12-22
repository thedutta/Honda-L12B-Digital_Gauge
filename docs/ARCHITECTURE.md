# Firmware architecture

Arduino core on ESP32-C3 via PlatformIO (`Dev/`). The C3 is **single-core** RISC-V;
concurrency is FreeRTOS tasks time-slicing on one core, with the native TWAI driver's ISR
buffering CAN RX independent of scheduling. Screen, LED and button behaviour is specified
in [UX_SPEC.md](UX_SPEC.md); this doc covers how the code is put together. Firmware
version: `FW_VERSION` in `Dev/include/config.h` (1.0.11); history in [CHANGELOG.md](../CHANGELOG.md).

## Data flow

```
producers ──► Telemetry (raw) ──► Insights (derived) ──► Ui (TFT)  + RevLed (LEDs, own task)
(Obd task + Sensors, or Demo)                       └──► Recorder (LittleFS, writer task)
buttons (GPIO IRQ → btn task → queue) ──► loop: shell::handle ──► Ui / Settings / ShellFx → main.cpp
Settings (values in RAM) ──► SettStore (NVS, after the frame, batched)
USB-CDC ◄──► Console (export, live stream, settings, IMU calibration, ledtest)
```

## Modules (`Dev/lib/`)

| Module | Responsibility |
|---|---|
| `Telemetry` | Shared raw snapshot store: producers write their fields, consumers take a coherent `snapshot()`. A short portMUX critical section, no mutex, so no priority inversion stalls the OBD task |
| `CanBus` | Native TWAI wrapper: listen-only / normal modes, bitrate switch, bus-off recovery, OBD request/response (functional 0x7DF or physical 0x7E0), and the `sniffer` env's console |
| `Obd` | ECU poller task: bitrate detection (listen first, stored in NVS), supported-PID maps, Mode 01 schedule, Mode 03 stored DTCs over ISO-TP, reconnect with back-off |
| `Sensors` | Register-level drivers for the GY-521 (MPU6050 family, die identified by WHO_AM_I) and GY-BMEP280 (BMP280/BME280 by chip ID). Car-frame levelling and forward learning, gyro-fused pitch, gyro bias, a rest detector; all calibration in NVS. I²C bus recovery and re-probing |
| `Insights` | Everything inferred: gear, warmth and cold shift point, fuel flow and km/L, λ state, power, grade (`gradeOk`), the context scores (push / twisty / hill / thermal / economy) and the prioritised notes (P9 … P0) |
| `Shell` | **Pure.** What a button does (`resolve()` / `handle()`), the SETTINGS page model (sections, rows, parked lockout, arm/confirm), and gauge power (AUTO START GAUGE, peek, P9). Returns a `ShellFx` for the few hardware effects |
| `Settings` | **Pure.** The settings registry: one int32 per setting with NVS key, range and default; deferred-commit bookkeeping (`dirtyMask`, `commitDue`); the altimeter maths |
| `SettStore` | Hardware only. Settings ↔ NVS namespace `gauge`: load at boot, write when `Settings` says so |
| `Ui` | The 320×240 TFT: pages, smart ranking and layout arbiter, card rendering through one 320×40 strip sprite, animations, splash, the legend chip, the SETTINGS page, toasts, backlight (LEDC), panel sleep when dark |
| `RevLed` | WS2812 bar: startup (rev blip) / alert / no-push / calm / normal / dark modes, perceptual (CIE L*) brightness capped by the LED BRIGHTNESS setting |
| `Inputs` | Button state machine (leading-edge debounce, long press, chord, hold progress for the legend); `pollRaw()` also drives the sim |
| `Buttons` | Interrupt-driven hardware front end for `Inputs`: GPIO IRQ → task → event queue |
| `Recorder` | 10 Hz drive logger on LittleFS, run stats, lap markers, summary JSON, space management |
| `Console` | Non-blocking USB-CDC line protocol (export, `live`, `settings`/`get`/`set`/`reset`, `imu`/`imucal`, `ledtest`) |
| `Demo` | Scripted drive for the `demo` env and the browser sim |

"Pure" modules have no hardware calls, so the browser sim transpiles and runs them. The
sim tests the real button map and SETTINGS model, not a copy.

## Configuration split

- [`include/config.h`](../Dev/include/config.h) — hardware truth: pin map as wired
  (`BL_MOSI_SWAPPED` selects MOSI GPIO21 / backlight GPIO3), I²C addresses, IMU default
  axes, LED cap and frame period, button timings, backlight LEDC settings, `FW_VERSION`.
  The TFT_eSPI pins are repeated as build flags in `platformio.ini`; a `static_assert` in
  `src/main.cpp` stops the build if the two disagree.
- [`include/vehicle_profile.h`](../Dev/include/vehicle_profile.h) — **car truth**: redline,
  rev-bar range and bands, cold-engine rules, calm mode, gear ratios, tyre circumference,
  G-dial limits (measured corner / accel / brake g + margin), the altimeter's standard
  sea-level pressure and home elevation, power and torque model, fuel model (E20), health
  thresholds. **The engine swap / new wheels = edit this file only.**
- [`include/theme.h`](../Dev/include/theme.h) — colours, layout and motion timings.
- **User settings** live in NVS through `lib/Settings` (below), not in these headers.

## Tasks

| Task | Priority | Cadence | Job |
|---|---|---|---|
| `btn` | 4 | GPIO edge (2 ms glitch filter), 5 ms ticks while held | Run the `Inputs` state machine, queue events, call `ui::interrupt()` to abort the frame in flight |
| `leds` | 3 | 60 Hz (`LED_FRAME_MS` = 16); 5 Hz while dark | `revled::compute` + `show` from the latest telemetry and a published copy of the insights |
| `obd` | 2 | request/response | Connect sequence, Mode 01 polling (rpm ~35 Hz between every other request, fast set ~6 Hz, slow set ~1.5 Hz, ~2 s extras; ≤ 1 request / 16 ms), Mode 03 |
| `rec` | 1 | every `REC_SYNC_MS` (1.5 s) | Drain the sample queue to flash, fsync, summary JSON every 5 s |
| `loop` | 1 | continuous | Sensors (IMU 100 Hz, baro 10 Hz) or Demo, Insights, Recorder sampling, button events, UI frame every `UI_FRAME_MS` (16 ms, up to ~60 fps), then `settstore::service`, then the USB console |

- The loop watchdog is enabled at the end of `setup()` (after a possible first-boot
  format), so a hung loop resets the gauge in ~5 s.
- `Serial` TX timeout is 0: USB logging never blocks when nothing reads the port.

## Button flow

1. A GPIO edge wakes the `btn` task. After the 2 ms glitch filter, `Inputs` turns pin levels
   into at most one event: `EV_A_SHORT`, `EV_A_LONG`, `EV_B_SHORT`, `EV_B_LONG` or `EV_BOTH`.
   The task queues the event and calls `ui::interrupt()`, which cuts the frame being drawn short.
2. `loop()` drains the queue in order. For each event it calls `shell::handle(ev)`:
   - `handle()` performs what `shell::resolve(ev)` says the event does right now (next page,
     home, ack, settings row, wake, …). `resolve()` is pure, and the legend chip asks it for its
     words, so the legend can't disagree with the buttons.
   - `handle()` returns a `ShellFx` for the hardware effects, which `main.cpp` performs:
     `FX_REC_TOGGLE` (recorder start/stop), `FX_REC_MARK` (lap marker), `FX_LEVEL_IMU`
     (`sensors::requestLevel`), `FX_STORE_CLEAR` (RESET SETTINGS: `settstore::clearAll`).
3. The loop then republishes the recorder status, re-runs Insights (so an ack shows at once) and
   forces a redraw in the same pass.

The map itself (A moves, B does, A+B SETTINGS) is in [UX_SPEC.md](UX_SPEC.md) → Buttons.

## Settings and the settings store

- **Registry (`lib/Settings`):** `bright ledb hints autoon slp slpsrc homedm seenmap cooked gcut`, each an
  int32 with a range and default. `bright` stays a `UChar`, the pre-1.0.6 key. Out-of-range or
  corrupt values load as the default. The console reaches the same registry (`settings`, `get`,
  `set`, `reset`).
- **Write batching:** a flash write on the single-core C3 stalls everything for a few ms, so
  `set()` only changes RAM and marks the value dirty. `commitDue()` allows a write once the
  values have been unchanged for `kSettingsCommitMs` (1.5 s), and at most one commit per 1.5 s.
  `settstore::service()` runs in `loop()` **after the frame** and writes only the dirty keys in
  one commit.
  - AUTO START GAUGE commits at the next pass, both ways.
  - Closing SETTINGS flushes at the next pass.
  - A value stepped back to what's stored is not dirty, so arming or toggling back and forth
    writes nothing.
- **RESET SETTINGS** clears the `gauge` namespace, including the old `smart` key. IMU calibration
  (`imu`), the OBD bitrate (`obd`) and recordings live elsewhere and are kept.

## Gauge power (dark mode)

`ui::render()` calls `shell::tick()` and asks `shell::lit()` every frame.
- **Lit:** normal. AUTO START GAUGE on, a peek running, or a P9 active.
- **Dark:** `Ui` sets the backlight to 0 and sends DISPOFF + SLPIN, then stops drawing (no SPI).
  `revled::setDark(true)` turns every LED off, and the LED task idles at 5 Hz. OBD, sensors,
  Insights, the recorder and the console carry on as normal.
- **Waking:** SLPOUT, then DISPON 120 ms later (non-blocking). The cards fly in without a splash
  or LED sweep.
- **Peek:** `kPeekMs` (30 s) after the last press. The backlight halves for the last 3 s, and the
  timer pauses while SETTINGS is open.
- **Dark power-on:** `settstore::begin()` runs first in `setup()`, so a dark gauge never shows a
  splash or an LED sweep.

## Boot sequence

1. A constructor drives the backlight pin low before `setup()` runs.
2. `setup()`:
   1. Telemetry, then the banner over USB.
   2. `settstore::begin()` loads every setting from NVS. It comes first because AUTO START GAUGE
      decides the splash and the LED sweep.
   3. Insights, then the buttons (interrupts on, and a button held at power-on is ignored until
      it's released).
   4. Ui, with the backlight still off. Then the Recorder mount (the first boot formats LittleFS).
   5. The RevLed rev-blip startup and the `leds` task, then the splash. Both are skipped when
      the gauge boots dark.
   6. Sensors + Obd (or Demo), then the loop watchdog.
3. The backlight ramps up (gamma-corrected) while the splash particles assemble. The "dutta"
   splash lasts 4.5 s (`kSplashMs` in `theme.h`: 1.8 s assemble, 2 s hold, 0.7 s dive into the gauge); any button skips it.

## Data layer

- **Discovery (`sniffer` env):** `TWAI_MODE_LISTEN_ONLY`, accept-all filter, streams frames
  over USB-CDC; `normal` + `pids` enumerates supported Mode 01 PIDs. See [CAN_GUIDE.md](CAN_GUIDE.md).
- **Production (`lib/Obd`):**
  1. Try the stored bitrate, else 500 k then 250 k. Listen first: traffic at that bitrate
     confirms it without transmitting. Otherwise ask Mode 01 PID 00.
  2. Address functionally (0x7DF), fall back to physical (0x7E0), then 29-bit functional (0x18DB33F1) and
     physical; the address that answered is stored (NVS `obd`/`ra`). The Brio's ECU answers only on 29-bit.
  3. Read the supported-PID bitmaps (00/20/40) and poll only what the ECU has.
  4. No reply for 1 s → `canOk` false (cards dim, IGNITION OFF after 1.5 s), reconnect
     with back-off. Bus-off → driver restart.

## Derived signals

- **IMU mount (Sensors):** "up" is levelled from gravity after 2 s of stillness (first boot, or
  SETTINGS → CAR → LEVEL IMU). "Forward" is learned once from a firm straight brake or pull, then
  locked. Both can also be set directly with the console's `imucal`. The gyro bias is tracked at
  rest and saved, so pitch is right from power-on.
- **Pitch (Sensors):** the gyro's rotation about the car's right axis is integrated and pulled
  slowly toward the gravity reference. That correction is fast when still, gentle when ECU speed
  can remove the acceleration, and barely at all without it. Unlike the accelerometer alone, a
  launch doesn't read as a hill.
- **Grade (Insights):** from the gyro-fused pitch, with a soft dead-band of about 0.8 % on flat
  ground. It needs ECU speed (`gradeOk`). Without speed, a hill and acceleration can't be told
  apart, so GRADE shows `NO SPEED`, the G card shows lateral only, and accel / brake / grade run
  peaks aren't recorded (recording flag bit 4).
- **G (Ui):** a friction ellipse scaled per direction to `kGLimLat` / `kGLimAccel` /
  `kGLimBrake`. The numbers stay real g; readings under `kGNoiseG` are treated as vibration.
- **Altitude (Ui + Settings):** the ISA barometric formula against the stored sea-level reference
  (standard 1013.25 hPa, or set by I'M HOME / TRIM). It's shown on the ALTITUDE card and inside
  GRADE (medium and large). ALTITUDE scores 0 within ±80 m of the reference.
- **Gear:** rpm ÷ road speed matched to `kGearRpmPerKmh[]` within ±8 %; shown after 0.5 s
  of agreement, hidden within 150 ms when it breaks (clutch in, shifting).
- **Power:** the BHP card is calculated-load × L12B torque curve × rpm. The accelerometer
  dyno (m·a·v + aero + rolling, ÷ drivetrain efficiency; in gear, > 40 % throttle) feeds the
  recorder's peak and 0–100.
- **Fuel:** speed-density estimate (MAP, rpm, IAT, VE, E20 stoichiometry, trims), fuel-cut
  detection, instant and trip km/L.
- **Context scores** (0–1): push, twisty, hill, thermal, economy. Ui turns these into card
  scores for smart ranking, which is always on ([UX_SPEC.md](UX_SPEC.md) → smart ranking).
  Cards with no data score 0.

## Storage

- `Dev/partitions.csv` (4 MB): `nvs` 0x9000, `otadata` 0xe000, `app0` 0x280000 at 0x10000,
  `littlefs` 0x160000 at 0x290000 (subtype `spiffs`, label `littlefs`).
- NVS namespaces:

  | Namespace | Keys | Owner |
  |---|---|---|
  | `gauge` | `bright ledb hints autoon slp slpsrc homedm seenmap cooked gcut` | `lib/SettStore` |
  | `imu` | `up`, `fwd`, `lv`, `fl` (calibration), `gb` (gyro bias) | `lib/Sensors` |
  | `obd` | `br` (bitrate), `ra` (request address that answered) | `lib/Obd` |

  The release factory image overwrites the NVS partition (see [Dev/README.md](../Dev/README.md)),
  while the app image leaves it alone.
- Recordings: `/runs/rNNNN.bin` (16-byte header + 28-byte samples) and `rNNNN.json`
  summaries, numbered sequentially (no RTC). Format and console protocol:
  [RECORDING.md](RECORDING.md).

## Design principles

- **Swap-proof by construction.** The car is due an L-series engine swap, new wheels and
  tyres. Every car-specific constant lives in `vehicle_profile.h`, so the swap is a config edit.
- **Boot-safe pinout.** The C3's strapping pins (GPIO2/8/9) only carry roles whose idle state
  already satisfies the boot requirement (TFT CS/DC, BOOT), and the backlight is on a pin the
  boot ROM doesn't drive. See [HARDWARE.md](HARDWARE.md).
- **Wrong data is worse than no data.** Stale ECU or IMU data dims its cards instead of
  freezing. Gear, rpm and fuel are never shown stale. Grade needs speed. NaN never reaches a
  filter, and a hung loop is reset by the watchdog.
- **Responsive on a single core.** Buttons are interrupt-driven and abort the frame in flight.
  The LED bar has its own 60 Hz task. OBD polling and flash writes run in their own tasks, and
  settings writes are batched after the frame, so a slow ECU or a flash burst never stalls the
  screen.

## Repository layout

```
Brio_Gauge/
├── Dev/                     PlatformIO firmware project (Dev/README.md)
│   ├── platformio.ini       envs: brio_gauge, demo, sniffer
│   ├── partitions.csv       app0 2.5 MB + littlefs 1.375 MB (recordings)
│   ├── include/             config.h (pins), vehicle_profile.h (car), theme.h (look), fonts/
│   ├── lib/                 one module per folder (table above)
│   ├── src/main.cpp         tasks, the loop, ShellFx hardware effects
│   ├── tools/               brio_export.py, companion/ (web app), make_release.py, make_vlw.py, patch_tft_espi.py
│   ├── release/             brio_gauge_v<FW_VERSION>_{factory,app}.bin + SHA256SUMS.txt
│   └── sim/                 browser simulator (transpiled firmware on a photo of the gauge) + self-test
├── docs/                    design, wiring and reference docs
├── CAD/Build V2/           printed housing: STEP assembly + 3MF print files (main, cover, buttons, light panel)
├── Media/                   photo of the installed gauge (the sim's photo comes from here), UI reference reel
└── CHANGELOG.md             firmware versions
```

## Build notes

- `tools/patch_tft_espi.py` (pre-build `extra_scripts`) patches TFT_eSPI's ESP32-C3
  `REG_SPI_BASE` bug, which otherwise boot-loops the gauge with a Store access fault in
  `tft.init()`.
- Smooth fonts are baked into flash by `tools/make_vlw.py` (`include/fonts/brio_fonts.h`).
- `tools/make_release.py` names the images from `FW_VERSION`.
- The browser sim (`Dev/sim`) transpiles the pure modules and runs a self-test on every build;
  see [Dev/sim/README.md](../Dev/sim/README.md).
