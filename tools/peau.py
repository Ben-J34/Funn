#!/usr/bin/env python3
"""Peint la peau des habitants d'après une planche de référence, dans src/assets/gens/.

Usage : MAKEHUMAN=/chemin/vers/makehuman PLANCHE=/chemin/vers/image.png python3 tools/peau.py [homme|femme]

La planche montre un homme et une femme de face, de profil et de dos. Chaque membre de l'image est calé sur le même
membre du corps modelé, son éclairage est retiré, puis les trois vues sont réunies dans les coordonnées du corps.
Deux images par sexe : `.c`, nuances de la peau (moyenne neutre : la teinte de chacun vient du jeu), et `.d`,
normale (RV) et creux (B). Plus `grain.d`, le grain de près, raccordable. Demande numpy, scipy, pillow.
"""
import os, sys
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates, median_filter
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(__file__))
import personnage as P
from reperes import EYES, FACES, MEMBERS, head_points

SIDE = 2048


def raster(xy, z, tris, W, H):
    """Pour chaque pixel : triangle visible et place dedans. Points semés dans chaque triangle, le plus proche gagne."""
    near, tri, bary = np.full(W * H, -1e9), np.full(W * H, -1), np.zeros((W * H, 3))
    c = xy[tris]
    n = np.ceil(np.maximum(np.linalg.norm(c[:, 1] - c[:, 0], axis=1), np.linalg.norm(c[:, 2] - c[:, 0], axis=1)) * 1.5).astype(int).clip(1, 90)
    for s in np.unique(n):
        f = np.where(n == s)[0]
        for i in range(s + 1):
            for j in range(s + 1 - i):
                w = np.array([1 - (i + j) / s, i / s, j / s])
                p = np.round(np.tensordot(c[f], w, (1, 0))).astype(int)
                ok = (p[:, 0] >= 0) & (p[:, 0] < W) & (p[:, 1] >= 0) & (p[:, 1] < H)
                k, d, g = p[ok, 1] * W + p[ok, 0], (z[tris[f]] @ w)[ok], f[ok]
                o = np.argsort(d)
                k, d, g = k[o], d[o], g[o]
                m = d > near[k]
                near[k[m]], tri[k[m]], bary[k[m]] = d[m], g[m], w
    return near.reshape(H, W), tri.reshape(H, W), bary.reshape(H, W, 3)


VIEWS = {'face': (0, 2, 1), 'profil': (2, 0, 1), 'dos': (0, 2, -1)}


def flat(v, view):
    """Le corps vu de face, de profil (tourné vers la droite) ou de dos : place à l'image (en mètres), et profondeur."""
    if view == 'profil': return np.stack([v[:, 2], -v[:, 1]], 1), -v[:, 0]
    s = 1 if view == 'face' else -1
    return np.stack([v[:, 0] * s, -v[:, 1]], 1), v[:, 2] * s


def member(xy, on, path, skin, joints, reach):
    """Paires (corps, image) le long d'un membre : ses deux bords et son milieu, à des parts égales du chemin."""
    pairs = []
    a, b = np.asarray(joints, float), np.asarray(path, float)
    for i in range(len(a) - 1):
        u, w = P.unit(a[i + 1] - a[i]), P.unit(b[i + 1] - b[i])
        su, sw = np.array([-u[1], u[0]]), np.array([-w[1], w[0]])
        d = xy[on] - a[i]
        t, s, long = d @ u, d @ su, np.linalg.norm(a[i + 1] - a[i])
        for k in np.linspace(0.04, 0.96, 9):
            m = np.abs(t - k * long) < long * 0.05
            if m.sum() < 4: continue
            lo, hi = s[m].min(), s[m].max()
            here = b[i] + (b[i + 1] - b[i]) * k
            for edge, way in ((lo, -1), (hi, 1)):
                q = here + sw * way * np.arange(0, reach, 0.25)[:, None]
                x, y = np.round(q).astype(int).T
                out = np.where(~skin[y.clip(0, skin.shape[0] - 1), x.clip(0, skin.shape[1] - 1)])[0]
                if len(out) and out[0] > 8: pairs.append((a[i] + u * k * long + su * edge, q[out[0]]))
    return pairs


def light(n):
    x, y, z = n.T
    return np.stack([np.ones(len(n)), x, y, z, x * y, y * z, x * z, x * x - y * y, 3 * z * z - 1], 1)


def fill(img, w, rounds=10):
    """Bouche les trous de proche en proche, du plus fin au plus large."""
    levels = [(img * w[..., None], w)]
    for _ in range(rounds):
        c, k = levels[-1]
        if min(k.shape) < 2: break
        half = lambda q: (q[::2, ::2] + q[1::2, ::2] + q[::2, 1::2] + q[1::2, 1::2]) / 4
        levels.append((half(c), half(k)))
    c, k = levels[-1]
    out = c / np.maximum(k, 1e-6)[..., None]
    for c, k in levels[-2::-1]:
        up = np.repeat(np.repeat(out, 2, 0), 2, 1)
        up = gaussian_filter(up, (1, 1, 0), mode='nearest')
        a = np.clip(k, 0, 1)[..., None]
        out = c / np.maximum(k, 1e-6)[..., None] * a + up * (1 - a)
    return out


def relief(h, strong):
    """Normale (deux composantes, neutre à 0,5) d'un relief."""
    gy, gx = np.gradient(h)
    n = np.stack([-gx * strong, gy * strong, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n[..., :2] * 0.5 + 0.5


def paint(sex, picture, base, uvs, groups, rig, out):
    name = 'pecheur' if sex == 'homme' else 'vanniere'
    v, heads = P.person(name, base, rig)
    v, at = v[:P.BODY], {b: i for i, b in enumerate(P.KEPT)}
    quads = groups['body']
    tris, tuv = P.triangles(quads[:, :, 0]), P.triangles(quads[:, :, 1])
    n = P.normals(v, tris)
    full = np.zeros((P.BODY, len(P.KEPT)))
    np.put_along_axis(full, rig.index[:P.BODY], rig.weight[:P.BODY], 1)
    H, W, _ = picture.shape
    r, g, b = picture.transpose(2, 0, 1)
    dry = (r - b) / np.maximum(r, 1)
    body_ = dry > 0.14                                                      # tout ce qui n'est pas le fond gris
    # La peau seule : ni toile, ni lien, ni cheveux, ni bord flou.
    lum = picture @ [0.3, 0.6, 0.1]
    clear = lambda m, wide: np.clip((distance_transform_edt(m) - 1.5) / wide, 0, 1)
    # Un lien ou une mèche sur la peau : un trait bien plus sombre que son voisinage.
    thread = gaussian_filter((lum < median_filter(lum, 17) * (0.74 if sex == 'homme' else 0.84)).astype(float), 0.8) > 0.25
    throat = np.mgrid[:H, :W][0] < (258 if sex == 'homme' else 330)
    flesh = clear((gaussian_filter(np.where((dry > 0.4) & (r > 70), 1.0, 0.0), 1.0) > 0.72) & ~(thread & throat), 4)
    # Le visage garde sa barbe, ses sourcils et ses lèvres, mais pas ses yeux : le jeu a les siens.
    looks = gaussian_filter(np.where((dry > 0.2) & (lum > 24), 1.0, 0.0), 0.7) > 0.5
    yy, xx = np.mgrid[:H, :W]
    for x, y in EYES[sex]: looks &= ((xx - x) / 8.5) ** 2 + ((yy - y) / 3.4) ** 2 > 1
    # Mèches tombées sur le front et la joue : l'autre côté du visage, ou la peau voisine, les remplace.
    if sex == 'homme': looks &= ~(thread & (yy < 124) & (yy > 98) & (xx > 138) & (xx < 194))
    else: looks &= ~((xx > 803) & (xx < 850) & (yy < 222)) & ~((xx > 700) & (xx < 762.5) & (yy < 184)) & ~(thread & (yy < 160) & (xx < 850))
    looks = clear(looks, 3)
    # --- Texels : place, normale et triangle de chacun.
    _, tri, bary = raster(np.stack([uvs[:, 0], 1 - uvs[:, 1]], 1) * SIDE - 0.5, np.zeros(len(uvs)), tuv, SIDE, SIDE)
    on = tri >= 0
    t, w = tris[tri[on]], bary[on][..., None]
    pos, nor = (v[t] * w).sum(1), P.unit((n[t] * w).sum(1))
    total, much = np.zeros((len(pos), 3)), np.zeros(len(pos))
    for view in VIEWS:
        xy, z = flat(v, view)
        jx, _ = flat(heads, view)
        spots, parts = np.zeros((P.BODY, 2)), np.zeros(P.BODY)
        for part, (bones, paths) in MEMBERS[sex][view].items():
            if part == 'tete':
                body_i, there = head_points(sex, view)
                pairs = list(zip(xy[body_i], there))
                own = full[:, [at['head'], at['jaw'], at['orbicularis03.L'], at['orbicularis03.R'], at['eye.L'], at['eye.R'], at['neck03']]].sum(1)
            else:
                own = full[:, [at[k] for k in bones['os']]].sum(1)
                pairs = member(xy, own > 0.45, paths, body_, [jx[at[k]] if isinstance(k, str) else k for k in bones['joints']], bones['reach'])
            src, dst = np.array([p[0] for p in pairs]), np.array([p[1] for p in pairs])
            m = own > 0.01
            spots[m] += RBFInterpolator(src * 100, dst, smoothing=0.5 if part != 'tete' else 0.05, degree=1)(xy[m] * 100) * own[m, None]
            parts += own
        spots /= np.maximum(parts, 1e-6)[:, None]
        # --- Ce que la vue montre vraiment : ni caché par un bras, ni trop de biais.
        scale = 700
        low = xy.min(0) - 0.02
        size = np.ceil((xy.max(0) - low) * scale).astype(int) + 8
        near, _, _ = raster((xy - low) * scale, z, tris, size[0], size[1])
        pxy, pz = flat(pos, view)
        k = np.round((pxy - low) * scale).astype(int)
        seen = near[k[:, 1], k[:, 0]] < pz + 0.006
        face = {'face': nor[:, 2], 'dos': -nor[:, 2], 'profil': np.abs(nor[:, 0])}[view]
        if view == 'profil':
            # Le profil sert aux deux côtés : le corps est symétrique.
            mx, mz = flat(pos * [-1, 1, 1], view)
            km = np.round((mx - low) * scale).astype(int)
            seen = np.where(pos[:, 0] > 0, near[km[:, 1].clip(0, size[1] - 1), km[:, 0].clip(0, size[0] - 1)] < mz + 0.006, seen)
        spot = (spots[t] * w).sum(1)
        sure = (parts[t] * w[..., 0]).sum(1) > 0.6
        c = np.stack([map_coordinates(picture[..., i], [spot[:, 1], spot[:, 0]], order=3, mode='nearest') for i in range(3)], 1).clip(2, 255)
        head = (full[t][:, :, [at[k] for k in ('head', 'jaw', 'orbicularis03.L', 'orbicularis03.R')]].sum(2) * w[..., 0]).sum(1)
        hand = (full[t][:, :, [i for k, i in at.items() if k.startswith(('finger', 'toes'))]].sum(2) * w[..., 0]).sum(1)
        there = [spot[:, 1], spot[:, 0]]
        good = seen * sure * np.where(head > 0.5, map_coordinates(looks, there, order=1), map_coordinates(flesh, there, order=1)) * np.clip(1 - hand * 2.5, 0, 1)
        keep = np.clip((face - 0.12) / 0.6, 0, 1) ** 1.6 * good
        # Ce que les vêtements du jeu couvrent n'est pas repris de la planche.
        trunk = (full[t][:, :, [at[k] for k in ('root', 'spine04', 'spine02', 'spine01', 'upperleg01.L', 'upperleg01.R')]].sum(2) * w[..., 0]).sum(1) > 0.5
        y, waist, chest, crotch = pos[:, 1], heads[at['spine04'], 1], heads[at['spine01'], 1], heads[at['upperleg01.L'], 1]
        worn = trunk & (y < waist - 0.01) & (y > crotch - 0.12)
        if sex == 'femme': worn |= trunk & (y > waist + (chest - waist) * 0.42) & (y < chest + 0.02)
        keep = keep * ~worn
        # Le visage vient de la face ; le profil n'y donne que l'oreille et la joue.
        if view == 'profil': keep = keep * np.where(head > 0.5, np.clip((face - 0.5) / 0.35, 0, 1) * (1 if sex == 'homme' else np.linalg.norm(pos[:, 1:] - v[FACES[sex]['oreille']].mean(0)[1:], axis=1) < 0.036), 0.7)
        # --- Retire l'éclairage : ce qui, dans la vue, ne dépend que de l'orientation.
        lin = np.log((c / 255) ** 2.2)
        q = keep > 0.05
        pick = np.random.default_rng(1).choice(np.where(q)[0], min(60000, q.sum()), replace=False)
        L = light(nor[pick])
        fit = np.linalg.lstsq(L.T @ (L * keep[pick, None]) + np.eye(9) * 40 * np.arange(9).clip(0, 1)[:, None], L.T @ (lin[pick] * keep[pick, None]), rcond=None)[0]
        shade = light(nor) @ fit
        lin = lin - (shade - (shade * keep[:, None]).sum(0) / keep.sum()) * 0.8
        print(sex, view, 'peau vue', round(q.mean(), 3), 'teinte', np.exp((lin * keep[:, None]).sum(0) / keep.sum()).round(3))
        if view == 'face': tone = (lin * keep[:, None]).sum(0) / keep.sum()
        lin += tone - (lin * keep[:, None]).sum(0) / keep.sum()
        total += lin * keep[:, None]
        much += keep
    # Un côté manque : l'autre le donne.
    have = much > 0.15
    got = total / np.maximum(much, 1e-6)[:, None]
    d, near = cKDTree(pos[have] * [-1, 1, 1]).query(pos[~have], distance_upper_bound=0.004, workers=2)
    ok = np.isfinite(d)
    lack = np.where(~have)[0][ok]
    got[lack], much[lack] = got[have][near[ok]], 0.5
    img, weight, calm = np.zeros((SIDE, SIDE, 3)), np.zeros((SIDE, SIDE)), np.zeros((SIDE, SIDE))
    img[on], weight[on] = got, np.clip(much * 3, 0, 1)
    # Le cou est plein d'ombres portées et de mèches : son relief ne se lit pas dans l'image.
    calm[on] = 1 - 0.8 * (full[t][:, :, [at['neck01'], at['neck03']]].sum(2) * w[..., 0]).sum(1)
    tone = got[have].mean(0)
    # Les grandes nuances gardent un reste d'éclairage : on ne leur laisse que ce qu'une peau montre vraiment.
    img, sure = (img - tone) * on[..., None], weight * on
    bare = sure * (img[..., 0] > -0.45)
    wide = gaussian_filter(img * bare[..., None], (45, 45, 0)) / np.maximum(gaussian_filter(bare, 45), 1e-4)[..., None]
    log = fill((img - wide * [0.75, 0.6, 0.6]).clip(-1.9, 0.68), sure)
    return log, tone, gaussian_filter(np.clip(distance_transform_edt(sure > 0.8) / 12, 0, 1), 2) * gaussian_filter(calm, 6)


def save(sex, log, trust, out):
    """Couleur, puis normale et creux, en deux tailles. Le relief se lit dans les ombres fines : un creux est sombre."""
    lum = log @ [0.35, 0.5, 0.15]
    fine, mid = lum - gaussian_filter(lum, 5), gaussian_filter(lum, 2) - gaussian_filter(lum, 26)
    n = relief((np.tanh(fine * 2.2) * 0.45 + np.tanh(mid * 1.6) * 2.3) * trust, 1.0)
    hollow = np.clip(0.75 + (gaussian_filter(lum, 1.5) - gaussian_filter(lum, 30)) * 0.9 * trust, 0, 1)
    color = (np.exp(log) * 0.5).clip(0, 1)
    for size, tag in ((1024, '1024'), (512, '512')):
        small = lambda a: np.stack([np.asarray(Image.fromarray(a[..., i].astype('f4')).resize((size, size), Image.BOX)) for i in range(3)], -1)
        for key, a, q in (('c', color, 84), ('d', np.dstack([n, hollow]), 80)):
            Image.fromarray((small(a) * 255).round().clip(0, 255).astype('u1')).save(f'{out}/{sex}.{key}.{tag}.webp', quality=q, method=6)


def grain(out, size=512, seed=4):
    """Le grain de la peau vue de près, raccordable : de petites plaques polygonales séparées par des sillons, et des pores."""
    rand = np.random.default_rng(seed)
    yy, xx = np.mgrid[:size, :size]
    spot = np.stack([xx.ravel(), yy.ravel()], 1)

    def cells(many, stretch):
        p = rand.random((many, 2)) * size
        tiled = np.concatenate([p + [i * size, j * size] for i in (-1, 0, 1) for j in (-1, 0, 1)])
        d, _ = cKDTree(tiled * stretch).query(spot * stretch, k=2)
        return (d[:, 1] - d[:, 0]).reshape(size, size), d[:, 0].reshape(size, size)
    a, _ = cells(1500, [1, 1.25])
    b, _ = cells(420, [1, 1.5])
    _, pore = cells(520, [1, 1])
    h = np.minimum(a / 4, 1) ** 0.6 * 0.7 + np.minimum(b / 3.5, 1) ** 0.6 * 0.6 - np.exp(-(pore / 1.7) ** 2) * 1.3
    h = gaussian_filter(h, 0.7, mode='wrap')
    g = np.pad(h, 1, mode='wrap')
    n = relief(g, 0.9)[1:-1, 1:-1]
    Image.fromarray((np.dstack([n, (h - h.min()) / np.ptp(h)]) * 255).round().astype('u1')).save(f'{out}/grain.d.512.webp', quality=82, method=6)


if __name__ == '__main__':
    out = os.environ.get('SORTIE', P.OUT)
    base, uvs, groups = P.load_base()
    rig = P.Rig()
    picture = np.asarray(Image.open(os.environ['PLANCHE']).convert('RGB'), float)
    grain(out)
    for sex in sys.argv[1:] or ('homme', 'femme'):
        log, tone, trust = paint(sex, picture, base, uvs, groups, rig, out)
        save(sex, log, trust, out)
        if 'SORTIE' in os.environ: Image.fromarray(((np.exp(log + tone).clip(0, 1) ** (1 / 2.2)) * 255).astype('u1')).resize((1024, 1024), 1).save(f'{out}/{sex}.voir.png')
