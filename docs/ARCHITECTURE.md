# Firmware architecture

Arduino core on ESP32-C3 via PlatformIO. The C3 is **single-core** RISC-V; concurrency is
FreeRTOS tasks time-slicing on one core, with the native TWAI driver's ISR buffering CAN
RX independent of scheduling.

## Modules (`Dev/lib/`)

| Module | Responsibility |
|---|---|
| `Telemetry` | Shared snapshot store — a portMUX-guarded struct producers write and consumers read coherently (no task-blocking mutex → no priority inversion on the CAN task) |
| `CanBus` | Native TWAI wrapper. Phase-1 listen-only sniffer + supported-PID scan; Phase-2 Mode 01 request/response helpers |
| `HealthMonitor` | Prioritised warnings engine (CRITICAL/WARN/INFO), evaluated against `vehicle_profile.h` thresholds |
| `Displays` | `OledView` (U8g2) + `TftView` (TFT_eSPI) + `SlideManager` |
| `Imu` | MPU6050 read, g-vector, peak-hold |
| `PowerEstimator` | Accelerometer-dyno HP estimate + 0–100 km/h timer |
| `RevLeds` | WS2812 revmeter / shift-light bands |
| `Inputs` | Debounced buttons → nav / record / recovery events |
| `Backlight` | LEDC PWM, brightness levels persisted to NVS |
| `Recorder` | 50 Hz binary logging to LittleFS + USB `DUMP` export + recovery UI |

## Configuration split

- [`include/config.h`](../Dev/include/config.h) — hardware truth: pin map, feature flags,
  backlight/LEDC settings, task priorities.
- [`include/vehicle_profile.h`](../Dev/include/vehicle_profile.h) — **car truth**: redline,
  shift bands, gear ratios, tyre circumference, traction limit, power-model constants,
  MAP→boost threshold, health thresholds. **The L15A swap / new wheels = edit this file only.**

## Tasks

| Task | Priority | Cadence | Job |
|---|---|---|---|
| CAN | high | event | Phase-1 log / Phase-2 PID scheduler + bus-off recovery |
| IMU | med | 100 Hz | MPU6050 read, g-vector, peak-hold |
| Input | med | 5 ms | debounce → events |
| Render | low | ~30 FPS | OLED full-frame + TFT slide redraw from snapshot |
| RevLED | low | ~60 Hz | RPM → LED bands |

## Data layer — two phases

- **Phase 1 (discovery):** `TWAI_MODE_LISTEN_ONLY`, accept-all filter, streams frames over
  USB-CDC. Confirms protocol/bitrate, tests multi-PID batching, enumerates supported PIDs.
  Zero bus disturbance. This is the `sniffer` build env.
- **Phase 2 (production):** `TWAI_MODE_NORMAL`, active OBD-II Mode 01 (`0x7DF`→`0x7E8`),
  single-frame PIDs, non-blocking request/response state machine, bus-off recovery.
- **Two-tier scheduler:** fast group RPM `0x0C` + speed `0x0D` (~30 Hz for a smooth
  revmeter/gear); slow group coolant/IAT/MAP/LTFT/voltage/throttle/load (~2 Hz).

See [CAN_GUIDE.md](CAN_GUIDE.md) for PIDs and the discovery workflow.

## UI / UX

**Boot (~1.5 s):** OLED `welcome to honda` · TFT `but a lil dutta` → main.

**OLED (persistent):** RPM, ECT, battery V, speed, MAP, IAT, LTFT + a big **gear** digit
whose box **inverts** at the shift threshold (aligned with the LED flash zone).

**NeoPixel:** dim warm-white < 3 k → linear fill to redline; bands green / orange /
hyper-flash orange / solid red (all thresholds from `vehicle_profile.h`).

**TFT slides — LEFT cycles, RIGHT is context-sensitive:**

| Slide | Content | LEFT (short) | RIGHT | LEFT (long) |
|---|---|---|---|---|
| 1 · G-circle | 2-D friction circle: dot = lateral+longitudinal g, 1.0 g outer ring, ~0.72 g danger ring, faint session-peak marker | next | displays on/off | — |
| 2 · Power | calculated crank HP + session peak + 0–100 timer + **warnings box** | next | displays on/off | — |
| 3 · Recording | REC status, run #, elapsed, sample count, storage | next | **record start/stop** | **recovery UI** |

Recording runs in the background once started (`●REC` on every slide; RIGHT only stops it on
slide 3). Displays-off blanks OLED+TFT+LEDs; the first button press while off just wakes.

**Aesthetic:** glassmorphic black TFT, orange/red/white only, clean sans.

## Derived signals

- **Gear:** RPM ÷ road-speed matched to `gearRatios[]` within tolerance; no match / clutch-in
  → `N`/`–`. Optional auto-learn by clustering RPM/speed pairs.
- **Power:** fuse MPU6050 longitudinal g (high-rate, grade-biased) with the speed derivative
  (grade-immune) → true acceleration; `P ≈ (m·a + F_aero + F_roll)·v`, corrected to crank HP.
  Accurate on flat WOT pulls; a peak-hold/pull tool, not a steady-state dyno.

## Storage

LittleFS partition labelled `littlefs` (subtype `spiffs`). Runs are numbered sequentially
(no RTC): `run_0007.bin`, frozen binary format read by both the on-device recovery UI and the
serial `DUMP <n>` → CSV export.
