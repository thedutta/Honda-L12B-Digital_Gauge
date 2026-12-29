#include "BootLog.h"
#include "Console.h"
#include "CanBus.h"
#include "Insights.h"
#include "Obd.h"
#include "Recorder.h"
#include "RevLed.h"
#include "Sensors.h"
#include "Settings.h"
#include "SettStore.h"
#include "Telemetry.h"
#include <Arduino.h>
#include <LittleFS.h>
#include <stdlib.h>
#include <string.h>

namespace console {

#define CON_LINE_MAX     96
#define CON_CHUNK        512       // file read granularity for "bin"
#define CON_BYTES_PER    2048      // per service() call
#define CON_TIME_PER_US  3000      // per service() call while streaming
#define CON_STALL_MS     5000      // host stopped reading → abandon transfer
#define CON_LIVE_MS      200       // "live on" line period

static char     s_line[CON_LINE_MAX];
static uint8_t  s_lineLen = 0;
static bool     s_lineOverflow = false;

static String   s_out;             // staged text
static size_t   s_outPos = 0;

// "bin" transfer
static File     s_bin;
static bool     s_binActive = false;
static uint32_t s_binRemain = 0;
static uint32_t s_binPos = 0, s_binN = 0, s_binFirst = 0, s_binSS = 0;   // logical byte offset; run layout
static uint32_t s_crc = 0;
static uint8_t  s_chunk[CON_CHUNK];
static size_t   s_chunkLen = 0, s_chunkPos = 0;
static uint32_t s_lastProgressMs = 0;

// "live on|off" stream
static bool     s_live = false;
static uint32_t s_liveLastMs = 0;

// CRC-32/IEEE (reflected 0xEDB88320, init/xorout 0xFFFFFFFF), nibble table.
static const uint32_t kCrcNib[16] = {
    0x00000000, 0x1DB71064, 0x3B6E20C8, 0x26D930AC, 0x76DC4190, 0x6B6B51F4, 0x4DB26158, 0x5005713C,
    0xEDB88320, 0xF00F9344, 0xD6D6A3E8, 0xCB61B38C, 0x9B64C2B0, 0x86D3D2D4, 0xA00AE278, 0xBDBDF21C};
static uint32_t crcUpdate(uint32_t crc, const uint8_t* p, size_t n) {   // crc = running, pre-inverted
    while (n--) {
        crc ^= *p++;
        crc = (crc >> 4) ^ kCrcNib[crc & 0x0F];
        crc = (crc >> 4) ^ kCrcNib[crc & 0x0F];
    }
    return crc;
}

bool busy() { return s_outPos < s_out.length() || s_binActive; }

static void say(const String& line) { s_out += line; s_out += '\n'; }

// While "bin" streams, give USB writes a real timeout. The 2 ms boot setting (main.cpp: never block
// in the car) lets HWCDC decide the host is gone after one slow drain and silently drop the rest,
// which cut downloads short. Back to 2 ms as soon as the transfer ends.
static void binTimeout(bool on) { Serial.setTxTimeoutMs(on ? 250 : 2); }

static void abortTransfer() {
    if (s_bin) s_bin.close();
    if (s_binActive) binTimeout(false);
    s_binActive = false;
    s_chunkLen = s_chunkPos = 0;
    s_out = "";
    s_outPos = 0;
}

// Parse "N" → run number; false on garbage/out of range.
static bool parseRun(const char* arg, uint16_t& run) {
    while (*arg == ' ') arg++;
    if (!*arg) return false;
    char* end;
    long v = strtol(arg, &end, 10);
    while (*end == ' ') end++;
    if (*end || v < 1 || v > REC_MAX_RUN) return false;
    run = (uint16_t)v;
    return true;
}

// ── settings (lib/Settings registry) ──
// settings → {"settings":[{"key":"bright","value":3,"def":3,"min":0,"max":4,"text":"4 / 5"},…],"commits":N}
static void cmdSettings() {
    String o = "{\"settings\":[";
    for (uint8_t id = 0; id < S_COUNT; id++) {
        char b[160];
        snprintf(b, sizeof(b), "%s{\"key\":\"%s\",\"value\":%ld,\"def\":%ld,\"min\":%ld,\"max\":%ld,\"text\":\"%s\"}",
                 id ? "," : "", settings::key(id), (long)settings::value(id), (long)settings::def(id),
                 (long)settings::lo(id), (long)settings::hi(id), settings::valueText(id));
        o += b;
    }
    o += "],\"commits\":" + String(settstore::commits()) + "}";
    say(o);
}
static int settingArg(char*& arg) {          // leading key → id; arg moves past it
    while (*arg == ' ') arg++;
    char* k = arg;
    while (*arg && *arg != ' ') arg++;
    if (*arg) *arg++ = 0;
    return settings::find(k);
}
static void cmdGet(char* arg) {
    int id = settingArg(arg);
    if (id < 0) { say("ERR unknown key (see 'settings')"); return; }
    say("OK " + String(settings::key(id)) + " " + String((long)settings::value(id)) + " " + settings::valueText(id));
}
static void cmdSet(char* arg, bool toDefault) {
    int id = settingArg(arg);
    if (id < 0) { say("ERR unknown key (see 'settings')"); return; }
    long v = settings::def(id);
    if (!toDefault) {
        while (*arg == ' ') arg++;
        char* end;
        v = strtol(arg, &end, 10);
        if (end == arg) { say("ERR set <key> <integer>"); return; }
    }
    if (!settings::setValue(id, (int32_t)v, millis())) {
        char b[48];
        snprintf(b, sizeof(b), "ERR range %ld..%ld", (long)settings::lo(id), (long)settings::hi(id));
        say(b);
        return;
    }
    if (id == S_SLP) settings::setValue(S_SLPSRC, v ? SLP_CONSOLE : SLP_STD, millis());
    say(String(toDefault ? "OK reset " : "OK set ") + settings::key(id) + " " + String(v));
}

static void cmdHello() {
    char b[160];
    snprintf(b, sizeof(b), "{\"brio\":1,\"fw\":\"%s\",\"runs\":%u,\"freeKB\":%lu,\"recording\":%s,\"run\":%u,\"fsOk\":%s}",
             recorder::fwVersion(), (unsigned)recorder::runCount(), (unsigned long)recorder::freeKB(),
             recorder::active() ? "true" : "false", (unsigned)recorder::runNumber(),
             recorder::fsOk() ? "true" : "false");
    say(b);
}

static void cmdLs() {
    const size_t maxRuns = 512;
    RunInfo* runs = (RunInfo*)malloc(sizeof(RunInfo) * maxRuns);
    if (!runs) { say("ERR out of memory"); return; }
    size_t n = recorder::listRuns(runs, maxRuns);
    String o = "[";
    for (size_t i = 0; i < n; i++) {
        char b[80];
        snprintf(b, sizeof(b), "%s{\"run\":%u,\"bytes\":%lu,\"complete\":%s,\"busy\":%s}", i ? "," : "",
                 (unsigned)runs[i].run, (unsigned long)runs[i].bytes, runs[i].complete ? "true" : "false",
                 recorder::runBusy(runs[i].run) ? "true" : "false");
        o += b;
    }
    o += "]";
    free(runs);
    say(o);
}

static void cmdSum(uint16_t run) {
    char p[40];
    recorder::jsonPath(run, p, sizeof(p));
    File f = LittleFS.open(p, "r");
    if (!f) { say("ERR no summary for run " + String(run)); return; }
    String t = f.readString();
    f.close();
    t.trim();
    say(t);
    say("END");
}

static void cmdBin(uint16_t run) {
    if (recorder::runBusy(run)) { say("ERR run " + String(run) + " is recording"); return; }
    char p[40];
    recorder::binPath(run, p, sizeof(p));
    // a wrapped run goes out in time order with its wrap flag cleared: hosts see a plain file
    if (!recorder::runOrder(run, &s_binN, &s_binFirst, &s_binSS)) { say("ERR no run " + String(run)); return; }
    s_bin = LittleFS.open(p, "r");
    if (!s_bin) { say("ERR no run " + String(run)); return; }
    s_binRemain = sizeof(RecHeader) + s_binN * s_binSS;
    s_binPos = 0;
    s_crc = 0xFFFFFFFFu;
    s_chunkLen = s_chunkPos = 0;
    s_binActive = true;
    binTimeout(true);
    say("BIN " + String(s_binRemain));
}

static void cmdRm(uint16_t run) {
    if (recorder::runBusy(run)) { say("ERR run " + String(run) + " is recording"); return; }
    say(recorder::removeRun(run) ? "OK rm " + String(run) : "ERR no run " + String(run));
}

static void cmdDf() {
    char b[120];
    uint32_t total = recorder::totalKB(), avail = recorder::freeKB();
    snprintf(b, sizeof(b), "{\"totalKB\":%lu,\"usedKB\":%lu,\"freeKB\":%lu,\"runs\":%u}", (unsigned long)total,
             (unsigned long)(total > avail ? total - avail : 0), (unsigned long)avail, (unsigned)recorder::runCount());
    say(b);
}

// One compact "L ..." line from the Telemetry snapshot + Insights (fuel L/h).
// Engine values are raw last-polled values; can=0 / live=0 mean they are stale.
static void emitLive(uint32_t nowMs) {
    const TelemetryData d = Telemetry.snapshot();
    const InsightState& is = insights::state();
    char codes[sizeof(d.dtcCodes)];
    size_t k = 0;
    for (; k < sizeof(codes) - 1 && d.dtcCodes[k]; k++) codes[k] = d.dtcCodes[k] == ' ' ? ',' : d.dtcCodes[k];
    codes[k] = 0;
    char baro[12] = "-";
    if (d.baroOk) snprintf(baro, sizeof(baro), "%.1f", d.baroKpa);
    char b[320];
    snprintf(b, sizeof(b),
             "L t=%lu rpm=%d kmh=%d map=%d tps=%.1f load=%.1f ect=%d iat=%d stft=%.1f ltft=%.1f "
             "o2a=%.3f o2b=%.3f adv=%.1f v=%.2f fss=%u mil=%d dtc=%u fuel=%.2f can=%d live=%d "
             "lat=%.2f lon=%.2f grade=%.1f gear=%d baro=%s codes=%s",
             (unsigned long)nowMs, (int)(d.rpm + 0.5f), (int)(d.speedKmh + 0.5f), (int)(d.mapKpa + 0.5f),
             d.throttlePct, d.loadPct, (int)d.coolantC, (int)d.iatC, d.stftPct, d.ltftPct,
             d.o2UpV, d.o2DownV, d.timingAdv, d.batteryV, (unsigned)d.fuelSys, d.mil ? 1 : 0,
             (unsigned)d.dtcCount, is.fuelLph, d.canOk ? 1 : 0, Telemetry.isCanFresh(nowMs) ? 1 : 0,
             d.latG, d.longG, is.gradePct, (int)is.gear, baro, k ? codes : "-");
    say(b);
}

static void dispatch(char* line) {
    // trim
    while (*line == ' ' || *line == '\t') line++;
    size_t n = strlen(line);
    while (n && (line[n - 1] == ' ' || line[n - 1] == '\t')) line[--n] = 0;
    if (!n) return;

    char* arg = strchr(line, ' ');
    if (arg) *arg++ = 0; else arg = line + n;
    uint16_t run = 0;

    if (!strcmp(line, "hello"))      cmdHello();
    else if (!strcmp(line, "ls"))    cmdLs();
    else if (!strcmp(line, "df"))    cmdDf();
    else if (!strcmp(line, "boot"))  { String r; bootlog::report(r); say(r.c_str()); }
    else if (!strcmp(line, "ledtest")) { revled::test(millis()); say("OK ledtest 8s: red green blue white"); }
    else if (!strcmp(line, "help"))  say("OK hello ls sum<N> bin<N> rm<N> rmall df ledtest imu imucal live on|off settings get<key> set<key><v> reset<key>");
    else if (!strcmp(line, "settings")) cmdSettings();
    else if (!strcmp(line, "get"))   cmdGet(arg);
    else if (!strcmp(line, "set"))   cmdSet(arg, false);
    else if (!strcmp(line, "reset")) cmdSet(arg, true);
    else if (!strcmp(line, "live")) {
        while (*arg == ' ') arg++;
        if (!strcmp(arg, "on"))       { s_live = true;  s_liveLastMs = 0; say("OK live on"); }
        else if (!strcmp(arg, "off")) { s_live = false; say("OK live off"); }
        else say("ERR live on|off");
    }
    else if (!strcmp(line, "rpm")) { char b[160]; obd::rpmStats(b, sizeof(b)); say(b); }
    else if (!strcmp(line, "can")) {
        char b[320];
        static const char* kS[] = { "IDLE", "SEARCHING", "LIVE" };
        snprintf(b, sizeof(b), "CAN obd %s br %lu req 0x%03lX rps %u", kS[obd::state() <= 2 ? obd::state() : 0],
                 (unsigned long)obd::bitrate(), (unsigned long)obd::requestId(), obd::requestsPerSec());
        say(b);
        obd::diag(b, sizeof(b)); say(String("CAN probe ") + b);
        canbus::statusLine(b, sizeof(b)); say(String("CAN now ") + b);
    }
    else if (!strcmp(line, "imu")) {
        float a[3], u[3], f[3]; bool lv, fl;
        sensors::imuDebug(a, u, f, &lv, &fl);
        char b[150];
        snprintf(b, sizeof(b), "IMU %.4f %.4f %.4f up %.4f %.4f %.4f fwd %.4f %.4f %.4f lv %d fl %d ok %d",
                 a[0], a[1], a[2], u[0], u[1], u[2], f[0], f[1], f[2], lv, fl, sensors::imuOk());
        say(b);
        float pd, ad, gd, bm; bool rs;
        sensors::pitchDebug(&pd, &rs, &ad, &gd, &bm);
        snprintf(b, sizeof(b), "PITCH %.2f rest %d aDev %.4f gDev %.3f bias %.3f", pd, rs, ad, gd, bm);
        say(b);
    }
    else if (!strcmp(line, "imucal")) {           // imucal ux uy uz fx fy fz
        float v[6]; char* p = arg; int n2 = 0;
        for (; n2 < 6; n2++) { char* e; v[n2] = strtof(p, &e); if (e == p) break; p = e; }
        say(n2 == 6 && sensors::setCalibration(v, v + 3) ? String("OK imucal") : String("ERR imucal ux uy uz fx fy fz"));
    }
    else if (!strcmp(line, "rmall")) {
        int r = recorder::removeAll();
        say(r < 0 ? String("ERR recording in progress") : "OK rmall " + String(r));
    }
    else if (!strcmp(line, "sum") || !strcmp(line, "bin") || !strcmp(line, "rm")) {
        if (!recorder::fsOk())          say("ERR no filesystem");
        else if (!parseRun(arg, run))   say("ERR bad run number");
        else if (line[0] == 's')        cmdSum(run);
        else if (line[0] == 'b')        cmdBin(run);
        else                            cmdRm(run);
    }
    else say("ERR unknown command '" + String(line) + "'");
}

// Push staged text and/or file bytes into the USB TX ring, never more than fits.
static void pump(uint32_t nowMs) {
    if (!busy()) return;
    if (!Serial) {                                    // host gone: drop everything
        abortTransfer();
        return;
    }
    const uint32_t t0 = micros();
    size_t budget = CON_BYTES_PER;
    bool progressed = false;
    while (budget) {
        int room = Serial.availableForWrite();
        if (room <= 0) {
            if (!s_binActive || (uint32_t)(micros() - t0) > CON_TIME_PER_US) break;
            continue;                                 // streaming: spin briefly while the ISR drains
        }
        size_t can = (size_t)room < budget ? (size_t)room : budget;
        size_t sent = 0;

        if (s_outPos < s_out.length()) {              // 1) text first
            size_t n = s_out.length() - s_outPos;
            if (n > can) n = can;
            sent = Serial.write((const uint8_t*)s_out.c_str() + s_outPos, n);
            s_outPos += sent;
            if (s_outPos >= s_out.length()) { s_out = ""; s_outPos = 0; }
        } else if (s_binActive) {                     // 2) then file bytes
            if (s_chunkPos >= s_chunkLen) {
                if (s_binRemain == 0) {               // done → trailer
                    s_bin.close();
                    s_binActive = false;
                    binTimeout(false);
                    char b[24];
                    snprintf(b, sizeof(b), "END %08lx", (unsigned long)(s_crc ^ 0xFFFFFFFFu));
                    say(b);
                    continue;
                }
                size_t want = s_binRemain < CON_CHUNK ? s_binRemain : CON_CHUNK;
                if (s_binPos < sizeof(RecHeader)) {   // the header, then the samples oldest first
                    if (want > sizeof(RecHeader) - s_binPos) want = sizeof(RecHeader) - s_binPos;
                    s_bin.seek(s_binPos);
                    s_chunkLen = s_bin.read(s_chunk, want);
                    for (size_t k = 0; k < s_chunkLen; k++)
                        if (s_binPos + k == offsetof(RecHeader, flags)) s_chunk[k] &= (uint8_t)~REC_H_WRAPPED;
                } else {
                    uint32_t all = s_binN * s_binSS, q = s_binPos - sizeof(RecHeader);
                    uint32_t phys = (q + s_binFirst * s_binSS) % all;
                    if (want > all - phys) want = all - phys;
                    s_bin.seek(sizeof(RecHeader) + phys);
                    s_chunkLen = s_bin.read(s_chunk, want);
                }
                s_binPos += s_chunkLen;
                s_chunkPos = 0;
                if (s_chunkLen == 0) {                // file shrank/vanished: pad would lie, so abort
                    abortTransfer();
                    say("\nERR read failed");
                    return;
                }
                s_crc = crcUpdate(s_crc, s_chunk, s_chunkLen);
                s_binRemain -= s_chunkLen;
            }
            size_t n = s_chunkLen - s_chunkPos;
            if (n > can) n = can;
            sent = Serial.write(s_chunk + s_chunkPos, n);
            s_chunkPos += sent;
        } else {
            break;
        }
        if (sent == 0) break;
        progressed = true;
        budget -= sent < budget ? sent : budget;
        if ((uint32_t)(micros() - t0) > CON_TIME_PER_US) break;
    }
    if (progressed) s_lastProgressMs = nowMs;
    else if (nowMs - s_lastProgressMs > CON_STALL_MS) abortTransfer();   // host stopped reading
}

void service(uint32_t nowMs) {
    if (s_live && !Serial) s_live = false;        // host closed the port: stop streaming
    if (busy()) {                 // one command at a time; input waits in the RX buffer
        pump(nowMs);
        return;
    }
    s_lastProgressMs = nowMs;
    int budget = 64;
    while (budget-- > 0 && Serial.available() > 0) {
        int c = Serial.read();
        if (c < 0) break;
        if (c == '\r') continue;
        if (c == '\n') {
            s_line[s_lineLen] = 0;
            if (s_lineOverflow) say("ERR line too long");
            else dispatch(s_line);
            s_lineLen = 0;
            s_lineOverflow = false;
            if (busy()) break;    // answer this one before reading the next
            continue;
        }
        if (s_lineLen < CON_LINE_MAX - 1) s_line[s_lineLen++] = (char)c;
        else s_lineOverflow = true;
    }
    // Live line only between replies (never inside a "bin" transfer), ~5 Hz.
    if (s_live && !busy() && nowMs - s_liveLastMs >= CON_LIVE_MS) {
        s_liveLastMs = nowMs;
        emitLive(nowMs);
    }
    pump(nowMs);
}

}  // namespace console
