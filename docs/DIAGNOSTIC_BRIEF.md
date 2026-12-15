# Diagnostic brief — low FE / weak low-end (queued after gauge build)

**Car:** 2012 Brio 1.2 i-VTEC L12B (SOHC, MAP speed-density, no MAF), 5MT, India.
**Bus:** ISO 15765-4 CAN, 11-bit, 500 kbps. Request `0x7DF` (or `0x7E0`), response `0x7E8`.
**Fuel:** E20 on an E10-tuned car → expect ~5–7 % FE loss and LTFT +3…+6 %.

**Symptoms:** 9–10 km/L highway (healthy 16–19); weak torque below 2,500 rpm vs peers.
Driver error ruled out.

## PIDs to log (5–10 Hz) + Mode 03 / Mode 07 DTCs

| PID | Param | Formula | Healthy (warm idle, A/C off) |
|---|---|---|---|
| 0C | RPM | (256A+B)/4 | 700–800 |
| 0D | Speed | A km/h | 0 |
| 05 | ECT | A−40 °C | 82–92 |
| 0B | MAP | A kPa | 25–32 |
| 0F | IAT | A−40 °C | ambient +5…15 |
| 11 | TPS | 100A/255 % | 10–13 |
| 04 | Load | 100A/255 % | 18–26 |
| 06 | STFT | (A−128)·100/128 % | ±5 |
| 07 | LTFT | (A−128)·100/128 % | −5…+8 (E20) |
| 0E | Timing | A/2−64 °BTDC | 6–12 idle, 25–38 cruise |
| 14/24 | Upstream O2 | std / λ | oscillating, ~1.00 λ |
| 15 | Downstream O2 | A/200 V | steady 0.60–0.75 |
| 42 | Module V | (256A+B)/1000 | 12.4–12.9 / 14.2–14.6 charging |

## Hypotheses → OBD signature → verify

1. **Tight exhaust valve lash** (HIGH) — warm idle MAP > 35 kPa, load > 30 %, normal TPS/LTFT,
   sluggish rpm climb < 2,500. *Verify:* cold feeler gauge — IN 0.15–0.19 mm, EX 0.26–0.30 mm.
2. **Clogged cat** (HIGH) — idle MAP 36–45 kPa; at 2–3.5k rpm MAP shoots to 85–95 kPa while
   d(speed)/dt lags; downstream O2 mirrors upstream. *Verify:* backpressure at O2 port
   (< 1.5 psi idle, < 2.5 psi @ 2,500) or IR temp across cat.
3. **Knock retard** (MOD-HIGH) — 1,500–2,500 rpm at 40–70 % throttle, 0x0E falls toward 0°/negative.
   *Verify:* plugs, coil boots (carbon tracking), cleaner / borescope.
4. **Thermostat stuck open** (MOD) — ECT never hits 82 °C, or sags to 60–74 °C at > 70 km/h.
   *Verify:* replace OEM thermostat, bleed.
5. **O2 skew / over-fuelling** (MOD) — STFT+LTFT outside −10…+12 % at cruise; narrowband switches
   slower than 1–2 s or biased. 
6. **Mechanical drag** (HIGH, rule out) — idle normal, but 80 km/h flat needs MAP > 55–65 kPa,
   load > 50 % (seized caliper slide pins common on these). Clutch slip = RPM/speed ratio
   jumps in 4th/5th at WOT. *Verify:* neutral coast-down + hub temps after a low-brake run.

## Test protocol

1. **Cold→warm idle**, A/C off: log 05, 0B, 0C, 06, 07, 0E, 04 until ECT ≥ 85 °C → baseline.
2. **Low-rpm pull**, 2nd & 3rd, 1,500→3,500 at 60–80 % throttle → watch 0E, 0B, Δspeed/Δt.
3. **Steady cruise** 60–80 km/h in 5th, flat, 60 s → 05 (thermostat), 0B (drag), 06+07 (trims).
4. **Neutral coast-down** 60→20 km/h → rolling/brake drag.
