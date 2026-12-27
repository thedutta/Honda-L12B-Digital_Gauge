# LED colour: warm / neutral white on the WS2812B bar

Covers the 8x WS2812B-5050 stick (driven by `lib/RevLed/Ws2812.cpp` since v1.0.19, Adafruit_NeoPixel before, on ESP32-C3, VDD 5 V or about 4.4 V): white-balance
scale factors, a perceptual brightness ramp, the lowest dim level that still holds its colour, and the
startup fade.

**TL;DR**

| Target | R | G | B | Use |
|---|---|---|---|---|
| **5000 K (recommended)** | **255** | **220** | **143** | "Neutral, not bluish" (the original startup white) |
| 4000 K | 255 | 199 | 94 | Warmer alternative, still reads as white |
| 3500 K | 255 | 184 | 69 | |
| 2700 K | 255 | 152 | 32 | Incandescent look, reads as amber when dim |

Brightness: `out_c = round(Y(p) * S_c)`, where `Y(p)` is CIE L\* inverted (formula in section 3).
Keep `strip.setBrightness(255)` and do all dimming through this mapping.
Lowest dim level that holds colour (perceived `p = 72`, about `(14,12,8)`): Δu'v' ≤ 0.006.

**What the firmware uses** (`Dev/lib/RevLed/RevLed.cpp`, v1.0.20): L\* perceptual mapping, all
dimming done in software (the WS2812 driver sends raw bytes). Every level is capped by SETTINGS →
DISPLAY → LED BRIGHTNESS: LOW **0.30**, MID **0.45**, HIGH **0.60** = `LED_MAX_PERCEIVED`
(`Dev/include/config.h`, the default; raised from 0.20 once the enclosure's light panel was fitted).
At 0.60, `p ≈ 154`, so full 5000 K white would be about `(72, 62, 40)`. The one exception is the
shift cue: while driving, all 8 LEDs solid red (and the late red/blue flash) are drawn at full
brightness (cap 1.0) whatever LED BRIGHTNESS says. The 5000 K `(255, 220, 143)` is still defined as
`kWarm` but is no longer drawn; the startup uses a warmer white instead.

Rev bar colours: LEDs 1-3 green `(0, 255, 40)` at 75 % of the cap, 4-5 yellow `(255, 150, 0)`,
6 orange `(255, 60, 0)`, 7 red-orange `(255, 25, 0)`, each fully on or off; shift red `(255, 0, 0)`;
late flash alternates red and pure blue `(0, 0, 255)` at 7.5 Hz (4 frames each at 60 Hz). Cold:
LED 8 blue `(20, 110, 255)` at up to 60 % while it is not part of the bar. Critical alert: all 8 red,
pulsing 25-100 % at 1.5 Hz. Only the calm-mode fade is smoothed (~400 ms); everything else switches
at once.

Startup (in step with the 6.1 s boot splash, starting at its first drawn frame): 225 ms dark, then a
rev blip climbs 3000 rpm → past the shift point with the particles (the bar's own stage colours),
all 8 solid red for 375 ms as the word lands (at the LED BRIGHTNESS cap, not full), back down over
675 ms, then the warmer white `(255, 178, 92)` at 80 % of the cap eases in (600 ms) and holds with
the word; for the final 700 ms dive the white splits from the centre outward with orange
`(255, 100, 10)` edges and fades out. The LED task runs at 60 Hz, no dithering. On LOW the cap is
`p ≈ 77`, just above the `p = 72` colour floor below, so part-lit levels on LOW (the cold blue,
the calm fade) can drift in colour.
Behaviour of the bar itself: [UX_SPEC.md](UX_SPEC.md) → LED bar.

---

## 1. What the data says

### Worldsemi datasheet optical characteristics

| Channel | Dominant λ | Iv, older sheets (20 mA; Parallax copy says 16 mA) | Iv, V5-era sheet (12 mA) typ (min–max) |
|---|---|---|---|
| Red | 620–630 nm | 550–700 mcd | 310 (300–500) mcd |
| Green | 515–530 nm (V5: 515–525) | 1100–1400 mcd | 780 (600–1000) mcd |
| Blue | 465–475 nm | 200–400 mcd | 215 (200–300) mcd |

Neither datasheet gives a chromaticity or CCT for full white.

### Measured or community white-point data (there is no published spectrometer measurement)

- Uncompensated WS2812B white is "typically 7000–9000 K" (applied-ee guide; no measurement method given).
- One builder found full white "blue-ish" and fixed it by roughly halving blue against red and green (nipil/WS2812B-arduino-led).
- An Arduino-forum user used `(255,160,40)` as a WS2812B "warm white".
- applied-ee gives an empirical "~3000 K" correction of `(255,176,100)` and says it is strip-dependent.
- FastLED `TypicalSMD5050 = TypicalLEDStrip = 0xFFB0F0 (255,176,240)`. The FastLED wiki says this correction exists
  mainly because green is too strong. Its `ColorTemperature` constants are *relative to* `DirectSunlight 6000 K = 0xFFFFFF`:
  Candle 1900 K `FF9329`, Tungsten40W 2600 K `FFC58F`, Tungsten100W 2850 K `FFD6AA`, Halogen 3200 K `FFF1E0`,
  CarbonArc 5200 K `FFFAF4`, HighNoonSun 5400 K `FFFFFB`, OvercastSky 7000 K `C9E2FF`.
  FastLED multiplies correction x temperature x colour.
- WLED's RGB white-balance (`colorBalanceFromKelvin`) multiplies each channel by Tanner Helland's
  Kelvin→sRGB approximation (`colorKtoRGB`). That fit maps to sRGB/D65 *display* primaries, not to the WS2812B, so
  combining it with FastLED correction (e.g. 5000 K → `(255,157,194)`) leaves far too much blue on a WS2812B.

### Why the datasheet alone isn't enough

I modelled each die as a Gaussian spectrum (R 626 nm/18 nm FWHM, G 520/33, B 467/22), integrated it against
CIE 1931 2° (Wyman–Sloan–Shirley analytic fit), and weighted the channels by datasheet mcd. That puts full white
at more than 20 000 K (purple-blue). This contradicts the 7000–9000 K reports. The reason is the wide blue bin:
200–400 mcd is a 2x spread, and blue carries very little Y but a lot of Z. Scale factors taken straight from
the datasheet would be too warm. For 5000 K the raw model gives `(255,197,53)` from V5 typ values and
`(255,247,76)` from 20 mA mid values.

### Anchored model (used for all numbers in this doc)

- Keep the datasheet wavelengths and a G/R luminance ratio of 2.25 (between the V5 value of 2.52 and the 20 mA value of 2.0).
- Solve for the blue luminance that puts full white at **8000 K** (middle of the quoted 7000–9000 K). This gives B/R = 0.257 and Duv ≈ +0.002.

This model reproduces the independent community data points, which suggests it is about right:

| Input | Model result | Community claim |
|---|---|---|
| (255,255,255) | 7990 K, Duv +0.002 | "7000–9000 K, bluish" ✔ |
| (255,255,128) "halve blue" | 5190 K (Duv +0.015, slightly green) | "better balance" ✔ |
| (255,160,40) | 2880 K, Duv 0.000 | "warm white" ✔ |
| (255,176,240) FastLED SMD5050 | 7000 K, Duv −0.030 (magenta tint) | FastLED's correction targets green cast, still cool ✔ |

## 2. Scale factors (white balance)

For each target, take the Planckian-locus XYZ at T and solve the 3x3 system `M·d = XYZ_T` for channel duties.
Normalise so the largest duty is 1 (red in every case), then multiply by 255.

| CCT | R | G | B | G/R | B/R | Sensitivity band (anchor 7000–9000 K, G/R 2.0–2.52) |
|---|---|---|---|---|---|---|
| 2700 K | 255 | 152 | 32 | .596 | .125 | G 136–171, B 28–38 |
| 3500 K | 255 | 184 | 69 | .722 | .271 | G 164–207, B 62–82 |
| 4000 K | 255 | 199 | 94 | .780 | .369 | G 177–223, B 84–112 |
| **5000 K** | 255 | 220 | 143 | .863 | .561 | G 196–247, B 128–170 |
| (6500 K, reference) | 255 | 239 | 206 | .937 | .808 | |

To make 5000 K "not bluish", it is better to err slightly warm (blue toward 130) and slightly below the
Planckian locus (a touch less green). A near-locus white with slightly negative Duv generally looks more
"premium" than one with green in it.

### Per-unit trim (10 minutes, by eye)

Batches vary, so trim once:

1. Show `(255,220,143)` next to a known 5000 K source, such as a 5000 K LED bulb, or white paper in indirect daylight.
2. Adjust **B** first (±15) until the cool/warm match looks right.
3. Adjust **G** (±15) to remove any green or magenta tint.
4. Do the trim at the real VDD (see below) and through the real diffuser. Diffusers and light-pipes often tint yellow.

**Supply voltage note:** each channel is driven by a constant-current sink. Blue and green have Vf of about 2.8–3.4 V,
so with VDD ≈ 4.4 V they have less headroom than red. If the driver falls out of regulation, blue and green sag
first and the white drifts warm. Trim at the VDD the car will actually supply.

## 3. Perceptual brightness → PWM

### Formula (all 256 values)

```
p  ∈ 0..255           perceived brightness (linear in CIE L*)
L  = 100 · p / 255
Y  = ((L + 16) / 116)^3    if L > 8
   = L / 903.3             otherwise           (relative luminance 0..1)
out_c = round(Y · S_c)     S = {255,220,143} for 5000 K, {255,199,94} for 4000 K
```

All three channels share the same `Y`, so the chromaticity stays fixed apart from 8-bit rounding.
The alternative is Adafruit `gamma32()`/`gamma8()` (γ = 2.6 per channel). It is darker at the low end:
p = 64 → Y = 0.027 vs 0.045 for L\*. That suits a slow fade into black, but it spends even more of the
fade below the colour-collapse threshold, so L\* is preferred here.

### Every 16th step

Δu'v' is the colour error introduced by 8-bit rounding, relative to the ideal white. Below about 0.004 it is
invisible on its own. At about 0.006 it is noticeable side by side, and at 0.01 or more the colour visibly shifts.

| p | Y | 5000 K (R,G,B) | Δu'v' | ≈CCT | 4000 K (R,G,B) | Δu'v' | ≈CCT |
|---|---|---|---|---|---|---|---|
| 0 | 0 | 0,0,0 | – | – | 0,0,0 | – | – |
| 16 | .0069 | 2,2,1 | .018 | 5180 | 2,1,1 | .052 | 3040 |
| 32 | .0149 | 4,3,2 | .014 | 4330 | 4,3,1 | .015 | 3560 |
| 48 | .0271 | 7,6,4 | .002 | 5040 | 7,5,3 | .013 | 3920 |
| 64 | .0445 | 11,10,6 | .006 | 5100 | 11,9,4 | .005 | 4140 |
| 80 | .0681 | 17,15,10 | .003 | 5190 | 17,14,6 | .006 | 4120 |
| 96 | .0989 | 25,22,14 | .002 | 5060 | 25,20,9 | .003 | 4060 |
| 112 | .1378 | 35,30,20 | .002 | 5040 | 35,27,13 | .001 | 3980 |
| 128 | .1858 | 47,41,27 | .002 | 5100 | 47,37,17 | .001 | 4010 |
| 144 | .2438 | 62,54,35 | .001 | 5050 | 62,49,23 | .001 | 4050 |
| 160 | .3128 | 80,69,45 | .000 | 5020 | 80,62,29 | .001 | 3970 |
| 176 | .3937 | 100,87,56 | .001 | 5030 | 100,78,37 | .000 | 4010 |
| 192 | .4875 | 124,107,70 | .000 | 5030 | 124,97,46 | .000 | 4020 |
| 208 | .5951 | 152,131,85 | .000 | 5000 | 152,118,56 | .001 | 3990 |
| 224 | .7174 | 183,158,103 | .000 | 5020 | 183,143,67 | .000 | 4000 |
| 240 | .8555 | 218,188,122 | .000 | 5000 | 218,170,80 | .000 | 4000 |
| 255 | 1 | 255,220,143 | 0 | 5010 | 255,199,94 | 0 | 4010 |

### Lowest usable dim level

| Colour-hold criterion | 5000 K: all p ≥ | value | 4000 K: all p ≥ | value |
|---|---|---|---|---|
| Δu'v' ≤ 0.010 | 56 | (9,8,5) | 59 | (10,8,4) |
| **Δu'v' ≤ 0.006 (recommended floor)** | **71** | **(14,12,8)** | **81** | **(18,14,7)** |
| Δu'v' ≤ 0.004 | 92 | (23,20,13) | 101 | (28,22,10) |

The 5000 K mix holds its colour lower than 4000 K because its blue channel is larger and so is quantised more finely.
Below p ≈ 40, every target becomes a few LSBs per channel and the hue wanders (2,1,1 looks pink-orange).

To go dimmer without a colour shift, use one of these:

1. **Temporal dithering (sigma-delta).** Keep each channel as 8.8 fixed point (`Y·S_c·256`). Each frame, add the
   fractional part to a per-channel accumulator and output `floor + carry`. This is the same approach as FastLED's
   `setDither(BINARY_DITHER)`. Adafruit_NeoPixel has no dithering, so implement it yourself (about 10 lines).
   It needs a high, steady refresh rate: 8 LEDs take about 0.3 ms per frame, so run at **≥ 400 Hz** (2.5 ms task).
   The WS2812B's internal PWM is only a few hundred Hz to about 1–2 kHz depending on revision, so check on a
   camera that the beat between the dither frames and the internal PWM is not visible. Dithering works well above
   about 2 LSB. At 0–1 LSB it shows up as flicker.
2. **Proportional floor.** Never let the smallest channel drop below N (e.g. blue ≥ 5). Below that point, dim by
   turning off LEDs (light 4 of 8, then 2) rather than lowering the duty.
3. **Fade-out rule:** cross the region below p ≈ 56 *quickly* (≤ 150 ms) or snap to 0 from about p = 40, so the
   colour wobble isn't visible.

## 4. Startup fade and idle levels

Do the interpolation in **p (perceptual) space**, then map through the formula above. An ease curve on p gives an
even-looking fade. The same ease applied in PWM space would race through the dark end.

```
ease(x) = x < .5 ? 4x³ : 1 − (−2x + 2)³ / 2     // easeInOutCubic; smootherstep 6x⁵−15x⁴+10x³ also fine
```

| Phase | From → to (p) | Duration | Curve |
|---|---|---|---|
| Delay after crank / ignition-ON detect | – | 100–200 ms | – |
| Fade in (optional 40–60 ms per-LED stagger, centre-out or left-to-right) | 0 → 255 (or 230 to cap heat/power) | **700 ms** | easeInOutCubic |
| Hold at peak | 255 | 150–250 ms | – |
| Fade to idle | 255 → idle | **900 ms** | easeInOutCubic (exit eases out longer = "settling") |
| *or* fade out completely | 255 → 0 | 800 ms | easeInOutCubic; snap to 0 once p < 40 |

Run the fade at 100–200 Hz frame updates. Use ≥ 400 Hz only if dithering is enabled.
The total of about 1.8–2 s reads as deliberate without delaying the gauge.

### Idle levels (p, perceptual)

| Condition | p | 5000 K RGB | Note |
|---|---|---|---|
| Night / dark cabin (headlights on) | **72–96** | (14,12,8)–(25,22,14) | At the colour-hold floor. If still too bright, add dithering or turn LEDs off rather than dimming further |
| Dusk | 112–144 | (35,30,20)–(62,54,35) | |
| Daytime | 176–208 | (100,87,56)–(152,131,85) | 255 is rarely needed behind a diffuser and draws about 8x30 mA |

Use the car's light/dimmer signal on the CAN bus (or an LDR) to pick the idle level, and ease between levels over 500 ms.

## 5. Drop-in code

```c
#include <math.h>
// Perceived 0..255 -> relative luminance (CIE L* inverse)
static inline float lstarToY(uint8_t p) {
  float L = p * (100.0f / 255.0f);
  return (L > 8.0f) ? powf((L + 16.0f) / 116.0f, 3.0f) : L / 903.3f;
}
static const uint8_t kScale5000[3] = {255, 220, 143};
static const uint8_t kScale4000[3] = {255, 199,  94};

static inline uint32_t warmWhite(uint8_t p, const uint8_t s[3]) {
  float Y = lstarToY(p);
  return ((uint32_t)(uint8_t)(Y * s[0] + 0.5f) << 16) |
         ((uint32_t)(uint8_t)(Y * s[1] + 0.5f) <<  8) |
          (uint32_t)(uint8_t)(Y * s[2] + 0.5f);     // == strip.Color(r,g,b)
}
// Dithered variant: q8 = Y*S*256 (8.8 fixed point), acc persists per channel per LED
static inline uint8_t ditherCh(uint16_t q8, uint8_t &acc) {
  uint16_t s = (uint16_t)acc + (q8 & 0xFF);
  acc = (uint8_t)s;
  uint16_t v = (q8 >> 8) + (s >> 8);
  return v > 255 ? 255 : (uint8_t)v;
}
```

Precomputed 5000 K table, generated from the formula above (`round(Y(p)·S)`; regenerate if you trim S):

```c
static const uint8_t kWarmWhite5000[256][3] = {
  {  0,  0,  0}, {  0,  0,  0}, {  0,  0,  0}, {  0,  0,  0}, {  0,  0,  0}, {  1,  0,  0}, {  1,  1,  0}, {  1,  1,  0},  // 0
  {  1,  1,  0}, {  1,  1,  1}, {  1,  1,  1}, {  1,  1,  1}, {  1,  1,  1}, {  1,  1,  1}, {  2,  1,  1}, {  2,  1,  1},  // 8
  {  2,  2,  1}, {  2,  2,  1}, {  2,  2,  1}, {  2,  2,  1}, {  2,  2,  1}, {  2,  2,  1}, {  2,  2,  1}, {  3,  2,  1},  // 16
  {  3,  2,  2}, {  3,  2,  2}, {  3,  3,  2}, {  3,  3,  2}, {  3,  3,  2}, {  3,  3,  2}, {  3,  3,  2}, {  4,  3,  2},  // 24
  {  4,  3,  2}, {  4,  3,  2}, {  4,  4,  2}, {  4,  4,  2}, {  4,  4,  3}, {  5,  4,  3}, {  5,  4,  3}, {  5,  4,  3},  // 32
  {  5,  4,  3}, {  5,  5,  3}, {  6,  5,  3}, {  6,  5,  3}, {  6,  5,  3}, {  6,  5,  3}, {  6,  6,  4}, {  7,  6,  4},  // 40
  {  7,  6,  4}, {  7,  6,  4}, {  7,  6,  4}, {  8,  7,  4}, {  8,  7,  4}, {  8,  7,  5}, {  8,  7,  5}, {  9,  7,  5},  // 48
  {  9,  8,  5}, {  9,  8,  5}, { 10,  8,  5}, { 10,  8,  5}, { 10,  9,  6}, { 10,  9,  6}, { 11,  9,  6}, { 11, 10,  6},  // 56
  { 11, 10,  6}, { 12, 10,  7}, { 12, 10,  7}, { 12, 11,  7}, { 13, 11,  7}, { 13, 11,  7}, { 13, 12,  8}, { 14, 12,  8},  // 64
  { 14, 12,  8}, { 15, 13,  8}, { 15, 13,  8}, { 15, 13,  9}, { 16, 14,  9}, { 16, 14,  9}, { 17, 14,  9}, { 17, 15,  9},  // 72
  { 17, 15, 10}, { 18, 15, 10}, { 18, 16, 10}, { 19, 16, 10}, { 19, 17, 11}, { 20, 17, 11}, { 20, 17, 11}, { 21, 18, 12},  // 80
  { 21, 18, 12}, { 22, 19, 12}, { 22, 19, 12}, { 23, 19, 13}, { 23, 20, 13}, { 24, 20, 13}, { 24, 21, 14}, { 25, 21, 14},  // 88
  { 25, 22, 14}, { 26, 22, 14}, { 26, 23, 15}, { 27, 23, 15}, { 28, 24, 15}, { 28, 24, 16}, { 29, 25, 16}, { 29, 25, 16},  // 96
  { 30, 26, 17}, { 31, 26, 17}, { 31, 27, 17}, { 32, 27, 18}, { 32, 28, 18}, { 33, 29, 19}, { 34, 29, 19}, { 34, 30, 19},  // 104
  { 35, 30, 20}, { 36, 31, 20}, { 37, 32, 20}, { 37, 32, 21}, { 38, 33, 21}, { 39, 33, 22}, { 39, 34, 22}, { 40, 35, 23},  // 112
  { 41, 35, 23}, { 42, 36, 23}, { 43, 37, 24}, { 43, 37, 24}, { 44, 38, 25}, { 45, 39, 25}, { 46, 39, 26}, { 47, 40, 26},  // 120
  { 47, 41, 27}, { 48, 42, 27}, { 49, 42, 28}, { 50, 43, 28}, { 51, 44, 29}, { 52, 45, 29}, { 53, 45, 30}, { 54, 46, 30},  // 128
  { 54, 47, 31}, { 55, 48, 31}, { 56, 49, 32}, { 57, 49, 32}, { 58, 50, 33}, { 59, 51, 33}, { 60, 52, 34}, { 61, 53, 34},  // 136
  { 62, 54, 35}, { 63, 55, 35}, { 64, 55, 36}, { 65, 56, 37}, { 66, 57, 37}, { 67, 58, 38}, { 68, 59, 38}, { 70, 60, 39},  // 144
  { 71, 61, 40}, { 72, 62, 40}, { 73, 63, 41}, { 74, 64, 41}, { 75, 65, 42}, { 76, 66, 43}, { 77, 67, 43}, { 79, 68, 44},  // 152
  { 80, 69, 45}, { 81, 70, 45}, { 82, 71, 46}, { 83, 72, 47}, { 85, 73, 47}, { 86, 74, 48}, { 87, 75, 49}, { 88, 76, 50},  // 160
  { 90, 77, 50}, { 91, 78, 51}, { 92, 80, 52}, { 94, 81, 52}, { 95, 82, 53}, { 96, 83, 54}, { 98, 84, 55}, { 99, 85, 56},  // 168
  {100, 87, 56}, {102, 88, 57}, {103, 89, 58}, {105, 90, 59}, {106, 92, 59}, {108, 93, 60}, {109, 94, 61}, {110, 95, 62},  // 176
  {112, 97, 63}, {113, 98, 64}, {115, 99, 64}, {116,100, 65}, {118,102, 66}, {120,103, 67}, {121,105, 68}, {123,106, 69},  // 184
  {124,107, 70}, {126,109, 71}, {128,110, 72}, {129,111, 72}, {131,113, 73}, {132,114, 74}, {134,116, 75}, {136,117, 76},  // 192
  {138,119, 77}, {139,120, 78}, {141,122, 79}, {143,123, 80}, {145,125, 81}, {146,126, 82}, {148,128, 83}, {150,129, 84},  // 200
  {152,131, 85}, {154,132, 86}, {155,134, 87}, {157,136, 88}, {159,137, 89}, {161,139, 90}, {163,141, 91}, {165,142, 92},  // 208
  {167,144, 94}, {169,146, 95}, {171,147, 96}, {173,149, 97}, {175,151, 98}, {177,153, 99}, {179,154,100}, {181,156,101},  // 216
  {183,158,103}, {185,160,104}, {187,161,105}, {189,163,106}, {191,165,107}, {193,167,109}, {196,169,110}, {198,171,111},  // 224
  {200,173,112}, {202,174,113}, {204,176,115}, {207,178,116}, {209,180,117}, {211,182,118}, {214,184,120}, {216,186,121},  // 232
  {218,188,122}, {220,190,124}, {223,192,125}, {225,194,126}, {228,196,128}, {230,198,129}, {232,201,130}, {235,203,132},  // 240
  {237,205,133}, {240,207,134}, {242,209,136}, {245,211,137}, {247,213,139}, {250,216,140}, {252,218,142}, {255,220,143},  // 248
};
```

## Confidence

- **Measured / published:** dominant wavelengths and mcd ranges (Worldsemi), FastLED and WLED constants and
  algorithms, and the colour-quantisation behaviour (pure arithmetic).
- **Extrapolated:** the absolute scale factors. They come from a spectral model anchored to an unmeasured
  "7000–9000 K" claim, and they agree with three independent community observations. Expect ±10–15 % on G and B
  per batch. Trim by eye or with a colorimeter (section 2).

## Sources

- Worldsemi WS2812B datasheet (20 mA ranges): https://www.mouser.com/ds/2/737/WS2812-932747.pdf , https://cdn.shopify.com/s/files/1/0174/1800/files/WS2812B-LED-datasheet.pdf , https://files.seeedstudio.com/Bazaar/product_pdf/104990139.pdf
- Worldsemi WS2812B datasheet (12 mA typ 310/780/215 mcd): https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/8880/WS2812B.pdf
- Parallax-hosted copy (16 mA): https://forums.parallax.com/uploads/editor/li/obndo0fpz5ua.pdf
- FastLED `color.h` (LEDColorCorrection / ColorTemperature): https://github.com/FastLED/FastLED/blob/master/src/color.h
- FastLED colour-correction wiki: https://github.com/FastLED/FastLED/wiki/FastLED-Color-Correction
- WLED `colors.cpp` (`colorKtoRGB`, `colorBalanceFromKelvin`): https://github.com/wled/WLED/blob/main/wled00/colors.cpp ; WLED white handling: https://kno.wled.ge/features/cct/
- Tanner Helland, Kelvin→RGB: https://tannerhelland.com/2012/09/18/convert-temperature-rgb-algorithm-code.html
- applied-ee, White Balance & Colour Temperature (7000–9000 K, 255/176/100): https://applied-ee.github.io/embedded/docs/led-systems/color-management/white-balance-and-color-temperature/
- nipil/WS2812B-arduino-led ("divided blue by ~2"): https://github.com/nipil/WS2812B-arduino-led
- Arduino forum, warm-white dimming on WS2812B (255,160,40; quantisation, dithering): https://forum.arduino.cc/t/is-any-dimming-in-warm-white-feasible-with-ws2812b-and-fastled-or-should-i-just-switch-to-sk6812/1370275?page=2
- Wyman, Sloan, Shirley (2013), "Simple Analytic Approximations to the CIE XYZ Color Matching Functions", JCGT 2(2): https://jcgt.org/published/0002/02/01/
- CIE L\* definition: https://en.wikipedia.org/wiki/CIELAB_color_space ; Adafruit_NeoPixel `gamma32`: https://github.com/adafruit/Adafruit_NeoPixel/blob/master/Adafruit_NeoPixel.cpp
