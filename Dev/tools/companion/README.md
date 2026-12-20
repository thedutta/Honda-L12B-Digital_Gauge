# Brio Gauge Companion

A browser app for the gauge: pull recorded runs off it, chart them, watch the ECU live over
USB, record live sessions, and run the guided fuel-economy diagnosis. Plain HTML + ES modules,
no build step, no internet: everything it needs is in this folder.

## Run it

```bash
cd Dev/tools/companion
python -m http.server 8000
```

Open http://localhost:8000 in **Chrome or Edge** (Web Serial only works there, and only on
`localhost` or https). Plug in the gauge, click **Connect**, and pick the Espressif port (COM7).

Without a device you can still open saved `.bin` runs (Runs tab) and saved live sessions
(Diagnose tab, "Analyse a saved session"). Testing aids:

* `?open=testdata/r0001.bin` loads a run file served from this folder.
* `?mock` fakes a connected gauge streaming synthetic live data (nothing is sent anywhere).

## Tabs

| Tab | What it does |
|---|---|
| Connect | Connect / disconnect, firmware and storage from `hello` + `df`, a raw console. |
| Runs | `ls` + `sum N` per run; **Download + view** (`bin N`, CRC-checked, progress, saved as `rNNNN.bin`), Save, Delete, Delete all; **Open .bin** from disk. The viewer charts rpm, speed, throttle, load, MAP, coolant, IAT, timing, fuel L/h, lateral / long G and grade with a shared cursor (drag = zoom, wheel = zoom at cursor, double-click = reset), and works out km/L for the run, split into idle (< 3 km/h), city (< 40 km/h) and cruise. |
| Live | `live on`: tiles for every ECU value incl. trims, O2 volts, fuel-system status, MIL / codes, plus the last 60 s charted. **Record session** keeps every line; download as CSV or JSON. |
| Diagnose | Steps through `diag.js`'s `TESTS` one at a time, checks each step's conditions live with a timer, tags samples with the step id, then ranks the results of `diagnose(session)`. It can also analyse a saved CSV/JSON session. If `diag.js` is missing it says "Diagnostics module not ready yet". |
| Tunes | Placeholder: pushing tunes to the ECU is future work. |

km/L uses the gauge's own fuel estimate (the speed-density L/h field), so it is only as good
as that estimate's calibration. Integration matches the firmware: interval mean of both ends,
gaps over 1 s skipped.

## Console quirks (hard-won)

* 115200 baud (ignored by the C3's USB-Serial-JTAG, but set it anyway).
* **Opening the port resets the chip** unless DTR and RTS are both held false. The app calls
  `port.setSignals({dataTerminalReady:false, requestToSend:false})` right after `open`. A
  reset can still happen, so it then repeats `hello` for up to 15 s until the boot finishes.
* Commands take a space: `sum 1`, `bin 1` (`sum1` is an error).
* `bin N` replies `BIN <n>\n`, then exactly n raw bytes, then `END <crc32 hex>\n` (standard
  CRC-32, same as `zlib.crc32`). Boot log and other text can arrive before `BIN`, so the app
  parses a byte stream, not lines. A CRC mismatch is retried once.
* Only one program can hold the port: close `pio device monitor` (or `brio_export.py`) if
  Connect fails to open it.

## Firmware: `live on|off`

Added in `Dev/lib/Console/Console.cpp`. `live on` replies `OK live on`, then about every
200 ms prints one line from the Telemetry snapshot (plus fuel L/h, grade and gear from Insights):

```
L t=123456 rpm=812 kmh=0 map=36 tps=11.4 load=21.6 ect=88 iat=34 stft=2.3 ltft=-7.8 o2a=0.115 o2b=0.690 adv=10.5 v=14.21 fss=2 mil=0 dtc=0 fuel=0.82 can=1 live=1 lat=0.01 lon=-0.02 grade=0.3 gear=0 baro=96.4 codes=P0171,P0420
```

* `t` = gauge millis; `fss` = PID 0x03 A (1 OL cold, 2 CL, 4 OL load/decel, 8 OL fault, 16 CL fault);
  `can` = ECU link up, `live` = data fresh (< 1 s); `baro` = BMP280 kPa or `-`; `codes` = stored DTCs or `-`.
* Engine values are the last polled values; with `can=0` the app treats them as missing (null).
* Lines are only emitted between replies, never inside a `bin` transfer, and streaming stops
  when the host closes the port. `live off` stops it. `help` lists it.
* Needs a firmware build that has it: `pio run -e brio_gauge -t upload` from `Dev/`.

## Files

`index.html`, `style.css`, `app.js` (tabs, connect panel), `serial.js` (Web Serial link and
byte-stream parser), `parse.js` (pure: `.bin` decoder, CRC-32, economy, live-line and session
CSV/JSON), `charts.js` (canvas strip charts), `runs.js`, `live.js`, `diagnose.js`, and `diag.js`
(diagnosis logic, written separately).

## Tests

```bash
python testdata/gen_testdata.py   # regenerate the synthetic files (independent Python encoder)
node test_parse.mjs               # .bin decode, stride / torn tail, km/L split, live lines, CSV, serial stream + CRC
```
