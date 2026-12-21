#!/usr/bin/env python3
"""
make_photo.py -- builds assets/gauge_photo.jpg (the sim page background) from Media/CGG.jpeg.

    python sim/assets/make_photo.py      (from Dev/; needs Pillow + numpy)

Crops the original photo around the gauge, blacks out the lit screen (the live TFT canvas is
overlaid there) and darkens the 8 lit LED slits (the sim draws them lit or unlit).
All coordinates below are in ORIGINAL photo pixels (1206x1060); page.js uses the same numbers
minus CROP's origin. The original in Media/ is never modified.
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', '..', '..', 'Media', 'CGG.jpeg')
OUT = os.path.join(HERE, 'gauge_photo.jpg')

CROP = (400, 150, 1060, 900)                        # x0, y0, x1, y1 -> 660 x 750
SCREEN = [(532.7, 548.1), (812.2, 540.6), (807.0, 753.7), (529.6, 752.2)]   # TL TR BR BL of the lit area
LED_X = [566.0, 602.0, 637.5, 673.5, 710.0, 747.5, 784.5, 822.5]          # slit centres
LED_BAR = (540, 768, 848, 846)                      # region lit by the LEDs (housing glow included)

def main():
    im = Image.open(SRC).convert('RGB')
    a = np.asarray(im).astype(np.float32)
    # 1) LED bar: feathered mask; inside it the photo is pushed down to unlit-housing tones,
    #    keeping a faint trace of the slit shapes.
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle(LED_BAR, radius=10, fill=255)
    m = np.asarray(m.filter(ImageFilter.GaussianBlur(6))).astype(np.float32)[..., None] / 255
    lum = a.mean(2, keepdims=True)
    dark = np.array([20, 18, 20], np.float32) + lum * np.array([0.10, 0.09, 0.10], np.float32)
    a = a * (1 - m) + dark * m
    # 2) screen: paint near-black (the canvas covers it; this kills the orange fringe at its edges)
    s = Image.new('L', im.size, 0)
    ImageDraw.Draw(s).polygon([(x + dx, y + dy) for (x, y), (dx, dy) in zip(SCREEN, [(-3, -3), (3, -3), (3, 3), (-3, 3)])], fill=255)
    s = np.asarray(s.filter(ImageFilter.GaussianBlur(1.5))).astype(np.float32)[..., None] / 255
    a = a * (1 - s) + np.array([6, 6, 8], np.float32) * s
    out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).crop(CROP)
    out.save(OUT, 'JPEG', quality=88, optimize=True, progressive=True)
    print(f'wrote {OUT} {out.size} {os.path.getsize(OUT) // 1024} KB')

if __name__ == '__main__':
    main()
