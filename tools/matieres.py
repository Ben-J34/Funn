#!/usr/bin/env python3
"""Télécharge les textures CC0 de Poly Haven et les range pour le jeu, dans src/assets/.

Usage : python3 tools/matieres.py [nom…]     (demande Pillow et numpy ; dossier de travail : FUNN_CACHE)

Deux images par matière, en 1024 (PC) et 512 (mobile) :
  nom.c.webp  couleur, ramenée à une moyenne neutre : la teinte reste décidée par le shader
  nom.d.webp  R, V : écart de normale ; B : relief
"""
import json, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'assets')
CACHE = os.environ.get('FUNN_CACHE', '/tmp/funn-matieres')
SIZES = (1024, 512)
# nom dans le jeu : (texture Poly Haven, saturation gardée)
MATTERS = {
    'sable': ('coast_sand_01', 0.8),
    'roche': ('mossy_rock', 0.6),
    'herbe': ('sparse_grass', 0.8),
    'ecorce': ('pine_bark', 0.6),
    'lin': ('rough_linen', 0.0),
    'chaume': ('thatch_roof_angled', 0.6),
    'torchis': ('brown_mud_dry', 0.6),
    'falaise': ('marble_cliff_03', 0.4),
    'hetre': ('tree_bark_03', 0.85),
    'stipe': ('palm_tree_bark', 0.6),
    'humus': ('dry_decay_leaves', 0.9),
    'litiere': ('forest_leaves_02', 1.0),
    'cailloutis': ('river_small_rocks', 0.6),
}


def fetch(url, name):
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        subprocess.run(['curl', '-sf', '-m', '60', '-A', 'game-asset-fetch', url, '-o', path], check=True)
    return path


def files(asset):
    return json.load(open(fetch(f'https://api.polyhaven.com/files/{asset}', f'{asset}.json')))


def save(a, name, quality):
    # Première rangée en bas : les coordonnées du jeu montent, comme le vert des normales.
    im = Image.fromarray(np.clip(a[::-1] * 255 + 0.5, 0, 255).astype(np.uint8), 'RGB')
    for s in SIZES:
        path = os.path.join(OUT, f'{name}.{s}.webp')
        im.resize((s, s), Image.LANCZOS).save(path, quality=quality if s > 512 else quality + 4, method=6)
        print(f'{os.path.basename(path):24} {os.path.getsize(path) // 1024:5} Ko')


def matter(name):
    asset, keep = MATTERS[name]
    maps = files(asset)
    read = lambda k, mode: np.asarray(Image.open(fetch(maps[k]['1k']['jpg']['url'], f'{asset}.{k}.jpg')).convert(mode), np.float32) / 255
    color, normal, height = read('Diffuse', 'RGB'), read('nor_gl', 'RGB'), read('Displacement', 'L')
    luma = color @ np.array([0.3, 0.59, 0.11], np.float32)
    color = luma[..., None] + (color - luma[..., None]) * keep
    # Moyenne à mi-gris dans chaque canal : `couleur * 2` module une teinte sans la déplacer.
    color = color / color.mean((0, 1)) * 0.5 if keep < 1 else color
    lo, hi = np.percentile(height, (1, 99))
    height = np.clip((height - lo) / max(hi - lo, 1e-3), 0, 1)
    save(color, f'{name}.c', 78)
    if name != 'herbe':
        save(np.dstack([normal[..., 0], normal[..., 1], height]), f'{name}.d', 82)


def bough():
    """Branche de pin composée d'un même rameau photographié, répété le long d'une tige."""
    asset = 'pine_sapling_medium'
    twig = files(asset)['blend']['1k']['blend']['include']
    get = lambda k: Image.open(fetch(twig[f'textures/{asset}_twig_{k}_1k.png']['url'], f'{asset}.{k}.png'))
    rgb, alpha = get('diff').convert('RGB'), get('alpha').convert('L')
    sprig = Image.merge('RGBA', (*rgb.split(), alpha)).crop((20, 20, 235, 445))
    # Seulement le rameau : l'atlas touche d'autres morceaux.
    solid = sprig.getchannel('A').point(lambda v: 255 * (v > 40)).filter(ImageFilter.MaxFilter(5))
    ys, xs = np.nonzero(np.asarray(solid))
    k = np.argmin(np.hypot(xs - solid.width / 2, ys - solid.height / 2))
    ImageDraw.floodfill(solid, (int(xs[k]), int(ys[k])), 128)
    main = np.asarray(solid) == 128
    a = np.asarray(sprig).copy()
    a[..., 3] *= main
    sprig = Image.fromarray(a, 'RGBA')
    sprig = sprig.crop(sprig.getchannel('A').getbbox())
    S = 1024
    out = Image.new('RGBA', (S, S))
    ImageDraw.Draw(out).polygon([(S // 2 - 9, 1000), (S // 2 + 9, 1000), (S // 2 + 3, 360), (S // 2 - 3, 360)], fill=(66, 52, 38, 255))
    def put(x, y, angle, size):
        w, h = sprig.size
        k = size / h
        pad = Image.new('RGBA', (2 * size, 2 * size))
        # Le pied du rameau est au centre : il pivote autour de son attache.
        pad.paste(sprig.resize((int(w * k), size), Image.LANCZOS), (size - int(w * k / 2), 0))
        pad = pad.rotate(angle, Image.BICUBIC)
        out.paste(Image.alpha_composite(out.crop((x - size, y - size, x + size, y + size)), pad), (x - size, y - size))
    for i in range(7):
        y, size = 960 - i * 92, int(440 - i * 34)
        for side in (-1, 1):
            put(S // 2, y - 40 * (side > 0), -side * (58 - i * 4), size)
    put(S // 2, 400, 0, 380)
    put(S // 2, 1000, 0, 420)
    a = np.asarray(out, np.float32) / 255
    # Le vert déborde sous les bords découpés : sans cela, un liseré noir apparaît de loin.
    mask = a[..., 3:] > 0.3
    mean = (a[..., :3] * mask).sum((0, 1)) / mask.sum()
    color = a[..., :3] * a[..., 3:] + mean * (1 - a[..., 3:])
    im = Image.fromarray((np.dstack([color, a[..., 3]])[::-1] * 255).astype(np.uint8), 'RGBA')
    for s in (512, 256):
        path = os.path.join(OUT, f'pin.{s * 2}.webp')
        im.resize((s, s), Image.LANCZOS).save(path, quality=82, method=6, exact=True)
        print(f'{os.path.basename(path):24} {os.path.getsize(path) // 1024:5} Ko')
    return im


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for n in sys.argv[1:] or [*MATTERS, 'pin']:
        bough() if n == 'pin' else matter(n)
