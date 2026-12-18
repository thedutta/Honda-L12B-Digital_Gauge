#!/usr/bin/env python3
"""Build the car firmware and package a single flashable image.

    ~/.platformio/penv/Scripts/python.exe tools/make_release.py        (from Dev/)

Writes release/brio_gauge_v<FW_VERSION>_factory.bin (bootloader + partition table +
boot_app0 + app, flash at 0x0) and release/brio_gauge_v<FW_VERSION>_app.bin (app only,
0x10000), plus SHA256SUMS.txt. The LittleFS data partition is not in the image: the
recorder formats it on first boot, and reflashing the app never erases recorded runs.
"""
import hashlib, os, re, shutil, subprocess, sys

DEV = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV = 'brio_gauge'
HOME = os.path.expanduser('~')
PIO = os.path.join(HOME, '.platformio', 'penv', 'Scripts' if os.name == 'nt' else 'bin', 'pio')
ESPTOOL = os.path.join(HOME, '.platformio', 'packages', 'tool-esptoolpy', 'esptool.py')
BOOT_APP0 = os.path.join(HOME, '.platformio', 'packages', 'framework-arduinoespressif32', 'tools', 'partitions', 'boot_app0.bin')


def version():
    src = open(os.path.join(DEV, 'include', 'config.h'), encoding='utf-8').read()
    return re.search(r'#define\s+FW_VERSION\s+"([^"]+)"', src).group(1)


def main():
    ver = version()
    print(f'Building {ENV} v{ver} ...')
    subprocess.run([PIO, 'run', '-e', ENV], cwd=DEV, check=True)
    build = os.path.join(DEV, '.pio', 'build', ENV)
    out = os.path.join(DEV, 'release')
    os.makedirs(out, exist_ok=True)
    factory = os.path.join(out, f'brio_gauge_v{ver}_factory.bin')
    app = os.path.join(out, f'brio_gauge_v{ver}_app.bin')
    subprocess.run([sys.executable, ESPTOOL, '--chip', 'esp32c3', 'merge_bin', '-o', factory,
                    '--flash_mode', 'dio', '--flash_freq', '80m', '--flash_size', '4MB',
                    '0x0', os.path.join(build, 'bootloader.bin'),
                    '0x8000', os.path.join(build, 'partitions.bin'),
                    '0xe000', BOOT_APP0,
                    '0x10000', os.path.join(build, 'firmware.bin')], check=True)
    shutil.copyfile(os.path.join(build, 'firmware.bin'), app)
    with open(os.path.join(out, 'SHA256SUMS.txt'), 'w') as f:
        for p in (factory, app):
            f.write(f'{hashlib.sha256(open(p, "rb").read()).hexdigest()}  {os.path.basename(p)}\n')
    print(f'\nRelease written to {out}:')
    for p in (factory, app):
        print(f'  {os.path.basename(p)}  {os.path.getsize(p) / 1024:.0f} KB')
    print('\nFlash (gauge on USB):')
    print(f'  python -m esptool --chip esp32c3 write_flash 0x0 release/{os.path.basename(factory)}')


if __name__ == '__main__':
    main()
