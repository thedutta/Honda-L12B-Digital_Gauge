// node test_parse.mjs   (from Dev/tools/companion; regenerate data: python testdata/gen_testdata.py)
import { readFileSync } from 'node:fs';
import * as zlib from 'node:zlib';
import { crc32, hex8, parseRunBin, runStats, parseLiveLine, sessionToCsv, csvToSession, loadSessionText } from './parse.js';
import { Gauge } from './serial.js';

const dir = new URL('./testdata/', import.meta.url);
const read = (f) => new Uint8Array(readFileSync(new URL(f, dir)));
let fails = 0, passes = 0;
const ok = (cond, msg) => { if (cond) passes++; else { fails++; console.log('FAIL', msg); } };
const near = (a, b, tol, msg) => ok(a != null && Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b} ±${tol}`);

// CRC-32 vs zlib
{
  const s = new TextEncoder().encode('123456789');
  ok(hex8(crc32(s)) === 'cbf43926', 'crc32 check value');
  if (zlib.crc32) { const r = read('r0001.bin'); ok(crc32(r) === zlib.crc32(r), 'crc32 matches node zlib.crc32'); }
}

// r0001: 28-byte stride, torn tail, economy split
{
  const p = parseRunBin(read('r0001.bin'));
  ok(p.run === 1 && p.version === 1 && p.sampleSize === 28, 'r0001 header');
  ok(p.count === 6000, `r0001 count ${p.count}`);
  ok(p.tornBytes === 10, 'r0001 torn tail ignored');
  ok(p.cols.kmh[1000] === 30 && p.cols.rpm[1000] === 2000, 'r0001 speed/rpm decode');
  ok(p.cols.ect[0] === 90 && p.cols.iat[0] === 32, 'r0001 temps decode');
  ok(p.cols.adv[0] === 12 && p.cols.fuel[0] === 0.8, 'r0001 timing/fuel decode');
  near(p.cols.latG[0], 0.12, 1e-9, 'latG'); near(p.cols.longG[0], -0.05, 1e-9, 'longG'); near(p.cols.grade[0], 1.2, 1e-9, 'grade');
  const st = runStats(p), e = st.eco;
  near(st.durationS, 599.9, 0.01, 'duration');
  near(e.city.km, 2.5, 0.01, 'city km');           // 30 km/h × 300 s
  near(e.city.kmpl, 15, 0.1, 'city km/L');          // 30 / 2.0
  near(e.cruise.km, 4.0, 0.01, 'cruise km');        // 60 km/h × 240 s
  near(e.cruise.kmpl, 20, 0.1, 'cruise km/L');      // 60 / 3.0
  near(e.idle.lph, 0.8, 0.01, 'idle L/h');
  near(e.idle.s, 60, 0.2, 'idle seconds');
  near(e.all.km, 6.5, 0.02, 'total km');
  near(e.all.L, 0.8 / 60 + 2 / 12 + 3 * 240 / 3600, 0.002, 'total L');
  ok(e.idle.kmpl === null || e.idle.kmpl < 1, 'idle km/L ~0');
}

// r0002: 32-byte stride (future format), CAN-less tail → NaN engine fields
{
  const p = parseRunBin(read('r0002.bin'));
  ok(p.sampleSize === 32 && p.count === 50 && p.tornBytes === 0, 'r0002 stride 32');
  ok(p.cols.t[49] === 4900 && p.cols.kmh[49] === 50, 'r0002 last sample via stride');
  ok(Number.isNaN(p.cols.rpm[45]) && p.cols.rpm[10] === 2200, 'r0002 engine fields blank without CAN');
  ok(p.cols.kmh[45] === 50, 'r0002 speed kept without CAN (vehicle speed is in the record)');
}

// bad input
{
  let threw = false; try { parseRunBin(new Uint8Array(20)); } catch { threw = true; }
  ok(threw, 'bad magic rejected');
}

// live lines
{
  const lines = new TextDecoder().decode(read('live.txt')).split('\n');
  const parsed = lines.map(parseLiveLine).filter(Boolean);
  ok(parsed.length === 3, 'three live lines');
  const [a, b, c] = parsed;
  ok(a.rpm === 812 && a.ltft === -7.8 && a.o2a === 0.115 && a.fss === 2 && a.codes.length === 0, 'live line 1');
  ok(b.can === 0 && b.rpm === null && b.ect === null && b.t === 1200, 'no-CAN line nulls engine fields');
  ok(c.mil === 1 && c.codes.join() === 'P0171,P0420' && c.gear === 4 && c.kmh === 62, 'live line 3 codes');
  ok(a.baro === null && c.baro === 96.4, 'baro "-" → null, number parsed');
  const sess = { samples: parsed.map(({ codes, ...s }) => ({ ...s, step: 'idle' })), dtcs: [], meta: {} };
  const back = csvToSession(sessionToCsv(sess));
  ok(back.samples.length === 3 && back.samples[2].fuel === 3.1 && back.samples[1].rpm === null && back.samples[0].step === 'idle', 'CSV round trip');
  const j = loadSessionText(JSON.stringify(sess));
  ok(j.samples[0].stft === 2.3, 'JSON session load');
}

// serial byte-stream parser: boot noise + live line + BIN + raw bytes + END, odd chunking
{
  const g = new Gauge();
  g.connected = true;
  g.writeLine = async () => {};
  const lives = [];
  g.addEventListener('live', (e) => lives.push(e.detail));
  const stream = read('stream.dat');
  const progress = [];
  const pr = g.binOnce(2, (got, need) => progress.push(got / need));
  await new Promise((r) => setTimeout(r, 0));
  let seed = 7;
  for (let i = 0; i < stream.length;) {          // random chunk sizes 1..97
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = 1 + (seed % 97);
    g.feed(stream.slice(i, i + n)); i += n;
  }
  const data = await pr;
  const r2 = read('r0002.bin');
  ok(data.length === r2.length && data.every((v, i) => v === r2[i]), 'bin payload matches file');
  ok(progress.at(-1) === 1, 'progress reached 100%');
  ok(lives.length === 1 && lives[0].rpm === 800, 'live line before BIN dispatched');
  // CRC mismatch is detected
  const bad = stream.slice(); const k = new TextDecoder().decode(bad).indexOf('BIN ') + 12; bad[k] ^= 0xff;
  const pr2 = g.binOnce(2);
  await new Promise((r) => setTimeout(r, 0));
  g.feed(bad);
  let crcErr = false; try { await pr2; } catch (e) { crcErr = !!e.crc; }
  ok(crcErr, 'corrupted byte → CRC mismatch');
  // hello waiter skips noise
  const ph = g.hello(1000);
  await new Promise((r) => setTimeout(r, 0));
  g.feed(new TextEncoder().encode('OBD: noise\r\nL t=5 rpm=1 can=1\n{"brio":1,"fw":"x","runs":0}\r\n'));
  const h = await ph;
  ok(h.fw === 'x', 'hello parsed through noise');
}

console.log(`${passes} passed, ${fails} failed`);
console.log(fails ? 'FAIL' : 'OK');
process.exit(fails ? 1 : 0);
