# Changelog

Firmware version lives in one place: `FW_VERSION` in `Dev/include/config.h`. It is shown on
the splash and in SETTINGS → SYSTEM → ABOUT, written into every run summary, and names the release images
(`Dev/tools/make_release.py`). Every build that goes to the car gets a new number here.

## v1.0.27
- HONDA SYNC: the HONDA card is now the opening still, fading at 19.4 s into the full DUTTA SYNC splash (particles,
  scan line, LED sweep, dive at 32.7 s), as the head unit now does. A button still fades straight to the cards.
- Head unit HONDA set: `bootanimation_honda.zip` opens on the HONDA card (= the HONDA logo, picked in the factory logo
  menu from `/apd/logo/`), fades it to black, then plays the DUTTA particle animation. No hard cut from logo to animation.
  Logos go to `/apd/logo/` through an `apd_brio/logo/` folder on the stick.

## v1.0.26
- BOOT SCREEN HONDA SYNC: the WELCOME TO / HONDA card in step with the head unit's HONDA logo and boot animation
  (`Media/headunit/`, rebuilt from the same card): dark until the logo (5.8 s), lights with it, dips to black and
  back with the head unit's animation (19.4 s), holds until Android is ready (32.7 s), fades out, then the cards
  light. A button fades straight to the cards. Same `kSync*Ms` timings as DUTTA SYNC.
- BOOT SCREEN names: DUTTA -> DUTTA SHORT, HONDA -> HONDA SHORT (DUTTA SYNC, HONDA SYNC, NONE). Stored values unchanged.
- Head unit: `Media/headunit/bootswitch.sh`, a Termux command that swaps the unit's logo + boot animation between
  DUTTA and HONDA from the USB stick left in the unit (via the vendor updater), so no laptop is needed.
- Head-unit animation builder writes reproducible zips (fixed timestamps), so a rebuild keeps the same md5.
- Simulator: a variable named `in` (a JavaScript keyword) broke the simulator copy of the DUTTA SYNC code; renamed.

## v1.0.25
- BOOT SCREEN DUTTA SYNC (SETTINGS -> SYSTEM -> BOOT SCREEN): in step with the car's Android head unit, which
  now boots the same "dutta" (logo + boot animation built by `Media/headunit/bootanim/make_bootanim.py` from the
  gauge's own glyphs, particles, split shadow, glitch and scan line). Timed from filmed cold starts: the still
  word lights with the head unit's logo (5.8 s, 300 ms fade-in), both fade to black at 19.4 s, the particles run,
  the word and scan line hold until the head unit dives into Android (32.7 s), then both zoom. The LED sweep holds
  its calm white for the same stretch. A button fades straight to the cards (no particles, dive or LED sweep).
  Timings: `kSyncStillAtMs`, `kSyncFadeAtMs`, `kSyncDiveAtMs` in `theme.h`.
- DUTTA starts much sooner: the particle setup took 3.5 s of dark screen at power-on (a `sinf()` hash on a
  chip with no FPU); an integer hash brings the first frame from ~4.2 s to ~1.4 s after power-on.
- New note: LOW VOLTAGE, START ENGINE when the engine is off, the ignition on and the battery under 11.7 V.

## v1.0.24
- BOOT SCREEN HONDA is the WELCOME TO / HONDA card from before "dutta" again (v1.0.10 font and layout), now
  white type on full black and only fading: 1.1 s in with the backlight, 1.8 s hold, 0.7 s out, then the cards light up in place over
  about 1.2 s. No particles, motion, glitch or LED sweep. The particle WELCOME TO / HONDA is gone.
- BOOT SCREEN NONE: every card flies in as blocks together (no stagger), over 1.2 s, while the backlight ramps
  up over 1.8 s.
- BOOT SCREEN DUTTA: the backlight no longer sits near black for the first ~1.5 s. It starts at 18 % with no dark
  wait and reaches full as the word lands, so the particles show from the first frame.
- ELECTRICAL LOAD: the result shows watts (estimated from the fuel change: E20 8.3 kWh/L x 0.25 marginal
  engine efficiency x 0.6 alternator = ~1245 W per L/h; `vehicle::kWattsPerLph`) and a POWER W row. Buttons
  made plain: B does the step the tile names (MEASURE / AGAIN), B hold starts over (RESTART), A hold goes back
  or cancels a running measurement, A tap does nothing here. STEP n / 3 in the header.
- A hold is "back" everywhere (it already was in SETTINGS, viewer, ELECTRICAL LOAD; on pages it goes home; on
  HOW COOKED it now dismisses instead of saving).
- Moving (not parked: ECU speed, or the IMU when there's no ECU), 8 s without a press goes back to the main screen: SETTINGS closes, MORE / ENGINE / RECORD go home to
  DYNAMIC. Not while a boot screen, TEST BOOT SCREEN or the shutter plays, nor in a run chart, ELECTRICAL LOAD,
  an armed row or HOW COOKED. Parked, engine off or no ECU at rest, nothing times out.
- RECORD page shows GEAR under the options (options shrink to one line each).
- MIDNIGHT: cards are black with navy outlines; picking it sets BRIGHTNESS to the darkest step (toast).

## v1.0.23
- SETTINGS -> SYSTEM -> BOOT SCREEN: DUTTA (default), HONDA (WELCOME TO over a larger HONDA, same particles, scan line
  and dive, through HONDA's O) or NONE (no splash or LED sweep; cards fly in as the backlight ramps up over 1 s).
- SETTINGS -> SYSTEM -> TEST BOOT SCREEN: plays the chosen boot screen (LED sweep and backlight ramp included), then
  brings SETTINGS back on that row 1 s after the gauge shows.
- SETTINGS opens as a shutter sliding down from the top (red lip, 280 ms) and closes by lifting back up over the cards.
- OTA updates: assessed and skipped (needs two app slots: about two thirds of the recording space).

## v1.0.22
- Buttons: **B hold = SETTINGS**, **A+B = start / stop recording** (swapped; the legend shows the new map once).
- RECORD page: an OPTIONS column with START (STOP) a run, SAVE LAST 10 MIN, SAVE LAST 20 MIN. A steps down
  them, then on to the next page; B does the highlighted one. The G and GEAR cards left that page.
- AUTO RECORD (SETTINGS -> RECORDING, on by default): the last 20 min are always kept on flash in 2-min
  segments under /loop, across power cuts; a save copies them into a normal run. ~400 KB is held back for it.
- Storage full: runs are never deleted to make room any more. While recording, NOTES shows
  REC STORAGE ALMOST FULL nn% from 90 %; below 64 KB free the run overwrites its own oldest data
  (header flag REC_H_WRAPPED, read back in time order everywhere, USB `bin` sends it unwrapped).
  A new run needs 160 KB free. The STORAGE page lists the loop as its own part.
- SETTINGS top level reordered: DISPLAY, CAR, RECORDING, ALTITUDE, SYSTEM, REMAP, EXIT. VIEW RECORDINGS
  moved inside RECORDING (with AUTO RECORD, STORAGE, LAP MARK).
- Themes: MIDNIGHT (reds with dark-blue accents on black) and DAY (black canvas, white cards, dark-orange
  text, a darker ice blue for cold coolant).

## v1.0.21
- Boot: half the splash particles fly in white (the rest keep the reds / oranges / yellows / greys).
- Boot LEDs: brightness ramps up with the backlight; at the top of the rev blip all 8 hit redline red at full
  brightness (like a real shift), then drop back.
- THEME (SETTINGS -> DISPLAY -> THEME, B steps, remembered): HONDA (default), MONOKAI, ONE DARK, GRUVBOX.
  Dark palettes after the VS Code themes; they swap the reds, oranges / amber, greys and the dark tiles
  (the black canvas, coral card and LEDs stay).
- ECT: ice blue (#6ECFFF, every theme) when far too cold to push, below 40 C, fading to the normal colour by 65 C,
  on the number and the bar.
- Boot backlight: back to the v1.0.19 fade (150 ms dark, then 3.75 s, gamma 2.2); the v1.0.20 change is undone.
- Boot particles: back to the v1.0.19 flight speed (start 190-360 px out, 1.2-1.65 s flights, 2.7 s assembly,
  splash 5.4 s); the v1.0.20 longer flight looked slow on the car.
- TEMPS strip: CABIN has its bar back (the v1.0.20 orange RH replaced it, but this car's BMP280 has no humidity);
  on a BME280 the RH shows in orange beside the CABIN label.
- HOW COOKED ARE YOU: the 1-5 row is laid out with a literal 5 (the sim had drawn no boxes and piled the
  labels up); each label sits centred under its own box (1 CAN DRIVE / AWAY, 3 CAN / DRIVE, 5 CAN'T).
- USB `bin` download: the console lifts the 2 ms USB TX timeout to 250 ms for the length of a transfer, so a
  slow host drain no longer drops the rest of a run (downloads came back truncated with a bad CRC).

## v1.0.20
- Main page, right column: the ranked cards, LIVE MILEAGE and GEAR now share the column in equal heights
  (no more score-weighted sizes; ALTITUDE and friends come out the same size as GEAR).
- LIVE MILEAGE (pinned): labels read KM/L over the fuel burn in L/H; the scrolling graph behind it is red.
- G-FORCE header: just "G-FORCE" (the STEADY / ACCEL / BRAKE / LEFT / RIGHT word is gone).
- TEMPS strip: columns ECT, IAT, VOLT, CABIN; CABIN shows "RH 45%" in orange (BME280 only) instead of a bar.
- Screen margin 5 px to 1 px: the cards use nearly the whole panel.
- Sim: lat/long G sliders reach +/-3 G (to reach the cooked dialog).

- Rev bar, reworked from motorsport practice (MoTeC, Cosworth, BMW M, F1): the cue is a hard change,
  not a blend. It runs on predicted rpm (rpm + rpm/s x 0.25 s, from the last 4 OBD readings, rising
  only) so it leads by reaction time + OBD lag. LEDs 1-7 step on 3000 -> shift point in fixed colours
  (3 green, 2 yellow, 2 orange); at the shift point all 8 go solid red at FULL brightness (ignores LED
  BRIGHTNESS); late (red > 0.4 s or rpm >= 6400) red/blue at 7.5 Hz. Red holds >= 150 ms and clears
  on a 400 rpm drop (a shift).
- LIVE MILEAGE is no longer ranked: it is pinned as a small 46 px card right above GEAR on
  slide 1 (and the alert layout keeps its small one). Big orange km/L with a black outline
  over a flowing graph of the last ~14 s (one column per 250 ms, scrolled smoothly).
  The DYNAMIC column now fits one ranked card above it (two when TEMPS is the hero, none
  under a NOTES strip).
- GEAR, small card: the gear digit uses the 38 px font wherever the card is 40 px or taller.
- IMU: the MPU's hardware low-pass is now 5 Hz on both gyro and accel (~0.1 s of smoothing,
  ~33 ms delay), read at 100 Hz; still no software smoothing on the G card.
- Boot: the backlight ramps from the first frame over 3.6 s (0.3 s sooner) with a gentler
  curve so the first particles are visible; particles start 1.4x farther out and fly 1.4x
  longer at the same speed (assembly 3.4 s, splash 6.1 s, LEDs follow); 9 particle hues:
  red, oranges, amber, yellow, gold, mid grey, light grey.

## v1.0.19

- Rev bar: no more stray green LEDs 2-3 above the lit ones. The NeoPixel library sent the LED data from
  an RMT refill interrupt that CAN interrupts could delay. `lib/RevLed/Ws2812.cpp` now sends the
  ~240 us frame itself, timed on the CPU cycle counter with interrupts held off, so nothing can break
  it up. The NeoPixel library is no longer used.
- SETTINGS > CAR > ELECTRICAL LOAD (replaces LEARN GEARS): parked and idling, B averages 6 s with all
  loads off, then 6 s with one load on, and shows ECU volts, idle rpm, load %, MAP and fuel L/h for
  both and the change. An average that sees the car move or the engine stop is dropped. B on the result
  measures another load against the same baseline; B hold takes a new baseline.
- Gears are fixed ratios, best fit within 8 %, no IMU: R 137, 1st 140.5 (measured with the old learner),
  2nd 74, 3rd 49, 4th 37, 5th 30.5. LEARN GEARS and the stored learned ratios are gone.
- Live mileage is unsmoothed: instant km/L from this moment's fuel flow, and the card shows it as is.
- VIEW RECORDINGS: six pages per run. SUMMARY, then DRIVE (speed, rpm, throttle, power), FORCES
  (lateral g, long g, yaw, grade), ENGINE (coolant, intake, MAP, load), ECONOMY (mileage, fuel L/h,
  gear, timing) with four lines each in orange, sky blue, green and magenta, each on its own scale
  (left axis numbers = line 1, right = line 2), time along the bottom, and a 2x4 legend with each
  line's colour, name, range and unit. Then G-G. Runs now chart 16 channels (yaw, intake, MAP, load,
  fuel, timing and gear are new).
- Boot: twice the particles (~1,400) in four oranges, swirling in (the swirl unwinds as each lands)
  and turning white once landed. Assembly, the backlight ramp and the LED rev blip are 1.5x slower
  (assembly 2.7 s, splash 5.4 s). The scan line is red and wipes 1.5x the word's height.
- HOW COOKED ARE YOU?: 1 to 5 (1 CAN DRIVE AWAY, 3 CAN DRIVE, 5 CAN'T), starting at 1. B up, B hold down,
  both wrap round; A submits; the button hints chip is always shown on it.

## v1.0.18

- Faster rpm for the rev bar: rpm is asked between every other OBD request and each reading is
  published the moment it lands (it used to wait for the end of a ~100 ms round). Measured on the
  car: rpm 34-37 Hz (was 8-10 Hz), usually <= 34 ms between readings, almost no missed replies.
- OBD requests capped at one per 16 ms (~66 req/s). Uncapped the loop reached 450 req/s, and the extra
  CAN interrupts made the WS2812 data glitch (top LEDs flickering); at the cap the LEDs are clean.
- A request waits 35 ms for its reply (was 60 ms, with a retry on every PID); only rpm retries, and a
  PID that misses 6 times in a row is dropped until the next connection.
- Console `rpm`: rpm update rate, longest gap, slowest round, misses and requests per second.

## v1.0.17

- Rev bar is now binary: every LED switches on or off instantly, with no smoothing (it had a
  60 ms fade). Only the calm fade, the bar easing away after a quiet stretch, is still smoothed.

## v1.0.16

- SETTINGS > RECORDING > STORAGE (also SETTINGS > SYSTEM > STORAGE): the whole 4 MB flash as one
  stacked bar, smallest part on the left, largest on the right; the legend lists every part largest
  first (firmware, spare for updates, settings, recordings, free for runs with minutes left, boot +
  tables) and merges the smallest into OTHER if they don't fit. Any button goes back.
- VIEW RECORDINGS: delete one run (B hold inside a run, B hold again to confirm), picked runs (B hold
  on a run picks it, then DELETE PICKED) or every run (DELETE ALL RUNS). B arms a delete row, B hold
  confirms, a tap undoes; an armed delete disarms itself after 3 s. Refused while that run is recording.
- Run titles show the run's length and size: "RUN 0012 · 3.2 MIN · 45K".
- Partition table: the firmware slot is now 772 KB (the ~672 KB firmware image + ~100 KB spare) and the
  recordings area grew from 1408 KB to 3260 KB (~3.3 h at 10 Hz). Changing it wipes recordings once;
  flash bootloader + partitions + boot_app0 + app so NVS (settings, IMU calibration) survives.

## v1.0.15

- Fix: the gauge would not boot on car power alone, only once a laptop was plugged in. The USB
  serial TX timeout was 0 ms, and arduino-esp32's HWCDC::write() counts its retries down from that
  value with an unsigned counter, so 0 wrapped to ~4 billion 1 ms waits: the first boot log line
  blocked until a USB host read it. Now 2 ms: a stalled write gives up and later ones drop at once.
  Bench: banner -> settings went from 8-20 s to 4 ms; first splash frame at 2.5 s.
- BootLog: reset reasons and per-stage boot times kept in RTC RAM (survive watchdog, panic and
  brown-out resets). Console command `boot`; read it without resetting the gauge by opening the
  port with DTR/RTS low. If a hot-plugged laptop gets no console reply, reset over USB and read
  `boot` then: a reset keeps the RTC log (only a full power loss clears it).
- SETTINGS > SYSTEM > SOURCE QR: B shows a scannable QR to the GitHub repo (version 4, ECC M,
  5 px modules on a white quiet zone); any button goes back. Bitmap baked at build time by
  `tools/make_qr.py` into `include/repo_qr.h`.

## v1.0.14

- Rev bar zones by LED: 3000 -> 6200 rpm over 8 LEDs (400 rpm each, LED 8 at 5800). LEDs 1-3
  green, 4-6 yellow, 7-8 red; every lit LED takes the zone's colour, blending into the next over
  the half step before it. Shift flash moved 5900 -> 6200 rpm (redline 6500).
- Simulator: FEATURE TOUR source, a ~30 s scripted loop: boot, a pull to 3rd, two hard turns
  (trail-braking in, power out, so the G dot moves diagonally), a descent and coolant at 108 C,
  then it power-cycles and loops. Self-test runs one full loop.
- README: gotchas section removed; HANDOFF.md added (full project context dump).

## v1.0.13

- Gear defaults re-cut from road notes (shift flash ~5,900 rpm at ~42 / ~80 / ~120 km/h):
  1st 140, 2nd 74, 3rd 49, 4th 37, 5th 30.5 rpm per km/h (4th/5th inferred). Fixes 3rd
  never showing, 4th showing as 5th, and 2nd dropping out.
- Reverse now has a default (140, same as 1st); the IMU's push tells R from 1st, so R shows
  without learning it. LEARN GEARS still overrides any gear.
- IDLE MAP HIGH note threshold 35 -> 42 kPa (38 kPa warm idle is normal for this engine).
- Rev bar redesigned: all 8 LEDs span 3,000 rpm -> the shift point (5,900 warm, earlier
  cold), each LED fully on or off (no brightness steps). Every lit LED shares one colour that
  blends smoothly with rpm: green to 5,000, green -> yellow by 5,500, yellow -> red by 5,900,
  then all 8 flash red at 8 Hz. Thresholds are set relative to the shift point
  (vehicle_profile.h: kLedGreenBelowShift / kLedYellowBelowShift). LED8 still glows blue
  when cold, until the bar reaches it. Startup rev blip uses the same bar.

## v1.0.12

- SETTINGS > CAR > LEARN GEARS: drive R, then 1st-5th; each gear is captured once the rpm / speed
  ratio holds within 3 % (1.5 s forward, 1 s reverse, clutch up) and saved at once. A ratio that
  can't be this gear (not shifted up yet, or rolling the wrong way) is refused and the page says why.
  A skips a gear, B redoes the last one, hold B clears one back to default, hold A goes back.
  RESET SETTINGS keeps the learned gears (calibration, like the IMU's).
- Gear card shows R once reverse is learned. When R and 1st are within a few % of each other the
  IMU decides (speed rising while it feels a push backwards = reversing); unknown shows "-".
- Big gear fonts gain an "R" glyph.
- Sim: the strip-push wrapper (lib/Lcd) was stubbed by the transpiler since v1.0.11, so full-width
  strips never reached the sim's screen; fixed.

## v1.0.11 — 2026-12-21

- Splash on the real panel: its clock (and the LED sweep) now starts at the first drawn frame, not in
  setup, so the particle assembly is no longer eaten by sensor/OBD start-up. The backlight fades in from
  100 ms after the first frame over 2.5 s. Zoomed letters are scanline-filled only over the visible rows
  (they used to walk thousands of off-screen rows per strip), black strips are sent once, and the end of
  the splash forces one full redraw so no letter fragment sticks at the screen edge.
- Display SPI 27 -> 40 MHz for higher frame rates.
- Splash speed (the C3 has no FPU): particle paths are integer-only with lookup tables for the easing,
  bow and colour ramp; the word's edges are prepared once per frame and filled per strip with integer
  math; the card-transition particles use a polynomial ease instead of a cosine each. Under the dive the
  cards are plain tiles already in place (content fades in after), and the dive ends as soon as the
  window between the t's covers the screen. Measured on the gauge: draw time per strip 7.7 -> 0.7 ms;
  assembly 13 -> 24 fps, hold 15 -> 26 fps, dive 9 frames at 91 ms -> 13-14 at ~48 ms. What's left is
  the SPI send itself (6.2 ms per strip at 40 MHz). The boot log prints the splash frame times ("SPLASH: ...").
- Tried and rejected: 80 MHz display SPI (artifacts on the hand-wired panel; the C3 can't do 60, it
  divides 80 MHz by whole numbers) and TFT_eSPI strip DMA (initDMA aborts on this build: the SPI bus is
  already owned by the Arduino driver). lib/Lcd wraps strip pushes so DMA can be retried later.
- README rewritten (how it's built, what the firmware does); the old two-screen (TFT + OLED) CAD,
  previews and concept renders removed; the UI reference reel moved to Media/.

- Cold-engine LED is a saturated blue (20, 110, 255), was a pale teal (80, 190, 220).
- Dropped the 30 s all-blue "don't push yet" hold after engine start; LED 8 alone shows blue while the engine is cold.

- New boot animation: "dutta" in a heavy slanted white face. ~700 orange particles fly in from past
  every edge, turning white as they land, while the backlight ramps up (gamma-corrected) with them;
  a 2 s hold with a red split shadow, a pure green scan line and the odd glitch; then a dive into the
  gap between the two t's, where the gauge shows through a window that grows to fill the screen.
- Boot LEDs follow the splash: the rev blip climbs as the particles fly in, red flash as the word
  lands, calm white through the hold, then splits from the centre with an orange edge on the dive.
  Splash and LED timings share one set of constants in theme.h.

- Layout changes (smart ranking, page changes, NOTES) are fine particles: a kept card dissolves into a
  lattice of 2 px blocks that travels to its new rect and re-forms; a new card assembles from a small cloud.
  Muted while travelling and brightening on arrival, eased in and out, with only a slight drift, so it
  stays calm. Same 190 ms timing; content fades in after as before. Replaces the wireframe + echo outline.
- LIVE MILEAGE in the 105 px column: the number drops to the 21 px font when the big digits + KM/L don't fit,
  the AVG line shortens to AVG x.x when L/H doesn't fit, and is left out when it would hit the number
  (was clipped / overlapping at 105×60-100).
- NOTES as the hero: tips and advisories are amber, not the hero card's red (a FOG RISK read redder than
  COOLANT HIGH).
- GRADE: the number gets a black outline when the red line / dusk reaches it on steep grades; headers fit by
  measured width (GRADE · NO SPEED / DESCENT were clipped in 105 px cards); no-speed hero shows a big "--".
- G card: the no-ECU header (G-FORCE · ACCEL · NC GRADE) was cut to "NC G" by a 24-byte buffer.
- BHP: the BHP / BHP · OF 88 label always has a thin black outline (it sits on the red fill); short cards
  (< 64 px) use the 21 px digits so they don't hit the header.
- TEMPS strip: CABIN · 55% becomes CAB · 55% when it would run into VOLT.
- VIEW RECORDINGS G-G: the limit oval uses the brake limit below the centre (was the accel limit both ways).
- Performance: in a partial redraw only cards in the pushed x-span are drawn (a G repaint no longer re-renders
  the column); the G limit rings skip the sqrt/fmod for blocks outside the cone; GRADE's sky starts at the
  strip; LIVE MILEAGE / ALTITUDE no longer repaint every 400 ms for micro-bars they don't draw.
- Redraw keys: TEMPS keys on the truncated value it shows (could sit a degree stale), GRADE on the shown 0.1°,
  LIVE MILEAGE hero on the shown trims.

- G limit rings only on the side the G points to: a tight cone (cos^4, gone ~70 degrees off the push,
  nothing behind) with a steep fade toward the centre. Past the limit the cone goes full strength and
  flashes, instead of filling the whole card.
- ECONOMY card with the engine off: laid out per size (small: one line; medium: ENGINE OFF where the
  km/L number sits; large: centred with IGNITION ON), header ECONOMY · IGNITION ON.
- ECU DATA LOST is now IGNITION OFF, a P3 status note (info dock only) instead of an orange warning.
- ECONOMY card renamed LIVE MILEAGE. Engine off: small and medium sizes use a calmer font (ENGINE OFF +
  IGNITION ON / trip average); large stays centred.
- BHP card: the number always has the black outline (no plain/outlined flip as the fill passes it), and the
  card repaints in 2 bhp steps, so revving tears less.
- VIEW RECORDINGS: nine charts per run, A back / B forward (was B only): SUMMARY, SPEED, RPM, THROTTLE,
  BHP, MILEAGE (live km/L over the run), COOLANT, GRADE, G-G. Header shows n/9. ECU and grade charts plot
  only samples where that data was valid, and say so when a run has none.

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
