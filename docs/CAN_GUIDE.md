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

The live gauge (`lib/Obd`) reads the same supported-PID bitmaps on every connect and polls
only the PIDs the car actually serves, so the sniffer is for diagnosis, not a required step.

## Standard Mode 01 PIDs used

Mode 01 replies are single-frame. Request on `0x7DF` (functional; the gauge falls back to
physical `0x7E0` if the ECU ignores it), response on `0x7E8`. One PID per request, at most one
request per 16 ms (~66 req/s); rpm is asked between every other request (~35 Hz) and each reading
is published as soon as it lands (`lib/Obd`):

| PID | Value | Formula | Poll |
|---|---|---|---|
| `0x0C` | Engine RPM | (256·A + B) / 4 | between every other request (~35 Hz) |
| `0x0D` | Vehicle speed | A km/h | every cycle |
| `0x0B` | Manifold pressure (MAP) | A kPa | every cycle |
| `0x11` | Throttle position | A·100/255 % | every cycle |
| `0x04` | Calculated load | A·100/255 % | every cycle |
| `0x0E` | Timing advance | A/2 − 64 ° | every cycle |
| `0x06` | Short-term fuel trim | (A − 128)·100/128 % | every 4th (~2 Hz) |
| `0x07` | Long-term fuel trim | (A − 128)·100/128 % | every 4th |
| `0x14` / `0x15` | O2 B1S1 / B1S2 voltage | A / 200 V | every 4th |
| `0x05` | Coolant temp | A − 40 °C | every 4th |
| `0x0F` | Intake air temp | A − 40 °C | every 4th |
| `0x42` | Control-module voltage | (256·A + B) / 1000 V | every ~2 s |
| `0x03` | Fuel system status | A (bit flags) | every ~2 s |
| `0x01` | MIL + DTC count | A & 0x80, A & 0x7F | every ~2 s |

**Mode 03 (stored DTCs)** is read when PID 01 reports codes: at once, then every 30 s. The reply is ISO-TP: a single frame
for ≤ 2 codes, otherwise first frame + flow control + consecutive frames. NOTES then shows
e.g. `CHECK ENGINE P0420`. Mode 07 (pending codes) isn't read yet.

## Notes for a Honda

- **Oil pressure / oil temp are not available** on the stock Brio — it senses oil pressure as
  an on/off idiot-light switch, not a transducer, and there's no oil-temp PID support. A real
  oil-pressure gauge needs an added sender + the reserved ADS1115 (see HARDWARE.md).
- **Enhanced (Mode 22) PIDs** exist on Hondas (transmission temp, ECT1/ECT2, VCM status) but
  are model-specific and reverse-engineered; the basic L12B Brio likely exposes a sparse set.
  Treat as a bonus to discover empirically, not a foundation.
- **Multi-PID requests** (J1979 allows ≤ 6 PIDs per Mode 01 request) — many Hondas honour
  them, collapsing the whole dashboard into ~2 round-trips. Not used yet: the poller sends one
  PID per request, and batching is untested on this ECU.


## Live gauge (brio_gauge build): first drive
Flash with `pio run -e brio_gauge -t upload` (from `Dev/`), or the release image
(`Dev/release/brio_gauge_v<FW_VERSION>_*.bin`, see [Dev/README.md](../Dev/README.md)). With a laptop on USB, `pio device monitor` shows lines like:
```
I2C: IMU ok (WHO_AM_I 0x70 @0x68), baro ok (ID 0x58 @0x76, no humidity), level pending, fwd default axis
OBD: ECU found @ 500000 bps via 0x7DF, PIDs BE3EB811 ...
```
(0x70 = MPU6500 die on the GY-521, 0x58 = BMP280; the PID bitmaps are whatever your ECU reports.)
- **No laptop needed.** The gauge connects on its own every time the ignition comes on.
- **Bitrate:** it listens before it transmits, so a wrong bitrate is never sent onto the bus. The bitrate that worked is stored.
- **Until the ECU answers:** the gauge shows WAITING FOR ECU and keeps retrying every 1–5 s (e.g. key at ACC, or the ECU still booting).
- **If the ECU stops answering mid-drive:** IGNITION OFF shows (status note), its cards dim, and the gauge reconnects on its own.
- **Anything a PID map omits** (e.g. module voltage 0x42 on some ECUs) is simply not requested, and its reading stays at 0.
- **Live values on a laptop:** type `live on` in the monitor for one `L t=.. rpm=.. kmh=.. …` line every ~200 ms (`live off` stops it), or use the companion app's Live tab (`Dev/tools/companion/`).
- **Grade needs the ECU.** Without ECU speed, a hill and acceleration look the same to the IMU, so GRADE shows `NO SPEED` and the G card shows lateral G only.

### IMU calibration (once, at the car)
The IMU can sit at any angle. Two vectors tell the firmware how it's mounted. Both are stored in NVS (namespace `imu`) and survive power-off and app reflashes. The release *factory* image erases them.
- **Up (level):** "up" is taken from gravity after 2 s of stillness. This happens automatically on first boot. To redo it, park on properly flat ground, engine idling, nobody moving in the car, then open SETTINGS (A+B) → **CAR → RE-LEARN LEVEL** → B. Any slope at this point becomes a permanent grade offset. GRADE should then read about 0.0°.
- **Forward:** gravity can't tell which horizontal direction is the nose. Do one firm, straight brake from about 30 km/h on a level road, or a straight pull. The gauge learns forward from that push and locks it. Until then, the G direction may be wrong.
- **Check:** the boot banner reads `level stored, fwd learned`. The console command `imu` prints the raw accel, the stored up and forward vectors, the level and learned flags, then a `PITCH` line (pitch in degrees, rest state, accel/gyro noise and gyro bias).
- **Set it directly:** `imucal ux uy uz fx fy fz` stores up and forward in the sensor frame (any length; forward is made orthogonal to up) and marks both as calibrated, so nothing re-learns them. Use it to restore a known mount after a factory flash.
- **Gyro bias** is learned at rest and saved, so pitch is right from power-on. No action needed.
- **Redo it** only if the gauge is remounted at a different angle.
