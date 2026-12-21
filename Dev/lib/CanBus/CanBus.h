// ─────────────────────────────────────────────────────────────────────────────
//  CanBus — ESP32-C3 native TWAI (CAN) wrapper.
//
//  Phase 1 (this file's focus): the discovery/diagnostic tool you run on the car
//  to answer "CAN or K-line? which bitrate? which PIDs?" without a scanner:
//    • LISTEN_ONLY sniffer  — zero bus disturbance, logs every frame + unique IDs
//    • supported-PID scan   — active Mode 01 PID 00/20/40 enumeration
//    • serial console        — drive it all over USB-CDC while parked
//
//  Phase 2 (later) reuses begin(Mode::Normal) + the request/response helpers for
//  the live Mode 01 polling scheduler.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <Arduino.h>
#include <stdint.h>

namespace canbus {

enum class Mode { ListenOnly, Normal };

// Install + start the TWAI driver on the configured pins with an accept-all
// filter. bitrate: 500000 or 250000. Returns false if the driver won't install.
// obdOnly: hardware filter that only accepts OBD replies 0x7E8–0x7EF (live poller),
// so the car's broadcast traffic never reaches the CPU.
bool begin(Mode mode, uint32_t bitrate = 500000, bool obdOnly = false);

// Stop + uninstall (safe to call when not running).
void stop();

// Convenience: stop() then begin() with new settings.
bool reconfigure(Mode mode, uint32_t bitrate, bool obdOnly = false);

// True once begin() has succeeded.
bool isRunning();

// ── Phase 1 diagnostics ──────────────────────────────────────────────────────

// Drain all pending RX frames, printing each as "ID DLC  b0 b1 .. bn" and
// maintaining a unique-ID activity table. Call frequently (from a task/loop).
// Returns the number of frames processed this call.
int sniffPoll(Stream& out);

// Print the unique-ID table seen so far (id, count, last payload, Hz estimate).
void printIdTable(Stream& out);

// Active supported-PID enumeration. Requires Normal mode (will report if you're
// in ListenOnly). Sends Mode 01 PID 0x00/0x20/0x40/0x60/0x80 support requests,
// waits for 0x7E8 replies, and prints the exact list of PIDs this ECU answers.
void enumerateSupportedPids(Stream& out);

// Interactive one-line command handler for USB-CDC. Recognises:
//   sniff | table | 500k | 250k | listen | normal | pids | help
// Call once per loop; it reads a line if one is available (non-blocking).
void serviceConsole(Stream& io);

// ── Low-level request/response (shared with Phase 2) ─────────────────────────

// Request ID: 0x7DF functional (default) or 0x7E0 physical (engine ECU). Some
// Hondas are reported to ignore functional requests; the poller falls back.
void setRequestId(uint32_t id);
void setSingleShot(bool on);
// Receive error counter (0 when stopped). High = we decode the bus badly, and while
// error-active (< 128) every bad frame we see we also destroy for the car's ECUs.
uint32_t rxErrors();   // default on; the poller turns it off once an ECU has answered
// One-line driver health: bus state, error counters, rx/tx counts. "" when stopped.
void statusLine(char* out, size_t n);
uint32_t requestId();

// Raw 8-byte frame send / receive (ISO-TP flow control + multi-frame replies).
bool sendFrame(uint32_t id, const uint8_t* data8);
int  receiveFrame(uint32_t* id, uint8_t* data8, uint32_t timeoutMs);

// Send a single-frame OBD-II request: mode + optional pid.
bool sendObdRequest(uint8_t mode, uint8_t pid, bool hasPid = true);

// Wait up to timeoutMs for an OBD response (0x7E8..0x7EF) matching mode|0x40.
// On success fills up to 8 payload bytes into buf and returns the byte count.
int receiveObdResponse(uint8_t expectMode, uint8_t expectPid,
                       uint8_t* buf, uint32_t timeoutMs = 100);

// Count frames received within ms (any ID), draining the queue. In ListenOnly this
// is a zero-risk bitrate probe: a wrong bitrate receives nothing and sends nothing.
int countTraffic(uint32_t ms);
// Same, also listing up to `max` distinct IDs heard (for diagnostics).
int countTrafficIds(uint32_t ms, uint32_t* ids, int max, int* nIds);

// True if the controller has gone bus-off / is not running (caller should restart).
bool needsRestart();

}  // namespace canbus
