"""Repères de la planche (en pixels) et du corps modelé, pour `peau.py` et `personnage.py`.

Le visage : des paires (point du corps, pixel de la planche). Les points du corps sont des numéros, valables pour tous.
Les membres : leur chemin dans l'image, d'une articulation à l'autre ; les bords sont trouvés seuls.
"""
import json, os
import numpy as np

FACES = json.load(open(os.path.join(os.path.dirname(__file__), 'reperes.json')))


def head_points(sex, view):
    p = FACES[sex]['nuque' if view == 'dos' else view]
    return np.array([q[0] for q in p]), np.array([q[1:] for q in p], float)


# Milieu des yeux, dans les vues de face puis de profil.
EYES = {'homme': [(149.5, 135.8), (183, 135.8), (420, 142)], 'femme': [(773.5, 175), (806.5, 175), (1034, 173.5)]}
arm = lambda s: ['upperarm01' + s, 'lowerarm01' + s, 'lowerarm02' + s, 'wrist' + s, *(f'finger{f}-{j}{s}' for f in range(1, 6) for j in (1, 2))]
leg = lambda s: ['upperleg01' + s, 'lowerleg01' + s, 'foot' + s, 'toes' + s]
TRUNK = ['root', 'spine04', 'spine02', 'spine01', 'clavicle.L', 'clavicle.R', 'neck01']


def limbs(near, front):
    """Description d'une vue : bras et jambes (un seul côté de profil), tronc, tête."""
    d = {}
    for s, (a, l) in near.items():
        d['bras' + s] = (dict(os=arm(s), joints=['upperarm01' + s, 'lowerarm01' + s, 'wrist' + s, 'finger3-2' + s], reach=36), a)
        d['jambe' + s] = (dict(os=leg(s), joints=['upperleg01' + s, 'lowerleg01' + s, 'foot' + s] + (['toes' + s] if not front else []), reach=62), l)
    return d


def view(sides, trunk, joints=('root', 'spine02', 'neck01', 'neck03'), front=True, reach=95):
    return {**limbs(sides, front), 'tronc': (dict(os=TRUNK, joints=list(joints), reach=reach), trunk), 'tete': (None, None)}


MEMBERS = {
    'homme': {
        'face': view({'.R': ([(72, 268), (55, 415), (33, 543), (38, 608)], [(117, 500), (108, 745), (95, 965)]), '.L': ([(258, 268), (277, 415), (297, 543), (290, 608)], [(210, 500), (222, 745), (229, 965)])},
                     [(165, 500), (165, 400), (166, 222), (166, 190)]),
        'dos': view({'.L': ([(470, 268), (459, 415), (452, 530), (458, 600)], [(510, 500), (504, 745), (490, 965)]), '.R': ([(650, 268), (661, 415), (663, 530), (661, 600)], [(607, 500), (612, 745), (629, 965)])},
                    [(560, 500), (560, 400), (559, 222), (559, 190)]),
        'profil': view({'.R': ([(362, 268), (371, 415), (398, 545), (402, 605)], [(382, 500), (366, 745), (345, 965), (400, 1008)])}, [(385, 490), (385, 400), (372, 222), (388, 185)], front=False),
    },
    'femme': {
        'face': view({'.R': ([(717, 303), (707, 435), (686, 560), (690, 618)], [(747, 520), (757, 770), (763, 965)]), '.L': ([(869, 303), (884, 435), (906, 560), (904, 618)], [(837, 520), (849, 770), (873, 965)])},
                     [(796, 520), (796, 420), (792, 262), (791, 232)]),
        'dos': view({'.L': ([(1122, 303), (1112, 435), (1100, 555), (1102, 615)], [(1158, 520), (1149, 770), (1146, 965)]), '.R': ([(1283, 303), (1297, 435), (1303, 555), (1303, 615)], [(1248, 520), (1258, 770), (1262, 965)])},
                    [(1204, 520), (1204, 420), (1205, 262), (1205, 232)]),
        'profil': view({'.R': ([(985, 303), (999, 435), (1031, 555), (1036, 612)], [(1003, 520), (985, 770), (972, 970), (1030, 1012)])}, [(1005, 520), (1010, 420), (990, 262), (1003, 228)], front=False),
    },
}
