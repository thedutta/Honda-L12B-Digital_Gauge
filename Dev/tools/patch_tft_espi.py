# PlatformIO pre-build script: fixes TFT_eSPI on ESP32-C3 with Arduino core 2.0.x.
#
# The bug: TFT_eSPI uses SPI_PORT = SPI2_HOST (= 1 on the C3). This IDF's soc.h has
#     #define REG_SPI_BASE(i) (((i)==2) ? DR_REG_SPI2_BASE : 0)
# so REG_SPI_BASE(1) is 0, every SPI register pointer is null, and the first
# tft.init() write panics ("Store access fault", MTVAL 0x10), which boot-loops
# the gauge. TFT_eSPI only defines its own fix when REG_SPI_BASE is MISSING;
# this script makes it always override. The C3 has one general SPI block (SPI2).
# Idempotent; re-applied after every library reinstall or clean.
Import("env")
import os, glob

MARK = "/* brio: REG_SPI_BASE forced */"
OLD  = "  #ifndef REG_SPI_BASE\n    #define REG_SPI_BASE(i) DR_REG_SPI2_BASE\n  #endif"
NEW  = "  " + MARK + "\n  #undef REG_SPI_BASE\n  #define REG_SPI_BASE(i) DR_REG_SPI2_BASE"

libdeps = os.path.join(env.subst("$PROJECT_LIBDEPS_DIR"), env.subst("$PIOENV"))
for h in glob.glob(os.path.join(libdeps, "TFT_eSPI", "Processors", "TFT_eSPI_ESP32_C3.h")):
    s = open(h, encoding="utf-8").read()
    if MARK in s:
        continue
    if OLD not in s:
        print("patch_tft_espi: pattern not found in %s - check the TFT_eSPI version!" % h)
        env.Exit(1)
    open(h, "w", encoding="utf-8").write(s.replace(OLD, NEW))
    print("patch_tft_espi: patched", h)
