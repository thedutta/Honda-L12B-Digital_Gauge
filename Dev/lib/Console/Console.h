// ─────────────────────────────────────────────────────────────────────────────
//  Console — USB-CDC line protocol for pulling recorded runs off the gauge.
//
//  Host tool: tools/brio_export.py. Protocol (docs/RECORDING.md):
//    hello        → {"brio":1,"fw":"…","runs":N,"freeKB":N,"recording":false,…}
//    ls           → [{"run":N,"bytes":N,"complete":true,"busy":false},…]
//    sum N        → the run's summary JSON text, then a line "END"
//    bin N        → "BIN <len>", <len> raw bytes, "END <crc32 hex>"
//    rm N / rmall → "OK …"           df → {"totalKB":…,"usedKB":…,"freeKB":…,"runs":N}
//    live on|off  → "OK live on"; then every ~200 ms one line
//                   "L t=.. rpm=.. kmh=.. map=.. tps=.. load=.. ect=.. iat=.. stft=.. ltft=..
//                    o2a=.. o2b=.. adv=.. v=.. fss=.. mil=.. dtc=.. fuel=.. can=.. live=..
//                    lat=.. lon=.. grade=.. gear=.. baro=kPa|- codes=P0420,..|-"
//                   (only between replies, never inside a bin transfer; stops when the host closes)
//    settings     → {"settings":[{"key":…,"value":…,"def":…,"min":…,"max":…,"text":…},…],"commits":N}
//    get K        → "OK K <value> <text>"     set K V → "OK set K V" / "ERR range lo..hi"
//    reset K      → back to its default (writes are deferred ~1.5 s, autoon at once)
//    anything else / failures → "ERR <reason>"
//
//  Non-blocking: service() is called every loop. Output is staged and only as
//  many bytes as the USB TX ring has room for are written per call (≤ ~2 KB /
//  ~3 ms), so a long "bin" transfer streams over many loops while the gauge
//  keeps rendering. Nothing ever waits on the host; if it vanishes mid-transfer
//  the transfer is abandoned.
// ─────────────────────────────────────────────────────────────────────────────
#pragma once
#include <stdint.h>

namespace console {

void service(uint32_t nowMs);
bool busy();          // a response / transfer is in flight

}  // namespace console
