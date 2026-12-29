#!/usr/bin/env python3
"""Façonne les habitants à partir du corps de MakeHuman (CC0), dans src/assets/.

Usage : MAKEHUMAN=/chemin/vers/makehuman python3 tools/personnage.py     (demande numpy, scipy et npx)

Le dépôt github.com/makehumancommunity/makehuman ne sert que pour ses données (corps, variantes, squelette),
toutes en CC0 : aucun de ses programmes n'est repris. Trois adultes partagent le même corps de départ ;
chacun est façonné, mis debout bras le long du corps, puis habillé : le tissu tombe vraiment, par simulation.
"""
import json, os, struct, subprocess, sys, tempfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter
from scipy.spatial import ConvexHull, cKDTree

HOME = os.path.join(os.environ.get('MAKEHUMAN', 'makehuman'), 'makehuman', 'data')
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'gens')
BODY = 13380          # les points suivants du modèle servent de gabarits : yeux, cils, articulations

# Os gardés (les autres se fondent dans le plus proche parent gardé).
SIDED = ['clavicle', 'upperarm01', 'lowerarm01', 'lowerarm02', 'wrist', *(f'finger{f}-{j}' for f in range(1, 6) for j in (1, 2)),
         'upperleg01', 'lowerleg01', 'foot', 'toes', 'eye', 'orbicularis03']
KEPT = ['root', 'spine04', 'spine02', 'spine01', 'neck01', 'neck03', 'head', 'jaw'] + [f'{b}.{s}' for s in 'LR' for b in SIDED]

# Origines mêlées : des gens d'une île inventée, qui ne copient aucun peuple.
FACE = {'expression/units/caucasian/mouth-corner-puller': 0.12}
PEOPLE = {
    'ancienne': dict(sex='female', alike=0.35, old=0.7, muscle=-0.2, weight=-0.15, height=-0.3, race={'african': 0.2, 'asian': 0.28, 'caucasian': 0.52}, more={
        **FACE, 'nose/nose-hump-incr': 0.35, 'cheek/l-cheek-bones-incr': 0.5, 'cheek/r-cheek-bones-incr': 0.5, 'head/head-oval': 0.4}),
    'pecheur': dict(sex='male', alike=1, carve=0.55, old=0.14, muscle=0.6, weight=-0.5, height=0.12, race={'african': 0.16, 'asian': 0.16, 'caucasian': 0.68}, more={
        'head/head-rectangular': 0.35, 'head/head-fat-decr': 0.35, 'chin/chin-bones-incr': 0.35, 'chin/chin-width-incr': 0.2, 'nose/nose-greek-incr': 0.25, 'nose/nose-width2-decr': 0.2,
        'eyebrows/eyebrows-trans-forward': 0.45, 'eyebrows/eyebrows-trans-down': 0.25, 'measure/measure-shoulder-dist-decr': 0.75, 'armslegs/l-upperarm-shoulder-muscle-decr': 0.35, 'armslegs/r-upperarm-shoulder-muscle-decr': 0.35, 'stomach/stomach-tone-incr': 1.0, 'torso/torso-muscle-pectoral-incr': 0.5, 'pelvis/bulge-decr': 1.0, 'neck/neck-scale-horiz-incr': 0.2}),
    'vanniere': dict(sex='female', alike=1, old=0.16, muscle=0.12, weight=-0.35, height=0.1, race={'african': 0.2, 'asian': 0.24, 'caucasian': 0.56}, more={
        'head/head-oval': 0.6, 'head/head-fat-decr': 0.5, 'head/head-age-incr': 0.25, 'expression/units/caucasian/mouth-corner-puller': 0.22, 'cheek/l-cheek-bones-incr': 0.3, 'cheek/r-cheek-bones-incr': 0.3, 'chin/chin-width-decr': 0.5, 'chin/chin-bones-decr': 0.35, 'neck/neck-scale-horiz-decr': 0.3, 'nose/nose-width2-decr': 0.25, 'nose/nose-point-up': 0.15,
        'mouth/mouth-upperlip-volume-incr': 0.35, 'mouth/mouth-lowerlip-volume-incr': 0.35, 'eyebrows/eyebrows-trans-down': 0.12, 'stomach/stomach-tone-incr': 0.4}),
    'passeur': dict(sex='male', alike=0.6, old=0.2, muscle=0.5, weight=-0.5, height=-0.05, race={'african': 0.3, 'asian': 0.3, 'caucasian': 0.4}, more={
        **FACE, 'head/head-oval': 0.5, 'nose/nose-width2-decr': 0.1, 'stomach/stomach-tone-incr': 0.8, 'torso/torso-vshape-incr': 0.2, 'mouth/mouth-lowerlip-volume-incr': 0.3}),
    'semeuse': dict(sex='female', alike=0.45, old=0.4, muscle=0.3, weight=0.2, height=-0.12, race={'african': 0.34, 'asian': 0.2, 'caucasian': 0.46}, more={
        **FACE, 'head/head-round': 0.4, 'cheek/l-cheek-bones-incr': 0.25, 'cheek/r-cheek-bones-incr': 0.25, 'mouth/mouth-lowerlip-volume-incr': 0.25}),
    'charpentier': dict(sex='male', alike=0.4, old=0.5, muscle=0.6, weight=0.25, height=0.0, race={'african': 0.02, 'asian': 0.02, 'caucasian': 0.96}, more={
        'head/head-square': 0.4, 'nose/nose-hump-incr': 0.3, 'nose/nose-width2-incr': 0.2, 'chin/chin-width-incr': 0.3, 'eyebrows/eyebrows-trans-down': 0.3, 'torso/torso-vshape-incr': 0.1}),
    'potiere': dict(sex='female', alike=0.3, old=0.5, muscle=0.25, weight=0.42, height=0.0, race={'african': 0.2, 'asian': 0.42, 'caucasian': 0.38}, more={
        **FACE, 'head/head-round': 0.55, 'nose/nose-width2-incr': 0.25, 'cheek/l-cheek-bones-incr': 0.2, 'cheek/r-cheek-bones-incr': 0.2, 'chin/chin-width-incr': 0.2, 'mouth/mouth-lowerlip-volume-incr': 0.2}),
    'pisteur': dict(sex='male', alike=0.5, old=0.36, muscle=0.35, weight=-0.7, height=0.02, race={'african': 0.5, 'asian': 0.14, 'caucasian': 0.36}, more={
        'head/head-oval': 0.45, 'head/head-fat-decr': 0.5, 'cheek/l-cheek-bones-incr': 0.4, 'cheek/r-cheek-bones-incr': 0.4, 'nose/nose-hump-incr': 0.2, 'stomach/stomach-tone-incr': 0.8, 'neck/neck-scale-horiz-decr': 0.15}),
    'tisseuse': dict(sex='female', alike=0.75, old=0.3, muscle=0.05, weight=-0.15, height=0.05, race={'african': 0.12, 'asian': 0.5, 'caucasian': 0.38}, more={
        'head/head-oval': 0.5, 'head/head-fat-decr': 0.3, 'head/head-age-incr': 0.3, 'nose/nose-width2-decr': 0.15, 'chin/chin-width-decr': 0.25, 'cheek/l-cheek-bones-incr': 0.35, 'cheek/r-cheek-bones-incr': 0.35, 'mouth/mouth-upperlip-volume-incr': 0.2}),
}


# Coiffure (et longueur des boucles), barbe (et longueur des poils), châle sur les épaules, pagne long.
STYLE = {
    'ancienne': dict(hair='chignon', shawl=True, long=True), 'pecheur': dict(hair='boucles', curls=1, beard=1), 'vanniere': dict(hair='longs'),
    'passeur': dict(hair='boucles', curls=0.72, beard=0.7), 'semeuse': dict(hair='chignon', long=True), 'charpentier': dict(hair='boucles', curls=0.5, beard=2.1, shawl=True, long=True),
    'potiere': dict(hair='chignon', long=True), 'pisteur': dict(hair='boucles', curls=0.42, beard=0.5), 'tisseuse': dict(hair='longs', shawl=True, long=True),
}


def target(name):
    """Écarts d'une variante : numéro de point, déplacement."""
    d = np.zeros((19158, 3))
    with open(os.path.join(HOME, 'targets', name + '.target')) as f:
        for line in f:
            if line[0] not in '#\n':
                i, x, y, z = line.split()
                d[int(i)] = float(x), float(y), float(z)
    return d


def load_base():
    verts, uvs, groups, g = [], [], {}, None
    with open(os.path.join(HOME, '3dobjs/base.obj')) as f:
        for line in f:
            k = line[:2]
            if k == 'v ': verts.append([float(x) for x in line.split()[1:4]])
            elif k == 'vt': uvs.append([float(x) for x in line.split()[1:3]])
            elif k == 'g ': g = line[2:].strip()
            elif k == 'f ': groups.setdefault(g, []).append([[int(x) - 1 for x in c.split('/')[:2]] for c in line.split()[1:]])
    return np.array(verts), np.array(uvs), {k: np.array(v) for k, v in groups.items()}


def shaped(base, who):
    """Le corps d'une personne : origines, âge, carrure, taille, puis traits du visage."""
    v, sex, ages = base.copy(), who['sex'], {'young': 1 - who['old'], 'old': who['old']}
    split = lambda x, up, mid, low: {k: w for k, w in ((up, max(x, 0)), (low, max(-x, 0)), (mid, 1 - abs(x))) if w > 0}
    muscles, weights = split(who['muscle'], 'maxmuscle', 'averagemuscle', 'minmuscle'), split(who['weight'], 'maxweight', 'averageweight', 'minweight')
    for age, a in ages.items():
        for race, r in who['race'].items():
            v += target(f'macrodetails/{race}-{sex}-{age}') * a * r
        for m, mw in muscles.items():
            for w, ww in weights.items():
                k = a * mw * ww
                v += target(f'macrodetails/universal-{sex}-{age}-{m}-{w}') * k
                v += target(f'macrodetails/proportions/{sex}-{age}-{m}-{w}-idealproportions') * k * 0.35
                if who['height']:
                    v += target(f"macrodetails/height/{sex}-{age}-{m}-{w}-{'max' if who['height'] > 0 else 'min'}height") * k * abs(who['height'])
    for name, k in who['more'].items():
        v += target(name) * k
    return alike(v, 'homme' if sex == 'male' else 'femme', who.get('alike', 0.5))


def alike(v, sex, much):
    """Rapproche la forme de la tête de celle de la planche (voir `reperes.py`) : la face donne largeur et hauteur, le profil la profondeur."""
    from reperes import FACES
    if not much: return v
    move = {}
    for view, axes in (('face', (0, 1)), ('profil', (2, 1))):
        p = [q for q in FACES[sex][view] if q[0] not in FACES[sex]['oreille']]
        i, there = np.array([q[0] for q in p]), np.array([[q[1], -q[2]] for q in p], float)
        here = v[i][:, axes]
        a, b = here - here.mean(0), there - there.mean(0)
        k = (a * b).sum() / (b * b).sum()
        gap = b * k - a
        if view == 'face':
            # Un visage est presque symétrique : la moyenne des deux côtés.
            other = cKDTree(v[i]).query(v[i] * [-1, 1, 1])[1]
            gap = (gap + gap[other] * [-1, 1]) / 2
        move[view] = i, gap
    from scipy.interpolate import RBFInterpolator
    spread = lambda at, d: RBFInterpolator(at, d, kernel='gaussian', epsilon=1 / 0.34, smoothing=0.25, degree=-1)
    i, d = move['face']
    out, near = v.copy(), (v[:, 1] > 5.6) & (np.abs(v[:, 0]) < 1.4)
    fade = np.clip((v[near, 1] - v[i, 1].min() + 0.5) / 0.5, 0, 1)[:, None]
    q = v[near]
    side = np.concatenate([spread(v[i], d)(q), 0 * q[:, :1]], 1)
    j, e = move['profil']
    both, twice = np.concatenate([v[j], v[j] * [-1, 1, 1]]), np.concatenate([e, e])
    deep = spread(both, twice)(q)
    side[:, 2] = deep[:, 0]
    out[near] += side * fade * much
    # Un œil ne se déforme pas : il suit son centre.
    base, _, groups = load_base()
    for s in 'lr':
        ball = np.unique(groups[f'helper-{s}-eye'][:, :, 0])
        shift, c = (out[ball] - v[ball]).mean(0), v[ball].mean(0)
        # Ses paupières l'accompagnent, et la forme change peu à peu autour.
        r = np.linalg.norm(v[ball] - c, axis=1).max()
        hold = np.clip((np.linalg.norm(v - c, axis=1) / r - 1.5) / 1.3, 0, 1)[:, None]
        hold[ball] = 0
        out = np.where(near[:, None], v + shift * (1 - hold) + (out - v) * hold, out)
    return out


class Rig:
    """Squelette réduit : parent, racine de chaque os, et quatre poids par point."""

    def __init__(self):
        spec = json.load(open(os.path.join(HOME, 'rigs/default.mhskel')))
        self.joints, bones = spec['joints'], spec['bones']
        whole = json.load(open(os.path.join(HOME, 'rigs/default_weights.mhw')))['weights']

        def keep(b):
            side = b[-2:]
            if b.startswith('toe'): return 'toes' + side
            while b not in KEPT:
                if b.startswith('shoulder01'): return 'upperarm01' + side
                b = bones[b]['parent']
            return b
        self.names = KEPT
        self.first = {b: 'toe2-1' + b[-2:] if b.startswith('toes') else b for b in KEPT}
        at = {b: i for i, b in enumerate(KEPT)}
        self.parent = []
        for b in KEPT:
            p = bones[self.first[b]]['parent']
            # Deux os fondus en un : le parent est celui du premier.
            while p is not None and keep(p) == b: p = bones[p]['parent']
            self.parent.append(-1 if p is None else at[keep(p)])
        w = np.zeros((19158, len(KEPT)))
        for b, rows in whole.items():
            for i, k in rows: w[i, at[keep(b)]] += k
        order = np.argsort(-w, 1)[:, :4]
        top = np.take_along_axis(w, order, 1)
        self.index, self.weight = order, top / top.sum(1, keepdims=True)
        self.tails = {b: bones[self.first[b]]['tail'] for b in KEPT}

    def heads(self, v):
        return np.array([v[self.joints[f'{self.first[b]}____head']].mean(0) for b in KEPT])

    def tail(self, v, b):
        return v[self.joints[self.tails[b]]].mean(0)

    def pose(self, v, heads, turns):
        """Tourne des os autour de leur racine (rotations en repère du monde, cumulées de parent en enfant)."""
        spin, move = [None] * len(KEPT), [None] * len(KEPT)
        for i in sorted(range(len(KEPT)), key=self.depth):
            p = self.parent[i]
            R0, t0 = (np.eye(3), np.zeros(3)) if p < 0 else (spin[p], move[p])
            R = turns.get(KEPT[i], np.eye(3))
            at = R0 @ heads[i] + t0
            spin[i] = R @ R0
            move[i] = at - spin[i] @ heads[i]
        S, M = np.array(spin), np.array(move)
        out = np.zeros_like(v)
        for k in range(4):
            j = self.index[:, k]
            out += self.weight[:, k:k + 1] * (np.einsum('nij,nj->ni', S[j], v) + M[j])
        return out, np.einsum('nij,nj->ni', S, heads) + M

    def depth(self, i):
        n = 0
        while self.parent[i] >= 0: i, n = self.parent[i], n + 1
        return n


def rot(axis, angle):
    a = np.asarray(axis, float) / np.linalg.norm(axis)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(angle) * K + (1 - np.cos(angle)) * K @ K


def toward(a, b):
    """Plus courte rotation qui mène la direction `a` sur `b`."""
    a, b = a / np.linalg.norm(a), np.asarray(b, float) / np.linalg.norm(b)
    c = np.cross(a, b)
    n = np.linalg.norm(c)
    return np.eye(3) if n < 1e-9 else rot(c, np.arctan2(n, a @ b))


def standing(rig, v):
    """De la pose de travail, bras écartés, à une personne debout, bras relâchés."""
    h, at = rig.heads(v), {b: i for i, b in enumerate(KEPT)}
    turns = {}
    for s, x in (('.L', 1), ('.R', -1)):
        arm, fore, hand = h[at['lowerarm01' + s]] - h[at['upperarm01' + s]], h[at['wrist' + s]] - h[at['lowerarm01' + s]], h[at['finger3-1' + s]] - h[at['wrist' + s]]
        A = toward(arm, (0.235 * x, -1, -0.04))
        B = toward(A @ fore, (0.115 * x, -1, 0.2))
        C = toward(B @ A @ hand, (0, -1, 0.16))
        turns['clavicle' + s] = rot((0, 0, 1), -0.05 * x)
        turns['upperarm01' + s], turns['lowerarm01' + s], turns['wrist' + s] = A, B, C
        leg = h[at['foot' + s]] - h[at['upperleg01' + s]]
        turns['upperleg01' + s] = toward(leg, (0.055 * x, -1, -0.01))
        turns['foot' + s] = turns['upperleg01' + s].T
    v, h = rig.pose(v, h, turns)
    # Doigts à demi pliés : autour de l'axe qui croise la main.
    turns = {}
    for s, x in (('.L', 1), ('.R', -1)):
        across = h[at['finger5-1' + s]] - h[at['finger2-1' + s]]
        for f in range(2, 6):
            for j, a in ((1, 0.14), (2, 0.34)): turns[f'finger{f}-{j}{s}'] = rot(across * x, a + 0.05 * f)
        turns['finger1-2' + s] = rot(across * x, 0.12)
    return rig.pose(v, h, turns)


def carved(rig, v, much):
    """Accuse les muscles : chaque point s'éloigne un peu plus de la forme moyenne autour de lui. Ni tête, ni mains, ni pieds."""
    _, _, groups = load_base()
    t = triangles(groups['body'][:, :, 0])
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    many, q = np.maximum(np.bincount(e.ravel(), minlength=len(v)), 1)[:, None], v.copy()
    for _ in range(14):
        s = np.zeros_like(q)
        np.add.at(s, e[:, 0], q[e[:, 1]])
        np.add.at(s, e[:, 1], q[e[:, 0]])
        q = q * 0.4 + s / many * 0.6
    n = normals(v, t)
    bumps = ((v - q) * n).sum(1)
    limb = sum((rig.index == KEPT.index(b)) * rig.weight for b in KEPT if b.startswith(('head', 'jaw', 'eye', 'orbi', 'finger', 'wrist', 'foot', 'toes', 'neck03'))).sum(1)
    # Un membre est rond : la part moyenne de sa courbure n'est pas du muscle.
    mean = bumps.copy()
    for _ in range(40):
        s = np.zeros(len(v))
        np.add.at(s, e[:, 0], mean[e[:, 1]])
        np.add.at(s, e[:, 1], mean[e[:, 0]])
        mean = mean * 0.4 + s / many[:, 0] * 0.6
    on = np.zeros(len(v))
    on[np.unique(t)] = 1
    return v + n * ((bumps - mean).clip(-0.006, 0.006) * much * on * np.clip(1 - limb * 2, 0, 1))[:, None]


def person(name, base, rig):
    v = shaped(base, PEOPLE[name]) * 0.1
    v, heads = standing(rig, v)
    v = carved(rig, v, PEOPLE[name].get('carve', 0.5))
    low = v[:BODY, 1].min()
    v[:, 1] -= low
    heads[:, 1] -= low
    return v, heads


def normals(v, tris):
    n = np.zeros_like(v)
    f = np.cross(v[tris[:, 1]] - v[tris[:, 0]], v[tris[:, 2]] - v[tris[:, 0]])
    for k in range(3): np.add.at(n, tris[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def triangles(quads):
    return np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])


def grid(rows, cols):
    """Mailles d'un pan de tissu : `rows` de haut en bas, `cols` autour."""
    i = (np.arange(rows - 1)[:, None] * cols + np.arange(cols - 1)[None]).ravel()
    return np.stack([i, i + cols, i + cols + 1, i + 1], 1)


class Cloth:
    """Un pan de tissu rectangulaire, enroulé autour du corps, qui tombe jusqu'au repos."""

    def __init__(self, start, rest_u, rest_v, solid, solid_n, gap, held, thick=0.005):
        self.p, self.start, self.held = start.copy(), start.copy(), held
        self.rows, self.cols = start.shape[:2]
        self.rest_u, self.rest_v = rest_u, rest_v
        self.tree, self.n, self.q = cKDTree(solid), solid_n, solid
        # Aucun fil ne s'éloigne du bord tenu de plus que sa longueur : sinon le tissu s'étire sous son poids.
        self.reach = np.concatenate([np.zeros((1, self.cols)), np.cumsum(rest_v, 0)])[..., None]
        self.gap = np.broadcast_to(gap, start.shape[:2]).ravel() + thick

    def fall(self, steps, dt=1 / 60, rounds=14, drag=0.985):
        p, old = self.p, self.p.copy()
        free = (~self.held)[..., None].astype(float)
        diag = np.sqrt(self.rest_u[:-1] ** 2 + self.rest_v[:, :-1] ** 2)
        links = [((slice(None), slice(k, None)), 1, self.rest_u, 1.0) for k in (0, 1)]

        def pull(a, b, wa, wb, rest, stiff, only_long=False):
            d = b - a
            l = np.maximum(np.linalg.norm(d, axis=-1, keepdims=True), 1e-9)
            c = (l - rest[..., None]) / l
            if only_long: c = np.minimum(c, 0)
            c = c * stiff / np.maximum(wa + wb, 1e-9)
            a += d * c * wa
            b -= d * c * wb

        for step in range(steps):
            speed = (p - old) * drag
            old = p.copy()
            p = p + (speed + np.array([0, -9.8 * dt * dt, 0])) * free
            flat = p.reshape(-1, 3)
            dist, near = self.tree.query(flat, k=3)
            w = 1 / np.maximum(dist, 1e-4) ** 2
            w /= w.sum(1, keepdims=True)
            q, n = (self.q[near] * w[..., None]).sum(1), (self.n[near] * w[..., None]).sum(1)
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
            close = dist[:, 0] < 0.07
            for r in range(rounds):
                for k in (0, 1):
                    m = (self.cols - k) // 2
                    pull(p[:, k:k + 2 * m:2], p[:, k + 1:k + 1 + 2 * m:2], free[:, k:k + 2 * m:2], free[:, k + 1:k + 1 + 2 * m:2], self.rest_u[:, k:k + 2 * m:2], 1)
                    m = (self.rows - k) // 2
                    pull(p[k:k + 2 * m:2], p[k + 1:k + 1 + 2 * m:2], free[k:k + 2 * m:2], free[k + 1:k + 1 + 2 * m:2], self.rest_v[k:k + 2 * m:2], 1)
                    # Cisaillement, puis raideur au pli : le lin casse, il ne coule pas comme de la soie.
                    m = (self.rows - k) // 2
                    pull(p[k:k + 2 * m:2, :-1], p[k + 1:k + 1 + 2 * m:2, 1:], free[k:k + 2 * m:2, :-1], free[k + 1:k + 1 + 2 * m:2, 1:], diag[k:k + 2 * m:2], 0.25)
                    pull(p[k:k + 2 * m:2, 1:], p[k + 1:k + 1 + 2 * m:2, :-1], free[k:k + 2 * m:2, 1:], free[k + 1:k + 1 + 2 * m:2, :-1], diag[k:k + 2 * m:2], 0.25)
                for k in range(4):
                    c = np.arange(k, self.cols - 2, 4)
                    a, b = p[:, c], p[:, c + 2]
                    pull(a, b, free[:, c], free[:, c + 2], self.rest_u[:, c] * 2, 0.12, True)
                    p[:, c], p[:, c + 2] = a, b
                    c = np.arange(k, self.rows - 2, 4)
                    a, b = p[c], p[c + 2]
                    pull(a, b, free[c], free[c + 2], self.rest_v[c] * 2, 0.2, True)
                    p[c], p[c + 2] = a, b
                away = p - p[:1]
                far = np.linalg.norm(away, axis=-1, keepdims=True)
                p = np.where((far > self.reach) & (free > 0), p[:1] + away * self.reach / np.maximum(far, 1e-9), p)
                flat = p.reshape(-1, 3)
                deep = np.where(close, self.gap - ((flat - q) * n).sum(1), 0)
                touch = deep > 0
                flat += n * np.maximum(deep, 0)[:, None] * free.reshape(-1, 1)
                p = flat.reshape(p.shape)
            # Le tissu accroche à la peau.
            grip = (touch & close).reshape(p.shape[:2])[..., None]
            old = np.where(grip, old + (p - old) * 0.7, old)
        self.p = p
        return p


def outline(points, y, band, many, turn):
    """Tour du corps à la hauteur `y` : son enveloppe, rééchantillonnée par angle."""
    s = points[np.abs(points[:, 1] - y) < band][:, [0, 2]]
    h = s[ConvexHull(s).vertices]
    c = (h.max(0) + h.min(0)) / 2
    d = np.stack([np.sin(turn), np.cos(turn)], 1)
    # Fonction d'appui lissée : un tour bien rond, un peu au large du corps.
    r = np.zeros(many)
    for i, u in enumerate(d):
        e = np.roll(h, -1, 0) - h
        det = u[0] * -e[:, 1] + u[1] * e[:, 0]
        w = h - c
        with np.errstate(divide='ignore', invalid='ignore'):
            t = (w[:, 0] * -e[:, 1] + w[:, 1] * e[:, 0]) / det
            k = (u[0] * w[:, 1] - u[1] * w[:, 0]) / det
        ok = (t > 0) & (k >= -1e-6) & (k <= 1 + 1e-6)
        r[i] = t[ok].max() if ok.any() else np.linalg.norm(h - c, axis=1).mean()
    return c, d, r


def wrap(v, tris, solid, top, hem, flare=0.05, full=1.1, seed=1, cols=132, rows=64, span=2 * np.pi + 0.75, start=0.35, long=None, gap=0.0, steps=240, tucked=False, over_points=None):
    """Une bande de tissu enroulée, dont le bout revient par-dessus. `flare` : ampleur du bas ; `full` : fronces ; `long` : longueur du pan."""
    n = normals(v, tris)
    trunk = v[solid], n[solid]
    # `long` : une longueur, ou une fonction de l'angle (0 devant, positif vers la gauche du corps).
    hard = trunk if over_points is None else tuple(np.concatenate(x) for x in zip(trunk, over_points))
    turn = np.linspace(start, start + span, cols)
    over = np.clip((turn - turn[0] - 2 * np.pi) / 0.08, 0, 1)
    rand = np.random.default_rng(seed)
    waves = sum(np.sin(turn * f + rand.uniform(0, 7)) * a for f, a in ((9, 1), (14, 0.8), (23, 0.6), (31, 0.35)))
    many = 60
    p, floor = np.zeros((many, cols, 3)), None
    for j, y in enumerate(np.linspace(top, hem, many)):
        c, d, r = outline(trunk[0], y, 0.02, cols, turn)
        if span > 6.2: r = np.convolve(np.concatenate([r[-9:], r, r[:9]]), np.ones(7) / 7, 'same')[9:-9]
        k = j / (many - 1)
        # Sous les hanches, le tissu pend du plus large : il ne rentre pas entre les jambes.
        if floor is not None: r = np.maximum(r, floor * 0.985)
        floor = r
        rr = r + 0.008 + gap + over * 0.008 + flare * k ** 1.4 + waves * 0.006 * min(1, k * 3)
        p[j] = np.stack([c[0] + d[:, 0] * rr, np.full(cols, y), c[1] + d[:, 1] * rr], 1)
    # Rangs espacés régulièrement le long du tissu, pas en hauteur : sur l'épaule, il court presque à plat.
    run = np.concatenate([np.zeros((1, cols)), np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=-1), 0)])
    at = np.linspace(0, 1, rows)
    q = np.zeros((rows, cols, 3))
    for i in range(cols):
        for k in range(3): q[:, i, k] = np.interp(at * min(run[-1, i], long(turn[i]) if callable(long) else long or top - hem), run[:, i], p[:, i, k])
    ru, rv = np.linalg.norm(np.diff(q, axis=1), axis=-1), np.linalg.norm(np.diff(q, axis=0), axis=-1)
    ru = ru * (0.97 + (full - 0.97) * np.clip(at[:, None] * 5, 0, 1))
    held = np.zeros((rows, cols), bool)
    held[0] = True
    if tucked:
        held[-1] = True
        rv = rv * 1.05
    cloth = Cloth(q, ru, rv, *hard, over * 0.007 + gap, held)
    # Un bord noué ou rentré est serré sur le corps avant que le reste ne tombe.
    for j, y in ([] if long and not callable(long) else [(0, top)]) + ([(rows - 1, hem)] if tucked else []):
        c, d, r = outline(trunk[0], y, 0.012, cols, turn)
        r = np.convolve(np.concatenate([r[-13:], r, r[:13]]), np.ones(11) / 11, 'same')[13:-13] + (0.006 if j == 0 else 0.001) + gap + over * 0.006
        cloth.p[j] = np.stack([c[0] + d[:, 0] * r, np.full(cols, y), c[1] + d[:, 1] * r], 1)
    return cloth.fall(steps)


def points(c):
    """Un pan déjà tombé, comme obstacle pour celui qui passe dessus."""
    flat, tris = c.reshape(-1, 3), triangles(grid(*c.shape[:2]))
    n = normals(flat, tris)
    mid = flat.mean(0) * [1, 0, 1]
    out = ((flat - mid) * n * [1, 0, 1]).sum(1) < 0
    n[out] *= -1
    return flat, n


def cord(path, r=0.0032, closed=False, sides=8, ply=2, pitch=0.022, step=0.0055):
    """Une cordelette torsadée le long d'un chemin. Renvoie la maille (tour, longueur) et son âme."""
    path = np.asarray(path, float)
    if closed: path = np.concatenate([path, path[:1]])
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    many = max(6, int(run[-1] / step))
    t = np.linspace(0, run[-1], many)
    core = CubicSpline(run, path, bc_type='periodic' if closed else 'natural')(t)
    along = unit(np.gradient(core, axis=0))
    if closed: along[0] = along[-1] = unit(core[1] - core[-2])
    side = unit(np.cross(along, [0.13, 0.97, 0.21]))
    up = np.cross(side, along)
    f = np.linspace(0, 2 * np.pi, sides + 1)[:, None]
    turns = max(1, round(run[-1] / pitch)) * 2 * np.pi / run[-1]
    rr = r * (0.86 + 0.24 * np.cos(ply * (f - t[None] * turns / ply * 2)))
    if not closed: rr = rr * np.minimum(1, np.minimum(np.arange(many), np.arange(many)[::-1]) * 0.5 + 0.35)[None]
    return core[None] + (np.cos(f) * rr)[..., None] * side[None] + (np.sin(f) * rr)[..., None] * up[None], core


def bead(at, size, rows=9, cols=12):
    """Un galet percé, en goutte."""
    a, f = np.linspace(0, np.pi, rows)[:, None], np.linspace(0, 2 * np.pi, cols + 1)[None]
    drop = 1 - 0.35 * np.cos(a)
    ball = np.stack([np.sin(a) * np.sin(f) * drop, np.cos(a) + 0 * f, np.sin(a) * np.cos(f) * drop], -1) * size
    return at + ball, np.repeat(np.asarray(at, float)[None], cols + 1, 0)


def belt(ring, heights):
    """Tours de corde autour de la taille habillée."""
    c = (ring.max(0) + ring.min(0)) / 2
    turn = np.linspace(0, 2 * np.pi, 72, endpoint=False)
    ang, rad = np.arctan2(ring[:, 0] - c[0], ring[:, 2] - c[2]) % (2 * np.pi), np.hypot(ring[:, 0] - c[0], ring[:, 2] - c[2])
    r = np.array([rad[np.abs((ang - t + np.pi) % (2 * np.pi) - np.pi) < 0.14].max() for t in turn])
    r = np.convolve(np.concatenate([r[-4:], r, r[:4]]), np.ones(9) / 9, 'valid')
    return [np.stack([c[0] + np.sin(turn) * (r + 0.0035), c[1] + h + 0.003 * np.sin(turn * 2 + k * 2.4), c[2] + np.cos(turn) * (r + 0.0035)], 1) for k, h in enumerate(heights)]


class Skin:
    """Points de la peau tirés au hasard ou visés, décrits sur le corps neutre et retrouvés sur chaque personne."""

    def __init__(self, base, tris, v):
        self.base, self.tris, self.v, self.n = base, tris, v, normals(v, tris)
        self.mid = cKDTree(base[tris].mean(1))
        self.tree = cKDTree(v)

    def scatter(self, mask, many, rand):
        """`mask` : densité par point du corps."""
        t = self.tris
        area = np.linalg.norm(np.cross(self.v[t[:, 1]] - self.v[t[:, 0]], self.v[t[:, 2]] - self.v[t[:, 0]]), axis=1) * mask[t].mean(1)
        f = rand.choice(len(t), many, p=area / area.sum())
        a, b = np.sqrt(rand.random(many)), rand.random(many)
        return self.at(f, np.stack([1 - a, a * (1 - b), a * b], 1))

    def aim(self, points):
        """Le point de peau le plus proche d'un point donné sur le corps neutre."""
        _, near = self.mid.query(points, k=12)
        best, pick, bary = np.full(len(points), 1e9), np.zeros(len(points), int), np.zeros((len(points), 3))
        for k in range(12):
            a, b, c = (self.base[self.tris[near[:, k], j]] for j in range(3))
            u, w, q = b - a, c - a, points - a
            uu, uw, ww, qu, qw = (u * u).sum(1), (u * w).sum(1), (w * w).sum(1), (q * u).sum(1), (q * w).sum(1)
            den = np.maximum(uu * ww - uw ** 2, 1e-12)
            s, t = (ww * qu - uw * qw) / den, (uu * qw - uw * qu) / den
            co = np.clip(np.stack([1 - s - t, s, t], 1), 0, 1)
            co /= co.sum(1, keepdims=True)
            d = np.linalg.norm(a * co[:, :1] + b * co[:, 1:2] + c * co[:, 2:] - points, axis=1)
            m = d < best
            best[m], pick[m], bary[m] = d[m], near[m, k], co[m]
        return self.at(pick, bary)

    def at(self, f, bary):
        t = self.tris[f]
        n = (self.n[t] * bary[..., None]).sum(1)
        return (self.v[t] * bary[..., None]).sum(1), n / np.linalg.norm(n, axis=1, keepdims=True), (self.base[t] * bary[..., None]).sum(1)

    def push(self, p, lift):
        """Repousse des points hors du corps, à `lift` mètres au moins."""
        d, near = self.tree.query(p, k=4)
        w = 1 / np.maximum(d, 1e-4) ** 2
        w /= w.sum(1, keepdims=True)
        q, n = (self.v[near] * w[..., None]).sum(1), (self.n[near] * w[..., None]).sum(1)
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        deep = lift - ((p - q) * n).sum(1)
        return p + n * np.where(d[:, 0] < 0.08, np.maximum(deep, 0), 0)[:, None], n

    def lay(self, path, lift, closed=False, rounds=30, keep=0.5):
        """Pose un fil sur la peau : lissé, puis ramené à `lift` mètres d'elle. Les bouts d'un fil ouvert ne bougent pas."""
        goal = p = np.asarray(path, float)
        for _ in range(rounds):
            near = (np.roll(p, 1, 0) + np.roll(p, -1, 0)) / 2
            if not closed: near[[0, -1]] = p[[0, -1]]
            p = p * 0.5 + near * 0.5
            p[:, 1] += (goal[:, 1] - p[:, 1]) * keep
            d, k = self.tree.query(p, k=5)
            w = 1 / np.maximum(d, 1e-4) ** 2
            w /= w.sum(1, keepdims=True)
            q, n = (self.v[k] * w[..., None]).sum(1), unit((self.n[k] * w[..., None]).sum(1))
            p = p + n * (lift - ((p - q) * n).sum(1))[:, None]
            if not closed: p[[0, -1]] = goal[[0, -1]]
        return p

    def ring(self, a, b, share, lift):
        """Tour d'un membre, à la part `share` du chemin de `a` à `b`."""
        c, axis = a + (b - a) * share, unit(b - a)
        d = self.v - c
        far = d @ axis
        flat = d - far[:, None] * axis
        m = (np.abs(far) < 0.011) & (np.linalg.norm(flat, axis=1) < 0.075)
        u = unit(np.cross(axis, [0.1, 0.2, 1]))
        w = np.cross(axis, u)
        ang, rad = np.arctan2(flat[m] @ w, flat[m] @ u), np.linalg.norm(flat[m], axis=1)
        turn = np.linspace(-np.pi, np.pi, 28, endpoint=False)
        near = np.abs((turn[:, None] - ang[None] + np.pi) % (2 * np.pi) - np.pi)
        k = np.exp(-(near / 0.28) ** 2)
        r = (k * rad).sum(1) / k.sum(1) + lift
        return c + (np.cos(turn) * r)[:, None] * u + (np.sin(turn) * r)[:, None] * w


unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def ribbons(paths, ns, wide, rand, tip=0.35, kind=0):
    """Mèches plates : un ruban par chemin. Renvoie points, normales, uv, triangles, hasard de la mèche."""
    m, k = paths.shape[:2]
    along = unit(np.gradient(paths, axis=1))
    side = unit(np.cross(along, ns))
    tilt = rand.uniform(-0.5, 0.5, (m, 1, 1))
    side = unit(side + ns * tilt)
    t = np.linspace(0, 1, k)
    w = np.broadcast_to(np.asarray(wide).reshape(-1, 1), (m, 1)) * (1 - (1 - tip) * t[None] ** 2) / 2
    p = np.stack([paths - side * w[..., None], paths + side * w[..., None]], 2).reshape(-1, 3)
    # Normales bombées en travers : le ruban prend la lumière comme un petit rouleau.
    n = np.stack([unit(ns - side * 0.55), unit(ns + side * 0.55)], 2).reshape(-1, 3)
    uv = np.stack(np.broadcast_arrays(np.array([0.0, 1.0])[None, None], t[None, :, None]), -1)
    uv = np.broadcast_to(uv, (m, k, 2, 2)).reshape(-1, 2)
    q = (np.arange(m)[:, None] * k * 2 + np.arange(k - 1)[None] * 2).ravel()
    tris = np.concatenate([np.stack([q, q + 1, q + 3], 1), np.stack([q, q + 3, q + 2], 1)])
    return p, n, uv, tris, np.repeat(rand.random(m), k * 2), np.full(m * k * 2, float(kind))


def join(parts):
    """Réunit des rubans en un seul maillage."""
    base, tris = 0, []
    for q in parts:
        tris.append(q[3] + base)
        base += len(q[0])
    return tuple(np.concatenate([q[k] for q in parts]) if k != 3 else np.concatenate(tris) for k in range(6))


def scalp(base, low=0):
    """Densité des cheveux sur le corps neutre (en décimètres) : une ligne de naissance tracée selon l'angle autour de la tête."""
    x, y, z = base[:BODY].T
    turn = np.degrees(np.arctan2(np.abs(x), z - 0.4))
    line = np.interp(turn, [0, 28, 48, 62, 74, 84, 118, 132, 180], [8.1, 8.06, 7.84, 7.52, 7.3, 7.62, 7.62, 6.85, 6.5]) - low * np.interp(turn, [0, 60, 85], [1, 1, 0])
    ear = np.zeros(BODY)
    for s in 'lr': ear = np.maximum(ear, np.linalg.norm(target(f'ears/{s}-ear-scale-incr')[:BODY], axis=1))
    return np.clip((y - line) / 0.16, 0, 1) * (ear < ear.max() * 0.12) * (np.abs(x) < 1.1) * (y > 6.2), ear / ear.max()


# Front dégagé ou non : de combien la naissance des cheveux descend.
LOW = {'ancienne': 0.2, 'pecheur': 0.04, 'vanniere': 0.2, 'passeur': 0.06, 'semeuse': 0.22, 'charpentier': 0.0, 'potiere': 0.18, 'pisteur': 0.02, 'tisseuse': 0.2}


def beard(base):
    """Moustache, joues et menton."""
    x, y, z = base[:BODY].T
    a = np.abs(x)
    low = np.interp(a, [0, 0.35, 0.6, 0.8], [6.12, 6.2, 6.45, 6.7])
    high = np.interp(a, [0, 0.16, 0.24, 0.4, 0.62, 0.75, 0.82], [6.45, 6.45, 6.62, 6.72, 7.0, 7.3, 7.35])
    cheeks = np.clip((high - y) / 0.2, 0, 1) * np.clip((y - low) / 0.1, 0, 1) * (z > 0.62)
    lip = np.clip((0.3 - a) / 0.06, 0, 1) * np.clip((y - 6.705) / 0.03, 0, 1) * np.clip((6.84 - y) / 0.04, 0, 1) * (z > 1.35)
    return np.maximum(cheeks, lip * 0.9) * (z > np.interp(y, [6.4, 6.9], [0.8, 0.62]))


def hair(name, skin, base, heads, rand):
    """Des mèches plantées une à une : elles suivent le crâne, puis tombent."""
    at = lambda b: heads[KEPT.index(b)]
    roots = scalp(base, LOW[name])[0]
    crown, parts = at('head') + [0, 0.13, -0.03], []

    def grow(p, n, steps, length, way, lift, fall):
        path, ns, d = [p + n * 0.0005], [n], way(p, n, 0)
        step = np.asarray(length).reshape(-1, 1) / (steps - 1)
        for i in range(1, steps):
            want = way(path[-1], ns[-1], i / steps)
            d = unit(d * 0.45 + want + np.array([0, -1, 0]) * fall(i / steps))
            q, m = skin.push(path[-1] + d * step, lift * min(1, i / 2))
            path.append(q)
            ns.append(unit(m * 0.7 + ns[-1] * 0.3))
        return np.stack(path, 1), np.stack(ns, 1)

    def curl(path, ns, big, turns, lock, tight):
        """Fait onduler des mèches ; celles d'une même boucle (`lock` boucles) ondulent ensemble et se rejoignent en pointe."""
        m, k = path.shape[:2]
        t = np.linspace(0, 1, k)[None]
        heads_ = rand.choice(m, lock, replace=False)
        mine = heads_[cKDTree(path[heads_, 0]).query(path[:, 0])[1]]
        path = path + (path[mine] - path) * (tight * t ** 0.7)[..., None]
        along = unit(np.gradient(path, axis=1))
        side = unit(np.cross(along, ns))
        phase = rand.uniform(0, 2 * np.pi, m)[mine][:, None] + rand.normal(0, 0.25, (m, 1))
        spin = rand.choice([-1, 1], m)[mine][:, None]
        a = phase + spin * t * 2 * np.pi * (turns[mine] if np.ndim(turns) else turns)[:, None]
        grow_ = np.minimum(1, t * 3.5) * big
        off = (np.cos(a) - np.cos(phase)) * grow_
        out = path + off[..., None] * side + ((np.sin(a) * 0.5 + 0.5) * grow_)[..., None] * ns
        flat, n = skin.push(out.reshape(-1, 3), 0.0015)
        return flat.reshape(out.shape), unit(ns + side * (np.cos(a) * 0.5)[..., None])

    style = STYLE[name]
    if style['hair'] == 'boucles':
        # Des boucles souples, en bataille : elles partent de l'épi et retombent sur le front, les oreilles et la nuque.
        many = 900
        p, n, _ = skin.scatter(np.where(roots > 0, 0.25 + roots, 0), many, rand)
        whorl = at('head') + [0.012, 0.175, -0.045]
        stray = rand.normal(0, 0.3, p.shape)
        def way(q, m, t):
            d = q - whorl
            d = unit(d - m * (d * m).sum(1, keepdims=True))
            return d * 0.8 + m * (0.42 - 0.75 * t) + stray * 0.5
        front = np.clip((p[:, 2] - at('head')[2] - 0.05) / 0.05, 0, 1)
        long = style['curls'] * rand.uniform(0.058, 0.104, many) * (1 - 0.35 * front) * np.interp(p[:, 1] - at('head')[1], [-0.03, 0.05, 0.12], [0.55, 0.85, 1])
        path, ns = grow(p, n, 9, long, way, rand.uniform(0.004, 0.02, many) * np.interp(p[:, 1] - at('head')[1], [-0.02, 0.08], [0.45, 1]), lambda t: 0.1 + 0.5 * t)
        path, ns = curl(path, ns, 0.0095, rand.uniform(0.9, 1.7, many), 190, 0.5)
        parts.append(ribbons(path, ns, rand.uniform(0.011, 0.019, many), rand, 0.5))
        # Une couche courte dessous, pour que la peau ne se voie pas entre les boucles.
        p, n, _ = skin.scatter(np.where(roots > 0, 0.4 + roots, 0), 520, rand)
        path, ns = grow(p, n, 4, rand.uniform(0.018, 0.03, len(p)), lambda q, m, t: unit((q - whorl) - m * ((q - whorl) * m).sum(1, keepdims=True)) + m * 0.12, 0.003, lambda t: 0.4)
        parts.append(ribbons(path, ns, rand.uniform(0.016, 0.024, len(p)), rand, 0.7))
        # Une barbe courte est dans l'image de la peau ; une longue y ajoute ses mèches.
        if style.get('beard', 0) > 1:
            p, n, _ = skin.scatter(beard(base) ** 2, 700, rand)
            lean = rand.normal(0, 0.24, p.shape)
            path, ns = grow(p, n, 3, style['beard'] * rand.uniform(0.004, 0.0088, len(p)), lambda q, m, t: np.array([0, -1, 0.1]) + m * 0.3 + lean, 0.001, lambda t: 0.2)
            parts.append(ribbons(path, ns, rand.uniform(0.006, 0.01, len(p)), rand, 0.5, 1))
    elif style['hair'] == 'longs':
        LAY = 0.004
        # Longs, ondulés, à demi relevés : le dessus se noue derrière la tête, le reste tombe dans le dos et devant l'épaule.
        many = 900
        # Plus serrés à la naissance, sur le front et les tempes : c'est là que la peau se verrait.
        x, y, zz = base[:BODY].T
        rim = np.exp(-((roots - 0.4) / 0.35) ** 2) * (zz > 0.1) * (roots > 0)
        p, n, b = skin.scatter(np.where(roots > 0, 0.3 + roots * 0.7 + rim * 2.6, 0), many, rand)
        o = at('head')
        high = (p[:, 1] > o[1] + 0.075 - 0.25 * (p[:, 2] - o[2])) & (rand.random(many) < 0.9)
        knot, part = o + [0, 0.075, -0.112], np.where(p[:, 0:1] > 0.008, 1, -1)
        lift = rand.uniform(0.002, 0.009, many)
        q, m, u = p[high], n[high], part[high]
        far = np.linalg.norm(knot - q, axis=1)
        path, ns = grow(q, m, 9, np.clip(far * 1.16, 0.03, 0.3), lambda a, b_, t: unit(knot - a) + u * np.array([0.5, 0, 0]) * max(0, 0.55 - t * 2) + rand.normal(0, 0.03, a.shape), lift[high] + 0.003, lambda t: 0.06)
        up = ~((path[..., 2] > o[2] + 0.06) & (path[..., 1] < q[:, 1:2] - 0.014)).any(1)
        path, ns = path[up], ns[up]
        parts.append(ribbons(path, ns, rand.uniform(0.013, 0.021, len(path)), rand, 0.8))
        # Le nœud.
        k, t = 90, np.linspace(0, 1, 8)
        pole, spin, rad = rand.uniform(-0.9, 0.9, (k, 1)), rand.uniform(0, 6.3, (k, 1)), rand.uniform(0.013, 0.021, (k, 1))
        a = spin + t[None] * rand.uniform(2.2, 3.6, (k, 1))
        h = np.clip(pole + 0.3 * np.sin(a * 1.5 + spin), -1, 1)
        ball = np.stack([np.cos(a) * np.sqrt(1 - h ** 2), np.sin(a) * np.sqrt(1 - h ** 2), h * 0.8], -1)
        parts.append(ribbons(knot + [0, 0, -0.006] + ball * rad[..., None], unit(ball), rand.uniform(0.006, 0.011, k), rand, 0.8))
        # Ce qui pend : des tempes et de la nuque, plus la queue du nœud.
        low = ~high
        tail = 120
        a = rand.uniform(0, 2 * np.pi, tail)
        ring = knot + np.stack([np.cos(a) * 0.02, np.sin(a) * 0.012 - 0.006, -0.014 - 0 * a], 1)
        q, m = np.concatenate([p[low], ring]), np.concatenate([n[low], np.tile([0.0, 0.1, -1.0], (tail, 1))])
        k = len(q)
        turn = np.arctan2(q[:, 0], q[:, 2] - o[2] + 0.0)                           # 0 devant
        # Devant l'oreille, une partie passe devant l'épaule ; le reste va dans le dos.
        fore = (np.abs(turn) < 1.75) & (np.arange(k) < low.sum())
        side = np.sign(q[:, 0:1])
        stray = rand.normal(0, 0.1, q.shape)
        def fall(a, b_, t):
            goal = np.where(fore[:, None], side * np.array([0.5 if t < 0.3 else 0.12, 0, 0]) + np.array([0, 0, 0.3 if t > 0.25 else -0.3]), np.array([0, 0, 0.28 if t > 0.3 else -0.25]) + side * np.array([0.1 if t < 0.4 else -0.05, 0, 0]))
            # Le visage reste dégagé.
            face = ((a[:, 2] > o[2] + 0.015) & (a[:, 1] < o[1] + 0.12) & (np.abs(a[:, 0]) < 0.09))[:, None] * side * np.array([1.3, 0, 0]) * fore[:, None]
            return np.array([0, -1.0, 0]) + goal + stray + face - np.array([0, 0, 0.5]) * (a[:, 2:3] > o[2] + 0.05) * (a[:, 1:2] > o[1] - 0.05)
        long = np.where(fore, rand.uniform(0.34, 0.47, k), rand.uniform(0.42, 0.6, k)) * np.where(np.arange(k) < low.sum(), 1, 1.05)
        path, ns = grow(q, m, 22, long, fall, LAY + rand.uniform(0, 0.02, k), lambda t: 0.5)
        ok = ~((path[..., 2] > o[2] + 0.055) & (np.abs(path[..., 0]) < 0.07) & (path[..., 1] > o[1] - 0.07)).any(1) & ~((path[..., 2] > o[2] - 0.01) & (np.abs(path[..., 0]) < 0.066) & (path[..., 1] < o[1] - 0.03)).any(1)
        path, ns, long = path[ok], ns[ok], long[ok]
        path, ns = curl(path, ns, 0.0135, long / rand.uniform(0.1, 0.15, len(long)), 170, 0.22)
        parts.append(ribbons(path, ns, rand.uniform(0.022, 0.036, len(path)), rand, 0.45))
    else:
        many = 1000
        p, n, b = skin.scatter(np.where(roots > 0, 0.35 + roots, 0), many, rand)
        part = np.where(p[:, 0:1] > 0.012, 1, -1)                       # raie, un peu décalée
        lift = rand.uniform(0.002, 0.007, many)
        knot = at('head') + [0, 0.012, -0.108]
        def back(q, m, t):
            return unit(knot - q) + part * np.array([0.5, 0, 0]) * max(0, 0.6 - t * 2) + rand.normal(0, 0.03, q.shape)
        far = np.linalg.norm(knot - p, axis=1)
        path, ns = grow(p, n, 8, np.clip(far * 1.16, 0.03, 0.3), back, lift, lambda t: 0.1)
        parts.append(ribbons(path, ns, rand.uniform(0.013, 0.021, many), rand, 0.75))
        # Le chignon : des mèches enroulées autour d'une boule aplatie.
        m, t = 150, np.linspace(0, 1, 9)
        pole, spin, r = rand.uniform(-0.95, 0.95, (m, 1)), rand.uniform(0, 6.3, (m, 1)), rand.uniform(0.026, 0.036, (m, 1))
        a = spin + t[None] * rand.uniform(2.2, 3.8, (m, 1))
        h = np.clip(pole + 0.3 * np.sin(a * 1.5 + spin), -1, 1)
        ball = np.stack([np.cos(a) * np.sqrt(1 - h ** 2), np.sin(a) * np.sqrt(1 - h ** 2), h * 0.72], -1)
        parts.append(ribbons(knot + [0, 0, -0.006] + ball * r[..., None], unit(ball), rand.uniform(0.008, 0.014, m), rand, 0.8))
    return join(parts)


def sky_share(v, n, occluders, many=110, cell=0.004, slack=0.006):
    """Part de ciel que voit chaque point : des ombres portées depuis `many` directions, comptées."""
    i = np.arange(many) + 0.5
    phi, hgt = np.pi * (1 + 5 ** 0.5) * i, 1 - 1.55 * i / many
    dirs = np.stack([np.cos(phi) * np.sqrt(1 - hgt ** 2), hgt, np.sin(phi) * np.sqrt(1 - hgt ** 2)], 1)
    dots = []
    for p, t in occluders:
        a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
        size = np.ceil(np.maximum(np.linalg.norm(b - a, axis=1), np.linalg.norm(c - a, axis=1)) / (cell * 0.8)).astype(int).clip(1, 14)
        for s in np.unique(size):
            m = size == s
            for x in range(s + 1):
                for y in range(s + 1 - x):
                    dots.append(a[m] + (b[m] - a[m]) * (x / s) + (c[m] - a[m]) * (y / s))
    dots = np.concatenate(dots)
    seen, total = np.zeros(len(v)), np.zeros(len(v))
    for d in dirs:
        u = unit(np.cross(d, [0.3, 0.1, 1.0]))
        w = np.cross(d, u)
        gu, gw = np.floor(dots @ u / cell).astype(int), np.floor(dots @ w / cell).astype(int)
        lo, wide = (gu.min() - 2, gw.min() - 2), gw.max() - gw.min() + 6
        depth = np.full((gu.max() - lo[0] + 4) * wide, -1e9)
        np.maximum.at(depth, (gu - lo[0]) * wide + gw - lo[1], dots @ d)
        cos = np.maximum(n @ d, 0)
        q = v + n * 0.002
        key = np.clip((np.floor(q @ u / cell).astype(int) - lo[0]) * wide + np.floor(q @ w / cell).astype(int) - lo[1], 0, len(depth) - 1)
        seen += cos * (depth[key] < q @ d + slack)
        total += cos
    return seen / np.maximum(total, 1e-9)


def soft(mask, tris, rounds):
    """Étale un masque sur les points voisins."""
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    n = np.zeros(len(mask))
    for k in (0, 1): np.add.at(n, e[:, k], 1)
    for _ in range(rounds):
        s = np.zeros(len(mask))
        np.add.at(s, e[:, 0], mask[e[:, 1]])
        np.add.at(s, e[:, 1], mask[e[:, 0]])
        mask = mask * 0.4 + s / np.maximum(n, 1) * 0.6
    return mask


def used(tris, *arrays):
    keep = np.unique(tris)
    back = np.zeros(keep.max() + 1, int)
    back[keep] = np.arange(len(keep))
    return back[tris], *(a[keep] for a in arrays)


def save_glb(path, meshes, heads, parents, names):
    """glTF binaire : des maillages qui partagent un squelette. Les os sont droits : seule leur place compte."""
    blob, views, accs = bytearray(), [], []

    def acc(a, kind, target=None, share=False):
        a = np.ascontiguousarray(a)
        while len(blob) % 4: blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, **({'target': target} if target else {})})
        blob.extend(a.tobytes())
        code = {'f': 5126, 'B': 5121, 'I': 5125}[a.dtype.char if a.dtype.char != 'L' else 'I']
        accs.append({'bufferView': len(views) - 1, 'componentType': code, 'count': len(a), 'type': kind, **({'normalized': True} if share else {}),
                     **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if kind == 'VEC3' else {})})
        return len(accs) - 1
    nodes = [{'name': b, 'translation': (heads[i] - (heads[parents[i]] if parents[i] >= 0 else 0)).tolist(),
              'children': [j for j, p in enumerate(parents) if p == i]} for i, b in enumerate(names)]
    for n in nodes:
        if not n['children']: del n['children']
    inverse = np.tile(np.eye(4, dtype='f'), (len(names), 1, 1))
    inverse[:, 3, :3] = -heads
    skin = {'joints': list(range(len(names))), 'inverseBindMatrices': acc(inverse.reshape(-1, 16).astype('f'), 'MAT4'), 'skeleton': 0}
    out, roots = [], [0]
    for name, m in meshes.items():
        out.append({'name': name, 'primitives': [{'indices': acc(m['tris'].ravel().astype('I'), 'SCALAR', 34963), 'attributes': {
            'POSITION': acc(m['p'].astype('f'), 'VEC3', 34962), 'NORMAL': acc(unit(m['n']).astype('f'), 'VEC3', 34962), 'TEXCOORD_0': acc(m['uv'].astype('f'), 'VEC2', 34962),
            'JOINTS_0': acc(m['joints'].astype('B'), 'VEC4', 34962), 'WEIGHTS_0': acc(m['weights'].astype('f'), 'VEC4', 34962), **({'_MASK': acc((np.clip(m['mask'], 0, 1) * 255).round().astype('B'), 'VEC4', 34962, True)} if 'mask' in m else {})}}]})
        roots.append(len(nodes))
        nodes.append({'name': name, 'mesh': len(out) - 1, 'skin': 0})
    doc = {'asset': {'version': '2.0', 'generator': 'funn tools/personnage.py'}, 'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': nodes, 'meshes': out, 'skins': [skin],
           'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
    head = json.dumps(doc, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    blob += b'\0' * (-len(blob) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(head) + len(blob), len(head), 0x4E4F534A) + head + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))


def follow(rig, v, p, ban=(), only=None, k=6):
    """Poids d'un vêtement : ceux de la peau la plus proche, mêlés."""
    full = np.zeros((BODY, len(KEPT)))
    np.put_along_axis(full, rig.index[:BODY], rig.weight[:BODY], 1)
    ok = np.where(full[:, list(ban)].sum(1) < 0.1)[0] if len(ban) else np.arange(BODY)
    d, near = cKDTree(v[ok]).query(p, k=k)
    w = 1 / (d + 0.01) ** 2
    m = (full[ok][near] * (w / w.sum(1, keepdims=True))[..., None]).sum(1)
    if len(ban): m[:, list(ban)] = 0
    return m


def four(m):
    order = np.argsort(-m, 1)[:, :4]
    w = np.take_along_axis(m, order, 1)
    return order, w / w.sum(1, keepdims=True)


def pack(name, z, base, uvs, groups, rig, skin, body, out):
    v, heads = z['v'], z['heads']
    at = {b: i for i, b in enumerate(KEPT)}
    b, arms = v[:BODY], [i for i, k in enumerate(KEPT) if k[:-2] in ('clavicle', 'upperarm01', 'lowerarm01', 'lowerarm02', 'wrist') or k.startswith('finger')]
    full = np.zeros((BODY, len(KEPT)))
    np.put_along_axis(full, rig.index[:BODY], rig.weight[:BODY], 1)
    limb = full[:, [i for i in arms if not KEPT[i].startswith('clavicle')]].sum(1)
    files = lines(name, z, heads)
    names, parents, places = list(KEPT), list(rig.parent), [heads]
    for tag, up, pts, _ in files:
        for j in range(4):
            names.append(f'{tag}{j + 1}')
            parents.append(at[up] if j == 0 else len(names) - 2)
        places.append(pts)
    everything, wider = np.concatenate(places), lambda m: np.concatenate([m, np.zeros((len(m), len(names) - len(KEPT)))], 1)
    hung, haired = [f for f in files if f[0].startswith('pagne')], [f for f in files if f[0].startswith('meche')]

    # --- Vêtements : quatre sortes de tissu dans un seul maillage, et les cordes.
    cloths = []
    sleeves = [i for i in arms if not KEPT[i].startswith(('clavicle', 'upperarm01'))]
    mid = (z['cloth'][1].max(0) + z['cloth'][1].min(0)) / 2
    for kind, key in enumerate(('cloth', 'bandeau', 'shawl')):
        if key not in z: continue
        c = z[key]
        rows, cols = c.shape[:2]
        flat, tris = c.reshape(-1, 3), triangles(grid(rows, cols))
        n = normals(flat, tris)
        if (n * (flat - flat.mean(0)) * [1, 0, 1]).sum() < 0: n, tris = -n, tris[:, ::-1]
        run = lambda ax: np.concatenate([np.zeros_like(np.take(c[..., 0], [0], ax)), np.cumsum(np.linalg.norm(np.diff(c, axis=ax), axis=-1), ax)], ax)
        across, down = run(1).mean(0, keepdims=True).repeat(rows, 0), run(0)
        uv = np.stack([across, down], -1).reshape(-1, 2)
        i, j = np.meshgrid(np.arange(rows), np.arange(cols), indexing='ij')
        rim = np.minimum(np.minimum(i, rows - 1 - i) / (rows - 1), np.minimum(j, cols - 1 - j) / (cols - 1) * 2).ravel()
        w = wider(follow(rig, b, flat, arms if key != 'shawl' else sleeves, k=24 if key == 'cloth' else 8))
        fringe = np.ones(len(flat))
        if key == 'cloth':
            turn = np.arctan2(flat[:, 0] - mid[0], flat[:, 2] - mid[2])
            w = share(hung, len(KEPT), (down / down[-1:]).ravel(), turn, w)
            # Le bas et le bord libre s'effilochent.
            fringe = np.clip(np.minimum(down[-1:] - down, np.minimum(across, across[:, -1:] - across) + 0.004).ravel() / 0.05, 0, 1)
            keep_cloth = (flat, w)
        cloths.append(dict(p=flat, n=n, uv=uv, tris=tris, kind=np.full(len(flat), kind / 4 + 0.01), hem=np.clip(rim * 12, 0, 1), fringe=fringe, w=w))
    # Dessous de toile : jamais de corps nu sous un pan qui se soulève.
    middle = (np.abs(b[:, 0]) < 0.012) & (b[:, 1] > heads[at['lowerleg01.L'], 1] + 0.15)
    crotch = b[middle, 1].min()
    worn = (limb < 0.1) & (b[:, 1] < z['top'] + 0.012) & (b[:, 1] > crotch - 0.045)
    t = body[worn[body].all(1)]
    nb = normals(b, body)
    t, bp, bn, bi, bw = used(t, b, nb, rig.index[:BODY], rig.weight[:BODY])
    m = np.zeros((len(bp), len(names)))
    np.put_along_axis(m, bi, bw, 1)
    a = np.arctan2(bp[:, 0], bp[:, 2])
    cloths.append(dict(p=bp + bn * 0.0032, n=bn, uv=np.stack([a * 0.15, bp[:, 1]], 1), tris=t, kind=np.full(len(bp), 0.01), hem=np.ones(len(bp)), fringe=np.ones(len(bp)), w=m))
    for key, c, core in z['cords']:
        rows, cols = c.shape[:2]
        flat, tris = c.reshape(-1, 3), triangles(grid(rows, cols))
        n = normals(flat, tris)
        # La couture du tour : mêmes normales de part et d'autre.
        g = n.reshape(rows, cols, 3)
        if key == 'pearl': g[:, 0] = g[:, -1] = unit(g[:, 0] + g[:, -1])
        else: g[0] = g[-1] = unit(g[0] + g[-1])
        away = flat - (np.broadcast_to(core, c.shape) if key != 'pearl' else np.broadcast_to(core[0], c.shape)).reshape(-1, 3)
        if (n * away).sum() < 0: n, tris = -n, tris[:, ::-1]
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(core, axis=0), axis=1))])
        uv = np.stack(np.broadcast_arrays(run[None], np.linspace(0, 0.02, rows)[:, None]), -1).reshape(-1, 2)
        w = keep_cloth[1][cKDTree(keep_cloth[0]).query(flat)[1]] if key == 'hang' else wider(follow(rig, b, np.tile(core, (rows, 1)) if key != 'pearl' else flat * 0 + core[0], k=6))
        cloths.append(dict(p=flat, n=n, uv=uv, tris=tris, kind=np.full(len(flat), 0.76), hem=np.ones(len(flat)), fringe=np.full(len(flat), 0.0 if key != 'pearl' else 1.0), w=w))
    cp, ct, n0 = [], [], 0
    for c in cloths:
        cp.append(c['p'])
        ct.append(c['tris'] + n0)
        n0 += len(c['p'])
    cp, ct = np.concatenate(cp), np.concatenate(ct)
    join_ = lambda k: np.concatenate([c[k] for c in cloths])

    # --- Peau : ce que le tissu cache n'est pas livré.
    hidden = (limb < 0.1) & (b[:, 1] < z['top'] - 0.004) & (b[:, 1] > crotch - 0.03)
    if 'bandeau' in z: hidden |= (limb < 0.35) & (b[:, 1] < z['bandeau'][0, :, 1].min() - 0.012) & (b[:, 1] > z['bandeau'][-1, :, 1].max() + 0.012)
    quads = groups['body']
    # L'intérieur de la bouche et le fond des orbites non plus.
    n = normals(b, body)
    # Les bras bougent : leur ombre au repos ne doit pas rester imprimée sur le flanc, ni sur le pagne.
    swung = limb[body].max(1) > 0.5
    trunk, arm = (b, body[~swung]), (b, body[swung])
    sky = sky_share(b, n, [(b, body), (cp, ct), (z['hp'], z['ht'])])
    loose = np.where(limb > 0.5, sky_share(b, n, [arm]), sky_share(b, n, [trunk, (cp, ct), (z['hp'], z['ht'])]))
    deep = soft((sky < 0.012).astype(float), body, 0) * (base[:BODY, 1] > 6.3) * (np.abs(base[:BODY, 0]) < 0.6) * (base[:BODY, 2] > 0.3) > 0
    # L'intérieur des lèvres reste : sinon une bouche entrouverte laisse voir le jour.
    deep &= ~((base[:BODY, 1] < 7.15) & (np.abs(base[:BODY, 0]) < 0.42))
    gone = hidden | deep
    sky = np.maximum(sky, loose * 0.8)
    # Sous un pan qui se balance, la jambe reprend le jour à chaque pas.
    sky = np.maximum(sky, 0.4 * (b[:, 1] < z['top']))
    quads = quads[~gone[quads[:, :, 0]].all(1)]
    corners, back = np.unique(quads.reshape(-1, 2), axis=0, return_inverse=True)
    who = corners[:, 0]
    x, y, zz = base[:BODY].T
    lip = sum(np.linalg.norm(target(f'mouth/mouth-{k}-volume-incr')[:BODY], axis=1) / d for k, d in (('upperlip', 0.05), ('lowerlip', 0.05)))
    lip = np.clip(lip * 2.2 - 0.25, 0, 1)
    red = np.zeros(BODY)
    for k in ('cheek/l-cheek-volume-incr', 'cheek/r-cheek-volume-incr', 'nose/nose-volume-incr'):
        t = np.linalg.norm(target(k)[:BODY], axis=1)
        red = np.maximum(red, t / t.max() * (0.75 if 'cheek' in k else 0.9))
    roots, ear = scalp(base, LOW[name])
    red = np.maximum(red, ear * 0.7)
    for k in KEPT:
        if k.startswith('finger') or k[:-2] in ('lowerarm01', 'lowerleg01', 'toes'):
            r = 0.012 if k.startswith('finger') else 0.045
            red = np.maximum(red, np.exp(-(np.linalg.norm(b - heads[at[k]], axis=1) / r) ** 2 * 0.6) * 0.8)
    stubble = np.maximum(roots, beard(base) * 0.8 if STYLE[name].get('beard') else 0)
    tris = triangles(back.reshape(-1, 4))
    meshes = {'peau': dict(p=b[who], n=n[who], uv=uvs[corners[:, 1]], tris=tris, joints=rig.index[who], weights=rig.weight[who],
                           mask=np.stack([soft(lip, body, 1), soft(red, body, 3), soft(stubble, body, 1), soft(sky, body, 1)], 1)[who])}

    csky = soft(sky_share(cp, join_('n'), [trunk, (cp, ct)], slack=0.012), ct, 4)
    ji, wi = four(join_('w'))
    meshes['tissu'] = dict(p=cp, n=join_('n'), uv=join_('uv'), tris=ct, joints=ji, weights=wi, mask=np.stack([join_('kind'), join_('hem'), join_('fringe'), csky], 1))

    # --- Cheveux : la tête les porte, puis les épaules quand ils sont longs. Les cils suivent la paupière.
    hp, hn = z['hp'], z['hn']
    hsky = sky_share(hp, hn, [(b, body), (hp, z['ht'])], slack=0.009)
    m = np.zeros((len(hp), len(names)))
    m[:, at['head']] = 1
    if haired:
        tops, ends = haired[0][2][0, 1], min(f[2][-1, 1] for f in haired)
        turn = np.arctan2(hp[:, 0], hp[:, 2] - heads[at['head'], 2] + 0.02)
        m = share(haired, len(KEPT) + 4 * len(hung), (tops - hp[:, 1]) / (tops - ends), turn, m)
    ji, wi = four(m)
    # Du haut seulement : ceux du bas, à cette échelle, passent pour du maquillage.
    lash_q = np.concatenate([max((groups[f'helper-{s}-eyelashes-{i}'] for i in (1, 2)), key=lambda q: base[q[:, :, 0], 1].mean()) for s in 'lr'])
    lt, lp, lj, lw, lb = used(triangles(lash_q[:, :, 0]), v, rig.index, rig.weight, base)
    # Coordonnées : en travers de la paupière, et du bord vers la pointe.
    away = np.minimum(np.linalg.norm(lb - rig.heads(base)[at['eye.L']], axis=1), np.linalg.norm(lb - rig.heads(base)[at['eye.R']], axis=1))
    lash_uv = np.stack([np.abs(lb[:, 0]) * 2 % 1, np.clip((away - away.min()) / np.ptp(away), 0, 1)], 1)
    ln = normals(lp, lt)
    count = len(hp)
    meshes['cheveux'] = dict(p=np.concatenate([hp, lp]), n=np.concatenate([hn, ln]), uv=np.concatenate([z['huv'], lash_uv]), tris=np.concatenate([z['ht'], lt + count]),
                             joints=np.concatenate([ji, lj]), weights=np.concatenate([wi, lw]),
                             mask=np.concatenate([np.stack([z['hs'], (z['hk'] / 4), 0 * hsky, hsky], 1), np.tile([0.5, 0.75, 0, 0.6], (len(lp), 1))]))

    # --- Yeux : une calotte de sphère chacun ; l'iris se dessine d'après la direction.
    parts = []
    for s in 'LR':
        ball = v[np.unique(groups[f'helper-{s.lower()}-eye'][:, :, 0])]
        c = heads[at['eye.' + s]]
        r = np.linalg.norm(ball - c, axis=1).max()
        rings, cols = 11, 24
        a, f = np.linspace(0, 1.75, rings)[:, None], np.linspace(0, 2 * np.pi, cols)[None]
        d = np.stack([np.sin(a) * np.cos(f), np.sin(a) * np.sin(f), np.cos(a) + 0 * f], -1)
        flat = d.reshape(-1, 3)
        parts.append(dict(p=c + flat * r, n=flat, uv=np.stack([a / 1.75 + 0 * f, f / (2 * np.pi) + 0 * a], -1).reshape(-1, 2), tris=triangles(grid(rings, cols)), j=np.full((len(flat), 4), at['eye.' + s])))
    n0 = len(parts[0]['p'])
    count = sum(len(q['p']) for q in parts)
    meshes['oeil'] = dict(p=np.concatenate([q['p'] for q in parts]), n=np.concatenate([q['n'] for q in parts]), uv=np.concatenate([q['uv'] for q in parts]),
                          tris=np.concatenate([parts[0]['tris'], parts[1]['tris'] + n0]), joints=np.concatenate([q['j'] for q in parts]), weights=np.tile([1.0, 0, 0, 0], (count, 1)), mask=np.ones((count, 4)))
    print(name, {k: (len(m['p']), len(m['tris'])) for k, m in meshes.items()})
    save_glb(f'{out}/{name}.glb', meshes, everything, parents, names)


def hem(front, back, side, seed):
    """Longueur du pagne selon l'angle : une pointe devant, une autre derrière, courte sur les hanches ; le bord est irrégulier."""
    f = np.random.default_rng(seed).uniform(0, 7, 4)

    def at(turn):
        a = np.abs((turn + np.pi) % (2 * np.pi) - np.pi)
        point = lambda x, wide: np.clip(1 - x / wide, 0, 1) ** 0.75
        torn = 0.007 * np.sin(turn * 13 + f[0]) + 0.006 * np.sin(turn * 29 + f[1]) + 0.004 * np.sin(turn * 47 + f[2])
        return side + (front - side) * point(a, 0.95) + (back - side) * point(np.pi - a, 1.35) + torn
    return at


def dress(name, v, heads, rig, body, skin):
    """Ce que chacun porte, du dessous vers le dessus, puis les cordons et les bijoux."""
    at = {b: i for i, b in enumerate(KEPT)}
    arms = [i for i, b in enumerate(KEPT) if b[:-2] in ('upperarm01', 'lowerarm01', 'lowerarm02', 'wrist') or b.startswith('finger')]
    b, full = v[:BODY], np.zeros((BODY, len(KEPT)))
    np.put_along_axis(full, rig.index[:BODY], rig.weight[:BODY], 1)
    trunk = full[:, arms].sum(1) < 0.12
    waist, chest, knee = (heads[at[k], 1] for k in ('spine04', 'spine01', 'lowerleg01.L'))
    made, cords, old, man, shawl, long = {}, [], name == 'ancienne', PEOPLE[name]['sex'] == 'male', STYLE[name].get('shawl'), STYLE[name].get('long')
    top = waist + (-0.005 if man else -0.012)
    if not man:
        # Une bande de toile serrée sur la poitrine, retenue par un lien passé derrière la nuque.
        low = waist + (chest - waist) * (0.12 if old else 0.42)
        made['bandeau'] = wrap(b, body, trunk & (b[:, 1] < chest + 0.09), chest + 0.012, low, 0.0, 1.03, 7, rows=30, start=-2.4, tucked=True)
        # Une étoffe épaisse, tendue d'un relief à l'autre : elle n'épouse pas le corps.
        c = made['bandeau']
        mid = (c.max((0, 1)) + c.min((0, 1))) / 2 * [1, 0, 1]
        rad = np.hypot(*(c - mid)[..., [0, 2]].transpose(2, 0, 1))
        wide = rad
        for _ in range(3): wide = np.maximum(wide, gaussian_filter(wide, (5, 9), mode='nearest'))
        wide = np.maximum(gaussian_filter(wide, (4, 7), mode='nearest') + 0.003, rad - 0.006)
        row, col = np.linspace(0, 1, rad.shape[0])[:, None], np.linspace(0, 2 * np.pi, rad.shape[1])[None]
        pleat = sum(np.sin(col * f + g + row * 0.6) * a for f, g, a in ((9, 0.4, 1), (15, 2.1, 0.9), (23, 4.0, 0.7), (37, 1.0, 0.4))) * 0.0034 * np.interp(row, [0, 0.35, 0.9, 1], [0.1, 0.55, 1, 0.3])
        wide = gaussian_filter(wide, (1.5, 2), mode='nearest') + pleat
        # Reconstruit autour de l'axe : une étoffe simulée peut se replier sur elle-même et se trouer.
        ang = gaussian_filter(np.unwrap(np.arctan2(c[..., 0] - mid[0], c[..., 2] - mid[2]), axis=1), (3, 2), mode='nearest')
        ang = np.linspace(ang[:, :1], ang[:, -1:], rad.shape[1], axis=1)[..., 0] * 0.8 + ang * 0.2
        far = rad + (wide - rad) * np.interp(row, [0, 0.15, 0.6, 0.97, 1], [0.7, 1, 1, 0.35, 0.1])
        # Le dernier tour passe par-dessus le premier.
        far = gaussian_filter(far, (1, 1.5), mode='nearest') + 0.006 * np.clip((ang - ang[:, :1] - 2 * np.pi) / 0.1, 0, 1)
        fold = np.sin(ang * 7 + row * 1.7) + 0.8 * np.sin(ang * 13 - row * 2.3 + 1) + 0.5 * np.sin(ang * 21 + row * 3)
        far += 0.0026 * np.clip(fold, -0.4, 2) * np.interp(row, [0, 0.12, 0.5, 0.95, 1], [0.1, 0.5, 1, 0.9, 0.3])
        high = gaussian_filter(c[..., 1], (1.5, 3), mode='nearest')
        made['bandeau'] = np.stack([mid[0] + np.sin(ang) * far, high, mid[2] + np.cos(ang) * far], -1)
    if long: made['cloth'] = wrap(b, body, trunk, top, knee - 0.1, 0.06, 1.1, 5, start=0.9, long=hem(top - knee + 0.12, top - knee + 0.04, top - knee - 0.02, 4))
    elif man: made['cloth'] = wrap(b, body, trunk, top, knee, 0.035, 1.08, 3, rows=52, start=1.15, span=2 * np.pi + 0.5, long=hem(0.43, 0.37, 0.215, 3))
    else: made['cloth'] = wrap(b, body, trunk, top, knee, 0.035, 1.08, 6, rows=52, start=1.15, span=2 * np.pi + 0.5, long=hem(0.39, 0.35, 0.215, 6))
    waistline = made['cloth'][1]
    for path in belt(waistline, (0.004, -0.006) if man else (0.002,)): cords.append(('sash', *cord(path, 0.0052 if man else 0.0042, True)))
    # Le nœud, sur la hanche gauche, et ses deux bouts qui pendent sur l'étoffe.
    turn = np.linspace(1.15, 1.15 + 2 * np.pi + 0.5, made['cloth'].shape[1])
    col = int(np.argmin(np.abs(turn - 1.42)))
    spot = made['cloth'][1, col]
    out = unit((spot - (waistline.max(0) + waistline.min(0)) / 2) * [1, 0, 1])
    along = np.cross([0, 1, 0], out)
    f = np.linspace(0, 2 * np.pi, 16, endpoint=False)[:, None]
    for k, tilt in ((0, 0.5), (1, -0.6)):
        cords.append(('sash', *cord(spot + out * (0.009 + 0.004 * k) + (np.cos(f) * along + np.sin(f) * unit(np.array([0, 1, 0]) + out * tilt)) * 0.0085, 0.0042, True)))
    for k, (far_, way) in enumerate(((0.15, 0.022), (0.115, -0.014))):
        t = np.linspace(0, 1, 9)[:, None]
        far = np.array([made['cloth'][int(np.clip(1 + far_ * h / 0.2 * (len(made['cloth']) - 2) * 0.9, 1, len(made['cloth']) - 1)), col] for h in t[:, 0]])
        line = np.stack([far[:, 0], spot[1] - far_ * t[:, 0], far[:, 2]], 1) + out * (0.008 + 0.002 * k) + along * way * np.sqrt(t)
        cords.append(('hang', *cord(line, 0.0036)))
    if shawl:
        below = tuple(np.concatenate(x) for x in zip(*(points(c) for c in ([made['bandeau']] if 'bandeau' in made else []) + [made['cloth'][:30]])))
        made['shawl'] = wrap(b, body, b[:, 1] < heads[at['neck03'], 1] + 0.02, heads[at['neck01'], 1] + (0.028 if old else -0.012), waist, 0.02 if old else 0.07, 1.06, 9, cols=132, rows=44, span=2 * np.pi + 0.62, start=-0.2, long=0.4, gap=0.004, over_points=below)
    # --- Collier : un lien autour du cou, et sa goutte de pierre au creux de la gorge.
    neck = heads[at['neck01']]
    over = Skin(skin.base, skin.tris, b)
    flesh = full[:, [at['jaw'], at['head'], *arms]].sum(1) < 0.3
    over.v, over.n = b[flesh], over.n[flesh]
    over.tree = cKDTree(over.v)
    if not shawl:
        f = np.linspace(0, 2 * np.pi, 48, endpoint=False)
        dip = (0.5 + 0.5 * np.cos(f)) ** 1.6
        loop = np.stack([np.sin(f) * 0.085, neck[1] + 0.042 - dip * 0.115, neck[2] + 0.005 + np.cos(f) * 0.1], 1)
        loop = over.lay(loop, 0.0036, True, 40)
        cords.append(('sash', *cord(loop, 0.0022, True)))
        low = loop[np.argmin(np.where(loop[:, 2] > neck[2], loop[:, 1], 9))]
        for h, size in ((-0.02, [0.0085, 0.0145, 0.006]),):
            drop, _ = over.push((low + [0, h, 0])[None], 0.0075)
            cords.append(('pearl', *bead(drop[0], np.array(size))))
    if not man and not old:
        # Le lien du haut : deux brins, noués sur la nuque.
        c = made['bandeau']
        rim = np.linspace(-2.4, -2.4 + 2 * np.pi + 0.75, c.shape[1])
        for x in (1, -1):
            a = c[1, int(np.argmin(np.abs(rim - 0.52 * x)))] + [0, -0.004, 0.003]
            way = np.array([a, [0.075 * x, neck[1] - 0.045, neck[2] + 0.085], [0.074 * x, neck[1] + 0.012, neck[2] + 0.03], [0.055 * x, neck[1] + 0.035, neck[2] - 0.035], [0.004 * x, neck[1] + 0.036, neck[2] - 0.06]])
            line = CubicSpline(np.linspace(0, 1, 5), way)(np.linspace(0, 1, 30))
            line[1:] = over.lay(line[1:], 0.004, False, 30, 0.25)
            cords.append(('sash', *cord(line, 0.0026)))
            tail = over.lay(line[-1] + np.stack([np.linspace(0, 0.012, 9) * x, -np.linspace(0, 0.075 + 0.015 * x, 9), np.zeros(9)], 1), 0.004, False, 12, 0.6)
            cords.append(('sash', *cord(tail, 0.0022)))
    # --- Bracelets et chevillières : quelques tours de lien.
    limb = Skin(skin.base, skin.tris, b)
    rows = [('L', 'arm', 0.86, 0.0024), ('L', 'arm', 0.9, 0.002), ('R', 'arm', 0.88, 0.0024)]
    if not old: rows += [('L', 'leg', 0.86, 0.0026), ('L', 'leg', 0.885, 0.0022)] + ([('R', 'leg', 0.87, 0.0026)] if not man else [])
    for side, kind, share, thick in rows:
        a, z = ('lowerarm01', 'wrist') if kind == 'arm' else ('lowerleg01', 'foot')
        cords.append(('sash', *cord(limb.ring(heads[at[f'{a}.{side}']], heads[at[f'{z}.{side}']], share, thick * 0.8), thick, True)))
    made['cords'] = cords
    made['top'] = top
    return made


def lines(name, z, heads):
    """Os ajoutés : six files dans le pagne, trois dans les cheveux longs. Chacune : nom, parent, points d'attache."""
    at, out = {b: i for i, b in enumerate(KEPT)}, []
    c = z['cloth']
    rows = c.shape[0]
    mid = (c[1].max(0) + c[1].min(0)) / 2
    ang = np.arctan2(c[2, :, 0] - mid[0], c[2, :, 2] - mid[2])
    for tag, a in zip('ABCDEF', np.pi * np.array([1, 3, 5, -5, -3, -1]) / 6):
        col = np.abs((ang - a + np.pi) % (2 * np.pi) - np.pi).argmin()
        out.append(('pagne' + tag, 'root', c[[int(rows * k) for k in (0.1, 0.42, 0.72)] + [-1], col], a))
    if STYLE[name]['hair'] == 'longs':
        h, n = z['hp'], heads[at['head']]
        for tag, a in (('F', 0.95), ('G', -0.95), ('B', np.pi)):
            turn = np.arctan2(h[:, 0], h[:, 2] - n[2] + 0.02)
            near = np.abs((turn - a + np.pi) % (2 * np.pi) - np.pi) < 0.75
            pts, end = [], np.percentile(h[near, 1], 3)
            for y in np.linspace(n[1] - 0.05, end, 4):
                m = near & (np.abs(h[:, 1] - y) < 0.03)
                pts.append(np.append(np.median(h[m], 0)[[0, 2]], y)[[0, 2, 1]])
            out.append(('meche' + tag, 'head', np.array(pts), a))
    return out


def share(files, first, along, turn, base):
    """Poids sur ces os : de proche en proche le long de la file, et d'une file à l'autre selon l'angle. `along` : 0 à l'attache, 1 au bout."""
    near = np.stack([np.maximum(0, np.cos(np.clip((np.abs((turn - a + np.pi) % (2 * np.pi) - np.pi)) * (1.5 if len(files) == 6 else 0.8), 0, np.pi / 2))) ** 2 for *_, a in files], 1) + 1e-6
    near /= near.sum(1, keepdims=True)
    step = lambda a, b: np.clip((along - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((along - a) / (b - a), 0, 1))
    on = [step(-0.12, 0.2), step(0.22, 0.5), step(0.52, 0.82)]
    levels = [on[0] * (1 - on[1]), on[1] * (1 - on[2]), on[2]]
    m = base * (1 - on[0])[:, None]
    for k in range(len(files)):
        for j in range(3): m[:, first + k * 4 + j] += near[:, k] * levels[j]
    return m


def make(name):
    base, uvs, groups = load_base()
    rig, body = Rig(), triangles(groups['body'][:, :, 0])
    v, heads = person(name, base, rig)
    skin = Skin(base[:BODY], body, v[:BODY])
    made = dict(v=v, heads=heads, **dress(name, v, heads, rig, body, skin))
    made.update(zip(('hp', 'hn', 'huv', 'ht', 'hs', 'hk'), hair(name, skin, base, heads, np.random.default_rng(11 + max(0, list(PEOPLE).index(name) - 2)))))
    with tempfile.TemporaryDirectory() as tmp:
        pack(name, made, base, uvs, groups, rig, skin, body, tmp)
        run = lambda *a: subprocess.run(['npx', '-y', '@gltf-transform/cli@4.5.1', *a], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        run('simplify', f'{tmp}/{name}.glb', f'{tmp}/leger.glb', '--ratio', '0.45', '--error', '0.0008', '--lock-border', 'true')
        run('meshopt', f'{tmp}/leger.glb', f'{OUT}/{name}.glb')
    return f"{name:10} {v[:BODY, 1].max():.2f} m  {os.path.getsize(f'{OUT}/{name}.glb') // 1024} Ko"


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    with ProcessPoolExecutor(3) as pool:
        for line in pool.map(make, sys.argv[1:] or PEOPLE): print(line)
