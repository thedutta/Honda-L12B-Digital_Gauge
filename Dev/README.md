# Dev — firmware (PlatformIO)

See the [top-level README](../README.md) and [docs/](../docs/) for the full picture.
Firmware version: `FW_VERSION` in `include/config.h` (1.0.11). Every build that goes to the car
gets a new number and a [CHANGELOG](../CHANGELOG.md) entry.

## Environments

| Env | Purpose |
|---|---|
| `brio_gauge` | Main gauge firmware (OBD over CAN, IMU + baro over I²C) |
| `demo` | `-D FEATURE_DEMO=1`: scripted drive from `lib/Demo` instead of CAN/I²C, for the bench |
| `sniffer` | `-D APP_SNIFFER=1`: CAN diagnostic tool — listen-only sniffer + supported-PID scan over USB-CDC |

## Build / flash

Requires [PlatformIO](https://platformio.org/) (the VS Code extension is easiest).

```bash
pio run -e brio_gauge -t upload       # build + flash the gauge
pio run -e demo -t upload             # bench demo (106 s loop after a 24 s warm-up idle)
pio run -e sniffer -t upload          # build + flash the CAN tool (docs/CAN_GUIDE.md)
pio device monitor                    # 115200 baud (native USB-CDC)
```

## Release images

`release/` holds the images for the current `FW_VERSION`, named `brio_gauge_v<FW_VERSION>_*`:

| File | Flash at | What |
|---|---|---|
| `brio_gauge_v1.0.11_factory.bin` | 0x0 | bootloader + partition table + boot_app0 + app, in one file. It spans the NVS partition (filled with 0xFF), so it **erases settings, IMU calibration and the stored OBD bitrate**. Recordings survive |
| `brio_gauge_v1.0.11_app.bin` | 0x10000 | the app alone: keeps recordings, settings and IMU calibration. Use it for updates |
| `SHA256SUMS.txt` | | checksums of both |

```bash
python -m esptool --chip esp32c3 write_flash 0x0 release/brio_gauge_v1.0.11_factory.bin
python -m esptool --chip esp32c3 write_flash 0x10000 release/brio_gauge_v1.0.11_app.bin   # app only
python tools/make_release.py          # rebuild release/*.bin + SHA256SUMS.txt from source
```

- Use PlatformIO's Python (`~/.platformio/penv/Scripts/python.exe` on Windows) if esptool isn't
  installed elsewhere.
- The LittleFS recording partition is not in the image, so reflashing never erases recorded runs.
- First boot on a blank chip formats the recording partition: a few seconds of black screen, once.

## Where things live

- `include/config.h` — pin map (as wired), I²C/SPI/LEDC/button timing, LED cap, frame periods, `FW_VERSION`.
- `include/vehicle_profile.h` — all car-specific constants (edit this for the L-series swap):
  rev bar, gear ratios, tyre, G-dial limits, altimeter reference and home elevation, power and fuel model, health thresholds.
- `include/theme.h` — colours and motion timings; `include/fonts/brio_fonts.h` — baked smooth fonts.
- `partitions.csv` — `app0` 0x280000 at 0x10000; `littlefs` (subtype `spiffs`) 0x160000 at 0x290000 for recordings.
- `src/main.cpp` — setup, task start-up, the loop; performs the hardware effects that `lib/Shell` returns for a button press.

| Module (`lib/`) | Job |
|---|---|
| `Telemetry` | Shared raw-data store (spinlock-guarded snapshot) |
| `CanBus` | TWAI driver wrapper, OBD request/response, sniffer console |
| `Obd` | ECU poller task: bitrate detection, Mode 01 schedule, Mode 03 DTCs over ISO-TP |
| `Sensors` | Register-level GY-521 (MPU6050 family) + GY-BMEP280 drivers, levelling, forward learning, gyro-fused pitch |
| `Insights` | Everything derived: gear, warmth, fuel, λ, power, grade, context scores, notes |
| `Shell` | Pure: the button map (one resolver for actions and the legend), the SETTINGS page model, gauge power (dark / peek) |
| `Settings` | Pure: the settings registry (key, range, default) and deferred-write bookkeeping; the altimeter maths |
| `SettStore` | Settings ↔ NVS (namespace `gauge`), batched writes after the frame (hardware only) |
| `Ui` | The TFT: pages, smart ranking, cards, legend chip, SETTINGS page, animations, splash, backlight, dark mode |
| `RevLed` | WS2812 bar modes and colours (perceptual brightness, LED BRIGHTNESS setting) |
| `Inputs` / `Buttons` | Button state machine / its interrupt-driven front end |
| `Recorder` | 10 Hz drive logger on LittleFS, run stats, lap markers |
| `Console` | USB-CDC line protocol (below) |
| `Demo` | Scripted drive for the `demo` env and the browser sim |

| Tool (`tools/`) | Job |
|---|---|
| `brio_export.py` | Pull recordings over USB: `list`, `export`, `delete` (docs/RECORDING.md) |
| `companion/` | Browser app (Web Serial): runs, charts, live view, fuel-economy diagnosis ([README](tools/companion/README.md)) |
| `make_release.py` | Build `brio_gauge` and write the factory/app images + checksums, named from `FW_VERSION` |
| `make_vlw.py` | Bake the TTF fonts in `assets/fonts` into `include/fonts/brio_fonts.h` |
| `patch_tft_espi.py` | Pre-build script: TFT_eSPI ESP32-C3 SPI-base fix (below) |

`sim/` holds the browser simulator; see [sim/README.md](sim/README.md).

## USB console

115200 baud, one command per line, close any other serial monitor first. Full protocol:
[docs/RECORDING.md](../docs/RECORDING.md).

| Command | What |
|---|---|
| `hello`, `ls`, `sum N`, `bin N`, `rm N`, `rmall`, `df` | Recordings (used by `brio_export.py` and the companion app) |
| `live on` / `live off` | One `L t=.. rpm=.. kmh=.. … grade=.. gear=.. baro=.. codes=..` line every ~200 ms |
| `settings`, `get K`, `set K V`, `reset K` | Read and change settings (keys: `bright ledb hints autoon slp slpsrc homedm seenmap`) |
| `imu` | Raw accel, the stored "up" and "forward" vectors, level / forward-learned flags, pitch, rest state, gyro bias |
| `imucal ux uy uz fx fy fz` | Store the IMU mount directly (sensor frame); marks both as calibrated |
| `ledtest` | 8 s of red, green, blue, white on every LED |
| `help` | Lists the commands |

## Build notes

- **TFT_eSPI patch:** `tools/patch_tft_espi.py` runs before every build (`extra_scripts`).
  TFT_eSPI's ESP32-C3 port uses `SPI2_HOST` (= 1), but this core's `REG_SPI_BASE(1)`
  is 0, so every SPI register pointer is null and `tft.init()` panics with a Store access
  fault, boot-looping the gauge. The script forces `REG_SPI_BASE` to the SPI2 block. It is
  idempotent and re-applies itself after a library reinstall; if TFT_eSPI changes and the
  pattern isn't found, the build stops.
- **TFT_eSPI** is configured entirely via `platformio.ini` build flags (no `User_Setup.h`).
  `BL_MOSI_SWAPPED=1` selects the as-wired pins (MOSI GPIO21, backlight GPIO3); a
  `static_assert` in `src/main.cpp` keeps `config.h` and the TFT flags in step.
- **Native USB-CDC** (`ARDUINO_USB_CDC_ON_BOOT=1`) — `Serial` is the USB port, used for the
  boot banner, logs and the console. Logging never blocks (TX timeout 0).
- **LittleFS** partition uses subtype `spiffs` but is labelled `littlefs` — mounted with
  that label by `lib/Recorder`; the first boot formats it.
- **Sensors** use the register-level drivers in `lib/Sensors`, not the stock Arduino
  libraries, which reject the clone dies these modules ship with.
- **Pure modules** (`Shell`, `Settings`, `Insights`, `Ui`, `RevLed`, `Inputs`, `Demo`, `Telemetry`)
  keep to the sim transpiler's style: POD structs in headers, free functions and file-static
  state in the `.cpp`, switch statements instead of brace-initialised struct arrays.
