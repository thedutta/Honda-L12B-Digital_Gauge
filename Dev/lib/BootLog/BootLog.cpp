#include "BootLog.h"
#include <esp_system.h>
#include <esp_attr.h>

namespace bootlog {

static const uint32_t kMagic = 0xB0071065;
static const int kRing = 12;

struct Entry { uint8_t reason, stage; uint16_t pad; uint32_t ms; };   // how a boot started, where it got
struct Log   { uint32_t magic, boots; uint8_t head, pad[3]; Entry e[kRing]; };
RTC_NOINIT_ATTR static Log s_log;

static uint32_t s_ms[B_COUNT];   // this boot: ms since boot at each stage (0 = not reached)

static const char* reasonName(uint8_t r) {
    switch ((esp_reset_reason_t)r) {
        case ESP_RST_POWERON:   return "POWERON";
        case ESP_RST_SW:        return "SW";
        case ESP_RST_PANIC:     return "PANIC";
        case ESP_RST_INT_WDT:   return "INT_WDT";
        case ESP_RST_TASK_WDT:  return "TASK_WDT";
        case ESP_RST_WDT:       return "WDT";
        case ESP_RST_BROWNOUT:  return "BROWNOUT";
        case ESP_RST_DEEPSLEEP: return "DEEPSLEEP";
        case ESP_RST_EXT:       return "EXT";
        case ESP_RST_SDIO:      return "SDIO";
        default:                return "UNKNOWN";
    }
}

const char* stageName(uint8_t s) {
    static const char* n[] = { "-", "setup", "serial", "banner", "settings", "ui", "recorder", "leds", "sensors",
                               "obd", "setup-end", "loop", "frame1", "splash-end" };
    return s < B_COUNT ? n[s] : "?";
}

void begin() {
    if (s_log.magic != kMagic || s_log.head >= kRing) { memset(&s_log, 0, sizeof(s_log)); s_log.magic = kMagic; }
    s_log.boots++;
    s_log.head = (uint8_t)((s_log.head + 1) % kRing);
    Entry& e = s_log.e[s_log.head];
    e.reason = (uint8_t)esp_reset_reason(); e.stage = B_SETUP; e.ms = millis();
    memset(s_ms, 0, sizeof(s_ms));
    s_ms[B_SETUP] = millis() ? millis() : 1;
}

void stage(Stage s) {
    if (s >= B_COUNT) return;
    uint32_t now = millis();
    if (!s_ms[s]) s_ms[s] = now ? now : 1;
    Entry& e = s_log.e[s_log.head];
    if (s > e.stage) { e.stage = s; e.ms = now; }
}

void report(String& out) {
    char b[96];
    snprintf(b, sizeof(b), "BOOT boots %lu (RTC log; a full power loss clears it)\n", (unsigned long)s_log.boots);
    out += b;
    out += "BOOT this boot, ms since reset per stage:\n";
    for (int s = 1; s < B_COUNT; s++) {
        if (s_ms[s]) snprintf(b, sizeof(b), "  %-10s %6lu\n", stageName(s), (unsigned long)s_ms[s]);
        else         snprintf(b, sizeof(b), "  %-10s  never\n", stageName(s));
        out += b;
    }
    out += "BOOT last boots (newest first): reason, furthest stage, at ms\n";
    uint32_t n = s_log.boots < (uint32_t)kRing ? s_log.boots : kRing;
    for (uint32_t i = 0; i < n; i++) {
        const Entry& e = s_log.e[(s_log.head + kRing - i) % kRing];
        snprintf(b, sizeof(b), "  %-9s %-10s %lu\n", reasonName(e.reason), stageName(e.stage), (unsigned long)e.ms);
        out += b;
    }
}

}  // namespace bootlog
