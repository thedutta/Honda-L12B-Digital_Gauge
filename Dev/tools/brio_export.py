#!/usr/bin/env python3
"""
brio_export.py - pull recorded drives off the Brio Gauge over USB.

    python tools/brio_export.py list
    python tools/brio_export.py export                 # every run not yet in ./brio_runs/
    python tools/brio_export.py export 12 13 --out D:/drives
    python tools/brio_export.py export --all
    python tools/brio_export.py delete 12 13
    python tools/brio_export.py --selftest             # no device needed

The gauge is found automatically (each serial port gets a "hello"; the one that
answers with "brio" wins, Espressif USB ports are tried first) or use --port COM7.

For each run it writes, in the output folder:
    rNNNN.json  summary from the gauge + "bin_bytes" + "samples": [ {t, rpm, ...}, ... ]
    rNNNN.csv   the same samples as a spreadsheet
    rNNNN.bin   the raw recording, byte-for-byte (format: docs/RECORDING.md)

Needs: python 3.8+, pyserial (pip install pyserial).
"""
import argparse
import csv
import io
import json
import os
import random
import re
import struct
import sys
import tempfile
import time
import zlib

# ── file format v1 (keep in sync with lib/Recorder/Recorder.h + docs/RECORDING.md) ──
HEADER = struct.Struct("<4sHHH6s")              # magic, version, sampleSize, runNumber, reserved
SAMPLE = struct.Struct("<IHHhhhBBBBBBHhHBB")    # 28 bytes, little-endian
MAGIC = b"BRR1"
assert HEADER.size == 16 and SAMPLE.size == 28

FLAG_CAN, FLAG_IMU, FLAG_LIVE, FLAG_RUN = 0x01, 0x02, 0x04, 0x08
FLAG_GRADE, FLAG_MARK = 0x10, 0x20      # grade valid · lap marker (B tap while recording, fw >= 1.0.6)

COLUMNS = ["t", "rpm", "speed", "latG", "longG", "yawDps", "throttle", "load", "mapKpa",
           "ectC", "iatC", "gear", "engineHp", "gradePct", "fuelLph", "timingDeg",
           "canOk", "imuOk", "live", "running", "gradeOk", "mark"]

ESPRESSIF_VID = 0x303A


class BrioError(Exception):
    pass


def decode_sample(raw):
    (t, rpm, spd10, lat, lon, yaw10, thr, load, mapk, ect40, iat40, gear,
     hp10, grade10, fuel100, timing2, flags) = SAMPLE.unpack(raw)
    return {
        "t": round(t / 1000.0, 3),
        "rpm": rpm,
        "speed": round(spd10 / 10.0, 1),
        "latG": round(lat / 1000.0, 3),
        "longG": round(lon / 1000.0, 3),
        "yawDps": round(yaw10 / 10.0, 1),
        "throttle": thr,
        "load": load,
        "mapKpa": mapk,
        "ectC": ect40 - 40,
        "iatC": iat40 - 40,
        "gear": gear,
        "engineHp": round(hp10 / 10.0, 1),
        "gradePct": round(grade10 / 10.0, 1),
        "fuelLph": round(fuel100 / 100.0, 2),
        "timingDeg": (timing2 - 128) / 2.0,
        "canOk": bool(flags & FLAG_CAN),
        "imuOk": bool(flags & FLAG_IMU),
        "live": bool(flags & FLAG_LIVE),
        "running": bool(flags & FLAG_RUN),
        "gradeOk": bool(flags & FLAG_GRADE),
        "mark": bool(flags & FLAG_MARK),
    }


def encode_sample(s):
    """Inverse of decode_sample (used by the self-test; mirrors Recorder.cpp packSample)."""
    def c(v, lo, hi):
        return max(lo, min(hi, int(round(v))))
    flags = ((FLAG_CAN if s["canOk"] else 0) | (FLAG_IMU if s["imuOk"] else 0) |
             (FLAG_LIVE if s["live"] else 0) | (FLAG_RUN if s["running"] else 0) |
             (FLAG_GRADE if s.get("gradeOk") else 0) | (FLAG_MARK if s.get("mark") else 0))
    return SAMPLE.pack(
        c(s["t"] * 1000, 0, 2**32 - 1), c(s["rpm"], 0, 65535), c(s["speed"] * 10, 0, 65535),
        c(s["latG"] * 1000, -32768, 32767), c(s["longG"] * 1000, -32768, 32767),
        c(s["yawDps"] * 10, -32768, 32767), c(s["throttle"], 0, 255), c(s["load"], 0, 255),
        c(s["mapKpa"], 0, 255), c(s["ectC"] + 40, 0, 255), c(s["iatC"] + 40, 0, 255),
        c(s["gear"], 0, 255), c(s["engineHp"] * 10, 0, 65535), c(s["gradePct"] * 10, -32768, 32767),
        c(s["fuelLph"] * 100, 0, 65535), c(s["timingDeg"] * 2 + 128, 0, 255), flags)


def decode_bin(data):
    """bytes of rNNNN.bin -> (header dict, [sample dicts]). A torn last sample is dropped."""
    if len(data) < HEADER.size:
        raise BrioError("file too short for a header (%d bytes)" % len(data))
    magic, version, ssize, run, _ = HEADER.unpack_from(data, 0)
    if magic != MAGIC:
        raise BrioError("bad magic %r (not a Brio recording)" % magic)
    if ssize < SAMPLE.size:
        raise BrioError("sample size %d < %d: unsupported format" % (ssize, SAMPLE.size))
    body = data[HEADER.size:]
    n = len(body) // ssize
    samples = [decode_sample(body[i * ssize:i * ssize + SAMPLE.size]) for i in range(n)]
    hdr = {"version": version, "sampleSize": ssize, "run": run,
           "tornBytes": len(body) - n * ssize}
    return hdr, samples


def write_outputs(out_dir, run, summary, data, samples):
    os.makedirs(out_dir, exist_ok=True)
    base = os.path.join(out_dir, "r%04d" % run)
    doc = dict(summary)
    doc["bin_bytes"] = len(data)
    doc["exported_at"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    doc["columns"] = COLUMNS
    doc["samples"] = samples
    with open(base + ".bin", "wb") as f:
        f.write(data)
    with open(base + ".csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLUMNS)
        w.writeheader()
        for s in samples:
            w.writerow({k: (int(v) if isinstance(v, bool) else v) for k, v in s.items()})
    tmp = base + ".json.tmp"
    with open(tmp, "w") as f:                       # json last: its presence marks "exported"
        json.dump(doc, f, indent=1)
    os.replace(tmp, base + ".json")
    return base


def already_exported(out_dir, run, nbytes):
    p = os.path.join(out_dir, "r%04d.json" % run)
    try:
        with open(p) as f:
            return json.load(f).get("bin_bytes") == nbytes
    except (OSError, ValueError):
        return False


# ── device link ──────────────────────────────────────────────────────────────
class Device:
    """Line protocol over a pyserial-like object (see docs/RECORDING.md)."""

    def __init__(self, ser, name="?"):
        self.ser = ser
        self.name = name

    def _readline(self, timeout):
        end = time.time() + timeout
        buf = b""
        while time.time() < end:
            ch = self.ser.read(1)
            if not ch:
                continue
            if ch == b"\n":
                return buf.decode("utf-8", "replace").rstrip("\r")
            buf += ch
        return None

    def _send(self, cmd):
        self.ser.reset_input_buffer()
        self.ser.write(b"\n" + cmd.encode() + b"\n")
        self.ser.flush()

    def _await(self, match, timeout=3.0):
        """Return the first line for which match(line) is true, skipping debug chatter."""
        end = time.time() + timeout
        while time.time() < end:
            line = self._readline(max(0.05, end - time.time()))
            if line is None:
                break
            line = line.strip()
            if line.startswith("ERR"):
                raise BrioError(line)
            if match(line):
                return line
        raise BrioError("gauge did not answer (timeout)")

    def json_cmd(self, cmd, opener):
        self._send(cmd)
        line = self._await(lambda l: l.startswith(opener))
        try:
            return json.loads(line)
        except ValueError:
            raise BrioError("garbled reply to %r: %s" % (cmd, line[:80]))

    def hello(self):
        return self.json_cmd("hello", "{")

    def ls(self):
        return self.json_cmd("ls", "[")

    def df(self):
        return self.json_cmd("df", "{")

    def summary(self, run):
        self._send("sum %d" % run)
        first = self._await(lambda l: l.startswith("{"))
        lines = [first]
        while True:
            l = self._readline(3.0)
            if l is None:
                raise BrioError("summary of run %d cut short" % run)
            if l.strip() == "END":
                break
            lines.append(l)
        try:
            return json.loads("\n".join(lines))
        except ValueError:
            raise BrioError("summary of run %d is not valid JSON" % run)

    def binary(self, run, progress=None):
        self._send("bin %d" % run)
        line = self._await(lambda l: l.startswith("BIN "))
        length = int(line.split()[1])
        data = bytearray()
        last = time.time()
        while len(data) < length:
            chunk = self.ser.read(min(4096, length - len(data)))
            if chunk:
                data += chunk
                last = time.time()
                if progress:
                    progress(len(data), length)
            elif time.time() - last > 5.0:
                raise BrioError("transfer of run %d stalled at %d/%d bytes" % (run, len(data), length))
        trailer = self._await(lambda l: l.startswith("END"), timeout=5.0)
        m = re.match(r"END ([0-9a-fA-F]{8})$", trailer)
        if not m:
            raise BrioError("bad trailer %r" % trailer)
        want = int(m.group(1), 16)
        got = zlib.crc32(bytes(data)) & 0xFFFFFFFF
        if want != got:
            raise BrioError("CRC mismatch on run %d (gauge %08x, received %08x)" % (run, want, got))
        return bytes(data)

    def remove(self, run):
        self._send("rm %d" % run)
        return self._await(lambda l: l.startswith("OK"))


def open_port(name, timeout=0.2):
    import serial
    ser = serial.Serial()
    ser.port = name
    ser.baudrate = 115200
    ser.timeout = timeout
    ser.dtr = False      # ESP32-C3 USB-Serial-JTAG: DTR/RTS toggles can reset the chip
    ser.rts = False
    ser.open()
    return ser


def find_device(port=None):
    try:
        from serial.tools import list_ports
    except ImportError:
        sys.exit("pyserial is missing: pip install pyserial")
    if port:
        candidates = [port]
    else:
        ports = list(list_ports.comports())
        ports.sort(key=lambda p: 0 if p.vid == ESPRESSIF_VID else 1)
        candidates = [p.device for p in ports]
        if not candidates:
            raise BrioError("no serial ports found - is the gauge plugged in (USB-C on the SuperMini)?")
    tried = []
    for name in candidates:
        try:
            ser = open_port(name)
        except Exception as e:  # busy / permission
            tried.append("%s (%s)" % (name, str(e).split(":")[0]))
            continue
        dev = Device(ser, name)
        for _ in range(2):      # first hello may collide with boot chatter
            try:
                h = dev.hello()
                if h.get("brio"):
                    return dev, h
            except BrioError:
                pass
        ser.close()
        tried.append(name)
    hint = " (close any serial monitor that holds the port)" if tried else ""
    raise BrioError("no Brio gauge answered on: %s%s" % (", ".join(tried) or "-", hint))


# ── commands ─────────────────────────────────────────────────────────────────
def cmd_list(dev, hello, args):
    runs = dev.ls()
    print("Gauge on %s  fw %s  %d run(s)  %d KB free%s" % (
        dev.name, hello.get("fw"), len(runs), hello.get("freeKB", 0),
        "  [RECORDING run %d]" % hello.get("run", 0) if hello.get("recording") else ""))
    if not runs:
        return 0
    print("  run     bytes  duration  state      local")
    for r in runs:
        dur = "%6.0fs" % ((r["bytes"] - HEADER.size) / SAMPLE.size / 10.0) if r["bytes"] >= HEADER.size else "     -"
        state = "recording" if r.get("busy") else ("complete" if r["complete"] else "incomplete")
        local = "exported" if already_exported(args.out, r["run"], r["bytes"]) else ""
        print("  %4d  %8d  %s  %-10s %s" % (r["run"], r["bytes"], dur, state, local))
    return 0


def export_one(dev, run, out_dir):
    try:
        summary = dev.summary(run)
    except BrioError as e:
        print("    (no summary: %s - exporting samples only)" % e)
        summary = {"run": run}

    def progress(done, total):
        sys.stdout.write("\r    %d / %d bytes" % (done, total))
        sys.stdout.flush()

    data = None
    for attempt in (1, 2):
        try:
            data = dev.binary(run, progress)
            break
        except BrioError as e:
            sys.stdout.write("\n")
            if attempt == 2:
                raise
            print("    %s - retrying once" % e)
            time.sleep(0.3)
    sys.stdout.write("\n")
    hdr, samples = decode_bin(data)
    if hdr["run"] != run:
        print("    warning: file header says run %d" % hdr["run"])
    base = write_outputs(out_dir, run, summary, data, samples)
    print("    %d samples (%.0f s) -> %s.json / .csv" % (
        len(samples), samples[-1]["t"] if samples else 0, base))


def cmd_export(dev, hello, args):
    runs = dev.ls()
    by_num = {r["run"]: r for r in runs}
    if args.runs:
        wanted = args.runs
        missing = [n for n in wanted if n not in by_num]
        if missing:
            print("Not on the gauge: %s" % ", ".join(map(str, missing)))
        wanted = [n for n in wanted if n in by_num]
    elif args.all:
        wanted = sorted(by_num)
    else:
        wanted = [n for n in sorted(by_num) if not already_exported(args.out, n, by_num[n]["bytes"])]
    busy = [n for n in wanted if by_num[n].get("busy")]
    for n in busy:
        print("Run %d is still recording - stop it on the gauge first; skipped." % n)
    wanted = [n for n in wanted if n not in busy]
    if not wanted:
        print("Nothing to export (everything on the gauge is already in %s)." % os.path.abspath(args.out))
        return 0
    failed = []
    for n in wanted:
        print("Run %d (%d bytes)%s" % (n, by_num[n]["bytes"], "" if by_num[n]["complete"] else " [incomplete]"))
        try:
            export_one(dev, n, args.out)
        except BrioError as e:
            print("    FAILED: %s" % e)
            failed.append(n)
    print("Exported %d run(s) to %s%s" % (len(wanted) - len(failed), os.path.abspath(args.out),
                                         ("; failed: %s" % ", ".join(map(str, failed))) if failed else ""))
    return 1 if failed else 0


def cmd_delete(dev, hello, args):
    if not args.runs:
        print("delete: give run numbers, e.g. delete 3 4")
        return 2
    rc = 0
    for n in args.runs:
        try:
            dev.remove(n)
            print("Deleted run %d" % n)
        except BrioError as e:
            print("Run %d: %s" % (n, e))
            rc = 1
    return rc


# ── self-test (no device) ────────────────────────────────────────────────────
def _fw_crc_table():
    """The nibble CRC table from lib/Console/Console.cpp, if the source is next to us."""
    src = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib", "Console", "Console.cpp")
    try:
        text = open(src).read()
    except OSError:
        return None
    m = re.search(r"kCrcNib\[16\]\s*=\s*\{([^}]*)\}", text)
    return [int(x, 16) for x in re.findall(r"0x[0-9A-Fa-f]+", m.group(1))] if m else None


def _nibble_crc(table, data):
    crc = 0xFFFFFFFF
    for b in data:
        crc ^= b
        crc = (crc >> 4) ^ table[crc & 0xF]
        crc = (crc >> 4) ^ table[crc & 0xF]
    return crc ^ 0xFFFFFFFF


class _FakeGauge:
    """In-memory pyserial stand-in speaking the console protocol. The first 'bin'
    transfer of each run is corrupted to exercise the CRC retry path."""

    def __init__(self, files):
        self.files = files            # run -> (bin bytes, summary text)
        self.rx = bytearray()
        self.tx = bytearray()
        self.corrupted = set()

    def reset_input_buffer(self):
        self.rx.clear()

    def flush(self):
        pass

    def read(self, n):
        out = bytes(self.rx[:n])
        del self.rx[:n]
        return out

    def write(self, b):
        self.tx += b
        while b"\n" in self.tx:
            line, _, rest = bytes(self.tx).partition(b"\n")
            self.tx = bytearray(rest)
            self._handle(line.decode().strip())

    def _say(self, s):
        self.rx += s.encode() + b"\n"

    def _handle(self, line):
        if not line:
            return
        parts = line.split()
        cmd, arg = parts[0], (int(parts[1]) if len(parts) > 1 else None)
        self._say("OBD: some debug chatter")          # interleaved noise must be skipped
        if cmd == "hello":
            self._say(json.dumps({"brio": 1, "fw": "test", "runs": len(self.files), "freeKB": 1000,
                                  "recording": False, "run": 0}))
        elif cmd == "ls":
            self._say(json.dumps([{"run": r, "bytes": len(b), "complete": True, "busy": False}
                                  for r, (b, _) in sorted(self.files.items())]))
        elif cmd == "sum" and arg in self.files:
            self.rx += self.files[arg][1].encode()
            self._say("END")
        elif cmd == "bin" and arg in self.files:
            data = self.files[arg][0]
            crc = zlib.crc32(data) & 0xFFFFFFFF
            sent = data
            if arg not in self.corrupted:
                self.corrupted.add(arg)
                sent = bytearray(data)
                sent[len(sent) // 2] ^= 0x5A
                sent = bytes(sent)
            self._say("BIN %d" % len(data))
            self.rx += sent
            self._say("END %08x" % crc)
        elif cmd == "rm" and arg in self.files:
            del self.files[arg]
            self._say("OK rm %d" % arg)
        else:
            self._say("ERR unknown")


def selftest():
    rnd = random.Random(1234)
    ok = True

    def check(cond, what):
        nonlocal ok
        print("  [%s] %s" % ("PASS" if cond else "FAIL", what))
        ok = ok and cond

    # 1. encode -> bin -> decode round trip, within quantisation
    samples = []
    for i in range(600):
        samples.append({
            "t": i * 0.1, "rpm": rnd.randint(0, 7000), "speed": round(rnd.uniform(0, 160), 1),
            "latG": round(rnd.uniform(-1.2, 1.2), 3), "longG": round(rnd.uniform(-1, 0.6), 3),
            "yawDps": round(rnd.uniform(-60, 60), 1), "throttle": rnd.randint(0, 100),
            "load": rnd.randint(0, 100), "mapKpa": rnd.randint(20, 105), "ectC": rnd.randint(-20, 120),
            "iatC": rnd.randint(-10, 70), "gear": rnd.randint(0, 5),
            "engineHp": round(rnd.uniform(0, 90), 1), "gradePct": round(rnd.uniform(-15, 15), 1),
            "fuelLph": round(rnd.uniform(0, 12), 2), "timingDeg": rnd.randint(-20, 90) / 2.0,
            "canOk": rnd.random() > 0.1, "imuOk": rnd.random() > 0.1, "live": rnd.random() > 0.2,
            "running": rnd.random() > 0.2, "gradeOk": rnd.random() > 0.3, "mark": rnd.random() > 0.95})
    data = HEADER.pack(MAGIC, 1, SAMPLE.size, 42, b"\0" * 6) + b"".join(encode_sample(s) for s in samples)
    hdr, back = decode_bin(data + b"\x01\x02\x03")    # + a torn tail
    check(hdr["run"] == 42 and hdr["version"] == 1 and hdr["sampleSize"] == 28, "header decodes")
    check(hdr["tornBytes"] == 3 and len(back) == len(samples), "torn last sample is dropped")
    tol = {"t": 0.0011, "speed": 0.051, "latG": 0.0006, "longG": 0.0006, "yawDps": 0.051,
           "engineHp": 0.051, "gradePct": 0.051, "fuelLph": 0.0051, "timingDeg": 0.0}
    bad = 0
    for a, b in zip(samples, back):
        for k in COLUMNS:
            if isinstance(a[k], bool) or k not in tol:
                bad += a[k] != b[k]
            else:
                bad += abs(a[k] - b[k]) > tol[k]
    check(bad == 0, "600 samples round-trip within quantisation (%d mismatches)" % bad)
    check(len(encode_sample(samples[0])) == 28, "sample is 28 bytes")
    try:
        decode_bin(b"XXXX" + data[4:])
        check(False, "bad magic rejected")
    except BrioError:
        check(True, "bad magic rejected")

    # 2. firmware CRC table == CRC-32/IEEE
    table = _fw_crc_table()
    if table is None:
        print("  [SKIP] firmware CRC table (lib/Console/Console.cpp not found)")
    else:
        blob = bytes(rnd.getrandbits(8) for _ in range(4097))
        check(len(table) == 16 and _nibble_crc(table, blob) == zlib.crc32(blob) & 0xFFFFFFFF
              and _nibble_crc(table, b"123456789") == 0xCBF43926, "firmware CRC table matches CRC-32/IEEE")

    # 3. protocol + export against a fake gauge (noise lines, CRC retry)
    summary = json.dumps({"run": 42, "complete": True, "distanceKm": 1.5}, indent=2) + "\n"
    fake = _FakeGauge({42: (data, summary), 43: (data[:HEADER.size], '{"run": 43, "complete": true}\n')})
    dev = Device(fake, "fake")
    check(dev.hello().get("brio") == 1, "hello parsed through debug chatter")
    check([r["run"] for r in dev.ls()] == [42, 43], "ls parsed")
    with tempfile.TemporaryDirectory() as tmp:
        quiet = io.StringIO()
        real = sys.stdout
        sys.stdout = quiet
        try:
            args = argparse.Namespace(out=tmp, runs=[], all=False)
            rc = cmd_export(dev, {}, args)
            rc2 = cmd_export(dev, {}, args)               # second pass: nothing new
        finally:
            sys.stdout = real
        log = quiet.getvalue()
        check(rc == 0 and "retrying once" in log, "CRC mismatch detected and retried")
        with open(os.path.join(tmp, "r0042.json")) as f:
            doc = json.load(f)
        check(doc["distanceKm"] == 1.5 and len(doc["samples"]) == 600 and doc["bin_bytes"] == len(data),
              "r0042.json = summary + 600 samples")
        with open(os.path.join(tmp, "r0042.bin"), "rb") as f:
            check(f.read() == data, "r0042.bin byte-identical")
        with open(os.path.join(tmp, "r0042.csv")) as f:
            rows = list(csv.DictReader(f))
        check(len(rows) == 600 and float(rows[10]["speed"]) == back[10]["speed"], "r0042.csv rows")
        check(rc2 == 0 and "Nothing to export" in log, "already-exported runs are skipped")
        check(os.path.exists(os.path.join(tmp, "r0043.json")), "empty (header-only) run exports")
    dev.remove(43)
    check([r["run"] for r in dev.ls()] == [42], "rm")

    print("SELFTEST %s" % ("PASSED" if ok else "FAILED"))
    return 0 if ok else 1


def main():
    ap = argparse.ArgumentParser(description="Export recorded drives from the Brio Gauge over USB.")
    ap.add_argument("command", nargs="?", choices=["list", "export", "delete"], help="what to do")
    ap.add_argument("runs", nargs="*", type=int, help="run numbers")
    ap.add_argument("--all", action="store_true", help="export: every run, even ones already exported")
    ap.add_argument("--out", default="brio_runs", help="output folder (default ./brio_runs)")
    ap.add_argument("--port", help="serial port (default: auto-detect)")
    ap.add_argument("--selftest", action="store_true", help="offline format/protocol test, no device")
    args = ap.parse_args()

    if args.selftest:
        return selftest()
    if not args.command:
        ap.print_help()
        return 2
    try:
        dev, hello = find_device(args.port)
    except BrioError as e:
        print(e)
        return 1
    try:
        return {"list": cmd_list, "export": cmd_export, "delete": cmd_delete}[args.command](dev, hello, args)
    except BrioError as e:
        print("Error: %s" % e)
        return 1
    finally:
        dev.ser.close()


if __name__ == "__main__":
    sys.exit(main())
