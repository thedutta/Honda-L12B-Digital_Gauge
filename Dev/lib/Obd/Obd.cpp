#include "Obd.h"
#include <Preferences.h>
#include "CanBus.h"
#include "Telemetry.h"
#include "Console.h"   // stay quiet on USB while a run is being exported

namespace obd {

static volatile State    s_state = OBD_IDLE;
static volatile uint32_t s_bitrate = 0;
static volatile uint16_t s_rps = 0;
static uint32_t s_supported[3] = { 0, 0, 0 };   // PIDs 01-20, 21-40, 41-60
static TelemetryData s_eng;                     // staged engine fields
static uint32_t s_lastOkMs = 0;
static uint16_t s_reqCount = 0;
static uint32_t s_rpsMs = 0;

static bool supported(uint8_t pid) {
    if (pid == 0) return true;
    int bank = (pid - 1) / 32;
    if (bank > 2) return false;
    int bit = 31 - ((pid - 1) % 32);
    return (s_supported[bank] >> bit) & 1;
}

// one request → decoded into s_eng; true on a valid reply
static bool ask(uint8_t pid) {
    if (!supported(pid)) return false;
    uint8_t b[8];
    if (!canbus::sendObdRequest(0x01, pid)) return false;
    s_reqCount++;
    int n = canbus::receiveObdResponse(0x01, pid, b, 60);
    if (n < 4) return false;
    // b[0] = length, b[1] = 0x41, b[2] = pid, b[3..] = A, B, …
    uint8_t A = b[3], B = b[4];
    switch (pid) {
        case 0x01: s_eng.mil = (A & 0x80) != 0; s_eng.dtcCount = A & 0x7F; break;
        case 0x03: s_eng.fuelSys = A; break;
        case 0x04: s_eng.loadPct = A * 100.0f / 255.0f; break;
        case 0x05: s_eng.coolantC = A - 40.0f; break;
        case 0x06: s_eng.stftPct = (A - 128) * 100.0f / 128.0f; break;
        case 0x07: s_eng.ltftPct = (A - 128) * 100.0f / 128.0f; break;
        case 0x0B: s_eng.mapKpa = A; break;
        case 0x0C: s_eng.rpm = (256 * A + B) / 4.0f; break;
        case 0x0D: s_eng.speedKmh = A; break;
        case 0x0E: s_eng.timingAdv = A / 2.0f - 64.0f; break;
        case 0x0F: s_eng.iatC = A - 40.0f; break;
        case 0x11: s_eng.throttlePct = A * 100.0f / 255.0f; break;
        case 0x14: s_eng.o2UpV = A / 200.0f; break;
        case 0x15: s_eng.o2DownV = A / 200.0f; break;
        case 0x42: s_eng.batteryV = (256 * A + B) / 1000.0f; break;
        default: break;
    }
    s_lastOkMs = millis();
    return true;
}

// Mode 03: stored DTCs. The reply is ISO-TP: a single frame for ≤ 2 codes, otherwise
// a first frame + flow control (sent to the ECU's physical ID = reply ID − 8) + consecutive frames.
static void readDtcs() {
    uint8_t req[8] = { 0x01, 0x03, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55 };
    if (!canbus::sendFrame(canbus::requestId(), req)) return;
    uint8_t msg[64]; int len = -1, got = 0, next = 1;
    uint32_t deadline = millis() + 300, id;
    uint8_t f[8];
    while ((int32_t)(deadline - millis()) > 0 && (len < 0 || got < len)) {
        if (canbus::receiveFrame(&id, f, 50) <= 0 || id < 0x7E8 || id > 0x7EF) continue;
        uint8_t pci = f[0] >> 4;
        if (len < 0 && pci == 0) {                       // single frame
            len = f[0] & 0x0F; if (len > 7) return;
            memcpy(msg, f + 1, len); got = len;
        } else if (len < 0 && pci == 1) {                // first frame
            len = ((f[0] & 0x0F) << 8) | f[1]; if (len > (int)sizeof(msg)) len = sizeof(msg);
            memcpy(msg, f + 2, 6); got = 6;
            uint8_t fc[8] = { 0x30, 0x00, 0x00, 0x55, 0x55, 0x55, 0x55, 0x55 };   // continue, no block limit, no gap
            canbus::sendFrame(id - 8, fc);
        } else if (len >= 0 && pci == 2 && (f[0] & 0x0F) == (next & 0x0F)) {   // consecutive frame
            int n = len - got; if (n > 7) n = 7;
            memcpy(msg + got, f + 1, n); got += n; next++;
        }
    }
    if (len < 2 || got < len || msg[0] != 0x43) return;
    int count = msg[1];                                  // CAN Mode 03 carries the count byte
    char out[24] = {0}; int o = 0;
    static const char kType[4] = { 'P', 'C', 'B', 'U' };
    for (int i = 0; i < count && 2 + 2 * i + 1 < got && o < 18; i++) {
        uint8_t a = msg[2 + 2 * i], b = msg[3 + 2 * i];
        if (a == 0 && b == 0) continue;
        o += snprintf(out + o, sizeof(out) - o, "%s%c%X%X%02X", o ? " " : "", kType[a >> 6], (a >> 4) & 3, a & 0x0F, b);
    }
    snprintf(s_eng.dtcCodes, sizeof(s_eng.dtcCodes), "%s", out);
}

static uint32_t readBitmap(uint8_t pid) {
    uint8_t b[8];
    for (int tries = 0; tries < 3; tries++) {
        if (!canbus::sendObdRequest(0x01, pid)) continue;
        if (canbus::receiveObdResponse(0x01, pid, b, 100) >= 7)
            return ((uint32_t)b[3] << 24) | ((uint32_t)b[4] << 16) | ((uint32_t)b[5] << 8) | b[6];
    }
    return 0;
}

// Find the bitrate and confirm an ECU answers. Listen-only first: zero bus risk.
static bool connect(uint32_t preferred) {
    uint32_t order[2] = { preferred, preferred == 250000 ? 500000u : 250000u };
    for (int i = 0; i < 2; i++) {                        // passive probe
        if (!canbus::begin(canbus::Mode::ListenOnly, order[i])) continue;
        if (canbus::countTraffic(300) >= 3) {
            if (canbus::reconfigure(canbus::Mode::Normal, order[i], true)) { s_bitrate = order[i]; break; }
        }
    }
    if (s_bitrate == 0) {                                // quiet bus: ask, preferred bitrate first
        for (int i = 0; i < 2 && s_bitrate == 0; i++) {
            if (!canbus::begin(canbus::Mode::Normal, order[i], true)) continue;
            uint8_t b[8];
            for (int t = 0; t < 2; t++) {
                canbus::setRequestId(t == 0 ? 0x7DF : 0x7E0);   // functional, then physical
                if (canbus::sendObdRequest(0x01, 0x00) && canbus::receiveObdResponse(0x01, 0x00, b, 150) >= 7) {
                    s_bitrate = order[i];
                    break;
                }
            }
            if (s_bitrate == 0) canbus::stop();
        }
    }
    if (s_bitrate == 0) return false;
    canbus::setRequestId(0x7DF);                         // functional first …
    s_supported[0] = readBitmap(0x00);
    if (s_supported[0] == 0) {                           // … some Hondas only answer physical 0x7E0
        canbus::setRequestId(0x7E0);
        s_supported[0] = readBitmap(0x00);
        if (s_supported[0] == 0) canbus::setRequestId(0x7DF);
    }
    s_supported[1] = (s_supported[0] & 1) ? readBitmap(0x20) : 0;
    s_supported[2] = (s_supported[1] & 1) ? readBitmap(0x40) : 0;
    if (s_supported[0] == 0) s_supported[0] = s_supported[1] = s_supported[2] = 0xFFFFFFFF;   // no map: try all
    return true;
}

static void task(void*) {
    Preferences prefs;
    prefs.begin("obd", false);
    uint32_t backoff = 1000;
    for (;;) {
        // ── search ──
        s_state = OBD_SEARCHING;
        s_bitrate = 0;
        uint32_t pref = prefs.getUInt("br", 500000);
        if (!connect(pref)) {
            Telemetry.setCanStatus(false, s_lastOkMs);
            canbus::stop();
            vTaskDelay(pdMS_TO_TICKS(backoff));          // ignition on, ECU still booting, or ACC only
            if (backoff < 5000) backoff += 1000;
            continue;
        }
        backoff = 1000;
        if (s_bitrate != pref) prefs.putUInt("br", s_bitrate);
        if (!console::busy()) Serial.printf("OBD: ECU found @ %lu bps via 0x%03lX, PIDs %08lX %08lX %08lX\n", (unsigned long)s_bitrate,
                      (unsigned long)canbus::requestId(), (unsigned long)s_supported[0], (unsigned long)s_supported[1], (unsigned long)s_supported[2]);
        s_state = OBD_LIVE;
        s_lastOkMs = millis();

        // ── poll ──
        static const uint8_t kFast[] = { 0x0C, 0x0D, 0x0B, 0x11, 0x04, 0x0E };
        static const uint8_t kMed[]  = { 0x06, 0x07, 0x14, 0x15, 0x05, 0x0F };
        static const uint8_t kSlow[] = { 0x42, 0x03, 0x01 };
        uint32_t cycle = 0, slowMs = 0, dtcMs = 0;
        bool dtcFirst = true;
        for (;;) {
            uint32_t t0 = millis();
            for (uint8_t p : kFast) ask(p);
            if ((cycle & 3) == 0) for (uint8_t p : kMed) ask(p);
            if (t0 - slowMs >= 2000) { slowMs = t0; for (uint8_t p : kSlow) ask(p); }
            if (s_eng.dtcCount == 0) s_eng.dtcCodes[0] = 0;
            else if (dtcFirst || t0 - dtcMs >= 30000) { dtcMs = t0; dtcFirst = false; readDtcs(); }
            cycle++;

            uint32_t now = millis();
            bool fresh = (now - s_lastOkMs) < 1000;
            if (fresh) Telemetry.writeEngine(s_eng);
            Telemetry.setCanStatus(fresh, s_lastOkMs);
            if (now - s_rpsMs >= 1000) { s_rps = s_reqCount; s_reqCount = 0; s_rpsMs = now; }

            if (canbus::needsRestart() || (now - s_lastOkMs) > 3000) break;   // lost: search again
            uint32_t spent = millis() - t0;
            vTaskDelay(pdMS_TO_TICKS(spent < 100 ? 100 - spent : 2));        // ~10 Hz, always yields
        }
        if (!console::busy()) Serial.println("OBD: ECU lost, reconnecting");
        canbus::stop();
        s_eng = TelemetryData{};
    }
}

void begin() {
    // priority 2 (> loop's 1): it mostly sleeps in twai_receive, so the UI keeps running
    xTaskCreate(task, "obd", 4096, nullptr, 2, nullptr);
}

State    state()          { return s_state; }
uint32_t bitrate()        { return s_bitrate; }
uint16_t requestsPerSec() { return s_rps; }
uint32_t requestId()      { return canbus::requestId(); }

}  // namespace obd
