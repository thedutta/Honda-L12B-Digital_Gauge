# OS plan: settings slide, recording controls, button map

Status: **phase 1 implemented in v1.0.6** (see "Phase 1 as built" in §5 and CHANGELOG.md); phases 2–3
are still plans. (v1.0.5 is the build that made ALTITUDE medium-at-most and dropped `GEAR · SURE`.)
Where this plan and [UX_SPEC.md](UX_SPEC.md) differ, UX_SPEC is what the firmware does.

**Owner decisions (2026-12-21), FINAL. They override anything below that differs:**
1. Smart ranking is always on: the toggle, its setting and the fixed-bento path are removed. A hold = home.
2. No B-hold screen-off and no auto-sleep. B hold = record start/stop from any page.
3. AUTO START GAUGE (default ON, NVS, written at once). OFF = dark (backlight off, panel asleep, no
   rendering, LEDs off) while OBD, sensors, recorder and console run on. Read before anything lights:
   no splash, no LED sweep. Any press wakes it for 30 s and does nothing else; each press restarts the
   timer, which pauses while SETTINGS is open; then dark again, setting still OFF. Turning it ON in
   SETTINGS during a wake restores normal behaviour. A button held at power-on is ignored until released.
4. A P9 critical alert lights a dark gauge (screen + LED alert) for as long as it is active, without
   changing the setting (open question 1: yes).
5. **No auto-record** setting at all (open question 2: dropped; phase 2's AUTO RECORD, WHEN FULL
   automation is out). Recording stays manual (B hold) plus the lap marker.
6. RETUNE leaves the A cycle (open question 3: yes). It is the SETTINGS row **REMAP** (open remap
   options; today the placeholder page). A cycle: DYNAMIC → MORE → ENGINE → RECORD.
7. Economy stays km/L only; no units setting (open question 4: km/L only).
8. ALTITUDE: I'M HOME uses `kHomeElevationM` = 9 m (central Kolkata). No coordinates anywhere: the
   repo is public. TRIM ±10 m; RESET TO STANDARD.
9. NOTES stay sorted by priority, highest first, at the top.

Earlier notes from the same day, kept for context:
- Smart ranking is always on: no toggle, no setting.
- The B-hold screen-off is dropped, and so is auto screen sleep: the screen is never distracting.
- New **AUTO START GAUGE** setting. OFF means the gauge boots dark (screen and LEDs off), and this is
  remembered across restarts. Any button wakes it for a 30 s peek, then it goes dark again. Switching
  the setting back ON in SETTINGS restores today's behaviour.
- ALTITUDE is medium at most and never the hero. The GEAR header is just `GEAR`.
Binding rules: [UX_SPEC.md](UX_SPEC.md). Where this plan changes the spec (the button table, the A+B
menu), the spec is updated in the same commit as the code.

## Summary

- **Buttons get one job each.** A (big, upper right) is *navigation*: tap = next page, hold = home
  (DYNAMIC). B (small, lower left) is *action*: tap = what the legend says on this page
  (acknowledge, start, mark a lap, change a setting), hold = **record start/stop from any page**.
  A+B hold opens **SETTINGS**, which replaces the old A+B menu. Destructive actions in settings are
  two-step: tap B to arm, then hold B to confirm. Smart ranking is always on: its A-hold toggle is
  gone, and A hold becomes "home". B-hold screen-off is dropped.
- **AUTO START GAUGE** (SYSTEM, default ON). OFF gives a dark gauge, remembered in NVS: screen and
  LEDs off, rendering stopped. OBD, sensors and the recorder keep running.
  - Any button press wakes it for a **30 s peek**; the timer restarts on every press. After that it
    goes dark again.
  - The setting stays OFF until you switch it back ON in SETTINGS.
  - Boot checks the flag before the splash and the LED sweep, so a dark gauge stays dark from
    power-on.
- **Top-right legend chip** (48 × 24 px). It mirrors the panel: a big ring top-right for A and a small
  ring bottom-left for B, each with a 4-letter verb. It appears when you press a button or change
  page, fades 3 s later, and is always on in SETTINGS. It never sits on DYNAMIC uninvited. While you
  hold a button, its label switches to the hold action and the ring fills toward the 600 ms long-press
  point, so long presses explain themselves.
- **SETTINGS** is one list page in the existing menu style, with six sections: ALTITUDE, RECORDING,
  SCREEN, LEDS, CAR and SYSTEM. While the car moves (> 5 km/h), A+B opens a flat **QUICK** list
  of drive-safe rows only, so there are no deep menus while driving.
- **Altimeter "I'm home"** solves the barometric formula for the sea-level pressure that makes the
  current reading equal `kHomeElevationM = 9 m`. The result is stored in NVS; the standard
  1013.25 hPa stays as the default and the reset value.
- **OS structure, kept light:** one settings registry (a table drives the menu rows, the NVS keys and
  console `get`/`set`); a pure `Shell` module (page model + button resolver + legend text, so the sim
  tests the real button map); a 4-slot toast queue; deferred, coalesced NVS commits; and a version
  plus build id in About.
- **Phase 1 (v1.0.6):** the new button map, the legend, the settings page with the registry, the
  altimeter rows, the lap marker, QUICK while moving, AUTO START GAUGE (dark mode + 30 s peek), smart
  ranking made permanent, console get/set and About. Recording automation
  and the LED settings come in phase 2; calibration tools in phase 3.

---

## 1. Button map

Physical layout: A is the large button, diagonally up-right of B. (UX_SPEC and `config.h` still call A
"left" and B "right", from the old pin names `PIN_BTN_LEFT/RIGHT`. Fix the wording in the spec; the pin
names can stay.)

Principles:
1. **A never changes anything.** Tapping A only ever moves you around, so it is always safe to tap
   blind. Its hold goes home, which is the escape hatch from anywhere.
2. **B tap = this page's action, B hold = recording.** Recording is the only thing B-hold does on the
   gauge pages, so "hold the small button to record" is one fact to learn.
3. **Destructive = arm, then hold.** Stopping a run is not destructive (the run is saved), but it is
   final, so mid-run it moves to the hold and B tap becomes MARK.
4. **A+B = settings.** This keeps the muscle memory of the old menu.

| Context | A tap | A hold (600 ms) | B tap | B hold (600 ms) | A+B hold (0.8 s) |
|---|---|---|---|---|---|
| **Splash** | skip | skip | skip | skip | skip |
| **Gauge dark** (AUTO START OFF) | wake for a 30 s peek (press consumed) | same | same | same | same |
| **DYNAMIC** | next page (→ MORE) | home (already there: chip only) | ACK the top note if one is un-acked; else MARK if recording; else nothing | REC start / stop | open SETTINGS (QUICK when moving) |
| **MORE, ENGINE, RETUNE** | next page | home → DYNAMIC | as DYNAMIC | REC start / stop | SETTINGS |
| **RECORD** | next page | home | **START** when idle · **MARK** when recording | REC start / **stop** | SETTINGS |
| **P9 un-acked** (any page) | refused, toast "B TO ACKNOWLEDGE" | home (already forced there) | ACK | REC start / stop | refused (alert wins) |
| **SETTINGS list** | next row (wraps) | back one level; at the top level, close | enter section · run action · step value up · arm a destructive row | step value down · confirm an armed row | close |
| **SETTINGS, row armed** (red, 3 s) | disarm + next row | disarm + back | disarm | **confirm** | close |

Changes from today:

| Gesture | v1.0.4 | Proposed | Where the old job went |
|---|---|---|---|
| A hold | smart ranking on/off | home (DYNAMIC) | nowhere: smart ranking is always on |
| B tap on RECORD | start / stop | start / MARK | stop moves to B hold |
| B hold | screen off | REC start / stop (any page) | dropped (the screen is never distracting). The only "off" is SYSTEM → AUTO START GAUGE OFF |
| A+B | menu | SETTINGS (the menu, grown up) | — |

What you have to learn: **"Big button moves, small button does. Hold small to record. Both to set
up."** Everything else is written in the corner while you need it.

The first boot after the update shows the legend for 8 s after the splash, with a toast
`BUTTONS CHANGED · SEE TOP RIGHT`. This shows once: the NVS key `seenmap` holds the map version.

---

## 2. Legend chip (top right)

### When it shows

| Situation | Legend |
|---|---|
| A button event, or a page change | fades in over 80 ms; holds **3 s after the last input**; fades out over 250 ms |
| A button held | shown, and the held button's label switches to its **hold action** after 150 ms, with the ring filling to 600 ms |
| SETTINGS / QUICK | always on, drawn into the page header (it is part of that page's design) |
| DYNAMIC with no input | **never** |
| `BUTTON HINTS` setting | `AUTO` (default, as above) · `ALWAYS` (permanent on MORE/ENGINE/RECORD/RETUNE, still never permanent on DYNAMIC) · `OFF` (only in SETTINGS) |
| Splash, gauge dark | never (a peek shows it as normal) |

### Geometry and look
- Rect **x 267–314, y 5–28** (48 × 24): right edge on the 5 px margin, top on the 5 px margin. It
  overlays the top-right corner of whichever card sits there (on DYNAMIC that is the VOLT column
  header of the TEMPS strip, or the NOTES pip) for 3 s.
- Fill `kSurfaceHi` #302922 at 92 % over the card, a 1 px `kWire` hairline and a 3 px radius: it reads
  as a tiny card, like everything else.
- **A**: 10 px ring centred (305, 12), 1.5 px stroke. **B**: 6 px ring centred (273, 22). The sizes and
  the diagonal mirror the panel.
- Labels in FONT_LABEL (Space Grotesk 10 px, caps ~7 px). A's label is right-aligned against its
  ring; B's sits right of its ring. Words have at most 4 letters (NEXT, HOME, BACK, ACK, MARK, REC,
  STOP, START→"GO", +10, −10, SET, OK).
- Ink: **bright amber** `kAmber` = a tap does this; **warm grey** `kLabel` = only a hold does
  something here (e.g. B on DYNAMIC with nothing to acknowledge shows a grey `REC`). An empty B row
  means B does nothing.
- Hold progress: the ring fills clockwise in amber; at 600 ms it flashes coral for one frame (the
  gesture fired). A row armed in settings turns B's label red `kRed`: `HOLD`.
- No blue, no bright fill, 30 % of the chip area is ink: within the design language.

### Mockups, 1 character = 1 pixel (48 × 24)
`:` hairline · `.` chip fill · `o` ring · `@` ring filled by a hold · `#` label ink.

```
DYNAMIC, a note is up                          DYNAMIC, nothing to acknowledge (grey REC = hold only)
  ::::::::::::::::::::::::::::::::::::::::::::      ::::::::::::::::::::::::::::::::::::::::::::
 :............................................:   :............................................:
:..............................................: :..............................................:
:....................................oooo......: :....................................oooo......:
:.......#...#.#####.#...#.#####.....oooooo.....: :.......#...#.#####.#...#.#####.....oooooo.....:
:.......##..#.#.....#...#...#......oo....oo....: :.......##..#.#.....#...#...#......oo....oo....:
:.......#.#.#.#......#.#....#.....oo......oo...: :.......#.#.#.#......#.#....#.....oo......oo...:
:.......#..##.####....#.....#.....oo......oo...: :.......#..##.####....#.....#.....oo......oo...:
:.......#...#.#......#.#....#.....oo......oo...: :.......#...#.#......#.#....#.....oo......oo...:
:.......#...#.#.....#...#...#.....oo......oo...: :.......#...#.#.....#...#...#.....oo......oo...:
:.......#...#.#####.#...#...#......oo....oo....: :.......#...#.#####.#...#...#......oo....oo....:
:...................................oooooo.....: :...................................oooooo.....:
:....................................oooo......: :....................................oooo......:
:..............................................: :..............................................:
:.....oo.....###...####.#...#..................: :.....oo....####..#####..####..................:
:....oooo...#...#.#.....#..#...................: :....oooo...#...#.#.....#......................:
:...oo..oo..#...#.#.....#.#....................: :...oo..oo..#...#.#.....#......................:
:...o....o..#####.#.....##.....................: :...o....o..####..####..#......................:
:...oo..oo..#...#.#.....#.#....................: :...oo..oo..#.#...#.....#......................:
:....oooo...#...#.#.....#..#...................: :....oooo...#..#..#.....#......................:
:.....oo....#...#..####.#...#..................: :.....oo....#...#.#####..####..................:
:..............................................: :..............................................:
 :............................................:   :............................................:
  ::::::::::::::::::::::::::::::::::::::::::::      ::::::::::::::::::::::::::::::::::::::::::::

A held 330 ms: A's label becomes HOME, ring fills     recording, B held 480 ms: B's label becomes STOP
  ::::::::::::::::::::::::::::::::::::::::::::      ::::::::::::::::::::::::::::::::::::::::::::
 :............................................:   :............................................:
:..............................................: :..............................................:
:....................................oo@@......: :....................................oooo......:
:.......#...#..###..#...#.#####.....ooo@@@.....: :.......#...#.#####.#...#.#####.....oooooo.....:
:.......#...#.#...#.##.##.#........oo....@@....: :.......##..#.#.....#...#...#......oo....oo....:
:.......#...#.#...#.#.#.#.#.......oo......@@...: :.......#.#.#.#......#.#....#.....oo......oo...:
:.......#####.#...#.#.#.#.####....oo......@@...: :.......#..##.####....#.....#.....oo......oo...:
:.......#...#.#...#.#...#.#.......oo......@@...: :.......#...#.#......#.#....#.....oo......oo...:
:.......#...#.#...#.#...#.#.......oo......@@...: :.......#...#.#.....#...#...#.....oo......oo...:
:.......#...#..###..#...#.#####....oo....@@....: :.......#...#.#####.#...#...#......oo....oo....:
:...................................oo@@@@.....: :...................................oooooo.....:
:....................................o@@@......: :....................................oooo......:
:..............................................: :..............................................:
:.....oo....####..#####..####..................: :.....o@.....####.#####..###..####.............:
:....oooo...#...#.#.....#......................: :....oo@@...#.......#...#...#.#...#............:
:...oo..oo..#...#.#.....#......................: :...oo..@@..#.......#...#...#.#...#............:
:...o....o..####..####..#......................: :...@....@...###....#...#...#.####.............:
:...oo..oo..#.#...#.....#......................: :...@@..@@......#...#...#...#.#................:
:....oooo...#..#..#.....#......................: :....@@@@.......#...#...#...#.#................:
:.....oo....#...#.#####..####..................: :.....@@....####....#....###..#................:
:..............................................: :..............................................:
 :............................................:   :............................................:
  ::::::::::::::::::::::::::::::::::::::::::::      ::::::::::::::::::::::::::::::::::::::::::::
```
(The mockup glyphs are a 5×7 stand-in; the real labels are Space Grotesk 10 px and a touch narrower.)

### Placement on DYNAMIC, 1 character = 4 × 8 px (80 × 30)
```
 0       40      80      120     160     200     240     280    320 px
 ┌──────────────────────────────────────────────────────────────┌──────────┐   y 5
 │ ECT · WARM      │ IAT             │ CABIN · 64%    │ VOLT ...│ NEXT  (A)│   chip x267–314
 │ 88°             │ 41°             │ 31°            │ 14.1    │(b) ACK   │   y 5–28, 3 s
 │ ▂▃▅▆▇           │ ▂▂▃▃▃           │ ▃▃▃▃▃          │ ▅▅▅     └──────────┘
 └───────────────────────────────────────────────────────────────────────────┘   y 63
 ┌─────────────────────────────────────────────┐ ┌───────────────────────────┐
 │ G · CORNERING                               │ │ GRADE · FLAT              │
 │                ·  ·  ·  ·                   │ │ ─────────────────         │
 │            ·      │      ·                  │ │ +0.4°                     │
 │           ·   ────┼──●    ·                 │ └───────────────────────────┘
 │            ·      │      ·                  │ ┌───────────────────────────┐
 │                ·  ·  ·  ·                   │ │ ALT · LEVEL         12 M  │
 │ 0.31 G  RIGHT                               │ └───────────────────────────┘
 │                                             │ ┌───────────────────────────┐
 │                                             │ │ GEAR                   3  │
 └─────────────────────────────────────────────┘ └───────────────────────────┘   y 215
  ▌ ALL NOMINAL                              ● 12:04    · ━ · · ·  ●          info dock y 220–240
                                             ^ rec dot + run clock (phase 2), pager (smart dot removed)
```

### Rendering
- The chip lies wholly in strip band 0 (y 0–39). It is drawn into the strip sprite **after** the cards.
- It has its own content key (labels, ink, ring fill in 1/12 steps, alpha in 1/8 steps). When the key
  changes, every brick that intersects the chip rect is marked dirty, so the card under it redraws and
  the chip goes on top. During a fade, only band 0's x-span 260–320 is pushed: ~8 extra small pushes
  per fade.
- No extra sprite RAM: it uses the existing 320×40 strip.

---

## 3. Settings slide

### Navigation
- **Open:** A+B hold. When parked → SETTINGS top level. When moving (`!parked`, below) → QUICK.
- **Inside:** A tap = next row (wraps) · B tap = enter / do / step up · B hold = step down or confirm
  armed · A hold = back (at the top level: close) · A+B = close. It closes itself after 20 s without
  input (15 s today), and instantly for a P9 (as today).
- **Parked** = (ECU live **and** speed ≤ 5 km/h for 2 s) **or** (ECU not live **and** IMU at rest for
  2 s). Without the ECU the gauge can't know the speed. IMU rest is the honest fallback; a red light
  also counts as parked, which is fine for a settings page.
- A **parked-only** row, while moving, is drawn dimmed with `PARKED` as its value. B on it does
  nothing except a toast `PARK TO CHANGE`. Starting to move while inside SETTINGS keeps the page but
  locks those rows; nothing jumps.
- **Arming:** B tap on a destructive row turns it red, with the value `HOLD B` and a 3 s countdown bar
  along its bottom. Any other input disarms it.

### Layout (320 × 240)
- Header y 5–28: section title left (`SETTINGS · ALTITUDE`, FONT_LABEL, warm grey), legend chip right.
- Rows y 31–213: **27 px tall, 4 px gap, 6 visible** (the menu's style, 4 px shorter). Number
  `01` · title in FONT_TEXT amber · value right-aligned in FONT_LABEL. The selected row is coral with
  the diagonal hatch (as the menu today). Rows fly in with `kMoveMs`, staggered by `kStaggerMs`.
- More than 6 rows: the list scrolls so that the selected row stays in rows 2–5, with a 2 px scroll
  pip on the right edge (as NOTES).
- Info dock: the selected row's one-line hint (e.g. `SETS ALTITUDE TO 9 M · PARK AT HOME`), or toasts.

```
1 char = 4 × 8 px
┌──────────────────────────────────────────────────────────────────────────────┐
│ SETTINGS                                                       ┌──────────┐  │ y 5
│                                                                │ NEXT  (A)│  │
│                                                                │(b) OPEN  │  │ legend in header
├──────────────────────────────────────────────────────────────────────────────┤ y 31
│▓01  ALTITUDE ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓/////////////////  12 M · HOME  ▓│ selected: coral + hatch
│ 02  RECORDING                                         AUTO OFF · 1180K   │
│ 03  SCREEN                                                 BRIGHT 4/5    │
│ 04  LEDS                                                 SHIFT AT 5900   │
│ 05  CAR                                                   IMU LEVELLED   │
│ 06  SYSTEM                                              V1.0.6 · ECU --  │ y 213
├──────────────────────────────────────────────────────────────────────────────┤
│ A · NEXT   B · OPEN   HOLD A · CLOSE                                         │ dock y 220
└──────────────────────────────────────────────────────────────────────────────┘
```
(Holding A switches the chip's A label to CLOSE here, or BACK inside a section, with the fill ring.)

```
SETTINGS · ALTITUDE                                            ┌──────────┐
  now 12 M · REF 1011.9 HPA · HOME                             │ NEXT  (A)│
                                                               │(b) SET   │
                                                               └──────────┘
▓01  I'M HOME ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓/////////////////////    SET 9 M  ▓
 02  TRIM                                                B +10 · HOLD −10
 03  RESET TO STANDARD                                          1013 HPA
 ─────────────────────────────────────────────────────────────────────────
 SETS ALTITUDE TO 9 M HERE · PARK AT HOME
```

```
QUICK (moving > 5 km/h; one level only)                         ┌──────────┐
                                                                │ NEXT  (A)│
                                                                │(b) +     │
                                                                └──────────┘
▓01  BRIGHTNESS ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓////////////////////       4 / 5 ▓
 02  LED BRIGHTNESS                                                   MID
 03  RESET TRIP                                                 14.2 KM/L
 04  AUTO START GAUGE                                                  ON
 ─────────────────────────────────────────────────────────────────────────
 MORE SETTINGS WHEN PARKED
```

```
armed destructive row (CAR → RELEARN FORWARD)
▓04  RELEARN FORWARD ▓▓▓▓▓▓▓▓▓▓▓ (red fill) ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓    HOLD B ▓
 ████████████████████████████░░░░░░░░░░░░  (3 s disarm bar, 2 px, on the row's bottom edge)
```

### Rows

Conventions:
- **Key** = NVS key in namespace `gauge` (≤ 15 chars). Values are stored as scaled `int32` (Pa, milli-g,
  ×1000) so that the registry has one value type, which also suits the sim.
- **Moving?** — ✓ = allowed while moving · P = parked only · C = needs confirm (arm + hold).
- **Phase** = when it lands.

#### ALTITUDE
| Row | Default | Range / step | Key | Read in | Moving? | Phase |
|---|---|---|---|---|---|---|
| I'M HOME (action) | — | sets `slp` so altitude = `kHomeElevationM` | `slp` | `Ui.cpp` `prePass()` altitude, `wAlt()`, GRADE hero | P | 1 |
| TRIM | — | ±10 m per press (B +10, hold −10), result clamped 870–1085 hPa | `slp` | same | ✓ | 1 |
| RESET TO STANDARD (action) | 101325 Pa | — | `slp` ← 0 (0 = standard) | same | C | 1 |
| (console only) home elevation | 90 dm (9.0 m) | −50…+5000 m, 0.1 m | `homedm` | `Settings` → the I'M HOME action | — | 1 |

**Home elevation.** `kHomeElevationM = 9.0f` in `vehicle_profile.h`, next to `kSeaLevelKpa`. Central
Kolkata is flat, and published figures range ~6–11 m. The West Bengal government district profile
gives **9 m** ([silpasathi.wb.gov.in, Kolkata district profile](https://silpasathi.wb.gov.in/export-hub/viewdocuments/deap/pdf/kolkata));
the Kolkata district article ([Wikipedia](https://en.wikipedia.org/wiki/Kolkata_district)) and an NIDM paper
([nidm.gov.in](https://nidm.gov.in/journal/PDF/Journal/Journal20091/Journal20091e.pdf)) give an average of
6.4 m for the plain. The 2.6 m spread is ~0.3 hPa, well below the BMP280's ±1 hPa absolute accuracy
and the day's weather. Only the elevation constant is stored; no location goes into the repo. It can be
changed with `set homedm <dm>` from the console.

**Maths.** The UI computes altitude with the ISA barometric formula (already in `Ui.cpp`):

```
h = 44330 · (1 − (P / P0)^0.1903)          P = measured pressure, P0 = sea-level reference
```

Solving for the reference that makes the current reading equal a known elevation `hk`:

```
P0 = P / (1 − hk / 44330)^(1 / 0.1903)  =  P · (1 − hk / 44330)^(−5.255)
```

- *I'M HOME*: `hk = kHomeElevationM` (or `homedm`), and `P` = the 2 s mean of `D.baroKpa` (raw BMP280
  noise is ~±0.05 hPa, ±0.5 m). Worked example: the baro reads 1008.0 hPa at home. The standard
  reference shows h = 44330·(1 − (1008.0/1013.25)^0.1903) ≈ **44 m**. With
  P0 = 1008.0 · (1 − 9/44330)^−5.255 = 1008.0 · 1.00107 ≈ **1009.1 hPa** stored, it shows **9 m**.
- *TRIM*: the same formula with `hk = h_now ± 10`, computed from the current mean `P` (≈ 1.2 hPa per
  10 m near sea level). It stays exact at any altitude, not a fixed hPa step.
- *Refusals (wrong data ≪ no data):* refused if `!D.baroOk`, if `P` is not finite or outside 300–1100
  hPa, or if the resulting `P0` is outside 870–1085 hPa (toast `BARO OUT OF RANGE`). The stored value
  is never a guess.
- The pure helper `alt::seaLevelFor(pKpa, elevM)` returns a float. It has no out-params, so it
  transpiles, and the selftest round-trips it.

**Storage and interaction.**
- `slp` is an int32 in Pa in NVS `gauge`. `0` or missing means standard.
- `vehicle::kSeaLevelKpa` (101.325) stays as the **standard reference and the reset value**; nothing
  else changes in `vehicle_profile.h`.
- `Ui.cpp` replaces its two uses of `vehicle::kSeaLevelKpa` with `seaLevelKpa()`: `slp/1000` if set,
  else the constant.
- ALTITUDE is medium at most and never the hero (v1.0.5), so there is no hero line for the reference.
  - On the medium card the reference goes after the unit: `12 M · HOME` (set by I'M HOME), `· TRIM`
    (nudged since), or nothing for standard.
  - The compact strip size adds nothing: the number is the number.
  - The full `REF 1009.1 HPA` line lives in the SETTINGS → ALTITUDE header.
- Honesty note in the row hint: the reference ages with the weather. The tropics have a ~2–3 hPa
  twice-daily pressure tide, so a morning "I'm home" can be **±10–20 m off by evening**. That is why
  this is a one-press daily action, not a one-time calibration. A boot counter (`boots`, one NVS write
  per power-on) lets the ALTITUDE settings header show `HOME · 2 DRIVES AGO` (phase 2, optional).

#### RECORDING
| Row | Default | Range | Key | Read in | Moving? | Phase |
|---|---|---|---|---|---|---|
| LAP MARK | — (no setting: B tap while recording) | — | — | `Recorder.cpp` `update()` → `REC_F_MARK` | ✓ | 1 |
| STORAGE (info) | — | `1180K FREE · ~11 H · 3 RUNS` | — | `SysStatus` | ✓ | 1 |
| AUTO RECORD | OFF *(see open question 2)* | OFF · ENGINE ON · MOVING | `arec` | `main.cpp` new `autoRecord()` | ✓ | 2 |
| REC INDICATOR | ON | ON · OFF | `recdot` | `Ui.cpp` `drawInfoBar()` | ✓ | 2 |
| WHEN FULL | DELETE OLDEST | DELETE OLDEST · STOP | `rfull` | `Recorder.cpp` start + writer task | P | 2 |
| DELETE ALL RUNS (action) | — | refused while recording | — | `recorder::removeAll()` | P + C | 2 |
| (console only) sample rate | 10 Hz | 5 · 10 · 20 Hz, next run | `rhz` | `Recorder.cpp` (`REC_SAMPLE_MS` → variable) | — | 3 |

- **Lap mark:** a free flag bit, `REC_F_MARK 0x20`, set on the next sample; `RunStats.markers`; the
  summary gains `"markers": n`. Format stays v1 (the bit was always 0); `brio_export.py` adds a `mark`
  CSV column and the companion app draws lap splits. Toast `MARK 3`.
- **Auto record** needs the ECU, because it must not infer driving from the IMU (wrong data ≪ no
  data). Without the ECU the row shows `NEEDS ECU` and nothing happens.
  - Start: `ENGINE ON` = `I.running` for 5 s; `MOVING` = speed ≥ 10 km/h for 3 s.
  - Stop: only runs it started itself, after engine off and speed 0 for 60 s, or ECU data lost for
    60 s. Ignition-off power loss is already handled by recovery.
  - Manual stop of an auto run suppresses auto-start until the engine stops and restarts. A manual
    start is never auto-stopped.
- **Rec indicator:** a 4 px red dot pulsing at 1 Hz, plus the run clock `12:04`, in the info dock left
  of the pager, on every page except RECORD (which already shows it). Not on the LED bar: its modes
  are spec-fixed.
- **When full:**
  - `DELETE OLDEST` is today's pre-start rule, plus mid-run: below 64 KB the writer deletes the oldest
    *closed* run during its sync burst, instead of stopping at 24 KB.
  - `STOP` keeps today's behaviour and refuses to start below 96 KB, with toast `STORAGE FULL · EXPORT`.
  - Phase 3: delete exported runs first. `brio_export.py` sends `ack N` after a verified export; the
    summary gets `"exported": true`.
- **Storage estimate:** free KB ÷ (28 B × rate) → hours.
- **Sample rate** stays off the device menu: the OBD fast set only updates at ~8–10 Hz, so 20 Hz only
  sharpens G and yaw. Console only, for track days. The header has no rate field, but `t` is in ms
  and the exporter already integrates by sample spacing; check the companion app does too.

#### SCREEN
| Row | Default | Range | Key | Read in | Moving? | Phase |
|---|---|---|---|---|---|---|
| BRIGHTNESS | 4 / 5 (step 3) | 1–5 → duty 24/60/120/190/255 | `bright` (existing u8) | `Ui.cpp` `backlight()` | ✓ | 1 |
| BUTTON HINTS | AUTO | AUTO · ALWAYS · OFF | `hints` | `Ui.cpp` legend | ✓ | 1 |
| ECONOMY UNIT | KM/L | KM/L · L/100 KM | `econu` | `Ui.cpp` ECONOMY card | ✓ | 3 *(prune if you don't want it)* |

- **Smart ranking is always on** (owner decision). Phase 1 deletes:
  - `ui::toggleSmart`;
  - the `smart` NVS key (ignored if present, removed by RESET SETTINGS);
  - the dock's smart dot;
  - the smart-OFF "fixed bento" layout path in `Ui.cpp`.

  MORE then always exists, and UX_SPEC's "Smart OFF" lines go.
- **No screen-off and no auto sleep** (owner: the screen is never distracting). The only way to go
  dark is SYSTEM → AUTO START GAUGE OFF.
- No day/night auto mode: the gauge has no light sensor, and OBD doesn't report headlights. Two
  manual brightness rows are enough.

#### LEDS
| Row | Default | Range / step | Key | Read in | Moving? | Phase |
|---|---|---|---|---|---|---|
| LED BRIGHTNESS | HIGH (60 % L*) | LOW 30 · MID 45 · HIGH 60 % | `ledb` | `RevLed.cpp` `lstarToY()` (scales below `LED_MAX_PERCEIVED`, never above) | ✓ | 2 |
| BAR STARTS AT | 3000 rpm | 2000–4500, step 250 | `bar0` | `RevLed.cpp` (`kLedBarFromRpm` → setting) | ✓ | 2 |
| SHIFT FLASH AT | 5900 rpm | 4500–6500, step 100; must be ≥ BAR + 1500 | `shift` | `RevLed.cpp` (`kShiftFlashRpm` → setting; cold scaling from `kColdShiftRpm` unchanged) | ✓ | 2 |

- The bar end stays `kLedBarToRpm` = 7000, and the yellow band stays at `kPowerBandRpm` 4200. The spec's
  numbers become these defaults.
- The LED task reads the settings as aligned `int32`s (atomic on RV32), once per frame.

#### CAR
| Row | Default | Range | Key | Read in | Moving? | Phase |
|---|---|---|---|---|---|---|
| LEVEL IMU (action) | — | at the next 2 s of stillness | `imu/up`,`lv` (existing) | `sensors::requestLevel()` | P | 1 |
| RESET TRIP (action) | — | — | — | `insights::resetTrip()` | ✓ | 1 |
| RELEARN FORWARD (action) | — | clears `fl`; G long and grade show `--` until relearned | `imu/fl` | `sensors::forgetForward()` (new) | P + C | 3 |
| G LIMITS (info + action) | car profile: lat 0.57, accel 0.37, brake 0.55 g | B = compute from runs → preview `LAT .55 ACC .36 BRK .47`; hold = apply | `glat`,`gacc`,`gbrk` (milli-g) | `Ui.cpp` `gLimLon()` and dial scale (`kGLim*` → setting) | P + C | 3 |
| G LIMITS RESET (action) | → profile values | — | same ← 0 | same | C | 3 |
| FILLED UP (action) | — | starts a tank counter | `tankml` | `Insights.cpp` fuel integrator | P | 3 |
| PUMP LITRES | estimate rounded to 0.5 L | B +0.5, hold −0.5 | — (transient) | — | P | 3 |
| APPLY FUEL CAL (action) | `fcal` 1000 (= `kFuelCal`) | new = old × pump ÷ estimate, blended 50/50, clamped 0.70–1.30 | `fcal` (×1000) | `Insights.cpp:133` (`kFuelCal` → setting) | P + C | 3 |

- **G learn:** runs on the recorder writer task (it reads LittleFS summaries). Per direction it takes
  the **second-highest** run peak (one pothole spike can't set the limit), requires ≥ 3 runs, and only
  uses runs from fw ≥ 1.0.4 (accel/brake peaks there are slope-free). Then × `kGMargin`, clamped
  0.25–1.20 g. The preview is shown before anything is applied. Note: the brake limit you set by hand
  (0.55 g) would shrink to ~0.47 g from your 0.43 g peak, so the preview shows old → new.
- **Fuel cal:**
  - The tank counter persists across drives: an NVS write every 0.1 L and at engine stop (~400
    writes per tank, fine for NVS wear).
  - If any driving happened without ECU data since FILLED UP (IMU moving, ECU not live), the estimate
    is incomplete. APPLY is then refused with `TANK HAD NO-ECU DRIVING`, rather than calibrating to a
    wrong number.

#### SYSTEM
| Row | Default | Key | Read in | Moving? | Phase |
|---|---|---|---|---|---|
| ABOUT (info, B pages through 3 lines) | — | — | `SysStatus` | ✓ | 1 (lines 1–2), 3 (line 3) |
| AUTO START GAUGE | ON (ON · OFF) | `autoon` (bool) | `main.cpp` `setup()` + loop; `ui`, `revled` | ✓ (OFF needs C) | 1 |
| RESET SETTINGS (action) | — | clears namespace `gauge` only; keeps IMU cal, OBD bitrate and runs | `Settings` `resetAll()` | P + C | 1 |

**AUTO START GAUGE** (owner decision). It is on QUICK too, since it is harmless while moving.
- **ON (default):** today's behaviour, unchanged.
- **OFF = dark gauge:**
  - The backlight duty goes to 0, then the ILI9341 gets `DISPOFF` (0x28) + `SLPIN` (0x10), which
    drops the panel's draw to µA.
  - `ui::render` returns at once: no strips, no SPI.
  - The LED task pushes one all-off frame, then sleeps 200 ms per pass without computing.
  - Net draw falls from ~150–250 mA to the C3 + CAN transceiver (~30 mA).
- **Turning it OFF** needs arm + hold B, so it can't happen by accident. It starts the same 30 s
  countdown as a peek, with toast `GAUGE OFF IN 30 S · ANY BUTTON PEEKS`. Then the gauge goes dark.
- **Peek:**
  - Any button press on a dark gauge wakes it. The press is consumed, so it doesn't also change the
    page.
  - The wake starts a **30 s no-input timer**; every further press restarts it. While SETTINGS is open
    the timer is paused (SETTINGS closes itself after 20 s idle anyway). At 0 the gauge goes dark
    again.
  - **The setting stays OFF.** To keep the gauge on, open SETTINGS during a peek and switch AUTO START
    GAUGE back to ON. That restores today's behaviour at once and from then on.
  - Wake steps: `SLPOUT` (0x11), then the datasheet's 120 ms wait as a non-blocking state in `ui`
    (not a `delay()` in the loop), then `DISPON` (0x29). Then rebuild so the cards fly in, fade the
    backlight in over 250 ms, and resume the LED task. No splash and no LED sweep on a peek.
  - The last 3 s of a peek dim the backlight to half, so going dark is never a surprise. A press then
    restarts the 30 s.
- **Keeps running while dark (recommended):** sensors, Insights, the OBD poller, the recorder
  (including auto record in phase 2) and the USB console.
  - Why: they cost little, the run data stays complete, and a peek shows live numbers at once instead
    of waiting for a reconnect.
  - Light sleep is **not** used: it would stop OBD and the recorder. A separate "fully off" mode
    could use light sleep, with `gpio_wakeup_enable()` on both button pins (low level) and
    `esp_sleep_enable_gpio_wakeup()`, which the C3 supports. It is not planned.
- **Remembered:** `autoon` is committed to NVS **immediately** (not deferred), in both directions.
- **Boot path:** `s_prefs.begin("gauge")` already runs before `ui::begin()`. Read `autoon` right there,
  before anything lights:
  1. The existing constructor keeps the backlight pin low (unchanged).
  2. If OFF: `ui::begin()` still runs `tft.init()`, so the panel is in a known state, but then goes
     straight to `SLPIN`. It **skips `startSplash()`** and never turns the backlight on.
     **`revled::begin()` skips the startup sweep**, and the LED task starts in the dark state. Its
     first frame is all zeros, so no WS2812 power-on glitch shows.
  3. Sensors, OBD, recorder and the watchdog start as normal.

  A button already held at power-on is ignored until released (existing rule), so a stuck button
  can't hold the gauge awake.
- **Alerts:** see open question 1. Recommendation: a **P9** (COOLANT PULL OVER) lights a dark gauge
  (screen + red LED breathing) for as long as it is active, because it means engine damage in
  minutes. The setting is unchanged; when the P9 clears, the normal 30 s countdown runs.
- **Sim:** add a sim-only "power cycle" to `selftest.js`: call `__firmware()` again with the stored
  settings. It checks that:
  - a dark boot draws no splash frame and no LED sweep;
  - a B press shows the gauge, and it goes dark 30 s after the last press;
  - the setting is still OFF afterwards;
  - switching it ON during a peek keeps the gauge on.

About lines:
1. `V1.0.6 · 21 DEC 2026 · <hash>`
2. `ECU 500K 7DF LIVE` (or `ECU NOT CONNECTED`) · `IMU 6500 LVL FWD` · `BARO BMP280 (NO RH)`
3. `UP 1:42 · LAST RESET WATCHDOG` (`esp_reset_reason()`: tells you whether the loop watchdog fired)

#### Pruned (and why)
- Day/night auto brightness: no sensor and no headlight signal.
- Temperature and pressure units: °C and hPa are what you use; one economy unit row at most.
- Rev bar end rpm, colour band rpm: physics of the engine, not preference; they stay in `vehicle_profile.h`.
- On-device sample rate: console only (see above).
- A separate "factory reset" that wipes IMU calibration and runs: too much damage for one row. The IMU
  and runs have their own rows.

---

## 4. OS structure (light)

```
lib/Settings   (pure, transpiled)  registry table · values · validation · value text · dirty mask
lib/SettStore  (hardware, sim-excluded)  Preferences load / deferred commit
lib/Shell      (pure, transpiled)  page model · button resolver → Action · legend text · parked rule
lib/Ui                             draws pages, settings list, legend chip; toast queue
src/main.cpp                       performs Actions that touch hardware (recorder, sensors, NVS, reboot)
lib/Console                        get / set / settings, from the registry
```

### Settings registry (`lib/Settings`)
One `constexpr` table in flash. Each entry is a POD, with no function pointers (for the transpiler):

```cpp
enum SettingId : uint8_t { S_BRIGHT, S_AUTOON, S_HINTS, S_SLP, S_HOMEDM, S_LEDB, S_BAR0, S_SHIFT,
                           S_AREC, S_RECDOT, S_RFULL, S_SLEEPM, S_GLAT, S_GACC, S_GBRK, S_FCAL, S_ECONU, S_COUNT };
enum SetType : uint8_t { ST_INT, ST_BOOL, ST_ENUM, ST_ACTION, ST_INFO };
enum SetFlag : uint8_t { SF_PARKED = 1, SF_CONFIRM = 2, SF_CONSOLE = 4 /* not on screen */, SF_LIVE = 8 };
struct SettingDef {
    uint8_t id, section, type, flags;
    const char* key;     // NVS key and console name, ≤ 15 chars
    const char* title;   // row title
    int32_t def, lo, hi, step;
    const char* const* names;   // ST_ENUM labels, or nullptr
};
```

- **API** (every call returns a value; no out-params, so the sim transpiles it):
  - `int32_t get(id)`, `bool set(id, v)` (validates and clamps, marks dirty), `void step(id, dir)`
  - `const char* valueText(id)` (static buffer, the same pattern as `menuSub()` today)
  - `int find(const char* key)`, `uint32_t dirtyMask()`, `void clearDirty()`, `void resetAll()`
- **Rows ≠ settings.** A small `RowDef` table per section lists rows: a setting id, or an action id
  (`ACT_HOME_ALT`, `ACT_LEVEL`, …), or an info id. Actions return an `Action` enum to `main.cpp`,
  as `MenuAction` does today. That table drives the menu, the dock hint and the lockout.
- **Cross-field rules** (`shift ≥ bar0 + 1500`) live in `set()`, so the console gets them too.
- **RAM:** S_COUNT × 4 B of values + the dirty mask. The table is in flash. < 200 B RAM.

### Persistence (`lib/SettStore`) — NVS must not stall rendering
- Boot: one `Preferences.begin("gauge")`. Every registry key is read with its default
  (`getInt(key, def)`). The existing `bright` (u8) keeps its type through a per-key type column, so
  **no migration**. The old `smart` key is simply no longer read.
- Writes are **deferred and coalesced**:
  - `settings::set` only marks dirty.
  - `settstore::service(now)`, called from `loop()` *after* `ui::render`, commits the dirty keys once
    they have been unchanged for 1.5 s, or at once when SETTINGS closes. At most one commit per 1.5 s.
- **Why this is enough:** on the single-core C3, any flash write stalls the cache for every task, so
  moving it to another task doesn't hide the stall; only doing it rarely does. A typical NVS
  `put + commit` is 1–3 ms; a page GC is tens of ms. That is one dropped UI frame, far from the 5 s
  loop watchdog. The LED task (prio 3) is stalled for the same few ms; one late LED frame isn't
  visible.
- Writes are skipped when the value equals the stored one (cached last-written value), so arming
  nothing writes nothing.
- Exception: `autoon` (AUTO START GAUGE) commits immediately.
- A power cut within 1.5 s of a change loses that change. That's acceptable: the old value stays, so
  nothing is corrupted.

### Page model (`lib/Shell`)
- Pages are still the `Preset` enum (DYNAMIC, MORE, ENGINE, RECORD, RETUNE) plus `PAGE_SETTINGS` and
  `PAGE_QUICK` as overlay pages, like the menu today. A `PageDef` POD table holds
  `{name, inCycle, hasMore, legendA, legendAHold}`, so adding a page is one row plus its layout case in
  Ui.
- **`shell::resolve(InputEvent ev)` → `Action`** is a pure function of (page, settings row, armed,
  recording, top note un-acked, P9, parked). The legend is computed from the **same function**
  (`shell::legendText(btn, hold)` asks "what would resolve() do?"), so the legend can't disagree with
  the buttons.
- Because Shell is transpiled, the sim's `sim_main.js` hand port shrinks to "call `shell::resolve`,
  then perform the Action". That removes the main.cpp/sim drift risk for the button map.
- `shell::setParked(bool)` is fed by main.cpp from ECU speed or `sensors::atRest()` (new, a wrapper of
  the existing rest detector). The UI stays hardware-free.

### Toast queue (in `Ui`)
- Today there is one 28-char slot, and the newest toast overwrites. It becomes a ring of 4
  `{text[28], prio, ms}`.
- Each toast shows ≥ 900 ms (`kPresetToastMs`). A duplicate text restarts its timer instead of
  queueing. When full, the oldest lowest-priority toast is dropped.
- Toasts are priority 1 (user feedback) and still never hide a P7+ dock message (unchanged rule).
- `ui::toast(text, now)` keeps its signature; `ui::toastP(text, prio, now)` is added.

### Version and build id
- `FW_VERSION` in `config.h` stays the one source (CHANGELOG rule).
- New: `FW_BUILD`, a short git hash with `+` when the tree is dirty. It is injected as `-DFW_BUILD`
  by a small `extra_scripts` pre-build step next to `patch_tft_espi.py`; it falls back to `"local"`
  without git. `__DATE__` gives the build date.
- Shown on the splash (as today), in About, in `hello`, and written into run summaries (`"build"`).

### Console (`lib/Console`)
- `settings` returns one JSON line with every key, value and range, straight from the registry.
- `get <key>`, `set <key> <value>` (`OK set bright 3` / `ERR range 0..4`), `reset <key>`.
- The companion app can build its own settings form from `settings`, with no duplicated list.

### Budget
- **RAM:** registry values + toast ring + Shell state < 0.5 KB; no new sprites or tasks.
- **Flash:** ~6–10 KB of code and strings, against 2.5 MB `app0`.
- **CPU:** the legend adds at most one small band-0 push per frame while it animates.
- **Watchdog:** no new long calls in `loop()`. G learn and delete-oldest run on the writer task.
  Factory reset is `Preferences.clear()` (one erase, < 100 ms) plus applying defaults live, with no
  reboot.

---

## 5. Phases

### Phase 1 — v1.0.6: buttons, legend, settings skeleton, altimeter, dark mode (small, shippable)

Scope:
1. `lib/Shell`: page table, `resolve()`, legend text, parked rule. The button map of §1 (A hold home,
   B hold record anywhere, B tap ack / start / mark, A+B settings). Remove the smart-ranking toggle
   and its OFF layout path, and the B-hold screen-off.
2. Legend chip (AUTO / ALWAYS / OFF), with hold preview and the first-boot 8 s showing (`seenmap`).
3. `lib/Settings` + `lib/SettStore`, with rows for: ALTITUDE (I'M HOME, TRIM, RESET), SCREEN
   (BRIGHTNESS, HINTS), CAR (LEVEL IMU, RESET TRIP), RECORDING (STORAGE info),
   SYSTEM (ABOUT 1–2, AUTO START GAUGE, RESET SETTINGS). Sections with no rows yet are hidden (LEDS).
4. QUICK page when moving; parked lockout; arm-and-hold confirm.
5. Lap marker: `REC_F_MARK`, `markers` in the summary, exporter column.
6. ALTITUDE card reference label (`· HOME / · TRIM / · STD`).
7. Console `settings / get / set / reset`.
8. AUTO START GAUGE: dark boot path, 30 s peek, the P9 rule (§3 SYSTEM).
9. `FW_VERSION` "1.0.6", `FW_BUILD`, CHANGELOG, and the UX_SPEC sections Buttons and Menu → Settings.
   RECORDING.md documents flag bit 5.

Files:
- **New:** `Dev/lib/Shell/Shell.{h,cpp}`, `Dev/lib/Settings/Settings.{h,cpp}`,
  `Dev/lib/SettStore/SettStore.{h,cpp}`, `Dev/tools/fw_build.py`.
- **Changed:**
  - `Dev/lib/Ui/Ui.{h,cpp}`: the menu becomes the settings list, plus the legend and the ALT ref
    label.
  - `Dev/src/main.cpp`: Action dispatch and store service.
  - `Dev/lib/Inputs/Inputs.{h,cpp}`: `heldMs(btn)` returns the hold time, for the ring.
  - `Dev/lib/Recorder/Recorder.{h,cpp}`: `mark()`.
  - `Dev/lib/RevLed/RevLed.{h,cpp}`: `begin(bool dark)` skips the sweep; a dark state.
  - `Dev/lib/Console/Console.cpp`, `Dev/lib/Sensors/Sensors.{h,cpp}` (`atRest()`),
    `Dev/include/vehicle_profile.h` (`kHomeElevationM`), `Dev/include/config.h`,
    `Dev/platformio.ini` (extra script).
  - `Dev/tools/brio_export.py`, `Dev/sim/{sim_main.js,selftest.js,build_sim.py}` (add `SettStore` to
    `EXCLUDE_LIBS`; the sim stores settings in memory).
  - Docs: `docs/UX_SPEC.md`, `docs/RECORDING.md`, `docs/ARCHITECTURE.md`, `CHANGELOG.md`.

Risks:
- **Muscle memory:** A hold now goes home, and B hold now records. Mitigated by the first-boot legend
  and toast.
- **Dark mode:** a panel that doesn't come back from `SLPIN` would leave a peek dark. MISO isn't
  wired, so the panel state can't be read back (`RDDPM`). If this shows up on the car, do a full
  `tft.init()` on every wake instead (~150 ms, still fine). You can't lock yourself out: every press
  peeks, and SETTINGS is reachable during a peek.
- **Accidental recording:** B hold anywhere starts a run. Harmless (a run is just saved), and the toast
  `RECORDING` plus the dock dot confirm it. Stopping is the same hold.
- **Legend over the TEMPS VOLT header for 3 s:** the dirty-rect bookkeeping must restore the card
  exactly. The test below catches leftovers.
- **Transpiler limits:** no out-params, no `memcpy`, no function pointers in tables. The registry uses
  string/int PODs and statics only. `const char* const* names` arrays need a check that the
  transpiler handles them; fall back to a `switch` in `valueText()` if not.
- **Ui.cpp is already 1,850 lines:** the settings list and the legend go in Ui (they draw), but all
  decisions go in Shell and Settings, so Ui grows by drawing code only.

Sim tests (`python sim/build_sim.py` runs `selftest.js`; all must pass):
- **Button-map table test:** for every page × {A tap, A hold, B tap, B hold, A+B} × {recording,
  note un-acked, P9, parked}, check `shell::resolve` against the §1 table. The table lives in the
  selftest as data.
- **Legend:** absent on DYNAMIC with no input for the whole 106 s demo loop. Present ≤ 1 frame after a
  press, gone 3.25 s after the last one, always on in SETTINGS, text equals `resolve()`'s action.
- **Lockout:** at demo speed > 5 km/h, A+B opens QUICK; a parked-only row refuses; at standstill, the
  full SETTINGS opens.
- **Confirm:** a destructive row does nothing on a B tap alone; disarms after 3 s; fires on arm + hold.
- **Altimeter:** feed P = 1008.0 hPa, I'M HOME → altitude 9.0 ± 0.3 m; TRIM + → 19 ± 0.3; RESET →
  43.8 ± 0.5 m. Out-of-range P → refused, `slp` unchanged.
- **Registry:** keys unique and ≤ 15 chars; defaults within range; `set` clamps; cross-rule enforced.
- **Store:** five brightness changes within 1 s → one commit after 1.5 s (count the stub's writes).
- **Dark mode:**
  - OFF → after 30 s, no strip pushes and all-zero LED frames for the rest of the demo drive, while
    Insights and the demo keep updating.
  - Power-cycle with OFF → no splash frame, no sweep.
  - A button → the gauge is back, and the press is not also a page change. It goes dark again 30 s
    after the last press, and the setting is still OFF.
  - Switching it ON during a peek → it stays on.
  - A P9 lights a dark gauge.
- The existing §5 checks still pass (splash skip, CAN dropout, dwell, P9 forcing, NaN).

Car tests:
1. Parked, engine off: open SETTINGS. Walk every section by feel. Check the legend matches what each
   press does.
2. At home: I'M HOME → ALT shows 9 M · HOME. TRIM +/−. RESET → STD. Power-cycle: the setting persists.
3. AUTO START GAUGE OFF, cut the ignition, restart: it stays dark (no splash, no LED sweep, no
   backlight flash). Press B: the gauge peeks with live numbers, then goes dark 30 s later. Peek and
   switch it back ON: it stays on across a restart. Check that a recording started before going dark
   kept going.
4. Drive: A+B opens QUICK only; brightness works while moving; a parked-only row says PARK.
5. Record: B hold on DYNAMIC starts; B tap marks (toast MARK n); B hold stops. Export → `mark` column
   present, `markers` count right.
6. With the ECU unplugged (today's state): parked = IMU rest, QUICK vs full switches correctly at
   standstill vs moving. About says `ECU NOT CONNECTED`.
7. Watch the frame time while the legend fades over the TEMPS strip (console `live` / perf line).

### Phase 1 as built (v1.0.6)

Done as scoped above, with the final decisions applied. Deviations from the plan text:
- **DISPLAY** merges the planned SCREEN and LEDS sections: BRIGHTNESS, LED BRIGHTNESS (LOW / MID /
  HIGH = 30 / 45 / 60 % perceived; it was cheap), BUTTON HINTS. The other LEDS rows stay in phase 2.
- Top level: ALTITUDE · RECORDING · DISPLAY · CAR · SYSTEM · **REMAP** (opens the placeholder page).
- RECORDING: STORAGE (free KB, ≈ hours at 10 Hz, runs) and LAP MARK (this run's count). No
  AUTO RECORD, REC INDICATOR or WHEN FULL rows (decision 5).
- QUICK (moving): BRIGHTNESS, LED BRIGHTNESS, RESET TRIP, AUTO START GAUGE.
- Parked-only: I'M HOME, LEVEL IMU, RESET SETTINGS. Arm-and-hold: RESET TO STANDARD, RESET
  SETTINGS, AUTO START GAUGE → OFF.
- The ALTITUDE card tag reads `· HOME`, `· TRIM` or `· SET` (console); nothing when standard.
- ABOUT shows `V1.0.6 · <build date>` (`__DATE__`), then ECU, then sensors. **`FW_BUILD` (git hash)
  is deferred**: it needs a PlatformIO pre-script, and the sim has no equivalent.
- The peek halves the backlight for its last 3 s. A P9 ending starts a normal 30 s peek.
- NVS keys (namespace `gauge`): `bright ledb hints autoon slp slpsrc homedm seenmap`. The old
  `smart` key is ignored; RESET SETTINGS clears it.

### Phase 2 — v1.0.7: recording automation, LEDs, toast queue

> **Superseded in part by decision 5:** no AUTO RECORD and no recording automation. What's left:
> the remaining LEDS rows, the toast queue, the `boots` counter.

Scope:
- AUTO RECORD, REC INDICATOR, WHEN FULL (with mid-run delete-oldest on the writer task), DELETE ALL
  RUNS.
- The LEDS section (LED BRIGHTNESS, BAR STARTS AT, SHIFT FLASH AT), the toast
  queue, and the optional `boots` counter for `HOME · n DRIVES AGO`.

Files: `main.cpp` (`autoRecord()`), `Recorder.{h,cpp}` (`rfull` policy, mid-run delete),
`RevLed.{h,cpp}` (settings in place of three constants), `Ui.cpp` (dock dot and clock, toast ring),
`Settings` rows, `sim/selftest.js`, `docs/UX_SPEC.md` (LED numbers become defaults), `docs/RECORDING.md`.

Risks:
- **Auto-stop ownership bugs** (a manual stop restarted at once). The suppress latch is tested.
- **Mid-run delete** means a flash erase burst on the writer task. Measure the loop stall on the car
  (target < 30 ms).
- The LED task reading settings needs aligned 32-bit reads only.

Sim: the demo drive with `arec = MOVING` starts one run at the launch phase and doesn't auto-stop at
the e-stop; with `ENGINE ON` and a CAN dropout of 60 s, the run stops; a manual stop latches. LED
frames with `bar0 = 2500` light LED 1 at 2,500 rpm; the shift rule is refused below bar + 1500. Toast
ring: three toasts in one pass all show, in order.

Car: an auto run starts and stops (also while the gauge is dark); LED
settings are visible at night; check a full-storage case with `rfull = STOP` by filling the flash
with dummy runs on the bench.

### Phase 3 — v1.1.0: calibration tools

Scope:
- G LIMITS learn / reset, fuel fill-up calibration, RELEARN FORWARD, ECONOMY UNIT (if kept), ABOUT
  line 3 (reset reason, uptime).
- Exported-run protection (`ack N`), and console sample rate.

Files: `Recorder.cpp` (summary scan task job, `exported`, `rhz`), `Insights.{h,cpp}` (tank counter,
`fcal`), `Ui.cpp` (dial limits from settings), `Sensors.{h,cpp}` (`forgetForward()`), `Console.cpp`
(`ack`), `brio_export.py` (send `ack`), companion app (lap splits, settings form), docs.

Risks:
- G learn from noisy peaks: second-highest + preview + confirm.
- Fuel cal from an incomplete tank: the no-ECU guard.
- 20 Hz: check that `tools/companion` uses `t`, not the index.

Sim: G learn from synthetic summaries (unit test on the pure picker function); fuel cal arithmetic
and clamps; the guard refuses after simulated no-ECU motion.

Car: one tank with FILLED UP → APPLY; compare the next tank's estimate. Learn G after 3 spirited runs
and compare with the manual numbers.

---

## 6. Open questions — answered (see the final decisions at the top)

1. **Alerts while dark.** Should a P9 (COOLANT ≥ 110 °C, PULL OVER) still light the screen and LED
   bar on a dark gauge? The recommendation is yes, for as long as it is active, without changing the
   setting. The alternative is that dark means dark until a button is pressed.
2. **Auto record default and deletion.** OFF, ENGINE ON or MOVING by default? And with DELETE OLDEST,
   may the gauge delete runs you haven't exported yet (until phase 3 adds export tracking), or should
   it stop recording instead?
3. **RETUNE in the A cycle.** It's a placeholder until the L swap. Hide it from the cycle (one press
   fewer to get round) until it does something?
4. **Economy unit row:** keep km/L only (prune the row), or do you want L/100 km?
