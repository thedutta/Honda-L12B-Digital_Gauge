# Drive recorder + USB export

The gauge logs drives at **10 Hz** to the on-board LittleFS partition (`littlefs`,
1.375 MB, see `Dev/partitions.csv`) and hands them to a PC over the same USB-C cable
used for flashing. Code: `Dev/lib/Recorder`, `Dev/lib/Console`, `Dev/tools/brio_export.py`.

## Using it

* **Record:** **hold A+B** on any page to start, hold them again to stop. On the RECORD page,
  B on START also starts (and stops) a run.
* **AUTO RECORD** (v1.0.22, on by default): the last 20 min are always on flash. On the RECORD
  page, A moves down to SAVE LAST 10 MIN or SAVE LAST 20 MIN and B copies them into a normal run
  (toast `SAVED m:ss AS RUN n`). Switching AUTO RECORD off (SETTINGS → RECORDING) deletes the loop.
* **Lap marker:** while recording, a **B tap** (when no note is waiting to be acknowledged)
  marks the next sample (flag bit 5) and toasts `MARK n`. SETTINGS → RECORDING shows the
  storage left (≈ hours at 10 Hz) and this run's mark count.
* **Export:** plug the gauge into a PC (ignition on or USB power), then from `Dev/`:

```bash
python tools/brio_export.py list              # what's on the gauge
python tools/brio_export.py export            # every run not yet in ./brio_runs/
python tools/brio_export.py export 7 8 --out D:/drives
python tools/brio_export.py export --all      # re-export everything
python tools/brio_export.py delete 7          # free space on the gauge
python tools/brio_export.py --selftest        # offline check of the decoder / protocol
```

The tool finds the gauge by itself (it says `hello` on each serial port, Espressif USB
ports first); use `--port COM7` to force one. Close any serial monitor first — only one
program can hold the port. Needs `pip install pyserial`.

Per run it writes `rNNNN.json` (the gauge's summary + `"bin_bytes"` + `"columns"` +
`"samples": [...]`), `rNNNN.csv` (one row per sample) and `rNNNN.bin` (raw copy). A run
counts as exported when `rNNNN.json` exists with the same `bin_bytes` as on the gauge.

## Power-cut safety

The gauge runs from switched ignition, so power can disappear at any moment.

* Samples go into a RAM queue (9.6 s deep) from the UI loop — no flash access there.
* A priority-1 writer task writes and **fsyncs every 1.5 s** (`REC_SYNC_MS`). LittleFS is
  copy-on-write: after a power cut the file is intact up to the last sync, so at most
  ~2 s of samples are lost.
* The summary `rNNNN.json` is written as `rNNNN.tmp` then renamed (atomic) — every 5 s with
  `"complete": false`, and at stop with `"complete": true`.
* At boot the writer task rebuilds every missing / incomplete summary from the `.bin` and
  marks it `"complete": true, "recovered": true`. Runs with no samples are deleted. A
  recovered 0-100 time comes from a standstill → 100 km/h detector on the samples (the
  live one comes from Insights).
* On the single-core C3 a flash erase stalls both tasks for a few ms (the IDF yields between
  erase chunks); the writer bunches all flash work into one burst per 1.5 s to keep the UI smooth.

## Space

* Runs are never deleted to make room (v1.0.22). A run starts only with ≥ 160 KB free for runs
  (`REC_MIN_FREE_KB`, after the loop's share), else the toast `STORAGE FULL · DELETE RUNS`.
* From 90 % full, NOTES shows `REC STORAGE ALMOST FULL nn%` (priority 5) while recording.
* Below 64 KB free (`REC_WRAP_FREE_KB`) the run wraps: it keeps its size and overwrites its own
  oldest samples, so it holds its most recent part (NOTES: `REC FULL  LOOPING THIS RUN`). A run
  shorter than a minute at that point is stopped instead, as is any run if the flash still drops
  below 24 KB or a write fails: closed cleanly, summary `"fullStop": true`, toast `STORAGE FULL · RUN SAVED`.
* A save from the loop needs room for the whole copy plus 24 KB (`STORAGE FULL · DELETE RUNS`),
  and a half-written save is deleted. Only one save runs at a time (`STILL SAVING`); the run being
  saved can't be opened or deleted until it's done.
* Budget: 28 B × 10 Hz ≈ 100 KB per hour; the 3260 KB area holds about 3 h of runs after the loop.
* Run numbers come from scanning `/runs` at boot (highest + 1), 1…9999. Deleting the newest
  runs means their numbers are reused — the exporter's `bin_bytes` check catches that.

## On-flash layout

```
/littlefs/runs/r0001.bin    samples
/littlefs/runs/r0001.json   summary
/littlefs/runs/r0001.tmp    (only while a summary is being replaced; deleted at boot)
/littlefs/loop/s00000042.bin  AUTO RECORD segment: same format, run number 0, ≤ 1200 samples (2 min)
```

The loop keeps the fewest newest segments that still hold 20 min (12 000 samples), so it is at
most ~370 KB; `REC_LOOP_MAX_KB` (400 KB) is held back from what runs may use. A save renumbers
`t` from 0 at 100 ms steps, because the loop spans power cycles and its clock restarts at each.

### `rNNNN.bin` — format version 1

Everything little-endian, no padding. A 16-byte header, then fixed-size samples back to
back. A torn final sample (power cut mid-write) is ignored by readers. Readers must use
the header's `sampleSize` as the record stride (future versions may append fields).

**Header (16 bytes)**

| Offset | Type | Field | Value |
|---|---|---|---|
| 0 | char[4] | magic | `"BRR1"` |
| 4 | u16 | version | 1 |
| 6 | u16 | sampleSize | 28 |
| 8 | u16 | runNumber | N |
| 10 | u8 | flags | bit0 `REC_H_WRAPPED` (v1.0.22): the run overwrote its own oldest samples |
| 11 | u8[5] | reserved | 0 |

A wrapped run is a ring: the samples are all there, but the oldest is the one with the smallest
`t` (it only rises within a run), not the first. The gauge's readers find it by binary search;
the USB `bin` command sends the samples already in time order with the flag cleared, so hosts
only ever see a plain file.

**Sample (28 bytes)** — Python: `struct.Struct("<IHHhhhBBBBBBHhHBB")`

| Offset | Type | Field | Decode |
|---|---|---|---|
| 0 | u32 | t | ms since run start |
| 4 | u16 | rpm | rpm |
| 6 | u16 | speed | ÷ 10 → km/h |
| 8 | i16 | latG | ÷ 1000 → g, + = right |
| 10 | i16 | longG | ÷ 1000 → g, + = forward (includes the gravity/grade component) |
| 12 | i16 | yaw | ÷ 10 → °/s, + = turning right |
| 14 | u8 | throttle | % (raw TPS) |
| 15 | u8 | load | % (calculated load) |
| 16 | u8 | map | kPa |
| 17 | u8 | ect | − 40 → °C coolant |
| 18 | u8 | iat | − 40 → °C intake air |
| 19 | u8 | gear | 0 = unknown/neutral, 1…5 |
| 20 | u16 | engineHp | ÷ 10 → hp (Insights estimate) |
| 22 | i16 | grade | ÷ 10 → %, + = uphill |
| 24 | u16 | fuel | ÷ 100 → L/h |
| 26 | u8 | timing | (x − 128) ÷ 2 → ° BTDC |
| 27 | u8 | flags | bit0 canOk · bit1 imuOk · bit2 live (ECU fresh) · bit3 engine running · bit4 grade valid (IMU levelled + ECU speed; `longG − grade` is then slope-free) · bit5 lap marker (fw ≥ 1.0.6: the driver tapped B (MARK) while recording; set on the first sample after the press) |

Values are rounded and clamped to the field range. Engine fields are meaningless when
`canOk` is 0; G / yaw / grade when `imuOk` is 0.

### `rNNNN.json` — summary

```json
{
  "run": 12,
  "complete": true,
  "recovered": false,
  "fullStop": false,
  "fw": "0.1.0-dev",
  "format": 1,
  "sampleHz": 10,
  "sampleSize": 28,
  "sampleCount": 18000,
  "durationS": 1800.0,
  "movingS": 1500.0,
  "distanceKm": 21.300,
  "avgSpeedKmh": 42.6,
  "avgMovingKmh": 51.1,
  "peakSpeedKmh": 96.0,
  "peakRpm": 5800,
  "peakHp": 78.4,
  "peakLatG": 0.512,
  "peakLatLeftG": 0.480,
  "peakLatRightG": 0.512,
  "peakAccelG": 0.310,
  "peakBrakeG": 0.640,
  "peakCombinedG": 0.700,
  "best0to100S": 13.40,
  "fuelUsedL": 1.420,
  "avgKmpl": 15.00,
  "maxEctC": 92,
  "maxIatC": 48,
  "maxGradePct": 9.5,
  "minGradePct": -7.2,
  "markers": 3
}
```

* Integrations (distance, fuel, moving time) use the sample spacing; gaps > 1 s are not integrated.
* Engine stats (rpm, hp, fuel, ECT, IAT) only count samples with `canOk`; G and grade only with `imuOk`.
* `avgSpeedKmh` = distance ÷ duration, `avgMovingKmh` = distance ÷ time above 3 km/h,
  `avgKmpl` = distance ÷ fuel (0 if no fuel data). `best0to100S` 0 = none.
* `markers` (fw ≥ 1.0.6) = samples with the lap-marker flag (bit 5). The export CSV has
  `gradeOk` and `mark` columns; a lap is the stretch between two `mark` rows.
  `maxEctC`/`maxIatC` are `null` when the ECU never answered.
* `fw` is the firmware that wrote the summary (for a recovered run: the one that recovered it).

## USB console protocol

USB-CDC, 115200 (baud is ignored by the C3's USB-Serial-JTAG), newline-terminated
commands, one at a time. Replies are line-oriented. Other firmware debug lines
(e.g. `OBD: …`) may appear between replies — hosts must skip lines they don't expect.
Any failure is a single line `ERR <reason>`.

| Command | Reply |
|---|---|
| `hello` | `{"brio":1,"fw":"1.0.6","runs":3,"freeKB":1180,"recording":false,"run":12,"fsOk":true}` |
| `ls` | `[{"run":11,"bytes":51244,"complete":true,"busy":false},…]` (one line) |
| `sum N` | the summary JSON (multi-line), then `END` |
| `bin N` | `BIN <length>`, then exactly `<length>` raw bytes, then `END <crc32>` (8 lower-case hex, CRC-32/IEEE as `zlib.crc32`) |
| `rm N` | `OK rm N` |
| `rmall` | `OK rmall <count>` (refused while recording) |
| `df` | `{"totalKB":1408,"usedKB":228,"freeKB":1180,"runs":3}` |
| `settings` | `{"settings":[{"key":"bright","value":3,"def":3,"min":0,"max":4,"text":"4 / 5"},…],"commits":N}` (one line; fw ≥ 1.0.6) |
| `get K` | `OK K <value> <text>` |
| `set K V` | `OK set K V`, or `ERR range lo..hi`. Saved to NVS ~1.5 s after the last change (`autoon` at once) |
| `reset K` | `OK reset K <default>` |
| `live on` / `live off` | `OK live on`, then one line every ~200 ms: `L t=.. rpm=.. kmh=.. map=.. tps=.. load=.. ect=.. iat=.. stft=.. ltft=.. o2a=.. o2b=.. adv=.. v=.. fss=.. mil=.. dtc=.. fuel=.. can=.. live=.. lat=.. lon=.. grade=.. gear=.. baro=kPa\|- codes=P0420,..\|-`. Only between replies, never inside a `bin` transfer; stops when the host closes the port. Field notes: [companion README](../Dev/tools/companion/README.md) |
| `imu` | `IMU ax ay az up ux uy uz fwd fx fy fz lv 0/1 fl 0/1 ok 0/1`, then `PITCH deg rest 0/1 aDev .. gDev .. bias ..` |
| `imucal ux uy uz fx fy fz` | `OK imucal` (stores up and forward, sensor frame), or `ERR imucal ux uy uz fx fy fz` |
| `ledtest` | `OK ledtest 8s: red green blue white` |
| `help` | `OK hello ls sum<N> bin<N> rm<N> rmall df ledtest imu imucal live on\|off settings get<key> set<key><v> reset<key>` |

`bin` / `rm` of the run being recorded (or still being closed) are refused. Output is
streamed a few hundred bytes to 2 KB per loop pass, so the gauge keeps rendering during a
transfer; a debug line printed mid-transfer corrupts it, which the CRC catches and the
exporter retries once. If the host stops reading for 5 s the transfer is abandoned.
