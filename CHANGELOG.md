# Changelog

Firmware version lives in one place: `FW_VERSION` in `Dev/include/config.h`. It is shown on
the splash and in SETTINGS → SYSTEM → ABOUT, written into every run summary, and names the release images
(`Dev/tools/make_release.py`). Every build that goes to the car gets a new number here.

## v1.0.10 — 2026-12-21

- SETTINGS shows everything at any time: no reduced QUICK list while moving, no
  parked-only locks, and it no longer closes itself after 20 s. New EXIT SETTINGS row
  (A+B and A hold at the top still close it). The list scrolls past six rows.
- VIEW RECORDINGS (top of SETTINGS): the runs on the gauge, newest first, with length and
  size. B opens one; A / B page through SUMMARY (time, distance, top speed, peak rpm /
  bhp, corner / accel / brake G, lap marks), SPEED and RPM over the run, and a G-G plot
  of every point against your limit oval. A hold goes back.
- CAR: LEVEL IMU is now RE-LEARN LEVEL; new G CUTOFF (0.00-0.20 g, default 0.04, B up /
  hold B down): the G card reads 0.00 below it.
- OBD: the Brio's ECU answers only on 29-bit addressing (0x18DB33F1 -> 0x18DAF110). The poller now tries
  11-bit 0x7DF/0x7E0 then 29-bit functional/physical, remembers the address that answered (NVS "ra"),
  and reads stored fault codes (Mode 03, ISO-TP) on 29-bit too, so the note shows the raw codes.
- OBD: one quick software retry when a request loses arbitration to car traffic (tx stays single-shot).
- OBD diagnostics: boot log explains each failed search (CAN RX pin level, frames heard per bitrate, IDs
  heard, tx ok/fail, replies, TWAI error counters); "OBD: lost" says why; new console command `can`.
- SETTINGS > CAR > CLEAR FAULT CODES (tap, then hold B): OBD Mode 04 clears stored codes and the check-engine
  light; a toast reports CLEARED / ECU REFUSED (try engine off) / NO REPLY / NO ECU. Codes that come back are real.
- ECONOMY card: ECU answering but engine not turning shows ENGINE OFF / IGNITION ON instead of a stale km/L.

## v1.0.9 — 2026-12-21

- G card limit warning reworked: wide red rings concentric on the dial centre (on the
  limit oval), creeping in from the card edge as you near your limit, strongest on the
  side you push toward and fading in toward the centre; hot red and flashing past it.
- Thick black outline around the G crosshair and the G reading, only where the red rings
  are under them (the BHP number likewise once the fill reaches it).
- G is live: no software smoothing (sensor low-pass raised to ~44 Hz, the 50 ms IMU EMA and
  the 80 ms UI ease removed), redraws on every 0.01 g change, UI ticks up to ~60 fps
  (`UI_FRAME_MS` 16). Under 0.04 g it reads 0.00 (hard floor, was a soft 0.05 knee).
- Pull more than 2 g and the gauge asks HOW COOKED ARE YOU? (`askHowCookedAreYou1to10()`
  in lib/Shell): B tap = next number, B hold = save (green tick, RATING SAVED; setting
  `cooked`), A = nope.
- True black outside the cards; card greys, grid lines and empty segments a shade darker.
- BHP card is now a left → right slider, 0 to 88 bhp (`kRatedHp`), in the GRADE card's
  style with a thick red glow building toward a bright front edge (hot red past 70 %).

## v1.0.8 — 2026-12-21

- G card limit warning: thick concentric red rings radiate into the card from the point
  on its edge the push heads for. They appear at 40 % of your limit and by the limit reach
  most of the card, bright at the source and fading away from it; past the limit they fill
  the card in hot red, flashing 8 Hz. Replaces the v1.0.7 gradient (too faint here).
- Without ECU speed the G card shows all axes again; acceleration/braking G is then not
  corrected for the slope and the header says NC GRADE (was: lateral only). Run peaks
  still only count grade-corrected values.

## v1.0.7 — 2026-12-21

- G card: the card edge you push toward glows red as a gradient, from ~55 % of your limit
  to full at the limit (accel = top, brake = bottom, left / right), at every card size.
- The REMAP page's exit animation no longer shows the old name "RETUNE".

## v1.0.6 — 2026-12-21

The gauge becomes a small OS (docs/OS_PLAN.md phase 1; the owner's decisions are final there).
Includes v1.0.5, which was never released on its own.

**Buttons: A moves, B does** (one resolver, `lib/Shell`, for both the action and the legend)
- A tap: next page, DYNAMIC → MORE → ENGINE → RECORD. **A hold: home** (DYNAMIC).
- B tap: acknowledge the top note; on RECORD start a run; while recording, **MARK** a lap.
  **B hold: record start/stop from any page.** A+B: SETTINGS.
- Removed: the smart-ranking toggle and the fixed-bento layout (ranking is always on), B-hold
  screen-off. RETUNE left the A cycle; it is SETTINGS → REMAP.
- **Legend chip**, top right: two rings drawn where the buttons sit, one word each (amber = tap,
  grey = hold only), a hold preview that fills towards the long press. Shows for 3 s after a press,
  never uninvited on DYNAMIC, always in SETTINGS; BUTTON HINTS AUTO / ALWAYS / OFF.

**SETTINGS (A+B)** — replaces the old menu
- ALTITUDE: **I'M HOME** (sets the sea-level reference so home reads 9 m, `kHomeElevationM`),
  TRIM ±10 m, RESET TO STANDARD. Drives the ALTITUDE card (tagged `· HOME` / `· TRIM`) and the
  altitude inside GRADE. Refused when the barometer is missing or implausible.
- RECORDING: storage (free, ≈ hours, runs), lap marks. DISPLAY: brightness, **LED brightness**
  (LOW / MID / HIGH), button hints. CAR: level IMU, reset trip. SYSTEM: about (version, build
  date, ECU, sensors), **AUTO START GAUGE**, reset settings. REMAP.
- Moving (> 5 km/h, or no IMU rest without the ECU): **QUICK** list only; parked-only rows say PARK.
  Destructive rows arm on B tap and need a B hold within 3 s.
- Settings live in NVS (`lib/Settings` registry + `lib/SettStore`), written ~1.5 s after the last
  change, after the frame (AUTO START GAUGE at once). Console: `settings`, `get`, `set`, `reset`.

**AUTO START GAUGE** (default ON)
- OFF: the gauge is dark from power-on (no splash, no LED sweep, panel asleep) while OBD,
  sensors, Insights, the recorder and the console keep running. Any press peeks for 30 s and does
  nothing else; each press restarts it; SETTINGS pauses it. A P9 lights the gauge while it lasts.

**Recording**
- Lap marker: flag bit 5 (`0x20`), `markers` in the run summary, `gradeOk` and `mark` columns in
  the export CSV (docs/RECORDING.md).

**From v1.0.5**
- ALTITUDE card capped at medium; the altitude is also shown inside GRADE (medium and large).
- ALTITUDE scores 0 within ±80 m of the reference (flat home roads never rank it).
- `GEAR · SURE` dropped (just `GEAR`). The low-battery note reads `VOLTAGE LOW 12.2V`.

**Fixes**
- The altitude text was built through a `char*` out-parameter, which the sim transpiles to a no-op:
  the sim showed no altitude. It now returns its buffer.

## v1.0.4 — 2026-12-21

First numbered build after v1.0.0. Covers everything since then.

**Display**
- G card, every size: centred dial with a friction *ellipse* scaled to the car's own limits
  (corner 0.52 g and accel 0.34 g measured + 10 %, brake 0.55 g; parametric in
  `vehicle_profile.h`), drawn 2 px just past each card edge. Red crosshair marker kept on the
  card; reading in orange (large and medium cards; red past the limit). Noise floor 0.05 g.
- New ALTITUDE card: barometric altitude against standard sea level (1013 hPa,
  `kSeaLevelKpa`), metres under 1 km, km above; climb trend, m/min and sparkline. Ranks low
  (usually on MORE), rises when climbing fast, and takes the column without the ECU.
- TEMPS: cabin humidity shown small next to CABIN when the sensor has it (BME280 only).
- Rev-blip startup animation (3k → redline → 3k, then a warm white), LED cap 60 %.
- No-data cards score zero: without the ECU, G is the hero and ECU cards go to MORE.

**Data you can trust (wrong data ≪ no data)**
- IMU mount calibration (`imucal`), gyro-fused pitch, saved gyro bias.
- Grade, and slope-free acceleration/braking G, need ECU speed. Without it GRADE shows
  "-- NO SPEED" and the G card shows lateral only. Run peaks for accel / brake / grade are
  only recorded when the grade is known (new recording flag bit 4).

**Tools**
- Console `live on|off`: one key=value line of ECU + IMU values every 200 ms.
- Companion web app (`Dev/tools/companion/`): runs, charts, live view, fuel-economy diagnosis.

## v1.0.0 — 2026-12-18

OBD poller, recorder + USB export, menu, smart ranking. See `docs/RELEASE_v1.0.md`.
