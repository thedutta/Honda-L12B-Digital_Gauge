# Dev — firmware (PlatformIO)

See the [top-level README](../README.md) and [docs/](../docs/) for the full picture.

## Environments

| Env | Purpose |
|---|---|
| `brio_gauge` | Main gauge firmware |
| `sniffer` | CAN diagnostic tool — listen-only sniffer + supported-PID scan over USB-CDC |

## Build / flash

```bash
pio run -e brio_gauge                 # build main firmware
pio run -e sniffer -t upload          # build + flash the CAN tool
pio device monitor                    # 115200 baud (native USB-CDC)
```

## Where things live

- `include/config.h` — pin map, feature flags, backlight/LEDC, task priorities.
- `include/vehicle_profile.h` — all car-specific constants (edit this for the L15A swap).
- `lib/<Module>/` — one folder per subsystem (Telemetry, CanBus, …).
- `src/main.cpp` — entry point; `-D APP_SNIFFER` selects the diagnostic build.

## Build notes

- Native USB-CDC (`ARDUINO_USB_CDC_ON_BOOT=1`) — `Serial` is the USB port; UART0 (GPIO20/21)
  stays free for I/O.
- TFT_eSPI is configured entirely via `platformio.ini` build flags (no `User_Setup.h`).
- LittleFS partition uses subtype `spiffs` but is labelled `littlefs` — mount with
  `LittleFS.begin(true, "/littlefs", 10, "littlefs")`.
