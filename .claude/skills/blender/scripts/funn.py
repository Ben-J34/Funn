"""Outils Blender de Funn : ouvrir, ombrer, regarder, exporter. À importer depuis un script lancé par le Python de `installer.sh`.

Repère : dans Blender, on modèle en mètres, Z en haut, l'avant vers -Y. Le fichier sort Y en haut, l'avant vers +Z, comme le jeu.
"""
import json, math, os, struct, subprocess, tempfile
import bpy
import numpy as np
from mathutils import Vector

TOOL = ['npx', '-y', '@gltf-transform/cli@4.5.1']


def _run(*a):
    r = subprocess.run([*TOOL, *map(str, a)], capture_output=True, text=True)
    if r.returncode: raise RuntimeError(f'{a[0]} : {(r.stderr or r.stdout)[-600:]}')


def _glb(path):
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    return json.loads(raw[20:20 + n]), bytearray(raw[28 + n:])


def _ecrire(path, doc, blob):
    blob += b'\0' * (-len(blob) % 4)
    doc['buffers'][0]['byteLength'] = len(blob)
    head = json.dumps(doc).encode()
    head += b' ' * (-len(head) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(head) + len(blob)) + struct.pack('<II', len(head), 0x4E4F534A) + head + struct.pack('<II', len(blob), 0x004E4942) + blob)


def _place(doc, blob, i, width):
    """Vue modifiable sur les nombres d'un accesseur flottant, entrelacé ou non."""
    a = doc['accessors'][i]
    v = doc['bufferViews'][a['bufferView']]
    return np.ndarray((a['count'], width), '<f4', blob, v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride', width * 4), 4))


def _remettre(path):
    """La compression cache une échelle dans les matrices de liaison du squelette : on la rend aux points, en mètres."""
    doc, blob = _glb(path)
    if not doc.get('skins'): return
    up = {c: i for i, n in enumerate(doc['nodes']) for c in n.get('children', [])}

    def world(i):
        n = doc['nodes'][i]
        if 'matrix' in n: m = np.array(n['matrix']).reshape(4, 4).T
        else:
            x, y, z, w = n.get('rotation', (0, 0, 0, 1))
            m = np.eye(4)
            m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * n.get('scale', (1, 1, 1))
            m[:3, 3] = n.get('translation', (0, 0, 0))
        return world(up[i]) @ m if i in up else m
    done = set()
    for node in doc['nodes']:
        if 'skin' not in node: continue
        skin = doc['skins'][node['skin']]
        rest = np.array([world(j) for j in skin['joints']])
        bind = _place(doc, blob, skin['inverseBindMatrices'], 16)
        fix = rest[0] @ bind[0].reshape(4, 4).T.astype(float)
        for p in doc['meshes'][node['mesh']]['primitives']:
            i = p['attributes']['POSITION']
            if i in done: continue
            done.add(i)
            pts = _place(doc, blob, i, 3)
            pts[:] = pts @ fix[:3, :3].T + fix[:3, 3]
            doc['accessors'][i].update(min=pts.min(0).tolist(), max=pts.max(0).tolist())
        node['_bind'] = skin['inverseBindMatrices'], np.linalg.inv(rest)
    for node in doc['nodes']:
        if '_bind' in node:
            i, m = node.pop('_bind')
            _place(doc, blob, i, 16)[:] = m.transpose(0, 2, 1).reshape(-1, 16)
    _ecrire(path, doc, blob)


def _alleger(path):
    """`_MASK` en octets plutôt qu'en flottants : quatre fois moins lourd, bien assez fin pour des zones de couleur."""
    doc, blob = _glb(path)
    for i in {p['attributes']['_MASK'] for m in doc.get('meshes', []) for p in m['primitives'] if '_MASK' in p['attributes']}:
        a = doc['accessors'][i]
        if a['componentType'] != 5126: continue
        data = (np.clip(_place(doc, blob, i, 4), 0, 1) * 255).round().astype('u1').tobytes()
        blob += b'\0' * (-len(blob) % 4)
        doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), 'target': 34962})
        blob += data
        for k in ('byteOffset', 'min', 'max'): a.pop(k, None)
        a.update(bufferView=len(doc['bufferViews']) - 1, componentType=5121, normalized=True)
    _ecrire(path, doc, blob)


def neuve():
    """Une scène vide : ni cube, ni caméra, ni lampe."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def ouvrir(glb):
    """Ouvre un .glb du jeu. Le module `bpy` ne sait pas lire Meshopt : on décompresse d'abord. Renvoie {nom: objet}."""
    before = set(bpy.data.objects)
    with tempfile.TemporaryDirectory() as tmp:
        flat = os.path.join(tmp, 'plat.glb')
        _run('dequantize', glb, flat)
        _remettre(flat)
        bpy.ops.import_scene.gltf(filepath=flat)
    new = set(bpy.data.objects) - before
    # L'import ajoute une petite sphère qui sert à dessiner les os : elle partirait avec l'export.
    shapes = {b.custom_shape for o in new if o.type == 'ARMATURE' for b in o.pose.bones if b.custom_shape}
    for o in new:
        if o.type == 'ARMATURE':
            for b in o.pose.bones: b.custom_shape = None
    keep = {o.name: o for o in new if o not in shapes}
    for o in shapes: bpy.data.objects.remove(o)
    return keep


def choisir(objets):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objets: o.select_set(True)
    bpy.context.view_layer.objects.active = objets[0]


def figer(o):
    """Applique les modificateurs : le maillage devient ce que l'on voit."""
    mesh = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()), preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get())
    o.modifiers.clear()
    o.data = mesh
    return o


def triangles(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


def ombre(o, rayon=0.25, tirs=48):
    """Part de ciel vue par chaque point (0 au creux, 1 à découvert), calculée sur tout ce que la scène montre."""
    from mathutils.bvhtree import BVHTree
    graph = bpy.context.evaluated_depsgraph_get()
    pts, tris = [], []
    for m in (x for x in bpy.context.scene.objects if x.type == 'MESH' and not x.hide_render):
        d, base = m.evaluated_get(graph).data, len(pts)
        d.calc_loop_triangles()
        pts += [m.matrix_world @ v.co for v in d.vertices]
        tris += [[base + i for i in t.vertices] for t in d.loop_triangles]
    tree = BVHTree.FromPolygons(pts, tris)
    k = np.arange(tirs) + 0.5
    up, turn = np.sqrt(1 - k / tirs), k * 2.399963
    rays = [Vector((math.cos(t) * math.sqrt(1 - u * u), math.sin(t) * math.sqrt(1 - u * u), u)) for u, t in zip(up, turn)]
    turnn = o.matrix_world.to_3x3().inverted().transposed()
    out = np.ones(len(o.data.vertices), 'f')
    for v in o.data.vertices:
        n = (turnn @ v.normal).normalized()
        q, p = Vector((0, 0, 1)).rotation_difference(n), o.matrix_world @ v.co + n * 0.0015
        out[v.index] = sum(tree.ray_cast(p, q @ r, rayon)[0] is None for r in rays) / tirs
    return out


def masque(o, r=0, g=0, b=0, a=1):
    """Écrit `_MASK` (vec4, 0 à 1) : les zones que le shader colorera. Chaque canal : un nombre ou un tableau par point."""
    n, old = len(o.data.vertices), o.data.attributes.get('_MASK')
    if old: o.data.attributes.remove(old)
    data = np.stack([np.broadcast_to(np.asarray(c, 'f'), n) for c in (r, g, b, a)], 1)
    o.data.attributes.new('_MASK', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.clip(data, 0, 1).ravel())


def exporter(objets, sortie, garde=1.0, erreur=0.001, anime=False):
    """Écrit un .glb léger : ni matière ni image, triangles réduits à `garde`, Meshopt. Renvoie le bilan de `verifier`."""
    objets = list(objets)
    for o in objets:
        if o.type == 'MESH':
            o.data.materials.clear()
            o.data.name = o.name
    choisir(objets)
    os.makedirs(os.path.dirname(os.path.abspath(sortie)), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        a, b = os.path.join(tmp, 'a.glb'), os.path.join(tmp, 'b.glb')
        bpy.ops.export_scene.gltf(filepath=a, use_selection=True, export_yup=True, export_apply=not any(o.type == 'ARMATURE' for o in objets),
                                  export_attributes=True, export_vertex_color='NONE', export_materials='NONE', export_animations=anime, export_morph=False,
                                  export_optimize_animation_size=True, export_optimize_animation_keep_anim_armature=False)
        _alleger(a)
        if garde < 1: _run('simplify', a, b, '--ratio', garde, '--error', erreur, '--lock-border', 'true')
        _run('meshopt', b if garde < 1 else a, sortie)
    return verifier(sortie)


def verifier(glb):
    """Ce que contient vraiment le fichier : poids, triangles, attributs, os, images."""
    doc, _ = _glb(glb)
    acc = doc['accessors']
    parts = {}
    for m in doc.get('meshes', []):
        for p in m['primitives']:
            parts.setdefault(m['name'], []).append((acc[p['indices']]['count'] // 3, sorted(p['attributes'])))
    out = dict(ko=os.path.getsize(glb) // 1024, mailles=parts, os=[len(s['joints']) for s in doc.get('skins', [])], images=len(doc.get('images', [])), gestes=[a.get('name') for a in doc.get('animations', [])])
    print(os.path.basename(glb), json.dumps(out, ensure_ascii=False))
    return out


def regarder(png, objets=None, tours=(0, 90, 180), cote=480, serre=1.0, vise=None, traits=24):
    """Planche de vues, une par angle (0 : de face). Cycles sur le processeur : le seul moteur sûr sans écran."""
    scene = bpy.context.scene
    objets = [o for o in (objets or scene.objects) if o.type == 'MESH']
    graph = bpy.context.evaluated_depsgraph_get()
    pts = np.array([o.matrix_world @ v.co for o in objets for v in o.evaluated_get(graph).data.vertices])
    low, high = pts.min(0), pts.max(0)
    mid, size = Vector(vise or (low + high) / 2), float(np.linalg.norm(high - low)) * serre
    made = []
    cam = bpy.data.objects.new('vue', bpy.data.cameras.new('vue'))
    cam.data.type, cam.data.ortho_scale = 'ORTHO', size
    for i, (turn, power) in enumerate(((-40, 3.2), (130, 1.0))):
        sun = bpy.data.objects.new(f'jour{i}', bpy.data.lights.new(f'jour{i}', 'SUN'))
        sun.data.energy, sun.rotation_euler = power, (math.radians(50), 0, math.radians(turn))
        made.append(sun)
    made.append(cam)
    for o in made: scene.collection.objects.link(o)
    if not scene.world: scene.world = bpy.data.worlds.new('ciel')
    scene.world.color = (0.35, 0.37, 0.4)
    r = scene.render
    r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage = 'CYCLES', cote, cote, 100
    scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = 'CPU', traits, False
    scene.view_settings.view_transform = 'Standard'
    scene.camera, shots = cam, []
    with tempfile.TemporaryDirectory() as tmp:
        for i, turn in enumerate(tours):
            a = math.radians(turn)
            back = Vector((math.sin(a), -math.cos(a), 0.18)).normalized()
            cam.location = mid + back * size * 3
            cam.data.clip_end = size * 10
            cam.rotation_euler = back.to_track_quat('Z', 'Y').to_euler()
            r.filepath = os.path.join(tmp, f'{i}.png')
            bpy.ops.render.render(write_still=True)
            img = bpy.data.images.load(r.filepath)
            px = np.empty(cote * cote * 4, 'f')
            img.pixels.foreach_get(px)
            shots.append(px.reshape(cote, cote, 4))
            bpy.data.images.remove(img)
    sheet = np.concatenate(shots, 1)
    out = bpy.data.images.new('planche', sheet.shape[1], cote)
    out.pixels.foreach_set(sheet.ravel())
    out.filepath_raw, out.file_format = os.path.abspath(png), 'PNG'
    out.save()
    bpy.data.images.remove(out)
    for o in made: bpy.data.objects.remove(o)


def tissu(o, raideur=3.0, epaisseur=0.004, tenu=None):
    """Rend `o` souple. `tenu` : nom d'un groupe de points qui restent en place. Maille de 1 à 2 cm, sinon il plisse en dents de scie."""
    m = o.modifiers.new('tissu', 'CLOTH')
    s, c = m.settings, m.collision_settings
    s.quality, s.mass, s.air_damping = 8, 0.25, 1.5
    s.tension_stiffness = s.compression_stiffness = s.shear_stiffness = 20
    s.tension_damping = s.compression_damping = s.shear_damping = 15
    s.bending_stiffness, s.bending_damping = raideur, 1.0
    if tenu: s.vertex_group_mass = tenu
    c.collision_quality, c.distance_min = 3, epaisseur
    c.use_self_collision, c.self_distance_min = True, epaisseur
    for f in o.data.polygons: f.use_smooth = True
    return m


def obstacle(o, epaisseur=0.004):
    """Ce sur quoi le tissu se pose."""
    o.modifiers.new('obstacle', 'COLLISION')
    o.collision.thickness_outer, o.collision.cloth_friction = epaisseur, 12


def simuler(images, prefait=None):
    """Fait avancer tissu et physique image par image : sauter des images fausse le calcul."""
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, images
    for o in scene.objects:
        for m in o.modifiers:
            if hasattr(m, 'point_cache'): m.point_cache.frame_start, m.point_cache.frame_end = 1, images
    for f in range(1, images + 1):
        scene.frame_set(f)
        if prefait: prefait(f)
