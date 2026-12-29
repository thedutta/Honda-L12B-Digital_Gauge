// ─────────────────────────────────────────────────────────────────────────────
//  theme.h — the visual language.
//
//  Structure, spacing and motion come from the reference reel (Kind of Device
//  "square device" UI test, inspiration-theme.mp4). Colour follows Honda
//  interior lighting: black, dark greys, red and amber/orange only. No blue,
//  no bright fills; the screen must never be the brightest thing in the cabin.
//
//    near-black canvas, charcoal bento tiles, hairline borders
//    HERO tile = a lighter dark-grey card with bold red visuals
//    amber numerals on dark tiles, orange segment bars, red for the hero/level/power
//    coral card with heavy extended type → splash card, recording
//    tiny tracked caps labels "GRADE · CLIMB", status dot, live micro-bars
//    "under the hood" motion: wireframes fly in (with a lagging echo), light up,
//    content fades in; exits glitch (maroon + red/amber split); cards kept
//    across a change blank, re-size as wireframes and rematerialise.
//
//  Colours are RGB565 with the hex beside them. The ones declared `inline uint16_t` are
//  themed: SETTINGS -> DISPLAY -> THEME swaps them at run time (Ui.cpp applyTheme).
//  The values here are the HONDA theme. Fonts are baked from
//  assets/fonts by tools/make_vlw.py into include/fonts/brio_fonts.h.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>

namespace theme {

// ── Canvas & tiles ────────────────────────────────────────────────────────────
constexpr uint16_t kBg        = 0x0000;  // #000000  true black canvas (outside the cards)
inline uint16_t    kSurface   = 0x20C2;  // #201812  tile
inline uint16_t    kSurfaceHi = 0x2903;  // #28201A  hero tile (dark grey card)
inline uint16_t    kSurfaceLo = 0x1881;  // #18100A  ground under the level line
inline uint16_t    kWire      = 0x3985;  // #38302A  hairline borders, grids
inline uint16_t    kWireHi    = 0x6AEA;  // #6A5C50  wireframe while flying
inline uint16_t    kDotOff    = 0x3164;  // #302C20  empty dot / segment

// ── Ink ──────────────────────────────────────────────────────────────────────
inline uint16_t    kAmber     = 0xF467;  // #F28C3C  values / numerals on dark tiles
inline uint16_t    kAmberDim  = 0x7A45;  // #7A4A2A  secondary values, micro-bars
inline uint16_t    kLabel     = 0x9C6F;  // #9C8C7C  tiny tracked labels (warm grey)
inline uint16_t    kRed       = 0xE985;  // #E8302A  hero visuals, level line, power
inline uint16_t    kRedHot    = 0xFA46;  // #FF4A36  leading edges, the g dot
inline uint16_t    kRedDim    = 0x8924;  // #8A2420  hero secondary
inline uint16_t    kRedDeep   = 0x48A2;  // #4A1412  gradient foot (level, power)

// ── Coral card (splash, recording) ────────────────────────────────────────────
constexpr uint16_t kCoral      = 0xE40B; // #E5805F
constexpr uint16_t kCoralDeep  = 0xB2A7; // #B4553F  hatch lines, gradient foot
constexpr uint16_t kCoralLabel = 0x79C5; // #7A3A28  labels on coral
constexpr uint16_t kInk        = 0x18A2; // #1A1414  heavy text on coral

// ── Accents ───────────────────────────────────────────────────────────────────
inline uint16_t    kOrange    = 0xEC08;  // #EE8344  segment bars, icon ticks
inline uint16_t    kIce       = 0x6E7F;  // #6ECFFF  cold coolant: the ECT reading (darker on DAY's white cards)
inline uint16_t    kCold      = 0x838B;  // #80705F  cold engine: ash grey (no blue)
constexpr uint16_t kGhost     = 0x4904;  // #4A2026  maroon exit-glitch tint
constexpr uint16_t kSplitR    = 0xEA8B;  // #E8505A  chromatic split, red channel
constexpr uint16_t kSplitA    = 0xF507;  // #F2A03C  chromatic split, amber channel

// ── Severity (info dock tick, notes card, tile status dot) ───────────────────
inline uint16_t    kSevInfo   = 0x9C6F;  // #9C8C7C  warm grey
constexpr uint16_t kSevTip    = 0xDD4F;  // #D9A878  pale amber
inline uint16_t    kSevAdv    = 0xED89;  // #E8B04A  amber
inline uint16_t    kSevWarn   = 0xF3C7;  // #F07A3A  orange
inline uint16_t    kSevCrit   = 0xF247;  // #F2483E  red

// ── Geometry (320 × 240 landscape) ───────────────────────────────────────────
constexpr int kScreenW   = 320;
constexpr int kScreenH   = 240;
constexpr int kMargin    = 1;
constexpr int kGap       = 5;
constexpr int kRadius    = 7;
constexpr int kInfoBarH  = 20;
constexpr int kPadX      = 8;     // tile inner padding
constexpr int kPadY      = 7;
constexpr int kBandH     = 40;    // render strip (sprite 320×40×16bpp = 25.6 KB)

// ── Motion (everything but the splash is snappy: half the reel's timings) ────
constexpr int kExitMs        = 75;    // outgoing tiles glitch out; kept tiles blank
constexpr int kMoveMs        = 190;   // wireframe flight / re-size
constexpr int kStaggerMs     = 20;    // per tile, diagonal order (x + y)
constexpr int kEchoLagMs     = 35;    // lagging echo outline while flying
constexpr int kLightMs       = 90;    // tile fill "lights up" after landing
constexpr int kContentFadeMs = 80;    // then content fades in
constexpr int kLitBlendMs    = 130;   // style crossfade (e.g. READY → REC)
constexpr int kGearSwapMs    = 120;
constexpr int kInfoSlideMs   = 100;
constexpr int kPresetToastMs = 900;   // how long a toast stays (not an animation)
constexpr int kSplashAsmMs   = 2700;  // "dutta": particles swirl in and assemble (backlight ramps)
constexpr int kSplashHoldMs  = 2000;  //          word holds (red scan line)
constexpr int kSplashZoomMs  = 700;   //          dive between the t's into the gauge
constexpr int kSplashScanMs  = 1143;  //          one scan-line sweep (LEDs chase in step)
constexpr int kSplashMs      = kSplashAsmMs + kSplashHoldMs + kSplashZoomMs;
// BOOT SCREEN DUTTA SYNC: in step with the head unit's boot (filmed 2026-12-30, power-on = ignition).
// Filmed cold starts (IMG_2109, 2026-12-30, after the head unit's Android update): logo at 5.9 s, boot animation
// (its logo fade) at 19.4 s, dive into Android at 32.7 s, all from the gauge's reset; the
// animation opens on that same still word, fades it to black, then runs the particles. The gauge shows
// the still word from its first frame, fades the backlight out at kSyncFadeAtMs and starts the particles
// when the fade ends. Re-film and adjust kSyncFadeAtMs if the two drift apart.
constexpr int kSyncFadeAtMs  = 19400; // ms since the gauge's reset (= power-on): the still word starts fading out
constexpr int kSyncDiveAtMs  = 32700; // the dive starts (the head unit dives into Android here); the word + scan hold till then
constexpr int kSyncInMs      = 900;   // the still word's backlight fade-in (gamma 2.2; TEST BOOT SCREEN)
constexpr int kSyncStillAtMs = 5800;  // power-on: the still word waits for the head unit's logo (on at ~5.9 s)…
constexpr int kSyncStillInMs = 300;   // …and comes up quickly with it (the logo just switches on)
constexpr int kSyncFadeMs    = 400;   // the fade to black, both screens
constexpr int kSyncTestMs    = 1500;  // TEST BOOT SCREEN: still word this long, then the fade
constexpr int kSparkSampleMs = 400;   // micro sparkline sampling

// ── Layout arbiter: urgent changes are instant, everything else settles ──────
constexpr int kLayoutSettleMs = 600;   // a non-urgent layout wish must hold this long …
constexpr int kLayoutDwellMs  = 2500;  // … and the last layout must have stood this long

// ── Notes card scroll: down, hold, back up, hold, gently ─────────────────────
constexpr int kScrollHoldMs  = 2500;
constexpr int kScrollPxPerS  = 14;

}  // namespace theme
