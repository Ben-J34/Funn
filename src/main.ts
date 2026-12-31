import * as THREE from 'three/webgpu';
import { assemble } from './craft/assemble';
import { BASES } from './craft/matter';
import { lean } from './core/lean';
import { sparing } from './core/sparing';
import { Rhythm, TEMPO_KEY, readTempo } from './core/rhythm';
import { isTouch, pickQuality } from './core/quality';
import { CAST, DETAIL, createView, smoothShadow } from './core/renderer';
import { Game, builtPlaces, savedPlace } from './game';
import { Ocean } from './ocean/ocean';
import { Hand } from './player/hand';
import { Player } from './player/player';
import { bindTaps, bindTouch } from './player/touch';
import { Hud } from './ui/hud';
import { offerCopies } from './ui/keep';
import { settingsPage } from './ui/settings';
import { bindFullscreen, onResize, resumeFullscreen } from './ui/screen';
import { Thumbs } from './ui/thumbs';
import { Sound } from './audio/sound';
import { Climate } from './survival/climate';
import { ASTIR } from './survival/seasons';
import { load, read } from './survival/save';
import { landfall } from './survival/voyage';
import { HEARTH } from './world/grande';
import { isle } from './world/isle';
import { reserved } from './world/large';
import { createRelic } from './world/relics';
import { Folk } from './world/folk';
import { Contact, type Foot } from './world/contact';
import { Person, loadPeople } from './world/people';
import { FOLK } from './survival/meeting';
import { CLEARED, createTraces, hearthSolids } from './world/traces';
import { Rain } from './world/rain';
import { drawAll } from './world/drawn';
import { createSpires } from './world/spires';
import { HairMaterial, SkinMaterial } from './world/flesh';
import { SkyCycle, createSky, daylight, fogDensity, sunColor, sunDir } from './world/sky';
import { Casting, followSun, frameSun } from './world/sunshade';
import { finishAll } from './world/surface';
import { setDrift } from './ui/drift';
import { WORLD_SIZE, heightAt, settleSpring, shoreZ } from './world/terrain';
import { createSpring } from './world/spring';
import { shareWind } from './world/gusts';
import { rockMaterial, soaked, terrainMaterial, woodMaterial } from './world/materials';
import { wind } from './world/wind';
import { Animals } from './world/animals';
import { Camp } from './world/camp';
import { Settlers } from './world/hamlet';
import { quayDeck } from './world/quay';
import { jettyDeck } from './world/steading';
import { Effects } from './world/effects';
import { Items } from './world/items';
import { loadModels } from './world/models';
import { packing } from './world/pack';
import { createStrand } from './world/strand';
import { Swarms } from './world/swarms';
import { turnYear } from './world/year';
import { Raft } from './world/raft';
import { Tackle } from './world/tackle';
import { createDeadwood, fallenWood, harden } from './world/deadwood';
import { Forest, plantJungle } from './world/forest';
import { createTrees, loadTrees } from './world/plants';
import { clearOfRock, createRocks, rockGeometry } from './world/rocks';
import { createDebris, createWreck } from './world/wreck';
import { forgeTextures, rootShade } from './world/textures';
import { sprig } from './world/plot';
import { Awakening } from './world/awakening';
import { Arrivals } from './world/arrivals';
import { Veins } from './world/veins';
import { Circle } from './survival/stones';
import { Ground, Zones, groundMesh } from './world/zones';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const start = document.getElementById('start') as HTMLButtonElement;

/** Annonce une étape et laisse le navigateur l'afficher : la page ne se fige jamais longtemps. */
async function step(name: string, done: number): Promise<void> {
  start.textContent = `${name}…`;
  start.style.setProperty('--p', String(done));
  await new Promise((r) => setTimeout(r));
}

setDrift(document.getElementById('intro')!);

async function boot(): Promise<void> {
  const q = pickQuality(), first = isle.id === 'epave', home = isle.id === 'grande';
  if (q.drawn) drawAll(SkinMaterial, HairMaterial);
  // Une île plus grande garde des mailles de même taille.
  const segments = (q.terrainSegments * isle.size) / 240;
  // Le plus long part en premier, en parallèle : calculs dans des fils séparés, arbres par le réseau.
  const forge = forgeTextures(q.textureSize, segments, q.photoSize, q.post, q.drawn);
  const wood = first ? loadTrees() : null;
  const scans = loadModels(q.photoSize);
  wood?.catch(() => {}); // l'échec est traité là où l'on s'en sert
  const view = await createView(canvas, q);
  const { renderer } = view;
  const sound = new Sound();
  const climate = new Climate();
  const rhythm = new Rhythm(readTempo(read(TEMPO_KEY), isTouch)), refit = () => view.finest(rhythm.finest);
  refit();
  const hud = new Hud(view.backend, sound, rhythm, view.adapt);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.08, 1200);
  camera.layers.enable(DETAIL);
  const { tex } = forge;
  const folkFiles = !home ? null : loadPeople([...FOLK], tex, q.folkRange);
  await step('Le jour se lève', 0.1);

  const sky = createSky(tex, q);
  sky.dome.layers.set(DETAIL);
  scene.add(sky.dome);
  scene.fogNode = sky.fogNode;

  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  frameSun(sun, q.shadowSize);
  sun.shadow.filterNode = smoothShadow(q.shadowSize, q.post);
  // Ses propres calques : sinon elle prendrait ceux de la passe d'occlusion, qui ignore l'herbe.
  sun.shadow.camera.layers.enable(DETAIL);
  sun.shadow.camera.layers.enable(CAST);
  const casting = new Casting();
  sun.shadow.autoUpdate = q.shadowEvery === 1;
  scene.add(sun, sun.target);
  view.shafts = { light: sun, dir: sunDir, tint: sunColor, haze: fogDensity };
  const cycle = new SkyCycle(renderer, scene, sky.bakeScene, sky.clouds, sun, q.skyStep);
  cycle.onLightning = (far) => sound.thunder(far);
  const rain = new Rain(q);
  scene.add(rain.mesh);

  await step('La mer se retire', 0.2);
  await step('Les vagues rejettent des débris', 0.35);
  const debris = first ? createDebris(woodMaterial(tex, 0x5b4c3e, 0.4)) : null;
  const models = await scans, rocks = await createRocks(q, rockMaterial(tex), models.rochers), strand = createStrand(q, models);
  const wreck = first ? createWreck(woodMaterial(tex, 0x2c2622, 0.6)) : null;
  scene.add(strand.group, ...(debris && wreck ? [debris, wreck.group] : []));
  if (q.drawn) scene.add(createSpires(tex, isle));
  await step('Le sol se dessine', 0.45);
  const ground = new Ground(await forge.ground, segments);
  const soil = groundMesh(ground);
  const zones = new Zones(q, ground, soil, terrainMaterial(tex), { geometry: rockGeometry(5, 1), material: rockMaterial(tex) }, tex);
  zones.addBoulders(rocks.boulders, q.lodRange);
  scene.add(zones.group);
  await step(first ? 'Les pins poussent' : 'La jungle se referme', 0.55);
  // Sur une île lointaine, on choisit d'abord où sourd l'eau : rien n'y pousse.
  const kept = home ? CLEARED : isle.far ? reserved() : [];
  const trees = wood ? createTrees(q, tex, await wood) : null;
  const trunks = plantJungle(rocks.boulders.map((b) => ({ x: b.mesh.position.x, z: b.mesh.position.z, radius: b.size * 0.75 })), builtPlaces(), kept);
  const forest = new Forest(q, tex, trunks, (x, z) => ground.at(x, z));
  scene.add(forest.group);
  if (trees) scene.add(trees.group);
  // Le bois mort se pose après les arbres, et s'ajoute à ce que l'on contourne.
  const dead = await createDeadwood(tex, models, fallenWood([...trunks, ...rocks.boulders.map((b) => ({ x: b.mesh.position.x, z: b.mesh.position.z, radius: b.size })), ...builtPlaces().map((b) => ({ ...b, radius: 2.6 })), ...kept]));
  harden(rocks.collider, dead.solid);
  for (const { mesh, radius } of dead.pieces) zones.addStaged(mesh, [mesh.geometry], radius, Infinity, q.herbRange);
  const items = new Items(tex, models, rocks.collider, trunks), traces = !home ? null : createTraces(items, tex);
  items.camera = camera;
  const relic = createRelic(items);
  if (relic) scene.add(relic.group);
  if (traces) scene.add(traces.group);

  await step('La houle se lève', 0.7);
  const ocean = new Ocean(q, view.backend === 'WebGPU', tex, sky.skyColor);
  const relief = (x: number, z: number) => ground.at(x, z);
  ocean.relief = (x, z) => (Math.max(Math.abs(x), Math.abs(z)) < WORLD_SIZE / 2 ? ground.at(x, z) : -20);
  scene.add(ocean.mesh);

  const place = savedPlace() ?? { x: 0, z: shoreZ(0) - 9 };
  const spawn = new THREE.Vector3(place.x, clearOfRock(rocks.collider, place.x, heightAt(place.x, place.z), place.z) + 1.7, place.z);
  const player = new Player(camera, isTouch);
  await player.init(scene, canvas, [soil, rocks.collider, ...(debris && wreck ? [debris, wreck.collider] : []), ...strand.collider, ...(trees?.collider ?? []), ...forest.collider, ...(traces?.collider ?? [])], spawn, !('from' in place) ? -0.25 : first ? Math.PI - 0.35 : home ? Math.atan2(HEARTH.x - place.x, HEARTH.z - place.z) : Math.atan2(-place.x, -place.z));
  if (isTouch) bindTouch(player.body);
  bindTaps(document.getElementById('game')!);

  await step('Tu ouvres les yeux', 0.8);
  const effects = new Effects(q, tex);
  scene.add(items.group, effects.group);
  const raft = new Raft(items, ocean.surface);
  // La caméra porte l'objet tenu : elle doit appartenir à la scène.
  const animals = new Animals(items, forest, q.smallShadows ? 16 : 9, q.lifeRange);
  const swarms = new Swarms(q, tex);
  // Le foyer des autres a, lui aussi, son sol battu.
  const beaten = !home ? [] : [{ ...HEARTH, radius: 3.4 }];
  // Autour du bois mort, une clairière de feuilles : sinon les fougères le cachent.
  const under = [...beaten, ...dead.feet.map((f) => ({ ...f, radius: f.radius + 0.55 }))], camp = new Camp(items, (ground) => zones.setBare([...ground, ...under]));
  zones.setBare(under);
  items.planks = (x, z) => camp.deckAt(x, z);
  items.floors = (x, z, from) => camp.floorAt(x, z, from, 0.12, true);
  player.planks = (x, z, feet) => camp.deckAt(x, z) ?? camp.floorAt(x, z, feet);
  camp.onJetty = (all) => player.setDecks([...all.map(jettyDeck), ...camp.quays.map(quayDeck), ...camp.decks]);
  if (home) {
    const roof = assemble([BASES.fougere, BASES.bois, BASES.liane]).item, tent = assemble([roof, BASES.bois]).item;
    camp.asides.push({ x: HEARTH.x, z: HEARTH.z, solids: hearthSolids() });
    camp.scenery({ matter: tent, x: HEARTH.x - 3.7, z: HEARTH.z - 2.4, yaw: 1, parts: [{ matter: assemble([roof, BASES.fougere]).item }, { matter: assemble([BASES.fougere, BASES.fougere]).item }] });
  }
  if (relic) {
    camp.asides.push({ ...relic.at, solids: relic.solids });
    camp.bare('vestige', [{ ...relic.at, radius: isle.far!.relic === 'coque' ? 1.7 : 3.4 }]);
  }
  // La source ; un ouvrage déjà là la fait sourdre ailleurs.
  const well = settleSpring(builtPlaces()), spring = well && createSpring(items, ...well, Math.atan2(heightAt(well[0] - 2, well[1]) - heightAt(well[0] + 2, well[1]), heightAt(well[0], well[1] - 2) - heightAt(well[0], well[1] + 2)));
  if (spring && well) {
    scene.add(spring.group);
    camp.asides.push({ x: well[0], z: well[1], solids: spring.solids });
    camp.bare('source', [{ x: well[0], z: well[1], radius: 1.25 }]);
  }
  animals.wall = (x, z) => camp.closed(x, z, 0.12, 0.3);
  const tackle = new Tackle(items);
  if (home) {
    // Les braises de ceux qui vivent ici : on s'y chauffe, on y cuit.
    const embers = new THREE.Group();
    embers.position.set(HEARTH.x, heightAt(HEARTH.x, HEARTH.z), HEARTH.z);
    effects.ignite(embers, 1e7, 0.4);
  }
  // Ceux qui vivent ici. Si leurs fichiers manquent, l'île se joue sans eux.
  const people = await folkFiles, solid = (x: number, z: number, reach: number) => forest.near(x, z, reach) || dead.near(x, z, reach) || camp.closed(x, z, reach), folk = people && new Folk(people, items, solid, load()?.lands.grande?.folk);
  if (people) scene.add(...people.map((p) => p.group));
  // Ceux qui viendront peut-être : chargés seulement quand un grenier est debout.
  let ready = false;
  const settlers = !home && !isle.far ? null : new Settlers(items, solid, camp, async (who) => {
    const guests = await loadPeople(who, tex, q.folkRange);
    for (const g of guests) {
      scene.add(g.group);
      if (ready) await renderer.compileAsync(g.group, camera, scene).catch(() => {});
    }
    return guests;
  }, load()?.lands[isle.id]?.village, load()?.days ?? climate.days, isle.far ? Math.max(3, q.kin) : q.kin);
  Person.floor = (x, z) => settlers?.ferry.deckAt(x, z) ?? camp.deckAt(x, z) ?? camp.stepAt(x, z) ?? heightAt(x, z);
  if (settlers) {
    scene.add(settlers.marks.group, settlers.ferry.group);
    settlers.twin = (of, r) => {
      const p = of.twin(r);
      scene.add(p.group);
      return p;
    };
  }
  scene.add(raft.group, animals.group, swarms.group, camp.group, tackle.group);
  const awakening = !home ? null : new Awakening(new Circle(load()?.lands.grande?.waking, load()?.days ?? climate.days), items, q);
  if (awakening) scene.add(awakening.group);
  const arrivals = new Arrivals(q, tex, items, effects, camp, forest, dead.log);
  const veins = new Veins(tex, items, camp, forest);
  scene.add(arrivals.group, veins.group);
  // Sur téléphone, l'ombre qui attache chaque chose au sol ; sur PC, l'occlusion s'en charge.
  const contact = q.post ? null : new Contact(q.drawn);
  if (contact) scene.add(contact.mesh);
  const standing = function* (): Generator<Foot> {
    for (const p of [...(people ?? []), ...(settlers?.guests ?? [])]) if (p.group.visible) yield { x: p.group.position.x, z: p.group.position.z, w: 0.44, d: 0.44, yaw: 0, y: p.group.position.y };
    for (const a of animals.list) if (a.object.visible && !a.fly && a.species !== 'sarcelle') yield { x: a.object.position.x, z: a.object.position.z, w: a.kind.radius * 0.75, d: a.kind.radius * 0.95, yaw: a.yaw };
    yield* camp.feet();
    if (settlers) yield* settlers.marks.feet();
    if (settlers) yield* settlers.ferry.feet();
    yield* items.feet();
    yield* arrivals.feet();
    yield* veins.feet();
  };
  const thumbs = new Thumbs(renderer, items, view.backend === 'WebGL2');
  const hand = new Hand(tex, models, isTouch);
  hand.aspect = camera.aspect;
  const game = new Game({ folk, settlers, awakening, arrivals, veins, swarms, thumbs, hand, player, items, effects, raft, animals, camp, forest, tackle, camera, spawn, sea: ocean.surface, climate, sound }, isTouch, (redraw) => settingsPage(q, sound, rhythm, refit, () => hud.record(), redraw));

  bindFullscreen(isTouch, (text) => game.toast(text));
  onResize(() => {
    hand.aspect = camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
  });

  // GPU perdu (pilote redémarré, mémoire saturée) : le sac est déjà sauvegardé, on propose de relancer.
  renderer.onDeviceLost = (info) => {
    console.error('Périphérique graphique perdu', info);
    renderer.setAnimationLoop(null);
    player.setActive(false);
    document.getElementById('intro')!.classList.remove('gone');
    document.getElementById('intro-text')!.textContent = 'La carte graphique a décroché. Ton sac est sauvegardé.';
    start.textContent = 'Relancer';
    start.onclick = () => location.reload();
  };

  await settlers?.prepare();
  ready = true;
  const eye = new THREE.Vector3();
  const clock = new THREE.Timer();
  await forge.ready;
  rootShade(tex, [...rocks.boulders.map((b): [number, number, number] => [b.mesh.position.x, b.mesh.position.z, b.size * 0.75]), ...trunks.map((t): [number, number, number] => [t.x, t.z, t.radius * 0.4]), ...dead.feet.map((f): [number, number, number] => [f.x, f.z, f.radius * 0.6])]);
  wind.update(0, climate.days, climate.sun[1], climate.clouds);
  shareWind();
  turnYear(climate.days, climate.soaked);
  cycle.update(climate, 0);
  // Les alentours sont semés avant la première image ; le reste, à mesure qu'on s'en approche.
  zones.update(spawn, 60);
  await packing;
  camp.packs.show(spawn, relief, null, true);
  forest.update(spawn, null, 0);
  await step('Tu ouvres les yeux', 0.9);
  scene.updateMatrixWorld(true);
  ocean.update(renderer, camera, camera.getWorldPosition(eye), 0);
  finishAll(scene, [...Object.values(items.looks), ...Object.values(items.works).map((mat) => ({ mat }))].map((l) => l.mat), tex);
  warmUp(scene, items, camp.ghost.material, effects.samples(), [...(people ?? []), ...(settlers?.guests ?? [])].map((p) => p.group).concat(arrivals.shy as THREE.Group[], settlers?.ferry.group ?? []), () => view.render(scene, camera));
  sparing(scene);
  let frame = 0;
  const gaze = new THREE.Vector3();
  const stood = new THREE.Vector3(), stir = (e: Event) => rhythm.stir(Math.max(e.timeStamp, performance.now()));
  for (const e of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel']) addEventListener(e, stir, { capture: true, passive: true });
  renderer.setAnimationLoop((t) => {
    thumbs.tick();
    // On ne dessine que ce qu'il faut : jamais plus vite que voulu, presque rien quand un menu cache tout. Les premières images, elles, se font d'une traite.
    const sight = game.sight, hidden = sight === 'cache' && frame > 20;
    if (player.position.distanceToSquared(stood) > 1e-6) rhythm.stir(t);
    stood.copy(player.position);
    if (!rhythm.due(t, frame > 20 ? sight : 'plein')) return;
    frame++;
    clock.update(t);
    const dt = Math.min(clock.getDelta(), 0.1);
    wind.update(dt, climate.days, climate.sun[1], climate.clouds);
    shareWind();
    game.sail(dt, clock.getElapsed());
    player.update(dt);
    camera.getWorldPosition(eye);
    sky.dome.position.copy(eye);
    followSun(sun, sunDir.value, eye, camera.getWorldDirection(gaze));
    casting.update(sun, sunDir.value, camera);
    if (q.shadowEvery > 1 && !hidden && frame % (q.shadowEvery + lean.shadow) === 0) sun.shadow.needsUpdate = true;
    zones.update(eye, hidden ? 12 : undefined, casting, camera);
    game.update(dt, clock.getElapsed());
    if (!hidden) {
      contact?.update(eye, standing());
      camp.packs.show(eye, relief, casting);
    }
    forest.update(eye, camera, dt, casting);
    turnYear(climate.days, climate.soaked);
    cycle.update(climate, dt);
    swarms.update(daylight.value, climate.rain, eye, ASTIR.lezard(climate.days));
    rain.update(climate.rain, eye, game.sheltered, dt);
    soaked.value = climate.soaked;
    if (raft.exists) {
      const [half, long] = raft.waterline, { y } = raft.group.rotation;
      ocean.calm.value.set(raft.group.position.x, raft.group.position.z);
      ocean.wake.value.set(half, long, Math.sin(y), Math.cos(y));
      ocean.pace.value = raft.velocity.length();
    }
    if (!hidden) {
      ocean.update(renderer, camera, eye, clock.getElapsed());
      view.render(scene, camera);
    }
    hud.tick();
  });
  // Dit une fois par partie, et seulement à qui peut y faire quelque chose.
  let weary = () => {};
  (navigator as { getBattery?: () => Promise<EventTarget & { charging: boolean; level: number }> }).getBattery?.().then((b) => {
    let told = false;
    weary = () => {
      if (told || b.charging || b.level > 0.2 || rhythm.tempo === 'econome' || game.sight !== 'plein') return;
      told = true;
      game.toast('Ta batterie faiblit. Dans les Réglages, « Images par seconde : 30 » la ménage.');
    };
    b.addEventListener('levelchange', () => weary());
  }).catch(() => {});

  if (import.meta.env.DEV) Object.assign(window, { funn: { THREE, tex, wind, awakening, arrivals, veins, people, folk, settlers, swarms, zones, forest, hand, game, tackle, climate, cycle, sound, raft, animals, camp, items, effects, player, camera, scene, ocean, renderer, view, rhythm } });

  start.disabled = false;
  start.style.removeProperty('--p');
  const landed = place && 'from' in place && place.from ? landfall(isle.id, isle.seed, !load()?.lands[isle.id]?.met) : null;
  start.textContent = landed?.button ?? (load() ? 'Reprendre' : 'Commencer');
  if (landed) {
    document.querySelector('#intro h1')!.textContent = landed.title;
    document.getElementById('intro-text')!.textContent = landed.text;
  }
  const recap = landed || !load() ? '' : game.recap();
  if (recap) document.getElementById('intro-text')!.textContent = recap;
  offerCopies();
  document.getElementById('keys')!.textContent = isTouch
    ? 'Pouce gauche : marcher (pousser loin pour courir). Pouce droit : regarder. Garder un bouton appuyé recommence le geste.'
    : 'ZQSD ou flèches : marcher · Maj : courir · Espace : sauter · Souris : regarder · E : prendre · F ou clic : utiliser (maintenir pour recommencer) · chiffres ou molette : changer d’objet · X : mains vides · G : poser · V et T : forme et sens d’une pièce à bâtir · Tab : sac · B : assembler · C : carnet · M : son · P : plein écran';
  start.onclick = () => {
    document.getElementById('intro')!.classList.add('gone');
    document.getElementById('game')!.hidden = false;
    sound.start();
    resumeFullscreen();
    game.start();
    setTimeout(() => weary(), 25000);
    if (!isTouch) canvas.requestPointerLock()?.catch?.(() => {});
  };
}

/**
 * Une image où rien n'est écarté, derrière l'écran d'accueil : chaque matériau est compilé maintenant,
 * pas au premier regard en arrière.
 */
function warmUp(scene: THREE.Scene, items: Items, ghost: THREE.Material, extra: THREE.Object3D[], shy: THREE.Object3D[], render: () => void): void {
  const palette = new THREE.Group(), hidden: THREE.Object3D[] = [];
  for (const { geo, mat } of [...Object.values(items.looks), { geo: items.looks.bois.geo, mat: ghost }]) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    palette.add(m);
  }
  // Matières qui n'apparaissent qu'une fois fabriquées ; les pousses demandent leur propre forme.
  for (const [k, mat] of Object.entries(items.works)) {
    const m = new THREE.Mesh(k === 'pousse' ? sprig() : items.looks.argile.geo, mat);
    m.castShadow = m.receiveShadow = true;
    palette.add(m);
  }
  palette.add(...extra);
  palette.position.y = -40;
  scene.add(palette);
  // Ceux qui se cachent encore doivent eux aussi être prêts.
  for (const o of shy) o.visible = true;
  scene.traverse((o) => {
    if (!o.frustumCulled) return;
    hidden.push(o);
    o.frustumCulled = false;
  });
  render();
  for (const o of hidden) o.frustumCulled = true;
  for (const o of shy) o.visible = false;
  scene.remove(palette);
}

boot().catch((err: unknown) => {
  console.error(err);
  const able = 'gpu' in navigator || !!document.createElement('canvas').getContext('webgl2');
  start.textContent = able ? 'Le démarrage a échoué. Recharge la page.' : 'Impossible de démarrer : ce navigateur n’a ni WebGPU ni WebGL 2.';
});
