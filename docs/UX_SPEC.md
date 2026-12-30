# UX spec: screen, LED bar, buttons

The firmware implements this spec. All the numbers live in `Dev/include/vehicle_profile.h` (car-specific) and `Dev/include/theme.h` (look and motion).

## Hardware surface
- **TFT:** 2.8" ILI9341, **320×240 landscape**. This is the only screen; the OLED was dropped.
- **LED bar:** 8 × WS2812 **below** the screen.
- **Buttons:** two compliant printed buttons, **A** (big, upper right: moves) and **B** (small, lower left: does).

## LED bar
Brightness is always in *perceived* units (CIE L*), capped by SETTINGS → DISPLAY → LED BRIGHTNESS: LOW 30 %, MID 45 %, HIGH **60 %** (the default; raised from 20 % on 2026-12-19 once the enclosure's light panel diffused the LEDs). The startup's white is a warm (255, 178, 92); colour research in `docs/LED_COLOR.md`.

The highest-priority mode that applies wins:

| # | Mode | Trigger | Look |
|---|---|---|---|
| 1 | Startup | Power on (gauge runs off switched ignition) | In step with the "dutta" splash: the rev blip climbs 3000 rpm → full bar as the particles fly in, all 8 solid red as the word lands, back down, then calm warm white (255, 178, 92) holds with the word; on the dive the white splits from the centre with an orange edge and fades (6.1 s total, at the LED BRIGHTNESS cap) |
| 2 | Alert | A priority-9 message is active (see the priority ladder) | Whole bar breathes red at 1.5 Hz |
| 3 | Calm | rpm stayed ≤ 3000 for 5 min | Bar fades away. Wakes on throttle ≥ 70 % or rpm ≥ 4000 ("floor it once"). |
| 4 | Normal | Otherwise | See the normal-mode rules below |

**Normal mode:**
- **Fill:** dark below 3000 rpm, so commuting never lights it. LEDs 1–7 span 3000 rpm → the shift point, one step each (~457 rpm warm: LED 1 at 3000, LED 7 at ~5740); LED 8 only lights as part of the shift cue. Every LED is **fully on or off**: no brightness steps. A LED turns off only 100 rpm below its step, so it never flickers.
- **Lead:** the bar runs on predicted rpm, rpm + rpm/s × 0.25 s (reaction time + OBD lag), so it lights earlier the faster the revs climb (~600 rpm early in 1st, ~90 in 5th).
- **Stages:** LEDs 1–7 step on from 3000 rpm to the shift point, each a fixed colour: 1–3 green, 4–5 yellow, 6–7 orange. No blending: the change itself is the cue.
- **Shift:** at the shift point, **6200 rpm** warm, all 8 go **solid red at full brightness** (regardless of LED BRIGHTNESS), held at least 150 ms and cleared at once when the rpm drops 400 from its peak (you shifted). Late (red held over 400 ms, or past 6400 rpm), all 8 flash red/blue at 7.5 Hz (redline 6500). When the engine is cold the shift point drops toward 4000 rpm (40 °C counts as cold, 80 °C as warm) and the whole bar shrinks with it (`vehicle_profile.h`: `kShiftFlashRpm`, `kShiftLeadMs`, `kShiftLateMs`).
- **Cold overlay:** LED 8 is blue (20, 110, 255) while coolant is below 60 °C, and fades out by 75 °C, whenever the bar has not reached LED 8. This also shows in calm mode.

<img src="../Media/sim/leds-mid.png" width="240" alt="Rev bar mid-rpm: green and yellow"> <img src="../Media/sim/leds-shift.png" width="240" alt="Rev bar at the shift point: all red">

*Sim: the rev bar climbing (left) and at the shift point (right).*

## Screen

### Design language
Structure, spacing and motion come from the reference reel (`Media/inspiration-theme.mp4`). **Colour follows Honda interior lighting: black, dark greys, red and amber/orange only.** There is no blue and no bright fill anywhere on the screen, except ice blue `#6ECFFF` on ECT when the engine is far too cold to push (below 40 °C, fading to normal by 65 °C). SETTINGS → DISPLAY → THEME swaps the reds, oranges/amber, greys and dark tiles for MONOKAI, ONE DARK or GRUVBOX palettes (v1.0.21), MIDNIGHT (reds with dark-blue accents, black cards; picking it sets the darkest backlight) or DAY (white cards, dark-orange text, a darker ice; v1.0.22); HONDA is the default. Tokens live in `Dev/include/theme.h`; fonts live in `Dev/include/fonts/brio_fonts.h` (baked by `Dev/tools/make_vlw.py`).

<img src="../Media/sim/theme-midnight.png" width="200" alt="MIDNIGHT theme"> <img src="../Media/sim/theme-day.png" width="200" alt="DAY theme"> <img src="../Media/sim/theme-gruvbox.png" width="200" alt="GRUVBOX theme">

*Sim: MIDNIGHT, DAY and GRUVBOX.*

- **Canvas and cards:** warm black `#0D0C0C`, with warm charcoal cards `#28201A`. Cards have a hairline border, a 7 px radius and 5 px gaps; the screen margin is 1 px (v1.0.20, `kMargin`), so the cards use nearly the whole panel.
- **Hero card:** a lighter dark-grey card `#302922` with **bold red visuals** `#E8302A`. It replaces the reel's lit tile.
  - DYNAMIC: whichever card ranks top takes the hero slot and becomes the hero card.
  - RECORD: READY is a hero card. Recording turns the card **coral** `#E5805F` with diagonal hatching.
- **Ink:**
  - Amber numerals `#F28C3C` on dark cards, with warm-grey labels.
  - Orange segment bars.
  - Cold is shown in ash grey, not blue.
  - Severity colours: grey, pale amber, amber, orange, red.
- **Red visuals:**
  - The GRADE level line and its dusk gradient.
  - The POWER fill and its hot leading edge.
  - The G ring ticks, the g vector and the grip envelope.
- **Type:**
  - Orbitron Black for gear, hero numbers and titles.
  - Orbitron Bold for values.
  - Space Grotesk for labels and messages.
  - All are smooth fonts. Glyph edges blend against the real pixels underneath (TFT_eSPI `setCallback` → `readPixel`), so text sits cleanly on gradients.
- **Card anatomy:**
  - Top-left: tiny tracked-caps label with a ` · ` status.
  - Top-right: status dot.
  - Bottom-left: the main number.
  - Bottom-right: live micro-bars on hero sizes.

### Motion
Everything except the splash runs at **half the reel's timings**.

| Moment | What happens |
|---|---|
| **Enter** | Cards assemble from a cloud of blocky particles (4 px blocks on a 4 px grid, ≤ ~220 per card, the card's own colours: amber/red edge, dim body) over 190 ms, staggered 20 ms in diagonal order. The fill then lights up (90 ms) and the content fades in (80 ms). |
| **Exit** | Cards that leave **glitch out** over 75 ms: maroon fill, with the outline and label split into red and amber. |
| **Kept cards** | When a card exists both before and after a change (a ranking change, NOTES appearing or growing), it **blanks in place, dissolves into blocky particles that travel to its new rect (same 190 ms), and rematerialises**. Particle paths are a pure function of index and time, computed once per frame. |
| **Gear change** | The old digit rises out with a red/amber split, and the new digit rises in (120 ms). |
| **Splash (5.4 s)** | "dutta" in a heavy slanted white face: ~1,400 particles swirl in from far past every edge (half white; the rest red, oranges, amber, yellow, gold, mid grey, light grey) (the swirl unwinds as each lands) and turn white once landed, while the backlight fades in (150 ms dark, then 3.75 s; assembly 2.7 s). A 2 s hold with a red split shadow, a red scan line wiping 1.5x the word's height across the middle, and the odd glitch. Then a 0.7 s dive into the gap between the two t's, where the gauge shows through a window that grows to fill the screen. Timings: `kSplash*Ms` in `theme.h`, shared with the LED startup. SETTINGS → SYSTEM → BOOT SCREEN: DUTTA (this), HONDA (v1.0.24: the v1.0.10 WELCOME TO / HONDA card in white on full black, faded in 1.1 s with the backlight, held 1.8 s, faded out 0.7 s, then the cards light in place; no particles or LED sweep) or NONE (no splash, all cards fly in together as blocks over 1.2 s, backlight 1.8 s ramp). |

<img src="../Media/sim/boot-dutta-mid.png" width="200" alt="dutta splash assembling"> <img src="../Media/sim/boot-dutta.png" width="200" alt="dutta splash landed"> <img src="../Media/sim/boot-honda.png" width="200" alt="WELCOME TO HONDA splash">

*Sim: the "dutta" particles landing, the landed word, and BOOT SCREEN HONDA.*

### Rendering
- The screen is drawn through one 320×40 strip sprite.
- Only cards whose content hash changed are redrawn, and only their x-span is pushed.
- Tweens redraw every strip at about 20 fps, so a 190 ms flight takes about 4 frames.

### Pages (A tap cycles them; the info bar shows the name)
DYNAMIC is the daily view: as calm, informative and useful as possible. The other presets exist for granular detail.

| Preset | Cards |
|---|---|
| **DYNAMIC** (default) | NOTES (only when something is of note) · TEMPS · ECONOMY · GRADE · G · BHP · GEAR. There is no rpm or speed, because the LED bar and the car's own cluster already show them. |
| **ENGINE** | One 4×4 table of all values: RPM, KM/H, MAP, LOAD, TPS, TIMING, STFT, LTFT, O2 up/down, ECT, IAT, VOLTS, λ~, FUEL L/H, POWER BHP |
| **RECORD** | Recorder card: REC/READY and the run clock, then top and average speed, distance, peak bhp, peak cornering g, 0–100, peak accel and brake g. Live while recording; shows the last run when idle. Plus the OPTIONS card (START / SAVE LAST 10 / 20 MIN) and GEAR under it. Runs are exported over USB (docs/RECORDING.md). |
| **REMAP** | Not in the A cycle (v1.0.6): opened from SETTINGS → REMAP. Placeholder: a wireframe fuel map with a scanning column. "Live ECU maps over OBD — not yet, coming with the L swap." A from here goes to DYNAMIC. |

<img src="../Media/sim/page-dynamic.png" width="200" alt="DYNAMIC"> <img src="../Media/sim/page-more.png" width="200" alt="MORE"> <img src="../Media/sim/page-engine.png" width="200" alt="ENGINE"> <img src="../Media/sim/page-record.png" width="200" alt="RECORD">

*Sim: DYNAMIC (a hard corner), MORE, ENGINE, RECORD.*

**DYNAMIC layouts** (W 318 × H 214, 1 px screen margin). **NOTES and the four-gauge TEMPS strip always sit on top, full width.**
```
ranked (always; v1.0.6 removed the fixed bento)   NOTES hero (P8+, or 3+ at P5+)
[NOTES 318×44]  (if any)                          NOTES 318×92
TEMPS 318×58                                      TEMPS 318×58
HERO 200 × rest | rank 2  (by score)              ECONOMY 150 | BHP | GEAR
                | LIVE MILEAGE (pinned)
                | GEAR
(column cards all the same height; rank 2 and rank 3 above LIVE MILEAGE when TEMPS is the hero;
 none under a NOTES strip)
MORE (slide 2): first ranked-out card 200 wide | the rest + GEAR
```
- **GEAR always lands in the bottom-right corner,** on both slides.
- **With a NOTES strip,** the column holds only LIVE MILEAGE + GEAR, and the ranked cards move to MORE.
- **LIVE MILEAGE is pinned** (v1.0.20): never ranked, never on MORE. Big orange km/L with a black outline, small `KM/L` over `x.x L/H` (fuel burn) labels, and a red graph of the last ~14 s scrolling behind (one column per 250 ms).
- **GEAR** small cards use the big 38 px digit whenever the card is 40 px or taller.
- **When TEMPS is the hero** (heat building), it shows its tall four-row form on the left instead of the strip.
- **During a NOTES hero,** GRADE and G are dropped (they go to MORE); only what matters in an alert stays.

### DYNAMIC cards
- **GRADE:**
  - The whole card is a level, with dark-grey ground below the tilt line and a grey-to-dark-red dusk above it.
  - The red line is drawn at 2.5× the true angle (clamped to ±29°) so 3° reads at a glance.
  - The number is in **degrees**, e.g. `+4.9°`.
  - The header reads CLIMB, DESCENT or FLAT (±2°). Above 6° the number turns amber.
  - Medium and large sizes add the current barometric altitude (`ALT x M`).
  - Without ECU speed the header reads `GRADE · NO SPEED` and the grade is held flat.
- **BHP (power):**
  - A small card with one number: live **bhp from calculated load** (load × L12B torque curve × rpm / 7121).
  - The fill bar and session peak were dropped, because power tracks rpm almost 1:1 and the LED bar already shows that.
  - The IMU dyno is still used for the RECORD "dyno peak".
- **G:**
  - A friction **ellipse** scaled per direction to the car's own limits (`kGLimLat` / `kGLimAccel` / `kGLimBrake` in `vehicle_profile.h`: measured peaks + 10 %, brake set by the owner). The red limit ellipse sits just past all four card edges at every size, so the dial shows how much of the available grip is in use; the numbers stay real g.
  - Bold ticks on an inner ellipse glow red toward the push; a red crosshair marks the current g, with a vector from the centre above `kGNoiseG` (0.05 g).
  - The dim red outline is your **grip envelope**: the peak per direction, fading over about 40 s.
  - The reading is orange (red past the limit). The header reads just `G-FORCE` (`G` on the narrowest card; no direction word since v1.0.20); the hero adds the peak. The smallest slot shows one small label in a corner.
  - Without ECU speed, all axes still show, but acceleration/braking G is not corrected for the slope; the header says `G-FORCE · NC GRADE` (`NC` on smaller cards).
  - No software smoothing: the MPU's 5 Hz hardware low-pass (~0.1 s, ~33 ms delay) is the only filter, read at 100 Hz.
- **TEMPS:**
  - The strip has four columns in this order: ECT, IAT, VOLT, CABIN.
  - Each column shows its value; every column has a segment bar under it; with a BME280 the cabin humidity also shows as an orange `RH 45%` beside the CABIN label (this car's BMP280 has none).
- **NOTES:**
  - Lists the active, unacknowledged notes at priority 4 or higher, highest first, each with its colour tick. An acknowledged P9 stays listed, dimmed.
  - Appears only when there is something to note, as a full-width strip on top (two rows visible; it scrolls if there are more).
  - **Becomes the hero instantly for a P8 or P9 note, or with 3+ notes at P5 or higher**. The rules are in the priority ladder below.
  - When the list overflows, it **scrolls gently**: hold 2.5 s, ease down at 14 px/s, hold, then ease back up. A pip shows the position.
  - While NOTES is shown, the info dock just says `B · ACKNOWLEDGE TOP NOTE`, so nothing is duplicated. P3 and below (WARMING UP) stay in the dock.

### DYNAMIC: smart ranking (always on)
Every DYNAMIC card has a live importance score (0–1), smoothed over ~1 s. The top card is the **hero**, the next one (two when TEMPS is the hero, none under a NOTES strip) goes in the right-hand column above LIVE MILEAGE and GEAR, all at equal heights, and everything else moves to slide 2 (**MORE**, one A press from DYNAMIC). NOTES pre-empts the ranking for P8+ alerts, as above.

| Card | Score | Is the hero when |
|---|---|---|
| G | 0.25 + 0.75 × max(twisty, push) | cornering, launching, braking hard |
| GRADE | 0.20 + 0.80 × hill | on a slope of 4–8 % or more |
| ECONOMY (LIVE MILEAGE) | not ranked (v1.0.20) | never; always on slide 1, pinned right above GEAR |
| BHP | 0.15 + 0.45 × push | rarely; it joins the column while pushing |
| TEMPS | 0.30 + 0.70 × thermal; hero only once thermal > 0.6 | heat building (**wins ties**) |

- **Push** (Insights) = the strongest of: throttle 55–85 % (discounted on slopes, where throttle is just the hill), rpm 4200–5400, accel/brake g 0.18–0.35 (grade removed), cornering g 0.25–0.45. It rises in ~0.4 s and decays over ~5 s, so it holds through shifts and braking zones.
- **Twisty** = sustained |lat g| plus frequent left/right flips, above 15 km/h. **Hill** = |grade| above 4–8 %. **Thermal** = ECT near the warning level, hot intake air, or a thermostat suspicion.
- **No thrash:** a card already on screen gets a bonus (+0.12 as hero, +0.08 in the column), and two column cards only trade places when the lower one leads by 0.15. Every change still goes through the arbiter (600 ms settle, 2.5 s dwell).
- **No ECU (or no IMU):** cards with no data score 0. Without the ECU, G is the hero and GRADE fills the column (grade itself is held flat, since there's no speed to separate hills from acceleration); BHP drops to MORE; LIVE MILEAGE and GEAR stay pinned (dimmed, since there is no ECU data).

### Gear
- Gear is the best fit of rpm ÷ speed against `kGearRpmPerKmh`, within ±8 %.
- It is **shown only after the candidate has held for 500 ms**. A stale gear is hidden within 150 ms, so it never lies during a shift or with the clutch in.
- The card always sits bottom-right. The big RECORD size adds five dots for fit quality.

### Info dock: one line, highest priority first
Colours follow the priority (red P9, orange P7–8, amber P5–6, pale amber P3–4, warm grey below). "+N" means more messages are active, and ALL NOMINAL means none are. On the right: the page pager pills (DYNAMIC, MORE, ENGINE, RECORD). In SETTINGS the dock shows the selected row's hint instead.

### Priority ladder (9 = stop now … 0 = never interrupts)
Every message has a **priority**, and the priority sets everything about it: where it shows, whether it can take over the screen, and its colour. A rule has to hold for its set time before it fires, and a message clears 2 s after its condition goes false. Rules that read ECU data only run while that data is live.

| P | Meaning | Message — condition (hold) | What it gets |
|---|---|---|---|
| **9** | Stop now; damage in minutes | **COOLANT nnnC PULL OVER**: ECT ≥ 110 °C (1 s) | Red. Forces DYNAMIC from any preset, NOTES becomes the hero, the LED bar breathes red, and a dark screen wakes. B acknowledges it, but it stays listed (dimmed) until it clears. |
| **8** | Act soon (this trip) | **COOLANT RISING FAST**: running, ECT 90–110 °C and climbing ≥ 5 °C in 10 s (2 s), e.g. a dead fan or coolant loss<br>**CHECK ENGINE n DTC**: MIL on (0.5 s)<br>**NOT CHARGING**: running > 10 s, battery < 12.2 V (5 s) | Orange-red. NOTES becomes the hero **instantly**. A dark gauge (AUTO START GAUGE off) does **not** light for P8: only P9 does. |
| **7** | Warning | **COOLANT HIGH**: 105–110 °C (3 s)<br>**TIMING RETARD**: warm, 1.5–3k rpm, load > 60 %, advance < 5° (1 s)<br>**OVERVOLTAGE**: > 15 V (3 s) | Orange. The NOTES card appears **instantly**. |
| **6** | Fault logged | **VOLTAGE LOW**: running > 10 s, 12.2–13.0 V (5 s)<br>**n DTC STORED**: codes stored, MIL off (0.5 s)<br>**O2 LOOP FAULT**: fuel system reports a loop fault (5 s)<br>**FUEL TRIM** beyond ±20 % (20 s) | Amber-orange. NOTES appears instantly. |
| **5** | Advisory (check soon) | **FUEL TRIM** beyond ±12 % (20 s)<br>**IDLE MAP HIGH**: warm idle MAP > 35 kPa (10 s)<br>**THERMOSTAT?**: > 10 min run, > 70 km/h, ECT < 75 °C (60 s)<br>**INTAKE HOT**: IAT > 60 °C (5 s) | Amber. NOTES appears through the settle rule (below). Three or more notes at P5+ make NOTES the hero. |
| **4** | Tip | **HIGH CRUISE LOAD**: flat, steady 80 km/h, load > 50 % (20 s)<br>**HIGH FUEL BURN**: warm idle > 1.2 L/h, or flat cruise < 11 km/L (30 s)<br>**FOG RISK**: cabin RH > 85 % (10 s) | Pale amber. Listed on NOTES; never makes it the hero. |
| **3** | Status | **WARMING UP nnC**: running, not yet warm<br>**IGNITION OFF**: ECU data was live and stopped (1.5 s) | Info dock only. |
| **2** | Waiting | **WAITING FOR ECU**: no data yet, 3 s after boot | Info dock only. |
| **1** | Ambient (reserved) | Trip done, recording saved | Dock, only when nothing else is active. |
| **0** | Redundant | Anything the cards already show (gear, temps in range, ALL NOMINAL) | Never a message. |

- **NOTES card:** P4 and above, highest first, stable order within a priority.
- **Info dock:** shows the top message. When NOTES is on screen and the top message is P4 or above, the dock says `B · ACKNOWLEDGE TOP NOTE` instead of repeating it.
- **Acknowledging (B short):** hides the top message until it clears and fires again. If a message **escalates** (e.g. FUEL TRIM moves from P5 to P6), its acknowledgement is cancelled.
- **LED alert:** any active P9, acknowledged or not.
- **Queued:** Mode 07 (pending codes); misfire counters (P8) on the L-series. Mode 03 code text (P0420 …) on NOTES is done.

## Buttons
**A moves, B does.** A is the big button, diagonally up-right of B (the small one). Every
press goes through one resolver (`lib/Shell` → `shell::resolve`), and the legend chip reads
the same resolver, so the chip can't disagree with what a press does. The table is checked
row by row by the sim self-test (§6).

| | Tap | Hold (600 ms, fires while held) |
|---|---|---|
| **A** (big) | Next page: DYNAMIC → MORE → ENGINE → RECORD → DYNAMIC. On RECORD it first moves down the options START / SAVE LAST 10 MIN / SAVE LAST 20 MIN, then on. Refused (toast) while a P9 is unacknowledged. | **Home** (DYNAMIC), from any page |
| **B** (small) | Acknowledge the top note. On RECORD: do the highlighted option (START / STOP a run, or save the last 10 / 20 min of the loop). Elsewhere while recording with nothing to acknowledge: **MARK** (lap marker). | **SETTINGS**. Refused while a P9 is unacknowledged. |
| **A+B** held 0.8 s | **Record** start/stop, from any page | |

- **During the splash:** any button skips it and does nothing else.
- **Gauge dark** (AUTO START GAUGE off): any press only wakes it (see *Gauge power*).
- **Interrupt-driven:** an edge on either pin wakes a high-priority task within ~2 ms (that 2 ms is a glitch filter against ignition spikes). The event cuts the frame being drawn short, so the screen responds in a few ms however heavy the frame is (`lib/Buttons`).
- **Debounce:** leading-edge with a 25 ms lockout, so no added latency.
- **Long press:** 600 ms, fires while held.
- **Chord:** 0.8 s with both held, and it suppresses the single presses.
- **LEDs:** their own task at a steady 60 Hz (5 Hz idle while the gauge is dark), independent of screen load.
- **Held at power-on:** a held (or shorted) button is ignored until released.
- Removed in v1.0.6: the smart-ranking toggle (ranking is always on), B-hold screen off, auto-sleep.

### Legend chip (top right, 48 × 24)
Two rings drawn the way the buttons sit: a big ring upper right for A, a small ring lower
left for B, each with a one-word label (NEXT, HOME, ACK, MARK, REC/STOP, SET, DOWN, SAVE; in SETTINGS
NEXT, BACK/EXIT, OPEN, SET, +, −, +10, −10, HOLD, UNDO, MORE, PARK).
- **Amber** = a tap does this. **Grey** = only a hold does something (e.g. B on DYNAMIC: SET).
- **Holding** a button shows the hold's word, and the ring fills towards the 600 ms point.
- **When:** fades in (80 ms) on any press or page change, stays 3 s, fades out (250 ms). Never
  shown uninvited on DYNAMIC. Always shown in SETTINGS. SETTINGS → DISPLAY → BUTTON HINTS:
  AUTO (default) · ALWAYS (permanent on the pages other than DYNAMIC) · OFF (SETTINGS only).
- First boot after a button-map change: the chip stays 8 s with the toast `NEW BUTTONS · SEE TOP RIGHT`.

### SETTINGS (B hold)
The reel's list style: numbered rows, the selected one coral, the legend chip in the header.
**A** next row · **A hold** back (EXIT at the top) · **A+B** close · **B** per row (the chip says
what). Everything is available at any time (no parked-only rows, no QUICK list since v1.0.10). While the car is moving it closes after
8 s without a press (v1.0.24; not in a run chart, ELECTRICAL LOAD or an armed row; parked it stays), and a new P9 closes it at once (toast `ALERT`). The list scrolls past six rows.
It opens as a **shutter** (v1.0.23): the list, fully drawn, slides down from the top over the gauge in 280 ms
(ease-out) with a red lip on its bottom edge, and on closing lifts back up (accelerating) to uncover the
cards already in place. Only the changing rows are drawn each frame.

<img src="../Media/sim/settings-shutter.png" width="200" alt="SETTINGS shutter mid-slide"> <img src="../Media/sim/settings.png" width="200" alt="SETTINGS top list"> <img src="../Media/sim/run-chart.png" width="200" alt="A run chart from VIEW RECORDINGS"> <img src="../Media/sim/storage.png" width="200" alt="STORAGE page">

*Sim: the shutter mid-slide, the top list, a run chart (VIEW RECORDINGS) and STORAGE.*

Top level (v1.0.22): DISPLAY · CAR · RECORDING · ALTITUDE · SYSTEM · REMAP · EXIT SETTINGS. VIEW RECORDINGS is the first row of RECORDING.

| Section | Row | B tap | B hold |
|---|---|---|---|
| **RECORDING** | VIEW RECORDINGS | opens the list of runs (newest first), each titled with its length and size (`RUN 0012 · 3.2 MIN · 45K`). In the list: A next, B opens a run, **B hold picks a run**; after the runs come DELETE PICKED (n) (when any are picked) and DELETE ALL RUNS (n). In a run: A / B page through six pages: SUMMARY, DRIVE (speed, rpm, throttle, power), FORCES (lateral g, long g, yaw, grade), ENGINE (coolant, intake, MAP, load), ECONOMY (mileage, fuel L/h, gear, timing), G-G. Each chart page draws its four lines in orange, sky blue, green and magenta, each on its own scale (left axis = line 1, right axis = line 2), time along the bottom, and a 2x4 legend: colour square + name, then range + unit; **B hold arms DELETE THIS RUN**, a second B hold deletes it. A hold goes back | |
| **ALTITUDE** (header: `NOW x M · REF y HPA · HOME/TRIM/STD`) | I'M HOME | sets the sea-level reference so here reads `kHomeElevationM` (the home elevation) | |
| | TRIM | +10 m | −10 m |
| | RESET TO STANDARD | arm | confirm (1013.25 hPa) |
| | AUTO RECORD | ON / OFF (default ON): keep the last 20 min on flash at all times (row shows how much is kept); OFF deletes the loop | same |
| | STORAGE | row shows free KB · ≈ hours · runs; B opens the STORAGE page (below) | |
| | LAP MARK | this run's marks (B tap while recording marks) | |
| **DISPLAY** | BRIGHTNESS | brighter (5 steps) | dimmer |
| | LED BRIGHTNESS | LOW / MID / HIGH (30 / 45 / 60 % perceived) | back |
| | BUTTON HINTS | AUTO / ALWAYS / OFF | back |
| | THEME | HONDA / MONOKAI / ONE DARK / GRUVBOX / MIDNIGHT (reds + dark blue on black) / DAY (black canvas, white cards, dark-orange text) | back |
| **CAR** | RE-LEARN LEVEL | re-levels at the next 2 s of stillness | |
| | G CUTOFF | +0.01 g (0.00–0.20, default 0.04; the G card reads 0.00 below it) | −0.01 g |
| | ELECTRICAL LOAD | opens the idle load test: B averages 6 s with all loads off, then (after you switch one load on) B averages 6 s again; the page shows ECU volts, idle rpm, load %, MAP and fuel L/h for both and the change, plus the change in watts (estimated from the fuel change, ~1245 W per L/h). An average that sees the car move or the engine stop is dropped. STEP n / 3 in the header. B does the step the tile names; on the result B measures another load; B hold starts over; A hold goes back, or cancels a running average; A tap does nothing | start over |
| | RESET TRIP | resets the trip economy | |
| | CLEAR FAULT CODES | arm | confirm: OBD Mode 04, toast CLEARED / ECU REFUSED / NO REPLY / NO ECU |
| **SYSTEM** | ABOUT | version + build date → ECU → sensors | |
| | SOURCE QR | shows a QR code to the GitHub repo (any button goes back) | |
| | STORAGE | the STORAGE page, same as under RECORDING | |
| | BOOT SCREEN | DUTTA SHORT / DUTTA SYNC (in step with the head unit: still word from ~6 s, fade 19.4 s, particles, word + scan until the head unit dives at 32.7 s; any button fades to the cards) / HONDA SYNC (DUTTA SYNC with the HONDA card as the still, as on the head unit: dark to ~6 s, card fades at 19.4 s, then the DUTTA splash, dive at 32.7 s; any button fades to the cards) / HONDA SHORT (WELCOME TO / HONDA, white on black, fade only) / NONE (all cards fly in together, backlight ramps 1.8 s, no LED sweep) | back |
| | TEST BOOT SCREEN | closes SETTINGS, plays the boot screen (with its LED sweep and backlight ramp), and brings SETTINGS back on this row 1 s after the gauge shows | |
| | AUTO START GAUGE | ON→OFF: arm · OFF→ON: at once | confirm OFF |
| | RESET SETTINGS | arm | confirm (keeps IMU cal, learned gears, OBD bitrate, runs) |
| **REMAP** | | opens the REMAP page | |
| **EXIT SETTINGS** | | closes SETTINGS | |

- **Altitude reference:** I'M HOME and TRIM compute it from the barometer's ~2 s mean,
  `P0 = P / (1 − h/44330)^(1/0.1903)`, and refuse (`BARO OUT OF RANGE`) outside 870–1085 hPa or
  without a barometer. It drives the ALTITUDE card and the altitude inside GRADE. When it isn't
  standard, the ALTITUDE card's unit line says `· HOME`, `· TRIM` or `· SET` (console).
  No coordinates are stored anywhere, only the elevation.
- **Arm-and-hold confirm** (RESET TO STANDARD, RESET SETTINGS, CLEAR FAULT CODES, AUTO START GAUGE → OFF): B tap
  arms the row (red, `HOLD B` and a 3 s bar); B hold confirms; any other press, or 3 s, disarms.
- **Deleting runs** uses the same pattern: DELETE PICKED / DELETE ALL RUNS arm on B and confirm on
  B hold (`HOLD B AGAIN: DELETE n`); inside a run B hold arms (`HOLD B AGAIN: DELETE RUN 0012`, a red
  bar over the chart) and a second B hold deletes. A tap undoes; 3 s disarms. The run being recorded
  is never deleted (toast `RUN BUSY · NOT DELETED` / `STOP RECORDING FIRST`).
- **STORAGE page:** the whole 4 MB flash as one stacked bar, smallest part on the left, largest on the
  right. The legend lists every part largest first: firmware, spare for updates, settings, recordings,
  free for runs (with the minutes of recording left) and boot + tables; the smallest parts merge into
  OTHER when they don't fit. Any button goes back.
- **Parked / QUICK (removed in v1.0.10):** the parked detector (ECU speed ≤ 5 km/h for 2 s, or the IMU
  at rest) is still computed, but no row is locked while moving and there is no QUICK list.
- **Storage:** NVS namespace `gauge`, one key per setting, written ~1.5 s after the last change
  and at most once per 1.5 s (AUTO START GAUGE at once), after the frame (`lib/SettStore`).
  Console: `settings`, `get K`, `set K V`, `reset K` (docs/RECORDING.md).

### Gauge power: AUTO START GAUGE
- **ON** (default): normal.
- **OFF**: the gauge is **dark**: backlight 0, panel in sleep (DISPOFF + SLPIN), no rendering,
  every LED off. OBD, sensors, Insights, the recorder and the console keep running. It is read
  before anything lights, so a dark power-on has no splash and no LED sweep.
- **Peek:** any press (tap, hold or A+B) lights it for 30 s and does nothing else. Every further press restarts the 30 s; the timer
  pauses while SETTINGS is open; the backlight halves for the last 3 s. Then dark again; the
  setting stays OFF. Turning it ON during a peek keeps the gauge lit.
- **P9** lights a dark gauge, screen and LED alert, for as long as it is active (the setting is
  not changed), then a 30 s peek.

## State machine and reliability
The aim: **user actions are instant, urgent information is instant, and everything else settles** so the screen never flickers, thrashes or lies.

### States
```
POWER ON ─► SPLASH (6.1 s; any button skips it) ─► GAUGE
GAUGE = page (DYNAMIC | MORE | ENGINE | RECORD | REMAP) × layout (hero:X, ± NOTES) × SETTINGS (closed | open)
POWER = LIT (AUTO START on) | DARK ◄─► PEEK 30 s (any press) | P9 LIT (while the P9 lasts)
DATA  = WAITING (never had ECU) ─► LIVE ◄─► LOST (had it, stopped)
RUN   = STOPPED ◄─► RUNNING   (a restart within 5 s continues the same run)
```

### Who may change the layout, and how fast
| Cause | Latency | Why |
|---|---|---|
| Button (page, home, ack, mark, record, SETTINGS) | **Same loop pass**: input → insights → redraw, without waiting for the next frame | The driver asked for it. |
| P9 note | Instant. Forces DYNAMIC, closes SETTINGS, lights a dark gauge | Must be seen. |
| P8 note, or 3+ notes at P5+ | Instant NOTES hero | Act soon. |
| P6–P7 note | NOTES card appears instantly | |
| Everything else (ranking changes, P4–P5 card, a card leaving) | The wish must hold **600 ms**, and the last layout must have stood **2.5 s** | No thrash. In a 4-min mixed sim drive this gave 10 changes, at least 12 s apart. |

A button during the splash only skips it: it never also changes the preset.

### Data you can't trust is never shown
- **ECU data stale** (`canOk` false):
  - Gear blanks at once; the trip fuel stops integrating; power reads 0; λ reads unknown.
  - The ECONOMY, POWER, TEMPS, GEAR and ENGINE cards dim to 30 %, instead of freezing on old numbers.
  - **IGNITION OFF** (P3 status) after 1.5 s.
  - IMU cards (G, GRADE) keep working.
- **Short dropouts don't look like a stall:**
  - "Running" holds for 3 s without data.
  - A restart within 5 s continues the run, so the 30 s cold LED sequence doesn't replay after a CAN blip or a quick stall-restart.
- **NaN/inf samples** (a bad sensor read) are ignored by the UI smoothing, so a single bad value can't make a card disappear.
- **Watchdog:** the loop watchdog is on. A hung loop resets the gauge in about 5 s, instead of freezing on a stale frame with the LEDs stuck.

### Transitions can't glitch
- Each layout change snapshots the old cards by value.
- A card that was queued but never drawn flies in fresh, instead of "retaining" an outline that was never visible.
- Every rebuild resets the pending layout wish, so two rebuilds can't fire back-to-back.

### Self-test (runs on every sim build: `Dev/sim/selftest.js` §5)
These fail the build if broken:
- the splash skip;
- a 2 s CAN dropout (gear 0, ECU LOST raised, run not restarted, no cold-LED replay);
- no layout change inside the dwell time over a 4-min drive;
- P9 forcing DYNAMIC;
- a NaN/inf IMU sample (zero bad UI values);
- §6 (v1.0.6): the button map table against `shell::resolve` and the legend words; the legend never
  uninvited on DYNAMIC; the settings registry and the 1-commit-per-burst store; QUICK and the
  parked lockout; arm/disarm/confirm; the altimeter round trip (1008 hPa: I'M HOME, TRIM ±10 m,
  RESET 43.8 m, a 600 hPa reading refused); AUTO START GAUGE off (stored at once, dark with zero
  strip pushes and LEDs off while Insights keep running, dark power-on with no splash or sweep,
  a wake press that does nothing else, the 30 s restart, P9 lighting it, ON restoring it); REMAP.

## What's inferred (Insights)
- **Gear**, as above.
- **Warmth** (0–1) and the cold-adjusted shift point.
- **Fuel:**
  - Fuel flow is a speed-density estimate: MAP, rpm, IAT, VE 0.85, E20 stoichiometric 13.6, adjusted by the trims and enrichment.
  - Fuel cut is detected from a closed throttle at rpm above 1400.
  - From that: instant and trip km/L, and L/h.
  - `kFuelCal` is set against tank-to-tank fill-ups.
- **λ state** (honest about the narrowband sensor): closed loop, warm-up rich, power rich, fuel cut, loop fault. A true AFR number needs a wideband sensor (the ADS1115 path).
- **Power:**
  - Accelerometer dyno: m·a_imu·v + aero drag + rolling resistance, divided by drivetrain efficiency.
  - Only in gear, at more than 40 % throttle.
  - Tracks peak hp and the 0–100 time.
- **Grade and altitude:** grade from the IMU and speed; altitude from the BMP280/BME280 barometer.
- **Diagnostic-brief rules, running live:** valve lash or cat (idle MAP), knock (timing retard), thermostat, fuel trims, drag, and fuel burn.

## Known gaps / next
- **OBD poller:** done (`lib/Obd`, its own task). It finds the bitrate by listening first and remembers it. It falls back to physical addressing (0x7E0) if the ECU ignores functional requests, reads the supported-PID maps, and polls the fast set at ~8–10 Hz. Mode 03 stored codes are read over ISO-TP and shown in NOTES (e.g. `CHECK ENGINE P0420`). Still to do: Mode 07 (pending codes).
- **Sensors:** done (`lib/Sensors`): the IMU's "up" is levelled from gravity (automatically on first boot, or from SETTINGS → CAR), and "forward" is learned from straight-line acceleration and braking. Both are stored in NVS. A missing IMU dims G and GRADE.
- **Recorder:** done (`lib/Recorder`, `lib/Console`, `tools/brio_export.py`; docs/RECORDING.md).
- **SETTINGS:** done (above, v1.0.6 = OS plan phase 1; docs/OS_PLAN.md). Next (phase 2–3): a fill-up calibration for `kFuelCal`, more ALTITUDE / RECORDING detail. Economy stays km/L only.
- **Hardware check:** the glyph-blend callback (`readPixel`) and the per-column level/power fills are untested on the real panel. Watch the frame time on the GRADE hero (about 200 columns × ~14 runs).
