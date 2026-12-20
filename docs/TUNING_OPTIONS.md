# Tuning options: 2012 Brio 1.2 i-VTEC (L12B), E20 fuel

Researched December 2026. **Car:** L12B 1,198 cc SOHC i-VTEC, about 87–88 PS @ 6,000 rpm and 109 Nm @ 4,500 rpm. 5MT. MAP speed-density fuelling, Keihin ECU, OBD-II over CAN 500k. Running E20 fuel on a calibration made for E10.

**Read this first.** At 9–10 km/L highway with weak torque below 2,500 rpm, the car has a fault. It does not need a tune. A healthy L12B does 16–19 km/L. No bolt-on or remap closes a 40–50 % efficiency gap. The fault list (exhaust lash, cat, knock retard, thermostat, O2, brake drag) is in [`DIAGNOSTIC_BRIEF.md`](DIAGNOSTIC_BRIEF.md). Several "tunes" below are those same fixes, and they are marked **[= diag #N]**. Do them first. Every number that follows assumes a healthy engine.

**Labels on claims:**
- **MEASURED**: dyno or controlled test by someone other than the seller.
- **VENDOR**: marketing or template figure from the seller.
- **ESTIMATE**: my own reasoning or physics.

---

## Summary

| Mod | Cost (INR, rough) | Expected gain | Effort | Risk | Verify on the gauge |
|---|---|---|---|---|---|
| Fix diagnostic faults (lash, cat, drag, thermostat) **[= diag]** | ₹0–15k, depending on the fault | Large if a fault exists: back toward 16–19 km/L and normal low-end | Varies | Low | Per `DIAGNOSTIC_BRIEF.md`: idle MAP, cruise MAP/load, timing, ECT, trims |
| Valve lash check/adjust **[= diag #1]** | ₹1.5–3k labour + ₹500–900 cover gasket | Restores lost low-end if the exhaust lash is tight. Zero if it's in spec | 1–2 h, cold engine | Low | Warm idle MAP drops toward 25–32 kPa; load at idle falls |
| Spark plugs (NGK IZFR6K13 / Denso SKJ20DR-M13, see note) **[= diag #3]** | ₹2.8–3.6k for 4 | Restores misfire/knock losses on old plugs. Zero on fresh ones | 30 min | Low | Timing (0E) holds instead of dropping at 1,500–2,500 rpm part throttle; smoother idle RPM |
| Throttle body clean + idle relearn | ₹0–1.5k | Smoother idle, better tip-in. ~0 hp | 1 h | Low (idle hunt if relearn skipped) | Idle RPM steady 700–800; idle TPS/MAP back to baseline |
| OEM paper air filter (fresh) | ₹400–800 | Restores flow only if the old one is clogged | 5 min | None | WOT MAP near ambient (~97–100 kPa at sea level). A big shortfall means restriction |
| Engine oil 0W-20 (confirm on filler cap) | ₹2.5–4k with filter | About 1 % FE vs thick or overdue oil (ESTIMATE) | 30 min | None | Cruise load % at fixed speed, trended |
| Tyres at placard pressure, alignment, remove junk weight | ₹0–1.5k | 1–3 % FE (ESTIMATE) | 15 min | None | Neutral coast-down 60→20 km/h time gets longer |
| Fuel grade: regular E20 vs XP95 | XP95 costs more | ~0. Regular E20 already measured ~98 RON (MEASURED, Autocar) | None | None | Timing (0E) under load: same on both = no benefit |
| One tank of XP100 (E0) as a test, not a fix | ~₹1.5–2k extra per tank | Shows how much of your FE loss is E20 (expect 2–6 %) | None | None | LTFT drops a few % on E0; compare km/L |
| ECU reset / adaptation relearn | ₹0 | Clears trims learnt during a fault. Not a power mod | 10 min | None | LTFT re-converges within ±5 % (E20: up to +8 %) |
| ECU remap (OBD flash, Autotuner-class tool) | ₹10–25k (ESTIMATE, no published price) | VENDOR: +4 PS / +7 Nm (template). Realistic: 0–3 % on a stock NA engine | Shop visit | Medium: unproven maps, warranty/insurance, brick risk | Timing (0E) map vs stock; 3rd-gear 2,500→5,000 rpm time; trims |
| Panel filter (K&N 33-2422 / BMC FB862/01) in stock box | ₹7–8k | ~0 hp. MEASURED on a Honda K20: performance filters −1.4…−3.1 hp vs OEM | 5 min | Low (oiled filter can foul the MAP/IAT sensor if over-oiled) | WOT MAP, IAT at cruise |
| Stock box + cold-air inlet/snorkel to the bumper + heat shield | ₹500–3k DIY | Lower IAT in traffic → keeps timing. 0–2 % (ESTIMATE) | 2–3 h | Low–medium (water if inlet is placed low) | IAT vs ambient at idle and cruise |
| Open-cone "CAI" / short ram in the engine bay | ₹1.5–15k | 0 to negative: heat soak (MEASURED trend; VENDOR claims 5–10 bhp) | 1 h | Medium: water, dust, CEL, warranty | IAT rises 15–30 °C over ambient at idle |
| Header/exhaust | ₹15–30k | Only pays off with a remap. Likely removes a close-coupled cat → PUC/CEL issues | Shop | High (emissions) | Downstream O2 (15), P0420 |

---

## Section 1: Tunes you can do today (no new intake)

### 1.1 Rule out the faults first

The things that "restore lost power" on a 14-year-old L12B are mostly the hypotheses in `DIAGNOSTIC_BRIEF.md`. Run that protocol first and keep the log as your baseline. Every later change is judged against it.

- A clogged cat (diag #2) or brake drag (diag #6) alone can explain a 9–10 km/L figure.
- No remap or intake will fix either of those.

### 1.2 Valve lash **[= diag #1]**

L-series heads use screw-and-locknut rocker adjusters. They are not hydraulic.

- **Spec (Honda Jazz service manual, L-series):** intake 0.15–0.19 mm, exhaust 0.26–0.30 mm. Adjust only with the head below 38 °C. [Honda Jazz SM: Valve Clearance Adjustment](https://hondziarze.duckdns.org/jazz/A00/HTML/B0/SAA3EB0A14680200000MBAT00.HTML)
- The same figures appear for the L15A Fit ([cartipsdaily](https://cartipsdaily.com/honda-fit-valve-adjustment)). They match the brief.
- The mirror does not name the engine on that page. Confirm the spec with a Honda workshop for the L12B before you adjust.
- **Why it matters:** exhaust lash closes up with wear. A valve that doesn't fully seat loses compression, which hurts low-rpm torque and idle vacuum most. That matches your symptom.
- **Gauge:**
  - Warm idle MAP should fall back toward 25–32 kPa.
  - Idle load (04) should drop.
  - RPM climb rate in the 1,500–2,500 band should improve. Use the same pull as diag test 2.

### 1.3 Spark plugs **[= diag #3]**

- **Part numbers:**
  - Honda's L-series service manual lists **NGK IZFR6K13** and **Denso SKJ20DR-M13**.
  - Gap 1.2–1.3 mm new. Do not re-gap iridium plugs. Torque 18 N·m with a little anti-seize. ([Honda Jazz SM: Spark Plug Inspection](https://hondziarze.duckdns.org/jazz/A00/HTML/P0/SAA3EP0A26100055901MAAT00.HTML))
  - That page is tagged L15A. The L12B uses the same head family and the same plug thread and reach. Honda's genuine part 12290-RB1-003 (IZFR6K) is cross-listed for Brio and Amaze ([PartSouq](https://partsouq.com/en/shop/product/12290RB1003-honda-spark-plug-izfr6k/13580362)).
  - Verify against your plug box or a Honda counter. Do **not** use the BKR6E-11 often sold as "Jazz 1.2". That plug is for the older twin-spark L12A.
- **Interval:** a Team-BHP owner reports Brio iridiums can last ~1 lakh km. Autodoc lists 30,000 km / 18 months for the DD1 Brio ([Autodoc](https://club.autodoc.co.uk/manuals/engine/spark-plug/honda/brio)).
  - On a 2012 car with unknown history, replace them.
  - Inspect the coil boots for carbon tracking at the same time.
- **Gauge:** at 1,500–2,500 rpm and 40–70 % throttle, timing (0E) should stop collapsing toward 0°. Idle RPM jitter should shrink.

### 1.4 Throttle body clean + relearn

- Honda's procedure: remove the throttle body and wipe it with a cleaner-soaked towel. Don't spray it directly, and don't clean the shaft bearing area (it washes out the moly coating). ([Honda Jazz SM: Throttle Body Cleaning](https://hondziarze.duckdns.org/jazz/A00/HTML/DL/SAA3EDLA20336359401LBAT00.HTML))
- **Drive-by-wire cars:** Honda then calls for an ECM reset and an **ETCS learn** with the HDS scan tool ([ETCS learn](https://hondziarze.duckdns.org/jazz/A00/HTML/E1/SAA3EE1K72100000000BBAT00.HTML)).
- **First check whether your 2012 Brio has a throttle cable or drive-by-wire.** I could not confirm which from a source.
  - If there is a cable from the pedal, it's mechanical, and idle is held by an IAC valve. That valve is worth cleaning too.
- **Idle relearn without HDS (generic Honda method, community-documented):**
  1. Reset the ECM: pull the ECU/BACKUP fuse or the battery negative for a few minutes.
  2. Start the engine with all loads off. Hold ~3,000 rpm in neutral until the radiator fan cycles on.
  3. Let it idle untouched for about 10 minutes.

  Source: [Rick's Free Auto Repair Advice](https://ricksfreeautorepairadvice.com/idle-relearn-procedure-honda/). On a DBW car, the HDS ETCS learn is the proper step, and an Honda workshop can do it.
- **Gain:** idle quality and tip-in feel. ~0 hp.
- **Gauge:** warm idle RPM steady at 700–800. Idle TPS (11) and MAP back to your baseline. STFT settles.

### 1.5 Filter, oil, tyres, weight

- **Air filter:** fit a fresh OEM paper filter.
  - An independent dyno of five filters on a Honda K20 found OEM paper within 0.5 hp of the best. The performance filters were 1.4–3.1 hp **worse**. **MEASURED** ([The Drive](https://www.thedrive.com/features/dyno-testing-air-filters-9-to-90-in-my-civic-si-do-any-make-power)).
  - Gauge check: at WOT near 5,000 rpm, MAP should sit within a few kPa of ambient. A large gap means intake restriction.
- **Oil:** Honda specifies 0W-20 for its recent L-series petrols. Read your oil filler cap or manual and use that grade.
  - Avoid 15W-40 or 20W-50 "for an old engine". Thick oil costs fuel economy (ESTIMATE ~1 %).
- **Tyres and drag:**
  - Set pressures to the door-jamb placard, cold.
  - Get an alignment.
  - Clear the boot.
  - Remove roof carriers or open windows at highway speed.
  - Gauge: a longer neutral coast-down time 60→20 km/h, on the same road both directions, means less drag. This overlaps diag #6.

### 1.6 Fuel octane on E20

- India's regular petrol is now E20. Autocar India measured **regular E20 at 98.2 RON and XP95 at 98.8 RON**, so premium buys essentially no knock margin. **MEASURED** ([Autocar India](https://www.autocarindia.com/auto-features/e20-fuel-gets-big-jump-in-octane-rating-437382)).
  - Your L12B was calibrated for 91 RON. It already has more octane than it can use.
- **E20 fuel economy cost:**
  - ARAI's controlled tests: 2–6 %. **MEASURED**, methodology unpublished ([Business Today](https://www.businesstoday.in/india/story/e20-fuel-efficiency-arai-finds-up-to-6-mileage-loss-rules-out-engine-breakdowns-541001-2026-07-04)).
  - Autocar's real-world BS4 tests: up to 10–12 %. Small sample, with E10 recreated using a higher-octane blend ([Autocar India](https://www.autocarindia.com/auto-features/do-older-bs4-cars-have-a-higher-drop-in-fuel-efficiency-on-e20-petrol-438071)).
  - Either way, E20 explains a few km/L at most, not 16 → 9.
- **Useful experiment:** XP100 is ethanol-free (E0, MTBE-oxygenated) per Autocar's lab tests. One tank of it, logged, shows how much of your loss is E20.
  - Expect LTFT (07) to drop a few % and km/L to rise ~5 %.
  - If km/L barely moves, the fault is elsewhere.

### 1.7 ECU resets and adaptations

- After any fix (lash, plugs, cat), reset the ECU as in 1.4 so the old fuel trims don't linger. Then drive 30–50 km of mixed driving.
- This is not a power mod. A reset will not "unlock" anything.
- **Gauge:** LTFT should settle at about −5…+8 % on E20. If it pins above +10 % after a reset, look for a vacuum leak or an O2 fault (diag #5).

### 1.8 ECU remap / flash / piggyback: what actually exists

- **Hondata:** no support. FlashPro covers Civic, Accord, CR-V, Integra and RDX, plus the 2007–08 US Fit only. No Brio, City, Amaze or L12B ([hondata.com](https://hondata.com/)).
- **KTuner:** no support. Its coverage is K-series, L15 turbo, J-series V6 and US Fit years. Nothing for the Indian L12B Keihin ECU ([Hybrid Racing listing](https://www.hybrid-racing.com/products/ktuner-v1-2-ecu-flash-tuning-package)).
- **EcuTek:** I found Honda guides only for modern Civic platforms. Nothing for the L12B ([EcuTek Civic guide](https://ecutek.atlassian.net/wiki/x/OYJa)).
- **Haltech:** its L-engine page explicitly says the L12/L13 models are not covered ([Haltech](https://support.haltech.com/portal/en/kb/articles/l-engine)).
- **Autotuner: the one new and real option.** On 17 June 2026 Autotuner added OBD read/write ("Normal Read" over the diagnostic port, with checksum correction) for Honda/Acura **Keihin** ECUs on SH7058, SH72543, TC1782 and TC275 MCUs. The coverage list names **"1.2 i-VTEC (L12B)" and the Brio, City and Jazz** ([Autotuner](https://www.autotuner.com/blogs/news/honda-shxxxx-tcxxxx)). Caveats:
  1. It is a professional tool. Indian remap shops buy it. You don't.
  2. Your 2012 ECU's MCU is unknown. Read the ECU part number (37820-xxx-xxx) and have a shop confirm it reads before paying.
  3. Being able to flash the ECU is not the same as having a good map. Nobody publishes an L12B calibration with dyno proof.
- **Indian remappers:**
  - Quantum Tuning's India sites (Delhi/GT Tunerz, Pune/Black Box Performance, Chandigarh, Kochi) list the Brio 1.2 at **87 → 91 bhp, 109 → 116 Nm**. **VENDOR**: the page says its graph is "an automated template", not a measurement ([Quantum Delhi](https://delhi.quantumtuning.in/ecu-remap-chip-tuning-performance-results.aspx?type=Cars&make=Honda&range=Brio&model=Brio+-+1.2+-+87-BHP+%2801%2F2011+-+Present%29)).
  - European file-service sites show similar template figures for the Jazz 1.3/1.5 (+8–14 hp). One lists 253 → 267 Nm for a 1.5 NA petrol, which is obviously a copy-paste error, and a good example of why template numbers mean nothing.
  - A 2012–13 Team-BHP thread says only Kiirus was remapping i-VTECs, and that Kiirus "were honest about there not being a substantial jump".
- **Piggybacks:** I found no Unichip or Race Dynamics PowerTRONIC car fitment for the Brio, Jazz or Amaze petrol. Race Dynamics' car product (R200) is a full standalone ECU, not a piggyback.
- **E20-specific maps:** none published for the L12B.
  - In principle a map can add a little ignition advance to use E20's ~98 RON, and rescale fuel for ethanol's stoichiometry (ESTIMATE: maybe 2–4 % mid-range).
  - In practice the stock ECU already corrects fuelling through LTFT. The timing gain is what you'd be paying for, and nobody has shown it on a dyno for this engine.
- **Verdict:** an OBD remap is now technically possible on at least some L12B ECUs. Expect 0–3 % on a stock NA 1.2, with unknown quality.
  - It is only worth doing once the car is healthy.
  - Insist on a before/after dyno on *your* car, plus a copy of the stock file.
  - Verify with the gauge:
    - Timing (0E) at 2,000–3,500 rpm should be higher than stock, with no knock-driven drops.
    - LTFT should be near 0.
    - 3rd-gear 2,500→5,000 rpm times should improve (see 2.6).

---

## Section 2: Tunes with a cold air intake

### 2.1 What a CAI can and can't do on this engine

- The L12B at stock power flows roughly 75–80 g/s at redline (ESTIMATE). The stock airbox and paper filter are sized for that. The MEASURED Honda filter test above found the stock airbox is **not** the bottleneck on a much more powerful Honda.
- On speed-density, the ECU computes airflow from MAP, RPM, **IAT** and a volumetric-efficiency (VE) table. A freer intake raises VE only a little.
- **Cooler air** is what helps. It is denser, and the ECU may hold more timing.
  - Rule of thumb: ~1 % power per 10 °C IAT, from K&N's own write-up (**VENDOR**) ([K&N heat-soak test](https://www.knfilters.com/blog/intake-heat-soak-showdown-k-n-versus-oe/)).
  - Physics gives about 1.5–3 % per 10 °C (ESTIMATE).
  - So a CAI that drops IAT by 10 °C is worth roughly 1–2 hp. One that *raises* IAT loses that much.
- **Open cones in the engine bay heat-soak.** In Indian traffic at 35 °C ambient, expect IAT 20–30 °C above ambient at idle (ESTIMATE). Your gauge will show this directly.
- Indian buyer guide: stock NA engines gain **0–2 bhp** from a CAI, against 5–10 bhp marketing claims. Real gains come with a remap/exhaust, and engine warranty is typically voided ([VahanBazaar](https://vahanbazaar.in/tips/cold-air-intake-filter-india-vahanbazaar)).

### 2.2 What's sold for the Brio/Amaze L-series

- **Panel filters for the stock box:**
  - **K&N 33-2422**, listed for Brio/Amaze 1.2 2011+ ([K&N](https://www.knfilters.com/air-filters/honda/brio/1.2l-l4-gas/2012)), ~₹7,300 at Riders Junction.
  - **BMC FB862/01**, listed for City/Amaze/BR-V/Jazz/Brio, ~₹7,700 ([Ride Adventure](https://rideadventure.in/products/bmc-air-filter-honda-city-amaze-br-v-jazz-brio-fb862-01)).
  - Both are reusable. Neither has independent dyno data on this engine. Flow claims are **VENDOR**.
- **True CAI kits** (sealed tube to the bumper or fender): I found **no** Brio-specific kit from K&N, AEM, Injen, BMC CDA or Simota.
  - What's sold locally is generic universal cone filters with a pipe, ₹1.5–5k, plus fitment by the shop.
  - Treat "Brio CAI" listings as universal parts.

### 2.3 Better alternative: stock airbox + cold inlet + heat shielding

This gets the one benefit that matters (lower IAT) while keeping the resonator, the sealed box and the water protection.

1. Keep the OEM box and a fresh OEM paper filter (or the K&N/BMC panel if you want reusable).
2. Make sure the box's inlet snout draws from outside the engine bay, behind the grille or headlamp.
   - If the snout's opening sits inside the bay, extend it with a 50–63 mm rubber or PU duct towards the grille opening.
   - Keep the opening **high**, above the bumper beam line, not in the lower bumper.
3. Seal gaps between the box and the bonnet/radiator area with foam strip, and add reflective heat tape or a shield between the box and the exhaust manifold.
4. Cost ₹500–3k DIY. Gain: IAT closer to ambient in traffic. Probably 0–2 % at the top end, but better timing retention in summer (ESTIMATE).

### 2.4 Does it need a remap?

- **Panel filter or inlet relocation:** no. Closed-loop trims (STFT/LTFT) cover small VE changes at cruise.
- **Open cone / short ram:** the different tract shape shifts VE and changes the airflow past the MAP sensor.
  - At part throttle the trims will absorb it. Watch LTFT move.
  - At WOT the ECU runs open-loop and cannot correct, so the mixture shifts uncorrected.
  - Usually this is harmless at small deltas. It isn't "tuned" either.
- **Real gains need all three together:** intake + header/exhaust + a remap matched to them. On this engine even that is single-digit hp (ESTIMATE, consistent with Jazz/City NA template claims of ~+10 %).

### 2.5 Risks

- **Water:**
  - A sealed OEM box with a high inlet is the safe layout.
  - Hydrolock needs a submerged inlet. Rain or spray alone does not hydrolock an engine ([CorkSport](https://www.corksport.com/blog/hydrolock/)).
  - Indian monsoon flooding regularly reaches bumper height, so low-mounted cones and fender-well CAIs are the dangerous ones.
  - If you fit one, add a bypass valve, and never drive through water deeper than the hub.
- **Dust:** open cones pass more fine dust on Indian roads. Cylinder and ring wear costs more than any power gain ([VahanBazaar](https://vahanbazaar.in/tips/cold-air-intake-filter-india-vahanbazaar)).
- **Oiled filters:** over-oiling can coat the throttle body and the MAP/IAT sensor. Oil lightly.
- **CEL:** unlikely from an intake alone on speed-density. Possible lean codes if the tube leaks after the sensor.
- **Warranty, insurance, PUC:**
  - Warranty is moot on a 2012 car.
  - An undeclared modification can be grounds for denying an insurance claim.
  - The legal position under MV Act Sec. 52 is unclear.
  - PUC usually passes with an intake alone. It usually fails with a cat delete.

### 2.6 Complementary mods: only with an intake

- **Header / free-flow exhaust:**
  - Team-BHP's own guide says it must be a full kit including the header, not an end can.
  - Most small Honda L-series designs use a **close-coupled cat in or near the manifold**. Confirm on your car. A header that deletes or moves it will set P0420, likely fail PUC, and cost low-rpm torque you already lack.
  - Not recommended for this car's use.
- **Remap:** see 1.8. It is the only way to recalibrate for intake + exhaust changes.

### 2.7 A/B test method with your gauge

Test the stock car first (after the Section 1 fixes), then the mod. Change one thing at a time.

1. **Conditions:**
   - Same road stretch, flat, run in both directions.
   - Same time of day and ambient (±3 °C).
   - Same fuel tank, half full.
   - Tyres at the same pressure, A/C off, windows up.
2. **Warm up:** ECT ≥ 85 °C, then 10 minutes of driving so IAT stabilises.
3. **Pulls:**
   - 3rd gear, WOT, 2,000 → 6,000 rpm. Do 3 runs each direction.
   - Log RPM, speed, MAP, IAT, ECT, TPS, timing, STFT, LTFT and load at ≥ 10 Hz if the bus allows.
   - The time from **2,500 → 5,000 rpm** in 3rd is your primary metric. It's more repeatable than 0–100 because there's no launch or shift.
   - Also record 40→80 km/h in 4th (WOT) as a real-world in-gear number.
4. **Traffic soak:** 10 minutes idle or crawl, then log IAT minus ambient. This is where open cones lose.
5. **Cruise:** steady 80 km/h in 5th for 60 s. Compare MAP, load and LTFT for the FE effect.
6. **Pass criterion:** the median time must improve by more than the run-to-run spread, which is typically ±2–3 % on public roads.
   - If IAT at the start of the pull is higher with the mod, it failed, whatever it sounds like.
   - Optional: the gauge can estimate wheel power from (mass × acceleration × speed) using the speed PID. Use it for comparison only.

---

## Skip these

| Mod | Why |
|---|---|
| Open cone filter in the engine bay | Heat soak raises IAT. Same or less power, more dust, water risk. |
| "Performance" drop-in filter for power | Measured equal or slightly worse than OEM paper on a Honda. Fine only as a reusable filter. |
| XP95 / premium petrol | Regular E20 already tests ~98 RON, and the engine was calibrated for 91. |
| Iridium "upgrade" plugs (multi-tip, "power" plugs) | The stock plug is already iridium. Fit the OEM part number. |
| Plug-in "chip" / OBD power boxes / "fuel saver" dongles | No tuning function. Many are LED dongles. |
| Throttle-response controllers (pedal boxes) | DBW only. Changes pedal map, not power. Also check whether yours is even DBW. |
| Thicker oil / "engine restore" additives | Cost fuel economy and mask real faults like lash or rings. |
| Throttle body spacers, vortex/"turbo" fans in the intake | No measurable effect on port-injected NA engines. |
| Header / cat delete / straight pipe | Loses low-end torque on a 1.2, sets codes, fails PUC. |
| Bigger wheels / wider low-profile tyres | More weight and rolling drag. FE and acceleration get worse. |
| Remap *before* fixing the faults | A map cannot fix tight valves, a choked cat or dragging brakes. |

---

### Sources (beyond inline)
- Team-BHP: "How to modify / tune your car" advice; Modifying Honda Jazz thread (2012–13, Kiirus remap remark, VTEC ~3.5–4k rpm in Brio).
- Autocar India: E20 octane test; BS4 E20 fuel-economy test; XP100 ethanol-free finding.
- Business Today: ARAI E20 study (2–6 %).
- Autotuner: Honda Keihin SH/TC OBD support (17 June 2026).
- Quantum Tuning India: Brio 1.2 template figures.
