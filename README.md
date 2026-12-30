# Brio Gauge

A hand-built digital gauge for a 2012 Honda Brio (1.2 L L12B, 5MT, running on E20). It sits on the
A-pillar, reads the engine over the OBD-II port (CAN), adds its own IMU and barometer, and shows it
all on a 2.8" colour TFT with an 8-LED rev bar underneath. It also records drives to its own flash.

![The gauge installed on the A-pillar](Media/CGG.jpeg)

*The gauge installed on the A-pillar.*

**Status: firmware v1.0.27**, running on the car (`FW_VERSION` in `Dev/include/config.h`; history in
[CHANGELOG.md](CHANGELOG.md)).

### In the simulator
The real firmware, running in the browser sim (`Dev/sim/dist/index.html`):

<img src="Media/sim/rig.png" width="320" alt="The simulator: the gauge photo with the live screen and rev bar">

<img src="Media/sync-dutta.jpg" width="600" alt="Cold start in the car: the head unit and the gauge showing the same dutta still">

In the car, the boot screen starts in step with the aftermarket Android head unit. See [docs/HEAD_UNIT.md](docs/HEAD_UNIT.md).

| | | | |
|:-:|:-:|:-:|:-:|
| <img src="Media/sim/boot-dutta-mid.png" width="200" alt="Boot"><br>Boot | <img src="Media/sim/boot-honda.png" width="200" alt="HONDA boot"><br>HONDA boot | <img src="Media/sim/page-dynamic.png" width="200" alt="DYNAMIC"><br>DYNAMIC | <img src="Media/sim/page-more.png" width="200" alt="MORE"><br>MORE |
| <img src="Media/sim/page-engine.png" width="200" alt="ENGINE"><br>ENGINE | <img src="Media/sim/page-record.png" width="200" alt="RECORD"><br>RECORD | <img src="Media/sim/settings.png" width="200" alt="SETTINGS"><br>SETTINGS | <img src="Media/sim/run-chart.png" width="200" alt="Run chart"><br>Run chart |
| <img src="Media/sim/storage.png" width="200" alt="Storage"><br>Storage | <img src="Media/sim/theme-midnight.png" width="200" alt="MIDNIGHT"><br>MIDNIGHT | <img src="Media/sim/theme-day.png" width="200" alt="DAY"><br>DAY | <img src="Media/sim/theme-gruvbox.png" width="200" alt="GRUVBOX"><br>GRUVBOX |

- [How it's built](#how-its-built)
- [What the firmware does](#what-the-firmware-does)
- [Buttons](#buttons)
- [Flashing](#flashing)
- [Companion app and simulator](#companion-app-and-simulator)
- [Repository layout](#repository-layout)
- [Docs](#docs)

## How it's built

### Electronics
Everything is hand-wired on a perfboard with hobby modules:

| Part | Job |
|---|---|
| ESP32-C3 SuperMini | The MCU. Native USB-C for flashing, the console and exporting runs |
| 2.8" ILI9341 TFT, 320×240, SPI | The screen |
| 8 × WS2812B | The rev / shift-light bar under the screen |
| VP230 (SN65HVD230) CAN transceiver | Talks to the ECU through the OBD-II port |
| GY-521 board (MPU6500 die) | IMU: G forces, and road grade fused with the gyro |
| BMP280 barometer | Altitude, cabin temperature |
| 2 tactile buttons | A (large, upper right) and B (small, lower left) |
| Internals of a 12 V car USB charger | Turns 12 V into the 5 V logic rail |

Pinout, power rails and the BOM: [docs/HARDWARE.md](docs/HARDWARE.md). Soldering reference by GPIO and by board side:
[docs/WIRING.md](docs/WIRING.md). TFT and LED wiring, the backlight/MOSI swap and the first power-on check:
[docs/WIRING_TFT_LEDS.md](docs/WIRING_TFT_LEDS.md). The pin map the firmware uses is in [Dev/include/config.h](Dev/include/config.h).

### Power
The gauge runs from the **12 V cigarette-lighter socket**, which the Brio switches with the ignition,
so it is off whenever the car is off and can't drain the battery. The perfboard carries the internals
of a 12 V car USB charger, which supplies the gauge's 5 V logic power; the SuperMini's regulator makes
3.3 V for the MCU, the sensors, the CAN transceiver and the TFT.

### CAN
CAN_H and CAN_L come from **OBD-II pins 6 and 14** on a twisted pair, with a ground wire. The
transceiver's on-board 120 Ω terminator is removed (the car's bus is already terminated).

### Enclosure and mounting
The housing is 3D-printed in four parts: the main body, a cover, the buttons and the light panel that
diffuses the LED bar. The files are in [CAD/Build V2/](CAD/Build%20V2/): `Car_Gauge.step` (the
assembly) and one `.3mf` print file per part. It is mounted to the A-pillar with **M3 screws and bolts**.

## What the firmware does

Arduino on the ESP32-C3 via PlatformIO, in [Dev/](Dev/README.md). One core, FreeRTOS tasks for the
OBD poller, the LED bar, the buttons and the recorder, so a slow ECU or a flash write never stalls the
screen. How the code is put together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The full screen,
LED and button spec: [docs/UX_SPEC.md](docs/UX_SPEC.md).

### Boot
SETTINGS → SYSTEM → BOOT SCREEN picks one of five (TEST BOOT SCREEN plays it, then brings SETTINGS back on
its row after the gauge appears):

- **DUTTA SHORT** (default), below.
- **DUTTA SYNC**: in step with the car's Android head unit, which boots its own "dutta" logo and animation
  (`Media/headunit/`). Both screens show the still word (~6 s), fade to black together (19.4 s), run the
  particles, sweep the scan line, and zoom together (~33 s); timed from filmed cold starts (`kSync*Ms` in
  `theme.h`). Any button fades straight to the cards.
- **HONDA SYNC**: DUTTA SYNC with the WELCOME TO / HONDA card as the opening still, matching the head unit's HONDA
  logo: dark until the logo (~6 s), the card fades to black at 19.4 s, then the full DUTTA particle splash and LED
  sweep, diving into the cards with Android (32.7 s).
  Switch the head unit between its DUTTA and HONDA sets with `bootswitch` in Termux (`Media/headunit/bootswitch.sh`;
  it uses the USB stick left in the unit, no laptop).
- **HONDA SHORT**: the quiet WELCOME TO / HONDA card, white on black. It fades in with the backlight, holds, fades out, and the
  cards light up in place. No particles or LED sweep.
- **NONE**: no splash and no LED sweep; all the cards fly in together as blocks while the backlight ramps up over 1.8 s.

The word "dutta" in a heavy slanted face assembles from ~1,400 particles (half white, the rest reds, oranges, yellows and greys) that
swirl in from far past the screen edges and turn white once they land, while the backlight fades in (150 ms dark, then 3.75 s).
It holds for 2 s with a red split shadow, a red scan line wiping across the middle and the odd glitch,
then the view dives into the gap between the two t's and the gauge grows out of it (5.4 s in all; any
button skips it). The LED bar runs in step:
a rev blip as the particles fly in, its brightness ramping with the backlight and hitting full-brightness redline at the top, solid red as the word lands, calm white through the hold, then
it splits from the centre with an orange edge on the dive.

### Pages
A tap cycles **DYNAMIC → MORE → ENGINE → RECORD**; A hold is back (home to DYNAMIC). While the car is moving,
8 s without a press sends any page or SETTINGS back to DYNAMIC (not mid-animation, in a run chart or a test). Parked, nothing times out.

- **DYNAMIC** is the daily view, and its cards are **smart-ranked**: each card has a live importance
  score (pushing, cornering, climbing, heat, cruising), the top one becomes the large hero card, the
  next one goes in the right column (two when TEMPS is the hero, none under a NOTES strip) above
  LIVE MILEAGE and GEAR, all the same height, and the rest move to **MORE**. Changes have to hold for 600 ms and the
  layout has to have stood 2.5 s, so it never thrashes. Cards with no data score zero. When a layout
  changes, cards dissolve into small blocky particles, travel to their new place and re-form.
- **ENGINE** is one table of every live value: rpm, speed, MAP, load, throttle, timing, fuel trims,
  O2 sensors, coolant and intake temps, voltage, λ, fuel flow and power.
- **RECORD** is the drive recorder (below).

### Cards
- **G:** a dial scaled to this car's measured grip (an ellipse: corner, accel and brake limits). As
  you near the limit, red rings build in a cone on the side you push toward; past it they flash.
  Readings are live (no smoothing) with a configurable G CUTOFF. Without ECU speed, accel/brake G
  can't be corrected for slope and the header says NC GRADE. Pull more than 2 g and it asks
  HOW COOKED ARE YOU?: 1 CAN DRIVE AWAY · 3 CAN DRIVE · 5 CAN'T, starting at 1; B up, B hold
  down (both wrap round), A submits, button hints shown.
- **GRADE:** road grade from gyro-fused pitch, drawn as a tilting horizon (the line exaggerated so
  a few degrees read at a glance), with the barometric altitude on bigger sizes. It needs ECU speed,
  since a hill and acceleration look the same to an IMU alone.
- **ALTITUDE:** barometric altitude, climb rate and a trend line; I'M HOME sets the reference.
- **LIVE MILEAGE:** pinned on slide 1 right above GEAR (never ranked): instant km/L (unsmoothed) in big
  outlined orange, labelled KM/L over the fuel burn in L/H, over a red flowing graph of the last ~14 s, from a speed-density fuel model (MAP, rpm, IAT, E20); ENGINE OFF / IGNITION ON when the ECU is up but the engine isn't turning.
- **BHP:** live power from calculated load × the L12B torque curve × rpm, as a 0–88 bhp slider.
- **TEMPS:** coolant, intake, voltage and cabin (cabin humidity as RH % with a BME280).
- **GEAR:** worked out from rpm ÷ speed against the gear ratios, hidden while the clutch is in.
- **NOTES:** priority-ranked diagnostics, P9 (stop now) down to P0. Coolant overheating or rising
  fast, check-engine with the stored codes, not charging / low or high voltage, fuel trims, timing
  retard, thermostat, intake heat and more. Urgent notes take over the screen (and a P9 the LED bar);
  B acknowledges the top one.

### Rev LED bar
- **Startup:** in step with the boot animation (above).
- **Normal:** dark below 3000 rpm so commuting never lights it. The bar runs ~0.25 s ahead of the
  rpm (predicted from how fast it is climbing), so it covers your reaction time and the OBD lag: in 1st
  it leads by ~600 rpm, in 5th by ~90. LEDs 1–7 step on from 3000 rpm, each a fixed colour (1–3 green,
  4–5 yellow, 6–7 orange: the early warning), fully on or off. At the shift point (6200 rpm warm,
  lower when cold) all 8 go **solid red at full brightness**, whatever LED BRIGHTNESS is set to. Still
  not shifted 0.4 s later (or past 6400 rpm), they flash red/blue at 7.5 Hz. Red clears the moment the
  rpm drops from a shift.
- **Cold engine:** LED 8 glows blue while the coolant is cold, until the bar reaches it.
- **Calm:** after 5 min under 3000 rpm the bar fades away until you floor it once.
- **Alert:** a P9 note makes the whole bar breathe red.
- Brightness is perceptual (CIE L*) and capped: LED BRIGHTNESS LOW / MID / HIGH.

### Fault codes
Stored codes are read over OBD Mode 03 (ISO-TP, 29-bit on the Brio) and shown in NOTES.
SETTINGS → CAR → CLEAR FAULT CODES clears them and the check-engine light (Mode 04, arm then hold B).

### Recorder
Hold A+B on any page to start or stop recording; while recording, a B tap marks a lap. Samples are
logged at 10 Hz to LittleFS and survive power cuts; the 3260 KB recordings area holds about 3 hours
after the loop's share. The RECORD page shows the run clock, top and average speed, distance, peak
bhp, peak G and 0–100, and beside it three options: START (or STOP) a run, SAVE LAST 10 MIN and
SAVE LAST 20 MIN. A moves down the options (then on to the next page); B does the highlighted one.

- **AUTO RECORD** (on by default, SETTINGS → RECORDING): the gauge always keeps the last 20 minutes
  on flash, even across power cuts, in 2-minute segments. SAVE LAST 10 / 20 MIN copies them into a
  normal run. The loop's ~400 KB is held back from what runs may use.
- **When the flash fills** during a run, NOTES shows `REC STORAGE ALMOST FULL nn%` from 90 %. Other runs
  are never deleted to make room: the run being recorded keeps going and overwrites its own oldest
  data (`REC FULL  LOOPING THIS RUN`), so it ends up holding its most recent part. A new run needs
  160 KB free, else `STORAGE FULL · DELETE RUNS`.

- **VIEW RECORDINGS** (SETTINGS) lists the runs newest first, each with its length and size
  (`RUN 0012 · 3.2 MIN · 45K`), and shows six pages per run: SUMMARY, then four chart pages
  of four related lines each, DRIVE (speed, rpm, throttle, power), FORCES (lateral and long g, yaw,
  grade), ENGINE (coolant, intake, MAP, load) and ECONOMY (mileage, fuel L/h, gear, timing), then a
  G-G plot against your limit. Each line has its own colour and scale; the left axis numbers belong to
  the first line, the right to the second, and a 2x4 legend under the chart gives every line's colour,
  name, range and unit. Time runs along the bottom.
- **Deleting runs** on the gauge: one run (B hold inside it, B hold again to confirm), picked runs
  (B hold on a run in the list picks it, then DELETE PICKED) or every run (DELETE ALL RUNS). B arms
  a delete row and B hold confirms; a tap undoes it, and it disarms itself after 3 s.
- **STORAGE** (SETTINGS → RECORDING or SYSTEM) draws the whole 4 MB flash as one stacked bar,
  smallest part on the left, largest on the right, with a legend listing every part largest first:
  firmware, spare for updates, settings, recordings, the last-20-min loop, free space (with the minutes
  of recording it holds) and boot + tables.
- Runs export over USB with `Dev/tools/brio_export.py` or the companion app. Format and protocol:
  [docs/RECORDING.md](docs/RECORDING.md).

### Settings (B hold)
| Section | Rows |
|---|---|
| DISPLAY | BRIGHTNESS, LED BRIGHTNESS, BUTTON HINTS, THEME (HONDA / MONOKAI / ONE DARK / GRUVBOX / MIDNIGHT / DAY) |
| CAR | RE-LEARN LEVEL, G CUTOFF, ELECTRICAL LOAD, RESET TRIP, CLEAR FAULT CODES |
| RECORDING | VIEW RECORDINGS (the run list, charts and deleting runs, above), AUTO RECORD, STORAGE, LAP MARK |
| ALTITUDE | I'M HOME, TRIM, RESET TO STANDARD |
| SYSTEM | ABOUT, SOURCE QR, STORAGE, BOOT SCREEN (DUTTA SHORT / DUTTA SYNC / HONDA SHORT / HONDA SYNC / NONE), TEST BOOT SCREEN, AUTO START GAUGE, RESET SETTINGS |
| REMAP | placeholder page |

- **ELECTRICAL LOAD:** what one electrical load costs at idle. Parked with the engine idling, B averages
  6 s with the loads off, then you switch one on (headlights, blower, demister) and B averages again.
  The page shows both and the change in ECU volts, idle rpm, load, MAP and fuel flow (L/h), plus the
  change in watts (estimated from the fuel change). B hold starts over; A hold goes back or cancels a running average. An average
  that sees the car move or the engine stop is thrown away. B measures another load against the same
  baseline; B hold takes a new baseline.
- **Gears** are fixed ratios (rpm per km/h, `vehicle_profile.h`): R 137, 1st 140.5, 2nd 74, 3rd 49,
  4th 37, 5th 30.5. The gear card shows the closest fit within 8 %.
- **SOURCE QR:** B shows a scannable QR code to this GitHub repo; any button goes back.
- Settings are stored in NVS and written in batches after the frame. Destructive rows arm on a tap
  and need a hold to confirm. RESET SETTINGS keeps the IMU calibration and runs.

### Dark mode
With AUTO START GAUGE off, the gauge stays dark at power-on (no splash, panel asleep, LEDs off)
while OBD, the sensors, the notes and the recorder keep running. Any press lights it for 30 s, and a
P9 note lights it for as long as it lasts.

### Boot log
Reset reasons and per-stage boot times are kept in RTC RAM, so they survive watchdog, panic and
brown-out resets. The USB console command `boot` prints them ([HANDOFF.md](HANDOFF.md) has the
procedure).

### Trust
Wrong data is worse than no data: stale ECU data dims its cards instead of freezing them, gear and
fuel are never shown stale, grade needs speed, and a hung loop is reset by the watchdog.

## Buttons
A is the big button (upper right) and moves. B is the small one (lower left) and does things.

| | Tap | Hold (0.6 s) |
|---|---|---|
| **A** | Next page: DYNAMIC → MORE → ENGINE → RECORD (on RECORD it first steps down the three options) | Home (DYNAMIC) |
| **B** | Acknowledge the top note. On RECORD, do the highlighted option. While recording, MARK a lap | SETTINGS |
| **A+B** | Start/stop recording, from any page | |

A legend chip in the top right corner shows what each button will do (BUTTON HINTS: AUTO / ALWAYS / OFF).

## Flashing
Release images for the current version are in [Dev/release/](Dev/release/), with `SHA256SUMS.txt`.

```bash
cd Dev
python -m esptool --chip esp32c3 write_flash 0x0 release/brio_gauge_v1.0.27_factory.bin       # first install
python -m esptool --chip esp32c3 write_flash 0x10000 release/brio_gauge_v1.0.27_app.bin       # updates
```
The factory image (at 0x0) is for a first install and resets settings and IMU calibration. For
updates, flash the app image at 0x10000: it keeps settings, calibration and recordings. Recordings
survive both.

Flash layout (4 MB): an app slot of 772 KB (the ~672 KB firmware plus ~100 KB spare for updates), a
3260 KB LittleFS area for recordings, and NVS for settings. Building from source (`pio run -e brio_gauge -t upload`) and the `demo` and `sniffer`
builds are covered in [Dev/README.md](Dev/README.md). Every build that goes to the car gets a new
`FW_VERSION`, a CHANGELOG entry and a git tag; `Dev/tools/make_release.py` builds the images.

After the first install, calibrate the IMU in the car: [docs/CAN_GUIDE.md](docs/CAN_GUIDE.md) → IMU calibration.

## Companion app and simulator
- **Companion app** ([Dev/tools/companion/](Dev/tools/companion/README.md)): a browser app (Chrome or
  Edge, Web Serial over USB, no install and no internet) to pull runs off the gauge and chart them,
  watch the ECU live, record live sessions and run the guided fuel-economy diagnosis.
- **Simulator** ([Dev/sim/](Dev/sim/README.md)): the real firmware's UI, LED, button and settings code,
  transpiled to JavaScript and running over a photo of the gauge. **Feature tour** plays a ~30 s
  loop: boot, a pull to 3rd, two hard turns, a descent and a coolant note; there is also the scripted demo drive, manual
  sliders and fault injection. Build it from the repo root with `python Dev/sim/build_sim.py`; the output is
  `Dev/sim/dist/index.html` (open it in a browser). Every build also runs the self-test.

## Repository layout
```
Brio_Gauge/
├── Dev/                 PlatformIO firmware project (Dev/README.md)
│   ├── include/         config.h (pins, FW_VERSION), vehicle_profile.h (the car), theme.h (look, timings)
│   ├── lib/             one module per folder
│   ├── src/main.cpp     tasks and the main loop
│   ├── release/         current factory + app images, SHA256SUMS.txt
│   ├── sim/             browser simulator + self-test
│   └── tools/           companion web app, brio_export.py, make_release.py, make_qr.py, font baker, TFT_eSPI patch
├── CAD/Build V2/        printed housing: STEP assembly + 3MF per part
├── Media/               photo of the installed gauge, UI reference reel (inspiration-theme.mp4)
├── docs/                design, wiring and reference docs (below)
└── CHANGELOG.md         every firmware version
```

## Docs
| Doc | What's in it |
|---|---|
| [HANDOFF.md](HANDOFF.md) | Working context dump: hardware and car facts, build / flash / sim commands, partitions, boot log, release rules, open ideas |
| [CHANGELOG.md](CHANGELOG.md) | Every firmware version, newest first |
| [docs/UX_SPEC.md](docs/UX_SPEC.md) | Pages, cards, smart ranking, priority ladder, LED bar, buttons, SETTINGS, dark mode |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Firmware modules, tasks, data flow, settings store, boot, storage |
| [docs/HARDWARE.md](docs/HARDWARE.md) | Pinout and why, power, component notes, BOM |
| [docs/WIRING.md](docs/WIRING.md) | Perfboard soldering reference, by GPIO and by physical side |
| [docs/WIRING_TFT_LEDS.md](docs/WIRING_TFT_LEDS.md) | TFT and WS2812B wiring, the backlight/MOSI swap, first power-on check |
| [docs/CAN_GUIDE.md](docs/CAN_GUIDE.md) | Confirming the bus, the sniffer, PIDs used, the first drive and IMU calibration |
| [docs/RECORDING.md](docs/RECORDING.md) | Drive recorder: file format, power-cut safety, USB console protocol |
| [docs/OS_PLAN.md](docs/OS_PLAN.md) | The design decisions and plan behind the button map, legend and settings |
| [docs/LED_COLOR.md](docs/LED_COLOR.md) | WS2812B white balance, perceptual brightness, startup fade research |
| [docs/FE_DIAGNOSIS.md](docs/FE_DIAGNOSIS.md) | Low fuel economy: ranked causes, test sequence, the companion's diagnosis thresholds |
| [docs/TUNING_OPTIONS.md](docs/TUNING_OPTIONS.md) | What tuning is possible on the L12B on E20 |
| [docs/DIAGNOSTIC_BRIEF.md](docs/DIAGNOSTIC_BRIEF.md) | The original fuel-economy brief (superseded by FE_DIAGNOSIS) |
| [docs/RELEASE_v1.0.md](docs/RELEASE_v1.0.md) | v1.0.0 release report (historical) |

MIT licence: see [LICENSE](LICENSE).
