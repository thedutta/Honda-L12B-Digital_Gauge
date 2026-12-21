# Brio Gauge

A custom, 3D-printed telemetry gauge for a 2012 Honda Brio (1.2 L L12B, 5MT, on E20). It reads
the engine over the OBD-II port (CAN), adds an IMU and a barometer, and shows it all on a 2.8"
colour TFT with an 8-LED rev bar underneath. It also records drives to its own flash. It's built
around an ESP32-C3 SuperMini and runs off switched ignition.

![Concept render, A-pillar mount at night](Media/Car_Gauge%20v4.png)

**Status: firmware v1.0.10** (`FW_VERSION` in `Dev/include/config.h`; history in [CHANGELOG.md](CHANGELOG.md)).
The car, demo and sniffer builds compile and pass the simulator self-test. The gauge is running on the car; calibration is still in progress (the `TODO(calibrate)` values in `Dev/include/vehicle_profile.h`).

## Features
- **Pages:** DYNAMIC (smart-ranked cards: NOTES, TEMPS, ECONOMY, GRADE, G, BHP, ALTITUDE, GEAR), MORE, ENGINE (every live value) and RECORD.
- **Notes:** priority-ranked diagnostics (P9 … P0): coolant, voltage, MIL/DTCs with code text, fuel trim, knock, thermostat and more. Urgent ones take over the screen and the LED bar.
- **Rev bar:** 8 × WS2812B, dark below 3000 rpm, then green → yellow → red 8 Hz shift flash. Cold-engine teal and a rev-blip startup.
- **IMU and barometer:** a G dial scaled to the car's measured grip, gyro-fused road grade (needs ECU speed) and barometric altitude.
- **Derived values:** gear, km/L, fuel L/h, bhp from load, λ state and a cold-adjusted shift point.
- **Drive recorder:** 10 Hz samples to flash, safe against power cuts, with lap markers. Export over USB.
- **SETTINGS (A+B):** altimeter reference, brightness, LED brightness, button hints, IMU levelling, AUTO START GAUGE (dark mode) and more.

## Hardware
ESP32-C3 SuperMini, 2.8" ILI9341 SPI TFT, VP230 CAN transceiver, GY-521 IMU, GY-BMEP280 barometer, 8 × WS2812B, 2 buttons, automotive USB charger.
Pinout, power and BOM: [docs/HARDWARE.md](docs/HARDWARE.md). Soldering: [docs/WIRING.md](docs/WIRING.md).

## Flash the release image
```bash
cd Dev
python -m esptool --chip esp32c3 write_flash 0x0 release/brio_gauge_v1.0.10_factory.bin
```
The factory image is for a first install and resets settings and IMU calibration. For updates, flash `brio_gauge_v1.0.10_app.bin` at 0x10000 instead. Building from source and the `demo` and `sniffer` builds are covered in [Dev/README.md](Dev/README.md).

## Buttons
A is the big button (upper right) and moves. B is the small one (lower left) and does things.

| | Tap | Hold (0.6 s) |
|---|---|---|
| **A** | Next page: DYNAMIC → MORE → ENGINE → RECORD | Home (DYNAMIC) |
| **B** | Acknowledge the top note. On RECORD, start a run. While recording, MARK a lap | Start/stop recording, from any page |
| **A+B** | SETTINGS (QUICK while moving) | |

A legend chip in the top right corner shows what each button will do. Full spec: [docs/UX_SPEC.md](docs/UX_SPEC.md).

## Companion app
A browser app (Chrome or Edge, over USB) for runs, charts, a live ECU view and the fuel-economy diagnosis: [Dev/tools/companion/](Dev/tools/companion/README.md).

## Simulator
A browser simulator runs the real firmware, transpiled to JS, over a photo of the gauge. Build it with `python sim/build_sim.py` from `Dev/`: see [Dev/sim/README.md](Dev/sim/README.md).

## Docs
| Doc | What's in it |
|---|---|
| [CHANGELOG.md](CHANGELOG.md) | Every firmware version, newest first |
| [docs/UX_SPEC.md](docs/UX_SPEC.md) | Pages, cards, smart ranking, priority ladder, LED bar, buttons, SETTINGS, dark mode |
| [docs/OS_PLAN.md](docs/OS_PLAN.md) | The owner's final decisions, plus the plan for the button map, legend and settings (phase 1 built, 2–3 planned) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Firmware modules, tasks, data flow, settings store, boot, storage, repo layout |
| [docs/HARDWARE.md](docs/HARDWARE.md) | Pinout and why, power, component notes, BOM |
| [docs/WIRING.md](docs/WIRING.md) | Protoboard soldering reference, by GPIO and by physical side |
| [docs/WIRING_TFT_LEDS.md](docs/WIRING_TFT_LEDS.md) | TFT and WS2812B wiring, the backlight/MOSI swap, first power-on check |
| [docs/CAN_GUIDE.md](docs/CAN_GUIDE.md) | Confirming the bus, the sniffer, PIDs used, the first drive and IMU calibration |
| [docs/RECORDING.md](docs/RECORDING.md) | Drive recorder: file format, power-cut safety, USB console protocol |
| [docs/LED_COLOR.md](docs/LED_COLOR.md) | WS2812B white balance, perceptual brightness, startup fade research |
| [docs/FE_DIAGNOSIS.md](docs/FE_DIAGNOSIS.md) | Low fuel economy: ranked causes, test sequence, the companion's diagnosis thresholds |
| [docs/TUNING_OPTIONS.md](docs/TUNING_OPTIONS.md) | What tuning is possible on the L12B on E20, with and without an intake |
| [docs/DIAGNOSTIC_BRIEF.md](docs/DIAGNOSTIC_BRIEF.md) | The original fuel-economy brief (superseded by FE_DIAGNOSIS) |
| [docs/RELEASE_v1.0.md](docs/RELEASE_v1.0.md) | v1.0.0 release report: first-drive checklist and known limits at the time |

MIT licence: see [LICENSE](LICENSE).
