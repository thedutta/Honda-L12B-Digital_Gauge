# Changelog

Firmware version lives in one place: `FW_VERSION` in `Dev/include/config.h`. It is shown on
the splash and in the menu, written into every run summary, and names the release images
(`Dev/tools/make_release.py`). Every build that goes to the car gets a new number here.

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
