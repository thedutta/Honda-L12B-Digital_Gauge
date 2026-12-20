// Web Serial link to the gauge's USB console (docs/RECORDING.md).
// Byte-stream parser: text lines everywhere, except inside a "bin" transfer where
// exactly <n> raw bytes follow the "BIN <n>" line.
import { crc32, hex8, parseLiveLine } from './parse.js';

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: false });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Gauge extends EventTarget {
  constructor() {
    super();
    this.port = null;
    this.reader = null;
    this.rx = new Uint8Array(0);
    this.waiter = null;       // {match(line)->bool|'done', lines[], resolve, reject, timer}
    this.bin = null;          // active bin transfer state
    this.queue = Promise.resolve();
    this.connected = false;
    this.ready = false;       // hello answered
    this.liveOn = false;
    this.info = null;
  }

  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  log(text, kind = 'rx') { this.emit('log', { text, kind }); }
  status(state, text) { this.emit('status', { state, text }); }

  // ── open / close ──────────────────────────────────────────────────────────
  async connect() {
    if (!('serial' in navigator)) throw new Error('Web Serial not available (use Chrome/Edge on localhost)');
    let port;
    try {
      port = await navigator.serial.requestPort({ filters: [{ usbVendorId: 0x303A }] });
    } catch (e) {
      if (e.name === 'NotFoundError') throw new Error('No port chosen');
      throw e;
    }
    this.status('busy', 'opening port');
    try {
      await port.open({ baudRate: 115200, bufferSize: 65536 });
    } catch (e) {
      throw new Error(`Could not open the port (${e.message}). Close "pio device monitor" or any other program using COM7, then retry.`);
    }
    // Hold DTR/RTS low right away or the C3 resets.
    try { await port.setSignals({ dataTerminalReady: false, requestToSend: false }); } catch { /* some drivers refuse */ }
    this.port = port;
    this.connected = true;
    this.rx = new Uint8Array(0);
    this.readLoop();
    port.addEventListener?.('disconnect', () => this.lost('device unplugged'));
    this.status('busy', 'waiting for boot');
    await this.waitHello();
  }

  // The chip may have reset anyway: keep saying hello until it answers (boot ≤ ~12 s).
  async waitHello(totalMs = 15000) {
    const t0 = performance.now();
    while (this.connected && performance.now() - t0 < totalMs) {
      try {
        const h = await this.hello(1500);
        this.ready = true;
        this.status('on', `fw ${h.fw}`);
        return h;
      } catch { /* not yet */ }
      this.status('busy', `waiting for boot (${Math.round((performance.now() - t0) / 1000)} s)`);
    }
    if (this.connected) {
      this.status('err', 'no answer to hello');
      throw new Error('The gauge did not answer "hello" within 15 s. Is this the gauge firmware (brio_gauge)?');
    }
  }

  async disconnect() {
    if (!this.port) return;
    try { if (this.liveOn) await this.writeLine('live off'); } catch { /* ignore */ }
    this.liveOn = false;
    this.connected = false;
    this.ready = false;
    try { await this.reader?.cancel(); } catch { /* ignore */ }
    try { await this.port.close(); } catch { /* ignore */ }
    this.port = null;
    this.failPending(new Error('disconnected'));
    this.status('off', 'not connected');
  }

  lost(why) {
    if (!this.connected) return;
    this.connected = false;
    this.ready = false;
    this.liveOn = false;
    this.failPending(new Error(why));
    try { this.port?.close(); } catch { /* ignore */ }
    this.port = null;
    this.status('err', why);
  }

  failPending(err) {
    if (this.waiter) { clearTimeout(this.waiter.timer); this.waiter.reject(err); this.waiter = null; }
    if (this.bin) { clearTimeout(this.bin.timer); this.bin.reject(err); this.bin = null; }
  }

  async readLoop() {
    while (this.port && this.port.readable && this.connected) {
      this.reader = this.port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await this.reader.read();
          if (done) break;
          if (value && value.length) this.feed(value);
        }
      } catch (e) {
        if (this.connected) this.log(`read error: ${e.message}`, 'err');
      } finally {
        try { this.reader.releaseLock(); } catch { /* ignore */ }
      }
      if (!this.connected) break;
      await sleep(50);
    }
    if (this.connected) this.lost('port closed');
  }

  async writeLine(s) {
    if (!this.port?.writable) throw new Error('not connected');
    const w = this.port.writable.getWriter();
    try { await w.write(enc.encode(s + '\n')); } finally { w.releaseLock(); }
    this.log(s, 'tx');
  }

  // ── byte-stream parser ────────────────────────────────────────────────────
  feed(chunk) {
    if (this.rx.length === 0) this.rx = chunk;
    else { const n = new Uint8Array(this.rx.length + chunk.length); n.set(this.rx); n.set(chunk, this.rx.length); this.rx = n; }
    this.process();
  }

  process() {
    for (;;) {
      const b = this.bin;
      if (b && b.phase === 'data') {
        if (!this.rx.length) return;
        const take = Math.min(b.need - b.got, this.rx.length);
        b.data.set(this.rx.subarray(0, take), b.got);
        b.got += take;
        this.rx = this.rx.subarray(take);
        b.touch();
        b.onProgress?.(b.got, b.need);
        if (b.got >= b.need) b.phase = 'end';
        continue;
      }
      const nl = this.rx.indexOf(10);
      if (nl < 0) return;
      let line = dec.decode(this.rx.subarray(0, nl));
      this.rx = this.rx.subarray(nl + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      if (b && b.phase === 'hdr') {
        const m = /BIN (\d+)$/.exec(line);
        if (m) {
          b.need = +m[1]; b.got = 0; b.data = new Uint8Array(b.need); b.phase = b.need ? 'data' : 'end';
          b.touch(); this.log(line);
          continue;
        }
        if (line.startsWith('ERR')) { this.log(line, 'err'); this.endBin(new Error(line)); continue; }
      } else if (b && b.phase === 'end') {
        const m = /END ([0-9a-f]{8})$/.exec(line);
        if (m) { this.log(line); this.endBin(null, m[1]); continue; }
        if (line.startsWith('ERR')) { this.log(line, 'err'); this.endBin(new Error(line)); continue; }
      }
      this.onLine(line);
    }
  }

  onLine(line) {
    if (line.startsWith('L ')) {
      const s = parseLiveLine(line);
      if (s) { this.emit('live', s); return; }
    }
    this.log(line, line.startsWith('ERR') ? 'err' : 'rx');
    const w = this.waiter;
    if (w) {
      const r = w.match(line);
      if (r === 'skip') return;
      w.lines.push(line);
      if (r) { clearTimeout(w.timer); this.waiter = null; w.resolve(w.lines); }
    }
  }

  // ── commands (serialised) ─────────────────────────────────────────────────
  run(fn) {
    const p = this.queue.then(fn, fn);
    this.queue = p.catch(() => {});
    return p;
  }

  // Send a command and collect lines until match(line) says done; skip lines it returns 'skip' for.
  cmd(text, match, timeoutMs = 4000) {
    return this.run(() => new Promise((resolve, reject) => {
      if (!this.connected) return reject(new Error('not connected'));
      const w = { match, lines: [], resolve, reject };
      w.timer = setTimeout(() => { if (this.waiter === w) this.waiter = null; reject(new Error(`timeout waiting for reply to "${text}"`)); }, timeoutMs);
      this.waiter = w;
      this.writeLine(text).catch((e) => { clearTimeout(w.timer); this.waiter = null; reject(e); });
    }));
  }

  static errCheck(lines) {
    const last = lines[lines.length - 1] || '';
    if (last.startsWith('ERR')) throw new Error(last);
    return lines;
  }

  async hello(timeoutMs = 3000) {
    const lines = await this.cmd('hello', (l) => (l.startsWith('{"brio"') ? true : 'skip'), timeoutMs);
    this.info = JSON.parse(lines.at(-1));
    this.emit('hello', this.info);
    return this.info;
  }
  async df() {
    const l = Gauge.errCheck(await this.cmd('df', (l) => l.startsWith('{"totalKB"') || l.startsWith('ERR') || 'skip'));
    return JSON.parse(l.at(-1));
  }
  async ls() {
    const l = Gauge.errCheck(await this.cmd('ls', (l) => l.startsWith('[') || l.startsWith('ERR') || 'skip'));
    return JSON.parse(l.at(-1));
  }
  async sum(n) {
    let started = false;
    const l = Gauge.errCheck(await this.cmd(`sum ${n}`, (line) => {
      if (line.startsWith('ERR') && !started) return true;
      if (!started) { if (line.trimStart().startsWith('{')) { started = true; return false; } return 'skip'; }
      return line === 'END';
    }));
    return JSON.parse(l.slice(0, -1).join('\n'));
  }
  async rm(n) {
    Gauge.errCheck(await this.cmd(`rm ${n}`, (l) => l.startsWith('OK rm') || l.startsWith('ERR') || 'skip'));
  }
  async rmall() {
    const l = Gauge.errCheck(await this.cmd('rmall', (l) => l.startsWith('OK rmall') || l.startsWith('ERR') || 'skip'));
    return +l.at(-1).split(' ')[2];
  }
  async live(on) {
    Gauge.errCheck(await this.cmd(`live ${on ? 'on' : 'off'}`, (l) => l.startsWith('OK live') || l.startsWith('ERR') || 'skip'));
    this.liveOn = on;
  }
  async raw(text) {   // free-form console command; returns whatever arrives in ~600 ms
    return this.run(async () => { await this.writeLine(text); await sleep(600); });
  }

  // bin N → Uint8Array, CRC checked. Stall timeout restarts on every byte; one retry on CRC mismatch.
  async binOnce(n, onProgress) {
    return this.run(() => new Promise((resolve, reject) => {
      if (!this.connected) return reject(new Error('not connected'));
      const b = { phase: 'hdr', need: 0, got: 0, data: null, onProgress, resolve, reject };
      b.touch = () => { clearTimeout(b.timer); b.timer = setTimeout(() => this.endBin(new Error('transfer stalled (no data for 8 s)')), 8000); };
      b.touch();
      this.bin = b;
      this.writeLine(`bin ${n}`).catch((e) => this.endBin(e));
    }));
  }
  endBin(err, crcHex) {
    const b = this.bin;
    if (!b) return;
    this.bin = null;
    clearTimeout(b.timer);
    if (err) return b.reject(err);
    const got = hex8(crc32(b.data));
    if (got !== crcHex) return b.reject(Object.assign(new Error(`CRC mismatch (device ${crcHex}, got ${got})`), { crc: true }));
    b.resolve(b.data);
  }
  async bin(n, onProgress) {
    try { return await this.binOnce(n, onProgress); } catch (e) {
      if (!e.crc) throw e;
      this.log(`${e.message} - retrying once`, 'err');
      return this.binOnce(n, onProgress);
    }
  }
}

export const gauge = new Gauge();
