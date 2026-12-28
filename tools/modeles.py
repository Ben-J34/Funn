#!/usr/bin/env python3
"""Télécharge des modèles CC0 de Poly Haven et les allège pour le jeu, dans src/assets/.

Usage : python3 tools/modeles.py [nom…]     (demande npx ; dossier de travail : FUNN_CACHE)

Géométrie simplifiée et compressée (Meshopt), couleur et normale en WebP dans un seul fichier .glb.
"""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from matieres import CACHE, OUT, fetch, files

# nom dans le jeu : (modèle Poly Haven, part de triangles gardée, erreur admise, côté des textures)
MODELS = {
    'pierre': ('rock_07', 0.03, 0.02, 512),
    'silex': ('rock_09', 0.03, 0.02, 256),
    'coquillage': ('lambis_shell', 0.035, 0.04, 256),
    'tronc': ('dead_tree_trunk', 0.025, 0.02, 512),
    # Bois mort de la jungle.
    'chablis': ('dead_tree_trunk_02', 0.02, 0.02, 512),
    'souche': ('tree_stump_01', 0.05, 0.02, 512),
    'chicot': ('tree_stump_02', 0.04, 0.02, 512),
    # Blocs de la côte : la forme seule, leur matière est celle des falaises.
    'rocher1': ('namaqualand_boulder_03', 0.07, 0.01, 0),
    'rocher2': ('namaqualand_boulder_04', 0.075, 0.01, 0),
    'rocher3': ('namaqualand_boulder_06', 0.042, 0.01, 0),
    'rocher4': ('namaqualand_boulder_02', 0.045, 0.01, 0),
}


def model(name):
    asset, ratio, error, side = MODELS[name]
    pack = files(asset)['gltf']['1k']['gltf']
    folder = os.path.join('modeles', asset)
    os.makedirs(os.path.join(CACHE, folder, 'textures'), exist_ok=True)
    doc = json.load(open(fetch(pack['url'], f'{folder}/{asset}.gltf')))
    for path, part in pack['include'].items():
        if '..' in path or path.startswith('/'):
            raise ValueError(path)
        if '_arm_' not in path and (side or path.endswith('.bin')):
            fetch(part['url'], f'{folder}/{path}')
    if not side:
        for k in ('materials', 'textures', 'images', 'samplers'):
            doc.pop(k, None)
        for part in (p for m in doc['meshes'] for p in m['primitives']):
            part.pop('material', None)
            part['attributes'] = {k: v for k, v in part['attributes'].items() if k in ('POSITION', 'NORMAL')}
    # Seulement la couleur et la normale : le reste se règle dans la matière.
    for m in doc.get('materials', []):
        m['pbrMetallicRoughness'].pop('metallicRoughnessTexture', None)
        m.pop('occlusionTexture', None)
        kept = [m['pbrMetallicRoughness']['baseColorTexture'], m['normalTexture']]
        doc['images'] = [doc['images'][doc['textures'][t['index']]['source']] for t in kept]
        doc['textures'] = [{**{k: v for k, v in doc['textures'][t['index']].items() if k == 'sampler'}, 'source': i} for i, t in enumerate(kept)]
        for i, t in enumerate(kept):
            t['index'] = i
    light = os.path.join(CACHE, folder, 'leger.gltf')
    json.dump(doc, open(light, 'w'))
    out = os.path.join(OUT, f'{name}.glb')
    subprocess.run(['npx', '-y', '@gltf-transform/cli@4.5.1', 'optimize', light, out, '--compress', 'meshopt', *(['--texture-compress', 'webp', '--texture-size', str(side)] if side else []),
                    '--simplify-ratio', str(ratio), '--simplify-error', str(error)], check=True, stdout=subprocess.DEVNULL)
    return f'{name:14} {os.path.getsize(out) // 1024:5} Ko'


if __name__ == '__main__':
    for line in ThreadPoolExecutor(2).map(model, sys.argv[1:] or MODELS):
        print(line)
