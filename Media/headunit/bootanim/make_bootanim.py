"""Build head-unit boot animations (Android bootanimation.zip) that match the gauge's boot screens.

dutta: the gauge's particle splash (same glyphs, particle maths and timings as Dev/lib/Ui/Ui.cpp),
       scaled 3x from the gauge's 320x240 to the head unit's 1280x720.
honda: the gauge's WELCOME TO HONDA / AIRLINES card, faded in and out.

Each zip: part0 plays once, part1 loops until Android has booted, part2 plays once at the end.
Run: python make_bootanim.py <out_dir>
"""
import math, os, sys, zipfile, io
from PIL import Image, ImageDraw, ImageFont, ImageChops

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
W, H, FPS = 1280, 720, 30
S = 3.0                                   # gauge px -> head-unit px
OX = (W - 320 * S) / 2                    # centre the gauge's 4:3 frame
FONTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'Dev', 'assets', 'fonts')

def c565(v): return (((v >> 11) & 31) * 255 // 31, ((v >> 5) & 63) * 255 // 63, (v & 31) * 255 // 31)

# ---- "dutta" glyphs (from Ui.cpp) ----
PIECE = [0,4,0, 0,5,8, 0,4,18, 0,5,26, 1,4,36, 1,4,44, 1,5,26, 2,4,52, 2,4,60, 2,5,68,
         3,4,52, 3,4,60, 3,5,68, 4,5,78, 4,4,88, 4,5,96, 4,4,106, 4,5,114]
PTS = [5,0.9,7,0,7,10,5,10, 0,3.8,0.8,3,5,3,5,5,0,5, 0,5,2,5,2,8,0,8, 0,8,5,8,5,10,0.8,10,0,9.2,
       0,3,2,3,2,8,0,8, 5,3,7,3,7,10,5,10, 1,1.3,3,0.3,3,8,1,8, 0,3,6,3,5.4,5,0,5,
       1,8,6,8,6,10,1.8,10,1,9.2, 0.6,3,6.2,3,7,3.8,7,5,0.6,5, 5,5,7,5,7,10,5,10,
       0,6.8,0.8,6,5,6,5,7.4,0,7.4, 0,7.4,2,7.4,2,8.6,0,8.6, 0,8.6,5,8.6,5,10,0.8,10,0,9.2]
LX = [0.0, 8.2, 16.4, 23.6, 30.8]; SLANT = 0.26; UNIT = 6.8
WORD_W = 37.8 + 10 * SLANT
X0 = (320 - WORD_W * UNIT) / 2; Y0 = (240 - 10 * UNIT) / 2 - 4
ASM, HOLD, ZOOM, SCAN = 2700, 2000, 700, 1143

def pieces(letter=None):
    for i in range(0, len(PIECE), 3):
        l, n, o = PIECE[i:i + 3]
        if letter is None or l == letter: yield l, [(PTS[o + 2 * k], PTS[o + 2 * k + 1]) for k in range(n)]
def gx(l, x, y): return X0 + (LX[l] + x + (10 - y) * SLANT) * UNIT
def gy(y): return Y0 + y * UNIT
def inside(poly, x, y):
    sgn = 0
    for k in range(len(poly)):
        (ax, ay), (bx, by) = poly[k], poly[(k + 1) % len(poly)]
        c = (bx - ax) * (y - ay) - (by - ay) * (x - ax)
        if c != 0:
            s = 1 if c > 0 else -1
            if sgn and s != sgn: return False
            sgn = s
    return True
def hash01(i, k):                                  # the gauge's integer hash (Ui.cpp, v1.0.25): same particles
    h = (i * 7919 + k * 104729 + 12345) & 0xFFFFFFFF
    for _ in range(3):
        h ^= (h << 13) & 0xFFFFFFFF
        h ^= (h >> 17) & 0x7FFF
        h ^= (h << 5) & 0xFFFFFFFF
    return (h & 0xFFFFFF) / 16777216.0
def ease_out_cubic(t): return 1 - (1 - t) ** 3
def smooth(t): t = max(0.0, min(1.0, t)); return t * t * (3 - 2 * t)

HUES = [c565(v) for v in (0xF800, 0xFA80, 0xEC08, 0xFC40, 0xFD00, 0xFEA0, 0xFFE0, 0x9CF3, 0xC618, 0xFFFF)]
RED_DEEP, RED, RED_HOT = c565(0x48A2), c565(0xE985), c565(0xFA46)

# particles: one per 2.5 gauge px inside the letters (as the gauge)
P = []
pitch = 2.5
for l in range(5):
    polys = [p for _, p in pieces(l)]; g = pitch / UNIT
    y = 0.15
    while y < 10:
        x = 0.15
        while x < 7.2:
            if any(inside(p, x, y) for p in polys):
                i = len(P)
                tx, ty = gx(l, x, y) - 1, gy(y) - 1
                ang = hash01(i, 3) * 6.2832; rad = 190 + hash01(i, 4) * 170
                sx, sy = 160 + math.cos(ang) * rad * 1.3, 120 + math.sin(ang) * rad
                dx, dy = tx - sx, ty - sy; dl = math.hypot(dx, dy) + 1e-3
                P.append(dict(tx=tx, ty=ty, sx=sx, sy=sy, nx=-dy / dl, ny=dx / dl,
                              dl=hash01(i, 1) * 1050, dur=1200 + hash01(i, 2) * 450,
                              hue=9 if hash01(i, 9) < 0.5 else int(hash01(i, 7) * 9) % 9,
                              rot=(110 + hash01(i, 8) * 90) / 256 * 2 * math.pi,
                              sw=(hash01(i, 5) - 0.5) * 140, wait=hash01(i, 6) <= 0.4))
            x += g
        y += g
SWX, SWY = 160, Y0 + 5 * UNIT                 # swirl centre: middle of the word
print('particles', len(P))

def hu(x, y): return OX + x * S, y * S      # gauge -> head unit coordinates

SPLIT_R, SPLIT_A, SCAN_RED = c565(0xEA8B), c565(0xF507), c565(0xF800)
def blend_bg(c, a): return tuple(int(v * max(0.0, min(1.0, a)) + 0.5) for v in c)   # gauge blend(kBg=black, c, a)
ZC = ((gx(2, 7, 5) + gx(3, 0, 5)) / 2, gy(5.5))    # the dive's centre: the gap between the t's

def word_layer(d, color, ox=0.0, oy=0.0, zoom=1.0):
    """gauge splashPrep + splashFill: the word's pieces, offset (gauge px) then scaled about the dive centre."""
    for l, p in pieces():
        pts = []
        for x, y in p:
            X, Y = gx(l, x, y) + ox, gy(y) + oy
            pts.append(hu(ZC[0] + (X - ZC[0]) * zoom, ZC[1] + (Y - ZC[1]) * zoom))
        d.polygon(pts, fill=color)

def word_and_effects(d, t, zoom=1.0, fade_out=0.0):
    """gauge splashFrame + drawSplash for everything but the particles: split shadow, glitch, word, scan line."""
    t_hold = ASM
    solid = max(0.0, min(1.0, (t - (t_hold - 300)) / 300.0))       # the solid word fades in over the particles
    if solid <= 0: return
    gslot = int(t // 80)
    glitch = t > t_hold + 250 and hash01(gslot, 7) > 0.88          # gauge: only until the dive; here the hold loops
    glitch = glitch and zoom < 2.0
    if zoom < 2.0:                                                 # red split shadow, 3 px up (6 px on a glitch)
        sh = 6.0 if glitch else 3.0
        word_layer(d, blend_bg(SPLIT_R, (0.9 if glitch else 0.6) * solid * (1 - fade_out)), 0.0, -sh, zoom)
    if glitch:                                                     # amber split, 4 px right, 1 px up
        word_layer(d, blend_bg(SPLIT_A, 0.7), 4.0, -1.0, zoom)
    wx = 2.0 if glitch and hash01(gslot, 9) > 0.5 else 0.0
    word_layer(d, blend_bg((255, 255, 255), solid * (1 - fade_out)), wx, 0.0, zoom)
    if t > t_hold and zoom < 1.05:                                 # scan line: full width, sweeping DOWN over 1.5x the word
        w_top, w_bot = Y0, Y0 + 10 * UNIT
        span = 1.5 * (w_bot - w_top + 12); top = (w_top + w_bot) * 0.5 - span * 0.5
        sy = int(top + ((t - t_hold) * span / SCAN) % span)
        y = sy * S
        d.rectangle([0, y, W - 1, y + S - 1], fill=SCAN_RED)

def dutta_frame(t):
    """t in ms from the start of the gauge splash (its particle clock)."""
    im = Image.new('RGB', (W, H)); d = ImageDraw.Draw(im)
    solid = max(0.0, min(1.0, (t - (ASM - 300)) / 300.0))
    if solid < 1.0:                                                # particles (gauge: drawn while the word is not solid)
        for i, q in enumerate(P):
            dt = t - q['dl']
            if dt <= 0:
                if q['wait']:
                    X, Y = hu(q['sx'], q['sy']); d.rectangle([X, Y, X + 2 * S - 1, Y + 2 * S - 1], fill=RED_DEEP)
                continue
            uraw = dt / q['dur']; u = min(1.0, uraw); e = ease_out_cubic(u); bow = q['sw'] * 4 * e * (1 - e)
            px = q['sx'] + (q['tx'] - q['sx']) * e + q['nx'] * bow
            py = q['sy'] + (q['ty'] - q['sy']) * e + q['ny'] * bow
            a = q['rot'] * (1 - e); cs, sn = math.cos(a), math.sin(a)
            ox, oy = px - SWX, py - SWY
            px, py = SWX + ox * cs - oy * sn, SWY + ox * sn + oy * cs
            w = smooth((uraw - 1) * 1024 / 300) if uraw > 1 else 0.0   # landed: white over ~0.3 s (gauge)
            c = tuple(int(h + (255 - h) * w) for h in HUES[q['hue']])
            sz = (3 if e > 0.5 else 2) * S
            X, Y = hu(px, py); d.rectangle([X, Y, X + sz - 1, Y + sz - 1], fill=c)
    word_and_effects(d, t)
    return im

def dutta_zoom_frame(tz):
    """the dive (gauge: scale 30^(zu^2) about the gap between the t's; the word fades over the last 40 %)."""
    zu = tz / ZOOM; z = 30 ** (zu * zu)
    fade_out = max(0.0, min(1.0, (zu - 0.6) / 0.4))
    im = Image.new('RGB', (W, H)); d = ImageDraw.Draw(im)
    word_and_effects(d, ASM + HOLD + tz, zoom=z, fade_out=fade_out)
    return im

# ---- honda card ----
def font(f, style, size):
    ft = ImageFont.truetype(os.path.join(FONTS, f), size); ft.set_variation_by_name(style); return ft
def honda_card():
    SS = 2; s = 3 * SS
    im = Image.new('RGB', (W * SS, H * SS)); d = ImageDraw.Draw(im)
    title = font('Orbitron.ttf', b'Black', 21 * s); label = font('SpaceGrotesk.ttf', b'Medium', 10 * s)
    white, soft = (255, 255, 255), (156, 156, 156)
    m = 12 * s; cx = cy = m; ch = H * SS - 2 * m
    def track(x, y, t, f, c, anchor, sp):
        for k in t:
            if k == '\u00b7':
                bb = d.textbbox((x, y), 'N', font=f, anchor=anchor); r = 2.1 * SS
                w = d.textlength('N', font=f) * 0.7; mx = x + w / 2; my = (bb[1] + bb[3]) / 2
                d.ellipse([mx - r, my - r, mx + r, my + r], fill=c); x += w + sp; continue
            d.text((x, y), k, font=f, fill=c, anchor=anchor); x += d.textlength(k, font=f) + sp
    track(cx + 16 * s, cy + 14 * s, "IGNITION \u00b7 ON", label, soft, 'lt', s)
    track(cx + 16 * s, cy + ch // 2 + 2 * s, "WELCOME TO", title, white, 'ls', s)
    track(cx + 16 * s, cy + ch // 2 + 32 * s, "HONDA", title, white, 'ls', s)
    track(cx + 16 * s, cy + ch - 20 * s, "A I R L I N E S", label, soft, 'lm', s)
    return im.resize((W, H), Image.LANCZOS)

def ease_in_out_sine(t): t = max(0.0, min(1.0, t)); return -(math.cos(math.pi * t) - 1) / 2

def write_zip(path, parts, desc):
    """parts: list of (name, [frames]); stored (uncompressed), as bootanimation requires."""
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_STORED) as z:
        def put(n, data):                            # fixed timestamps: the same frames give the same zip (and md5)
            z.writestr(zipfile.ZipInfo(n, date_time=(2026, 1, 1, 0, 0, 0)), data, zipfile.ZIP_STORED)
        put('desc.txt', desc)
        for name, frames in parts:
            for k, im in enumerate(frames):
                b = io.BytesIO(); im.save(b, 'PNG', optimize=True)
                put(f'{name}/{k:04d}.png', b.getvalue())
    print(path, os.path.getsize(path) // 1024, 'KB')

def frames(fn, ms): return [fn(k * 1000 / FPS) for k in range(int(round(ms * FPS / 1000)))]

# dutta: part0 = assemble + one hold; part1 = hold loop (one scan sweep); part2 = the dive, once booted
# DUTTA SYNC (gauge v1.0.25): open on the bootloader's still logo, fade it to black in 400 ms, then the particles,
# so the logo -> animation hand-off is seamless and the gauge (fading at the same moment) stays in step
# the gauge's DUTTA SYNC still word is its hold frame at ASM + 700 ms (scan line parked there): render exactly that,
# and write it as the bootloader logo too (landscape + the unit's portrait zxdzlogo.png), so all three match
still = dutta_frame(ASM + 700)
HUDIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
still.save(os.path.join(HUDIR, 'dutta_logo_1280x720.png'))
still.convert('RGBA').rotate(90, expand=True).save(os.path.join(HUDIR, 'zxdzlogo.png'))
blk = Image.new('RGB', (W, H), (0, 0, 0))
fade = [Image.blend(still, blk, (k + 1) / (0.4 * FPS)) for k in range(int(0.4 * FPS))]
d0 = fade + frames(dutta_frame, ASM + HOLD)
d1 = frames(lambda t: dutta_frame(ASM + HOLD + t), SCAN)
d2 = frames(dutta_zoom_frame, ZOOM)
write_zip(os.path.join(OUT, 'bootanimation_dutta.zip'), [('part0', d0), ('part1', d1), ('part2', d2)],
          f"{W} {H} {FPS}\nc 1 0 part0\np 0 0 part1\nc 1 0 part2\n")

# honda (gauge HONDA SYNC, v1.0.26): the bootloader logo IS the card; part0 = logo -> black (400 ms) + card fades
# in (1.1 s), part1 = card held until Android is ready, part2 = fade out (0.7 s) -- exactly the gauge's timeline
card = honda_card(); black = Image.new('RGB', (W, H))
card.save(os.path.join(HUDIR, 'honda_airlines_1280x720.png'))
card.convert('RGBA').rotate(90, expand=True).save(os.path.join(HUDIR, 'zxdzlogo_honda.png'))
h0 = [Image.blend(card, black, (k + 1) / (0.4 * FPS)) for k in range(int(0.4 * FPS))]
h0 += [Image.blend(black, card, ease_in_out_sine((k + 1) / (1.1 * FPS))) for k in range(int(1.1 * FPS))]
h1 = [card] * FPS
h2 = [Image.blend(card, black, ease_in_out_sine((k + 1) / (0.7 * FPS))) for k in range(int(0.7 * FPS))]
write_zip(os.path.join(OUT, 'bootanimation_honda.zip'), [('part0', h0), ('part1', h1), ('part2', h2)],
          f"{W} {H} {FPS}\nc 1 0 part0\np 0 0 part1\nc 1 0 part2\n")

# previews
for name, fr in (('dutta', d0 + d2), ('honda', h0 + h2)):
    fr[0].save(os.path.join(OUT, f'preview_{name}.gif'), save_all=True, append_images=[f.resize((640, 360)) for f in fr[1::2]],
               duration=int(2000 / FPS), loop=0) if False else None
    strip = [fr[int(k * (len(fr) - 1) / 7)].resize((320, 180)) for k in range(8)]
    sheet = Image.new('RGB', (320 * 4, 180 * 2))
    for k, f in enumerate(strip): sheet.paste(f, ((k % 4) * 320, (k // 4) * 180))
    sheet.save(os.path.join(OUT, f'preview_{name}.png'))
