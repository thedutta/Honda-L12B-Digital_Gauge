#include "Obd.h"
#include <Preferences.h>
#include "CanBus.h"
#include "Telemetry.h"
#include "Console.h"
#include "config.h"   // stay quiet on USB while a run is being exported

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
static uint32_t s_sent = 0, s_got = 0;
static volatile bool    s_clearReq = false;
static volatile uint8_t s_clearRes = 0;   // obd::ClearResult, taken by main

// Mode 04: clear DTCs and the MIL. Positive reply 0x44; 0x7F 04 <NRC> = refused (often: engine running).
static uint8_t clearDtcs() {
    uint8_t req[8] = { 0x01, 0x04, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55 };
    if (!canbus::sendFrame(canbus::requestId(), req) && !canbus::sendFrame(canbus::requestId(), req)) return CLR_NO_REPLY;
    uint32_t deadline = millis() + 1000, id;
    uint8_t f[8];
    while ((int32_t)(deadline - millis()) > 0) {
        if (canbus::receiveFrame(&id, f, 50) <= 0) continue;
        bool ecu = (id >= 0x7E8 && id <= 0x7EF) || (id & 0x1FFFFF00u) == 0x18DAF100u;
        if (!ecu) continue;
        if (f[1] == 0x44) return CLR_OK;
        if (f[1] == 0x7F && f[2] == 0x04) {
            if (f[3] == 0x78) { deadline = millis() + 2000; continue; }   // "response pending"
            return CLR_REFUSED;
        }
    }
    return CLR_NO_REPLY;
}   // requests / replies since the last connect

// rpm timing, for the console `rpm` command: how fresh the rev bar's input is
static uint32_t s_rpmN = 0, s_rpmLastMs = 0, s_rpmGapMax = 0, s_rpmHz = 0, s_rpmGapShown = 0, s_rpmWinMs = 0;
static uint32_t s_cycMax = 0, s_cycShown = 0, s_missN = 0, s_missShown = 0;
static uint8_t  s_miss[0x60];                           // misses in a row per PID; 6 drops it until reconnect
static void dropPid(uint8_t pid) {
    int bank = (pid - 1) / 32; if (pid == 0 || bank > 2) return;
    s_supported[bank] &= ~(1u << (31 - ((pid - 1) % 32)));
}
static void publish() {                                  // every reading goes out the moment it lands
    uint32_t now = millis();
    bool fresh = (now - s_lastOkMs) < 1000;
    if (fresh) Telemetry.writeEngine(s_eng);
    Telemetry.setCanStatus(fresh, s_lastOkMs);
}
// One request every kReqGapMs at most (~60/s): every other one is rpm, so rpm lands ~30 times a second
// (readings <= ~33 ms apart) and the gauge stays a small share of the CAN traffic (uncapped: 450/s).
static const uint32_t kReqGapMs = 16;
static uint32_t s_lastReqMs = 0;
static bool ask(uint8_t pid) {
    if (!supported(pid)) return false;
    uint8_t b[8];
    uint32_t since = millis() - s_lastReqMs;
    if (since < kReqGapMs) vTaskDelay(pdMS_TO_TICKS(kReqGapMs - since));
    s_lastReqMs = millis();
    if (!canbus::sendObdRequest(0x01, pid)) return false;
    s_reqCount++; s_sent++;
    int n = canbus::receiveObdResponse(0x01, pid, b, 35);   // the Brio answers in ~5-15 ms
    if (n < 4 && pid == 0x0C) {                          // rpm lost arbitration: one quick retry
        if (canbus::sendObdRequest(0x01, pid)) n = canbus::receiveObdResponse(0x01, pid, b, 35);
    }
    if (n < 4) {
        s_missN++;
        if (pid < sizeof(s_miss) && ++s_miss[pid] >= 6 && pid != 0x0C) dropPid(pid);   // never answers: stop asking
        return false;
    }
    if (pid < sizeof(s_miss)) s_miss[pid] = 0;
    s_got++;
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
        case 0x0C: {
            s_eng.rpm = (256 * A + B) / 4.0f;
            uint32_t t = millis();
            if (s_rpmLastMs && t - s_rpmLastMs > s_rpmGapMax) s_rpmGapMax = t - s_rpmLastMs;
            s_rpmLastMs = t; s_rpmN++;
            break; }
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
        if (canbus::receiveFrame(&id, f, 50) <= 0) continue;
        bool ecu11 = id >= 0x7E8 && id <= 0x7EF, ecu29 = (id & 0x1FFFFF00u) == 0x18DAF100u;   // 29-bit: 18DA F1 <ecu>
        if (!ecu11 && !ecu29) continue;
        uint8_t pci = f[0] >> 4;
        if (len < 0 && pci == 0) {                       // single frame
            len = f[0] & 0x0F; if (len > 7) return;
            memcpy(msg, f + 1, len); got = len;
        } else if (len < 0 && pci == 1) {                // first frame
            len = ((f[0] & 0x0F) << 8) | f[1]; if (len > (int)sizeof(msg)) len = sizeof(msg);
            memcpy(msg, f + 2, 6); got = 6;
            uint8_t fc[8] = { 0x30, 0x00, 0x00, 0x55, 0x55, 0x55, 0x55, 0x55 };   // continue, no block limit, no gap
            canbus::sendFrame(ecu29 ? (0x18DA00F1u | ((id & 0xFF) << 8)) : id - 8, fc);   // flow control back to that ECU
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

void diag(char* out, size_t n);
// What the last search saw, per bitrate, for the "can" console command / boot log.
struct Probe { uint32_t br; int heard; int txOk; int txFail; int replies; char bus[140]; };
static Probe s_probe[2];
static int s_rxLowPct = -1;
static uint32_t s_heardIds[12]; static int s_nHeard = 0;
static int s_noReplyBr = 0;
static bool s_badBus = false;
static uint32_t s_dbgMs = 0;   // receive errors piled up: wiring/ground fault, stay off the bus a while
static uint32_t s_prefAddr = 0x7DF;   // request address that answered last time (NVS "ra")    // last search heard traffic but no ECU answered any address   // CAN RX pin with the driver stopped: idle bus = high (0 % low)
static uint32_t s_attempts = 0;

// Find the bitrate and confirm an ECU answers. Listen-only first: zero bus risk.
static bool connect(uint32_t preferred) {
    uint32_t order[2] = { preferred, preferred == 250000 ? 500000u : 250000u };
    s_attempts++;
    s_noReplyBr = 0;
    canbus::stop();
    pinMode(PIN_CAN_RX, INPUT);                          // raw look at the transceiver's RX output
    int low = 0;
    for (int k = 0; k < 2000; k++) { if (!digitalRead(PIN_CAN_RX)) low++; delayMicroseconds(25); }
    s_rxLowPct = low / 20;
    for (int i = 0; i < 2; i++) { s_probe[i] = Probe{}; s_probe[i].br = order[i]; }
    for (int i = 0; i < 2; i++) {                        // passive probe
        if (!canbus::begin(canbus::Mode::ListenOnly, order[i])) { snprintf(s_probe[i].bus, sizeof(s_probe[i].bus), "driver install failed"); continue; }
        s_probe[i].heard = canbus::countTrafficIds(300, s_heardIds, 12, &s_nHeard);
        canbus::statusLine(s_probe[i].bus, sizeof(s_probe[i].bus));
        if (s_probe[i].heard >= 3) {
            if (canbus::reconfigure(canbus::Mode::Normal, order[i], true)) { s_bitrate = order[i]; break; }
        }
    }
    // Request addresses to try: 11-bit functional / physical, then 29-bit functional / physical
    // (many Hondas answer only on 29-bit 0x18DB33F1 -> 0x18DAF110).
    uint32_t kAddr[4] = { 0x7DF, 0x7E0, 0x18DB33F1, 0x18DA10F1 };
    for (int t = 1; t < 4; t++) if (kAddr[t] == s_prefAddr) { kAddr[t] = kAddr[0]; kAddr[0] = s_prefAddr; }   // last good first
    uint8_t b[8];
    if (s_bitrate == 0) {                                // quiet bus: ask, preferred bitrate first
        for (int i = 0; i < 2 && s_bitrate == 0; i++) {
            for (int t = 0; t < 4 && s_bitrate == 0; t++) {
                canbus::setRequestId(kAddr[t]);
                if (!canbus::begin(canbus::Mode::Normal, order[i], true)) continue;
                for (int r = 0; r < 2 && s_bitrate == 0; r++) {
                    bool tx = canbus::sendObdRequest(0x01, 0x00);
                    if (tx) s_probe[i].txOk++; else s_probe[i].txFail++;
                    if (tx && canbus::receiveObdResponse(0x01, 0x00, b, 150) >= 7) { s_probe[i].replies++; s_bitrate = order[i]; }
                }
            }
            vTaskDelay(pdMS_TO_TICKS(20));               // let the error counters settle
            canbus::statusLine(s_probe[i].bus, sizeof(s_probe[i].bus));
            if (s_bitrate == 0) canbus::stop();
        }
        if (s_bitrate == 0) return false;
    } else {                                             // bitrate known from traffic: find the address that answers
        bool found = false;
        int pi = s_probe[0].br == s_bitrate ? 0 : 1;
        for (int t = 0; t < 4 && !found; t++) {
            canbus::setRequestId(kAddr[t]);
            if (!canbus::reconfigure(canbus::Mode::Normal, s_bitrate, true)) continue;
            for (int r = 0; r < 3 && !found; r++) {
                bool tx = canbus::sendObdRequest(0x01, 0x00);
                if (tx) s_probe[pi].txOk++; else s_probe[pi].txFail++;
                if (tx && canbus::receiveObdResponse(0x01, 0x00, b, 150) >= 7) { s_probe[pi].replies++; found = true; }
            }
        }
        canbus::statusLine(s_probe[pi].bus, sizeof(s_probe[pi].bus));
        if (!found) { canbus::stop(); s_bitrate = 0; s_noReplyBr = 1; return false; }   // traffic, but no ECU answers
    }
    memset(s_miss, 0, sizeof(s_miss));                  // a fresh connection asks every PID again
    s_supported[0] = readBitmap(0x00);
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
        s_prefAddr = prefs.getUInt("ra", 0x7DF);
        if (!connect(pref)) {
            if (!console::busy() && (s_badBus || s_attempts <= 3 || s_attempts % 6 == 0)) {
                char b[300]; diag(b, sizeof(b));
                Serial.printf("OBD: no ECU (try %lu) %s\n", (unsigned long)s_attempts, b);
            }
            Telemetry.setCanStatus(false, s_lastOkMs);
            canbus::stop();
            vTaskDelay(pdMS_TO_TICKS(s_badBus ? 15000 : backoff));   // bad bus: back off hard; else ECU booting / ACC only
            s_badBus = false;
            if (backoff < 5000) backoff += 1000;
            continue;
        }
        backoff = 1000;
        if (s_bitrate != pref) prefs.putUInt("br", s_bitrate);
        if (canbus::requestId() != s_prefAddr) prefs.putUInt("ra", canbus::requestId());
        if (!console::busy()) Serial.printf("OBD: ECU found @ %lu bps via 0x%03lX, PIDs %08lX %08lX %08lX\n", (unsigned long)s_bitrate,
                      (unsigned long)canbus::requestId(), (unsigned long)s_supported[0], (unsigned long)s_supported[1], (unsigned long)s_supported[2]);
        s_state = OBD_LIVE;
        s_lastOkMs = millis();
        // stays single-shot: auto-retransmit turned a marginal bus into an error storm (v1.0.10 bring-up)

        // ── poll ──
        static const uint8_t kFast[] = { 0x0C, 0x0D, 0x0B, 0x11, 0x04, 0x0E };
        static const uint8_t kMed[]  = { 0x06, 0x07, 0x14, 0x15, 0x05, 0x0F };
        static const uint8_t kSlow[] = { 0x42, 0x03, 0x01 };
        uint32_t cycle = 0, slowMs = 0, dtcMs = 0;
        bool dtcFirst = true;
        for (;;) {
            uint32_t t0 = millis();
            if (s_clearReq) {
                s_clearReq = false;
                uint8_t r = clearDtcs();
                if (r == CLR_OK) { s_eng.dtcCount = 0; s_eng.mil = false; s_eng.dtcCodes[0] = 0; dtcFirst = true; slowMs = 0; }
                s_clearRes = r;
                s_lastOkMs = millis();
            }
            // rpm goes out between every other request (~30+ Hz for the rev bar); each reading is
            // published as soon as it lands, not at the end of the round
            for (uint8_t p : kFast) { if (p == 0x0C) continue; ask(0x0C); publish(); ask(p); publish(); }
            if ((cycle & 3) == 0) for (uint8_t p : kMed) { ask(0x0C); publish(); ask(p); publish(); }
            if (t0 - slowMs >= 2000) { slowMs = t0; for (uint8_t p : kSlow) { ask(0x0C); publish(); ask(p); publish(); } }
            if (s_eng.dtcCount == 0) s_eng.dtcCodes[0] = 0;
            else if (dtcFirst || t0 - dtcMs >= 30000) { dtcMs = t0; dtcFirst = false; readDtcs(); }
            cycle++;

            uint32_t now = millis();
            bool fresh = (now - s_lastOkMs) < 1000;
            if (fresh) Telemetry.writeEngine(s_eng);
            Telemetry.setCanStatus(fresh, s_lastOkMs);
            if (now - s_rpsMs >= 1000) { s_rps = s_reqCount; s_reqCount = 0; s_rpsMs = now; }
            if (now - t0 > s_cycMax) s_cycMax = now - t0;
            if (now - s_rpmWinMs >= 1000) {
                s_rpmHz = s_rpmN; s_rpmN = 0; s_rpmGapShown = s_rpmGapMax; s_rpmGapMax = 0;
                s_cycShown = s_cycMax; s_cycMax = 0; s_missShown = s_missN; s_missN = 0; s_rpmWinMs = now;
            }

            if (canbus::needsRestart() || (now - s_lastOkMs) > 3000) break;   // lost: search again
            vTaskDelay(1);                                   // back to back; one tick so other tasks run
        }
        if (s_badBus) {
            if (!console::busy()) Serial.println("OBD: receive errors >= 64 - bad signal (ground/wiring?), off the bus 15 s");
            canbus::stop(); s_eng = TelemetryData{}; s_sent = s_got = 0;
            vTaskDelay(pdMS_TO_TICKS(15000)); s_badBus = false;
            continue;
        }
        if (!console::busy()) {
            Serial.printf("OBD: lost after %lu ms without a reply%s\n", (unsigned long)(millis() - s_lastOkMs),
                          canbus::needsRestart() ? " (bus-off)" : "");
            char st[160]; canbus::statusLine(st, sizeof(st));
            char ids[100]; size_t o = 0; ids[0] = 0;
            for (int k = 0; k < s_nHeard && o < sizeof(ids); k++) o += snprintf(ids + o, sizeof(ids) - o, "%03lX ", (unsigned long)s_heardIds[k]);
            Serial.printf("OBD: ECU lost, reconnecting (replies %lu/%lu | %s | heard %s)\n",
                          (unsigned long)s_got, (unsigned long)s_sent, st, ids);
        }
        s_sent = s_got = 0;
        canbus::setSingleShot(true);
        canbus::stop();
        s_eng = TelemetryData{};
    }
}

void begin() {
    // priority 2 (> loop's 1): it mostly sleeps in twai_receive, so the UI keeps running
    xTaskCreate(task, "obd", 4096, nullptr, 2, nullptr);
}

void diag(char* out, size_t n) {
    size_t o = snprintf(out, n, "rxLow %d%% %s", s_rxLowPct, s_noReplyBr ? "TRAFFIC-BUT-NO-REPLY " : "");
    if (s_nHeard) {
        o += snprintf(out + o, n - o, "heard ");
        for (int k = 0; k < s_nHeard && o < n; k++) o += snprintf(out + o, n - o, "%03lX ", (unsigned long)s_heardIds[k]);
    }
    for (int i = 0; i < 2 && o < n; i++)
        o += snprintf(out + o, n - o, "%s[%luk heard %d tx %d/%d fail replies %d | %s]", i ? " " : "",
                      (unsigned long)(s_probe[i].br / 1000), s_probe[i].heard, s_probe[i].txOk, s_probe[i].txFail,
                      s_probe[i].replies, s_probe[i].bus);
}

void requestClearDtc() {
    if (s_state != OBD_LIVE) { s_clearRes = CLR_NO_ECU; return; }
    s_clearReq = true;
}
ClearResult takeClearResult() { uint8_t r = s_clearRes; s_clearRes = CLR_NONE; return (ClearResult)r; }

State    state()          { return s_state; }
uint32_t bitrate()        { return s_bitrate; }
void rpmStats(char* out, size_t n) {
    snprintf(out, n, "RPM %lu Hz, longest gap %lu ms, slowest round %lu ms, misses %lu/s, %lu req/s",
             (unsigned long)s_rpmHz, (unsigned long)s_rpmGapShown, (unsigned long)s_cycShown,
             (unsigned long)s_missShown, (unsigned long)s_rps);
}
uint16_t requestsPerSec() { return s_rps; }
uint32_t requestId()      { return canbus::requestId(); }

}  // namespace obd
