# Textures et modèles

Sauf la main, tout vient de [Poly Haven](https://polyhaven.com), sous licence [CC0](https://polyhaven.com/license) (domaine public) : usage libre, sans mention obligatoire.
Les fichiers sont préparés par `tools/matieres.py`, `tools/feuillage.py` et `tools/modeles.py`, qui les téléchargent, les réduisent et les compressent.

| Fichier | Origine |
| --- | --- |
| `sable` | [coast_sand_01](https://polyhaven.com/a/coast_sand_01) |
| `roche` | [rock_boulder_dry](https://polyhaven.com/a/rock_boulder_dry) |
| `herbe` | [sparse_grass](https://polyhaven.com/a/sparse_grass) |
| `ecorce` | [pine_bark](https://polyhaven.com/a/pine_bark) |
| `lin` | [rough_linen](https://polyhaven.com/a/rough_linen) |
| `chaume` | [thatch_roof_angled](https://polyhaven.com/a/thatch_roof_angled) |
| `torchis` | [brown_mud_dry](https://polyhaven.com/a/brown_mud_dry) |
| `falaise` | [rock_face_03](https://polyhaven.com/a/rock_face_03) |
| `humus` | [forest_leaves_03](https://polyhaven.com/a/forest_leaves_03) |
| `feuillage` | feuilles de [island_tree_02](https://polyhaven.com/a/island_tree_02) (bouquet, palme), [jacaranda_tree](https://polyhaven.com/a/jacaranda_tree) (fronde) et [calathea_orbifolia_01](https://polyhaven.com/a/calathea_orbifolia_01) (grande feuille), recomposées |
| `pin` | rameau de [pine_sapling_medium](https://polyhaven.com/a/pine_sapling_medium), recomposé en branche |
| `pierre` | [rock_07](https://polyhaven.com/a/rock_07) |
| `silex` | [rock_09](https://polyhaven.com/a/rock_09) |
| `coquillage` | [lambis_shell](https://polyhaven.com/a/lambis_shell) |
| `tronc` | [dead_tree_trunk](https://polyhaven.com/a/dead_tree_trunk) |

La main (`main.glb`) est le modèle « generic-hand » des [profils WebXR](https://github.com/immersive-web/webxr-input-profiles) (paquet npm `@webxr-input-profiles/assets` 1.0.20), © 2019 Amazon, licence MIT jointe : `LICENCE-webxr-input-profiles.txt`. Le fichier est repris tel quel ; sa peau est calculée par le jeu.

## Habitants

`gens/*.glb` : corps, squelette et poids tirés des données de base de [MakeHuman](https://github.com/makehumancommunity/makehuman) (CC0), par `tools/personnage.py`. Vêtements, cheveux et couleurs sont les nôtres. Aucun code de MakeHuman n'est repris.
