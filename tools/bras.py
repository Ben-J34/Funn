#!/usr/bin/env python3
"""Façonne le bras droit du naufragé (maillage, os, couleur et relief de la peau) dans src/assets/bras/.

Usage : MAKEHUMAN=/chemin/vers/makehuman python3 tools/bras.py     (demande numpy, scipy, pillow et npx)

Le corps vient de MakeHuman (CC0), comme celui des habitants. La peau n'est pas une photo : chaque point de l'image est
replacé sur le bras, puis on y dépose tendons, veines, plis, lignes de la paume, grain, taches et poils.
Repère : y vers l'index, z vers le poignet, x sort par le dos de la main ; en mètres.
"""
import json, os, subprocess, tempfile
import numpy as np
from PIL import Image
from scipy.interpolate import CubicSpline
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
import personnage as P

OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'bras')
WHO = dict(sex='male', old=0.35, muscle=1.0, weight=-0.55, height=0.1, race={'african': 0.12, 'asian': 0.12, 'caucasian': 0.76},
           more={'armslegs/r-lowerarm-muscle-incr': 0.7, 'armslegs/r-upperarm-muscle-incr': 0.5, 'armslegs/r-hand-scale-incr': 0.15})
FINGERS = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger']
SIZE = 1024
unit = P.unit


# ---------------------------------------------------------------- maillage

def arm_mesh():
    """Points, faces à quatre côtés et poids du bras, dans le repère de la main ; et place des articulations."""
    base, _, groups = P.load_base()
    v = P.shaped(base, WHO) * 0.1
    spec = json.load(open(os.path.join(P.HOME, 'rigs/default.mhskel')))
    whole = json.load(open(os.path.join(P.HOME, 'rigs/default_weights.mhw')))['weights']
    at = lambda b, e='head': v[spec['joints'][f'{b}.R____{e}']].mean(0)
    names, spots, owner = ['wrist'], [at('wrist')], {}
    for f, name in enumerate(FINGERS):
        parts = ['metacarpal', 'phalanx-proximal', 'phalanx-distal'] if f == 0 else ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal']
        for j, part in enumerate(parts):
            owner[f'finger{f + 1}-{j + 1}.R'] = len(names)
            names.append(f'{name}-{part}')
            spots.append(at(f'finger{f + 1}-{j + 1}'))
        names.append(f'{name}-tip')
        spots.append(at(f'finger{f + 1}-3', 'tail'))
    names.append('elbow')
    spots.append(at('lowerarm01'))
    w = np.zeros((len(v), len(names)))
    arm = np.zeros(len(v))
    for b, rows in whole.items():
        if not b.endswith('.R'): continue
        mine = owner.get(b, 0 if any(k in b for k in ('wrist', 'metacarpal', 'lowerarm', 'upperarm')) else None)
        if mine is None: continue
        i, k = np.array([r[0] for r in rows]), np.array([r[1] for r in rows])
        w[i, mine] += k
        arm[i] += k
    spots = np.array(spots)
    # Repère de la main.
    s = dict(zip(names, spots))
    z = unit(s['wrist'] - s['middle-finger-phalanx-proximal'])
    y = s['index-finger-phalanx-proximal'] - s['pinky-finger-phalanx-proximal']
    y = unit(y - z * (y @ z))
    turn = np.stack([np.cross(y, z), y, z])
    o = s['middle-finger-phalanx-proximal']
    v, spots = (v - o) @ turn.T, (spots - o) @ turn.T
    s = dict(zip(names, spots))
    # On coupe au milieu du bras : au-delà, rien n'est jamais dans le champ.
    fore = unit(s['elbow'] - s['wrist'])
    far = (v - s['elbow']) @ fore
    q = groups['body'][:, :, 0]
    q = q[(arm[q] > 0.5).all(1) & (far[q] < 0.15).all(1)]
    keep, q = np.unique(q, return_inverse=True)
    return v[keep], q.reshape(-1, 4), w[keep] / w[keep].sum(1, keepdims=True), names, spots


def subdivide(v, q, w):
    """Un tour de Catmull-Clark, bords compris ; les poids suivent."""
    x = np.concatenate([v, w], 1)
    n = len(x)
    face = x[q].mean(1)
    e = np.sort(np.stack([q, np.roll(q, -1, 1)], -1).reshape(-1, 2), 1)
    edges, back, many = np.unique(e, axis=0, return_inverse=True, return_counts=True)
    back = back.reshape(-1, 4)
    ends = x[edges].mean(1)
    side = np.zeros_like(ends)
    np.add.at(side, back.ravel(), np.repeat(face, 4, 0))
    rim = many == 1
    mids = np.where(rim[:, None], ends, (ends * 2 + side) / 4)
    count, fsum = np.bincount(q.ravel(), minlength=n), np.zeros_like(x)
    np.add.at(fsum, q.ravel(), np.repeat(face, 4, 0))
    ecount, esum = np.bincount(edges.ravel(), minlength=n), np.zeros_like(x)
    np.add.at(esum, edges.ravel(), np.repeat(ends, 2, 0))
    k = count[:, None]
    inner = (fsum / k + 2 * esum / ecount[:, None] + (k - 3) * x) / k
    border = np.zeros(n, bool)
    border[edges[rim].ravel()] = True
    bsum = np.zeros_like(x)
    np.add.at(bsum, edges[rim].ravel(), np.repeat(ends[rim], 2, 0))
    new = np.where(border[:, None], x * 0.5 + bsum * 0.25, inner)
    out = np.concatenate([new, mids, face])
    E, F = n + back, n + len(mids) + np.arange(len(q))
    quads = np.concatenate([np.stack([q[:, j], E[:, j], F, E[:, j - 1]], 1) for j in range(4)])
    return out[:, :3], quads, out[:, 3:]


# ---------------------------------------------------------------- repères sur la peau

class Digits:
    """Place d'un point sur le doigt le plus proche : côté, dos, rang le long du doigt (0 à 3)."""

    def __init__(self, s, v, n):
        self.joints = [np.array([s[f'{f}-{p}'] for p in (('metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip') if f == 'thumb' else ('phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'))]) for f in FINGERS]
        self.axis = []
        for f, j in enumerate(self.joints):
            d = unit(j[3] - j[2])
            if f: a = np.array([0, 1.0, 0])
            else:
                # Le pouce est tourné : son dos est du côté opposé à la pulpe, que l'on trouve à la courbure du bout.
                c = np.cross(unit(j[2] - j[1]), d)
                a = c if np.linalg.norm(c) > 0.12 else np.cross(d, np.array([0.45, 0.9, 0]))
            self.axis.append(unit(a - d * (a @ d)))

    def of(self, p, f):
        j, axis = self.joints[f], self.axis[f]
        best, out = np.full(len(p), np.inf), np.zeros((len(p), 3))
        for s in range(3):
            d = j[s + 1] - j[s]
            t = np.clip(((p - j[s]) @ d) / (d @ d), 0 if s else -2, 1 if s < 2 else 1.4)
            off = p - j[s] - d * t[:, None]
            far = np.linalg.norm(off, axis=1)
            m = far < best
            best[m] = far[m]
            out[m] = np.stack([off @ axis, off @ np.cross(unit(d), axis), s + t], 1)[m]
        return out, best


def charts(v, q, n, w, names, s):
    """Range la peau à plat : dos et paume de la main, dos et pulpe du pouce, bras déroulé. Renvoie faces, points, et place de chacun dans l'image."""
    thumb = [i for i, k in enumerate(names) if k.startswith('thumb') and 'metacarpal' not in k]
    c, fn, tw = v[q].mean(1), unit(n[q].mean(1)), w[:, thumb].sum(1)[q].mean(1)
    fore = unit(s['elbow'] - s['wrist'])
    on_arm = (c - s['wrist']) @ fore > 0.004
    d = Digits(s, v, n)
    ax = d.axis[0]
    out_thumb = np.cross(unit(d.joints[0][2] - d.joints[0][1]), ax)
    is_thumb = (tw > 0.5) & ~on_arm
    sort = np.where(on_arm, 4, np.where(is_thumb, np.where(fn @ out_thumb > 0, 2, 3), np.where(fn[:, 0] > 0, 0, 1)))
    lay = {0: lambda p: p[:, [1, 2]], 1: lambda p: p[:, [1, 2]], 2: lambda p: np.stack([p @ ax, -p @ unit(d.joints[0][2] - d.joints[0][1])], 1)}
    lay[3] = lay[2]
    side = unit(np.cross(fore, [1, 0, 0]))
    up = np.cross(side, fore)

    # Âme du bras : le milieu de chaque section, que l'on suit même passé le coude.
    far = (v - s['wrist']) @ fore
    marks = np.linspace(-0.01, far.max() - 0.012, 26)
    core = np.array([v[np.abs(far - m) < 0.02].mean(0) for m in marks])
    core = gaussian_filter(core, (1.2, 0), mode='nearest')

    def round_(p):
        r = p - s['wrist']
        L = r @ fore
        r = p - np.stack([np.interp(L, marks, core[:, i]) for i in range(3)], 1)
        return np.stack([L, np.arctan2(r @ -side, r @ up)], 1)
    verts, uv, faces, where, base = [], [], [], [], 0
    px = 2950
    slots = {0: (6, 6), 1: (430, 6), 2: (854, 6), 3: (854, 300), 4: (6, 640)}
    for k in range(5):
        f = q[sort == k]
        if k < 4:
            ids, f = np.unique(f, return_inverse=True)
            f, flat = f.reshape(-1, 4), lay[k](v[ids])
            at = (flat - flat.min(0)) * px + slots[k]
            print('carte', k, 'taille', np.ptp(at, 0).round(), 'fin', at.max(0).round())
        else:
            # Déroulé : la couture passe sous l'avant-bras ; ses points sont doublés.
            a = round_(v)[:, 1][f]
            cut = -2.2
            a = (a - cut) % (2 * np.pi)
            wrap = (np.ptp(a, 1) > np.pi)[:, None] & (a < np.pi)
            code = f * 2 + wrap
            ids2, f = np.unique(code, return_inverse=True)
            f, ids = f.reshape(-1, 4), ids2 // 2
            rr = round_(v[ids])
            ang = (rr[:, 1] - cut) % (2 * np.pi) + 2 * np.pi * (ids2 % 2)
            span = rr[:, 0].max() - rr[:, 0].min()
            at = np.stack([(rr[:, 0] - rr[:, 0].min()) / span * (SIZE - 14) + 7, ang / (2 * np.pi) * 355 + 646], 1)
            print('bras', span.round(3), at.max(0).round())
        verts.append(ids)
        uv.append(at / SIZE)
        faces.append(f + base)
        where.append(np.full(len(f), k))
        base += len(ids)
    return np.concatenate(verts), np.concatenate(uv), np.concatenate(faces), np.concatenate(where), d, (fore, round_)


def spread(uv, tris, *data):
    """Étale des grandeurs portées par les points sur l'image ; renvoie aussi ce qui est couvert."""
    cover = np.zeros((SIZE, SIZE), bool)
    maps = [np.zeros((SIZE, SIZE, d.shape[1])) for d in data]
    at = uv * SIZE - 0.5
    for t in tris:
        a, b, c = at[t]
        lo, hi = np.floor(np.min([a, b, c], 0)).astype(int), np.ceil(np.max([a, b, c], 0)).astype(int)
        lo, hi = np.maximum(lo, 0), np.minimum(hi, SIZE - 1)
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(area) < 1e-9: continue
        k1 = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
        k2 = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
        m = (k1 >= -0.02) & (k2 >= -0.02) & (k1 + k2 <= 1.02)
        k = np.stack([1 - k1 - k2, k1, k2], -1)[m]
        for g, d in zip(maps, data): g[y[m], x[m]] = k @ d[t]
        cover[y[m], x[m]] = True
    return cover, maps


# ---------------------------------------------------------------- peau

RAND = np.random.default_rng(31)
CLOUD = [gaussian_filter(RAND.standard_normal((64, 64, 64)), 1.0, mode='wrap') for _ in range(3)]
CLOUD = [c / c.std() for c in CLOUD]
def noise(p, step, k=0):
    """Bruit doux dans l'espace, écart type 1, dont les bosses font environ `step` mètres."""
    return map_coordinates(CLOUD[k], (p / step * 2.5).T, order=1, mode='grid-wrap')


def bell(x, w): return np.exp(-(x / w) ** 2)
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def curve(points, step=0.0008, scale=(1, 1)):
    """Ligne souple par ces points, en petits pas."""
    points = np.asarray(points, float) * scale
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
    t = np.linspace(0, run[-1], max(8, int(run[-1] / step)))
    return CubicSpline(run, points)(t), t / run[-1]


def paint(p, n, part, s, digits, frame):
    """Relief (mètres) et couleur (linéaire) de la peau en chaque point `p`, de normale `n` ; `part` : la carte d'où il vient."""
    fore, round_ = frame
    h, c = np.zeros(len(p)), None
    wrist = s['wrist']
    L, theta = round_(p).T       # le long du bras ; 0 au dos, + du côté du pouce
    long = np.linalg.norm(s['elbow'] - wrist)
    arm = smooth(-0.012, 0.012, L)
    K = np.array([s[f'{f}-phalanx-proximal'] for f in FINGERS[1:]])
    # Main à plat : `u` de l'index (0) à l'auriculaire (1), `t` des articulations (0) au poignet (1).
    top_a, top_b, low_a, low_b = K[0, 1:], K[3, 1:], wrist[1:] + [0.024, 0], wrist[1:] + [-0.024, 0]
    place = lambda u, t: (top_a + (top_b - top_a) * u) * (1 - t) + (low_a + (low_b - low_a) * u) * t
    flat = p[:, 1:] + np.stack([noise(p, 0.012, 0), noise(p, 0.012, 1)], 1) * 0.0008
    # Doigt de chaque point.
    each = [digits.of(p, f) for f in range(5)]
    f = np.argmin([b for _, b in each], 0)
    limb = np.stack([a for a, _ in each])[f, np.arange(len(p))]
    a, b, k = limb.T
    girth = np.array([0.0115, 0.0092, 0.0092, 0.0088, 0.0078])[f]
    a, b = a / girth, b / girth
    digit = np.where(f == 0, smooth(0.75, 1.05, k), smooth(0.25, 0.5, k)) * (1 - arm)
    back = np.where(digit > 0.5, smooth(-0.35, 0.45, b), smooth(-0.35, 0.35, n[:, 0]))
    seg = np.array([[np.linalg.norm(j[i + 1] - j[i]) for i in range(3)] for j in digits.joints])
    along = lambda r: (k - r) * seg[f, np.clip(np.where(k < r, r - 1, r), 0, 2).astype(int)]       # mètres depuis l'articulation `r`

    red, blue, crease, dark = (np.zeros(len(p)) for _ in range(4))
    hand = (1 - digit) * (1 - arm)

    def line(points, wide, deep, where, ends=0.12, kind='sillon', warp=None, tint=0.8):
        """Trace une ligne sur la main (`place`) ou sur le bras : sillon ou veine."""
        nonlocal h, crease, blue
        at, run = curve(points, 0.0006)
        q = flat if warp is None else warp
        near = np.where(where > 0.01)[0]
        if not len(near): return
        far, i = cKDTree(at).query(q[near], distance_upper_bound=wide * 4)
        ok = np.isfinite(far)
        near, far, i = near[ok], far[ok], i[ok]
        fade = np.minimum(1, np.minimum(run[i], 1 - run[i]) / ends) if ends else 1
        g = bell(far, wide) * fade * where[near]
        if kind == 'veine':
            h[near] += g * deep * 0.62
            blue[near] = np.maximum(blue[near], g)
        else:
            h[near] -= g * deep
            crease[near] = np.maximum(crease[near], g * tint)

    # --- Dos de la main : tendons en éventail, veines qui se rejoignent entre les articulations.
    dorsal = hand * back
    for i in range(4):
        u = i / 3
        line([place(u, 0.02), place(0.5 + (u - 0.5) * 0.72, 0.5), place(0.5 + (u - 0.5) * 0.45, 0.95)], 0.0026, -0.00085, dorsal, 0.2, 'tendon', tint=0)
    # Creux entre les tendons.
    for u in (1 / 6, 0.5, 5 / 6): line([place(u, 0.02), place(0.5 + (u - 0.5) * 0.75, 0.5)], 0.0052, 0.0008, dorsal, 0.3, 'sillon', tint=0.0)
    net = [
        ([(0.78, 1.12), (0.74, 0.8), (0.66, 0.5), (0.68, 0.3), (0.62, 0.16)], 0.0017, 0.0010),
        ([(0.68, 0.31), (0.5, 0.2), (0.36, 0.14), (0.25, 0.3), (0.12, 0.55), (0.1, 0.85), (0.2, 1.12)], 0.0018, 0.00115),
        ([(0.36, 0.14), (0.33, 0.03)], 0.0014, 0.0007), ([(0.68, 0.3), (0.86, 0.17), (0.84, 0.04)], 0.0014, 0.0007),
        ([(0.12, 0.55), (-0.05, 0.4), (-0.12, 0.25)], 0.0013, 0.0006), ([(0.66, 0.5), (0.92, 0.62), (1.0, 0.9)], 0.0014, 0.0007),
        ([(0.25, 0.3), (0.45, 0.62), (0.5, 0.98)], 0.0012, 0.0005),
    ]
    for pts, w_, d_ in net: line([place(*q) for q in pts], w_, d_, dorsal, 0.1, 'veine')

    # --- Avant-bras : deux grandes veines, leurs branches, et les deux tendons du poignet.
    radius = 0.036
    wobble = np.stack([noise(p, 0.03, 0) * 0.0025, noise(p, 0.02, 2) * 0.0015], 1)
    on_arm = smooth(-0.02, 0.0, L)
    for turn in (-2 * np.pi, 0, 2 * np.pi):
        roll = np.stack([(theta + turn) * radius, L], 1) + wobble
        for pts, w_, d_ in [
            ([(0.55, -0.08), (0.95, 0.12), (1.35, 0.38), (1.85, 0.7), (2.25, 1.0), (2.2, 1.5)], 0.0024, 0.0013),
            ([(-0.5, -0.08), (-0.75, 0.15), (-0.45, 0.36), (0.3, 0.5), (1.35, 0.54)], 0.0020, 0.0010),
            ([(-0.75, 0.15), (-1.3, 0.42), (-1.9, 0.72), (-2.5, 1.0), (-2.45, 1.5)], 0.0021, 0.0010),
            ([(3.0, 0.03), (2.75, 0.22), (2.95, 0.46), (2.6, 0.7), (2.85, 0.92), (2.25, 1.02)], 0.0019, 0.0011),
            ([(1.55, 0.5), (2.1, 0.58), (2.7, 0.6), (3.5, 0.78)], 0.0017, 0.0008),
            ([(2.75, 0.22), (3.3, 0.38), (3.65, 0.66), (3.8, 0.95)], 0.0016, 0.0008),
        ]: line([(x * radius, y * long) for x, y in pts], w_, d_, on_arm, 0.08, 'veine', roll)
        for x in (np.pi - 0.22, np.pi + 0.2): line([(x * radius * 0.8, -0.004), (x * radius * 0.86, 0.03), (x * radius * 0.92, 0.085)], 0.0025, 0.0014 * -1, on_arm, 0.35, 'tendon', np.stack([(theta + turn) * radius * 0.85, L], 1), 0)

    # --- Plis au dos des articulations : arcs serrés, plus lâches sur les bords.
    ripple = noise(p, 0.004, 1) * 0.0005 + noise(p, 0.0016, 2) * 0.00012
    for r, wide, gap, deep in ((1, 0.0062, 0.0019, 0.00034), (2, 0.0034, 0.0014, 0.00022)):
        d = along(r) + ripple
        env = bell(d, wide) * digit * back * smooth(1.25, 0.6, np.abs(a))
        bow = d + np.sign(d) * a ** 2 * 0.0016
        cut = np.clip(np.cos(bow / gap * 2 * np.pi), 0, 1) ** 3
        h -= cut * env * deep
        h += bell(d, wide * 0.9) * digit * back * 0.0005
        crease = np.maximum(crease, cut * env * 0.6)
        red = np.maximum(red, bell(along(r), wide * 1.15) * digit * back * 0.95)
    # Articulations du poing.
    for i in range(4):
        d = np.linalg.norm((p - K[i])[:, 1:] * [1, 0.85], axis=1)
        env = bell(d, 0.0085) * back * (1 - arm)
        h -= np.clip(np.sin((p[:, 2] - K[i, 2]) / 0.0021 * 2 * np.pi + noise(p, 0.006, 0) * 1.6), 0, 1) ** 2 * env * 0.00016
        h += env * 0.0009
        red = np.maximum(red, env * 0.85)

    # --- Paume : lignes, rides fines, plis des doigts et du poignet.
    palm = (1 - back) * (1 - digit) * (1 - smooth(-0.002, 0.006, L))
    for pts, w_, d_ in [
        ([(-0.08, 0.13), (0.2, 0.2), (0.44, 0.42), (0.52, 0.68), (0.46, 0.95)], 0.0010, 0.0011),
        ([(-0.08, 0.14), (0.25, 0.22), (0.6, 0.4), (0.95, 0.58)], 0.0008, 0.0008),
        ([(1.1, 0.2), (0.78, 0.2), (0.5, 0.12), (0.3, -0.02)], 0.0009, 0.0009),
        ([(0.6, 0.92), (0.58, 0.6), (0.5, 0.25)], 0.0006, 0.0004), ([(0.86, 0.8), (0.76, 0.52), (0.72, 0.26)], 0.0005, 0.0003),
        ([(-0.12, 0.3), (0.12, 0.38), (0.34, 0.6)], 0.0006, 0.0004), ([(-0.05, 0.52), (0.14, 0.58), (0.36, 0.82)], 0.0005, 0.0003),
    ]: line([place(*q) for q in pts], w_, d_, palm, 0.1)
    rand = np.random.default_rng(5)
    for _ in range(95):
        u, t, ang, size = rand.uniform(-0.1, 1.05), rand.uniform(0.0, 0.98), rand.normal(0.5, 0.8), rand.uniform(0.006, 0.02)
        o = place(u, t)
        d = np.array([np.cos(ang), np.sin(ang)]) * size / 2
        line([o - d, o + rand.normal(0, 0.0012, 2), o + d], rand.uniform(0.0003, 0.0005), rand.uniform(0.0001, 0.00024), palm, 0.3, tint=0.35)
    under = digit * (1 - back)
    for r, off, wide, deep in ((0, 0.021, 0.0009, 0.0005), (0, 0.0238, 0.0007, 0.0003), (1, -0.0013, 0.0009, 0.0006), (1, 0.0016, 0.0008, 0.0004), (2, 0, 0.0009, 0.0006)):
        d = along(r) - off + noise(p, 0.006, 0) * 0.0003 + (1 - np.minimum(1, np.abs(a))) * 0.0007
        g = bell(d, wide) * np.where((f == 0) & (r == 0), 0, under)
        h -= g * deep
        crease = np.maximum(crease, g)
    ventral = smooth(1.5, 2.1, np.abs(theta)) * smooth(-0.03, -0.015, L)
    for at_, wide, deep in ((-0.0005, 0.0007, 0.0008), (0.0065, 0.0006, 0.0006), (0.0125, 0.0005, 0.0003)):
        g = bell(L - at_ + noise(p, 0.01, 1) * 0.0006, wide) * ventral
        h -= g * deep
        crease = np.maximum(crease, g * 0.8)
    # Creux du coude.
    g = bell(L - long - 0.004 + noise(p, 0.015, 1) * 0.001, 0.0011) * smooth(1.6, 2.4, np.abs(theta))
    h -= g * 0.0007
    crease = np.maximum(crease, g * 0.6)

    # --- Grain : losanges fins au dos, stries dans la paume, bosses larges.
    inside = np.clip(palm + under, 0, 1)
    cell = np.abs(noise(p, 0.0022, 0)) + np.abs(noise(p, 0.0017, 1)) * 0.7
    h += np.clip(cell, 0, 1.6) * (0.00006 - inside * 0.00002) + noise(p, 0.012, 2) * 0.00022 + noise(p, 0.005, 1) * 0.00007

    # --- Couleur.
    tan, pale = np.array([0.44, 0.205, 0.108]), np.array([0.53, 0.262, 0.175])
    c = tan * (1 + 0.07 * noise(p, 0.02, 0) + 0.05 * noise(p, 0.004, 1))[:, None]
    c = c + (pale * (1 + 0.05 * noise(p, 0.007, 2))[:, None] - c) * (np.clip(inside + ventral * (1 - arm) * 0.5, 0, 1) * 0.9)[:, None]
    # Le dessous du bras a moins vu le soleil.
    c = c * (1 + 0.1 * arm * smooth(1.6, 2.7, np.abs(theta)))[:, None]
    tip = digit * smooth(2.45, 2.95, k)
    mount = palm * smooth(0.6, -0.8, noise(p, 0.022, 1)) * 0.6
    flush = np.clip(np.maximum(red * 0.8, np.maximum(tip * 0.7, mount)), 0, 1)
    c = c * (1 + flush[:, None] * [0.12, -0.17, -0.2])
    c = c * (1 + np.clip(blue, 0, 1)[:, None] * [-0.1, 0.0, 0.08])
    c = c * (1 - np.clip(crease, 0, 1)[:, None] * [0.2, 0.34, 0.38])
    c = c * (1 - np.clip(noise(p, 0.0016, 2) - 1.9, 0, 0.6)[:, None] * (1 - inside)[:, None] * [0.35, 0.45, 0.5])
    return h, np.clip(c, 0.01, 1), dict(back=back, digit=digit, arm=arm, theta=theta, L=L, k=k, f=f, inside=inside)


def freckles(color, cover, bare):
    """Taches de soleil, semées sur l'image."""
    ys, xs = np.where(cover & (bare > 0.6))
    out = np.zeros(cover.shape)
    yy, xx = np.mgrid[-5:6, -5:6]
    for i in RAND.choice(len(ys), 620):
        y, x, r, k = ys[i], xs[i], RAND.uniform(0.7, 2.1), RAND.uniform(0.15, 0.5)
        if 6 < y < SIZE - 7 and 6 < x < SIZE - 7: out[y - 5:y + 6, x - 5:x + 6] = np.maximum(out[y - 5:y + 6, x - 5:x + 6], k * np.exp(-(xx ** 2 + yy ** 2) / r ** 2))
    return color * (1 - out[..., None] * [0.5, 0.65, 0.7])


def hairs(info, cover, part):
    """Poils : traits fins, couchés vers les doigts et l'auriculaire. Renvoie leur densité sur l'image."""
    out = np.zeros((SIZE, SIZE))
    sun = np.clip(1.25 - np.abs(info['theta']) / 1.9, 0, 1)
    want = info['arm'] * sun * smooth(-0.01, 0.03, info['L']) + (1 - info['arm']) * info['back'] * np.where(info['digit'] > 0.5, 0.5 * (np.abs(info['k'] - 0.62) < 0.2), 0.22) * (info['f'] > 0)
    want = np.where(cover, want, 0)
    ids = RAND.choice(SIZE * SIZE, 3100, p=(want / want.sum()).ravel())
    for i in ids:
        y, x = divmod(i, SIZE)
        on_arm = part[y, x] == 4
        ang = RAND.normal(0, 0.28)
        # Bras déroulé : x suit le bras depuis le poignet ; y tourne vers le pouce. Main : x va vers l'index, y vers le poignet.
        d = np.array([-0.8, -0.6]) if on_arm else np.array([-0.55, -0.83])
        d = np.array([d[0] * np.cos(ang) - d[1] * np.sin(ang), d[0] * np.sin(ang) + d[1] * np.cos(ang)])
        size = RAND.uniform(15, 34) if on_arm else RAND.uniform(8, 17)
        bend, t = RAND.normal(0, 0.35), np.linspace(0, 1, int(size * 2))
        px, py = x + d[0] * size * t - d[1] * bend * size * t ** 2 * 0.5, y + d[1] * size * t + d[0] * bend * size * t ** 2 * 0.5
        k = (1 - t) ** 0.6 * RAND.uniform(0.35, 0.8) * 0.5
        ix, iy = np.floor(px).astype(int), np.floor(py).astype(int)
        ok = (ix > 0) & (iy > 0) & (ix < SIZE - 2) & (iy < SIZE - 2)
        ix, iy, fx, fy, k = ix[ok], iy[ok], (px - np.floor(px))[ok], (py - np.floor(py))[ok], k[ok]
        if not len(ix) or not (part[iy, ix] == part[y, x]).all(): continue
        for dx, dy, g in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)): np.add.at(out, (iy + dy, ix + dx), g * k)
    return np.clip(out, 0, 0.85)


def fill(img, cover):
    """Étend la peau hors de ses cartes : la réduction de l'image n'y mêle pas de noir."""
    _, (y, x) = distance_transform_edt(~cover, return_indices=True)
    return img[y, x]


def main():
    os.makedirs(OUT, exist_ok=True)
    v, q, w, names, spots = arm_mesh()
    v, q, w = subdivide(v, q, w)
    s = dict(zip(names, spots))
    n = P.normals(v, P.triangles(q))
    if ((v[q].mean(1) - s['wrist'])[:, 0] * n[q].mean(1)[:, 0]).sum() < 0: q, n = q[:, ::-1], -n
    ids, uv, quads, where, digits, frame = charts(v, q, n, w, names, s)
    tris = P.triangles(quads)
    cover, (pos, nor) = spread(uv, tris, v[ids], n[ids])
    part = np.zeros((SIZE, SIZE), int)
    seen, (mark,) = spread(uv[tris.ravel()], np.arange(len(tris) * 3).reshape(-1, 3), np.repeat(tri_kind(quads, where, tris), 3)[:, None].astype(float))
    part[seen] = np.round(mark[seen][:, 0]).astype(int)
    height, color, info = paint(pos[cover], unit(nor[cover]), part[cover], s, digits, frame)
    H, C = np.zeros((SIZE, SIZE)), np.zeros((SIZE, SIZE, 3))
    H[cover], C[cover] = height, color
    grid = {k: np.zeros((SIZE, SIZE)) for k in info}
    for k, x in info.items(): grid[k][cover] = x
    H, C = fill(H, cover), fill(C, cover)
    C = freckles(C, cover, 1 - grid['inside'])
    fur = hairs(grid, cover, part)
    C = C * (1 - fur[..., None] * 0.86) + np.array([0.035, 0.02, 0.012]) * fur[..., None] * 0.86
    H = H + gaussian_filter(fur, 0.5) * 0.00006
    # Pentes : l'échelle de chaque carte est connue, celle du bras diffère selon l'axe.
    pitch = np.stack(np.gradient(fill(np.where(cover[..., None], pos, 0), cover), axis=(0, 1)), 0)
    step = np.maximum(np.linalg.norm(pitch, axis=-1), 1e-4)
    gy, gx = np.gradient(H)
    slope = np.stack([gx / np.clip(step[1], 2e-4, 2e-3), gy / np.clip(step[0], 2e-4, 2e-3)], -1)
    N = np.concatenate([-slope, np.ones((SIZE, SIZE, 1))], -1)
    N /= np.linalg.norm(N, axis=-1, keepdims=True)
    N[~cover & (distance_transform_edt(~cover) > 3)] = [0, 0, 1]
    # Le bleu porte le creux : ce que la crasse et l'ombre remplissent.
    deep = np.clip(0.5 + (H - gaussian_filter(H, 5)) * 1400, 0, 1)
    srgb = np.where(C < 0.0031308, C * 12.92, 1.055 * np.clip(C, 0, 1) ** (1 / 2.4) - 0.055)
    for size in (1024, 512):
        for tag, img, quality in (('c', srgb, 84), ('d', np.dstack([N[..., :2] * 0.5 + 0.5, deep]), 86)):
            im = Image.fromarray(np.uint8(np.round(np.clip(img, 0, 1) * 255)))
            if size < SIZE: im = im.resize((size, size), Image.LANCZOS)
            im.save(os.path.join(OUT, f'peau.{tag}{size}.webp'), quality=quality, method=6)
    # Os en plus : l'axe de chaque doigt, à un centimètre de sa dernière articulation.
    for f, name in enumerate(FINGERS):
        names.append(f'{name}-axis')
        spots = np.concatenate([spots, [digits.joints[f][2] + digits.axis[f] * 0.01]])
        w = np.concatenate([w, np.zeros((len(w), 1))], 1)
    ji, wi = P.four(w)
    mesh = dict(p=v[ids], n=n[ids], uv=uv, tris=tris, joints=ji[ids], weights=wi[ids])
    with tempfile.TemporaryDirectory() as tmp:
        raw = os.path.join(tmp, 'a.glb')
        P.save_glb(raw, {'bras': mesh}, spots, [-1] + [0] * (len(names) - 1), names)
        subprocess.run(['npx', '--yes', '@gltf-transform/cli@4.5.1', 'meshopt', raw, os.path.join(OUT, 'bras.glb'), '--level', 'medium'], check=True, stdout=subprocess.DEVNULL)
    for f in sorted(os.listdir(OUT)): print(f, os.path.getsize(os.path.join(OUT, f)) // 1024, 'Ko')
    print(len(ids), 'points', len(tris), 'triangles')


def tri_kind(quads, where, tris):
    """Carte de chaque triangle, d'après celle de ses points (aucun n'est partagé entre deux cartes)."""
    mine = np.zeros(quads.max() + 1, int)
    mine[quads.ravel()] = np.repeat(where, 4)
    return mine[tris[:, 0]]


if __name__ == '__main__':
    main()
