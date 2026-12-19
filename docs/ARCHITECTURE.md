# Firmware architecture

Arduino core on ESP32-C3 via PlatformIO (`Dev/`). The C3 is **single-core** RISC-V;
concurrency is FreeRTOS tasks time-slicing on one core, with the native TWAI driver's ISR
buffering CAN RX independent of scheduling. Screen, LED and button behaviour is specified
in [UX_SPEC.md](UX_SPEC.md); this doc covers how the code is put together.

## Data flow

```
producers ──► Telemetry (raw) ──► Insights (derived) ──► Ui (TFT)  + RevLed (LEDs, own task)
(Obd task + Sensors, or Demo)                       └──► Recorder (LittleFS, writer task)
buttons (GPIO IRQ → btn task → queue) ──► loop: handleInput ──► Ui / Recorder / Insights
USB-CDC ◄──► Console (export protocol, ledtest)
```

## Modules (`Dev/lib/`)

| Module | Responsibility |
|---|---|
| `Telemetry` | Shared raw snapshot store: producers write their fields, consumers take a coherent `snapshot()`. A short portMUX critical section, no mutex, so no priority inversion stalls the OBD task |
| `CanBus` | Native TWAI wrapper: listen-only / normal modes, bitrate switch, bus-off recovery, OBD request/response (functional 0x7DF or physical 0x7E0), and the `sniffer` env's console |
| `Obd` | ECU poller task: bitrate detection (listen first, stored in NVS), supported-PID maps, Mode 01 schedule, Mode 03 stored DTCs over ISO-TP, reconnect with back-off |
| `Sensors` | Register-level drivers for the GY-521 (MPU6050 family, die identified by WHO_AM_I) and GY-BMEP280 (BMP280/BME280 by chip ID); car-frame levelling and forward learning (NVS); I²C bus recovery and re-probing |
| `Insights` | Everything inferred: gear, warmth and cold shift point, fuel flow and km/L, λ state, power, grade, the context scores (push / twisty / hill / thermal / economy) and the prioritised notes (P9 … P0) |
| `Ui` | The 320×240 TFT: presets, smart ranking and layout arbiter, card rendering through one 320×40 strip sprite, animations, splash, A+B menu, toasts, backlight (LEDC) |
| `RevLed` | WS2812 bar: startup / alert / no-push / calm / normal modes, perceptual (CIE L*) brightness capped at `LED_MAX_PERCEIVED` |
| `Inputs` | Button state machine (leading-edge debounce, long press, chord); `pollRaw()` also drives the sim |
| `Buttons` | Interrupt-driven hardware front end for `Inputs`: GPIO IRQ → task → event queue |
| `Recorder` | 10 Hz drive logger on LittleFS, run stats, summary JSON, space management |
| `Console` | Non-blocking USB-CDC line protocol for `tools/brio_export.py` (+ `ledtest`) |
| `Demo` | Scripted drive for the `demo` env and the browser sim |

## Configuration split

- [`include/config.h`](../Dev/include/config.h) — hardware truth: pin map as wired
  (`BL_MOSI_SWAPPED` selects MOSI GPIO21 / backlight GPIO3), I²C addresses, IMU default
  axes, LED cap and frame period, button timings, backlight LEDC settings, `FW_VERSION`.
  The TFT_eSPI pins are repeated as build flags in `platformio.ini`; a `static_assert` in
  `src/main.cpp` stops the build if the two disagree.
- [`include/vehicle_profile.h`](../Dev/include/vehicle_profile.h) — **car truth**: redline,
  rev-bar range and bands, cold-engine rules, calm mode, gear ratios, tyre circumference,
  traction limit, power and torque model, fuel model (E20), health thresholds.
  **The engine swap / new wheels = edit this file only.**
- [`include/theme.h`](../Dev/include/theme.h) — colours, layout and motion timings.

## Tasks

| Task | Priority | Cadence | Job |
|---|---|---|---|
| `btn` | 4 | GPIO edge (2 ms glitch filter), 5 ms ticks while held | Run the `Inputs` state machine, queue events, call `ui::interrupt()` to abort the frame in flight |
| `leds` | 3 | 60 Hz (`LED_FRAME_MS` = 16) | `revled::compute` + `show` from the latest telemetry and a published copy of the insights |
| `obd` | 2 | request/response | Connect sequence, Mode 01 polling (fast set ~8–10 Hz, slow set ~2 Hz, ~2 s extras), Mode 03 |
| `rec` | 1 | every `REC_SYNC_MS` (1.5 s) | Drain the sample queue to flash, fsync, summary JSON every 5 s |
| `loop` | 1 | continuous | Sensors (IMU 100 Hz, baro 10 Hz) or Demo, Insights, Recorder sampling, button events, UI frame every `UI_FRAME_MS` (33 ms, ~30 fps), USB console |

- A button event is handled in the same loop pass: input → insights → redraw, without
  waiting for the next frame.
- The loop watchdog is enabled at the end of `setup()` (after a possible first-boot
  format), so a hung loop resets the gauge in ~5 s.
- `Serial` TX timeout is 0: USB logging never blocks when nothing reads the port.

## Boot sequence

1. A constructor drives the backlight pin low before `setup()` runs.
2. `setup()`: Telemetry, banner over USB, NVS prefs (brightness, smart ranking), Insights,
   buttons (interrupts on), Ui (backlight stays off), Recorder mount (first boot formats
   LittleFS), RevLed startup sweep and the `leds` task, splash, then Sensors + Obd (or
   Demo), then the loop watchdog.
3. The backlight fades in over 250 ms once the first splash frame is drawn. The splash
   (WELCOME TO / HONDA) lasts 4.2 s; any button skips it.

## Data layer

- **Discovery (`sniffer` env):** `TWAI_MODE_LISTEN_ONLY`, accept-all filter, streams frames
  over USB-CDC; `normal` + `pids` enumerates supported Mode 01 PIDs. See [CAN_GUIDE.md](CAN_GUIDE.md).
- **Production (`lib/Obd`):**
  1. Try the stored bitrate, else 500 k then 250 k. Listen first: traffic at that bitrate
     confirms it without transmitting. Otherwise ask Mode 01 PID 00.
  2. Address functionally (0x7DF), fall back to physical (0x7E0) if the ECU ignores it.
  3. Read the supported-PID bitmaps (00/20/40) and poll only what the ECU has.
  4. No reply for 1 s → `canOk` false (cards dim, ECU DATA LOST after 1.5 s), reconnect
     with back-off. Bus-off → driver restart.

## Derived signals (Insights)

- **Gear:** rpm ÷ road speed matched to `kGearRpmPerKmh[]` within ±8 %; shown after 0.5 s
  of agreement, hidden within 150 ms when it breaks (clutch in, shifting).
- **Power:** the BHP card is calculated-load × L12B torque curve × rpm. The accelerometer
  dyno (m·a·v + aero + rolling, ÷ drivetrain efficiency; in gear, > 40 % throttle) feeds the
  recorder's peak and 0–100.
- **Grade:** IMU longitudinal specific force minus the speed derivative = gravity component.
- **Fuel:** speed-density estimate (MAP, rpm, IAT, VE, E20 stoichiometry, trims), fuel-cut
  detection, instant and trip km/L.
- **Context scores** (0–1): push, twisty, hill, thermal, economy. Ui turns these into card
  scores for smart ranking ([UX_SPEC.md](UX_SPEC.md) → smart ranking).

## Storage

- `Dev/partitions.csv` (4 MB): `nvs` 0x9000, `otadata` 0xe000, `app0` 0x280000 at 0x10000,
  `littlefs` 0x160000 at 0x290000 (subtype `spiffs`, label `littlefs`).
- NVS: brightness step and smart ranking (`gauge`), OBD bitrate, IMU "up" and "forward".
- Recordings: `/runs/rNNNN.bin` (16-byte header + 28-byte samples) and `rNNNN.json`
  summaries, numbered sequentially (no RTC). Format and export protocol:
  [RECORDING.md](RECORDING.md).

## Build notes

- `tools/patch_tft_espi.py` (pre-build `extra_scripts`) patches TFT_eSPI's ESP32-C3
  `REG_SPI_BASE` bug, which otherwise boot-loops the gauge with a Store access fault in
  `tft.init()`.
- Smooth fonts are baked into flash by `tools/make_vlw.py` (`include/fonts/brio_fonts.h`).
- The browser sim (`Dev/sim`) transpiles the hardware-independent modules and runs a
  self-test on every build; see [Dev/sim/README.md](../Dev/sim/README.md).
