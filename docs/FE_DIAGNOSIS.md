# Low fuel economy: diagnosis from OBD telemetry

**Car:** 2012 Honda Brio 1.2 i-VTEC, L12B (SOHC i-VTEC, drive-by-wire throttle, MAP speed-density,
no MAF, narrowband upstream + downstream O2), 5MT, 175/65 R14, ~900 kg. Runs on E20, calibrated for E10.
**Complaint:** ~8.5 km/L city, ~9–10 km/L highway reported earlier. Idle sometimes flickers.
**Companion code:** `Dev/tools/companion/diag.js` (guided tests + automatic checks), tested by
`Dev/tools/companion/test_diag.mjs`. This file supersedes the hypothesis list in `DIAGNOSTIC_BRIEF.md`.

---

## 1. How big is the gap, really?

| | Healthy Brio | After the E20 penalty (−6…7 %) | Reported |
|---|---|---|---|
| City | 13–15 km/L | ~12.2–14.0 | **8.5** |
| Highway | 16–19 km/L | ~15–17.8 | **9–10** |

- **E20 on an E10-calibrated car:** NITI Aayog's ethanol roadmap estimates a 6–7 % efficiency loss
  for four-wheelers "designed for E0 and calibrated for E10" running E20
  ([NITI Aayog roadmap, 2021](https://niti.gov.in/sites/default/files/2023-02/EthanolBlendingInIndia_compressed.pdf);
  [PRS summary](https://prsindia.org/policy/report-summaries/report-of-niti-aayog-on-roadmap-for-ethanol-blending-in-india-2020-25)).
  Ethanol carries oxygen, so the ECU has to add about 3–6 % more fuel to hold λ = 1. **LTFT a few % positive
  is therefore normal on this car.** `diag.js` treats total trim ≈ +4 % as zero.
- **Rated figure:** the Brio 1.2 5MT is rated 5.6 L/100 km combined, i.e. 17.9 km/L on the test cycle
  ([Honda SA Brio brochure, 2018](https://static.ccs.co.za/dws/images/4d4b65c7c264e3fc068f2115f637a55c7dbbc762.pdf)).
- **The highway number is the key clue.** Traffic can push the city figure down a long way: idling burns
  ~0.6 L/h and goes nowhere. Traffic cannot explain 9–10 km/L at steady highway speed. If that highway
  figure is real, something costs fuel **at steady state**. That points to the engine running cold, the
  O2 loop being fooled, the clutch, or poor engine breathing, not to driving pattern. Re-measure it once,
  brim to brim on one tank at 70–80 km/h, because it decides between the two branches of this
  diagnosis.
- **Already ruled out by the owner:** brake drag (the car rolls with one hand), an exhaust leak (a
  pressure test passed), and a fresh air filter, oil and oil filter.

### The oil: Motul 8000 SUV 5W-30
- **What Honda specifies.** Honda India's manuals for the L-series siblings recommend **0W-20, "formulated
  to improve fuel economy"**, API SM or higher
  ([Jazz owner's manual](https://hondacarindia.com/ownersmanual/webom/eng/jazz/2016/details/106278046-13011)).
  The same family of manuals also lists **5W-30 as an approved grade**
  ([WR-V owner's manual](https://m.hondacarindia.com/ownersmanual/webom/eng/wr-v/2017/details/106350046-13011)).
- **The owner's oil is in spec, not "thick".** It is a 5W-30, not a 10W-40, so it is safe for the engine.
  Being SUV-labelled, it probably has a higher high-temperature/high-shear viscosity (roughly 3.5 vs
  ~2.6 mPa·s for a 0W-20). That means a little more friction when hot, and noticeably more in the first
  minutes after a cold start.
- **What it costs.** Fleet data puts 0W-20 only ~2.9 % ahead even of a **10W-40**, and a 10W-30 ~1.4–1.7 %
  ahead of a 10W-40
  ([Shell trial via Trucking Info](https://www.truckinginfo.com/articles/research-shows-oil-viscosity-affects-fuel-economy)).
  That trial used heavy-duty diesels, but the scale carries over. A 5W-30 against a 0W-20 is a smaller
  step than either of those, so expect about **1–2 %** on this car. That is a bit more in short-trip city
  use, where the oil is cold for longer.
- **Conclusion.** This is a small contributor, not a cause of the 35–40 % gap. Go to 0W-20 at the next
  change if you want that 1–2 % back. No action is needed for the diagnosis.

---

## 2. Reading fuel trims, and what it means for "it's running rich"

- **STFT** (short-term trim, PID 06) is the ECU's instant correction, driven by the upstream O2 sensor.
  **LTFT** (long-term, PID 07) is the learned correction it stores. Read them as **total = STFT + LTFT**.
- **Positive total = the ECU is ADDING fuel because the O2 sensor says lean. Negative = it is REMOVING
  fuel because the sensor says rich.** Rule of thumb: healthy is within ±5 %, worth watching at ±10 %, and
  a fault at ±15 % or more. On this car, shift the centre to about +4 % for E20.
- **The catch with "running rich":** in closed loop, the upstream O2 sensor sees a rich mixture and the
  ECU pulls fuel out, so **a car that is genuinely rich in closed loop shows NEGATIVE trims, and the O2
  loop cancels most of the waste.** If the owner's car shows normal or positive trims, it isn't over-fuelling
  in closed loop in any way the loop can see. A sensor fault can only make it run rich in one of these ways:
  1. **The upstream O2 sensor itself is biased lean.** It's old, contaminated, or there's an exhaust air
     leak just ahead of it. The ECU sees "lean", adds fuel, and the trims go **positive while the engine
     actually runs rich**. The downstream O2 sensor gives it away: it reads rich (> 0.8 V) while the
     upstream sensor reads lean. `diag.js` (`rich_running`) checks for exactly this.
  2. **The ECU spends time in open loop, where the O2 sensor is ignored.** This happens during cold
     running, warm-up enrichment, full-throttle enrichment and fail-safe. A **coolant sensor that reads
     low**, or a **thermostat stuck open**, keeps the engine in this mode longer and adds warm-up
     enrichment the loop never corrects. Trims can look perfectly normal while this happens. This is why
     the coolant temperature trace matters more than the trims for the owner's hypothesis.
  3. **A MAP sensor that reads high.** On speed-density, the ECU computes the air mass from MAP and rpm,
     so a MAP reading 8 % high gives about 8 % more base fuel. In closed loop the trims go negative and
     mask it. In open loop (full throttle, transients, cold) it goes straight into the cylinders as extra
     fuel. The tell is the **key-on, engine-off reading: MAP must equal the barometer** (the gauge's
     BMP280), within about 1–3 kPa
     ([speed-density: MAP and rpm imply airflow, so a wrong MAP reading means wrong fuel](https://www.hpacademy.com/forum/reflashing/show/2004-subaru-sti-sd-comp-question/)).
- **A vacuum leak makes the engine lean, not rich.** On a speed-density engine it is also partly *metered*
  by the MAP sensor, so its trims move less than on a MAF car. It shows up as positive trims at idle that
  fade with airflow, high idle MAP, and idle hunting. It explains the idle flicker better than it explains
  the fuel use.
- **Check the reset history first.** If the battery was disconnected at the recent service, LTFT was
  reset. Drive 50–100 km before you trust LTFT.

---

## 3. Ranked hypotheses for this car

Ranked on: the owner's information (both city and highway are bad, idle flickers, brakes and exhaust
checked), how common the fault is on a 14-year-old Honda, and how much fuel it can cost. Each entry gives
the signature, how certain that signature is, and the cheap physical check. The `diag.js` id is in
brackets.

| # | Hypothesis | Fits the owner's info | Can cost |
|---|---|---|---|
| 1 | Thermostat stuck/part open, or ECT sensor reading low | Fits both city **and** highway; highway makes it worse. Original part on a 2012 car | 10–25 % |
| 2 | Upstream O2 biased lean / lazy (the "rich from a sensor" path) | The only way to be rich with the loop *active*. Original sensor at 14 years | 5–20 % |
| 3 | Idle control: dirty throttle body, plus a vacuum or PCV leak | Explains the idle flicker; mostly a city cost | 3–10 % city |
| 4 | Tight exhaust valve lash / exhaust restriction | Common on high-km L-series. Weak low end (from the original brief) | 5–15 % |
| 5 | MAP sensor offset (reads high) | Rich in open loop; a 30-second test | 5–15 % |
| 6 | EVAP purge stuck open / leaking injector | Idle flicker; rich at idle | 3–10 % |
| 7 | Clutch slip | The mechanic's theory; feel is fine, so probably low. Slip costs most at highway load | 2–10 % |
| 8 | Knock retard / carbon / tired plugs | Possible; E20's higher octane makes fuel knock less likely | 3–8 % |
| 9 | Misfire | Would usually set P030x and run rough | varies |
| — | Fixed losses: E20 (6–7 %), 5W-30 SUV oil vs 0W-20 (1–2 %) | Certain, but they only explain ~8–9 % | ~8–9 % |
| — | Driving pattern (idle share) | Real for city; **cannot** explain highway 9–10 | — |

### 1. Thermostat stuck open / ECT reading low (`thermostat`, `ect_sensor`, `open_loop`)
- **Signature.** In the cold-start test the coolant creeps toward 70–78 °C and plateaus, or takes more
  than 20 minutes to reach 80 °C. At 60–80 km/h it **sags** 8–20 °C below the warm-idle value, because
  airflow over the radiator overcools an engine whose thermostat can't close. Fuel-system status may show
  "open loop – insufficient temperature" while warm. DTC **P0128** is the usual Honda code, but it doesn't
  always set
  ([P0128 on the Jazz](https://www.700r4transmissionhq.com/?p=10226)).
- **Mechanism.** A cold-running ECU adds enrichment, and the owner of a Tata with the same soft failure
  saw a matching FE drop
  ([Team-BHP thread](https://www.team-bhp.com/forum/technical-stuff/284363-soft-failure-thermostat-tata-tiago-tigor-nexon.html)).
  Honda L-series thermostats start opening at about 76–80 °C; a healthy engine sits at about 85–95 °C
  and the radiator fan cycles at idle.
- **Certainty.** High: the coolant trace is direct evidence. A plateau at 70–78 °C, or a sag at cruise,
  is close to diagnostic.
- **Separating the thermostat from the sensor.** A sensor reading low shows the same trace, but the hoses
  are actually hot. Check two things:
  1. After an overnight park, key-on ECT ≈ IAT ≈ ambient, within ±5 °C (the KOEO test).
  2. When warm, IR-gun the thermostat housing and compare with the OBD reading.
- **Cheap check.** Squeeze or IR-gun the upper radiator hose during warm-up. If it gets hot early (before
  ~80 °C on the reading), the thermostat is open. A thermostat is cheap; fit an OEM Honda part and bleed
  the system.

### 2. Upstream O2 biased lean or lazy (`o2_upstream`, `rich_running`, `fuel_trims`)
- **Signature.**
  - At the 2,500 rpm hold, a healthy narrowband sensor swings between ~0.1 and ~0.9 V. Sources quote 8 to
    16 crossings per 10 s at 2,000–2,500 rpm
    ([Motor, Driveability Corner June 2012](https://www.motor.com/magazine-summary/driveability-corner-jun-2012/);
    [lazy-sensor diagnostics](https://www.vehicleservicepros.com/industry-news/article/53089914/advanced-o2-sensor-diagnostics-tracing-sensor-wiring-and-checking-for-lazy-sensors-2015-08-11)).
  - A **lazy** sensor switches slowly and never reaches the extremes.
  - A **lean-biased** sensor sits low (mean < 0.35 V) while the trims run positive **and the downstream
    sensor reads rich (> 0.8 V)**.
- **Certainty.**
  - The downstream-vs-upstream contradiction is strong evidence.
  - The switching rate is only moderate evidence. The gauge samples O2 at ~2 Hz, which aliases real
    1–3 Hz switching, so `diag.js` uses "side changes per 10 s" (≥ 3 is healthy) plus the voltage range.
    A faster O2 log would make this conclusive (see §6).
- **Cheap check.** A 4-gas test at any emissions (PUC) centre: CO > 0.5 % or λ < 0.97 at warm 2,500 rpm
  means it really is rich. A sensor costs much less than a tank of fuel a month.

### 3. Idle control: dirty throttle body / vacuum or PCV leak (`idle_control`, `vacuum_leak`)
- **Signature.**
  - **Dirty throttle body:** warm idle rpm hunting by more than 60 rpm peak-to-peak (> 150 is a strong
    signal), idle above 900 rpm, and a sag or hunt when the A/C clutch engages. Trims are normal.
  - **Vacuum leak:** idle total trim more than ~+12 % on E20, falling by 7 points or more at 2,500 rpm.
    Idle vacuum under ~64 kPa (MAP > ~36 kPa at sea level). Often hunting too, with rpm swinging in step
    with STFT.
  - Honda forum experience agrees: check vacuum hoses and PCV first, then the throttle body, its gasket
    and the MAP sensor O-ring
    ([Eric the Car Guy, Honda hunting idle](https://ericthecarguy.com/honda-idle-issues-hunting-idle/2);
    [Honda-Tech IACV thread](https://honda-tech.com/forums/acura-integra-6/%2A%2A%2Ahow-clean%2A%2A%2A-your-iacv-k-idle-air-control-valve-1575913/page16/)).
  - The Brio's 1.2 i-VTEC is drive-by-wire
    ([Honda Indonesia spec sheet: "i-VTEC + DBW"](http://rustandihondamobilsukabumi.blogspot.com/2015/04/spesifikasi-honda-brio.html)),
    so there is no separate IACV: the throttle blade itself controls idle, and carbon around it directly
    upsets idle control.
- **Certainty.** Medium. Hunting is easy to see, but the cause is ambiguous; the trims split it.
- **Cheap checks.**
  - **Throttle body:** clean it with the key OFF and without forcing the blade by hand, then run the
    Honda idle relearn (idle with no loads until the fan cycles)
    ([Honda throttle-body relearn](https://ricksfreeautorepairadvice.com/honda-throttle-body-relearn/)).
  - **Leak:** a smoke test, or spray carb cleaner around the manifold gasket, brake-booster hose and PCV
    hose and watch for an rpm or STFT change.
  - **Fuel cost:** mostly a city cost, through extra idle rpm and lost decel fuel-cut.

### 4. Tight exhaust valve lash / exhaust restriction (`breathing`)
- **Signature.**
  - Warm idle vacuum below ~63 kPa (MAP > 35–38 kPa at sea level) with **normal trims and no hunting**.
  - MAP at the 2,500 rpm hold creeping upward, which means backpressure.
  - Weak pull below 2,500 rpm.
  - The original brief rated this HIGH.
- **Certainty.** Medium-low. Low vacuum is non-specific, and `diag.js` corrects idle MAP for any KOEO MAP
  offset first.
- **Cheap check.** Measure cold valve lash with a feeler gauge (screw-and-locknut adjusters). The Jazz
  shop manual lists IN 0.15–0.19 mm and EX 0.26–0.30 mm cold, but that page is for the L15A
  ([Jazz service manual](https://hondziarze.duckdns.org/jazz/A00/HTML/0R/SAA5E0R000000000000NDAT01.HTML)),
  so confirm the L12B figure. For restriction, a backpressure gauge in the upstream O2 port: under
  1.5 psi at idle and under 2.5 psi at 2,500 rpm.

### 5. MAP sensor reading high (`map_sensor`)
- **Signature.**
  - KOEO MAP more than 3 kPa above the barometer. The gauge's BMP280 sits in the cabin, which is at
    ambient pressure to within a fraction of a kPa. If the baro is unavailable, set `meta.altitudeM`.
  - At full throttle, MAP at or above the barometer, when it should be 2–8 kPa below.
  - Negative trims in every region.
- **Certainty.** High for the KOEO offset; it is a 30-second test with no ambiguity beyond the 1 kPa PID
  resolution.
- **Cheap check.** Back-probe the sensor signal. Also inspect the O-ring and vacuum port for oil or carbon
  (they can bias the reading or make it laggy).

### 6. EVAP purge stuck open / leaking injector (`purge_injector`, `decel_cut`)
- **Signature.**
  - Idle trims negative (< −8 %) but near normal off idle: a fixed extra fuel flow matters most when
    airflow is smallest.
  - During decel fuel-cut, the O2 stays above 0.45 V even though the injectors are commanded off: that
    is a leaking injector.
  - Motor's Trouble Shooter names a stuck or sticking purge valve as the prime suspect for a rich
    mixture, and recommends checking trims at idle, 1,500 and 2,500 rpm
    ([Motor, June 2018](https://www.motor.com/magazine-summary/trouble-shooter-june-2018/)).
- **Certainty.** Medium.
- **Cheap check.** Pinch or plug the purge hose at warm idle. If STFT jumps by +5 % or more, the purge
  valve was flowing when it should be shut.

### 7. Clutch slip (`clutch_slip`)
- **Signature.** At full throttle in 4th or 5th, engine rpm rises above the locked rpm/speed ratio for
  that gear, or flares with no gain in speed.
- **Expected ratios.** Gear ratios 3.307 / 1.750 / 1.171 / 0.853 / 0.727 with a 4.625 final drive
  ([Honda Indonesia Brio spec sheet](http://rustandihondamobilsukabumi.blogspot.com/2015/04/spesifikasi-honda-brio.html)),
  and a 175/65 R14 tyre (rolling circumference ≈ 1.78 m)
  ([auto-data](https://www.auto-data.net/en/honda-brio-i-facelift-2016-1.2-i-vtec-88hp-33159)):

  | Gear | 1st | 2nd | 3rd | 4th | 5th |
  |---|---|---|---|---|---|
  | rpm per km/h | 143.5 | 75.9 | 50.8 | 37.0 | 31.5 |

  So 100 km/h in 5th ≈ 3,150 rpm. These ratios come from a dealer repost of an Indonesian sheet whose
  table is partly garbled, so `diag.js` **learns** each gear's real ratio from light-load driving and only
  uses the table to label gears.
- **Thresholds.** A median excess above 5 % at full throttle, or 3 or more rpm flares, is a slipping
  clutch. Under 2 % is normal: the integer speed PID adds about ±1–2 % noise.
- **Certainty.** High when the test is done.
- **Fit with the owner's info.** Clutch feel is fine and the car is a 5MT, so this is probably not the
  cause. But it is free to test, and it would also show in the highway figure.

### 8. Knock retard / carbon (`knock_retard`)
- **Signature.** Sudden timing drops of 5° or more under steady or rising load during the pulls, or
  light-cruise timing under ~18° (healthy ~25–38°). E20's higher octane makes fuel-driven knock less
  likely, so if this shows up, carbon or the plugs are more likely.
- **Certainty.** Medium.
- **Cheap check.** Pull the plugs, look at the coil boots for carbon tracking, and borescope the pistons.

### 9. Misfire (`misfire`)
- **Signature.**
  - Mode 01 has no misfire counter, so `diag.js` only uses P030x codes, idle rpm jitter, and lean O2
    spikes with positive trims.
  - That last pattern matters: unburnt oxygen from a misfire reads lean, so the ECU *adds* fuel and the
    car ends up rich.
- **Certainty.** Low without Mode 06.

### Driving pattern (`driving_pattern`, `economy`)
- **What it measures.** From the city drive log: share of time stopped, share of fuel burned standing
  still, and what the km/L would have been without idling. From the cruises: steady-state km/L. A healthy
  Brio does ~20–25 km/L at a steady 40–60 km/h.
- **How to read it.** If steady-state economy is healthy but the car sits 35 % of the time at
  ~0.6 L/h, traffic is the explanation. If steady-state economy is also poor, it isn't.
- **Caveat.** The gauge's `fuel` figure is derived from airflow (MAP × rpm), not measured from the
  injectors. It cannot see a leaking injector, and brim-to-brim fill-ups remain the ground truth.

---

## 4. Guided test sequence (laptop in the car, companion app Diagnose tab)

Do them in this order. One cold morning plus a 30-minute drive covers everything. The app shows each test's
`conditions` live; `diag.js` marks a check `insufficient` (and says what's missing) when its test wasn't done.

| # | Test (`id`) | How | What it reveals |
|---|---|---|---|
| 1 | **Key on, engine off** (`koeo`) | Parked overnight, ignition ON, don't start, 30 s | MAP vs barometer (MAP sensor offset); ECT vs IAT after a cold soak (ECT sensor bias) |
| 2 | **Cold start to warm idle** (`cold_start`) | Start, idle parked, A/C and loads off, until 85 °C or 20 min | Warm-up time and plateau (thermostat), time to closed loop, cold idle behaviour |
| 3 | **Warm idle, A/C off** (`warm_idle`) | 3 min hands off | Idle rpm and hunting amplitude, idle MAP/vacuum, idle trims (vacuum leak vs purge), idle fuel L/h |
| 4 | **Warm idle, A/C on** (`idle_ac`) | 2 min | Idle-control margin: rpm should step up and stay steady |
| 5 | **2,500 rpm hold** (`hold_2500`) | Neutral, steady 60 s | O2 switching / bias, downstream mirroring (cat), off-idle trims, MAP creep (restriction) |
| 6–8 | **Steady cruise 40 / 60 / 80** (`cruise_40/60/80`) | Flat road, 4th / 5th / 5th, 60–90 s each | Coolant sag (thermostat), trims per load region, downstream O2 (rich?), steady km/L |
| 9 | **Gentle pull** (`pull_gentle`) | 3rd, ~⅓ pedal, 1,500→4,000 rpm, ×2 | Timing under part load (knock retard) |
| 10 | **Full-throttle pull** (`pull_wot`) | 3rd, 2,000→5,500 rpm, where safe and legal | MAP at WOT vs baro (MAP high?), timing dips, enrichment |
| 11 | **Decel fuel cut** (`decel_cut`) | From 60 km/h in 4th, lift off, coast in gear to 1,500 rpm, ×2–3 | Fuel cut engaging (O2 < 0.2 V); O2 staying rich = injector leak |
| 12 | **Clutch slip** (`clutch_slip`) | 4th at 40 km/h → floor to 4,500 rpm; 5th at 50 km/h → floor to 4,000 rpm | rpm/speed ratio vs the gear's locked ratio |
| 13 | **Normal city drive** (`city_drive`) | ≥ 15 min, usual route | Idle share, open-loop/enrichment share, real-world km/L split |

**Reading the result list.**
- `likely` = the signature is present with corroboration.
- `suspect` = a partial or ambiguous signature.
- `ok` = tested and normal.
- `insufficient` = not tested, or the data is missing.

Results are ranked by verdict, then confidence. Work through `nextStep` from the top: each one is the
cheap physical check that confirms the result.

---

## 5. Thresholds used by `diag.js` (warm engine unless noted)

| Quantity | Healthy | Flag |
|---|---|---|
| KOEO MAP − baro | within ±3 kPa | > +3 suspect, > +5 likely (reads high) |
| WOT MAP − baro | −8…−2 kPa | above baro + 2 kPa |
| ECT − IAT after cold soak | ±5 °C | > 5 suspect, > 8 likely |
| Time to 80 °C at idle from cold | ~8–15 min | > 20 min; never in 15+ min |
| Cruise ECT (≥ 50 km/h) | 82–95 °C | < 80 suspect, < 75 likely |
| Warm idle rpm | ~700–800 | > 900 |
| Idle hunting (detrended p95−p5) | < 60 rpm | 60–150 suspect, > 150 likely |
| Idle vacuum (baro − MAP) | 64–75 kPa | < 63 suspect, < 58 likely |
| Total trim (E20) | −8…+12 % (centre ≈ +4) | outside; pattern by region decides the cause |
| Upstream O2 at 2,500 (2 Hz log) | ≥ 3 side changes/10 s, p5 < 0.2 V, p95 > 0.7 V | slow and/or narrow |
| Downstream O2 | steady 0.55–0.80 V | > 0.8 V sustained = rich past cat; swing ratio > 0.7 = cat worn |
| Decel fuel cut O2 | < 0.2 V | > 0.45 V |
| Clutch: rpm above locked ratio at WOT | < 2 % | > 2.5 % suspect, > 5 % likely |
| Warm idle fuel | 0.5–0.8 L/h | > 1.0 L/h |

---

## 6. Data the gauge doesn't provide yet that would sharpen this

1. **Fast O2 logging.** A "diag mode" that polls only PIDs 0x14 and 0x15 at ≥ 10 Hz during the
   2,500 rpm hold. At ~2 Hz the switching rate is aliased, and lazy-sensor detection rests on the voltage
   range alone.
2. **Mode 06** (on-board monitor test results: misfire counts per cylinder, O2 response times, catalyst
   monitor) and **Mode 07** (pending codes). A pending P0128, P0171 or P0420 shows up long before the MIL.
3. **PID 0x44, commanded equivalence ratio**, if the ECU supports it. It shows open-loop enrichment
   directly, the key to the "rich but trims look fine" case.
4. **PID 0x01 readiness bits and PIDs 0x30/0x31** (warm-ups and distance since codes were cleared). These
   show whether the LTFT and the monitors were reset at the recent service.
5. **The gauge's own BMP280 temperature (cabin ambient) in each sample**, for the cold-soak ECT/IAT
   comparison.
6. **Fuel level (PID 0x2F)**, if supported, to cross-check the airflow-based `fuel` estimate over a tank.
7. **A/C compressor and radiator-fan state, and clutch/brake switches.** These need Honda Mode 22
   enhanced PIDs (unconfirmed on the L12B). They would separate A/C idle load from idle-control faults and
   make the clutch-slip check immune to the pedal being half pressed.
8. **Honda enhanced injector pulse width (Mode 22)**, if it can be found. It would turn `fuel` from an
   estimate into a measurement.
