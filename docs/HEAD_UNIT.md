# Head unit: matching boot screens

How the car's cheap aftermarket Android head unit was given a boot logo and boot animation that start in
step with the gauge. Nothing here needs root, ADB or opening the dash.

<img src="../Media/sync-dutta.jpg" width="600" alt="Cold start: the head unit and the gauge showing the same dutta still">

## The unit

- Sold as a "TS9 / Android 14 / 4 GB" unit. It is really a **MediaTek MT8163 on Android 9**, 1280×720, vendor
  `hcn`. The fake specs come from `/apd/hcnconfig.cfg`.
- **No root, and ADB over the network is off.** The settings and boot files live in `/apd`, which normal apps
  (Termux included) can read but not write.
- Codes: **Developer options** `2024.11.08` (tap it into the build-number prompt). **Factory menu** (in car
  settings) `000000`.

## Getting files onto it: the vendor updater

The built-in updater (`com.hcn.autoupdate`) watches USB sticks, and it *can* write `/apd`:

| On the stick (FAT32) | What happens |
|---|---|
| `zxdzlogo*.png` (top level) | Copied to `/apd/zxdzlogo.png` straight away. This is the still logo shown at power-on. 720×1280, **portrait** (the unit rotates it). |
| `apd_<anything>/…` folder | Its contents are copied into `/apd/` at the next boot. The unit shows "config file running" and restarts. |
| `apd_<anything>/media/bootanimation.zip` | Becomes the boot animation that plays after the logo (replaces the Android video). |
| `apd_<anything>/logo/*.png` | Adds logos to the factory menu's logo picker (`/apd/logo/`). |

Remove the stick once the unit has restarted. An import also resets the launcher layout and the EQ.

## The boot animation zip

A standard Android `bootanimation.zip`: PNG frames, **stored with no compression** (Android won't play a
compressed one), with this `desc.txt`:

```
1280 720 30
c 1 0 part0      plays once: the still, the fade, the particles assembling
p 0 0 part1      loops until Android has finished booting
c 1 0 part2      plays once: the zoom into the home screen
```

`Media/headunit/bootanim/make_bootanim.py` builds both sets from the gauge's own drawing code (same glyphs,
particle maths and timings as `Dev/lib/Ui/Ui.cpp`, scaled 3× and centred):

- `bootanimation_dutta.zip`: the dutta still, a fade to black, then the particle splash.
- `bootanimation_honda.zip`: the WELCOME TO HONDA / AIRLINES card, a fade to black, then the same dutta
  particles.

Matching logos are in `Media/headunit/` (`zxdzlogo.png` for dutta, `zxdzlogo_honda.png` for HONDA). **Always
swap the logo and the animation as a pair**, and set the gauge to match.

## Syncing with the gauge

The gauge and the head unit get power together, but the head unit's logo only appears ~5.9 s later and its
animation runs on Android's schedule, not a clock. So the gauge copies the head unit's timing, measured
from filmed cold starts. The figures are in `Dev/include/theme.h`:

| Constant | Value | Meaning |
|---|---|---|
| `kSyncStillAtMs` | 5800 | the still appears with the head unit's logo |
| `kSyncStillInMs` | 300 | how fast it comes up |
| `kSyncFadeAtMs` | 19400 | both screens fade to black |
| `kSyncFadeMs` | 400 | length of that fade |
| `kSyncDiveAtMs` | 32700 | the zoom into the cards / home screen |

On the gauge: **SETTINGS → SYSTEM → BOOT SCREEN**

- **DUTTA SYNC** goes with the dutta logo and `bootanimation_dutta.zip`.
- **HONDA SYNC** goes with the HONDA logo and `bootanimation_honda.zip`.

Any button skips straight to the cards. If the two screens drift apart (after a head-unit firmware update,
say), film a cold start, find the frame where each screen changes, and adjust the constants.

## Switching without a laptop (untested)

`Media/headunit/bootswitch.sh` is a Termux script (`bootswitch dutta|honda|status`). It stages a set from
`brio_boot/{dutta,honda}/` on a stick left in the unit, then starts the updater's import. It hasn't been
tried on the unit yet.

## Remote shell (for development)

Termux on the unit can run a small agent (`debugdutta`) that long-polls a server on a laptop on the same
Wi-Fi, so commands can be run on the unit without ADB. It runs as an ordinary app, so it can read `/apd` and
logs but can't change them.
