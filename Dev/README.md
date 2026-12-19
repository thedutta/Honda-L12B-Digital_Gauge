# Dev — firmware (PlatformIO)

See the [top-level README](../README.md) and [docs/](../docs/) for the full picture.
Firmware version: `FW_VERSION` in `include/config.h` (1.0.0).

## Environments

| Env | Purpose |
|---|---|
| `brio_gauge` | Main gauge firmware (OBD over CAN, IMU + baro over I²C) |
| `demo` | `-D FEATURE_DEMO=1`: scripted drive from `lib/Demo` instead of CAN/I²C, for the bench |
| `sniffer` | `-D APP_SNIFFER=1`: CAN diagnostic tool — listen-only sniffer + supported-PID scan over USB-CDC |

## Build / flash

```bash
pio run -e brio_gauge -t upload       # build + flash the gauge
pio run -e demo -t upload             # bench demo (106 s loop after a 24 s warm-up idle)
pio run -e sniffer -t upload          # build + flash the CAN tool
pio device monitor                    # 115200 baud (native USB-CDC)
```

Release image (bootloader + partitions + app, flashed at 0x0):

```bash
python -m esptool --chip esp32c3 write_flash 0x0 release/brio_gauge_v1.0.0_factory.bin
python tools/make_release.py          # rebuilds release/*.bin + SHA256SUMS.txt from source
```

`release/brio_gauge_v1.0.0_app.bin` is the app alone (0x10000); it leaves recordings intact.
Use PlatformIO's Python (`~/.platformio/penv/Scripts/python.exe`) if esptool isn't installed.

## Where things live

- `include/config.h` — pin map (as wired), I²C/SPI/LEDC/button timing, LED cap, frame periods, `FW_VERSION`.
- `include/vehicle_profile.h` — all car-specific constants (edit this for the L-series swap).
- `include/theme.h` — colours and motion timings; `include/fonts/brio_fonts.h` — baked smooth fonts.
- `partitions.csv` — `app0` 0x280000 at 0x10000; `littlefs` (subtype `spiffs`) 0x160000 at 0x290000 for recordings.
- `src/main.cpp` — setup, task start-up, the loop, button → action mapping, menu actions.

| Module (`lib/`) | Job |
|---|---|
| `Telemetry` | Shared raw-data store (spinlock-guarded snapshot) |
| `CanBus` | TWAI driver wrapper, OBD request/response, sniffer console |
| `Obd` | ECU poller task: bitrate detection, Mode 01 schedule, Mode 03 DTCs over ISO-TP |
| `Sensors` | Register-level GY-521 (MPU6050 family) + GY-BMEP280 drivers, levelling, forward learning |
| `Insights` | Everything derived: gear, warmth, fuel, λ, power, grade, context scores, notes |
| `Ui` | The TFT: presets, smart ranking, cards, animations, splash, menu, backlight |
| `RevLed` | WS2812 bar modes and colours (perceptual brightness) |
| `Inputs` / `Buttons` | Button state machine / its interrupt-driven front end |
| `Recorder` | 10 Hz drive logger on LittleFS, run stats |
| `Console` | USB-CDC line protocol for export (`hello ls sum bin rm rmall df ledtest`) |
| `Demo` | Scripted drive for the `demo` env and the browser sim |

| Tool (`tools/`) | Job |
|---|---|
| `brio_export.py` | Pull recordings over USB: `list`, `export`, `delete` (docs/RECORDING.md) |
| `make_release.py` | Build `brio_gauge` and write the factory/app images + checksums |
| `make_vlw.py` | Bake the TTF fonts in `assets/fonts` into `include/fonts/brio_fonts.h` |
| `patch_tft_espi.py` | Pre-build script: TFT_eSPI ESP32-C3 SPI-base fix (below) |

`sim/` holds the browser simulator; see [sim/README.md](sim/README.md).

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
  boot banner, logs and the export console. Logging never blocks (TX timeout 0).
- **LittleFS** partition uses subtype `spiffs` but is labelled `littlefs` — mounted with
  that label by `lib/Recorder`; the first boot formats it.
- **Sensors** use the register-level drivers in `lib/Sensors`, not the stock Arduino
  libraries, which reject the clone dies these modules ship with.
