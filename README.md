# Brio Gauge

A custom, 3D-printed **dual-screen telemetry gauge** for a 2012 Honda Brio — live
engine data, an IMU-driven g-force display, a NeoPixel shift-light, and on-device
data recording, built around an **ESP32-C3 SuperMini**.

![Concept render — A-pillar mount, night](Media/Car_Gauge%20v4.png)

> Status: **early development.** Hardware pinout and firmware architecture are locked;
> the scaffold and CAN diagnostic tool build and flash. See [Roadmap](#roadmap).

---

## What it does

- **Top OLED (SSD1309, I²C):** dense always-on stat readout — RPM, coolant, battery
  voltage, speed, MAP, IAT, fuel trim — plus a large **calculated gear** digit that
  inverts when it's time to shift up.
- **Bottom TFT (ILI9341 240×320, SPI):** glassmorphic colour slides you cycle through —
  1. a **2-D friction-circle** g-display (lateral + longitudinal g, traction-limit ring),
  2. **calculated engine power** (accelerometer-dyno) + a smart prioritised **warnings box**,
  3. a **data-recording** screen.
- **8× WS2812 shift-light:** warm-white idle → green → orange → hyper-flash → red across
  the rev range.
- **MPU6050 IMU:** lateral/longitudinal g with session peak-hold.
- **2 buttons:** slide navigation, display on/off, and record start/stop.
- **50 Hz data recording** to on-board flash, exportable over USB.

Engine data comes from the **OBD-II port** (ISO 15765-4 CAN, active Mode 01 polling),
with a listen-only sniffer for discovery. The whole thing runs off a switched 12 V
ignition feed through an automotive USB charger.

---

## Repository layout

```
Brio_Gauge/
├── Dev/                    ← PlatformIO firmware project
│   ├── platformio.ini      ← two envs: brio_gauge (main) + sniffer (CAN tool)
│   ├── include/            ← config.h (pin map) + vehicle_profile.h (car constants)
│   ├── lib/                ← Telemetry, CanBus, … (one module per folder)
│   └── src/main.cpp
├── docs/
│   ├── HARDWARE.md         ← pinout, power, BOM, soldering notes
│   ├── WIRING.md           ← protoboard soldering reference (physical side tables)
│   ├── ARCHITECTURE.md     ← firmware design, tasks, data flow, UX
│   └── CAN_GUIDE.md        ← protocol testing (no scanner), sniffer usage, PIDs
├── CAD/                    ← 3D-printed enclosure (WIP)
└── Media/                  ← renders, mockups
```

---

## Getting started

Requires [PlatformIO](https://platformio.org/) (the VS Code extension is easiest).

```bash
cd Dev

# Build the main gauge firmware
pio run -e brio_gauge

# Build + flash the CAN diagnostic tool (board on USB)
pio run -e sniffer -t upload
pio device monitor          # 115200 baud, native USB-CDC
```

The **`sniffer`** firmware is the tool you use to characterise the car's bus before
trusting the data layer — see [docs/CAN_GUIDE.md](docs/CAN_GUIDE.md).

---

## Key design choices

- **Swap-proof by construction.** The car is getting an L15A engine, new wheels and
  tyres. Every car-specific constant — redline, shift bands, gear ratios, tyre size,
  traction limit, power-model mass/drag — lives in a single
  [`vehicle_profile.h`](Dev/include/vehicle_profile.h). The swap is a config edit.
- **Boot-safe pinout.** The ESP32-C3's three strapping pins (GPIO2/8/9) only carry roles
  whose idle state already satisfies the boot requirement (TFT CS/DC, BOOT). No bus or
  button that could be pulled low at power-on sits on a strapping pin. See
  [docs/HARDWARE.md](docs/HARDWARE.md).
- **Single-core-aware.** The C3 is single-core; the native TWAI driver's ISR buffers CAN
  frames independent of task scheduling, so display rendering never drops frames.

---

## Roadmap

- [x] Scaffold: PlatformIO project, pin map, vehicle profile, telemetry store
- [x] CAN Phase-1 sniffer + supported-PID enumeration (the `sniffer` env)
- [ ] Displays + boot screens (OLED + TFT bring-up, easter-egg splash)
- [ ] CAN Phase-2: active Mode 01 polling scheduler
- [ ] RevLeds + gear calc + OLED live stats
- [ ] IMU + friction-circle slide
- [ ] Power estimator + warnings box
- [ ] Recorder + recovery UI + USB export
- [ ] Backlight config + NVS persistence + polish

---

## License

MIT — see [LICENSE](LICENSE). Change it if you'd prefer something else; it's your project.
