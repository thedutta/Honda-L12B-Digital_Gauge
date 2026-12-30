#!/data/data/com.termux/files/usr/bin/sh
# bootswitch: swap the head unit's boot logo + boot animation between DUTTA and HONDA, no laptop needed.
#
#   bootswitch            menu (shows which set is installed)
#   bootswitch dutta      install the DUTTA set      (gauge: BOOT SCREEN -> DUTTA SYNC)
#   bootswitch honda      install the HONDA set      (gauge: BOOT SCREEN -> HONDA SYNC)
#   bootswitch status     which set is installed
#
# Termux can't write the unit's /apd folder, but the vendor updater (com.hcn.autoupdate) can: it copies a
# top-level zxdzlogo*.png from a USB stick to /apd/zxdzlogo.png, and an apd_* folder's contents into /apd/
# (it says "config file running" and restarts the unit). So the stick stays plugged into the head unit with
# both sets on it:
#   brio_boot/dutta/zxdzlogo.png   brio_boot/dutta/bootanimation.zip
#   brio_boot/honda/zxdzlogo.png   brio_boot/honda/bootanimation.zip
# A switch copies one set to where the updater looks (zxdzlogo.png, apd_brio/media/bootanimation.zip)
# and starts the import. The import also resets the launcher layout and EQ.

STICK=""
for d in /storage/udisk* /storage/usbotg* /storage/*-*; do
  [ -d "$d/brio_boot" ] && { STICK="$d"; break; }
done
[ -n "$STICK" ] || { echo "bootswitch: no USB stick with a brio_boot folder found. Plug it into the head unit."; exit 1; }

sum() { md5sum "$1" 2>/dev/null | cut -d' ' -f1; }
current() {
  a=$(sum /apd/media/bootanimation.zip); l=$(sum /apd/zxdzlogo.png); cur="unknown"
  for n in dutta honda; do
    [ "$a" = "$(sum "$STICK/brio_boot/$n/bootanimation.zip")" ] && [ "$l" = "$(sum "$STICK/brio_boot/$n/zxdzlogo.png")" ] && cur=$n
  done
  echo "$cur"
}

# leftovers from the last switch: once that set is installed, take it off the stick, or the updater imports it
# again at every boot (each import restarts the unit and resets the launcher + EQ)
unstage() { rm -rf "$STICK"/apd_* "$STICK"/zxdzlogo*.png; sync; }
staged=$(sum "$STICK/apd_brio/media/bootanimation.zip")
[ -n "$staged" ] && [ "$staged" = "$(sum /apd/media/bootanimation.zip)" ] && { unstage; echo "(cleared the last switch's files off the stick)"; }

case "$1" in
  dutta|honda) want=$1 ;;
  status) echo "installed: $(current)"; exit 0 ;;
  "")
    echo "installed now: $(current)"
    echo "  1) DUTTA   (gauge: BOOT SCREEN -> DUTTA SYNC)"
    echo "  2) HONDA   (gauge: BOOT SCREEN -> HONDA SYNC)"
    printf "pick 1 or 2: "; read k
    case "$k" in 1) want=dutta ;; 2) want=honda ;; *) echo "nothing changed"; exit 0 ;; esac ;;
  *) echo "usage: bootswitch [dutta|honda|status]"; exit 1 ;;
esac

[ "$(current)" = "$want" ] && { echo "$want is already installed."; exit 0; }
SET="$STICK/brio_boot/$want"
[ -f "$SET/bootanimation.zip" ] && [ -f "$SET/zxdzlogo.png" ] || { echo "bootswitch: $SET is missing files"; exit 1; }
touch "$STICK/.bootswitch_w" 2>/dev/null && rm -f "$STICK/.bootswitch_w" || {
  echo "bootswitch: the stick is read-only from Termux. Run termux-setup-storage once, then try again."; exit 1; }

echo "staging $want on the stick..."
rm -rf "$STICK"/apd_* "$STICK"/zxdzlogo*.png
mkdir -p "$STICK/apd_brio/media"
cp "$SET/bootanimation.zip" "$STICK/apd_brio/media/bootanimation.zip" && cp "$SET/zxdzlogo.png" "$STICK/zxdzlogo.png" || {
  echo "bootswitch: copy failed"; exit 1; }
sync
[ "$(sum "$STICK/apd_brio/media/bootanimation.zip")" = "$(sum "$SET/bootanimation.zip")" ] || { echo "bootswitch: copy check failed"; exit 1; }

echo "starting the import: the unit says 'config file running' and restarts (launcher + EQ reset)."
echo "set the gauge to BOOT SCREEN -> $(echo $want | tr a-z A-Z) SYNC."
am start -n com.hcn.autoupdate/.LocalUpdateActivity >/dev/null 2>&1 || echo "couldn't start the updater; restart the head unit to import."
# watch for the files to land in /apd, then clear them off the stick before the restart, if there's time
for i in $(seq 1 90); do
  [ "$(current)" = "$want" ] && { unstage; echo "installed; the unit restarts now."; exit 0; }
  sleep 1
done
echo "not installed yet. If the unit restarted, run bootswitch once more afterwards to tidy the stick."
