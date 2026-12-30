// ─────────────────────────────────────────────────────────────────────────────
//  Settings — the registry: every user setting, its NVS key, range and default.
//
//  Pure (no hardware): the browser sim transpiles it. One int32 per setting;
//  SettStore (hardware only) loads them at boot and writes them back.
//
//  Writes are deferred and coalesced so NVS never stalls the render loop:
//  set() only marks a value dirty; commitDue() says when SettStore may write
//  (unchanged for kSettingsCommitMs, at most one commit per kSettingsCommitMs).
//  AUTO START GAUGE is the exception: it commits at the next loop pass.
//  A value equal to the last one written is never dirty, so arming or
//  stepping back and forth writes nothing.
//
//  The accessors are switch statements, not a table of structs: the sim's
//  transpiler can't do brace-initialised struct arrays.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>

enum SettingId : uint8_t {
    S_BRIGHT = 0,   // screen brightness step 0..4 (legacy u8 key "bright")
    S_LEDB,         // LED bar brightness: LOW · MID · HIGH
    S_HINTS,        // button legend: AUTO · ALWAYS · OFF
    S_AUTOON,       // AUTO START GAUGE: 1 = lit at power-on, 0 = dark (any button peeks)
    S_SLP,          // altimeter sea-level reference, Pa; 0 = standard (vehicle::kSeaLevelKpa)
    S_SLPSRC,       // how S_SLP was set: SlpSource
    S_HOMEDM,       // home elevation for I'M HOME, decimetres (console only)
    S_SEENMAP,      // button-map version the driver has been shown (first-boot legend)
    S_COOKED,       // last answer to "how cooked are you" (1-5), 0 = never asked
    S_GCUT,         // G card noise floor, hundredths of a g: below it reads 0.00
    S_THEME,        // colour theme: ThemeId
    S_AUTOREC,      // AUTO RECORD: 1 = always keep the last 20 min (the loop), 0 = off
    S_BOOTANIM,     // BOOT SCREEN: BootAnim
    S_COUNT
};
enum SetType : uint8_t { ST_INT = 0, ST_BOOL, ST_ENUM };
enum SlpSource : uint8_t { SLP_STD = 0, SLP_HOME, SLP_TRIM, SLP_CONSOLE };
enum HintMode : uint8_t { HINTS_AUTO = 0, HINTS_ALWAYS, HINTS_OFF };
enum LedLevel : uint8_t { LEDB_LOW = 0, LEDB_MID, LEDB_HIGH };
enum BootAnim : uint8_t { BOOT_DUTTA = 0, BOOT_HONDA, BOOT_NONE, BOOT_SYNC, BOOT_HSYNC, BOOT_COUNT };   // SYNC/HSYNC: in step with the head unit
enum ThemeId : uint8_t { THEME_HONDA = 0, THEME_MONOKAI, THEME_ONEDARK, THEME_GRUVBOX, THEME_MIDNIGHT, THEME_DAY, THEME_COUNT };

constexpr int32_t kSlpMinPa = 87000;          // refuse a reference outside 870 … 1085 hPa
constexpr int32_t kSlpMaxPa = 108500;
constexpr int     kSettingsCommitMs = 1500;
constexpr int     kButtonMapVersion = 2;      // bump when the button map changes (shows the legend once)

namespace settings {

const char* key(uint8_t id);           // NVS key and console name (≤ 15 chars)
uint8_t     type(uint8_t id);          // SetType
bool        byteSized(uint8_t id);     // stored as UChar (the pre-1.0.6 "bright" key), else Int
int32_t     def(uint8_t id);
int32_t     lo(uint8_t id);
int32_t     hi(uint8_t id);

int32_t     value(uint8_t id);
bool        valid(uint8_t id, int32_t v);
bool        setValue(uint8_t id, int32_t v, uint32_t nowMs);   // false = out of range, unchanged
void        step(uint8_t id, int dir, uint32_t nowMs);         // ±1, clamped (HINTS wraps)
const char* valueText(uint8_t id);                             // static buffer
int         find(const char* key);                             // -1 = unknown

// persistence (SettStore)
void        load(uint8_t id, int32_t v);    // boot: from NVS, not dirty
uint32_t    dirtyMask();                    // bit per SettingId
bool        commitDue(uint32_t nowMs);
void        committed(uint32_t nowMs);      // everything in dirtyMask() was written
void        flushSoon();                    // SETTINGS closed: commit at the next pass
void        resetAll();                     // namespace cleared: all defaults, nothing dirty

// altimeter (ISA barometric formula, docs/OS_PLAN.md §3 ALTITUDE)
float       seaLevelKpa();                              // stored reference, or the standard one
float       altitudeFor(float pKpa, float p0Kpa);       // m
float       seaLevelFor(float pKpa, float elevM);       // the p0 that makes pKpa read elevM
float       homeElevationM();

// drivetrain: g = 0 reverse, 1..5 forward; rpm per km/h (learned, else the profile's; R: 0 = unknown)
float       gearRatio(int g);

}  // namespace settings
