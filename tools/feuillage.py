#!/usr/bin/env python3
"""Compose l'atlas des feuillages de la jungle à partir de feuilles photographiées (Poly Haven, CC0).

Usage : python3 tools/feuillage.py     (demande Pillow et numpy ; dossier de travail : FUNN_CACHE)

Six cases, l'attache en bas au milieu, la pointe en haut :
  bouquet | fronde
  palme   | feuille
  houppe  | cime      (des pans entiers de feuillage, pour les arbres vus de loin)
"""
import json, os
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from matieres import OUT, fetch, files

S = 1024  # côté d'une case pendant la composition


def picture(asset, key):
    part = files(asset)['gltf']['1k']['gltf']['include'][f'textures/{key}_diff_1k.jpg']
    return Image.open(fetch(part['url'], f'{key}.jpg')).convert('RGB')


def cut(im, box, seed):
    """Une feuille posée sur fond noir : seulement le morceau qui contient `seed`."""
    im = im.crop(box)
    light = np.asarray(im, np.float32).max(2)
    alpha = Image.fromarray(np.clip((light - 14) * 9, 0, 255).astype(np.uint8))
    solid = alpha.point(lambda v: 255 * (v > 90)).filter(ImageFilter.MaxFilter(3))
    ys, xs = np.nonzero(np.asarray(solid))
    k = np.argmin(np.hypot(xs - (seed[0] - box[0]), ys - (seed[1] - box[1])))
    ImageDraw.floodfill(solid, (int(xs[k]), int(ys[k])), 128)
    alpha = Image.fromarray((np.asarray(alpha) * (np.asarray(solid) == 128)).astype(np.uint8))
    out = Image.merge('RGBA', (*im.split(), alpha))
    return out.crop(alpha.getbbox())


def modelled(asset, box):
    """Une feuille découpée dans un modèle : ses triangles, reportés sur l'image, donnent le contour."""
    pack = files(asset)['gltf']['1k']['gltf']
    doc = json.load(open(fetch(pack['url'], f'{asset}.gltf')))
    data = open(fetch(pack['include'][f'{asset}.bin']['url'], f'{asset}.bin'), 'rb').read()

    def read(i):
        a = doc['accessors'][i]
        view = doc['bufferViews'][a['bufferView']]
        kind = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]
        return np.frombuffer(data, kind, a['count'] * {'SCALAR': 1, 'VEC2': 2}[a['type']], view.get('byteOffset', 0) + a.get('byteOffset', 0))

    im = picture(asset, asset)
    mask = Image.new('L', im.size)
    pen = ImageDraw.Draw(mask)
    for mesh in doc['meshes']:
        for part in mesh['primitives']:
            uv = read(part['attributes']['TEXCOORD_0']).reshape(-1, 2) * im.width
            for t in read(part['indices']).reshape(-1, 3):
                pen.polygon([tuple(uv[k]) for k in t], fill=255)
    out = Image.merge('RGBA', (*im.split(), mask)).crop(box)
    return out.crop(out.getchannel('A').getbbox())


def put(out, leaf, x, y, angle, size, wide=1.0, light=1.0):
    """Pose une feuille dressée : son pied en (x, y), tournée de `angle` degrés vers la gauche."""
    w, h = leaf.size
    k = size / h
    im = leaf.resize((max(1, int(w * k * wide)), int(size)), Image.LANCZOS)
    if light != 1:
        r, g, b, a = im.split()
        im = Image.merge('RGBA', (*(c.point(lambda v: min(255, int(v * light))) for c in (r, g, b)), a))
    size = int(size)
    pad = Image.new('RGBA', (2 * size, 2 * size))
    pad.paste(im, (size - im.width // 2, 0))
    pad = pad.rotate(angle, Image.BICUBIC)
    whole = Image.new('RGBA', out.size)
    whole.paste(pad, (int(x) - size, int(y) - size))
    out.alpha_composite(whole)


def stem(out, points, wide, color):
    pen = ImageDraw.Draw(out)
    for i in range(len(points) - 1):
        pen.line([points[i], points[i + 1]], fill=color, width=max(2, int(wide * (1 - 0.7 * i / len(points)))))


def bouquet(leaves, rand):
    out = Image.new('RGBA', (S, S))
    # Une branche ramifiée ; les rameaux du fond d'abord, plus sombres.
    twigs = [((512, 1016), 0, 640, 1.0)]
    for i, t in enumerate((0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9)):
        for side in (-1, 1):
            twigs.append(((512, 1016 - 640 * t), side * (74 - 38 * t + rand.uniform(-8, 8)), (440 - 210 * t) * rand.uniform(0.8, 1.12), 0.5 + 0.17 * (i % 4)))
    for (x0, y0), lean, long, light in sorted(twigs, key=lambda t: t[3]):
        a = np.radians(lean)
        path = [(x0 + np.sin(a) * long * t, y0 - np.cos(a) * long * t) for t in np.linspace(0, 1, 8)]
        stem(out, path, 9 if lean else 14, (62, 58, 34, 255))
        many = 26 if lean else 32
        for i in range(many):
            t = 0.12 + 0.88 * i / (many - 1)
            side = -1 if i % 2 else 1
            put(out, leaves[rand.integers(len(leaves))], x0 + np.sin(a) * long * t, y0 - np.cos(a) * long * t, -lean + side * (72 - 40 * t + rand.uniform(-22, 22)), (122 - 30 * t) * rand.uniform(0.7, 1.2), 0.95, light * rand.uniform(0.62, 1.2))
        put(out, leaves[1], *path[-1], -lean, 100, 0.95, light)
    return out


def crown(sprays, rand, many, drop):
    """Un pan de cime : des rameaux entassés, clairs en haut, sombres et troués en bas. Les feuilles y ont leur vraie taille."""
    out = Image.new('RGBA', (S, S))
    spots = []
    for i in range(many):
        t = (i + 0.5) / many
        a, r = i * 2.39996, np.sqrt(t) * 0.37 * S * rand.uniform(0.82, 1.1)
        spots.append((S / 2 + np.cos(a) * r, S * 0.5 + np.sin(a) * r * drop, a))
    # Du fond vers l'avant : ceux du bas d'abord, que ceux du haut recouvrent.
    for x, y, a in sorted(spots, key=lambda p: -p[1] + rand.uniform(-90, 90)):
        high = 1 - y / S
        put(out, sprays[rand.integers(len(sprays))], x - np.cos(a) * 60, y + 90, -np.degrees(np.arctan2(np.cos(a), 0.75 - np.sin(a) * 0.6)) + rand.uniform(-24, 24), 330 * rand.uniform(0.8, 1.15), 1, (0.5 + 0.78 * high) * rand.uniform(0.84, 1.14))
    return out


def palm(leaf):
    """Palme : de longues folioles serrées, plus courtes au pied et à la pointe."""
    out = Image.new('RGBA', (S, S))
    n = 44
    for i in range(n):
        t = i / (n - 1)
        y = S - 90 - t * 640
        size = 480 * (0.45 + 0.55 * np.sin(np.pi * (0.14 + 0.62 * t)) ** 0.8) * (1 - 0.42 * t ** 3)
        for side in (-1, 1):
            put(out, leaf, S / 2, y, side * (72 - 52 * t ** 1.5), size, 0.2, 0.78 + 0.3 * ((i * 7) % 5) / 5)
    put(out, leaf, S / 2, 300, 0, 270, 0.2)
    stem(out, [(S / 2, S - 2 - t * 720) for t in np.linspace(0, 1, 10)], 17, (120, 122, 58, 255))
    return out


def fit(leaf, size, wide=1.0):
    out = Image.new('RGBA', (S, S))
    put(out, leaf, S / 2, S - 4, 0, size, wide)
    return out


def bleed(im):
    """Le vert déborde sous les bords découpés : sans cela, un liseré noir apparaît de loin."""
    a = np.asarray(im, np.float32) / 255
    mask = a[..., 3:] > 0.5
    mean = (a[..., :3] * mask).sum((0, 1)) / mask.sum()
    color = a[..., :3] * a[..., 3:] + mean * (1 - a[..., 3:])
    return Image.fromarray((np.dstack([color, a[..., 3]]) * 255).astype(np.uint8), 'RGBA')


if __name__ == '__main__':
    rand = np.random.default_rng(7)
    sheet = picture('island_tree_02', 'island_tree_02_leaves')
    leaves = [cut(sheet, b, s) for b, s in [((0, 0, 160, 420), (80, 200)), ((160, 0, 350, 420), (260, 180)), ((520, 0, 690, 400), (600, 180)), ((200, 590, 370, 1024), (290, 800)), ((420, 600, 590, 1024), (500, 800))]]
    fern = cut(picture('jacaranda_tree', 'jacaranda_tree_leaves'), (150, 0, 1024, 470), (640, 200)).rotate(90, expand=True)
    big = modelled('calathea_orbifolia_01', (0, 0, 440, 480))
    cells = [bouquet(leaves, rand), fit(fern.crop((0, 0, fern.width, int(fern.height * 0.9))), 1000, 1.3), palm(leaves[0]), fit(big, 1000, 0.8)]
    sprays = [cells[0], bouquet(leaves, rand), bouquet(leaves, rand)]
    cells += [crown(sprays, rand, 24, 0.82), crown(sprays, rand, 17, 0.6)]
    sheet = Image.new('RGBA', (2 * S, 3 * S))
    for i, c in enumerate(cells):
        sheet.paste(bleed(c), (i % 2 * S, i // 2 * S))
    # Première rangée en bas, comme les autres images du jeu.
    sheet = sheet.transpose(Image.FLIP_TOP_BOTTOM)
    for s in (1024, 512):
        path = os.path.join(OUT, f'feuillage.{s}.webp')
        sheet.resize((s, s * 3 // 2), Image.LANCZOS).save(path, quality=80, method=6, exact=True)
        print(f'{os.path.basename(path):24} {os.path.getsize(path) // 1024:5} Ko')
