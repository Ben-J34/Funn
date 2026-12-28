# Textures et modèles

Textures et objets viennent de [Poly Haven](https://polyhaven.com), sous licence [CC0](https://polyhaven.com/license) (domaine public) : usage libre, sans mention obligatoire.
Les fichiers sont préparés par `tools/matieres.py`, `tools/feuillage.py`, `tools/herbes.py` et `tools/modeles.py`, qui les téléchargent, les réduisent et les compressent.

| Fichier | Origine |
| --- | --- |
| `sable` | [coast_sand_01](https://polyhaven.com/a/coast_sand_01) |
| `roche` | [mossy_rock](https://polyhaven.com/a/mossy_rock) |
| `herbe` | [sparse_grass](https://polyhaven.com/a/sparse_grass) |
| `ecorce` | [pine_bark](https://polyhaven.com/a/pine_bark) |
| `lin` | [rough_linen](https://polyhaven.com/a/rough_linen) |
| `chaume` | [thatch_roof_angled](https://polyhaven.com/a/thatch_roof_angled) |
| `torchis` | [brown_mud_dry](https://polyhaven.com/a/brown_mud_dry) |
| `falaise` | [marble_cliff_03](https://polyhaven.com/a/marble_cliff_03) |
| `hetre` | [tree_bark_03](https://polyhaven.com/a/tree_bark_03) |
| `stipe` | [palm_tree_bark](https://polyhaven.com/a/palm_tree_bark) |
| `humus` | [dry_decay_leaves](https://polyhaven.com/a/dry_decay_leaves) |
| `litiere` | [forest_leaves_02](https://polyhaven.com/a/forest_leaves_02) |
| `cailloutis` | [river_small_rocks](https://polyhaven.com/a/river_small_rocks) |
| `herbes` | [grass_medium_01](https://polyhaven.com/a/grass_medium_01), [grass_medium_02](https://polyhaven.com/a/grass_medium_02), [periwinkle_plant](https://polyhaven.com/a/periwinkle_plant), [celandine_01](https://polyhaven.com/a/celandine_01), [weed_plant_02](https://polyhaven.com/a/weed_plant_02), recomposées en planche |
| `feuillage` | feuilles de [island_tree_02](https://polyhaven.com/a/island_tree_02) (bouquet, palme, fronde) et [calathea_orbifolia_01](https://polyhaven.com/a/calathea_orbifolia_01) (grande feuille), recomposées ; leur relief (`feuillage.d`, `herbes.d`) est calculé par les mêmes outils |
| `pin` | rameau de [pine_sapling_medium](https://polyhaven.com/a/pine_sapling_medium), recomposé en branche |
| `pierre` | [rock_07](https://polyhaven.com/a/rock_07) |
| `silex` | [rock_09](https://polyhaven.com/a/rock_09) |
| `coquillage` | [lambis_shell](https://polyhaven.com/a/lambis_shell) |
| `tronc` | [dead_tree_trunk](https://polyhaven.com/a/dead_tree_trunk) |
| `chablis` | [dead_tree_trunk_02](https://polyhaven.com/a/dead_tree_trunk_02) |
| `souche` | [tree_stump_01](https://polyhaven.com/a/tree_stump_01) |
| `chicot` | [tree_stump_02](https://polyhaven.com/a/tree_stump_02) |
| `rocher1` à `rocher4` | [namaqualand_boulder_03](https://polyhaven.com/a/namaqualand_boulder_03), [namaqualand_boulder_04](https://polyhaven.com/a/namaqualand_boulder_04), [namaqualand_boulder_06](https://polyhaven.com/a/namaqualand_boulder_06), [namaqualand_boulder_02](https://polyhaven.com/a/namaqualand_boulder_02), forme seule |

## Style Dessin

`peint/` : images tracées par `tools/peint.py`. Aucune ne reprend une photo, sauf le relief de `pierre`, tiré de `falaise` (CC0, ci-dessus).

## Bras du joueur

`bras/` : corps et poids tirés des mêmes données CC0 de MakeHuman, par `tools/bras.py`, qui affine et sculpte le maillage. Le détail de la peau est repris, éclairage retiré, de deux images de référence fournies par l'auteur du jeu, qui ne sont pas dans le dépôt.

## Habitants

`gens/*.glb` : corps, squelette et poids tirés des données de base de [MakeHuman](https://github.com/makehumancommunity/makehuman) (CC0), par `tools/personnage.py`. Vêtements, cheveux et couleurs sont les nôtres. Aucun code de MakeHuman n'est repris.
`gens/homme.*`, `gens/femme.*` et `gens/grain.d` : peau peinte par `tools/peau.py` d'après une planche fournie par l'auteur du jeu. `gens/meches` : brins dessinés par `tools/meches.py`.
