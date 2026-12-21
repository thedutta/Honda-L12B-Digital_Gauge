# Brio Gauge browser sim

The real firmware, transpiled to JavaScript, running on a photo of the actual gauge.

**Rebuild:** `python sim/build_sim.py` (from `Dev/`). It transpiles every `lib/<X>/<X>.h` and `.cpp` except `EXCLUDE_LIBS` (Buttons, Recorder, Console, Obd, Sensors, CanBus, SettStore: the hardware-only modules), plus `include/theme.h`, `vehicle_profile.h`, the `config.h` #defines and the baked fonts, into `sim/dist/firmware.js` and the self-contained `sim/dist/index.html`. So the sim runs Telemetry, Insights, RevLed, Inputs, Ui, Demo, Settings and Shell: the button map and the SETTINGS page are the firmware's own. It then runs `node sim/selftest.js`. Fix `selftest FAILED` before publishing.

**Self-test** (`selftest.js`, node, a stub canvas, exit 1 on any failure) covers:
- one full demo loop (106 s, after the 24 s first-boot warm-up idle), every page (A tap), home (A hold), record (B hold), ack and MARK (B tap), SETTINGS (A+B);
- every scenario jump and every fault;
- §5 reliability: splash skip, CAN dropout, layout dwell, P9 (including A refused while it's unacknowledged), NaN, SETTINGS open/step/close/idle-close, smart ranking;
- §6, the v1.0.6 OS: the button-map table row by row, the legend, the settings registry and store (deferred commits), the parked lockout and QUICK list, arm/confirm, the altimeter round trip, AUTO START GAUGE (dark, peek, P9) and REMAP.

**Republish:** call `mcp__claude-artifacts__publish_files` with `slug` and `base_version` = `version` from `sim/artifact.json`, and `files=[{"as":"index.html","path":"<abs>/Dev/sim/dist/index.html"}]`. Write the returned version back to `artifact.json`. The build prints the exact call.

## Photo rig

The page background is a photo of the built gauge. The TFT canvas, the LEDs and the two buttons are overlaid where the real ones sit.
- `assets/make_photo.py` builds `assets/gauge_photo.jpg` from `Media/CGG.jpeg` (needs Pillow and numpy). It crops around the gauge, blacks out the lit screen and darkens the 8 LED slits. The original in `Media/` is never modified.
- `page.js` holds the geometry, measured on the original photo and shifted by the crop origin: the screen quad, which the 320×240 canvas is mapped onto with a CSS `matrix3d` homography, the LED slit centres, and the button positions, sizes and rotations.
- `build_sim.py` inlines the photo as a data URI. If it's missing, the build warns and the page has no background.
- The whole stage (photo and overlays) scales as one unit.

**Controls:**
- **A** (the big button, upper right): click it, or press the **A** key or **←**.
- **B** (the small button, lower left): click it, or press the **D** key or **→**.
- A focused button also takes Space or Enter.
- Holding a key or the mouse holds the button, so long presses and A+B work.
- The side panel has power cycle, speed, pause, the demo drive or manual sliders, scenario jumps and fault injection. It also shows the context scores, Insights, notes, telemetry and build warnings.

## Files
- `build_sim.py`: the transpiler and bundler.
- `shim.js`: TFT_eSPI, TFT_eSprite, NeoPixel and Arduino stand-ins. `millis()` is the sim clock `__simNow`.
- `sim_main.js`: **a hand port of `src/main.cpp`** for the demo build (setup, loop, ledTick, handleInput performing the `ShellFx` effects; keep it in sync), plus sim-only parts: an in-memory stand-in for `lib/SettStore` (same commit rule, survives a power cycle), the manual source (sliders), fault injection and scenario jumps. Scenarios start at the times in `Demo.cpp`'s phase table: idle (0 s), launch (8 s), chicanes (30 s), cruise (52 s), climb (58 s), descent (74 s), estop (93 s).
- `selftest.js`: runs `dist/firmware.js` + `sim_main.js` in node against a stub canvas.
- `page.js`: DOM, the photo-rig geometry, buttons and keys feeding `inputs::pollRaw`, LED dots, panel. Hardware buttons go through `lib/Buttons` (interrupt task), which the sim skips.
- `template.html`: the page.
- `assets/`: `make_photo.py` and the generated `gauge_photo.jpg`.
- `artifact.json`: the published sim's slug and live version (read by the republish step).

## How the transpiler works

**Layout:** headers become globals (enums, POD struct factories, constexpr). Each `.cpp` becomes a module named after its namespace (`ui`, `insights`, `revled`, `inputs`, `demo`, `settings`, `shell`, `Telemetry`), and all of them sit inside `__firmware()`. Calling it again is a power cycle with fresh statics. File-static variables are live through `module.__vars`.

**It handles:**
- Namespaces, plain enums, `enum X : uint8_t` and `enum class`.
- POD structs, including nested struct arrays and `char` fields. `T{}` becomes the factory, and struct copies (`D = d`, `T x = expr`) become `__clone`.
- N-D arrays, `T out[][3]` parameters and `static` locals (hoisted).
- `snprintf`/`sprintf`, truncated to the real buffer size (including member targets).
- C integer division when both sides are int-typed, casts, `static_cast`, suffixes, lambdas and `#define`s.
- Hard-coded char idioms: `ch[0] = x;` becomes a 1-char string, and `.text[i]` becomes `charCodeAt`.
- Unknown namespaces become stubs that return 0. `#if` blocks keep both branches, which is harmless for ledc.

**Gaps:**
- uint32 wrap-around is ignored.
- Classes are skipped (Telemetry's `data_` member is hard-coded).
- Not handled: FreeFonts, `dtostrf`, `memset`/`memcpy`, overloads, templates and pointer arithmetic.
- `char*` out-parameters become no-ops: return a buffer instead (v1.0.6 fixed the altitude text this way).
- Brace-initialised struct arrays aren't supported, so the settings registry uses switch statements.
- Smooth (`.vlw`) fonts are rendered from the same baked bytes the firmware loads (`include/fonts/brio_fonts.h`), with TFT_eSPI's metrics. Built-in GLCD fonts fall back to antialiased canvas text, with widths squeezed to roughly TFT_eSPI's. Font 7 is a drawn 7-segment.
- The SPI ms figure is an estimate: strips pushed × 320×40×16 bit ÷ `SPI_FREQUENCY`.
