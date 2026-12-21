#include "SettStore.h"
#include "Settings.h"
#include <Arduino.h>
#include <Preferences.h>

namespace settstore {

static Preferences s_p;
static bool        s_ok = false;
static uint32_t    s_commits = 0;

void begin() {
    s_ok = s_p.begin("gauge", false);
    if (!s_ok) { Serial.println(F("!! NVS 'gauge' unavailable: settings are defaults, not saved")); return; }
    for (uint8_t id = 0; id < S_COUNT; id++) {
        const char* k = settings::key(id);
        if (!s_p.isKey(k)) continue;                         // never written: the default stands
        int32_t v = settings::byteSized(id) ? (int32_t)s_p.getUChar(k, (uint8_t)settings::def(id))
                                            : s_p.getInt(k, settings::def(id));
        settings::load(id, v);
    }
}

void service(uint32_t now) {
    if (!settings::commitDue(now)) return;
    uint32_t m = settings::dirtyMask();
    if (s_ok) {
        for (uint8_t id = 0; id < S_COUNT; id++) {
            if (!(m & (1u << id))) continue;
            const char* k = settings::key(id);
            int32_t v = settings::value(id);
            if (settings::byteSized(id)) s_p.putUChar(k, (uint8_t)v);
            else s_p.putInt(k, v);
        }
        s_commits++;
    }
    settings::committed(now);
}

void clearAll() {
    if (s_ok) s_p.clear();
}

uint32_t commits() { return s_commits; }

}  // namespace settstore
