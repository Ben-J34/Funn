#!/usr/bin/env python3
"""Peint les images du style Dessin : tout est tracé ici, rien ne vient d'une photo.

Usage : python3 tools/peint.py [pierre]     (tout, ou la seule image nommée ; demande Pillow, numpy et scipy ; écrit dans src/assets/peint)

  pierre     G clarté, R et B pente du relief : la lumière accroche les cassures sans grain
  bois, paille       clarté seule, moyenne neutre
  feuillage  mêmes six cases que `feuillage.*.webp` (`LEAF`) ; R clarté de chaque feuille, V du creux (0) au dessus (1), A découpe
  herbes     mêmes huit cases que `herbes.*.webp` (`HERB`), en couleurs
  pin        une branche, comme le feuillage
  nuages     six nuages ; R clarté, V liseré, B hauteur, A découpe
"""
import math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'assets', 'peint')
R = random.Random(5)


# --- Pierre : une photo passée au pinceau (filtre de Kuwahara), dont on garde la pente.
def cells(n, count, seed, stretch, warp):
    """Pavage raccordable : pour chaque point, le numéro de sa facette et son écart au cœur, en fractions de l'image."""
    r = np.random.default_rng(seed)
    k = int(round(count ** 0.5))
    heart = (np.stack(np.meshgrid(np.arange(k), np.arange(k)), -1).reshape(-1, 2) + r.uniform(0.05, 0.95, (k * k, 2))) / k
    turn, long = r.uniform(0, math.pi, k * k), r.uniform(1, stretch, k * k)
    y, x = np.mgrid[0:n, 0:n] / n
    x, y = x + warp[0], y + warp[1]
    best, own, ox, oy = np.full((n, n), 1e9), np.zeros((n, n), int), np.zeros((n, n)), np.zeros((n, n))
    for c in range(k * k):
        dx, dy = (x - heart[c, 0] + 0.5) % 1 - 0.5, (y - heart[c, 1] + 0.5) % 1 - 0.5
        a, b = dx * math.cos(turn[c]) + dy * math.sin(turn[c]), dy * math.cos(turn[c]) - dx * math.sin(turn[c])
        d = (a / long[c]) ** 2 + (b * long[c]) ** 2
        m = d < best
        best[m], own[m], ox[m], oy[m] = d[m], c, dx[m], dy[m]
    return own, ox, oy, r


def stone():
    """Roche taillée : de grandes facettes, chacune fendue en éclats. Une marche tournée vers la lumière porte une arête claire, l'autre une fente."""
    n, out = 1536, 1024
    r = np.random.default_rng(11)
    soft = lambda s: (lambda v: v / np.abs(v).max())(gaussian_filter(r.standard_normal((n, n)), s, mode='wrap'))
    warp = [soft(45) * 0.01 + soft(9) * 0.0016 for _ in 'xy']
    high, gx, gy = np.zeros((n, n)), np.zeros((n, n)), np.zeros((n, n))
    for count, seed, tilt, step, stretch in ((16, 3, 0.62, 0.05, 1.42), (121, 5, 0.44, 0.012, 1.3)):
        own, ox, oy, q = cells(n, count, seed, stretch, warp)
        a, b, h = q.normal(0, tilt, count), q.normal(0, tilt * 1.25, count), q.uniform(-step, step, count)
        high += h[own] + a[own] * ox + b[own] * oy
        gx += a[own]
        gy += b[own]
    # Lumière d'en haut, un peu de gauche. `gy` descend avec l'image : une face qui monte vers le bas regarde le ciel.
    light = (-0.36, -0.93)
    v = 0.5 + 0.2 * np.tanh(-(gx * light[0] + gy * light[1]) * 1.1)
    toward = lambda d: np.roll(high, (-round(light[1] * d), -round(light[0] * d)), (0, 1))
    lip, crack = np.clip(high - toward(5), 0, 0.03) / 0.03, np.clip(toward(4) - high, 0, 0.03) / 0.03
    # La main n'appuie pas partout : arêtes et fentes naissent, s'épaississent et se perdent.
    press = lambda: np.clip(soft(26) * 2.2 + 0.35, 0, 1)
    lip, crack = lip * press(), crack * (0.35 + 0.65 * press())
    shade = sum(np.clip(toward(d) - high - d / n * 0.7, 0, 0.03) / 0.03 for d in (12, 21, 33)) / 3
    v = v + gaussian_filter(lip, 0.9, mode='wrap') * 0.26 - gaussian_filter(crack, 0.9, mode='wrap') * 0.3 - gaussian_filter(shade, 4, mode='wrap') * 0.15
    # Coups de brosse, couchés en travers, et quelques éclats plus clairs.
    long = gaussian_filter(r.standard_normal((n, n)), (2, 22), mode='wrap')
    v = v + long / long.std() * 0.016 + soft(40) * 0.05
    small = lambda a: np.asarray(Image.fromarray(a.astype('f')).resize((out, out), Image.BOX))
    pack = lambda d: np.clip(0.5 + d, 0, 1)
    v, sx, sy = small(np.clip(v / v.mean() * 0.5, 0, 1)), small(gaussian_filter(gx, 3, mode='wrap')), small(gaussian_filter(gy, 3, mode='wrap'))
    Image.fromarray((np.stack([pack(sx * 0.17), v, pack(-sy * 0.17)], 2) * 255).astype('uint8')).save(f'{OUT}/pierre.webp', quality=86, method=6)


# --- Bois et paille : des coups de pinceau, raccordés d'un bord à l'autre.
def poly(d, W, H, pts, v):
    for ox in (-W, 0, W):
        for oy in (-H, 0, H):
            q = [(x + ox, y + oy) for x, y in pts]
            if max(p[0] for p in q) >= 0 and min(p[0] for p in q) <= W and max(p[1] for p in q) >= 0 and min(p[1] for p in q) <= H:
                d.polygon(q, fill=v)


def stroke(d, W, H, x, y, long, wide, v, bend, a=0, tip=0.15):
    left, right, n = [], [], 9
    for i in range(n + 1):
        t = i / n
        k = min(1, t / tip) if t < tip else min(1, (1 - t) / tip) if t > 1 - tip else 1
        px, py = x + bend * math.sin(t * 3.1) + math.sin(a) * long * t, y + math.cos(a) * long * t
        left.append((px - wide * k, py))
        right.append((px + wide * k, py))
    poly(d, W, H, left + right[::-1], v)


def bark(d, W, H):
    d.rectangle((0, 0, W, H), fill=108)
    for _ in range(330):
        stroke(d, W, H, R.random() * W, R.random() * H, R.uniform(.12, .4) * H, R.uniform(.008, .028) * W, R.choice([92, 104, 118, 130, 142, 150]), R.uniform(-.02, .02) * W, 0, .4)
    for _ in range(70):
        x, y, L, w, b = R.random() * W, R.random() * H, R.uniform(.12, .34) * H, R.uniform(.004, .011) * W, R.uniform(-.03, .03) * W
        stroke(d, W, H, x + w * 1.6, y, L, w * .8, 176, b, 0, .5)
        stroke(d, W, H, x, y, L, w, 58, b, 0, .5)


def straw(d, W, H):
    d.rectangle((0, 0, W, H), fill=80)
    for _ in range(1500):
        stroke(d, W, H, R.random() * W, R.random() * H, R.uniform(.25, .6) * H, R.uniform(.0025, .0062) * W, int(min(225, max(62, R.gauss(132, 36)))), R.uniform(-.012, .012) * W, R.gauss(0, .07), .3)


def sheet(name, paint):
    im = Image.new('L', (1024, 1024), 128)
    paint(ImageDraw.Draw(im), 1024, 1024)
    a = np.asarray(im.resize((512, 512), Image.LANCZOS)).astype(float)
    Image.fromarray(np.clip(a / a.mean() * 127, 0, 255).astype('uint8')).save(f'{OUT}/{name}.webp', quality=78, method=6)


# --- Feuilles.
def upside(im):
    """Le jeu lit ces planches à partir du bas."""
    return im.transpose(Image.FLIP_TOP_BOTTOM)


Z = 2  # dessiné deux fois plus grand
CELL = 512


def bleed(im, r=6):
    """Étend les teintes sous la découpe : aucun liseré sombre au bord."""
    a = np.asarray(im).astype(float).copy()
    al = a[..., 3] / 255
    w = gaussian_filter(al, r) + 1e-3
    for c in range(3):
        a[..., c] = np.where(al > .03, a[..., c], gaussian_filter(a[..., c] * al, r) / w)
    return Image.fromarray(np.clip(a, 0, 255).astype('uint8'))


def blade(d, x, y, a, long, wide, tone, high, curve=0.0, slim=.78, lobe=0):
    """Une feuille pliée : un versant clair, un sombre, une nervure. `a` : cap, 0 vers le haut, en radians."""
    up, down, mid, n = [], [], [], 16
    px, py, dirn = x, y, a
    for i in range(n + 1):
        t = i / n
        k = math.sin(math.pi * min(1, t ** slim)) ** .85 * wide * (1 + lobe * math.sin(t * 40))
        nx, ny = math.cos(dirn), math.sin(dirn)
        mid.append((px, py))
        up.append((px - nx * k, py - ny * k))
        down.append((px + nx * k, py + ny * k))
        dirn += curve / n
        px += math.sin(dirn) * long / n
        py -= math.cos(dirn) * long / n
    f = lambda v: (int(max(0, min(255, tone + v))), int(max(0, min(255, high))), 0, 255)
    d.polygon(up + mid[::-1], fill=f(20))
    d.polygon(down + mid[::-1], fill=f(-15))
    d.line(mid[:n - 2], fill=f(40), width=max(1, int(wide * .14)))


def bunch(many, long, spread, squash=1.0):
    im = Image.new('RGBA', (CELL * Z, CELL * Z), (150, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = CELL * Z / 2
    spots = sorted(((R.random() ** .55 * spread * Z, R.random() * 6.283) for _ in range(many)), key=lambda q: -q[0])
    for r, a in spots:  # le bord d'abord, le cœur par-dessus
        l = long * R.uniform(.75, 1.2) * Z
        deep = 1 - r / (spread * Z)
        turn = a + math.pi / 2 + R.uniform(-1.1, 1.1)
        x, y = c + math.cos(a) * r - math.sin(turn) * l / 2, c + math.sin(a) * r * squash + math.cos(turn) * l / 2
        blade(d, x, y, turn, l, l * R.uniform(.3, .38) / 1.7, 118 + 70 * (R.random() * .75 + .25 * deep), 255 * (.35 + .65 * deep), R.uniform(-.5, .5))
    return bleed(im.resize((CELL, CELL), Image.LANCZOS))


def frond(pairs, long, wide, rise, lobes):
    """Fougère ou palme : l'attache en bas, des folioles par paires, de plus en plus courtes."""
    im = Image.new('RGBA', (CELL * Z, CELL * Z), (150, 0, 0, 0))
    d = ImageDraw.Draw(im)
    W = CELL * Z
    for i in range(pairs):
        t = i / pairs
        y = W * (.985 - .9 * t)
        size = W * long * math.sin(math.pi * min(1, .2 + .8 * t)) ** .7
        for s in (-1, 1):
            tone = 140 + (18 if s < 0 else -12) + R.uniform(-10, 10)
            a = s * (rise - .55 * t + R.uniform(-.05, .05))
            if not lobes:
                blade(d, W / 2, y, a, size, W * wide, tone, 120 + 120 * t, s * .35)
                continue
            # Chaque foliole est elle-même une petite plume.
            for k in range(lobes, 0, -1):
                u = k / lobes
                x1, y1 = W / 2 + math.sin(a) * size * u * .86, y - math.cos(a) * size * u * .86
                for e in (-1, 1):
                    blade(d, x1, y1, a + e * .75, size * .3 * (1.15 - .75 * u), W * wide, tone + e * 8, 120 + 120 * t)
            blade(d, W / 2, y, a, size, W * wide * .9, tone, 120 + 120 * t, 0)
    d.line([(W / 2, W), (W / 2, W * .06)], fill=(200, 200, 0, 255), width=int(W * .009))
    return bleed(im.resize((CELL, CELL), Image.LANCZOS))


def broad():
    im = Image.new('RGBA', (CELL * Z, CELL * Z), (150, 0, 0, 0))
    d = ImageDraw.Draw(im)
    W = CELL * Z
    n, up, down, mid = 40, [], [], []
    for i in range(n + 1):
        t = i / n
        k = W * .43 * math.sin(math.pi * min(1, t ** .62)) ** .8
        y = W * (.99 - .97 * t)
        up.append((W / 2 - k, y)); down.append((W / 2 + k, y)); mid.append((W / 2, y))
    d.polygon(up + mid[::-1], fill=(166, 200, 0, 255))
    d.polygon(down + mid[::-1], fill=(132, 170, 0, 255))
    for i in range(3, n - 4, 5):
        for s, side in ((-1, up), (1, down)):
            j = min(n - 1, i + 8)
            x0, y0 = mid[i]; x1, y1 = side[j]
            pts = [(x0 + (x1 - x0) * u * .94, y0 + (y1 - y0) * u ** 1.5) for u in np.linspace(0, 1, 9)]
            d.line([(x, y + 7) for x, y in pts], fill=((146 if s < 0 else 110), 150, 0, 255), width=9)
            d.line(pts, fill=(205, 220, 0, 255), width=6)
    d.line(mid, fill=(222, 230, 0, 255), width=13)
    return bleed(im.resize((CELL, CELL), Image.LANCZOS))


def foliage():
    sheet_ = Image.new('RGBA', (CELL * 2, CELL * 3), (150, 0, 0, 0))
    cells = [bunch(150, 60, 184), frond(24, .47, .0062, 1.25, 9), frond(30, .52, .011, 1.15, 0), broad(), bunch(420, 34, 196), bunch(360, 37, 190, .92)]
    for i, c in enumerate(cells):
        sheet_.paste(c, ((i % 2) * CELL, (i // 2) * CELL))
    upside(sheet_).save(f'{OUT}/feuillage.webp', quality=82, alpha_quality=86, method=6, exact=True)


# --- Herbes, fleurs et débris, en couleurs.
def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def grass(d, W, x, long, lean, wide, foot, tip):
    n, px, py, a = 12, x, W * 1.0, lean * .25
    last = None
    for i in range(n + 1):
        t = i / n
        k = wide * (1 - t ** 2.2)
        nx, ny = math.cos(a), math.sin(a)
        edge = ((px - nx * k, py - ny * k), (px + nx * k, py + ny * k))
        if last:
            d.polygon([last[0], last[1], edge[1], edge[0]], fill=lerp(foot, tip, t) + (255,))
        last = edge
        a += lean / n
        px += math.sin(a) * long / n
        py -= math.cos(a) * long / n
    return px, py, a


def tuft(d, W, many, tall, foot, tip, wide=.011, lean=.9):
    ends = []
    for i in range(many):
        s = R.uniform(-1, 1)
        shade = R.uniform(-22, 22)
        c = lambda q: tuple(int(max(0, min(255, v + shade))) for v in q)
        ends.append(grass(d, W, W * (.5 + s * .2), W * tall * R.uniform(.6, 1), s * lean + R.uniform(-.25, .25), W * wide * R.uniform(.7, 1.2), c(foot), c(tip)))
    return ends


def petals(d, x, y, r, n, face, back, heart, flat=.72):
    for i in range(n):
        a = i / n * 6.283 + R.uniform(-.1, .1)
        c = lerp(back, face, .5 + .5 * math.cos(a + 2.2))
        w = 3.1 / n
        d.polygon([(x, y)] + [(x + math.cos(a + w * u) * r * (1 - .16 * abs(u) ** 3), y + math.sin(a + w * u) * r * flat * (1 - .16 * abs(u) ** 3)) for u in np.linspace(-.85, .85, 7)], fill=c + (255,))
    d.ellipse((x - r * .28, y - r * .28 * flat, x + r * .28, y + r * .28 * flat), fill=heart + (255,))


def herbs():
    W, cells = CELL * Z, []
    green, light = (44, 128, 62), (168, 214, 84)

    def cell(paint):
        im = Image.new('RGBA', (W, W), (90, 150, 60, 0))
        paint(ImageDraw.Draw(im))
        cells.append(bleed(im.resize((CELL, CELL), Image.LANCZOS)))

    cell(lambda d: tuft(d, W, 46, .8, green, light))
    cell(lambda d: tuft(d, W, 30, .95, green, (196, 220, 110), .008))

    def ears(d):
        tuft(d, W, 16, .6, green, light)
        for x, y, a in tuft(d, W, 15, .8, (92, 140, 60), (222, 190, 96), .005, .6):
            for k in range(9):
                u = k / 9 * W * .13
                for s in (-1, 1):
                    d.ellipse((x + math.sin(a) * u + s * 7 - 8, y - math.cos(a) * u - 13, x + math.sin(a) * u + s * 7 + 8, y - math.cos(a) * u + 13), fill=(236 - k * 3, 202 - k * 3, 112, 255))
    cell(ears)
    cell(lambda d: tuft(d, W, 26, .97, (38, 112, 74), (120, 188, 84), .009, .4))

    def flowers(face, back, heart, petal, size, many):
        def paint(d):
            tuft(d, W, 20, .5, green, light)
            for x, y, _ in sorted(tuft(d, W, many, .8, (60, 140, 62), (120, 190, 80), .005, .75), key=lambda e: e[1]):
                petals(d, x, max(y, W * size), W * size * R.uniform(.8, 1.15), petal, face, back, heart)
        return paint
    cell(flowers((186, 196, 255), (122, 126, 232), (255, 214, 92), 5, .085, 9))
    cell(flowers((255, 255, 255), (206, 218, 246), (255, 198, 52), 11, .085, 9))

    def leaves(d):
        for i in range(11):
            s = (i / 10 * 2 - 1) * (1 if i % 2 else .8)
            a, L, x, y = s * 1.15, W * R.uniform(.5, .74), W * .5, W * .995
            for side, c in ((-1, (118, 196, 84)), (1, (58, 146, 78))):
                pts = []
                for k in range(13):
                    t = k / 12
                    w = W * .085 * math.sin(math.pi * t ** .8) * side
                    b = a + t * s * .35
                    pts.append((x + math.sin(b) * L * t + math.cos(b) * w, y - math.cos(b) * L * t + math.sin(b) * w))
                spine = [(x + math.sin(a + t * s * .35) * L * t, y - math.cos(a + t * s * .35) * L * t) for t in np.linspace(0, 1, 13)]
                d.polygon(pts + spine[::-1], fill=c + (255,))
            d.line(spine, fill=(196, 236, 132, 255), width=6)
    cell(leaves)

    def litter(d):
        # Quatre feuilles et brindilles, une par quart, comme les lit `litterCrop`.
        for i, (qx, qy) in enumerate([(0, 0), (1, 0), (0, 1), (1, 1)]):
            x, y, h = W * (.25 + .5 * qx), W * (.25 + .5 * qy), W * .21
            face, back = [((214, 150, 74), (168, 104, 58)), ((196, 168, 84), (150, 120, 60)), ((150, 104, 70), (112, 74, 54)), ((206, 122, 66), (160, 86, 52))][i]
            if i == 2:
                d.line([(x - h, y + h * .2), (x, y - h * .05), (x + h, y + h * .1)], fill=back + (255,), width=int(W * .02))
                d.line([(x, y), (x + h * .5, y - h * .6)], fill=face + (255,), width=int(W * .014))
                continue
            for side, c in ((-1, face), (1, back)):
                pts = [(x - h + 2 * h * t, y + side * h * .55 * math.sin(math.pi * t ** .8)) for t in np.linspace(0, 1, 13)]
                d.polygon(pts, fill=c + (255,))
            d.line([(x - h, y), (x + h * .8, y)], fill=(236, 196, 120, 255), width=7)
    cell(litter)
    out = Image.new('RGBA', (CELL * 4, CELL * 2), (90, 150, 60, 0))
    for i, c in enumerate(cells):
        out.paste(c, ((i % 4) * CELL, (i // 4) * CELL))
    upside(out.resize((1536, 768), Image.LANCZOS)).save(f'{OUT}/herbes.webp', quality=82, alpha_quality=86, method=6, exact=True)


def pine():
    W = CELL * Z
    im = Image.new('RGBA', (W, W), (150, 0, 0, 0))
    d = ImageDraw.Draw(im)
    twigs = [(W / 2, W * .99, 0, W * .93)] + [(W / 2, W * (.93 - .075 * i), s * (1.05 - .05 * i), W * (.46 - .03 * i)) for i in range(11) for s in (-1, 1)]
    for x, y, a, L in twigs[1:] + twigs[:1]:
        n = int(L / 9)
        for i in range(n):
            t = i / n
            px, py = x + math.sin(a) * L * t, y - math.cos(a) * L * t
            for s in (-1, 1):
                blade(d, px, py, a + s * R.uniform(.45, .8), W * .085 * (1.1 - .5 * t), W * .0042, R.uniform(112, 186), 120 + 120 * t)
        d.line([(x, y), (x + math.sin(a) * L, y - math.cos(a) * L)], fill=(96, 90, 0, 255), width=6)
    upside(bleed(im.resize((CELL, CELL), Image.LANCZOS))).save(f'{OUT}/pin.webp', quality=82, alpha_quality=86, method=6, exact=True)


# --- Nuages.
W2, H2 = 1024, 512


def fbm(rs, f, octaves=6, g=.52):
    y, x = np.mgrid[0:H2, 0:W2]
    out, a, total = np.zeros((H2, W2)), 1, 0
    for _ in range(octaves):
        n = rs.rand(int(H2 / W2 * f) + 4, int(f) + 4)
        u, v = x / W2 * f, y / W2 * f
        i, j = u.astype(int), v.astype(int)
        p, q = u - i, v - j
        p, q = p * p * (3 - 2 * p), q * q * (3 - 2 * q)
        out += a * ((n[j, i] * (1 - p) + n[j, i + 1] * p) * (1 - q) + (n[j + 1, i] * (1 - p) + n[j + 1, i + 1] * p) * q)
        total += a
        a *= g
        f *= 2.03
    return out / total


def ease(a, b, x):
    x = np.clip((x - a) / (b - a), 0, 1)
    return x * x * (3 - 2 * x)


def cloud(seed, flat, peaks):
    rs = np.random.RandomState(seed)
    y, x = np.mgrid[0:H2, 0:W2].astype(float)
    base, body = 400, np.zeros((H2, W2))
    wx, wy, puffs = (fbm(rs, 9, 5) - .5) * 90, (fbm(rs, 9, 5) - .5) * 70, []
    for k in range(peaks):
        cx, tall = 512 + (k - (peaks - 1) / 2) * rs.uniform(170, 250), rs.uniform(150, 290) * flat
        for _ in range(16):
            u = rs.rand()
            puffs.append((cx + rs.uniform(-1, 1) * 190 * (1 - u * .8), base - u * tall, rs.uniform(44, 86) * (1.1 - .45 * u)))
    for _ in range(16):
        puffs.append((512 + rs.uniform(-390, 390), base - rs.uniform(0, 26), rs.uniform(20, 48)))
    for cx, cy, r in puffs:
        q = np.clip(1.25 - np.hypot(x + wx - cx, (y + wy - cy) * 1.12) / r * .8, 0, 1.2)
        body = np.maximum(body, q) * .5 + np.minimum(1.6, body + q * .5) * .5
    n = fbm(rs, 16, 6, .6)
    E = body + (n - .5) * 1.15
    edge = ease(0, 60, x) * ease(0, 60, W2 - x) * ease(0, 40, y)
    E = E * edge - (1 - edge)
    # Le pied s'effiloche en bandes, puis se perd dans la lumière.
    A = ease(.44, .475, E) * np.clip(ease(base + 46, base - 20, y + (fbm(rs, 7, 5) - .5) * 70) * 1.15, 0, 1)
    B = gaussian_filter(np.clip(E, 0, 1.3), 5)
    slope = B - np.roll(B, (16, 9), (0, 1))  # la lumière vient du haut à droite
    up = ease(base + 10, base - 240 * flat, y)
    lit = ease(.3, .78, .5 + slope * 1.5 + up * .32 - ease(.7, 1.35, gaussian_filter(E, 14)) * .16 + (n - .5) * .35)
    lit = lit * .62 + gaussian_filter(np.round(lit * 4) / 4, 1.2) * .38
    rim = ease(.62, .47, E) * A
    return Image.fromarray((np.stack([np.maximum(lit, rim * .95), rim, up, A], 2) * 255).astype('uint8'))


def clouds():
    out = Image.new('RGBA', (2048, 1536))
    for i, (s, f, p) in enumerate([(3, 1, 3), (8, .95, 2), (21, .55, 3), (34, .8, 2), (55, .42, 2), (13, 1.05, 2)]):
        out.paste(cloud(s, f, p), ((i % 2) * 1024, (i // 2) * 512))
    out.save(f'{OUT}/nuages.webp', quality=78, alpha_quality=82, method=6, exact=True)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    works = {'pierre': stone, 'bois': lambda: sheet('bois', bark), 'paille': lambda: sheet('paille', straw), 'feuillage': foliage, 'herbes': herbs, 'pin': pine, 'nuages': clouds}
    for name in sys.argv[1:] or works:
        works[name]()
