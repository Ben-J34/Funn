# Funn — Naufragé

Jeu de survie créatif et réaliste dans le navigateur, sur PC et mobile. Interface, commentaires et commits en français.

## Vision

- **Un naufragé, une île, l'aube.** Petite île rocheuse et brumeuse, mer agitée, épave au large. Réaliste, calme et inquiétant, jamais criard.
- **Comprendre plutôt que mémoriser.** Aucune recette, aucun mode d'emploi. Chaque matière a des propriétés, des règles calculent le résultat, et le joueur apprend en observant.
- **L'imprévu est juste.** Un mélange peut s'embraser, détoner, bourgeonner, résonner ou léviter. Toujours déterministe (même mélange, même effet), toujours annoncé par un présage, jamais expliqué d'avance.
- **Tout se réutilise.** Un objet assemblé est une matière comme une autre.
- **Interface discrète.** Le monde d'abord, peu de texte.

## Commandes

```
npm run dev        # serveur local, accessible depuis un téléphone sur le même réseau (WebGL2, voir plus bas)
npm test           # règles d'assemblage, houle, terrain, sac
npm run build      # typage puis build dans dist/
npm run preview    # sert dist/
```

Paramètres d'URL : `?q=pc|mobile` force la qualité, `?gl=1` force WebGL2.
En développement, `window.funn` expose joueur, scène, objets et moteur de rendu.

## Règles à respecter

1. `src/craft/` n'importe jamais Three.js et `assemble.ts` ne nomme jamais une matière (un test le vérifie). Un comportement nouveau se décrit par les propriétés, pas par un cas particulier.
2. Tout shader s'écrit en TSL et doit marcher sur WebGPU **et** WebGL2. Tester les deux. Pas de `onBeforeCompile` ni de GLSL : WebGPU les ignore sans erreur.
3. Le compute n'existe pas en WebGL2 : toute simulation GPU a besoin d'un repli.
4. Tout réglage qui dépend de la machine va dans `src/core/quality.ts`.
5. `heightAt()` (`src/world/terrain.ts`) est la seule source du relief : maillage, collisions, profondeur de l'eau, placement.
6. Ne pas ajouter de lumière en cours de partie (recompilation de tous les matériaux) : utiliser la réserve de `Effects.glow()`.
7. Avant de toucher au rendu, lire `.claude/skills/webgpu-threejs-tsl/`.

## Choix techniques

- **Rendu** : `WebGPURenderer` de Three.js, qui bascule seul en WebGL2. Imports depuis `three/webgpu` et `three/tsl`. Bloom en qualité PC seulement.
- **Océan** (`src/ocean/`) : adapté de [web-ocean](https://github.com/Noniv/web-ocean) (MIT, licence jointe). Repris : spectre JONSWAP + Donelan-Banner, FFT radix-2 en mémoire de groupe, quadtree CDLOD, reflet du soleil par distribution des pentes. Ajouté : hauts-fonds, rouleaux, va-et-vient sur le sable, transparence au bord. Laissé de côté : ciel atmosphérique complet, carte d'écume persistante, moments de pente (LEAN).
  - WebGPU : FFT en compute, 3 cascades de 256² (PC) ou 2 de 128² (mobile).
  - WebGL2 : même simulation sur le processeur, 2 cascades de 64².
- **Joueur** : `three-player-controller` en vue subjective. Il raisonne en centimètres (échelle 0,01) et ses `setPlayerSpeed`/`setGravity` attendent aussi des centimètres. Ses commandes tactiles sont remplacées par `src/player/touch.ts`, car sa détection rate l'iPad.
- **Collisions** : maillages fusionnés confiés au contrôleur (`three-mesh-bvh`). Les rochers ont une version allégée.
- **Arbres** : `@dgreenheck/ez-tree`, chargé à part (4 Mo, textures incluses). Ses matériaux sont refaits en nœuds.
- **Aucun asset externe** : textures, rochers et épave sont générés au démarrage, avec des graines fixes.
- **Assemblage** : moyennes pondérées (la première pièce, le cœur, pèse plus), puis grandeurs émergentes par paire (cohésion, choc, contraste, levier), puis usages et effets.
- **Sauvegarde** : le sac seulement, dans `localStorage`. Les objets posés au sol ne sont pas conservés.

## Publication

`.github/workflows/pages.yml` teste chaque pull request et publie `main` sur GitHub Pages.
À activer une fois : Settings → Pages → Source : **GitHub Actions**. Sur un dépôt privé, Pages demande un abonnement GitHub payant.
WebGPU exige HTTPS ou `localhost` : par l'adresse IP du réseau local, un téléphone passe en WebGL2.

## Suite envisagée

Survie (chaleur, faim, nuit) ; usages réels des objets (trancher un tronc, allumer un feu, lier un radeau) ; rejoindre l'épave ; son ; objets posés sauvegardés ; écume persistante.
