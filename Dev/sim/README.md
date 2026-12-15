# Brio Gauge browser sim (local mockup, deliberately crude)

**Rebuild:** `python sim/build_sim.py` (from `Dev/`). It transpiles every `lib/<X>/<X>.h` and `.cpp` except CanBus, plus `include/theme.h`, `vehicle_profile.h` and the `config.h` #defines, into `sim/dist/index.html`. It then runs `node sim/selftest.js`, which covers the full 120 s demo, every preset and button gesture, every scenario jump and every fault. Fix `selftest FAILED` before publishing.
**Republish:** call `mcp__claude-artifacts__publish_files` with `slug` and `base_version` = `version` from `sim/artifact.json`, and `files=[{"as":"index.html","path":"<abs>/Dev/sim/dist/index.html"}]`. Write the returned version back to `artifact.json`. The build prints the exact call.

**Files:**
- `build_sim.py`: the transpiler and bundler.
- `shim.js`: TFT_eSPI, TFT_eSprite, NeoPixel and Arduino stand-ins. `millis()` is the sim clock `__simNow`.
- `sim_main.js`: **a hand port of `src/main.cpp`** (setup, loop, ledTick, handleInput; keep it in sync), plus sim-only parts: the manual source, fault injection and scenario jumps.
- `page.js`: DOM, buttons and keys feeding `inputs::pollRaw`, LED dots, panel.
- `template.html`.

**Layout:** headers become globals (enums, POD struct factories, constexpr). Each `.cpp` becomes a module named after its namespace (`ui`, `insights`, `revled`, `inputs`, `demo`, `Telemetry`), and all of them sit inside `__firmware()`. Calling it again is a power cycle with fresh statics. File-static variables are live through `module.__vars`.

**Transpiler handles:**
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
- Not handled: FreeFonts and `.vlw` smooth fonts, `dtostrf`, `memset`/`memcpy`, overloads, templates and pointer arithmetic.
- Text is antialiased canvas text, with widths squeezed to roughly TFT_eSPI's. Font 7 is a drawn 7-segment.
- The SPI ms figure is an estimate: strips pushed × 320×40×16 bit ÷ `SPI_FREQUENCY`.
