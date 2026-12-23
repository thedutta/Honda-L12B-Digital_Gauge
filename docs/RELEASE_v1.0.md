# Brio Gauge v1.0.0 — release report

> **Historical.** This is the v1.0.0 report (2026-12-18), kept as it was written apart from the
> flashing commands. For everything since (IMU calibration, the G ellipse, ALTITUDE, SETTINGS,
> the new button map, dark mode, lap markers, the companion app) see [CHANGELOG.md](../CHANGELOG.md).
> The current firmware is **v1.0.13**. Where this report describes the menu, the button roles,
> RETUNE or the smart-ranking toggle, it's out of date: see [UX_SPEC.md](UX_SPEC.md).

Everything below compiles (car, demo and sniffer builds) and passes the sim self-test (every
preset, scenario and fault, plus 9 reliability checks). **None of it has run on the car or the
real panel yet**; the list at the end is what to check on the first drive.

## Flash it
Only the current version's images are kept in `Dev/release/` (v1.0.0's are gone). Today that's `brio_gauge_v1.0.19_factory.bin`: bootloader, partitions and app in one file, flashed at 0x0.

```
cd Dev
~/.platformio/penv/Scripts/python.exe -m esptool --chip esp32c3 write_flash 0x0 release/brio_gauge_v1.0.19_factory.bin
```
- **Rebuild from source** with `python tools/make_release.py`, or flash straight from the source tree with `pio run -e brio_gauge -t upload`. To rebuild v1.0.0 itself, check out tag `v1.0.0` first.
- **App-only image:** `brio_gauge_v1.0.19_app.bin` goes at 0x10000. Reflashing the app never erases recorded runs, settings or the IMU calibration. The factory image erases settings and IMU calibration (see Dev/README.md).
- **Checksums** are in `release/SHA256SUMS.txt`.
- **First boot:** the gauge formats its recording storage, which adds a few seconds of black screen before the splash. This happens once.

## What v1.0 does
| Area | Behaviour | Where |
|---|---|---|
| ECU | **Bitrate:** found by listening first (never transmits at a wrong bitrate) and stored. **Addressing:** functional 0x7DF, falling back to physical 0x7E0, because some Hondas are reported to ignore functional requests. **PIDs:** reads the supported-PID maps, then polls the fast set at ~8–10 Hz in its own task. **Fault codes:** Mode 03 stored codes are read over ISO-TP, so NOTES shows `CHECK ENGINE P0420`. **Dropouts:** reconnects with back-off. | `lib/Obd`, `lib/CanBus` |
| Sensors | **IMU:** GY-521, accepting MPU6050 and its clones (WHO_AM_I 0x68/0x70/0x72/0x98). **Barometer:** GY-BMEP280, BMP or BME detected by chip ID. **Mount angle:** "up" is levelled from gravity, "forward" is learned while driving, both stored. **Bus faults:** I²C bus recovery, a 10 ms timeout, re-probing every 2 s. | `lib/Sensors` |
| Screen | DYNAMIC: notes and the four-gauge temps strip on top. ENGINE, RECORD, RETUNE. The A+B menu. The priority ladder 9–0, the layout arbiter, the morph and exit animations. | `lib/Ui`, `include/theme.h`, docs/UX_SPEC.md |
| LEDs | Rpm bar, 8 Hz red flash, calm mode, cold teal, P9 alert, startup sweep. Blank on stale data. | `lib/RevLed` |
| Recording | **Capture:** 10 Hz samples to flash; a power cut loses at most ~2 s. **Stats:** top/average speed, distance, peak cornering g (left and right), accel and brake g, combined g, peak rpm and bhp, best 0–100, fuel used, average km/L, max ECT/IAT, grade range. **Storage:** about 12 h of driving, with the oldest runs deleted automatically when space runs low. | `lib/Recorder`, docs/RECORDING.md |
| Export | USB cable + `tools/brio_export.py`: writes `rNNNN.json` (summary + every sample) and `rNNNN.csv`, checked by CRC. | `lib/Console`, `tools/brio_export.py` |
| Buttons | **Timing:** 25 ms debounce, 600 ms long press, 0.8 s chord. **Edge cases:** held-at-boot ignored; a short press while dark only wakes; no long-press misfire while the other button is down. | `lib/Inputs`, `src/main.cpp` |
| Reliability | **Stale data:** dimmed, never frozen; rpm, gear and fuel are never shown stale. **Bad readings:** NaN/inf can't poison a filter. **Hangs:** the loop watchdog resets a hung loop in ~5 s. **Bus:** CAN bus-off restarts the driver. **Logging:** USB logging can never block. | everywhere; sim self-test §5 |

### Export recorded drives
Plug the gauge into a computer over USB-C. It keeps running; the car can be off if USB powers it. Then, from `Dev/`:
```
~/.platformio/penv/Scripts/python.exe tools/brio_export.py list
~/.platformio/penv/Scripts/python.exe tools/brio_export.py export      # new runs → ./brio_runs/
```
- The port is found automatically.
- Each run gives you `rNNNN.json` (summary + samples) and `rNNNN.csv` (opens in Excel or Sheets).
- Other commands: `delete N`, `export --all`.
- Why USB serial: it's the simplest reliable option. It needs no Wi-Fi (kept off for the power budget and interference), and every transfer is CRC-checked and retried. The protocol is in docs/RECORDING.md.

## Fixed in this pass (from a full audit)
- **Warnings card:** didn't redraw when a message's text changed (e.g. rising coolant) or when it was acknowledged.
- **Preset change during an unacknowledged P9:** caused a double rebuild and a glitch. It's now refused with a toast.
- **Leaving cards:** a card that was never drawn still played the exit glitch.
- **NaN/inf readings:** one bad reading could permanently break the grade and power filters, and pin the hero card.
- **Button redraws:** rendered with data from before the press.
- **Screen off:** buttons acted invisibly while dark, and the recording clock started from the wake time.
- **FUEL TRIM:** flapped between P5 and P6 near 20 %, which kept cancelling its acknowledgement. Now has hysteresis.
- **LED bar:** could show frozen rpm, even mid red-flash, for 3 s after a CAN dropout.
- **Smoothing:** was frame-rate-dependent; it's now exponential.
- **ENGINE preset:** redrew the full screen 10× a second even when static. The toast also redrew for its whole life instead of just its slide.
- **Chord:** a slow chord could fire a long press first.
- **Splash end:** a press landing exactly as the splash ended was lost.
- **Simulator only:** the hash didn't wrap at 32 bits, so long cards (RECORD, NOTES) never redrew in the sim.
- **Cleanup:** removed dead config flags, unused task priorities, the stale backlight constants and dead Insights code.

## What I need from you
1. **Pins 6 ↔ 14 resistance at the OBD port** (ignition off). ~60 Ω means CAN, which this firmware needs. If it's open, the car is K-line only and needs a different transceiver.
2. **First drive with a laptop on USB** (`pio device monitor` in `Dev/`). Paste me these lines:
   - `I2C: …`: which IMU and barometer dies you actually have.
   - `OBD: ECU found @ … via 0x7DF/0x7E0, PIDs …`: the bitrate, the addressing, and which PIDs your ECU supports.
   - `REC: …`: the storage mount.
3. **On the panel, check:**
   - Text edges look smooth.
   - Motion looks smooth. The GRADE hero card is the heaviest to draw.
   - The image isn't upside down; if it is, set `TFT_ROTATION` to 3.
   - Brightness steps look right in the menu.
4. **IMU orientation: a one-time calibration, done at the car.** Both results are stored permanently, and every grade, cornering and braking number is computed from them.
   - **Level ("up"):** park on a properly flat surface, engine idling, nobody moving in the car. Open the menu (hold A+B), go to **LEVEL IMU** and press B. It records how gravity sits on the sensor after 2 s of stillness. This fixes the mount's tilt; check that GRADE then reads 0.0°.
   - **Forward:** gravity can't show which horizontal direction is the car's nose. Do one firm, straight brake from about 30 km/h on a level road, or a straight pull. The gauge learns forward from that push and locks it.
   - **Check:** the serial banner should then say `level stored, fwd learned`. Grade, G and the recorder's cornering, accel and brake g all depend on these two steps.
   - **Redo it** only if the gauge is remounted at a different angle.
5. **Fuel calibration:** fill up, drive a tank, and tell me the litres. That sets `kFuelCal` in `include/vehicle_profile.h`.
6. **Any bug:** what you pressed, what you saw, and the serial log if a laptop was connected.

## Known limits / next
- **RETUNE** is still a placeholder page.
- **Mode 07** (pending codes) isn't read yet; stored codes are.
- **The menu doesn't have** units or the fill-up calibration flow yet.
- **Flash writes stall both tasks** briefly on the single-core C3. The recorder batches them every 1.5 s; if a hitch is visible, raise `REC_SYNC_MS`.
- **Font switching** in TFT_eSPI re-parses the font each time. If the frame time is high on hardware, that's the first thing to profile.
- **Research:** there's no public Brio-specific OBD project. The 2012 India Jazz, City and Brio cars are expected to be ISO 15765-4 CAN at 500k, and the firmware handles 250k and physical addressing in case they aren't.
