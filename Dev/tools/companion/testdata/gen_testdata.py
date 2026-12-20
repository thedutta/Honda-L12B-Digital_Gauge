"""Generate synthetic test files for test_parse.mjs (independent of the JS code).

python testdata/gen_testdata.py   (from Dev/tools/companion)

r0001.bin   format 1, 28-byte samples, 10 Hz: 60 s idle (0.8 L/h), 300 s city at 30 km/h
            (2.0 L/h), 240 s cruise at 60 km/h (3.0 L/h); plus a 10-byte torn tail.
r0002.bin   same header but sampleSize 32 (4 unknown trailing bytes per sample), 50 samples.
stream.dat  a raw serial capture: boot log + live line + "BIN n" + bytes(r0002) + "END crc".
live.txt    console lines incl. live lines and noise, for parseLiveLine.
"""
import os, struct, zlib

HERE = os.path.dirname(os.path.abspath(__file__))
S = struct.Struct("<IHHhhhBBBBBBHhHBB")
assert S.size == 28

def sample(t, kmh, fuel, rpm, flags=0b1111):
    return S.pack(t, rpm, round(kmh * 10), 120, -50, 15, 18, 35, 40, 90 + 40, 32 + 40, 0,
                  250, 12, round(fuel * 100), 128 + 2 * 12, flags)

def header(run, size):
    return b"BRR1" + struct.pack("<HHH", 1, size, run) + bytes(6)

def r1():
    out = bytearray(header(1, 28))
    t = 0
    for n, kmh, fuel, rpm in ((600, 0, 0.8, 800), (3000, 30, 2.0, 2000), (2400, 60, 3.0, 2500)):
        for _ in range(n):
            out += sample(t, kmh, fuel, rpm)
            t += 100
    out += b"\x01" * 10  # torn tail
    return bytes(out)

def r2():
    out = bytearray(header(2, 32))
    for i in range(50):
        flags = 0b1111 if i < 40 else 0b0010   # last 10 samples: no CAN
        out += sample(i * 100, 50, 2.5, 2200, flags) + b"\xAA\xBB\xCC\xDD"
    return bytes(out)

if __name__ == "__main__":
    a, b = r1(), r2()
    open(os.path.join(HERE, "r0001.bin"), "wb").write(a)
    open(os.path.join(HERE, "r0002.bin"), "wb").write(b)
    stream = (b"ESP-ROM:esp32c3-api1-20210207\r\nI2C: IMU ok\r\n"
              b"L t=1000 rpm=800 kmh=0 map=35 tps=11.0 load=20.0 ect=90 iat=32 stft=1.6 ltft=-3.1 o2a=0.450 o2b=0.700 adv=12.0 v=14.10 fss=2 mil=0 dtc=0 fuel=0.80 can=1 live=1 lat=0.00 lon=0.01 grade=0.0 gear=0 codes=-\n"
              b"OBD: ECU found\nBIN " + str(len(b)).encode() + b"\n" + b +
              b"END " + ("%08x" % (zlib.crc32(b) & 0xFFFFFFFF)).encode() + b"\n" +
              b'{"brio":1,"fw":"0.1.0-dev","runs":2,"freeKB":1180,"recording":false,"run":2,"fsOk":true}\n')
    open(os.path.join(HERE, "stream.dat"), "wb").write(stream)
    live = "\n".join([
        "OBD: ECU found @ 500000 bps via 0x7DF",
        "L t=1000 rpm=812 kmh=0 map=36 tps=11.4 load=21.6 ect=88 iat=34 stft=2.3 ltft=-7.8 o2a=0.115 o2b=0.690 adv=10.5 v=14.21 fss=2 mil=0 dtc=0 fuel=0.82 can=1 live=1 lat=0.01 lon=-0.02 grade=0.3 gear=0 baro=- codes=-",
        "L t=1200 rpm=0 kmh=0 map=0 tps=0.0 load=0.0 ect=0 iat=0 stft=0.0 ltft=0.0 o2a=0.000 o2b=0.000 adv=0.0 v=0.00 fss=0 mil=0 dtc=0 fuel=0.00 can=0 live=0 lat=0.00 lon=0.00 grade=0.0 gear=0 codes=-",
        "L t=1400 rpm=2950 kmh=62 map=55 tps=24.7 load=48.2 ect=92 iat=36 stft=-1.6 ltft=-7.0 o2a=0.780 o2b=0.650 adv=28.0 v=14.05 fss=2 mil=1 dtc=2 fuel=3.10 can=1 live=1 lat=0.12 lon=0.05 grade=-1.5 gear=4 baro=96.4 codes=P0171,P0420",
        "OK live on",
    ]) + "\n"
    open(os.path.join(HERE, "live.txt"), "w", newline="\n").write(live)
    print("wrote r0001.bin r0002.bin stream.dat live.txt; crc r0002 = %08x" % (zlib.crc32(b) & 0xFFFFFFFF))
