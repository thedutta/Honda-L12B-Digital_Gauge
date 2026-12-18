# CAN / OBD-II guide

## Confirming the protocol without a scanner

The 2012 India-market Brio is *very likely* ISO 15765-4 CAN at 500 kbps on OBD pins 6/14,
but it may predate India's mandatory OBD-II rollout, and a small chance exists of legacy
K-line. Confirm before trusting the data layer — no ELM327 needed:

1. **Pin inspection.** Look into the 16-pin OBD-II port: terminals in **pins 6 + 14** =
   CAN present; a terminal in **pin 7** = K-line present. Many cars have both.
2. **Multimeter, decisive.** KEY-OFF (let modules sleep ~1 min), measure resistance
   **pin 6 ↔ pin 14**: **~60 Ω = live, terminated CAN bus confirmed.** ~120 Ω = one
   terminator; open = no CAN there. KEY-ON, both idle ~2.5 V.
3. **The gauge's own sniffer** (below) — flash the `sniffer` env and watch.

If it turns out K-line (unlikely for 2012), the VP230 can't talk to it — that's a transceiver
swap to a K-line chip (e.g. L9637D) on pin 7.

## Using the sniffer

```bash
cd Dev
pio run -e sniffer -t upload
pio device monitor          # 115200, USB-CDC
```

Ignition on, engine idling. Serial commands:

| Command | Effect |
|---|---|
| *(frames stream automatically)* | `ID [DLC] b0 b1 …` for every frame (listen-only) |
| `table` | Unique-ID summary: count, estimated Hz, last payload |
| `250k` / `500k` | Switch bitrate |
| `listen` / `normal` | Switch mode. **`normal` ACKs on the bus** (needed to query) |
| `pids` | Enumerate supported Mode 01 PIDs (needs `normal`) — the scanner replacement |

**Decision flow:**
- Frames streaming → CAN @ 500 k confirmed. Use `table`, blip the throttle, watch which IDs
  change to spot RPM/speed for potential passive reads.
- Silent → try `250k`.
- Still silent but the DMM showed ~60 Ω → the OBD CAN is *quiet-until-queried* (normal for
  Honda). Type `normal`, then `pids` to enumerate exactly what the ECU answers.

The `pids` output drives Phase-2: the polling scheduler is built around the PIDs the car
actually serves.

## Standard Mode 01 PIDs used

All single-frame (no ISO-TP multiframe needed). Request on `0x7DF`, response on `0x7E8`.

| PID | Value | Formula | Poll |
|---|---|---|---|
| `0x0C` | Engine RPM | (256·A + B) / 4 | fast (~30 Hz) |
| `0x0D` | Vehicle speed | A km/h | fast |
| `0x05` | Coolant temp | A − 40 °C | slow |
| `0x0F` | Intake air temp | A − 40 °C | slow |
| `0x0B` | Manifold pressure (MAP) | A kPa | medium |
| `0x0E` | Timing advance | A/2 − 64 ° | slow |
| `0x07` | Long-term fuel trim | A·100/128 − 100 % | slow |
| `0x06` | Short-term fuel trim | A·100/128 − 100 % | slow |
| `0x11` | Throttle position | A·100/255 % | medium |
| `0x04` | Calculated load | A·100/255 % | medium |
| `0x42` | Control-module voltage | (256·A + B) / 1000 V | slow |

## Notes for a Honda

- **Oil pressure / oil temp are not available** on the stock Brio — it senses oil pressure as
  an on/off idiot-light switch, not a transducer, and there's no oil-temp PID support. A real
  oil-pressure gauge needs an added sender + the reserved ADS1115 (see HARDWARE.md).
- **Enhanced (Mode 22) PIDs** exist on Hondas (transmission temp, ECT1/ECT2, VCM status) but
  are model-specific and reverse-engineered; the basic L12B Brio likely exposes a sparse set.
  Treat as a bonus to discover empirically, not a foundation.
- **Multi-PID requests** (J1979 allows ≤ 6 PIDs per Mode 01 request) — many Hondas honour
  them, collapsing the whole dashboard into ~2 round-trips. Test this in Phase 1.


## Live gauge (brio_gauge build): first drive
Flash with `pio run -e brio_gauge -t upload` (from `Dev/`). With a laptop on USB, `pio device monitor` shows:
```
I2C: IMU ok (WHO_AM_I 0x68 @0x68), baro ok (ID 0x58 @0x76, no humidity), level pending, fwd default axis
OBD: ECU found @ 500000 bps, PIDs BE3EB811 ...
```
- **No laptop needed.** The gauge connects on its own every time the ignition comes on.
- **Bitrate:** it listens before it transmits, so a wrong bitrate is never sent onto the bus. The bitrate that worked is stored.
- **Until the ECU answers:** the gauge shows WAITING FOR ECU and keeps retrying every 1–5 s (e.g. key at ACC, or the ECU still booting).
- **If the ECU stops answering mid-drive:** ECU DATA LOST shows, its cards dim, and the gauge reconnects on its own.
- **First start:** park on level ground and leave the car still for 2 s; the IMU levels itself. Forward is learned during the first few straight accelerations and stops; until then the G direction may be wrong.
- **Anything a PID map omits** (e.g. module voltage 0x42 on some ECUs) is simply not requested, and its reading stays at 0.
