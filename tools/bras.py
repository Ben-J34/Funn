#!/usr/bin/env python3
"""Façonne le bras droit du naufragé (maillage, os, couleur et relief de la peau) dans src/assets/bras/.

Usage : MAKEHUMAN=/chemin/vers/makehuman BRAS=/chemin/bras.png MAINS=/chemin/mains.png python3 tools/bras.py
(demande numpy, scipy, pillow et npx)

Le corps vient de MakeHuman (CC0), comme celui des habitants. Ses doigts pliaient à la hauteur de la peau qui les relie :
leurs articulations sont reculées à leur vraie place, puis jointures, tendons, éminences et os du poignet sont sculptés.
Le détail de la peau (plis, grain, pores, rougeurs, poils) est repris de deux images de référence, qui ne sont pas dans le
dépôt : chacune est calée sur le bras, son éclairage retiré. Là où elles ne montrent rien, la peau est calculée et leur
grain est semé par-dessus.
Repère : y vers l'index, z vers le poignet, x sort par le dos de la main ; en mètres.
"""
import json, os, subprocess, tempfile
import numpy as np
from PIL import Image
from scipy.interpolate import CubicSpline, RBFInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.sparse import coo_matrix, eye
from scipy.sparse.linalg import factorized
from scipy.spatial import cKDTree
import personnage as P

OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'bras')
WHO = dict(sex='male', old=0.35, muscle=1.0, weight=-0.55, height=0.1, race={'african': 0.12, 'asian': 0.12, 'caucasian': 0.76},
           more={'armslegs/r-lowerarm-muscle-incr': 0.7, 'armslegs/r-upperarm-muscle-incr': 0.5, 'armslegs/r-hand-scale-incr': 0.15})
FINGERS = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger']
SIZE = 2048
BIG = SIZE / 1024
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
    v, w = v[keep], w[keep] / w[keep].sum(1, keepdims=True)
    return v, q.reshape(-1, 4), knuckles(v, w, names, spots), names, spots


def knuckles(v, w, names, spots):
    """Recule la première articulation des quatre doigts jusqu'à la jointure ; la paume, là, suit le doigt."""
    ids = [names.index(f'{f}-phalanx-proximal') for f in FINGERS[1:]]
    way = [unit(spots[i + 1] - spots[i]) for i in ids]
    # L'os remonte dans la main sans suivre l'écart du doigt.
    for i, back in zip(ids, (0.0135, 0.0145, 0.0135, 0.0125)):
        d = unit(spots[i] - spots[i + 1])
        spots[i] += [0.0035, d[1] * back * 0.35, back]
    pool = w[:, 0] + w[:, ids].sum(1)
    off = np.stack([(v - spots[i]) @ unit(np.cross(d, [1.0, 0, 0])) for i, d in zip(ids, way)], 1)
    near = np.exp(-(off / 0.0085) ** 2) + 1e-9
    share = w[:, ids] * 4 + near / near.sum(1, keepdims=True) * w[:, :1]
    share /= np.maximum(share.sum(1, keepdims=True), 1e-9)
    bent = np.stack([smooth(-0.011, 0.012, (v - spots[i]) @ d) for i, d in zip(ids, way)], 1)
    w = w.copy()
    w[:, ids] = pool[:, None] * share * bent
    w[:, 0] = pool - w[:, ids].sum(1)
    return w


def sculpt(v, n, s, digits):
    """Os, tendons et chairs que le corps de départ n'a pas."""
    fore = unit(s['elbow'] - s['wrist'])
    L = (v - s['wrist']) @ fore
    hand, h = smooth(0.004, -0.02, L), np.zeros(len(v))
    top, low = smooth(0.1, 0.7, n[:, 0]) * hand, smooth(-0.1, -0.7, n[:, 0]) * hand
    y, z = v[:, 1], v[:, 2]
    blob = lambda a, b, ra, rb: np.exp(-((y - a) / ra) ** 2 - ((z - b) / rb) ** 2)
    K = np.array([s[f'{f}-phalanx-proximal'] for f in FINGERS[1:]])
    for i, high in enumerate((0.0030, 0.0036, 0.0030, 0.0028)): h += top * high * blob(K[i, 1], K[i, 2] - 0.002, 0.0072, 0.0085)
    for i in range(3):
        m = (K[i] + K[i + 1]) / 2
        h -= top * 0.0016 * blob(m[1], m[2], 0.0045, 0.012)
    # Tendons, des jointures vers le poignet ; la chair se creuse entre eux.
    for i in range(4):
        t = np.clip((z - K[i, 2]) / (s['wrist'][2] - K[i, 2]), 0, 1)
        line = K[i, 1] * (1 - 0.72 * t)
        h += top * (np.exp(-((y - line) / 0.0032) ** 2) * 0.0013 - 0.0004) * smooth(0, 0.1, t) * smooth(0.85, 0.45, t)
    # Paume : base du pouce et talon de la main pleins, creux au milieu, coussins sous les doigts.
    h += low * (0.0035 * blob(0.034, 0.074, 0.017, 0.024) + 0.0025 * blob(-0.03, 0.078, 0.013, 0.026) - 0.003 * blob(0.0, 0.052, 0.016, 0.02))
    h += low * sum(0.0014 * blob((K[i, 1] + K[i + 1, 1]) / 2, 0.006 + 0.005 * i, 0.007, 0.007) for i in range(3))
    # Doigts : articulations plus fortes que les phalanges.
    each = [digits.of(v, f) for f in range(5)]
    f = np.argmin([b for _, b in each], 0)
    a, b, k = np.stack([x for x, _ in each])[f, np.arange(len(v))].T
    on = np.where(f == 0, smooth(0.8, 1.1, k), smooth(0.4, 0.6, k)) * hand
    up = smooth(-0.004, 0.006, b)
    h += on * (bell(k - 1, 0.16) * (0.0004 + 0.0011 * up) + bell(k - 2, 0.16) * (0.0002 + 0.0006 * up) - (bell(k - 0.6, 0.18) + bell(k - 1.5, 0.2)) * 0.0004)
    # Poignet : tête du cubitus, un peu en arrière, côté auriculaire ; puis le ventre des muscles de l'avant-bras.
    side = unit(np.cross([1.0, 0, 0], fore))
    side = side if side[1] > 0 else -side
    r = v - s['wrist'] - fore * L[:, None]
    th = np.arctan2(r @ side, r[:, 0])
    h += 0.0048 * np.exp(-((L - 0.016) / 0.011) ** 2 - ((th + 0.85) / 0.5) ** 2)
    h += 0.0016 * np.exp(-((L - 0.006) / 0.012) ** 2 - ((th - 1.35) / 0.45) ** 2)
    h += 0.0045 * bell(L - 0.19, 0.055) * np.exp(-((th - 1.1) / 0.6) ** 2) + 0.003 * bell(L - 0.17, 0.06) * np.exp(-((np.abs(th) - 2.5) / 0.6) ** 2)
    return v + n * h[:, None]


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


def relax(p, flat, tris, loose, rounds=40):
    """Détend une carte de peau à plat pour que chaque triangle garde sa taille ; `loose` : part de vraie taille voulue, par triangle."""
    a, b, c = p[tris[:, 0]], p[tris[:, 1]], p[tris[:, 2]]
    e1 = unit(b - a)
    up = np.cross(b - a, c - a)
    e2 = np.cross(unit(up), e1)
    real = np.stack([np.zeros((len(tris), 2)), np.stack([((b - a) * e1).sum(1), ((b - a) * e2).sum(1)], 1), np.stack([((c - a) * e1).sum(1), ((c - a) * e2).sum(1)], 1)], 1)
    now = flat[tris]
    area = lambda t: (t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 2, 0] - t[:, 0, 0]) * (t[:, 1, 1] - t[:, 0, 1])
    if np.median(area(now)) < 0: real[..., 1] *= -1
    real -= real.mean(1, keepdims=True)

    def turned(shape, onto):
        o = onto - onto.mean(1, keepdims=True)
        x, y = (shape * o).sum((1, 2)), (shape[..., 0] * o[..., 1] - shape[..., 1] * o[..., 0]).sum(1)
        t = np.arctan2(y, x)[:, None]
        return np.stack([shape[..., 0] * np.cos(t) - shape[..., 1] * np.sin(t), shape[..., 0] * np.sin(t) + shape[..., 1] * np.cos(t)], -1)
    want = turned(real, now) * loose[:, None, None] + (now - now.mean(1, keepdims=True)) * (1 - loose[:, None, None])
    i, j = tris[:, [0, 1, 2]].ravel(), tris[:, [1, 2, 0]].ravel()
    m = len(p)
    ones = np.concatenate([np.ones(len(i) * 2), -np.ones(len(i) * 2)])
    lap = coo_matrix((ones, (np.concatenate([i, j, i, j]), np.concatenate([i, j, j, i]))), shape=(m, m)).tocsc() + eye(m) * 1e-4
    solve = factorized(lap.tocsc())
    x = flat.copy()
    for _ in range(rounds):
        t = turned(want, x[tris])
        d = (t[:, [0, 1, 2]] - t[:, [1, 2, 0]]).reshape(-1, 2)
        rhs = x * 1e-4
        np.add.at(rhs, i, d)
        np.add.at(rhs, j, -d)
        x = np.stack([solve(rhs[:, 0]), solve(rhs[:, 1])], 1)
    return x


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
    px = 2900 * BIG
    slots = {k: (x * BIG, y * BIG) for k, (x, y) in {0: (5, 5), 1: (424, 5), 2: (846, 5), 3: (846, 310), 4: (6, 640)}.items()}
    fingers = w[:, [i for i, k in enumerate(names) if 'finger' in k]].sum(1)
    for k in range(5):
        f = q[sort == k]
        if k < 4:
            ids, f = np.unique(f, return_inverse=True)
            f, flat = f.reshape(-1, 4), lay[k](v[ids])
            flat = relax(v[ids], flat, P.triangles(f), P.triangles((1 - smooth(0.5, 0.95, fingers[ids]) * 0.62)[f]).mean(1))
            room = np.array([416 if k < 2 else 172, 626 if k < 2 else 300 if k == 2 else 324]) * BIG
            at = (flat - flat.min(0))
            at = at * min(px, *(room / np.ptp(at, 0))) + slots[k]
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
            at = np.stack([(rr[:, 0] - rr[:, 0].min()) / span * (SIZE - 14) + 7, (ang / (2 * np.pi) * 355 + 646) * BIG], 1)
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

# Teintes du dos et du dessous, en lumière linéaire.
TAN, PALE = np.array([0.425, 0.205, 0.117]), np.array([0.50, 0.250, 0.160])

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
            h[near] += g * deep * 0.3
            blue[near] = np.maximum(blue[near], g * 0.8)
        else:
            h[near] -= g * deep
            crease[near] = np.maximum(crease[near], g * tint)

    # --- Avant-bras : deux grandes veines, leurs branches, et les deux tendons du poignet.
    radius = 0.036
    wobble = np.stack([noise(p, 0.03, 0) * 0.0035 + noise(p, 0.011, 1) * 0.0009, noise(p, 0.02, 2) * 0.0015], 1)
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
    tan, pale = TAN, PALE
    c = tan * (1 + 0.07 * noise(p, 0.02, 0) + 0.05 * noise(p, 0.004, 1))[:, None]
    c = c + (pale * (1 + 0.05 * noise(p, 0.007, 2))[:, None] - c) * (np.clip(inside + ventral * (1 - arm) * 0.5, 0, 1) * 0.9)[:, None]
    # Le dessous du bras a moins vu le soleil.
    c = c * (1 + 0.1 * arm * smooth(1.6, 2.7, np.abs(theta)))[:, None]
    tip = digit * smooth(2.45, 2.95, k)
    mount = palm * smooth(0.6, -0.8, noise(p, 0.022, 1)) * 0.6
    flush = np.clip(np.maximum(red * 0.8, np.maximum(tip * 0.7, mount)), 0, 1)
    c = c * (1 + flush[:, None] * [0.06, -0.12, -0.10])
    c = c * (1 + np.clip(blue, 0, 1)[:, None] * [-0.1, 0.0, 0.08])
    c = c * (1 - np.clip(crease, 0, 1)[:, None] * [0.2, 0.34, 0.38])
    c = c * (1 - np.clip(noise(p, 0.0016, 2) - 1.9, 0, 0.6)[:, None] * (1 - inside)[:, None] * [0.35, 0.45, 0.5])
    return h, np.clip(c, 0.01, 1), dict(back=back, digit=digit, arm=arm, theta=theta, L=L, k=k, f=f, inside=inside)


# ---------------------------------------------------------------- images de référence

def warp(pairs):
    """Du bras à plat (millimètres) vers l'image, d'après des repères communs."""
    src, dst = np.array([p for p, _ in pairs], float), np.array([q for _, q in pairs], float)
    return RBFInterpolator(src, dst, smoothing=0.4, degree=1)


# Main à plat : `y` vers l'index, `z` vers le poignet, en millimètres ; puis la place du même point sur l'image.
BACK = [((29, 12), (265, 1085)), ((0, 13), (172, 1085)), ((-22, 20), (108, 1072)), ((-41, 31), (62, 1065)),
        ((13, -7), (232, 1146)), ((-13, -4), (149, 1130)), ((-36, 9), (83, 1100)), ((40, 5), (311, 1110)), ((39, -12), (309, 1165)),
        ((33, -29), (276, 1230)), ((-5, -36), (176, 1246)), ((-32, -24), (110, 1220)), ((-53, -3), (52, 1172)),
        ((-49, 24), (42, 1070)), ((-47, 50), (44, 1005)), ((-31, 88), (78, 856)), ((38, 88), (302, 856)), ((46, 42), (322, 1000)), ((46, 65), (318, 935))]
PALM = [((39, 22), (556, 950)), ((46, 38), (546, 1006)), ((-49, 34), (802, 1000)), ((-47, 60), (794, 1070)), ((-39, 86), (770, 1130)), ((-28, 113), (757, 1190)),
        ((27, 113), (567, 1190)), ((61, 60), (493, 1060)), ((62, 26), (535, 975)), ((76, 33), (479, 975)), ((80, 6), (480, 893)), ((47, 81), (532, 1130)),
        ((-24, 2), (735, 880)), ((13, 0), (640, 870)), ((0, 30), (672, 975))]
# Dos des doigts, de la jointure à la deuxième phalange ; pulpe, de la base au bout : milieu et demi-largeur, en pixels.
FINGER_BACK = {1: ([(265, 1085), (276, 1230), (287, 1330)], 35), 2: ([(172, 1085), (182, 1246), (194, 1350)], 35), 3: ([(108, 1072), (114, 1220), (150, 1320)], 31), 4: ([(62, 1065), (62, 1175), (88, 1255)], 26)}
FINGER_PULP = {1: ([(1218, 190), (1302, 148), (1343, 117), (1403, 92)], 26), 2: ([(1238, 252), (1341, 220), (1392, 196), (1457, 172)], 26), 3: ([(1254, 318), (1356, 284), (1402, 266), (1463, 238)], 25), 4: ([(1270, 380), (1353, 358), (1389, 346), (1439, 322)], 22)}
# Avant-bras vu de dessous : bord côté pouce et bord côté auriculaire, à ces distances du poignet (mètres).
UNDER = [(-0.004, (1048, 275), (1128, 450)), (0.03, (985, 320), (1050, 520)), (0.07, (905, 355), (985, 600)), (0.12, (805, 393), (910, 712)), (0.17, (712, 420), (815, 795)), (0.215, (620, 455), (735, 852)), (0.25, (560, 490), (690, 890))]
# Veines et tendons vus sur les images : ligne, demi-largeur (pixels), hauteur (mètres).
RIDGES = {
    'dos': [([(110, 862), (117, 900), (113, 950), (117, 985), (146, 1003), (172, 1022), (193, 1041), (208, 1048)], 5.5, 0.0011), ([(208, 1048), (223, 1030), (245, 1008), (263, 994), (279, 968), (290, 935), (299, 903)], 5.5, 0.0011),
            ([(117, 985), (107, 1020), (106, 1056)], 4, 0.0005), ([(212, 895), (228, 945), (241, 990), (252, 1030), (262, 1062)], 6, 0.0006), ([(146, 1003), (134, 1030), (136, 1060)], 4, 0.0005), ([(208, 1048), (212, 1080), (222, 1115)], 4, 0.0005)],
    'dessous': [([(1100, 352), (1062, 384), (1046, 420), (1021, 480), (1004, 535)], 11, 0.0016), ([(1012, 412), (985, 452), (958, 484), (925, 532), (882, 560), (822, 588), (760, 622), (716, 655)], 6.5, 0.0013),
                ([(912, 438), (924, 490), (917, 532)], 6, 0.0011), ([(872, 482), (836, 545), (808, 592)], 7, 0.0010), ([(985, 575), (950, 603), (902, 622), (866, 672), (838, 735)], 6.5, 0.0011), ([(1108, 372), (1085, 415), (1062, 470)], 8, 0.0009)],
}


def unlit(img, wide):
    """Détail d'une image, sans son éclairage : clarté fine (moyenne nulle) et teinte (sans clarté), hors du fond."""
    lin = (img / 255) ** 2.2
    r, g, b = img.transpose(2, 0, 1)
    raw = gaussian_filter((((r - b) / np.maximum(r, 1) > 0.25) & (r > 55)).astype(float), 1.5) > 0.5
    inside = distance_transform_edt(raw)
    log = np.log(np.maximum(fill(lin, inside > 3), 0.004))
    lum = log.mean(-1)
    blur = lambda x, s: gaussian_filter(x, s, mode='nearest')
    fine = lum - blur(lum, wide)
    # Même force partout : un creux dans l'ombre pèse autant qu'au soleil.
    fine = np.clip(fine / np.sqrt(blur(fine ** 2, wide * 3) + 1e-4) * 0.11, -0.42, 0.3)
    hue = np.stack([blur(log[..., i] - lum, 2.5) for i in range(3)], -1)
    hue -= np.median(hue[inside > 6], 0)
    return fine, np.clip(hue, -0.5, 0.5), np.clip((inside - 3) / 9, 0, 1)


def quilt(patch, shape, cell):
    """Grain sans fin, cousu de morceaux pris au hasard dans `patch`."""
    rand = np.random.default_rng(12)
    side, total, much = cell * 2, np.zeros(shape), np.zeros(shape)
    ramp = np.sin(np.pi * (np.arange(side) + 0.5) / side) ** 2
    mask = np.outer(ramp, ramp) ** 1.5
    for y in range(-cell, shape[0], cell):
        for x in range(-cell, shape[1], cell):
            a, b = rand.integers(0, patch.shape[0] - side + 1), rand.integers(0, patch.shape[1] - side + 1)
            bit = patch[a:a + side, b:b + side]
            y0, x0, y1, x1 = max(y, 0), max(x, 0), min(y + side, shape[0]), min(x + side, shape[1])
            if y1 <= y0 or x1 <= x0: continue
            cut = np.s_[y0 - y:y1 - y, x0 - x:x1 - x]
            total[y0:y1, x0:x1] += bit[cut] * mask[cut]
            much[y0:y1, x0:x1] += mask[cut] ** 2
    return total / np.sqrt(np.maximum(much, 1e-6))


def photograph(p, n, part, s, digits, info, h, c):
    """Remplace la peau calculée par celle des images, partout où elles la montrent."""
    look = lambda name: np.asarray(Image.open(os.environ[name]).convert('RGB')).astype(float)
    hands, arm = look('MAINS'), look('BRAS')
    fine_h, hue_h, in_h = unlit(hands[853:1288], 11)
    fine_a, hue_a, in_a = unlit(arm, 13)
    flat = p[:, 1:] * 1000
    k, f, digit, L, theta = info['k'], info['f'], info['digit'], info['L'], info['theta']
    fingers = np.stack([digits.of(p, i)[0][:, 0] for i in range(5)])[f, np.arange(len(p))] / np.array([0.0105, 0.0092, 0.0092, 0.0088, 0.0078])[f]
    got, much, high = np.zeros((len(p), 4)), np.zeros(len(p)), np.zeros(len(p))

    def take(at, w, fine, hue, inside, top=0, ridges=()):
        """Lit une image aux points `at`, avec le poids `w`."""
        nonlocal got, much, high
        m = np.where(w > 0.004)[0]
        there = [at[m, 1] - top, at[m, 0]]
        read = lambda img, order=1: map_coordinates(img, there, order=order, mode='nearest')
        q = w[m] * read(inside)
        got[m] += np.stack([read(fine, 3), *(read(hue[..., i]) for i in range(3))], 1) * q[:, None]
        much[m] += q
        for line, wide, deep in ridges:
            pts, run = curve(line, 0.5)
            far, i = cKDTree(pts).query(at[m], distance_upper_bound=wide * 4)
            ok = np.isfinite(far)
            high[m[ok]] += bell(far[ok], wide * 1.25) * deep * np.minimum(1, np.minimum(run[i[ok]], 1 - run[i[ok]]) / 0.12) * q[ok]

    def along_finger(table, sign):
        """Place des doigts sur l'image : le long de l'os, et en travers."""
        at = np.zeros((len(p), 2))
        for i, (line, half) in table.items():
            m = f == i
            line = np.array(line, float)
            t = np.clip(k[m], -0.4, len(line) - 1 + 0.02)
            j = np.clip(np.floor(t), 0, len(line) - 2).astype(int)
            tang = np.gradient(line, axis=0)
            d = unit(tang[j] * (1 - (t - j))[:, None] + tang[j + 1] * (t - j)[:, None])
            across = np.stack([d[:, 1], -d[:, 0]], 1) * sign
            narrow = 1 - 0.14 * smooth(1.2, 2.8, t)
            at[m] = line[j] + (line[j + 1] - line[j]) * (t - j)[:, None] + across * (np.clip(fingers[m], -1, 1) * half * 0.92 * narrow)[:, None]
        return at

    top, low = smooth(-0.1, 0.4, n[:, 0]), smooth(0.1, -0.35, n[:, 0])
    wrist = smooth(0.012, -0.006, L)
    hand, own = (part < 4) * 1.0, digit * (f > 0)
    out = info['back']
    take(warp(BACK)(flat), top * hand * (1 - own) * smooth(92, 80, flat[:, 1]) * (1 - (part == 3)) * (1 - (part == 2)), fine_h, hue_h, in_h, 853, RIDGES['dos'])
    take(warp(PALM)(flat), low * hand * (1 - own) * (1 - (part == 2)), fine_h, hue_h, in_h, 853)
    take(along_finger(FINGER_BACK, 1), own * out * smooth(1.55, 1.3, k), fine_h, hue_h, in_h, 853)
    take(along_finger(FINGER_PULP, 1), own * (1 - out), fine_a, hue_a * 0.5, in_a)
    # Avant-bras : une demi-couronne autour du dessous.
    rows = np.array([r[0] for r in UNDER])
    a, b = (np.stack([np.interp(L, rows, [r[i][j] for r in UNDER]) for j in (0, 1)], 1) for i in (1, 2))
    turn = (theta - np.radians(170) + np.pi) % (2 * np.pi) - np.pi
    where = (a + b) / 2 - (b - a) / 2 * (np.sin(np.clip(turn, -1.5, 1.5)) * -1 * -1)[:, None] * 0.97
    take(where, (1 - hand) * smooth(1.35, 1.0, np.abs(turn)) * smooth(0.25, 0.22, L), fine_a, hue_a, in_a, 0, RIDGES['dessous'])

    # Ailleurs : le grain du dos de la main, semé selon la carte.
    patch = fine_h[12:118, 138:205]
    patch = (patch - gaussian_filter(patch, 9)) * 1.05
    grain = quilt(patch, (900, 900), 24)
    lay = np.where((part == 4)[:, None], np.stack([theta * 0.036, L], 1), p[:, 1:] + p[:, :1] * [0.6, 0.25]) * 3400
    seeds = map_coordinates(grain, [lay[:, 1] % 880, lay[:, 0] % 880], order=1, mode='wrap')
    w = np.clip(much, 0, 1)
    got /= np.maximum(much, 1e-6)[:, None]
    high /= np.maximum(much, 1e-6)
    fine = got[:, 0] * w + seeds * (1 - w) * (1 - 0.5 * info['inside'])
    hue = got[:, 1:] * w[:, None]
    # La teinte calculée ne garde que ses grandes masses là où l'image parle.
    base = TAN + (PALE - TAN) * info['inside'][:, None]
    c = c * (1 - w[:, None]) + base * w[:, None]
    c = np.clip(c * np.exp(hue * 0.55 + fine[:, None] * [0.75, 0.95, 1.0]), 0.012, 0.85)
    h = h * (1 - w) + (high * 0.42 + fine * 0.00042) * w + seeds * (1 - w) * 0.0004
    return h, c, w


def freckles(color, cover, bare):
    """Taches de soleil, semées sur l'image."""
    ys, xs = np.where(cover & (bare > 0.6))
    out = np.zeros(cover.shape)
    yy, xx = np.mgrid[-5:6, -5:6]
    for i in RAND.choice(len(ys), 420):
        y, x, r, k = ys[i], xs[i], RAND.uniform(1.2, 3.2), RAND.uniform(0.1, 0.4)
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
        size = (RAND.uniform(15, 34) if on_arm else RAND.uniform(8, 17)) * BIG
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
    v = sculpt(v, n, s, Digits(s, v, n))
    n = P.normals(v, P.triangles(q))
    ids, uv, quads, where, digits, frame = charts(v, q, n, w, names, s)
    tris = P.triangles(quads)
    cover, (pos, nor) = spread(uv, tris, v[ids], n[ids])
    part = np.zeros((SIZE, SIZE), int)
    seen, (mark,) = spread(uv[tris.ravel()], np.arange(len(tris) * 3).reshape(-1, 3), np.repeat(tri_kind(quads, where, tris), 3)[:, None].astype(float))
    part[seen] = np.round(mark[seen][:, 0]).astype(int)
    height, color, info = paint(pos[cover], unit(nor[cover]), part[cover], s, digits, frame)
    part_, nn = part[cover], unit(nor[cover])
    height, color, seen_ = photograph(pos[cover], nn, part_, s, digits, info, height, color)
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
    step = np.maximum(np.linalg.norm(pitch, axis=-1), 5e-5)
    gy, gx = np.gradient(H)
    slope = np.stack([gx / np.clip(step[1], 1e-4, 1e-3), gy / np.clip(step[0], 1e-4, 1e-3)], -1)
    N = np.concatenate([-slope, np.ones((SIZE, SIZE, 1))], -1)
    N /= np.linalg.norm(N, axis=-1, keepdims=True)
    N[~cover & (distance_transform_edt(~cover) > 3)] = [0, 0, 1]
    # Le bleu porte le creux : ce que la crasse et l'ombre remplissent.
    deep = np.clip(0.5 + (H - gaussian_filter(H, 5 * BIG)) * 1400, 0, 1)
    srgb = np.where(C < 0.0031308, C * 12.92, 1.055 * np.clip(C, 0, 1) ** (1 / 2.4) - 0.055)
    for size in (2048, 1024):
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
