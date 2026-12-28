---
name: blender
description: Modeler, habiller, animer et exporter pour Funn avec Blender en Python, sans écran. À lire avant de créer ou de retoucher un .glb du jeu (habitants, vêtements, cheveux, objets, outils, mobilier), de simuler un tissu, de fabriquer un geste ou une marche, ou dès que l'on parle de Blender ou de bpy.
---

# Blender pour Funn

Blender tourne ici comme module Python (`bpy` 5.3.1), sans fenêtre. On écrit un script, on regarde une planche d'images, on corrige, on exporte.

## Quand s'en servir

- **Oui** : vêtement qui tombe, forme organique, objet fouillé vu de près, geste ou marche, retouche d'un `.glb` existant.
- **Non** : ce que le jeu calcule déjà bien (rochers, terrain, herbe, arbres, mer), une forme simple que `Items.shape()` assemble en quelques lignes, une couleur ou une texture (elles sont décidées par les shaders TSL).

Les habitants sont façonnés par `tools/personnage.py`, sans Blender. Corriger là-bas ce qui vient de là : un `.glb` retouché à la main serait écrasé au prochain lancement.

## Démarrer

```bash
PY=$(bash .claude/skills/blender/scripts/installer.sh)   # 1,1 Go hors du dépôt, environ 30 s la première fois
$PY mon_script.py 2>&1 | grep -v INFO
```

Script d'essai dans le dossier temporaire. Script définitif dans `tools/`, relançable d'une seule commande, comme `tools/modeles.py` : on garde la recette, pas seulement le résultat.

```python
import sys; sys.path.insert(0, '.claude/skills/blender/scripts')
from funn import *

neuve()
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.3, location=(0, 0, 0.5), segments=48, ring_count=32)
boule = bpy.context.object
obstacle(boule)
bpy.ops.mesh.primitive_grid_add(x_subdivisions=60, y_subdivisions=60, size=1, location=(0, 0, 0.82))
toile = bpy.context.object
toile.name = 'toile'
tissu(toile)
simuler(40)
figer(toile)
masque(toile, a=ombre(toile))
regarder('planche.png', tours=(20, 110))      # puis ouvrir l'image et la juger
exporter([toile], 'toile.glb', garde=0.5)
```

## Outils (`scripts/funn.py`)

| Fonction | Rôle |
|---|---|
| `neuve()` | scène vide |
| `ouvrir(glb)` | ouvre un `.glb` du jeu, à la bonne échelle, et rend `{nom: objet}` |
| `tissu(o)`, `obstacle(o)`, `simuler(images)`, `figer(o)` | faire tomber une étoffe, puis garder la forme obtenue |
| `ombre(o)` | part de ciel vue par chaque point : l'ombre propre des creux |
| `masque(o, r, g, b, a)` | écrit `_MASK`, les zones que le shader colore |
| `regarder(png, tours=…)` | planche de vues ; `serre=0.2, vise=(x, y, z)` pour un gros plan |
| `exporter(objets, sortie, garde, erreur, anime)` | écrit le `.glb` léger et en donne le bilan |
| `verifier(glb)` | poids, triangles, attributs, os, images, gestes |

## Conventions du jeu

- **Mètres**, posé sur le sol, origine au point d'appui. Dans Blender : Z en haut, l'avant vers **-Y**. L'export donne Y en haut, l'avant vers **+Z**.
- **Aucune matière ni image** dans le fichier : `exporter` les retire. Les couleurs viennent du shader, guidé par `_MASK` et par les coordonnées `uv` (en mètres pour un tissu).
- `_MASK` pour les habitants (à respecter si on refait une pièce), lu dans `src/world/people.ts` :
  - `peau` : lèvres, rougeurs, poils ras, ciel.
  - `tissu` : sorte (0 pagne, 0,25 bandeau, 0,5 châle, 0,75 ceinture ; ajouter 0,01), distance à l'ourlet, 0, ciel.
  - `cheveux` : hasard de la mèche, sorte (0 cheveux, 0,25 barbe, 0,5 sourcils, 0,75 cils), 0, ciel.
- **Poids** : un objet tenu, moins de 130 Ko ; un habitant, moins de 750 Ko, tout compris. Le démarrage pèse environ 5,5 Mo sur PC et 2,1 Mo sur mobile : ne charger un fichier que là où il sert.
- Un fichier placé dans `src/assets/` est chargé au démarrage par `models.ts`. Un sous-dossier (`gens/`) ne l'est pas.
- Le jeu doit rester jouable si le fichier manque.
- Origine et licence dans `src/assets/CREDITS.md`. CC0 de préférence. Aucun corps nu n'est livré : retirer la peau cachée sous les vêtements (voir `pack()` dans `tools/personnage.py`).

## Animer

Les os n'ont aucune rotation au repos. Une rotation `(x, y, z)` donnée en Euler XYZ à un os dans Blender est donc **exactement** celle que `Person.update()` écrit dans le jeu.

```python
gens = ouvrir('src/assets/gens/pecheur.glb')
os = next(o for o in gens.values() if o.type == 'ARMATURE')
bras = os.pose.bones['upperarm01.L']
bras.rotation_mode = 'XYZ'                     # sinon la rotation en Euler est ignorée
for image, x in ((0, 0), (12, 0.3), (24, 0)):
    bras.rotation_euler = (x, 0, 0)
    bras.keyframe_insert('rotation_euler', frame=image)
bpy.context.scene.frame_start, bpy.context.scene.frame_end = 0, 24
bpy.context.scene.frame_set(12)
regarder('geste.png', tours=(0, 90))
exporter([os], 'geste.glb', anime=True)        # le squelette seul : quelques Ko
```

- Commencer à l'image **0**, sinon le geste garde un temps mort au début. Une boucle finit sur sa première pose.
- Three retire les points des noms : `upperarm01.L` devient `upperarm01L`.
- Le jeu ne lit pas encore ces fichiers : `Person` pose les os par calcul. Le branchement reste à écrire (`AnimationMixer`, ou mélange avec le souffle et le regard).
- Marche : partir de `src/player/gait.ts` pour le rythme, et vérifier que le pied posé ne glisse pas.

## Pièges constatés

- **Meshopt et Draco** : `bpy` ne sait ni les lire ni les écrire. `ouvrir` et `exporter` passent par `gltf-transform`. Les lignes « library could not be found » sont sans gravité.
- **Échelle** : décompressé tel quel, un personnage arrive avec un squelette déplacé de quinze mètres. `ouvrir` le corrige ; ne pas appeler l'import de Blender directement.
- **Sphère parasite** (`Icosphere`) : l'import en ajoute une pour dessiner les os. `ouvrir` l'enlève.
- **Rendu** : `regarder` utilise Cycles sur le processeur. EEVEE s’arrête net ici : il lui manque une carte graphique (`libEGL`).
- **Tissu** : avancer image par image (`simuler`). Maille de 1 à 2 cm ; plus lâche, elle plisse en dents de scie. 80 × 80 points et 50 images : une vingtaine de secondes.
- **Couleurs** : `_MASK` se crée comme attribut de couleur, mais s'exporte sous son nom. Garder `export_vertex_color='NONE'`, sinon il part en double.
- **Noms** : le fichier porte le nom du maillage, pas celui de l'objet. `exporter` recopie le second dans le premier.

## Avant de livrer

1. Regarder la planche, de face, de profil, de dos, puis un gros plan.
2. Lire le bilan : poids, triangles, attributs attendus, `images: 0`.
3. Voir l'objet **dans le jeu**, en WebGL2 et en WebGPU, sur PC et mobile. Un bel aperçu Blender ne prouve rien : lumière et matières sont celles du jeu.
4. `npm test`, `npm run build`, puis `CREDITS.md`.
