#!/usr/bin/env python3
"""Compose la planche des herbes, fleurs et débris du sol à partir de plantes photographiées (Poly Haven, CC0).

Usage : python3 tools/herbes.py     (demande Pillow et numpy ; dossier de travail : FUNN_CACHE)

Huit cases, le pied en bas au milieu (voir `HERB` dans src/world/herbs.ts) :
  gazon  | folle | epis  | jonc
  pourpre| jaune | large | feuilles mortes (quatre quarts : trois feuilles, une brindille)
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from feuillage import S, blank, bleed, carry, cut, put, save_relief
from matieres import OUT, fetch, files

K = 1024 / 400  # les repères ci-dessous ont été relevés sur des vignettes de 400


def sheet(asset):
    part = files(asset)['gltf']['1k']['gltf']['include'][f'textures/{asset}_diff_1k.jpg']
    return Image.open(fetch(part['url'], f'{asset}.jpg')).convert('RGB')


def piece(im, x0, y0, x1, y1, sx=None, sy=None):
    box = tuple(int(max(0, min(1024, k * K))) for k in (x0, y0, x1, y1))
    return cut(im, box, (((x0 + x1) / 2 if sx is None else sx) * K, ((y0 + y1) / 2 if sy is None else sy) * K))


def tint(leaf, r, g, b):
    a = np.asarray(leaf, np.float32).copy()
    a[..., :3] *= (r, g, b)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')


def bend(leaf, much):
    """Courbe un brin dressé : chaque rangée glisse d'autant plus qu'elle est haute."""
    a = np.asarray(leaf)
    h, w = a.shape[:2]
    pad = int(abs(much) * h) + 2
    out = np.zeros((h, w + 2 * pad, 4), np.uint8)
    for y in range(h):
        at = pad + int(much * h * ((h - y) / h) ** 2)
        out[y, at:at + w] = a[y]
    # Le pied reste au milieu : `put` pose l'image par le milieu de son bord bas.
    return Image.fromarray(out, 'RGBA')


def ear(rand, long, tone):
    """Un épi : une tige fine et ses grains, plus serrés vers la pointe."""
    im = Image.new('RGBA', (260, long))
    pen = ImageDraw.Draw(im)
    pen.line([(130, long), (130, 30)], fill=(*tone, 255), width=6)
    head = int(long * 0.36)
    for i in range(70):
        t = i / 69
        y, wide = 16 + head * t, 10 + 48 * np.sin(np.pi * min(1, t * 0.8 + 0.12)) ** 1.2
        x = 130 + rand.uniform(-1, 1) * wide
        pen.line([(130, y + abs(x - 130) * 0.9 + 8), (x, y)], fill=(*tone, 255), width=3)
        light = rand.uniform(0.7, 1.25)
        c = tuple(int(np.clip(k * light, 0, 255)) for k in tone)
        pen.ellipse([x - 5, y - 11, x + 5, y + 11], fill=(*c, 255))
    return im


def clump(rand, blades, many, spread, tall, lean, wide=1.0, dark=0.5):
    """Une touffe : les brins du fond d'abord, plus sombres et plus droits."""
    out = blank()
    for i in range(many):
        t = i / many
        x = rand.normal() * spread * 0.4
        blade = blades[rand.integers(len(blades))]
        curl = rand.normal() * 0.16 + np.sign(x) * 0.08
        put(out, bend(blade, curl), S / 2 + x, S - 2, -np.clip(x / max(spread, 1) * lean + rand.normal() * lean * 0.45, -62, 62), rand.uniform(*tall) * S, wide, dark + (1 - dark) * t ** 0.6 * rand.uniform(0.8, 1.15))
    # Rien ne touche le bord de la case : un brin coupé net se verrait.
    a = np.asarray(out).copy()
    x = np.abs(np.arange(S) - S / 2)
    a[..., 3] = a[..., 3] * np.clip((S / 2 - 6 - x) / 10, 0, 1)[None]
    return carry(Image.fromarray(a, 'RGBA'), out)


def carpet(rand, blades, many, tall):
    """Un pan de gazon : des brins fins sur toute la largeur, de hauteurs mêlées, de plus en plus rares vers les bords. Ni dôme ni bord net : une touffe ne se devine plus parmi les autres."""
    out = blank()
    # Le sommet ondule, sans jamais dessiner une boule.
    wave = [rand.uniform(0, 6.28) for _ in range(3)]
    for i in range(many):
        t, x = i / many, rand.uniform(-1, 1)
        if rand.uniform() < abs(x) ** 3 * 0.85: continue
        crest = 0.8 + 0.12 * np.sin(x * 4.1 + wave[0]) + 0.1 * np.sin(x * 9.3 + wave[1]) + 0.06 * np.sin(x * 17 + wave[2])
        long = rand.uniform(*tall) if rand.uniform() < 0.8 else rand.uniform(0.75, 1.0)
        put(out, bend(blades[rand.integers(len(blades))], rand.normal() * 0.26 + x * 0.04), S / 2 + x * S * 0.45, S - 2, rand.normal() * 13 - x * 4, long * crest * (1 - 0.25 * t) * S, 0.46, 0.6 + 0.4 * t ** 0.6 * rand.uniform(0.8, 1.15))
    a = np.asarray(out).copy()
    x = np.abs(np.arange(S) - S / 2)
    a[..., 3] = a[..., 3] * np.clip((S / 2 - 6 - x) / 10, 0, 1)[None]
    return carry(Image.fromarray(a, 'RGBA'), out)


def soften(cell, keep):
    """Fond les brins dans leur touffe : chacun tire vers la couleur de ses voisins. Trop contrastés, ils se lisent comme des traits."""
    a = np.asarray(cell, np.float32) / 255
    wide = lambda k: np.asarray(Image.fromarray(np.clip(k * 255, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(46)), np.float32) / 255
    # Le vide autour des brins ne compte pas dans la moyenne.
    near = np.dstack([wide(a[..., i] * a[..., 3]) for i in range(3)]) / np.maximum(wide(a[..., 3]), 0.02)[..., None]
    a[..., :3] = near + (a[..., :3] - near) * keep
    # Un bord moins sec : la touffe se découpe en douceur.
    a[..., 3] = np.asarray(cell.getchannel('A').filter(ImageFilter.GaussianBlur(1.1)), np.float32) / 255
    return carry(Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8), 'RGBA'), cell)


def lay(pieces):
    out = blank()
    for i, (leaf, angle) in enumerate(pieces):
        leaf = leaf.rotate(angle, Image.BICUBIC, expand=True)
        leaf = leaf.crop(leaf.getchannel('A').getbbox())
        k = (S // 2 - 30) / max(leaf.size)
        leaf = leaf.resize((int(leaf.width * k), int(leaf.height * k)), Image.LANCZOS)
        out.paste(leaf, (i % 2 * S // 2 + (S // 2 - leaf.width) // 2, i // 2 * S // 2 + (S // 2 - leaf.height) // 2))
    return out


if __name__ == '__main__':
    rand = np.random.default_rng(3)
    long, tuft, vine, herb, weed = (sheet(k) for k in ('grass_medium_02', 'grass_medium_01', 'periwinkle_plant', 'celandine_01', 'weed_plant_02'))
    green = [piece(long, 10, 5, 62, 392, 20, 300), piece(long, 140, 88, 165, 295), piece(long, 262, 60, 335, 362, 275, 200), piece(long, 360, 5, 395, 399, 373, 200)]
    dry = [piece(long, 178, 18, 246, 310, 190, 200), piece(long, 262, 60, 335, 362, 275, 200), piece(long, 216, 175, 255, 325, 235, 260)]
    fresh = [tint(b, 0.82, 1.05, 0.5) for b in green]
    blond = [tint(b, *c) for b, c in zip(dry, ((1.0, 0.86, 0.56), (1.45, 1.12, 0.62), (1.0, 0.84, 0.54)))] + [tint(b, 1.35, 1.1, 0.62) for b in green[1:3]]
    ears = [ear(rand, 900, t) for t in ((176, 146, 92), (150, 118, 76), (190, 164, 112), (128, 96, 66))]

    turf = carpet(rand, fresh * 5 + blond[:2], 400, (0.3, 0.8))
    wild = clump(rand, fresh * 2 + blond, 150, 300, (0.4, 0.95), 14, 0.55, 0.5)
    for i in range(9):
        x = rand.normal() * 90
        put(wild, bend(ears[i % 4], rand.normal() * 0.12), S / 2 + x, S, -x * 0.13 + rand.normal() * 6, rand.uniform(0.75, 0.97) * S, 0.7, form='grain')
    stalks = clump(rand, blond, 30, 170, (0.3, 0.6), 18, 0.5, 0.5)
    for i in range(15):
        x = rand.normal() * 110
        put(stalks, bend(ears[rand.integers(4)], rand.normal() * 0.14), S / 2 + x, S, -x * 0.07 + rand.normal() * 4, rand.uniform(0.6, 0.98) * S, 0.8, rand.uniform(0.7, 1.1), form='grain')
    rush = clump(rand, fresh * 4 + [tint(b, 1.05, 1.08, 0.5) for b in green] + blond[:1], 150, 200, (0.45, 1.0), 21, 0.46, 0.5)

    leaves = [piece(vine, 60, 92, 102, 165), piece(vine, 128, 316, 246, 390), piece(vine, 242, 316, 352, 390), piece(vine, 220, 262, 300, 305)]
    upright = [leaves[0].rotate(-25, expand=True), leaves[1].rotate(55, Image.BICUBIC, expand=True), leaves[2].rotate(50, Image.BICUBIC, expand=True)]
    upright = [l.crop(l.getchannel('A').getbbox()) for l in upright]
    bloom = tint(piece(vine, 115, 96, 212, 196), 0.88, 0.7, 0.9)
    purple = clump(rand, fresh, 22, 150, (0.2, 0.42), 30, 0.6, 0.45)
    for i in range(9):
        x0, lean, tall = S / 2 + rand.normal() * 110, rand.normal() * 9, rand.uniform(0.55, 0.95) * S
        at = lambda t: (x0 + np.tan(np.radians(lean)) * tall * t, S - tall * t)
        ImageDraw.Draw(purple).line([at(0), at(1)], fill=(88, 82, 46, 255), width=8)
        for k in range(16):
            put(purple, upright[k % 3], *at(0.08 + 0.5 * k / 16), (70 if k % 2 else -70) + rand.normal() * 10, 118 * (1 - 0.4 * k / 16), 0.42, rand.uniform(0.6, 1.0))
        for k in range(20):
            t, size = 0.56 + 0.44 * k / 20, 78 * (1 - 0.66 * k / 20)
            x, y = at(t)
            put(purple, bloom, x + rand.normal() * size * 0.42, y + size / 2, rand.uniform(-40, 40), size, rand.uniform(0.6, 1), rand.uniform(0.7, 1.12))
    suns = [piece(herb, 108, 290, 165, 345), piece(herb, 180, 322, 226, 372), piece(herb, 24, 326, 76, 384)]
    pads = [piece(herb, 5, 10, 88, 100, 45, 60), piece(herb, 172, 15, 240, 82, 205, 50), piece(herb, 298, 50, 384, 140, 340, 90)]
    yellow = clump(rand, fresh + blond[:1], 46, 300, (0.25, 0.6), 36, 0.6, 0.4)
    for i in range(16):
        put(yellow, tint(pads[i % 3], 0.95, 1, 0.8), S / 2 + np.clip(rand.normal() * 180, -330, 330), S - rand.uniform(0, 160), rand.normal() * 40, rand.uniform(130, 220), 1, rand.uniform(0.55, 1))
    for i in range(15):
        x0, x1, y1 = S / 2 + rand.normal() * 130, S / 2 + rand.normal() * 240, S * rand.uniform(0.18, 0.62)
        ImageDraw.Draw(yellow).line([(x0, S), ((x0 + x1) / 2, (S + y1) / 2 + 30), (x1, y1)], fill=(110, 128, 52, 255), width=7)
        put(yellow, suns[i % 3], x1, y1 + 46, rand.uniform(-50, 50), rand.uniform(74, 108), rand.uniform(0.6, 1))
    dock = [piece(weed, 105, 2, 275, 118, 185, 60).rotate(-92, expand=True), piece(weed, 58, 190, 262, 312, 160, 255).rotate(-98, expand=True), piece(weed, 136, 300, 360, 398, 250, 350).rotate(-98, expand=True), piece(weed, 5, 45, 100, 235, 50, 130)]
    dock = [d.crop(d.getchannel('A').getbbox()) for d in dock]
    broad = clump(rand, fresh, 30, 260, (0.2, 0.45), 40, 0.6, 0.4)
    for i in range(17):
        x = (i % 9 - 4) / 4
        put(broad, tint(dock[3 if i % 8 == 5 else i % 3], 0.95, 1.02, 0.72), S / 2 + x * 60, S, -x * 52 + rand.normal() * 8, rand.uniform(0.44, 0.76) * S * (1 - 0.3 * abs(x)), 0.72, 0.5 + 0.5 * i / 17)
    dead = lay([(tint(leaves[0], 0.95, 0.72, 0.55), 10), (tint(piece(vine, 298, 58, 385, 104), 0.85, 0.62, 0.5), 35), (dock[3], 20), (piece(vine, 60, 125, 372, 330, 215, 232), 8)])

    turf, wild, stalks, rush = (soften(c, k) for c, k in ((turf, 0.62), (wild, 0.6), (stalks, 0.7), (rush, 0.6)))
    purple, yellow, broad = (soften(c, 0.75) for c in (purple, yellow, broad))
    cells = [turf, wild, stalks, rush, purple, yellow, broad, dead]
    page = Image.new('RGBA', (4 * S, 2 * S))
    for i, c in enumerate(cells):
        page.paste(bleed(c), (i % 4 * S, i // 4 * S))
    page.resize((1600, 800)).save(os.path.join(os.environ.get('FUNN_CACHE', '/tmp'), 'herbes.png'))
    save_relief(cells, 4, 'herbes', (512, 256))
    page = page.transpose(Image.FLIP_TOP_BOTTOM)
    for s in (1024, 512):
        path = os.path.join(OUT, f'herbes.{s}.webp')
        page.resize((2 * s, s), Image.LANCZOS).save(path, quality=74, method=6, exact=True)
        print(f'{os.path.basename(path):24} {os.path.getsize(path) // 1024:5} Ko')
