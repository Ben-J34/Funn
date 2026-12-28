#!/usr/bin/env python3
"""Dessine une nappe de cheveux fins, raccordable en largeur, dans src/assets/gens/meches.512.webp.

Usage : python3 tools/meches.py     (demande numpy, scipy et pillow)
De haut en bas : de la racine à la pointe. R : nuance du brin, V : profondeur, B : présence.
Des couches de brins se recouvrent ; ils s'arrêtent un à un vers la pointe, qui s'effile.
"""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

SIZE, K = 512, 4
rand = np.random.default_rng(12)
W, H = SIZE * K, SIZE
t = np.linspace(0, 1, H)
tone, deep, there = np.full((H, W), 0.35), np.zeros((H, W)), np.zeros((H, W))
MANY = 330
for i in range(MANY):
    layer = i / MANY
    x = rand.random() * W + sum(np.sin(t * f + rand.uniform(0, 7)) * a for f, a in ((3.1, 20), (7.0, 8), (15.0, 2.5)))
    end = 0.45 + 0.6 * rand.random() ** 0.55
    wide = rand.uniform(4.5, 9.0) * np.clip((end - t) / 0.35, 0, 1) ** 0.6 * np.clip(0.75 + t * 3, 0, 1)
    shade = np.clip(rand.normal(0.5, 0.17), 0.08, 0.95)
    for y in range(H):
        if wide[y] < 0.8: continue
        k = np.arange(int(x[y] - wide[y] / 2), int(x[y] + wide[y] / 2) + 1)
        u = (k - x[y]) / (wide[y] / 2 + 0.5)
        c = np.sqrt(np.clip(1 - u * u, 0, 1))
        k = k % W
        tone[y, k] = shade * (0.55 + 0.45 * c)
        deep[y, k] = 0.25 + 0.75 * layer * (0.7 + 0.3 * c)
        there[y, k] = 1
small = lambda a: a.reshape(H, SIZE, K).mean(2)
a = small(there)
fill = lambda q: np.where(a > 0.02, small(q * there) / np.maximum(a, 0.02), gaussian_filter(small(q * there), 6, mode='wrap') / np.maximum(gaussian_filter(a, 6, mode='wrap'), 0.02))
out = np.dstack([fill(tone), fill(deep), a])
path = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'gens', 'meches.512.webp')
Image.fromarray((out.clip(0, 1) * 255).round().astype('u1')).save(path, quality=88, method=6)
print(os.path.getsize(path), 'octets, couvert à', round(a.mean(), 2))
