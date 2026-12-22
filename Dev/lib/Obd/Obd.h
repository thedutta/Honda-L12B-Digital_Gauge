// ─────────────────────────────────────────────────────────────────────────────
//  Obd — live OBD-II Mode 01 poller (ISO 15765-4 CAN, 11-bit, 0x7DF → 0x7E8).
//
//  Runs as its own FreeRTOS task so a slow ECU reply never stalls the screen.
//
//  Connect sequence (plug-and-play, safe on an unknown bus):
//   1. Try the bitrate that worked last time (NVS), else 500 k then 250 k.
//   2. LISTEN-ONLY first: if the bus carries traffic at that bitrate we know it's
//      right without transmitting a single bit (a wrong bitrate is silent and harmless).
//   3. Otherwise ask the ECU (Mode 01 PID 00). A reply confirms the bitrate.
//   4. Read the supported-PID bitmaps (00/20/40) and poll only what the ECU has.
//  If replies stop for 1 s → canOk = false (the UI dims, IGNITION OFF note after 1.5 s),
//  and the task reconnects with back-off. Bus-off → driver restart.
//
//  Schedule (one PID per request, ~10–20 ms each):
//   every cycle  : RPM 0C, speed 0D, MAP 0B, TPS 11, load 04, timing 0E   (~8–10 Hz)
//   every 4th    : STFT 06, LTFT 07, O2 14/15, ECT 05, IAT 0F             (~2 Hz)
//   every ~2 s   : module V 42, fuel system 03, MIL + DTC count 01
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <Arduino.h>

namespace obd {

enum State : uint8_t { OBD_IDLE = 0, OBD_SEARCHING, OBD_LIVE };

void     begin();            // starts the poller task
State    state();
uint32_t bitrate();          // 0 until found
uint16_t requestsPerSec();   // health readout
void     rpmStats(char* out, size_t n);   // console `rpm`: update rate and worst gap of the last second
uint32_t requestId();
void     diag(char* out, size_t n);
// Clear stored fault codes + MIL (OBD Mode 04). Asynchronous: the poller sends it on its next cycle.
enum ClearResult : uint8_t { CLR_NONE = 0, CLR_OK, CLR_REFUSED, CLR_NO_REPLY, CLR_NO_ECU };
void        requestClearDtc();
ClearResult takeClearResult();   // once per request; CLR_NONE while pending   // last search: frames heard, tx ok/fail, replies, bus errors per bitrate        // 0x7DF functional or 0x7E0 physical (whichever the ECU answers)

}  // namespace obd
