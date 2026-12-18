#include "CanBus.h"
#include "config.h"
#include "driver/twai.h"

namespace canbus {

static bool     s_running = false;
static Mode     s_mode    = Mode::ListenOnly;
static uint32_t s_bitrate = 500000;

// ── Unique-ID activity table (for the sniffer) ───────────────────────────────
struct IdEntry {
    uint32_t id;
    uint32_t count;
    uint32_t firstMs;
    uint32_t lastMs;
    uint8_t  dlc;
    uint8_t  last[8];
    bool     used;
};
static constexpr int MAX_IDS = 64;
static IdEntry s_ids[MAX_IDS];

static IdEntry* findOrAdd(uint32_t id) {
    IdEntry* free = nullptr;
    for (int i = 0; i < MAX_IDS; ++i) {
        if (s_ids[i].used && s_ids[i].id == id) return &s_ids[i];
        if (!s_ids[i].used && !free) free = &s_ids[i];
    }
    if (free) {
        free->used = true; free->id = id; free->count = 0;
        free->firstMs = free->lastMs = millis();
    }
    return free;  // nullptr if table full
}

// ── Driver lifecycle ─────────────────────────────────────────────────────────
bool begin(Mode mode, uint32_t bitrate, bool obdOnly) {
    if (s_running) stop();

    twai_mode_t tmode = (mode == Mode::ListenOnly) ? TWAI_MODE_LISTEN_ONLY
                                                   : TWAI_MODE_NORMAL;
    twai_general_config_t g =
        TWAI_GENERAL_CONFIG_DEFAULT((gpio_num_t)PIN_CAN_TX, (gpio_num_t)PIN_CAN_RX, tmode);
    g.rx_queue_len = 64;   // absorb bursts while the task is busy elsewhere
    g.tx_queue_len = 8;

    // These IDF macros are brace-init lists (C99 designated initializers) and
    // can't sit in a C++ ternary — assign via a declaration instead.
    twai_timing_config_t t = TWAI_TIMING_CONFIG_500KBITS();
    if (bitrate == 250000) {
        twai_timing_config_t t250 = TWAI_TIMING_CONFIG_250KBITS();
        t = t250;
    }
    twai_filter_config_t f = TWAI_FILTER_CONFIG_ACCEPT_ALL();
    if (obdOnly) {                           // single filter, 11-bit: ID 0x7E8 with the low 3 bits don't-care
        f.acceptance_code = 0x7E8u << 21;
        f.acceptance_mask = (0x007u << 21) | 0x1FFFFFu;
        f.single_filter = true;
    }

    if (twai_driver_install(&g, &t, &f) != ESP_OK) return false;
    if (twai_start() != ESP_OK) { twai_driver_uninstall(); return false; }

    s_running = true; s_mode = mode; s_bitrate = bitrate;
    return true;
}

void stop() {
    if (!s_running) return;
    twai_stop();
    twai_driver_uninstall();
    s_running = false;
}

bool reconfigure(Mode mode, uint32_t bitrate, bool obdOnly) { stop(); return begin(mode, bitrate, obdOnly); }
bool isRunning() { return s_running; }

// ── Phase 1 sniffer ──────────────────────────────────────────────────────────
int sniffPoll(Stream& out) {
    if (!s_running) return 0;
    int n = 0;
    twai_message_t msg;
    while (twai_receive(&msg, 0) == ESP_OK) {
        ++n;
        IdEntry* e = findOrAdd(msg.identifier);
        if (e) {
            e->count++;
            e->lastMs = millis();
            e->dlc = msg.data_length_code;
            for (int i = 0; i < msg.data_length_code && i < 8; ++i) e->last[i] = msg.data[i];
        }
        out.printf("%03X [%d] ", (unsigned)msg.identifier, msg.data_length_code);
        for (int i = 0; i < msg.data_length_code; ++i) out.printf("%02X ", msg.data[i]);
        out.println();
    }
    return n;
}

void printIdTable(Stream& out) {
    out.println(F("--- unique CAN IDs ---"));
    int shown = 0;
    for (int i = 0; i < MAX_IDS; ++i) {
        IdEntry& e = s_ids[i];
        if (!e.used) continue;
        uint32_t span = e.lastMs - e.firstMs;
        float hz = (span > 0) ? (1000.0f * (e.count - 1) / span) : 0.0f;
        out.printf("  %03X  n=%-6u  %.1f Hz  [", (unsigned)e.id, e.count, hz);
        for (int b = 0; b < e.dlc; ++b) out.printf("%02X ", e.last[b]);
        out.println("]");
        ++shown;
    }
    if (shown == 0) out.println(F("  (none yet — silent bus? try 250k, or the OBD CAN may be quiet-until-queried)"));
    out.printf("  %d unique IDs, mode=%s @ %uk\n",
               shown, s_mode == Mode::ListenOnly ? "listen" : "normal",
               (unsigned)(s_bitrate / 1000));
}

// ── Low-level OBD request/response ───────────────────────────────────────────
static uint32_t s_reqId = 0x7DF;
void setRequestId(uint32_t id) { s_reqId = id; }
uint32_t requestId() { return s_reqId; }

bool sendFrame(uint32_t id, const uint8_t* d) {
    if (!s_running) return false;
    twai_message_t m = {};
    m.identifier = id;
    m.data_length_code = 8;
    for (int i = 0; i < 8; ++i) m.data[i] = d[i];
    m.ss = 1;
    return twai_transmit(&m, pdMS_TO_TICKS(50)) == ESP_OK;
}

int receiveFrame(uint32_t* id, uint8_t* d, uint32_t timeoutMs) {
    if (!s_running) return -1;
    twai_message_t msg;
    if (twai_receive(&msg, pdMS_TO_TICKS(timeoutMs)) != ESP_OK) return 0;
    *id = msg.identifier;
    for (int i = 0; i < 8; ++i) d[i] = i < msg.data_length_code ? msg.data[i] : 0;
    return msg.data_length_code;
}

bool sendObdRequest(uint8_t mode, uint8_t pid, bool hasPid) {
    if (!s_running) return false;
    twai_message_t m = {};
    m.identifier = s_reqId;        // 0x7DF functional, or 0x7E0 physical
    m.extd = 0;                    // 11-bit
    m.data_length_code = 8;
    m.data[0] = hasPid ? 0x02 : 0x01;  // # of additional bytes
    m.data[1] = mode;
    m.data[2] = hasPid ? pid : 0x55;   // 0x55 = ISO padding
    for (int i = 3; i < 8; ++i) m.data[i] = 0x55;
    m.ss = 1;                      // single shot: no endless retransmits onto a silent bus
    return twai_transmit(&m, pdMS_TO_TICKS(50)) == ESP_OK;
}

int receiveObdResponse(uint8_t expectMode, uint8_t expectPid, uint8_t* buf, uint32_t timeoutMs) {
    if (!s_running) return -1;
    uint32_t deadline = millis() + timeoutMs;
    twai_message_t msg;
    while ((int32_t)(deadline - millis()) > 0) {
        uint32_t left = deadline - millis();
        if (twai_receive(&msg, pdMS_TO_TICKS(left)) != ESP_OK) continue;
        // ECU responses arrive on 0x7E8..0x7EF; positive reply = mode | 0x40.
        if (msg.identifier < 0x7E8 || msg.identifier > 0x7EF) continue;
        if (msg.data[1] != (expectMode | 0x40)) continue;
        if (expectPid != 0xFF && msg.data[2] != expectPid) continue;
        int len = msg.data_length_code;
        for (int i = 0; i < len && i < 8; ++i) buf[i] = msg.data[i];
        return len;
    }
    return 0;  // timeout
}

int countTraffic(uint32_t ms) {
    if (!s_running) return 0;
    int n = 0;
    uint32_t deadline = millis() + ms;
    twai_message_t msg;
    while ((int32_t)(deadline - millis()) > 0) {
        if (twai_receive(&msg, pdMS_TO_TICKS(10)) == ESP_OK) n++;
    }
    return n;
}

bool needsRestart() {
    if (!s_running) return true;
    twai_status_info_t st;
    if (twai_get_status_info(&st) != ESP_OK) return true;
    return st.state == TWAI_STATE_BUS_OFF || st.state == TWAI_STATE_STOPPED;
}

// ── Supported-PID enumeration (the "scanner" replacement) ────────────────────
void enumerateSupportedPids(Stream& out) {
    if (!s_running) { out.println(F("CAN not running")); return; }
    if (s_mode != Mode::Normal) {
        out.println(F("PID scan needs Normal mode — run 'normal' first (this ACKs on the bus)."));
        return;
    }
    out.println(F("--- supported Mode 01 PIDs ---"));
    uint8_t buf[8];
    int found = 0;
    // Support bitmaps live at PID 0x00,0x20,0x40,0x60,0x80,0xA0,0xC0.
    for (uint8_t base = 0x00; base <= 0xC0; base += 0x20) {
        if (!sendObdRequest(0x01, base)) { out.println(F("  tx failed")); return; }
        int len = receiveObdResponse(0x01, base, buf, 200);
        if (len <= 0) {
            if (base == 0x00) out.println(F("  no reply to PID 00 — not OBD-II CAN, or wrong bitrate."));
            break;  // no more support ranges
        }
        // buf: [PCI][41][base][A][B][C][D] — 32-bit bitmask, MSB = base+1.
        uint32_t mask = ((uint32_t)buf[3] << 24) | ((uint32_t)buf[4] << 16) |
                        ((uint32_t)buf[5] << 8)  |  (uint32_t)buf[6];
        for (int bit = 0; bit < 32; ++bit) {
            if (mask & (0x80000000u >> bit)) {
                out.printf("  0x%02X supported\n", base + 1 + bit);
                ++found;
            }
        }
        if (!(mask & 0x01)) break;  // LSB set = "next range also supported"
    }
    out.printf("  %d PIDs supported total.\n", found);
}

// ── Non-blocking serial console ──────────────────────────────────────────────
static void handle(const String& cmd, Stream& io) {
    if      (cmd == "sniff")  { io.println(F("sniffing… (frames stream below)")); }
    else if (cmd == "table")  { printIdTable(io); }
    else if (cmd == "500k")   { io.printf("500k: %s\n", reconfigure(s_mode, 500000) ? "ok" : "FAIL"); }
    else if (cmd == "250k")   { io.printf("250k: %s\n", reconfigure(s_mode, 250000) ? "ok" : "FAIL"); }
    else if (cmd == "listen") { io.printf("listen-only: %s\n", reconfigure(Mode::ListenOnly, s_bitrate) ? "ok" : "FAIL"); }
    else if (cmd == "normal") { io.printf("normal (ACKs bus): %s\n", reconfigure(Mode::Normal, s_bitrate) ? "ok" : "FAIL"); }
    else if (cmd == "pids")   { enumerateSupportedPids(io); }
    else if (cmd == "help" || cmd.isEmpty()) {
        io.println(F("cmds: sniff | table | 500k | 250k | listen | normal | pids | help"));
    }
    else io.printf("? %s\n", cmd.c_str());
}

void serviceConsole(Stream& io) {
    static String line;
    while (io.available()) {
        char c = (char)io.read();
        if (c == '\n' || c == '\r') {
            if (line.length() || c == '\n') { line.trim(); handle(line, io); line = ""; }
        } else if (line.length() < 32) {
            line += c;
        }
    }
}

}  // namespace canbus
