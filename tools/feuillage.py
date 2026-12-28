#!/usr/bin/env python3
"""Compose l'atlas des feuillages de la jungle à partir de feuilles photographiées (Poly Haven, CC0).

Usage : python3 tools/feuillage.py     (demande Pillow et numpy ; dossier de travail : FUNN_CACHE)

Six cases, l'attache en bas au milieu, la pointe en haut :
  bouquet | fronde
  palme   | feuille
  houppe  | cime      (des pans entiers de feuillage, pour les arbres vus de loin)

À côté de chaque image, son relief (`feuillage.d`), composé feuille par feuille en même temps qu'elle : pente en travers (R) et le long (V)
de la case, et ce qu'il reste de lumière sous les feuilles posées par-dessus (B). C'est lui qui donne de la profondeur : une photo n'en a pas.
"""
import json, os
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from matieres import OUT, fetch, files

S = 1024  # côté d'une case pendant la composition
H = S // 2  # et celui de son relief
FLAT = (0.0, 0.0, 1.0)


def blank():
    out = Image.new('RGBA', (S, S))
    out.relief = np.full((H, H, 3), FLAT, np.float32)
    return out


def carry(im, old):
    """Une image retouchée garde le relief de celle dont elle vient."""
    im.relief = old.relief
    return im


def limb(im, form):
    """Relief d'une feuille dressée. `limbe` : creusée le long de la nervure, bords retombants, pointe qui plonge ; `grain` : bosselée selon son contour."""
    a = np.asarray(im, np.float32) / 255
    h, w = a.shape[:2]
    solid = a[..., 3] > 0.4
    x = np.arange(w, dtype=np.float32)[None]
    light = np.asarray(im.convert('L').filter(ImageFilter.GaussianBlur(max(0.6, w * 0.012))), np.float32) / 255
    vein = np.dstack([-np.gradient(light, axis=1), np.gradient(light, axis=0)]) * min(9.0, w * 0.09) if min(h, w) > 8 else np.zeros((h, w, 2), np.float32)
    if form == 'grain':
        high = np.asarray(im.getchannel('A').filter(ImageFilter.GaussianBlur(max(1, w * 0.03))), np.float32) / 255
        slope = np.dstack([-np.gradient(high, axis=1), np.gradient(high, axis=0)]) * max(2, w * 0.05) if min(h, w) > 3 else np.zeros((h, w, 2), np.float32)
        return np.dstack([np.clip(slope + vein, -1, 1), 0.55 + 0.45 * high]).astype(np.float32)
    some = solid.any(1)
    left = np.where(some, solid.argmax(1), 0)[:, None]
    right = np.where(some, w - 1 - solid[:, ::-1].argmax(1), w - 1)[:, None]
    s = np.clip((x - (left + right) / 2) / np.maximum((right - left) / 2, 0.7), -1, 1)
    t = 1 - np.arange(h, dtype=np.float32)[:, None] / max(1, h - 1)
    across = -np.sign(s) * 0.5 * np.minimum(1, np.abs(s) * 5) + 1.15 * s ** 3
    along = np.broadcast_to(-0.2 + 0.7 * t, (h, w))
    rib = 1 - 0.3 * np.exp(-(s / 0.13) ** 2)
    return np.dstack([np.clip(across + vein[..., 0], -1, 1), np.clip(along + vein[..., 1], -1, 1), rib]).astype(np.float32)


def scaled(rel, w, h):
    return np.dstack([np.asarray(Image.fromarray(rel[..., i]).resize((w, h), Image.BILINEAR)) for i in range(3)])


def lay_relief(out, leaf, shape, x, y, angle, form, deep):
    """Le relief suit la feuille qu'on pose, et celles qu'elle recouvre passent dans son ombre. `shape` : son image, déjà à sa taille."""
    w, h = max(1, shape.width // 2), max(1, shape.height // 2)
    small = shape.resize((w, h), Image.BOX)
    rel = scaled(leaf.relief, w, h) if hasattr(leaf, 'relief') else limb(small, form)
    # Chacune penche un peu à sa façon, toujours la même d'une fois sur l'autre.
    k = np.sin(x * 12.9898 + y * 78.233 + angle * 3.7) * 43758.5453
    lean = np.array([k - np.floor(k) - 0.5, (k * 7.13) % 1 - 0.5]) * (0 if form == 'plat' else 0.75)
    r = np.radians(angle)
    nx, ny = rel[..., 0] + lean[0], rel[..., 1] + lean[1]
    turned = np.dstack([nx * np.cos(r) - ny * np.sin(r), nx * np.sin(r) + ny * np.cos(r), rel[..., 2]])
    room = int(np.hypot(w, h)) + 8
    side = 2 * room

    def spin(c, fill):
        pad = Image.new('F', (side, side), fill)
        pad.paste(Image.fromarray(c.astype(np.float32)), (room - w // 2, room - h))
        return np.asarray(pad.rotate(angle, Image.BILINEAR, fillcolor=fill))

    mask = spin(np.asarray(small.getchannel('A'), np.float32) / 255, 0)
    planes = np.dstack([spin(turned[..., i], f) for i, f in enumerate(FLAT)])
    soft = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(max(1.5, min(w * 0.35, 9)))), np.float32) / 255
    # Le jour vient d'en haut : l'ombre déborde vers le pied.
    drop = int(max(1, min(w * 0.3, 7)))
    soft = np.roll(soft, drop, 0)
    x0, y0 = int(x) // 2 - room, int(y) // 2 - room
    a, b, c, d = max(0, x0), max(0, y0), min(H, x0 + side), min(H, y0 + side)
    if a >= c or b >= d: return
    cut_ = (slice(b - y0, d - y0), slice(a - x0, c - x0))
    under = out.relief[b:d, a:c]
    under[..., 2] *= 1 - deep * soft[cut_]
    m = np.clip(mask[cut_] * 1.6 - 0.2, 0, 1)[..., None]
    under[:] = planes[cut_] * m + under * (1 - m)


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


def put(out, leaf, x, y, angle, size, wide=1.0, light=1.0, form='limbe', deep=0.4):
    """Pose une feuille dressée : son pied en (x, y), tournée de `angle` degrés vers la gauche."""
    w, h = leaf.size
    k = size / h
    im = leaf.resize((max(1, int(w * k * wide)), int(size)), Image.LANCZOS)
    if light != 1:
        r, g, b, a = im.split()
        im = Image.merge('RGBA', (*(c.point(lambda v: min(255, int(v * light))) for c in (r, g, b)), a))
    if hasattr(out, 'relief'): lay_relief(out, leaf, im, x, y, angle, form, deep)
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
        thick = max(2, int(wide * (1 - 0.7 * i / len(points))))
        pen.line([points[i], points[i + 1]], fill=color, width=thick)
        if not hasattr(out, 'relief'): continue
        # Une tige est ronde : chaque côté regarde ailleurs.
        (x0, y0), (x1, y1) = points[i], points[i + 1]
        run = np.array([x1 - x0, y1 - y0]) / max(1e-6, np.hypot(x1 - x0, y1 - y0))
        px, py = -run[1], run[0]
        for k in (-0.34, 0, 0.34):
            band = Image.new('L', (H, H))
            ImageDraw.Draw(band).line([((x0 + px * k * thick) / 2, (y0 + py * k * thick) / 2), ((x1 + px * k * thick) / 2, (y1 + py * k * thick) / 2)], fill=255, width=max(1, round(thick / 6)))
            out.relief[np.asarray(band) > 0] = (px * k * 2.4, -py * k * 2.4, 0.9)


def bouquet(leaves, rand):
    out = blank()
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
    out = blank()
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


def fern(leaves):
    """Fronde de fougère : des pennes serrées qui se recouvrent, chacune bordée de petites folioles, en fer de lance."""
    rand = np.random.default_rng(21)

    def penna(seed):
        out = blank()
        stem(out, [(S / 2, S - 4 - t * (S - 60)) for t in np.linspace(0, 1, 8)], 15, (96, 104, 44, 255))
        n = 21
        for i in range(n):
            t = i / (n - 1)
            for side in (-1, 1):
                put(out, leaves[(i + seed) % 2], S / 2, S - 26 - t * (S - 150), side * (74 - 26 * t + rand.uniform(-5, 5)), 196 * (1 - 0.8 * t ** 1.5) * rand.uniform(0.92, 1.06), 0.86, rand.uniform(0.86, 1.12))
        put(out, leaves[0], S / 2, 120, 0, 104, 0.8)
        return out

    pennae, out, n = [penna(k) for k in range(3)], blank(), 20
    # Du pied vers la pointe : chacune couvre un peu la précédente.
    for i in range(n):
        t = i / (n - 1)
        size = 455 * (0.42 + 0.58 * np.sin(np.pi * min(1, 0.2 + 0.62 * t))) * (1 - 0.86 * t ** 2.6)
        for side in (-1, 1):
            put(out, pennae[(i * 2 + side) % 3], S / 2, S - 74 - t * 850 + side * 7, side * (80 - 36 * t ** 1.4 + rand.uniform(-4, 4)), size, 0.5, (0.8 + 0.28 * t) * rand.uniform(0.9, 1.1), deep=0.55)
    put(out, pennae[0], S / 2, 118, 0, 112, 0.4, 1.08)
    stem(out, [(S / 2, S - 2 - t * 900) for t in np.linspace(0, 1, 12)], 15, (112, 108, 52, 255))
    # Une fougère est d'un vert plus clair et plus frais que l'arbre dont viennent ses folioles.
    a = np.asarray(out, np.float32).copy()
    a[..., :3] = np.clip(a[..., :3] * (1.4, 1.32, 1.6), 0, 255)
    # Entre deux folioles serrées, un trou d'un point ferait scintiller ce qui est derrière : on y voit le dessous, dans l'ombre.
    whole = Image.fromarray(a[..., 3].astype(np.uint8)).filter(ImageFilter.GaussianBlur(5)).point(lambda v: max(0, min(255, (v - 116) * 5)))
    fill = np.asarray(whole, np.float32)[..., None] / 255
    top = a[..., 3:] / 255
    under = np.array((44, 62, 20), np.float32)
    cover = np.maximum(top, fill)
    a[..., :3] = np.where(cover > 0, (a[..., :3] * top + under * (cover - top)) / np.maximum(cover, 1e-4), a[..., :3])
    a[..., 3:] = cover * 255
    return carry(Image.fromarray(a.astype(np.uint8), 'RGBA'), out)


def rounded(leaf):
    """Le contour d'un modèle est fait de segments droits : on l'arrondit."""
    r, g, b, a = leaf.split()
    wide = Image.new('L', (leaf.width + 120, leaf.height + 120))
    wide.paste(a, (60, 60))
    wide = wide.filter(ImageFilter.GaussianBlur(20)).point(lambda v: max(0, min(255, (v - 138) * 14))).crop((60, 60, 60 + leaf.width, 60 + leaf.height))
    out = Image.merge('RGBA', (r, g, b, ImageChops.multiply(wide, a.filter(ImageFilter.MinFilter(3)))))
    return out.crop(out.getchannel('A').getbbox())


def palm(leaf):
    """Palme : de longues folioles serrées, plus courtes au pied et à la pointe."""
    out = blank()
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
    out = blank()
    put(out, leaf, S / 2, S - 4, 0, size, wide, form='plat')
    return out


def bleed(im):
    """Le vert déborde sous les bords découpés : sans cela, un liseré noir apparaît de loin."""
    a = np.asarray(im, np.float32) / 255
    mask = a[..., 3:] > 0.5
    mean = (a[..., :3] * mask).sum((0, 1)) / mask.sum()
    color = a[..., :3] * a[..., 3:] + mean * (1 - a[..., 3:])
    return Image.fromarray((np.dstack([color, a[..., 3]]) * 255).astype(np.uint8), 'RGBA')


def save_relief(cells, columns, name, sizes):
    rows = -(-len(cells) // columns)
    page = np.zeros((rows * H, columns * H, 3), np.float32)
    for i, c in enumerate(cells):
        rel = c.relief.copy()
        # Hors des feuilles, rien : le bord lit la moyenne de ce qui l'entoure.
        rel[..., :2] = rel[..., :2] * 0.5 + 0.5
        page[i // columns * H:(i // columns + 1) * H, i % columns * H:(i % columns + 1) * H] = rel
    page = Image.fromarray((np.clip(page, 0, 1) * 255 + 0.5).astype(np.uint8)).transpose(Image.FLIP_TOP_BOTTOM)
    for s in sizes:
        path = os.path.join(OUT, f'{name}.d.{s * 2}.webp')
        page.resize((columns * s, rows * s), Image.LANCZOS).save(path, quality=82, method=6)
        print(f'{os.path.basename(path):24} {os.path.getsize(path) // 1024:5} Ko')


if __name__ == '__main__':
    rand = np.random.default_rng(7)
    sheet = picture('island_tree_02', 'island_tree_02_leaves')
    leaves = [cut(sheet, b, s) for b, s in [((0, 0, 160, 420), (80, 200)), ((160, 0, 350, 420), (260, 180)), ((520, 0, 690, 400), (600, 180)), ((200, 590, 370, 1024), (290, 800)), ((420, 600, 590, 1024), (500, 800))]]
    big = rounded(modelled('calathea_orbifolia_01', (0, 0, 440, 480)))
    cells = [bouquet(leaves, rand), fern(leaves), palm(leaves[0]), fit(big, 1000, 0.8)]
    sprays = [cells[0], bouquet(leaves, rand), bouquet(leaves, rand)]
    cells += [crown(sprays, rand, 24, 0.82), crown(sprays, rand, 17, 0.6)]
    sheet = Image.new('RGBA', (2 * S, 3 * S))
    for i, c in enumerate(cells):
        sheet.paste(bleed(c), (i % 2 * S, i // 2 * S))
    save_relief(cells, 2, 'feuillage', (512, 256))
    # Première rangée en bas, comme les autres images du jeu.
    sheet = sheet.transpose(Image.FLIP_TOP_BOTTOM)
    for s in (1024, 512):
        path = os.path.join(OUT, f'feuillage.{s}.webp')
        sheet.resize((s, s * 3 // 2), Image.LANCZOS).save(path, quality=80, method=6, exact=True)
        print(f'{os.path.basename(path):24} {os.path.getsize(path) // 1024:5} Ko')
