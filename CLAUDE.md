# Funn — Naufragé

Jeu de survie créatif et réaliste dans le navigateur, sur PC et mobile. Interface, commentaires et commits en français.

## Vision

- **Un naufragé, une île, l'aube.** Petite île rocheuse et brumeuse, mer agitée, épave au large. Réaliste, calme et inquiétant, jamais criard.
- **Comprendre plutôt que mémoriser.** Chaque matière a des propriétés et des règles calculent le résultat. Les créations utiles suivent une logique de rôles (manche, lame, lien, nappe…) : toute matière qui convient fait l'affaire.
- **Découvrir de proche en proche.** Le carnet est un arbre : une trouvaille fait naître le pressentiment des suivantes. Il donne un indice, jamais une liste de pièces avant la découverte.
- **L'imprévu est juste.** Un mélange peut s'embraser, détoner, bourgeonner, résonner ou léviter. Toujours déterministe (même mélange, même effet), toujours annoncé par un présage, jamais expliqué d'avance.
- **Tout se fabrique.** Rien d'important n'est donné : le radeau demande des flotteurs, qui demandent des perches et des liens.
- **Survie douce.** Froid et faim poussent à agir ; s'effondrer fait perdre du temps, jamais le sac ni les découvertes.
- **Tout se réutilise.** Un objet assemblé est une matière comme une autre.
- **Interface discrète.** Le monde d'abord, peu de texte.

## Commandes

```
npm run dev        # serveur local, accessible depuis un téléphone sur le même réseau (WebGL2, voir plus bas)
npm test           # règles d'assemblage, plans, radeau, survie, climat, pêche, houle, terrain, sac
npm run build      # typage puis build dans dist/
npm run preview    # sert dist/
```

Paramètres d'URL : `?q=pc|mobile` force la qualité, `?gl=1` force WebGL2.
En développement, `window.funn` expose joueur, scène, objets et moteur de rendu.

## Règles à respecter

1. `src/craft/` n'importe jamais Three.js et `assemble.ts` et `plans.ts` ne nomment jamais une matière (des tests le vérifient). Un comportement nouveau se décrit par les propriétés, pas par un cas particulier.
2. Tout shader s'écrit en TSL et doit marcher sur WebGPU **et** WebGL2. Tester les deux. Pas de `onBeforeCompile` ni de GLSL : WebGPU les ignore sans erreur.
3. Le compute n'existe pas en WebGL2 : toute simulation GPU a besoin d'un repli.
4. Tout réglage qui dépend de la machine va dans `src/core/quality.ts`.
5. `heightAt()` (`src/world/terrain.ts`) est la seule source du relief : maillage, collisions, profondeur de l'eau, placement.
6. Ne pas ajouter de lumière en cours de partie (recompilation de tous les matériaux) : utiliser la réserve de `Effects.glow()`.
7. Avant de toucher au rendu, lire `.claude/skills/webgpu-threejs-tsl/`.

## Choix techniques

- **Rendu** : `WebGPURenderer` de Three.js, qui bascule seul en WebGL2. Imports depuis `three/webgpu` et `three/tsl`. Tons ACES. En qualité PC seulement : occlusion ambiante (GTAO à demi-résolution, appliquée à la lumière indirecte par `builtinAOContext`), bloom, étalonnage. La résolution baisse seule sous 45 FPS (`View.adapt`).
- **Lumière** : soleil fort et ambiance retenue, sinon les ombres longues disparaissent. Le sable et la roche ont chacun une carte normale + relief calculée au démarrage (`textures.ts`).
- **Océan** (`src/ocean/`) : adapté de [web-ocean](https://github.com/Noniv/web-ocean) (MIT, licence jointe). Repris : spectre JONSWAP + Donelan-Banner, FFT radix-2 en mémoire de groupe, quadtree CDLOD, reflet du soleil par distribution des pentes. Ajouté : hauts-fonds, rouleaux, va-et-vient sur le sable, transparence au bord. Laissé de côté : ciel atmosphérique complet, carte d'écume persistante, moments de pente (LEAN).
  - WebGPU : FFT en compute, 3 cascades de 256² (PC) ou 2 de 128² (mobile).
  - WebGL2 : même simulation sur le processeur, 2 cascades de 64².
- **Joueur** : `three-player-controller` en vue subjective. Il raisonne en centimètres (échelle 0,01) et ses `setPlayerSpeed`/`setGravity` attendent aussi des centimètres. Ses commandes tactiles sont remplacées par `src/player/touch.ts`, car sa détection rate l'iPad.
- **Collisions** : maillages fusionnés confiés au contrôleur (`three-mesh-bvh`). Les rochers ont une version allégée.
- **Arbres** : `@dgreenheck/ez-tree`, chargé à part (4 Mo, textures incluses). Ses matériaux sont refaits en nœuds.
- **Aucun asset externe** : textures, rochers et épave sont générés au démarrage, avec des graines fixes.
- **Assemblage** : moyennes pondérées (la première pièce, le cœur, pèse plus), puis grandeurs émergentes par paire (cohésion, choc, contraste, levier), puis usages et effets.
- **Arbre des créations** (`src/craft/plans.ts`) : un plan est une liste de rôles, un rôle un test sur les propriétés. Un plan reconnu fixe nom et silhouette, et annule l'effet imprévu sauf si une pièce est instable. Ajouter une création : le plan, son nœud dans `BRANCHES`, sa silhouette dans `Items.shape()`.
- **Gestes** (`Game.findGesture()`) : un seul geste proposé à la fois, déduit de l'objet tenu et de ce qui est devant le joueur.
- **Radeau** : règles dans `src/craft/raft.ts`, mouvement dans `src/world/raft.ts`. `src/ocean/probe.ts` calcule la hauteur des vagues sur le processeur, à partir du même spectre que la surface dessinée ; les coefficients de hauts-fonds sont partagés avec le shader.
- **Pêche** : règles dans `src/survival/fishing.ts` (attente, frémissement, plongée du bouchon), image dans `src/world/tackle.ts`. Le bouton change de texte et un son prévient : jouable sans voir le bouchon.
- **Épave** (`src/world/wreck.ts`) : `deckAt()` donne la hauteur du pont incliné, relayée par `Items.groundAt()`. Le joueur y tient par `Player.climb()` ; un maillage simplifié, jamais dessiné, sert aux collisions. Les fouilles (`LOOT` dans `game.ts`) ne se font qu'une fois. Les pages du journal donnent des indices vrais, vérifiés par un test.
- **Animaux** (`src/world/animals.ts`) : géométrie et mouvements générés ; `lives()` borne leur milieu.
- **Temps et météo** (`src/survival/climate.ts`, sans Three.js) : tout découle de `days`, seul nombre sauvegardé. Cycle de 20 min, dont 64 % de jour ; dépressions déterministes, toujours annoncées par les nuages. Froid de la nuit et de la pluie dans `chill` ; un toit (`abri`) protège le joueur et le feu.
- **Ciel** (`src/world/sky.ts`) : table `HOURS` de teintes par hauteur de soleil, interpolée dans des uniforms. Une seule lumière directionnelle, soleil puis lune ; elle change de direction à `HANDOVER`, où son éclat est nul. L'ambiance est recalculée dans la même texture quand le soleil a bougé de `skyStep`. Three ne rafraîchit un matériau sans nœud que si `environmentIntensity` change : `SkyCycle` la fait varier d'un écart infime, ne pas l'enlever.
- **Pluie** (`src/world/rain.ts`) : traits calculés dans le vertex shader. `soaked` et `windForce` (`materials.ts`) mouillent le sol et forcent le vent.
- **Son** (`src/audio/sound.ts`) : tout est synthétisé (Web Audio). `update` règle les nappes, `play` et `step` les sons brefs ; volume réglé pour que les pas passent au-dessus du ressac. Touche M ou bouton « Son », choix gardé dans `funn.sound`.
- **Sauvegarde** : `localStorage`, clés `funn.bag` (sac) et `funn.state` (jauges, heure, découvertes, constructions, radeau, lieu de réveil, fouilles de l'épave). Les objets posés au sol et les feux ne sont pas conservés.

## Publication

`.github/workflows/pages.yml` teste chaque pull request et publie `main` sur GitHub Pages.
À activer une fois : Settings → Pages → Source : **GitHub Actions**. Sur un dépôt privé, Pages demande un abonnement GitHub payant.
WebGPU exige HTTPS ou `localhost` : par l'adresse IP du réseau local, un téléphone passe en WebGL2.

## Suite envisagée

Usure des outils ; une raison de quitter l'île ; objets posés sauvegardés ; écume persistante.
