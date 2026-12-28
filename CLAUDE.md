# Funn — Naufragé

Jeu de survie créatif et réaliste dans le navigateur, sur PC et mobile. Interface, commentaires et commits en français.

## Vision

- **Un naufragé, une île, l'aube.** Petite île rocheuse et brumeuse, jungle humide au cœur, mer agitée, épave au large. Réaliste, calme et inquiétant, jamais criard.
- **Comprendre plutôt que mémoriser.** Chaque matière a des propriétés et des règles calculent le résultat. Les créations utiles suivent une logique de rôles (manche, lame, lien, nappe…) : toute matière qui convient fait l'affaire.
- **Découvrir de proche en proche.** Le carnet est un arbre : une trouvaille fait naître le pressentiment des suivantes. Il donne un indice ; qui bloque peut y « réfléchir », et une pièce de plus se précise à chaque fois. Toujours un rôle, jamais une matière.
- **L'imprévu est juste.** Un mélange peut s'embraser, détoner, bourgeonner, résonner ou léviter. Toujours déterministe (même mélange, même effet), toujours annoncé par un présage, jamais expliqué d'avance.
- **Tout se fabrique.** Rien d'important n'est donné : le radeau demande des flotteurs, qui demandent des perches et des liens.
- **On se comprend par les mains.** Les habitants ne parlent pas : ils miment un manque, on y répond. La confiance se gagne en silence et se perd d'un geste ; jamais de marchand, de monnaie ni de quête écrite.
- **L'île se quitte.** Un but, jamais annoncé : l'épave donne le cap, la barre ne laisse passer qu'un radeau prêt.
- **La première île apprend, la seconde ouvre.** Trois jours de mer mènent à une île plus vaste (lagon, mangrove, rivière, plaine, volcan éteint, pierres gravées) où d'autres vivent. On n'emporte que ce que le radeau porte ; le reste attend, et l'on peut toujours revenir.
- **L'année tourne.** Quatre saisons sans fin (claire, rousse, brumes, pluies) : l'île change de visage et de rythme, jamais les règles. L'hiver retient, il n'arrête rien.
- **Rien ne s'achève.** Pas de dernière quête ni de générique : la seconde île change d'âge en âge selon ce qu'on lui offre, et invente toujours de nouvelles matières. Ne jamais écrire de fin.
- **Le feu transforme, la terre rend.** Une chaleur enfermée change la matière : la terre durcit, la pierre verte pleure du métal, le métal prend la forme du moule. Ce qui vit encore se sème.
- **Survie douce.** Froid et faim poussent à agir ; s'effondrer fait perdre du temps, jamais le sac ni les découvertes.
- **Tout se réutilise.** Un objet assemblé est une matière comme une autre.
- **Interface discrète.** Le monde d'abord, peu de texte.

## Commandes

```
npm run dev        # serveur local, accessible depuis un téléphone sur le même réseau (WebGL2, voir plus bas)
npm test           # règles d'assemblage, plans, ceinture, rangement, radeau, survie, abri, climat, saisons, pêche, houle, terrain, four, cultures, sac, démarche, prise de la main, ouvrages solides, vent, poids et flottaison, étoffes, jungle, élagage, départ, sauvegarde, grande île, marche et rencontre des habitants, village, pierres, croisements
npm run build      # typage puis build dans dist/
npm run preview    # sert dist/
```

Paramètres d'URL : `?q=pc|mobile` force la qualité, `?gl=1` force WebGL2. En développement seulement, `?ile=grande|epave` force l'île.
En développement, `window.funn` expose joueur, scène, objets et moteur de rendu.

## Règles à respecter

1. `src/craft/` n'importe jamais Three.js et `assemble.ts` et `plans.ts` ne nomment jamais une matière (des tests le vérifient). Un comportement nouveau se décrit par les propriétés, pas par un cas particulier.
2. Tout shader s'écrit en TSL et doit marcher sur WebGPU **et** WebGL2. Tester les deux. Pas de `onBeforeCompile` ni de GLSL : WebGPU les ignore sans erreur.
3. Le compute n'existe pas en WebGL2 : toute simulation GPU a besoin d'un repli.
4. Tout réglage qui dépend de la machine va dans `src/core/quality.ts`.
5. `heightAt()` (`src/world/terrain.ts`) est la seule source du relief : maillage, collisions, profondeur de l'eau, placement.
6. Ne pas ajouter de lumière en cours de partie (recompilation de tous les matériaux) : utiliser la réserve de `Effects.glow()`.
7. Avant de toucher au rendu, lire `.claude/skills/webgpu-threejs-tsl/`. Avant de modeler ou d'animer avec Blender, lire `.claude/skills/blender/`.
8. Donner un `instanceCount` à toute `InstancedBufferGeometry` dès sa création : il vaut l'infini par défaut, ce que WebGPU refuse et que WebGL2 tolère sans rien dire.
9. `sort.ts`, `belt.ts`, `kiln.ts` et `breed.ts` ne nomment pas non plus de matière (testé). Tout ce qui entre au sac en jeu passe par `Game.receive()`.
10. Une seule île est chargée à la fois. Changer d'île, c'est sauvegarder puis recharger la page (`leaveWith()`), jamais reconstruire le monde en place. `isle` (`src/world/isle.ts`) dit où l'on est ; ce qui n'existe que sur une île se décide à la construction.
11. Tout changement du format de sauvegarde passe par `parse()` (`src/survival/save.ts`), qui doit encore relire les parties plus anciennes (testé).

## Choix techniques

- **Rendu** : `WebGPURenderer` de Three.js, qui bascule seul en WebGL2. Imports depuis `three/webgpu` et `three/tsl`. Tons ACES. En qualité PC seulement : occlusion ambiante (GTAO à demi-résolution, appliquée à la lumière indirecte par `builtinAOContext`), bloom, étalonnage. La résolution baisse seule sous 45 FPS (`View.adapt`).
- **Lumière** : soleil fort et ambiance retenue, sinon les ombres longues disparaissent. Le sable a une carte normale + relief calculée au démarrage (`textures.ts`).
- **Calques** : `DETAIL` (`renderer.ts`) porte l'herbe, les buissons, les feuillages et le ciel ; la passe d'occlusion ne voit que le calque 0, avec une matière unique. La caméra d'ombre a ses propres calques, à garder. `tex.height` porte aussi l'herbe (V) et l'ombre au pied des rochers et troncs (B, `rootShade()`).
- **Démarrage** : relevé du relief et textures calculés dans des fils séparés (`generate.ts`, repli sur place), arbres chargés en parallèle, étapes annoncées sur le bouton. `warmUp()` dessine une image sans élagage, avec toutes les matières : les compilations ont lieu avant l'entrée en jeu.
- **Deux îles** : `isle.ts` tient l'île en cours (taille, brume, barre, sens du départ), lue dans la sauvegarde au chargement et transmise aux fils de calcul (`setIsle()`). `terrain.ts` porte la première ; `grande.ts` le relief de la seconde, sans Three.js, avec ses lieux (`LAGOON`, `MANGROVE`, `VOLCANO`, `RUINS`, `HEARTH`, `SIGHTS`). Des tests vérifient que la passe laisse sortir le radeau et que tout s'atteint à pied, rivière par le gué. Densités et maillages suivent `WORLD_SIZE`.
  - `calm()` : eau abritée, écrite en négatif dans le canal V de `tex.height` ; `ocean.ts` y couche la houle et éclaircit l'eau, `Ocean.surface()` suit la même règle.
  - `traces.ts` : ce que d'autres ont laissé. Pierres levées dont la gravure luit la nuit, foyer tiède et sa fumée, séchoir. L'appentis est un ouvrage ordinaire posé par `Camp.scenery()` : on s'y cogne, on ne le démonte pas. `CLEARED` tient les arbres à distance.
- **Zones** (`src/world/zones.ts`) : sol en 64 tuiles (196 sur la grande île) à 3 finesses (jupes contre les fentes), rochers à finesse variable, herbe, buissons et galets semés par cellules de 10 m à l'approche, sous un budget de temps par image. Tuiles, rochers et cellules hors champ ne sont pas dessinés, ni ce que cache une colline (`sight.ts`, réexaminé tous les mètres, jamais pour ce qui est assez proche pour porter une ombre visible). `meadow()` donne la densité d'herbe, lue aussi par le sol. Les rochers lointains d'un même secteur (`SECTOR`) ne forment qu'un maillage (`addBoulders`). Distances dans `quality.ts` ; objets et ombres lointains coupés dans `items.ts`. Le maillage de `groundMesh` ne sert qu'aux collisions.
- **Jungle** : `jungle()` (`terrain.ts`) donne sa densité, lue par les arbres, le sous-bois, le sol (`tex.height`, canal A), les animaux et le son. Les pins et la plage restent, des clairières permettent de bâtir (testé).
  - `forest.ts` : trois espèces (cinq avec le bambou et le palétuvier) modelées à trois finesses, un seul matériau, un appel de dessin par espèce et par finesse. Chaque arbre est trié un par un à chaque image (champ, distance, relief), du plus proche au plus lointain. `plantJungle()` place les troncs, pins compris (les premiers) : c'est elle qui sert aux collisions, au bûcheronnage et à `roomAt()`. Aucun arbre ne pousse sur un ouvrage sauvegardé.
  - `foliage.ts` : `Sculpt` assemble tubes et lames ; atlas `feuillage` de six cases (`LEAF`), préparé par `tools/feuillage.py`. `crown()` compose une cime en plusieurs masses, chacune ombrée autour de son cœur (`Frond.heart`) ; de loin, les cases `houppe` et `cime` (petits bouquets) remplacent `bouquet`, sinon les feuilles paraissent géantes. Attribut `limb` : souplesse, ombre propre, feuille ou écorce, teinte sèche. Le sous-bois (`undergrowth` dans `zones.ts`) partage cette matière.
  - `filtered` (`materials.ts`) : lumière verte sous les feuilles, sans quoi l'ombre y est noire.
  - Feuilles et herbes en `MeshPhysicalNodeMaterial` à `specularIntensity` très basse : l'éclat rasant du modèle standard les blanchit à contre-jour.
- **Herbes et débris** (`herbs.ts`, `crop.ts`) : cartes croisées tirées de vraies plantes (`herbes.*.webp`, huit cases, `tools/herbes.py`) : gazon, folle, épis, jonc, fleurs, feuilles larges, débris au sol. `herbCrop()` mêle les espèces selon le lieu ; les brins modelés de `zones.ts` ne restent qu'à moins de `bladeRange` mètres.
- **Sols** : les photos sont réunies en images à couches (`tex.soil`, `tex.reef`, lues par `.depth(i)`), car une matière ne peut lire que seize images en WebGPU. Ajouter un sol : une ligne dans `SOILS` ou `REEFS`, pas une image de plus.
- **Roche** (`rockLayers`) : une vraie paroi fracturée lue à deux échelles (une seule sur mobile), plus le grain d'une vraie roche à lichens, et de près (moins de 11 m) les pores de la même photo, resserrés. Le bruit ne fait que varier la teinte : un motif calculé qui porte la forme donne un effet de dessin. Les blocs sont scannés (`rocher1` à `rocher4`, forme seule, 22 Ko chacun), ramenés à trois finesses par `meshoptimizer` au démarrage ; sans eux, `rockGeometry()`. Des affleurements percent les pentes trop raides pour y marcher (`steepAround()` : jamais sur un passage) ; `clearOfRock()` pose sur la pierre qui se réveillerait dedans ; le maillage du sol, à un mètre par point, ne peut pas porter ces cassures.
- **Nuages** (`clouds.ts`) : cumulus en volume, parcourus pas à pas dans une image du ciel entier, une bande par image du jeu (`cloudBands`). Le ciel, l'eau et l'ambiance lisent cette image. Le dôme qui sert à l'ambiance renvoie sous l'horizon une clarté chaude, celle du sol, et son bleu est retenu : sinon tout ce qui est à l'ombre vire au bleu.
- **Image finale** (`renderer.ts`, qualité PC) : rayons de lumière à demi-résolution, qui lisent la carte d'ombre du soleil (`View.shafts`), netteté, léger contraste.
- **Vent** : un seul pour toute l'île. Règles dans `wind.ts` (sans Three.js, testé) : cap et force d'après `days`, rafales qui avancent sur le sol. `gusts.ts` donne la même formule aux shaders (`gustAt()`, `blown()`), avec les mêmes nombres (`GUSTS`). Tout ce qui bouge à l'air le lit : herbes, arbres, flammes, fumée, pluie, nuages, tissus, voiles, son. Ne jamais recréer un vent local.
- **Poids** (`motion.ts`, sans Three.js, testé) : `bodyOf()` déduit densité et prise au vent des propriétés, sans nommer de matière. `fall()` : gravité et air ; `swim()` : poussée de l'eau, dérive vers la rive. `Game.toss()` lâche tout objet lancé, posé ou tombé d'un arbre ; `Game.fly()` le mène jusqu'au repos. Ce qui flotte s'échoue, ce qui coule se reprend en eau peu profonde, sinon le ressac le ramène. Ce qui est encore en l'air est sauvegardé là où il finira.
- **Océan** (`src/ocean/`) : adapté de [web-ocean](https://github.com/Noniv/web-ocean) (MIT, licence jointe). Repris : spectre JONSWAP + Donelan-Banner, FFT radix-2 en mémoire de groupe, quadtree CDLOD, reflet du soleil par distribution des pentes. Ajouté : hauts-fonds, rouleaux, va-et-vient sur le sable, transparence au bord. Laissé de côté : ciel atmosphérique complet, carte d'écume persistante, moments de pente (LEAN).
  - WebGPU : FFT en compute, 3 cascades de 256² (PC) ou 2 de 128² (mobile).
  - WebGL2 : même simulation sur le processeur, 2 cascades de 64².
- **Joueur** : `three-player-controller` en vue subjective. Il raisonne en centimètres (échelle 0,01) et ses `setPlayerSpeed`/`setGravity` attendent aussi des centimètres. Ses commandes tactiles sont remplacées par `src/player/touch.ts`, car sa détection rate l'iPad. Pas de bouton de saut au tactile : rien ne le demande pour le moment (Espace au clavier).
- **Écran** (`src/ui/screen.ts`) : bouton « Plein écran » (touche P), qui verrouille le paysage sur Android. iOS ignore ce verrou et Safari sur iPhone refuse le plein écran : là, le jeu s'installe sur l'écran d'accueil (`public/manifest.webmanifest`). Toute mise à la taille passe par `onResize()`.
- **Collisions** : maillages fusionnés confiés au contrôleur (`three-mesh-bvh`). Les rochers ont une version allégée.
  - `solids.ts` (sans Three.js) : fuseaux et planches orientées décrivent tentes, murs, meubles et habitants. Le joueur (`Camp.block()`), les bêtes, les marcheurs et les objets lancés s'y heurtent ; ceux-ci rebondissent et roulent selon leur dureté (`Game.fly()`). Un ouvrage nouveau a ses solides dans `Camp.solids()`.
- **Arbres** : `@dgreenheck/ez-tree`, chargé à part. Le build vide ses 4 Mo de textures (`vite.config.ts`) : écorce et branches sont les nôtres. Les normales du feuillage sont celles du houppier entier, le cœur est assombri.
- **Lumière** (`materials.ts`) : `throughLight()` éclaire les feuilles à contre-jour, `caustics()` fait danser la lumière au fond de l'eau.
- **Feu** (`effects.ts`) : bûches et braises (`hearthGeometry()`), langues de flamme en fondu normal, pas additif, pour rester visibles de jour.
- **Traces de pas** (`src/world/tracks.ts`) : empreintes instanciées, une réserve fixe (`q.tracks`), effacées en 90 s, seulement sur le sable sec.
- **Photos et modèles scannés** (`src/assets/`, toutes CC0 ; sources dans `CREDITS.md`) : préparés par `tools/matieres.py`, `tools/feuillage.py` et `tools/modeles.py`, à relancer plutôt que de retoucher les fichiers. Ajouter une photo : une ligne dans `MATTERS`, une dans `PHOTOS` (`textures.ts`), une dans `CREDITS.md`.
  - Une photo est ramenée à une moyenne neutre et **module** une teinte (`gain()`) : la palette reste décidée par le shader. `.c` couleur, `.d` normale (RV) et relief (B).
  - Deux tailles, 1024 et 512, selon `photoSize`. Sans son relief photographié, la roche a l'air dessinée : il est chargé aussi sur mobile.
  - Herbe et mousse sont projetées sur trois axes, sinon elles s'étirent sur les pentes. Une projection sur deux axes avec dérivées explicites a été essayée : plus lente.
  - `drape()` donne des coordonnées en mètres dans le sens de la pente : chaume, torchis, toile.
  - Un fichier qui manque n'empêche pas de jouer (gris neutre, forme calculée). Garder ce repli.
  - Poids au démarrage : environ 8,4 Mo sur PC, 3 Mo sur mobile. À surveiller.
- **Le reste est calculé** au démarrage, avec des graines fixes : mer, ciel, relief, rochers, épave, herbe, animaux.
- **Assemblage** : moyennes pondérées (la première pièce, le cœur, pèse plus), puis grandeurs émergentes par paire (cohésion, choc, contraste, levier), puis usages et effets.
- **Arbre des créations** (`src/craft/plans.ts`) : un plan est une liste de rôles, un rôle un test sur les propriétés. Un plan reconnu fixe nom et silhouette, et annule l'effet imprévu sauf si une pièce est instable. Ajouter une création : le plan, son nœud dans `BRANCHES`, sa silhouette dans `Items.shape()`. `or` donne une seconde recette. Une pièce d'ouvrage (`PIECES`) ne tient plus aucun rôle générique : un toit ne redevient pas une nappe.
- **Rôles expliqués** : `ROLE_INFO` les nomme, `rolesOf()` les affiche dans le sac, `formula()` détaille une création dans le carnet, seulement une fois trouvée.
- **Indices** : `ponder()` éclaire un pressentiment pas à pas (rôle, sens, où chercher si le sac n'en a pas) ; un geste ou un lieu, sans plan, a une aide écrite (`aid`), qui doit rester vraie. À l'atelier, `begins()` signale un début d'idée pressentie, et « Les pièces s'accordent » un plan complet. Chaque découverte a l'un ou l'autre (testé).
- **Carnet et atelier** (`ui/bench.ts`) : catégories et trouvailles se déplient (`fold()`), ce qui est inconnu ne fait qu'une ligne ; l'atelier tient sur une rangée pour laisser la hauteur aux matières. À vérifier téléphone debout et couché.
- **Abri évolutif** : règles dans `src/craft/shelter.ts` (sans Three.js), image dans `src/world/camp.ts`. Trois appuis : `roche` (un toit adossé, `Game.wallAhead()` cherche la paroi), `tente`, `cabane` (ossature). On y pose toit, murs, litière et, sur une cabane, une porte ; une meilleure pièce remplace la moins bonne, qui est rendue. Chaque mur retient son côté (`Part.side`), choisi selon le regard. `shelterState()` donne la part de froid qui passe, porte ouverte ou fermée (`Structure.ajar`). On démonte la pièce regardée (`Camp.aimed()`), mains vides ou quand rien d'autre n'est à faire. `Camp.place()` convertit les anciennes sauvegardes. Les murs repoussent le joueur par calcul (`Camp.block()`), hors du contrôleur. `Zones.setBare()` arrache herbe et galets sous les ouvrages.
- **Four** : règles dans `src/craft/kiln.ts` (sans Three.js). `bake()` dit ce que la chaleur enfermée fait d'une pièce, ou rien ; `FIRING` la durée d'une fournée, `OVEN_ROOM` sa taille. La fournée (`Structure.batch`) se calcule d'après `days` : rien ne tourne, le feu peut s'éteindre entre-temps. Le feu y est à l'abri de la pluie.
  - `Matter.keeps` : ce qu'un objet rend une fois servi (le pot d'un potage, la lame pressée dans un moule, le moule d'une coulée). `Plan.keeps` dit quel rôle est rendu. À rendre partout où l'objet est consommé (manger, verser, défourner, traverser).
  - `Matter.melts` : le métal qu'une pierre contient. La pierre verte ne se trouve qu'autour du volcan ; le fer de l'épave se coule aussi, dès la première île.
- **Cultures** : règles dans `src/survival/garden.ts`, image dans `src/world/plot.ts`. Une parcelle est un ouvrage (`Structure.crop`) ; `growth()` se déduit de `days`, de la pluie et des arrosages, `sprouts()` et `yieldOf()` des propriétés. La silhouette aussi : souple, elle grimpe ; dure, elle fait racine ; sinon elle buissonne. Redessinée par paliers, une parcelle à la fois. `freshAt()` (`terrain.ts`) distingue la rivière du lagon.
- **Formes du four** (`src/world/pottery.ts`) : poteries, moule, lame et voûte calculés. Leurs matières (`Items.works`) sont créées au démarrage et montrées à `warmUp()`.
- **Coffre** : une structure avec son propre `Bag` (`Structure.stash`), sauvegardé avec le camp. Touche E pour l'ouvrir : page « Coffre » du panneau ; tant qu'il est ouvert, le carnet y puise aussi. Il ne se démonte que vide.
- **Mains vides** : bouton « Ranger », touche X, ou la case de l'objet tenu. Ramasser ne remplit plus une main vidée exprès (`Game.free`).
- **Gestes** (`Game.findGesture()`) : un seul geste proposé à la fois, déduit de l'objet tenu et de ce qui est devant le joueur ; à défaut, `suggest()` propose de prendre ce qui servirait ici. Le geste ne fait effet qu'au contact (`Move.hit` dans `hand.ts`), pas à l'appui.
- **Main** (`src/player/hand.ts`) : attachée à la caméra, un mouvement par geste (`MOVES`), une prise par outil (`GRIPS`) : point du manche, axe, tranchant, côté du coude. `grasp()` mesure la pièce qui passe dans la main et aligne le poing sur son axe ; sans prise déclarée, la forme décide (long, plat, ramassé). L'avant-bras vise le coude : garder l'axe assez loin de sa direction, sinon le poignet casse.
  - `handRig.ts` : bras articulé (`bras/`, 160 Ko, plus ses deux images), façonné par `tools/bras.py`. `close(rayon)` plie chaque phalange jusqu'au contact, puis cherche la place du pouce ; une nappe se pince (`sheet`). Les points sont déplacés sur le processeur, seulement pendant que la main s'ouvre ou se ferme : aucun matériau de plus.
  - `skin.ts` : la matière de la peau, d'après les images de `tools/bras.py` (couleur ; normale et creux). Tendons, veines, plis et poils se règlent là-bas. À juger à pleine résolution.
  - Sans le modèle, l'objet tenu s'affiche seul.
- **Démarche** (`src/player/gait.ts`, sans Three.js) : pas, balancement et flexion des genoux. La caméra bouge par `Player.nod()` seulement ; rien si `prefers-reduced-motion`.
- **Particules** (`src/world/particles.ts`) : copeaux, étincelles, embruns, sable, fumée, escarbilles ; une réserve, un appel de dessin.
- **Sac et ceinture** : `sort.ts` range par famille d'après les propriétés, `belt.ts` tient 5 emplacements (les outils y vont d'eux-mêmes), `gather()` réunit les pièces d'une création déjà trouvée. Un mélange qui ne suit aucun plan demande confirmation avant de consommer les pièces, sans dire ce qu'il donnera. Affichage dans `ui/bench.ts` et `ui/beltBar.ts` ; `ui/thumbs.ts` photographie chaque objet avec le moteur du jeu, une image à la fois.
- **Radeau** : règles dans `src/craft/raft.ts`, mouvement dans `src/world/raft.ts`. `src/ocean/probe.ts` calcule la hauteur des vagues sur le processeur, à partir du même spectre que la surface dessinée ; les coefficients de hauts-fonds sont partagés avec le shader.
  - `paceUnder()` : les voiles poussent plus au vent arrière, sans jamais arrêter le radeau vent debout. La toile se gonfle du côté du vent apparent.
  - La proue (z local) tourne dans le sens de la marche ; l'assiette se lit donc dans le repère du radeau (`YXZ`). Tenir une rame à bord suffit : le bras rame tant qu'on avance.
  - `raftSpot()` dit où va une pièce : place libre, ou pièce moins bonne à remplacer, qui est rendue. Loin du radeau, le geste indique où il est.
  - **Charge** : `load` (`raft.ts`) dit ce que le radeau porte, selon ses flotteurs ; un flotteur creux (bambou) porte bien plus.
  - **Traversée** : règles et récit dans `src/survival/voyage.ts`. À `isle.bar` mètres du centre, `obstacle()` donne la première raison du refus (gouvernail, voile, passage, vivres, charge, temps), dite une fois par tentative ; sinon `Game.leave()`. On sort par le couchant à l'aller, par le levant au retour. L'écran de traversée est en CSS seul (`#end`), son texte vient de `voyage.ts` ; « Faire demi-tour » ramène le radeau sans rien perdre. `crossTo()` avance de trois jours et rend l'aube.
- **Nasse** : posée en eau peu profonde, elle prend seule (`Camp.caught()`, au plus trois prises), calculé d'après `days` : rien ne tourne entre-temps.
- **Pêche** : règles dans `src/survival/fishing.ts` (attente, frémissement, plongée du bouchon), image dans `src/world/tackle.ts`. Le bouton change de texte et un son prévient : jouable sans voir le bouchon.
- **Épave** (`src/world/wreck.ts`) : `deckAt()` donne la hauteur du pont incliné, relayée par `Items.groundAt()`. Le joueur y tient par `Player.climb()` ; un maillage simplifié, jamais dessiné, sert aux collisions. Les fouilles (`LOOT` dans `game.ts`) ne se font qu'une fois. Les pages du journal donnent des indices vrais, vérifiés par un test.
- **Animaux** (`src/world/animals.ts`) : géométrie et mouvements générés ; `lives()` borne leur milieu. Un maillage par bête, articulé dans le vertex shader : attribut `joint` (pivot, membre) et `userData.pose`. Crabes, lapins et râles se chassent ; les lézards (`tiny`) non. Les volées (`Flock`) changent d'arbre quand on approche. Le butin tombe après la chute (`FALL`).
- **Habitants** (`src/world/people.ts`) : six adultes façonnés par `tools/personnage.py` à partir des données CC0 de MakeHuman (jamais son code, AGPL) : corps, squelette réduit, vêtements tombés par simulation, cheveux en rubans. `PEOPLE` y décrit chacun, `STYLE` ses cheveux, sa barbe, son châle. Un fichier de 470 à 730 Ko par personne ; quatre maillages (`peau`, `tissu`, `cheveux`, `oeil`) sur un même squelette ; `_mask` porte les zones de couleur et l'ombre propre. La peau cachée par les vêtements est retirée du fichier. Les trois du foyer se chargent sur la grande île seulement ; les trois du village, quand un grenier est debout. Sans les fichiers, l'île se joue sans eux.
  - Peau et cheveux (`flesh.ts`) : `SkinMaterial` lit deux images par sexe et un grain (`tools/peau.py`, d'après une planche de référence qui n'est pas dans le dépôt ; `reperes.json` y place visage et membres) ; `HairMaterial` lit une nappe de brins (`tools/meches.py`). Les visages suivent la planche (`alike`, `carved` dans `personnage.py`).
  - `sway.ts` (sans Three.js) : pans du pagne et cheveux longs, en files de points qui pèsent, prennent le vent et contournent les jambes. Rien si la personne est loin.
  - Matières calculées ici, créées avant `warmUp()`. Cheveux et yeux sur le calque `DETAIL` : l'occlusion verrait les mèches comme des planches.
  - De loin (`folkRange`), `meshoptimizer` donne au chargement un second ordre de triangles, trois fois plus court, sur les mêmes points. Un regroupement par cases a été essayé : il trouait les vêtements.
  - `Person.update()` : souffle, appui, clignement, regard (les yeux d'abord, la tête ensuite, dans un angle limité), marche, geste, objet tenu à gauche (`carry()`).
  - `stride.ts` (sans Three.js) : les pieds sont posés au sol et la jambe s'en déduit ; un test suit les vrais os pour qu'aucun pied ne glisse. `steer.ts` : `findWay()` cherche un chemin autour de ce qui ne bouge pas, avec une marge ; `Route` le suit et évite à vue le reste. Renonce après 6 s sans progrès.
  - `signs.ts` : les gestes, une pose de bras par signe. Paume ouverte vers l'autre pour saluer, vers le haut pour donner.
- **Rencontre** : règles dans `src/survival/meeting.ts` (sans Three.js), mise en scène dans `src/world/folk.ts`.
  - Trois temps, selon la confiance : `guet` (le pêcheur observe de loin ; troc muet sur la pierre plate, `SLAB` dans `traces.ts`), `accueil` (les trois autour du feu ; saluer, tendre), `amitie`. Un objet qui vole vers eux les fait fuir et coûte cher.
  - Un manque est un rôle, mimé, jamais une matière nommée. Une parure est toujours acceptée ; ce qui est instable, jamais.
  - Personne n'apparaît ni ne disparaît sous les yeux du joueur. `FURNITURE` dit ce que l'on contourne autour du foyer : à tenir à jour avec ce que `traces.ts` y pose.
  - Sauvé dans `lands.grande.folk` (`Bond`).
- **Village** : règles dans `src/survival/village.ts` (sans Three.js), ouvrages dans `src/world/steading.ts`, mise en scène dans `src/world/hamlet.ts`. `company.ts` porte ce que les gens du foyer et ceux du village ont en commun (marcher, s'éviter, se montrer hors de vue).
  - Le grenier en est le cœur : seuls comptent les ouvrages à moins de `REACH` mètres. Quelqu'un vient s'il y a un lit de plus (`shelterBeds()`), quatre vivres par personne, et sa raison à lui (`CALLS`) : ponton pour le passeur, semis pour la semeuse, tous deux amis du foyer ; établi pour le charpentier, naufragé, qui n'attend personne.
  - `advance()` calcule leur travail d'après `days`, par pas : pêche, semis et récolte, claies et murs. Trois fois moins vite quand on est au loin, moins encore si le grenier est vide. Rien n'est jamais détruit, personne ne part.
  - Grenier et établi sont des coffres (`Structure.stash`) dont les premières réserves se voient ; `stores()` dit ce que le grenier accepte. `SHELVES` (`ui/bench.ts`) leur donne leurs mots.
  - Ponton : `Camp.deckAt()` donne sa hauteur, rampe comprise, relayée à `Items.groundAt()`, `Person.floor` et `Player.planks`. C'est le seul maillage ajouté au contrôleur en cours de partie (`Player.setDecks()`).
  - Les ouvrages se bâtissent partout ; on ne vient s'installer que sur la grande île. Sauvé dans `lands.grande.village`.
- **Cercle de pierres** : règles dans `src/survival/stones.ts` (sans Three.js), mise en scène dans `src/world/awakening.ts`. C'est le moteur de l'évolution sans fin.
  - `callsOf(âge)` : trois pierres appellent chacune une qualité (une ou deux propriétés, trois plus tard), tirée d'un vrai mélange : une réponse existe toujours (testé sur douze âges). `leeway()` resserre l'écart admis. Un appel sans réponse change au bout de deux jours.
  - Paume sur la pierre : `murmur()` dit ce qu'elle attend. Objet en main : sa gravure rougeoie selon l'accord (`hear()`), et un refus dit ce qui cloche, sans rien prendre.
  - Chaque offrande est un don, la propriété la plus saillante de l'objet (`salient()`). `force()` va de 0 à 1 et décroît d'un cinquième à chaque âge (`FADE`) : l'île penche, elle ne se remplit jamais.
  - Effets : dureté, filons et coups plus forts ; feu, volcan qui fume, nuits moins froides ; souplesse, mer qui luit, pêche ; vivant, floraison, pousse et repousse ; instabilité, aurore, croisements plus surprenants.
  - `awake.ts` : uniforms lus par le ciel, la mer, le sol et les pierres (`force`, `hue`, `seatState`) ; il n'importe aucun autre module du monde, pour éviter les cycles. `ageHue()` donne une teinte par âge, sans rose ni rouge. Tout est dans les shaders dès le départ : aucun matériau ni lumière en cours de partie.
  - `bloom.ts` : fleurs instanciées, placées une fois ; chacune s'ouvre quand le vivant dépasse son seuil, du cercle vers la plage.
  - Sauvé dans `lands.grande.waking`. Rien de tout cela n'existe sur la première île.
- **Variétés** (`src/craft/breed.ts`, sans nom de matière) : une matière aux propriétés déplacées, clé `racine~…`, nom accordé d'après ce qui la distingue. `cross()` croise deux semis voisins (`mingle()`, à moins de `DRIFT` mètres), `reap()` rend moitié plante, moitié enfant ; `Circle.strain()` fait dériver une matière sauvage sur trois à chaque âge (`Items.wild`, hors de vue). Même union, même enfant.
  - Leur teinte vient de `kinOf()`, lue objet par objet (`onObjectUpdate`) sur les matériaux partagés : aucun matériau de plus.
- **Essaims** (`src/world/swarms.ts`) : papillons, lucioles, poissons, entièrement dans le vertex shader. Papillons et lucioles suivent le joueur dans un carré qui se referme sur lui-même. 
- **Temps et météo** (`src/survival/climate.ts`, sans Three.js) : tout découle de `days`, seul nombre sauvegardé. Cycle de 20 min, dont 64 % de jour ; dépressions déterministes, toujours annoncées par les nuages. Froid de la nuit et de la pluie dans `chill` ; un toit (`abri`) protège le joueur et le feu.
- **Ciel** (`src/world/sky.ts`) : table `HOURS` de teintes par hauteur de soleil, interpolée dans des uniforms. Une seule lumière directionnelle, soleil puis lune ; elle change de direction à `HANDOVER`, où son éclat est nul. L'ambiance est recalculée dans la même texture quand le soleil a bougé de `skyStep`. Three ne rafraîchit un matériau sans nœud que si `environmentIntensity` change : `SkyCycle` la fait varier d'un écart infime, ne pas l'enlever.
- **Saisons** : règles dans `src/survival/seasons.ts` (sans Three.js, testé), image dans `src/world/year.ts`.
  - `yearAt(days)` donne la part de chacune (cinq jours, fondues en un peu plus d'un jour) ; la claire est l'aspect et l'équilibre d'origine, et ouvre la partie. Une traversée en change presque.
  - Ce qui en dépend : hauteur du soleil (`sunShare`), dépressions (`calmDays`), froid (`bite`), pousse et repousse (`vigour`), récolte (`bounty`), pêche (`shoals`, `gloom`), bêtes dehors (`ASTIR`, qui ne partent ni ne reviennent jamais à vue), insectes et chants.
  - `year.ts` : uniforms lus par tous les végétaux, le sol et le ciel. `grassy()` teinte une herbe touffe après touffe, `leafy()` et `leafing()` font tourner puis s'éclaircir près d'un arbre sur deux (jamais palmes, frondes ni palétuviers : `evergreen()`), `rime()` et `frost` posent la gelée blanche, qui fond en milieu de matinée. Aucun matériau de plus. Toute plante nouvelle doit y passer.
  - Une phrase au passage (`TURNS`), une ligne en tête du carnet (`almanac()`). Rien d'autre ne l'annonce.
- **Pluie** (`src/world/rain.ts`) : traits calculés dans le vertex shader. `soaked` et `windForce` (`materials.ts`) mouillent le sol et forcent le vent.
- **Son** (`src/audio/sound.ts`) : tout est synthétisé (Web Audio). `update` règle les nappes, `play` et `step` les sons brefs ; volume réglé pour que les pas passent au-dessus du ressac. Touche M ou bouton « Son », choix gardé dans `funn.sound`.
- **Sauvegarde** (`src/survival/save.ts`, testé) : `localStorage`, clés `funn.bag` (sac) et `funn.state`. Ce qui suit le joueur est au premier niveau (jauges, heure, découvertes, radeau, ceinture, objet tenu, fouilles) ; ce qui reste sur place est rangé par île dans `lands` (ouvrages, 120 derniers objets au sol, lieu de réveil, position). Les feux ne sont pas gardés. Un élément illisible est ignoré sans emporter les autres.
  - L'accueil (`src/ui/keep.ts`) permet de garder une copie dans un fichier, d'en reprendre une, ou de tout recommencer (second appui).

## Publication

`.github/workflows/pages.yml` teste chaque pull request et publie `main` sur GitHub Pages.
À activer une fois : Settings → Pages → Source : **GitHub Actions**. Sur un dépôt privé, Pages demande un abonnement GitHub payant.
WebGPU exige HTTPS ou `localhost` : par l'adresse IP du réseau local, un téléphone passe en WebGL2.

## Suite envisagée

Toujours sans fin : habitants qui changent avec les âges, bêtes qui varient elles aussi. Aussi : usure des outils, écume persistante.
